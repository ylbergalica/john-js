// The Nihil's abilities (its rig, nihilRig.js, shows each, its hands posed by handPose; what it
// casts, ../nihil.js). What it casts outlives it. A black fire or a star's burst parried hurts
// it without stunning it (red cues); its great hand parried stuns it (amber). Its maelstrom
// can't be parried.
import { clamp, clamp01, deltaAngle, dist, fromAngle, randRange, randSign, TAU } from '../../engine/math.js';
import { ATTACK_FX, NIHIL as N } from '../../data/config.js';
import { DamageCause } from '../../game/damage.js';
import { Projectile } from '../projectile.js';
import { Maelstrom, VoidOrrery } from '../nihil.js';
import { handShape } from '../nihilBody.js';
import { graspPose, graspReady, RiftView } from '../nihilRig.js';
import { Ability, DEG, HitboxAbility } from './ability.js';

const easeOut = (t) => 1 - (1 - t) ** 2;
const easeIn = (t) => t * t;

// A point in the enemy's frame → the world, by its body as simulated (at its size, N.scale).
function inWorld(enemy, q) {
  const b = enemy.body, c = Math.cos(b.rotation), s = Math.sin(b.rotation), x = q.x * N.scale, y = q.y * N.scale;
  return { x: b.pos.x + c * x - s * y, y: b.pos.y + s * x + c * y };
}

// Something it cast parried: it's hurt (`multiplier` of its damage, as a parry's), not stunned.
function hurtByParry(ability, multiplier = ability.data.damageMultiplier) {
  const e = ability.enemy, w = ability.world;
  if (e.dead || e.dying) return;
  const base = multiplier * e.damage;
  e.takeDamage((base + (w.livePlayer?.parryBonusDamage(base) ?? 0)) * w.adrenaline.damageMultiplier, null, null, DamageCause.Parry);
}

// Winds up, casts (`cast`), stays at it for `activeTime`, recovers. Its hands show it.
class NihilCast extends Ability {
  constructor(enemy, data) {
    super(enemy, data);
    this.kind = 'projectile';
    this.side = 1; // the hand it casts with
  }

  // What it casts cues itself, unless it says otherwise.
  get armDelay() { return Infinity; }
  get activeTime() { return 0; }

  execute() {
    const e = this.enemy;
    e.isActing = true;
    e.body.stop();
    this.side = randSign();
    this.setPhase('windup', this.data.windUpTime);
    if (this.data.windupSound) this.sound(this.data.windupSound);
  }

  advance() {
    const e = this.enemy;
    switch (this.phase) {
      case 'windup':
        this.notifyAttackStarted();
        this.strikeAt = this.world.time;
        if (this.player) this.cast();
        this.setPhase('active', this.activeTime);
        break;
      case 'active':
        this.setPhase('recovery', this.data.recoveryTime);
        break;
      case 'recovery':
        e.isActing = false;
        this.phase = 'ready';
        break;
      case 'stunned':
        e.stunned = false;
        e.isActing = false;
        this.phase = 'ready';
        break;
    }
  }

  cast() {}

  // 0 → 1 through its wind-up, at render time `now`.
  windup(now) { return clamp01((now - this.phaseStartedAt) / Math.max(1e-3, this.data.windUpTime)); }

  // 1 → 0 through its recovery.
  easing(now) { return 1 - clamp01((now - this.phaseStartedAt) / Math.max(1e-3, this.phaseEndsAt - this.phaseStartedAt)); }

  // Turns toward the player at up to `rate` rad/s.
  turnToPlayer(dt, rate) {
    const b = this.enemy.body, p = this.player;
    if (!p) return;
    const to = Math.atan2(p.body.pos.y - b.pos.y, p.body.pos.x - b.pos.x), max = rate * dt;
    b.rotation += clamp(deltaAngle(b.rotation, to), -max, max);
  }

  // The middle of the palm of a hand posed `pose` in its frame.
  palmOf(pose) {
    const { x, y } = handShape(pose).palm;
    return { x, y };
  }
}

// ── Rift ───────────────────────────────────────────────────────────
// A whirlpool opens under it and another where it'll come out, by the player (behind them if it
// can), dim; it sinks into the one, spinning, and comes out of the other, both deforming as it
// does, the one caving in as it goes and the other bursting open as it comes out. Rare: once it
// has gone, not again for `every` [min, max] s (nor before `first` [min, max] into the fight).
// Its AI does it then, landing close and sometimes going straight into its great hand
// (`follow`); and once the player has been far off (`far.range`) or out of its sight
// (`far.unseen`) for `far.after`, it goes to them on its own, as soon as it can go again.
export class NihilRiftAbility extends Ability {
  constructor(enemy, data) {
    super(enemy, data);
    this.kind = 'body';
    this.view = new RiftView(this);
    this.rift = null; // { from, to, startAt, sinkAt, goneAt, riseAt, endAt, seed }
    this.dest = null;
    this.chain = false;
    this.farSince = null; // since when the player has been far off or out of sight
    this.unseenSince = null;
    this.readyAt = null; // when it can go again
  }

  // Rare: once it's gone, not again for a good while, whatever brings it on.
  canExecute() { return this.ready() && super.canExecute(); }

  ready() {
    const t = this.world.time;
    this.readyAt ??= t + randRange(...this.data.first);
    return t >= this.readyAt;
  }

  get armDelay() { return Infinity; } // it hurts nothing

  shouldExecute() {
    const p = this.player, d = this.data;
    if (!p) return false;
    const l = dist(this.enemy.body.pos, p.body.pos);
    if (l > d.range || l < d.minRange) return false;
    this.dest = this.findSpot(d.near);
    return !!this.dest;
  }

  // Picked by its AI (shouldExecute found where; looked for afresh if it hadn't).
  execute() {
    this.dest ??= this.findSpot(this.data.near);
    if (this.dest) this.open(false);
  }

  // A spot `near` [min, max] from the player, room for it, in their sight, clear of everyone:
  // behind them, if it can.
  findSpot([min, max]) {
    const p = this.player, e = this.enemy, phys = this.world.physics, r = e.body.radius + 0.2, at = p.body.pos;
    const f = p.facing, back = f && (f.x || f.y) ? Math.atan2(-f.y, -f.x) : null;
    for (let i = 0; i < 48; i++) {
      const a = back !== null && i < 24 ? back + randRange(-1.1, 1.1) : Math.random() * TAU, l = randRange(min, max), dx = Math.cos(a), dy = Math.sin(a);
      const x = at.x + dx * l, y = at.y + dy * l;
      if (phys.circleHitsWall(x, y, r) || phys.rayLength(at.x, at.y, dx, dy, l) < l || !phys.isCircleFree(x, y, r, e.body)) continue;
      return { x, y };
    }
    return null;
  }

  open(alone) {
    const e = this.enemy, d = this.data, b = e.body, t = this.world.time;
    this.chain = !alone && Math.random() < d.follow.chance;
    this.readyAt = t + randRange(...d.every);
    e.isActing = true;
    b.stop();
    const sinkAt = t + d.windUpTime, goneAt = sinkAt + d.sinkTime, riseAt = goneAt + d.goneTime;
    const to = this.dest;
    this.dest = null; // used: the next is looked for afresh
    this.rift = { from: { ...b.pos }, to, startAt: t, sinkAt, goneAt, riseAt, endAt: riseAt + d.riseTime, seed: Math.floor(Math.random() * 1e6) };
    this.setPhase('windup', d.windUpTime);
    this.sound('nihilRiftOpen');
    this.world.sound('nihilRiftOpen', to, { pitch: 1.2, volume: 0.6 });
  }

  // Up out of the world (or back): nothing touches it, it passes everything.
  lift(on) {
    this.enemy.aloft = on;
    this.enemy.body.ghost = on;
  }

  advance() {
    const e = this.enemy, d = this.data, b = e.body, w = this.world;
    switch (this.phase) {
      case 'windup':
        this.notifyAttackStarted();
        this.strikeAt = w.time;
        this.lift(true);
        this.rift.from = { ...b.pos }; // wherever it was shoved to meanwhile
        this.setPhase('sink', d.sinkTime);
        this.sound('nihilRiftSink');
        this.view.cave(this.rift.from);
        break;
      case 'sink':
        this.arrive();
        this.setPhase('gone', d.goneTime);
        break;
      case 'gone':
        this.setPhase('rise', d.riseTime);
        w.sound('nihilRiftRise', b.pos);
        this.view.burst(b.pos);
        break;
      case 'rise':
        this.lift(false);
        this.setPhase('recovery', d.recoveryTime);
        break;
      case 'recovery':
        e.isActing = false;
        this.phase = 'ready';
        if (e.passive === this) e.passive = null;
        if (this.chain) this.follow();
        break;
      case 'stunned':
        e.stunned = false;
        e.isActing = false;
        this.phase = 'ready';
        break;
    }
  }

  // Where it comes out, turned to the player.
  arrive() {
    const b = this.enemy.body, to = this.rift.to, p = this.player;
    b.teleport(to.x, to.y);
    b.stop();
    if (p) b.rotation = b.prevRotation = Math.atan2(p.body.pos.y - to.y, p.body.pos.x - to.x);
  }

  // Straight into its great hand, if it can.
  follow() {
    const next = this.enemy.abilities.get(this.data.follow.ability);
    if (next?.canExecute()) next.forceExecute();
  }

  // How it shows sinking in and coming out (its rig scales and spins it): null when it isn't.
  riftLook(now) {
    const r = this.rift, T = N.rift.turns * TAU;
    if (!r || now < r.sinkAt || now > r.endAt || this.phase === 'ready' || this.phase === 'windup') return null;
    if (now < r.goneAt) {
      const k = clamp01((now - r.sinkAt) / (r.goneAt - r.sinkAt));
      return { scale: 1 - easeIn(k), spin: k * k * T };
    }
    if (now < r.riseAt) return { scale: 0, spin: 0 };
    const k = clamp01((now - r.riseAt) / (r.endAt - r.riseAt));
    return { scale: easeOut(k), spin: -((1 - k) ** 2) * T };
  }

  step(dt) {
    super.step(dt);
    if (this.phase === 'ready') this.watch();
  }

  // Once the player has been far off or out of sight long enough, it goes to them.
  watch() {
    const e = this.enemy, p = this.player, F = this.data.far, t = this.world.time;
    if (!p || e.isActing || e.stunned || e.passive || e.aloft || e.dying) { this.farSince = null; return; }
    const seen = e.ai.seesPlayer();
    this.unseenSince = seen ? null : (this.unseenSince ?? t);
    const far = dist(e.body.pos, p.body.pos) > F.range || (this.unseenSince !== null && t - this.unseenSince >= F.unseen);
    this.farSince = far ? (this.farSince ?? t) : null;
    if (this.farSince === null || t - this.farSince < F.after || !this.ready() || t < e.holdAttacksUntil) return;
    this.dest = this.findSpot(F.near);
    if (!this.dest) return;
    e.passive = this;
    this.lastUseTime = t;
    this.farSince = null;
    this.open(true);
  }

  // Called off from outside (a stun): winding up, it comes to nothing; under way, it comes out at once.
  interrupt() {
    const e = this.enemy;
    if (this.phase === 'sink' || this.phase === 'gone' || this.phase === 'rise') {
      if (this.phase === 'sink') this.arrive();
      this.lift(false);
      this.rift.endAt = this.rift.riseAt = this.rift.goneAt = this.world.time;
      this.phase = 'ready';
      e.isActing = false;
    } else if (this.phase === 'windup') {
      this.rift = null;
      this.phase = 'ready';
    } else super.interrupt();
    if (this.phase === 'ready' && e.passive === this) e.passive = null;
  }

  dispose() {
    if (this.enemy.aloft) this.lift(false);
    super.dispose();
  }
}

// ── Maelstrom ──────────────────────────────────────────────────────
// It holds a hand out, the void gathering in its palm, and a whirlpool opens where the player
// stood as its wind-up ends: harmless while it forms, then hurting all within it as it widens
// for `liveTime`. It can't be parried.
export class NihilMaelstromAbility extends NihilCast {
  cast() {
    const e = this.enemy, d = this.data, at = this.player.body.pos;
    this.world.add(new Maelstrom(this.world, at, {
      formTime: d.formTime, liveTime: d.liveTime, fadeTime: d.fadeTime, radius: d.radius, damage: e.damage * d.damageMultiplier,
    }));
    this.sound('nihilCastRelease');
  }

  handPose(side, now) {
    if (side !== this.side) return null;
    let k;
    if (this.phase === 'windup') k = easeOut(this.windup(now));
    else if (this.phase === 'active' || this.phase === 'recovery') k = this.easing(now);
    else return null;
    const push = this.phase === 'windup' ? 0 : 0.2;
    return { x: 0.45 + 0.45 * k + push, y: side * 0.22, rot: -side * 0.12, size: 0.95, spread: 1.15 + 0.35 * k, curl: 0.15, glow: k, side };
  }
}

// ── Black fires ────────────────────────────────────────────────────
// A black flame in its hand through the wind-up, the hand drawn back round behind it, then
// `count` of them thrown out behind it, away from the player, from either side by turns, `gap`
// apart, each curling round at them (`turnRate`, for `homingTime`): even up close they have to
// come all the way round. They pass through walls. Each is cued on the hand that throws it. Parried, one breaks and hurts it, not stunning it.
export class NihilFlamesAbility extends NihilCast {
  constructor(enemy, data) {
    super(enemy, data);
    this.thrown = 0;
    this.cued = 0;
    this.throwing = false;
  }

  get armDelay() { return 0; } // the first throw is cued as its wind-up ends
  get activeTime() { return this.data.gap * (this.data.count - 1); }

  sideOf(i) { return i % 2 ? -this.side : this.side; }

  execute() {
    super.execute();
    this.thrown = 0;
    this.cued = 1;
    this.throwing = false;
    this.sound('nihilFlameCast');
  }

  // A hand formed at its side, burning, drawn back (`back` 0 → 1) round behind it, where it throws
  // from: away from the player, so what it throws has to come round at them.
  pose(side, glow, back = 1) {
    const P = this.data.pose, k = (a) => a[0] + (a[1] - a[0]) * back;
    return { x: k(P.x), y: side * k(P.y), rot: side * k(P.rot), size: 0.85 + 0.15 * glow, spread: 1.25, curl: 0.25, glow, side };
  }

  handPose(side, now) {
    if (this.phase === 'windup') { const k = easeOut(this.windup(now)); return side === this.side ? this.pose(side, k, k) : null; }
    if (this.phase === 'active' || (this.phase === 'recovery' && this.throwing)) {
      return this.thrown < this.data.count && side === this.sideOf(this.thrown) ? this.pose(side, 1) : null;
    }
    return null;
  }

  cuePoints() { return [this.palmOf(this.pose(this.sideOf(Math.min(this.thrown, this.data.count - 1)), 1))]; }

  cast() {
    this.throwing = true;
    this.throwNext();
  }

  step(dt) {
    super.step(dt);
    const d = this.data, t = this.world.time;
    if (!this.throwing) return;
    this.turnToPlayer(dt, d.turnRateBody);
    if (this.cued <= this.thrown && t >= this.strikeAt + this.thrown * d.gap - ATTACK_FX.cue.lead) {
      this.cueAt = t;
      this.cued = this.thrown + 1;
    }
    if (t >= this.strikeAt + this.thrown * d.gap) this.throwNext();
  }

  throwNext() {
    const e = this.enemy, d = this.data, side = this.sideOf(this.thrown), at = inWorld(e, this.palmOf(this.pose(side, 1)));
    this.world.add(new Projectile(this.world, this, at.x, at.y, {
      dir: fromAngle(e.body.rotation + side * d.launchDeg * DEG), passesWalls: true, speed: d.speed, lifetime: d.lifetime, damage: e.damage * d.damageMultiplier,
      size: d.size, look: 'voidFlame', turnRate: d.turnRate, homingDelay: d.homingDelay, homingTime: d.homingTime,
    }));
    this.sound('nihilFlame');
    this.thrown++;
    if (this.thrown >= d.count) this.throwing = false;
  }

  // One of its fires parried.
  onParry() {
    hurtByParry(this);
    this.world.sound('nihilShatter', this.enemy.body.pos);
  }

  interrupt() {
    this.throwing = false;
    super.interrupt();
  }
}

// ── Void stars ─────────────────────────────────────────────────────
// Its hands spread to its sides, two stars forming in each; it throws all four out to their
// places on a circle `radius` round the player, where they orbit them, the circle following
// them; the first bursts at the player `first` after they're there, the rest one at a time
// `every` apart, in no order, each cueing itself (VoidOrrery); it starts no other attack till the
// last has burst. Parried, a burst breaks and hurts it, not stunning it.
export class NihilStarsAbility extends NihilCast {
  pose(side, k) { return { x: 0.3, y: side * (0.75 + 0.4 * k), rot: side * (0.95 + 0.5 * k), size: 0.9, spread: 1.4, curl: 0.12, glow: k, side }; }

  execute() {
    super.execute();
    this.sound('nihilStarsCast');
  }

  handPose(side, now) {
    if (this.phase === 'windup') return this.pose(side, easeOut(this.windup(now)));
    if (this.phase === 'active' || this.phase === 'recovery') return { ...this.pose(side, 0), x: 0.3 + 0.5 * (1 - this.easing(now)) };
    return null;
  }

  cast() {
    const e = this.enemy, d = this.data, from = [];
    for (const side of [1, -1]) {
      const q = this.palmOf(this.pose(side, 1));
      for (const off of [-0.2, 0.2]) from.push(inWorld(e, { x: q.x + off, y: q.y }));
    }
    const orrery = this.world.add(new VoidOrrery(this.world, from.slice(0, d.count), {
      radius: d.radius, travelTime: d.travelTime, orbitSpeed: d.orbitSpeed, follow: d.follow, first: d.first, every: d.every,
      tellTime: d.tellTime, lockTime: d.aimLock,
      burst: { ...d.burst, damage: e.damage * d.burst.damageMultiplier }, onParry: () => hurtByParry(this, d.burst.damageMultiplier),
    }));
    e.holdAttacksUntil = orrery.lastBurst + d.burst.runTime; // nothing else till its last star has burst
    this.sound('nihilStarLaunch');
  }
}

// ── Great hand ─────────────────────────────────────────────────────
// A great hand grows out from under its cloak on one side, drawn back, then sweeps across its
// front (`swingTime`), its hitbox the hand wherever it has swept since the last step
// (graspPose, the very poses its rig draws), a smear over where it went. Parried, it's stunned.
export class NihilGraspAbility extends HitboxAbility {
  constructor(enemy, data) {
    super(enemy, data, { type: 'group', parts: [] }, null, { kind: 'body', parryKnockback: data.parryKnockback, armOnStrike: false, strikeSound: data.strikeSound });
    this.sweep = null; // { side, at, time (how long it swept: cut short by a parry), full (how long its sweep takes) }
    this.sweptTo = 0;
    this.side = 1;
  }

  get burning() { return false; } // its hand shows the strike

  // Its wind-up: a rumble as the hand rises, not the usual sound.
  execute() {
    const e = this.enemy;
    this.side = randSign();
    this.sweep = null;
    e.isActing = true;
    e.body.stop();
    this.setPhase('windup', this.data.windUpTime);
    this.sound('nihilGraspRise');
  }

  handPose(side, now) {
    if (side !== this.side) return null;
    const d = this.data;
    if (this.phase === 'windup') {
      const k = (now - this.phaseStartedAt) / (d.windUpTime * N.grasp.emerge), tremble = clamp01((now - this.phaseStartedAt) / d.windUpTime);
      const p = graspReady(side, k), j = 0.02 * tremble;
      return { ...p, x: p.x + (Math.random() - 0.5) * j, y: p.y + (Math.random() - 0.5) * j };
    }
    const s = this.sweep;
    if (s && this.phase !== 'ready' && now - s.at <= s.time + d.hold) return { ...graspPose(side, Math.min(now - s.at, s.time), s.full), snap: true };
    return null;
  }

  cuePoints() { return [this.palmOf(graspReady(this.side, 1))]; }

  palmOf(pose) {
    const { x, y } = handShape(pose).palm;
    return { x, y };
  }

  strike() {
    this.sweep = { side: this.side, at: this.world.time, time: this.data.swingTime, full: this.data.swingTime };
    this.sweptTo = 0;
    this.sweepHit();
    this.hitbox.setActive(true);
  }

  // Its hitbox: the hand wherever it has swept since the last step, its palm and each finger.
  sweepHit() {
    const s = this.sweep, n = this.data.samples, t1 = Math.min(this.world.time - s.at, s.time), t0 = Math.min(this.sweptTo, t1), parts = [];
    for (let i = 0; i < n; i++) {
      const pose = graspPose(s.side, t0 + (t1 - t0) * (i / (n - 1)), s.full), shape = handShape(pose), palm = shape.palm, k = N.scale; // at its size, as drawn
      parts.push({ type: 'segment', ax: pose.x * k, ay: pose.y * k, bx: palm.x * k, by: palm.y * k, r: palm.ry * k });
      for (const f of shape.fingers) {
        const a = f.pts[0], b = f.pts[f.pts.length - 1];
        parts.push({ type: 'segment', ax: a.x * k, ay: a.y * k, bx: b.x * k, by: b.y * k, r: f.width[0] * 0.6 * k });
      }
    }
    this.hitbox.shape = { type: 'group', parts };
    this.sweptTo = t1;
  }

  step(dt) {
    super.step(dt);
    const e = this.enemy;
    // Drawn straight in from its rift, its AI isn't turning it: it turns itself.
    if (this.phase === 'windup' && e.ai.state !== 'WindUp' && this.tracking()) e.ai.turnToward(this.dirToPlayer(), dt);
    if (this.phase !== 'active' || !this.hitbox.active || !this.sweep) return;
    if (this.sweptTo >= this.sweep.time) this.hitbox.setActive(false);
    else this.sweepHit();
  }

  // Parried mid-sweep, it stops there (its smear too).
  onParry() {
    const s = this.sweep;
    if (s && this.world.time - s.at < s.time) s.time = Math.max(0.01, this.world.time - s.at);
    super.onParry();
  }
}
