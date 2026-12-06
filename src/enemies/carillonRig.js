// The Carillon's bell, posed every frame (tuning in CARILLON; pieces, CARILLON_ART). From
// above it's rings: its lip (the enemy's own outline and void), the dark mouth inside and
// the dome over it. Tilting it slides the lip one way and the dome the other, opening the
// mouth between them with the star it rings with hanging there; it can tilt any way. Idle it
// sways and now and then hums; moving, it swings on its yoke like a hanging bell, its lip
// lagging as it sets off and swinging on past as it stops. It tilts back to peal and swings
// through with each wave, back between; rocks harder and harder to toll; trembles as it hums
// echoes; rocks off-key when stunned. To drop it rises (growing, drawn over the player), its
// shadow and the crush's edge on the floor under it, then lies toppled on its side, its whole
// shape and its star showing, rocking to rest, until it rights itself (struck where it lies
// meanwhile: `hurtbox`). Faint rings of its hum spread round it. Dying, it cracks.
// Cosmetic, but for its toppled hurtbox: the attacks hit where they are, whatever it shows.
import { Container, Graphics, Sprite } from 'pixi.js';
import { CARILLON as C } from '../data/config.js';
import { clamp01, dist, lerp, lerpColor, seededRandom, smoothStep01, TAU } from '../engine/math.js';
import { tex } from '../render/assets.js';
import { clearGraphics } from '../render/fx.js';
import { CARILLON_ART as A } from '../render/sprites/enemies/carillon.js';

// Its marks are drawn this many times larger and scaled back down, so circles come out round.
const U = 32;
const progress = (a, now) => clamp01((now - a.phaseStartedAt) / Math.max(1e-3, a.phaseEndsAt - a.phaseStartedAt));

function piece(name, size, parent, blendMode = 'normal') {
  const s = new Sprite(tex[name]);
  s.anchor.set(0.5);
  s.width = s.height = size;
  s.blendMode = blendMode;
  parent.addChild(s);
  return s;
}

function marks(layer, blendMode = 'add') {
  const g = new Graphics();
  g.blendMode = blendMode;
  g.scale.set(1 / U);
  layer.addChild(g);
  return g;
}

export class CarillonRig {
  constructor(enemy) {
    this.enemy = enemy;
    const v = enemy.view, w = enemy.world;
    const find = (type) => [...enemy.abilities.values()].find((a) => a.data.type === type);
    this.peal = find('peal');
    this.toll = find('toll');
    this.drop = find('bellDrop');
    this.echo = find('echo');
    // Over its lip (the enemy's void, stars, outline and wind-up tint), from the bottom: its
    // mouth, its star, its dome (and the dome's wind-up warmth); then on its side, hidden
    // until it topples; then its cracks.
    // Each at its own scale: their textures aren't all drawn at the same resolution.
    this.lip = [enemy.voidSprite, enemy.outline, enemy.attackFx.tint].map((sprite) => ({ sprite, scale: sprite.scale.x }));
    this.mouth = piece('carillon_mouth', A.mouthSize, v);
    this.mouthScale = this.mouth.scale.x;
    this.starGlow = piece('mist', 1, v, 'add');
    this.starGlow.tint = C.gold;
    this.star = piece('glint', 1, v, 'add');
    this.star.tint = C.pale;
    this.dome = piece('carillon_dome', A.domeSize, v);
    this.domeScale = this.dome.scale.x;
    this.domeWarm = piece('carillon_dome_white', A.domeSize, v);
    this.side = new Container();
    this.sideVoid = piece('carillon_side_void', A.sideSize, this.side);
    this.sideOutline = piece('carillon_side', A.sideSize, this.side);
    v.addChild(this.side);
    this.cracks = new Graphics();
    this.cracks.blendMode = 'add';
    this.cracks.scale.set(1 / U);
    v.addChild(this.cracks);
    this.floor = marks(w.layers.zones); // the crush's edge, its hum
    this.shadow = marks(w.layers.telegraphs, 'normal');
    this.tilt = 0; // its attack's tilt, along its facing
    this.swing = { x: 0, y: 0, vx: 0, vy: 0 }; // its swing on its yoke as it moves, in the world
    this.phase = Math.random() * TAU; // its sway's
    this.lastNow = null;
    this.stunAt = -Infinity; // when it was last stunned
    this.wasStunned = false;
    this.lying = 0; // how far it lies on its side: 0 upright, 1 toppled
    this.toppledAt = null; // when it last fell over (null while upright)
    this.hull = null; // its hurtbox toppled, for the way it lies (`hullFor`)
    this.hullFor = null;
    this.humAt = 0;
    this.crackLines = null; // made as it starts dying
    this.flashing = false;
  }

  get world() { return this.enemy.world; }

  // After EnemyAttackFx (and the dying pose) has placed and posed the enemy's view.
  render(now) {
    const e = this.enemy, v = e.view, step = this.lastNow === null ? 0 : Math.max(0, now - this.lastNow);
    this.lastNow = now;
    if (e.stunned && !this.wasStunned) this.stunAt = now;
    this.wasStunned = e.stunned;
    if (!e.dying) {
      this.tilt = lerp(this.tilt, this.targetTilt(now), 1 - Math.exp(-step / C.tilt.ease));
      this.lying = this.lyingAt(now);
      this.swingOnYoke(step);
    }
    this.lift(now, v);
    this.pose(now, v);
    this.drawFloor(now, v);
    this.drawCracks(now);
    if (!e.dying && v.visible) this.hum();
  }

  // Where it's tilting: -1 back … 1 toward its facing.
  targetTilt(now) {
    const e = this.enemy, S = C.swing;
    if (e.stunned) {
      const since = now - this.stunAt;
      return C.stun.amount * Math.exp(-since * C.stun.decay) * Math.sin(since * C.stun.rate * TAU);
    }
    // Pealing: back through the wind-up, through with each wave, back again between them, and
    // rocking to rest after the last.
    const s = this.peal;
    if (s?.phase === 'windup') return S.back * smoothStep01(progress(s, now));
    const since = s ? now - s.rungAt : Infinity;
    if (since >= 0 && since < S.whip) return S.through * (1 - (1 - since / S.whip) ** 2);
    if (since >= S.whip && s.more) return lerp(S.through, S.back, smoothStep01((since - S.whip) / (s.gap - S.whip)));
    if (since >= S.whip && since < S.settle) {
      const k = since - S.whip;
      return S.through * Math.exp(-k * S.damp) * Math.cos(k * S.wobble * TAU) * (1 - smoothStep01(since / S.settle));
    }
    const t = this.toll;
    if (t?.phase === 'windup') {
      const k = progress(t, now), el = now - t.phaseStartedAt, R = C.rock;
      return lerp(R.amount[0], R.amount[1], k * k) * Math.sin(TAU * (R.rate[0] * el + ((R.rate[1] - R.rate[0]) * el * el) / (2 * t.data.windUpTime)));
    }
    return C.sway.amount * Math.sin(now * C.sway.rate * TAU + this.phase);
  }

  // How far it lies on its side: after its drop lands, through to its last moments, righting
  // itself over its recovery's last `rise`.
  lyingAt(now) {
    if (!this.down) { this.toppledAt = null; return 0; }
    this.toppledAt ??= now;
    const d = this.drop;
    if (d.phase === 'active') return 1;
    return smoothStep01(clamp01((d.phaseEndsAt - now) / C.topple.rise));
  }

  // Whether it lies toppled after its drop.
  get down() {
    const p = this.drop?.phase;
    return p === 'active' || p === 'recovery' || p === 'stunned';
  }

  // Toppled, it's struck where its profile lies (CARILLON.topple.hull, turned the way it lies),
  // until it's half way up again; otherwise round as ever (null).
  get hurtbox() {
    const d = this.drop;
    if (!this.down || (d.phase !== 'active' && d.phaseEndsAt - this.world.time < C.topple.rise / 2)) return null;
    if (this.hullFor !== d.lieAngle) {
      const half = C.topple.hull, c = Math.cos(d.lieAngle), s = Math.sin(d.lieAngle);
      const round = [...half, ...half.slice().reverse().map(([x, y]) => [x, -y])];
      this.hull = round.map(([x, y]) => [c * x - s * y, s * x + c * y]);
      this.hullFor = d.lieAngle;
    }
    return this.hull;
  }

  // Swung on its yoke as it moves: a damped pendulum chasing the lean its speed gives it, its
  // lip trailing behind (CARILLON.pendulum).
  swingOnYoke(step) {
    const P = C.pendulum, w = this.swing, v = this.enemy.body.vel, dt = Math.min(step, 0.05);
    if (dt <= 0) return;
    const omega = P.freq * TAU, damp = 2 * P.damping * omega;
    const ax = omega * omega * (-P.drag * v.x - w.x) - damp * w.vx, ay = omega * omega * (-P.drag * v.y - w.y) - damp * w.vy;
    w.vx += ax * dt;
    w.vy += ay * dt;
    w.x += w.vx * dt;
    w.y += w.vy * dt;
    const l = Math.hypot(w.x, w.y);
    if (l > P.max) { w.x *= P.max / l; w.y *= P.max / l; }
  }

  // Up for its drop: grown and bobbing, a little see-through, drawn over the player.
  lift(now, v) {
    const d = this.drop, w = this.world;
    let k = 0;
    if (d?.phase === 'windup') {
      const D = d.data, rise = smoothStep01(clamp01((now - d.phaseStartedAt) / D.riseTime)), left = clamp01((d.phaseEndsAt - now) / D.fallTime);
      k = Math.min(rise, 1 - (1 - left) ** 2); // falling faster and faster
    }
    this.aloft = k;
    const layer = k > 0 ? w.layers.zones : w.layers.enemies;
    if (v.parent !== layer && !this.enemy.dead) layer.addChild(v);
    if (k <= 0) { v.alpha = 1; return; }
    const bob = Math.sin(now * C.aloft.bobRate * TAU), s = 1 + (C.aloft.scale - 1) * k;
    v.scale.x *= s;
    v.scale.y *= s;
    v.position.y -= (C.aloft.lift + C.aloft.bob * bob) * k; // up the screen, off its shadow
    v.alpha = lerp(1, C.aloft.alpha, k);
  }

  pose(now, v) {
    const e = this.enemy, T = C.tilt, up = 1 - this.lying;
    // Its tilt in its own frame (+x its facing): its attack's, and its swing as it moves.
    const c = Math.cos(e.body.rotation), sn = Math.sin(e.body.rotation), w = this.swing;
    let tx = this.tilt + c * w.x + sn * w.y, ty = -sn * w.x + c * w.y;
    const a = Math.hypot(tx, ty);
    if (a > 1) { tx /= a; ty /= a; }
    const ax = Math.min(1, Math.abs(tx)), ay = Math.min(1, Math.abs(ty)), k = Math.min(1, a);
    // Humming, it trembles.
    const humming = this.echo && (this.echo.phase === 'windup' || this.echo.phase === 'active');
    if (humming && !e.dying) {
      const s = 1 + C.hum.tremble * Math.sin(now * C.hum.rate * TAU);
      v.scale.x *= s;
      v.scale.y *= s;
    }
    // Its lip slides the way it tilts, narrowing that way; its dome slides the other way.
    for (const { sprite, scale } of this.lip) {
      sprite.position.set(T.lip * tx, T.lip * ty);
      sprite.scale.set(scale * (1 - T.squash * ax), scale * (1 - T.squash * ay));
    }
    e.stars.container.position.set(T.lip * tx, T.lip * ty);
    e.stars.container.scale.set(1 - T.squash * ax, 1 - T.squash * ay);
    for (const s of [e.voidSprite, e.outline, e.stars.container]) s.alpha = up;
    e.attackFx.tint.alpha *= up;
    this.dome.position.set(-T.dome * tx, -T.dome * ty);
    this.domeWarm.position.copyFrom(this.dome.position);
    this.dome.scale.set(this.domeScale * (1 - T.domeShrink * k));
    this.domeWarm.scale.copyFrom(this.dome.scale);
    this.dome.alpha = up;
    const tint = e.attackFx.tint;
    this.domeWarm.visible = tint.visible && !this.flashing && up > 0;
    this.domeWarm.alpha = tint.alpha * T.warm;
    this.domeWarm.tint = tint.tint;
    const open = clamp01(k / T.mouthShow) * up;
    this.mouth.visible = open > 0.01 && !this.flashing; // its dark mouth would show through a flash
    this.mouth.alpha = open;
    this.mouth.position.set(T.mouth * tx, T.mouth * ty);
    this.mouth.scale.set(this.mouthScale * (1 - T.squash * ax), this.mouthScale * (1 - T.squash * ay));
    // On its side, rocking to rest.
    const T2 = C.topple, since = this.toppledAt === null ? 0 : now - this.toppledAt;
    this.side.visible = this.lying > 0.01;
    this.side.alpha = this.lying;
    this.side.rotation = (this.drop?.lieAngle ?? 0) + T2.roll * Math.exp(-since * T2.rollDecay) * Math.sin(since * T2.rollRate);
    // Its star: in its mouth as it tilts, out of its mouth on its side; flaring as it peals.
    const swingHot = this.peal ? clamp01(1 - (now - this.peal.rungAt) / 0.25) : 0;
    let x, y, shown;
    if (this.lying > 0.01) {
      const r = A.side.lip + 0.22;
      x = Math.cos(this.side.rotation) * r;
      y = Math.sin(this.side.rotation) * r;
      shown = this.lying;
    } else {
      x = T.clapper * tx;
      y = T.clapper * ty;
      shown = open;
    }
    const pulse = 0.85 + 0.15 * Math.sin(now * 5);
    this.star.visible = this.starGlow.visible = shown > 0.01 && !this.flashing;
    this.star.position.set(x, y);
    this.starGlow.position.set(x, y);
    this.star.width = (0.5 + 0.35 * swingHot) * pulse;
    this.star.height = this.star.width * 0.75;
    this.star.rotation = now * 0.6;
    this.star.alpha = shown;
    this.starGlow.width = this.starGlow.height = 1.3 * (1 + swingHot);
    this.starGlow.alpha = 0.65 * shown;
  }

  // On the floor: while it's up to drop, its shadow and the crush's edge, pulsing faster as it
  // nears; humming, faint rings of it. Drawn in world units × U, unmoved.
  drawFloor(now, v) {
    const g = this.floor, sh = this.shadow, e = this.enemy;
    clearGraphics(g);
    clearGraphics(sh);
    if (e.dying || e.stunned) return;
    const d = this.drop;
    if (d?.phase === 'windup' && this.aloft > 0) {
      const S = C.shadow, D = d.data, el = now - d.phaseStartedAt, dur = d.phaseEndsAt - d.phaseStartedAt, R = D.radius * U, k = this.aloft;
      const [r0, r1] = S.pulse, pulse = 0.5 + 0.5 * Math.sin(TAU * (r0 * el + ((r1 - r0) * el * el) / (2 * dur)));
      const color = d.tracking() ? S.ring : S.hot, x = e.body.pos.x * U, y = e.body.pos.y * U;
      const show = smoothStep01(clamp01(el / D.riseTime));
      sh.circle(x, y, lerp(e.body.radius, D.radius * 0.85, k) * U).fill({ color: S.color, alpha: S.alpha * k });
      g.circle(x, y, R).fill({ color, alpha: S.fill * show * lerp(0.6, 1, pulse) });
      g.circle(x, y, R).stroke({ width: S.width * 3 * U, color, alpha: 0.3 * show });
      g.circle(x, y, R).stroke({ width: S.width * U, color: lerpColor(color, C.hot, pulse * 0.4), alpha: show * lerp(0.7, 1, pulse) });
    }
    const h = this.echo;
    if (h && (h.phase === 'windup' || h.phase === 'active')) {
      const x = v.position.x * U, y = v.position.y * U, el = now - h.phaseStartedAt;
      for (let i = 0; i < 3; i++) {
        const k = (el * 1.4 + i / 3) % 1;
        g.circle(x, y, e.body.radius * lerp(1.1, 2.6, k) * U).stroke({ width: 0.05 * U, color: C.gold, alpha: 0.35 * (1 - k) * Math.min(1, el * 4) });
      }
    }
  }

  // Dying: cracks spreading out over it from its crown.
  drawCracks(now) {
    const g = this.cracks, e = this.enemy;
    clearGraphics(g);
    if (!e.dying) return;
    const K = C.cracks, k = clamp01((now - e.dying.at) / e.dyingFx.time);
    if (!this.crackLines) {
      const rand = seededRandom(Math.floor(Math.random() * 1e6));
      this.crackLines = Array.from({ length: K.count }, (_, i) => {
        let a = (TAU * (i + rand() * 0.6)) / K.count, r = 0.1;
        const pts = [[Math.cos(a) * r, Math.sin(a) * r]];
        while (r < A.lip * 0.95) {
          r += 0.12 + rand() * 0.12;
          a += (rand() - 0.5) * 0.5;
          pts.push([Math.cos(a) * r, Math.sin(a) * r]);
        }
        return { pts, from: rand() * 0.35 };
      });
    }
    for (const { pts, from } of this.crackLines) {
      const shown = clamp01((k - from) / (1 - from)) * (pts.length - 1);
      if (shown <= 0) continue;
      g.moveTo(pts[0][0] * U, pts[0][1] * U);
      for (let i = 1; i <= Math.ceil(shown); i++) {
        const f = Math.min(1, shown - (i - 1)), [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
        g.lineTo(lerp(x0, x1, f) * U, lerp(y0, y1, f) * U);
      }
      g.stroke({ width: K.width * U, color: K.color, alpha: K.alpha });
    }
  }

  // Its weight: a low hum now and then with the player near, while it's doing nothing else.
  hum() {
    const e = this.enemy, p = this.world.livePlayer, H = C.hum;
    if (this.world.time < this.humAt || e.isActing || e.stunned || !p || dist(e.body.pos, p.body.pos) > H.reach) return;
    this.humAt = this.world.time + H.every * (0.8 + 0.4 * Math.random());
    this.world.sound('carillonHum', e.body.pos, { pitch: e.type.sfxPitch });
  }

  // Struck: every piece of it flashes white with the rest.
  setFlash(on) {
    this.flashing = on;
    this.dome.texture = on ? tex.carillon_dome_white : tex.carillon_dome;
    this.sideVoid.texture = on ? tex.carillon_side_void_white : tex.carillon_side_void;
    this.sideOutline.texture = on ? tex.carillon_side_white : tex.carillon_side;
  }

  onDeath() {}

  destroy() {
    this.floor.destroy();
    this.shadow.destroy();
  }
}
