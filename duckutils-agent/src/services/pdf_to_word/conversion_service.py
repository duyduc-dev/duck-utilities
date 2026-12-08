"""Turns a PDF into an editable Word file."""

import asyncio
import json
import sys
from pathlib import Path

from src.core.config import Settings, get_settings
from src.core.exceptions import ValidationError
from src.services.pdf_translation.temp_folder import new_folder

APP_ROOT = Path(__file__).resolve().parents[3]


class PdfToWordService:
    """Call from outside: convert."""

    def __init__(self, settings: Settings | None = None):
        self.settings = settings or get_settings()

    async def convert(self, local_pdf_path: str, source_language: str = "auto") -> dict:
        output_path = new_folder() / f"{Path(local_pdf_path).stem}.docx"

        # its own process: conversion is heavy, and PyMuPDF must not be shared between threads
        process = await asyncio.create_subprocess_exec(
            sys.executable,
            "-m",
            "src.services.pdf_to_word.converter",
            str(Path(local_pdf_path).resolve()),
            str(output_path),
            source_language,
            cwd=APP_ROOT,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        try:
            stdout, stderr = await asyncio.wait_for(
                process.communicate(), self.settings.pdf_to_word_timeout_seconds
            )
        except TimeoutError:
            raise ValidationError("Converting this PDF took too long.") from None
        finally:
            if process.returncode is None:  # cancelled or too slow
                process.kill()

        lines = stdout.decode(errors="replace").strip().splitlines()
        if process.returncode != 0 or not lines:
            last_words = stderr.decode(errors="replace").strip()[-500:]
            raise RuntimeError(f"The converter stopped unexpectedly: {last_words}")

        result = json.loads(lines[-1])
        if "error" in result:
            raise ValidationError(result["error"])
        return {
            "output_path": str(output_path),
            **result,
        }
