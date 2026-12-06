// The Carillon's sprites: a great bell of star-iron, gold-rimmed. Seen from above it is
// rings: its lip and the band engraved round it (the outline, over its void), the dark mouth
// inside (only seen when it tilts) and the dome over that, its shoulder and the crown of loops
// it hangs from. Its rig moves the pieces apart to tilt it (carillonRig.js). Toppled, it lies
// on its side and its whole shape shows: `carillon_side`, mouth toward +x.
import { seededRandom, TAU } from '../../../engine/math.js';
import { surface, rgba, glow, linear, radial, sparkle, circlePath } from '../paint.js';
import { VOIDS, outline, voidFill, nebula } from './common.js';

// World units. `size`: the top-down sprites' width (the enemy's visual.size); `lip`, its
// rim's radius; `rim`, the inner edge of the rim; `band`, the engraved band [in, out];
// `dome`, its dome's radius, `shoulder` the ring round it; the crown's `loops` round `crown`
// out, each `loop` [across, along]; `cap` the boss in the middle of them; `mouth`, the dark
// inside. `domeSize`, `mouthSize`, `sideSize`: their sprites' widths.
export const CARILLON_ART = {
  size: 3, lip: 1.1, rim: 0.97, band: [0.7, 0.84], dome: 0.62, shoulder: 0.6,
  loops: 6, crown: 0.27, loop: [0.075, 0.12], cap: 0.12, mouth: 0.9,
  domeSize: 1.6, mouthSize: 2.1, sideSize: 2.8,
  // On its side, along +x from its crown to its mouth: where its head is, where its lip is,
  // half its width at the lip (`flare`) and its waist, and the bands round it.
  side: { head: -1, lip: 1.02, flare: 1.08, waist: 0.64, shoulder: 0.62, bands: [-0.32, 0.6], loop: [0.24, 0.16] },
};

const A = CARILLON_ART;
const PALETTE = { stroke: ['#fff4d6', '#ffcf6b', '#c77a2a'], glow: rgba('#ffb040', 0.75) };
const IRON = ['#3a2a14', '#1a1209', '#08050a']; // its dark metal, lit from the top left

// World units → a sprite `size` wide's texture units.
const at = (size) => (r) => r / size;

// Its lip and the engraved band round it, lit gold.
export function carillonOutline(S = 384) {
  const u = at(A.size);
  return outline(S, PALETTE, (ctx) => {
    ctx.lineWidth = u(0.1);
    ctx.stroke(circlePath(u(A.lip)));
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = u(0.03);
    ctx.stroke(circlePath(u(A.rim)));
    // The band: a ring either side, and its engraving between, long and short marks by turns
    // like lettering, broken by four stars.
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = u(0.022);
    for (const r of A.band) ctx.stroke(circlePath(u(r)));
    const [r0, r1] = A.band, mid = (r0 + r1) / 2, marks = 60;
    ctx.lineWidth = u(0.026);
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    for (let i = 0; i < marks; i++) {
      if (i % 15 === 0) continue; // the stars' places
      const a = (TAU * i) / marks, h = (i % 3 === 1 ? 0.42 : 0.24) * (r1 - r0);
      ctx.moveTo(0.5 + Math.cos(a) * u(mid - h), 0.5 + Math.sin(a) * u(mid - h));
      ctx.lineTo(0.5 + Math.cos(a) * u(mid + h), 0.5 + Math.sin(a) * u(mid + h));
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    for (let i = 0; i < 4; i++) {
      const a = (TAU * i) / 4 + TAU / 8;
      sparkle(ctx, 0.5 + Math.cos(a) * u(mid), 0.5 + Math.sin(a) * u(mid), u(0.09), '#fff4d6', 0.95, a);
    }
  });
}

// Its body: dark star-iron with a nebula in it, the band a little warmer.
export function carillonVoid(S = 512) {
  const u = at(A.size), c = voidFill(circlePath(u(A.lip)), VOIDS.carillon, 'nonzero', S), ctx = c.getContext('2d');
  ctx.globalCompositeOperation = 'source-atop';
  const band = new Path2D();
  band.arc(0.5, 0.5, u(A.band[1]), 0, TAU);
  band.arc(0.5, 0.5, u(A.band[0]), 0, TAU, true);
  ctx.fillStyle = rgba('#5a3a10', 0.4);
  ctx.fill(band, 'evenodd');
  sheen(ctx, u(A.lip));
  return c;
}

// Light catching its metal from the top left.
function sheen(ctx, r, x = 0.5, y = 0.5) {
  ctx.fillStyle = radial(ctx, x - r * 0.4, y - r * 0.4, r * 1.1, [rgba('#ffd9a0', 0.16), rgba('#ffd9a0', 0.04), rgba('#ffd9a0', 0)]);
  ctx.fillRect(x - r * 1.5, y - r * 1.5, r * 3, r * 3);
}

// The dome over its mouth: dark iron, its shoulder ringed gold, the crown of loops it hangs
// from and a star on the boss in their middle.
export function carillonDome(S = 256) {
  const { c, ctx, px } = surface(S), u = at(A.domeSize), rand = seededRandom(211);
  ctx.save();
  ctx.clip(circlePath(u(A.dome)));
  ctx.fillStyle = radial(ctx, 0.5, 0.5, u(A.dome), IRON, 0.42, 0.4);
  ctx.fillRect(0, 0, 1, 1);
  nebula(ctx, rand, VOIDS.carillon.clouds, 3, [0.4, 0.6, 0.4, 0.6]);
  sheen(ctx, u(A.dome));
  ctx.restore();
  glow(ctx, PALETTE.glow, px * 0.03, () => {
    ctx.strokeStyle = linear(ctx, 0.25, 0.2, 0.75, 0.8, PALETTE.stroke);
    ctx.lineWidth = u(0.06);
    ctx.stroke(circlePath(u(A.shoulder)));
    ctx.lineWidth = u(0.045);
    for (let i = 0; i < A.loops; i++) {
      const a = (TAU * i) / A.loops + TAU / 12;
      ctx.beginPath();
      ctx.ellipse(0.5 + Math.cos(a) * u(A.crown), 0.5 + Math.sin(a) * u(A.crown), u(A.loop[1]), u(A.loop[0]), a, 0, TAU);
      ctx.stroke();
    }
  });
  ctx.fillStyle = radial(ctx, 0.5, 0.5, u(A.cap), ['#2a1c0c', '#120b05']);
  ctx.fill(circlePath(u(A.cap)));
  glow(ctx, PALETTE.glow, px * 0.02, () => {
    ctx.strokeStyle = '#fff4d6';
    ctx.lineWidth = u(0.04);
    ctx.stroke(circlePath(u(A.cap)));
  });
  sparkle(ctx, 0.5, 0.5, u(0.1), '#fff4d6', 1);
  return c;
}

// Its mouth, seen as it tilts: dark inside, warming toward the inner face of its rim.
export function carillonMouth(S = 256) {
  const { c, ctx } = surface(S), u = at(A.mouthSize);
  ctx.fillStyle = radial(ctx, 0.5, 0.5, u(A.mouth), ['#020103', '#0a0604', '#2c1a08']);
  ctx.fill(circlePath(u(A.mouth)));
  ctx.strokeStyle = rgba('#ffcf6b', 0.35);
  ctx.lineWidth = u(0.03);
  ctx.stroke(circlePath(u(A.mouth * 0.96)));
  return c;
}

// ── on its side ──────────────────────────────────────────────────────
// Its profile, along +x from its head to its mouth, in a `sideSize` sprite's texture units.
function sidePath() {
  const s = A.side, k = 1 / A.sideSize, P = (x, y) => [0.5 + x * k, 0.5 + y * k];
  // Its upper edge from the head to the lip, as cubic segments [c1, c2, end] from `start`.
  const start = [s.head, -0.4];
  const segs = [
    [[s.head, -0.56], [s.head + 0.18, -s.shoulder], [s.head + 0.42, -s.shoulder]], // its shoulder rounding
    [[0.1, -s.shoulder], [0.32, -s.waist * 1.05], [0.58, -0.86]], // the waist, flaring
    [[0.78, -1], [0.94, -s.flare], [s.lip, -s.flare]], // out to its lip
  ];
  const flip = ([x, y]) => [x, -y];
  const p = new Path2D();
  p.moveTo(...P(...start));
  for (const [c1, c2, end] of segs) p.bezierCurveTo(...P(...c1), ...P(...c2), ...P(...end));
  p.lineTo(...P(s.lip + 0.05, 0.05 - s.flare)); // across its mouth
  p.lineTo(...P(s.lip + 0.05, s.flare - 0.05));
  p.lineTo(...P(s.lip, s.flare));
  // The lower edge, the same mirrored, back to the head.
  for (let i = segs.length - 1; i >= 0; i--) {
    const [c1, c2] = segs[i], from = i ? segs[i - 1][2] : start;
    p.bezierCurveTo(...P(...flip(c2)), ...P(...flip(c1)), ...P(...flip(from)));
  }
  p.closePath();
  return p;
}

// Its outline on its side: its profile lit gold, the loop it hangs from, its bands and the
// rim of its mouth.
export function carillonSide(S = 384) {
  const s = A.side, k = 1 / A.sideSize, X = (x) => 0.5 + x * k, Y = (y) => 0.5 + y * k;
  return outline(S, PALETTE, (ctx) => {
    ctx.lineWidth = k * 0.09;
    ctx.stroke(sidePath());
    ctx.lineWidth = k * 0.08;
    ctx.beginPath();
    ctx.ellipse(X(s.head - s.loop[0] * 0.55), Y(0), k * s.loop[0], k * s.loop[1], 0, Math.PI * 0.5, Math.PI * 1.5);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = k * 0.035;
    for (const x of s.bands) {
      const h = x < 0 ? s.shoulder * 0.98 : 0.84;
      ctx.beginPath();
      ctx.moveTo(X(x), Y(-h));
      ctx.quadraticCurveTo(X(x + 0.07), Y(0), X(x), Y(h));
      ctx.stroke();
    }
    ctx.lineWidth = k * 0.05;
    ctx.beginPath();
    ctx.ellipse(X(s.lip + 0.02), Y(0), k * 0.1, k * (s.flare - 0.06), 0, 0, TAU);
    ctx.stroke();
  });
}

// Its body on its side: star-iron, its mouth dark.
export function carillonSideVoid(S = 512) {
  const s = A.side, k = 1 / A.sideSize, c = voidFill(sidePath(), VOIDS.carillon, 'nonzero', S), ctx = c.getContext('2d');
  ctx.globalCompositeOperation = 'source-atop';
  sheen(ctx, k * 1.1, 0.5 - k * 0.2, 0.5);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = radial(ctx, 0.5 + (s.lip + 0.02) * k, 0.5, k * s.flare, ['#020103', '#0c0705', '#2a1a08']);
  ctx.beginPath();
  ctx.ellipse(0.5 + (s.lip + 0.02) * k, 0.5, k * 0.1, k * (s.flare - 0.06), 0, 0, TAU);
  ctx.fill();
  return c;
}

// For the bestiary: from above, at rest.
export function carillonPortrait(ctx, S, tex) {
  for (const name of ['carillon_idle_void', 'carillon_idle']) ctx.drawImage(tex[name].source.resource, 0, 0, S, S);
  const d = (S * A.domeSize) / A.size;
  ctx.drawImage(tex.carillon_dome.source.resource, (S - d) / 2, (S - d) / 2, d, d);
}
