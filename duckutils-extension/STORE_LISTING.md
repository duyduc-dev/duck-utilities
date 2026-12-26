# Chrome Web Store listing

Text to paste into the developer console. Keep it true to the code: check it again before each release.

## Before the first submission

- [ ] Publish a privacy policy at https://duckai.asia/privacy (there is no such page in the web app yet).
- [ ] Turn the browser feature on in the production web app: its build does not set `VITE_BROWSER_ENABLED=true`, so duckai.asia never talks to the extension and a reviewer cannot test it.
- [ ] After the first upload, copy the store's extension ID into the web app (`VITE_DUCK_EXTENSION_ID`).
- [ ] Give the reviewer a test account for https://duckai.asia and the steps under "Test instructions".

## Short description

Lets DuckAI see, read and act on your tabs. Works on its own and asks before risky steps; Manual mode asks before clicks and typing.

## Detailed description

DuckAI is a chat assistant at https://duckai.asia. This extension lets it help you in your own browser, when you ask it to.

Ask in the chat, for example "open LinkedIn and go to my profile", and DuckAI can:

- list your open tabs, read a page and take a screenshot of it
- open a page, move to another one and go back
- find, click, hover, scroll, type, press keys and choose from dropdowns

You stay in control:

- Auto mode (default): DuckAI works on its own, clicking, typing and opening pages without asking, and asks before steps its rules find risky, such as buttons that send, delete or pay, and password or card fields. The rules look at names and field types, so they can miss a risky step.
- Manual mode: DuckAI asks before every click, typing or page open.
- Full access mode (off unless you choose it): DuckAI works without asking, including sending, posting, deleting, paying and submitting forms. It still asks before typing into password, card number or one-time code fields that the page marks as such, and before opening an address that contains a user name or password.
- While it works on a tab you see a frame around the page, a strip at the top and a bar at the bottom saying what it is doing. Pause it, take the tab over, or press Stop or Esc to end it.

It can also work for the DuckAI desktop app on the same computer, after you pair the two with a code the app shows (side panel > Settings). Press Disconnect there to end it.

The extension needs a DuckAI account and only takes requests from the DuckAI website and from a desktop app you paired.

Chrome shows a "DuckAI started debugging this browser" bar while DuckAI reads or acts on a tab.

## Category

Productivity > Tools

## Single purpose

Let the DuckAI assistant see and operate web pages in the user's browser, on the user's request, with the user in control of what it does: the user picks how much it may do without asking (Manual: asks before clicks, typing and opening pages; Auto: asks before risky steps; Full access: asks only for secret fields and addresses with credentials), and can pause, take over or stop it at any time.

## Permission justifications

**alarms**
Only while the user has paired the DuckAI desktop app: reconnects to it on their computer after Chrome has stopped the extension's worker.

**debugger**
Reads the page, takes screenshots and sends real mouse clicks and key presses to the tab DuckAI is working on, including a tab in the background, asking the user first as the chosen permission mode (Manual, Auto or Full access) says. It is attached for one action and then detached, or for a time the request names (at most 5 minutes); while the user's DuckAI web page shows a live preview of that tab, it stays attached and sends that page pictures of the tab. Chrome shows its debugging bar meanwhile.

**scripting**
Draws the frame, control bar, pointer and approval dialog on the page, and lists, reads, clicks and types when the debugger cannot attach to the tab.

**sidePanel**
The side panel opens from the toolbar icon, for running screenshot, list, click and type on the current tab, and for pairing with the DuckAI desktop app.

**storage**
Keeps, for the browser session only, the IDs of the tabs and groups DuckAI works with, so "this page" means the right tab and a chat can return to the tab it opened. If the user pairs the desktop app, keeps the pairing token on this device until they disconnect.

**tabGroups**
Puts the tabs DuckAI opens or works on into a group named "DuckAI", so the user can tell them apart, and groups or ungroups those tabs when the user asks. Tabs in the user's own groups are left alone.

**tabs**
Reads tab titles and addresses to find the tab the user means, and opens, navigates, activates and closes tabs on request. Only tabs DuckAI opened can be closed.

**Host permission: http://*/* and https://*/***
The user can ask DuckAI to work on any website, so the sites cannot be listed in advance. Pages are only touched while carrying out a request.

## Remote code

Answer **No, I am not using remote code**. All the code the extension runs is in the package. Upload only the zip from `pnpm zip`, never `dist/`.

## Data usage

What is handled, and only while DuckAI carries out a request from the user's chat:

- page text, names of buttons and fields, and screenshots
- titles and addresses of the web tabs in the current window
- the text DuckAI types

It goes from the extension to the DuckAI web page or paired DuckAI desktop app that asked, and from there to the DuckAI server (https://api.duckai.asia) and the AI model that answers the chat. Screenshots are saved with the chat. It is not sold, not used for advertising and not used to judge creditworthiness.

Desktop link: it is off until the user types a pairing code from the DuckAI desktop app. The connection is a WebSocket to 127.0.0.1 (loopback) on the same computer, never to another machine; the desktop app then handles the data like the web page does. **Disconnect** closes it and deletes the token. The privacy policy should say this too.

Data types to tick:

- **Website content**: yes
- **Web history**: yes (tab titles and addresses)
- **Personally identifiable information**, **Personal communications**, **Financial and payment information**, **Health information**, **Location**: a page the user asks DuckAI to work on can contain any of these, and its text or screenshot is then sent. Tick those you cannot rule out; for a general-purpose page reader that is all of them.
- **Authentication information**: password fields are not read as page text, but a screenshot can show what is on the page. Tick it.
- **User activity**: no (no logging of clicks, mouse or keystrokes of the user)

Certify all three:

- [ ] I do not sell or transfer user data to third parties, outside of the approved use cases.
- [ ] I do not use or transfer user data for purposes unrelated to my item's single purpose.
- [ ] I do not use or transfer user data to determine creditworthiness or for lending purposes.

## Privacy policy URL

https://duckai.asia/privacy

The page should say what is listed under "Data usage", who receives it (including the AI model provider), how long chats and screenshots are kept, how to delete them, and that use of the data follows the Chrome Web Store User Data Policy, including the Limited Use requirements.

## Test instructions

1. Sign in at https://duckai.asia with the test account: (fill in).
2. Leave the mode next to the message box on Auto (the default) and type: "Open example.com and tell me what it says". A new tab opens with a DuckAI banner, without asking, and the reply describes the page.
3. To see an approval, choose Manual and send the same message: the chat asks before the page is opened. Press Allow.

## Screenshots (1280x800, PNG, at least 1, at most 5)

- [ ] The chat answering about a page it read
- [ ] A page with the DuckAI banner and the pointer on a button
- [ ] The "Allow / Deny" dialog on a page
- [ ] The Manual / Auto picker in the chat box

Use a test account and sample pages: no real names, messages or addresses.

## Other assets

- Store icon: `public/icons/icon-128.png`
- Small promo tile 440x280 (optional)
