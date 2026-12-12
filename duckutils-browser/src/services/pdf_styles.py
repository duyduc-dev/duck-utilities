"""The A4 print stylesheet. The caller sends the content; the page layout is decided here, so it is the same for every document."""

PDF_STYLES = """
@page { size: A4; margin: 16mm 18mm; }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; color: #111; font: 11pt Arial, sans-serif; overflow-wrap: anywhere; }

h1, h2, h3, h4 { line-height: 1.3; break-after: avoid; }
h1 { font-size: 20pt; } h2 { font-size: 15pt; } h3 { font-size: 12.5pt; }
p, li { orphans: 3; widows: 3; }

.pdf-worksheet-page {
    height: 265mm;
    display: flex;
    flex-direction: column;
    break-after: page;
    page-break-after: always;
}
.pdf-worksheet-page:last-child { break-after: auto; page-break-after: auto; }
.pdf-worksheet-header {
    border-bottom: 1.2pt solid #222;
    padding-bottom: 3mm;
    margin-bottom: 4mm;
}
.pdf-worksheet-header h1 { font-size: 17pt; margin: 0 0 2mm; }
.pdf-worksheet-subtitle { font-size: 9pt; color: #444; }
.pdf-worksheet-questions { flex: 1; display: flex; flex-direction: column; min-height: 0; margin: 0; padding: 0; }
.pdf-worksheet-question {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    list-style: none;
    padding-bottom: 3mm;
}
.pdf-worksheet-question-title { font-size: 11pt; line-height: 1.35; margin: 0 0 2mm; }
.pdf-worksheet-question-title > :first-child { margin-top: 0; font-weight: 600; }
.pdf-worksheet-question-title h1,
.pdf-worksheet-question-title h2,
.pdf-worksheet-question-title h3,
.pdf-worksheet-question-title h4 { font-size: 11pt; line-height: 1.35; margin-bottom: 2mm; }
.pdf-worksheet-question-title p { margin: 0 0 2mm; }
.pdf-worksheet-lines { flex: 1; display: flex; flex-direction: column; }

.pdf-worksheet-lines .answer-line {
    flex: 1;
    min-height: 5mm;
    margin: 0;
    line-height: 1;
    white-space: nowrap;
    overflow: hidden;
    color: transparent;
    border-bottom: 0.6pt dotted #777;
    break-inside: avoid;
}
.pdf-worksheet-footer { font-size: 8pt; color: #555; text-align: right; padding-top: 2mm; }

/* Non-worksheet answer spaces stay in the document flow. */
.answer-line {
    display: block;
    min-height: 7mm;
    margin: 0;
    line-height: 2.6;
    white-space: nowrap;
    overflow: hidden;
    color: transparent;
    border-bottom: 0.6pt dotted #777;
    break-inside: avoid;
}
p:has(+ .answer-line) { break-after: avoid; }
.answer-line + .answer-line { break-before: avoid; }

img { max-width: 100%; max-height: 240mm; object-fit: contain; }
table { border-collapse: collapse; width: 100%; table-layout: fixed; }
tr { break-inside: avoid; }
thead { display: table-header-group; }
td, th { border: 1px solid #999; padding: 4px 8px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
blockquote { margin-left: 0; padding-left: 12px; border-left: 3px solid #bbb; color: #555; }
code { font-family: Menlo, Consolas, "Liberation Mono", monospace; font-size: 0.9em; }
pre { background: #f4f4f4; padding: 10px; white-space: pre-wrap; overflow-wrap: anywhere; }
figure { margin: 0; }
"""
