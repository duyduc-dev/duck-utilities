# Chalkboard

Purpose: lessons, formulas, step lists, menus and "teacher at the board" looks. Landscape 1280x720
(viewBox 0 0 640 360).

## Palette
- Board: `#1E3A2F` (green) or `#1C1F1D` (black); a slightly lighter vignette `#27483B`
- Chalk: white `#F5F5F0`, yellow `#F6D860`, pink `#F2A6B3`, blue `#8FD3F4`, green `#A8E0A0`
- Frame (optional): wood `#8A5A33`

## Shape language
- Everything is a stroke, no fills (a fill only as a light 15% chalk wash). `stroke-linecap="round"`, `stroke-linejoin="round"`, widths 3 to 5.
- Hand-drawn feel: the roughen filter below on every group. Lines slightly wavy; boxes not perfectly closed; underlines and arrows with a loose curve.
- Writing: `font-family="'Comic Sans MS', 'Segoe Print', cursive, sans-serif"` falls back to sans-serif when the font is missing, so keep the text short and large (36 px or more).

## Composition
- A title top left, underlined with a wavy line; content in 2 or 3 clear blocks; margins of 40 px.
- Colour has a job: white for text, yellow for the key point, the other colours for labels and arrows.
- A few small doodles (stars, arrows, a smiley) in the corners; leave the rest empty.

## The roughen filter
```svg
<filter id="rough"><feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="3"/></filter>
```

## Example
```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">
  <defs>
    <radialGradient id="board" cx="0.5" cy="0.45" r="0.8">
      <stop offset="0" stop-color="#27483B"/>
      <stop offset="1" stop-color="#1E3A2F"/>
    </radialGradient>
    <filter id="rough">
      <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="4" result="n"/>
      <feDisplacementMap in="SourceGraphic" in2="n" scale="3"/>
    </filter>
  </defs>
  <rect width="640" height="360" fill="url(#board)"/>
  <g filter="url(#rough)" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="4">
    <path d="M40 90 Q150 80 270 92" stroke="#F6D860"/>
    <rect x="60" y="150" width="150" height="90" rx="10" stroke="#F5F5F0"/>
    <rect x="410" y="150" width="150" height="90" rx="10" stroke="#8FD3F4"/>
    <path d="M220 195 L400 195 M380 178 L402 195 L380 212" stroke="#F2A6B3"/>
    <path d="M60 290 Q320 305 570 288" stroke="#A8E0A0" stroke-width="3"/>
  </g>
  <g font-family="sans-serif" font-size="38" fill="#F5F5F0" text-anchor="middle">
    <text x="60" y="68" fill="#F6D860" font-size="44" text-anchor="start">Water cycle</text>
    <text x="135" y="206">Sea</text>
    <text x="485" y="206">Cloud</text>
  </g>
</svg>
```

## Common mistakes
- Filling shapes solid: it stops looking like chalk.
- A displacement `scale` above 6: the text becomes unreadable. Keep text in the filtered group small in number.
- White text on every line: use colour to show what matters.
