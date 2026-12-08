// The Nihil's living parts and the whirlpools it opens (tuning in NIHIL; shapes, nihilBody.js).
//   NihilRig   its cloak, the starry void through its live shape, waving like cloth and
//              trailing behind it, dark mist drifting off it; hands of mist forming at random spots round
//              it as it drags itself along, and where it casts from (an ability's handPose),
//              none at rest; its great hand (NihilGrasp), with a smear over where it sweeps;
//              sinking into a whirlpool and coming out of one (an ability's riftLook).
//   RiftView   the whirlpools of its rift: where it goes in and, dim until it has, where it
//              comes out; each forming and deforming.
//   drawVortex a galactic whirlpool on the floor: spiral arms round a dark eye, specks drawn in.
// Cosmetic, but for the great hand's poses (graspPose), which its hitbox shares.
import { Container, Graphics, Sprite } from 'pixi.js';
import { DEATH_FX, NIHIL as N } from '../data/config.js';
import { clamp, clamp01, lerp, lerpColor, seededRandom, smoothStep01, TAU } from '../engine/math.js';
import { tex } from '../render/assets.js';
import { clearGraphics, Plume } from '../render/fx.js';
import { capeRadius, fingertip, handShape, hemPoints, mixHand, palmPoints, taper, wispPoints } from './nihilBody.js';

const DEG = Math.PI / 180;
// Its graphics are drawn this many times larger and scaled back down, so curves come out smooth.
export const U = 32;
const easeOut = (t) => 1 - (1 - t) ** 2;
const up = (pts) => pts.map((v) => v * U);

function graphics(parent, blend = 'normal', at = null) {
  const g = new Graphics();
  g.blendMode = blend;
  g.scale.set(1 / U);
  if (at === null) parent.addChild(g);
  else parent.addChildAt(g, at);
  return g;
}

function glowSprite(parent, tint) {
  const s = new Sprite(tex.mist);
  s.anchor.set(0.5);
  s.blendMode = 'add';
  s.tint = tint;
  s.visible = false;
  parent.addChild(s);
  return s;
}

// ── its great hand ─────────────────────────────────────────────────
// Where its great hand is on `side`, in its frame: drawn back as it grows out (`grow` 0 → 1 of
// the wind-up), or `t` seconds into its sweep of `time`.
export function graspReady(side, grow) {
  const G = N.grasp, k = easeOut(clamp01(grow)), phi = side * G.back.deg * DEG, r = lerp(0.45, G.back.r, k);
  return {
    x: Math.cos(phi) * r, y: Math.sin(phi) * r, rot: phi + side * lerp(-30, 10, k) * DEG,
    size: lerp(0.55, G.size, k), spread: lerp(0.8, 1.35, k), curl: lerp(0.2, 0.45, k), glow: k, side,
  };
}

export function graspPose(side, t, time) {
  const G = N.grasp, S = G.swing, u = easeOut(clamp01(t / time)), phi = side * lerp(S.from, S.to, u) * DEG;
  return { x: Math.cos(phi) * S.r, y: Math.sin(phi) * S.r, rot: phi + side * S.lag * DEG, size: G.size, spread: 1.3, curl: 0.35, glow: 1, side };
}

// The point `pose` reaches out to, and where along it the smear's inner edge lies.
const graspReach = (pose) => fingertip(handShape(pose));

// ── whirlpools ─────────────────────────────────────────────────────
// A whirlpool `R` round at (x, y), drawn into `glow` (added) and `ink`: `form` (0 → 1) grown in,
// `collapse` (0 → 1) unwound and flung out, fading; turned `turn` radians; `V` its look (NIHIL.rift
// or .maelstrom: its arms `armWidth` × r across, a `vein` down each `mix` of the way to white),
// `alpha` overall, `seed` its own.
export function drawVortex(glow, ink, x, y, R, { form = 1, collapse = 0, turn = 0, V, alpha = 1, seed = 0 }) {
  const fade = alpha * (1 - smoothStep01(collapse)), grown = easeOut(clamp01(form));
  if (fade <= 0.005 || grown <= 0.005) return;
  const r = R * lerp(0.3, 1, grown) * (1 + (V.fling ?? 0.4) * easeOut(collapse)), n = 18;
  ink.circle(x * U, y * U, r * V.eye * (1 - 0.7 * collapse) * U).fill({ color: 0x020006, alpha: 0.92 * fade });
  for (let i = 0; i < V.arms; i++) {
    const base = (TAU * i) / V.arms + turn, wind = V.windings * TAU * (1 - 0.75 * collapse) * lerp(0.4, 1, grown), pts = [];
    for (let j = 0; j < n; j++) {
      const s = j / (n - 1), rho = r * (V.eye * 0.6 + (1 - V.eye * 0.6) * s), a = base + wind * (1 - s);
      pts.push({ x: x + Math.cos(a) * rho, y: y + Math.sin(a) * rho });
    }
    const w = (u) => r * (V.armWidth ?? 0.34) * Math.sin(Math.PI * clamp01(u * 1.05)) ** 0.8;
    const arm = up(taper(pts, 0, 0, w)), color = V.colors[i % V.colors.length];
    glow.poly(arm).fill({ color, alpha: V.alpha * fade });
    glow.poly(up(taper(pts, 0, 0, (u) => w(u) * 0.28))).fill({ color: lerpColor(color, 0xffffff, V.vein?.mix ?? 0.55), alpha: (V.vein?.alpha ?? 0.45) * fade });
  }
  // Specks drawn in down it.
  const rand = seededRandom(seed);
  for (let k = 0; k < V.stars; k++) {
    const p = (rand() + turn * 0.09 * (0.6 + rand() * 0.8)) % 1, rho = r * (1 - p), a = rand() * TAU + turn * 1.3 + (1 - p) * 2.4;
    glow.circle((x + Math.cos(a) * rho) * U, (y + Math.sin(a) * rho) * U, lerp(0.025, 0.05, rand()) * U).fill({ color: 0xf0e6ff, alpha: Math.sin(Math.PI * p) * fade });
  }
}

// ── its rift's whirlpools ──────────────────────────────────────────
// Of its rift (`ability.rift`: from, to, startAt, sinkAt, goneAt, riseAt, endAt, seed): where it
// goes in forms through its wind-up and deforms once it's in; where it comes out forms with it,
// dim until it has gone in, and deforms as it comes out.
export class RiftView {
  constructor(ability) {
    this.ability = ability;
    const layer = ability.world.layers.telegraphs;
    this.halos = [glowSprite(layer, N.rift.glow.color), glowSprite(layer, N.rift.glow.color)];
    this.glow = graphics(layer, 'add');
    this.ink = graphics(layer);
    // Mist drawn into the one and a nebula flung out of the other: dark on the floor, its glow over all.
    this.dark = new Plume(layer, tex.mist, { blendMode: 'normal', drag: N.rift.drag });
    this.light = new Plume(ability.world.layers.fx, tex.mist, { blendMode: 'add', drag: N.rift.drag });
    this.lastNow = null;
    this.pullDebt = 0;
  }

  render(now) {
    const r = this.ability.rift, V = N.rift, dt = clamp(now - (this.lastNow ?? now), 0, 0.1);
    this.lastNow = now;
    clearGraphics(this.glow);
    clearGraphics(this.ink);
    for (const h of this.halos) h.visible = false;
    if (r && now < r.goneAt) this.pull(this.ability.phase === 'windup' ? this.ability.enemy.body.pos : r.from, r, now, dt);
    this.dark.update(dt);
    this.light.update(dt);
    if (!r || now >= r.endAt + V.collapse) return;
    const turn = (t) => V.spin * (t - r.startAt) + V.spin * 0.6 * Math.max(0, t - r.sinkAt);
    const into = { form: clamp01((now - r.startAt) / Math.max(1e-3, r.sinkAt - r.startAt)), collapse: clamp01((now - r.goneAt) / V.collapse), alpha: 1 };
    const out = {
      form: clamp01((now - r.startAt) / Math.max(1e-3, r.goneAt - r.startAt)),
      collapse: clamp01((now - r.riseAt) / (r.endAt - r.riseAt + V.collapse)),
      alpha: now < r.goneAt ? V.dim : 1,
    };
    const e = this.ability.enemy, from = this.ability.phase === 'windup' ? e.body.pos : r.from; // under it until it sinks
    [[from, into, 1], [r.to, out, -1]].forEach(([at, s, dir], i) => {
      drawVortex(this.glow, this.ink, at.x, at.y, V.r, { ...s, turn: dir * turn(now), V, seed: r.seed + i });
      const h = this.halos[i], k = easeOut(s.form) * (1 - s.collapse) * s.alpha;
      h.visible = k > 0.01;
      h.position.set(at.x, at.y);
      h.width = h.height = V.r * V.glow.size * (1 + 0.4 * s.collapse);
      h.alpha = V.glow.alpha * k;
    });
  }

  // Mist drawn swirling into the whirlpool it's going into, faster as it sinks.
  pull(at, r, now, dt) {
    const P = N.rift.pull, k = now < r.sinkAt ? smoothStep01((now - r.startAt) / Math.max(1e-3, r.sinkAt - r.startAt)) : 1 + P.sinking;
    this.pullDebt += P.rate * k * dt;
    for (; this.pullDebt >= 1; this.pullDebt--) {
      const a = Math.random() * TAU, l = N.rift.r * lerp(P.from[0], P.from[1], Math.random()), c = Math.cos(a), s = Math.sin(a), sp = P.speed * lerp(0.7, 1.3, Math.random());
      const o = { x: at.x + c * l, y: at.y + s * l, vx: (-c + -s * P.swirl) * sp, vy: (-s + c * P.swirl) * sp, size: lerp(...P.size, Math.random()), life: P.life };
      if (Math.random() < P.glow) this.light.spawn({ ...o, color: P.light, fade: P.dark, alpha: P.lightAlpha, grow: 0.5 });
      else this.dark.spawn({ ...o, color: P.dark, fade: P.dark, alpha: P.alpha, grow: 0.6 });
    }
  }

  // As it sinks in: the floor caving into the whirlpool behind it.
  cave(at) {
    const w = this.ability.world, C = N.rift.cave;
    w.camera.shake(C.shake.duration, C.shake.strength, C.shake.frequency);
    w.deathFx.flare(tex.ring, at.x, at.y, 0, { time: C.ring.time, w0: C.ring.from, h0: C.ring.from, w1: C.ring.to, h1: C.ring.to, alpha: C.ring.alpha, color0: C.ring.color, fade: 0.6 });
  }

  // As it comes out: bursting open, rings racing out, a flash, a nebula flung out all round.
  burst(at) {
    const w = this.ability.world, B = N.rift.burst;
    w.camera.shake(B.shake.duration, B.shake.strength, B.shake.frequency);
    for (const ring of B.rings) w.deathFx.flare(tex.ring, at.x, at.y, 0, { delay: ring.delay, time: ring.time, w0: ring.from, h0: ring.from, w1: ring.to, h1: ring.to, alpha: ring.alpha, color0: 0xffffff, color1: ring.color, fade: 1.5 });
    const F = B.flash;
    w.deathFx.flare(tex.mist, at.x, at.y, 0, { time: F.time, w0: F.from, h0: F.from, w1: F.to, h1: F.to, alpha: F.alpha, color0: 0xffffff, color1: F.color, fade: 1.3 });
    const M = B.nebula;
    for (let i = 0; i < M.count; i++) {
      const a = Math.random() * TAU, sp = lerp(...M.speed, Math.random()), l = Math.random() * 0.6;
      const o = { x: at.x + Math.cos(a) * l, y: at.y + Math.sin(a) * l, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, size: lerp(...M.size, Math.random()), life: lerp(...M.life, Math.random()), grow: M.grow };
      if (i % 2) this.light.spawn({ ...o, color: M.colors[i % M.colors.length], fade: M.dark, alpha: M.lightAlpha });
      else this.dark.spawn({ ...o, color: M.dark, fade: M.fade, alpha: M.alpha });
    }
    w.effects.burst(at.x, at.y, 0, B.dust);
  }

  destroy() {
    this.glow.destroy();
    this.ink.destroy();
    for (const h of this.halos) h.destroy();
    this.dark.destroy();
    this.light.destroy();
  }
}

// ── its body ───────────────────────────────────────────────────────
// Soft puffs of mist, as many as are asked for each frame (begin, put…, end), from a pool.
class MistPool {
  constructor(parent, blend, at) {
    this.container = new Container();
    parent.addChildAt(this.container, at);
    this.blend = blend;
    this.sprites = [];
    this.used = 0;
  }

  begin() { this.used = 0; }

  put(x, y, size, tint, alpha, rotation = 0) {
    if (alpha <= 0.003 || size <= 0) return;
    let s = this.sprites[this.used];
    if (!s) {
      s = new Sprite(tex.mist);
      s.anchor.set(0.5);
      s.blendMode = this.blend;
      this.container.addChild(s);
      this.sprites.push(s);
    }
    this.used++;
    s.visible = true;
    s.position.set(x, y);
    s.width = s.height = size;
    s.rotation = rotation;
    s.tint = tint;
    s.alpha = Math.min(1, alpha);
  }

  end() { for (let i = this.used; i < this.sprites.length; i++) this.sprites[i].visible = false; }

  destroy() { if (!this.container.destroyed) this.container.destroy({ children: true }); }
}

export class NihilRig {
  constructor(enemy) {
    this.enemy = enemy;
    const v = enemy.view, w = enemy.world, layer = w.layers.enemies;
    this.hem = graphics(v, 'normal', 0); // under its cloth: the soft edge of it
    // Its cloth: the starry void (its sprite and stars) showing only through its live shape.
    this.cloth = new Container();
    v.addChildAt(this.cloth, v.getChildIndex(enemy.voidSprite));
    this.cloth.addChild(enemy.voidSprite, enemy.stars.container, enemy.attackFx.tint); // its wind-up tint in its cloth's shape too
    this.folds = graphics(this.cloth, 'normal', 1); // over its void, under its stars
    this.clothMask = graphics(v);
    this.cloth.mask = this.clothMask;
    // Its hands, under it: a faint ink of each, the black mist on it, the purple and white through
    // it, the glow in a casting palm; the smear over all of it.
    let at = layer.getChildIndex(v);
    this.ink = graphics(layer, 'normal', at++);
    this.dark = new MistPool(layer, 'normal', at++);
    this.light = new MistPool(layer, 'add', at++);
    this.palms = [0, 1].map(() => {
      const s = glowSprite(layer, N.hands.castGlow);
      layer.addChildAt(s, at++);
      return s;
    });
    this.smear = graphics(layer, 'add');
    const floor = w.layers.telegraphs;
    this.mist = new Plume(floor, tex.mist, { blendMode: 'normal', drag: 1.4 });
    this.smoke = new Plume(floor, tex.mist, { blendMode: 'normal', drag: 2, lift: 0.3 });
    this.smokeGlow = new Plume(floor, tex.mist, { blendMode: 'add', drag: 2, lift: 0.3 });
    this.cast = [1, -1].map((side) => ({ side, cur: null, presence: 0, seed: Math.random() * 100 }));
    this.grips = []; // { x, y, rot, size, side, seed, born }
    this.nextGripAt = 0;
    this.mistDebt = 0;
    this.smokeDebt = 0;
    this.flashing = false;
  }

  get world() { return this.enemy.world; }

  // A point in its frame → the world, through its view as placed.
  toWorld(p) { return this.enemy.attackFx.toWorld(p); }

  // A pose in its frame → the world.
  poseToWorld(p) {
    const v = this.enemy.view, q = this.toWorld(p);
    return { ...p, x: q.x, y: q.y, rot: p.rot + v.rotation, size: p.size * Math.abs(v.scale.x) };
  }

  // After EnemyAttackFx has placed and posed the enemy's view for render time `now`.
  render(now, dt) {
    const e = this.enemy, v = e.view;
    dt = Math.max(0, dt ?? 0);
    let rift = null;
    for (const a of e.abilities.values()) rift = a.riftLook?.(now) ?? rift;
    if (rift) {
      v.scale.set(v.scale.x * rift.scale, v.scale.y * rift.scale);
      v.rotation += rift.spin;
    }
    v.scale.set(v.scale.x * N.scale, v.scale.y * N.scale); // all of it, and its hands with it
    const hidden = rift ? rift.scale <= 0.02 : e.aloft; // sinking in and coming out, it shows as the rift scales it
    const shown = v.visible && !hidden;
    if (hidden) v.visible = false;
    this.drawHem(now);
    clearGraphics(this.ink);
    clearGraphics(this.smear);
    this.dark.begin();
    this.light.begin();
    for (const p of this.palms) p.visible = false;
    if (shown && !e.dying) {
      this.drawGrips(now, dt);
      this.drawCast(now, dt);
      for (const a of e.abilities.values()) if (a.sweep) this.drawSmear(a.sweep, now);
    } else {
      this.grips.length = 0;
      for (const h of this.cast) { h.presence = 0; h.cur = null; }
    }
    this.dark.end();
    this.light.end();
    this.driftMist(now, dt, shown);
    for (const p of [this.mist, this.smoke, this.smokeGlow]) p?.update(dt);
  }

  // The hem, in its frame: rippling, trailing the way it isn't going.
  drawHem(now) {
    const b = this.enemy.body, H = N.hem, c = Math.cos(-b.rotation), s = Math.sin(-b.rotation);
    const drift = { x: c * b.vel.x - s * b.vel.y, y: s * b.vel.x + c * b.vel.y }, g = this.hem, color = this.flashing ? 0xffffff : H.fill;
    clearGraphics(g);
    g.poly(up(hemPoints(now, drift, H.haze.grow))).fill({ color, alpha: H.haze.alpha }); // a soft edge
    const billow = [], pts = hemPoints(now, drift, 1, billow), cloth = up(pts);
    g.poly(cloth).fill({ color, alpha: H.fillAlpha });
    clearGraphics(this.clothMask);
    this.clothMask.poly(cloth).fill({ color: 0xffffff });
    clearGraphics(this.folds);
    if (!this.flashing) this.drawFolds(pts, billow);
  }

  // The light on its cloth, from the waves in it: lighter running out to where it billows, darker
  // in between and toward its hem; in wedges from its middle to its hem, banded to fade in soft.
  drawFolds(pts, billow) {
    const S = N.hem.shade, g = this.folds, n = pts.length / 2, step = S.every, bands = S.bands;
    for (let i = 0; i < n; i += step) {
      const j = (i + step) % n, b = (billow[i] + billow[j]) / 2;
      const ax = pts[2 * i], ay = pts[2 * i + 1], bx = pts[2 * j], by = pts[2 * j + 1];
      for (let k = 0; k + 1 < bands.length; k++) {
        const f0 = bands[k], f1 = bands[k + 1], quad = up([ax * f0, ay * f0, ax * f1, ay * f1, bx * f1, by * f1, bx * f0, by * f0]), out = (k + 1) / (bands.length - 1);
        const dark = S.hem[k] + Math.max(0, -b) * S.darkAlpha * out, light = Math.max(0, b) * S.lightAlpha * Math.sin(Math.PI * out);
        if (dark > 0.005) g.poly(quad).fill({ color: S.dark, alpha: Math.min(1, dark) });
        if (light > 0.005) g.poly(quad).fill({ color: S.light, alpha: light });
      }
    }
  }

  // As it drags itself along, a hand of mist forms now and then at a random spot round it, grips
  // where it formed as it hauls itself past, and comes apart.
  drawGrips(now, dt) {
    const e = this.enemy, b = e.body, G = N.hands.grip, speed = Math.hypot(b.vel.x, b.vel.y);
    if (speed <= N.hands.showSpeed || e.isActing) this.nextGripAt = Math.min(this.nextGripAt, now);
    else if (now >= this.nextGripAt && this.grips.length < G.max) {
      this.spawnGrip(now, Math.atan2(b.vel.y, b.vel.x));
      this.nextGripAt = now + lerp(G.every[0], G.every[1], Math.random());
    }
    this.grips = this.grips.filter((g) => now - g.born < G.life && now >= g.born);
    for (const g of this.grips) {
      const age = now - g.born, form = easeOut(clamp01(age / G.form)), gone = clamp01((age - (G.life - G.fade)) / G.fade);
      const hold = smoothStep01(clamp01(age / (G.life - G.fade)));
      const pose = {
        x: g.x, y: g.y, rot: g.rot, side: g.side, size: g.size * lerp(0.55, 1, form) * (1 + 0.2 * gone),
        spread: lerp(1.35, 1.05, form) + 0.25 * gone, curl: lerp(0.05, G.clutch, hold) * (1 - 0.5 * gone),
      };
      this.drawWisp(pose, form * (1 - gone), now, g.seed, dt, gone);
    }
  }

  // A spot out past its hem within `spreadDeg` of `heading`, clear of walls and of its other hands:
  // the wrist there, the hand reaching on out.
  spawnGrip(now, heading) {
    const b = this.enemy.body, G = N.hands.grip;
    for (let tries = 0; tries < 6; tries++) {
      const a = heading + (Math.random() * 2 - 1) * G.spreadDeg * DEG, edge = capeRadius(a - b.rotation) * N.hem.out * N.scale;
      const r = edge + lerp(G.out[0], G.out[1], Math.random());
      const q = this.shortOfWalls({ x: b.pos.x + Math.cos(a) * r, y: b.pos.y + Math.sin(a) * r });
      if (Math.hypot(q.x - b.pos.x, q.y - b.pos.y) < edge * 0.8) continue; // a wall right by it
      if (this.grips.some((g) => Math.hypot(g.x - q.x, g.y - q.y) < 0.7)) continue;
      this.grips.push({
        x: q.x, y: q.y, rot: a + (Math.random() - 0.5) * 0.6, side: Math.random() < 0.5 ? -1 : 1,
        size: lerp(G.size[0], G.size[1], Math.random()) * N.scale, seed: Math.random() * 100, born: now,
      });
      return;
    }
  }

  // Each hand it casts with (an ability's handPose, in its frame): forming out of mist where it's
  // held, easing after the pose, coming apart once it's let go.
  drawCast(now, dt) {
    const e = this.enemy, H = N.hands;
    for (const hand of this.cast) {
      let pose = null;
      for (const a of e.abilities.values()) pose = a.handPose?.(hand.side, now) ?? pose;
      hand.presence += ((pose ? 1 : 0) - hand.presence) * (1 - Math.exp(-dt / H.presence));
      if (pose?.snap) hand.presence = 1;
      if (pose) {
        const target = this.poseToWorld(pose);
        hand.cur = !hand.cur || pose.snap || hand.presence < 0.05 ? target : mixHand(hand.cur, target, 1 - Math.exp(-dt / H.ease));
      }
      if (hand.presence < 0.02 || !hand.cur) {
        if (!pose) hand.cur = null;
        continue;
      }
      const k = smoothStep01(hand.presence), p = hand.cur;
      this.drawWisp({ ...p, size: p.size * lerp(0.6, 1, k) }, k, now, hand.seed, dt, pose ? 0 : 1 - k);
      const glow = (p.glow ?? 0) * k;
      if (glow > 0.01) {
        const palm = handShape(p).palm, s = this.palms[hand.side > 0 ? 0 : 1];
        s.visible = true;
        s.position.set(palm.x, palm.y);
        s.width = s.height = palm.rx * 2 * N.palmGlow.size * (0.9 + 0.1 * Math.sin(now * 23));
        s.alpha = N.palmGlow.alpha * glow;
      }
    }
  }

  // `q`, or as far toward it from its middle as the floor goes, a hand's breadth short of the wall.
  shortOfWalls(q) {
    const b = this.enemy.body, dx = q.x - b.pos.x, dy = q.y - b.pos.y, l = Math.hypot(dx, dy);
    if (l < 1e-6) return q;
    const reach = Math.min(l, Math.max(0, this.enemy.world.physics.rayLength(b.pos.x, b.pos.y, dx / l, dy / l, l + N.hands.wallGap) - N.hands.wallGap));
    return { x: b.pos.x + (dx / l) * reach, y: b.pos.y + (dy / l) * reach };
  }

  // One hand of mist posed `pose` (in the world), `alpha` of the way there: a faint ink of its
  // shape, black mist swirling along it, purple and a little white through it, a wisp of it back
  // to its hem, smoke curling off it (more as it comes apart, `gone`).
  drawWisp(pose, alpha, now, seed, dt, gone = 0) {
    if (alpha <= 0.01) return;
    const W = N.wisp, P = W.puff, shape = handShape(pose), fl = this.flashing, ink = fl ? 0xffffff : W.ink;
    this.ink.poly(up(palmPoints(shape.palm))).fill({ color: ink, alpha: W.inkAlpha * alpha });
    for (const f of shape.fingers) this.ink.poly(up(taper(f.pts, f.width[0] * 0.8, f.width[1]))).fill({ color: ink, alpha: W.inkAlpha * alpha });
    const pts = wispPoints(shape);
    pts.forEach((q, i) => {
      const ph = seed + i * 1.73, j = q.w * P.jitter;
      const x = q.x + Math.sin(now * P.swirl + ph) * j, y = q.y + Math.cos(now * P.swirl * 0.8 + ph * 1.3) * j;
      this.dark.put(x, y, q.w * P.size, fl ? 0xffffff : P.color, P.alpha * alpha, ph);
      if (i % W.purple.every === 0) {
        const x2 = q.x + Math.cos(now * P.swirl * 0.7 + ph) * j * 2, y2 = q.y + Math.sin(now * P.swirl * 0.9 + ph) * j * 2;
        this.light.put(x2, y2, q.w * W.purple.size, W.purple.color, W.purple.alpha * alpha * (0.7 + 0.3 * Math.sin(now * 5 + ph)), ph);
      }
      if (q.tip || i === 0 || i % W.white.every === 0) this.light.put(x, y, q.w * W.white.size * (i === 0 ? 0.6 : 1), W.white.color, W.white.alpha * alpha * (q.tip ? 1 : 0.6), ph);
    });
    this.drawTrail(pose, shape, alpha, now, seed);
    this.emitSmoke(pts, alpha, dt, gone);
  }

  // A wisp of mist from a hand's wrist back to its hem, thinning as it goes.
  drawTrail(pose, shape, alpha, now, seed) {
    const T = N.wisp.trail, v = this.enemy.view, c = v.position, dx = pose.x - c.x, dy = pose.y - c.y, l = Math.hypot(dx, dy);
    const a = Math.atan2(dy, dx), r = capeRadius(a - v.rotation) * 0.85 * Math.abs(v.scale.x), w = shape.palm.ry;
    if (l <= r) return;
    const ca = Math.cos(a), sa = Math.sin(a);
    for (let i = 1; i <= T.puffs; i++) {
      const u = i / (T.puffs + 1), d = lerp(l, r, u), wob = Math.sin(now * 4 + seed + i * 1.3) * w * 0.4;
      const x = c.x + ca * d - sa * wob, y = c.y + sa * d + ca * wob, size = w * 2 * lerp(T.size[0], T.size[1], u);
      this.dark.put(x, y, size, this.flashing ? 0xffffff : N.wisp.puff.color, T.alpha * alpha * (1 - 0.5 * u), seed + i);
      if (i % 2) this.light.put(x, y, size * 1.3, N.wisp.purple.color, N.wisp.purple.alpha * 0.7 * alpha * (1 - u), seed + i);
    }
  }

  // Smoke curling off a hand (`pts` from wispPoints), black and a little purple.
  emitSmoke(pts, alpha, dt, gone) {
    const S = N.wisp.smoke;
    if (!this.smoke || dt <= 0) return;
    this.smokeDebt += dt * lerp(S.rate, S.fadeRate, gone) * alpha;
    while (this.smokeDebt >= 1) {
      this.smokeDebt--;
      const q = pts[Math.floor(Math.random() * pts.length)], a = Math.random() * TAU, sp = S.speed * lerp(0.4, 1.2, Math.random());
      const o = {
        x: q.x, y: q.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, grow: 1.8, sway: 0.5,
        size: lerp(S.size[0], S.size[1], Math.random()) * Math.min(2, 0.5 + q.w * 8), life: lerp(S.life[0], S.life[1], Math.random()),
      };
      this.smoke.spawn({ ...o, color: S.color, fade: S.fade, alpha: S.alpha });
      if (Math.random() < 0.5) this.smokeGlow.spawn({ ...o, color: S.glow, fade: 0x000000, alpha: S.glowAlpha });
    }
  }

  // A see-through smear trailing its great hand as it sweeps (`sweep`: side, at, time it swept,
  // full time of its sweep): over the last `trail` of the way it went, from its fingertips
  // `depth` of the way in to its wrist, brightest at the hand, fading to nothing behind.
  drawSmear(sweep, now) {
    const S = N.grasp.smear, e = now - sweep.at, fade = 1 - clamp01((e - sweep.time) / S.life);
    if (e <= 0 || fade <= 0) return;
    const swept = clamp01(e / sweep.time), from = Math.max(0, swept - S.trail), full = sweep.full ?? sweep.time;
    const outer = [], inner = [];
    for (let i = 0; i <= S.samples; i++) {
      const pose = graspPose(sweep.side, sweep.time * lerp(from, swept, i / S.samples), full), tip = graspReach(pose);
      outer.push(this.toWorld(tip));
      inner.push(this.toWorld({ x: lerp(tip.x, pose.x, S.depth), y: lerp(tip.y, pose.y, S.depth) }));
    }
    for (let i = 0; i < S.samples; i++) {
      const u = (i + 0.5) / S.samples, alpha = S.alpha * fade * Math.pow(u, S.falloff) * smoothStep01(clamp01(u / S.tail));
      const o0 = outer[i], o1 = outer[i + 1], i0 = inner[i], i1 = inner[i + 1];
      this.smear.poly([o0.x * U, o0.y * U, o1.x * U, o1.y * U, i1.x * U, i1.y * U, i0.x * U, i0.y * U]).fill({ color: S.color, alpha });
    }
  }

  // Dark mist drifting off its hem (more as it walks).
  driftMist(now, dt, shown) {
    const e = this.enemy, b = e.body, M = N.mist;
    if (!shown || e.dying || dt <= 0 || !this.mist) return;
    const walking = Math.hypot(b.vel.x, b.vel.y) > N.hands.showSpeed;
    this.mistDebt += dt * (walking ? M.walkRate : M.rate);
    while (this.mistDebt >= 1) {
      this.mistDebt--;
      const a = Math.random() * TAU, r = capeRadius(a) * lerp(0.8, 1.05, Math.random()), q = this.toWorld({ x: Math.cos(a) * r, y: Math.sin(a) * r });
      const out = a + b.rotation;
      this.mist.spawn({ x: q.x, y: q.y, vx: Math.cos(out) * M.speed - b.vel.x * 0.2, vy: Math.sin(out) * M.speed - b.vel.y * 0.2,
        size: lerp(M.size[0], M.size[1], Math.random()), life: lerp(M.life[0], M.life[1], Math.random()), color: M.color, fade: M.fade, alpha: M.alpha, grow: 1.6, sway: 0.6 });
    }
  }

  // Where the parry cue flashes for an attack that doesn't say: its front.
  cuePoints() { return [{ x: this.enemy.body.radius, y: 0 }]; }

  setFlash(on) { this.flashing = on; }

  // Its cloak comes apart into mist; violet sparks fly.
  onDeath() {
    const e = this.enemy, b = e.body, M = N.mist;
    if (!this.mist) return;
    for (let i = 0; i < 34; i++) {
      const a = Math.random() * TAU, sp = lerp(1, 4, Math.random());
      this.mist.spawn({ x: b.pos.x + Math.cos(a) * 0.6 * N.scale, y: b.pos.y + Math.sin(a) * 0.6 * N.scale, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        size: lerp(0.6, 1.3, Math.random()), life: lerp(0.6, 1.1, Math.random()), color: M.color, fade: M.fade, alpha: 0.8, grow: 2 });
    }
    this.world.effects.burst(b.pos.x, b.pos.y, Math.random() * TAU, N.deathSparks);
    const D = DEATH_FX.enemy.pop;
    this.world.deathFx.flare(tex.mist, b.pos.x, b.pos.y, 0, { time: D.time * 2, w0: 1.5, h0: 1.5, w1: 4.5, h1: 4.5, alpha: 0.8, color0: 0xffffff, color1: e.type.hitColor, fade: 1.5 });
    this.lingerMist();
  }

  // Its mist and smoke play out on their own once it's gone.
  lingerMist() {
    const plumes = [this.mist, this.smoke, this.smokeGlow].filter(Boolean);
    this.mist = this.smoke = this.smokeGlow = null;
    let left = 1.4;
    const tick = () => {
      left -= 1 / 60;
      const live = plumes.filter((p) => !p.container.destroyed);
      for (const p of live) p.update(1 / 60);
      if (left > 0 && live.length) requestAnimationFrame(tick);
      else for (const p of live) p.destroy();
    };
    requestAnimationFrame(tick);
  }

  destroy() {
    for (const g of [this.hem, this.ink, this.smear, ...this.palms]) if (!g.destroyed) g.destroy();
    this.dark.destroy();
    this.light.destroy();
    for (const p of [this.mist, this.smoke, this.smokeGlow]) p?.destroy();
  }
}
