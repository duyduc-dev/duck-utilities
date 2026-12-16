# ruff: noqa: I001, E402
"""Runs the fixed questions of tests/fixtures/token_cases.json through the REAL chat model.

Run from duckutils-agent (the free-claude-code server and, for the web cases, the browser service
must be up):

    uv run python scripts/run_token_cases.py --variant after  > after.json
    uv run python scripts/run_token_cases.py --variant before > before.json
    uv run python scripts/run_token_cases.py --compare before.json after.json

`before` switches the leading rule, the reviewer and the tab text cap back to what they were before
the token plan's steps 4 to 6, by patching the constants in memory: nothing on disk changes. For each
question it prints the input and output tokens the provider reports, the number of model calls, the
tools and subagents used, and the answer. The documents of the artifact case are served from memory
(no backend), so a tool that reads or edits one reports an error but still counts its tokens.
"""

import argparse
import asyncio
import json
import sys
import time
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from src.agents.chat.prompts import system as prompts  # noqa: E402
from src.core.config import Settings  # noqa: E402
from src.clients.backend_client import BackendClient  # noqa: E402
from src.core.events import EventType  # noqa: E402
from src.core.feature_flags import FeatureFlag  # noqa: E402
from src.llm.catalog import ModelCatalog  # noqa: E402
from src.llm.usage import metered  # noqa: E402
from src.services.chat import review_service as review_module  # noqa: E402
from src.services.chat import reply_service as reply_module  # noqa: E402
from src.services.chat.attachment_reader import ChatAttachmentReader  # noqa: E402
from src.services.chat.browser_requests import BrowserRequests  # noqa: E402
from src.services.chat.reply_draft import ReplyDraft  # noqa: E402
from src.services.chat.reply_service import ChatReplyService  # noqa: E402
from src.services.file_content_service import FileContentService  # noqa: E402
from src.tools.browser import chat_browser  # noqa: E402

CASES = json.loads(
    (Path(__file__).resolve().parents[1] / "tests/fixtures/token_cases.json").read_text()
)["cases"]
SUBAGENTS = {"ask_expert", "ask_illustrator"}

# the leading rule as it was before step 4 (proactive subagents by default)
_OLD_LEADING_INTRO = "You lead the reply, and you are proactive by default: the user never has to ask for a specialist, a picture or a widget. Before answering a real question, ask what would make the answer clearer, more detailed or better, and use it, combining them when useful, all called in the same turn so they run at the same time:"
_OLD_LEADING_OUTRO = "Stay plain for greetings, small talk, simple facts and short follow-ups: no subagent, picture or widget; respect a request for a short or text-only answer. What a subagent returns is material, not your answer: check it, combine it with what you know and write it in your own voice. The length guidance still holds (a widget or picture replaces text rather than repeating it). Never mention subagents to the user."
_OLD_EXPERT = "ask_expert: a topic that benefits from a specialist's depth, or has parts that need different expertise. You decide how many (usually one to three, never several for the same thing) and give each a role and its own focused question with the context: it sees nothing else."
_OLD_ILLUSTRATOR = "ask_illustrator: a visual subject (an object, a machine, a place, a structure, a design, the mood of a story or a reading). Not for exact charts, formulas or labelled diagrams: draw those in a widget. One picture per reply unless asked for more. A picture you decide on yourself goes through ask_illustrator; generate_image is for when the user asks for one."


def use_before():
    prompts._LEADING_INTRO = _OLD_LEADING_INTRO
    prompts._LEADING_OUTRO = _OLD_LEADING_OUTRO
    prompts.LEADING_RULES = tuple(
        (tool, {"ask_expert": _OLD_EXPERT, "ask_illustrator": _OLD_ILLUSTRATOR}.get(tool, text))
        for tool, text in prompts.LEADING_RULES
    )
    reply_module._REVIEW_LONG_CHARACTERS = (
        0  # the reviewer ran on every answer of 400 characters or more
    )
    review_module._MAX_EARLIER_TURNS = 6
    review_module._MAX_TOOL_RESULT_CHARACTERS = 10**9
    chat_browser._MAX_TEXT_CHARACTERS = 30_000


class Files(FileContentService):
    """The attached file of a case, from memory."""

    def __init__(self, files):
        super().__init__(Settings())
        self.files = files

    async def read_bytes(self, path, *, bucket=None):
        return self.files[path]


def browser_answer(request: dict) -> dict:
    """What the extension would say, for the fake browser of the browser case."""
    action = request["action"]
    page = {"id": 7, "title": "YouTube", "url": "https://www.youtube.com/"}
    if action == "tabs":
        return {
            "ok": True,
            "tabs": [
                {**page, "active": True},
                {"id": 8, "title": "Mail", "url": "https://mail.example.com", "active": False},
            ],
        }
    if action == "screenshot":
        return {"ok": False, "error": "no picture in this test"}
    if action == "read":
        return {
            "ok": True,
            "text": "YouTube home. Recommended: music mix, cooking videos, news. " * 20,
        }
    if action == "list":
        return {
            "ok": True,
            "elements": [
                {"tag": "input", "label": "Search"},
                {"tag": "button", "label": "Sign in"},
            ],
        }
    return {"ok": True, "tab": page, "text": "done"}


async def run_case(case: dict, service: ChatReplyService, timeout: float) -> dict:
    run_id = str(uuid.uuid4())
    turn = {"role": "user", "content": case["message"]}
    files = {}
    if case.get("attachment"):
        attachment = case["attachment"]
        files[attachment["name"]] = attachment["text"].encode()
        turn["attachments"] = [
            {
                "id": "a1",
                "file_name": attachment["name"],
                "content_type": "text/plain",
                "kind": "file",
                "bucket": "chat-attachments",
                "path": attachment["name"],
            }
        ]
    service.attachments = ChatAttachmentReader(Files(files))

    artifacts = None
    if case.get("artifact"):
        artifacts = {
            "items": [case["artifact"]],
            "focused_id": case["artifact"]["id"],
            "selection": None,
        }
    browser = BrowserRequests() if case.get("browser") else None

    tools_used: list[str] = []
    tokens = {"input": 0, "output": 0}
    answer_parts: list[str] = []

    def emit(type_, **fields):
        if type_ == EventType.TOKEN:
            answer_parts.append(fields["text"])
        elif type_ == EventType.TOOL_CALL:
            tools_used.append(fields["tool"])
        elif type_ == EventType.BROWSER_REQUEST and browser is not None:
            asyncio.get_running_loop().call_soon(
                browser.resolve, run_id, "tester", fields["id"], browser_answer(fields)
            )

    draft = ReplyDraft(emit)
    config = {"configurable": {"emit": draft.emit, "tool_timeout": 30}}

    def report(usage):
        tokens["input"], tokens["output"] = usage["input_tokens"], usage["output_tokens"]

    started = time.time()
    error = None
    try:
        with metered(report):
            answer = await asyncio.wait_for(
                service.answer_with_tools(
                    [turn],
                    None,
                    config=config,
                    step_id="reply",
                    run_id=run_id,
                    artifacts=artifacts,
                    browser=browser,
                    user_id="tester",
                ),
                timeout,
            )
            if answer is not None:
                await service.review([turn], draft, None, config=config, step_id="reply")
    except Exception as exc:  # a failed case is a result too
        error = f"{type(exc).__name__}: {str(exc)[:200]}"

    return {
        "id": case["id"],
        "input_tokens": tokens["input"],
        "output_tokens": tokens["output"],
        "tools": tools_used,
        "subagents": [tool for tool in tools_used if tool in SUBAGENTS],
        "reviewed": "review_answer" in tools_used,
        "seconds": round(time.time() - started, 1),
        "error": error,
        "answer": "".join(answer_parts)[:1500],
    }


def compare(before_path: str, after_path: str) -> None:
    before = {row["id"]: row for row in json.loads(Path(before_path).read_text())}
    after = {row["id"]: row for row in json.loads(Path(after_path).read_text())}
    print(
        "| case | in before -> after | out before -> after | subagents | tools after | reviewed |"
    )
    print("|---|---|---|---|---|---|")
    for case_id, row in after.items():
        old = before.get(case_id, {})
        print(
            f"| {case_id} | {old.get('input_tokens')} -> {row['input_tokens']} "
            f"| {old.get('output_tokens')} -> {row['output_tokens']} "
            f"| {len(old.get('subagents', []))} -> {len(row['subagents'])} "
            f"| {', '.join(row['tools']) or '-'} "
            f"| {old.get('reviewed')} -> {row['reviewed']} |"
        )
    print()
    for case_id, row in after.items():
        old = before.get(case_id, {})
        print(
            f"### {case_id}\nBEFORE: {(old.get('answer') or old.get('error') or '')[:300]!r}\nAFTER:  {(row['answer'] or row['error'] or '')[:300]!r}\n"
        )


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--variant", choices=["before", "after"], default="after")
    parser.add_argument("--only", help="comma separated case ids")
    parser.add_argument("--timeout", type=float, default=240)
    parser.add_argument("--compare", nargs=2, metavar=("BEFORE", "AFTER"))
    args = parser.parse_args()
    if args.compare:
        compare(*args.compare)
        return

    if args.variant == "before":
        use_before()

    # the browser case needs the browser tools, so the backend is made to say the flag is on
    async def flags_on(_self, _user_id=None):
        return {flag: flag == FeatureFlag.BROWSER_TOOLS for flag in FeatureFlag}

    BackendClient.get_feature_flags = flags_on
    settings = Settings()
    service = ChatReplyService(
        type("LLM", (), {"catalog": ModelCatalog.from_settings()})(), None, settings
    )
    wanted = set(args.only.split(",")) if args.only else None
    rows = []
    for case in CASES:
        if wanted and case["id"] not in wanted:
            continue
        rows.append(await run_case(case, service, args.timeout))
        print(json.dumps(rows[-1], ensure_ascii=False)[:300], file=sys.stderr, flush=True)
    print(json.dumps(rows, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    asyncio.run(main())
