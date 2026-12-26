# Flat explainer

Purpose: explain an idea, a product or a process to a wide audience: friendly, clear, a little playful.
Landscape 1280x720 (viewBox 0 0 640 360).

## Palette
- Background: deep navy `#1B2A49` (or a very light `#F4F7FB` for a calm look)
- Main: teal `#17B3A3`, sunny yellow `#FFC93C`
- Accent: coral `#FF6B6B`; neutral: `#EAF0F7`, shadow `#0F1A30` at 25% opacity

## Shape language
- Only flat shapes: circles, rounded rectangles (`rx` 8 to 20), simple paths. No outlines; shapes are told apart by colour.
- Characters: a round or bean body, two dot eyes, a small mouth line, stubby limbs. No fingers or faces in detail.
- One soft gradient per large shape at most (light top, slightly darker bottom). A soft shadow: the same shape, darker, offset 6 px down, 25% opacity.

## Composition
- One hero object or character, large, a little left of centre; one or two smaller helpers; empty space around.
- A ground line or a big soft circle behind the hero to give depth. Small stars, dots or leaves as filler, never more than a handful.
- A short label (system-ui, bold, 28 px or more) only when it explains something.

## Example
```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#24376B"/>
      <stop offset="1" stop-color="#1B2A49"/>
    </linearGradient>
    <linearGradient id="hill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1FC7B6"/>
      <stop offset="1" stop-color="#128F83"/>
    </linearGradient>
  </defs>
  <rect width="640" height="360" fill="url(#sky)"/>
  <circle cx="500" cy="90" r="46" fill="#FFC93C"/>
  <circle cx="90" cy="60" r="3" fill="#EAF0F7"/>
  <circle cx="250" cy="40" r="2" fill="#EAF0F7"/>
  <circle cx="380" cy="80" r="3" fill="#EAF0F7"/>
  <ellipse cx="320" cy="360" rx="420" ry="110" fill="url(#hill)"/>
  <ellipse cx="300" cy="288" rx="70" ry="10" fill="#0F1A30" opacity="0.25"/>
  <rect x="250" y="150" width="100" height="130" rx="46" fill="#FF6B6B"/>
  <circle cx="278" cy="196" r="7" fill="#1B2A49"/>
  <circle cx="322" cy="196" r="7" fill="#1B2A49"/>
  <path d="M290 222 Q300 232 310 222" fill="none" stroke="#1B2A49" stroke-width="5" stroke-linecap="round"/>
  <rect x="228" y="200" width="30" height="14" rx="7" fill="#FF6B6B"/>
  <rect x="342" y="190" width="30" height="14" rx="7" fill="#FF6B6B"/>
  <text x="320" y="335" text-anchor="middle" font-family="system-ui, sans-serif" font-size="30" font-weight="700" fill="#EAF0F7">Meet Pip</text>
</svg>
```

## Common mistakes
- Black outlines, thin lines, or realistic shading: it stops being flat.
- Too many colours: stay with the palette, 5 at most.
- A busy scene with many tiny things: one idea, big and clear.
