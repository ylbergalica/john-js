// What the Ronin's cuts send on without it (abilities/ronin.js; looks: RONIN.slash).
//   FlyingSlash   a crescent of see-through white flying on ahead of a cut, stopped by walls.
//                 It hurts once, flying on through whoever it hit; parried, it breaks.
//   CleaveVolley  a Step's follow-through: slashes thrown on one after another from where it cut.
//   PathCut       Oni giri's cut through: the line it went along, hurting for a moment.
// Like projectiles they outlive the Ronin, and one parried hurts it (`onParry`) without
// stunning it: it's elsewhere. A FlyingSlash breaks too when the cut it came with is parried.
import { Graphics } from 'pixi.js';
import { Entity } from '../game/entity.js';
import { circleVsCapsule } from '../engine/physics.js';
import { clamp01 } from '../engine/math.js';
import { RONIN as R } from '../data/config.js';
import { clearGraphics } from '../render/fx.js';
import { renderTime } from './attackView.js';

// A crescent `bulge` deep at its middle, `half` either side of it across, `thick` through at its
// middle and tapering to points, its convex side facing `a`, its chord centred on (x, y):
// its outer rim and inner edge, `n` + 1 points each, out to `upTo` of the way across from its
// first point (for one being drawn, its head tapering to a point).
export function crescent(x, y, a, { half, bulge, thick }, n = R.slash.segments, upTo = 1) {
  const fx = Math.cos(a), fy = Math.sin(a), px = -fy, py = fx, outer = [], inner = [];
  const head = -1 + 2 * upTo;
  for (let i = 0; i <= n; i++) {
    const s = -1 + 2 * upTo * (i / n), lift = bulge * (1 - s * s);
    const th = thick * Math.max(0, 1 - s * s) ** 0.8 * (upTo < 1 ? Math.sqrt(clamp01((head - s) / HEAD)) : 1);
    const ox = x + fx * lift + px * s * half, oy = y + fy * lift + py * s * half;
    outer.push({ x: ox, y: oy });
    inner.push({ x: ox - fx * th, y: oy - fy * th });
  }
  return { outer, inner };
}

// How far back from its head (of 2 across) a crescent being drawn tapers.
const HEAD = 0.35;

// Its hurt area: capsules along its middle, as thick as it is there.
function crescentCapsules(c) {
  const caps = [], { outer, inner } = c;
  for (let i = 0; i < outer.length - 1; i++) {
    const a = { x: (outer[i].x + inner[i].x) / 2, y: (outer[i].y + inner[i].y) / 2 };
    const b = { x: (outer[i + 1].x + inner[i + 1].x) / 2, y: (outer[i + 1].y + inner[i + 1].y) / 2 };
    const r = (Math.hypot(outer[i].x - inner[i].x, outer[i].y - inner[i].y) + Math.hypot(outer[i + 1].x - inner[i + 1].x, outer[i + 1].y - inner[i + 1].y)) / 4;
    if (r > 0.02) caps.push({ type: 'capsule', ax: a.x, ay: a.y, bx: b.x, by: b.y, r });
  }
  return caps;
}

// Draws a crescent: one flat fill of see-through white.
function drawCrescent(g, c, alpha, look = R.slash) {
  const pts = [];
  for (const q of c.outer) pts.push(q.x, q.y);
  for (let i = c.inner.length - 1; i >= 0; i--) pts.push(c.inner[i].x, c.inner[i].y);
  if (pts.length < 6) return;
  g.poly(pts).fill({ color: look.color, alpha: look.alpha * alpha });
}

class CrescentAttack extends Entity {
  constructor(world) {
    super(world);
    this.gfx = new Graphics();
    world.layers.zones.addChild(this.gfx);
    this.shape = null; // as of the latest step
  }

  caps() { return this.shape ? crescentCapsules(this.shape) : []; }
  worldShape() { return { type: 'group', parts: this.caps() }; }
  overlapsCircle(x, y, r) { return this.caps().some((c) => circleVsCapsule(x, y, r, c)); }

  overlapsCapsule(cap) {
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      if (this.overlapsCircle(cap.ax + (cap.bx - cap.ax) * t, cap.ay + (cap.by - cap.ay) * t, cap.r)) return true;
    }
    return false;
  }

  // The point along it nearest the middle of `cap` (where a parry or a hit meets it: it must be
  // right, since a parry only takes what meets it from ahead).
  closestPoint(cap) {
    let best = null, d = Infinity;
    for (const c of this.caps()) {
      const abx = c.bx - c.ax, aby = c.by - c.ay, l2 = abx * abx + aby * aby;
      const t = l2 > 0 ? clamp01(((cap.cx - c.ax) * abx + (cap.cy - c.ay) * aby) / l2) : 0;
      const q = { x: c.ax + abx * t, y: c.ay + aby * t }, dd = (q.x - cap.cx) ** 2 + (q.y - cap.cy) ** 2;
      if (dd < d) { d = dd; best = q; }
    }
    return best ?? { x: cap.cx, y: cap.cy };
  }

  // The player in it: hit, unless they parry it. Its hit still parryable as it lands (`struck`:
  // a parry in the player's moment of grace takes it, see Player.hitBy).
  touch(damage) {
    const p = this.world.hittablePlayer;
    if (!p || !this.overlapsCircle(p.body.pos.x, p.body.pos.y, p.body.radius)) return false;
    if (p.tryParryIncoming(this) || !this.armed) return false;
    const b = p.body.pos, src = this.closestPoint({ cx: b.x, cy: b.y }), dx = src.x - b.x, dy = src.y - b.y, l = Math.hypot(dx, dy) || 1;
    p.hitBy(this, damage, { x: b.x + (dx / l) * p.body.radius, y: b.y + (dy / l) * p.body.radius }, src);
    this.struck = true;
    return true;
  }

  disarm() {
    this.armed = false;
    this.world.hostileAttacks.delete(this);
  }

  dispose() {
    this.world.hostileAttacks.delete(this);
    this.gfx.destroy();
  }
}

export class FlyingSlash extends CrescentAttack {
  // from: { x, y }, its chord's middle as it sets off, flying along `a`. opts: { speed, reach,
  // halfSpan, bulge, thick, damage, onParry, alpha (else RONIN.slash.alpha) }
  constructor(world, from, a, opts) {
    super(world);
    this.from = { ...from };
    this.a = a;
    this.opts = opts;
    this.dims = { half: opts.halfSpan, bulge: opts.bulge, thick: opts.thick };
    this.bornAt = world.time;
    this.armed = true;
    world.hostileAttacks.add(this);
    this.shape = this.shapeAt(world.time);
  }

  travelled(time) { return this.opts.speed * Math.max(0, time - this.bornAt); }

  shapeAt(time) {
    const d = this.travelled(time);
    return crescent(this.from.x + Math.cos(this.a) * d, this.from.y + Math.sin(this.a) * d, this.a, this.dims);
  }

  step() {
    const w = this.world, o = this.opts;
    this.shape = this.shapeAt(w.time);
    if (this.travelled(w.time) > o.reach) { this.destroy(); return; }
    // Its middle into a wall: it breaks there.
    const tip = this.shape.outer[this.shape.outer.length >> 1];
    if (w.physics.isWall(Math.floor(tip.x), Math.floor(tip.y))) this.shatter(tip);
  }

  afterPhysics() {
    if (this.armed && this.touch(this.opts.damage)) this.disarm();
  }

  shatter(at) {
    this.world.effects.burst(at.x, at.y, this.a + Math.PI, R.slash.shatter);
    this.destroy();
  }

  // Broken, with nothing more (the cut it came with parried).
  breakOff() {
    if (!this.armed && !this.struck || this.dead) return;
    const mid = this.shape.outer[this.shape.outer.length >> 1];
    this.world.sound('roninShatter', mid, { volume: 0.6 });
    this.shatter(mid);
  }

  // Broken where the parry met it.
  parry() {
    if (!this.armed && !this.struck) return false;
    this.struck = false;
    const mid = this.shape.outer[this.shape.outer.length >> 1];
    this.world.sound('roninShatter', mid);
    this.opts.onParry?.();
    this.shatter(mid);
    return true;
  }

  render(alpha) {
    const now = renderTime(this.world, alpha), S = R.slash, g = this.gfx, k = this.travelled(now) / this.opts.reach;
    clearGraphics(g);
    const fade = Math.min(clamp01((now - this.bornAt) / S.fadeIn), clamp01((1 - k) / S.fade));
    if (fade > 0) drawCrescent(g, this.shapeAt(now), fade, this.opts.alpha === undefined ? S : { ...S, alpha: this.opts.alpha });
  }
}

// A Step's follow-through: `count` slashes thrown on along `a` from where it cut (`origin`),
// `every` apart from `first` after, each from `from` ahead plus `ahead` more than the last,
// tilted `tiltDeg` one way then the other, `alpha` opaque. Called off (the Ronin gone) before they've all
// gone, the rest never come.
export class CleaveVolley extends Entity {
  // ability: whose (its `hurtByParry`), opts: RoninStep's `cleaves`, cutAt: when the cut was
  // (`first` counts from then)
  constructor(world, ability, origin, a, opts, cutAt = world.time) {
    super(world);
    this.ability = ability;
    this.origin = { ...origin };
    this.a = a;
    this.opts = opts;
    this.next = cutAt + opts.first;
    this.thrown = 0;
    this.side = Math.random() < 0.5 ? -1 : 1;
  }

  step() {
    const w = this.world, o = this.opts, e = this.ability.enemy;
    if (e.dead || e.dying || this.thrown >= o.count) { this.destroy(); return; }
    if (w.time < this.next) return;
    const i = this.thrown, d = o.from + i * o.ahead, c = Math.cos(this.a), s = Math.sin(this.a);
    const tilt = (i % 2 ? -1 : 1) * this.side * o.tiltDeg * (Math.PI / 180);
    const at = { x: this.origin.x + c * d, y: this.origin.y + s * d };
    w.add(new FlyingSlash(w, at, this.a + tilt, {
      speed: o.speed, reach: o.reach, halfSpan: o.halfSpan, bulge: o.bulge, thick: o.thick, alpha: o.alpha,
      damage: e.damage * o.damageMultiplier, onParry: () => this.ability.hurtByParry(o.damageMultiplier),
    }));
    w.sound('roninCleave', at, { pitch: e.type.sfxPitch * [1, 1.12, 1.26][i % 3] });
    this.thrown++;
    this.next += o.every;
  }
}

// Oni giri's cut through: the whole line it went along, as wide as its body, hurting at once
// for `burn`. Its look is the ability's own (OniView). Parried, it hurts the Ronin.
export class PathCut extends CrescentAttack {
  // from, to: the line; opts: { radius, burn, damage, onParry }
  constructor(world, from, to, opts) {
    super(world);
    this.cap = { type: 'capsule', ax: from.x, ay: from.y, bx: to.x, by: to.y, r: opts.radius };
    this.opts = opts;
    this.until = world.time + opts.burn;
    this.armed = true;
    world.hostileAttacks.add(this);
  }

  caps() { return [this.cap]; }

  step() { if (this.world.time >= this.until) this.destroy(); }

  afterPhysics() {
    if (this.armed && this.touch(this.opts.damage)) this.disarm();
  }

  parry() {
    if (!this.armed && !this.struck) return false;
    this.struck = false;
    this.disarm();
    this.opts.onParry?.();
    return true;
  }
}
