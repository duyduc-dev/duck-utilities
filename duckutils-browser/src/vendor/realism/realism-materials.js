// Procedural PBR materials of the realism kit: colour, roughness and normal maps drawn on a canvas.
//
//   makeMaterial('wood', { color: '#8a5a33', scale: 2 })
//
// kinds with a drawn texture: wood, marble, brushed-metal, fabric, leather, concrete, fruit, leaf
// kinds without: plastic, ceramic, glass, paint, rubber, liquid, gold, chrome, paper
// options (all optional): color, color2, planks (wood: boards across one tile, for a floor), scale (how many times the pattern repeats over a 1 m surface, 1-8),
// size (texture size, 512), seed, roughness (adds to the kind's), bump (strength of the relief, 0-3).
import * as THREE from 'three';

function random(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// tileable value noise on a size x size grid
function noiseField(size, cells, seed) {
  const rnd = random(seed);
  const grid = new Float32Array(cells * cells);
  for (let i = 0; i < grid.length; i++) grid[i] = rnd();
  const field = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = (x / size) * cells, gy = (y / size) * cells;
      const x0 = Math.floor(gx), y0 = Math.floor(gy);
      let fx = gx - x0, fy = gy - y0;
      fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      const a = grid[(y0 % cells) * cells + (x0 % cells)], b = grid[(y0 % cells) * cells + ((x0 + 1) % cells)];
      const c = grid[((y0 + 1) % cells) * cells + (x0 % cells)], d = grid[((y0 + 1) % cells) * cells + ((x0 + 1) % cells)];
      field[y * size + x] = a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
    }
  }
  return field;
}

// the same with a different number of cells across and down: stretched noise (wood grain, brushed metal)
function noiseFieldXY(size, cellsX, cellsY, seed) {
  const rnd = random(seed);
  const grid = new Float32Array(cellsX * cellsY);
  for (let i = 0; i < grid.length; i++) grid[i] = rnd();
  const field = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const gy = (y / size) * cellsY, y0 = Math.floor(gy);
    let fy = gy - y0; fy = fy * fy * (3 - 2 * fy);
    for (let x = 0; x < size; x++) {
      const gx = (x / size) * cellsX, x0 = Math.floor(gx);
      let fx = gx - x0; fx = fx * fx * (3 - 2 * fx);
      const a = grid[(y0 % cellsY) * cellsX + (x0 % cellsX)], b = grid[(y0 % cellsY) * cellsX + ((x0 + 1) % cellsX)];
      const c = grid[((y0 + 1) % cellsY) * cellsX + (x0 % cellsX)], d = grid[((y0 + 1) % cellsY) * cellsX + ((x0 + 1) % cellsX)];
      field[y * size + x] = a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
    }
  }
  return field;
}

function fbm(size, baseCells, octaves, seed) {
  const out = new Float32Array(size * size);
  let amplitude = 0.5, total = 0;
  for (let o = 0; o < octaves; o++) {
    const f = noiseField(size, baseCells * 2 ** o, seed + o * 101);
    for (let i = 0; i < out.length; i++) out[i] += f[i] * amplitude;
    total += amplitude; amplitude *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

function colorOf(hex) { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; }
function srgbOf(hex) { const c = new THREE.Color(hex).convertLinearToSRGB(); return [c.r, c.g, c.b]; }

// canvas textures from the arrays: colour (sRGB), roughness+metal (G, B), normal from the height
function toTextures(size, color, rough, metal, height, bumpStrength, repeat) {
  const make = (draw, colorSpace) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(size, size);
    for (let i = 0; i < size * size; i++) draw(image.data, i);
    ctx.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeat, repeat);
    texture.colorSpace = colorSpace;
    texture.anisotropy = 8;
    return texture;
  };
  const map = make((d, i) => { d[i * 4] = color[i * 3] * 255; d[i * 4 + 1] = color[i * 3 + 1] * 255; d[i * 4 + 2] = color[i * 3 + 2] * 255; d[i * 4 + 3] = 255; }, THREE.SRGBColorSpace);
  const orm = make((d, i) => { d[i * 4] = 255; d[i * 4 + 1] = Math.min(1, Math.max(0.03, rough[i])) * 255; d[i * 4 + 2] = metal[i] * 255; d[i * 4 + 3] = 255; }, THREE.NoColorSpace);
  const normal = make((d, i) => {
    const x = i % size, y = (i / size) | 0;
    const at = (xx, yy) => height[((yy + size) % size) * size + ((xx + size) % size)];
    const dx = (at(x + 1, y) - at(x - 1, y)) * bumpStrength * 6, dy = (at(x, y + 1) - at(x, y - 1)) * bumpStrength * 6;
    const len = Math.hypot(dx, dy, 1);
    d[i * 4] = (-dx / len * 0.5 + 0.5) * 255; d[i * 4 + 1] = (dy / len * 0.5 + 0.5) * 255; d[i * 4 + 2] = (1 / len * 0.5 + 0.5) * 255; d[i * 4 + 3] = 255;
  }, THREE.NoColorSpace);
  return { map, orm, normal };
}

const KINDS = {
  wood(size, o, seed) {
    // options.planks: how many boards across one tile (0 = one continuous surface, a table top)
    const c1 = srgbOf(o.color || '#7a4a26'), c2 = srgbOf(o.color2 || '#c28b55');
    const planks = o.planks ?? 0;
    const warp = fbm(size, 3, 4, seed), streakA = noiseFieldXY(size, 3, 120, seed + 7), streakB = noiseFieldXY(size, 2, 40, seed + 9), fine = noiseFieldXY(size, 24, 220, seed + 3);
    const rnd = random(seed + 21);
    const boards = Array.from({ length: Math.max(1, planks) }, () => ({ shade: 0.85 + rnd() * 0.3, hue: rnd(), shift: Math.floor(rnd() * size) }));
    const color = new Float32Array(size * size * 3), rough = new Float32Array(size * size), height = new Float32Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const board = planks ? boards[Math.floor((y / size) * planks)] : boards[0];
      const xs = (x + board.shift) % size;
      const i = y * size + x, k2 = y * size + xs;
      const local = planks ? ((y / size) * planks) % 1 : 0.5;
      const ring = Math.sin(((y / size) * 3 + warp[k2] * 3.2) * Math.PI * 2) * 0.5 + 0.5;
      const grain = streakA[k2] * 0.5 + streakB[k2] * 0.3 + fine[k2] * 0.2;
      const t = Math.min(1, Math.max(0, grain * 0.75 + ring * 0.25 + (board.hue - 0.5) * 0.25));
      const gap = planks ? 1 - smooth(0, 0.012, Math.min(local, 1 - local)) : 0;
      for (let c = 0; c < 3; c++) color[i * 3 + c] = mix(c1[c], c2[c], t) * board.shade * (0.94 + 0.12 * fine[k2]) * (1 - 0.8 * gap);
      rough[i] = 0.5 + 0.12 * fine[k2] + 0.1 * gap;
      height[i] = grain * 0.35 + fine[k2] * 0.15 - gap * 0.9;
    }
    return { color, rough, metal: new Float32Array(size * size), height, bump: 0.8, clearcoat: 0.25 };
  },
  marble(size, o, seed) {
    const base = srgbOf(o.color || '#f0eeea'), vein = srgbOf(o.color2 || '#8a8b93');
    const warp = fbm(size, 3, 5, seed), detail = fbm(size, 8, 4, seed + 5);
    const color = new Float32Array(size * size * 3), rough = new Float32Array(size * size), height = new Float32Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const line = Math.abs(Math.sin(((x + y * 0.6) / size) * Math.PI * 3 + warp[i] * 9));
      const v = Math.pow(1 - smooth(0.0, 0.055, line), 2.4) * 0.6 + Math.pow(1 - smooth(0.0, 0.03, Math.abs(Math.sin(((x - y * 0.4) / size) * Math.PI * 6 + detail[i] * 14))), 2) * 0.28 + 0.12 * smooth(0.45, 0.8, warp[i]);
      const cloud = 0.93 + 0.1 * detail[i];
      for (let k = 0; k < 3; k++) color[i * 3 + k] = mix(base[k] * cloud, vein[k], Math.min(1, v));
      rough[i] = 0.12 + 0.08 * detail[i] + 0.12 * v;
      height[i] = detail[i] * 0.1;
    }
    return { color, rough, metal: new Float32Array(size * size), height, bump: 0.2, clearcoat: 0.7 };
  },
  'brushed-metal'(size, o, seed) {
    const base = srgbOf(o.color || '#b8bcc2');
    const streaks = new Float32Array(size * size), a = noiseField(size, 4, seed), b = noiseField(size, 64, seed + 9);
    const color = new Float32Array(size * size * 3), rough = new Float32Array(size * size), metal = new Float32Array(size * size).fill(1), height = new Float32Array(size * size);
    const rnd = random(seed);
    const rows = new Float32Array(size); for (let y = 0; y < size; y++) rows[y] = rnd();
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x;
      streaks[i] = rows[y] * 0.5 + rows[(y + 1) % size] * 0.25 + b[i] * 0.25;
      for (let k = 0; k < 3; k++) color[i * 3 + k] = base[k] * (0.9 + 0.12 * streaks[i] + 0.06 * a[i]);
      rough[i] = 0.28 + 0.18 * streaks[i];
      height[i] = streaks[i] * 0.3;
    }
    return { color, rough, metal, height, bump: 0.5 };
  },
  fabric(size, o, seed) {
    const base = srgbOf(o.color || '#8c9bb0');
    const fibre = noiseField(size, 96, seed), blotch = fbm(size, 4, 3, seed + 2);
    const color = new Float32Array(size * size * 3), rough = new Float32Array(size * size).fill(0.92), height = new Float32Array(size * size);
    const period = size / 64;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const cx = Math.sin((x / period) * Math.PI), cy = Math.sin((y / period) * Math.PI);
      const over = (Math.floor(x / period) + Math.floor(y / period)) % 2 === 0;
      const weave = over ? cx * cx : cy * cy;
      height[i] = weave * 0.6 + fibre[i] * 0.25;
      const shade = 0.78 + 0.22 * weave + 0.06 * fibre[i] + 0.06 * blotch[i];
      for (let k = 0; k < 3; k++) color[i * 3 + k] = base[k] * shade;
      rough[i] = 0.85 + 0.12 * fibre[i];
    }
    return { color, rough, metal: new Float32Array(size * size), height, bump: 1.2, sheen: 1 };
  },
  leather(size, o, seed) {
    const base = srgbOf(o.color || '#6b3f2a');
    const rnd = random(seed), cells = 28;
    const points = Array.from({ length: cells * cells }, (_, n) => [((n % cells) + rnd()) / cells, (Math.floor(n / cells) + rnd()) / cells]);
    const blotch = fbm(size, 5, 3, seed + 4);
    const color = new Float32Array(size * size * 3), rough = new Float32Array(size * size), height = new Float32Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x, u = x / size, v = y / size, cx = Math.floor(u * cells), cy = Math.floor(v * cells);
      let d1 = 9, d2 = 9;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const gx = (cx + dx + cells) % cells, gy = (cy + dy + cells) % cells;
        const p = points[gy * cells + gx];
        const px = p[0] + (cx + dx < 0 ? -1 : cx + dx >= cells ? 1 : 0), py = p[1] + (cy + dy < 0 ? -1 : cy + dy >= cells ? 1 : 0);
        const d = Math.hypot(u - px, v - py) * cells;
        if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
      }
      const edge = smooth(0.0, 0.28, d2 - d1);
      height[i] = edge;
      for (let k = 0; k < 3; k++) color[i * 3 + k] = base[k] * (0.7 + 0.3 * edge) * (0.92 + 0.16 * blotch[i]);
      rough[i] = 0.42 + 0.2 * (1 - edge) + 0.08 * blotch[i];
    }
    return { color, rough, metal: new Float32Array(size * size), height, bump: 1.6, clearcoat: 0.15 };
  },
  concrete(size, o, seed) {
    const base = srgbOf(o.color || '#9a9a96');
    const big = fbm(size, 3, 5, seed), grit = noiseField(size, 200, seed + 1), pores = fbm(size, 40, 2, seed + 6);
    const color = new Float32Array(size * size * 3), rough = new Float32Array(size * size), height = new Float32Array(size * size);
    for (let i = 0; i < size * size; i++) {
      const pore = smooth(0.66, 0.74, pores[i]);
      const shade = 0.82 + 0.3 * big[i] + 0.06 * grit[i] - 0.25 * pore;
      for (let k = 0; k < 3; k++) color[i * 3 + k] = base[k] * shade;
      rough[i] = 0.8 + 0.15 * grit[i];
      height[i] = big[i] * 0.3 + grit[i] * 0.15 - pore * 0.5;
    }
    return { color, rough, metal: new Float32Array(size * size), height, bump: 1.0 };
  },
  fruit(size, o, seed) {
    const base = srgbOf(o.color || '#e8651a'), tip = srgbOf(o.color2 || '#f2a33a');
    const blotch = fbm(size, 4, 4, seed), pores = noiseField(size, 90, seed + 2);
    const color = new Float32Array(size * size * 3), rough = new Float32Array(size * size), height = new Float32Array(size * size);
    for (let i = 0; i < size * size; i++) {
      for (let k = 0; k < 3; k++) color[i * 3 + k] = mix(base[k], tip[k], blotch[i]) * (0.94 + 0.1 * pores[i]);
      rough[i] = 0.38 + 0.2 * pores[i];
      height[i] = pores[i] * 0.5 + blotch[i] * 0.2;
    }
    return { color, rough, metal: new Float32Array(size * size), height, bump: 0.8, clearcoat: 0.2 };
  },
  leaf(size, o, seed) {
    const base = srgbOf(o.color || '#3f7a35'), pale = srgbOf(o.color2 || '#79a84a');
    const blotch = fbm(size, 5, 3, seed), fine = noiseField(size, 80, seed + 1);
    const color = new Float32Array(size * size * 3), rough = new Float32Array(size * size), height = new Float32Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x, u = x / size;
      const vein = Math.pow(1 - smooth(0, 0.02, Math.abs(((u * 6) % 1) - 0.5) * 0.04 + Math.abs(Math.sin(y / size * Math.PI * 14 + u * 5)) * 0.01), 1);
      const t = Math.min(1, blotch[i] * 0.7 + vein * 0.4);
      for (let k = 0; k < 3; k++) color[i * 3 + k] = mix(base[k], pale[k], t) * (0.94 + 0.1 * fine[i]);
      rough[i] = 0.45 + 0.15 * fine[i];
      height[i] = vein * 0.5 + fine[i] * 0.1;
    }
    return { color, rough, metal: new Float32Array(size * size), height, bump: 0.7 };
  },
};

// kinds with no texture: [parameters of MeshPhysicalMaterial]
const PLAIN = {
  plastic: { roughness: 0.35, clearcoat: 0.35, clearcoatRoughness: 0.15 },
  ceramic: { roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 },
  paint: { roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.03, metalness: 0.15 },
  rubber: { roughness: 0.92 },
  paper: { roughness: 0.95, sheen: 0.3 },
  gold: { roughness: 0.22, metalness: 1, color: '#ffcf70' },
  chrome: { roughness: 0.05, metalness: 1, color: '#e9edf2' },
  liquid: { roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.02 },
  glass: { roughness: 0.03, transmission: 1, thickness: 0.004, ior: 1.5, attenuationDistance: 2, attenuationColor: '#e8f4f0' },
};

export function makeMaterial(kind, options = {}) {
  const seed = options.seed ?? 7;
  if (PLAIN[kind]) {
    const p = { ...PLAIN[kind] };
    const color = options.color || p.color || '#cccccc';
    delete p.color;
    const material = new THREE.MeshPhysicalMaterial({ color, ...p, ...(options.roughness !== undefined ? { roughness: options.roughness } : {}) });
    if (kind === 'glass') {
      // `color` is the surface tint, `tint` the colour the glass takes from its thickness, `absorb` the distance (m)
      material.attenuationColor = new THREE.Color(options.tint || options.color || '#e8f4f0');
      material.attenuationDistance = options.absorb ?? 0.12;
      material.thickness = options.thickness ?? 0.006;
      material.color = new THREE.Color('#ffffff');
    }
    return material;
  }
  const make = KINDS[kind];
  if (!make) throw new Error(`makeMaterial: unknown kind '${kind}'. Kinds: ${[...Object.keys(KINDS), ...Object.keys(PLAIN)].join(', ')}`);
  const size = options.size ?? 512;
  const data = make(size, options, seed);
  const bump = (options.bump ?? 1) * data.bump;
  const { map, orm, normal } = toTextures(size, data.color, data.rough.map((r) => r + (options.roughness || 0)), data.metal, data.height, bump, options.scale ?? 2);
  const material = new THREE.MeshPhysicalMaterial({
    map,
    roughnessMap: orm,
    metalnessMap: orm,
    roughness: 1,
    metalness: 1,
    normalMap: normal,
    normalScale: new THREE.Vector2(1, 1),
    clearcoat: data.clearcoat || 0,
    clearcoatRoughness: 0.08,
    sheen: data.sheen || 0,
    sheenRoughness: 0.6,
    sheenColor: new THREE.Color(options.color || '#ffffff'),
  });
  if (kind !== 'brushed-metal') material.metalness = 0; // the map holds 0 for these; the multiplier stays 1 for metals
  return material;
}
