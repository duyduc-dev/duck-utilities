"""Working folders for the files of one run."""

import tempfile
from pathlib import Path


def new_folder() -> Path:
    """A new temporary folder, so two runs cannot overwrite each other's files."""
    temp_dir = Path(tempfile.gettempdir()) / "pdf_translation"
    temp_dir.mkdir(parents=True, exist_ok=True)
    return Path(tempfile.mkdtemp(dir=temp_dir))
