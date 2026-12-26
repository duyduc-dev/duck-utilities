# DuckAI UI direction: "Still Water"

A bright yellow duck on calm, cool water. The surface is quiet and slightly blue-green; yellow appears only where
the duck is, or where the user acts. Personality: calm, friendly, exact. Never cute in the copy, only in the duck.
Reference: `mock.html` (scroll up for the compact preview card and a code block; the sun/moon button switches theme).

## Type
- **UI and chat: Be Vietnam Pro** (OFL, `@fontsource/be-vietnam-pro`, weights 400/500/600, subsets latin + latin-ext + vietnamese).
  Drawn for Vietnamese, so stacked marks (ề, ẵ, ộ) stay clear at 13px. Fallback: `ui-sans-serif, system-ui, sans-serif`.
- **Machine detail: JetBrains Mono** (already installed): code, tool arguments, URLs in steps, flag keys, token counts.
- Mono now means "this came from a machine". Never use it for labels, buttons or prose.

| Role | Size / line | Weight | Today |
|---|---|---|---|
| Empty-state heading | 28 / 36, -0.02em | 600 | 24 bold |
| Page and chat title (`text-title`) | 15 / 20, -0.01em | 600 | 14 medium |
| Chat prose, composer | 15 / 24, max 66ch | 400 | 12 |
| Choices | 14 / 20 | 500 | 12 |
| UI default (`text-sm`, body) | 13 / 20 | 400, 500 for controls | 12 |
| Meta: time, tokens, disclaimer (`text-xs`) | 12 / 16 | 400 | 12 |
| Code block / inline detail | 13 / 21, 12 / 20 mono | 400 | 12 |

## Colour (names match `globals.css`; **new** tokens are marked)
```css
:root {
  --background: oklch(0.995 0.002 210);  --foreground: oklch(0.235 0.025 215);
  --card: oklch(1 0 0);                  --popover: oklch(1 0 0);
  --muted: oklch(0.964 0.007 205);       --muted-foreground: oklch(0.485 0.022 212);
  --secondary: var(--muted);             --accent: oklch(0.945 0.010 205);
  --border: oklch(0.912 0.009 205);      --input: oklch(0.835 0.014 205);
  --border-strong: oklch(0.835 0.014 205);                            /* new */
  --primary: oklch(0.265 0.030 215);     --primary-foreground: oklch(0.985 0.004 205);
  --brand: oklch(0.868 0.172 92);        --brand-hover: oklch(0.835 0.172 90);      /* new */
  --brand-foreground: oklch(0.245 0.035 85);                          /* new */
  --brand-soft: oklch(0.955 0.060 96);   --brand-line: oklch(0.80 0.15 90);         /* new */
  --success: oklch(0.51 0.115 158);      --success-soft: oklch(0.955 0.035 160);    /* new */
  --warning: oklch(0.52 0.12 55);        --destructive: oklch(0.55 0.20 27);        /* warning is new */
  --ring: oklch(0.50 0.06 215);
  --sidebar: oklch(0.970 0.006 205);     --sidebar-accent: oklch(0.928 0.010 205);
}
.dark {
  --background: oklch(0.198 0.014 215);  --foreground: oklch(0.945 0.006 205);
  --card: oklch(0.238 0.016 215);        --popover: oklch(0.238 0.016 215);
  --muted: oklch(0.262 0.016 215);       --muted-foreground: oklch(0.735 0.016 208);
  --secondary: var(--muted);             --accent: oklch(0.300 0.018 215);
  --border: oklch(0.315 0.016 215);      --input: oklch(0.41 0.02 215);
  --border-strong: oklch(0.41 0.02 215);
  --primary: oklch(0.945 0.006 205);     --primary-foreground: oklch(0.22 0.02 215);
  --brand: oklch(0.868 0.165 92);        --brand-hover: oklch(0.90 0.155 94);
  --brand-foreground: oklch(0.245 0.035 85);
  --brand-soft: oklch(0.335 0.052 92);   --brand-line: oklch(0.72 0.135 90);
  --success: oklch(0.79 0.125 158);      --success-soft: oklch(0.30 0.045 160);
  --warning: oklch(0.82 0.13 65);        --destructive: oklch(0.72 0.17 22);
  --ring: oklch(0.72 0.05 210);
  --sidebar: oklch(0.170 0.013 215);     --sidebar-accent: oklch(0.262 0.017 215);
}
```
Card, popover, secondary, accent and sidebar `*-foreground` tokens all equal `--foreground`.
`--sidebar-primary` and its foreground become `--brand` and `--brand-foreground`.
- **Yellow is a fill, never text or an icon on a light surface** (about 1.5:1). Ink always sits on top of it.
- Yellow goes to: duck tile, send button, user bubble (soft), chosen answer (soft), current-chat marker, switch thumb. Nothing else.
- Ordinary primary buttons (Save, Go) stay ink. One yellow action per screen.
- Status is never colour alone: pair it with an icon, a word or a shape.

## Shape, space, depth
- Radius keeps the scale already agreed: controls 8, cards/panels/menus 12, composer and bubbles 16, round for send and avatars.
  Choices use 10. The bubble's bottom-right corner is 6, so it points at its author.
- Spacing: 4, 6, 8, 12, 16, 24, 32. Inside a reply 14; between messages 24; column 720px (today `max-w-3xl`, 768).
- Three shadows, tinted ink not black: `sm` (new chat, compact card), `md` (composer, live card), `lg` (menus, focused composer).
- Lines separate regions, shadows mean "in front". Plain assistant text gets neither.

## Motion (all off under `prefers-reduced-motion`)
Easing `cubic-bezier(.2,.8,.2,1)`; 120ms hover and press, 180ms open and close, 240ms arrivals.
- New message: fade and rise 6px, 240ms. Only for messages added in this session; never on history or virtualised re-mounts.
- Tool step: fades in 180ms; its ring turns green when done. The existing duck walks on the running step.
- Live card: fades in once; frames swap with no transition. "Live" dot pings every 1.8s.
- Streaming cursor: keep the walking duck; the tool-running block becomes a 2px rounded ink caret, 1s blink.
- Menus: scale from .97, 160ms, from the trigger's corner. Send: presses to .94.

## Components
- **Sidebar**: cool tint, one step darker than the page. Duck tile yellow with an ink duck in both themes. New chat is a raised
  button, the only one there. The open chat has a tinted row, medium weight and a 3px yellow marker.
- **User message**: soft-yellow bubble, right, max 82%. Actions appear on hover and focus; always visible on touch.
- **Assistant text**: no bubble, no avatar. Links underlined; tables get a header tint and only horizontal lines.
- **Tool steps**: "Used N tools" beside the duck tile; steps hang from the tile on one line. Ring: green done, ink running, red
  with "failed". Label sans, argument mono and truncated; it still wraps under the label on narrow screens.
- **Browser preview, live**: full column, 44px bar with site icon, domain, Live pill, Go to tab, collapse. Screenshot edge to edge.
  Dark theme dims it to 90%, so a white page does not glare.
- **Browser preview, compact**: 72x48 thumbnail, title over domain, open and expand icons. Max 576px.
- **ask_user choices**: full-width rows, 40px minimum, arrow that nudges on hover. Chosen: soft yellow, yellow line, check icon.
  "Other" is a quiet text row with a pencil. Long answers wrap; never truncate a choice.
- **Reply box**: one raised card holds the text and its tools; the disclaimer moves below it. Focus darkens the line and lifts
  the shadow. Send is yellow when there is something to send, grey otherwise; Stop is ink with a square.
- **Mode and model pickers**: ghost buttons, name plus caret; mode also has an icon (hand for Manual, bolt for Auto). Menus show
  name, one-line hint, check.
- **Admin cards and toggles**: card surface, 12 radius, `sm` shadow. Flag key in mono, description in sans, meta muted. Switch on:
  ink track with a yellow thumb (dark: yellow track, ink thumb). Tabs: active has a 2px ink underline and medium weight.
- **Empty state**: 56px duck tile, 28px heading, hint, composer, then suggestions as quiet cards. The duck waddles once on load.
- **Code blocks**: muted surface, 12 radius, mono language label, Copy. No line under the caption. Retune `codeHighlight.ts` to AA.

## What I would NOT change
- The duck drawing and its walk: the best thing in the UI, now simply in colour.
- Phosphor icons, Base UI and shadcn structure, the token names, `.dark` on the root, and light as the default theme.
- Sidebar order and grouping, tools reached only from the Tools page, virtualised lists, dense 32px sidebar rows.
- The copy. Only the "Live" label and any new aria labels need an entry in `en` and `vi`.
- JetBrains Mono as the documents' default font: it is part of saved page settings and drives PDF layout.
- The amber impersonation banner: it must look foreign.
