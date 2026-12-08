"""Finds the areas of a page that must not be translated, with a layout detection model.

The model is PP-DocLayout_plus-L (PaddlePaddle, Apache-2.0) in ONNX form. It only adds to what
the reading rules already leave alone.
"""

from functools import lru_cache
from pathlib import Path

import pymupdf

from src.core.logging import get_logger

logger = get_logger(__name__)

_LABELS = (
    "paragraph_title image text number abstract content figure_title formula table reference doc_title "
    "footnote header algorithm footer seal chart formula_number aside_text reference_content"
).split()
_PROTECTED = {"image", "table", "chart", "formula", "formula_number", "algorithm", "seal"}
_SIDE = 800  # the picture size the model takes
_THRESHOLD = 0.5


class LayoutDetector:
    """Call from outside: load, protected."""

    def __init__(self, session):
        self.session = session

    @staticmethod
    @lru_cache
    def load(model_path: str) -> "LayoutDetector | None":
        """None, with a warning, if the model cannot be used: the rules then work alone."""
        if not Path(model_path).is_file():
            logger.warning("layout_model_missing", path=model_path)
            return None
        try:
            import onnxruntime

            return LayoutDetector(
                onnxruntime.InferenceSession(model_path, providers=["CPUExecutionProvider"])
            )
        except Exception as exc:
            logger.warning("layout_model_failed", error=str(exc) or type(exc).__name__)
            return None

    def protected(self, page: pymupdf.Page) -> list[pymupdf.Rect]:
        """Boxes, in PDF points, of what is not running text."""
        import numpy

        width, height = page.rect.width, page.rect.height
        picture = page.get_pixmap(matrix=pymupdf.Matrix(_SIDE / width, _SIDE / height), alpha=False)
        pixels = numpy.zeros((_SIDE, _SIDE, 3), numpy.float32)
        drawn = numpy.frombuffer(picture.samples, numpy.uint8).reshape(
            picture.height, picture.width, 3
        )
        drawn = drawn[:_SIDE, :_SIDE]  # rounding can add or drop a row
        pixels[: drawn.shape[0], : drawn.shape[1]] = drawn / 255.0
        found = self.session.run(
            None,
            {
                "image": pixels.transpose(2, 0, 1)[None],
                "im_shape": numpy.array([[_SIDE, _SIDE]], numpy.float32),
                "scale_factor": numpy.array([[_SIDE / height, _SIDE / width]], numpy.float32),
            },
        )[0]
        return [
            pymupdf.Rect(*map(float, row[2:6]))
            for row in found
            if row[1] > _THRESHOLD and _LABELS[int(row[0])] in _PROTECTED
        ]
