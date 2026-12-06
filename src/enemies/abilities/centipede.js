// The Centipede's abilities (its look: centipedeBody.js, centipedeRig.js).
import { clamp, clamp01, deltaAngle, dist, dirTo, fromAngle, lerp, smoothStep01, TAU } from '../../engine/math.js';
import { ATTACK_FX, CENTIPEDE, FIXED_DT } from '../../data/config.js';
import { AIState } from '../ai.js';
import { EnemyHitbox } from '../hitbox.js';
import { Projectile } from '../projectile.js';
import { circleVsCapsule } from '../../engine/physics.js';
import { DamageCause } from '../../game/damage.js';
import { Ability, HitboxAbility } from './ability.js';
import { antennaPts, frames, screenHalfWidth, wallInfo } from '../centipedeBody.js';

const C = CENTIPEDE;
const LENGTH = (C.segments - 1) * C.spacing;
const progress = (a, now) => clamp01((now - a.phaseStartedAt) / Math.max(1e-3, a.phaseEndsAt - a.phaseStartedAt));

// ── its crawl ──────────────────────────────────────────────────────
// Never picked by its AI: its body (enemy.crawler), laid along the way its head has gone, and
// how it moves. It goes in fits: creeping, darting, freezing still (its head lifting off the
// floor); near a wall it runs along it, rolled up onto it, and leaves it only to go straight
// for the player; circling them it makes for the walls.
export class CentipedeCrawlAbility extends Ability {
  constructor(enemy, data) {
    super(enemy, data);
    enemy.crawler = this;
    this.trail = this.layTrail(); // the way its head has gone, oldest first
    this.mode = 'creep'; // creep, dart or freeze
    this.modeUntil = 0;
    this.side = 1; // which way along a wall it's going
    this.gait = Math.random() * TAU; // its legs' phase
    this.speed = 0; // how fast it's going, smoothed (how high its feet lift)
    this.rear = 0; // its head raised by an attack, 0…1
    this.lift = 0; // its head raised, frozen on the floor, 0…1
    this.bristle = 0; // its legs bristling, 0…1
    this.sunk = false; // in the wall (CentipedeAmbush)
    this.surfacing = false; // working its way back out of a wall
    this.skitterAt = 0;
    this.shed = new Map(); // `${i},${side}` → when that leg was shed (CentipedeShed)
    this.outlineAt = -Infinity;
    this.points = null;
  }

  shouldExecute() { return false; }

  get physics() { return this.world.physics; }
  get length() { return LENGTH; }

  // At first, laid out behind it, turning off walls.
  layTrail() {
    const b = this.enemy.body, out = [];
    let x = b.pos.x, y = b.pos.y, a = b.rotation + Math.PI;
    for (let d = 0; d <= LENGTH + 1; d += 0.25) {
      out.push({ x, y });
      for (let k = 0; k < 14; k++) {
        const turn = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.45, nx = x + Math.cos(a + turn) * 0.25, ny = y + Math.sin(a + turn) * 0.25;
        if (this.physics.isCircleFree(nx, ny, 0.45) || k === 13) { a += turn; x = nx; y = ny; break; }
      }
    }
    return out.reverse();
  }

  setGhost(on) {
    const b = this.enemy.body;
    b.ghost = on;
    b.collideWalls = !on;
  }

  // Heads for `to` at `speed`, arriving exactly. → how far it had left to go.
  moveTo(to, speed, dt) {
    const b = this.enemy.body, dx = to.x - b.pos.x, dy = to.y - b.pos.y, l = Math.hypot(dx, dy);
    if (l < 1e-4) { b.stop(); return 0; }
    const v = Math.min(speed, l / dt);
    b.vel.x = (dx / l) * v;
    b.vel.y = (dy / l) * v;
    return l;
  }

  // How much of its pace it goes at just now.
  get pace() { return this.mode === 'dart' ? this.data.dart : this.mode === 'freeze' ? 0 : this.data.creep; }

  step(dt) {
    const e = this.enemy, b = e.body, w = this.world, now = w.time, D = this.data;
    if (now >= this.modeUntil) this.pickMode();
    // What its attacks want of it.
    let rear = 0, bristle = 0;
    for (const a of e.abilities.values()) { rear = Math.max(rear, a.rearWant?.(now) ?? 0); bristle = Math.max(bristle, a.bristleWant?.(now) ?? 0); }
    const ease = (k) => 1 - Math.exp(-dt * k);
    this.rear += (rear - this.rear) * ease(rear > this.rear ? 7 : 4);
    this.bristle += (bristle - this.bristle) * ease(10);
    const floor = wallInfo(this.physics, b.pos.x, b.pos.y).d > 1.2;
    this.lift += ((this.mode === 'freeze' && floor && !e.isActing ? 1 : 0) - this.lift) * ease(2.5);
    // Out of a wall it's ended up in (an Ambush cut short).
    if (!this.sunk && !e.dying) {
      const h = wallInfo(this.physics, b.pos.x, b.pos.y);
      if (h.d < b.radius * 0.5 && (this.surfacing || h.d < 0)) {
        this.surfacing = true;
        this.setGhost(true);
        this.moveTo({ x: b.pos.x + h.nx * (b.radius + 0.1 - h.d), y: b.pos.y + h.ny * (b.radius + 0.1 - h.d) }, D.surfaceSpeed, dt);
      } else if (this.surfacing) {
        this.surfacing = false;
        this.setGhost(false);
      }
    }
    const speed = Math.hypot(b.vel.x, b.vel.y);
    if (speed > 1 && now >= this.skitterAt) {
      this.skitterAt = now + lerp(D.skitterEvery[0], D.skitterEvery[1], clamp01((speed - 1) / 7));
      w.sound('centipedeSkitter', b.pos, { pitch: e.type.sfxPitch * lerp(0.9, 1.15, Math.random()), volume: this.sunk ? 0.5 : 1 });
    }
  }

  // Its next fit: chasing from far off it darts; otherwise creeping, darting or freezing still.
  pickMode() {
    const e = this.enemy, D = this.data, ai = e.ai, now = this.world.time, p = this.player;
    const far = p && ai.state === AIState.Chase && dist(e.body.pos, p.body.pos) > ai.engageRange + D.dartPast;
    const r = Math.random(), [c, d] = D.odds;
    this.mode = far ? 'dart' : r < c ? 'creep' : r < c + d ? 'dart' : 'freeze';
    const [lo, hi] = D.time[this.mode];
    this.modeUntil = now + lerp(lo, hi, Math.random());
  }

  // Toward velocity (vx, vy) at its pace: along a wall if it's by one, unless it's going
  // straight out for the player (or round to them, out of sight); circling them, it makes for a wall.
  steer(vx, vy) {
    const e = this.enemy, b = e.body, D = this.data;
    if (this.surfacing || this.sunk) return { x: b.vel.x, y: b.vel.y };
    let sp = Math.hypot(vx, vy);
    if (sp < 1e-4) return { x: vx, y: vy };
    let dx = vx / sp, dy = vy / sp;
    if (!e.isActing) sp *= this.pace;
    const chasing = e.ai.state === AIState.Chase || !e.ai.seesPlayer(), h = wallInfo(this.physics, b.pos.x, b.pos.y, D.hug.reach);
    if (h.d < D.hug.reach) {
      const away = dx * h.nx + dy * h.ny;
      if (!(chasing && away > D.hug.leave)) {
        const tx = -h.ny, ty = h.nx, along = dx * tx + dy * ty;
        if (Math.abs(along) > D.hug.turn) this.side = Math.sign(along);
        const pull = clamp((b.radius + D.hug.gap - h.d) * D.hug.pull, -1, 1);
        let mx = tx * this.side + h.nx * pull, my = ty * this.side + h.ny * pull;
        const l = Math.hypot(mx, my) || 1;
        mx /= l; my /= l;
        return this.curve(mx, my, sp);
      }
    } else if (!chasing) {
      const q = this.physics.wallPoint(b.pos.x, b.pos.y, D.hug.seek);
      if (q) {
        const to = dirTo(b.pos, q);
        dx += to.x * D.hug.drift; dy += to.y * D.hug.drift;
        const l = Math.hypot(dx, dy) || 1;
        dx /= l; dy /= l;
      }
    }
    return this.curve(dx, dy, sp);
  }

  // Along (dx, dy) at `sp`, but turning off the way its head faces round a circle no tighter
  // than `turnRadius` however slowly it goes, so its body curves round after it, never folding
  // back on itself.
  curve(dx, dy, sp) {
    const b = this.enemy.body, h = b.rotation, max = (sp * FIXED_DT) / this.data.turnRadius;
    const a = h + clamp(deltaAngle(h, Math.atan2(dy, dx)), -max, max);
    return { x: Math.cos(a) * sp, y: Math.sin(a) * sp };
  }

  afterPhysics() {
    const e = this.enemy, b = e.body, T = this.trail, last = T[T.length - 1];
    const moved = Math.hypot(b.pos.x - last.x, b.pos.y - last.y);
    // Its legs step on as it goes forward (back, going back), so a nudge to and fro doesn't set them going.
    const mx = b.pos.x - b.prev.x, my = b.pos.y - b.prev.y;
    this.gait += (mx * Math.cos(b.rotation) + my * Math.sin(b.rotation)) * C.gait;
    this.speed += (Math.hypot(mx, my) / FIXED_DT - this.speed) * (1 - Math.exp(-FIXED_DT * 8));
    if (moved >= 0.1) {
      T.push({ x: b.pos.x, y: b.pos.y });
      if (T.length > 600) T.splice(0, 300);
    }
    // Its head goes the way it's going, unless an attack has it.
    const speed = Math.hypot(b.vel.x, b.vel.y);
    if (!e.isActing && !e.stunned && !e.dying && speed > 0.4) {
      b.rotation += deltaAngle(b.rotation, Math.atan2(b.vel.y, b.vel.x)) * (1 - Math.exp(-this.data.turn * FIXED_DT));
    }
    this.outlineAt = -Infinity; // it's moved
    this.block();
  }

  // Its whole body is solid to the player: out of it they're pushed, never through it (a
  // player passing through things, shrouded or unclipped, isn't).
  block() {
    const w = this.world, p = w.livePlayer, e = this.enemy;
    if (!p || p.intangible || p.shrouded || !p.body.collideWalls || e.dying) return;
    const pb = p.body, h = e.body.pos;
    if ((pb.pos.x - h.x) ** 2 + (pb.pos.y - h.y) ** 2 > (LENGTH + 2) ** 2) return;
    const caps = this.capsules(1);
    let pushed = false;
    for (let pass = 0; pass < 3; pass++) {
      // Out of the capsule it's deepest in: square off its spine, unless past an end of it all.
      let best = null, deepest = 0;
      caps.forEach((s, k) => {
        const abx = s.bx - s.ax, aby = s.by - s.ay, l2 = abx * abx + aby * aby;
        const t = l2 > 0 ? clamp01(((pb.pos.x - s.ax) * abx + (pb.pos.y - s.ay) * aby) / l2) : 0;
        const dx = pb.pos.x - (s.ax + abx * t), dy = pb.pos.y - (s.ay + aby * t), d = Math.hypot(dx, dy);
        const depth = s.r * this.data.solid + pb.radius - d;
        if (depth > deepest) { deepest = depth; best = { s, k, t, dx, dy, d, abx, aby, l: Math.sqrt(l2) || 1 }; }
      });
      if (!best) break;
      const { s, k, t, abx, aby, l } = best;
      let { dx, dy, d } = best;
      const end = (t <= 0 && k === 0) || (t >= 1 && k === caps.length - 1);
      if (!end || d < 1e-6) {
        const nx = -aby / l, ny = abx / l, side = (pb.pos.x - s.ax) * nx + (pb.pos.y - s.ay) * ny >= 0 ? 1 : -1;
        const off = Math.abs((pb.pos.x - s.ax) * nx + (pb.pos.y - s.ay) * ny);
        dx = nx * side; dy = ny * side; d = off;
      } else { dx /= d; dy /= d; }
      const push = s.r * this.data.solid + pb.radius - d;
      pb.pos.x += dx * push;
      pb.pos.y += dy * push;
      const into = pb.vel.x * dx + pb.vel.y * dy;
      if (into < 0) { pb.vel.x -= dx * into; pb.vel.y -= dy * into; }
      pushed = true;
    }
    if (pushed) this.physics.resolveWalls(pb);
  }

  // Points `spacing` apart along its body, from (x, y) at its head back along its trail, `length` in all.
  walk(x, y, spacing = C.spacing, length = LENGTH) {
    const T = this.trail, out = [{ x, y }];
    let px = x, py = y, left = spacing, done = 0;
    for (let i = T.length - 1; i >= 0 && done < length - 1e-6; i--) {
      const q = T[i];
      let dx = q.x - px, dy = q.y - py, l = Math.hypot(dx, dy);
      while (l >= left && done < length - 1e-6) {
        const k = left / l;
        px += dx * k;
        py += dy * k;
        out.push({ x: px, y: py });
        done += spacing;
        dx = q.x - px;
        dy = q.y - py;
        l = Math.hypot(dx, dy);
        left = spacing;
      }
      left -= l;
      px = q.x;
      py = q.y;
    }
    while (out.length < C.segments) out.push({ ...out[out.length - 1] });
    return out;
  }

  // Its segments with their head at (x, y): [{ x, y, d, nx, ny, lift }] (wallInfo's, and how
  // high it holds each off the floor).
  segments(x, y) {
    const pts = this.walk(x, y), raise = C.rear * this.rear + C.lift * this.lift;
    return pts.map((p, i) => ({ ...p, ...wallInfo(this.physics, p.x, p.y), lift: i < C.neck ? raise * (1 - i / C.neck) ** 1.5 : 0 }));
  }

  // Its frames as it is in the simulation, worked out once a step.
  framesNow() {
    const w = this.world;
    if (this.outlineAt === w.time && this.frameCache) return this.frameCache;
    const b = this.enemy.body;
    this.frameCache = frames(this.segments(b.pos.x, b.pos.y), b.rotation);
    this.outlineAt = w.time;
    this.points = null;
    return this.frameCache;
  }

  // Where it can be struck: all along its body as it shows out of the wall, as wide as it's
  // drawn, its head's front too (`front` past its middle). Capsules, as its body can cross
  // itself (coiled, doubled back), which an outline round it can't.
  hurtCapsules() {
    const F = this.framesNow();
    if (this.points) return this.points;
    const out = [];
    for (let i = 1; i < F.length; i++) {
      const a = F[i - 1], b = F[i];
      if (a.d < -0.15 || b.d < -0.15) continue;
      out.push({ ax: a.c[0], ay: a.c[1], bx: b.c[0], by: b.c[1], r: (screenHalfWidth(a) + screenHalfWidth(b)) / 2 });
    }
    const f = F[0];
    if (f.d >= -0.15) {
      const r = screenHalfWidth(f), k = Math.max(0, this.data.front - r);
      out.push({ ax: f.c[0], ay: f.c[1], bx: f.c[0] + f.t[0] * k, by: f.c[1] + f.t[1] * k, r });
    }
    this.points = out.length ? out : null;
    return this.points;
  }

  // Its body from segment `from` back, as capsules (for a hitbox).
  capsules(from = 0) {
    const F = this.framesNow(), out = [];
    for (let i = Math.max(1, from); i < F.length; i++) {
      const a = F[i - 1], b = F[i];
      if (a.d < -0.15 || b.d < -0.15) continue;
      out.push({ type: 'capsule', ax: a.c[0], ay: a.c[1], bx: b.c[0], by: b.c[1], r: ((screenHalfWidth(a) + screenHalfWidth(b)) / 2) * 0.9 });
    }
    return out;
  }

  // Whether its whole body's in the wall.
  get buried() {
    const F = this.framesNow();
    return F.every((f) => f.d < -0.1);
  }

  // How far a leg's curled up by an attack just now, 0…1.
  foldAt(i, side, now) {
    let k = 0;
    for (const a of this.enemy.abilities.values()) if (a !== this && a.foldAt) k = Math.max(k, a.foldAt(i, side, now));
    return k;
  }

  // Whether an attack's swinging antenna `sd` just now, smearing behind it.
  smearing(sd, now) {
    for (const a of this.enemy.abilities.values()) if (a !== this && a.smearing?.(sd, now)) return true;
    return false;
  }

  // An antenna's pose as an attack holds it just now (antennaPts), or null.
  antennaPose(sd, now) {
    for (const a of this.enemy.abilities.values()) {
      const p = a === this ? null : a.antennaPose?.(sd, now);
      if (p) return p;
    }
    return null;
  }

  // A leg's pose just now: an attack's, or growing back after it was shed.
  legPose(i, side, now) {
    for (const a of this.enemy.abilities.values()) {
      const p = a === this ? null : a.legPose?.(i, side, now);
      if (p) return p;
    }
    const at = this.shed.get(`${i},${side}`);
    if (at === undefined) return null;
    const k = (now - at) / this.data.regrow;
    if (k >= 1) { this.shed.delete(`${i},${side}`); return null; }
    return { aim: { x: 0, y: 0 }, k: 0, reach: 0, shed: 1 - smoothStep01(k) };
  }
}

// A hitbox of whatever capsules `parts()` gives just now (its spikes, its antennae).
class ShapeHitbox extends EnemyHitbox {
  constructor(enemy, ability, parts) {
    super(enemy, ability, { type: 'group', parts: [] });
    this.parts = parts;
  }

  worldShape() { return { type: 'group', parts: this.parts() }; }
}

// World points → its view's frame (where its cue flashes).
function toView(e, pts) {
  const v = e.view, c = Math.cos(-v.rotation), s = Math.sin(-v.rotation);
  return pts.map((p) => {
    const x = p.x - v.position.x, y = p.y - v.position.y;
    return { x: (c * x - s * y) / (v.scale.x || 1), y: (s * x + c * y) / (v.scale.y || 1) };
  });
}

// Capsules `r` thick along points [[x, y]], one every `every` of them.
function along(pts, r, every = 2) {
  const out = [];
  for (let j = every; j < pts.length; j += every) out.push({ type: 'capsule', ax: pts[j - every][0], ay: pts[j - every][1], bx: pts[j][0], by: pts[j][1], r });
  return out;
}

// What its attacks share: they wait on its crawl, and not while it's in the wall.
const Crawling = (Base) => class extends Base {
  get crawler() { return this.enemy.crawler; }
  shouldExecute() { return !this.crawler.sunk && !this.crawler.surfacing && super.shouldExecute(); }

  // Parried, but for its antennae's attacks it's only hurt, never stunned (`unstunned`).
  // → whether the strike was still under way (for it to break off).
  glance() {
    const e = this.enemy;
    e.takeDamage(this.parryDamage(), null, null, DamageCause.Parry);
    return !e.dead && !e.dying && this.phase === 'active';
  }
};

// Where its head's jaws are, in its frame.
const jaws = (e) => [{ x: e.body.radius * 1.3, y: 0 }];

// ── Lunge ──────────────────────────────────────────────────────────
// Its head rears up off the floor, its fangs spreading, and it strikes along its locked aim
// as far as `reach`, short of any wall. Parried, the bite's turned aside there and it's hurt,
// but not stunned: it goes on into its recovery (and maybe an antenna attack after).
export class CentipedeLungeAbility extends Crawling(HitboxAbility) {
  constructor(enemy, data) {
    super(enemy, data, { type: 'circle', r: data.hitboxRadius, forward: data.hitboxAhead, arcDeg: data.hitboxArcDeg }, null, { kind: 'body', parryKnockback: 0, strikeSound: data.strikeSound });
    this.bitten = false;
  }

  get burning() { return false; }

  execute() {
    super.execute();
    this.bitten = false;
    this.sound('centipedeRear');
  }

  rearWant() { return this.phase === 'windup' ? 1 : this.phase === 'active' ? 0.5 : 0; }
  gapeWant(now) { return this.phase === 'windup' ? smoothStep01(progress(this, now)) : this.phase === 'active' && !this.bitten ? 1 : 0; }
  cuePoints() { return jaws(this.enemy); }

  advance() {
    super.advance();
    if (this.phase === 'active') this.phaseEndsAt = Infinity; // until it arrives
  }

  strike() {
    const b = this.enemy.body, d = this.data, dir = fromAngle(b.rotation);
    const free = this.crawler.physics.rayLength(b.pos.x, b.pos.y, dir.x, dir.y, d.reach + b.radius, 0.1);
    const far = clamp(free - b.radius - 0.1, 0.5, d.reach);
    this.to = { x: b.pos.x + dir.x * far, y: b.pos.y + dir.y * far };
    this.until = this.world.time + far / d.speed + 0.15;
  }

  step(dt) {
    super.step(dt);
    const b = this.enemy.body;
    if (this.phase === 'windup') { // poised, edging in
      const f = fromAngle(b.rotation);
      b.vel.x = f.x * this.data.creep;
      b.vel.y = f.y * this.data.creep;
    } else if (this.phase === 'active') {
      if (this.crawler.moveTo(this.to, this.data.speed, dt) > 0.1 && this.world.time < this.until) return;
      this.bite();
    }
  }

  bite() {
    this.bitten = true;
    this.enemy.body.stop();
    this.sound('centipedeSnap');
    HitboxAbility.prototype.advance.call(this); // into the recovery
    this.follow();
  }

  // Now and then (`followUp`), straight on into one of its antenna attacks, no recovery between.
  follow() {
    const F = this.data.followUp;
    if (Math.random() >= F.chance) return;
    const can = F.abilities.map((n) => this.enemy.abilities.get(n)).filter((a) => a?.ready);
    if (!can.length) return;
    this.phase = 'ready';
    can[Math.floor(Math.random() * can.length)].chain();
  }

  onStruck() { this.bitten = true; }

  // Parried, the bite's turned aside there (a late parry: it's bitten already).
  onParry() {
    if (!this.glance()) return;
    this.endActive();
    this.bite();
  }
}

// ── Coil ───────────────────────────────────────────────────────────
// Its legs bristle with a rattle; then it runs round the player, `radius` out (moved off any
// wall), until its body's a closed ring round them, its body walling them in. Closed, all its
// legs curl up under it but `spikes` along the ring, spaced round it, on its inside, which draw
// back and aim at the ring's middle, burning, through `curl`; then they spike in, `spikeTime`,
// to `short` of the middle, and hold there `spikeHold`. Parried, it's hurt, not stunned, and
// its spikes draw back out.
export class CentipedeCoilAbility extends Crawling(HitboxAbility) {
  constructor(enemy, data) {
    super(enemy, data, { type: 'group', parts: [] }, null, { kind: 'body', parryKnockback: 0, strikeSound: data.strikeSound, armOnStrike: false });
    this.hitbox = new ShapeHitbox(enemy, this, () => this.spikeCapsules());
    this.stage = null;
    this.spikes = []; // [{ i, side }]
    this.curlAt = this.spikeAt = -Infinity;
  }

  // Its cue comes as its spikes draw back, not as it sets off.
  get armDelay() { return Infinity; }

  shouldExecute() { return super.shouldExecute() && !!this.ringAround(this.player.body.pos); }

  // A middle near `p` whose ring is clear of walls, or null.
  ringAround(p) {
    const R = this.data.radius, ph = this.crawler.physics, clear = (cx, cy) => {
      for (let k = 0; k < 20; k++) {
        const a = (k / 20) * TAU;
        if (!ph.isCircleFree(cx + Math.cos(a) * R, cy + Math.sin(a) * R, this.data.clearance)) return false;
      }
      return true;
    };
    if (clear(p.x, p.y)) return { x: p.x, y: p.y };
    for (let ring = 1; ring <= 3; ring++) {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU, x = p.x + Math.cos(a) * ring * 0.6, y = p.y + Math.sin(a) * ring * 0.6;
        if (clear(x, y)) return { x, y };
      }
    }
    return null;
  }

  execute() {
    super.execute();
    this.stage = null;
    this.spikes = [];
    this.spiked = false;
    this.curlAt = this.spikeAt = -Infinity;
    this.sound('centipedeRattle');
  }

  get curling() { return this.stage === 'curl' || this.stage === 'spike'; }
  bristleWant() { return this.phase === 'windup' || (this.phase === 'active' && !this.curling) ? 1 : 0; }
  heatAt(i, now, k) { return this.phase === 'windup' ? 0.6 * k : 0; }
  gapeWant() { return this.phase === 'active' && this.curling ? 0.8 : 0; }

  advance() {
    super.advance();
    if (this.phase === 'active') this.phaseEndsAt = Infinity; // until it's spiked
  }

  strike() {
    const b = this.enemy.body, d = this.data, p = this.player;
    this.center = (p && this.ringAround(p.body.pos)) ?? { ...b.pos };
    const out = dirTo(this.center, b.pos);
    this.entry = { x: this.center.x + out.x * d.radius, y: this.center.y + out.y * d.radius };
    const f = fromAngle(b.rotation);
    this.spin = f.x * out.y - f.y * out.x > 0 ? -1 : 1;
    if (Math.random() < 0.3) this.spin = -this.spin;
    this.stage = 'approach';
    this.until = this.world.time + d.timeout;
    this.crawler.setGhost(true);
    this.enemy.body.collideWalls = true;
  }

  step(dt) {
    super.step(dt);
    if (this.phase !== 'active') return;
    const e = this.enemy, b = e.body, d = this.data, w = this.world, now = w.time, cr = this.crawler;
    if (now > this.until && !this.curling) { this.finish(); return; }
    switch (this.stage) {
      case 'approach':
        if (cr.moveTo(this.entry, d.speed, dt) > 0.15) { b.rotation = Math.atan2(b.vel.y, b.vel.x); return; }
        this.stage = 'circle';
        this.phi = Math.atan2(this.entry.y - this.center.y, this.entry.x - this.center.x);
        this.ran = 0;
        return;
      case 'circle': {
        const step = d.speed * dt;
        this.phi += (this.spin * step) / d.radius;
        this.ran += step;
        cr.moveTo({ x: this.center.x + Math.cos(this.phi) * d.radius, y: this.center.y + Math.sin(this.phi) * d.radius }, d.speed * 2, dt);
        b.rotation = this.phi + (this.spin * Math.PI) / 2;
        if (this.ran < TAU * d.radius + d.overlap) return;
        this.stage = 'curl';
        this.curlAt = now;
        this.cued = false;
        b.stop();
        this.spikes = this.pickSpikes();
        this.sound('centipedeHiss');
        return;
      }
      case 'curl':
        b.stop();
        if (!this.cued && now >= this.curlAt + d.curl - ATTACK_FX.cue.lead) { this.cued = true; this.cueAt = now; }
        if (now < this.curlAt + d.curl) return;
        this.stage = 'spike';
        this.spikeAt = this.strikeAt = now;
        this.spiked = true;
        this.arm();
        this.sound('centipedeSpike');
        return;
      case 'spike':
        b.stop();
        if (now >= this.spikeAt + d.spikeTime + d.spikeHold) this.finish();
    }
  }

  // `spikes` of its legs spaced round the ring from somewhere at random, on its inside.
  pickSpikes() {
    const F = this.crawler.framesNow(), d = this.data, c = this.center, a0 = Math.random() * TAU, out = [];
    for (let k = 0; k < d.spikes; k++) {
      const want = a0 + (k / d.spikes) * TAU;
      let best = -1, bd = Infinity;
      for (let i = d.spikeFrom; i < F.length - 2; i++) {
        if (out.some((s) => Math.abs(s.i - i) < 4)) continue;
        const da = Math.abs(deltaAngle(Math.atan2(F[i].c[1] - c.y, F[i].c[0] - c.x), want));
        if (da < bd) { bd = da; best = i; }
      }
      if (best < 0) continue;
      const f = F[best];
      out.push({ i: best, side: (c.x - f.c[0]) * f.n[0] + (c.y - f.c[1]) * f.n[1] >= 0 ? 1 : -1 });
    }
    return out;
  }

  // A spike's hip, the way to the middle and how long it is at full stretch.
  spikeLine(s) {
    const f = this.crawler.framesNow()[s.i], hip = { x: f.c[0] + f.n[0] * s.side * f.W * 0.85, y: f.c[1] + f.n[1] * s.side * f.W * 0.85 };
    return { hip, dir: dirTo(hip, this.center), full: Math.max(this.data.cock, dist(hip, this.center) - this.data.short) };
  }

  // How far its spikes reach just now.
  spikeReach(full, now) {
    const d = this.data;
    if (this.stage === 'spike') return lerp(d.cock, full, 1 - (1 - clamp01((now - this.spikeAt) / d.spikeTime)) ** 3);
    if (this.phase === 'recovery') return lerp(full, d.cock, smoothStep01(progress(this, now)));
    return d.cock;
  }

  spikeCapsules() {
    const now = this.world.time;
    return this.spikes.map((s) => {
      const { hip, dir, full } = this.spikeLine(s), r = this.spikeReach(full, now);
      return { type: 'capsule', ax: hip.x, ay: hip.y, bx: hip.x + dir.x * r, by: hip.y + dir.y * r, r: this.data.spikeRadius };
    });
  }

  // Its spikes: drawn back and aimed through its curl, spiked in, then let go.
  legPose(i, side, now) {
    const recovering = this.phase === 'recovery' && this.spiked;
    if (!(this.phase === 'active' && this.curling) && !recovering) return null;
    const s = this.spikes.find((q) => q.i === i && q.side === side);
    if (!s) return null;
    const { dir, full } = this.spikeLine(s), reach = this.spikeReach(full, now);
    const k = recovering ? 1 - smoothStep01(progress(this, now) * 1.4) : this.stage === 'curl' ? smoothStep01(((now - this.curlAt) / this.data.curl) * 1.8) : 1;
    return { aim: dir, k, reach, shed: 0, thick: this.data.spikeThick };
  }

  // All its other legs, curled up under it.
  foldAt(i, side, now) {
    if (this.phase === 'active' && this.curling) return smoothStep01((now - this.curlAt) / this.data.fold);
    if (this.phase === 'recovery' && this.spiked) return 1 - smoothStep01(progress(this, now));
    return 0;
  }

  // Its spikes' tips, drawn back, in its frame.
  cuePoints() {
    const now = this.world.time;
    return toView(this.enemy, this.spikes.map((s) => {
      const { hip, dir, full } = this.spikeLine(s), r = this.spikeReach(full, now);
      return { x: hip.x + dir.x * r, y: hip.y + dir.y * r };
    }));
  }

  finish() {
    this.enemy.body.stop();
    HitboxAbility.prototype.advance.call(this); // into the recovery
  }

  onParry() { if (this.glance()) this.finish(); }

  endActive() {
    super.endActive();
    this.stage = null;
    if (!this.crawler.surfacing) this.crawler.setGhost(false);
  }
}

// ── Shed ───────────────────────────────────────────────────────────
// A shed leg flying, point first: it hurts all along it, `length` long, `radius` thick, and
// breaks when its point meets a wall.
class ShedLeg extends Projectile {
  constructor(world, ability, x, y, opts) {
    super(world, ability, x, y, { ...opts, size: opts.length, look: 'leg' });
    this.half = opts.length / 2;
    this.r = opts.radius;
  }

  spine() {
    const b = this.body, c = Math.cos(b.rotation), s = Math.sin(b.rotation), h = this.half;
    return { type: 'capsule', ax: b.pos.x - c * h, ay: b.pos.y - s * h, bx: b.pos.x + c * h, by: b.pos.y + s * h, r: this.r };
  }

  worldShape() { return this.spine(); }
  overlapsCircle(x, y, r) { return circleVsCapsule(x, y, r, this.spine()); }
  overlapsCapsule(cap) {
    const s = this.spine();
    for (let i = 0; i <= 6; i++) if (circleVsCapsule(cap.ax + ((cap.bx - cap.ax) * i) / 6, cap.ay + ((cap.by - cap.ay) * i) / 6, cap.r, s)) return true;
    return false;
  }

  closestPoint(cap) {
    const s = this.spine(), abx = s.bx - s.ax, aby = s.by - s.ay, t = clamp01(((cap.cx - s.ax) * abx + (cap.cy - s.ay) * aby) / (abx * abx + aby * aby || 1));
    return { x: s.ax + abx * t, y: s.ay + aby * t };
  }

  afterPhysics() {
    const s = this.spine(), w = this.world;
    if (w.physics.circleHitsWall(s.bx, s.by, 0.05)) {
      w.sound('fizzle', this.body.pos);
      w.effects.burst(s.bx, s.by, this.body.rotation + Math.PI, { ...ATTACK_FX.projectile.fizzle, color: this.look.color });
      this.destroy();
      return;
    }
    const p = w.hittablePlayer;
    if (!p || !this.overlapsCircle(p.body.pos.x, p.body.pos.y, p.body.radius)) return;
    if (p.tryParryIncoming(this) || this.dead) return;
    const q = this.closestPoint({ cx: p.body.pos.x, cy: p.body.pos.y }), dx = q.x - p.body.pos.x, dy = q.y - p.body.pos.y, l = Math.hypot(dx, dy) || 1;
    p.hitBy(this, this.damage, { x: p.body.pos.x + (dx / l) * p.body.radius, y: p.body.pos.y + (dy / l) * p.body.radius }, q);
    this.destroy();
  }
}

// `count` of its legs along its side nearest the player stiffen, burning, and turn out at them;
// it sheds them one after another `every` apart, each flying at them whole, growing back after.
// Those still on it follow the player, their aim locking `lockTime` before the first goes and
// `aimLock` before each after it. Its cue flashes red on the tip of each as it's about to go: a
// leg parried breaks, hurting it, but it isn't stunned.
export class CentipedeShedAbility extends Crawling(Ability) {
  constructor(enemy, data) {
    super(enemy, data);
    this.picks = []; // [{ i, side }]
    this.aim = null;
    this.thrown = 0;
  }

  execute() {
    this.enemy.isActing = true;
    this.enemy.body.stop();
    this.setPhase('windup', this.data.windUpTime);
    this.picks = [];
    this.thrown = 0;
    this.cuedFor = 0; // the first's cue comes before its wind-up ends, as usual
    this.choose();
    this.sound('centipedeBristle');
  }

  // The legs nearest the player, on the side they're on, picked as it starts.
  choose() {
    const p = this.player, F = this.crawler.framesNow(), d = this.data;
    if (!p) return;
    const q = p.body.pos;
    let best = d.from, bd = Infinity;
    for (let i = d.from; i < F.length - 2; i++) {
      const dd = (F[i].c[0] - q.x) ** 2 + (F[i].c[1] - q.y) ** 2;
      if (dd < bd) { bd = dd; best = i; }
    }
    const first = clamp(best - Math.floor(d.count / 2) * d.spacing, d.from, F.length - 2 - (d.count - 1) * d.spacing);
    this.picks = Array.from({ length: d.count }, (_, k) => {
      const i = first + k * d.spacing, f = F[i];
      const side = (q.x - f.c[0]) * f.n[0] + (q.y - f.c[1]) * f.n[1] >= 0 ? 1 : -1;
      return { i, side };
    });
    this.aim = { ...q };
  }

  // Where a picked leg's hip is, and its tip: in the world, as it is in the simulation.
  legAt(pick) {
    const f = this.crawler.framesNow()[pick.i], hip = { x: f.c[0] + f.n[0] * pick.side * f.W * 0.85, y: f.c[1] + f.n[1] * pick.side * f.W * 0.85 };
    const dir = dirTo(hip, this.aim ?? hip), r = this.data.legReach;
    return { hip, tip: { x: hip.x + dir.x * r, y: hip.y + dir.y * r }, dir };
  }

  step(dt) {
    const now = this.world.time;
    if (this.phase === 'windup') {
      this.enemy.body.stop();
      if (this.phaseEndsAt - now > this.data.lockTime && this.player) this.aim = { ...this.player.body.pos }; // the same legs, following them
    }
    super.step(dt);
    if (this.phase === 'active') {
      const d = this.data, at = (k) => this.phaseStartedAt + k * d.every;
      while (this.thrown < this.picks.length && now >= at(this.thrown)) this.throwLeg(this.picks[this.thrown++]);
      if (this.thrown < this.picks.length) {
        const next = at(this.thrown);
        if (next - now > d.aimLock && this.player) this.aim = { ...this.player.body.pos };
        if (this.cuedFor !== this.thrown && now >= next - ATTACK_FX.cue.lead) { this.cuedFor = this.thrown; this.cueAt = now; }
      }
    }
  }

  advance() {
    const d = this.data;
    switch (this.phase) {
      case 'windup':
        this.notifyAttackStarted();
        this.strikeAt = this.world.time;
        this.setPhase('active', (d.count - 1) * d.every + 0.01);
        break;
      case 'active':
        while (this.thrown < this.picks.length) this.throwLeg(this.picks[this.thrown++]); // the last, on the step it ends
        this.setPhase('recovery', d.recoveryTime);
        break;
      case 'recovery':
      case 'stunned':
        this.enemy.isActing = false;
        this.phase = 'ready';
        break;
    }
  }

  // The leg comes away whole, flung straight on the way it was aimed.
  throwLeg(pick) {
    const e = this.enemy, w = this.world, d = this.data, { hip, dir } = this.legAt(pick), h = d.legReach / 2;
    w.add(new ShedLeg(w, this, hip.x + dir.x * h, hip.y + dir.y * h, { dir, speed: d.speed, lifetime: d.lifetime, damage: e.damage * d.damageMultiplier, length: d.legReach, radius: d.legRadius }));
    this.crawler.shed.set(`${pick.i},${pick.side}`, w.time);
    w.sound('centipedeNeedle', hip, { pitch: e.type.sfxPitch * lerp(0.92, 1.12, Math.random()) });
  }

  // The legs it's shedding: stiffening through the wind-up, aimed, until each goes.
  legPose(i, side, now) {
    if (this.phase !== 'windup' && this.phase !== 'active') return null;
    const k = this.picks.findIndex((p) => p.i === i && p.side === side);
    if (k < 0 || (this.phase === 'active' && k < this.thrown)) return null;
    const { dir } = this.legAt(this.picks[k]);
    return { aim: dir, k: this.phase === 'active' ? 1 : smoothStep01(progress(this, now) * 1.6), reach: this.data.legReach, shed: 0 };
  }

  heatAt(i, now, k) { return this.picks.some((p) => p.i === i) ? 0.5 * Math.max(k, 0.6) : 0; }

  // The tip of the leg about to go, in its frame.
  cuePoints() {
    const p = this.picks[this.thrown];
    return p ? toView(this.enemy, [this.legAt(p).tip]) : [];
  }

  // A leg parried: it's hurt, not stunned.
  onParry() { this.glance(); }

  interrupt() {
    if (this.phase === 'active') this.setPhase('recovery', 0);
    super.interrupt();
  }
}

// ── Ambush ─────────────────────────────────────────────────────────
// By a wall, its head turns into it and it sinks in, its body after it, and runs along inside
// at `travelSpeed` toward where the player is, dim through the wall (wholly in, nothing
// reaches it); comes up as near them as it can see them from, scratching at the wall's edge
// there (`peek`, the wall stirring), its cue flashing at the edge, and bursts out at them
// along its locked aim, as far as `reach`. Parried, the bite's turned aside there and it's hurt,
// not stunned.
export class CentipedeAmbushAbility extends Crawling(HitboxAbility) {
  constructor(enemy, data) {
    super(enemy, data, { type: 'circle', r: data.hitboxRadius, forward: data.hitboxAhead, arcDeg: data.hitboxArcDeg }, null, { kind: 'body', parryKnockback: 0, strikeSound: data.strikeSound, armOnStrike: false });
    this.stage = null;
    this.bitten = false;
  }

  get burning() { return false; }

  shouldExecute() {
    const e = this.enemy, b = e.body, p = this.player;
    if (!p || this.crawler.sunk || this.crawler.surfacing) return false;
    const d = dist(b.pos, p.body.pos);
    return d >= this.data.minRange && d <= this.data.range && wallInfo(this.crawler.physics, b.pos.x, b.pos.y).d < this.data.nearWall && !!this.world.shore.nearest(b.pos.x, b.pos.y);
  }

  tracking() { return this.phase !== 'windup'; }

  execute() {
    super.execute();
    const b = this.enemy.body, h = wallInfo(this.crawler.physics, b.pos.x, b.pos.y);
    this.into = Math.atan2(-h.ny, -h.nx);
    this.stage = null;
    this.bitten = false;
    this.sound('centipedeDig');
  }

  gapeWant(now) { return this.stage === 'peek' ? 0.5 + 0.5 * Math.sin(now * 30) ** 2 : this.stage === 'burst' && !this.bitten ? 1 : 0; }
  rearWant() { return this.stage === 'burst' ? 0.4 : 0; }

  advance() {
    super.advance();
    if (this.phase === 'active') this.phaseEndsAt = Infinity; // until it's come out and bitten
  }

  strike() {
    const w = this.world, b = this.enemy.body;
    this.tile = w.shore.nearest(b.pos.x, b.pos.y);
    if (!this.tile) { this.stage = 'done'; return; }
    this.stage = 'sink';
    this.crawler.sunk = true;
    this.crawler.setGhost(true);
    this.route = [];
    this.routeAt = 0;
    this.until = w.time + this.data.maxTravel;
    const m = w.shore.mouth(this.tile, b.pos);
    w.stirWall(m.x, m.y, 0.8);
    w.effects.burst(m.x, m.y, Math.atan2(m.ny, m.nx), { ...this.data.dust, color: this.enemy.hitColor });
    this.sound('centipedeSink');
  }

  step(dt) {
    const b = this.enemy.body;
    if (this.phase === 'windup') {
      b.stop();
      b.rotation += deltaAngle(b.rotation, this.into) * (1 - Math.exp(-dt * 8));
    }
    super.step(dt);
    if (this.phase !== 'active') return;
    const e = this.enemy, d = this.data, w = this.world, now = w.time, cr = this.crawler, p = this.player;
    e.isActing = true;
    const face = () => { if (Math.hypot(b.vel.x, b.vel.y) > 0.5) b.rotation = Math.atan2(b.vel.y, b.vel.x); };
    switch (this.stage) {
      case 'done': this.finish(); return;
      case 'sink':
        if (cr.moveTo({ x: this.tile.x + 0.5, y: this.tile.y + 0.5 }, d.sinkSpeed, dt) > 0.15) { face(); return; }
        this.stage = 'travel';
        return;
      case 'travel': {
        e.aloft = cr.buried;
        if (now >= this.routeAt && p) {
          this.routeAt = now + d.routeEvery;
          this.tile = w.shore.nearest(b.pos.x, b.pos.y) ?? this.tile;
          this.route = w.shore.route(this.tile, p.body.pos, cr.physics);
        }
        const next = this.route[0] ?? this.tile;
        if (cr.moveTo({ x: next.x + 0.5, y: next.y + 0.5 }, d.travelSpeed, dt) < 0.15 && this.route.length) this.tile = this.route.shift();
        face();
        const there = this.route.length === 0 && dist(b.pos, { x: this.tile.x + 0.5, y: this.tile.y + 0.5 }) < 0.2;
        if (!((there && now > this.until - d.maxTravel + d.minTravel) || now > this.until)) return;
        this.stage = 'peek';
        this.mouth = w.shore.mouth(this.tile, p ? p.body.pos : b.pos);
        this.peekUntil = now + d.peek;
        this.cued = false;
        this.stirAt = 0;
        return;
      }
      case 'peek': {
        const m = this.mouth;
        cr.moveTo({ x: m.x - m.nx * 0.12, y: m.y - m.ny * 0.12 }, d.sinkSpeed, dt);
        b.rotation += deltaAngle(b.rotation, Math.atan2(m.ny, m.nx)) * (1 - Math.exp(-dt * 14));
        if (now >= this.stirAt) {
          this.stirAt = now + d.stirEvery;
          w.stirWall(m.x, m.y, d.stir);
          this.sound('centipedeScratch');
        }
        if (!this.cued && now >= this.peekUntil - ATTACK_FX.cue.lead) {
          this.cued = true;
          this.cueAt = now;
          this.aimDir = p ? dirTo(m, p.body.pos) : { x: m.nx, y: m.ny };
          if (this.aimDir.x * m.nx + this.aimDir.y * m.ny < 0.2) this.aimDir = { x: m.nx, y: m.ny }; // never back into the wall
        }
        if (now < this.peekUntil) return;
        this.stage = 'burst';
        e.aloft = false;
        cr.sunk = false;
        const dir = this.aimDir ?? { x: m.nx, y: m.ny };
        b.rotation = Math.atan2(dir.y, dir.x);
        const free = cr.physics.rayLength(m.x + m.nx * 0.05, m.y + m.ny * 0.05, dir.x, dir.y, d.reach + b.radius, 0.1);
        const far = clamp(free - b.radius - 0.1, 1, d.reach);
        this.to = { x: m.x + dir.x * far, y: m.y + dir.y * far };
        this.burstUntil = now + far / d.speed + 0.3;
        this.strikeAt = now;
        this.arm();
        w.stirWall(m.x, m.y, 1);
        w.effects.burst(m.x, m.y, Math.atan2(dir.y, dir.x), { ...d.dust, color: e.hitColor });
        w.camera.shakeAtLeast(d.shake);
        this.sound('centipedeEmerge');
        return;
      }
      case 'burst': {
        const h = wallInfo(cr.physics, b.pos.x, b.pos.y);
        if (b.collideWalls === false && h.d > b.radius + 0.05) cr.setGhost(false);
        if (cr.moveTo(this.to, d.speed, dt) > 0.1 && now < this.burstUntil) return;
        this.bitten = true;
        this.sound('centipedeSnap');
        this.finish();
      }
    }
  }

  finish() {
    this.enemy.body.stop();
    HitboxAbility.prototype.advance.call(this); // into the recovery
  }

  onStruck() { this.bitten = true; }

  onParry() {
    if (!this.glance()) return;
    this.bitten = true;
    this.finish();
  }

  // Its cue: at the wall's edge, where it'll come out.
  cuePoints() {
    if (this.stage !== 'peek' || !this.mouth) return jaws(this.enemy);
    const v = this.enemy.view, c = Math.cos(-v.rotation), s = Math.sin(-v.rotation), x = this.mouth.x - v.position.x, y = this.mouth.y - v.position.y;
    return [{ x: (c * x - s * y) / (v.scale.x || 1), y: (s * x + c * y) / (v.scale.y || 1) }];
  }

  endActive() {
    super.endActive();
    this.stage = null;
    this.enemy.aloft = false;
    this.crawler.sunk = false;
  }

  // In the wall, nothing stops it.
  interrupt() {
    if (this.phase === 'active' && this.crawler.sunk) return;
    super.interrupt();
  }
}

// An antenna's pose `u` (0…1) of the way through `keys` ([[at, angle, bend, len, coil]]),
// eased from one to the next, from rest at 0.
function keyed(keys, u) {
  let a = [0, C.feelers.antenna.spread, 0, 1, 0];
  for (const b of keys) {
    if (u <= b[0]) return blendPose(pose(a), pose(b), smoothStep01((u - a[0]) / Math.max(1e-6, b[0] - a[0])));
    a = b;
  }
  return pose(a);
}
const pose = (k) => ({ angle: k[1], bend: k[2], len: k[3] ?? 1, coil: k[4] ?? 0 });
const blendPose = (p, q, k) => ({ angle: lerp(p.angle, q.angle, k), bend: lerp(p.bend, q.bend, k), len: lerp(p.len ?? 1, q.len ?? 1, k), coil: lerp(p.coil ?? 0, q.coil ?? 0, k) });

// What its antenna attacks share: tracking the player through a wind-up chained on from its
// Lunge (its AI isn't turning it then), and a shorter one (`chainWindUp`).
const Antennae = (Base) => class extends Crawling(Base) {
  execute() {
    this.chained = !!this.chainNext;
    this.chainNext = false;
    super.execute();
    if (this.chained) this.setPhase('windup', this.data.chainWindUp);
  }

  // Into it straight from another attack.
  chain() {
    this.chainNext = true;
    this.forceExecute();
  }

  // Ready to go now, wherever its AI is.
  get ready() { return this.world.time >= this.lastUseTime + this.data.cooldown && this.shouldExecute(); }

  step(dt) {
    const b = this.enemy.body, p = this.player;
    if (this.phase === 'windup' && this.chained && p && this.tracking()) {
      b.rotation += deltaAngle(b.rotation, Math.atan2(p.body.pos.y - b.pos.y, p.body.pos.x - b.pos.x)) * (1 - Math.exp(-dt * 10));
    }
    super.step(dt);
  }

  heatAt(i, now, k) { return i < 2 ? 0.5 * k : 0; }

  // Its antenna on side `sd` held as `pose`, from its head as it is in the simulation.
  antennaAt(sd, pose) { return antennaPts(this.crawler.framesNow()[0], sd, { time: this.world.time, antenna: () => pose }); }

  // Where antenna `sd` reaches over the last step, as capsules: its pose at a few moments
  // through the step, so a fast lash can't pass over the player between steps.
  sweep(sd, now) {
    const out = [];
    for (let k = 2; k >= 0; k--) {
      const pose = this.antennaPose(sd, now - (FIXED_DT * k) / 3);
      if (pose) out.push(...along(this.antennaAt(sd, pose), this.data.lashRadius));
    }
    return out;
  }
};

// ── Whip ───────────────────────────────────────────────────────────
// Its antennae as whips: one or both rise out to their side, then draw back behind it, curling
// out and back like a whip held back, drawing back further as it holds (`cock`, keyed), stiff and
// burning, its head rearing (`rear`); then it lashes across its front to `across` in
// `swingTime`, the tip trailing (`lag`), swinging `over` past where it ends, then settling back
// over `settle` as its tip cracks on past (`snap`). At random, just one antenna lashes
// (`oneOdds`), or one and then the other, `delay` after. Each lash cues on its tip; parried,
// it's stunned.
export class CentipedeWhipAbility extends Antennae(HitboxAbility) {
  constructor(enemy, data) {
    super(enemy, data, { type: 'group', parts: [] }, null, { kind: 'body', parryKnockback: 0, strikeSound: data.strikeSound, armOnStrike: false });
    this.hitbox = new ShapeHitbox(enemy, this, () => this.lashCapsules(0));
    this.second = new ShapeHitbox(enemy, this, () => this.lashCapsules(1));
    this.lashes = []; // [{ sd, from, to, at (after the strike) }]
  }

  execute() {
    super.execute();
    const d = this.data, sd = Math.random() < 0.5 ? 1 : -1, cocked = keyed(d.cock, 1);
    this.lashes = [{ sd, from: cocked, to: d.across, at: 0 }];
    if (Math.random() >= d.oneOdds) this.lashes.push({ sd: -sd, from: cocked, to: d.across, at: d.delay });
    this.cued2 = false;
    this.sound('centipedeBristle');
  }

  get end() { return this.lashes[this.lashes.length - 1].at + this.data.swingTime; }

  rearWant() { return this.phase === 'windup' ? this.data.rear : 0; }
  gapeWant(now) { return this.phase === 'windup' ? 0.5 * smoothStep01(progress(this, now)) : this.phase === 'active' ? 0.85 : 0; }

  advance() {
    super.advance();
    if (this.phase === 'active') this.phaseEndsAt = this.strikeAt + this.end + this.data.settle;
  }

  step(dt) {
    super.step(dt);
    if (this.phase !== 'active') return;
    const d = this.data, now = this.world.time, t = now - this.strikeAt, L = this.lashes;
    this.enemy.body.stop();
    [this.hitbox, this.second].forEach((h, k) => {
      const on = !!L[k] && t >= L[k].at && t < L[k].at + d.swingTime + FIXED_DT;
      if (on && !h.active && k) this.sound(d.strikeSound); // the first's sounds as it strikes
      h.setActive(on);
    });
    if (L[1] && !this.cued2 && t >= L[1].at - ATTACK_FX.cue.lead) { this.cued2 = true; if (L[1].at > ATTACK_FX.cue.lead) this.cueAt = now; }
  }

  // Antenna `sd` drawn back, lashing, or let go.
  antennaPose(sd, now) {
    const d = this.data, rest = C.feelers.antenna.spread, mine = this.lashes.filter((l) => l.sd === sd);
    if (!mine.length) return null;
    if (this.phase === 'windup') {
      const u = progress(this, now), k = smoothStep01(u * 1.6);
      return { ...keyed(d.cock, u), stiff: k, heat: k };
    }
    if (this.phase === 'active') {
      const t = now - this.strikeAt;
      let pose = mine[0].from;
      for (const l of mine) {
        if (t < l.at) break;
        pose = this.lashPose(l, t - l.at);
      }
      return { ...pose, stiff: 1, heat: 1 };
    }
    if (this.phase === 'recovery') {
      const k = 1 - smoothStep01(progress(this, now)), last = this.lashPose(mine[mine.length - 1], Infinity);
      return { angle: lerp(rest, last.angle, k), bend: last.bend * k, len: lerp(1, last.len, k), stiff: k, heat: k };
    }
    return null;
  }

  // A lash `t` after it began: its root swinging from `from` past `to` by `over`, its tip
  // trailing; then settling back to `to` as its tip cracks on past.
  lashPose(l, t) {
    const d = this.data, dir = Math.sign(l.to - l.from.angle), past = l.to + dir * d.over;
    if (t < d.swingTime) {
      const u = t / d.swingTime, e = u * u * (3 - 2 * u);
      return { angle: lerp(l.from.angle, past, e), bend: l.from.bend * (1 - e) - dir * d.lag * Math.sin(Math.PI * u), len: lerp(l.from.len, 1, e) };
    }
    const v = clamp01((t - d.swingTime) / d.settle);
    return { angle: lerp(past, l.to, smoothStep01(v)), bend: dir * d.snap * Math.sin(Math.PI * v), len: 1 };
  }

  // Its smear: behind an antenna as it lashes.
  smearing(sd) { return this.phase === 'active' && this.lashes.some((l) => l.sd === sd); }

  lashCapsules(k) {
    const l = this.lashes[k];
    return l ? this.sweep(l.sd, this.world.time) : [];
  }

  // The tip of the antenna about to lash (both, if they come together).
  cuePoints() {
    const now = this.world.time, L = this.lashes, tips = [];
    const tip = (sd) => { const pose = this.antennaPose(sd, now); if (pose) { const q = this.antennaAt(sd, pose).at(-1); tips.push({ x: q[0], y: q[1] }); } };
    if (this.phase === 'windup') { tip(L[0].sd); if (L[1] && L[1].at <= ATTACK_FX.cue.lead) tip(L[1].sd); }
    else if (L[1]) tip(L[1].sd);
    return toView(this.enemy, tips);
  }

  endActive() {
    super.endActive();
    this.second.setActive(false);
  }

  dispose() {
    super.dispose();
    this.second.destroy();
  }
}

// ── Spear ──────────────────────────────────────────────────────────
// Its head rears (`rear`), its antennae spreading out, then curling up at its sides in an S,
// out, back, then round forward again, their points turned the way it'll thrust, curling tighter
// as it gathers itself (`draw`, keyed), stiff and burning; then it steps in, `step` at
// `stepSpeed`, and thrusts them out together, uncurling (in the first `straighten` of it) and
// shooting out straight into a spear (`spear`), still
// curved, their points close but never touching, in `thrustTime`, stretching out `stretch` × as
// long and drawing back in through its `hold`. Its cue flashes at the spear's point; parried,
// it's stunned.
export class CentipedeSpearAbility extends Antennae(HitboxAbility) {
  constructor(enemy, data) {
    super(enemy, data, { type: 'group', parts: [] }, null, { kind: 'body', parryKnockback: 0, strikeSound: data.strikeSound });
    this.hitbox = new ShapeHitbox(enemy, this, () => [...this.sweep(1, this.world.time), ...this.sweep(-1, this.world.time)]);
  }

  execute() {
    super.execute();
    this.sound('centipedeRear');
  }

  rearWant() { return this.phase === 'windup' ? this.data.rear : 0; }
  gapeWant(now) { return this.phase === 'windup' ? 0.6 * smoothStep01(progress(this, now)) : 0; }

  antennaPose(sd, now) {
    const d = this.data, rest = C.feelers.antenna.spread, W = d.draw, S = d.spear;
    if (this.phase === 'windup') {
      const u = progress(this, now), k = smoothStep01(u * 1.6);
      return { ...keyed(W, u), stiff: k, heat: k };
    }
    if (this.phase === 'active') {
      // Uncurling straight while still short (in the first `straighten` of it), then shooting out.
      const t = now - this.strikeAt, drawn = keyed(W, 1), u = clamp01(t / d.thrustTime);
      const thrust = blendPose(drawn, { ...S, coil: 0 }, 1 - (1 - clamp01(u / d.straighten)) ** 2);
      thrust.len = t < d.thrustTime ? lerp(drawn.len, d.stretch, u * u) : lerp(d.stretch, 1, smoothStep01((t - d.thrustTime) / d.hold));
      return { ...thrust, stiff: 1, heat: 1 };
    }
    if (this.phase === 'recovery') {
      const k = 1 - smoothStep01(progress(this, now));
      return { angle: lerp(rest, S.angle, k), bend: S.bend * k, stiff: k, heat: k };
    }
    return null;
  }

  advance() {
    super.advance();
    if (this.phase === 'active') this.phaseEndsAt = this.strikeAt + this.data.thrustTime + this.data.hold;
  }

  strike() {
    const b = this.enemy.body, d = this.data, dir = fromAngle(b.rotation);
    const free = this.crawler.physics.rayLength(b.pos.x, b.pos.y, dir.x, dir.y, d.step + b.radius, 0.1);
    const far = clamp(free - b.radius - 0.1, 0, d.step);
    this.to = { x: b.pos.x + dir.x * far, y: b.pos.y + dir.y * far };
  }

  step(dt) {
    super.step(dt);
    const b = this.enemy.body;
    if (this.phase === 'windup') b.stop();
    else if (this.phase === 'active') this.crawler.moveTo(this.to, this.data.stepSpeed, dt);
    else if (this.phase === 'recovery') b.stop();
  }

  // Its smear: as it thrusts.
  smearing() { return this.phase === 'active'; }

  // The spear's point, where it will be.
  cuePoints() {
    const S = { ...this.data.spear, len: this.data.stretch, stiff: 1 }, a = this.antennaAt(1, S).at(-1), c = this.antennaAt(-1, S).at(-1);
    return toView(this.enemy, [{ x: (a[0] + c[0]) / 2, y: (a[1] + c[1]) / 2 }]);
  }
}
