// Shape helpers of the realism kit: nothing in real life has a perfectly sharp edge.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/** A box with rounded edges: width, height, depth in metres, edge radius r (default 4 mm), segments. */
export function roundedBox(width, height, depth, r = 0.004, segments = 4) {
  return new RoundedBoxGeometry(width, height, depth, segments, Math.min(r, width / 2, height / 2, depth / 2));
}

/**
 * A round object turned on a lathe (bottle, vase, glass, bowl, cup). `profile` is a list of [radius, height]
 * from the bottom up, in metres; the curve through the points is smoothed.
 */
export function lathe(profile, { segments = 96, smooth = 6 } = {}) {
  const points = profile.map(([x, y]) => new THREE.Vector2(x, y));
  const curve = new THREE.SplineCurve(points);
  const smoothed = curve.getPoints(Math.max(2, (points.length - 1) * smooth));
  return new THREE.LatheGeometry(smoothed.map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), segments);
}

/** A capsule (pill) of the given radius and length along y. */
export function capsule(radius, length, segments = 24) {
  return new THREE.CapsuleGeometry(radius, length, segments, segments * 2);
}
