"""The skills of the chat: instructions the model loads only when a task needs them.

One folder for each skill in this folder (`image/`), with a `SKILL.md` inside. The file starts with a
small frontmatter and then the text the model gets from `load_skill`:

    ---
    name: image
    description: one line: when to use the skill
    ---
    The body.

The name is the folder name (letters, digits, `_` and `-`). The folder may hold more text files that the
body refers to; the model reads them with `load_skill(name, file)`, and only from inside that folder. A
skill that is not valid stops the start of the server: a skill is part of the code, so a broken one is
a bug.
"""

import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

SKILLS_FOLDER = Path(__file__).parent

SKILL_FILE = "SKILL.md"
# the extra files a skill may hold: text only, and small
_READABLE_SUFFIXES = {".md", ".txt", ".json", ".csv", ".svg", ".html", ".css"}
_MAX_FILE_BYTES = 100_000
_NAME = re.compile(r"^[a-z][a-z0-9_-]{0,31}$")
_FRONTMATTER_KEYS = {"name", "description"}
_MAX_DESCRIPTION_CHARACTERS = 200


class SkillError(Exception):
    """A skill file is not valid."""


@dataclass(frozen=True)
class Skill:
    name: str
    description: str
    body: str
    folder: Path


class SkillRegistry:
    """Call from outside: names, descriptions, get. Loads the folder once, when it is made."""

    def __init__(self, folder: Path = SKILLS_FOLDER):
        self._skills: dict[str, Skill] = {}
        for path in sorted(folder.glob(f"*/{SKILL_FILE}")):
            skill = self._read(path)
            if skill.name in self._skills:
                raise SkillError(f"{path.parent.name}: the skill {skill.name!r} exists twice")

            self._skills[skill.name] = skill

    @property
    def names(self) -> list[str]:
        return sorted(self._skills)

    def descriptions(self) -> list[tuple[str, str]]:
        """(name, description) of each skill, by name: the list the system prompt shows."""
        return [(name, self._skills[name].description) for name in self.names]

    def get(self, name: str) -> Skill | None:
        return self._skills.get(name)

    def read_file(self, name: str, file: str) -> str | None:
        """The text of a file inside the folder of skill `name`; None when it is not there or not allowed.

        Only a plain relative path to a small text file of that folder: `..`, absolute paths and links
        that leave the folder give None.
        """
        skill = self.get(name)
        if skill is None or not file or "\x00" in file:
            return None

        folder = skill.folder.resolve()
        path = (folder / file).resolve()
        # resolve() follows links, so a link to a file outside the folder is outside too
        if not path.is_relative_to(folder) or path.name == SKILL_FILE:
            return None
        if path.suffix.lower() not in _READABLE_SUFFIXES or not path.is_file():
            return None
        if path.stat().st_size > _MAX_FILE_BYTES:
            return None

        return path.read_text(encoding="utf-8", errors="replace")

    def files(self, name: str) -> list[str]:
        """The extra files of skill `name`, as paths inside its folder, for the model that asks for one."""
        skill = self.get(name)
        if skill is None:
            return []

        folder = skill.folder
        return sorted(
            str(path.relative_to(folder))
            for path in folder.rglob("*")
            if path.is_file()
            and path.name != SKILL_FILE
            and path.suffix.lower() in _READABLE_SUFFIXES
            and self.read_file(name, str(path.relative_to(folder))) is not None
        )

    @staticmethod
    def _read(path: Path) -> Skill:
        lines = path.read_text(encoding="utf-8").splitlines()
        if not lines or lines[0].strip() != "---":
            raise SkillError(f"{path.parent.name}: the file must start with a --- frontmatter")

        try:
            end = lines.index("---", 1)
        except ValueError:
            raise SkillError(f"{path.parent.name}: the frontmatter has no closing ---") from None

        fields = {}
        for line in lines[1:end]:
            key, separator, value = line.partition(":")
            key = key.strip()
            if not separator or key not in _FRONTMATTER_KEYS or key in fields:
                raise SkillError(f"{path.parent.name}: the frontmatter line {line!r} is not valid")

            fields[key] = value.strip()

        name = fields.get("name", "")
        description = fields.get("description", "")
        body = "\n".join(lines[end + 1 :]).strip()
        if not _NAME.match(name) or name != path.parent.name:
            raise SkillError(f"{path.parent.name}: the name {name!r} must be the folder name, a-z 0-9 _ -")

        if not description or len(description) > _MAX_DESCRIPTION_CHARACTERS:
            raise SkillError(
                f"{path.parent.name}: the description must be one line of 1 to "
                f"{_MAX_DESCRIPTION_CHARACTERS} characters"
            )

        if not body:
            raise SkillError(f"{path.parent.name}: the skill has no text")

        return Skill(name=name, description=description, body=body, folder=path.parent)


@lru_cache(maxsize=1)
def get_skill_registry() -> SkillRegistry:
    """The registry of the skills that ship with the agent, loaded once."""
    return SkillRegistry()
