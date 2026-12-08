"""The text of lines and spans, with their bold, italic and script marks."""

import re

_BOLD, _ITALIC, _SERIF = 16, 2, 4


class SpanText:
    """The text of lines and spans, with their bold, italic and script marks."""

    @staticmethod
    def text(line) -> str:
        return "".join(span["text"] for span in line["spans"])

    @staticmethod
    def plain(text: str) -> str:
        return re.sub(r"</?[bi]>|\*\*", "", text).strip()

    @staticmethod
    def is_bold(span) -> bool:
        return bool(span["flags"] & _BOLD) or bool(re.search(r"Medi|Bold|CMBX", span["font"]))

    @staticmethod
    def is_italic(span) -> bool:
        return bool(span["flags"] & _ITALIC) or bool(re.search(r"Ital|Obli|CMTI", span["font"]))

    @staticmethod
    def join(lines: list, style=lambda span: "") -> str:
        """Join wrapped lines into one string, undoing hyphenation."""
        text = ""
        for line in lines:
            part = SpanText._marked_text(line, style).strip()
            hyphen = re.search(r"-(</[bi]>)?$", text)
            if hyphen and re.sub(r"^<[bi]>", "", part)[:1].islower():
                text = text[: hyphen.start()] + (hyphen[1] or "") + part
            elif hyphen and text[: hyphen.start()][-1:].isalnum():  # a name such as FT-Transformer
                text += part
            elif text.endswith(":") and part.startswith("//"):
                text += part
            elif part.startswith(("^{", "_{")):  # a script stored apart from its symbol
                text += part
            else:
                text = f"{text} {part}".strip()
        text = re.sub(r"</([bi])>(\s*)<\1>", r"\2", text)  # one run over several lines
        for mark in ("^", "_"):  # one script cut into pieces
            pieces = re.compile(re.escape(mark) + r"\{([^{}]*)\}\s*" + re.escape(mark) + r"\{")
            while pieces.search(text):
                text = pieces.sub(lambda m: f"{m.re.pattern[1]}{{{m[1]}", text)
        text = re.sub(r"(\^\{[^{}]*\})\s*(_\{[^{}]*\})", r"\2\1", text)  # z_{1}^{(0)}
        return " ".join(text.split())

    @staticmethod
    def _marked_text(line, style=lambda span: "") -> str:
        """Line text with its marks: ^{..} and _{..} for raised and lowered parts, so 10^{5} is not
        "105", and <b>, <i> around words that differ from the rest of the paragraph."""
        size = max(s["size"] for s in line["spans"])
        full = [s for s in line["spans"] if s["size"] >= 0.9 * size and s.get("origin")]
        baseline = max(full, key=lambda s: len(s["text"]))["origin"][1] if full else None
        parts: list[list] = []  # [style, script, text], equal neighbors are joined
        for span in line["spans"]:
            script = ""
            if (
                baseline is not None
                and span.get("origin")
                and span["size"] <= 0.85 * size
                and span["text"].strip()
            ):
                shift = span["origin"][1] - baseline
                script = "^" if shift < -0.15 * size else "_" if shift > 0.08 * size else ""
            key = style(span) if span["text"].strip() else (parts[-1][0] if parts else "")
            if parts and parts[-1][:2] == [key, script]:
                parts[-1][2] += span["text"]
            else:
                parts.append([key, script, span["text"]])

        runs: list[list] = []  # [style, text]
        for key, script, text in parts:
            if script:
                text = f"{script}{{{text.strip()}}}" + (" " if text.endswith(" ") else "")
            if runs and runs[-1][0] == key:
                runs[-1][1] += text
            else:
                runs.append([key, text])

        result = ""
        for key, text in runs:
            word = text.strip()
            if (
                key and len(re.findall(r"\w", word)) >= 2 and re.search(r"[^\W\d_]", word)
            ):  # "(P1)" too
                text = text.replace(word, f"<{key}>{word}</{key}>", 1)
            result += text
        return result
