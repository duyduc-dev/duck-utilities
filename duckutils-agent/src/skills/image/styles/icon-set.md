# Icon set

Purpose: a sheet of several matching icons (features, a menu, a legend) or a single clean icon. Use
`transparent: true` for one icon; a light sheet background for a set.

## Palette (2 colours)
- Stroke: ink `#1F2A44`; accent: `#FF7A59` (one detail per icon only)
- Optional soft fill behind the icon: `#EAF0FA`; sheet background: `#FFFFFF`

## Shape language
- One grid: 24x24 (viewBox 0 0 24 24) for a single icon, scaled up; the icon lives inside a 2-unit margin.
- Stroke width 1.75 on the 24 grid (about 3.5 on a 48 grid); `stroke-linecap="round"`, `stroke-linejoin="round"`, `fill="none"`.
- Same corner radius everywhere (2 on the 24 grid). Straight lines on 0, 45 or 90 degrees. No gradients, no shadows.
- The accent colour on one small shape (a dot, a spark, a badge) of each icon.

## Sheet layout
- A grid of cells, 3 to 4 columns; each cell 160x160, the icon at 96x96 centred with `<g transform="translate(x y) scale(4)">`, a label (system-ui, 18 px or more) under it.
- Same size, same stroke, same baseline for all icons. Draw each icon in a `<symbol>` or a `<g>` and place copies with `<use>`.

## Example
```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 200">
  <rect width="480" height="200" fill="#FFFFFF"/>
  <g fill="none" stroke="#1F2A44" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
    <g transform="translate(32 24) scale(4)">
      <rect x="3" y="5" width="18" height="14" rx="2"/>
      <path d="M3 8l9 6 9-6"/>
      <circle cx="19" cy="6" r="2" fill="#FF7A59" stroke="none"/>
    </g>
    <g transform="translate(192 24) scale(4)">
      <circle cx="11" cy="11" r="6"/>
      <path d="M16 16l5 5"/>
      <circle cx="11" cy="11" r="1.5" fill="#FF7A59" stroke="none"/>
    </g>
    <g transform="translate(352 24) scale(4)">
      <path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>
    </g>
  </g>
  <g font-family="system-ui, sans-serif" font-size="20" fill="#1F2A44" text-anchor="middle">
    <text x="80" y="170">Mail</text>
    <text x="240" y="170">Search</text>
    <text x="400" y="170">Favorite</text>
  </g>
</svg>
```

## Common mistakes
- Different stroke widths or corner radii inside one set: it looks like a mix of sources.
- Scaling a stroked icon with `scale()` and forgetting the stroke grows too: set the width for the scaled size, or use `vector-effect="non-scaling-stroke"`.
- Too much detail: if it does not read at 32 px, simplify it.
