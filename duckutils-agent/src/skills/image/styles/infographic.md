# Infographic

Purpose: explain steps, compare numbers or sum up facts on one page: a title, 3 to 6 blocks, charts.
Portrait 720x1280 (viewBox 0 0 360 640) for steps and lists, landscape for comparisons.

## Palette
- Background `#F7F9FC`, cards `#FFFFFF`, text `#1F2A44`, muted text `#5C6B8A`
- Series: blue `#3B82F6`, teal `#14B8A6`, amber `#F59E0B`, rose `#F43F5E` (use as few as the data needs)

## Structure
- Title at the top: 28 px or more, bold, a one-line subtitle under it in the muted colour.
- Blocks stacked or in a grid, each a white card (`rx` 12, a light shadow or a 1 px border `#E3E9F2`) with a number badge (a coloured circle with the digit) or an icon, a short heading (20 px or more) and one line of text (16 px at the smallest on the 360 wide canvas).
- Charts in SVG: a bar is a `<rect>` with height = value * scale from a common baseline; a donut is a circle with `stroke-dasharray` (circumference 2*pi*r, so the arc is value% of it) and `transform="rotate(-90 cx cy)"`. Write the value on or next to the mark, not only in a legend.
- A footer line for the source or the call to action.

## Composition rules
- One reading direction (top to bottom). Align everything to a 24 px margin and a 12 px grid. Same gap between cards.
- Colour means something: the same colour for the same series everywhere. Highlight the key number with the accent colour and a larger size.

## Example
```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 400">
  <rect width="360" height="400" fill="#F7F9FC"/>
  <text x="24" y="48" font-family="system-ui, sans-serif" font-size="28" font-weight="700" fill="#1F2A44">Sleep matters</text>
  <text x="24" y="72" font-family="system-ui, sans-serif" font-size="16" fill="#5C6B8A">Hours per night, by age group</text>
  <rect x="24" y="96" width="312" height="190" rx="12" fill="#FFFFFF" stroke="#E3E9F2"/>
  <g font-family="system-ui, sans-serif" font-size="16" fill="#1F2A44" text-anchor="middle">
    <rect x="60" y="150" width="50" height="108" rx="6" fill="#3B82F6"/><text x="85" y="140">11</text>
    <rect x="155" y="180" width="50" height="78" rx="6" fill="#14B8A6"/><text x="180" y="170">8</text>
    <rect x="250" y="190" width="50" height="68" rx="6" fill="#F59E0B"/><text x="275" y="180">7</text>
    <text x="85" y="278">Kids</text><text x="180" y="278">Teens</text><text x="275" y="278">Adults</text>
  </g>
  <circle cx="48" cy="326" r="14" fill="#3B82F6"/>
  <text x="48" y="332" text-anchor="middle" font-family="system-ui, sans-serif" font-size="16" font-weight="700" fill="#FFFFFF">1</text>
  <text x="72" y="332" font-family="system-ui, sans-serif" font-size="18" fill="#1F2A44">Keep a fixed bedtime</text>
  <circle cx="48" cy="366" r="14" fill="#14B8A6"/>
  <text x="48" y="372" text-anchor="middle" font-family="system-ui, sans-serif" font-size="16" font-weight="700" fill="#FFFFFF">2</text>
  <text x="72" y="372" font-family="system-ui, sans-serif" font-size="18" fill="#1F2A44">No screens before bed</text>
</svg>
```

## Common mistakes
- Text below 16 px on the canvas, or long paragraphs: use one short line for each block.
- Bars that do not start from the same baseline, or values not drawn to scale.
- A colour for every block: colour must follow the data.
