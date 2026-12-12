// Warding Amulet: every few times the player deals damage close by (any damage: swings,
// parries, aspects; to an enemy within `reach` of them) ward them against a hit, the same ward
// a broken prop can drop, stacking with any already held up to a few. comboTime without one
// loses the count.
import { Aspect } from './aspect.js';

export class WardingAspect extends Aspect {
  constructor(player, data) {
    super(player, data);
    this.count = 0;
    this.lastAt = -Infinity;
  }

  // The HUD fills its icon toward the next ward.
  get cooldownFraction() { return 1 - this.count / this.data.everyHits; }

  step() { if (this.count && this.now - this.lastAt > this.data.comboTime) this.count = 0; }

  onEnemyDamaged(enemy, _damage, cause) {
    if (this.player.aspects.weapon?.repeats(enemy, cause)) return; // a shot counts once for an enemy, not once a pellet
    const p = this.player.body.pos, q = enemy.closestPoint(p);
    if (Math.hypot(q.x - p.x, q.y - p.y) > this.data.reach) return;
    this.lastAt = this.now;
    if (++this.count < this.data.everyHits) return;
    this.count = 0;
    if (this.player.buffs.wards >= this.data.maxWards) return;
    this.player.buffs.grant('ward', { quiet: true });
    this.used();
  }
}
