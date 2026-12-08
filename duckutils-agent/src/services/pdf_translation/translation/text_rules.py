"""Checks and small conversions on text; no model involved."""

import re

from src.services.pdf_translation.layout.model import Page

_LANGUAGES = {
    "auto": "the language of the text",
    "de": "German",
    "en": "English",
    "es": "Spanish",
    "fr": "French",
    "ja": "Japanese",
    "ko": "Korean",
    "vi": "Vietnamese",
    "zh": "Chinese",
}
_FIRST_LETTER = re.compile(r"^((?:<[^>]+>|\W)*)(\w)")
_CJK = re.compile("[\u3040-\u30ff\u4e00-\u9fff]")
_STYLE_TAG = re.compile(r"</?[bi]>")


class TextRules:
    @staticmethod
    def language_name(code: str) -> str:
        return _LANGUAGES.get(code.lower(), code)

    @staticmethod
    def keep_capital(source: str, translation: str) -> str:
        """A paragraph that starts with a capital keeps one, whatever the glossary's spelling."""
        first = _FIRST_LETTER.match(source)
        if not first or not first[2].isupper():
            return translation
        return _FIRST_LETTER.sub(lambda m: m[1] + m[2].upper(), translation, count=1)

    @staticmethod
    def looks_wrong(source: str, translation: str, target_language: str) -> bool:
        """Stray Chinese or Japanese characters, or a long paragraph left as it was."""
        expects_cjk = target_language.lower().startswith(("zh", "ja", "chinese", "japanese"))
        if not expects_cjk and _CJK.search(translation) and not _CJK.search(source):
            return True
        return len(source.split()) > 8 and translation == " ".join(source.split())

    @staticmethod
    def marks(text: str) -> list[str]:
        """Citations and scripts, which a shorter translation must not lose."""
        return sorted(re.findall(r"\[\d[\d,\s]*\]|[\^_]\{[^{}]*\}", text))

    @staticmethod
    def mentions(text: str, term: str) -> bool:
        """Whether the term is in the text as whole words, whatever the case."""
        return bool(re.search(rf"(?<!\w){re.escape(term)}(?!\w)", text, re.IGNORECASE))

    @staticmethod
    def quality(pages: list[Page], glossary: dict[str, str]) -> dict[str, int]:
        """Counts to compare one run with another. They say nothing about fluency."""
        counts = {
            "paragraphs": 0,
            "untranslated": 0,
            "term_uses": 0,
            "terms_not_followed": 0,
        }
        for block in (
            block for page in pages for block in page["text_blocks"] if block["text"].strip()
        ):
            source = TextRules.strip_styles(block["text"])
            translation = TextRules.strip_styles(block.get("translated_text", ""))
            counts["paragraphs"] += 1
            if not translation or (
                len(source.split()) > 8 and translation == " ".join(source.split())
            ):
                counts["untranslated"] += 1
                continue
            for term, wording in glossary.items():
                if TextRules.mentions(source, term):
                    counts["term_uses"] += 1
                    counts["terms_not_followed"] += wording.casefold() not in translation.casefold()
        return counts

    @staticmethod
    def plain_text(page: Page) -> str:
        return TextRules.strip_styles(" ".join(block["text"] for block in page["text_blocks"]))

    @staticmethod
    def strip_styles(text: str) -> str:
        return _STYLE_TAG.sub("", text)
