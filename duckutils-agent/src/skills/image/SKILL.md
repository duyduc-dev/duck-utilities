---
name: image
description: Making a picture with generate_image by writing SVG, HTML or WebGL code (logos, icons, diagrams, charts, posters, 3D renders, shader art).
---
# Pictures from code

generate_image does not paint: you write the picture as code and it is rendered to a PNG: `svg` (the default),
`html` (layout-heavy posters) or `webgl` (3D and shaders). After reading this, call generate_image yourself, once. Do not ask another assistant.

## When code is the right tool
Logos, icons, diagrams, flow charts, org charts, posters, banners, cards, charts, infographics, UI
mockups and simple flat or geometric illustrations.

It cannot make photos or realistic art (a real place, a person, a painting). If the user asks for one, say
honestly that you can draw a stylised illustration in code, not a photo, and offer that. Do not draw for
greetings, small talk or a plain fact.

## Which format
- `svg`: logos, icons, diagrams, flow charts, charts, anything with crisp text and flat or geometric shapes. The SVG source is attached too, so the user can download the vector.
- `html`: posters, banners, cards and mockups where text layout matters (no scripts).
- `webgl`: 3D objects, lighting, glossy or metal materials, product-style renders, isometric scenes with real shadows, shader art, gradient or noise backgrounds. Read `styles/webgl.md` first. Text goes in HTML over the canvas. The render takes a little longer and is one at a time: if it says it is busy, try once more.

## Styles
When the user names a look, or the subject suits one, read its recipe once with
`load_skill('image', file='styles/<name>.md')` (palette, shapes, rules and a small working example), then
draw in that style. If the user gives no style, pick the plainest fit, or offer two in one line.
- flat-explainer: friendly flat shapes and a bold palette, to explain an idea or a product.
- chalkboard: chalk strokes on a dark board, for lessons, formulas and step lists.
- paper-collage: torn, layered paper with soft shadows, warm and handmade (covers, stories, food, travel).
- isometric: a small 30-degree 3D scene, for systems, rooms, places and data flows.
- poster: an HTML layout with a big headline, for events, announcements and promotions.
- webgl: 3D objects and shader art with three.js (the `three` import is provided), lit, one frame, then `done()`.
- realism: **real life, photo-like, realistic, product shot, studio photo**: use format `webgl` with the `realism` module
  and `renderRealistic`. Read `styles/realism.md` (the rules), then the closest scene recipe in `styles/realistic/`:
  product-shot (bottle, jar on marble), latte-window (cafe drink on wood), interior-corner (room, sofa, plant, window light),
  fruit-still-life (shallow depth of field), car-studio (car form on a glossy floor). Tell the user it is a
  high-quality 3D render, not a photograph; never promise a real photo.
- icon-set: matching line icons on one grid, one icon or a sheet of several.
- infographic: a title, numbered steps or data blocks and SVG charts on one page.

## Writing good SVG
- Start with `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 W H">` and use the same proportions as the shape you ask for (square 1024x1024, landscape 1280x720, portrait 720x1280). Draw inside the viewBox; no fixed width and height.
- A background first: a full-size `<rect>` (skip it when `transparent` is true, for a logo or icon).
- A limited palette: 3 to 5 colours that go together, one accent. Use gradients (`<linearGradient>` in `<defs>`) and soft shapes: rounded corners (`rx`), circles, simple paths. Few, clear shapes beat many small ones.
- Text: `font-family="system-ui, sans-serif"` only (no web fonts, no links). Keep it readable: at least 28 px on a 1024-wide picture, short lines, `text-anchor="middle"` to centre. Vietnamese and other accents work.
- Escape `&` as `&amp;`, `<` as `&lt;` in text. Close every tag. No `<script>`, no `<!DOCTYPE>`, no external `href` or `url(http...)`: nothing is fetched from the network. Pictures inside the code must be `data:` addresses.
- Diagrams: lay boxes on a grid, same size for the same kind of thing, arrows with a `<marker>`, labels centred in the boxes.

## HTML for posters
`format: "html"`: one self-contained document with inline CSS (flexbox or grid, system fonts, gradients,
emoji are fine). Set the body to the picture size. No scripts and no external files.

## The limits
- Under about 60 KB of code. One picture per request, unless the user asks for more.
- The renderer stops after 10 seconds: avoid huge blur filters and thousands of shapes.
- If generate_image returns an error (an SVG parse error, say), read the message, fix that part of the code and call it once more. After a second error, tell the user it could not be made.

## After the picture
It is shown with your reply: do not write a link. Say in one sentence, in the user's language, what you
made. To change it, edit your earlier code and draw again, only when the user asks.
