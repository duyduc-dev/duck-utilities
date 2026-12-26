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

`open` needs `url` (http(s), at most 2000 characters). It opens it in a new tab, brought to the front unless `background` is true, of the current
window, waits for the load (20 s cap, then answers with what is there), makes it the default target and
answers `{ id, ok, tab: { id, title, url } }`. The tab goes into a grey tab group titled "DuckAI" (one per window, reused; needs the `tabGroups` permission).

With `reuseKey` (1-100 characters, e.g. the conversation id), each address gets its own tab for that key. `open` brings
a remembered tab forward, without reloading it, if it is still open, still in a "DuckAI" group, and either is on the
asked address now or was opened for it (so a redirect still matches). Addresses are compared by origin, path and query;
the fragment is ignored. Otherwise a new tab is opened and added to the key's list. The list holds 10 tabs per key: the
oldest is then forgotten, not closed. A closed tab is forgotten, and so is everything when the browser restarts. The
answer is the same either way.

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
| `group_tabs` | `tabIds?` (default the default tab), `title?` (1-50, default DuckAI) | `groupId`, `groupTitle`, `tabIds` changed, `skipped: [{ tabId, reason }]` |
| `ungroup_tabs` | `tabIds?` (default the default tab) | `tabIds` changed, `skipped` |

All but `group_tabs` and `ungroup_tabs`, which take `tabIds`, take an optional `tabId`. `navigate`, `back`, `press`, `select` and `close` ask the user on the page first (15 s, else denied).

While it works on a tab, the page shows a banner (**Open chat**, **Stop**), water along the bottom and a pointer that goes where DuckAI acts, with a tag naming the action (texts in `src/lib/tags.ts`) that fades 2 s after it. Stop releases the tab and refuses actions on it for 60 seconds.

### Elements

`list` and `find` answer `elements: [{ tag, label, visible, inViewport, editable }]`: links, buttons, fields, dropdowns,
`textbox`/`searchbox`/`combobox` roles and editable boxes, also inside open shadow roots and same-origin frames (not
closed shadow roots or other-origin frames). At most 100; past that, text fields and what is on screen are kept. A text
field is named by its label or placeholder, never by what is typed in it. `find` looks in all of those names, ignoring
case and accents. `type` fails with a message when the target is not a text field or the text did not appear in it.

### Showing the work

`click`, `type`, `select`, `press`, `scroll`, `hover`, `navigate`, `back` and `run` take an optional `front` (boolean).
With `true`, a target tab that is not the active one is activated and its window focused before acting; a failure to do
so does not fail the action. Without it the tab stays where it is. `open` takes an optional `background` (boolean): with
`true` the tab is not activated, neither a new one nor a reused one. While a live preview streams a tab, asking about a
step does not switch to it: the question is in a DuckAI window, or on the page if it is already in front.

### Live preview

```js
const port = chrome.runtime.connect(EXTENSION_ID, { name: "duck-preview" });
port.postMessage({ tabId });          // or {} for the default tab; one tab per connection
port.onMessage.addListener(...);      // { type: "frame", tabId, mime: "image/jpeg", data, w, h, ts } | { type: "error", message }
port.postMessage({ type: "ping" });   // every 20 s while the preview is shown
port.postMessage({ type: "stop" });   // or port.disconnect()
```

`data` is base64 without a `data:` prefix. Frames include DuckAI's banner, pointer and tag. JPEG quality 55, at most
900 px on the long side, at most about 7 a second, and none while the picture does not change. A tab that is not in
front is captured about 3 times a second if Chrome does not paint it. The preview ends when the connection closes, on
`stop`, when the tab closes, on **Stop** on the page, or after 5 minutes without a message from the page; then the
debugger is released unless something else holds it. Only the allowed origins can connect; it asks nothing and does not
change the tab's group.

### Screenshots

`screenshot` answers `image` as `data:image/png;base64,...`, without DuckAI's banner, pointer and tag (what the model
sees). With `preview: true` (boolean), for the web app's live view, they are left in and the answer is
`data:image/jpeg;base64,...` in the same field: quality 60, long side at most 1000 px. A preview asks nothing, does not
change what the page shows and does not put the tab into the group. It waits its turn behind a running action on that
tab. For a moving picture use the live preview above.

### Tab groups

Each tab in the `tabs` answer has `{ id, title, url, favIconUrl?, active, windowId, groupId, groupTitle }` (`-1` and `null` in no group; `favIconUrl` is also in the `open` answer, and is left out when missing or over 10,000 characters).

The first time DuckAI acts on a tab, it joins the window's "DuckAI" group. A tab the user pinned or put in a group of their own is left as it is, and one they take out of the group stays out. `group_tabs` and `ungroup_tabs` change only tabs DuckAI opened or acted on, ask nothing, and fail only if no tab could be changed.

### Permission mode

The web app sends `auto` with each request. The web app's default is Auto; a request without `auto` is treated as Manual. Off (Manual): the web app asks about `click`, `type` and `open`, and the extension asks about `navigate`, `back`, `press`, `select` and `close`. On (Auto): only risky steps ask (`src/lib/risk.ts`): buttons that send, delete, pay or change an account, unnamed or form-sending buttons, password and card fields, typed new lines, Enter or Space outside a search box, and very long addresses. `run` always asks (unpacked and dev builds only).

## Release

1. Bump `version` in `manifest.config.ts` and `package.json`.
2. `pnpm zip` builds into `dist-store/` without the `run` action and writes `duckai-extension-<version>.zip`.
3. In the [developer console](https://chrome.google.com/webstore/devconsole), upload the zip.
4. Fill in or check the listing and privacy fields from `STORE_LISTING.md`, then submit for review.
