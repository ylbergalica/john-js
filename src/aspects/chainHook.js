// The Shotgun's chain hook (src/aspects/shotgun.js), slung under its barrels: thrown `out` along
// the aim, leaning a little into the farthest enemy it can get to, it bites into the first
// enemy, prop or wall it meets. An enemy is struck and held
// stunned, and the player is `haul`ed to it along the chain, over anything in the way. Then, or
// having met nothing by the end of its range, it flies `back` to them.
import { Container, Sprite } from 'pixi.js';
import { Entity } from '../game/entity.js';
import { clamp01, deltaAngle, dist, lerp, norm, randRange } from '../engine/math.js';
import { FIXED_DT, WALL_IMPACT } from '../data/config.js';
import { tex } from '../render/assets.js';
import { hurtBySegment } from '../game/hurtbox.js';
import { alive, firstStruck, targets } from './shotgun.js';

const STUCK_STEPS = 5; // this many without getting any closer (caught on a corner) and it lets go
const DEG = Math.PI / 180;
const pick = ([min, max]) => randRange(min, max);

export class ChainHook extends Entity {
  constructor(aspect, dir) {
    super(aspect.world);
    this.aspect = aspect;
    this.data = aspect.data.hook;
    this.player = aspect.player;
    this.dir = norm(dir);
    this.angle = Math.atan2(this.dir.y, this.dir.x); // the way its point faces
    this.pos = { ...this.player.body.pos };
    this.prev = { ...this.pos };
    this.thrown = { from: { ...this.pos }, dir: this.dir }; // the line it was thrown along
    this.quarry = this.findQuarry(); // the enemy it leans into, or null
    this.state = 'out'; // out | haul | back
    this.changedAt = this.world.time;
    this.flown = 0;
    this.held = null; // { t, dx, dy }: what it's bitten into (unless a wall), and where on it
    this.ignores = null; // the bodies the player passes over while hauled
    this.gap = Infinity; // how far the player was from it last step
    this.stuck = 0;

    this.slack = 1; // how loose the chain is, 0 pulled taut
    this.t = 0;
    this.trailDebt = 0;
    const F = aspect.data.fx.hook;
    this.view = this.world.layers.fx.addChild(new Container());
    this.chain = this.view.addChild(new Container());
    this.links = [];
    this.stars = [];
    this.head = this.view.addChild(new Sprite({ texture: tex.shotgun_hook, anchor: { x: 0.85, y: 0.5 }, visible: false }));
    this.head.width = this.head.height = F.size;
  }

  step(dt) {
    const p = this.player;
    this.prev = { ...this.pos };
    if (p.dead || p.death) { this.destroy(); return; }
    if (this.state === 'out') this.fly(dt);
    else if (this.state === 'haul') this.haul();
    else {
      const to = p.body.pos, d = dist(this.pos, to), go = this.data.returnSpeed * dt;
      if (d <= go + p.body.radius) { this.destroy(); return; }
      this.pos = { x: lerp(this.pos.x, to.x, go / d), y: lerp(this.pos.y, to.y, go / d) };
    }
  }

  // Whether `e` is close enough to the line it was thrown along, and ahead, to lean into.
  homesOn(e) {
    if (!alive(e) || e.aloft || e.untargetable) return false;
    const H = this.data.home, { from, dir } = this.thrown, { pos, radius } = e.body;
    const x = pos.x - from.x, y = pos.y - from.y, along = x * dir.x + y * dir.y;
    const off = Math.abs(x * dir.y - y * dir.x) - radius; // from its edge
    return along > 0 && along - radius <= this.data.range && off <= Math.min(H.radius, along * Math.tan(H.deg * DEG));
  }

  // The farthest enemy it homes on that it has a clear way to: no wall, and nothing else it
  // would bite first. So it passes by those up close when it can get at one behind them.
  findQuarry() {
    const w = this.world, from = this.pos, all = targets(w).filter((t) => !t.isThread);
    const byFar = w.enemies.filter((e) => this.homesOn(e)).sort((a, b) => dist(from, b.body.pos) - dist(from, a.body.pos));
    return byFar.find((e) => {
      const to = e.closestPoint(from), d = dist(from, to);
      if (d < 1e-6) return true;
      if (w.physics.rayLength(from.x, from.y, (to.x - from.x) / d, (to.y - from.y) / d, d) < d - 0.05) return false;
      return !all.some((t) => t !== e && hurtBySegment(t, from.x, from.y, to.x, to.y, this.data.hitRadius));
    }) ?? null;
  }

  // Turns toward the enemy it's leaning into, till that gets away.
  lean(dt) {
    const q = this.quarry;
    if (!q) return;
    const to = q.body.pos, turn = deltaAngle(this.angle, Math.atan2(to.y - this.pos.y, to.x - this.pos.x));
    if (!this.homesOn(q) || Math.abs(turn) > Math.PI / 2) { this.quarry = null; return; } // missed
    const most = this.data.home.turnDeg * DEG * dt;
    this.angle += Math.max(-most, Math.min(most, turn));
    this.dir = { x: Math.cos(this.angle), y: Math.sin(this.angle) };
  }

  fly(dt) {
    this.lean(dt);
    const w = this.world, d = this.data, from = this.pos, p = this.player;
    const along = Math.min(d.speed * dt, d.range - this.flown);
    const clear = w.physics.rayLength(from.x, from.y, this.dir.x, this.dir.y, along);
    const to = { x: from.x + this.dir.x * clear, y: from.y + this.dir.y * clear };
    const damage = d.damage * w.adrenaline.damageMultiplier * p.buffs.damageMultiplier;
    const t = firstStruck(targets(w), from, to, d.hitRadius, damage);
    this.flown += along;
    if (t) {
      this.pos = t.closestPoint(from);
      t.takeDamage(damage, this.pos, from, this.aspect.data.id);
      if (alive(t)) {
        this.held = { t, dx: this.pos.x - t.body.pos.x, dy: this.pos.y - t.body.pos.y };
        if (!t.isProp) t.stun(d.bite + dist(p.body.pos, this.pos) / d.pullSpeed + d.stunTime);
      }
      this.bite(1);
      return;
    }
    this.pos = to;
    if (clear < along) {
      w.stirWall(to.x, to.y, WALL_IMPACT.swing);
      this.bite(1.15);
    } else if (this.flown >= d.range - 1e-6) this.turnBack();
  }

  // Caught fast: sparks thrown back off it, a flash and a jolt.
  bite(pitch) {
    const F = this.aspect.data.fx.astral, H = this.aspect.data.fx.hook, w = this.world, f = H.flash, { x, y } = this.pos;
    this.state = 'haul';
    this.changedAt = w.time;
    w.effects.burst(x, y, this.angle + Math.PI, H.bite);
    w.deathFx.flare(tex.mist, x, y, 0, { time: f.time, w0: f.size, h0: f.size, w1: f.size * f.grow, h1: f.size * f.grow, alpha: f.alpha, color0: F.hot, color1: F.color });
    w.camera.shakeAtLeast(H.shake);
    w.sound('hookBite', this.pos, { pitch });
  }

  // Drags the player in while what it holds stands still.
  haul() {
    const p = this.player, w = this.world, d = this.data, b = p.body;
    if (this.held && !alive(this.held.t)) this.held = null; // dead: on to where it stood
    if (this.held) {
      const { t, dx, dy } = this.held;
      if (!t.isProp) t.body.stop?.();
      this.pos = { x: t.body.pos.x + dx, y: t.body.pos.y + dy };
    }
    const since = w.time - this.changedAt;
    if (since < d.bite) return; // the chain snapping taut
    if (since > d.maxTime || p.reeledBy || p.teleporting || p.shrouded) { this.letGo(); return; }
    if (!this.ignores) {
      this.ignores = new Set([...w.enemies, ...w.props].filter((e) => e !== this.held?.t && e.body).map((e) => e.body));
      b.ignores = this.ignores;
      w.sound('hookHaul');
    }
    const gap = dist(b.pos, this.pos) - b.radius;
    if (gap <= d.gap) { this.arrive(); return; }
    this.stuck = gap > this.gap - 0.02 ? this.stuck + 1 : 0;
    this.gap = gap;
    if (this.stuck >= STUCK_STEPS) { this.letGo(); return; }
    const u = norm({ x: this.pos.x - b.pos.x, y: this.pos.y - b.pos.y });
    const v = Math.min(d.pullSpeed, (gap - d.gap * 0.5) / FIXED_DT); // not on past it
    p.towed = { x: u.x * v, y: u.y * v };
  }

  arrive() {
    const p = this.player, at = p.body.pos, L = this.aspect.data.fx.hook.land;
    this.letGo();
    p.body.stop();
    this.world.sound('hookLand');
    for (let i = 0; i < L.count; i++) {
      const a = this.angle + Math.PI + randRange(-1.4, 1.4), v = pick(L.speed);
      this.aspect.smoke.spawn({ x: at.x, y: at.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, size: pick(L.size), life: pick(L.life), alpha: L.alpha, grow: 1.8, color: L.color, fade: L.fade });
    }
    p.aspects.onBlink(); // an aspect has moved them, as Flash or Predator does
  }

  // Lets go of the player and whatever it's bitten into, and comes back.
  letGo() {
    if (this.state === 'back') return;
    this.release();
    this.turnBack();
  }

  release() {
    const p = this.player;
    p.towed = null;
    if (this.ignores && p.body.ignores === this.ignores) p.body.ignores = null; // not a later one's (a Wraith's dash)
    this.ignores = null;
    this.held = null;
  }

  turnBack() {
    this.state = 'back';
    this.changedAt = this.world.time;
  }

  render(alpha, dt) {
    const F = this.aspect.data.fx, H = F.hook, p = this.player.body.lerpPos(alpha), tint = this.player.view.tint;
    const hook = { x: lerp(this.prev.x, this.pos.x, alpha), y: lerp(this.prev.y, this.pos.y, alpha) };
    const dx = hook.x - p.x, dy = hook.y - p.y, d = Math.hypot(dx, dy) || 1e-6, ux = dx / d, uy = dy / d;
    const taut = this.state === 'haul', chainAngle = Math.atan2(dy, dx);
    this.t += dt;
    this.slack += ((taut ? 0 : 1) - this.slack) * (1 - Math.exp(-(taut ? 22 : 10) * dt));
    if (this.state !== 'out') this.angle += deltaAngle(this.angle, chainAngle) * (1 - Math.exp(-30 * dt)); // swung round to lie along the chain
    this.head.visible = d > H.hand;
    this.head.position.set(hook.x, hook.y);
    this.head.rotation = this.angle;
    this.head.tint = tint;

    // Links every `spacing` from the hook's eye back to the player's edge, so they feed out of
    // them, every other one seen edge-on, rippling while there's slack.
    const near = H.hand, far = Math.max(near, d - H.size * 0.6), n = Math.floor((far - near) / H.spacing);
    while (this.links.length < n) {
      const s = this.chain.addChild(new Sprite({ texture: this.links.length % 2 ? tex.shotgun_link_side : tex.shotgun_link, anchor: 0.5 }));
      s.width = s.height = H.link;
      this.links.push(s);
    }
    const amp = H.wave * this.slack * Math.min(1, d / 3);
    const bend = (r) => amp * Math.sin(Math.PI * clamp01((r - near) / Math.max(1e-6, far - near))) * Math.sin(r * 2.6 - this.t * 34);
    this.links.forEach((s, i) => {
      s.visible = i < n;
      if (!s.visible) return;
      const r = far - i * H.spacing, o = bend(r);
      s.position.set(p.x + ux * r - uy * o, p.y + uy * r + ux * o);
      s.rotation = chainAngle + Math.atan((bend(r + 0.05) - bend(r - 0.05)) / 0.1);
      s.tint = tint;
    });

    // Stars twinkling along it.
    const K = H.stars, lit = Math.floor(n / K.every);
    while (this.stars.length < lit) this.stars.push(this.view.addChild(new Sprite({ texture: tex.glint, anchor: 0.5, blendMode: 'add' })));
    this.stars.forEach((s, i) => {
      s.visible = i < lit;
      if (!s.visible) return;
      const wink = 0.5 + 0.5 * Math.sin(this.t * K.rate + i * 2.4);
      s.position.copyFrom(this.links[(i + 1) * K.every - 1].position);
      s.width = s.height = K.size * (0.35 + 0.65 * wink);
      s.rotation = i + this.t;
      s.tint = i % 2 ? F.astral.color : F.astral.hot;
    });

    // Glints shed off the hook as it flies, and off the player as they're hauled.
    const at = this.state === 'out' ? hook : this.player.towed ? p : null, T = H.trail;
    if (!at) return;
    for (this.trailDebt += T.rate * dt; this.trailDebt >= 1; this.trailDebt--) {
      const o = randRange(-0.25, 0.25);
      this.aspect.embers.spawn({ x: at.x - uy * o, y: at.y + ux * o, vx: randRange(-0.8, 0.8), vy: randRange(-0.8, 0.8), size: pick(T.size), life: pick(T.life), alpha: T.alpha, color: F.astral.hot, fade: F.astral.fade });
    }
  }

  dispose() {
    this.release();
    if (this.aspect.hook === this) this.aspect.hook = null;
    this.view.destroy({ children: true });
  }
}
