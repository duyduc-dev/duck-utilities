"""The fonts translations are written with."""

from functools import lru_cache
from pathlib import Path

import pymupdf

from src.core.logging import get_logger

logger = get_logger(__name__)
# (folder, file names for regular, bold, italic, bold italic). First complete family wins.
_FAMILIES = {
    "serif": [
        (
            "/usr/share/fonts/truetype/liberation2",
            "LiberationSerif-{}.ttf",
            ("Regular", "Bold", "Italic", "BoldItalic"),
        ),
        ("/mnt/c/Windows/Fonts", "{}.ttf", ("times", "timesbd", "timesi", "timesbi")),
        ("C:/Windows/Fonts", "{}.ttf", ("times", "timesbd", "timesi", "timesbi")),
        (
            "/usr/share/fonts/truetype/dejavu",
            "DejaVuSerif{}.ttf",
            ("", "-Bold", "-Italic", "-BoldItalic"),
        ),
    ],
    "sans": [
        (
            "/usr/share/fonts/truetype/liberation2",
            "LiberationSans-{}.ttf",
            ("Regular", "Bold", "Italic", "BoldItalic"),
        ),
        ("/mnt/c/Windows/Fonts", "{}.ttf", ("arial", "arialbd", "ariali", "arialbi")),
        ("C:/Windows/Fonts", "{}.ttf", ("arial", "arialbd", "ariali", "arialbi")),
        (
            "/usr/share/fonts/truetype/dejavu",
            "DejaVuSans{}.ttf",
            ("", "-Bold", "-Oblique", "-BoldOblique"),
        ),
    ],
}


class Fonts:
    """The fonts translations are written with."""

    @staticmethod
    @lru_cache
    def load(kind: str) -> tuple[str, pymupdf.Archive | None]:
        """CSS and font files for "serif" or "sans". Falls back to MuPDF's own fonts."""
        for folder, pattern, names in _FAMILIES[kind]:
            files = [pattern.format(name) for name in names]
            present = [f for f in files if (Path(folder) / f).is_file()]
            if not present or files[0] not in present:
                continue
            css = "".join(
                f"@font-face {{font-family: doc; src: url({file if file in present else files[0]});"
                f" font-weight: {weight}; font-style: {style};}}"
                for file, weight, style in zip(
                    files,
                    ("normal", "bold", "normal", "bold"),
                    ("normal", "normal", "italic", "italic"),
                )
            )
            archive = pymupdf.Archive()
            for file in present:
                archive.add((Path(folder) / file).read_bytes(), file)
            return css, archive
        logger.warning("pdf_font_missing", kind=kind)
        return "", None
