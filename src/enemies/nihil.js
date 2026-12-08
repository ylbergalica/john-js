// What the Nihil casts (abilities/nihil.js; looks: NIHIL). Like projectiles they outlive it.
//   Maelstrom   a whirlpool on the floor where the player stood: forming harmless, then live,
//               widening from `radius[0]` to `radius[1]` over `liveTime`, hurting everything
//               within its rim (the player's invincibility spacing the hits); it can't be
//               parried. Spent, it sinks into itself, harmless.
//   VoidOrrery  its void stars: flying out to their places on a circle round the player,
//               orbiting them (the circle following them), each bursting in turn at them.
//               Before one bursts it swells and the cone it'll burst along shows on the floor,
//               its parry cue (red) flashing on it.
//   StarBurst   one star's burst: mist and dust flung along a cone, its front running out from
//               the star, hurting once. Parried, it breaks there and hurts the Nihil without
//               stunning it.
import { Graphics, Sprite } from 'pixi.js';
import { Entity } from '../game/entity.js';
import { circleVsCircle, circleVsCapsule } from '../engine/physics.js';
import { clamp01, deltaAngle, lerp, randRange, smoothStep01, TAU } from '../engine/math.js';
import { ATTACK_FX, NIHIL as N } from '../data/config.js';
import { tex } from '../render/assets.js';
import { clearGraphics, Plume } from '../render/fx.js';
import { CueFlash, renderTime } from './attackView.js';
import { drawVortex, U } from './nihilRig.js';

const easeOut = (t) => 1 - (1 - t) ** 2;
const easeInOut = (t) => t * t * (3 - 2 * t);

function graphics(layer, blend = 'normal') {
  const g = new Graphics();
  g.blendMode = blend;
  g.scale.set(1 / U);
  layer.addChild(g);
  return g;
}

function sprite(layer, texture, tint, blend = 'add') {
  const s = new Sprite(texture);
  s.anchor.set(0.5);
  s.blendMode = blend;
  s.tint = tint;
  layer.addChild(s);
  return s;
}

// ── the maelstrom ──────────────────────────────────────────────────
export class Maelstrom extends Entity {
  // at: { x, y }. opts: { formTime, liveTime, fadeTime, radius: [from, to], damage }
  constructor(world, at, opts) {
    super(world);
    this.at = { x: at.x, y: at.y };
    this.opts = opts;
    this.bornAt = world.time;
    this.liveAt = this.bornAt + opts.formTime;
    this.endsAt = this.liveAt + opts.liveTime;
    this.seed = Math.floor(Math.random() * 1e6);
    this.ignited = false;
    this.halo = sprite(world.layers.telegraphs, tex.mist, N.rift.glow.color);
    this.floor = graphics(world.layers.telegraphs); // the dark it turns over
    this.glow = graphics(world.layers.telegraphs, 'add');
    this.ink = graphics(world.layers.telegraphs);
    this.rim = graphics(world.layers.zones, 'add');
  }

  get live() { return this.world.time >= this.liveAt && this.world.time < this.endsAt; }

  // How far out its rim is at `time`: where it forms, then widening as it burns, then sinking in.
  radiusAt(time) {
    const o = this.opts, [r0, r1] = o.radius;
    if (time < this.liveAt) return r0;
    if (time < this.endsAt) return lerp(r0, r1, easeOut(clamp01((time - this.liveAt) / o.liveTime)));
    return r1 * lerp(1, 0.55, easeOut(clamp01((time - this.endsAt) / o.fadeTime)));
  }

  step() {
    const w = this.world, t = w.time;
    if (!this.ignited && t >= this.liveAt) {
      this.ignited = true;
      w.sound('nihilMaelstrom', this.at);
      w.effects.burst(this.at.x, this.at.y, 0, N.maelstrom.ignite);
    }
    if (t >= this.endsAt + this.opts.fadeTime) { this.destroy(); return; }
    if (!this.live) return;
    const p = w.hittablePlayer;
    if (!p || !this.overlapsCircle(p.body.pos.x, p.body.pos.y, p.body.radius)) return;
    p.hitBy(this, this.opts.damage, { ...p.body.pos }, { ...this.at });
  }

  // As an attack, for the player's parry: it can't be.
  worldShape() { return { type: 'circle', x: this.at.x, y: this.at.y, r: this.radiusAt(this.world.time) }; }
  hazardShape() { return this.live ? this.worldShape() : null; }
  overlapsCircle(x, y, r) { return circleVsCircle(x, y, r, this.at.x, this.at.y, this.radiusAt(this.world.time)); }
  overlapsCapsule(cap) { return circleVsCapsule(this.at.x, this.at.y, this.radiusAt(this.world.time), cap); }
  closestPoint(cap) { return { x: cap.cx, y: cap.cy }; }
  parry() { return false; }

  // Forming: its arms gathering in, faint, a thin rim where it'll be. Live: bright, its rim
  // burning where it hurts, a dark well inside, flashing as it ignites. Spent: dim, sinking in.
  render(alpha) {
    const now = renderTime(this.world, alpha), M = N.maelstrom, o = this.opts, R = this.radiusAt(now), { x, y } = this.at;
    for (const g of [this.floor, this.glow, this.ink, this.rim]) clearGraphics(g);
    const forming = now < this.liveAt, spent = now >= this.endsAt;
    const form = clamp01((now - this.bornAt) / o.formTime), gone = clamp01((now - this.endsAt) / o.fadeTime);
    const lit = forming ? M.formAlpha * form : 1 - gone, flash = forming ? 0 : Math.max(0, 1 - (now - this.liveAt) / 0.18);
    const turn = M.spin * (now - this.bornAt) * (forming ? lerp(2.2, 1, form) : 1);
    this.floor.circle(x * U, y * U, R * U).fill({ color: M.fill, alpha: M.fillAlpha * lit });
    drawVortex(this.glow, this.ink, x, y, R, { form: forming ? form : 1, collapse: spent ? gone : 0, turn, V: M, alpha: forming ? 0.55 : 1, seed: this.seed });
    // Its rim: thin and faint forming, burning live, gone once spent.
    if (!spent) {
      const w = (forming ? 0.5 : 1) * M.rimWidth * U, a = forming ? M.formAlpha * form : 1;
      this.rim.circle(x * U, y * U, R * U).stroke({ width: w * 4, color: M.rim, alpha: M.rimGlow * a });
      this.rim.circle(x * U, y * U, R * U).stroke({ width: w, color: forming ? M.rim : M.rimLive, alpha: a });
      if (flash > 0) this.rim.circle(x * U, y * U, R * U).fill({ color: 0xd9b8ff, alpha: 0.35 * flash });
    }
    this.halo.position.set(x, y);
    this.halo.width = this.halo.height = R * 3;
    this.halo.alpha = 0.5 * lit;
  }

  dispose() {
    for (const g of [this.floor, this.glow, this.ink, this.rim, this.halo]) g.destroy();
  }
}

// ── its void stars ─────────────────────────────────────────────────
export class VoidOrrery extends Entity {
  // from: [{ x, y }] (one per star, where each comes from). opts: { radius, travelTime,
  // orbitSpeed, follow, first, every, tellTime, lockTime, burst: { length, halfDeg, runTime,
  // burnTime, damage }, onParry }
  constructor(world, from, opts) {
    super(world);
    this.opts = opts;
    this.bornAt = world.time;
    this.arriveAt = world.time + opts.travelTime;
    const p = world.quarry?.body.pos ?? from[0];
    this.center = { x: p.x, y: p.y };
    this.turn = Math.random() * TAU;
    this.dir = Math.random() < 0.5 ? -1 : 1;
    const order = from.map((_, i) => i).sort(() => Math.random() - 0.5), firstAt = this.arriveAt + opts.first;
    this.stars = from.map((q, i) => ({
      from: { ...q }, slot: (TAU * i) / from.length, bend: (i % 2 ? 1 : -1) * randRange(1.2, 2.2),
      burstAt: firstAt + order[i] * opts.every, aim: 0, pos: { ...q }, burst: false,
      halo: sprite(world.layers.projectiles, tex.mist, N.star.halo.color),
      core: sprite(world.layers.projectiles, tex.orb, N.star.core, 'normal'),
      ring: sprite(world.layers.projectiles, tex.ring, N.star.rim),
      glint: sprite(world.layers.projectiles, tex.glint, N.star.glint),
      cue: new CueFlash(world),
    }));
    for (const s of this.stars) s.aim = this.aimFrom(s.pos);
    const B = N.star.burst;
    this.mist = new Plume(world.layers.fx, tex.mist, { blendMode: 'normal', drag: B.drag }); // its bursts' nebulae
    this.glowMist = new Plume(world.layers.fx, tex.mist, { blendMode: 'add', drag: B.drag });
    this.lastBurst = Math.max(...this.stars.map((s) => s.burstAt));
    this.doneAt = this.lastBurst + opts.burst.runTime + Math.max(B.nebula.life[1], B.puff.life[1]) + 0.2;
  }

  aimFrom(q) {
    const p = this.world.quarry?.body.pos ?? this.center;
    return Math.atan2(p.y - q.y, p.x - q.x);
  }

  // Where star `s` is at `time`: flying out along a bend to its place, then on the circle.
  placeOf(s, time) {
    const o = this.opts, a = s.slot + this.turn, slot = { x: this.center.x + Math.cos(a) * o.radius, y: this.center.y + Math.sin(a) * o.radius };
    if (time >= this.arriveAt) return slot;
    const k = easeInOut(clamp01((time - this.bornAt) / o.travelTime)), dx = slot.x - s.from.x, dy = slot.y - s.from.y;
    const mx = (s.from.x + slot.x) / 2 - dy * 0.25 * s.bend, my = (s.from.y + slot.y) / 2 + dx * 0.25 * s.bend, v = 1 - k;
    return { x: v * v * s.from.x + 2 * k * v * mx + k * k * slot.x, y: v * v * s.from.y + 2 * k * v * my + k * k * slot.y };
  }

  step(dt) {
    const w = this.world, t = w.time, o = this.opts, p = w.quarry;
    if (p) {
      const k = 1 - Math.exp(-dt / o.follow);
      this.center.x += (p.body.pos.x - this.center.x) * k;
      this.center.y += (p.body.pos.y - this.center.y) * k;
    }
    if (t >= this.arriveAt) this.turn += this.dir * o.orbitSpeed * dt;
    for (const s of this.stars) {
      if (s.burst) continue;
      s.pos = this.placeOf(s, t);
      if (t < s.burstAt - o.lockTime) s.aim = this.aimFrom(s.pos);
      if (t >= s.burstAt) this.burst(s);
    }
    if (t >= this.doneAt) this.destroy();
  }

  burst(s) {
    const w = this.world, o = this.opts, B = N.star.burst, { x, y } = s.pos, a = s.aim;
    s.burst = true;
    for (const key of ['halo', 'core', 'ring', 'glint']) s[key].visible = false;
    w.add(new StarBurst(w, s.pos, a, { ...o.burst, onParry: o.onParry, mist: this.mist, glow: this.glowMist }));
    const P = B.puff; // a puff of it all round where the star was
    for (let i = 0; i < P.count; i++) {
      const d = Math.random() * TAU, sp = randRange(...P.speed), o2 = { x, y, vx: Math.cos(d) * sp, vy: Math.sin(d) * sp, size: randRange(...P.size), life: randRange(...P.life), grow: 1.6 };
      if (i % 2) this.glowMist.spawn({ ...o2, color: N.star.rim, fade: B.nebula.fade, alpha: B.nebula.glowAlpha });
      else this.mist.spawn({ ...o2, color: B.nebula.dark, fade: B.nebula.fade, alpha: B.nebula.alpha });
    }
    w.effects.burst(x, y, a, B.dust);
    const { flash: F, ring: R, shake: K } = B.pop; // a bright pop and a ring racing out, a jolt
    w.deathFx.flare(tex.mist, x, y, 0, { time: F.time, w0: F.from, h0: F.from, w1: F.to, h1: F.to, alpha: F.alpha, color0: 0xffffff, color1: F.color, fade: 1.5 });
    w.deathFx.flare(tex.ring, x, y, 0, { time: R.time, w0: R.from, h0: R.from, w1: R.to, h1: R.to, alpha: R.alpha, color0: 0xffffff, color1: R.color, fade: 1.4 });
    w.camera.shake(K.duration, K.strength, K.frequency);
    w.sound('nihilStarBurst', s.pos);
  }

  render(alpha, dt) {
    const now = renderTime(this.world, alpha), o = this.opts, S = N.star;
    for (const s of this.stars) {
      if (s.burst) { s.cue.render(null, 0, 1); continue; }
      const q = this.placeOf(s, now), tell = clamp01((now - (s.burstAt - o.tellTime)) / o.tellTime);
      const flick = tell > 0 ? 0.5 + 0.5 * Math.sin(now * lerp(14, 40, tell)) : 0;
      const size = S.size * (1 + S.swell * smoothStep01(tell) + 0.15 * flick * tell);
      const spin = now * S.spin * (1 + 3 * tell);
      s.halo.position.set(q.x, q.y);
      s.halo.width = s.halo.height = size * S.halo.size;
      s.halo.alpha = S.halo.alpha * (1 + 0.6 * tell);
      s.core.position.set(q.x, q.y);
      s.core.width = s.core.height = size * 2; // the orb texture is drawn with a halo's pad (ORB_PAD)
      s.ring.position.set(q.x, q.y);
      s.ring.width = s.ring.height = size * 1.25;
      s.ring.alpha = 0.7 + 0.3 * flick;
      s.glint.position.set(q.x, q.y);
      s.glint.rotation = spin;
      s.glint.width = size * S.glintSize.w;
      s.glint.height = size * S.glintSize.h;
      s.glint.alpha = S.glintSize.alpha;
      s.cue.render(q, (now - (s.burstAt - ATTACK_FX.cue.lead)) / ATTACK_FX.cue.time, 1.2, ATTACK_FX.cue.unstunned);
    }
    this.mist.update(dt ?? 0);
    this.glowMist.update(dt ?? 0);
  }

  dispose() {
    for (const s of this.stars) {
      for (const key of ['halo', 'core', 'ring', 'glint']) s[key].destroy();
      s.cue.destroy();
    }
    this.mist.destroy();
    this.glowMist.destroy();
  }
}

export class StarBurst extends Entity {
  // at: { x, y }, a: its heading. opts: { length, halfDeg, runTime, burnTime, damage, onParry,
  // mist, glow (the Plumes its nebula billows into) }
  constructor(world, at, a, opts) {
    super(world);
    this.at = { x: at.x, y: at.y };
    this.a = a;
    this.opts = opts;
    this.bornAt = world.time;
    this.cos = Math.cos((opts.halfDeg * Math.PI) / 180);
    this.live = true;
    this.half = (opts.halfDeg * Math.PI) / 180;
    this.reached = 0; // how far its nebula has billowed
    // Its front, burning: soft light along an arc, a glow behind it and a bright line in it.
    const H = N.star.burst.head;
    this.head = [...Array(H.puffs)].flatMap(() => [sprite(world.layers.fx, tex.mist, H.glowColor), sprite(world.layers.fx, tex.mist, H.color)]);
    this.debt = 0;
    world.hostileAttacks.add(this);
  }

  // How far its front has run at `time`.
  reachAt(time) { return this.opts.length * easeOut(clamp01((time - this.bornAt) / this.opts.runTime)); }

  step(dt) {
    const o = this.opts, t = this.world.time;
    if (this.live) this.billow(dt);
    if (this.live && t >= this.bornAt + o.runTime + o.burnTime) this.disarm();
    if (t >= this.bornAt + o.runTime + N.star.burst.linger) this.destroy(); // kept a little for a late parry
  }

  // Its nebula, filling its cone as far as its front has run: dark mist and glowing, bigger the
  // wider the cone is there, flung on out and scattering like smoke off a blast.
  billow(dt) {
    const B = N.star.burst.nebula, reach = this.reachAt(this.world.time), from = this.reached;
    if (reach <= from + 1e-3) return;
    this.debt += B.perUnit * (reach - from);
    this.reached = reach;
    for (; this.debt >= 1; this.debt--) {
      const r = lerp(from, reach, Math.random()) * B.from, d = this.a + randRange(-1, 1) * this.half * B.within, sp = randRange(...B.drift) * (0.4 + r / this.opts.length);
      const fly = d + randRange(-1, 1) * B.scatter, c = Math.cos(d), s = Math.sin(d); // flung out from where it formed, scattering
      const wide = 2 * r * Math.tan(this.half), o = { x: this.at.x + c * r, y: this.at.y + s * r, vx: Math.cos(fly) * sp, vy: Math.sin(fly) * sp, size: randRange(...B.size) + wide * B.widen, life: randRange(...B.life), grow: B.grow };
      if (Math.random() < B.coreShare) this.opts.glow.spawn({ ...o, x: this.at.x + Math.cos(this.a) * r, y: this.at.y + Math.sin(this.a) * r, size: o.size * B.coreSize, color: B.core, fade: B.colors[0], alpha: B.coreAlpha }); // its bright heart down the middle
      for (let f = B.front.share; f > 0; f--) { // the glow thickening into its head
        if (Math.random() >= f) continue;
        const rf = lerp(B.front.from, 1, Math.random()) * reach, df = this.a + randRange(-1, 1) * this.half * B.within, cf = Math.cos(df), sf = Math.sin(df);
        this.opts.glow.spawn({ ...o, x: this.at.x + cf * rf, y: this.at.y + sf * rf, vx: cf * sp, vy: sf * sp, size: o.size * B.front.size, color: B.colors[Math.floor(Math.random() * B.colors.length)], fade: B.fade, alpha: B.front.alpha });
      }
      if (Math.random() < B.glowShare) this.opts.glow.spawn({ ...o, color: B.colors[Math.floor(Math.random() * B.colors.length)], fade: B.fade, alpha: B.glowAlpha });
      else this.opts.mist.spawn({ ...o, color: B.dark, fade: B.fade, alpha: B.alpha });
    }
  }

  disarm() {
    this.live = false;
    this.world.hostileAttacks.delete(this);
  }

  worldShape() {
    return { type: 'circle', x: this.at.x, y: this.at.y, r: Math.max(0.05, this.reachAt(this.world.time)), fx: Math.cos(this.a), fy: Math.sin(this.a), minCos: this.cos };
  }

  // Within its cone (its middle seen from the star) and its front.
  overlapsCircle(x, y, r) {
    const dx = x - this.at.x, dy = y - this.at.y, l = Math.hypot(dx, dy);
    if (l > this.reachAt(this.world.time) + r) return false;
    return l < 1e-6 || (dx * Math.cos(this.a) + dy * Math.sin(this.a)) / l >= this.cos;
  }

  overlapsCapsule(cap) {
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      if (this.overlapsCircle(cap.ax + (cap.bx - cap.ax) * t, cap.ay + (cap.by - cap.ay) * t, cap.r)) return true;
    }
    return false;
  }

  closestPoint(cap) {
    const dx = cap.cx - this.at.x, dy = cap.cy - this.at.y, l = Math.hypot(dx, dy) || 1, reach = Math.min(l, this.reachAt(this.world.time));
    return { x: this.at.x + (dx / l) * reach, y: this.at.y + (dy / l) * reach };
  }

  // Also just after it has struck (a late parry, see Player.hitBy).
  parry() {
    if (this.parried) return false;
    this.parried = true;
    this.disarm();
    const q = this.closestPoint({ cx: this.world.livePlayer?.body.pos.x ?? this.at.x, cy: this.world.livePlayer?.body.pos.y ?? this.at.y });
    this.world.effects.burst(q.x, q.y, this.a + Math.PI, N.star.shatter);
    this.world.sound('nihilShatter', q);
    this.opts.onParry?.();
    return true;
  }

  afterPhysics() {
    const p = this.world.hittablePlayer;
    if (!this.live || !p || !this.overlapsCircle(p.body.pos.x, p.body.pos.y, p.body.radius)) return;
    if (p.tryParryIncoming(this) || !this.live) return;
    const b = p.body.pos, dx = this.at.x - b.x, dy = this.at.y - b.y, l = Math.hypot(dx, dy) || 1;
    p.hitBy(this, this.opts.damage, { x: b.x + (dx / l) * p.body.radius, y: b.y + (dy / l) * p.body.radius }, { ...this.at });
    this.disarm();
  }

  // Its head: soft light in a crescent across the front of its cone, racing out with it, then
  // running a little on as it fades; dimmer once parried.
  render(alpha) {
    const now = renderTime(this.world, alpha), H = N.star.burst.head, o = this.opts;
    const after = now - this.bornAt - o.runTime, fade = 1 - clamp01(after / H.fade);
    const R = this.reachAt(now) - H.inset + H.run * easeOut(clamp01(after / H.fade)), k = fade * (this.parried ? 0.35 : 1) * clamp01(R / (o.length * 0.3));
    const half = this.half * H.span, step = (2 * half * R) / H.puffs; // its arc, and how far apart its puffs are along it
    for (let i = 0; i < H.puffs; i++) {
      const u = (i + 0.5) / H.puffs, t = -half + 2 * half * u, taper = Math.sin(Math.PI * u) ** 0.7, x = this.at.x + Math.cos(this.a + t) * R, y = this.at.y + Math.sin(this.a + t) * R;
      [[this.head[2 * i], H.glow, H.glowAlpha], [this.head[2 * i + 1], H.width, H.alpha]].forEach(([p, deep, a]) => {
        p.visible = k > 0.01;
        p.position.set(x, y);
        p.rotation = this.a + t + Math.PI / 2; // along the arc
        p.width = step * H.overlap * (0.6 + 0.4 * taper);
        p.height = deep * taper;
        p.alpha = a * k * taper;
      });
    }
  }

  dispose() {
    this.world.hostileAttacks.delete(this);
    for (const p of this.head) p.destroy();
  }
}
