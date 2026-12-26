# DuckAI: calm liquid glass (the design to build)

Canvas (read only for the user): https://claude.ai/artifact/PiSeqtjSwScXYcoBL7bX8o  (section "Option B: liquid glass").
The artboards are in `docs/design/artboards/*.dc.html`: plain HTML with inline styles. Open them in a browser (the `<x-dc>` wrapper is
ignored by a normal browser; you may need to strip the `<script src="./support.js">` line) or read the source for exact values.
`DESIGN-still-water-superseded.md` is an OLD direction (yellow, Be Vietnam Pro): do not use its colours or font; its component
notes, its list of files to change and its risks are still useful.

## Look
Calm, neutral, translucent. Panels float over a soft neutral field with a light blur, a hairline edge and a small shadow.
Never colourful: no pink/blue/mint washes, no strong glow. Ink is the only accent. Rounded shapes everywhere.

## Type
Inter (UI and chat), weights 400/500/600, via `@fontsource/inter` (latin, latin-ext, vietnamese subsets). JetBrains Mono stays only for code,
tool arguments, URLs in steps, flag keys, token counts. Chat prose 16/26, composer 15/24, UI 13/20, meta 12/16, titles 15 semibold.
Do NOT change `src/utilities/pageSettings.ts` fonts (saved in documents, drives PDF layout).

## Tokens (names follow `src/styles/globals.css`; add the new ones)
Light:
- field (page background): `radial-gradient(70% 60% at 15% 0%, #e9eef7 0%, transparent 65%), radial-gradient(60% 60% at 100% 100%, #eef3f1 0%, transparent 65%), #f6f7f9`
- foreground `#14161a`; muted-foreground `rgba(20,22,26,0.58)`
- glass `rgba(255,255,255,0.62)`; glass-strong `rgba(255,255,255,0.85)`; edge `rgba(20,22,26,0.07)`
- highlight (top inner edge) `inset 0 1px 0 rgba(255,255,255,0.9)`; shadow `0 6px 20px rgba(20,30,50,0.07)`
- ink (primary button, send) `#14161a` on `#fff`; user bubble `rgba(255,255,255,0.9)`; success `#0f7a52`
Dark:
- field `radial-gradient(70% 60% at 20% 0%, #2a3140 0%, transparent 65%), radial-gradient(60% 60% at 100% 100%, #25303a 0%, transparent 65%), #14161a`
- foreground `#eef0f3`; muted-foreground `rgba(238,240,243,0.6)`
- glass `rgba(255,255,255,0.055)`; glass-strong `rgba(255,255,255,0.10)`; edge `rgba(255,255,255,0.10)`
- highlight `inset 0 1px 0 rgba(255,255,255,0.12)`; shadow `0 8px 24px rgba(0,0,0,0.28)`
- ink `#eef0f3` on `#14161a`; user bubble `rgba(255,255,255,0.10)`; success `#6ee7b7`
Glass recipe: `background: var(--glass); backdrop-filter: blur(16px) saturate(1.1); border: 1px solid var(--edge); box-shadow: var(--highlight), var(--shadow);`
Shapes: pills and the reply box 26-30, floating panels 22-28, cards 20-22, controls 12-16, avatars and send round. Spacing scale 4/6/8/12/16/24/32.

## Rules that keep it usable (must follow)
1. Text sits on glass that is at least ~60% opaque in light (and uses the strong glass behind long text). Check contrast AA (4.5:1) for body text in both themes.
   **Menus, popovers, selects and dialogs are opaque; translucency only for large calm surfaces.** They use the `glass-menu` utility (the solid glass colour at 97% plus a light blur), never `glass` or `glass-strong`, so the page behind (a white page, a black page, a preview picture) cannot show through their text. Descriptions use `muted-foreground` and are checked at 4.5:1 over a white and a black backdrop, in both themes.
   **Surfaces that content scrolls under** (a sticky header, the outline bar of a document, a toolbar over a long page) must be nearly
   opaque: use the `glass-sticky` utility (the solid glass colour at 94%, plus blur) or a solid token, never `glass` or `glass-strong`,
   or the text below shows through the label. Give such a surface a z-index above the content, and give the content its own stacking
   context (`isolate`), so that block handles, drag handles and comment marks cannot paint above it. A document sheet is a printable
   page: it stays white with dark ink in both themes (the `.paper` class resets the colour tokens and turns off `dark:` inside it).
2. Blur is expensive: use `backdrop-filter` only on a FEW large floating surfaces (sidebar, header, composer, preview card; menus and dialogs carry a light blur on an opaque fill). Never on list rows, message rows, table rows or anything virtualised/repeated.
3. `@media (prefers-reduced-transparency: reduce)` and browsers without `backdrop-filter` (use `@supports not`): fall back to solid `glass-strong` surfaces with the same edge and shadow.
4. The website picture inside the browser preview card stays opaque (no glass over it, in dark it is dimmed to 90%).
5. Motion: 120/180/240 ms, `cubic-bezier(.2,.8,.2,1)`, all off under `prefers-reduced-motion`.
6. Keep: the duck and its walk, Phosphor icons, Base UI/shadcn structure, token names, `.dark` class on the root, sidebar order, virtualised lists, i18n en/vi (no hard-coded UI text).

## Screens to build (artboards)
- Chat: `GlassLight` / `GlassDark` (floating sidebar 248 wide 16px from the edges, pill header 52 high, centered column 720, glass user bubble, tool steps hanging on a line from a round duck tile, live preview card with Live pill and Go to tab, choice rows 42 high radius 21, glass reply box radius 30 with a round ink send button).
- Working in the browser: `GlassRunningLight/Dark` (step states done/running/waiting, live card with pointer and action tag, reply box becomes an ink Stop pill).
- Approval: `GlassApproval` (warning icon, exact text, "Send it" ink / "Don't send" glass, mode note).
- Remote tab (extension): `GlassRemoteTab`, `GlassRemoteStates`.
- The rest of the app (dashboard, tools, library, documents, admin, auth, empty chat) is not drawn: apply the same tokens, shapes and rules, and keep each page's layout.
- Settings dialogs: not drawn: restyle both as glass dialogs (radius 24, glass-strong, edge, shadow, header with title and close, sections separated by hairlines, ink primary button).
