// The Carillon's abilities (its rig, carillonRig.js, shows each; what they leave ringing,
// ../carillon.js). A wave or echo of its parried hurts it as a parried projectile would,
// without stunning it.
import { clamp, clamp01, deltaAngle, lerp, TAU } from '../../engine/math.js';
import { ATTACK_FX, CARILLON as C } from '../../data/config.js';
import { DamageCause } from '../../game/damage.js';
import { BellWave, EchoMark } from '../carillon.js';
import { Ability, DEG, HitboxAbility } from './ability.js';

// Rings out what it throws once its wind-up is over, one every `gap` seconds (`count` in all),
// none once it's stopped (stunned, or dead). Its parry cue flashes on it (EnemyAttackFx, at
// its `cueAt`) ATTACK_FX.cue.lead before each comes out: the first as its wind-up ends, like
// any attack's, the rest on their own beat.
class RingingAbility extends Ability {
  constructor(enemy, data) {
    super(enemy, data);
    this.kind = 'projectile';
    this.rung = 0; // how many it has thrown this time
    this.rungAt = -Infinity; // when it last threw one
    this.ringing = false;
    this.cued = 0; // how many of them have been cued this time
  }

  get count() { return 1; }
  get gap() { return 0; }

  // Whether it has more to throw this time.
  get more() { return this.ringing && this.rung < this.count; }

  execute() {
    const e = this.enemy;
    e.isActing = true;
    e.body.stop();
    this.cued = 1; // the first's cue is the wind-up's
    this.setPhase('windup', this.data.windUpTime);
  }

  advance() {
    const e = this.enemy;
    switch (this.phase) {
      case 'windup':
        this.notifyAttackStarted();
        this.strikeAt = this.world.time;
        this.rung = 0;
        this.ringing = true;
        this.setPhase('active', this.gap * (this.count - 1));
        this.ringNext();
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

  step(dt) {
    super.step(dt);
    const t = this.world.time;
    if (this.more && this.cued <= this.rung && this.armDelay === 0 && t >= this.strikeAt + this.rung * this.gap - ATTACK_FX.cue.lead) {
      this.cueAt = t;
      this.cued = this.rung + 1;
    }
    if (this.more && t >= this.strikeAt + this.rung * this.gap) this.ringNext();
  }

  ringNext() {
    this.ring(this.rung);
    this.rung++;
    this.rungAt = this.world.time;
    if (this.rung >= this.count) this.ringing = false;
  }

  ring(_i) {}

  // One of its waves or echoes parried: it's hurt, not stunned.
  hurtByParry() {
    const e = this.enemy;
    if (!e.dead && !e.dying) e.takeDamage(this.parryDamage(), null, null, DamageCause.Parry);
  }

  interrupt() {
    this.ringing = false;
    super.interrupt();
  }
}

// Peal: tilted back through the wind-up, it swings through and back, each swing through
// throwing a wave of sound ahead at the player, each its own note, turning after them between.
export class PealAbility extends RingingAbility {
  get count() { return this.data.peals; }
  get gap() { return this.data.pealGap; }

  execute() {
    super.execute();
    this.sound('carillonGather');
  }

  step(dt) {
    super.step(dt);
    if (this.phase === 'active') this.turn(dt);
  }

  // After the player between its peals, at up to `turnRate`.
  turn(dt) {
    const b = this.enemy.body, p = this.player;
    if (!p) return;
    const to = Math.atan2(p.body.pos.y - b.pos.y, p.body.pos.x - b.pos.x), max = this.data.turnRate * dt;
    b.rotation += clamp(deltaAngle(b.rotation, to), -max, max);
  }

  ring(i) {
    const e = this.enemy, d = this.data, w = this.world, b = e.body, a = b.rotation;
    w.add(new BellWave(w, { x: b.pos.x, y: b.pos.y }, {
      arc: { a, half: (d.arcDeg * DEG) / 2 }, breakHalf: (d.breakDeg * DEG) / 2,
      from: d.from, reach: d.reach, speed: d.speed, band: d.band, damage: e.damage * d.damageMultiplier, onParry: () => this.hurtByParry(),
    }));
    w.effects.burst(b.pos.x + Math.cos(a) * d.from, b.pos.y + Math.sin(a) * d.from, a, C.pealSparks);
    w.sound('carillonPeal', b.pos, { pitch: e.type.sfxPitch * d.notes[i % d.notes.length], jitter: 0.004 });
  }
}

// Toll: rocking harder and harder through the wind-up, it rings, and rings of sound run out
// from where it stood, with gaps in them. Nothing shows where the gaps will be until it rings.
export class TollAbility extends RingingAbility {
  constructor(enemy, data) {
    super(enemy, data);
    this.turn = 0; // where its first wave's first gap is: off the player as it starts
    this.side = 1; // which way round from the player, and the way each next wave's gaps turn
    this.origin = null; // where it tolled
  }

  get count() { return this.data.waves; }
  get gap() { return this.data.waveGap; }

  execute() {
    const b = this.enemy.body, p = this.player, d = this.data;
    super.execute();
    this.side = Math.random() < 0.5 ? -1 : 1;
    const at = p ? Math.atan2(p.body.pos.y - b.pos.y, p.body.pos.x - b.pos.x) : b.rotation;
    this.turn = at + this.side * d.offsetDeg * DEG;
    this.sound('carillonGather');
  }

  // The middles of wave `i`'s gaps.
  gapAngles(i) {
    const d = this.data, a = this.turn + this.side * i * d.turnDeg * DEG;
    return Array.from({ length: d.gaps }, (_, j) => a + (TAU * j) / d.gaps);
  }

  ring(i) {
    const e = this.enemy, d = this.data, w = this.world;
    if (i === 0) this.origin = { x: e.body.pos.x, y: e.body.pos.y };
    w.add(new BellWave(w, this.origin, {
      gaps: this.gapAngles(i), gapHalf: (d.gapDeg * DEG) / 2, breakHalf: (d.breakDeg * DEG) / 2,
      from: d.from, reach: d.reach, speed: d.speed, band: d.band, damage: e.damage * d.damageMultiplier, onParry: () => this.hurtByParry(),
    }));
    w.effects.burst(this.origin.x, this.origin.y, 0, C.ringSparks);
    // Deeper the more it's been hurt.
    const hurt = 1 - clamp01(e.health / e.type.maxHealth);
    w.sound('carillonToll', this.origin, { pitch: e.type.sfxPitch * lerp(1, d.deepen, hurt) * (i ? 0.94 : 1), jitter: 0.005 });
    const { volume } = w.positional(this.origin);
    if (volume > 0) w.camera.shake(0.25, 0.18 * volume, 14);
  }
}

// Zone: its drop. Through the wind-up it rises out of reach and its shadow follows the player
// until its aim locks; then it falls there, crushing all round, and lies toppled through its
// recovery, `lieAngle` from its facing (its rig gives it a hurtbox that shape meanwhile).
// Parried, it rings off-key as it's stunned.
export class DropAbility extends HitboxAbility {
  constructor(enemy, data) {
    const area = { type: 'circle', r: data.radius };
    super(enemy, data, area, area, { parryKnockback: data.parryKnockback, strikeSound: data.strikeSound });
    this.lieAngle = 0;
  }

  execute() {
    super.execute();
    this.sound('carillonRise');
    this.lift(true);
  }

  // Up out of reach (or not): nothing touches it, and it passes over all but walls.
  lift(on) {
    this.enemy.aloft = on;
    this.enemy.body.ghost = on;
  }

  step(dt) {
    super.step(dt);
    if (this.phase === 'windup') this.track();
  }

  // Its shadow after the player, once it's up, until its aim locks.
  track() {
    const b = this.enemy.body, p = this.player, d = this.data;
    if (!p || this.world.time - this.phaseStartedAt < d.riseTime || !this.tracking()) { b.stop(); return; }
    const dx = p.body.pos.x - b.pos.x, dy = p.body.pos.y - b.pos.y, l = Math.hypot(dx, dy);
    const speed = Math.min(d.trackSpeed, l * 6); // easing in as it gets there
    b.vel.x = l > 1e-4 ? (dx / l) * speed : 0;
    b.vel.y = l > 1e-4 ? (dy / l) * speed : 0;
  }

  strike() {
    const b = this.enemy.body, w = this.world, s = this.data.shake;
    this.lift(false);
    b.stop();
    this.lieAngle = (Math.random() < 0.5 ? -1 : 1) * (Math.PI / 2 + (Math.random() - 0.5) * 0.8);
    const { volume } = w.positional(b.pos);
    if (volume > 0) w.camera.shake(s.duration, s.strength * volume, s.frequency);
    w.effects.burst(b.pos.x, b.pos.y, 0, C.landDust);
    this.ringOut();
  }

  // Landing, it rings: a whole ring of sound out from the crush's edge, no gaps in it.
  ringOut() {
    const e = this.enemy, d = this.data, R = d.ring, w = this.world;
    w.add(new BellWave(w, { x: e.body.pos.x, y: e.body.pos.y }, {
      breakHalf: (R.breakDeg * DEG) / 2, from: d.radius, reach: R.reach, speed: R.speed, band: R.band,
      damage: e.damage * R.damageMultiplier, onParry: () => this.ringParried(),
    }));
    w.effects.burst(e.body.pos.x, e.body.pos.y, 0, C.ringSparks);
  }

  // Its ring parried: it's dealt a parry's damage for the ring's worth, not stunned.
  ringParried() {
    const e = this.enemy;
    if (e.dead || e.dying) return;
    const base = this.data.ring.damageMultiplier * e.damage;
    e.takeDamage((base + (this.world.livePlayer?.parryBonusDamage(base) ?? 0)) * this.world.adrenaline.damageMultiplier, null, null, DamageCause.Parry);
  }

  onParry() {
    super.onParry();
    const e = this.enemy;
    if (e.dead || e.dying) return;
    e.world.effects.burst(e.body.pos.x, e.body.pos.y, 0, C.clang);
    this.sound('carillonClang');
  }

  interrupt() {
    if (this.phase === 'windup') this.lift(false);
    super.interrupt();
  }

  dispose() {
    if (this.enemy.aloft) this.lift(false);
    super.dispose();
  }
}

// Echo: it hums through the wind-up, then leaves echoes where the player stands, `every`
// seconds apart, each chiming its note.
export class EchoAbility extends RingingAbility {
  get count() { return this.data.count; }
  get gap() { return this.data.every; }
  // Leaving an echo hurts nothing: each cues itself as it's about to chime (EchoMark).
  get armDelay() { return Infinity; }

  execute() {
    super.execute();
    this.sound('carillonEcho');
  }

  advance() {
    // It hums on a while after its last echo (`duration` in all) before it recovers.
    if (this.phase === 'windup') {
      super.advance();
      this.setPhase('active', this.data.duration);
      return;
    }
    super.advance();
  }

  ring(i) {
    const e = this.enemy, d = this.data, p = this.player;
    if (!p) return;
    this.world.add(new EchoMark(this.world, p.body.pos, {
      radius: d.radius, delay: d.delay, burnTime: d.burnTime, damage: e.damage * d.damageMultiplier,
      pitch: e.type.sfxPitch * d.notes[i % d.notes.length], onParry: () => this.hurtByParry(),
    }));
  }
}
