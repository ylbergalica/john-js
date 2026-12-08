// The Nihil's sprites, from above, facing +x: a shroud of the void, faceless. Its cloth is drawn
// live (nihilRig.js), this sprite's starry void showing through its shape, so the void here is a
// disc wider than the cloth ever reaches; over it, only the soft rise of a hood, no edges to it
// and nothing in it. Its portrait draws the cloth as it rests.
import { TAU } from '../../../engine/math.js';
import { hemPoints } from '../../../enemies/nihilBody.js';
import { surface, rgba, radial } from '../paint.js';
import { VOIDS, voidFill } from './common.js';

// Its visual.size (data/enemies.js): the square its sprites are drawn in, in world units. Every
// number below is in world units from its middle, +x its facing.
const SIZE = 3.6;
// The hood under the cloth: a soft rise lit faintly over its crown (`crown`: centred `x`, `r`
// across, × `squash` sideways), a soft shadow round it where it sits on its shoulders (`collar`:
// darkest `at` of `r` out, from `from` to the edge), and the dark deepening ahead where its face
// would be (`hollow`).
const HOOD = {
  crown: { x: 0.04, r: 0.46, squash: 0.9, color: '#6a40b8', alpha: 0.4 },
  collar: { x: 0.06, r: 0.72, squash: 0.92, from: 0.5, at: 0.68, alpha: 0.5 },
  hollow: { x: 0.4, r: 0.3, squash: 1.1, alpha: 0.8 },
};

// A soft round spot at (x, 0), `r` across, `squash` × as wide, fading from `color` at `alpha`.
function spot(ctx, x, r, squash, color, alpha) {
  ctx.save();
  ctx.translate(x, 0);
  ctx.scale(1, squash);
  ctx.fillStyle = radial(ctx, 0, 0, r, [rgba(color, alpha), rgba(color, alpha * 0.45), rgba(color, 0)]);
  ctx.fillRect(-r, -r, 2 * r, 2 * r);
  ctx.restore();
}

export function nihilOutline(S = 256) {
  const { c, ctx } = surface(S);
  ctx.save();
  ctx.translate(0.5, 0.5);
  ctx.scale(1 / SIZE, 1 / SIZE);
  const { crown, collar, hollow } = HOOD;
  ctx.save();
  ctx.translate(collar.x, 0);
  ctx.scale(1, collar.squash);
  const ring = ctx.createRadialGradient(0, 0, 0, 0, 0, collar.r);
  ring.addColorStop(collar.from, rgba('#000000', 0));
  ring.addColorStop(collar.at, rgba('#000000', collar.alpha));
  ring.addColorStop(1, rgba('#000000', 0));
  ctx.fillStyle = ring;
  ctx.fillRect(-collar.r, -collar.r, 2 * collar.r, 2 * collar.r);
  ctx.restore();
  spot(ctx, crown.x, crown.r, crown.squash, crown.color, crown.alpha);
  spot(ctx, hollow.x, hollow.r, hollow.squash, '#000000', hollow.alpha);
  ctx.restore();
  return c;
}

// The void its cloth shows: a purple dark as deep as the void, filling the square but its corners.
export function nihilVoid(S = 256) {
  const p = new Path2D();
  p.arc(0.5, 0.5, 0.5, 0, TAU);
  return voidFill(p, VOIDS.nihil, 'nonzero', S);
}

// Its cloth's shape at rest, filled: what its attacks' glow takes the shape of (its silhouette).
export function nihilShape(S = 256) {
  const { c, ctx } = surface(S), pts = hemPoints(0);
  ctx.translate(0.5, 0.5);
  ctx.scale(1 / SIZE, 1 / SIZE);
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 2) (i ? ctx.lineTo : ctx.moveTo).call(ctx, pts[i], pts[i + 1]);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  return c;
}

// Its portrait: its cloth as it rests, the starry void through it, the hood's rise over it.
export function nihilPortrait(c, ctx, visual, S, tex) {
  const u = S / 2.9, cx = S * 0.5, cy = S * 0.5, half = (visual.size / 2) * u;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(u, u);
  const pts = hemPoints(1.3), cloth = new Path2D();
  for (let i = 0; i < pts.length; i += 2) (i ? cloth.lineTo : cloth.moveTo).call(cloth, pts[i], pts[i + 1]);
  cloth.closePath();
  ctx.fillStyle = '#0a0414';
  ctx.fill(cloth);
  ctx.clip(cloth);
  ctx.drawImage(tex[visual.void].source.resource, -half / u, -half / u, (2 * half) / u, (2 * half) / u);
  ctx.restore();
  ctx.drawImage(tex[visual.outline].source.resource, cx - half, cy - half, half * 2, half * 2);
  return c;
}
