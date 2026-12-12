// Crystallhage: wounds turn to rose crystal. A hit that hurts the player bursts crystals out of
// their body all round, which go with them; and, the likelier the nearer a wall is, clusters of
// big ones out of the walls round them, each driving at an enemy of its own, or out past
// the player if there are none left. Any damage to an enemy (but its own) can draw a cluster
// at that enemy the same way, likelier with every hit that doesn't. A cluster picks its wall at random, not the nearest, and grows to
// its full size whatever it meets on the way, striking everything it touches once, the harder
// the nearer that is to a wall. It tears out almost at once, stands a moment, then snaps apart
// from the tips down while what's left of it sinks back into the wall. A swing at a wall
// sends veins of it into the wall (WallVeins) and clusters out of any side of the walls round
// the player, and a druse breaking bursts into a ball of them.
import { Container, MeshSimple, Sprite } from 'pixi.js';
import { Aspect } from './aspect.js';
import { WallVeins } from './wallVeins.js';
import { Entity } from '../game/entity.js';
import { FIXED_DT } from '../data/config.js';
import { clamp, clamp01, lerp, pickWeighted, randInt, randRange, randSign, TAU } from '../engine/math.js';
import { tex } from '../render/assets.js';
import { SPIKE_ART, SPIKES } from '../render/sprites/aspects/crystallhage.js';
import { hurtBySegment } from '../game/hurtbox.js';

const DEG = Math.PI / 180;
const RAYS = 48; // how many ways a wall is looked for
const STEEPEST = 0.45; // the least a cluster faces out of its wall (the cosine of how far it leans)
const EMBED = 0.26; // how far inside the wall's edge a crystal is cut off, so it covers the outline
const POKE = 0.07; // how far into a wall one of a ball's that meets it goes
const BITE = 0.3; // how far into another wall one that meets it digs
const pick = ([min, max]) => randRange(min, max);
const easeOut = (t) => 1 - (1 - t) ** 3;
const alive = (t) => !!t && !t.dead && !t.dying;
const targetable = (e) => alive(e) && !e.untargetable;

export class CrystallhageAspect extends Aspect {
  constructor(player, data) {
    super(player, data);
    this.drawn = new WeakMap(); // enemy → when it last drew a cluster
    this.skin = null; // the crystals out of the player's body, the last lot of them
    this.struckAt = -Infinity; // when a swing at a wall last drew some
    this.bonus = 0; // added to the chance of the next hit on an enemy, from those that drew nothing
  }

  onHurt() {
    const p = this.player;
    if (p.health <= 0) return;
    this.used();
    this.skin?.end();
    this.skin = this.world.add(new BodyCrystals(this));

    const H = this.data.hurt, at = { ...p.body.pos };
    if (!this.roll(H, at, p.body.radius)) return;
    const near = this.around(at, H.range);
    this.draw(H, at, near, clamp(near.length, ...H.count));
  }

  // A swing at a wall, at `hit`, sends veins into it and clusters out of the walls round the
  // player, the more of them the more enemies are near.
  onHitWall(hit) {
    const S = this.data.strike, w = this.world, at = { ...this.player.body.pos };
    if (this.now - this.struckAt < S.rest) return;
    this.struckAt = this.now;
    this.used();
    const near = this.around(at, S.range, false), n = near.length;
    const spots = this.outbreaks(S, at, near, S.count + Math.max(0, Math.floor((n - S.more) / S.every) + 1));
    for (const s of spots) w.add(new WallCluster(this, s, S.range, S.damage));
    const inward = Math.atan2(hit.y - at.y, hit.x - at.x), out = inward + Math.PI, F = this.data.fx, B = F.veins.burst;
    w.add(new WallVeins(w, F, { x: hit.x, y: hit.y }, inward));
    flash(w, hit.x, hit.y, B.flash, F);
    w.effects.burst(hit.x, hit.y, out, B.sparks);
    w.debris.burst(hit.x + Math.cos(out) * 0.15, hit.y + Math.sin(out) * 0.15, out, 1.2, { ...B.chips, colors: F.shards });
  }

  // `n` places for clusters to break out, picked at random from every side of every wall within
  // reach of `at`, whichever way it faces, and apart from each other (as `how`, the data's
  // strike, has it). Each aims at an enemy of its own of `near` if it has one in sight, or else
  // straight out, give or take.
  outbreaks(how, at, near, n) {
    const { range, far, seek, apart, lean } = how, left = new Set(near), out = [];
    let sides = wallSides(this.world.physics, at, range);
    while (out.length < n && sides.length) {
      for (const s of sides) {
        s.aims = [...left].map((t) => ({ t, dx: t.at.x - s.x, dy: t.at.y - s.y })).filter(({ t, dx, dy }) => {
          const d = Math.hypot(dx, dy);
          return d <= range && d > 0.3 && dx * s.nx + dy * s.ny >= STEEPEST * d && this.sees({ x: s.x + s.nx * 0.1, y: s.y + s.ny * 0.1 }, t.at);
        });
        s.weight = Math.max(0.5, Math.hypot(s.x - at.x, s.y - at.y)) ** far * (s.aims.length ? seek : 1);
      }
      const s = pickWeighted(sides), aim = s.aims[randInt(0, s.aims.length)];
      if (aim) left.delete(aim.t);
      out.push({
        x: s.x, y: s.y, nx: s.nx, ny: s.ny, dist: aim ? Math.hypot(aim.dx, aim.dy) : 0,
        angle: aim ? Math.atan2(aim.dy, aim.dx) : Math.atan2(s.ny, s.nx) + randRange(-lean, lean) * DEG,
      });
      sides = sides.filter((q) => Math.hypot(q.x - s.x, q.y - s.y) >= apart);
    }
    return out;
  }

  onPropBroken(prop) {
    if (prop.typeKey !== this.data.ball.prop) return;
    this.world.add(new CrystalBall(this, { ...prop.body.pos }));
    this.used();
  }

  // The enemies within `range` of `at`, and in sight of it unless not `seen`, nearest first:
  // [{ e, at (where to aim) }].
  around(at, range, seen = true) {
    const far = (t) => Math.hypot(t.at.x - at.x, t.at.y - at.y);
    return this.world.enemies.filter(targetable).map((e) => ({ e, at: this.aimAt(e) }))
      .filter((t) => far(t) <= range + t.e.body.radius && (!seen || this.sees(at, t.at))).sort((a, b) => far(a) - far(b));
  }

  // Grows `n` clusters (as `how`, the data's, has them) out of the walls round `at`, each at
  // its own of `near` (around), out of a different wall if it can; any left over shoot out past `at`.
  draw(how, at, near, n) {
    const taken = new Set(); // walls already grown from
    for (let i = 0; i < n; i++) {
      if (near[i] && this.erupt(near[i].at, how, taken, at)) continue;
      this.erupt(this.stray(at, how.stray), how, taken, at);
    }
  }

  // Somewhere in the open `out` ([min, max]) from `at`, or `at` itself if it finds nowhere.
  stray(at, out) {
    for (let tries = 0; tries < 12; tries++) {
      const a = Math.random() * TAU, d = pick(out), by = { x: at.x + Math.cos(a) * d, y: at.y + Math.sin(a) * d };
      if (this.sees(at, by)) return by;
    }
    return at;
  }

  onEnemyDamaged(enemy, _damage, cause) {
    if (enemy.health <= 0 || !targetable(enemy)) return; // nothing left to aim at
    if (this.player.aspects.weapon?.repeats(enemy, cause)) return; // a shot counts once for an enemy, not once a pellet
    const W = this.data.wound, at = this.aimAt(enemy);
    if (this.now - (this.drawn.get(enemy) ?? -Infinity) < W.rest) return;
    if (!this.roll(W, at, enemy.body.radius, this.bonus) || !this.erupt(at, W)) { this.bonus += W.bonus; return; }
    this.bonus = 0;
    this.drawn.set(enemy, this.now);
    this.used();
  }

  // Where to aim at an enemy: its middle, or if that's in the wall (a Moray), what shows of it.
  aimAt(e) {
    const { x, y } = e.body.pos;
    return this.world.physics.isWall(Math.floor(x), Math.floor(y)) ? e.closestPoint(this.player.body.pos) : { x, y };
  }

  sees(a, b) {
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    return d < 1e-3 || this.world.physics.rayLength(a.x, a.y, (b.x - a.x) / d, (b.y - a.y) / d, d) >= d;
  }

  // How far a body of radius `r` at `at` is from the nearest wall: Infinity if that's past `range`.
  wallDistance(at, r, range) {
    const q = this.world.physics.wallPoint(at.x, at.y, range + r);
    return q ? Math.max(0, Math.hypot(q.x - at.x, q.y - at.y) - r) : Infinity;
  }

  roll({ range, sure, least }, at, r, bonus = 0) {
    const d = this.wallDistance(at, r, range);
    return d <= sure || (d <= range && Math.random() < lerp(1, least, (d - sure) / (range - sure)) + bonus);
  }

  // Grows a cluster at `at`, dealing `damage`, out of a wall within `range` of it, picked at random: one not in
  // `taken` if there is one (it's added), and no farther than `range` from `round` if given and
  // any is that near. Whether there was a wall to grow from.
  erupt(at, { range, damage }, taken = null, round = null) {
    let spots = wallSpots(this.world.physics, at, range);
    const narrow = (f) => { const left = spots.filter(f); if (left.length) spots = left; };
    if (round) narrow((s) => Math.hypot(s.x - round.x, s.y - round.y) <= range);
    if (taken) narrow((s) => !taken.has(s.wall));
    if (!spots.length) return false;
    const walls = [...new Set(spots.map((s) => s.wall))], wall = walls[randInt(0, walls.length)];
    taken?.add(wall);
    this.world.add(new WallCluster(this, pickWeighted(spots.filter((s) => s.wall === wall)), range, damage));
    return true;
  }
}

// Where a crystal could break out of a wall and drive straight at `at` from no farther than
// `range`: [{ x, y, wall (the face it's on), nx, ny (out of it), angle, dist, weight }], weighted
// toward those facing squarely out.
function wallSpots(physics, at, range) {
  const spots = [], turn = Math.random() * TAU;
  for (let i = 0; i < RAYS; i++) {
    const a = turn + ((i + Math.random()) / RAYS) * TAU, dx = Math.cos(a), dy = Math.sin(a), step = 0.05;
    const t = physics.rayLength(at.x, at.y, dx, dy, range, step);
    if (t >= range || t <= 0) continue;
    // Which side of the tile it met, by the tile it came from.
    const cx = Math.floor(at.x + dx * t), cy = Math.floor(at.y + dy * t);
    const acrossX = Math.floor(at.x + dx * (t - step)) !== cx, acrossY = Math.floor(at.y + dy * (t - step)) !== cy;
    if (acrossX === acrossY) continue; // a corner
    const face = acrossX ? Math.abs(dx) : Math.abs(dy);
    if (face < STEEPEST) continue;
    const edge = acrossX ? (dx > 0 ? cx : cx + 1) : (dy > 0 ? cy : cy + 1);
    const dist = acrossX ? (edge - at.x) / dx : (edge - at.y) / dy;
    spots.push({
      x: at.x + dx * dist, y: at.y + dy * dist, wall: `${acrossX ? 'x' : 'y'}${edge}${acrossX ? dx > 0 : dy > 0}`,
      nx: acrossX ? -Math.sign(dx) : 0, ny: acrossX ? 0 : -Math.sign(dy), angle: a + Math.PI, dist, weight: face * face,
    });
  }
  return spots;
}

// Somewhere on every side of a wall tile that faces open floor, within `range` of `at`, seen from
// there or not: [{ x, y, nx, ny (out of it) }].
function wallSides(physics, at, range) {
  const sides = [];
  for (let cx = Math.floor(at.x - range); cx <= at.x + range; cx++) {
    for (let cy = Math.floor(at.y - range); cy <= at.y + range; cy++) {
      if (!physics.isWall(cx, cy)) continue;
      for (const [nx, ny] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (physics.isWall(cx + nx, cy + ny)) continue;
        const along = randRange(0.2, 0.8), x = cx + (nx ? (nx + 1) / 2 : along), y = cy + (ny ? (ny + 1) / 2 : along);
        if (Math.hypot(x - at.x, y - at.y) <= range) sides.push({ x, y, nx, ny });
      }
    }
  }
  return sides;
}

// A lot of crystals that grow, stand and go together, striking everything they touch once.
// `crystals`: what's shown of each (Crystal), with where it strikes: { view, ax, ay, dx, dy, len, r, late },
// and for one that's bent (Crystal), { at, dx, dy } of its far part as `bend`. `room`: how much of it
// has room to be out, if that changes, and `shown`: how much is, easing after that.
class Growth extends Entity {
  constructor(aspect, layer) {
    const w = aspect.world;
    super(w);
    this.aspect = aspect;
    this.data = aspect.data;
    this.born = w.time;
    this.endsAt = w.time + this.data.fx.grow.time + this.data.fx.grow.late + this.data.hold;
    this.ended = false;
    this.struck = new Set();
    this.crystals = [];
    this.view = layer.addChild(new Container());
    this.light = this.view.addChild(new Sprite({ texture: tex.mist, anchor: 0.5 }));
    this.light.blendMode = 'add';
    this.light.tint = this.data.fx.color;
    this.light.alpha = 0;
  }

  // Where it's rooted, to strike from and to draw at.
  get origin() { return { x: 0, y: 0 }; }

  // 0…1: how far out a crystal is at `t`, while it still stands.
  grown(c, t) { return clamp01((t - this.born - c.late) / this.data.fx.grow.time); }

  end() {
    if (this.ended) return;
    this.ended = true;
    this.endsAt = Math.min(this.endsAt, this.world.time);
    this.world.sound('crystalBreak', this.middle());
  }

  middle() { return this.origin; }

  step() {
    const w = this.world, t = w.time;
    if (!this.ended && t >= this.endsAt) this.end();
    if (this.ended) {
      if (t - this.endsAt >= this.data.fx.end.time * 2) this.destroy();
      return;
    }
    const o = this.origin, caps = [];
    for (const c of this.crystals) {
      const l = Math.min(c.len * easeOut(this.grown(c, t + FIXED_DT)), c.room ?? c.len);
      if (l <= 0.02) continue;
      const x = o.x + c.ax, y = o.y + c.ay, B = c.bend, m = B ? Math.min(l, B.at) : l, mx = x + c.dx * m, my = y + c.dy * m;
      caps.push([x, y, mx, my, c.r, c]);
      if (l > m) caps.push([mx, my, mx + B.dx * (l - m), my + B.dy * (l - m), c.r, c]);
    }
    for (const e of [...w.enemies, ...w.props]) {
      if (this.struck.has(e) || !alive(e) || e.aloft) continue;
      const by = caps.find(([ax, ay, bx, by, r]) => hurtBySegment(e, ax, ay, bx, by, r));
      if (!by) continue;
      this.struck.add(e);
      this.strike(e, by[5]);
    }
  }

  // Struck for `damage` by crystal `c`, from `src`, driven along it.
  hit(e, c, damage, force, src) {
    const w = this.world, at = e.closestPoint(src);
    w.effects.burst(at.x, at.y, Math.atan2(c.dy, c.dx), this.data.fx.hit);
    const landed = e.takeDamage(damage * w.adrenaline.damageMultiplier, at, src, this.data.id);
    if (landed && alive(e)) e.applyKnockback?.(force, src);
  }

  render(alpha, dt) {
    const F = this.data.fx, now = this.world.time - (1 - alpha) * FIXED_DT;
    const over = this.ended ? clamp01((now - this.endsAt) / F.end.time) : 0;
    const { x, y } = this.drawnAt(alpha);
    this.view.position.set(x, y);
    const g = clamp01((now - this.born) / (F.grow.time + F.grow.late));
    this.light.alpha = F.wall.glow.alpha * g * (1 + 0.8 * Math.exp(-(now - this.born) * 9)) * (1 - over) * (1 + 0.08 * Math.sin(now * 5));
    for (const c of this.crystals) {
      // Out with a little overshoot, settling straight after.
      const s = (now - this.born - c.late) / F.grow.time;
      const k = s < 1 ? easeOut(clamp01(s)) : 1 + F.grow.over * Math.sin(Math.min(1, (s - 1) / 1.5) * Math.PI);
      const flash = s <= 0 ? 0 : (1 - clamp01((s * F.grow.time) / F.grow.flash)) ** 2;
      c.view.render(c.shown === undefined ? k : Math.min(k, c.shown / c.len), flash, over, dt, (px, py) => this.splinter(x + px, y + py));
    }
  }

  drawnAt() { return this.origin; }

  // A piece snapping off at (x, y).
  splinter(x, y) {
    const F = this.data.fx, w = this.world;
    w.debris.burst(x, y, 0, Math.PI, { ...F.splinters, colors: F.shards });
    w.effects.burst(x, y, 0, F.snap);
  }

  dispose() { this.view.destroy({ children: true }); }
}

// Crystals out of one spot every way.
class Bristle extends Growth {
  // Adds `n` of them evenly round, the i-th reaching `reach(i)` from the middle, `look` ({ from,
  // tilt, bend }: how far from the middle they're rooted, how they lean and turn) and `width` as
  // [min, max] half widths. `room(x, y, dx, dy, max)`: how far one can go from there.
  bristle(n, reach, width, { from, tilt, bend: B }, room = null) {
    const F = this.data.fx, spin = Math.random() * TAU;
    const order = Array.from({ length: n }, (_, i) => i).sort(() => Math.random() - 0.5), crooked = new Set(order.slice(0, Math.round(n * B.share)));
    for (let i = 0; i < n; i++) {
      const a = spin + ((i + randRange(-0.25, 0.25)) / n) * TAU, ax = Math.cos(a) * from, ay = Math.sin(a) * from;
      const half = pick(width), lean = a + randRange(-tilt, tilt) * DEG, dx = Math.cos(lean), dy = Math.sin(lean);
      let len = reach(i) - from, bend = null;
      if (crooked.has(i)) {
        const at = pick(B.at), turn = pick(B.deg) * DEG * randSign();
        len /= Math.hypot(at + (1 - at) * Math.cos(turn), (1 - at) * Math.sin(turn)); // grown longer, so its tip's as far out all the same
        bend = { at: at * len, turn, dx: Math.cos(lean + turn), dy: Math.sin(lean + turn) };
      }
      if (room) {
        const near = room(ax, ay, dx, dy, bend ? bend.at : len);
        if (near < (bend ? bend.at : len)) { len = near; bend = null; } // into a wall before it turns, if it does
        else if (bend) len = bend.at + room(ax + dx * bend.at, ay + dy * bend.at, bend.dx, bend.dy, len - bend.at);
        if (len < half) continue;
      }
      const view = new Crystal(this.view, F, { x: ax, y: ay, angle: lean, len, half, bend });
      this.crystals.push({ view, ax, ay, dx, dy, len, bend, r: half * 0.8, late: Math.random() * F.grow.late });
    }
  }
}

// The crystals out of the player's body, going with them.
class BodyCrystals extends Bristle {
  constructor(aspect) {
    const p = aspect.player, w = aspect.world;
    super(aspect, w.layers.playerBack); // under the enemies and the player, so neither is lost in them
    this.player = p;
    const F = this.data.fx, B = F.body, at = this.origin, { reach } = this.data.body;
    this.light.width = this.light.height = reach * 2.4;
    for (const R of F.ball.rings) this.bristle(R.count, () => reach * pick(R.length), R.width, F.ball);
    this.fit();
    for (const c of this.crystals) c.shown = c.room;
    flash(w, at.x, at.y, B.flash, F);
    w.effects.burst(at.x, at.y, 0, B.sparks);
    w.sound('crystalBurst', at, { pitch: 1.12 });
  }

  get origin() { return this.player.body.pos; }
  drawnAt(alpha) { return this.player.body.lerpPos(alpha); }

  step(dt) {
    if (!this.ended && this.player !== this.world.livePlayer) this.end();
    this.fit();
    super.step(dt);
  }

  // Finds how much of each has room from where the player is now: one that meets a wall is
  // pushed back in until its tip just digs into it.
  fit() {
    const { x, y } = this.origin, { physics } = this.world;
    const clear = (ax, ay, dx, dy, max) => {
      const d = physics.rayLength(ax, ay, dx, dy, max);
      return d < max ? Math.min(max, d + POKE) : max;
    };
    for (const c of this.crystals) {
      const B = c.bend, near = B ? B.at : c.len, ax = x + c.ax, ay = y + c.ay;
      c.room = clear(ax, ay, c.dx, c.dy, near);
      if (B && c.room === near) c.room += clear(ax + c.dx * near, ay + c.dy * near, B.dx, B.dy, c.len - near);
    }
  }

  render(alpha, dt) {
    const k = 1 - Math.exp(-35 * dt);
    for (const c of this.crystals) c.shown += (c.room - c.shown) * k;
    super.render(alpha, dt);
  }

  strike(e, c) { this.hit(e, c, this.data.body.damage, this.data.body.enemyKnockbackForce, { ...this.origin }); }
}

// A big ball of them bursting out of `at`, where a druse broke, stopping at any walls.
class CrystalBall extends Bristle {
  constructor(aspect, at) {
    const w = aspect.world;
    super(aspect, w.layers.projectiles);
    this.at = at;
    const F = this.data.fx, B = F.ball, { reach } = this.data.ball;
    this.light.width = this.light.height = reach * 2.4;
    const room = (x, y, dx, dy, max) => {
      const d = w.physics.rayLength(at.x + x, at.y + y, dx, dy, max);
      return d < max ? d + POKE : max;
    };
    for (const R of B.rings) this.bristle(R.count, () => reach * pick(R.length), R.width, B, room);
    flash(w, at.x, at.y, B.flash, F);
    w.effects.burst(at.x, at.y, 0, B.sparks);
    w.camera.shakeAtLeast(F.wall.shake);
    w.sound('crystalBurst', at, { pitch: 1.12 });
  }

  get origin() { return this.at; }
  strike(e, c) { this.hit(e, c, this.data.ball.damage, this.data.ball.enemyKnockbackForce, this.at); }
}

// A cluster out of the wall at `spot` (wallSpots), driving along its angle, dealing damage[0] to
// what's touching a wall down to damage[1] at `range` from one.
class WallCluster extends Growth {
  constructor(aspect, spot, range, damage) {
    const w = aspect.world;
    super(aspect, w.layers.projectiles);
    const { physics } = w, C = this.data.cluster, F = this.data.fx, W = F.wall;
    this.spot = spot;
    // Roots of it in the wall, as long as it stands, and over them what of its crystals is in there.
    w.add(new WallVeins(w, F, { x: spot.x, y: spot.y }, Math.atan2(-spot.ny, -spot.nx), { ...W.roots, hold: this.endsAt - w.time, fade: F.end.time }));
    this.inside = w.levelView.under.addChild(new Container());
    this.inside.position.set(spot.x, spot.y);
    this.inside.addChild(this.light); // behind them in there: over them it'd show where each is cut off
    this.range = range;
    this.damage = damage;
    const free = (x, y, dx, dy, max) => physics.rayLength(x + dx * 0.1, y + dy * 0.1, dx, dy, max) + 0.1;
    const dx = Math.cos(spot.angle), dy = Math.sin(spot.angle), tx = -spot.ny, ty = spot.nx; // along the wall
    const full = Math.max(range * pick(C.size), Math.min(range, spot.dist + C.past));
    const run = free(spot.x, spot.y, dx, dy, full), len = Math.min(full, run + BITE);
    const half = clamp(full * C.width, ...C.thick);

    const grow = (along, angle, length, width, late) => {
      const ax = tx * along, ay = ty * along, x = spot.x + ax, y = spot.y + ay;
      const wall = (d) => physics.isWall(Math.floor(x + spot.nx * d), Math.floor(y + spot.ny * d));
      if (!wall(-0.1) || wall(0.1)) return; // past the wall's end
      const cx = Math.cos(angle), cy = Math.sin(angle), out = cx * spot.nx + cy * spot.ny;
      if (out < 0.2) return; // flat along it
      const l = Math.min(length, free(x, y, cx, cy, length) + BITE);
      // How far the wall's edge leans across it: the crystal is cut off along that.
      const slant = (cy * spot.nx - cx * spot.ny) / out;
      const view = new Crystal(this.view, F, { x: ax, y: ay, angle, len: l, half: width, slant, embed: EMBED / out, inside: this.inside, deep: Math.min(pick(F.wall.deep), l * 0.6) });
      this.crystals.push({ view, ax, ay, dx: cx, dy: cy, len: l, r: width * 0.75, late });
    };
    C.flanks.forEach((f, i) => {
      for (const side of Math.random() < 0.5 ? [1, -1] : [-1, 1]) {
        const jit = () => randRange(0.8, 1.2);
        // `along` the wall and turned the same way, so they fan out.
        const lean = Math.sign(tx * -dy + ty * dx) || 1;
        grow(side * f.along * half * jit(), spot.angle + side * lean * f.deg * DEG * jit(), full * f.length * jit(), Math.max(0.12, half * f.width * jit()), F.grow.late * (1 - i / C.flanks.length) * Math.random());
      }
    });
    grow(0, spot.angle, len, half, 0);
    // Light over its base, in the wall and out of it alike.
    this.bloom = this.view.addChild(new Sprite({ texture: tex.mist, anchor: 0.5, blendMode: 'add', tint: F.color, alpha: 0 }));
    this.bloom.width = this.bloom.height = W.bloom.size;

    this.tip = { x: spot.x + dx * len, y: spot.y + dy * len };
    this.mid = { x: spot.x + dx * len * 0.5, y: spot.y + dy * len * 0.5 };
    this.light.width = this.light.height = W.glow.size;
    const { x, y } = spot;
    flash(w, x, y, W.flash, F);
    w.effects.burst(x, y, spot.angle, W.sparks);
    w.effects.burst(x, y, spot.angle, W.hot);
    w.debris.burst(x + spot.nx * 0.15, y + spot.ny * 0.15, spot.angle, 0.9, { ...W.chips, colors: F.shards });
    w.deathFx.flare(tex.glint, this.tip.x, this.tip.y, Math.random() * TAU, { delay: F.grow.time * 0.7, time: W.tip.time, w0: W.tip.size * 0.5, h0: W.tip.size * 0.5, w1: W.tip.size, h1: W.tip.size, color0: 0xffffff, color1: F.color });
    w.levelView.impact(x, y, 1); // (World.stirWall would thump like a drum over the sound of rock)
    if (run < full) w.levelView.impact(spot.x + dx * run, spot.y + dy * run, 0.7);
    w.camera.shakeAtLeast(W.shake);
    w.sound('crystalBurst', this.mid);
  }

  get origin() { return this.spot; }
  middle() { return this.mid; }

  render(alpha, dt) {
    super.render(alpha, dt);
    this.bloom.alpha = (this.light.alpha * this.data.fx.wall.bloom.alpha) / this.data.fx.wall.glow.alpha;
  }

  dispose() { super.dispose(); this.inside.destroy({ children: true }); }

  strike(e, c) {
    const k = clamp01(this.aspect.wallDistance(this.aspect.aimAt(e), e.body.radius, this.range) / this.range);
    this.hit(e, c, lerp(...this.damage, k), this.data.cluster.enemyKnockbackForce, { x: this.spot.x + c.ax, y: this.spot.y + c.ay });
  }
}

// A flash of light at (x, y).
function flash(w, x, y, { size, grow, time, alpha }, F) {
  w.deathFx.flare(tex.mist, x, y, 0, { time, w0: size, h0: size, w1: size * grow, h1: size * grow, alpha, color0: F.hot, color1: F.color });
}

// What's shown of one crystal, `len` long and `half` to either side, rooted at (x, y) in its
// parent and pointing along `angle`. It slides out of its root, cut off there along a line
// leaning `slant` (how far along it, per unit across) and `embed` behind it, so it seems to
// come out of the wall; given a container under the floor as `inside`, the rest of it shows in there,
// splintering away over `deep` behind its root. With a `bend` ({ at, turn }) it turns sharply by `turn`, `at` along its
// way. Breaking, it snaps off piece by piece from the tip, each drifting off and shrinking
// away, while the rest slides back in.
class Crystal {
  constructor(parent, F, { x, y, angle, len, half, slant = 0, embed = 0, bend = null, inside = null, deep = 0 }) {
    this.F = F;
    this.len = len;
    this.slant = slant;
    this.embed = embed;
    this.bend = bend;
    const A = SPIKE_ART, kind = len / half > 6 ? 'long' : 'short';
    const name = `crystal_${kind}_${randInt(0, SPIKES[kind])}`;
    this.texture = tex[name];
    const back = half * Math.abs(slant); // how far behind its root it starts, so that line never runs off it
    this.w = (len + back) / (A.tip - A.root); // the whole sprite's size
    this.start = -back - A.root * this.w; // where its sprite starts along it
    this.h = half / A.half;
    this.flip = Math.random() < 0.5 ? -1 : 1;
    this.root = parent.addChild(new Container());
    this.root.position.set(x, y);
    this.root.rotation = angle;
    this.body = this.strip();
    this.sheen = this.strip('add'); // the same again in light, while it's white-hot
    this.inner = null; // in the wall: the same again, from its root on, and its end behind that
    if (inside) {
      const root = inside.addChild(new Container());
      root.position.set(x, y);
      root.rotation = angle;
      const part = (blendMode) => {
        const end = root.addChild(new Sprite({ texture: tex[`${name}_end`], anchor: { x: 1, y: 0.5 }, x: 0.01, blendMode }));
        end.height = this.h;
        end.scale.y *= this.flip;
        return { end, strip: this.strip(blendMode, root) };
      };
      this.inner = { root, body: part('normal'), sheen: part('add'), deep };
    }
    this.pieces = []; // snapped off: { view, vx, vy, spin, age, life }
    // Where it'll snap, from the tip down: how far along it and how far that line leans.
    const n = Math.random() < F.end.whole ? 0 : randInt(2, F.end.breaks + 1), from = randRange(0.1, 0.35);
    this.cuts = Array.from({ length: n }, (_, i) => ({
      at: len * lerp(from, 0.9, (i + randRange(0.2, 0.8)) / n), lean: randRange(-0.7, 0.7), when: lerp(0.5, 0, (i + Math.random() * 0.6) / n),
    })).sort((a, b) => b.at - a.at);
    this.end = { at: len * 2, lean: 0 }; // where what's left of it ends
  }

  // A length of it to lay: one quad, and another past the bend if it has one.
  strip(blendMode = 'normal', parent = this.root) {
    const view = parent.addChild(new Container());
    const quad = () => {
      const m = view.addChild(new MeshSimple({ texture: this.texture, vertices: new Float32Array(8), uvs: new Float32Array(8), indices: new Uint32Array([0, 1, 2, 1, 3, 2]) }));
      m.blendMode = blendMode;
      return m;
    };
    const near = quad(), far = this.bend ? quad() : null;
    if (far) { far.position.set(this.bend.at, 0); far.rotation = this.bend.turn; }
    view.visible = false;
    return { view, near, far };
  }

  // Lays a strip over the part of the crystal between two lines across it ({ at, lean }: how far
  // along it, plus `lean` per unit across), `shift`ed along its way and `fat` times as wide.
  lay({ near, far }, a, b, shift = 0, fat = 1) {
    if (!far) { this.quad(near, a, b, shift, fat); return; }
    // Mitred where it turns, so its two parts meet along one crisp line.
    const at = this.bend.at - shift, lean = Math.tan(this.bend.turn / 2);
    near.visible = a.at < at;
    far.visible = b.at > at;
    if (near.visible) this.quad(near, a, far.visible ? { at, lean: -lean } : b, shift, fat);
    if (far.visible) this.quad(far, near.visible ? { at, lean } : a, b, shift - this.bend.at, fat);
  }

  quad(m, a, b, shift, fat) {
    const { w, h, flip, start } = this, v = m.vertices, uv = m.geometry.uvs;
    const along = (line, y) => clamp(line.at + line.lean * y, start, start + w);
    [-1, 1].forEach((side, i) => {
      const y = (side * h * fat) / 2, x0 = along(a, y), x1 = Math.max(x0, along(b, y));
      [x0, x1].forEach((x, j) => {
        const k = (j * 2 + i) * 2;
        v[k] = x + shift; v[k + 1] = y;
        uv[k] = (x - start) / w; uv[k + 1] = 0.5 + (side * flip) / 2;
      });
    });
    m.geometry.getBuffer('aUV').update();
  }

  // k: how far out it is (a little past 1 as it overshoots); hot: 0…1, how white-hot; over:
  // 0…1 through breaking up. `snapped(x, y)`: called with where each piece snaps off, from its parent.
  render(k, hot, over, dt, snapped) {
    const { F, len, body, sheen } = this;
    const sink = over * over * over; // sliding back in, slowly at first
    const shift = (Math.min(k, 1) - 1 - sink) * len;
    while (over > 0 && this.cuts.length && over >= this.cuts[0].when) this.snap(this.cuts.shift(), shift, snapped);
    body.view.visible = k > 0.01 && over < 1;
    sheen.view.visible = body.view.visible && (hot > 0.01 || over > 0);
    for (const s of [body, sheen]) {
      if (!s.view.visible) continue;
      // Only what's out of its root shows.
      this.lay(s, { at: -shift - this.embed, lean: this.slant }, this.end, shift, lerp(0.6, 1, Math.min(1, k)));
      s.view.scale.x = Math.max(1, k);
    }
    body.view.alpha = lerp(F.alpha, 1, hot);
    if (this.inner) {
      const { root, deep } = this.inner;
      root.visible = body.view.visible;
      root.alpha = 1 - sink;
      for (const [part, outer] of [[this.inner.body, body], [this.inner.sheen, sheen]]) {
        part.strip.view.visible = part.end.visible = outer.view.visible; // lit as it is outside
        if (!root.visible || !outer.view.visible) continue;
        this.lay(part.strip, { at: -shift, lean: 0 }, this.end, shift, lerp(0.6, 1, Math.min(1, k)));
        part.end.scale.x = (deep * Math.min(1, k)) / part.end.texture.width;
        part.strip.view.alpha = part.end.alpha = outer.view.alpha;
      }
    }
    sheen.view.alpha = Math.max(hot, 0.5 * Math.sin(Math.min(1, over * 1.5) * Math.PI));
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const p = this.pieces[i];
      p.age += dt;
      const t = p.age / p.life;
      if (t >= 1) { p.view.destroy({ children: true }); this.pieces.splice(i, 1); continue; }
      const drag = Math.exp(-3 * dt);
      p.vx *= drag; p.vy *= drag;
      p.view.x += p.vx * dt; p.view.y += p.vy * dt;
      p.view.rotation += p.spin * dt;
      p.view.scale.set(1 - t * t);
      p.view.alpha = F.alpha * (1 - t ** 3);
    }
  }

  // Snaps off what's past `cut`.
  snap(cut, shift, snapped) {
    const E = this.F.end, B = this.bend, x = (cut.at + Math.min(this.end.at, this.len)) / 2 + shift; // its middle, along its way
    const piece = this.strip(), { view } = piece;
    this.lay(piece, cut, this.end, shift);
    this.end = cut;
    const turned = B && x > B.at ? B.turn : 0, c = Math.cos(turned), s = Math.sin(turned), past = turned ? x - B.at : 0;
    const mx = x - past + c * past, my = s * past;
    view.pivot.set(mx, my);
    view.position.set(mx, my);
    view.visible = true;
    const on = pick(E.drift), side = randRange(-1, 1) * E.drift[1];
    this.pieces.push({ view, vx: c * on - s * side, vy: s * on + c * side, spin: randRange(-E.spin, E.spin), age: 0, life: E.time * randRange(0.7, 1.1) });
    const { x: rx, y: ry, rotation: a } = this.root;
    snapped(rx + Math.cos(a) * mx - Math.sin(a) * my, ry + Math.sin(a) * mx + Math.cos(a) * my);
  }
}
