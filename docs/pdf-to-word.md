# PDF to Word

The agent workflow `pdf_to_word` is built. The backend and frontend parts are not.

It uses [pdf2docx](https://github.com/ArtifexSoftware/pdf2docx) (MIT, no longer actively
maintained) and no AI model.

## Start a run

`POST /api/v1/chat/stream` on the agent, with `X-API-Key`, `X-User-Id` and
`Accept: application/json` (answers 202).

```json
{
  "thread_id": "<id of the conversion>",
  "workflow": "pdf_to_word",
  "message": "",
  "payload": {
    "source_bucket": "<bucket name or id>",
    "source_path": "<file name, no folders>",
    "source_language": "auto",
    "target_bucket": "<bucket name or id>",
    "target_path": "<name>.docx"
  }
}
```

`source_language` is only used to read scanned pages; `auto` means English.

## Follow a run

Same as PDF translation: `GET /api/v1/runs/{thread_id}` and `POST /api/v1/runs/{thread_id}/cancel`.

- Steps: Download PDF, Convert to Word, Upload Word file. There is no page progress.
- When completed, `result` has `target_path` (the name saved in the target bucket, which in
  `api` mode is `<run_id>_<name>.docx`), `download_url`, `page_count` and `scanned_pages`.

## Webhook

Sent to `RUN_WEBHOOK_URL` like PDF translation, with type `PDF_TO_WORD_CHANGE_STATUS` and the run
record as `payload`. The backend does not accept this type yet; until it does, those reports are
refused and logged, and the run itself is not affected.

## What to expect

- Slow on pages with many drawings: a 12-page paper took 36s, an 18-page paper 6 minutes.
  `PDF_TO_WORD_TIMEOUT_SECONDS` (1800) is the limit.
- The layout is approximated with Word paragraphs and tables; check the result. Two-column
  papers, charts and formulas come out noticeably different from the PDF.
- Fonts that Word does not ship with are replaced by Times New Roman, Arial, Courier New or
  Cambria Math.
- Scanned pages need Tesseract. Only their text is kept, not pictures, logos or signatures.
- A password-protected PDF is refused.
