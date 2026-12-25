# duckutils-extension

Browser extension (CRXJS + React + TS, MV3). A side panel chat runs screenshot, list, click and type
on the active tab, and the DuckAI web app can do the same on another tab through messages.

## Extension ID

`klggplicefmehhpbaclogmkejbhompjb` for an unpacked build (fixed by the `key` in `manifest.config.ts`). The
Web Store build gets its own ID: set it as `VITE_DUCK_EXTENSION_ID` in the web app.

## Messages from a web page

Pages listed in `ALLOWED_MATCHES` (`src/lib/config.ts`, currently `http://localhost:5173/*` and `https://duckai.asia/*`) call

```js
chrome.runtime.sendMessage("klggplicefmehhpbaclogmkejbhompjb", { id: "1", action: "ping" }, (result) => {});
```

Request: `{ id, action: "ping"|"tabs"|"open"|"screenshot"|"read"|"list"|"click"|"type", tabId?, index?, text?, url? }`
(`index` counts from 0 in the array returned by `list`).

`open` needs `url` (http(s), at most 2000 characters). It opens it in a new tab, brought to the front, of the current
window, waits for the load (20 s cap, then answers with what is there), makes it the default target and
answers `{ id, ok, tab: { id, title, url } }`. The tab goes into a grey tab group titled "DuckAI" (one per window, reused; needs the `tabGroups` permission). Only tabs the extension opened are grouped.

Permissions: `debugger`, `scripting`, `sidePanel`, `storage`, `tabGroups`, `tabs`, and host access to all
http(s) pages. An address that is not http(s) gets `Only http(s) pages can be opened`.

Result, always answered: `{ id, ok, error?, tab?, image?, text?, elements?, tabs?, version? }`
(see `src/lib/protocol.ts`). Other origins get `{ ok: false, error: "not allowed" }`. Only http(s) tabs are
controlled, never the tab that sent the request. Without `tabId` the target is the most recently active
web tab that is not one of the allowed origins.

### More actions

| action | arguments | answer |
|---|---|---|
| `find` | `text` | `elements` whose label matches; `click`/`type` then count in this list |
| `navigate` | `url` | loads it in an existing tab and waits |
| `back` | | previous page of the tab |
| `wait` | `seconds?` (1-25) | without `seconds`, waits until the page has loaded |
| `scroll` | `text?`: up, down (default), top, bottom | |
| `press` | `text`: Enter, Escape, Tab, Backspace, Delete, Space, Arrow*, PageUp, PageDown, Home, End | |
| `attach` | `seconds?` (1-300, default 30) | holds the debugger, answers at once |
| `detach` | | ends the hold |
| `hover` | `index` | mouse over the element |
| `select` | `index`, `text` | chooses a dropdown option |
| `switch` | `tabId` (required) | brings the tab to the front |
| `close` | `tabId` (required) | closes a tab DuckAI opened |
| `run` | `text`: JavaScript | runs it after the user approves it in a DuckAI window (20 s, else denied); `text` is the value as JSON. Not in the Web Store build |

| `confirm` | `text`, `seconds?` (1-25, default 20) | asks on the page; `text` is `allowed`, `denied` or `unanswered` (timed out or dismissed) |
| `dismiss` | | takes that question away |

All take an optional `tabId`. `navigate`, `back`, `press`, `select` and `close` ask the user on the page first (15 s, else denied).

While it works on a tab, the page shows a banner (**Open chat**, **Stop**), water along the bottom and a pointer that goes where DuckAI acts. Stop releases the tab and refuses actions on it for 60 seconds.

### Permission mode

The web app sends `auto` with each request. The web app's default is Auto; a request without `auto` is treated as Manual. Off (Manual): the web app asks about `click`, `type` and `open`, and the extension asks about `navigate`, `back`, `press`, `select` and `close`. On (Auto): only risky steps ask (`src/lib/risk.ts`): buttons that send, delete, pay or change an account, unnamed or form-sending buttons, password and card fields, typed new lines, Enter or Space outside a search box, and very long addresses. `run` always asks (unpacked and dev builds only).

## Release

1. Bump `version` in `manifest.config.ts` and `package.json`.
2. `pnpm zip` builds into `dist-store/` without the `run` action and writes `duckai-extension-<version>.zip`.
3. In the [developer console](https://chrome.google.com/webstore/devconsole), upload the zip.
4. Fill in or check the listing and privacy fields from `STORE_LISTING.md`, then submit for review.
