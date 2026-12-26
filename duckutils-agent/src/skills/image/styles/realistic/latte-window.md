# A latte on a wooden table by a window

A cafe photo: a tall glass of latte with milk layers and foam, a saucer and spoon, coffee beans, a linen napkin,
a bright window far behind that melts into soft bokeh. Daylight from the left, 85 mm lens at f/2.

```webgl
<body>
<script type="module">
import { THREE, makeStudio, makeCamera, makeMaterial, lathe, roundedBox, renderRealistic } from 'realism';
const W = 1280, H = 720;
const studio = makeStudio({ width: W, height: H, background: '#b9ad9c', floor: 'none', lights: 'daylight', keyDirection: [-0.75, 0.5, 0.35] });
const camera = makeCamera({ width: W, height: H, focalLength: 85, fNumber: 2.4, position: [0.52, 0.27, 0.98], target: [0.01, 0.06, 0] });
const mesh = (geometry, material, x, y, z) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); return studio.add(m); };

// the table: oak planks, satin, a faint reflection
studio.glossyFloor({ material: makeMaterial('wood', { scale: 10, color: '#6b4223', color2: '#b98350', roughness: 0.3, bump: 0.35 }), size: 8, strength: 0.03, blur: 0.03 });

// a linen napkin under the saucer
const napkin = mesh(roundedBox(0.3, 0.004, 0.24, 0.002), makeMaterial('fabric', { color: '#c4b9a4', scale: 3 }), -0.02, 0.002, 0.03);
napkin.rotation.y = 0.35;

// saucer and spoon
mesh(lathe([[0, 0.004], [0.04, 0.004], [0.075, 0.012], [0.08, 0.016], [0.077, 0.017], [0.04, 0.009], [0, 0.009]]), makeMaterial('ceramic', { color: '#ece5d6' }), 0, 0.004, 0);
const spoon = mesh(new THREE.CapsuleGeometry(0.003, 0.11, 8, 16), makeMaterial('chrome'), 0.045, 0.021, 0.07);
spoon.rotation.set(0, 0, Math.PI / 2); spoon.rotation.y = 0.5;

// the glass, and the layers of the drink inside it (espresso, milk coffee, foam)
const outline = [[0, 0.008], [0.03, 0.008], [0.034, 0.013], [0.036, 0.07], [0.038, 0.115], [0.0385, 0.12]];
mesh(lathe(outline), makeMaterial('glass', { tint: '#dfe8e4', absorb: 0.4 }), 0, 0.012, 0);
const layer = (r0, r1, y0, y1, color) => mesh(lathe([[0, y0], [r0, y0], [r1, y1], [0, y1]], { smooth: 2 }), makeMaterial('liquid', { color }), 0, 0.012, 0);
layer(0.029, 0.032, 0.009, 0.04, '#3a1f10');
layer(0.032, 0.0345, 0.04, 0.075, '#a56f3f');
layer(0.0345, 0.0365, 0.075, 0.098, '#e6d3b4');
mesh(new THREE.SphereGeometry(0.0366, 48, 16, 0, Math.PI * 2, 0, Math.PI / 7), makeMaterial('paper', { color: '#f0e4cc' }), 0, 0.098 + 0.012 - 0.0085, 0).scale.y = 0.6;

// coffee beans: small ellipsoids, each a little different
for (let i = 0; i < 9; i++) {
  const a = 1.2 + i * 0.7, d = 0.11 + (i % 3) * 0.03;
  const bean = mesh(new THREE.SphereGeometry(0.0055, 16, 12), makeMaterial('ceramic', { color: '#2a160c', roughness: 0.4 }), Math.cos(a) * d, 0.0035, Math.sin(a) * d);
  bean.scale.set(1.3, 0.7, 0.9); bean.rotation.y = i * 1.7;
}

// the window behind: a bright panel with a frame, far enough to be pure bokeh
const light = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff4e0').multiplyScalar(1.7) });
const window_ = mesh(new THREE.PlaneGeometry(1.6, 1.0), light, -0.5, 0.7, -2.1);
mesh(new THREE.BoxGeometry(0.04, 1.0, 0.02), makeMaterial('paint', { color: '#e8e2d6' }), -0.5, 0.7, -2.09);
mesh(new THREE.BoxGeometry(1.6, 0.04, 0.02), makeMaterial('paint', { color: '#e8e2d6' }), -0.5, 0.7, -2.09);
window_.castShadow = false;
mesh(new THREE.PlaneGeometry(8, 3.5), makeMaterial('paper', { color: '#8a7f72' }), 0, 1.5, -2.15).castShadow = false;

await renderRealistic(studio.renderer, studio.scene, camera, { samples: 24, time_budget_ms: 12000 });
</script>
</body>
```

## What makes it look real
- A shallow depth of field (f/2, 85 mm): the glass is sharp, the window becomes soft light shapes.
- Wood grain, a satin table and a faint reflection; linen with a visible weave; tiny props (beans) off centre.
- The drink is stacked layers (dark, mid, light foam), not one flat colour.
- A warm key from the window side, cool sky fill, no pure white.
