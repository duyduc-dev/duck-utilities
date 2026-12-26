# Paper collage

Purpose: warm, handmade covers, children's stories, cards, food and travel mood. Square 1024x1024
(viewBox 0 0 400 400) or landscape.

## Palette (muted and warm)
- Background paper: `#F1E6D2`; kraft `#C9A878`
- Pieces: terracotta `#C8553D`, mustard `#E0A93B`, sage `#8FA582`, dusty blue `#5F85A1`, cream `#FAF3E3`
- Shadow: `#3A2A1C` at 30% opacity

## Shape language
- Big simple pieces cut from "paper": blobs, circles, rough rectangles, waves, leaves. Corners are not perfect.
- Torn edges: apply the tear filter below to a piece (feTurbulence + feDisplacementMap, scale 4 to 8).
- Layers: each piece has a soft drop shadow (`feDropShadow`, dy 3, blur 2.5), so it seems to lie above the one below. 3 to 5 layers.
- The background has a texture: a low-opacity turbulence noise over the paper colour.

## Composition
- A large shape at the back (a hill, a sun), a medium subject in the middle, small details on top (dots, leaves).
- Overlap pieces; leave a little paper showing at the edges. Colours do not repeat on touching pieces.

## The tear and shadow filters
```svg
<filter id="tear"><feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="3" seed="2" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="6"/><feDropShadow dx="0" dy="3" stdDeviation="2.5" flood-color="#3A2A1C" flood-opacity="0.3"/></filter>
```

## Example
```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
  <defs>
    <filter id="tear" x="-10%" y="-10%" width="120%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="3" seed="2" result="n"/>
      <feDisplacementMap in="SourceGraphic" in2="n" scale="6" result="d"/>
      <feDropShadow in="d" dx="0" dy="3" stdDeviation="2.5" flood-color="#3A2A1C" flood-opacity="0.3"/>
    </filter>
    <filter id="grain">
      <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="7"/>
      <feColorMatrix values="0 0 0 0 0.3  0 0 0 0 0.2  0 0 0 0 0.1  0 0 0 0.12 0"/>
    </filter>
  </defs>
  <rect width="400" height="400" fill="#F1E6D2"/>
  <rect width="400" height="400" filter="url(#grain)"/>
  <circle cx="290" cy="105" r="55" fill="#E0A93B" filter="url(#tear)"/>
  <path d="M-10 300 Q100 200 210 280 T410 260 V410 H-10Z" fill="#8FA582" filter="url(#tear)"/>
  <path d="M-10 350 Q120 290 250 345 T410 330 V410 H-10Z" fill="#5F85A1" filter="url(#tear)"/>
  <rect x="140" y="215" width="70" height="75" rx="6" fill="#C8553D" filter="url(#tear)"/>
  <path d="M130 220 L175 175 L220 220Z" fill="#FAF3E3" filter="url(#tear)"/>
  <circle cx="60" cy="90" r="6" fill="#C8553D"/>
  <circle cx="95" cy="60" r="4" fill="#5F85A1"/>
</svg>
```

## Common mistakes
- Neat geometric edges or no shadows: it looks like flat vector, not paper.
- Saturated, neon colours: stay muted and warm.
- A tear `scale` above 10 breaks small shapes: use a smaller scale for small pieces.
