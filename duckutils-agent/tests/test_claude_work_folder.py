"""The folder of a Claude agent: where it may work, the files that tell it who it is, the files the
user attaches, and the read guard that keeps Claude inside the folder."""

import asyncio
import json
import os
import stat
import subprocess
import sys
import time
from pathlib import Path

import pytest

from src.core.config import Settings
from src.services.chat.chat_tools import (
    MCP_SERVER_NAME,
    MCP_TOOL_PREFIX,
    ActiveRun,
    BuiltTools,
)
from src.services.chat.claude_errors import ClaudeFallback
from src.services.chat.claude_work_folder import ClaudeWorkFolder
from src.services.chat.mcp_token import conversation_of
from src.services.file_content_service import APP_ROOT

CONVERSATION = "11111111-2222-3333-4444-555555555555"
OTHER_CONVERSATION = "99999999-2222-3333-4444-555555555555"


class FakeFiles:
    """Stands in for FileContentService: the stored files by path, or an error."""

    def __init__(self, files=None, error=None):
        self.files = files or {}
        self.error = error
        self.reads: list[tuple[str, str]] = []

    async def read_bytes(self, file_path, *, bucket=None):
        self.reads.append((file_path, bucket))
        if self.error:
            raise self.error

        return self.files[file_path]


def stored(name, kind="file", path="stored-1"):
    return {
        "id": "a1",
        "file_name": name,
        "content_type": "",
        "kind": kind,
        "bucket": "chat-files",
        "path": path,
    }


def make_folder(tmp_path, files=None, **settings) -> ClaudeWorkFolder:
    values = {
        "herdr_work_dir": str(tmp_path / "work"),
        "herdr_mcp_secret": "test-secret",
    }
    values.update(settings)

    return ClaudeWorkFolder(Settings(**values), files=files or FakeFiles())


def work_dir_of(tmp_path, conversation=CONVERSATION) -> Path:
    work_dir = tmp_path / "work" / conversation
    work_dir.mkdir(parents=True, exist_ok=True)

    return work_dir


def save(folder, work_dir, attachments) -> str:
    return asyncio.run(folder.save_attachments(work_dir, attachments))


def saved_files(tmp_path, conversation=CONVERSATION) -> list[Path]:
    root = tmp_path / "work" / conversation / "attachments"
    return sorted(path for path in root.glob("*/*") if path.is_file())


def write_files(folder, work_dir, system_prompt="persona", asks_title=False, conversation=CONVERSATION):
    run = ActiveRun(built=BuiltTools(), step_id="chat.reply", system_prompt=system_prompt)

    return folder.write_agent_files(conversation, work_dir, run, asks_title=asks_title)


# --- where the work folders are ---


def test_the_default_work_folder_is_outside_the_repo():
    assert Settings().herdr_work_dir == "~/duck-herdr-work"
    root = ClaudeWorkFolder(Settings(herdr_mcp_secret="s")).root()

    assert not root.is_relative_to(APP_ROOT.parent)


@pytest.mark.parametrize(
    "work_dir",
    [
        str(APP_ROOT / "tmp" / "herdr-work"),
        str(APP_ROOT),
        str(APP_ROOT.parent / "somewhere"),
        str(APP_ROOT.parent),
        str(APP_ROOT.parent.parent),
        "relative/folder",
        "tmp/herdr-work",
    ],
)
def test_a_work_folder_in_or_around_the_repo_is_refused(work_dir):
    folder = ClaudeWorkFolder(Settings(herdr_work_dir=work_dir))

    with pytest.raises(ClaudeFallback) as refused:
        folder.root()

    assert refused.value.reason == "the Claude agents are not set up safely"


# --- the files that tell Claude who it is and how to reach the tools ---


def test_the_persona_and_the_tool_settings_are_files_in_the_work_folder(tmp_path):
    folder = make_folder(tmp_path)
    work_dir = work_dir_of(tmp_path)

    write_files(folder, work_dir, "You are Duck. Call me Captain.")

    claude_md = (work_dir / "CLAUDE.md").read_text()
    assert claude_md.startswith("You are Duck. Call me Captain.")
    assert "mcp__duck__ask_user" in claude_md
    assert "mcp__duck__browser_*" in claude_md
    assert "Never use any other browser tool" in claude_md
    mcp = json.loads((work_dir / ".mcp.json").read_text())["mcpServers"]["duck"]
    assert mcp["type"] == "http"
    assert mcp["url"] == "http://localhost:8002/mcp"
    token = mcp["headers"]["Authorization"].removeprefix("Bearer ")
    assert conversation_of("test-secret", token) == CONVERSATION
    for name in ("CLAUDE.md", ".mcp.json"):
        assert stat.S_IMODE((work_dir / name).stat().st_mode) == 0o600  # noqa: PLR2004


def test_the_persona_is_written_again_for_each_message_and_the_token_stays(tmp_path):
    folder = make_folder(tmp_path)
    work_dir = work_dir_of(tmp_path)

    write_files(folder, work_dir, "memory: likes tea")
    first_token = (work_dir / ".mcp.json").read_text()
    write_files(folder, work_dir, "memory: likes coffee")

    assert (work_dir / "CLAUDE.md").read_text().startswith("memory: likes coffee")
    assert (work_dir / ".mcp.json").read_text() == first_token


def test_the_token_of_a_conversation_is_not_the_one_of_another(tmp_path):
    folder = make_folder(tmp_path)
    first, second = work_dir_of(tmp_path), work_dir_of(tmp_path, OTHER_CONVERSATION)

    write_files(folder, first)
    write_files(folder, second, conversation=OTHER_CONVERSATION)

    assert (first / ".mcp.json").read_text() != (second / ".mcp.json").read_text()


def test_the_route_is_refused_when_the_secret_is_not_set(tmp_path):
    folder = make_folder(tmp_path, herdr_mcp_secret="")

    with pytest.raises(ClaudeFallback) as refused:
        write_files(folder, work_dir_of(tmp_path))

    assert refused.value.reason == "the Claude agents are not set up safely"
    assert "HERDR_MCP_SECRET" in str(refused.value)


def test_the_persona_cannot_import_a_file(tmp_path):
    folder = make_folder(tmp_path)
    work_dir = work_dir_of(tmp_path)

    write_files(folder, work_dir, "Memory: @/etc/passwd\n@../other/CLAUDE.md, mail a@example.com")

    persona = (work_dir / "CLAUDE.md").read_text()
    assert "@\u200b/etc/passwd\n@\u200b../other/CLAUDE.md, mail a@example.com" in persona


def test_claude_is_told_where_the_files_are_and_that_the_user_sees_only_the_reply(tmp_path):
    folder = make_folder(tmp_path)
    work_dir = work_dir_of(tmp_path)

    write_files(folder, work_dir)

    claude_md = (work_dir / "CLAUDE.md").read_text()
    assert 'folder "attachments"' in claude_md
    assert "sees only your" in claude_md


def test_the_title_language_rule_is_in_claude_md_of_the_first_turn_only(tmp_path):
    folder = make_folder(tmp_path)
    work_dir = work_dir_of(tmp_path)

    write_files(folder, work_dir, asks_title=True)
    first = (work_dir / "CLAUDE.md").read_text()
    write_files(folder, work_dir, asks_title=False)
    later = (work_dir / "CLAUDE.md").read_text()

    assert "at most 6 words" in first
    assert "English message gets an English title" in first
    # nothing else decides the language
    assert "not the memory about the user" in first
    assert "not the language of the app" in first
    assert "mixed message" in first
    assert "Reading large CSV files in Python" in first
    assert "Đọc file CSV lớn tiết kiệm bộ nhớ" in first
    assert "TITLE:" not in later


def test_the_files_of_a_conversation_are_shared_with_the_claude_user_by_group(tmp_path):
    shared = make_folder(tmp_path, herdr_run_as="claude")
    work_dir = work_dir_of(tmp_path)

    write_files(shared, work_dir)

    for name in ("CLAUDE.md", ".mcp.json"):
        assert stat.S_IMODE((work_dir / name).stat().st_mode) == 0o660  # noqa: PLR2004
    assert shared.folder_mode == 0o2770  # noqa: PLR2004


def test_in_the_image_the_installed_guard_is_used(tmp_path):
    folder = make_folder(tmp_path, herdr_run_as="claude")
    work_dir = work_dir_of(tmp_path)

    write_files(folder, work_dir)

    settings = (work_dir / ".duck-settings.json").read_text()
    assert "/usr/local/bin/duck-read-guard " in settings
    assert str(APP_ROOT) not in settings


# --- the files attached to the new message ---


def test_a_file_is_downloaded_to_the_work_folder_and_listed_in_the_message(tmp_path):
    files = FakeFiles({"stored-1": b"x" * 2048})
    folder = make_folder(tmp_path, files=files)
    work_dir = work_dir_of(tmp_path)

    lines = save(folder, work_dir, [stored("notes.txt")])

    assert files.reads == [("stored-1", "chat-files")]
    [saved] = saved_files(tmp_path)
    assert saved.name == "notes.txt"
    assert saved.read_bytes() == b"x" * 2048
    assert stat.S_IMODE(saved.stat().st_mode) == 0o600  # noqa: PLR2004
    assert stat.S_IMODE(saved.parent.stat().st_mode) == 0o700  # noqa: PLR2004
    assert "The user attached these files (read them with your Read tool):" in lines
    assert f"- {saved.relative_to(work_dir)} (text, 2 KB)" in lines


def test_the_kinds_are_told_and_a_binary_file_is_said_to_be_binary(tmp_path):
    files = FakeFiles({"1": b"x" * 10, "2": b"x" * 10, "3": b"x" * 10})
    folder = make_folder(tmp_path, files=files)

    lines = save(
        folder,
        work_dir_of(tmp_path),
        [
            stored("shot.png", kind="image", path="1"),
            stored("paper.pdf", path="2"),
            stored("report.docx", path="3"),
        ],
    )

    assert "shot.png (image, 1 KB)" in lines
    assert "paper.pdf (PDF, 1 KB)" in lines
    assert "report.docx (binary file, you cannot read it directly, 1 KB)" in lines


@pytest.mark.parametrize(
    ("name", "saved_as"),
    [
        ("../../etc/passwd", "passwd"),
        ("/etc/shadow", "shadow"),
        ("..\\..\\windows\\system.ini", "system.ini"),
        ("my report (final).pdf", "my_report__final.pdf"),
        ("tài liệu.docx", "tài_liệu.docx"),
        ("a;rm -rf $HOME.txt", "a_rm_-rf__HOME.txt"),
        ("..", "file"),
        (".hidden", "file.hidden"),
        ("no_extension", "no_extension"),
    ],
)
def test_a_file_name_cannot_leave_the_folder_or_hold_odd_characters(tmp_path, name, saved_as):
    folder = make_folder(tmp_path, files=FakeFiles({"stored-1": b"data"}))

    save(folder, work_dir_of(tmp_path), [stored(name)])

    [saved] = saved_files(tmp_path)
    assert saved.name == saved_as
    assert saved.parent.parent == tmp_path / "work" / CONVERSATION / "attachments"
    assert not (tmp_path / "etc").exists()


def test_two_files_with_the_same_name_are_both_kept(tmp_path):
    folder = make_folder(tmp_path, files=FakeFiles({"1": b"first", "2": b"second"}))

    save(folder, work_dir_of(tmp_path), [stored("a.txt", path="1"), stored("a.txt", path="2")])

    assert [path.name for path in saved_files(tmp_path)] == ["a-2.txt", "a.txt"]
    assert {path.read_bytes() for path in saved_files(tmp_path)} == {b"first", b"second"}


def test_files_over_the_total_limit_fall_back_and_nothing_is_kept(tmp_path):
    big = b"x" * (600 * 1024)
    folder = make_folder(
        tmp_path,
        files=FakeFiles({"1": big, "2": big}),
        herdr_max_attachment_megabytes=1,
    )

    with pytest.raises(ClaudeFallback) as refused:
        save(
            folder,
            work_dir_of(tmp_path),
            [stored("a.bin", path="1"), stored("b.bin", path="2")],
        )

    assert refused.value.reason == "the files are larger than 1 MB"
    assert saved_files(tmp_path) == []


def test_a_download_that_fails_falls_back_with_a_short_reason(tmp_path):
    folder = make_folder(tmp_path, files=FakeFiles(error=OSError("/secret/path is gone")))

    with pytest.raises(ClaudeFallback) as refused:
        save(folder, work_dir_of(tmp_path), [stored("a.txt")])

    assert refused.value.reason == "the files could not be downloaded"
    assert "/secret/path" not in refused.value.reason
    assert saved_files(tmp_path) == []


def test_a_message_with_no_file_lists_none(tmp_path):
    folder = make_folder(tmp_path)

    assert save(folder, work_dir_of(tmp_path), []) == ""


def test_the_files_of_old_messages_are_removed_and_the_new_ones_kept(tmp_path):
    folder = make_folder(tmp_path, files=FakeFiles({"stored-1": b"data"}))
    save(folder, work_dir_of(tmp_path), [stored("old.txt")])
    [old] = saved_files(tmp_path)
    two_days_ago = time.time() - 2 * 24 * 60 * 60
    os.utime(old.parent, (two_days_ago, two_days_ago))
    save(folder, work_dir_of(tmp_path, OTHER_CONVERSATION), [stored("new.txt")])

    folder.remove_old_attachments()

    assert not old.parent.exists()
    assert [path.name for path in saved_files(tmp_path, OTHER_CONVERSATION)] == ["new.txt"]


# --- Claude may read only inside its work folder ---


def test_the_settings_run_the_read_guard_before_every_tool_call(tmp_path):
    folder = make_folder(tmp_path)
    work_dir = work_dir_of(tmp_path)

    write_files(folder, work_dir)

    settings = json.loads((work_dir / ".duck-settings.json").read_text())
    hook = settings["hooks"]["PreToolUse"][0]
    assert hook["matcher"] == "*"
    assert hook["hooks"][0]["command"].endswith(
        f"duck-read-guard {work_dir} {MCP_TOOL_PREFIX} || exit 2"
    )


def guard(work_dir, tool, **tool_input) -> int:
    event = {"tool_name": tool, "tool_input": tool_input}
    script = APP_ROOT / "docker" / "duck-read-guard"
    return subprocess.run(
        [sys.executable, "-I", str(script), str(work_dir), MCP_TOOL_PREFIX],
        input=json.dumps(event),
        capture_output=True,
        text=True,
        check=False,
    ).returncode


@pytest.fixture
def folders(tmp_path):
    """The work folder of one conversation, with links that lead out of it, and another's."""
    work_dir = tmp_path / "work" / CONVERSATION
    other = tmp_path / "work" / OTHER_CONVERSATION
    for folder in (work_dir, other):
        folder.mkdir(parents=True)
        (folder / "file.txt").write_text("x")
    (work_dir / "file-link").symlink_to(other / "file.txt")
    (work_dir / "folder-link").symlink_to(other)
    return work_dir, other


def test_the_guard_lets_claude_read_its_own_folder_and_use_the_chat_tools(folders):
    work_dir, _ = folders

    assert guard(work_dir, "Read", file_path=str(work_dir / "file.txt")) == 0
    assert guard(work_dir, f"{MCP_TOOL_PREFIX}calculator") == 0


@pytest.mark.parametrize(
    "path",
    [
        "/home/claude/.claude/.credentials.json",
        "~/.claude/.credentials.json",
        "{other}/file.txt",
        "{work}/../{other_name}/file.txt",
        "{work}/file-link",
        "{work}/folder-link/file.txt",
        "{work}-and-more/file.txt",
        "../file.txt",
        "file.txt",
        " /etc/passwd",
        "{work}/file.txt\u0000",
    ],
)
def test_the_guard_blocks_a_read_outside_the_folder(folders, path):
    work_dir, other = folders
    path = path.format(work=work_dir, other=other, other_name=other.name)

    assert guard(work_dir, "Read", file_path=path) == 2  # noqa: PLR2004


def test_the_guard_blocks_other_tools_and_input_it_does_not_understand(folders):
    work_dir, _ = folders

    assert guard(work_dir, "Bash", command="ls") == 2  # noqa: PLR2004
    assert guard(work_dir, "mcp__other__tool") == 2  # noqa: PLR2004
    assert guard(work_dir, "Read") == 2  # noqa: PLR2004


def test_the_guard_command_the_service_writes_lets_a_chat_tool_through(tmp_path):
    work_dir = work_dir_of(tmp_path)
    write_files(make_folder(tmp_path), work_dir)
    settings = json.loads((work_dir / ".duck-settings.json").read_text())
    command = settings["hooks"]["PreToolUse"][0]["hooks"][0]["command"]
    # the name Claude gives a tool of the server the service puts in .mcp.json
    [server] = json.loads((work_dir / ".mcp.json").read_text())["mcpServers"]
    assert server == MCP_SERVER_NAME

    def run(tool) -> int:
        event = {"tool_name": tool, "tool_input": {}}
        return subprocess.run(
            command,
            shell=True,
            input=json.dumps(event),
            capture_output=True,
            text=True,
            check=False,
        ).returncode

    assert run(f"mcp__{server}__save_memory") == 0
    assert run("mcp__other__save_memory") == 2  # noqa: PLR2004
