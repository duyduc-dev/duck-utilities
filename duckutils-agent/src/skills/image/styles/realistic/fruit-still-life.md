# Fruit still life with shallow depth of field

A painter's table: a ceramic bowl of oranges and an apple, a lemon, grapes, a folded linen cloth and a knife, in warm
low sunlight against a dark wall. 85 mm lens at f/1.8 focused on the front orange, so the back of the bowl and the wall go soft.

```webgl
<body>
<script type="module">
import { THREE, makeStudio, makeCamera, makeMaterial, lathe, roundedBox, renderRealistic } from 'realism';
const W = 1280, H = 720;
const studio = makeStudio({ width: W, height: H, background: '#2d2621', floor: 'none', lights: 'sunset', keyDirection: [-0.75, 0.38, 0.5], keyIntensity: 4 });
const camera = makeCamera({ width: W, height: H, focalLength: 85, fNumber: 2, position: [0.5, 0.3, 1.0], target: [-0.02, 0.06, 0.03] });
const mesh = (geometry, material, x, y, z) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); return studio.add(m); };
const ball = new THREE.SphereGeometry(1, 48, 32);

// the table, and a dark wall behind it
studio.glossyFloor({ material: makeMaterial('wood', { scale: 6, planks: 3, color: '#4a2d17', color2: '#8a5a33', roughness: 0.2, bump: 0.4 }), size: 6, strength: 0.05, blur: 0.02 });
mesh(new THREE.PlaneGeometry(8, 4), makeMaterial('paper', { color: '#3a322c' }), 0, 2, -0.7).castShadow = false;

// a folded linen cloth
const cloth = mesh(roundedBox(0.42, 0.012, 0.3, 0.005), makeMaterial('fabric', { color: '#a99b82', scale: 2 }), 0.02, 0.006, 0.02);
cloth.rotation.y = -0.3;
const fold = mesh(roundedBox(0.3, 0.02, 0.18, 0.008), makeMaterial('fabric', { color: '#a99b82', scale: 2 }), 0.03, 0.02, 0.0);
fold.rotation.y = -0.3;

// the bowl: a ceramic lathe with a darker glaze inside
mesh(lathe([[0, 0], [0.045, 0], [0.07, 0.012], [0.115, 0.05], [0.12, 0.06], [0.115, 0.061], [0.108, 0.056], [0.06, 0.022], [0, 0.016]]), makeMaterial('ceramic', { color: '#2f5a6e' }), -0.05, 0.012, -0.05);

// the fruit: each a little different in size, colour and position
const oranges = [[-0.085, 0.092, -0.08, 0.038], [-0.03, 0.096, -0.11, 0.04], [-0.06, 0.125, -0.045, 0.037], [-0.1, 0.085, -0.02, 0.036], [0.0, 0.087, -0.035, 0.039]];
oranges.forEach(([x, y, z, r], i) => {
  const fruit = mesh(ball, makeMaterial('fruit', { seed: 3 + i, scale: 1 }), x, y, z);
  fruit.scale.set(r, r * 0.94, r);
  fruit.rotation.set(i, i * 2, 0);
});
const apple = mesh(ball, makeMaterial('fruit', { color: '#a3201b', color2: '#d9792b', seed: 21 }), 0.1, 0.048, 0.08);
apple.scale.set(0.04, 0.036, 0.04);
const lemon = mesh(ball, makeMaterial('fruit', { color: '#e8c619', color2: '#f3e06a', seed: 8 }), 0.04, 0.039, 0.13);
lemon.scale.set(0.045, 0.027, 0.028);
lemon.rotation.y = 0.5;
for (let i = 0; i < 22; i++) {
  const a = i * 2.4, r = 0.012 + (i % 3) * 0.004;
  const grape = mesh(ball, makeMaterial('liquid', { color: '#3b1f4d' }), 0.16 + Math.cos(a) * 0.02 * (1 + i / 22), 0.025 + (i % 4) * 0.004, -0.06 + Math.sin(a) * 0.02 + i * 0.004);
  grape.scale.setScalar(0.011);
}

// a knife with a wooden handle
const blade = mesh(roundedBox(0.16, 0.002, 0.022, 0.001), makeMaterial('brushed-metal'), -0.2, 0.0265, 0.12);
blade.rotation.y = 0.4;
const handle = mesh(roundedBox(0.09, 0.016, 0.02, 0.006), makeMaterial('wood', { color: '#2d1a0e', color2: '#5a3a20' }), -0.325, 0.03, 0.06);
handle.rotation.y = 0.4;

await renderRealistic(studio.renderer, studio.scene, camera, { samples: 24, time_budget_ms: 12000 });
</script>
</body>
```

## What makes it look real
- f/1.8 at 60 cm: only the front orange is sharp; the bowl rim, the back fruit and the wall melt away.
- Every fruit is different (size, colour, rotation, texture seed); none sit in a perfect pattern.
- Warm low sun, a cool shadow side, a dark wall: a painter's light, never pure black.
- A rough, dimpled skin (fruit texture) and a thin gloss; a cloth and a knife for context.
