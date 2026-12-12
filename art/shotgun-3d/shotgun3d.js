// The Shotgun as a solid thing: a 3D model of it (gunSolid), lit and rendered by solid.js. It was
// drawn for the aspect's icon, and kept for art: it's too detailed for the game's own style. Not
// part of the game. To render it again, with the dev server running, in the browser's console:
//   const { shotgun3d } = await import('/art/shotgun-3d/shotgun3d.js');
//   document.body.append(shotgun3d(1024));
// Its angle, light and colours are in shotgun3d's camera and light, and MATERIALS.
import { seededRandom, lerp, clamp01, smoothStep01, TAU } from '../../src/engine/math.js';
import { DEG, surface, rgba, glow, sparkle, space } from '../../src/render/sprites/paint.js';
import { Solid, spline, ramp } from './solid.js';

const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const mixed = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

// What the sky looks like in its metal, from straight down to straight up: midnight, a lift of
// blue, the dark line of the horizon, then white.
const SKY = [[-1, '#b4bcdc'], [-0.62, '#565e8e'], [-0.2, '#1c2042'], [0.02, '#4a5282'], [0.16, '#dce1f6'], [0.34, '#ffffff'], [0.6, '#f8f9ff'], [0.85, '#cdd4ee'], [1, '#aab2d4']].map(([t, c]) => [t, rgb(c)]);
const WHITE = rgb('#ffffff'), SHADE = rgb('#4d5584'), RIM = rgb('#dde4ff'), NIGHT = rgb('#070a22'), DUSK = rgb('#323d8c'), INK = rgb('#05060f');
const HEMMED = [0.1, 0.115, 0.22]; // what's left of each colour in the tightest corner

// Polished white metal: part its own pale colour as it's lit, part the sky in it.
const metal = (own, mirror, shine) => (n, { lit, open, glint, rim, bounce }) => {
  const body = mixed(SHADE, own, clamp01(0.24 + 0.14 * n[1] + 0.95 * lit)), sky = ramp(SKY, bounce[1] * 0.85 - bounce[0] * 0.35);
  const c = mixed(body, sky, mirror), g = glint ** 60 * shine;
  return c.map((v, i) => v * lerp(HEMMED[i], 1, open) + g + RIM[i] * rim * 0.4 * open);
};
const MATERIALS = {
  steel: metal(rgb('#dde2f6'), 0.62, 0.8),
  bright: metal(WHITE, 0.2, 0.5), // bands, the hook and chain and the like
  // Filigree: laid in white light, shaded only enough to stand up off the metal.
  inlay: (n, { lit, open }) => mixed(rgb('#93a0d8'), WHITE, clamp01(0.42 + 0.5 * lit + 0.25 * n[1]) * lerp(0.5, 1, open)),
  groove: () => rgb('#2b3260'), // and the dark cut round it
  // Dark glass with the night sky in it.
  night: (n, { lit, open, glint, rim, bounce, p }) => {
    const cloud = 0.5 + 0.5 * Math.sin(p[0] * 5 + 2 * Math.sin(p[1] * 7) + p[2] * 4);
    const body = mixed(NIGHT, DUSK, clamp01(cloud * 0.45 + lit * 0.6)), sky = ramp(SKY, bounce[1] * 0.85 - bounce[0] * 0.35);
    const g = glint ** 40 * 0.6;
    return body.map((v, i) => (v + sky[i] * 0.16) * lerp(HEMMED[i], 1, open) + g + RIM[i] * rim * 0.7 * open);
  },
  // Down a barrel: black, starlight welling up from far in.
  bore: (n, { p }) => mixed(rgb('#9fb0ff'), INK, clamp01((p[0] - GUN.length + 0.36) / 0.3) ** 0.6),
};

// A scroll of filigree as points [x, y, thickness], its middle at (x, y) heading along `deg`,
// `reach` long each way, winding in on itself at both ends over `turns`: the same way round (a C),
// or (`flip`) opposite ways (an S). Thickest along its back.
function scroll(x, y, deg, reach, turns, flip = false, w = 1) {
  const half = (way) => {
    const out = [], n = 30;
    let px = x, py = y;
    for (let i = 1; i <= n; i++) {
      const t = (i - 0.5) / n, turn = turns * TAU * t * t * (flip ? 1 : way);
      const a = deg * DEG + turn, d = (reach / n) * way;
      px += Math.cos(a) * d;
      py += Math.sin(a) * d;
      out.push([px, py, w * lerp(1.15, 0.7, i / n)]);
    }
    return out;
  };
  return [...half(-1).reverse(), [x, y, w * 1.15], ...half(1)];
}

// The gun itself, its barrels along +x from the breech at 0, z its near side: a pair of them
// side by side with a rib between, a breech block they break open from, hammers, a grip, a
// fore-end, and the chain hook's launcher slung under that with its chain looped back to the
// trigger guard.
const GUN = { length: 1.75, r: 0.195, z: 0.2, block: { x: -0.25, y: -0.035, w: 0.4, h: 0.265, square: 5 } };
function gunSolid() {
  const g = new Solid(), { length: L, r: R, z: Z, block: B } = GUN, side = [0, 0, 1];

  for (const z of [-Z, Z]) {
    g.lathe([0, 0, z], [1, 0, 0], [
      [0, R * 1.12], [0.14, R * 1.12], [0.17, R], [L - 0.34, R * 0.95], [L - 0.335, R * 1.06], [L - 0.295, R * 1.06], [L - 0.29, R * 0.95],
    ], 'steel');
    // The muzzle: flaring out to a thick rolled lip.
    g.lathe([0, 0, z], [1, 0, 0], [[L - 0.29, R * 0.95], [L - 0.1, R * 0.99]], 'steel');
    g.lathe([0, 0, z], [1, 0, 0], [[L - 0.1, R * 1.06], [L - 0.075, R * 1.14], [L - 0.015, R * 1.14], [L, R * 1.08], [L, R * 0.8], [L - 0.02, R * 0.74]], 'bright');
    g.lathe([0, 0, z], [1, 0, 0], [[L - 0.02, R * 0.74], [L - 0.6, R * 0.7], [L - 0.6, 0.001]], 'bore');
  }
  // The rib between them, and the sight on it.
  g.sweep([[0.05, R * 0.72, 0], [L - 0.03, R * 0.72, 0]], () => [0.045, 0.05], side, 'bright', { square: 6, dome: 0 });
  g.lathe([L - 0.06, R * 0.95, 0], [0, 1, 0], [[0, 0.03], [0.05, 0.022], [0.06, 0.036], [0.085, 0.04], [0.11, 0.03], [0.122, 0.001]], 'bright', 16);

  // The breech block, bound at the front, and stepped down to the grip.
  const block = (x0, x1, grow, mat) => g.sweep([[x0, B.y, 0], [x1, B.y, 0]], () => [B.w + grow, B.h + grow], side, mat, { square: B.square, sides: 48, dome: 0 });
  block(-0.5, 0.02, 0, 'steel');
  block(-0.02, 0.06, 0.022, 'bright');
  block(-0.53, -0.48, 0.018, 'bright');

  // The grip: down and back out of the block, swelling to its butt, and the cap on that.
  const spine = spline([[-0.4, -0.04, 0], [-0.66, -0.04, 0], [-0.96, -0.14, 0], [-1.25, -0.37, 0], [-1.5, -0.68, 0]], 26);
  const girth = (t) => [lerp(0.3, 0.2, smoothStep01(t * 2)) + 0.03 * smoothStep01(t * 2.5 - 1.5), lerp(0.25, 0.2, smoothStep01(t * 2)) + 0.05 * smoothStep01(t * 2 - 1)];
  g.sweep(spine, girth, side, 'night', { square: 2.6, sides: 36, dome: 0 });
  const butt = spline([[-1.475, -0.645, 0], [-1.525, -0.715, 0]], 2);
  g.sweep(butt, () => [0.25, 0.268], side, 'bright', { square: 2.6, sides: 36, dome: 0.35 });
  g.sweep([spine[5], spine[6], spine[7]], (t) => girth((5 + t * 2) / 26).map((v) => v + 0.018), side, 'bright', { square: 2.6, sides: 36, dome: 0 });

  // The fore-end under the barrels, its tip capped.
  const fore = (t) => [lerp(0.34, 0.28, t), lerp(0.17, 0.14, t)];
  g.sweep(spline([[0.06, -0.2, 0], [0.5, -0.205, 0], [1.02, -0.18, 0]], 12), fore, side, 'night', { square: 2.7, sides: 36, dome: 0 });
  g.sweep([[1.0, -0.18, 0], [1.08, -0.175, 0]], () => [0.296, 0.156], side, 'bright', { square: 2.7, sides: 36, dome: 0.5 });

  // Hammers, curling back over the breech, each on its screw.
  for (const z of [-0.2, 0.2]) {
    g.sweep(spline([[-0.38, 0.16, z], [-0.395, 0.27, z], [-0.45, 0.35, z], [-0.535, 0.38, z]], 14), (t) => [0.055, lerp(0.1, 0.03, t ** 0.6)], side, 'steel', { square: 4, dome: 0.4 });
    g.sweep([[-0.5, 0.375, z], [-0.55, 0.39, z]], () => [0.064, 0.036], side, 'bright', { square: 4, dome: 0.4 }); // its thumbpiece
    g.lathe([-0.37, 0.2, z + 0.05], [0, 0, 1], [[0, 0.05], [0.02, 0.044], [0.024, 0.001]], 'steel', 16);
  }

  // The trigger in its guard.
  g.sweep(spline([[0.02, -0.24, 0], [-0.01, -0.45, 0], [-0.16, -0.57, 0], [-0.38, -0.55, 0], [-0.54, -0.42, 0], [-0.64, -0.2, 0]], 30), () => [0.05, 0.024], side, 'bright', { square: 3 });
  g.sweep(spline([[-0.27, -0.2, 0], [-0.31, -0.34, 0], [-0.25, -0.45, 0]], 12), (t) => [0.032, lerp(0.04, 0.02, t)], side, 'bright');

  // The launcher: a slim tube on two hangers, banded at each end.
  const Y = -0.5;
  g.lathe([0, Y, 0], [1, 0, 0], [[0.2, 0.001], [0.2, 0.118], [0.27, 0.118], [0.275, 0.092], [0.87, 0.092], [0.875, 0.122], [0.98, 0.122], [0.98, 0.07], [0.86, 0.064]], 'steel', 28);
  for (const x of [0.36, 0.82]) g.sweep([[x, -0.33, 0], [x, Y + 0.02, 0]], () => [0.05, 0.05], side, 'bright', { square: 5, dome: 0 });
  // The hook: a shank, a collar, a spear point, and four barbs sweeping back from it.
  g.lathe([0, Y, 0], [1, 0, 0], [[0.86, 0.044], [1.24, 0.044], [1.245, 0.076], [1.31, 0.076], [1.33, 0.06], [1.4, 0.088], [1.7, 0.001]], 'bright', 24);
  for (let k = 0; k < 4; k++) {
    const a = (k * 90 + 45) * DEG, out = [0, Math.sin(a), Math.cos(a)], p = (x, d) => [x, Y + out[1] * d, out[2] * d];
    g.sweep(spline([p(1.42, 0.03), p(1.41, 0.17), p(1.3, 0.285), p(1.13, 0.335), p(1.0, 0.315)], 16), (t) => [lerp(0.054, 0.006, t ** 1.6), lerp(0.066, 0.008, t ** 1.6)], [0, -out[2], out[1]], 'bright', { sides: 12 });
  }

  // The chain: hung from a ring under the launcher's mouth, looping down and back to the guard.
  const hang = spline([[0.93, Y - 0.13, 0], [0.78, Y - 0.4, 0], [0.48, Y - 0.56, 0], [0.16, Y - 0.42, 0], [-0.03, Y - 0.04, 0]], 150);
  const run = hang.map((p, i) => (i ? Math.hypot(p[0] - hang[i - 1][0], p[1] - hang[i - 1][1]) : 0));
  const total = run.reduce((a, b) => a + b, 0), links = 11;
  const along = (d) => { let i = 1; while (i < run.length - 1 && d > run[i]) d -= run[i++]; return hang[i]; };
  for (let k = 0; k < links; k++) {
    const a = along(((k + 0.5) / links) * total - 0.05), b = along(((k + 0.5) / links) * total + 0.05), m = a.map((v, i) => (v + b[i]) / 2);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, 0], across = k % 2 ? [0, 0, 1] : [-t[1], t[0], 0], flat = k % 2 ? [-t[1], t[0], 0] : [0, 0, 1];
    const loop = Array.from({ length: 19 }, (_, i) => { const q = (i / 18) * TAU; return m.map((v, j) => v + t[j] * Math.cos(q) * 0.098 + across[j] * Math.sin(q) * 0.06); });
    g.sweep(loop, () => [0.0245, 0.0245], flat, 'bright', { sides: 8, dome: 0 });
  }

  // Filigree standing proud of the metal: wound round the near barrel, and over the block's side.
  const onBarrel = (x, v) => { const a = v / R + 0.25; return { p: [x, Math.sin(a) * (R * 0.97), Z + Math.cos(a) * (R * 0.97)], n: [0, Math.sin(a), Math.cos(a)] }; };
  const onBlock = (x, y) => {
    const q = Math.min(0.999, Math.abs((y - B.y) / B.h));
    return { p: [x, y, B.w * (1 - q ** B.square) ** (1 / B.square)], n: [0, 0, 1] };
  };
  const inlay = (pts, on, w) => {
    const path = pts.map(([x, y]) => on(x, y));
    const mid = path[path.length >> 1].n;
    g.sweep(path.map((q) => q.p), (t) => { const k = pts[Math.round(t * (pts.length - 1))][2] * w; return [k * 0.8, k]; }, mid, 'inlay', { sides: 8 });
    g.sweep(path.map((q) => q.p), (t) => { const k = pts[Math.round(t * (pts.length - 1))][2] * w; return [0.007, k + 0.012]; }, mid, 'groove', { sides: 4, dome: 0 });
    for (const e of [path[0], path.at(-1)]) g.lathe(e.p, e.n, [[0.004, w * 1.5 + 0.012], [0.006, 0.001]], 'groove', 12);
    for (const e of [path[0], path.at(-1)]) g.lathe(e.p, e.n, [[-0.01, w * 1.5], [w * 0.7, w * 1.35], [w * 1.1, 0.001]], 'inlay', 12);
  };
  // A leaf of it lying from (x, y) along `deg`.
  const leaf = (x, y, deg, long, on, wide) => {
    const path = Array.from({ length: 9 }, (_, i) => on(x + Math.cos(deg * DEG) * long * (i / 8), y + Math.sin(deg * DEG) * long * (i / 8)));
    const broad = (t) => wide * Math.sin(Math.PI * (0.06 + 0.9 * t ** 0.7)), flat = cross3([Math.cos(deg * DEG), Math.sin(deg * DEG), 0], path[4].n);
    g.sweep(path.map((q) => q.p), (t) => [broad(t), 0.015], flat, 'inlay', { sides: 8, dome: 0.5 });
    g.sweep(path.map((q) => q.p), (t) => [broad(t) + 0.012, 0.007], flat, 'groove', { sides: 4, dome: 1.5 });
  };
  // Two long S scrolls up the barrel with leaves where they meet, and a pair of Cs at its muzzle
  // like a pair of horns, a leaf between.
  const w = 0.025;
  inlay(scroll(0.42, -0.01, 24, 0.5, 1.3, true), onBarrel, w);
  inlay(scroll(0.86, 0.01, -24, 0.45, -1.3, true), onBarrel, w);
  leaf(0.64, 0.01, 62, 0.17, onBarrel, 0.032);
  leaf(0.64, -0.01, -118, 0.17, onBarrel, 0.032);
  leaf(0.37, 0.04, 150, 0.17, onBarrel, 0.026);
  leaf(0.9, -0.04, -30, 0.15, onBarrel, 0.026);
  for (const s of [-1, 1]) inlay(scroll(L - 0.475, s * 0.1, 180 + s * 8, 0.2, s * 1.1, false, 0.85), onBarrel, w);
  leaf(L - 0.37, 0, 180, 0.19, onBarrel, 0.034);
  const bx = B.x, by = B.y;
  for (const s of [-1, 1]) {
    inlay(scroll(bx + s * 0.135, by, 90, 0.27, -s * 1.1, false, 0.95), onBlock, 0.022);
  }
  // The medallion at the middle of the block's side: a dark stone in a ring.
  g.lathe([bx, by, B.w - 0.01], [0, 0, 1], [[0, 0.098], [0.035, 0.094], [0.035, 0.07], [0.02, 0.066]], 'inlay', 30);
  g.lathe([bx, by, B.w - 0.01], [0, 0, 1], [[0.02, 0.068], [0.034, 0.045], [0.038, 0.001]], 'night', 30);
  return g;
}

// A double-barreled shotgun of white starlit metal, worked with silver filigree, its grip and
// fore-end dark glass with the night sky in them, coming up at the viewer from its grip at the
// bottom left, its chain hook slung under the barrels.
// `backdrop`: over the night sky, or false for the gun alone, see-through round it. `ss`² samples a pixel.
export function shotgun3d(S = 1024, { backdrop = true, ss = 3 } = {}) {
  const { c, ctx, px } = surface(S);
  const rand = seededRandom(27);
  if (backdrop) space(ctx, rand, {
    core: '#141935', edge: '#020308', stars: 40,
    nebulae: [[0.58, 0.4, 0.5, '#7f92f0', 0.22], [0.14, 0.2, 0.3, '#4a62c8', 0.1], [0.88, 0.88, 0.32, '#5a6ad0', 0.12]],
  });
  const { canvas, place } = gunSolid().render({
    S, ss, materials: MATERIALS, light: [-0.5, 0.75, 0.62],
    camera: { at: [0.24, -0.2, 0], roll: 0.34, yaw: 0.64, turn: 0.74, far: 5.2, scale: 0.342, middle: [0.498, 0.535] },
  });
  // Its own light round it, then itself.
  if (backdrop) for (const [blur, a] of [[0.08, 0.42], [0.018, 0.4]]) glow(ctx, rgba('#b9c8ff', a), px * blur, () => ctx.drawImage(canvas, 0, 0, 1, 1));
  ctx.drawImage(canvas, 0, 0, 1, 1);

  const star = (p, r, a = 1, rot = 0) => sparkle(ctx, ...place(p), r, '#ffffff', a, rot);
  const { length: L, z: Z, block: B } = GUN;
  star([B.x, B.y, B.w + 0.03], 0.028);
  // The night in the glass of the grip and the fore-end.
  for (const [x, y, z, r] of [[-1.04, -0.17, 0.21, 0.03], [-1.27, -0.42, 0.22, 0.021], [-1.19, -0.22, 0.21, 0.01], [-1.4, -0.5, 0.22, 0.009], [-0.9, -0.24, 0.21, 0.009], [-1.13, -0.37, 0.22, 0.007], [0.45, -0.29, 0.31, 0.015], [0.78, -0.27, 0.29, 0.02], [0.62, -0.25, 0.31, 0.008], [0.3, -0.27, 0.31, 0.008]]) star([x, y, z], r, 0.95);
  // And coming out of the muzzles, a star in each, dust drifting off ahead.
  for (const z of [-Z, Z]) glow(ctx, rgba('#a9bbff', 1), px * 0.03, () => star([L - 0.015, 0, z], 0.02));
  for (const [x, y, z, r, a] of [[2.0, 0.0, -0.05, 0.027, 1], [2.1, -0.2, 0.06, 0.013, 0.9], [2.06, 0.2, 0.22, 0.012, 0.8], [1.98, -0.3, -0.1, 0.01, 0.8]]) star([x, y, z], r, a);
  return c;
}
