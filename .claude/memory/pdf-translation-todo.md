---
name: pdf-translation-todo
description: Open work on PDF translation, noted 2026-12-07 to start later (backend storage upload, file ownership, flow review items)
metadata:
  type: project
---

On 2026-12-07 the user asked to note this and start later. Do not start it until asked.

`local` storage mode is only for testing the agent during development, so it needs no extra restrictions. Real files go through the backend storage module.

## 1. Save translated PDFs through the backend (`api` mode): code written, not run end to end

The user decided there are only two modes: `local` and the backend API. The backend keeps files in a local folder (`storage.root-path`); the user wants no S3 or MinIO. Code was changed on 2026-12-07; agent upload tests use a fake backend. The backend compiles (Maven in Docker) but does not start, because of older bugs: the JWT secret in `application.yml` is not base64, `AuditLog.ip_address` does not match its `inet` column, and `RefreshTokenRepository.revokeAllUserTokens` queries a missing `userId` attribute. There may be more. Still to do: fix these and run one `api` mode translation end to end.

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
