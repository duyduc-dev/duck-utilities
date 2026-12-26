"""Everything the agents need from the outside world, built once at startup (see main.py).

Services own storage/provider I/O; agents receive the services they need here.
"""

from dataclasses import dataclass
from typing import Any

from src.core.config import Settings
from src.llm import LLMFactory


@dataclass(frozen=True)
class AppDeps:
    settings: Settings
    llm: LLMFactory | None = None  # only the chat agent uses it
    claude: Any = None  # the ClaudeHeadlessChatService shared with the MCP server; the chat agent only
