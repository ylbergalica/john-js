// The Crystarrhage aspect's crystals and icon: the druse's rose crystals (../props.js), drawn
// out into spikes.
import { clamp01, seededRandom, lerp } from '../../../engine/math.js';
import { DEG, surface, rgba, glow, linear, radial, sparkle, space } from '../paint.js';
import { DRUSE_FACES } from '../props.js';

// ---------------------------------------------------------------- crystals

// Where a crystal sits in its sprite, pointing along +x: from its `root` to its `tip` (shares
// of the width), `half` the height either side of the middle at its widest.
export const SPIKE_ART = { root: 0.06, tip: 0.96, half: 0.34 };
export const SPIKES = { long: 3, short: 3 }; // how many of each there are: `crystal_long_0`...

export function crystalSprites() {
  const out = {};
  for (const [kind, seed, W, H] of [['long', 1201, 768, 160], ['short', 1301, 320, 144]]) {
    for (let i = 0; i < SPIKES[kind]; i++) {
      out[`crystal_${kind}_${i}`] = crystalSprite(seed + i * 17, W, H);
      out[`crystal_${kind}_${i}_end`] = crystalEnd(seed + i * 17, W, H);
    }
  }
  return out;
}

function crystalSprite(seed, W, H) {
  const { c, ctx } = surface(W, H, 1);
  const A = SPIKE_ART;
  ctx.translate(W * A.root, H / 2);
  spike(ctx, seededRandom(seed), W * (A.tip - A.root), H * A.half, H * 0.09, W * A.root + H);
  return c;
}

// What's behind that crystal's root (at the right edge here), inside the wall: it carries on, its
// faces lining up, and splits into splinters that thin out and fade.
function crystalEnd(seed, W, H, long = 256) {
  const { c, ctx } = surface(long, H, 1);
  const A = SPIKE_ART, rand = seededRandom(seed + 5);
  ctx.save();
  ctx.translate(long, H / 2);
  spike(ctx, seededRandom(seed), W * (A.tip - A.root), H * A.half, H * 0.09, long + H);
  ctx.restore();
  const mask = surface(long, H, 1), n = 5;
  mask.ctx.fillStyle = linear(mask.ctx, 0, 0, long, 0, [rgba('#ffffff', 0), rgba('#ffffff', 0.5), rgba('#ffffff', 1)]);
  for (let i = 0; i < n; i++) {
    const y = H * lerp(0.1, 0.9, (i + 0.5) / n), w = H * 0.17, deep = long * (i % 2 ? lerp(0.4, 0.65, rand()) : lerp(0.75, 1, rand()));
    mask.ctx.beginPath();
    mask.ctx.moveTo(long, y - w); mask.ctx.lineTo(long * 0.82, y - w * 0.8); mask.ctx.lineTo(long - deep, lerp(y, H / 2, 0.35));
    mask.ctx.lineTo(long * 0.82, y + w * 0.8); mask.ctx.lineTo(long, y + w);
    mask.ctx.fill();
  }
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(mask.c, 0, 0, long, H);
  return c;
}

// One crystal from (0, 0) along +x, `len` long and `w` to either side at its root: a column
// narrowing to uneven shoulders and a long facetted point, three of its faces showing (lit, half
// lit and shaded), flaws and planes caught inside it, its edges glowing. It runs on `back`
// behind its root, for what's still in the wall. `dark`: how deep in shadow its root is, 0…1;
// `glint`: whether a star glints on its shoulder.
function spike(ctx, rand, len, w, blur, back, { dark = 0.32, glint = true } = {}) {
  const jit = (a, b) => lerp(a, b, rand());
  const sh = [len * jit(0.55, 0.66), len * jit(0.62, 0.74)], sw = w * jit(0.7, 0.78); // each side's shoulder, and how wide it's still
  const ridge = [len * jit(0.6, 0.68), len * jit(0.7, 0.78)], t = [-w * jit(0.3, 0.42), w * jit(0.22, 0.36)];
  const tr = t.map((y) => y * 0.74), tip = [len, w * jit(-0.06, 0.06)];
  const b = -back;
  const edge = [[b, -w], [0, -w], [sh[0], -sw], tip, [sh[1], sw], [0, w], [b, w]];
  const faces = [
    [[b, -w], [0, -w], [sh[0], -sw], tip, [ridge[0], tr[0]], [0, t[0]], [b, t[0]]],
    [[b, t[0]], [0, t[0]], [ridge[0], tr[0]], tip, [ridge[1], tr[1]], [0, t[1]], [b, t[1]]],
    [[b, t[1]], [0, t[1]], [ridge[1], tr[1]], tip, [sh[1], sw], [0, w], [b, w]],
  ];
  const path = (pts, close = true) => {
    const p = new Path2D();
    pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
    if (close) p.closePath();
    return p;
  };
  const outline = path(edge);
  glow(ctx, rgba('#ff8ac8', 0.85), blur, () => { ctx.fillStyle = '#7a2058'; ctx.fill(outline); });
  faces.forEach((f, i) => {
    ctx.fillStyle = linear(ctx, 0, 0, len, 0, DRUSE_FACES[i]);
    ctx.fill(path(f));
  });

  // Inside it: planes glinting across the faces, and hairline flaws.
  ctx.save();
  ctx.clip(outline);
  const n = Math.round(len / w / 1.4) + 2;
  for (let i = 0; i < n; i++) {
    const x = len * ((i + rand()) / n) * 0.85, d = w * jit(0.5, 1.4), lean = w * jit(-0.9, 0.9);
    ctx.fillStyle = linear(ctx, x, 0, x + d, 0, [rgba('#ffd0e8', jit(0.1, 0.3)), rgba('#ffd0e8', 0)]);
    ctx.fill(path([[x, -w], [x + d, -w], [x + d + lean, w], [x + lean, w]]));
  }
  ctx.strokeStyle = rgba('#fff0f8', 0.35);
  ctx.lineWidth = w * 0.022;
  for (let i = 0; i < n; i++) {
    const x = len * jit(0.05, 0.75), y = w * jit(-0.7, 0.7);
    ctx.stroke(path([[x, y], [x + w * jit(0.2, 0.6), y + w * jit(-0.3, 0.3)], [x + w * jit(0.7, 1.1), y + w * jit(-0.4, 0.4)]], false));
  }
  ctx.restore();

  ctx.fillStyle = linear(ctx, 0, 0, len * 0.45, 0, [rgba('#2a0820', dark), rgba('#2a0820', 0)]); // darker at its root
  ctx.fill(outline);
  ctx.strokeStyle = rgba('#ffe8f4', 0.65);
  ctx.lineWidth = w * 0.045;
  for (const i of [0, 1]) ctx.stroke(path([[b, t[i]], [0, t[i]], [ridge[i], tr[i]], tip], false));
  glow(ctx, rgba('#ff8ac8', 0.95), blur * 0.8, () => {
    ctx.strokeStyle = '#fff0f8';
    ctx.lineWidth = w * 0.085;
    ctx.stroke(path(edge, false));
  });
  ctx.strokeStyle = rgba('#ffffff', 0.8); // light running up the lit face
  ctx.lineWidth = w * 0.06;
  ctx.stroke(path([[len * 0.12, -w * 0.72], [sh[0] * 0.92, -lerp(w, sw, 0.92) * 0.74]], false));
  if (glint) sparkle(ctx, sh[0] * 0.97, -sw * 0.8, w * 0.75, '#ffffff', 0.95);
}

// ---------------------------------------------------------------- icon

// A burst of them out of a dark heart every way, long and uneven, each leaning a little at its
// root and turning sharply on the way, most of them twice (a zigzag). `n`: how many there'd
// be all round, of which only the `keep` longest are drawn, so it bristles with gaps between;
// `length`: each one's, at random; `bends`: how many turns each has, one after another;
// `once`, `twice`: how far along they come and by how many degrees.
const BALL = {
  n: 50, keep: 15, heart: 0.1, length: [0.2, 0.38], width: [0.026, 0.046], tilt: 13,
  bends: [2, 1, 2, 2, 1],
  once: { at: [[0.4, 0.55]], deg: [52, 70] },
  twice: { at: [[0.32, 0.4], [0.6, 0.68]], deg: [48, 70] },
};

export function crystarrhageIcon(S = 256) {
  const { c, ctx, px } = surface(S);
  const rand = seededRandom(1409), jit = (a, b) => lerp(a, b, rand());
  space(ctx, rand, {
    core: '#2a0a20', edge: '#070108', stars: 22,
    nebulae: [[0.5, 0.5, 0.5, '#ff4a9c', 0.3], [0.8, 0.2, 0.36, '#b04aff', 0.16]],
  });
  ctx.fillStyle = radial(ctx, 0.5, 0.5, 0.48, [rgba('#ffb0da', 0.5), rgba('#ff5aa8', 0.2), rgba('#ff5aa8', 0)]);
  ctx.fillRect(0, 0, 1, 1);
  // Spread evenly over a ball (a golden spiral), the ones facing away first; those facing us
  // are foreshortened, and lie over the rest.
  const all = Array.from({ length: BALL.n }, (_, i) => {
    const z = -0.7 + 1.6 * ((i + 0.5) / BALL.n), flat = Math.sqrt(1 - z * z);
    const size = ((i * 3) % 7) / 6, len = lerp(...BALL.length, clamp01(size + jit(-0.1, 0.1))) * Math.max(0.4, flat);
    return { z, flat, len, a: i * 2.39996 + jit(-0.2, 0.2), size, seed: 1501 + i * 7 };
  });
  const shortest = all.map((c) => c.len).sort((a, b) => b - a)[BALL.keep - 1];
  all.filter((c) => c.len >= shortest).forEach(({ z, flat, len, a, size, seed }, i) => {
    const w = jit(...BALL.width), r = BALL.heart * flat;
    const tilt = jit(-BALL.tilt, BALL.tilt) * DEG, way = rand() < 0.5 ? -1 : 1, count = BALL.bends[i % BALL.bends.length];
    const B = count > 1 ? BALL.twice : BALL.once;
    const bends = B.at.slice(0, count).map((at, k) => ({ at: jit(...at), turn: jit(...B.deg) * DEG * (k % 2 ? -way : way) }));
    // Grown longer the more it turns, so its tip's as far out all the same.
    let x = 0, y = 0, dir = 0, from = 0;
    for (const { at, turn } of [...bends, { at: 1, turn: 0 }]) {
      x += Math.cos(dir) * (at - from); y += Math.sin(dir) * (at - from);
      dir += turn; from = at;
    }
    const long = len / Math.hypot(x, y);
    ctx.save();
    ctx.translate(0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r);
    ctx.rotate(a + tilt);
    bentSpike(ctx, seed, long, w, px * 0.02, bends.map((b) => ({ ...b, at: b.at * long })), z < 0 ? -z * 0.8 : 0, { dark: 0.35, glint: size > 0.9 && z > 0 });
    ctx.restore();
  });
  for (const [x, y, r, turn] of [[0.555, 0.475, 0.042, 0.9], [0.515, 0.56, 0.046, 0.1], [0.46, 0.485, 0.058, 0.4]]) tipOn(ctx, px, x, y, r, turn);
  for (const [x, y, r] of [[0.8, 0.15, 0.1], [0.13, 0.7, 0.06], [0.86, 0.82, 0.05]]) sparkle(ctx, x, y, r, '#ffffff', 1);
  return c;
}

// A spike turning sharply at each of `bends` ([{ at, turn }], from the root up): its parts meet
// along the line halfway between them. `dim`: 0…1, how deep in shadow it lies.
function bentSpike(ctx, seed, len, w, blur, bends, dim, look) {
  const draw = () => {
    spike(ctx, seededRandom(seed), len, w, blur, 0.02, look);
    if (dim <= 0) return;
    ctx.fillStyle = rgba('#1c0416', dim);
    ctx.beginPath();
    ctx.moveTo(-0.02, -w); ctx.lineTo(len * 0.62, -w * 0.8); ctx.lineTo(len, 0); ctx.lineTo(len * 0.68, w * 0.8); ctx.lineTo(-0.02, w);
    ctx.fill();
  };
  const reach = w * 2; // how far to either side it's drawn, its glow and all
  ctx.save();
  for (let i = 0; i <= bends.length; i++) { // up to the first turn, on to the next, and so on
    const from = bends[i - 1], to = bends[i];
    if (from) { ctx.translate(from.at, 0); ctx.rotate(from.turn); ctx.translate(-from.at, 0); }
    const start = from ? Math.tan(from.turn / 2) * reach : 0, end = to ? Math.tan(to.turn / 2) * reach : 0, a = from?.at ?? -1, b = to?.at ?? len + 1;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(a - start, -reach); ctx.lineTo(b + end, -reach); ctx.lineTo(b - end, reach); ctx.lineTo(a + start, reach);
    ctx.clip();
    draw();
    ctx.restore();
  }
  ctx.restore();
}

// One pointing straight at us: the six faces of its point, lit from the upper left, meeting off centre.
function tipOn(ctx, px, x, y, r, turn) {
  const tones = ['#c86aa2', '#8e2a62', '#b0407e', '#ff9ad0', '#fff0f8', '#ffc4e2'];
  const corner = (i) => [x + Math.cos(turn + (i / 6) * Math.PI * 2) * r * (i % 2 ? 1 : 0.9), y + Math.sin(turn + (i / 6) * Math.PI * 2) * r * (i % 2 ? 1 : 0.9)];
  const tip = [x - r * 0.14, y - r * 0.12];
  ctx.save();
  ctx.lineWidth = r * 0.07;
  ctx.strokeStyle = '#fff0f8';
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(...tip); ctx.lineTo(...corner(i)); ctx.lineTo(...corner(i + 1));
    ctx.closePath();
    ctx.fillStyle = tones[i];
    ctx.fill();
  }
  glow(ctx, rgba('#ff8ac8', 0.95), px * 0.02, () => {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) { ctx.moveTo(...corner(i)); ctx.lineTo(...corner(i + 1)); ctx.moveTo(...tip); ctx.lineTo(...corner(i)); }
    ctx.stroke();
  });
  ctx.restore();
}
