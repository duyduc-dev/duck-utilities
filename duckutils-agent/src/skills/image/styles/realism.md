# Realism: how to make a 3D render look like a photo

Use with `format: "webgl"` and the `realism` module (`makeStudio`, `makeCamera`, `makeMaterial`, `renderRealistic`).
Load a scene recipe first: `load_skill('image', file='styles/realistic/<name>.md')` for product-shot, latte-window,
interior-corner, fruit-still-life or car-studio. Copy it and change the objects.

Say it honestly to the user: this is a high-quality 3D render, not a photograph.

## Rules

- **Real-world scale.** Units are metres, y is up. A bottle is 0.25 m, a cup 0.09 m, a sofa 2 m, a car 4.4 m.
  Wrong scale is the first thing the eye sees.
- **Bevel every edge.** No real object has a sharp edge: use `roundedBox`, `lathe` with a rounded profile, or extrude with `bevelEnabled`.
- **Imperfection.** Rotate props a few degrees, vary sizes (fruit, beans, leaves), add a tiny scratch of roughness. No perfect symmetry or grid.
- **Light has a direction.** One soft key light (`lights: 'softbox' | 'daylight' | 'sunset'`), a cool fill, a bounce. Shadows soft and touching the object (contact shadow).
- **Camera like a photographer.** 50 to 85 mm for objects, 28 to 35 mm for rooms, f/1.8 to f/5.6. Shallow depth of field for small objects; sharp for rooms and cars.
- **Colour.** Warm key plus cool fill. Never pure white (use 0.9) or pure black (use 0.04). The kit already adds a filmic tone curve, a light vignette and grain.
- **Materials.** Use `makeMaterial` kinds (wood, marble, brushed-metal, fabric, leather, concrete, fruit, leaf, glass, ceramic, paint, rubber, paper, gold, chrome, liquid). Roughness is never 0 or 1 on a real surface.
- **Floor.** A glossy floor (`studio.glossyFloor`) gives reflections and grounds the object.
- **Small props.** A pebble, a bean, a napkin, a cushion: two or three small things make a scene believable.

## Limits (know them)

- No true global illumination: bounce light is approximated by the sky light and the environment map.
- Reflections: the floor plane and the environment only. Objects do not reflect each other.
- Glass is a thin-shell approximation; textures are procedural, so close-ups look simpler than a photo.
- Time: the render measures the machine and lowers resolution and samples to fit. Keep the scene small (under 40 objects, one glass object at most when you can) so it finishes in the limit.
