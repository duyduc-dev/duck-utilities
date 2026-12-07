"""Let Alembic read folder migrations: versions/<name>/main.py.

Overrides the private `Script._from_path`, so recheck this after upgrading Alembic.
"""

import importlib
import sys
from pathlib import Path
from types import ModuleType

from alembic.script.base import Script

_load_file = Script._from_path.__func__


def _from_path(cls, scriptdir, path):
    path = Path(path)
    folder = path.parent
    # Flat files directly in versions/ keep Alembic's normal behaviour
    if folder.name == "versions":
        return _load_file(cls, scriptdir, path)
    # In a folder, only main.py is a migration; the other files are its imports
    if path.name != "main.py":
        return None
    # Register the folder as a package so main.py can use relative imports
    name = f"migration_{folder.name}"
    package = ModuleType(name)
    package.__path__ = [str(folder)]
    sys.modules[name] = package
    module = importlib.import_module(f"{name}.main")
    return cls(module, module.revision, path)


def enable_folder_migrations() -> None:
    Script._from_path = classmethod(_from_path)
