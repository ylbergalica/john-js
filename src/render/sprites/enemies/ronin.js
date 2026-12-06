// The Ronin's sprites.
import { TAU } from '../../../engine/math.js';
import { RONIN } from '../../../data/effects.js';
import { surface, rgba, glow, linear, radial, sparkle } from '../paint.js';
import { VOIDS } from './common.js';

// The Ronin from above, in a unit square from its middle, facing +x: one black body, a round
// core (`core`, its radius) with armour built into it: a broad pad curving round either side
// (`pads`: a band from `r[0]`, inside the core, out to `r[1]`, past it, `at` degrees off its
// facing either way, `span` degrees across) and a smaller one over its back (`back`), their
// corners rounded `round`, the whole of it outlined once (`line`). The pads are a shade
// lighter, a seam where they meet the core; neon runs along each (`neon`: how far out
// through the pad, of its depth, and how much of its span), a visor arcs across its face
// (`visor`: radius, half its span in degrees, width) and a star shines at its heart (`star`).
const BODY = {
  core: 0.235,
  pads: { r: [0.19, 0.33], at: 90, span: 74 },
  back: { r: [0.19, 0.305], at: 180, span: 60 },
  round: 0.04, line: 0.016, seam: 0.012,
  neon: { at: 0.7, span: 0.68, width: 0.016 },
  visor: { r: 0.16, half: 38, width: 0.03 },
  star: 0.05,
};

const DEG = Math.PI / 180;
const EDGE = '#5e5e6c', SEAM = '#000000', PAD = ['#22222a', '#0d0d11'], SHINE = '#26262e';
export const NEON = '#f4ff2a';
const NEON_GLOW = rgba('#eaff00', 0.9);

// A pad `r` deep round the middle, `at` ± `span` / 2 degrees off its facing on `side`: inset
// by half of `round` all round, its corners rounded by stroking it `round` wide.
function padPath({ r: [r0, r1], at, span }, side = 1) {
  const { round } = BODY, a = side * at * DEG, h = (span * DEG) / 2 - round / 2 / ((r0 + r1) / 2), p = new Path2D();
  p.arc(0.5, 0.5, r1 - round / 2, a - h, a + h);
  p.arc(0.5, 0.5, r0 + round / 2, a + h, a - h, true);
  p.closePath();
  return p;
}

const pads = () => [padPath(BODY.pads, 1), padPath(BODY.pads, -1), padPath(BODY.back)];

function corePath() {
  const p = new Path2D();
  p.arc(0.5, 0.5, BODY.core, 0, TAU);
  return p;
}

// Fills the core and each pad (stroking a pad `round` wide, rounding its corners).
function fillAll(ctx, core, padList) {
  ctx.lineWidth = BODY.round;
  if (core) ctx.fill(core);
  for (const p of padList) {
    ctx.fill(p);
    ctx.stroke(p);
  }
}

// The neon along a pad: an arc `neon.at` of the way out through it, over `neon.span` of it.
function neonArc(ctx, { r: [r0, r1], at, span }, side = 1) {
  const { neon } = BODY, a = side * at * DEG, h = (span * neon.span * DEG) / 2;
  ctx.beginPath();
  ctx.arc(0.5, 0.5, r0 + (r1 - r0) * neon.at, a - h, a + h);
  ctx.stroke();
}

export function roninOutline(S = 256) {
  const { c, ctx, px } = surface(S);
  const { line, round, seam, neon, visor, star } = BODY;
  // One line round the whole of it: every part stroked wider than itself, the inside cut away.
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = line * 2;
  ctx.stroke(corePath());
  ctx.lineWidth = round + line * 2;
  for (const p of pads()) ctx.stroke(p);
  ctx.globalCompositeOperation = 'destination-out';
  fillAll(ctx, corePath(), pads());
  ctx.globalCompositeOperation = 'source-over';
  // Seams where the pads meet the core.
  ctx.save();
  ctx.clip(corePath());
  ctx.strokeStyle = SEAM;
  ctx.lineWidth = round + seam * 2;
  for (const p of pads()) ctx.stroke(p);
  ctx.globalCompositeOperation = 'destination-out';
  fillAll(ctx, null, pads());
  ctx.restore();
  // Neon: along the pads, the visor across its face, the star at its heart.
  glow(ctx, NEON_GLOW, px * 0.05, () => {
    ctx.strokeStyle = NEON;
    ctx.lineWidth = neon.width;
    neonArc(ctx, BODY.pads, 1);
    neonArc(ctx, BODY.pads, -1);
    neonArc(ctx, BODY.back);
    ctx.lineWidth = visor.width;
    ctx.beginPath();
    ctx.arc(0.5, 0.5, visor.r, -visor.half * DEG, visor.half * DEG);
    ctx.stroke();
  });
  sparkle(ctx, 0.5, 0.5, star, NEON, 1, 0);
  return c;
}

// Its black: the core lit a little from its front left, the pads a shade lighter.
export function roninVoid(S = 256) {
  const { c, ctx } = surface(S), V = VOIDS.ronin;
  ctx.fillStyle = ctx.strokeStyle = radial(ctx, 0.5, 0.5, 0.3, [SHINE, V.core, V.edge], 0.44, 0.42);
  fillAll(ctx, corePath(), pads());
  ctx.fillStyle = ctx.strokeStyle = linear(ctx, 0.3, 0.2, 0.7, 0.8, PAD);
  ctx.save();
  ctx.lineWidth = BODY.round;
  for (const p of pads()) {
    ctx.fill(p);
    ctx.stroke(p);
  }
  ctx.restore();
  return c;
}

// A katana lying along +x from where its handle meets its blade (`rootX`, `rootY` into the
// sprite): a broad blade `len` long, its back bowing `curve` toward +y by the point, `width`
// deep at the root and `tip` at the point's start (`point` of the way along), its edge on -y;
// behind it a black handle `handle` long and `grip` thick, a band of neon (`band`) where they
// meet and a neon stripe along the handle's edge side over its middle third (`stripe`, `inset`
// in from that side). World units, `unit` px each.
export const KATANA_ART = { w: 2.34, h: 0.42, rootX: 0.5, rootY: 0.28, unit: 170, len: RONIN.katana.len, handle: 0.44, grip: 0.17, band: 0.06, stripe: { width: 0.035, inset: 0.025 }, curve: 0.06, width: 0.21, tip: 0.16, point: 0.8 };

// The point `along` its back from the root, in the sprite's frame.
const backAt = (along) => KATANA_ART.curve * (along / KATANA_ART.len) ** 2;

// The katana: a broad white blade, a black handle striped in neon, a neon band between.
export function roninKatana() {
  const { w, h, rootX, rootY, unit, len, handle, grip, band, width, tip, point } = KATANA_ART;
  const { c, ctx, px } = surface(Math.round(w * unit), Math.round(h * unit), unit);
  ctx.translate(rootX, rootY);
  const steps = 48, back = [], edge = [];
  for (let i = 0; i <= steps; i++) {
    const x = (len * i) / steps, k = x / len, y = backAt(x);
    const d = k < point ? width + (tip - width) * (k / point) : tip * Math.sqrt(Math.max(0, 1 - ((k - point) / (1 - point)) ** 1.6));
    back.push([x, y]);
    edge.push([x, y - d]);
  }
  const blade = new Path2D();
  [...back, ...edge.reverse()].forEach(([x, y], i) => (i ? blade.lineTo(x, y) : blade.moveTo(x, y)));
  blade.closePath();
  glow(ctx, rgba('#ffffff', 0.5), px * 0.06, () => {
    ctx.fillStyle = linear(ctx, 0, -width, 0, 0, ['#ffffff', '#dcdfe8']);
    ctx.fill(blade);
  });
  const mid = -width / 2;
  ctx.fillStyle = '#060608';
  ctx.beginPath();
  ctx.roundRect(-handle, mid - grip / 2, handle, grip, grip / 2);
  ctx.fill();
  glow(ctx, NEON_GLOW, px * 0.05, () => {
    ctx.fillStyle = NEON;
    ctx.beginPath();
    ctx.roundRect(-band, mid - grip / 2 - 0.012, band, grip + 0.024, 0.02);
    ctx.fill();
    // The stripe along its edge side, over the middle third of the handle.
    const S = KATANA_ART.stripe;
    ctx.beginPath();
    ctx.roundRect(-handle * (2 / 3), mid - grip / 2 + S.inset, handle / 3, S.width, S.width / 2);
    ctx.fill();
  });
  return c;
}

// Its portrait: the body with the katana at its hip, point back, a little smaller to fit.
export function roninPortrait(c, ctx, visual, S, tex) {
  const u = S / 2.5, k = 0.72 * u, cx = S * 0.54, cy = S * 0.46, half = (visual.size / 2) * u, { w, h, rootX, rootY } = KATANA_ART;
  ctx.save();
  ctx.translate(cx + 0.3 * u, cy + 0.82 * u);
  ctx.rotate(Math.PI - 0.22);
  ctx.drawImage(tex.ronin_katana.source.resource, -rootX * k, -rootY * k, w * k, h * k);
  ctx.restore();
  for (const name of [visual.void, visual.outline]) ctx.drawImage(tex[name].source.resource, cx - half, cy - half, half * 2, half * 2);
  return c;
}
