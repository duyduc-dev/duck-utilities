// DuckAI realism kit: makes a three.js scene look like a studio photograph. Our own code (MIT, like the rest of
// the project). No network: everything is generated here.
//
//   import { makeStudio, makeCamera, makeMaterial, roundedBox, lathe, renderRealistic } from 'realism';
//
//   const studio = makeStudio({ width: 1280, height: 720, background: '#e6e2dc', floor: 'shadowcatcher', lights: 'softbox' });
//   const camera = makeCamera({ width: 1280, height: 720, focalLength: 85, fNumber: 2.8, position: [0.5, 0.35, 0.9], target: [0, 0.1, 0] });
//   studio.add(mesh);                        // casts and receives shadows
//   await renderRealistic(studio.renderer, studio.scene, camera, { samples: 24, time_budget_ms: 12000 });  // calls done()
//
// Units are METRES: a bottle is 0.25 high, a table 0.75, a room 4 wide. The y axis is up, the floor is y = 0.
//
// renderRealistic is a small path tracer in spirit: it renders `samples` frames, each with a different sub-pixel
// camera shift (anti-aliasing), a different point on the lens (depth of field), a different point on the
// softbox (soft shadows) and a different direction of sky light (ambient occlusion), and averages them in a
// float target. Then one pass adds a film tone curve, subtle bloom, vignette, grain and a trace of
// chromatic aberration. It stops early when the time budget is used up, so it always finishes.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { makeMaterial } from './realism-materials.js';

export { THREE, makeMaterial };
export { roundedBox, lathe, capsule } from './realism-shapes.js';

const LIGHTS = {
  // key: direction toward the light (y up), colour, intensity, softness (angular radius, radians)
  softbox: { key: [-0.55, 0.75, 0.65], keyColor: '#fff2e2', keyIntensity: 2.5, softness: 0.22, fill: [0.8, 0.35, 0.4], fillColor: '#d6e4ff', fillIntensity: 0.55, sky: 0.85, skyColor: '#eaf1ff', env: 0.55 },
  daylight: { key: [-0.7, 0.55, 0.45], keyColor: '#fff5e6', keyIntensity: 4.2, softness: 0.06, fill: [0.6, 0.3, -0.2], fillColor: '#cfe0ff', fillIntensity: 0.45, sky: 1.6, skyColor: '#d9e8ff', env: 0.8 },
  sunset: { key: [-0.8, 0.22, 0.4], keyColor: '#ffa56a', keyIntensity: 4.5, softness: 0.08, fill: [0.5, 0.4, -0.3], fillColor: '#7f9ad9', fillIntensity: 0.4, sky: 0.9, skyColor: '#f2b5a0', env: 0.6 },
};

const ACES = (x) => (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);

// the colour to put in the scene so that, after the film curve, it shows as `hex` on the screen
function preTonemapped(hex, exposure) {
  const target = new THREE.Color(hex); // linear
  const out = new THREE.Color();
  for (const channel of ['r', 'g', 'b']) {
    let low = 0, high = 50;
    for (let i = 0; i < 40; i++) {
      const mid = (low + high) / 2;
      if (Math.min(1, Math.max(0, ACES(mid * exposure * 0.6))) < target[channel]) low = mid; else high = mid;
    }
    out[channel] = (low + high) / 2;
  }
  return out;
}

function skyEnvironment(preset) {
  const scene = new THREE.Scene();
  const top = new THREE.Color(preset === 'sunset' ? '#5d6fb0' : '#7fa6e0');
  const horizon = new THREE.Color(preset === 'sunset' ? '#f6a47a' : '#f4f1ea');
  const ground = new THREE.Color('#9a9588');
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(50, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { top: { value: top }, horizon: { value: horizon }, ground: { value: ground } },
      vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform vec3 top, horizon, ground; varying vec3 p; void main(){ float h = p.y; vec3 c = h > 0. ? mix(horizon, top, pow(h, .6)) : mix(horizon, ground, pow(-h, .5)); gl_FragColor = vec4(c, 1.); }',
    })
  );
  scene.add(dome);
  const sun = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(preset === 'sunset' ? '#ffb27a' : '#fff6e0').multiplyScalar(30) }));
  const d = new THREE.Vector3(...LIGHTS[preset].key).normalize().multiplyScalar(40);
  sun.position.copy(d);
  scene.add(sun);
  return scene;
}

/**
 * The studio: renderer, scene, lights, environment and floor.
 * options: width, height, background ('#e6e2dc'), floor ('shadowcatcher' | 'infinite' | 'none'),
 *          lights ('softbox' | 'daylight' | 'sunset'), exposure (1), keyDirection ([x,y,z]), keyIntensity.
 * Returns { renderer, scene, THREE, add(object, {cast, receive}), floor, key, fill, sky }.
 */
export function makeStudio(options = {}) {
  const { width = 1280, height = 720, background = '#e6e2dc', floor = 'shadowcatcher', lights = 'softbox', exposure = 1 } = options;
  const preset = { ...LIGHTS[lights] };
  if (options.keyDirection) preset.key = options.keyDirection;
  if (options.keyIntensity) preset.keyIntensity = options.keyIntensity;

  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.NoToneMapping; // the film curve is applied in the last pass
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const bg = preTonemapped(background, exposure);
  scene.background = bg;

  // image based lighting: a photo studio (softbox) or a procedural sky
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = (lights === 'softbox' ? pmrem.fromScene(new RoomEnvironment(), 0.04) : pmrem.fromScene(skyEnvironment(lights), 0.02)).texture;
  pmrem.dispose();

  const key = new THREE.DirectionalLight(preset.keyColor, preset.keyIntensity);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  const sky = new THREE.DirectionalLight(preset.skyColor, preset.sky);
  sky.castShadow = true;
  sky.shadow.mapSize.set(1024, 1024);
  const fill = new THREE.DirectionalLight(preset.fillColor, preset.fillIntensity);
  fill.position.set(...preset.fill).multiplyScalar(5);
  scene.add(key, key.target, sky, sky.target, fill);

  let floorMesh = null;
  if (floor === 'shadowcatcher') {
    floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.62, color: 0x15110d }));
  } else if (floor === 'infinite') {
    floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: new THREE.Color(background).multiplyScalar(0.9), roughness: 0.92 }));
    scene.fog = new THREE.Fog(bg, 3, 14);
  }
  if (floorMesh) {
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    floorMesh.userData.isFloor = true;
    scene.add(floorMesh);
  }

  scene.userData.realism = { preset, exposure, lights, keyBase: new THREE.Vector3(...preset.key).normalize(), key, sky };

  return {
    THREE,
    renderer,
    scene,
    floor: floorMesh,
    key,
    fill,
    sky,
    /**
     * A glossy floor at y = 0 that shows a soft reflection of the objects (marble, polished concrete, a studio
     * floor, a lacquered table). options: material (default a polished grey stone), size (60), strength (0.05-0.4:
     * how much it mirrors, 0.2 is a polished stone), blur (0-0.03: how soft the reflection is).
     */
    glossyFloor({ material = new THREE.MeshPhysicalMaterial({ color: '#cfcac3', roughness: 0.25, clearcoat: 0.5 }), size = 60, strength = 0.2, blur = 0.01 } = {}) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.receiveShadow = true;
      mesh.userData.isFloor = true;
      const mirror = { mesh, strength, blur, enabled: true, matrix: new THREE.Matrix4(), jitter: new THREE.Vector2(), map: { value: null } };
      material.onBeforeCompile = (shader) => {
        shader.uniforms.reflectionMap = mirror.map;
        shader.uniforms.reflectionMatrix = { value: mirror.matrix };
        shader.uniforms.mirrorStrength = mirror.strengthUniform = { value: strength };
        shader.uniforms.mirrorJitter = { value: mirror.jitter };
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nuniform mat4 reflectionMatrix; varying vec4 vMirrorUv;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMirrorUv = reflectionMatrix * modelMatrix * vec4(position, 1.0);');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform sampler2D reflectionMap; uniform float mirrorStrength; uniform vec2 mirrorJitter; varying vec4 vMirrorUv;')
          .replace('#include <opaque_fragment>', `
            vec3 mirrorColor = texture2DProj(reflectionMap, vec4(vMirrorUv.xy + mirrorJitter * vMirrorUv.w, vMirrorUv.zw)).rgb;
            float mirrorFresnel = mirrorStrength + (1.0 - mirrorStrength) * pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 5.0);
            outgoingLight = mix(outgoingLight, mirrorColor, mirrorFresnel);
            #include <opaque_fragment>`);
      };
      scene.add(mesh);
      scene.userData.realism.mirror = mirror;
      return mesh;
    },
    // adds an object (and its children) that casts and receives shadows
    add(object, { cast = true, receive = true } = {}) {
      object.traverse((child) => {
        if (child.isMesh) { child.castShadow = cast; child.receiveShadow = receive; }
      });
      scene.add(object);
      return object;
    },
  };
}

/**
 * A physical camera. options: width, height, focalLength (mm, 24-135), fNumber (1.4-16, lower = blurrier
 * background), position [x,y,z], target [x,y,z] (also the point that is in focus), focusDistance (metres, default:
 * the distance to the target), sensor (mm, 36).
 */
export function makeCamera(options = {}) {
  const { width = 1280, height = 720, focalLength = 85, fNumber = 4, position = [0.6, 0.4, 1], target = [0, 0.1, 0], sensor = 36 } = options;
  const camera = new THREE.PerspectiveCamera(30, width / height, 0.02, 200);
  camera.filmGauge = sensor;
  camera.setFocalLength(focalLength);
  camera.position.set(...position);
  camera.lookAt(...target);
  camera.updateMatrixWorld();
  const targetPoint = new THREE.Vector3(...target);
  const focusDistance = options.focusDistance ?? camera.position.distanceTo(targetPoint);
  const forward = new THREE.Vector3().subVectors(targetPoint, camera.position).normalize();
  camera.userData.lens = {
    focus: camera.position.clone().addScaledVector(forward, focusDistance),
    radius: focalLength / 1000 / (2 * fNumber), // the opening of the lens in metres
  };
  return camera;
}

const halton = (index, base) => {
  let result = 0, f = 1 / base, i = index;
  while (i > 0) { result += f * (i % base); i = Math.floor(i / base); f /= base; }
  return result;
};
const disk = (u, v) => { const r = Math.sqrt(u), a = 2 * Math.PI * v; return [r * Math.cos(a), r * Math.sin(a)]; };

const QUAD_VERTEX = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

function pass(fragmentShader, uniforms, extra = {}) {
  return new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: QUAD_VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra }));
}

const BLUR = `
uniform sampler2D tex; uniform vec2 direction; varying vec2 vUv;
void main(){
  vec3 c = texture2D(tex, vUv).rgb * 0.2270270270;
  c += (texture2D(tex, vUv + direction * 1.3846153846).rgb + texture2D(tex, vUv - direction * 1.3846153846).rgb) * 0.3162162162;
  c += (texture2D(tex, vUv + direction * 3.2307692308).rgb + texture2D(tex, vUv - direction * 3.2307692308).rgb) * 0.0702702703;
  gl_FragColor = vec4(c, 1.);
}`;

const FINAL = `
uniform sampler2D tex, bloomA, bloomB; uniform vec2 resolution;
uniform float exposure, bloom, vignette, grain, aberration, seed;
varying vec2 vUv;
vec3 aces(vec3 x){ x *= 0.6 * exposure; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0., 1.); }
float hash(vec2 p){ return fract(sin(dot(p + seed, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec2 d = (vUv - 0.5) * aberration;
  vec3 c = vec3(texture2D(tex, vUv + d).r, texture2D(tex, vUv).g, texture2D(tex, vUv - d).b);
  c += (texture2D(bloomA, vUv).rgb * 0.6 + texture2D(bloomB, vUv).rgb * 0.8) * bloom;
  c = aces(c);
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  // a little warm in the lights, a little cool in the shadows
  c *= mix(vec3(0.97, 0.99, 1.03), vec3(1.03, 1.0, 0.96), smoothstep(0.15, 0.85, luma));
  c = c * 0.972 + 0.016; // never pure black, never pure white
  c = pow(c, vec3(1. / 2.2));
  float v = smoothstep(0.95, 0.25, length((vUv - 0.5) * vec2(1.15, 1.)));
  c *= mix(1. - vignette, 1., v);
  c += (hash(gl_FragCoord.xy) - 0.5) * grain * (1.2 - luma);
  gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
}`;

/**
 * Renders the scene realistically and calls done(). options: samples (the wish, default 24, at most 64),
 * time_budget_ms (default 12000: the time for the sampling; the renderer measures how fast this machine is and picks
 * the resolution scale and the number of samples that fit, down to 4), scale (1, 0.75, 0.5: force a resolution),
 * exposure (1), bloom (0.12), vignette (0.22), grain (0.025), aberration (0.0015), call_done (true).
 * Returns { samples, ms, scale }.
 */
export async function renderRealistic(renderer, scene, camera, options = {}) {
  const started = performance.now();
  const { samples = 24, time_budget_ms = 12000, bloom = 0.12, vignette = 0.22, grain = 0.025, aberration = 0.0015, call_done = true } = options;
  const total = Math.max(1, Math.min(64, samples));
  const info = scene.userData.realism || { preset: LIGHTS.softbox, exposure: 1, keyBase: new THREE.Vector3(-0.5, 0.8, 0.6).normalize() };
  const exposure = options.exposure ?? info.exposure;
  const gl = renderer.getContext();
  const size = renderer.getSize(new THREE.Vector2());
  const w = size.x, h = size.y;

  const targetOptions = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
  let frame, accumulated, mirrorTarget;
  const smallA = new THREE.WebGLRenderTarget(Math.ceil(w / 4), Math.ceil(h / 4), targetOptions);
  const smallB = smallA.clone();
  const bigA = new THREE.WebGLRenderTarget(Math.ceil(w / 16), Math.ceil(h / 16), targetOptions);
  const bigB = bigA.clone();
  const makeTargets = (scale) => {
    for (const target of [frame, accumulated, mirrorTarget]) if (target) target.dispose();
    const sw = Math.max(64, Math.round(w * scale)), sh = Math.max(64, Math.round(h * scale));
    frame = new THREE.WebGLRenderTarget(sw, sh, { ...targetOptions, depthBuffer: true });
    accumulated = new THREE.WebGLRenderTarget(sw, sh, targetOptions);
    mirrorTarget = info.mirror ? new THREE.WebGLRenderTarget(Math.round(sw / 2), Math.round(sh / 2), { ...targetOptions, depthBuffer: true }) : null;
    blend.material.uniforms.tex.value = frame.texture;
    down.material.uniforms.tex.value = accumulated.texture;
    final.material.uniforms.tex.value = accumulated.texture;
    if (info.mirror) info.mirror.map.value = mirrorTarget.texture;
    return [sw, sh];
  };

  // the average so far: out = new * weight + old * (1 - weight)
  const blend = pass('uniform sampler2D tex; uniform float weight; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(tex, vUv).rgb, weight); }', { tex: { value: null }, weight: { value: 1 } }, {
    transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const down = pass('uniform sampler2D tex; varying vec2 vUv; void main(){ vec3 c = texture2D(tex, vUv).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(0.9, 2.5, l), 1.); }', { tex: { value: null } });
  const blur = pass(BLUR, { tex: { value: null }, direction: { value: new THREE.Vector2() } });
  const final = pass(FINAL, {
    tex: { value: null }, bloomA: { value: smallA.texture }, bloomB: { value: bigA.texture }, resolution: { value: size },
    exposure: { value: exposure }, bloom: { value: bloom }, vignette: { value: vignette }, grain: { value: grain }, aberration: { value: aberration }, seed: { value: 3.7 },
  });

  // the part of the scene that casts shadows: the shadow cameras must cover it
  const box = new THREE.Box3();
  scene.traverse((o) => { if (o.isMesh && o.castShadow && o.visible) box.expandByObject(o); });
  if (box.isEmpty()) box.set(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 1, 1));
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const center = sphere.center, radius = Math.max(sphere.radius, 0.05);
  const distance = radius * 4;
  const key = info.key || null;
  const sky = info.sky || null;
  const lights = [key, sky].filter(Boolean);
  for (const light of lights) {
    const camera2 = light.shadow.camera;
    camera2.left = camera2.bottom = -radius * 1.2;
    camera2.right = camera2.top = radius * 1.2;
    camera2.near = distance - radius * 2;
    camera2.far = distance + radius * 6;
    camera2.updateProjectionMatrix();
    light.shadow.bias = -0.0004;
    light.shadow.normalBias = (radius * 2.4) / light.shadow.mapSize.x * 1.6;
  }
  scene.traverse((o) => {
    const materials = o.isMesh ? [].concat(o.material) : [];
    for (const m of materials) if (m && 'envMapIntensity' in m && !m.userData.keepEnv) m.envMapIntensity = info.preset.env * (m.metalness > 0.5 ? 6 : 1);
  });

  const lens = camera.userData.lens;
  const basePosition = camera.position.clone();
  const forward = new THREE.Vector3(); camera.getWorldDirection(forward);
  const right = new THREE.Vector3().crossVectors(forward, camera.up).normalize();
  const up = new THREE.Vector3().crossVectors(right, forward).normalize();
  const keyBase = info.keyBase;
  const keyTangent = new THREE.Vector3().crossVectors(keyBase, new THREE.Vector3(0, 1, 0)).normalize();
  const keyBitangent = new THREE.Vector3().crossVectors(keyBase, keyTangent).normalize();
  const skyColorIntensity = sky ? sky.intensity : 0;

  // the glossy floor: the scene seen from under the floor, in a target the floor shader reads
  const mirror = info.mirror || null;
  const virtual = mirror ? new THREE.PerspectiveCamera() : null;

  renderer.autoClear = true;
  let done_samples = 0;
  let sw = w, sh = h;

  // one frame of the scene from sample number n, into `frame` (and the mirror into `mirrorTarget`)
  const drawSample = (n) => {
    // anti-aliasing: a different sub-pixel shift each time
    camera.setViewOffset(sw, sh, halton(n, 2) - 0.5, halton(n, 3) - 0.5, sw, sh);
    // depth of field: a different point on the lens, always looking at the focus point
    if (lens) {
      const [lx, ly] = disk(halton(n, 5), halton(n, 7));
      camera.position.copy(basePosition).addScaledVector(right, lx * lens.radius).addScaledVector(up, ly * lens.radius);
      camera.lookAt(lens.focus);
    }
    camera.updateMatrixWorld();
    // soft shadows: a different point on the softbox
    if (key) {
      const [kx, ky] = disk(halton(n, 11), halton(n, 13));
      const direction = keyBase.clone().addScaledVector(keyTangent, kx * info.preset.softness).addScaledVector(keyBitangent, ky * info.preset.softness).normalize();
      key.position.copy(center).addScaledVector(direction, distance);
      key.target.position.copy(center);
      key.target.updateMatrixWorld();
    }
    // ambient occlusion: sky light from a different direction of the sky, shadowed by the objects
    if (sky) {
      const [u, v] = [halton(n, 17), halton(n, 19)];
      const r = Math.sqrt(u), a = 2 * Math.PI * v;
      sky.position.set(center.x + r * Math.cos(a) * distance, center.y + Math.sqrt(Math.max(0.04, 1 - u)) * distance, center.z + r * Math.sin(a) * distance);
      sky.target.position.copy(center);
      sky.target.updateMatrixWorld();
      sky.intensity = skyColorIntensity;
    }
    if (mirror && mirror.enabled) {
      const position = camera.getWorldPosition(new THREE.Vector3());
      const ahead = camera.getWorldDirection(new THREE.Vector3()).add(position);
      const top = new THREE.Vector3(0, 1, 0).transformDirection(camera.matrixWorld);
      virtual.position.set(position.x, -position.y, position.z);
      virtual.up.set(top.x, -top.y, top.z);
      virtual.lookAt(ahead.x, -ahead.y, ahead.z);
      virtual.updateMatrixWorld();
      virtual.projectionMatrix.copy(camera.projectionMatrix);
      virtual.matrixWorldInverse.copy(virtual.matrixWorld).invert();
      mirror.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(virtual.projectionMatrix).multiply(virtual.matrixWorldInverse);
      const [jx, jy] = disk(halton(n, 23), halton(n, 29));
      mirror.jitter.set(jx * mirror.blur, jy * mirror.blur);
      mirror.mesh.visible = false;
      renderer.setRenderTarget(mirrorTarget);
      renderer.render(scene, virtual);
      mirror.mesh.visible = true;
    }
    renderer.setRenderTarget(frame);
    renderer.setClearColor(0x000000, 1);
    renderer.render(scene, camera);
  };
  // gl.finish() does not wait in every browser; reading one pixel does, so a time is the real time of the work
  const onePixel = new Uint16Array(4);
  const finish = (target) => renderer.readRenderTargetPixels(target, 0, 0, 1, 1, onePixel);

  // how fast is this machine? Two small frames (the first one also compiles the shaders), then the choice of the
  // resolution and the number of samples that fit in the time budget; the last passes need a part of it too
  const reserve = 2500;
  let scale = options.scale;
  const phases = {};
  if (!scale) {
    makeTargets(0.25);
    sw = Math.round(w * 0.25); sh = Math.round(h * 0.25);
    drawSample(1); finish(frame);
    phases.first_frame_ms = Math.round(performance.now() - started);
    // a slow machine (one CPU, software rendering): the floor mirror is the most expensive extra, so drop it
    if (mirror && phases.first_frame_ms > 0.4 * time_budget_ms) {
      mirror.enabled = false;
      mirror.strengthUniform.value = 0;
      phases.mirror = 'dropped';
    }
    const probe = performance.now();
    drawSample(2); finish(frame);
    const quarter = performance.now() - probe;
    phases.quarter_frame_ms = Math.round(quarter);
    const left = time_budget_ms - (performance.now() - started) - reserve;
    // the cost of a frame is mostly the pixels: a full frame is about 12 quarter frames
    // too slow for even a small picture: the smallest size, and the loop below stops after one sample
    scale = left < 3 * quarter ? 0.25 : 0.35;
    for (const candidate of [1, 0.75, 0.5]) {
      const perSample = quarter * (1 + 11 * candidate * candidate);
      if (left / perSample >= Math.min(total, 16)) { scale = candidate; break; }
    }
  }
  phases.sampling_start_ms = Math.round(performance.now() - started);
  [sw, sh] = makeTargets(scale);
  const goal = total;
  for (let i = 0; i < goal; i++) {
    const n = i + 1;
    drawSample(n);
    renderer.setRenderTarget(accumulated);
    blend.material.uniforms.weight.value = 1 / n;
    renderer.autoClear = false; // the average so far must stay in the target
    blend.render(renderer);
    renderer.autoClear = true;
    finish(accumulated);
    done_samples = n;
    if (n >= (scale < 0.5 ? 1 : 4) && performance.now() - started > time_budget_ms - reserve) break;
  }
  camera.clearViewOffset();
  camera.position.copy(basePosition);
  if (lens) camera.lookAt(basePosition.clone().add(forward));

  // bloom: the brightest parts, blurred wide, added back a little
  for (const [from, a, b] of [[accumulated, smallA, smallB], [accumulated, bigA, bigB]]) {
    renderer.setRenderTarget(a);
    down.material.uniforms.tex.value = from.texture;
    down.render(renderer);
    for (const [src, dst, dx, dy] of [[a, b, 1 / a.width, 0], [b, a, 0, 1 / a.height], [a, b, 1.6 / a.width, 0], [b, a, 0, 1.6 / a.height]]) {
      renderer.setRenderTarget(dst);
      blur.material.uniforms.tex.value = src.texture;
      blur.material.uniforms.direction.value.set(dx, dy);
      blur.render(renderer);
    }
  }
  renderer.setRenderTarget(null);
  final.material.uniforms.seed.value = 3.7 + (done_samples % 7);
  phases.sampling_end_ms = Math.round(performance.now() - started);
  final.render(renderer);
  finish(accumulated);

  for (const target of [frame, accumulated, smallA, smallB, bigA, bigB, mirrorTarget]) if (target) target.dispose();
  const stats = { samples: done_samples, ms: Math.round(performance.now() - started), scale, ...phases };
  window.__realism = stats;
  if (call_done) window.done();
  return stats;
}
