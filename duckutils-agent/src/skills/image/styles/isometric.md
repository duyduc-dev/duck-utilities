# Isometric

Purpose: explain a system, a place, a room, a product or a data flow as a small 3D "diorama". Landscape
1280x720 (viewBox 0 0 640 360) or square.

## Palette
- Background: `#EEF3F9` or a soft gradient to `#DCE6F2`
- One hue in three tones for each object: top light, left medium, right dark. Blue `#8EC5FF / #4F95E6 / #2F6DB8`, orange `#FFC48A / #F29A4B / #C46F25`, green `#A5E6B5 / #5FC77B / #3A9A57`
- Ground tile: `#FFFFFF`, `#D5DEEA`, `#B8C5D6`; ground shadow `#1B2A49` at 12%

## The projection (30 degrees)
A point (x, y, z) of a grid unit `s` goes to the screen at
`X = cx + (x - y) * s * 0.866` and `Y = cy + (x + y) * s * 0.5 - z * s`.
So one step along x goes right and down (0.866 s, 0.5 s), one step along y goes left and down
(-0.866 s, 0.5 s), and one step up goes up by s. Compute the corners with this, then write them as
`<polygon points="...">`.

## Building blocks
- A cube or box of size (w, d, h) at (x, y, z): three polygons. Top: corners at height z+h. Left face: the y = y+d side. Right face: the x = x+w side. Fill them top light, left medium, right dark.
- A prism or a slab is a box with small h; a pillar a box with small w and d; a staircase a row of boxes with rising h.
- A flat tile (the ground) is a box with h = 0.2. Group objects on a tile; draw far objects (small x+y) first.

## Composition
- A diamond ground tile centred in the picture, objects on it, one hero object a little taller. Arrows or paths on the ground as flat diamonds in an accent colour.
- Soft ambient light: always the same light direction (top light, left medium, right dark). A soft ellipse shadow under objects.

## Example
```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">
  <rect width="640" height="360" fill="#EEF3F9"/>
  <polygon points="320,120 500,224 320,328 140,224" fill="#FFFFFF"/>
  <polygon points="140,224 320,328 320,342 140,238" fill="#D5DEEA"/>
  <polygon points="500,224 320,328 320,342 500,238" fill="#B8C5D6"/>
  <polygon points="250,200 310,235 250,270 190,235" fill="#A5E6B5"/>
  <polygon points="190,235 250,270 250,290 190,255" fill="#5FC77B"/>
  <polygon points="310,235 250,270 250,290 310,255" fill="#3A9A57"/>
  <polygon points="380,150 430,179 380,208 330,179" fill="#8EC5FF"/>
  <polygon points="330,179 380,208 380,268 330,239" fill="#4F95E6"/>
  <polygon points="430,179 380,208 380,268 430,239" fill="#2F6DB8"/>
</svg>
```

## Common mistakes
- Mixing angles: every edge goes along one of three directions (vertical, 30 degrees right, 30 degrees left).
- Wrong draw order: near objects must come after far ones, and faces of one box must stay together.
- Light changing from object to object: keep top light, left medium, right dark everywhere.
