"""Everything the agents need from the outside world, built once at startup (see main.py).

Services own storage/provider I/O; agents receive the services they need here.
"""

from dataclasses import dataclass

from src.core.config import Settings


@dataclass(frozen=True)
class AppDeps:
    settings: Settings
