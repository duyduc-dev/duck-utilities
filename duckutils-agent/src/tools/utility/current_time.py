"""The tool a model calls to know the date and time now."""

from datetime import datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field

from src.tools.registry import register


class CurrentTimeInput(BaseModel):
    timezone: str = Field(
        default="UTC",
        max_length=64,
        description="IANA time zone name, e.g. 'Asia/Ho_Chi_Minh'",
    )


class CurrentTimeTool(BaseTool):
    name: str = "current_time"
    description: str = (
        "Get the current date, time and weekday. The model cannot know them by itself."
    )
    args_schema: type[BaseModel] = CurrentTimeInput

    async def _arun(self, timezone: str = "UTC") -> str:
        try:
            now = datetime.now(ZoneInfo(timezone))
        except (ZoneInfoNotFoundError, ValueError):
            return f"Unknown time zone '{timezone}'. Use an IANA name such as 'Asia/Ho_Chi_Minh'."

        return f"{now.strftime('%A')}, {now.isoformat(timespec='seconds')} ({timezone})"

    def _run(self, timezone: str = "UTC") -> str:
        raise NotImplementedError("use ainvoke")


register(CurrentTimeTool())
