"""The skills: the registry of src/skills, the load_skill tool, the block of the system prompt and the tool list."""

import asyncio
import re
import xml.etree.ElementTree as ElementTree

import pytest

from src.agents.chat.prompts.system import build_system_prompt, current_system_prompt
from src.core.config import Settings
from src.skills.skill_registry import SkillError, SkillRegistry, get_skill_registry
from src.tools.skill.chat_load_skill import ChatLoadSkillTool


def write_skill(folder, name, text):
    """A skill folder `name` with its SKILL.md."""
    (folder / name).mkdir(exist_ok=True)
    (folder / name / "SKILL.md").write_text(text, encoding="utf-8")


def good(name="draw", description="Draws a thing.", body="Step one."):
    return f"---\nname: {name}\ndescription: {description}\n---\n{body}\n"


def test_the_registry_loads_every_skill_of_the_folder(tmp_path):
    write_skill(tmp_path, "b", good("b", "Second."))
    write_skill(tmp_path, "a", good("a", "First.", "# Title\n\nText."))
    (tmp_path / "notes.txt").write_text("not a skill")
    (tmp_path / "empty").mkdir()  # a folder without SKILL.md is not a skill

    registry = SkillRegistry(tmp_path)

    assert registry.names == ["a", "b"]
    assert registry.descriptions() == [("a", "First."), ("b", "Second.")]
    assert registry.get("a").body == "# Title\n\nText."


def test_an_unknown_skill_is_none(tmp_path):
    assert SkillRegistry(tmp_path).get("nope") is None


@pytest.mark.parametrize(
    ("text", "message"),
    [
        ("no frontmatter\n", "must start with"),
        ("---\nname: x\ndescription: d\nbody", "no closing"),
        ("---\nname: x\n---\nbody\n", "description"),
        ("---\ndescription: d\n---\nbody\n", "name"),
        ("---\nname: x\ndescription: d\ncolour: red\n---\nbody\n", "not valid"),
        ("---\nname: x\nname: x\ndescription: d\n---\nbody\n", "not valid"),
        ("---\nname: x\ndescription: d\n---\n\n", "no text"),
        (f"---\nname: x\ndescription: {'d' * 201}\n---\nbody\n", "description"),
        ("---\nname: other\ndescription: d\n---\nbody\n", "folder name"),
        ("---\nname: X y\ndescription: d\n---\nbody\n", "folder name"),
    ],
)
def test_a_skill_file_that_is_not_valid_stops_the_load(tmp_path, text, message):
    write_skill(tmp_path, "x", text)

    with pytest.raises(SkillError, match=message):
        SkillRegistry(tmp_path)


def test_the_skills_that_ship_with_the_agent_are_valid():
    registry = get_skill_registry()

    assert "image" in registry.names
    body = registry.get("image").body
    # the craft rules moved from the illustrator, now for code
    assert "generate_image" in body and "viewBox" in body and "photo" in body
    assert "system-ui" in body and "&amp;" in body


def run_tool(tool, name, file=None):
    return asyncio.run(tool.ainvoke({"name": name, "file": file}))


def test_load_skill_returns_the_body(tmp_path):
    write_skill(tmp_path, "draw", good(body="Do this."))
    tool = ChatLoadSkillTool(registry=SkillRegistry(tmp_path))

    assert run_tool(tool, "draw") == "Do this."
    assert run_tool(tool, " draw ") == "Do this."


def test_load_skill_names_the_valid_skills_for_an_unknown_one(tmp_path):
    write_skill(tmp_path, "draw", good("draw"))
    write_skill(tmp_path, "write", good("write"))
    tool = ChatLoadSkillTool(registry=SkillRegistry(tmp_path))

    result = run_tool(tool, "paint")

    assert result.startswith("Error:") and "'paint'" in result
    assert "draw, write" in result


def test_the_system_prompt_lists_the_skills_in_one_stable_block():
    prompt = build_system_prompt()

    assert prompt.count("<skills>") == 1
    block = prompt[prompt.index("<skills>") : prompt.index("</skills>")]
    assert "- image: " in block
    assert "call load_skill once" in block
    assert "already in the history" in block
    # the same text on every run: it is cached, so nothing of the run is in it
    assert build_system_prompt() == prompt
    assert block in current_system_prompt()


def test_the_skills_block_is_left_out_of_a_run_without_load_skill():
    assert "<skills>" not in build_system_prompt(["calculator"])
    assert "<skills>" in build_system_prompt(["calculator", "load_skill"])


def test_load_skill_is_in_the_default_chat_tools():
    assert "load_skill" in Settings(_env_file=None).chat_tool_names


def skill_with_files(tmp_path):
    write_skill(tmp_path, "draw", good("draw", body="See examples/duck.svg."))
    (tmp_path / "draw" / "examples").mkdir()
    (tmp_path / "draw" / "examples" / "duck.svg").write_text("<svg>duck</svg>")
    (tmp_path / "draw" / "notes.md").write_text("Notes.")
    (tmp_path / "draw" / "tool.exe").write_text("binary")
    (tmp_path / "secret.md").write_text("outside the skill")
    (tmp_path / "other").mkdir()
    write_skill(tmp_path, "other", good("other"))
    (tmp_path / "other" / "private.md").write_text("another skill")

    return ChatLoadSkillTool(registry=SkillRegistry(tmp_path))


def test_load_skill_reads_a_file_of_the_skill_folder(tmp_path):
    tool = skill_with_files(tmp_path)

    assert run_tool(tool, "draw", "examples/duck.svg") == "<svg>duck</svg>"
    assert run_tool(tool, "draw", "notes.md") == "Notes."


def test_loading_a_skill_tells_which_other_files_it_has(tmp_path):
    tool = skill_with_files(tmp_path)

    body = run_tool(tool, "draw")

    assert body.startswith("See examples/duck.svg.")
    assert "examples/duck.svg, notes.md" in body
    assert "tool.exe" not in body
    # each skill lists only its own files
    assert "private.md" not in body and "private.md" in run_tool(tool, "other")


@pytest.mark.parametrize(
    "file",
    [
        "../secret.md",
        "../other/private.md",
        "examples/../../secret.md",
        "/etc/passwd",
        str("/" + "etc/hosts"),
        "..",
        "examples/..",
        "..\\secret.md",
        "notes.md\x00.exe",
        "SKILL.md",
        "tool.exe",
        "examples",
        "missing.md",
        "",
    ],
)
def test_a_file_outside_the_skill_folder_or_of_another_kind_is_refused(tmp_path, file):
    tool = skill_with_files(tmp_path)

    result = run_tool(tool, "draw", file)

    assert result.startswith("Error:")
    assert "outside the skill" not in result and "another skill" not in result
    assert "examples/duck.svg, notes.md" in result


def test_a_link_that_leaves_the_skill_folder_is_refused(tmp_path):
    tool = skill_with_files(tmp_path)
    (tmp_path / "draw" / "link.md").symlink_to(tmp_path / "secret.md")

    result = run_tool(tool, "draw", "link.md")

    assert result.startswith("Error:") and "outside the skill" not in result
    assert "link.md" not in run_tool(tool, "draw")


def test_a_big_file_is_not_read(tmp_path):
    tool = skill_with_files(tmp_path)
    (tmp_path / "draw" / "big.txt").write_text("x" * 100_001)

    assert run_tool(tool, "draw", "big.txt").startswith("Error:")


def test_a_file_of_an_unknown_skill_names_the_valid_skills(tmp_path):
    tool = skill_with_files(tmp_path)

    assert "The skills are: draw, other" in run_tool(tool, "nope", "notes.md")


REALISTIC = ("product-shot", "latte-window", "interior-corner", "fruit-still-life", "car-studio")
STYLES = ("flat-explainer", "chalkboard", "paper-collage", "isometric", "poster", "icon-set", "infographic", "webgl")


def style_example(name):
    """(format, code) of the example under '## Example' in styles/<name>.md."""
    text = get_skill_registry().read_file("image", f"styles/{name}.md")
    match = re.search(r"```(svg|html|webgl)\n(.*?)```", text.split("## Example", 1)[1], flags=re.DOTALL)

    return match.group(1), match.group(2)


def test_the_image_skill_lists_its_styles_and_has_a_recipe_for_each():
    registry = get_skill_registry()
    body = registry.get("image").body

    expected = [f"styles/{name}.md" for name in STYLES] + ["styles/realism.md"]
    expected += [f"styles/realistic/{name}.md" for name in REALISTIC]
    assert registry.files("image") == sorted(expected)
    for name in STYLES:
        assert f"- {name}: " in body
    assert "load_skill('image', file='styles/<name>.md')" in body


@pytest.mark.parametrize("name", STYLES)
def test_a_style_recipe_is_small_and_complete(name):
    text = get_skill_registry().read_file("image", f"styles/{name}.md")
    format, code = style_example(name)

    assert len(text.encode()) < 5_000
    assert len(code.encode()) < 2_000
    for section in ("## Palette", "## Example", "## Common mistakes"):
        assert section in text
    assert re.search(r"#[0-9A-Fa-f]{6}", text)
    if format == "svg":
        # a drawing that is not well-formed XML would be refused by the renderer
        assert ElementTree.fromstring(code).tag.endswith("svg")
    if format == "webgl":
        # a page that draws once and says it is ready, with the provided three import
        assert "done()" in code and "from 'three'" in code and "requestAnimationFrame" not in code


def test_load_skill_gives_a_style_recipe():
    tool = ChatLoadSkillTool(registry=get_skill_registry())

    recipe = run_tool(tool, "image", "styles/poster.md")

    assert recipe.startswith("# Poster")
    assert "styles/poster.md" in run_tool(tool, "image")
    assert run_tool(tool, "image", "styles/../SKILL.md").startswith("Error:")
    assert run_tool(tool, "image", "styles/nope.md").startswith("Error:")


@pytest.mark.parametrize("name", REALISTIC)
def test_a_realistic_recipe_is_small_and_uses_the_kit(name):
    text = get_skill_registry().read_file("image", f"styles/realistic/{name}.md")
    code = re.search(r"```webgl\n(.*?)```", text, flags=re.DOTALL).group(1)

    assert len(text.encode()) < 6_000
    assert "from 'realism'" in code and "renderRealistic(" in code
    assert "requestAnimationFrame" not in code


def test_the_image_skill_routes_realistic_requests_and_is_honest():
    body = get_skill_registry().get("image").body
    rules = get_skill_registry().read_file("image", "styles/realism.md")

    assert "renderRealistic" in body and "not a photograph" in body
    assert "not a photograph" in rules
