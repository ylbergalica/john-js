// Cleave: every few swings that land on an enemy (everyHits; one count a swing, however many it
// strikes, and a miss changes nothing) launch a slash that flies forward and damages every enemy
// and prop it passes through once, for attackShare of that swing's damage. In flight it sheds a few
// red motes from along its edge.
import { Sprite } from 'pixi.js';
import { Aspect } from './aspect.js';
import { Entity } from '../game/entity.js';
import { Body } from '../engine/physics.js';
import { hurtByBox } from '../game/hurtbox.js';
import { clamp01, lerp, norm, randRange } from '../engine/math.js';
import { tex } from '../render/assets.js';
import { Plume } from '../render/fx.js';
import { CLEAVE_ARC } from '../render/sprites/aspects/cleave.js';

const DEG = Math.PI / 180;
const pick = ([min, max]) => randRange(min, max);

export class CleaveAspect extends Aspect {
  constructor(player, data) {
    super(player, data);
    this.count = 0; // swings landed toward the next slash
    this.counted = true; // the swing under way has counted already
    this.motes = new Plume(player.world.layers.fx, tex.glint, { drag: 4 });
  }

  // The HUD fills its icon toward the next slash.
  get cooldownFraction() { return 1 - this.count / this.data.everyHits; }

  beforeAttack() { this.counted = false; }

  onHitEnemy() {
    if (this.counted) return;
    this.counted = true;
    if (++this.count < this.data.everyHits) return;
    this.count = 0;
    const origin = { ...this.player.body.pos };
    let dir = this.player.swingFacing;
    if (dir.x * dir.x + dir.y * dir.y <= 0.0001) return;
    dir = norm(dir);
    const damage = this.player.attackDamage * this.data.attackShare; // as strong or weak as the swing that launched it
    const o = this.data.spawnForwardOffset;
    this.used();
    this.world.sound('cleave');
    this.world.add(new CleaveSlash(this, origin.x + dir.x * o, origin.y + dir.y * o, dir, damage));
  }

  refreshCooldown() { this.count = this.data.everyHits - 1; } // the next swing to land slashes

  render(_alpha, dt) { this.motes.update(dt); }

  dispose() { this.motes.destroy(); }
}

class CleaveSlash extends Entity {
  constructor(aspect, x, y, dir, damage) {
    const world = aspect.world, data = aspect.data;
    super(world);
    this.aspect = aspect;
    this.data = data;
    this.damage = damage;
    this.dir = dir;
    this.angle = Math.atan2(dir.y, dir.x);
    this.hit = new Set();
    this.body = world.physics.add(new Body({ x, y, radius: 0.1, solid: false }));
    this.body.vel.x = dir.x * data.speed;
    this.body.vel.y = dir.y * data.speed;
    this.expiresAt = world.time + (data.speed > 0.0001 ? Math.max(0, data.travelDistance) / data.speed : 0);
    this.sprite = new Sprite(tex.cleave_slash);
    this.sprite.anchor.set(0.5);
    this.sprite.width = this.sprite.height = data.spriteSize;
    this.sprite.alpha = data.alpha;
    this.sprite.rotation = this.angle;
    this.sprite.position.set(x, y);
    world.layers.fx.addChild(this.sprite);
  }

  step() { if (this.world.time >= this.expiresAt) this.destroy(); }

  afterPhysics() {
    const b = this.body;
    const box = { x: b.pos.x, y: b.pos.y, hw: this.data.hitboxDepth / 2, hh: this.data.hitboxWidth / 2, angle: this.angle };
    for (const e of [...this.world.enemies, ...this.world.props]) {
      if (e.dead || this.hit.has(e) || !hurtByBox(e, box)) continue;
      this.hit.add(e);
      const src = { ...b.pos };
      e.takeDamage(this.damage, e.closestPoint(src), src, this.data.id);
      if (!e.dead && !e.isProp) e.applyKnockback(this.data.enemyKnockbackForce, src);
    }
  }

  render(alpha, dt) {
    const p = this.body.lerpPos(alpha);
    this.sprite.position.set(p.x, p.y);
    // A quick fade over the last stretch of flight instead of popping out.
    const left = this.expiresAt - this.world.time, fade = this.data.fx.fadeTime;
    this.sprite.alpha = this.data.alpha * (fade > 0 ? clamp01(left / fade) : 1);
    this.shed(p, dt);
  }

  // Motes from random spots along the arc, left behind it with a little sideways drift.
  shed(p, dt) {
    const M = this.data.fx.motes, size = this.data.spriteSize;
    const fx = this.dir.x, fy = this.dir.y; // forward; the arc's tips lie along (-fy, fx)
    for (let i = Math.floor(M.rate * dt + Math.random()); i > 0; i--) {
      const a = lerp(CLEAVE_ARC.from, CLEAVE_ARC.to, randRange(0.1, 0.9)) * DEG;
      const x = (CLEAVE_ARC.cx + Math.cos(a) * CLEAVE_ARC.r - 0.5) * size, y = Math.sin(a) * CLEAVE_ARC.r * size;
      const fwd = pick(M.forward), side = randRange(-M.spread, M.spread);
      this.aspect.motes.spawn({
        x: p.x + fx * x - fy * y, y: p.y + fy * x + fx * y,
        vx: fx * fwd - fy * side, vy: fy * fwd + fx * side,
        size: pick(M.size), life: pick(M.life), color: M.color, fade: M.fade, alpha: M.alpha,
      });
    }
  }

  dispose() {
    this.world.physics.remove(this.body);
    this.sprite.destroy();
  }
}
