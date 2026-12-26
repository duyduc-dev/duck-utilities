# Poster (HTML and CSS)

Purpose: events, announcements, promotions, covers: a layout with a strong headline. Use
`format: "html"`, portrait 720x1280 (or landscape 1280x720). Text of any language works, Vietnamese
included, with the system fonts.

## Palette (pick one, two colours plus a neutral)
- Warm: `#2B1B17` dark, `#F5E6D3` cream, `#D9482B` accent
- Fresh: `#0E2A47` navy, `#F4F7FB` white, `#FFB400` accent
- Calm: `#16302B` green, `#F1EFE7` paper, `#E58F65` accent

## Type
- `font-family: system-ui, "Helvetica Neue", Arial, sans-serif` (no web fonts, no links). Headline 96 to 140 px, weight 800, line-height 1.0; subtitle 36 to 44 px; details 28 px or more.
- Set the headline in at most 3 short lines; use `text-transform: uppercase` only for short Latin text (not for Vietnamese tone marks that crowd).

## Layout
- Set `html, body { margin: 0; width: 720px; height: 1280px }` and use a grid or flexbox with a safe margin of 64 px on every side.
- Hierarchy: one headline, one subtitle or date, 1 to 3 short details, one small line (place or contact). Four levels at most.
- Contrast: a dark background with light text or the reverse; the accent only on one or two words or a shape. Add a big shape (a circle, a band) with CSS for interest.

## Example
```html
<body style="margin:0;width:720px;height:1280px;background:#2B1B17;color:#F5E6D3;font-family:system-ui,Arial,sans-serif;position:relative;overflow:hidden">
  <div style="position:absolute;right:-140px;top:-120px;width:520px;height:520px;border-radius:50%;background:#D9482B"></div>
  <div style="position:absolute;inset:64px;display:flex;flex-direction:column;justify-content:flex-end">
    <div style="font-size:34px;letter-spacing:6px;color:#D9482B;font-weight:700">12 - 14 THÁNG 6</div>
    <div style="font-size:128px;line-height:1;font-weight:800;margin:16px 0 28px">Lễ hội cà phê Việt</div>
    <div style="font-size:40px;line-height:1.3">Hương vị của buổi sáng, ở mọi góc phố.</div>
    <div style="font-size:28px;margin-top:48px;opacity:.7">Công viên Thống Nhất, Hà Nội</div>
  </div>
</body>
```

## Common mistakes
- Text smaller than 28 px, or grey on a coloured background: it is unreadable when the picture is small.
- Many fonts and many colours: one family, a palette of two.
- Content that touches the edges: keep the 64 px margin.
- A `<script>`, an external image or font link: nothing is fetched.
