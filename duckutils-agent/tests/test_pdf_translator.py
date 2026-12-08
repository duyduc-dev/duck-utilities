"""What is asked of the model while translating, with fake models."""

import asyncio
import json

import httpx
import pymupdf
import pytest

from src.llm.providers import free_claude_code
from src.core.exceptions import ValidationError
from src.llm.types import ChatCompletionRequest, ChatMessage, ModelConfig, ModelProvider
from src.services.pdf_translation.document_service import PdfDocumentService
from src.services.pdf_translation.layout import PageReader, PageWriter
from src.services.pdf_translation.translation.glossary import GlossaryBuilder
from src.services.pdf_translation.translation.line_translator import LineTranslator
from src.services.pdf_translation.translation.page_translator import PdfTranslator
from src.services.pdf_translation.translation.text_rules import TextRules
from tests.test_pdf_layout import BOLD, ROMAN, write


def test_only_wrong_paragraphs_are_asked_again():
    replies = ["[[1]] một\n[[2]] như 所示", "[[1]] hai"]
    sent = []

    class Provider:
        async def chat_completion(self, request):
            sent.append(request.messages[1].content)

            class Reply:
                choices = [{"message": {"content": replies[len(sent) - 1]}}]

            return Reply()

    result = asyncio.run(LineTranslator(Provider(), "model", "en", "vi").translate(["one", "two"]))
    assert result == ["một", "hai"]
    assert "one" not in sent[1].rsplit("[[1]]", 1)[1]


def test_setting_refused_by_the_model_is_dropped():
    sent = []

    def handler(request):
        body = json.loads(request.content)
        sent.append("temperature" in body)
        if "temperature" in body:
            return httpx.Response(400, json={"error": {"message": "temperature is not supported"}})
        events = [
            {
                "type": "content_block_delta",
                "delta": {
                    "type": "text_delta",
                    "text": "xin chào",
                },
            },
            {"type": "message_stop"},
        ]
        return httpx.Response(200, text="".join(f"data: {json.dumps(e)}\n\n" for e in events))

    async def run():
        provider = free_claude_code.create_free_claude_code_provider(
            ModelConfig(
                provider=ModelProvider.FREE_CLAUDE_CODE,
                model="m",
            )
        )
        provider._client = httpx.AsyncClient(
            base_url="http://test", transport=httpx.MockTransport(handler)
        )
        response = await provider.chat_completion(
            ChatCompletionRequest(
                model="m",
                messages=[
                    ChatMessage(
                        role="user",
                        content="hello",
                    )
                ],
                temperature=0.3,
            )
        )
        await provider.close()
        return response.choices[0]["message"]["content"]

    assert asyncio.run(run()) == "xin chào"
    assert sent == [True, False]


def test_repeated_emphasized_terms_form_the_glossary():
    pages = [
        {
            "text_blocks": [
                {"text": "It is a <i>sure bet</i> here, and <i>one time</i>."},
                {"text": "A sure bet again. The sure bet."},
            ]
        }
    ]
    assert GlossaryBuilder._repeated_terms(pages) == ["sure bet"]


def test_translation_keeps_the_first_capital():
    assert (
        TextRules.keep_capital("<b>Feature Importance.</b> We", "<b>tầm quan trọng.</b>")
        == "<b>Tầm quan trọng.</b>"
    )
    assert TextRules.keep_capital("feature importance", "tầm quan trọng") == "tầm quan trọng"


def test_common_terms_must_be_in_the_document():
    class Provider:
        async def chat_completion(self, request):
            class Reply:
                choices = [
                    {
                        "message": {
                            "content": "rotation => phép quay\n- Mix Tuned => Mix Tuned\nmissing => không có\nnoise"
                        }
                    }
                ]

            return Reply()

    pages = [{"text_blocks": [{"text": "The <b>rotation</b> of Mix Tuned data. " * 300}]}]
    terms = asyncio.run(
        GlossaryBuilder(LineTranslator(Provider(), "model", "en", "vi"))._common_terms(pages)
    )
    assert terms == {
        "rotation": "phép quay",
        "Mix Tuned": "Mix Tuned",
    }


class FakeProvider:
    def __init__(self, reply):
        self.reply, self.requests = reply, []

    async def chat_completion(self, request):
        self.requests.append(request)

        class Reply:
            choices = [{"message": {"content": self.reply}}]

        return Reply()


@pytest.mark.parametrize("language, calls", [("ja", 1), ("zh", 1), ("vi", 2)])
def test_chinese_characters_are_wrong_only_in_other_languages(language, calls):
    provider = FakeProvider("[[1]] 結果")
    asyncio.run(LineTranslator(provider, "model", "en", language).translate(["Results"]))
    assert len(provider.requests) == calls


def test_neighboring_text_is_sent_as_context():
    provider = FakeProvider("[[1]] giữa")
    asyncio.run(
        LineTranslator(provider, "model", "en", "vi").translate(
            ["middle"], context=("the <b>start</b>", "the end")
        )
    )
    prompt = provider.requests[0].messages[1].content
    assert "Before: the start" in prompt and "After: the end" in prompt


def test_pdf_without_text_is_refused(tmp_path):
    path = tmp_path / "scanned.pdf"
    document = pymupdf.open()
    document.new_page()
    document.save(path)
    with pytest.raises(ValidationError, match="Scanned pages"):
        asyncio.run(PdfDocumentService().extract(str(path)))


def test_long_document_is_summarized_for_every_request():
    provider = FakeProvider("[[1]] về bảng")
    translator = PdfTranslator(provider, "model", "en", "vi", batch_chars=20)
    assert asyncio.run(translator._summary([{"text_blocks": [{"text": "short"}]}])) == ""
    translator.lines.summary = asyncio.run(
        translator._summary([{"text_blocks": [{"text": "a study of tabular data models"}]}])
    )
    asyncio.run(translator.lines.translate(["tables"]))
    assert "## About the document" in provider.requests[-1].messages[0].content


def test_quality_counts_untranslated_text_and_ignored_terms():
    blocks = [
        {
            "text": "a <b>sure bet</b>",
            "translated_text": "chắc chắn",
        },
        {
            "text": "the sure bet",
            "translated_text": "cửa khác",
        },
        {
            "text": "left alone",
            "translated_text": "",
        },
    ]
    assert TextRules.quality([{"text_blocks": blocks}], {"sure bet": "chắc chắn"}) == {
        "paragraphs": 3,
        "untranslated": 1,
        "term_uses": 2,
        "terms_not_followed": 1,
    }


@pytest.mark.parametrize(
    "reply, kept", [("[[1]] ngắn [3]", "ngắn [3]"), ("[[1]] mất trích dẫn", None)]
)
def test_translation_too_long_for_its_place_is_shortened(reply, kept):
    page = pymupdf.open().new_page()
    write(page, 50, 100, ("A short line of ordinary text [3]", ROMAN))
    write(page, 50, 112, ("another block right below it here", BOLD))
    blocks = PageReader.extract_page(page)["text_blocks"]
    long = "một bản dịch rất dài [3] " * 12
    blocks[0]["translated_text"] = long
    assert list(PageWriter.crowded(blocks)) == [0]
    asyncio.run(PdfTranslator(FakeProvider(reply), "model", "en", "vi")._shorten(blocks))
    assert blocks[0]["translated_text"] == (kept or long).replace("ngắn", "Ngắn")
