# WebGL (3D and shaders)

Purpose: 3D objects, lighting, glossy or metal materials, product-style renders, isometric scenes with
real shadows, shader art, gradient and noise backgrounds. Not for logos, icons, diagrams, charts or crisp
text (use svg), and not for layouts (use html). `format: "webgl"`: one self-contained HTML page whose
script draws once and then calls `done()`.

## The rules of the page
- three.js is provided: `import * as THREE from 'three';` inside `<script type="module">`. Nothing else is loaded: no textures, models, fonts or CDN links; no `fetch`. Raw WebGL2 (`canvas.getContext('webgl2')`) works too.
- Draw ONE frame: no `requestAnimationFrame` loop, no animation. Then call `done()` (or set `window.__ready = true`). Without it the render waits 10 s and fails.
- Canvas at most 2048 px a side; use the picture size you ask for. `renderer.setSize(W, H)` once, `body { margin: 0 }` is already set.
- Text: not in WebGL. Put an HTML element over the canvas (`position: absolute`, big system-ui text, 28 px or more): it is part of the picture.
- Do not name a variable `location`, `name` or `top` at the top level of a classic script (they clash with `window`).
- Errors: if the render says "the 3D page has an error", fix that line and call once more.

## Example: a minimal scene that always draws something
Camera, light, floor, one object, one `render`, `done()`:

```webgl
<body>
<script type="module">
import * as THREE from 'three';
const W = 1024, H = 1024;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(W, H);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xeef3f9);
const camera = new THREE.PerspectiveCamera(35, W / H, 0.1, 100);
camera.position.set(4, 3, 6);
camera.lookAt(0, 0.8, 0);
scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 2.5);
sun.position.set(4, 6, 3);
sun.castShadow = true;
scene.add(sun);
const floor = new THREE.Mesh(new THREE.CircleGeometry(6, 64), new THREE.MeshStandardMaterial({ color: 0xffffff }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);
const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), new THREE.MeshPhysicalMaterial({ color: 0xffc83d, roughness: 0.25, clearcoat: 1 }));
ball.position.y = 1;
ball.castShadow = true;
scene.add(ball);
renderer.render(scene, camera);
done();
</script>
</body>
```

## Palette and looks
- Palette: a soft background `#EEF3F9` or a dark `#14192B`, objects in 1 to 3 saturated colours (`#FFC83D`, `#3B82F6`, `#FF6B6B`), a white floor that only catches shadows.
- Glossy: `MeshPhysicalMaterial` with `roughness` 0.1 to 0.3 and `clearcoat: 1`. Metal: `metalness: 1`, `roughness` 0.2 to 0.4. Glass-like: `transmission: 1`, `thickness: 1`, `roughness: 0.05` over a coloured floor.
- Reflections need something to reflect: a small environment from core three, no files: build a `THREE.Scene` of a big `BackSide` sphere and two bright `MeshBasicMaterial` planes (softboxes), then `const env = new THREE.PMREMGenerator(renderer).fromScene(envScene).texture; scene.environment = env;`.
- Shapes: spheres, boxes, cylinders, cones, tori, `LatheGeometry` for vases; build characters from a few squashed spheres (`mesh.scale.set(1, 0.8, 1.2)`).
- Light: one shadow-casting `DirectionalLight` (about 2.5), a `HemisphereLight` (about 1) for fill. Camera `fov` 30 to 40, a little above the object.

## Shader art
Raw WebGL2: a full-screen quad, a fragment shader with `fbm` noise or smooth colour gradients, one `drawArrays`, then `done()`. Draw the text as HTML over the canvas.

## Common mistakes
- No `done()`, or an animation loop: the frame is never "ready".
- An external texture, model, font or CDN `import`: blocked; use colours, procedural shapes and the `three` import.
- No light: a `MeshStandardMaterial` is black without lights.
- Text in 3D (`TextGeometry`, needs a font file): use an HTML layer instead.
- A canvas over 2048 px, or a thousand high-poly meshes: the render stops after 10 s.
