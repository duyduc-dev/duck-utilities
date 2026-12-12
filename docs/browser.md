# Browser service

`duckutils-browser/` opens a web page in headless Chromium (Playwright), the way a person would see it, and returns
its text. The agent's `fetch_url` tool uses it, so a page built by JavaScript (a reader, a dashboard, a single-page
app) is read, where a plain download gets an empty shell.

```
model -> fetch_url (agent) -> POST /api/v1/render -> browser service -> Chromium -> the web
```

## API

`POST /api/v1/render` with the header `X-API-Key` (when `BROWSER_API_KEY` is set):

```json
{ "url": "https://example.com", "max_characters": 12000 }
```

Answer: `{ "url": "<where it ended up>", "title": "...", "text": "...", "truncated": false }`.
When the page cannot be read: HTTP 422 (504 for a timeout) with `{ "error": "why" }`; the agent gives the reason to
the model. `GET /health` is public.

## What it does for a page

1. Opens a context of its own (nothing is kept between pages), with downloads, service workers, pop-up windows and
   websockets off, and images, media and fonts not loaded.
2. Loads the page, waits for its requests to settle, and scrolls down until it stops growing (lazy content).
3. Takes the article text without menus and ads (`trafilatura`); if that is very short, because the page is an app
   and not an article, takes what is on the screen instead.

Pages read at the same time are limited by `MAX_CONCURRENCY`; the others wait for a free slot.

## Safety

The model chooses the URL, and a web page can run code, so this is the dangerous part of the app.

- **Every request is checked, not only the first.** A request to a private, loopback or link-local address
  (`127.0.0.1`, `10.x`, `192.168.x`, `169.254.169.254`, ...), to a name that does not resolve, or to anything but
  http(s), is refused. This includes what the page asks for by itself.
- **Redirects are followed by the service, not by Chromium**, one hop at a time, each checked. (Chromium follows them
  without asking, so a public page could otherwise send the browser to an internal address.)
- **Its own network.** In `deploy/docker-compose.yml` the browser shares a network only with the agent: it cannot
  reach the database, the backend or the proxy. It also has no privileges, a read-only filesystem, and memory and
  process limits.
- **Only the agent can call it**, with `BROWSER_API_KEY`; no port is published.

What is not covered: a name can resolve to a public address when it is checked and to a private one when Chromium
connects (DNS rebinding). The separate network is what limits the harm.

## Run it

Locally (from `duckutils-browser/`):

```
uv sync --extra dev
.venv/bin/playwright install chromium
.venv/bin/uvicorn src.main:app --port 8003
```

then set `BROWSER_SERVICE_URL=http://localhost:8003` for the agent (it is the default). Tests, with a real Chromium:
`.venv/bin/pytest`.

On the server, `deploy.sh` creates `BROWSER_API_KEY` in `/opt/duckutils/.env` the first time, and the agent gets the
same value as `BROWSER_SERVICE_API_KEY`. CI builds the image `duckutils-browser` when `duckutils-browser/**` changes.

## Limits

No login, no clicking or typing, no PDFs (use `read_attachment` for a file the user attaches), and a page that draws
its text on a canvas has no text to read.
