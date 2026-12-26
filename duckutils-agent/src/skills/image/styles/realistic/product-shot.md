# Product shot: a bottle and a jar on marble

A product photo: polished marble that mirrors the products, soft window-box light, a bottle of tinted glass with a paper label, a ceramic
jar with a gold lid, a pebble for scale. 85 mm lens, f/4, so the marble falls out of focus. Adapt the shapes,
colours and label; keep the studio, camera and render lines.

```webgl
<body>
<script type="module">
import { THREE, makeStudio, makeCamera, makeMaterial, lathe, roundedBox, renderRealistic } from 'realism';
const W = 1280, H = 720;
const studio = makeStudio({ width: W, height: H, background: '#d8d3cb', floor: 'none', lights: 'softbox' });
const camera = makeCamera({ width: W, height: H, focalLength: 85, fNumber: 4, position: [0.5, 0.3, 1.5], target: [0.02, 0.09, 0] });
const mesh = (geometry, material, x, y, z) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); return studio.add(m); };

// the table: polished marble that reflects the products softly (the floor is at y = 0)
studio.glossyFloor({ material: makeMaterial('marble', { scale: 14, color: '#dedad3' }), strength: 0.22, blur: 0.006 });

// the bottle: tinted glass turned on a lathe, with a paper label and a metal cap
const bottleProfile = [[0, 0], [0.033, 0], [0.036, 0.004], [0.037, 0.04], [0.037, 0.13], [0.033, 0.17], [0.017, 0.2], [0.012, 0.215], [0.012, 0.24], [0, 0.24]];
const glass = makeMaterial('glass', { tint: '#4f9f7c', absorb: 0.09 });
mesh(lathe(bottleProfile), glass, -0.06, 0, 0);
const wine = lathe([[0, 0.004], [0.0335, 0.004], [0.0345, 0.04], [0.0345, 0.12], [0.031, 0.16], [0, 0.16]]);
mesh(wine, makeMaterial('liquid', { color: '#c79a1a' }), -0.06, 0, 0);
mesh(new THREE.CylinderGeometry(0.0375, 0.0375, 0.075, 96, 1, true), makeMaterial('paper', { color: '#e6dcc4' }), -0.06, 0.085, 0);
mesh(new THREE.CylinderGeometry(0.0135, 0.0135, 0.03, 48), makeMaterial('gold'), -0.06, 0.245, 0);

// a jar with a gold lid, and a pebble: small things that make it look real
mesh(lathe([[0, 0], [0.04, 0], [0.043, 0.006], [0.043, 0.05], [0.04, 0.056], [0, 0.056]]), makeMaterial('ceramic', { color: '#e9e2d3' }), 0.1, 0, 0.05);
mesh(new THREE.CylinderGeometry(0.0415, 0.0415, 0.016, 64), makeMaterial('gold'), 0.1, 0.064, 0.05);
const pebble = mesh(new THREE.SphereGeometry(0.022, 32, 24), makeMaterial('concrete', { color: '#8d8a84', scale: 4 }), 0.045, 0.012, 0.12);
pebble.scale.set(1.3, 0.55, 1);

await renderRealistic(studio.renderer, studio.scene, camera, { samples: 24, time_budget_ms: 12000 });
</script>
</body>
```

## What makes it look real
- Real size in metres: a bottle 24 cm, a jar 5 cm, a table slab with a visible thickness and a soft edge.
- Glass has colour from its thickness (`tint`, `absorb`), the liquid inside is a slightly smaller lathe.
- One soft key light from the front left, a cool fill, an f/4 lens: the marble goes soft behind the products.
- Small props, no perfect symmetry, nothing pure white or pure black.
