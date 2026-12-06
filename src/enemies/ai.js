// Enemy behaviour: Idle → Reposition (orbit) → Chase → WindUp → Attack → Recover.
// Chasers (bosses) are always aggressive and path with a wider footprint. Given `wander`,
// an enemy out of the fight ambles about instead of standing still. While a passive
// ability of its own is under way (enemy.passive, the Weaver's weave), the AI stands back.
import { randRange, randSign, clamp, norm, dist, dirTo, clampLength, smoothDampAngle, pickWeighted, TAU } from '../engine/math.js';

const SIGHT_EVERY = 0.2;

export const AIState = { Idle: 'Idle', Reposition: 'Reposition', Chase: 'Chase', WindUp: 'WindUp', Attack: 'Attack', Recover: 'Recover', Dead: 'Dead' };

export class EnemyAI {
  constructor(enemy, cfg) {
    this.enemy = enemy;
    this.cfg = cfg;
    this.attacks = cfg.attacks.map((a) => ({ weight: a.weight, ability: enemy.abilities.get(a.ability) }));
    this.attackRange = Math.max(0, ...this.attacks.map((a) => a.ability.data.range));
    this.footprint = enemy.type.navFootprint ?? 1;
    this.state = AIState.Idle;
    this.stateTimer = 0;
    this.nextDecisionTime = 0;
    this.hasSlot = false;
    this.orbitDirection = 1;
    this.turnVelocity = { v: 0 };
    this.movementSuppressedUntil = 0;
    this.activeAbility = null;
    this.availableCache = null; // per-step memo of hasAvailableAttack()
    this.wanderTo = null; // where it is ambling to, out of the fight (cfg.wander)
    this.wanderUntil = 0; // when it gives up getting there
    this.wanderAt = 0; // when it sets off again
    this.sight = true; // whether it saw the player when it last looked (seesPlayer)
    this.sightUntil = 0;
  }

  get body() { return this.enemy.body; }
  get player() { return this.enemy.player; }
  get now() { return this.enemy.world.time; }
  get isChaser() { return this.enemy.type.isChaser; }
  get pace() { return this.enemy.pace; } // a guardian losing patience moves, turns and decides faster (GuardianRage)

  step(dt) {
    if (this.state === AIState.Dead || !this.player) return;
    this.availableCache = null;
    const suppressed = this.now < this.movementSuppressedUntil;
    if (this.enemy.stunned) {
      this.stateTimer = 0;
      // Let knockback play out, but cap it.
      if (!suppressed) this.setVelocity(clampLength(this.body.vel, this.cfg.preservedExternalVelocityLimit));
      return;
    }
    if (this.enemy.passive) { this.wanderTo = null; return; }

    this.stateTimer -= dt;
    switch (this.state) {
      case AIState.Idle: this.decideIdle(); break;
      case AIState.Reposition: this.decideReposition(); break;
      case AIState.Chase: this.decideChase(); break;
      case AIState.WindUp:
      case AIState.Attack:
        if (!this.enemy.isActing) this.changeState(AIState.Recover);
        break;
      case AIState.Recover: this.decideRecover(); break;
    }

    if (suppressed || (this.enemy.lair && this.state !== AIState.WindUp)) return; // a lair does its moving
    switch (this.state) {
      case AIState.Chase: this.moveChase(dt); break;
      case AIState.Reposition: this.moveOrbit(dt, this.cfg.repositionSpeed, false); break;
      case AIState.Idle: if (this.cfg.wander) this.wander(dt); else this.moveOrbit(dt, this.cfg.orbitSpeed, true); break;
      case AIState.WindUp: if (this.activeAbility?.tracking() ?? true) this.turnToward(this.dirToPlayer(), dt); break;
      // Attack/Recover: no steering; abilities and momentum drive the body.
    }
  }

  // ── state machine ────────────────────────────────────────────────
  changeState(next) {
    const prev = this.state;
    if (prev === AIState.Attack || (prev === AIState.WindUp && next !== AIState.Attack)) {
      this.releaseSlot();
      this.activeAbility = null;
      this.enemy.isActing = false;
    } else if (prev === AIState.Recover) {
      this.enemy.isActing = false;
    }

    this.state = next;
    switch (next) {
      case AIState.Idle: this.stateTimer = 0; break;
      case AIState.Reposition:
        this.stateTimer = randRange(this.cfg.repositionDurationRange.x, this.cfg.repositionDurationRange.y) / this.pace;
        this.orbitDirection = randSign();
        break;
      case AIState.WindUp:
      case AIState.Attack: this.enemy.isActing = true; break;
      case AIState.Recover: this.stateTimer = this.cfg.recoverDuration; break;
      case AIState.Dead: this.body.stop(); break;
    }
  }

  decideIdle() {
    if (this.shouldAggro(this.distToPlayer())) this.changeState(AIState.Reposition);
  }

  decideReposition() {
    const d = this.distToPlayer();
    if (this.shouldLoseAggro(d)) this.changeState(AIState.Idle);
    else if (!this.cfg.circlesFirst && d <= this.attackRange && this.hasAvailableAttack()) this.changeState(AIState.Chase); // `circlesFirst`: only once its time is up
    else if (this.stateTimer <= 0 && this.now >= this.nextDecisionTime) this.changeState(AIState.Chase);
  }

  decideChase() {
    const d = this.distToPlayer();
    const available = this.hasAvailableAttack();
    if (this.shouldLoseAggro(d)) this.changeState(AIState.Idle);
    else if (d <= this.engageRange && available) {
      if (this.now >= this.nextDecisionTime) this.tryAttack();
    } else if (!available && d <= this.blockedSightDistance && this.now >= this.nextDecisionTime) {
      this.changeState(AIState.Reposition);
    }
  }

  decideRecover() {
    if (this.shouldLoseAggro(this.distToPlayer())) this.changeState(AIState.Idle);
    else if (this.stateTimer <= 0) {
      this.scheduleNextDecision();
      this.changeState(AIState.Reposition);
    }
  }

  suppressMovementFor(seconds) {
    this.movementSuppressedUntil = Math.max(this.movementSuppressedUntil, this.now + Math.max(0, seconds));
  }

  // ── attacks ──────────────────────────────────────────────────────
  tryAttack() {
    if (!this.tryAcquireSlot()) {
      this.scheduleNextDecision();
      if (Math.random() < this.cfg.orbitPreference) this.changeState(AIState.Reposition);
      return;
    }
    const usable = this.attacks.filter((a) => a.ability.canExecute());
    if (usable.length === 0) {
      this.releaseSlot();
      this.scheduleNextDecision();
      return;
    }
    // `repeatWeight` (if any) scales the weight of the attack it used last: less likely again.
    const r = this.cfg.repeatWeight, pool = r === undefined ? usable : usable.map((a) => (a.ability === this.lastAttack ? { ...a, weight: a.weight * r } : a));
    const { ability } = pickWeighted(pool);
    this.lastAttack = ability;
    this.activeAbility = ability;
    this.changeState(ability.data.windUpTime > 0 ? AIState.WindUp : AIState.Attack);
    ability.forceExecute();
  }

  // Drawn into an attack its twin started (a pair's, see PairAbility): winding up with it.
  draft(ability) {
    this.activeAbility = ability;
    this.changeState(AIState.WindUp);
  }

  onAbilityAttackStarted(ability) {
    if (ability === this.activeAbility && this.state === AIState.WindUp) this.changeState(AIState.Attack);
  }

  hasAvailableAttack() {
    this.availableCache ??= this.attacks.some((a) => a.ability.canExecute());
    return this.availableCache;
  }

  // How near it comes with no attack to hand before circling again: its `holdOff`, if any.
  get blockedSightDistance() { return this.cfg.holdOff ?? Math.max(0.75, this.cfg.orbitRadius * 0.5); }
  get engageRange() { return this.cfg.attackEngageRange > 0 ? this.cfg.attackEngageRange : this.attackRange; }

  tryAcquireSlot() {
    if (!this.hasSlot) this.hasSlot = this.enemy.world.tryAcquireAttackSlot();
    return this.hasSlot;
  }

  releaseSlot() {
    if (!this.hasSlot) return;
    this.enemy.world.releaseAttackSlot();
    this.hasSlot = false;
  }

  scheduleNextDecision() {
    this.nextDecisionTime = this.now + randRange(this.cfg.decisionDelayRange.x, this.cfg.decisionDelayRange.y) / this.pace;
  }

  // ── movement ─────────────────────────────────────────────────────
  moveChase(dt) {
    if (this.enemy.isActing) return;
    const stopping = this.hasAvailableAttack() ? this.engageRange : this.blockedSightDistance;
    const dir = this.pathDirection(stopping);
    this.face(dir && !this.seesPlayer() ? dir : this.dirToPlayer(), dt); // the way it goes, round a wall
    if (dir) {
      const speed = this.cfg.moveSpeed * this.pace;
      this.steer(dir.x * speed, dir.y * speed);
    }
  }

  // Circle the player at orbitRadius, drifting in or out toward it.
  // With a wall between them, it can't circle them: it goes round by the way it'd chase them.
  moveOrbit(dt, speed, isIdle) {
    const d = this.distToPlayer();
    if (isIdle && this.shouldLoseAggro(d)) return;
    const around = !this.seesPlayer() && this.pathDirection(0);
    if (around) {
      this.face(around, dt);
      this.steer(around.x * speed * this.pace, around.y * speed * this.pace);
      return;
    }
    this.face(this.dirToPlayer(), dt);
    this.strafe(speed);
  }

  // Whether no wall stands between it and the player (looked at every SIGHT_EVERY seconds).
  seesPlayer() {
    if (this.now < this.sightUntil) return this.sight;
    const b = this.body.pos, p = this.player.body.pos, d = dist(b, p);
    this.sightUntil = this.now + SIGHT_EVERY;
    this.sight = d < 1e-3 || this.enemy.world.physics.rayLength(b.x, b.y, (p.x - b.x) / d, (p.y - b.y) / d, d, 0.2) >= d;
    return this.sight;
  }

  // Steers round the player at `speed`, drifting in or out toward orbitRadius, without
  // turning (an ability circling them as it winds up, the Jet's).
  strafe(speed) {
    const d = this.distToPlayer(), dir = this.dirToPlayer();
    const radial = clamp((d - this.cfg.orbitRadius) / this.cfg.orbitRadius, -1, 1);
    const move = norm({ x: dir.x * radial - dir.y * this.orbitDirection, y: dir.y * radial + dir.x * this.orbitDirection });
    if (move.x === 0 && move.y === 0) {
      this.setVelocity(clampLength(this.body.vel, this.cfg.preservedExternalVelocityLimit));
      return;
    }
    speed *= this.pace;
    this.steer(move.x * speed, move.y * speed);
  }

  // Out of the fight (cfg.wander): to a spot it can see up to `reach` away at `speed`,
  // pausing `pause` [min, max] seconds between, giving up on one it can't get to.
  wander(dt) {
    const W = this.cfg.wander, b = this.body, now = this.now;
    if (!this.wanderTo) {
      this.steer(0, 0);
      if (now < this.wanderAt) return;
      const a = Math.random() * TAU, dx = Math.cos(a), dy = Math.sin(a);
      const free = this.enemy.world.physics.rayLength(b.pos.x, b.pos.y, dx, dy, W.reach) - b.radius - 0.3;
      if (free < 1) { this.wanderAt = now + 0.3; return; }
      const d = randRange(1, free);
      this.wanderTo = { x: b.pos.x + dx * d, y: b.pos.y + dy * d };
      this.wanderUntil = now + d / W.speed + 1;
    }
    if (dist(b.pos, this.wanderTo) < 0.3 || now > this.wanderUntil) {
      this.wanderTo = null;
      this.wanderAt = now + randRange(...W.pause);
      return;
    }
    const dir = dirTo(b.pos, this.wanderTo);
    this.face(dir, dt);
    this.steer(dir.x * W.speed, dir.y * W.speed);
  }

  // Direction toward the player along the flow field, or null inside `stopping` range of
  // them with nothing in the way.
  pathDirection(stopping) {
    const p = this.player.body.pos, pos = this.body.pos;
    if ((p.x - pos.x) ** 2 + (p.y - pos.y) ** 2 <= stopping * stopping && this.seesPlayer()) return null;
    const cfg = this.cfg;
    const radius = this.isChaser ? Math.max(cfg.pathGoalSearchRadius, cfg.chaserPathGoalSearchRadius) : cfg.pathGoalSearchRadius;
    const field = this.enemy.world.navField(this.footprint, radius, cfg.pathRefreshInterval);
    const waypoint = field.nextWaypoint(pos);
    // In the player's cell, or cut off from it: head straight for the player.
    const target = waypoint && waypoint !== 'goal' ? waypoint : p;
    const dir = dirTo(pos, target);
    return dir.x || dir.y ? dir : null;
  }

  // Toward velocity (vx, vy), plus whatever keeps it beside its twin (a pair's Tether), the way
  // its crawl goes (a Centipede's).
  steer(vx, vy) {
    const t = this.enemy.tether, c = this.enemy.crawler;
    if (t) ({ x: vx, y: vy } = t.steer(this.enemy, vx, vy));
    if (c) ({ x: vx, y: vy } = c.steer(vx, vy)); // in fits, along walls
    const v = this.body.vel, k = this.cfg.movementResponsiveness;
    v.x += (vx - v.x) * k;
    v.y += (vy - v.y) * k;
  }

  setVelocity(v) { this.body.vel.x = v.x; this.body.vel.y = v.y; }

  // Turns toward `dir` as it moves; a crawler's head turns the way it goes by itself (its crawl's).
  face(dir, dt) { if (!this.enemy.crawler) this.turnToward(dir, dt); }

  // Eases toward `dir`, never faster than `maxTurnSpeed` (rad/s).
  turnToward(dir, dt) {
    const b = this.body, max = this.cfg.maxTurnSpeed * this.pace;
    const next = smoothDampAngle(b.rotation, Math.atan2(dir.y, dir.x), this.turnVelocity, this.cfg.turnSmoothTime / this.pace, dt);
    b.rotation += clamp(next - b.rotation, -max * dt, max * dt);
    this.turnVelocity.v = clamp(this.turnVelocity.v, -max, max);
  }

  shouldAggro(d) { return this.isChaser || d <= this.cfg.aggroRange; }
  shouldLoseAggro(d) { return !this.isChaser && d > this.cfg.aggroRange; }
  distToPlayer() { return dist(this.body.pos, this.player.body.pos); }
  dirToPlayer() { return dirTo(this.body.pos, this.player.body.pos); }

  onDeath() {
    this.releaseSlot();
    this.changeState(AIState.Dead);
  }
}
