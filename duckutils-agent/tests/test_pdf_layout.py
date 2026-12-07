"""Layout rules of the PDF translation, each one from a bug seen in a real paper."""
import asyncio
import json

import httpx
import pymupdf

from src.llm.providers import free_claude_code
from src.llm.types import ChatCompletionRequest, ChatMessage, ModelConfig, ModelProvider
from src.tools.pdf import layout, pdf_tools

ROMAN, BOLD, ITALIC = "tiro", "tibo", "tiit"
SENTENCE = "this is a plain line of running text that goes on and on for"


def write(page, x, y, *pieces, size=10):
    """Pieces are (text, font) or (text, font, size, raise)."""
    for text, font, *rest in pieces:
        piece_size, rise = rest if rest else (size, 0)
        page.insert_text((x, y - rise), text, fontname=font, fontsize=piece_size)
        x += pymupdf.get_text_length(text, fontname=font, fontsize=piece_size)


def texts(page) -> list[str]:
    return [block["text"] for block in layout.extract_page(page)["text_blocks"]]


def paragraph(text, size=10.0, bold=False, top=0.0) -> dict:
    return {"text": text, "size": size, "bold": bold, "bbox": [0, top, 100, top + size]}


def test_superscript_is_not_flattened():
    page = pymupdf.open().new_page()
    write(page, 50, 100, ("in the code we use the value 10", ROMAN), ("5", ROMAN, 7, 4),
          (" for every mask", ROMAN))
    assert "10^{5}" in texts(page)[0]


def test_inline_italic_and_bold_are_marked():
    page = pymupdf.open().new_page()
    write(page, 50, 100, ("we propose a ", ROMAN), ("semi-permeable", ITALIC),
          (" module to solve ", ROMAN), ("(P1)", BOLD), (" in this work", ROMAN))
    assert "<i>semi-permeable</i>" in texts(page)[0]
    assert "<b>(P1)</b>" in texts(page)[0]


def test_section_number_stays_and_title_is_translated():
    page = pymupdf.open().new_page()
    write(page, 50, 100, ("6", BOLD))
    write(page, 72, 100, ("EXPERIMENTS", BOLD))
    assert texts(page) == ["EXPERIMENTS"]


def test_table_is_left_alone():
    page = pymupdf.open().new_page()
    for row, y in enumerate((100, 112, 124)):
        for x, cell in ((50, f"Model-{row}"), (200, "4.20"), (300, "2.76")):
            write(page, x, y, (cell, ROMAN))
    assert texts(page) == []


def test_reference_list_ends_at_next_heading_even_without_the_word_appendix():
    pages = [{"text_blocks": [paragraph("REFERENCES", 11, True), paragraph("Koyama. 2019. Optuna.", 7)]},
             {"text_blocks": [paragraph("Shoaran. 2023. XTab.", 7), paragraph("WHY IS IT BETTER?", 11, True),
                              paragraph("The main difference is this.")]}]
    layout.drop_references(pages)
    assert [b["text"] for page in pages for b in page["text_blocks"]] == [
        "REFERENCES", "WHY IS IT BETTER?", "The main difference is this."]


def test_author_block_is_kept():
    pages = [{"text_blocks": [paragraph("A Title", 17, True, 20), paragraph("someone, a university", top=60),
                              paragraph("ABSTRACT", 11, True, 120), paragraph("We study this.", top=140)]}]
    layout.keep_authors(pages)
    assert [b["text"] for b in pages[0]["text_blocks"]] == ["A Title", "ABSTRACT", "We study this."]


def test_rebuild_replaces_text_and_keeps_drawings():
    doc = pymupdf.open()
    page = doc.new_page()
    write(page, 50, 100, (SENTENCE, ROMAN))
    page.draw_rect(pymupdf.Rect(50, 200, 300, 400))
    blocks = layout.extract_page(page)["text_blocks"]
    blocks[0]["translated_text"] = "đây là <i>bản dịch</i> tiếng Việt"
    layout.write_page(page, blocks)
    result = " ".join(page.get_text().split())
    assert "bản dịch" in result and "running text" not in result and "<i>" not in result
    assert len(page.get_drawings()) == 1


def test_only_wrong_paragraphs_are_asked_again():
    replies = ["[[1]] một\n[[2]] như 所示", "[[1]] hai"]
    sent = []

    class Provider:
        async def chat_completion(self, request):
            sent.append(request.messages[1].content)

            class Reply:
                choices = [{"message": {"content": replies[len(sent) - 1]}}]

            return Reply()

    result = asyncio.run(pdf_tools._translate_lines(["one", "two"], "en", "vi", Provider(), "model"))
    assert result == ["một", "hai"]
    assert "one" not in sent[1].rsplit("[[1]]", 1)[1]


def test_setting_refused_by_the_model_is_dropped():
    sent = []

    def handler(request):
        body = json.loads(request.content)
        sent.append("temperature" in body)
        if "temperature" in body:
            return httpx.Response(400, json={"error": {"message": "temperature is not supported"}})
        events = [{"type": "content_block_delta", "delta": {"type": "text_delta", "text": "xin chào"}},
                  {"type": "message_stop"}]
        return httpx.Response(200, text="".join(f"data: {json.dumps(e)}\n\n" for e in events))

    async def run():
        provider = free_claude_code.create_free_claude_code_provider(
            ModelConfig(provider=ModelProvider.FREE_CLAUDE_CODE, model="m"))
        provider._client = httpx.AsyncClient(base_url="http://test", transport=httpx.MockTransport(handler))
        response = await provider.chat_completion(ChatCompletionRequest(
            model="m", messages=[ChatMessage(role="user", content="hello")], temperature=0.3))
        await provider.close()
        return response.choices[0]["message"]["content"]

    assert asyncio.run(run()) == "xin chào"
    assert sent == [True, False]


def test_text_is_not_written_over_the_footnote_rule():
    page = pymupdf.open().new_page()
    write(page, 50, 100, (SENTENCE, ROMAN))
    page.draw_line((50, 108), (100, 108))
    assert layout.extract_page(page)["text_blocks"][0]["room"][3] <= 108.5


def test_heading_at_the_column_edge_does_not_grow_past_it():
    page = pymupdf.open().new_page()
    for y in (120, 132, 144):
        write(page, 50, y, (SENTENCE, ROMAN))
    right = 50 + pymupdf.get_text_length(SENTENCE, fontname=ROMAN, fontsize=10)
    width = pymupdf.get_text_length("A LONG HEADING", fontname=BOLD, fontsize=10)
    write(page, right - width + 1, 90, ("A LONG HEADING", BOLD))
    heading = [b for b in layout.extract_page(page)["text_blocks"] if b["bold"]][0]
    assert heading["room"][2] <= right + 2


def test_repeated_emphasized_terms_form_the_glossary():
    pages = [{"text_blocks": [{"text": "It is a <i>sure bet</i> here, and <i>one time</i>."},
                              {"text": "A sure bet again. The sure bet."}]}]
    assert pdf_tools._repeated_terms(pages) == ["sure bet"]


def test_running_header_title_is_translated_and_the_venue_kept():
    page = pymupdf.open().new_page()
    write(page, 50, 40, ("A study of the things that we measure", ROMAN))
    write(page, 400, 40, ("KDD 2024, Aug 25-29, Barcelona, Spain", ROMAN))
    blocks = layout.extract_page(page)["text_blocks"]
    assert [b["text"] for b in blocks] == ["A study of the things that we measure"]
    assert 390 <= blocks[0]["room"][2] <= 397  # free space up to the venue


def test_name_split_over_two_lines_gets_no_space():
    page = pymupdf.open().new_page()
    write(page, 50, 100, ("We compare our model with the FT-", ROMAN))
    write(page, 50, 112, ("Transformer on all of the small datasets.", ROMAN))
    assert "FT-Transformer" in layout.extract_page(page)["text_blocks"][0]["text"]


def test_translation_keeps_the_first_capital():
    assert pdf_tools._keep_capital("<b>Feature Importance.</b> We", "<b>tầm quan trọng.</b>") == "<b>Tầm quan trọng.</b>"
    assert pdf_tools._keep_capital("feature importance", "tầm quan trọng") == "tầm quan trọng"
