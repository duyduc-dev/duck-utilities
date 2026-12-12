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

`POST /api/v1/pdf` with `{ "html": "<a self-contained HTML document>" }` answers an A4 `application/pdf` (text stays
selectable). It runs with scripts off and every network request blocked, so images and fonts must be inside the HTML
(data URIs). The artifact "Download -> PDF" menu item reaches it as frontend -> backend -> agent -> browser service.

The A4 layout (210 x 297 mm, margins 16 mm top/bottom and 18 mm left/right) is added by the service from
`src/services/pdf_styles.py`. A ten-question worksheet with ten dotted answer paragraphs per question is laid out like
the printable worksheet template: five A4 pages, two questions per page, a repeated title/instruction header, flexible
dotted lines, and a page number. Other documents keep a natural flowing layout. Wide tables wrap; rows and headings
avoid splitting where possible. Landscape is not offered.

Manual check, with a worksheet (10 questions, 10 dotted lines each): download the PDF, then confirm it matches the
template layout (two questions on each of five A4 pages), all 100 writing lines are present, and text can be selected.

`POST /api/v1/screenshot` with `{ "url": "https://example.com", "full_page": false }` answers a PNG (1280 px wide): the
first screen, with `full_page` the whole page cut at 6000 px, or with `offset` the screen that starts that many pixels
from the top (to read a long page slice by slice). The height of the whole page is in the `X-Page-Height` header. It
loads images and fonts, which a text read skips, and goes through the same safety checks. The agent uses it twice:
`screenshot_url` attaches the picture to the reply for the user, and `view_page` shows a screen to the model when
`fetch_url` cannot get the text (a page that draws its text as pictures, or an empty, cut or garbled text).

## Layout

Follows the agent (`agent-structure.md`):

```
src/main.py             app factory: builds the pool and the services
src/api/                routes (render, pdf, health), schemas, API-key dependency
src/services/           render_service (read a page), screenshot_service (picture of a page), pdf_service (print a document)
src/browser/            pool (one Chromium, slots), page_session (open a page safely), filter_proxy (checks every
                        connection), request_guard (skips media for text reads), network (public-address check)
src/core/               config, errors
```

## What it does for a page

1. Opens a context of its own (nothing is kept between pages), with downloads, service workers, pop-up windows and
   websockets off, and images, media and fonts not loaded.
2. Loads the page, waits for its requests to settle, and scrolls down until it stops growing (lazy content).
3. Takes the article text without menus and ads (`trafilatura`); if that is very short, because the page is an app
   and not an article, takes what is on the screen instead.

Pages read at the same time are limited by `MAX_CONCURRENCY`; the others wait for a free slot.

## Safety

The model chooses the URL, and a web page can run code, so this is the dangerous part of the app.

- **Every connection is checked, not only the first.** A request to a private, loopback or link-local address
  (`127.0.0.1`, `10.x`, `192.168.x`, `169.254.169.254`, ...), to a name that does not resolve, or to anything but
  http(s), is refused. This includes what the page asks for by itself.
- **Chromium makes the requests and follows redirects.** Each rendering context uses a local filtering proxy.
  The proxy resolves each destination, refuses non-public addresses and connects to the checked numeric address.
  This protects redirects too, even though Playwright's route handler does not see every redirected request.
  QUIC and non-proxied WebRTC UDP are disabled, and Chromium's implicit loopback proxy bypass is disabled.
- **Its own network.** In `deploy/docker-compose.yml` the browser shares a network only with the agent: it cannot
  reach the database, the backend or the proxy. It also has no privileges, a read-only filesystem, and memory and
  process limits.
- **Only the agent can call it**, with `BROWSER_API_KEY`; no port is published.

The proxy pins the address it checks when connecting, limiting DNS rebinding. The separate network remains an
additional safeguard; do not remove the deployment's network and container isolation.

## Run it

Locally (from `duckutils-browser/`):

```
uv sync --extra dev
.venv/bin/playwright install chromium
.venv/bin/uvicorn src.main:app --port 8003
```

then set `BROWSER_SERVICE_URL=http://localhost:8003` for the agent (it is the default). Leave `BROWSER_API_KEY` empty
locally and the key check is skipped. Tests, with a real Chromium: `.venv/bin/pytest`.

To see Chromium's window and watch Playwright work locally, set `BROWSER_HEADLESS=false` when starting it:

```
BROWSER_HEADLESS=false .venv/bin/uvicorn src.main:app --port 8003
```

Headless mode remains the default and should be used in containers and on servers.
The service uses Chromium's own user agent with the `Headless` marker removed (some sites, such as Studocu, answer
`HeadlessChrome` with HTTP 403); `USER_AGENT` overrides it. Sites can still block automated requests.

Check that it runs, and try the PDF endpoint:

```
curl http://localhost:8003/health        # {"status":"ok"}
curl -X POST localhost:8003/api/v1/pdf -H 'Content-Type: application/json' \
  -d '{"html":"<h1>Xin chào</h1>"}' -o out.pdf
```

On the server, `deploy.sh` creates `BROWSER_API_KEY` in `/opt/duckutils/.env` the first time, and the agent gets the
same value as `BROWSER_SERVICE_API_KEY`. CI builds the image `duckutils-browser` when `duckutils-browser/**` changes.

## Limits

No login, no clicking or typing, no PDFs (use `read_attachment` for a file the user attaches), and a page that draws
its text on a canvas has no text to read.
