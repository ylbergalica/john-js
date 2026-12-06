// The Centipede's sprites. Its body is drawn live (centipedeRig.js); these are only its head
// from above, facing +x (the silhouette its hit flash and death pop show), and its portrait,
// its body coiled, drawn the same way as in the game (centipedeBody.js).
import { TAU } from '../../../engine/math.js';
import { surface } from '../paint.js';
import { frames, paintBody } from '../../../enemies/centipedeBody.js';
import { CENTIPEDE as C } from '../../../data/effects.js';

// Its head plate in a unit square: an oval `rx` by `ry` round the middle.
const HEAD = { rx: 0.36, ry: 0.3, line: 0.03 };

function headPath() {
  const p = new Path2D();
  p.ellipse(0.5, 0.5, HEAD.rx, HEAD.ry, 0, 0, TAU);
  return p;
}

export function centipedeOutline(S = 128) {
  const { c, ctx } = surface(S);
  ctx.strokeStyle = '#5a5872';
  ctx.lineWidth = HEAD.line;
  ctx.stroke(headPath());
  return c;
}

export function centipedeVoid(S = 128) {
  const { c, ctx } = surface(S);
  ctx.fillStyle = '#0a0a10';
  ctx.fill(headPath());
  return c;
}

const css = (color, alpha) => `rgba(${color >> 16},${(color >> 8) & 255},${color & 255},${alpha})`;

// Draws into a canvas.
class CanvasPainter {
  constructor(ctx) { this.ctx = ctx; }

  poly(pts, color, alpha) {
    const ctx = this.ctx;
    ctx.fillStyle = css(color, alpha);
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.closePath();
    ctx.fill();
  }

  dot(x, y, r, color, alpha) {
    const ctx = this.ctx;
    ctx.fillStyle = css(color, alpha);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
}

// Winding across the floor in an S, its head at the top raised and turned up to the right,
// fitted into the square (`PORTRAIT`: the way its head faces, how its body bends behind it,
// `bend` radians a tile at most, `waves` bends along it, the margin round it in tiles).
const PORTRAIT = { head: -1.15, bend: 0.34, waves: 1.15, margin: 2.4, lift: 0.7 };

export function centipedePortrait(c, ctx, S) {
  const P = PORTRAIT, pts = [];
  let x = 0, y = 0, a = P.head + Math.PI; // walking back from its head
  for (let i = 0; i < C.segments; i++) {
    pts.push({ x, y, d: Infinity, nx: 0, ny: 0, lift: i < C.neck ? P.lift * (1 - i / C.neck) ** 1.5 : 0 });
    a += P.bend * C.spacing * Math.sin((i / C.segments) * P.waves * TAU + 0.6);
    x += Math.cos(a) * C.spacing;
    y += Math.sin(a) * C.spacing;
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const F = frames(pts, P.head), u = S / (Math.max(x1 - x0, y1 - y0) + 2 * P.margin);
  ctx.save();
  ctx.translate(S / 2, S / 2);
  ctx.scale(u, u);
  ctx.translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
  const p = new CanvasPainter(ctx);
  paintBody(F, () => p, { time: 1.3, gait: 0.8, stride: 0, gape: 0.45, rear: 0.7 });
  ctx.restore();
  return c;
}
