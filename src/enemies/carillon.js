// What the Carillon leaves ringing once it has struck (abilities/carillon.js; looks: CARILLON).
//   BellWave  a wave of sound running out across the floor from where it rang: a whole ring
//             with gaps to walk through (its Toll), or an arc thrown ahead (its Peal). It
//             hurts once, where it's drawn; parried, it breaks there.
//   EchoMark  a ring on the floor where the player stood, chiming `delay` after, hurting
//             within it as it chimes; parried, that chime is gone.
// Like projectiles they outlive the Carillon, and like a parried projectile, one parried
// hurts it (`onParry`) without stunning it: it's elsewhere. A wave's parry cue flashes on the
// Carillon as it comes out (its ability's, like a throw's); an echo flashes its own as it's
// about to chime, there on the floor. Both red (ATTACK_FX.cue.unstunned): a parry won't stun it.
import { Graphics } from 'pixi.js';
import { Entity } from '../game/entity.js';
import { circleVsCircle, circleVsCapsule } from '../engine/physics.js';
import { clamp01, deltaAngle, lerp, lerpColor, smoothStep01, TAU } from '../engine/math.js';
import { ATTACK_FX, CARILLON as C } from '../data/config.js';
import { clearGraphics } from '../render/fx.js';
import { CueFlash, renderTime } from './attackView.js';

// Floor marks are drawn this many times larger and scaled back down, so circles come out round.
const U = 32;
const easeOut = (t) => 1 - (1 - t) ** 2;
const SEGMENTS = 180; // a wave's ring, cut this finely to find its gaps

function floorGraphics(layer) {
  const g = new Graphics();
  g.blendMode = 'add';
  g.scale.set(1 / U);
  layer.addChild(g);
  return g;
}

// The point nearest (x, y) on the circle at `c` of radius `r`.
function onCircle(c, r, x, y) {
  const dx = x - c.x, dy = y - c.y, l = Math.hypot(dx, dy) || 1;
  return { x: c.x + (dx / l) * r, y: c.y + (dy / l) * r };
}

export class BellWave extends Entity {
  // origin: { x, y }, where it rang. opts: { gaps (their middles, radians), gapHalf, or arc:
  // { a, half } (only that much of the ring, round `a`); breakHalf (radians), from, reach,
  // speed, band, damage, onParry }
  constructor(world, origin, opts) {
    super(world);
    this.origin = origin;
    this.opts = opts;
    this.gaps = (opts.gaps ?? []).map((a) => ({ a, half: opts.gapHalf }));
    if (opts.arc) this.gaps.push({ a: opts.arc.a + Math.PI, half: Math.PI - opts.arc.half });
    this.bornAt = world.time;
    this.live = true; // can hurt: until it hits the player
    this.gfx = floorGraphics(world.layers.zones);
    world.hostileAttacks.add(this);
  }

  radiusAt(time) { return this.opts.from + this.opts.speed * Math.max(0, time - this.bornAt); }
  get r() { return this.radiusAt(this.world.time); }

  inGap(angle) { return this.gaps.some((g) => Math.abs(deltaAngle(g.a, angle)) < g.half); }

  step() {
    const o = this.opts;
    if (this.r - o.band / 2 > o.reach) this.destroy();
  }

  disarm() {
    this.live = false;
    this.world.hostileAttacks.delete(this);
  }

  // Where it can hurt: its band, out of its gaps (where the player's middle is).
  worldShape() {
    const r = this.r, h = this.opts.band / 2;
    return { type: 'circle', x: this.origin.x, y: this.origin.y, r: r + h, inner: Math.max(0, r - h) };
  }

  overlapsCircle(x, y, rad) {
    const dx = x - this.origin.x, dy = y - this.origin.y, d = Math.hypot(dx, dy);
    return Math.abs(d - this.r) <= this.opts.band / 2 + rad && !this.inGap(Math.atan2(dy, dx));
  }

  overlapsCapsule(cap) {
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      if (this.overlapsCircle(cap.ax + (cap.bx - cap.ax) * t, cap.ay + (cap.by - cap.ay) * t, cap.r)) return true;
    }
    return false;
  }

  closestPoint(cap) { return onCircle(this.origin, this.r, cap.cx, cap.cy); }

  // Broken where the parry met it: a gap there now, the player standing in it.
  parry() {
    if (!this.live) return false;
    const p = this.world.livePlayer, o = this.opts;
    if (p) {
      const a = Math.atan2(p.body.pos.y - this.origin.y, p.body.pos.x - this.origin.x), q = onCircle(this.origin, this.r, p.body.pos.x, p.body.pos.y);
      this.gaps.push({ a, half: o.breakHalf });
      this.world.effects.burst(q.x, q.y, a + Math.PI, C.shatter);
      this.world.sound('carillonShatter', q);
    }
    o.onParry?.();
    return true;
  }

  afterPhysics() {
    const p = this.world.hittablePlayer;
    if (!this.live || !p || !this.overlapsCircle(p.body.pos.x, p.body.pos.y, p.body.radius)) return;
    if (p.tryParryIncoming(this) || !this.live) return;
    const b = p.body.pos, src = onCircle(this.origin, this.r, b.x, b.y), dx = this.origin.x - b.x, dy = this.origin.y - b.y, l = Math.hypot(dx, dy) || 1;
    p.hitBy(this, this.opts.damage, { x: b.x + (dx / l) * p.body.radius, y: b.y + (dy / l) * p.body.radius }, l > 0.01 ? this.origin : src);
    this.disarm();
  }

  render(alpha) {
    const now = renderTime(this.world, alpha), o = this.opts, W = C.wave, g = this.gfx, r = this.radiusAt(now);
    clearGraphics(g);
    const k = clamp01((r - o.from) / (o.reach - o.from)), fade = Math.min(clamp01((now - this.bornAt) / 0.06), clamp01((1 - k) / W.fade));
    if (fade > 0) {
      g.position.set(this.origin.x, this.origin.y);
      for (const [a0, a1] of this.arcs()) {
        const arc = () => g.moveTo(Math.cos(a0) * r * U, Math.sin(a0) * r * U).arc(0, 0, r * U, a0, a1);
        arc().stroke({ width: o.band * W.halo * U, color: W.color, alpha: W.haloAlpha * fade });
        arc().stroke({ width: o.band * U, color: W.color, alpha: W.alpha * fade });
        arc().stroke({ width: W.coreWidth * U, color: W.core, alpha: fade });
      }
    }
  }

  // Its whole stretches between its gaps: [from, to] angles, or the whole ring.
  arcs() {
    const step = TAU / SEGMENTS, gap = (i) => this.inGap((i + 0.5) * step);
    let first = -1;
    for (let i = 0; i < SEGMENTS && first < 0; i++) if (gap(i)) first = i;
    if (first < 0) return [[0, TAU]];
    const out = [];
    let start = null;
    for (let j = 1; j <= SEGMENTS; j++) {
      const i = (first + j) % SEGMENTS, open = !gap(i);
      if (open && start === null) start = first + j;
      if (!open && start !== null) { out.push([start * step, (first + j) * step]); start = null; }
    }
    return out;
  }

  dispose() {
    this.world.hostileAttacks.delete(this);
    this.gfx.destroy();
  }
}

export class EchoMark extends Entity {
  // at: { x, y }. opts: { radius, delay, burnTime, damage, pitch, onParry }
  constructor(world, at, opts) {
    super(world);
    this.at = { x: at.x, y: at.y };
    this.opts = opts;
    this.placedAt = world.time;
    this.chimeAt = world.time + opts.delay;
    this.endsAt = this.chimeAt + opts.burnTime;
    this.cueAt = this.chimeAt - ATTACK_FX.cue.lead;
    this.chimed = false;
    this.armed = false; // can hurt: from its chime until it hits, is parried or ends
    this.parried = false;
    this.gfx = floorGraphics(world.layers.zones);
    this.cue = new CueFlash(world);
  }

  step() {
    const t = this.world.time;
    if (!this.chimed && t >= this.chimeAt) this.chime();
    if (this.armed && t >= this.endsAt) this.disarm();
    if (t >= this.chimeAt + Math.max(this.opts.burnTime, C.echo.burstTime)) this.destroy();
  }

  chime() {
    this.chimed = true;
    if (this.parried) return;
    this.armed = true;
    this.world.hostileAttacks.add(this);
    this.world.sound('carillonChime', this.at, { pitch: this.opts.pitch });
    this.world.effects.burst(this.at.x, this.at.y, 0, C.echo.sparks);
  }

  disarm() {
    this.armed = false;
    this.world.hostileAttacks.delete(this);
  }

  worldShape() { return { type: 'circle', x: this.at.x, y: this.at.y, r: this.opts.radius }; }
  overlapsCircle(x, y, r) { return circleVsCircle(x, y, r, this.at.x, this.at.y, this.opts.radius); }
  overlapsCapsule(cap) { return circleVsCapsule(this.at.x, this.at.y, this.opts.radius, cap); }

  closestPoint(cap) {
    const { x, y } = this.at, dx = cap.cx - x, dy = cap.cy - y, l = Math.hypot(dx, dy) || 1, reach = Math.min(this.opts.radius, l);
    return { x: x + (dx / l) * reach, y: y + (dy / l) * reach };
  }

  // Also just after it has struck (a late parry, see Player.hitBy).
  parry() {
    if (!this.chimed || this.parried) return false;
    this.parried = true;
    this.disarm();
    this.opts.onParry?.();
    return true;
  }

  afterPhysics() {
    const p = this.world.hittablePlayer;
    if (!this.armed || !p || !this.overlapsCircle(p.body.pos.x, p.body.pos.y, p.body.radius)) return;
    if (p.tryParryIncoming(this) || !this.armed) return;
    const { x, y } = this.at, b = p.body.pos, dx = x - b.x, dy = y - b.y, l = Math.hypot(dx, dy) || 1;
    p.hitBy(this, this.opts.damage, { x: b.x + (dx / l) * p.body.radius, y: b.y + (dy / l) * p.body.radius }, { x, y });
    this.disarm();
  }

  // Before its chime: its ring, and a fill swelling to meet it, pulsing faster as it nears.
  // Then the chime: a flash filling it, its ring bursting outward and fading.
  render(alpha) {
    const now = renderTime(this.world, alpha), E = C.echo, g = this.gfx, R = this.opts.radius * U, line = E.line * U;
    clearGraphics(g);
    g.position.set(this.at.x, this.at.y);
    const elapsed = now - this.placedAt, wait = this.chimeAt - this.placedAt;
    if (now < this.chimeAt) {
      const t = clamp01(elapsed / wait), [r0, r1] = E.pulse;
      const pulse = 0.5 + 0.5 * Math.sin(TAU * (r0 * elapsed + ((r1 - r0) * elapsed * elapsed) / (2 * wait)));
      const a = smoothStep01(clamp01(elapsed / E.fadeIn)) * lerp(0.6, 1, pulse);
      if (t > 0.02) g.circle(0, 0, R * t).fill({ color: E.color, alpha: E.fillAlpha * a });
      g.circle(0, 0, R).stroke({ width: line * 3, color: E.color, alpha: E.ringAlpha * 0.3 * a });
      g.circle(0, 0, R).stroke({ width: line, color: lerpColor(E.color, E.bright, t), alpha: E.ringAlpha * a });
    } else if (!this.parried) {
      const since = now - this.chimeAt, k = clamp01(since / E.burstTime), flash = clamp01(1 - since / Math.max(1e-3, this.opts.burnTime));
      if (flash > 0) g.circle(0, 0, R).fill({ color: E.bright, alpha: 0.45 * flash });
      g.circle(0, 0, R * lerp(1, E.burst, easeOut(k))).stroke({ width: line * (1 + 2 * (1 - k)), color: E.bright, alpha: 1 - k });
    }
    this.cue.render(this.parried ? null : this.at, (now - this.cueAt) / ATTACK_FX.cue.time, C.cueScale, ATTACK_FX.cue.unstunned);
  }

  dispose() {
    this.world.hostileAttacks.delete(this);
    this.gfx.destroy();
    this.cue.destroy();
  }
}
