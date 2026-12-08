// The Nihil's shape, the same for the game (nihilRig.js) and its sprites: its cloak and the
// ragged hem of it, and the misty hands that form out of the dark round it. Plain numbers,
// nothing drawn here.
import { clamp01, lerp, TAU } from '../engine/math.js';
import { NIHIL as N } from '../data/effects.js';

const DEG = Math.PI / 180;

// A strip along `pts` ({ x, y }s), `w0` across at its first point narrowing to `w1` at its last
// (or by `width(u)` if given), as a flat list of polygon coordinates.
export function taper(pts, w0, w1, width = null) {
  const n = pts.length, left = [], right = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
    const u = n > 1 ? i / (n - 1) : 0, w = (width ? width(u) : lerp(w0, w1, u)) / 2, nx = (-dy / l) * w, ny = (dx / l) * w;
    left.push(pts[i].x + nx, pts[i].y + ny);
    right.push(pts[i].x - nx, pts[i].y - ny);
  }
  const out = left;
  for (let i = right.length - 2; i >= 0; i -= 2) out.push(right[i], right[i + 1]);
  return out;
}

// How far out its cloak falls at `a` radians round from its facing, at rest: `front` ahead,
// `back` behind, bulging `bulge` more at its sides (N.hem).
export function capeRadius(a) {
  const H = N.hem, c = Math.cos(a), s = Math.sin(a);
  return H.front * (1 + c) / 2 + H.back * (1 - c) / 2 + H.bulge * s * s;
}

// Its cloak's hem in the body's frame (+x its facing), at time `t`: a ring of `N.hem.points`
// points just out past where the cloak falls at rest (`out` ×), torn into `N.hem.tails` tails of
// cloth, each its own length (`tatter`, wavering) and swaying a little sideways, waves running
// back along it like wind in a sheet, the side away from the way it goes (`drift`, its velocity
// in its own frame) trailing behind and flapping; `grow` scales it. Flat [x, y, ...]; how far
// each point is billowed out (-1 in … 1 out, by how much it can be there) into `billow` if given.
export function hemPoints(t, drift = { x: 0, y: 0 }, grow = 1, billow = null) {
  const H = N.hem, W = H.wave, F = H.flutter, out = [], speed = Math.hypot(drift.x, drift.y), ax = speed > 1e-3 ? drift.x / speed : 0, ay = speed > 1e-3 ? drift.y / speed : 0;
  for (let i = 0; i < H.points; i++) {
    const a0 = (TAU * i) / H.points, k = (a0 / TAU) * H.tails, tail = Math.floor(k), u = k - tail;
    const seed = Math.sin(tail * 12.9898) * 43758.5453, rand = seed - Math.floor(seed); // each tail its own
    const len = H.tatter * (0.45 + 0.55 * rand) * (0.85 + 0.15 * Math.sin(t * (1.6 + rand) + tail * 2.1));
    const a = a0 + H.sway * Math.sin(t * 1.3 + tail * 1.7) * Math.sin(Math.PI * u); // its tip swaying
    // Waves running back along each side from its front, bigger behind where it hangs free.
    const along = Math.abs(Math.atan2(Math.sin(a0), Math.cos(a0))) / Math.PI, side = Math.sin(a0) < 0 ? 1.3 : 0; // 0 ahead, 1 behind
    const more = 1 + W.moving * speed, phase = W.count * TAU * along - t * W.speed * Math.sqrt(more) + side;
    const wave = W.amp * lerp(W.front, 1, along) * more * (Math.sin(phase) + W.fine[0] / W.amp * Math.sin(W.fine[1] * TAU * along - t * W.fine[2] + side));
    billow?.push(Math.sin(phase) * lerp(W.front, 1, along));
    let r = capeRadius(a) * H.out * (1 + wave);
    r += len * Math.pow(Math.sin(Math.PI * u), H.point); // a soft-shouldered point
    r *= grow;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    const behind = Math.max(0, -(Math.cos(a) * ax + Math.sin(a) * ay)), drag = Math.min(H.dragMax, speed * H.drag) * behind * behind;
    // Its trailing edge flapping side to side as it's dragged.
    const flap = Math.min(F[1], speed * F[0]) * behind * behind * Math.sin(F[2] * a0 - t * F[3]);
    out.push(x - ax * drag - ay * flap, y - ay * drag + ax * flap);
  }
  return out;
}

// A hand posed in some frame: its wrist at (x, y), pointing along `rot`, `size` across (1: a
// hand the size of N.hand's numbers), its fingers spread by `spread` (1 as drawn, 0 together)
// and curled by `curl` (0 open, 1 hooked into claws), its thumb on its right, or on its left
// for `side` -1. Returns its palm (an ellipse: x, y, rx, ry, rot) and its fingers, each a line
// of joints from knuckle to clawed tip, `width` [at the knuckle, at the tip] across.
export function handShape({ x, y, rot, size, spread = 1, curl = 0, side = 1 }) {
  const H = N.hand, c = Math.cos(rot), s = Math.sin(rot), at = (u, v) => ({ x: x + (c * u - s * v * side) * size, y: y + (s * u + c * v * side) * size });
  const palm = { ...at(H.palm.x, 0), rx: H.palm.rx * size, ry: H.palm.ry * size, rot };
  const fingers = H.fingers.map((F) => {
    const base = F.base * DEG, k = { x: H.palm.x + Math.cos(base) * H.palm.rx * 0.92, y: Math.sin(base) * H.palm.ry * 0.92 };
    let a = F.splay * spread * DEG, px = k.x, py = k.y;
    const pts = [at(px, py)];
    F.joints.forEach((j, i) => {
      // Curling hooks each joint in toward the palm's middle and, seen from above, shortens it.
      a -= Math.sign(F.splay) * curl * H.hook[i] * DEG;
      const l = F.length * j * (1 - curl * H.fold[i]);
      px += Math.cos(a) * l;
      py += Math.sin(a) * l;
      pts.push(at(px, py));
    });
    return { pts, width: [F.width * size, H.claw * size] };
  });
  return { palm, fingers };
}

// The palm as a polygon of `n` points.
export function palmPoints({ x, y, rx, ry, rot }, n = 18, grow = 1) {
  const c = Math.cos(rot), s = Math.sin(rot), out = [];
  for (let i = 0; i < n; i++) {
    const a = (TAU * i) / n, u = Math.cos(a) * rx * grow, v = Math.sin(a) * ry * grow;
    out.push(x + c * u - s * v, y + s * u + c * v);
  }
  return out;
}

// Where the mist a hand is made of gathers (`shape` from handShape): its palm's middle and a ring
// round it, and `perFinger` points down each finger from knuckle to tip, each { x, y, w } (`w`
// how thick it is there), `tip` set on fingertips.
export function wispPoints(shape, perFinger = 5) {
  const { palm } = shape, out = [{ x: palm.x, y: palm.y, w: palm.ry * 1.5 }];
  const c = Math.cos(palm.rot), s = Math.sin(palm.rot);
  for (let i = 0; i < 6; i++) {
    const a = (TAU * (i + 0.5)) / 6, u = Math.cos(a) * palm.rx * 0.55, v = Math.sin(a) * palm.ry * 0.55;
    out.push({ x: palm.x + c * u - s * v, y: palm.y + s * u + c * v, w: palm.ry * 0.95 });
  }
  for (const f of shape.fingers) {
    const lens = [0];
    for (let i = 1; i < f.pts.length; i++) lens.push(lens[i - 1] + Math.hypot(f.pts[i].x - f.pts[i - 1].x, f.pts[i].y - f.pts[i - 1].y));
    const total = lens[lens.length - 1] || 1;
    for (let k = 0; k < perFinger; k++) {
      const u = k / (perFinger - 1), at = u * total;
      let j = 1;
      while (j < lens.length - 1 && lens[j] < at) j++;
      const p0 = f.pts[j - 1], p1 = f.pts[j], t = clamp01((at - lens[j - 1]) / ((lens[j] - lens[j - 1]) || 1));
      out.push({ x: lerp(p0.x, p1.x, t), y: lerp(p0.y, p1.y, t), w: lerp(f.width[0], Math.max(f.width[1], f.width[0] * 0.35), u), tip: k === perFinger - 1 });
    }
  }
  return out;
}

// A middle fingertip, for smears and cues.
export function fingertip(shape) {
  const f = shape.fingers[N.hand.middle].pts;
  return f[f.length - 1];
}

// Eases from `a` to `b` (hand poses), `t` of the way.
export function mixHand(a, b, t) {
  t = clamp01(t);
  const d = Math.atan2(Math.sin(b.rot - a.rot), Math.cos(b.rot - a.rot));
  return {
    x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), rot: a.rot + d * t, size: lerp(a.size, b.size, t),
    side: b.side ?? a.side ?? 1, spread: lerp(a.spread ?? 1, b.spread ?? 1, t), curl: lerp(a.curl ?? 0, b.curl ?? 0, t), glow: lerp(a.glow ?? 0, b.glow ?? 0, t),
  };
}
