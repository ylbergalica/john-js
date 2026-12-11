// The Last Dance aspect's icon (once Feral, a black cat).
import { seededRandom, lerp, TAU } from '../../../engine/math.js';
import { surface, rgba, glow, space, radial, sparkle } from '../paint.js';

// ---------------------------------------------------------------- last dance

// A ruby cut as a heart, not quite even, tilted, shattered: split down its middle, a chunk
// knocked out of its heart and flying off in shards, cracks running all through it and
// chips out of its rim, and gold light pouring out of every break. Broken, still beating.

const cubic = (a, b, c, d, t) => {
  const u = 1 - t;
  return [0, 1].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]);
};
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const RUBY = ['#2a0106', '#5e0410', '#9c0c1c', '#d81c30', '#ff6a7a'].map(hex);
// A ruby's colour at brightness b (0 dark to 1 bright).
const ruby = (b) => {
  const x = Math.max(0, Math.min(0.999, b)) * (RUBY.length - 1), i = Math.floor(x), f = x - i;
  return `rgb(${RUBY[i].map((v, k) => Math.round(lerp(v, RUBY[i + 1][k], f))).join(',')})`;
};
const poly = (ctx, pts) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.closePath(); };
const line = (ctx, pts) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); };

export function lastDanceIcon(S = 256) {
  const { c, ctx, px } = surface(S);
  const rand = seededRandom(4107);
  space(ctx, rand, { core: '#1c0406', edge: '#040101', stars: 10, nebulae: [[0.5, 0.52, 0.42, '#a8101c', 0.26]] });
  ctx.strokeStyle = rgba('#ff5a4a', 0.2); ctx.lineWidth = 0.01;
  ctx.beginPath(); ctx.arc(0.5, 0.53, 0.38, 0, TAU); ctx.stroke();

  // The heart's outline, cut straight between points along four curves: the left lobe fuller,
  // the right lower, the tip off to one side, each point nudged a little.
  const curves = [
    [[0.505, 0.36], [0.45, 0.235], [0.235, 0.245], [0.245, 0.43]],
    [[0.245, 0.43], [0.255, 0.565], [0.385, 0.645], [0.48, 0.785]],
    [[0.48, 0.785], [0.6, 0.665], [0.765, 0.585], [0.752, 0.45]],
    [[0.752, 0.45], [0.74, 0.29], [0.57, 0.275], [0.505, 0.36]],
  ];
  const rim = [];
  for (const cv of curves) for (let i = 0; i < 5; i++) {
    const [x, y] = cubic(...cv, i / 5);
    rim.push(i ? [x + (rand() - 0.5) * 0.014, y + (rand() - 0.5) * 0.014] : [x, y]);
  }
  const C = [0.49, 0.5];
  const inner = rim.filter((_, i) => i % 2 === 0).map(([x, y]) => [lerp(C[0], x, 0.48), lerp(C[1], y, 0.48)]);
  const outline = new Path2D();
  rim.forEach((p, i) => (i ? outline.lineTo(...p) : outline.moveTo(...p)));
  outline.closePath();

  // The cut stone: facets round the rim falling from bright on the upper left to dark on the
  // lower right, a ring of star facets round a flat table, each a little off at random.
  const gem = surface(S), g = gem.ctx;
  const L = [-0.6, -0.8];
  const facet = (pts, base) => {
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const dx = cx - C[0], dy = cy - C[1], l = Math.hypot(dx, dy) || 1;
    g.fillStyle = ruby(base + 0.32 * ((dx * L[0] + dy * L[1]) / l) + (rand() - 0.5) * 0.28);
    poly(g, pts); g.fill();
    g.strokeStyle = rgba('#ff9aa6', 0.22); g.lineWidth = 0.003; g.stroke();
  };
  const n = inner.length;
  for (let k = 0; k < n; k++) {
    const a = rim[2 * k], b = rim[2 * k + 1], d = rim[(2 * k + 2) % rim.length], i0 = inner[k], i1 = inner[(k + 1) % n];
    facet([i0, a, b], 0.42); facet([i0, b, i1], 0.5); facet([i1, b, d], 0.42);
    facet([C, i0, i1], 0.66);
  }
  // Light deep in the stone, and its rim.
  g.save(); g.clip(outline);
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = radial(g, 0.48, 0.52, 0.3, [rgba('#ff2030', 0.35), rgba('#ff2030', 0)]);
  g.fillRect(0, 0, 1, 1);
  g.restore();
  g.strokeStyle = '#1a0004'; g.lineWidth = 0.01; g.stroke(outline);
  for (const [x, y, r] of [[0.34, 0.36, 0.03], [0.62, 0.34, 0.018], [0.3, 0.47, 0.012]]) sparkle(g, x, y, r, '#ffffff', 0.85);

  // Cracks all through it: from the middle out, branching and thinning, and in from the rim.
  const crack = (x, y, a, len, w) => {
    const pts = [[x, y]];
    let left = len;
    while (left > 0) {
      const step = lerp(0.018, 0.032, rand());
      a += (rand() - 0.5) * 0.9;
      x += Math.cos(a) * step; y += Math.sin(a) * step; left -= step;
      pts.push([x, y]);
      if (rand() < 0.22 && left > 0.04) crack(x, y, a + (rand() < 0.5 ? -1 : 1) * lerp(0.5, 1.1, rand()), left * 0.55, w * 0.6);
    }
    g.strokeStyle = '#140003'; g.lineWidth = w; line(g, pts); g.stroke();
    g.save(); g.translate(-0.002, -0.002);
    g.strokeStyle = rgba('#ffc0c8', 0.6); g.lineWidth = w * 0.45; line(g, pts); g.stroke();
    g.restore();
  };
  g.save(); g.clip(outline);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + rand() * 0.5;
    crack(0.49 + Math.cos(a) * 0.05, 0.52 + Math.sin(a) * 0.05, a, lerp(0.12, 0.24, rand()), 0.009);
  }
  for (const k of [2, 7, 13, 17]) {
    const [x, y] = rim[k];
    crack(x, y, Math.atan2(C[1] - y, C[0] - x) + (rand() - 0.5) * 0.6, lerp(0.06, 0.1, rand()), 0.006);
  }
  g.restore();
  // Chips knocked out of its rim.
  g.globalCompositeOperation = 'destination-out';
  for (const [k, s] of [[4, 0.035], [11, 0.028], [16, 0.03]]) {
    const [x, y] = rim[k], a = Math.atan2(C[1] - y, C[0] - x);
    poly(g, [[x - Math.sin(a) * s, y + Math.cos(a) * s], [x + Math.sin(a) * s * 0.7, y - Math.cos(a) * s * 0.7], [x + Math.cos(a) * s * 0.9, y + Math.sin(a) * s * 0.9]]);
    g.fill();
  }
  g.globalCompositeOperation = 'source-over';

  // Split down the middle, the halves pushed apart, a chunk gone from the heart of it.
  const split = [[0.53, 0.15], [0.505, 0.36], [0.47, 0.43], [0.53, 0.475], [0.455, 0.535], [0.52, 0.59], [0.468, 0.645], [0.503, 0.705], [0.48, 0.785], [0.47, 0.95]];
  const half = (side) => { const p = new Path2D(); split.forEach((q, i) => (i ? p.lineTo(...q) : p.moveTo(...q))); p.lineTo(side, 0.95); p.lineTo(side, 0.15); p.closePath(); return p; };
  const hole = [[0.468, 0.478], [0.505, 0.462], [0.53, 0.47], [0.548, 0.508], [0.522, 0.528], [0.53, 0.562], [0.485, 0.57], [0.462, 0.552], [0.448, 0.515]];
  const broken = surface(S), b = broken.ctx;
  for (const [side, dx, dy, rot] of [[-1, -0.016, -0.004, -0.035], [2, 0.016, 0.008, 0.035]]) {
    b.save();
    b.translate(0.48, 0.785); b.rotate(rot); b.translate(-0.48, -0.785); // opening out from the tip
    b.translate(dx, dy);
    b.clip(half(side)); b.clip(outline);
    b.drawImage(gem.c, 0, 0, 1, 1);
    b.strokeStyle = rgba('#ff8a96', 0.75); b.lineWidth = 0.012; line(b, split); b.stroke(); // the broken face catching light
    b.restore();
  }
  b.globalCompositeOperation = 'destination-out';
  poly(b, hole); b.fill();

  // Composed tilted: the light behind, the broken stone, the light breaking through, shards.
  ctx.save();
  ctx.translate(0.5, 0.53); ctx.rotate(-0.26); ctx.translate(-0.5, -0.53);
  glow(ctx, '#ffb347', px * 0.04, () => {
    ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 0.024; line(ctx, split.slice(1, -1)); ctx.stroke();
    ctx.fillStyle = '#ffc860'; poly(ctx, hole); ctx.fill();
  });
  ctx.drawImage(broken.c, 0, 0, 1, 1);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = radial(ctx, 0.495, 0.515, 0.07, [rgba('#fff6dc', 1), rgba('#ffd27a', 0.7), rgba('#ffb347', 0)]);
  poly(ctx, hole); ctx.fill();
  ctx.strokeStyle = rgba('#fff0c8', 0.9); ctx.lineWidth = 0.006; line(ctx, split.slice(1, -1)); ctx.stroke();
  // Rays out of the break, longest from the heart of it.
  for (const [x, y, a, len] of [[0.5, 0.36, -1.4, 0.12], [0.48, 0.785, 1.7, 0.1], [0.53, 0.5, 0.05, 0.3], [0.45, 0.53, Math.PI + 0.1, 0.3], [0.52, 0.47, -0.6, 0.22], [0.47, 0.57, 2.5, 0.2]]) {
    const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len, gr = ctx.createLinearGradient(x, y, ex, ey);
    gr.addColorStop(0, rgba('#ffd27a', 0.55)); gr.addColorStop(1, rgba('#ffd27a', 0));
    ctx.strokeStyle = gr; ctx.lineWidth = 0.01; line(ctx, [[x, y], [ex, ey]]); ctx.stroke();
  }
  ctx.restore();
  // Shards of the knocked-out chunk flying off.
  for (const [x, y, s, r, bright] of [[0.6, 0.4, 0.034, 0.4, 0.75], [0.37, 0.6, 0.028, 2.1, 0.55], [0.62, 0.62, 0.022, 4, 0.5], [0.4, 0.37, 0.018, 1.2, 0.7], [0.68, 0.5, 0.013, 3, 0.6]]) {
    const tri = [0, 2.3, 4.1].map((a, i) => [x + Math.cos(a + r) * s * (i ? 0.7 : 1), y + Math.sin(a + r) * s * (i ? 0.7 : 1)]);
    glow(ctx, rgba('#e0202c', 0.9), px * 0.02, () => { ctx.fillStyle = ruby(bright); poly(ctx, tri); ctx.fill(); });
    ctx.fillStyle = ruby(bright + 0.3); poly(ctx, [tri[0], tri[1], [x, y]]); ctx.fill();
  }
  ctx.restore();
  return c;
}
