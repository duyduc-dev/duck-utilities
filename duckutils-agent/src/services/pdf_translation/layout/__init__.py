"""Read translatable paragraphs from a PDF and write translations back in the same place.

Only the paragraph text is replaced. Images, drawings, tables, figure labels, formulas,
references and rotated text are never touched. Use PageReader and PageWriter from outside.
"""

from src.services.pdf_translation.layout.detector import LayoutDetector
from src.services.pdf_translation.layout.ocr import ScannedPageReader
from src.services.pdf_translation.layout.reader import PageReader
from src.services.pdf_translation.layout.writer import PageWriter
from src.services.pdf_translation.layout.model import Page, Paragraph

__all__ = ["LayoutDetector", "Page", "PageReader", "PageWriter", "Paragraph", "ScannedPageReader"]
