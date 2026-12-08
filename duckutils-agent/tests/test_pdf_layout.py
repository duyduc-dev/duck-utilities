"""Layout rules of the PDF translation, each one from a bug seen in a real paper."""

import pymupdf

from src.services.pdf_translation.layout import PageReader, PageWriter, Paragraph

ROMAN, BOLD, ITALIC = "tiro", "tibo", "tiit"
SENTENCE = "this is a plain line of running text that goes on and on for"


def write(page, x, y, *pieces, size=10):
    """Pieces are (text, font) or (text, font, size, raise)."""
    for text, font, *rest in pieces:
        piece_size, rise = rest if rest else (size, 0)
        page.insert_text(
            (x, y - rise),
            text,
            fontname=font,
            fontsize=piece_size,
        )
        x += pymupdf.get_text_length(text, fontname=font, fontsize=piece_size)


def texts(page) -> list[str]:
    return [block["text"] for block in PageReader.extract_page(page)["text_blocks"]]


def paragraph(text, size=10.0, bold=False, top=0.0) -> dict:
    return {
        "text": text,
        "size": size,
        "bold": bold,
        "bbox": [0, top, 100, top + size],
    }


def test_superscript_is_not_flattened():
    page = pymupdf.open().new_page()
    write(
        page,
        50,
        100,
        ("in the code we use the value 10", ROMAN),
        ("5", ROMAN, 7, 4),
        (" for every mask", ROMAN),
    )
    assert "10^{5}" in texts(page)[0]


def test_inline_italic_and_bold_are_marked():
    page = pymupdf.open().new_page()
    write(
        page,
        50,
        100,
        ("we propose a ", ROMAN),
        ("semi-permeable", ITALIC),
        (" module to solve ", ROMAN),
        ("(P1)", BOLD),
        (" in this work", ROMAN),
    )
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
    pages = [
        {"text_blocks": [paragraph("REFERENCES", 11, True), paragraph("Koyama. 2019. Optuna.", 7)]},
        {
            "text_blocks": [
                paragraph("Shoaran. 2023. XTab.", 7),
                paragraph("WHY IS IT BETTER?", 11, True),
                paragraph("The main difference is this."),
            ]
        },
    ]
    PageReader.drop_references(pages)
    assert [b["text"] for page in pages for b in page["text_blocks"]] == [
        "REFERENCES",
        "WHY IS IT BETTER?",
        "The main difference is this.",
    ]


def test_author_block_is_kept():
    pages = [
        {
            "text_blocks": [
                paragraph("A Title", 17, True, 20),
                paragraph("someone, a university", top=60),
                paragraph("ABSTRACT", 11, True, 120),
                paragraph("We study this.", top=140),
            ]
        }
    ]
    PageReader.keep_authors(pages)
    assert [b["text"] for b in pages[0]["text_blocks"]] == ["A Title", "ABSTRACT", "We study this."]


def test_rebuild_replaces_text_and_keeps_drawings():
    doc = pymupdf.open()
    page = doc.new_page()
    write(page, 50, 100, (SENTENCE, ROMAN))
    page.draw_rect(pymupdf.Rect(50, 200, 300, 400))
    blocks = PageReader.extract_page(page)["text_blocks"]
    blocks[0]["translated_text"] = "đây là <i>bản dịch</i> tiếng Việt"
    PageWriter.write_page(page, blocks)
    result = " ".join(page.get_text().split())
    assert "bản dịch" in result and "running text" not in result and "<i>" not in result
    assert len(page.get_drawings()) == 1


def test_text_is_not_written_over_the_footnote_rule():
    page = pymupdf.open().new_page()
    write(page, 50, 100, (SENTENCE, ROMAN))
    page.draw_line((50, 108), (100, 108))
    assert PageReader.extract_page(page)["text_blocks"][0]["room"][3] <= 108.5


def test_heading_at_the_column_edge_does_not_grow_past_it():
    page = pymupdf.open().new_page()
    for y in (120, 132, 144):
        write(page, 50, y, (SENTENCE, ROMAN))
    right = 50 + pymupdf.get_text_length(SENTENCE, fontname=ROMAN, fontsize=10)
    width = pymupdf.get_text_length("A LONG HEADING", fontname=BOLD, fontsize=10)
    write(page, right - width + 1, 90, ("A LONG HEADING", BOLD))
    heading = [b for b in PageReader.extract_page(page)["text_blocks"] if b["bold"]][0]
    assert heading["room"][2] <= right + 2


def test_running_header_title_is_translated_and_the_venue_kept():
    page = pymupdf.open().new_page()
    write(page, 50, 40, ("A study of the things that we measure", ROMAN))
    write(page, 400, 40, ("KDD 2024, Aug 25-29, Barcelona, Spain", ROMAN))
    blocks = PageReader.extract_page(page)["text_blocks"]
    assert [b["text"] for b in blocks] == ["A study of the things that we measure"]
    assert 390 <= blocks[0]["room"][2] <= 397  # free space up to the venue


def test_name_split_over_two_lines_gets_no_space():
    page = pymupdf.open().new_page()
    write(page, 50, 100, ("We compare our model with the FT-", ROMAN))
    write(page, 50, 112, ("Transformer on all of the small datasets.", ROMAN))
    assert "FT-Transformer" in PageReader.extract_page(page)["text_blocks"][0]["text"]


def test_citation_block_is_left_as_it_is():
    page = pymupdf.open().new_page()
    write(page, 50, 100, ("ACM Reference Format:", BOLD))
    write(
        page,
        50,
        112,
        ("Someone. 2024. A study of the things we measure.", ROMAN),
    )
    assert texts(page) == []


def test_heading_with_no_text_around_may_get_wider():
    page = pymupdf.open().new_page()
    write(page, 50, 100, ("REFERENCES", BOLD))
    write(page, 320, 300, ("text of the other column", ROMAN))
    heading = PageReader.extract_page(page)["text_blocks"][0]
    assert heading["room"][2] >= heading["bbox"][2] + 60


def test_long_title_wraps_upwards_instead_of_shrinking():
    page = pymupdf.open().new_page()
    title = "A fairly long title of a paper about measuring things well"
    width = pymupdf.get_text_length(title, fontname=BOLD, fontsize=17)
    write(page, (page.rect.width - width) / 2, 100, (title, BOLD), size=17)
    write(page, 200, 122, ("someone at a university", ROMAN))
    blocks = PageReader.extract_page(page)["text_blocks"][:1]
    blocks[0]["translated_text"] = title + " and then quite a few more words"
    PageWriter.write_page(page, blocks)
    spans = [
        s
        for b in page.get_text("dict")["blocks"]
        for line in b.get("lines", [])
        for s in line["spans"]
    ]
    assert max(s["size"] for s in spans) >= 0.9 * 17


def test_reader_fills_every_field_of_the_paragraph_model():
    page = pymupdf.open().new_page()
    write(page, 50, 100, ("A short line of ordinary text", ROMAN))
    paragraph = PageReader.extract_page(page)["text_blocks"][0]
    assert set(paragraph) == Paragraph.__required_keys__


def test_a_page_background_is_not_a_figure():
    page = pymupdf.open().new_page()
    page.draw_rect(page.rect, color=None, fill=(1, 1, 1))  # what Canva does
    write(page, 50, 100, (SENTENCE, ROMAN))
    assert texts(page) == [SENTENCE]


def test_a_drawn_bullet_starts_its_own_paragraph():
    page = pymupdf.open().new_page()
    for y, line in ((100, "first item"), (112, "second item"), (124, "that goes on")):
        write(page, 80, y, (line, ROMAN))
    write(page, 60, 136, ("after the list", ROMAN))
    for y in (97, 109):  # the dots of the two items
        page.draw_circle((70, y), 2, color=None, fill=(0, 0, 0))
    assert texts(page) == ["first item", "second item that goes on", "after the list"]
