// Shotgun: replaces the player's sword (AspectController.weapon) with a double-barreled shotgun
// that's never itself drawn, only what it does. A shot strikes everything in a cone ahead at
// once, throws out pellets that fly on until they meet something, and kicks the player back. Two
// shots, then it reloads: the spent shells jump out of the player and new ones drop in. A parry
// fires a shot of its own, a moment later, from where it connected, bigger the longer the parry
// streak. The slot key throws a chain hook that bites into the first thing it meets and hauls
// the player to it (ChainHook, src/aspects/chainHook.js).
import { Container, MeshSimple, Sprite } from 'pixi.js';
import { Aspect } from './aspect.js';
import { ChainHook } from './chainHook.js';
import { Entity } from '../game/entity.js';
import { DamageCause } from '../game/damage.js';
import { clamp01, fromAngle, lerp, norm, randRange, randSign, TAU } from '../engine/math.js';
import { FIXED_DT, FX, PLAYER, WALL_IMPACT } from '../data/config.js';
import { anims, tex } from '../render/assets.js';
import { Plume } from '../render/fx.js';
import { RING_RADIUS } from '../render/sprites/combat.js';
import { BLAST_ART } from '../render/sprites/aspects/shotgun.js';
import { hurtByPoly, hurtBySegment } from '../game/hurtbox.js';

const DEG = Math.PI / 180;
const pick = ([min, max]) => randRange(min, max);
const easeOut = (t) => 1 - (1 - t) ** 3;
const WALL_GIVE = 0.6; // a shot still strikes what's this far behind a wall's face (a Moray in it)

export const alive = (t) => !!t && !t.dead && !t.dying;
// Everything a shot or the hook can land on just now.
export const targets = (w) => [...w.enemies, ...w.props].filter((t) => alive(t) && !t.aloft);

// The first of `list` met going from → to, `r` either side, or null. Threads in the way are cut
// in passing, for `damage`.
export function firstStruck(list, from, to, r, damage) {
  const dir = norm({ x: to.x - from.x, y: to.y - from.y });
  let best = null, bestD = Infinity;
  for (const t of list) {
    if (!hurtBySegment(t, from.x, from.y, to.x, to.y, r)) continue;
    const p = t.closestPoint(from);
    if (t.isThread) { t.takeDamage(damage, p, from); continue; }
    const d = (p.x - from.x) * dir.x + (p.y - from.y) * dir.y;
    if (d < bestD) { best = t; bestD = d; }
  }
  return best;
}

export class ShotgunAspect extends Aspect {
  constructor(player, data) {
    super(player, data);
    this.loaded = data.barrels; // shots left before it's empty
    this.spent = 0; // shells fired and still in the gun
    this.reloading = 0; // seconds since the last shot, while a barrel is empty
    this.incoming = 0; // new shells set off into the player so far, this reload
    this.lastShotAt = -Infinity;
    this.shot = null; // the shot under way (see shotFrom)
    this.pelletShot = null; // whose pellet is striking, this instant
    this.charges = []; // parries' shots about to go off: { at, angle, level, born, fireAt, glow, ring, muzzles }
    this.hook = null; // the ChainHook, while it's out
    this.hookReadyAt = 0;

    const { fx, player: layer, telegraphs, debris } = player.world.layers;
    this.blastLayer = fx.addChild(new Container());
    this.chargeLayer = fx.addChild(new Container());
    this.airLayer = layer.addChild(new Container()); // shells in the air
    this.floorLayer = debris.addChild(new Container()); // and come down
    this.blasts = []; // { view, layers, t }: the cones being shown
    this.shells = []; // the shells being shown (see renderShells)
    this.smoke = new Plume(telegraphs, tex.mist, { drag: 3.2 });
    this.embers = new Plume(fx, tex.glint, { drag: 3 });
  }

  // The HUD: the hook's cooldown on its key, and the shells loaded.
  get cooldownFraction() { return this.hook ? 1 : clamp01((this.hookReadyAt - this.now) / this.data.hook.cooldown); }
  get counter() { return this.player.aspects.attack.hold ? null : this.loaded; } // none to count when it never runs dry

  // Any kill, its own too, readies the hook again.
  get hearsOwnKills() { return true; }
  onEnemyKilled() { this.hookReadyAt = 0; }

  refreshCooldown() {
    this.hookReadyAt = 0;
    if (this.loaded < this.data.barrels) this.snapShut();
  }

  // ── the cone ─────────────────────────────────────────────────────
  // A shot from `origin` along `angle`, its cone (`poly`) `scale` times the usual size.
  // `struck`: the enemies it's struck, cone or pellets.
  shotFrom(origin, angle, scale = 1) {
    const C = this.data.cone, c = Math.cos(angle), s = Math.sin(angle), n = 8;
    const at = (x, y) => ({ x: origin.x + (x * c - y * s) * scale, y: origin.y + (x * s + y * c) * scale });
    const rim = Array.from({ length: n + 1 }, (_, i) => {
      const a = lerp(-1, 1, i / n) * C.halfDeg * DEG;
      return at(Math.cos(a) * C.reach, Math.sin(a) * C.reach);
    });
    return { origin, angle, poly: [at(0, -C.root), ...rim, at(0, C.root)], struck: new Set() };
  }

  // The shot under way, or one fired now.
  get aimed() {
    if (this.player.attacking && this.shot) return this.shot;
    const f = this.player.aim;
    return this.shotFrom({ ...this.player.body.pos }, Math.atan2(f.y, f.x));
  }

  // Whether `shot` reaches `t`: in its cone, with no wall between.
  reaches(shot, t) {
    if (!hurtByPoly(t, shot.poly)) return false;
    const o = shot.origin, p = t.closestPoint(o), d = Math.hypot(p.x - o.x, p.y - o.y);
    return d <= WALL_GIVE || this.world.physics.rayLength(o.x, o.y, (p.x - o.x) / d, (p.y - o.y) / d, d) >= d - WALL_GIVE;
  }

  // ── attacking (see Aspect) ───────────────────────────────────────
  get canAttack() { return this.loaded > 0; }
  attackPoly() { return this.aimed.poly; }
  attackReaches(t) { return this.reaches(this.aimed, t); }
  get attackOrigin() { return { ...this.aimed.origin }; }
  repeats(enemy, cause) {
    const shot = cause === DamageCause.Attack ? this.aimed : cause === this.data.id ? this.pelletShot : null;
    return !!shot?.struck.has(enemy);
  }

  onSwing() {
    const p = this.player, d = this.data, f = p.attackFacing;
    const shot = this.shot = this.shotFrom({ ...p.body.pos }, Math.atan2(f.y, f.x));
    const held = p.aspects.attack.hold; // fired on and on (Zephyr): never reloading, a shell out with every shot
    this.spent++;
    if (held) this.flipSpent();
    else {
      this.loaded--;
      this.reloading = 0;
      this.lastShotAt = this.now;
      this.dropIncoming();
    }
    this.blast(shot.origin, shot.angle);
    this.firePellets(shot, d.pellets.count, p.attackDamage * d.pellets.attackShare);
    const kick = d.recoil.speed * (held ? d.held.recoil : 1);
    p.shove(-f.x * kick, -f.y * kick, d.recoil.time);
    this.tally(1);
  }

  onHitEnemy(enemy, hitPoint) {
    const { angle, struck } = this.aimed;
    struck.add(enemy);
    this.world.effects.burst(hitPoint.x, hitPoint.y, angle, this.data.fx.blast.hit);
  }

  // `shot`'s pellets, `count` of them, one at random in each even slice of the cone.
  firePellets(shot, count, damage, scale = 1) {
    const { origin, angle } = shot, d = this.data, half = d.cone.halfDeg * DEG;
    for (let i = 0; i < count; i++) {
      const a = angle + lerp(-half, half, (i + randRange(0.1, 0.9)) / count), v = fromAngle(a);
      const out = this.world.physics.rayLength(origin.x, origin.y, v.x, v.y, d.pellets.from); // not through a wall they're up against
      this.world.add(new Pellet(this, shot, { x: origin.x + v.x * out, y: origin.y + v.y * out }, a, damage, scale));
    }
  }

  // ── parrying ─────────────────────────────────────────────────────
  onParry(_attack, contact) {
    const f = this.player.parryFacing;
    const light = (texture) => this.chargeLayer.addChild(new Sprite({ texture, anchor: 0.5, blendMode: 'add', visible: false }));
    this.charges.push({
      at: { x: contact.x, y: contact.y }, angle: Math.atan2(f.y, f.x),
      level: Math.max(0, Math.min(this.player.parryStreak, PLAYER.parry.comboMax) - 1),
      born: this.now, fireAt: this.now + this.data.parry.delay,
      glow: light(tex.mist), ring: light(tex.ring), muzzles: [light(tex.glint), light(tex.glint)],
    });
    this.world.sound('shotgunPrime', contact);
  }

  // A parry's shot going off: a cone and pellets out of the spot it connected at.
  fireCharge({ at, angle, level }) {
    const d = this.data, w = this.world, S = d.parry.perStreak, scale = 1 + S.scale * level;
    const back = d.pellets.from * 0.8 * scale; // so the cone's muzzle is at the spot itself
    const origin = { x: at.x - Math.cos(angle) * back, y: at.y - Math.sin(angle) * back };
    const shot = this.shotFrom(origin, angle, scale);
    const mult = w.adrenaline.damageMultiplier * this.player.buffs.damageMultiplier;
    const damage = (d.parry.damage + S.damage * level) * mult;
    this.blast(origin, angle, scale, level);
    w.sound('shotgunBlast', at, { pitch: 0.94 ** (level + 1), volume: 1 + 0.07 * level });
    for (const t of targets(w)) {
      if (!this.reaches(shot, t)) continue;
      const hitPoint = t.closestPoint(origin);
      shot.struck.add(t);
      if (t.takeDamage(damage, hitPoint, origin, d.id) === false || t.isProp) continue; // turned by a shield
      if (!t.dead) t.applyKnockback(d.attack.enemyKnockbackForce * scale, origin, fromAngle(angle));
      w.effects.playOnce(anims.hit_impact, hitPoint.x, hitPoint.y, angle, FX.hitImpactSize * scale, d.fx.hot);
      w.effects.burst(hitPoint.x, hitPoint.y, angle, d.fx.blast.hit);
    }
    this.firePellets(shot, d.pellets.count + S.pellets * level, d.parry.damage * d.pellets.attackShare * mult, scale);
    this.tally(1);
  }

  // ── the chain hook ───────────────────────────────────────────────
  tryActivate() {
    const p = this.player;
    if (this.hook || this.now < this.hookReadyAt || p.reeledBy || p.death) return false;
    this.hookReadyAt = this.now + this.data.hook.cooldown;
    this.hook = this.world.add(new ChainHook(this, p.aim));
    this.world.sound('hookThrow');
    return true;
  }

  // Moving themselves some other way lets go of it.
  onDash() { this.hook?.letGo(); }
  onBlink() { this.hook?.letGo(); }

  // ── reloading ────────────────────────────────────────────────────
  step(dt) {
    while (this.charges.length && this.now >= this.charges[0].fireAt) {
      const c = this.charges.shift();
      for (const s of [c.glow, c.ring, ...c.muzzles]) s.destroy();
      this.fireCharge(c);
    }
    const d = this.data, R = d.reload;
    if (this.loaded >= d.barrels) return;
    // Pulling the trigger on empty barrels: a dry click.
    if (this.loaded === 0 && this.world.input.wasPressed('attack') && this.now - this.lastShotAt > 0.1) this.world.sound('shotgunEmpty');
    this.reloading += dt / this.player.buffs.cooldownMultiplier;
    if (this.spent > 0 && this.reloading >= (this.loaded > 0 ? R.topUp : R.eject)) this.eject();
    const need = d.barrels - this.loaded, first = R.load.length - need; // a lone shell comes in on the last one's beat
    while (this.incoming < need && this.reloading >= R.load[first + this.incoming]) this.loadShell();
    if (this.reloading >= R.time) this.snapShut();
  }

  // The gun broken open.
  eject() {
    this.flipSpent();
    this.world.sound('shotgunOpen');
  }

  // The spent shells jump out over the player's shoulders.
  flipSpent() {
    const S = this.data.fx.shell, O = S.out, p = this.player.body.pos, f = this.player.aim, back = Math.atan2(-f.y, -f.x);
    for (let i = 0; i < this.spent; i++) {
      const side = this.spent > 1 ? (i ? 1 : -1) : randSign();
      const a = back + side * (O.deg + randRange(-O.spreadDeg, O.spreadDeg)) * DEG, v = pick(O.speed);
      this.addShell('shotgun_spent', {
        x: p.x, y: p.y, z: 0.15, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: pick(O.up),
        rot: Math.random() * TAU, spin: side * pick(O.spin), age: -0.05 * i, landed: false,
      });
    }
    this.spent = 0;
  }

  // A new shell pops up beside the player, tumbles and drops in.
  loadShell() {
    const f = this.player.aim, side = this.incoming++ % 2 ? -1 : 1;
    this.addShell('shotgun_shell', { loading: true, age: 0, rot: 0, side, angle: Math.atan2(f.y, f.x) + side * pick(this.data.fx.shell.load.deg) * DEG });
  }

  // Shells on their way in as the other barrel is fired: gone.
  dropIncoming() {
    this.incoming = 0;
    for (const s of this.shells) if (s.loading) s.dropped = true;
  }

  // Loaded and closed.
  snapShut() {
    this.loaded = this.data.barrels;
    this.spent = this.reloading = this.incoming = 0;
    const F = this.data.fx.astral, R = this.data.fx.shell.ready, p = this.player.body.pos;
    this.world.deathFx.flare(tex.ring, p.x, p.y, 0, {
      time: R.time, w0: R.from / RING_RADIUS, h0: R.from / RING_RADIUS, w1: R.to / RING_RADIUS, h1: R.to / RING_RADIUS,
      alpha: R.alpha, color0: F.hot, color1: F.color,
    });
    this.world.sound('shotgunClose');
  }

  addShell(name, s) {
    s.light = this.floorLayer.addChild(new Sprite({ texture: tex.mist, anchor: 0.5, tint: this.data.fx.astral.color, blendMode: 'add', visible: false }));
    s.dustDebt = 0;
    s.sprite = this.airLayer.addChild(new Sprite({ texture: tex[name], anchor: 0.5, visible: false }));
    s.unit = this.data.fx.shell.size / s.sprite.texture.width;
    this.shells.push(s);
  }

  // ── the look ─────────────────────────────────────────────────────
  // The cone filling with fire, `scale` its size, out of `origin`: light at the muzzle, sparks,
  // embers and smoke blown out through it, and a jolt. A streak's (`level`) goes off grander.
  blast(origin, angle, scale = 1, level = 0) {
    const w = this.world, F = this.data.fx, B = F.blast, half = this.data.cone.halfDeg;
    const view = this.blastLayer.addChild(new Container());
    view.position.set(origin.x, origin.y);
    view.rotation = angle;
    const fan = this.blastFan(origin, angle, scale), tint = this.player.view.swingTint;
    const lit = this.player.aspects.identity?.glow?.color ?? tint; // the player's blows gone black (the Black Rose): its light still shows
    const layer = (opts) => Object.assign(view.addChild(new MeshSimple({ texture: anims.shotgun_blast[0], ...fan })), opts);
    this.blasts.push({ view, t: 0, layers: [layer({ tint }), layer({ tint: lit, blendMode: 'add' })] });

    const f = fromAngle(angle), out = this.data.pellets.from * scale, mx = origin.x + f.x * out, my = origin.y + f.y * out;
    const fl = B.flash, fs = fl.size * scale;
    w.deathFx.flare(tex.mist, mx, my, 0, { time: fl.time, w0: fs, h0: fs, w1: fs * fl.grow, h1: fs * fl.grow, alpha: fl.alpha, color0: 0xffffff, color1: F.color });
    w.effects.burst(mx, my, angle, { ...B.sparks, count: Math.round(B.sparks.count * scale), speed: B.sparks.speed * scale, coneDeg: half });
    for (let i = 0; i < B.embers.count * scale; i++) {
      const a = angle + randRange(-half, half) * DEG, v = pick(B.embers.speed) * scale;
      this.embers.spawn({ x: mx, y: my, vx: Math.cos(a) * v, vy: Math.sin(a) * v, size: pick(B.embers.size), life: pick(B.embers.life), alpha: B.embers.alpha, color: F.hot, fade: F.ember });
    }
    this.puff({ x: mx, y: my }, angle, B.smoke.count * scale, scale);
    if (level > 0) {
      // A shockwave rolling out, and rays tearing out along the cone, more the longer the streak.
      const R = B.streak, r1 = (R.ring * (1 + 0.35 * level) * scale) / RING_RADIUS;
      w.deathFx.flare(tex.ring, mx, my, 0, { time: 0.22 + 0.05 * level, w0: r1 * 0.3, h0: r1 * 0.3, w1: r1, h1: r1, alpha: 0.4 + 0.12 * level, color0: F.hot, color1: F.color });
      for (let i = 0; i < level * R.rays; i++) {
        const a = angle + randRange(-half, half) * DEG, len = this.data.cone.reach * scale * pick(R.length);
        w.deathFx.flare(tex.spark, mx, my, a, { time: randRange(0.2, 0.35), w0: len * 0.3, h0: 0.5 * scale, w1: len, h1: 0, color0: F.hot, color1: F.color, anchorX: 0.14 });
      }
    }
    w.camera.shakeAtLeast({ ...B.shake, strength: B.shake.strength * scale * (1 + 0.15 * level) });
  }

  // Smoke blown out from `at` along `angle`.
  puff(at, angle, count, scale = 1) {
    const S = this.data.fx.blast.smoke, half = this.data.cone.halfDeg;
    for (let i = 0; i < count; i++) {
      const a = angle + randRange(-half, half) * DEG, v = pick(S.speed) * scale;
      this.smoke.spawn({ x: at.x, y: at.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, size: pick(S.size) * scale, life: pick(S.life), alpha: S.alpha, grow: S.grow, color: S.color, fade: S.fade });
    }
  }

  // The mesh the blast's art is drawn on: a fan over all of it from just behind the muzzle,
  // each ray cut a little way into the first wall it meets, so the fire stops at walls. In the
  // blast's own frame (aiming along +x), the art flipped over at random so two don't look stamped.
  blastFan(origin, angle, scale) {
    const A = BLAST_ART, n = 32, flip = randSign(), ph = this.world.physics;
    const vertices = [], uvs = [], indices = [];
    const push = (x, y) => {
      vertices.push(x * scale, y * scale);
      uvs.push((x - A.x0) / A.size, 0.5 + (flip * y) / A.size);
    };
    push(A.apex, 0);
    for (let i = 0; i <= n; i++) {
      const a = lerp(-1, 1, i / n) * A.fanDeg * DEG, c = Math.cos(a), s = Math.sin(a), dir = fromAngle(angle + a);
      const skip = -A.apex / c, aside = s * skip * scale; // walls only count from level with the origin on
      const clear = ph.rayLength(origin.x - Math.sin(angle) * aside, origin.y + Math.cos(angle) * aside, dir.x, dir.y, (A.fan - skip) * scale);
      const r = Math.min(A.fan, skip + (clear + 0.2) / scale);
      push(A.apex + c * r, s * r);
      if (i) indices.push(0, i, i + 1);
    }
    return { vertices: new Float32Array(vertices), uvs: new Float32Array(uvs), indices: new Uint32Array(indices) };
  }

  render(alpha, dt) {
    this.renderBlasts(dt);
    this.renderCharges(this.now - (1 - alpha) * FIXED_DT);
    this.renderShells(this.player.body.lerpPos(alpha), dt);
    this.smoke.update(dt);
    this.embers.update(dt);
  }

  renderBlasts(dt) {
    const frames = anims.shotgun_blast, { time, glare } = this.data.fx.blast;
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const b = this.blasts[i], t = b.t / time;
      if (t >= 1) {
        b.view.destroy({ children: true });
        this.blasts.splice(i, 1);
        continue;
      }
      for (const m of b.layers) m.texture = frames[Math.floor(t * frames.length)];
      b.layers[1].alpha = glare * (1 - t);
      b.t += dt; // after it's shown, so its first frame always is
    }
  }

  renderCharges(now) {
    const F = this.data.fx, C = F.charge;
    const place = (s, x, y, size, alpha, tint) => {
      s.visible = true;
      s.position.set(x, y);
      s.width = s.height = size;
      s.alpha = alpha;
      s.tint = tint;
    };
    for (const c of this.charges) {
      const t = clamp01((now - c.born) / (c.fireAt - c.born)), k = 1 + this.data.parry.perStreak.scale * c.level, { x, y } = c.at;
      place(c.glow, x, y, C.glow * k * (0.5 + 0.5 * t), 0.7 * t * t, F.color);
      place(c.ring, x, y, (lerp(C.ring.from, C.ring.to, t * t) * k) / RING_RADIUS, C.ring.alpha * t, F.hot);
      c.muzzles.forEach((s, i) => {
        const side = i ? 1 : -1, off = side * C.apart * k;
        place(s, x - Math.sin(c.angle) * off, y + Math.cos(c.angle) * off, lerp(C.size[0], C.size[1], t * t) * k, 0.4 + 0.6 * t, F.hot);
        s.rotation = c.angle + side * t * Math.PI * 0.5;
      });
    }
  }

  // Shells: spent ones thrown up, tumbling, bouncing on the floor and fading where they lie; new
  // ones dropping into the player, wherever they've moved to.
  renderShells(at, dt) {
    const S = this.data.fx.shell, loadTime = this.data.reload.loadTime * this.player.buffs.cooldownMultiplier;
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.age += dt;
      if (s.age < 0) continue;
      if (s.loading && !s.dropped) this.renderLoading(s, at, loadTime, dt);
      else if (!s.loading) this.renderSpent(s, dt);
      if (!s.dropped && s.age < (s.loading ? loadTime : S.life)) continue;
      s.sprite.destroy();
      s.light.destroy();
      this.shells.splice(i, 1);
      if (s.loading && !s.dropped) this.shellIn(at);
    }
  }

  // A shell `z` off the floor: lifted and enlarged over the light it casts there, shedding
  // stardust as it goes, more as it fades.
  placeShell(s, x, y, z, scale, alpha, dt) {
    const F = this.data.fx, { dust: D, light: G } = F.shell;
    s.sprite.visible = s.light.visible = true;
    s.sprite.position.set(x, y - z);
    s.sprite.rotation = s.rot;
    s.sprite.scale.set(s.unit * scale * (1 + 0.45 * z));
    s.sprite.alpha = alpha;
    s.light.position.set(x, y);
    s.light.width = G.size * scale;
    s.light.height = G.size * 0.7 * scale;
    s.light.alpha = (G.alpha * alpha) / (1 + z);
    const moving = s.loading || !s.landed || Math.hypot(s.vx, s.vy) > 0.3;
    s.dustDebt += (alpha < 1 ? D.fading : moving ? D.rate : 0) * dt;
    for (; s.dustDebt >= 1; s.dustDebt--) {
      const o = randRange(-0.18, 0.18);
      this.embers.spawn({
        x: x + Math.cos(s.rot) * o, y: y - z + Math.sin(s.rot) * o, vx: randRange(-D.speed, D.speed), vy: randRange(-D.speed, D.speed),
        size: pick(D.size), life: pick(D.life), alpha: D.alpha, color: F.astral.hot, fade: F.astral.color,
      });
    }
  }

  renderSpent(s, dt) {
    const S = this.data.fx.shell, ph = this.world.physics;
    s.vz -= S.gravity * dt;
    s.z += s.vz * dt;
    if (s.z <= 0) {
      s.z = 0;
      if (s.vz < -0.9) { // bounces, with a tink
        this.world.sound('shellDrop', s, { volume: s.landed ? 0.4 : 1 });
        s.vz *= -S.bounce;
        s.vx *= 0.6; s.vy *= 0.6; s.spin *= 0.55;
      } else { // rolls to rest
        const drag = Math.exp(-9 * dt);
        s.vz = 0;
        s.vx *= drag; s.vy *= drag; s.spin *= drag;
      }
      if (!s.landed) { s.landed = true; this.floorLayer.addChild(s.sprite); }
    }
    const nx = s.x + s.vx * dt, ny = s.y + s.vy * dt;
    if (ph.isWall(Math.floor(nx), Math.floor(s.y))) s.vx *= -0.5; else s.x = nx;
    if (ph.isWall(Math.floor(s.x), Math.floor(ny))) s.vy *= -0.5; else s.y = ny;
    s.rot += s.spin * dt;
    this.placeShell(s, s.x, s.y, s.z, 1, clamp01((S.life - s.age) / S.fade), dt);
  }

  renderLoading(s, at, time, dt) {
    const L = this.data.fx.shell.load, t = clamp01(s.age / time), dir = fromAngle(s.angle), r = L.from * (1 - t ** 2.2);
    s.rot = s.angle + Math.PI + s.side * L.turns * TAU * (1 - easeOut(t)); // tumbling round to point in as it drops
    this.placeShell(s, at.x + dir.x * r, at.y + dir.y * r, L.height * Math.sin(Math.PI * t ** 0.8), easeOut(clamp01(t / 0.3)) * (1 - 0.35 * clamp01((t - 0.8) / 0.2)), 1, dt);
  }

  // A new shell has dropped in.
  shellIn(at) {
    const F = this.data.fx.astral, G = this.data.fx.shell.load.flash;
    this.world.deathFx.flare(tex.mist, at.x, at.y, 0, { time: G.time, w0: G.size, h0: G.size, w1: G.size * G.grow, h1: G.size * G.grow, alpha: G.alpha, color0: F.hot, color1: F.color });
    this.world.sound('shellLoad');
  }

  dispose() {
    this.hook?.destroy();
    for (const l of [this.blastLayer, this.chargeLayer, this.airLayer, this.floorLayer]) l.destroy({ children: true });
    this.smoke.destroy();
    this.embers.destroy();
  }
}

// A pellet: a bright streak flying straight on until it meets an enemy, a prop or a wall.
class Pellet extends Entity {
  // One of `shot`'s, first seen at `from`; whatever's between there and where the shot was fired
  // from is struck at once.
  constructor(aspect, shot, from, angle, damage, scale) {
    const w = aspect.world, F = aspect.data.fx;
    super(w);
    this.aspect = aspect;
    this.shot = shot;
    this.data = aspect.data.pellets;
    this.damage = damage;
    this.angle = angle;
    this.dir = fromAngle(angle);
    this.speed = pick(this.data.speed);
    this.pos = { ...from };
    this.prev = { ...from };
    this.born = { ...from };
    this.origin = shot.origin; // until its first step
    this.expiresAt = w.time + this.data.lifetime;
    const P = F.pellet;
    this.streaks = [[F.color, 1], [0xffffff, P.core]].map(([tint, k]) => {
      // The spark's streak ends 0.86 along its texture.
      const s = new Sprite({ texture: tex.spark, anchor: { x: 0.84, y: 0.5 }, blendMode: 'add', tint, rotation: angle, visible: false });
      s.height = P.width * k * scale;
      w.layers.fx.addChild(s);
      return { s, length: P.length * k * scale };
    });
  }

  step(dt) {
    const w = this.world, d = this.data, F = this.aspect.data.fx.pellet;
    if (w.time >= this.expiresAt) { this.destroy(); return; }
    const from = this.origin ?? this.pos;
    const along = Math.hypot(this.pos.x - from.x, this.pos.y - from.y) + this.speed * dt;
    const clear = w.physics.rayLength(from.x, from.y, this.dir.x, this.dir.y, along);
    const to = { x: from.x + this.dir.x * clear, y: from.y + this.dir.y * clear };
    const t = firstStruck(targets(w), from, to, d.hitRadius, this.damage);
    this.origin = null;
    if (t) {
      const hitPoint = t.closestPoint(from);
      this.aspect.pelletShot = this.shot;
      const landed = t.takeDamage(this.damage, hitPoint, from, this.aspect.data.id) !== false;
      this.aspect.pelletShot = null;
      this.shot.struck.add(t);
      if (landed && !t.isProp) {
        if (!t.dead) t.applyKnockback(d.enemyKnockbackForce, from, this.dir);
        w.effects.playOnce(anims.hit_impact, hitPoint.x, hitPoint.y, this.angle, FX.hitImpactSize * F.impact, F.hit.color);
      }
      this.end(hitPoint, F.hit);
      return;
    }
    this.prev = this.pos;
    this.pos = to;
    if (clear < along) {
      w.stirWall(to.x, to.y, WALL_IMPACT.attack);
      this.end(to, F.wall);
    }
  }

  // Gone at `at`: a flash, and sparks thrown back the way it came.
  end(at, sparks) {
    const F = this.aspect.data.fx, f = F.pellet.flash;
    this.world.effects.burst(at.x, at.y, this.angle + Math.PI, sparks);
    this.world.deathFx.flare(tex.mist, at.x, at.y, 0, { time: f.time, w0: f.size, h0: f.size, w1: f.size * f.grow, h1: f.size * f.grow, alpha: f.alpha, color0: F.hot, color1: F.color });
    this.destroy();
  }

  render(alpha) {
    if (this.origin) return;
    const x = lerp(this.prev.x, this.pos.x, alpha), y = lerp(this.prev.y, this.pos.y, alpha);
    const flown = Math.hypot(x - this.born.x, y - this.born.y); // it doesn't trail back past the muzzle
    for (const { s, length } of this.streaks) {
      s.visible = true;
      s.position.set(x, y);
      s.width = Math.min(length, 0.15 + flown * 1.4);
    }
  }

  dispose() { for (const { s } of this.streaks) s.destroy(); }
}
