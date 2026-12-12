// Base class for aspect runtimes. Hooks are no-ops unless an aspect overrides them.
export class Aspect {
  constructor(player, data) {
    this.player = player;
    this.data = data;
    this.procs = 0; // times it has fired (the HUD pops its icon on each)
  }

  get world() { return this.player.world; }
  get now() { return this.player.world.time; }

  // 0 = ready, 1 = full cooldown (drives the HUD overlay).
  get cooldownFraction() { return 0; }
  // Whether it can fire right now: the HUD dims its icon while not, and flashes it when it comes back.
  get available() { return this.cooldownFraction <= 0; }
  // A count it's building toward, shown on its HUD icon; null for none.
  get counter() { return null; }
  // Scales the player's attack damage (each aspect's multiplies together).
  get damageMultiplier() { return 1; }
  // Scales every bit of damage the player deals, whatever deals it (attacks, parries, aspects,
  // burns), applied where it lands (each aspect's multiplies together).
  get damageDealtMultiplier() { return 1; }

  // It fired: pops its HUD icon, and counts toward its summary stat if that's uses.
  used() {
    this.procs++;
    this.world.session.countAspect(this.data.id, 'uses');
  }
  // Adds `n` to its summary stat if that's a tally it keeps itself (AspectStat).
  tally(n) { this.world.session.countAspect(this.data.id, 'tally', n); }

  step(_dt) {}
  afterPhysics() {}
  render(_alpha, _dt) {}

  tryActivate() { return false; } // slot key, only for `data.activatable` aspects
  beforeAttack() {}
  onSwing() {} // a swing has just started, its look shown (Player.tryStartAttack)
  onDash(_dir) {} // the player set off on a dash along unit `dir`
  onBlink() {} // the player blinked or teleported (an aspect moved them: Flash, Anchor, Predator)
  onHitEnemy(_enemy, _hitPoint) {} // the player's attack landed
  onHitProp(_prop, _hitPoint) {} // the player's attack landed on a prop (a crate and the like)
  onHurt(_damage) {} // the player was hit and it hurt them (a hit a ward took doesn't count)
  onHitWall(_at) {} // a swing has just started that reaches a wall, nearest at `at`
  onPropBroken(_prop) {} // a prop has burst, whatever broke it
  // Any damage or kill, with its cause (a DamageCause or an aspect id). The controller
  // never sends an aspect its own hits, nor its own kills unless it hearsOwnKills.
  onEnemyDamaged(_enemy, _damage, _cause) {}
  onEnemyKilled(_enemy, _cause) {}
  get hearsOwnKills() { return false; }
  onParry(_attack, _contact) {} // the player parried `attack` at `contact` (the first connect of a parry)
  // For an aspect that replaces the sword (its data's attack.weapon, AspectController.weapon):
  // whether it can attack just now; the area its attack strikes, a polygon in the world (the
  // one under way, or one started now), and whether that reaches a target; and where its blows
  // come from.
  get canAttack() { return true; }
  attackPoly() { return []; }
  attackReaches(_target) { return false; }
  // Whether the damage being dealt to `enemy` this instant, by `cause`, is only more of a blow
  // that has already struck it (another of a shot's pellets), for what counts blows, not damage.
  repeats(_enemy, _cause) { return false; }
  get attackOrigin() { return { ...this.player.body.pos }; }
  refreshCooldown() {}
  // What it carries to the next floor's player (the player is rebuilt each floor): anything
  // but undefined is handed to the new one's `restore`.
  carry() { return undefined; }
  restore(_state) {}
  dispose() {}
}
