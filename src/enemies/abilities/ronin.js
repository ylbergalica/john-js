// The Ronin's abilities (its rig, roninRig.js, shows each; what its cuts send on, ../ronin.js).
// Its katana is the weapon: each cut's hitbox is the blade wherever it has swept since the last
// step (cutPose, the very poses its rig draws and smears). Parried, the cut stops there and
// glances off: it's hurt, not stunned (`unstunned`), but for Oni giri's last cut and its
// riposte's, which stun it. Whatever slashes the cut threw on break with it. A thrown slash or its Oni giri's cut through parried hurts it without
// stunning it. Every cut is all but instant: what gives each attack away is the stance its
// katana is drawn into first, its own for each, in silence.
import { clamp, deltaAngle, dot, fromAngle, randSign, smoothStep01 } from '../../engine/math.js';
import { ATTACK_FX, FX, PARTICLES, RONIN as R } from '../../data/config.js';
import { DamageCause } from '../../game/damage.js';
import { anims } from '../../render/assets.js';
import { CleaveVolley, FlyingSlash, PathCut } from '../ronin.js';
import { cutPose, cutReady, katanaPose, onKatana, reachOf, inWorld, OniView, oniBurst } from '../roninRig.js';
import { DEG, HitboxAbility } from './ability.js';

const HOLD = 0.14; // seconds the blade holds where a cut ended before easing on

// A twirl `k` (0 → 1) of the way through: the blade carried once round it on `side`, ending
// `endDeg` round from its facing.
function twirlPose(side, k, endDeg) {
  const at = endDeg - 360 * (1 - smoothStep01(clamp(k, 0, 1)));
  return cutReady({ kind: 'whirl', side, from: at, to: at });
}

class RoninStrike extends HitboxAbility {
  constructor(enemy, data) {
    super(enemy, data, { type: 'group', parts: [] }, null, { kind: 'body', parryKnockback: data.parryKnockback, armOnStrike: false });
    this.cut = null; // the latest cut: see cutPose, and `at`, when it started
    this.sweptTo = 0; // seconds into the cut its hitbox last reached
    this.side = 1;
    this.stepping = null; // a step under way: { dir, speed, until }
    this.thrown = []; // the slashes this attack has thrown on (FlyingSlash), this time
  }

  get burning() { return false; } // its blade shows the strike

  cuePoints() { return this.enemy.rig.cuePoints(); }

  // Its wind-up makes no sound.
  execute() {
    this.thrown = [];
    this.enemy.isActing = true;
    if (this.stopsOnStart) this.enemy.body.stop();
    this.setPhase('windup', this.data.windUpTime);
  }

  // It goes on until it says it's done (finish).
  advance() {
    super.advance();
    if (this.phase === 'active') this.phaseEndsAt = Infinity;
  }

  finish() {
    if (this.phase === 'active') this.phaseEndsAt = this.world.time;
  }

  // A cut starts now, the blade the hitbox from here on until it's through.
  startCut(cut, sound = this.data.strikeSound) {
    this.cut = { aura: 0, time: this.data.swingTime, ...cut, at: this.world.time };
    this.sweptTo = 0;
    this.sweep();
    this.hitbox.setActive(true);
    this.sound(sound);
  }

  // Seconds into the latest cut, and whether it's through.
  get cutTime() { return this.cut ? this.world.time - this.cut.at : Infinity; }
  get cutDone() { return this.cutTime >= this.cut.time; }

  // Each step: the blade wherever it has swept since the last; the step after it's through, it
  // stops hurting (so the last of its sweep still lands).
  sweepCut() {
    if (!this.cut || !this.hitbox.active) return;
    if (this.sweptTo >= this.cut.time) { this.hitbox.setActive(false); return; }
    this.sweep();
  }

  sweep() {
    const M = this.data.bladeHit, c = this.cut, t1 = Math.min(this.cutTime, c.time), t0 = Math.min(this.sweptTo, t1), parts = [];
    for (let i = 0; i < M.samples; i++) {
      const pose = cutPose(c, t0 + (t1 - t0) * (i / (M.samples - 1)));
      const a = onKatana(pose, M.inner), b = onKatana(pose, reachOf(pose) - M.radius); // its round end at the smear's rim
      parts.push({ type: 'segment', ax: a.x, ay: a.y, bx: b.x, by: b.y, r: M.radius });
    }
    this.hitbox.shape = { type: 'group', parts };
    this.sweptTo = t1;
  }

  // While a cut is under way (and a moment after), it drives the blade.
  bladePose(now) {
    const c = this.cut;
    if (!c || this.phase !== 'active' && this.phase !== 'recovery') return null;
    const t = now - c.at;
    return t >= 0 && t <= c.time + HOLD ? cutPose(c, t) : null;
  }

  // Steps `distance` along `dir` over `time`.
  lunge(dir, distance, time) {
    this.stepping = { dir, speed: distance / time, until: this.world.time + time };
    this.enemy.body.ignores = new Set(this.player ? [this.player.body] : []); // past them, not into them
  }

  // Each simulation step (named so it doesn't hide Ability.step).
  stepBody() {
    const s = this.stepping, b = this.enemy.body;
    if (!s) return;
    if (this.world.time >= s.until || this.phase !== 'active') {
      this.stepping = null;
      if (!this.enemy.stunned) b.stop();
      b.ignores = null;
      return;
    }
    b.vel.x = s.dir.x * s.speed;
    b.vel.y = s.dir.y * s.speed;
  }

  // How far to step along `dir` to land a cut on the player: to `hitAt` short of them along it,
  // at most `max`, never into a wall.
  reachFor(dir, hitAt, max) {
    const b = this.enemy.body, p = this.player;
    if (!p) return 0;
    const along = dot({ x: p.body.pos.x - b.pos.x, y: p.body.pos.y - b.pos.y }, dir);
    const free = this.world.physics.rayLength(b.pos.x, b.pos.y, dir.x, dir.y, max + b.radius + 0.2) - b.radius - 0.1;
    return clamp(Math.min(along - hitAt, free), 0, max);
  }

  // Turns toward the player at up to `rate` rad/s.
  turnToPlayer(dt, rate) {
    const b = this.enemy.body, p = this.player;
    if (!p) return;
    const to = Math.atan2(p.body.pos.y - b.pos.y, p.body.pos.x - b.pos.x), max = rate * dt;
    b.rotation += clamp(deltaAngle(b.rotation, to), -max, max);
  }

  // Throws a slash on, to break if the cut it came with is parried.
  throwSlash(slash) {
    this.thrown = this.thrown.filter((s) => !s.dead);
    this.thrown.push(slash);
    this.world.add(slash);
  }

  // Parried mid-cut, the cut stops there (its smear too) and what it threw on breaks. Stunned,
  // unless it's `unstunned`: then the cut only glances off, hurting it, and it carries on.
  onParry() {
    if (this.cut && !this.cutDone) this.cut.time = Math.max(0.01, this.cutTime);
    this.stepping = null;
    for (const s of this.thrown) if (!s.dead) s.breakOff();
    this.thrown = [];
    if (!this.data.unstunned) { super.onParry(); return; }
    const e = this.enemy;
    e.takeDamage(this.parryDamage(), null, null, DamageCause.Parry);
    this.hitbox.setActive(false);
    if (!this.enemy.stunned) e.body.stop();
    e.body.ignores = null;
  }

  // A slash it threw with the cut under way, parried before the blade got there: that's the cut
  // parried. Otherwise, like anything else it sent on, it only hurts it.
  slashParried(slash, cut, multiplier) {
    if (this.phase === 'active' && this.cut === cut && this.hitbox.active && !this.hitbox.parried) {
      this.thrown = this.thrown.filter((s) => s !== slash); // breaking already
      this.hitbox.parry();
    } else this.hurtByParry(multiplier);
  }

  // Something it sent on parried: it's hurt, not stunned.
  hurtByParry(multiplier = this.data.damageMultiplier) {
    const e = this.enemy;
    if (e.dead || e.dying) return;
    const base = multiplier * e.damage;
    e.takeDamage((base + (this.world.livePlayer?.parryBonusDamage(base) ?? 0)) * this.world.adrenaline.damageMultiplier, null, null, DamageCause.Parry);
  }

  endActive() {
    super.endActive();
    this.stepping = null;
    this.enemy.body.ignores = null;
  }

  dispose() {
    super.dispose();
    this.enemy.body.ignores = null;
  }
}

// Iai: drawn back on one side, it cuts across stepping in, throwing a slash on ahead; now and
// then a second cut comes back the other way, with its own.
export class RoninIaiAbility extends RoninStrike {
  constructor(enemy, data) {
    super(enemy, data);
    this.slashes = 1; // how many cuts this time
    this.slash = 0; // the cut under way
  }

  execute() {
    this.side = randSign();
    this.slashes = Math.random() < this.data.followChance ? 2 : 1;
    this.slash = 0;
    super.execute();
  }

  sideOf(i) { return i % 2 ? -this.side : this.side; }

  readyPose() {
    if (this.phase === 'windup') return cutReady({ kind: 'cut', side: this.side });
    if (this.phase === 'active' && this.cutDone && this.slash + 1 < this.slashes) return cutReady({ kind: 'cut', side: this.sideOf(this.slash + 1) });
    return null;
  }

  strike() {
    this.slash = 0;
    this.cutNow();
  }

  cutNow() {
    const d = this.data;
    this.startCut({ kind: 'cut', side: this.sideOf(this.slash) });
    this.lunge(fromAngle(this.enemy.body.rotation), d.stepDistance, d.stepTime);
    this.throwWave();
  }

  step(dt) {
    super.step(dt);
    if (this.phase !== 'active') return;
    const d = this.data, now = this.world.time;
    this.stepBody();
    this.sweepCut();
    if (this.slash + 1 < this.slashes) {
      const next = this.cut.at + d.followGap;
      if (this.cueAt < this.cut.at && now >= next - ATTACK_FX.cue.lead) this.cueAt = now;
      if (now >= next) {
        this.slash++;
        this.turnToPlayer(1, d.turnDeg * DEG);
        this.cutNow();
      }
    } else if (this.cutTime >= d.swingTime + HOLD) this.finish();
  }

  throwWave() {
    const e = this.enemy, W = this.data.wave, cut = this.cut;
    const slash = new FlyingSlash(this.world, inWorld(e, { x: W.from - W.bulge, y: 0 }), e.body.rotation, {
      speed: W.speed, reach: W.reach, halfSpan: W.halfSpan, bulge: W.bulge, thick: W.thick, alpha: W.alpha,
      damage: e.damage * W.damageMultiplier, onParry: () => this.slashParried(slash, cut, W.damageMultiplier),
    });
    this.throwSlash(slash);
    this.sound('roninWave');
  }
}

// Step: its katana levelled at the player, it steps in just far enough to land its cut and
// cuts as it lands; free again as its cut's done, the cut follows through without it, slashes
// thrown on one after another along the way it cut, whether or not the cut was parried.
export class RoninStepAbility extends RoninStrike {
  constructor(enemy, data) {
    super(enemy, data);
    this.cutting = false; // whether its cut has started this time
  }

  get armDelay() { return this.data.stepTime; }

  execute() {
    this.side = randSign();
    super.execute();
  }

  readyPose() { return this.phase === 'windup' ? katanaPose('aim', this.side) : null; }

  strike() {
    const b = this.enemy.body, d = this.data, dir = fromAngle(b.rotation);
    this.cutting = false;
    this.aim = dir; // the way it cuts, and its follow-through goes
    this.lunge(dir, this.reachFor(dir, d.hitAt, d.maxStep), d.stepTime);
    this.sound('roninStep');
    this.world.effects.burst(b.pos.x, b.pos.y, b.rotation + Math.PI, R.step.dust);
  }

  step(dt) {
    super.step(dt);
    const d = this.data;
    if (this.phase !== 'active') return;
    this.stepBody();
    if (!this.cutting && this.world.time - this.strikeAt >= d.stepTime - 1e-6) {
      this.cutting = true;
      this.startCut({ kind: 'cut', side: this.side });
    }
    if (!this.cutting) return;
    this.sweepCut();
    if (!this.hitbox.active) {
      const b = this.enemy.body;
      this.throwVolley(b.pos); // parried or not, its follow-through comes
      this.finish();
    }
  }

  // Its follow-through, along the way it cut: from `cleaves.from` back from where it cut (never
  // from inside a wall behind it).
  throwVolley(at) {
    const C = this.data.cleaves, dir = this.aim, a = Math.atan2(dir.y, dir.x);
    let back = Math.max(0, -C.from);
    if (back > 0) back = clamp(this.world.physics.rayLength(at.x, at.y, -dir.x, -dir.y, back + C.bulge + 0.3) - C.bulge - 0.3, 0, back);
    const origin = { x: at.x - dir.x * back, y: at.y - dir.y * back };
    this.world.add(new CleaveVolley(this.world, this, origin, a, { ...C, from: Math.max(0, C.from) }, this.cut.at));
  }
}

// Whirl: with the player off to its side or behind it, it twirls its katana once round itself
// into place across its front, then sweeps it round its side toward them, then on round the
// other side.
export class RoninWhirlAbility extends RoninStrike {
  constructor(enemy, data) {
    super(enemy, data);
    this.sweep2 = false; // whether its second sweep has started
  }

  shouldExecute() {
    const p = this.player, b = this.enemy.body, d = this.data;
    if (!p) return false;
    const dx = p.body.pos.x - b.pos.x, dy = p.body.pos.y - b.pos.y;
    if (Math.hypot(dx, dy) > d.range) return false;
    return Math.abs(deltaAngle(b.rotation, Math.atan2(dy, dx))) > d.offDeg * DEG;
  }

  // It doesn't turn: it whirls where it stands.
  tracking() { return false; }

  execute() {
    const p = this.player, b = this.enemy.body;
    const c = Math.cos(b.rotation), s = Math.sin(b.rotation), dx = p.body.pos.x - b.pos.x, dy = p.body.pos.y - b.pos.y;
    this.side = c * dy - s * dx >= 0 ? 1 : -1; // the side they're on (+y its right)
    this.sweep2 = false;
    super.execute();
  }

  sweepOf(i) {
    const d = this.data, from = d.startDeg + i * d.sweepDeg;
    return { kind: 'whirl', side: this.side, from, to: from + d.sweepDeg, time: d.swingTime };
  }

  // Winding up, the twirl: once round it, the way it'll sweep, into place to start.
  readyPose(now) {
    const d = this.data;
    if (this.phase === 'windup') return twirlPose(this.side, (now - this.phaseStartedAt) / (d.windUpTime * d.twirl), d.startDeg);
    if (this.phase === 'active' && !this.sweep2) return cutReady(this.sweepOf(1));
    return null;
  }

  strike() { this.startCut(this.sweepOf(0)); }

  step(dt) {
    super.step(dt);
    if (this.phase !== 'active') return;
    const d = this.data, now = this.world.time;
    this.sweepCut();
    if (!this.sweep2) {
      const next = this.strikeAt + d.swingTime + d.gap;
      if (this.cueAt < this.strikeAt && now >= next - ATTACK_FX.cue.lead) this.cueAt = now;
      if (now >= next) {
        this.sweep2 = true;
        this.startCut(this.sweepOf(1));
      }
    } else if (this.cutTime >= d.swingTime + HOLD) this.finish();
  }
}

// Oni giri: it twirls its katana once round itself and lays it straight back along its back,
// and it's gone; a moment later it cuts straight through from where it was to well past the
// player, the whole line hurting at once (its parry cue flashing where it was), and it's there
// behind them, turned to them, and dashes back in cutting.
export class RoninOniAbility extends RoninStrike {
  constructor(enemy, data) {
    super(enemy, data);
    this.view = new OniView(this);
    this.stage = null; // 'gone', 'dash' (cutting through), 'hold' (back), 'lunge' (dashing back in), 'cut'
    this.from = null; // where it went
    this.dash = null; // the line it cut through: { from, to, at, seed }
    this.appearAt = -Infinity;
    this.pathCued = false; // whether its latest cue is its cut through's (red: that won't stun it)
  }

  get cueUnstunned() { return this.pathCued; }

  // It can first hurt once it has been gone `goneTime`.
  get armDelay() { return this.data.goneTime; }

  execute() {
    this.side = randSign();
    this.stage = null;
    super.execute();
  }

  readyPose(now) {
    const d = this.data;
    if (this.phase === 'windup') {
      const k = (now - this.phaseStartedAt) / (d.windUpTime * d.twirl);
      return k < 1 ? twirlPose(this.side, k, 180) : katanaPose('draw', this.side);
    }
    if (this.phase === 'active' && this.stage !== 'cut') return cutReady({ kind: 'bigCut', side: this.side });
    return null;
  }

  // Gone, its cue flashes where it was.
  cuePoints() { return this.stage === 'gone' ? [{ x: 0, y: 0 }] : super.cuePoints(); }

  // Up out of the world (or back).
  lift(on) {
    this.enemy.aloft = on;
    this.enemy.body.ghost = on;
  }

  strike() {
    const b = this.enemy.body;
    this.from = { ...b.pos };
    this.stage = 'gone';
    this.appearAt = -Infinity;
    this.lift(true);
    b.stop();
    this.sound('roninVanish');
    this.world.effects.burst(b.pos.x, b.pos.y, 0, R.oni.vanish);
  }

  // Straight through from where it went to past wherever the player is now.
  cutThrough() {
    const e = this.enemy, b = e.body, p = this.player, d = this.data, from = this.from;
    let dir = p ? { x: p.body.pos.x - from.x, y: p.body.pos.y - from.y } : fromAngle(b.rotation);
    const l = Math.hypot(dir.x, dir.y) || 1;
    dir = { x: dir.x / l, y: dir.y / l };
    const to = this.landing(from, dir);
    this.dash = { from, to, at: this.world.time, seed: Math.floor(Math.random() * 1e6) };
    this.pathParried = false; // parried, it's hurt once it's back (aloft, nothing hurts it)
    this.stage = 'dash';
    this.world.add(new PathCut(this.world, from, to, {
      radius: b.radius, burn: d.path.burn, damage: e.damage * d.path.damageMultiplier, onParry: () => { this.pathParried = true; },
    }));
    oniBurst(this.world, from, to);
    this.sound('roninRend');
    this.sound(d.strikeSound);
  }

  // Where it'll be: `behind` past the player along `dir`, and at least `minTravel` from where
  // it went, short of any wall; with no room past them, `behind` short of them.
  landing(from, dir) {
    const p = this.player, d = this.data, r = this.enemy.body.radius;
    if (!p) return from;
    const q = p.body.pos, along = (q.x - from.x) * dir.x + (q.y - from.y) * dir.y, want = Math.max(along + d.behind, d.minTravel);
    const free = this.world.physics.rayLength(from.x, from.y, dir.x, dir.y, want + r + 0.3) - r - 0.15;
    const l = free >= along + 0.6 ? Math.min(want, free) : along - d.behind;
    return { x: from.x + dir.x * l, y: from.y + dir.y * l };
  }

  appear() {
    const b = this.enemy.body, p = this.player, to = this.dash.to;
    b.teleport(to.x, to.y);
    b.stop();
    if (p) b.rotation = b.prevRotation = Math.atan2(p.body.pos.y - to.y, p.body.pos.x - to.x);
    this.lift(false);
    if (this.pathParried) this.hurtByParry(this.data.path.damageMultiplier);
    this.stage = 'hold';
    this.appearAt = this.world.time;
    this.sound('roninAppear');
  }

  step(dt) {
    super.step(dt);
    if (this.phase !== 'active') return;
    const d = this.data, now = this.world.time;
    if (this.stage === 'gone') {
      const at = this.strikeAt + d.goneTime;
      if (this.cueAt < this.strikeAt && now >= at - ATTACK_FX.cue.lead) {
        this.cueAt = now;
        this.pathCued = true;
      }
      if (now >= at) this.cutThrough();
      return;
    }
    if (this.stage === 'dash') {
      if (now - this.dash.at >= d.dashTime) this.appear();
      return;
    }
    if (this.stage === 'hold') {
      const cutAt = this.appearAt + d.holdTime;
      if (now < cutAt - d.lockTime) this.turnToPlayer(dt, 12);
      if (this.cueAt < this.appearAt && now >= cutAt - ATTACK_FX.cue.lead) {
        this.cueAt = now;
        this.pathCued = false;
      }
      if (now >= cutAt - d.stepTime) {
        // It dashes back in, just far enough to land its cut as it gets there.
        const dir = fromAngle(this.enemy.body.rotation);
        this.stage = 'lunge';
        this.lunge(dir, this.reachFor(dir, d.hitAt, d.maxStep), d.stepTime);
      }
      return;
    }
    if (this.stage === 'lunge') {
      this.stepBody();
      if (now >= this.appearAt + d.holdTime - 1e-6) {
        this.stage = 'cut';
        this.startCut({ kind: 'bigCut', side: this.side, aura: d.aura });
      }
      return;
    }
    this.stepBody();
    this.sweepCut();
    if (this.cutTime >= d.swingTime + HOLD) this.finish();
  }

  endActive() {
    super.endActive();
    if (this.enemy.aloft) this.lift(false); // called off while gone: it's back where it went from
  }

  dispose() {
    if (this.enemy.aloft) this.lift(false);
    super.dispose();
  }
}

// Riposte: never picked by its AI. Free, it now and then parries a blow of the player's sword
// on its katana (Enemy.deflects), just as the player parries, only grander; holds there,
// frozen, then with no warning cuts back at them from right where it stands. Its AI stands
// back meanwhile (enemy.passive).
export class RoninRiposteAbility extends RoninStrike {
  shouldExecute() { return false; }

  // A blow from `source` landing at `hitPoint`: whether it parries it.
  deflect(hitPoint, source) {
    const e = this.enemy, d = this.data, b = e.body, now = this.world.time;
    if (this.phase === 'guard') { this.clash(hitPoint ?? source); return true; } // already on guard: it turns them all
    if (this.phase !== 'ready' || e.isActing || e.stunned || e.aloft || e.passive || now < (this.lastUseTime ?? -Infinity) + d.cooldown) return false;
    const to = Math.atan2(source.y - b.pos.y, source.x - b.pos.x);
    if (Math.abs(deltaAngle(b.rotation, to)) > (d.arcDeg / 2) * DEG || Math.random() >= d.chance) return false;
    this.lastUseTime = now;
    this.side = randSign();
    e.isActing = true;
    e.passive = this;
    b.stop();
    b.rotation = to;
    this.setPhase('guard', d.guardTime);
    this.clash(hitPoint ?? source);
    return true;
  }

  // The player's parry, grown: its flash forward and back, its sparks, its ring, the nova of a
  // top-streak parry, its sound deeper and louder, a shake and a hold.
  clash(at) {
    const w = this.world, C = R.clash, b = this.enemy.body, fx = w.effects, g = C.grow;
    const angle = Math.atan2(at.y - b.pos.y, at.x - b.pos.x);
    const grow = (o) => ({ ...o, count: Math.round(o.count * g), speed: o.speed * g, size: o.size * g });
    fx.playOnce(anims.parry_connect, at.x, at.y, angle, FX.parryConnectSize * g, C.tint);
    fx.playOnce(anims.parry_connect, at.x, at.y, angle + Math.PI, FX.parryConnectSize * g * 0.6, C.tint);
    fx.burst(at.x, at.y, angle, grow(PARTICLES.parryConnect));
    fx.burst(at.x, at.y, angle, grow(PARTICLES.parryConnectRing));
    fx.burst(at.x, at.y, angle, PARTICLES.parryComboNova);
    w.sound('parry', null, { pitch: C.pitch, volume: C.volume, jitter: 0.005 });
    w.sound('parryCrown');
    w.camera.shakeAtLeast(C.shake);
    w.holdStill(C.hold);
  }

  readyPose() { return this.phase === 'guard' ? katanaPose('guard', this.side) : null; }

  // Its guard over, it strikes at once: no wind-up.
  advance() {
    const e = this.enemy;
    if (this.phase === 'guard') this.phase = 'windup';
    super.advance();
    if (this.phase === 'ready' && e.passive === this) e.passive = null;
  }

  strike() {
    const b = this.enemy.body, p = this.player;
    if (p) b.rotation = b.prevRotation = Math.atan2(p.body.pos.y - b.pos.y, p.body.pos.x - b.pos.x);
    this.startCut({ kind: 'bigCut', side: this.side, aura: this.data.aura });
  }

  step(dt) {
    super.step(dt);
    if (this.phase === 'guard') this.enemy.body.stop(); // frozen
    if (this.phase !== 'active') return;
    this.sweepCut();
    if (this.cutTime >= this.data.swingTime + HOLD) this.finish();
  }

  // Called off from outside (a stun) while on guard: it comes to nothing.
  interrupt() {
    const e = this.enemy;
    if (this.phase === 'guard') this.phase = 'ready';
    else super.interrupt();
    if (this.phase === 'ready' && e.passive === this) e.passive = null;
  }
}
