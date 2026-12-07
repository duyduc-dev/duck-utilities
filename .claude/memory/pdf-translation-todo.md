---
name: pdf-translation-todo
description: Open work on PDF translation, noted 2026-12-07 to start later (backend storage upload, file ownership, flow review items)
metadata:
  type: project
---

On 2026-12-07 the user asked to note this and start later. Do not start it until asked.

`local` storage mode is only for testing the agent during development, so it needs no extra restrictions. Real files go through the backend storage module.

## 1. Save translated PDFs through the backend (`api` mode)

Reading the input already goes through the backend. Saving does not: `upload_pdf` in `duckutils-agent/src/tools/pdf/pdf_tools.py` writes straight to S3 with boto3, so the backend has no record of the file. Found by reading code, not by running the backend.

Agent:
- Upload to `POST /api/v1/storage/objects` (multipart parts `request` and `file`) and remove the direct S3 upload.
- Name files `<run id>_<name>.pdf`, without folders: the download route cannot handle `/` in a path.

Backend (`duckutils-be`):
- `ApiKeyAuthenticationFilter` only lets the agent's API key do GET; open just the one upload route.
- No multipart size setting found (Spring default is 1 MB); raise to 50 MB.
- S3 storage settings are missing from `application.yml`.

## 2. File ownership (separate task)

Stored files have no owner, so the backend cannot check which user may read which file.

## 3. Other open items from the flow review

- Run status and cancel APIs do not check who owns the run.
- A scanned PDF ends as "completed" with nothing translated.
- A run stops when the SSE connection closes; one failed page stops the whole run.
- No size or page limit in `local` mode; extract and rebuild block the event loop; temp PDFs are never deleted.
- Backend expects JSON from the agent, which streams SSE, and does not send `X-User-Id`.

## 4. Layout, cosmetic

- ExcelFormer page 4: two lines in a smaller font.
- Underlines on translated words are removed, not redrawn.
- Text inside figures and tables stays in the source language.
