"""load_skill for the chat: gives the model the instructions of one skill (see src/skills)."""

from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field

from src.skills.skill_registry import SkillRegistry


class LoadSkillInput(BaseModel):
    name: str = Field(
        min_length=1,
        max_length=32,
        description="The name of the skill, as listed in the system prompt",
    )
    file: str | None = Field(
        default=None,
        max_length=200,
        description="A file of the skill that its text refers to; leave out to load the skill itself",
    )


class ChatLoadSkillTool(BaseTool):
    name: str = "load_skill"
    description: str = "Load the instructions of a skill (listed in the system prompt) before you do a task it covers. Call it once: do not load a skill again when its text is already in the conversation."
    args_schema: type[BaseModel] = LoadSkillInput
    registry: SkillRegistry

    async def _arun(self, name: str, file: str | None = None) -> str:
        name = name.strip()
        skill = self.registry.get(name)
        if skill is None:
            valid = ", ".join(self.registry.names)

            return f"Error: there is no skill named {name!r}. The skills are: {valid}."

        files = self.registry.files(name)
        if file is None:
            if not files:
                return skill.body

            return f"{skill.body}\n\nMore files of this skill (load_skill with file): {', '.join(files)}"

        text = self.registry.read_file(name, file.strip())
        if text is None:
            available = ", ".join(files) or "none"

            return f"Error: the skill {name!r} has no file {file!r}. Its files are: {available}."

        return text

    def _run(self, **arguments) -> str:
        raise NotImplementedError("use ainvoke")
