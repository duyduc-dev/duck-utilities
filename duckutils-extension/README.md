# duckutils-extension

Browser extension (CRXJS + React + TS, MV3). A side panel chat runs screenshot, list, click and type
on the active tab, and the DuckAI web app can do the same on another tab through messages, or the DuckAI desktop app
through a local socket.

## Extension ID

`klggplicefmehhpbaclogmkejbhompjb` for an unpacked build (fixed by the `key` in `manifest.config.ts`). The
Web Store build gets its own ID: set it as `VITE_DUCK_EXTENSION_ID` in the web app.

## Messages from a web page

Pages listed in `ALLOWED_MATCHES` (`src/lib/config.ts`, currently `http://localhost:5173/*` and `https://duckai.asia/*`) call

```js
chrome.runtime.sendMessage("klggplicefmehhpbaclogmkejbhompjb", { id: "1", action: "ping" }, (result) => {});
```

Request: `{ id, action: "ping"|"tabs"|"open"|"screenshot"|"read"|"list"|"click"|"type", tabId?, index?, text?, url?, runId? }`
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

Permissions: `alarms`, `debugger`, `scripting`, `sidePanel`, `storage`, `tabGroups`, `tabs`, and host access to all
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

All but `group_tabs` and `ungroup_tabs`, which take `tabIds`, take an optional `tabId`. When a step asks (see Permission mode), it asks on the page (15 s, else denied).

### Controls on the page

While DuckAI works on a tab, a frame and a top strip (**DuckAI is controlling this tab**, **Esc to stop**) lie over the
page without moving anything in it, with a bar at the bottom: what is being done, the step number, **Pause**, **Take
over** and **Stop**. Its duck collapses it to a small pill. A pointer with a `DuckAI · <action>` chip goes where DuckAI
acts and the target is outlined. It all stays 15 s after the last action. It is left out of `read`, `list` and the
model's screenshots.

- **Stop** or **Esc**: releases the tab and refuses actions on it for 60 seconds.
- **Pause**: actions that read or change the tab wait until **Resume**, for at most 295 s, then answer
  `paused_timeout`. The bar stays up. The live preview goes on.
- **Take over**: ends the run on this tab. Pending and later actions that read or change it (preview screenshots too)
  answer `{ ok: false, error: "user_took_over", message }`; the live preview ends; the tab keeps its group. A request
  with a different `runId` (1-100 characters, the web app's id of one reply) lets the tab go again. A request without a
  `runId` is refused, except an `open` that returns that tab (`reuseKey`).

`ping`, `tabs`, `switch`, `detach`, `dismiss`, `group_tabs` and `ungroup_tabs` are neither held nor refused.

### When it asks

A question has a plain title ("Send this message?", "Delete this?", "Pay or buy?", "Submit this form?", "Confirm this
change?", else "Click “label”?"), `Why:` with the request's `why` (optional on `click`, `type`, `select`, `press` and
`navigate`: the AI's sentence about its intent, plain text, cut at 160 characters), and what will happen: the button, the
site and page title, the dialog's name and, for a send or submit, the text in the message box (300 characters; secret
fields are never read). **Allow once** (Enter, not in the first second) or **Don't allow** (Esc, which here does not
stop DuckAI). It sits above the bar, away from the target, and keeps the keyboard focus. The countdown (15 s; for
`confirm`, its `seconds`) pauses while the pointer is over the dialog or a button has the focus, for at most 25 s in all.
A no shows "Declined: DuckAI did not …". `run`, a new tab's address and a tab that cannot show it are asked in a
DuckAI window with the same wording, light or dark with the system (20 s, paused by hovering or a focused button for at
most 25 s in all; Enter does not run code).

### Asking in the chat

A web app that sends `chatAsk: true` gets the question itself when the user is not on the tab (not the active tab of the
focused window), when there is no tab yet (a new tab's address) or when the page cannot show the dialog. The answer comes
at once: `{ ok: false, error: "needs_approval", message, approval: { id, ask: { title, why?, chip?, host, pageTitle,
where?, textLabel?, text?, verb }, until } }`. Show `ask` in the chat. On yes, send the same request again with
`approval: id`; on no, send nothing. The id works once, for 5 minutes, and only if the step, the page's address and what
would be sent are unchanged. **Keep `approval` in the page: never post it to the server**, or the model could approve its
own step. Without `chatAsk`, the DuckAI window asks as before. `run` always uses the window.

`{ action: "bar", tabId?, state: "working"|"needs_you"|"idle", label? }` sets the bar from the web app, e.g. while its
approval card waits (`label` at most 120 characters). `needs_you` shows **Waiting for your OK** and **Open chat**;
`idle` takes back what was set. While paused, the bar stays **Paused**.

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

The web app sends the user's choice as `mode: "manual"|"auto"|"full"` with each request; the model never sets it. A
request without `mode` uses the older boolean `auto` (`true` is Auto, else Manual). Only the origins in
`ALLOWED_MATCHES` can send requests, so no other web page can turn a mode on.

| | Manual | Auto (web app's default) | Full access |
|---|---|---|---|
| `click` | web app asks | risky buttons ask | no question |
| `type` | web app asks | password and card fields, new lines | password, card and one-time code fields |
| `open` | web app asks | very long addresses, credentials | credentials in the address |
| `navigate` | asks | very long addresses, credentials | credentials in the address |
| `back`, `select`, `close` | asks | no question | no question |
| `press` | asks | Enter or Space outside a search box | no question |
| `run` (unpacked and dev builds) | asks | asks | asks |

In Full access DuckAI sends, posts, deletes, pays and submits forms without asking. Risky buttons in Auto are those that
send, delete, pay or change an account, and unnamed or form-sending ones (`src/lib/risk.ts`, tested by `pnpm test`).
A secret field is found by its type (password) or `autocomplete` (`cc-*`, `one-time-code`, password); a card or code
field that a site does not mark that way is not recognised. `confirm` always asks, as it is the web app's own question.
**Stop**, **Pause** and **Take over** work in every mode.

## Desktop link

A desktop webview cannot call `chrome.runtime`, so the DuckAI desktop app runs a WebSocket server on
`ws://127.0.0.1:47821` (the only address, hard-coded) and the extension connects to it. The user pairs once: side panel,
**Settings**, **Connect to DuckAI desktop**, the 8-character code the app shows. No host permission or CSP change is
needed for this.

Every frame is JSON text `{ id, type, payload }`.

| from | `type` | `payload` | |
|---|---|---|---|
| extension | `hello` | `{ version, extensionId, token? }` | first frame of every connection; `token` once paired |
| extension | `pair` | `{ code }` | right after `hello`, when the user has just typed a code |
| app | `paired` | `{ token }` | accepts the code; the token is kept in `chrome.storage.local` |
| app | `ready` | | accepts the token |
| app | `denied` | | refuses the code or token (then close code 1008, which alone counts too) |
| app | `request` | an `ExternalRequest` | `payload.id` is the request's id; without it the frame's `id` |
| extension | `response` | an `ExternalResult` | the frame's `id` is that of the `request` frame |
| app | `ping` | | every 20 s, which keeps the worker alive; answered with `pong` and the same `id` |

Requests are exactly those of a web page: same actions, checks, permission modes, approvals and controls on the page
(`handle` in `src/background/external.ts`). The paired app is trusted like the allowed origins, including the `mode` it
sends. The live preview port has no equivalent; use `screenshot` with `preview: true`. `status` frames are not used.

Nothing is read as a request before `paired` or `ready`. With a token stored, a lost connection is retried after 1 s,
doubling to 30 s, with random jitter, and an alarm every 30 s wakes a stopped worker. Without a token the extension never
connects. A refused token is forgotten; **Disconnect** closes the socket and forgets it.

The app's side is in `packages/platform/DESKTOP_CONTRACT.md`, "browser". It accepts only the Web Store ID and the
unpacked ID above, so a build with any other ID (the zip loaded unpacked) is refused. The app does not prove itself to the extension: a
program that takes the port while DuckAI desktop is closed gets the token in `hello` and can send requests.

`pnpm test` runs the link against a fake app (`test/fake-desktop.ts`).

## Release

1. Bump `version` in `manifest.config.ts` and `package.json`.
2. `pnpm zip` builds into `dist-store/` without the `run` action and writes `duckai-extension-<version>.zip`.
3. In the [developer console](https://chrome.google.com/webstore/devconsole), upload the zip.
4. Fill in or check the listing and privacy fields from `STORE_LISTING.md`, then submit for review.
