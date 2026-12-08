// An enemy: body, health, hit feedback and drops. Behaviour lives in EnemyAI and
// the ability state machines.
import { Container, Sprite } from 'pixi.js';
import { Entity } from '../game/entity.js';
import { Body, swapRemove } from '../engine/physics.js';
import { clamp01, lerp, lerpColor, randInt, randInsideUnitCircle, norm, fromAngle, TAU } from '../engine/math.js';
import { ENEMY_TYPES, ABILITIES, DEATH_FX, ENEMY_HIT, GUARDIAN_RAGE, PARTICLES, SHIELD } from '../data/config.js';
import { tex } from '../render/assets.js';
import { rectContainsCircle } from '../render/camera.js';
import { StarField } from '../render/starField.js';
import { createAbility } from './abilities/index.js';
import { EnemyAI } from './ai.js';
import { EnemyAttackFx, renderTime } from './attackView.js';
import { MaulerRig } from './maulerRig.js';
import { ShadeRig } from './shadeRig.js';
import { LemurRig } from './lemurRig.js';
import { BoxerRig } from './boxerRig.js';
import { CorsairRig } from './corsairRig.js';
import { BlightRig } from './blightRig.js';
import { WeaverRig } from './weaverRig.js';
import { NovaRig } from './novaRig.js';
import { BulwarkRig } from './bulwarkRig.js';
import { JetRig } from './jetRig.js';
import { BinaryRig } from './binaryRig.js';
import { RazorRig } from './razorRig.js';
import { TyrantRig } from './tyrantRig.js';
import { MorayRig } from './morayRig.js';
import { CometRig } from './cometRig.js';
import { CollapsarRig } from './collapsarRig.js';
import { RevenantRig } from './revenantRig.js';
import { CarillonRig } from './carillonRig.js';
import { KatanaRig } from './roninRig.js';
import { NihilRig } from './nihilRig.js';
import { CentipedeRig } from './centipedeRig.js';
import { StunMark } from './stunMark.js';
import { AdrenalineOrb, ChaserCore } from '../game/pickups.js';
import { devFlags } from '../game/devFlags.js';
import { closestOnHurtbox } from '../game/hurtbox.js';
import { DamageCause } from '../game/damage.js';

const RIGS = { maul: MaulerRig, blades: ShadeRig, tail: LemurRig, fists: BoxerRig, scimitar: CorsairRig, alembic: BlightRig, legs: WeaverRig, nova: NovaRig, shield: BulwarkRig, jet: JetRig, binary: BinaryRig, razor: RazorRig, guns: TyrantRig, eel: MorayRig, comet: CometRig, collapsar: CollapsarRig, revenant: RevenantRig, bell: CarillonRig, katana: KatanaRig, centipede: CentipedeRig, void: NihilRig };

export class Enemy extends Entity {
  // twin: the second of a pair (a type with a `pair`), wearing its type's `twin` look.
  constructor(world, typeKey, x, y, { twin = false } = {}) {
    super(world);
    this.typeKey = typeKey;
    this.type = ENEMY_TYPES[typeKey];
    this.visual = twin ? { ...this.type.visual, ...this.type.visual.twin } : this.type.visual;
    this.body = world.physics.add(new Body({ x, y, radius: this.type.radius, mass: this.type.mass, damping: this.type.linearDamping }));
    this.body.rotation = this.body.prevRotation = Math.random() * TAU; // spawn facing anywhere
    this.health = this.type.maxHealth;
    this.isActing = false; // committed to an ability (wind-up through recovery)
    this.holdAttacksUntil = -Infinity; // its AI starts no attack before then (an attack of its own still playing out)
    this.parryStunned = false; // set and cleared by the ability that was parried (see `stunned`)
    this.stunUntil = -Infinity; // stunned from outside (stun) until then
    this.flashUntil = -Infinity;
    this.hurtAt = -Infinity;
    this.flashing = false;
    this.lastHitDir = null; // direction of the latest hit, so the death bursts along the killing blow
    this.summoned = false; // spawned from the spawn menu (World.summonEnemy)
    this.dying = null; // { at, nextSparkAt } while a slain guardian goes critical (see die)
    this.dyingFx = this.type.isChaser ? { ...DEATH_FX.guardian.dying, ...this.type.dying } : null; // how: its type's own, if it has one
    this.dyingWhite = false; // blinking white while dying
    this.pace = 1; // × its speed: a guardian losing patience (GuardianRage)
    this.rageGlow = null; // the red haze it smoulders in meanwhile, made when first needed
    this.passive = null; // a passive ability of its own under way (the Weaver's weave): its AI stands back meanwhile
    this.detonated = false; // a Nova bursting: its supernova is its death's look (FlareAbility)
    this.tether = null; // the light binding it to its twin (the Binary's, tether.js), while there is one
    this.widowed = false; // its twin gone (a pair's, see Tether.widow)
    this.lair = null; // its life in the wall, which does its moving (a Moray's, WallLurkAbility)
    this.afterimage = null; // the ghost repeating its every move (a Revenant's, AfterimageAbility)
    this.crawler = null; // its long body and how it crawls (a Centipede's, CentipedeCrawlAbility)
    this.aloft = false; // up out of reach (a Carillon about to drop, DropAbility): nothing can hit it
    // A shield it holds up ahead (its type's `guard`, the Bulwark's): blows from within its
    // arc glance off, unless it's broken off its arm (until `brokenUntil`).
    const G = this.type.guard;
    this.guard = G ? { cos: Math.cos((G.arcDeg * Math.PI) / 360), brokenUntil: -Infinity } : null;

    this.buildView();
    this.abilities = new Map();
    // Its attacks, which its AI picks from, and its passives, which go off on their own.
    for (const { ability } of [...this.type.ai.attacks, ...(this.type.ai.passives ?? [])]) {
      if (!this.abilities.has(ability)) this.abilities.set(ability, createAbility(this, ABILITIES[ability]));
    }
    this.ai = new EnemyAI(this, this.type.ai);
    this.attackFx = new EnemyAttackFx(this, this.silhouette);
    const Rig = RIGS[this.visual.rig];
    this.rig = Rig ? new Rig(this) : null; // held weapons, posed by the attacks
    this.stunMark = new StunMark(this);
  }

  get damage() { return this.type.damage; }
  // What its hits and death spray: its type's colour, or the colour its rig shows just now.
  get hitColor() { return this.rig?.hue ?? this.visual.hitColor ?? this.type.hitColor; }
  // Who it hunts: the player, or a decoy standing in for them (World.quarry). Blows it takes
  // still come from the player itself.
  get player() { return this.world.quarry; }

  // Stunned by a parry (the abilities set and clear it) or from outside, whichever lasts longer.
  get stunned() { return this.parryStunned || this.world.time < this.stunUntil; }
  set stunned(on) { this.parryStunned = on; }

  // Stunned from outside (Anchor's shockwave) for `duration`, or longer if it already was:
  // whatever it was winding up or striking with is called off.
  stun(duration) {
    if (this.dead || this.dying) return;
    for (const a of this.abilities.values()) a.interrupt();
    this.isActing = false;
    this.body.stop();
    this.stunUntil = Math.max(this.stunUntil, this.world.time + duration);
    this.lair?.struck(this.world.livePlayer?.body.pos ?? this.body.pos);
  }

  buildView() {
    const v = this.visual;
    this.view = new Container();
    if (v.kind === 'sprite') {
      this.voidSprite = new Sprite(tex[v.void]);
      this.outline = new Sprite(tex[v.outline]);
      this.stars = new StarField(v.void, v.size, v.sparkleCount, v.sparkleColor);
      for (const s of [this.voidSprite, this.outline]) {
        s.anchor.set(0.5);
        s.width = s.height = v.size;
      }
      this.view.addChild(this.voidSprite, this.stars.container, this.outline);
      this.silhouette = { texture: tex[`${v.silhouette ?? v.outline}_white`], width: v.size, height: v.size };
    } else {
      const hex = this.hex = new Sprite(tex.hexFlat);
      hex.anchor.set(0.5);
      hex.width = v.width; hex.height = v.height;
      hex.tint = v.color;
      this.view.addChild(hex);
      this.silhouette = { texture: tex.hexFlat_white, width: v.width, height: v.height };
    }
    this.world.layers.enemies.addChild(this.view);
  }

  step(dt) {
    if (this.dying) { this.stepDying(); return; }
    for (const a of this.abilities.values()) a.step(dt);
    if (this.player) this.ai.step(dt);
  }

  afterPhysics() {
    for (const a of this.abilities.values()) a.afterPhysics();
  }

  // Whether it can't be aimed at just now (a Moray in the wall, a Carillon aloft): whatever
  // reaches a Moray still hits it, but nothing reaches a Carillon aloft (see takeDamage).
  get untargetable() { return this.aloft || (this.lair?.submerged ?? false); }

  // Its hurtbox in the world, if it's that long (a Moray's whole body).
  hurtOutline() { return this.lair?.outline() ?? null; }

  // Its hurtbox as capsules in the world, if it's that long and lithe (a Centipede's body).
  hurtCapsules() { return this.crawler?.hurtCapsules() ?? null; }

  // Where a blow from `p` lands: the nearest point of its hurtbox.
  closestPoint(p) { return closestOnHurtbox(this, p); }

  // Its outline (game/hurtbox.js): one its rig gives it just now, its type's, or with its
  // shield broken off, its guard's.
  get hurtbox() {
    if (this.rig?.hurtbox) return this.rig.hurtbox; // a shape its rig has it in just now (a Carillon toppled)
    return this.guard && !this.guardUp ? this.type.guard.hurtbox : this.type.hurtbox;
  }

  // Whether its shield is up: it has one, on its arm.
  get guardUp() { return !!this.guard && this.world.time >= this.guard.brokenUntil; }

  // Whether its shield turns a blow from `from`: it's up, and `from` lies within its arc ahead.
  guards(from) {
    if (!this.guardUp) return false;
    const b = this.body, dx = from.x - b.pos.x, dy = from.y - b.pos.y, l = Math.hypot(dx, dy);
    return l > 1e-6 && (dx * Math.cos(b.rotation) + dy * Math.sin(b.rotation)) / l >= this.guard.cos;
  }

  // Its guard broken: the shield flies off its arm, about `away`, and it's open all round
  // for its guard's `brokenTime`.
  breakGuard(away) {
    if (!this.guardUp) return;
    this.guard.brokenUntil = this.world.time + this.type.guard.brokenTime;
    this.rig?.fling(away);
    this.world.sound('guardBreak', this.body.pos, { pitch: this.type.sfxPitch });
  }

  // Whether one of its abilities turns a blow from `source` landing at `hitPoint` (its `deflect`).
  deflects(hitPoint, source) {
    for (const a of this.abilities.values()) if (a.deflect?.(hitPoint, source)) return true;
    return false;
  }

  // A blow from `source` turned by its shield at `hitPoint`: sparks fly back off it toward
  // the blow, with a flare of light and a ping (SHIELD.glance).
  glance(hitPoint, source) {
    const G = SHIELD.glance, w = this.world, { x, y } = hitPoint, back = Math.atan2(source.y - y, source.x - x);
    w.effects.burst(x, y, back, G.sparks);
    w.effects.burst(x, y, back, G.glints);
    const F = G.flare;
    w.deathFx.flare(tex.glint, x, y, Math.random() * TAU, { time: F.time, w0: F.size, h0: F.size, w1: F.size * F.grow, h1: F.size * F.grow, alpha: F.alpha, color0: 0xffffff, color1: F.color });
    w.sound('glance', hitPoint);
    this.rig?.glanced();
  }

  // `cause`: what dealt the hit (a DamageCause or an aspect id). Whether it landed: not if
  // it's already dead, or its shield turned it (a parry's counter always gets through).
  takeDamage(damage, hitPoint = null, source = null, cause = null) {
    if (this.dead || this.dying || this.aloft) return false;
    const p = this.world.livePlayer;
    source ??= p ? { ...p.body.pos } : { ...this.body.pos };
    hitPoint ??= { ...this.body.pos };
    // Turned aside on its own blade (a Ronin's riposte): nothing lands. Only the sword's blows.
    if (damage > 0 && cause === DamageCause.Attack && this.deflects(hitPoint, source)) return false;
    if (damage > 0 && cause !== DamageCause.Parry && this.guards(source)) {
      this.glance(hitPoint, source);
      return false;
    }
    if (damage > 0) this.onHurt(hitPoint, source);
    if (devFlags.noDamage) return true; // hits still land, they just don't hurt
    damage *= this.world.damageDealtMultiplier;
    this.health -= damage;
    if (damage > 0) this.world.events.enemyDamaged.emit(this, damage, cause);
    if (this.health <= 0) this.die(cause);
    return true;
  }

  // Damage that isn't a hit (a burn eating away at it): no flinch, flash or sound, and no
  // enemyDamaged, so nothing that counts hits counts it. Only a kill is announced.
  sap(damage, cause = null) {
    if (this.dead || this.dying || this.aloft || damage <= 0 || devFlags.noDamage) return;
    this.health -= damage * this.world.damageDealtMultiplier;
    if (this.health <= 0) this.die(cause);
  }

  onHurt(hitPoint, source) {
    this.flashUntil = this.world.time + this.type.flashDuration;
    this.lair?.struck(source);
    const b = this.body;
    let dir = { x: b.pos.x - source.x, y: b.pos.y - source.y };
    if (dir.x * dir.x + dir.y * dir.y < 0.0001) dir = { x: b.pos.x - hitPoint.x, y: b.pos.y - hitPoint.y };
    if (dir.x * dir.x + dir.y * dir.y < 0.0001) dir = fromAngle(b.rotation);
    dir = norm(dir);
    this.lastHitDir = dir;
    // Particles spray out of the far side of the body (a long one's, `sprayAtHit`, from where it was hit).
    const at = this.type.sprayAtHit ? hitPoint : b.pos, off = this.type.sprayAtHit ? this.type.particleOffset : b.radius + this.type.particleOffset;
    const x = at.x + dir.x * off, y = at.y + dir.y * off, angle = Math.atan2(dir.y, dir.x);
    this.world.effects.burst(x, y, angle, PARTICLES.enemyHit);
    this.world.effects.burst(x, y, angle, { ...PARTICLES.enemyHitTinted, color: this.hitColor });
    this.world.effects.burst(x, y, angle, { ...PARTICLES.enemyHitGore, color: this.hitColor });
    this.world.sound(this.world.adrenaline.isExalted ? 'hitExalted' : 'hit', b.pos, { pitch: this.type.sfxPitch });
    this.hurtAt = this.world.time;
  }

  // Straight away from `source`; a type knocked `alongBlow` goes along `along` instead, if
  // given (the way a swing was aimed).
  applyKnockback(force, source = null, along = null) {
    if (force <= 0 || this.dead || this.dying) return;
    const eff = force * (1 - this.type.knockbackResistance);
    if (eff <= 0) return;
    const b = this.body;
    source ??= this.world.livePlayer?.body.pos ?? b.pos;
    let dir = norm(this.type.alongBlow && along ? along : { x: b.pos.x - source.x, y: b.pos.y - source.y });
    if (dir.x === 0 && dir.y === 0) {
      const f = fromAngle(b.rotation);
      dir = { x: -f.x, y: -f.y };
    }
    // Cancel velocity heading into the hit so knockback always reads.
    const into = -(b.vel.x * dir.x + b.vel.y * dir.y);
    if (into > 0) { b.vel.x += dir.x * into; b.vel.y += dir.y * into; }
    b.addImpulse(dir.x * eff, dir.y * eff);
    this.ai.suppressMovementFor(this.type.knockbackMovementPause);
  }

  // A guardian doesn't burst at once: it stops dead and goes critical first (see
  // DEATH_FX.guardian.dying, under its type's `dying`), out of the fight and the enemy list, and bursts after.
  die(cause = null) {
    if (this.type.isChaser) this.startDying();
    else this.burst();
    this.world.events.enemyKilled.emit(this, cause);
  }

  startDying() {
    const { world, body } = this;
    this.ai.onDeath();
    for (const a of this.abilities.values()) a.dispose();
    this.abilities.clear();
    this.isActing = this.stunned = false;
    this.stunUntil = -Infinity;
    swapRemove(world.enemies, this);
    this.dying = { at: world.time, nextSparkAt: world.time };
    world.sound(this.dyingFx.sound, body.pos);
  }

  stepDying() {
    const D = this.dyingFx, w = this.world, b = this.body;
    b.stop();
    const k = clamp01((w.time - this.dying.at) / D.time);
    if (k >= 1) { this.burst(); return; }
    if (w.time >= this.dying.nextSparkAt) {
      this.dying.nextSparkAt = w.time + lerp(D.sparkEvery[0], D.sparkEvery[1], k);
      const a = Math.random() * TAU;
      w.effects.burst(b.pos.x + Math.cos(a) * b.radius, b.pos.y + Math.sin(a) * b.radius, a, { ...D.sparks, color: this.type.hitColor });
    }
  }

  burst() {
    const { world, body, type } = this;
    this.ai.onDeath();
    this.lair?.surface();
    if (!this.detonated) {
      world.deathFx.play(this, this.lastHitDir ?? fromAngle(body.rotation));
      world.sound(type.isChaser ? 'bossKill' : 'kill', body.pos, { pitch: type.isChaser ? 1 : type.sfxPitch });
    }
    this.rig?.onDeath();
    if (type.isChaser) world.shove(body.pos, DEATH_FX.guardian.push, this);
    if (type.isChaser && !this.summoned) world.guardianBurst(this);
    const drops = randInt(type.minAdrenalineDrops, type.maxAdrenalineDrops + 1);
    const offset = Math.random() * TAU; // popped out evenly around it (PICKUPS.launch)
    for (let i = 0; i < drops; i++) {
      world.add(new AdrenalineOrb(world, body.pos.x, body.pos.y)).launch(offset + ((i + Math.random() * 0.6 - 0.3) / drops) * TAU);
    }
    if (type.isChaser) world.add(new ChaserCore(world, body.pos.x, body.pos.y));
    this.destroy();
  }

  // Going critical: trembling, swelling, glowing and blinking white ever faster.
  renderDying(now, p) {
    const D = this.dyingFx, fx = this.attackFx, r = this.body.radius, color = this.type.hitColor;
    const e = Math.max(0, now - this.dying.at), k = clamp01(e / D.time), kk = k * k;
    const j = randInsideUnitCircle(), shake = lerp(D.tremble[0], D.tremble[1], kk) * r;
    this.view.position.set(p.x + j.x * shake, p.y + j.y * shake);
    this.view.scale.set(1 + D.swell * kk);
    // Blink phase: the integral of a linearly rising rate.
    const [b0, b1] = D.blink, phase = b0 * e + ((b1 - b0) * e * e) / (2 * D.time);
    this.dyingWhite = phase % 1 < D.blinkOn || k > 1 - D.whiteOut / D.time;
    const G = D.glow;
    fx.glow.visible = true;
    fx.glow.tint = color;
    fx.glow.alpha = lerp(G.alpha[0], G.alpha[1], k) * (this.dyingWhite ? 1 : 0.75);
    fx.glow.width = fx.glow.height = G.size * r * 2 * (1 + G.grow * kk);
    fx.tint.visible = true;
    fx.tint.tint = lerpColor(color, 0xffffff, k);
    fx.tint.alpha = D.heat * k;
  }

  render(alpha, dt, view) {
    const p = this.body.lerpPos(alpha);
    const visible = rectContainsCircle(view, p.x, p.y, this.body.radius * 2);
    const now = renderTime(this.world, alpha), rot = this.body.lerpRotation(alpha);
    this.view.visible = visible;
    this.view.position.set(p.x, p.y);
    this.view.rotation = rot;
    this.attackFx.render(now, p, rot, visible); // sets the view's scale for the attack's stretch
    if (!this.dying) { const s = this.squash(now); this.view.scale.x *= s; this.view.scale.y *= s; }
    this.renderRage(now, p, visible, dt);
    this.stunMark.render(now, p, visible, dt);
    if (this.dying) this.renderDying(now, p);
    this.rig?.render(now, dt);
    for (const a of this.abilities.values()) a.view?.render(now, alpha, dt); // after the rig, so a charge can sit on what it holds
    this.attackFx.renderCue(now, visible);
    if (!visible) return;
    this.setFlash(this.dying ? this.dyingWhite : this.world.time < this.flashUntil);
    if (!this.flashing) this.stars?.update(this.world.time);
  }

  // Struck: squashed, springing back with a wobble (ENEMY_HIT.squash).
  squash(now) {
    const S = ENEMY_HIT.squash, k = (now - this.hurtAt) / S.time;
    if (!(k >= 0 && k < 1)) return 1;
    return 1 - S.amount * (1 - k) ** 2 * Math.cos(k * S.wobble * TAU);
  }

  // A guardian losing patience smoulders: a red haze under it, pulsing faster and glowing
  // stronger, and embers rising off it, the faster it goes (GUARDIAN_RAGE).
  renderRage(now, p, visible, dt) {
    const R = GUARDIAN_RAGE, k = this.dying ? 0 : clamp01((this.pace - 1) / (R.max - 1));
    if (k <= 0 && !this.rageGlow) return;
    if (!this.rageGlow) {
      const g = this.rageGlow = new Sprite(tex.mist);
      g.anchor.set(0.5);
      g.blendMode = 'add';
      g.tint = R.embers.color;
      this.world.layers.telegraphs.addChild(g);
    }
    const g = this.rageGlow, r = this.body.radius;
    g.visible = visible && k > 0;
    if (!g.visible) return;
    const beat = 0.5 + 0.5 * Math.sin(now * lerp(R.glow.pulse[0], R.glow.pulse[1], k) * TAU);
    g.position.set(p.x, p.y);
    g.width = g.height = R.glow.size * r * (0.9 + 0.1 * beat);
    g.alpha = R.glow.alpha * Math.sqrt(k) * (0.6 + 0.4 * beat); // plain from the first, so a guardian picking up pace shows it
    if (dt > 0 && Math.random() < R.embers.rate * k * dt) {
      const a = Math.random() * TAU;
      this.world.effects.burst(p.x + Math.cos(a) * r * 0.8, p.y + Math.sin(a) * r * 0.8, -Math.PI / 2, R.embers);
    }
  }

  // Hit flash: swap to white silhouettes (no filter pass).
  setFlash(on) {
    if (on === this.flashing) return;
    this.flashing = on;
    const v = this.visual;
    if (this.hex) {
      this.hex.texture = on ? tex.hexFlat_white : tex.hexFlat;
      this.hex.tint = on ? 0xffffff : v.color;
      return;
    }
    this.voidSprite.texture = tex[on ? `${v.void}_white` : v.void];
    this.outline.texture = tex[on ? `${v.outline}_white` : v.outline];
    this.stars.container.visible = !on;
    this.rig?.setFlash(on);
  }

  dispose() {
    this.ai.releaseSlot();
    for (const a of this.abilities.values()) a.dispose();
    this.attackFx.destroy();
    this.rageGlow?.destroy();
    this.stunMark.destroy();
    this.rig?.destroy?.(); // a rig drawn outside the view
    this.world.physics.remove(this.body);
    this.view.destroy({ children: true });
  }
}
