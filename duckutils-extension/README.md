# duckutils-extension

Browser extension (CRXJS + React + TS, MV3). A side panel chat runs screenshot, list, click and type
on the active tab, and the Duck web app can do the same on another tab through messages.

## Extension ID

`klggplicefmehhpbaclogmkejbhompjb` (fixed by the `key` in `manifest.config.ts`).

## Messages from a web page

Pages listed in `ALLOWED_MATCHES` (`src/lib/config.ts`, currently `http://localhost:5173/*`) call

```js
chrome.runtime.sendMessage("klggplicefmehhpbaclogmkejbhompjb", { id: "1", action: "ping" }, (result) => {});
```

Request: `{ id, action: "ping"|"tabs"|"open"|"screenshot"|"read"|"list"|"click"|"type", tabId?, index?, text?, url? }`
(`index` counts from 0 in the array returned by `list`).

`open` needs `url` (http(s), at most 2000 characters). It opens it in a new background tab of the current
window, waits for the load (20 s cap, then answers with what is there), makes it the default target and
answers `{ id, ok, tab: { id, title, url } }`. The tab goes into a grey tab group titled "Duckutils" (one per window, reused; needs the `tabGroups` permission). Only tabs the extension opened are grouped.

Permissions: `debugger`, `sidePanel`, `storage`, `tabGroups`, `tabs`. No host permissions. Anything else gets `Only http(s) pages can be opened`.

Result, always answered: `{ id, ok, error?, tab?, image?, text?, elements?, tabs?, version? }`
(see `src/lib/protocol.ts`). Other origins get `{ ok: false, error: "not allowed" }`. Only http(s) tabs are
controlled, never the tab that sent the request. Without `tabId` the target is the most recently active
web tab that is not one of the allowed origins.
