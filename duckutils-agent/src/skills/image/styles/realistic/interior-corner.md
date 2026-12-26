# Interior corner: sofa, plant and daylight

A living-room corner: oak floor, plaster walls, a window in the left wall that throws a patch of sunlight on the floor,
a fabric sofa with cushions, a coffee table, a potted plant. 35 mm lens, f/5.6. Light comes through the real opening
of the wall, so the window shape appears on the floor.

```webgl
<body>
<script type="module">
import { THREE, makeStudio, makeCamera, makeMaterial, lathe, roundedBox, renderRealistic } from 'realism';
const W = 1280, H = 720;
const studio = makeStudio({ width: W, height: H, background: '#cfd6df', floor: 'none', lights: 'daylight', keyDirection: [-0.85, 0.5, 0.2], keyIntensity: 7 });
const camera = makeCamera({ width: W, height: H, focalLength: 28, fNumber: 5.6, position: [2.9, 1.45, 3.7], target: [-0.6, 0.75, -1.0] });
const mesh = (geometry, material, x, y, z) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); return studio.add(m); };
const plaster = makeMaterial('paper', { color: '#ddd7cb' });

// floor (oak, satin) and the two walls; the left wall has a window opening 1.4 x 1.3 m
studio.glossyFloor({ material: makeMaterial('wood', { scale: 6, planks: 5, color: '#8a5b34', color2: '#c99a68', roughness: 0.1 }), size: 12, strength: 0.06, blur: 0.02 });
mesh(new THREE.BoxGeometry(8, 3, 0.15), plaster, 0, 1.5, -2.5);
mesh(new THREE.BoxGeometry(0.15, 0.85, 8), plaster, -3, 0.425, 0);
mesh(new THREE.BoxGeometry(0.15, 0.85, 8), plaster, -3, 2.575, 0);
mesh(new THREE.BoxGeometry(0.15, 1.3, 3.15), plaster, -3, 1.5, -2.425);
mesh(new THREE.BoxGeometry(0.15, 1.3, 3.45), plaster, -3, 1.5, 2.275);
for (const z of [-0.5, 0.2]) mesh(new THREE.BoxGeometry(0.06, 1.3, 0.05), makeMaterial('paint', { color: '#e9e4da' }), -3, 1.5, z);
mesh(new THREE.BoxGeometry(0.06, 0.05, 1.4), makeMaterial('paint', { color: '#e9e4da' }), -3, 1.5, -0.15);

// the sofa: rounded boxes in a grey-blue fabric
const fabric = makeMaterial('fabric', { color: '#7f8ea3', scale: 6 });
mesh(roundedBox(2.1, 0.42, 0.95, 0.06), fabric, -0.9, 0.21, -1.8);
mesh(roundedBox(2.1, 0.5, 0.22, 0.08), fabric, -0.9, 0.62, -2.18);
for (const x of [-1.95, 0.15]) mesh(roundedBox(0.2, 0.3, 0.95, 0.07), fabric, x, 0.55, -1.8);
for (const [x, z] of [[-1.5, -1.8], [-0.3, -1.8]]) mesh(roundedBox(0.8, 0.14, 0.8, 0.06, 6), fabric, x, 0.49, z);
const pillow = mesh(roundedBox(0.4, 0.4, 0.12, 0.05, 6), makeMaterial('fabric', { color: '#c9a35a', scale: 6 }), -1.55, 0.78, -1.95);
pillow.rotation.set(-0.25, 0.35, 0.1);

// a coffee table and a rug
mesh(roundedBox(1.0, 0.03, 0.6, 0.01), makeMaterial('wood', { scale: 1, color: '#4d3220', color2: '#8a6040' }), -0.7, 0.4, -0.6);
for (const [x, z] of [[-1.15, -0.85], [-0.25, -0.85], [-1.15, -0.35], [-0.25, -0.35]]) mesh(new THREE.CylinderGeometry(0.02, 0.016, 0.385, 16), makeMaterial('brushed-metal', { color: '#3a3a3d' }), x, 0.19, z);
mesh(roundedBox(2.6, 0.012, 1.9, 0.005), makeMaterial('fabric', { color: '#b9ad9a', scale: 8 }), -0.7, 0.006, -0.5);

// the plant: a ceramic pot and leaves that fan out, each a flattened ellipsoid
mesh(lathe([[0, 0], [0.16, 0], [0.2, 0.2], [0.22, 0.4], [0.19, 0.42], [0, 0.4]]), makeMaterial('ceramic', { color: '#d8cdbb' }), -2.5, 0, -1.9);
const leafMaterial = makeMaterial('leaf', { scale: 1 });
for (let i = 0; i < 14; i++) {
  const a = i * 2.4, lean = 0.5 + (i % 4) * 0.12, length = 0.5 + (i % 5) * 0.1;
  const leaf = mesh(new THREE.SphereGeometry(1, 24, 12), leafMaterial, -2.5 + Math.cos(a) * 0.12, 0.62 + (i % 5) * 0.09, -1.9 + Math.sin(a) * 0.12);
  leaf.scale.set(0.05, 0.012, length / 2);
  leaf.rotation.set(0, -a + Math.PI / 2, 0); leaf.rotateX(-lean); leaf.translateZ(length / 2);
}

await renderRealistic(studio.renderer, studio.scene, camera, { samples: 24, time_budget_ms: 12000 });
</script>
</body>
```

## What makes it look real
- The light enters through a real opening: the window casts its shape on the floor, soft sky light fills the room.
- A wide lens (28 mm, f/5.6): everything in focus, strong perspective; real room scale in metres.
- Rounded edges on all furniture, a visible fabric weave, wood grain on the floor and the table.
- Off-centre composition, slight asymmetry in the leaves and pillow; a rug grounds the furniture.
