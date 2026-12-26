# A coupe on a studio floor

A car-like form in a photo studio: red clearcoat paint, dark glass, chrome wheels, a polished black floor that
mirrors it. The body is an extruded side profile with a large bevel, so every edge is round. 50 mm lens, f/5.6.
Real size in metres: 4.4 m long, 1.8 m wide, 1.25 m high.

```webgl
<body>
<script type="module">
import { THREE, makeStudio, makeCamera, makeMaterial, renderRealistic } from 'realism';
const W = 1280, H = 720;
const studio = makeStudio({ width: W, height: H, background: '#1d1e22', floor: 'none', lights: 'softbox', keyDirection: [-0.4, 0.85, 0.5], keyIntensity: 3.2 });
const camera = makeCamera({ width: W, height: H, focalLength: 50, fNumber: 5.6, position: [6.4, 1.15, 5.2], target: [0.1, 0.55, 0] });
const mesh = (geometry, material, x, y, z) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); return studio.add(m); };

// a polished dark floor: it shows a soft mirror image of the car
studio.glossyFloor({ material: new THREE.MeshPhysicalMaterial({ color: '#1f2024', roughness: 0.18, clearcoat: 0.6 }), size: 60, strength: 0.28, blur: 0.012 });

// the body: a side silhouette (x along the car, y up) pushed out across the width with rounded edges
const side = new THREE.Shape();
side.moveTo(-2.15, 0.32);
side.lineTo(2.0, 0.32);
side.bezierCurveTo(2.2, 0.36, 2.24, 0.5, 2.18, 0.62);       // the nose
side.bezierCurveTo(1.8, 0.7, 1.2, 0.78, 0.75, 0.88);          // the bonnet
side.lineTo(-1.2, 0.9);                                       // the belt line
side.bezierCurveTo(-1.9, 0.92, -2.2, 0.8, -2.2, 0.6);         // the tail
side.bezierCurveTo(-2.22, 0.45, -2.2, 0.36, -2.15, 0.32);
const bodyGeometry = new THREE.ExtrudeGeometry(side, { depth: 1.3, bevelEnabled: true, bevelThickness: 0.22, bevelSize: 0.2, bevelSegments: 24, curveSegments: 96 });
bodyGeometry.translate(0, 0, -0.65);
const paint = makeMaterial('paint', { color: '#b0121a' });
mesh(bodyGeometry, paint, 0, 0, 0);

// the cabin: a smaller rounded shape of dark glass
const cabin = new THREE.Shape();
cabin.moveTo(-1.25, 0.88);
cabin.bezierCurveTo(-0.9, 1.2, -0.5, 1.27, -0.1, 1.27);
cabin.bezierCurveTo(0.35, 1.26, 0.55, 1.1, 0.8, 0.88);
const cabinGeometry = new THREE.ExtrudeGeometry(cabin, { depth: 1.0, bevelEnabled: true, bevelThickness: 0.2, bevelSize: 0.18, bevelSegments: 24, curveSegments: 64 });
cabinGeometry.translate(0, -0.02, -0.5);
mesh(cabinGeometry, new THREE.MeshPhysicalMaterial({ color: '#0d1013', roughness: 0.05, clearcoat: 1, metalness: 0.3 }), 0, 0, 0);

// wheels: rubber tyres, bright rims, and dark wheel arches
for (const [x, z] of [[1.35, 0.78], [1.35, -0.78], [-1.3, 0.78], [-1.3, -0.78]]) {
  const side = Math.sign(z);
  const tyre = mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.26, 48), makeMaterial('rubber', { color: '#161616' }), x, 0.34, z);
  const rim = mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.27, 48), makeMaterial('chrome'), x, 0.34, z + side * 0.005);
  const arch = mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.1, 48), new THREE.MeshStandardMaterial({ color: '#050505', roughness: 1 }), x, 0.37, z - side * 0.07);
  for (const part of [tyre, rim, arch]) part.rotation.x = Math.PI / 2;
}

// lights: two headlights and a tail light bar
for (const z of [0.5, -0.5]) mesh(new THREE.SphereGeometry(0.09, 24, 16), new THREE.MeshStandardMaterial({ color: '#fff6e0', emissive: '#fff0d0', emissiveIntensity: 2 }), 2.36, 0.58, z).scale.set(0.5, 0.55, 1.4);
mesh(new THREE.BoxGeometry(0.03, 0.05, 1.2), new THREE.MeshStandardMaterial({ color: '#ff2a2a', emissive: '#ff1010', emissiveIntensity: 2.5 }), -2.42, 0.64, 0);

await renderRealistic(studio.renderer, studio.scene, camera, { samples: 24, time_budget_ms: 12000 });
</script>
</body>
```

## What makes it look real
- Clearcoat paint on a big bevel: the studio softboxes draw long, soft highlights along the body, as on a real car.
- A polished floor with a 28 % mirror and a soft blur, and a soft contact shadow under the tyres.
- Dark glass that reflects instead of being black; chrome rims that catch the room light.
- A 50 mm lens at 8 m, a three-quarter view from a low camera, a dark seamless background.
