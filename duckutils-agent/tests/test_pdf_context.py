"""What earlier and related parts of a document add to requests, with fake models."""

import asyncio
import re

from src.services.pdf_translation.translation.line_translator import LineTranslator
from src.services.pdf_translation.translation.name_record import NameRecord
from src.services.pdf_translation.translation.page_translator import PdfTranslator
from src.services.pdf_translation.translation.relations import Relations


class EchoProvider:
    """Translates "x" as "vi x" and finds the name Alice; records what it was sent."""

    def __init__(self):
        self.systems = []

    async def chat_completion(self, request):
        system, user = request.messages[0].content, request.messages[1].content
        if "List the proper nouns" in system:
            content = "Alice => Alice\nNobody => Nobody"
        else:
            self.systems.append(system)
            parts = re.split(r"\[\[(\d+)\]\]", user.split("Paragraphs:", 1)[1])
            content = "\n".join(f"[[{n}]] vi {t.strip()}" for n, t in zip(parts[1::2], parts[2::2]))
        await asyncio.sleep(0)

        class Reply:
            choices = [{"message": {"content": content}}]

        return Reply()


def pages(*texts):
    return [
        {
            "page_num": number,
            "text_blocks": [
                {
                    "text": text,
                    "lines": [],
                    "bold": False,
                    "size": 10,
                    "room": [0, 0, 500, 100],
                    "serif": True,
                    "color": 0,
                    "align": "left",
                    "indent": 0,
                    "italic": False,
                    "citation_color": None,
                    "line_height": 1.2,
                }
            ],
        }
        for number, text in enumerate(texts, 1)
    ]


def translate(provider, document, **options):
    translator = PdfTranslator(
        provider,
        "model",
        "en",
        "vi",
        concurrency=4,
        **options,
    )
    return asyncio.run(translator.translate_pages(document))


def test_optional_records_are_off_by_default():
    provider = EchoProvider()
    translate(provider, pages("Alice met them", "then Alice left"))
    assert not any(
        "## Earlier" in s or "## Names" in s or "## Related" in s for s in provider.systems
    )


def test_memory_sends_earlier_pairs_in_page_order():
    provider = EchoProvider()
    translate(provider, pages("first page text", "second page text"), memory=True)
    assert "## Earlier" not in provider.systems[0]
    assert "Source: first page text\nTranslation: vi first page text" in provider.systems[1]


def test_name_is_sent_only_where_it_appears():
    provider = EchoProvider()
    translate(
        provider,
        pages("Alice met them", "nothing here", "then Alice left"),
        memory=True,
        name_record=True,
    )
    assert "- Alice => Alice" not in provider.systems[1]
    assert "- Alice => Alice" in provider.systems[2]


def test_name_keeps_its_first_translation():
    class Provider:
        replies = iter(["Alice => A-li-xơ", "Alice => Alice"])

        async def chat_completion(self, request):
            content = next(self.replies)

            class Reply:
                choices = [{"message": {"content": content}}]

            return Reply()

    record = NameRecord(LineTranslator(Provider(), "model", "en", "vi"))
    asyncio.run(record.learn(["Alice"], ["A-li-xơ"]))
    asyncio.run(record.learn(["Alice"], ["Alice"]))
    assert record.names == {"Alice": "A-li-xơ"}


def test_reference_brings_its_caption_and_heading():
    blocks = [
        {
            "text": "Results",
            "bold": True,
            "lines": [1],
        },
        {"text": "We compare them in Table 2."},
        {
            "text": "Table 2: Error of each model.",
            "bold": False,
        },
    ]
    note = Relations([{"text_blocks": blocks}]).note(["We compare them in Table 2."])
    assert "Section: Results" in note and "Table 2: Error of each model." in note
