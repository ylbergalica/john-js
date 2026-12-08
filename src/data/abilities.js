// Enemy attacks. Each enemy type lists which of these it uses (see enemies.js).
// `lockTime`: the enemy turns to follow the player through the wind-up, except for its
// last `lockTime` seconds, when its aim is fixed. Dashes and throws fire along the facing.
// Every attack flashes a parry cue just before it can hurt (ATTACK_FX.cue), where it comes
// from: a held weapon's head, a throw's muzzle, a laser's nose, missiles' engines, or else
// `cueAt` body radii ahead (default 1, the enemy's front).
// Dashes hurt only across the front `hitboxArcDeg` of their hitbox, as seen from its centre,
// so running into a dashing enemy's side or back is safe.

import { TYRANT } from './effects.js';

const clearPath = (size, offset) => ({ requireClearAttackPath: true, attackPathCastSize: size, attackPathOriginOffset: offset });

// The Tyrant's shots: `n` muzzles spread `stepDeg` apart across its front, `TYRANT.reach` out.
const fan = (n, stepDeg) => Array.from({ length: n }, (_, i) => {
  const a = ((i - (n - 1) / 2) * stepDeg * Math.PI) / 180;
  return { x: Math.cos(a) * TYRANT.reach, y: Math.sin(a) * TYRANT.reach, angle: a };
});
// A list of volleys as CannonsAbility takes it: every muzzle, and each volley's by index.
const guns = (...volleys) => {
  const muzzles = [];
  return { muzzles, volleys: volleys.map((v) => v.map((m) => muzzles.push(m) - 1)) };
};

// The Ronin's thrown slashes (RoninIai's `wave`, RoninStep's `cleaves`): one size, one speed.
const RONIN_THROWN = { speed: 16, halfSpan: 2, bulge: 0.7, thick: 0.5, alpha: 0.85 };

export const ABILITIES = {
  GoblinThrow: {
    type: 'throw', tell: 'throw', cooldown: 5, range: 15, windUpTime: 1, lockTime: 0.25, duration: 0.3, recoveryTime: 0.5,
    damageMultiplier: 1, parryStunTime: 0, ...clearPath({ x: 0.75, y: 0.75 }, 0.3),
    projectileSpeed: 7, projectileLifetime: 4, spawnDistance: 0.75,
    projectileSize: 0.3,
  },
  StrikerDash: {
    type: 'dash', tell: 'charge', cooldown: 3, range: 5, windUpTime: 0.5, lockTime: 0.2, duration: 0.4, recoveryTime: 0.1,
    damageMultiplier: 1, parryStunTime: 1, ...clearPath({ x: 1, y: 1 }, 0.25),
    dashForce: 30, hitboxRadius: 0.55, hitboxArcDeg: 150,
  },
  // The Mauler's maul. Both lunge `stepDistance` along the locked aim over `stepTime` as
  // they strike; `maul` says how the maul moves with them (maulerRig.js).
  // Swing: the maul crosses the front in `swingTime` as the Mauler lunges. The maul is the
  // hitbox (a charge, parried like one), hurting for `duration` as it sweeps across: from
  // `maulHit.reach[0]` to `[1]` along it from the grip, `maulHit.radius` either side (both
  // grown with the maul), at `maulHit.samples` points of its sweep each step so it can't
  // pass over the player between steps.
  MaulerSwing: {
    type: 'swing', tell: 'swing', cooldown: 2.2, range: 2.5, windUpTime: 0.62, lockTime: 0.22, duration: 0.18, recoveryTime: 0.25,
    damageMultiplier: 1, parryStunTime: 0.9, ...clearPath({ x: 1, y: 1 }, 0.3),
    swingTime: 0.12, stepDistance: 1.3, stepTime: 0.15, parryKnockback: 15,
    maulHit: { reach: [0.3, 0.8], radius: 0.3, samples: 4 },
    strikeSound: 'heave', maul: 'swing',
  },
  // Slam: the maul comes down `landTime` after the strike, `impactAt` ahead (where the maul's
  // head lands), and a circle there spreads from `radius[0]` to `radius[1]` over `spreadTime`.
  MaulerSlam: {
    type: 'smash', tell: 'smash', cooldown: 4.5, range: 3.5, windUpTime: 0.92, lockTime: 0.3, duration: 0.4, recoveryTime: 0.45,
    damageMultiplier: 1.6, parryStunTime: 1.2, ...clearPath({ x: 1, y: 1 }, 0.3),
    impactAt: 1.25, landTime: 0.09, radius: [0.55, 1.8], spreadTime: 0.25, stepDistance: 1.15, stepTime: 0.09,
    strikeSound: 'heave', landSound: 'slam', maul: 'slam',
    shake: { duration: 0.2, strength: 0.25, frequency: 20 },
  },
  // The Shade's arm-blades; `blades` says how they move (shadeRig.js). Both lunge like the
  // Mauler's swing, the Shade the hitbox.
  // Slashes: `strikes` of them, the right arm first and then each side in turn, one every
  // `strikeInterval` seconds. Each steps its `stepDistance` over `stepTime` along its aim,
  // the arm stabbing from its side to just past the middle ahead in `swingTime`, with a
  // touch of slash. Between strikes it re-aims, except for the last `lockTime` before the next.
  // While winding up it keeps closing in at `advanceSpeed`, stopping `advanceStop` away.
  // Each stab's arm stays locked out a while (BLADES.stab); the recovery lasts until the
  // last one is back (swingTime + hold + fold, less `duration`).
  ShadeSlashes: {
    type: 'slashes', tell: 'slash', cooldown: 3, range: 3, windUpTime: 0.55, lockTime: 0.18, duration: 0.16, recoveryTime: 0.58,
    damageMultiplier: 1, parryStunTime: 0.9, ...clearPath({ x: 1, y: 1 }, 0.3),
    strikes: 2, strikeInterval: 0.5, advanceSpeed: 2.4, advanceStop: 1.1,
    hitboxRadius: 0.85, hitboxForward: 0.7, swingTime: 0.09, stepDistance: [1.2, 2.2], stepTime: 0.13, parryKnockback: 15,
    strikeSound: 'slash', blades: 'slash',
  },
  // Lunge: both blades thrust ahead as the Shade dashes `stepDistance` in `stepTime`,
  // further than the player's dash (3 in 0.15) but slower. They stay thrust out until
  // part way through the recovery (BLADES.lungeHold), then fold back as it ends.
  ShadeLunge: {
    type: 'swing', tell: 'lunge', cooldown: 4, range: 4.8, windUpTime: 0.6, lockTime: 0.2, duration: 0.26, recoveryTime: 0.45,
    damageMultiplier: 1.3, parryStunTime: 1, ...clearPath({ x: 1, y: 1 }, 0.3),
    hitboxRadius: 0.7, hitboxForward: 0.55, swingTime: 0.08, stepDistance: 3.6, stepTime: 0.24, parryKnockback: 15,
    strikeSound: 'enemyDash', blades: 'lunge',
  },
  // The Seer's mist balls (`look: 'mist'`, see MIST_BALL), formed `spawnDistance` ahead.
  // Omen: a ball `chargeSize` across forms over the wind-up, then is thrown up out of sight.
  // It comes down `flightTime` later a little way along the player's path: `leadFraction`
  // of how far they would get by then at their current velocity (at most `maxLead`, and
  // never past a wall), the spot marked on the floor meanwhile, and hangs there `boomTime`
  // as a boom `boomRadius` around that can hurt from the moment it lands (mistShell.js).
  // The Seer sees through walls: neither attack needs a clear path, the Omen comes down over
  // them and the Bolt flies through them.
  SeerOmen: {
    type: 'lob', tell: 'conjure', cooldown: 3, range: 16, windUpTime: 1.5, lockTime: 0.3, duration: 0, recoveryTime: 0.2,
    damageMultiplier: 1.5, parryStunTime: 1.2, requireClearAttackPath: false,
    look: 'mist', spawnDistance: 1.2, chargeSize: 1.7,
    flightTime: 1.5, boomTime: 0.5, boomRadius: 0.85, leadFraction: 0.4, maxLead: 2.8,
  },
  // Bolt: the same ball, formed the same way, hurled straight ahead, slower than the
  // Goblin's throw.
  SeerBolt: {
    type: 'throw', tell: 'conjure', cooldown: 3, range: 16, windUpTime: 1.5, lockTime: 0.3, duration: 0, recoveryTime: 0.2,
    damageMultiplier: 1, parryStunTime: 0.8, requireClearAttackPath: false,
    look: 'mist', projectileSpeed: 5.5, projectileLifetime: 5, spawnDistance: 1.2,
    projectileSize: 1.7, passesWalls: true,
  },
  // The Lemur's crescents (`look: 'crescent'`): they spin like boomerangs and break on walls.
  // Both attacks form them on its tail's spade, `muzzle` out from its centre with the tail
  // stretched out, and fling them off it. Spin: it whirls a full turn one way in
  // `spinTime`, then, `spinGap` later, a full turn back, each with a little wind-back before
  // and overshoot after, its tail whipping round after it. Each turn flings a crescent off
  // the spade as the tail swings out to that side, to curve round onto where the player
  // stood when the spin began: out square to the side, so a half circle, unless that would
  // be tighter than `minArcRadius` (the player close), when it is flung further back and
  // loops wider, almost a full circle, to stay that wide. Once round it steers at the
  // player at up to `turnRate` for `chaseTime`, then flies straight on, gone `chaseTime +
  // coastTime` after its arc. The next crescent forms over `regrowTime`.
  LemurSpin: {
    type: 'spin', tell: 'spin', cooldown: 4.5, range: 11, windUpTime: 0.75, lockTime: 0.25, duration: 0, recoveryTime: 0.4,
    damageMultiplier: 1, parryStunTime: 0.7, ...clearPath({ x: 0.75, y: 0.75 }, 0.3),
    look: 'crescent', projectileSpeed: 9.5, projectileSize: 0.42, muzzle: 1,
    spinTime: 0.65, spinGap: 0.06, minArcRadius: 2.6, turnRate: 1.4, chaseTime: 0.6, coastTime: 1, regrowTime: 0.25,
  },
  // Volley: `shots` crescents, `shotInterval` apart, each flung straight at the player off
  // the spade as the tail sweeps round in front, `spreadDeg` off toward the way it sweeps.
  // `swing`, in degrees off its facing (0 ahead, 180 behind): through each wind-up the tail
  // is drawn round to one side, `cockDeg` off, then sweeps across the front in the last
  // `swingIn`, flinging the crescent as it comes past, and on through to `throughDeg` off
  // the other side over `followTime`. From there it is drawn back on that side for the next,
  // which sweeps back the other way. After the last it swings on round behind as it
  // recovers. Each wind-up re-aims until the last `lockTime`.
  LemurVolley: {
    type: 'volley', tell: 'tail', cooldown: 4, range: 12, windUpTime: 0.9, lockTime: 0.25, duration: 0, recoveryTime: 0.5,
    damageMultiplier: 1, parryStunTime: 0.7, ...clearPath({ x: 0.75, y: 0.75 }, 0.3),
    look: 'crescent', projectileSpeed: 10.5, projectileLifetime: 3, projectileSize: 0.42, muzzle: 1,
    shots: 2, shotInterval: 1, spreadDeg: 4,
    swing: { cockDeg: 125, throughDeg: 55, swingIn: 0.16, followTime: 0.2 },
  },
  // The Boxer's fists, conjured out of nothing for each attack; `fists` says how they move
  // (FISTS, boxerRig.js). Its wind-ups are as quick as the Striker's. The hook and the
  // flurry are charges whose fists are the hitbox (parried like a charge): capsules along
  // the fist's path since the last step, at `sweepSamples` points of it, as wide as the
  // fist, which grows as it goes.
  // Hook: a fist conjured at one side (at random) swings round across the front in
  // `swingTime` as the Boxer steps `stepDistance` in over `stepTime`.
  BoxerHook: {
    type: 'hook', tell: 'hook', cooldown: 2.5, range: 2.5, windUpTime: 0.5, lockTime: 0.2, duration: 0.16, recoveryTime: 0.3,
    damageMultiplier: 1, parryStunTime: 0.9, ...clearPath({ x: 1, y: 1 }, 0.3),
    swingTime: 0.13, stepDistance: 1.9, stepTime: 0.13, parryKnockback: 15, sweepSamples: 4,
    strikeSound: 'hook', fists: 'hook',
  },
  // Clap: both fists drawn behind its back through the wind-up, then brought round either
  // side to clap together `impactAt` ahead `landTime` after the strike, as it steps in; a
  // circle there spreads from `radius[0]` to `radius[1]` over `spreadTime` (like the
  // Mauler's slam).
  BoxerClap: {
    type: 'smash', tell: 'clap', cooldown: 4.5, range: 3, windUpTime: 0.6, lockTime: 0.25, duration: 0.4, recoveryTime: 0.4,
    damageMultiplier: 1.5, parryStunTime: 1.2, ...clearPath({ x: 1, y: 1 }, 0.3),
    impactAt: 1.05, landTime: 0.13, radius: [0.5, 1.9], spreadTime: 0.22, stepDistance: 1.9, stepTime: 0.12,
    strikeSound: 'heave', landSound: 'clap', fists: 'clap',
    shake: { duration: 0.2, strength: 0.25, frequency: 22 },
  },
  // Flurry: a big step in (`stepDistance` over `stepTime`), then `punches` of them, one
  // every `punchInterval` from each hand in turn, the first from a side at random, each
  // out at random across the front `coneDeg`: its fist shoots out in `punchTime`, then is
  // drawn back in over `returnTime`, so the next is out before it is back. Each fist hurts
  // on the way out and `linger` seconds into the way back, its hitbox `hitboxScale` × the
  // fist; overlapping, they take turns at `hitboxes` hitboxes. Through it the Boxer keeps
  // turning to the player at up to `turnRate` (rad/s) and pressing in at `advanceSpeed`,
  // stopping `advanceStop` away. `duration` covers the step and the punches, the last one
  // back (0.2 + 24 × 0.08 + 0.05 + 0.16, a touch over). Blows don't stop it; only a parry
  // does, stunning it as for any charge.
  BoxerFlurry: {
    type: 'flurry', tell: 'flurry', cooldown: 6, range: 3.6, windUpTime: 0.5, lockTime: 0.2, duration: 2.35, recoveryTime: 0.5,
    damageMultiplier: 1, parryStunTime: 1, ...clearPath({ x: 1, y: 1 }, 0.3),
    stepDistance: 1.8, stepTime: 0.2, punches: 25, punchInterval: 0.08, punchTime: 0.05, returnTime: 0.16, coneDeg: 110,
    turnRate: 1.6, advanceSpeed: 1.4, advanceStop: 1.3, parryKnockback: 15, sweepSamples: 3,
    linger: 0.07, hitboxScale: 1.4, hitboxes: 3,
    strikeSound: 'enemyDash', punchSound: 'jab', fists: 'flurry',
  },
  // The Gunner's cannons: `muzzles`, in its frame (+x forward, world units): the ends of
  // its three barrels, the middle one a touch further back (GUNNER in sprites.js). Each
  // fires its shot straight ahead, a little bigger than the Goblin's and about as fast as
  // the Lemur's crescents, kicking the Gunner back `recoil` (speed) as it goes. A shot forms at each
  // cannon over the wind-up and waits there until fired. `salvos` of them, one every
  // `salvoInterval`, each cued at the cannons about to fire.
  // Cascade: each salvo is a single cannon, all three in a random order, its aim locked.
  GunnerCascade: {
    type: 'cannons', tell: 'cannons', cooldown: 4, range: 13, windUpTime: 0.8, lockTime: 0.25, duration: 0, recoveryTime: 0.4,
    damageMultiplier: 1, parryStunTime: 0.8, ...clearPath({ x: 1.2, y: 1.2 }, 0.3),
    projectileSpeed: 10, projectileLifetime: 2.5, projectileSize: 0.42,
    muzzles: [{ x: 0.7, y: -0.314 }, { x: 0.6, y: 0 }, { x: 0.7, y: 0.314 }],
    salvos: 3, salvoInterval: 0.3, recoil: 0.5,
  },
  // Barrage: all three at once, `salvos` times. Each fresh set of shots forms over
  // `regrowTime`; between salvos it turns after the player at up to `turnRate` (rad/s),
  // except for the last `lockTime` before the next.
  GunnerBarrage: {
    type: 'cannons', tell: 'barrage', cooldown: 5.5, range: 11, windUpTime: 0.9, lockTime: 0.2, duration: 0, recoveryTime: 0.5,
    damageMultiplier: 1, parryStunTime: 1, ...clearPath({ x: 1.2, y: 1.2 }, 0.3),
    projectileSpeed: 10, projectileLifetime: 2.5, projectileSize: 0.42,
    muzzles: [{ x: 0.7, y: -0.314 }, { x: 0.6, y: 0 }, { x: 0.7, y: 0.314 }],
    salvos: 3, salvoInterval: 0.55, together: true, regrowTime: 0.3, turnRate: 1.2, recoil: 1,
  },
  // The Corsair's scimitar, held at one side and carried to the other by every swing;
  // `blade` says how it moves (SCIMITAR, corsairRig.js).
  // Slash: drawn back on its side, then swung across the front in `swingTime` as it steps
  // `stepDistance` in over `stepTime`, leaving it on the other side. The blade is the hitbox
  // (a charge, parried like one): along it from `bladeHit.reach[0]` to `[1]` from the guard,
  // `bladeHit.radius` either side (both grown with the blade), at `bladeHit.samples` points of
  // its sweep each step so it can't pass over the player between steps.
  CorsairSlash: {
    type: 'scimitar', tell: 'scimitar', cooldown: 2, range: 3.8, windUpTime: 0.6, lockTime: 0.2, duration: 0.18, recoveryTime: 0.35,
    damageMultiplier: 1, parryStunTime: 0.9, ...clearPath({ x: 1, y: 1 }, 0.3),
    swingTime: 0.12, stepDistance: 3.1, stepTime: 0.17, parryKnockback: 15,
    bladeHit: { reach: [0.1, 0.88], radius: 0.18, samples: 4 },
    strikeSound: 'slash', blade: 'slash',
  },
  // Rush: a charge of swinging steps along its locked aim, the blade swung from side to side
  // with every `stride`, setting off at `startSpeed` of its `speed` and up to full speed
  // `rampTime` later, until it runs into something (or `duration` runs out). A wall or
  // another enemy: it crashes and is left reeling. The player: it cuts through them and
  // carries on `followTime` before skidding to a stop. It would rather close in and swing,
  // rushing only once the player has kept out of reach a while (`patience`). See RushAbility.
  CorsairRush: {
    type: 'rush', tell: 'rush', cooldown: 5, range: 9, windUpTime: 0.8, lockTime: 0.1, duration: 2.2, recoveryTime: 0.8,
    damageMultiplier: 1.3, parryStunTime: 1.1, ...clearPath({ x: 1.1, y: 1.1 }, 0.35),
    speed: 24, startSpeed: 0.3, rampTime: 1, stride: 2.3, swingShare: 0.55, surge: 0.55,
    hitboxRadius: 0.85, hitboxForward: 0.25, hitboxArcDeg: 180,
    followTime: 0.5, skidEase: 0.1, crashStunTime: 1.5, bounceForce: 10, parryKnockback: 15,
    patience: { range: 4.5, time: [1.5, 3] },
    strikeSound: 'rush', swingSound: 'swish', crashSound: 'clang', blade: 'rush',
    crashShake: { duration: 0.22, strength: 0.3, frequency: 20 },
  },
  // The Weaver's silk, spat from its mouth `spawnDistance` / `muzzle` ahead of its centre
  // (both attacks rear up its front legs as they wind up; `legs` says how, WEAVER_LEGS,
  // weaverRig.js).
  // Weave: it strings a thread from wall to wall, through where it stands (WeaveAbility). A
  // passive (its type's `passives`), not an attack: its AI never picks it; it goes off on
  // its own whenever the Weaver is free, every `cooldown` seconds while the player is about
  // (its AI is after them), `absent` times as long while they aren't, trying again `retry`
  // later (likewise) if there's no line to string from where it stands. Picking a line (`line`: of `tries` through it at random, one `length` [min, max] long
  // from wall to wall, clear of the player by `clear`, not lying along one of its threads
  // within `apart`, the nearer the player the better, out to `near`, and the shorter the
  // better), it spits an anchor of silk (`look: 'silk'`) into its far end, then turns and
  // walks to the near end at `walkSpeed`, the thread paying out of its spinnerets
  // (`spinneret` behind its centre), and fastens it there (within `reach` of the wall;
  // failing that, wherever it is). Walking more than `walkTime`, getting stuck, stunned,
  // slain or the player coming within `minPlayerDist` (it doesn't start one with them that
  // close), it fastens it where it is (letting it fall if shorter than `minThread`). The
  // anchor hits the player on the way for `damageMultiplier` and its line falls; parried,
  // it stuns the Weaver.
  // A thread (web.js) stays strung until cut, through its Weaver's death too: touching it
  // hurts (× `thread.damage`, again every `thread.rehit` they stay in it), the thread being
  // spun too. Anything of the player's that deals damage cuts it; a parry breaks it and
  // hurts the Weaver as any parry would (`damageMultiplier`), but doesn't stun it. Each
  // Weaver keeps at most `max` strung and stops weaving while it has that many.
  WeaverWeave: {
    type: 'weave', tell: 'spit', cooldown: 3, absent: 3, retry: 1, windUpTime: 0.55, lockTime: 0, duration: 0, recoveryTime: 0.5,
    damageMultiplier: 1, parryStunTime: 0.7, requireClearAttackPath: false,
    look: 'silk', projectileSpeed: 18, projectileSize: 0.28, spawnDistance: 0.36,
    line: { length: [2.5, 22], tries: 16, clear: 1.3, apart: 1, near: 5 },
    walkSpeed: 3.4, walkTime: 6, reach: 1.5, minThread: 1.5, minPlayerDist: 2.5, spinneret: 0.28, max: 5,
    thread: { width: 0.05, damage: 0.6, rehit: 0.8 },
    legs: 'spit',
  },
  // Reel: a ball of web (`look: 'silk'`) forms at its mouth, then is thrown straight out on
  // a line, `ballSpeed` out to `ballReach`. Catching the player (no hurt yet), it winds them
  // in a few strands of web and reels them in, braced, its front legs hauling hand over
  // hand: the player is dragged straight at it at a steady `pullSpeed` (through any of its
  // threads in the way) until they are `biteRange` from it, then held there through the
  // bite's wind-up (`biteWindup`, cued at its mouth), and it bites: a circle `biteRadius`
  // round a point `biteForward` ahead, lunging `biteStep` over `duration`, then lets go.
  // Caught, the player can't attack or dash: each try is a struggle instead, shaking the
  // web and tearing a strand off, and the `struggles`th tears them free. A thread's hurt
  // and the bite land on them caught however recently they were hurt. The line breaks too
  // if they get out of reach (`snapRange` past the ball's reach) or out of the fight; it
  // gives up reeling after
  // `reelTime` and bites anyway. Missing (a wall, or out of line), the ball is drawn back
  // over `retractTime`. Parried,
  // the pull flips: the line drags the Weaver to the player at `yankSpeed` until it is
  // `yankStop` from them (or `yankTime` runs out), and it lies there stunned. A parried
  // bite stuns it too.
  WeaverReel: {
    type: 'reel', tell: 'rear', cooldown: 4.5, range: 8, windUpTime: 0.75, lockTime: 0.25, duration: 0.14, recoveryTime: 0.5,
    damageMultiplier: 1.5, parryStunTime: 1.3, ...clearPath({ x: 0.5, y: 0.5 }, 0.3),
    look: 'silk', projectileSize: 0.42, muzzle: 0.36,
    ballSpeed: 17, ballReach: 8.5, snapRange: 2.5, retractTime: 0.22,
    pullSpeed: 4.5, reelTime: 3, biteRange: 0.95, biteWindup: 0.45, struggles: 3,
    biteRadius: 0.5, biteForward: 0.38, biteStep: 0.35,
    yankSpeed: 13, yankStop: 1.1, yankTime: 1, parryKnockback: 6,
    legs: 'rear',
  },
  // The Nova's flare (FlareAbility): it rushes the player at `rushSpeed` (steering in by
  // `rushResponsiveness` a step, along the paths round walls) until it is `swellRange`
  // from them, or `rushTime` runs out, skidding to a halt (keeping `swellSkid` of its
  // speed), then swells up over the wind-up and goes critical: for `duration` its blast,
  // `blastRadius` all round it, can hurt the player (cued at its heart), and then it bursts
  // in a supernova. Struck while it swells, it is knocked back hard but swells on, bursting
  // wherever it ends up. Parried as it goes critical, it is launched along the parry at
  // `launchSpeed`, lit, and bursts the moment it touches an enemy or a prop (within
  // `contactMargin`), a wall, or `launchTime` runs out, sparing the player. Every burst
  // hurts the enemies and props in its blast for `blastDamage` (a launched one's scaled by
  // Exalted), throwing them back (`blastKnockback`); another Nova in it is lit instead, and
  // bursts `chainDelay` later (going critical first, unless the burst was a launched one's).
  NovaFlare: {
    type: 'flare', tell: 'swell', cooldown: 1.5, range: 7, windUpTime: 0.95, duration: 0.08, recoveryTime: 0,
    damageMultiplier: 1, parryStunTime: 0, cueAt: 0,
    rushSpeed: 8.25, rushTime: 2.5, rushResponsiveness: 0.25, swellRange: 1.4, swellSkid: 0.8,
    blastRadius: 3, blastDamage: 8, blastKnockback: 25,
    launchSpeed: 17, launchTime: 0.7, contactMargin: 0.08, chainDelay: 0.12,
    rushSound: 'novaRush', swellSound: 'novaSwell', burstSound: 'supernova', launchSound: 'novaLaunch', fuseSound: 'novaFuse',
  },
  // The Bulwark's shield; `shield` says how it moves (SHIELD, bulwarkRig.js). Neither is
  // tried with the shield off its arm.
  // Bash: it lunges shield-first, `stepDistance` along its locked aim over `stepTime`, the
  // shield rammed out ahead in `swingTime`; a charge, its hitbox a circle `hitboxRadius`
  // round a point `hitboxForward` ahead (the shield). Parried, its guard breaks
  // (enemies.js, `guard.brokenTime`).
  BulwarkBash: {
    type: 'bash', tell: 'bash', cooldown: 2.8, range: 3.6, windUpTime: 0.7, lockTime: 0.22, duration: 0.24, recoveryTime: 0.38,
    damageMultiplier: 1.1, parryStunTime: 1.1, ...clearPath({ x: 1.1, y: 1.1 }, 0.3),
    hitboxRadius: 0.6, hitboxForward: 0.6, swingTime: 0.08, stepDistance: 2.8, stepTime: 0.2, parryKnockback: 12,
    strikeSound: 'bash', shield: 'bash',
  },
  // Plant: the shield, heaved up through the wind-up, comes down edge-first `landTime`
  // after the strike, as it steps `stepDistance` in, and a shockwave runs out along the
  // floor from it, across `arcDeg` ahead: a band `band` deep, its front spreading from
  // `radius[0]` to `radius[1]` out from where the Bulwark stood over `spreadTime`. Only the
  // band hurts, so it can be dashed through or outrun.
  BulwarkPlant: {
    type: 'plant', tell: 'plant', cooldown: 4.5, range: 4.5, windUpTime: 0.95, lockTime: 0.3, duration: 0.5, recoveryTime: 0.42,
    damageMultiplier: 1.4, parryStunTime: 1.1, ...clearPath({ x: 1, y: 1 }, 0.3),
    landTime: 0.08, stepDistance: 0.4, stepTime: 0.08, radius: [0.7, 5.2], arcDeg: 70, band: 1.1, spreadTime: 0.42,
    strikeSound: 'heave', landSound: 'plant', shield: 'plant',
    shake: { duration: 0.22, strength: 0.3, frequency: 18 },
  },
  // The Jet's flights. Neither is tried nearer the player than `minRange`. Through each
  // wind-up it keeps circling them at `strafeSpeed` (it never stops to wind up), and flies
  // over enemies and the player. Its front is the hitbox, as for any charge. Each flight
  // gathers speed from however fast it already went that way up to `speed` over `launchTime`.
  // Dash: it turns to follow the player until its aim locks on where they stand, then flies
  // straight there and as far again past, over walls too, ending back out about as far off
  // as it began (cut short to the last clear spot if that would be over a wall). It swings
  // round onto its line as it goes (`turnEase`) and brakes over its last `brakeTime`.
  // It may go again at once, with no recovery, after a `chainWindUpTime` wind-up: `chain`
  // picks how many dashes in all. Cut short over a wall (parried, stunned), it glides on to
  // the nearest clear spot along its line at `landSpeed`. It skids to a halt over the
  // recovery (`skidEase`), keeping `carry` of its speed as it arrives.
  JetDash: {
    type: 'jetDash', tell: 'jet', cooldown: 4, range: 8.5, minRange: 3, windUpTime: 0.7, lockTime: 0.18, duration: 0, recoveryTime: 0.45,
    damageMultiplier: 1, parryStunTime: 1, requireClearAttackPath: false,
    chainWindUpTime: 0.6, chain: [{ dashes: 1, weight: 0.45 }, { dashes: 2, weight: 0.35 }, { dashes: 3, weight: 0.2 }],
    speed: 19, launchTime: 0.16, turnEase: 0.04, brakeTime: 0.12, strafeSpeed: 4.4, landSpeed: 6, carry: 0.25, skidEase: 0.15,
    hitboxRadius: 0.55, hitboxArcDeg: 150, parryKnockback: 8, strikeSound: 'jetDash',
  },
  // Swoop: its aim locked, it banks away toward the way it circles, up to `outDeg` (less
  // close in: no further than it could come round from onto the player, as they stand, at
  // `turnFit` of its turn rate), then flies at `speed`, homing in on them along the circle
  // from its heading through them, turning at up to `turnRate` (rad/s): an arc onto them.
  // Within `commitRange` of them (or gone past) it stops turning, so a late dodge leaves it
  // flying straight on; `followTime` later it pulls out, or after `duration` all the same.
  // Walls stop it: a crash, bouncing back off (`bounceForce`), for `crashRecoveryTime`.
  // Never chained.
  JetSwoop: {
    type: 'swoop', tell: 'bank', cooldown: 5, range: 8, minRange: 3.5, windUpTime: 0.8, lockTime: 0.3, duration: 1.6, recoveryTime: 0.5,
    damageMultiplier: 1.2, parryStunTime: 1.1, ...clearPath({ x: 1, y: 1 }, 0.3),
    speed: 11, launchTime: 0.14, outDeg: 60, turnRate: 3, turnFit: 0.8, commitRange: 1.8, followTime: 0.45, strafeSpeed: 4.4, skidEase: 0.15,
    bounceForce: 12, crashRecoveryTime: 0.8,
    hitboxRadius: 0.55, hitboxArcDeg: 150, parryKnockback: 8, strikeSound: 'jetSwoop',
  },
  // The Razor's blades: its disc hurts whoever touches it, a whole circle `hitboxRadius` round
  // (RAZOR.disc.outer), for `damageMultiplier` of its damage, whenever it isn't stunned or
  // striking (a strike hurts in its place). Parried, it's knocked back and stunned like any
  // attack, its blades slowing and harmless until the stun ends.
  RazorBlades: {
    type: 'bladeDisc', cooldown: 0, range: 0, windUpTime: 0, duration: 0, recoveryTime: 0,
    damageMultiplier: 0.5, parryStunTime: 0.7, hitboxRadius: 0.84, parryKnockback: 10,
  },
  // Its dashes, the blades the hitbox, all round. `legs`: each dash's length, × `legLength`,
  // flown at `speed` (gathered over `launchTime`, braked over `brakeTime` to `carry` of it),
  // through the player and on, stopping short at a wall, the next `legGap` after the last.
  // Dash: one, straight down its locked aim.
  RazorDash: {
    type: 'bladeDash', tell: 'razor', cooldown: 2.6, range: 5, windUpTime: 0.5, lockTime: 0.18, duration: 0, recoveryTime: 0.3,
    damageMultiplier: 1, parryStunTime: 1, ...clearPath({ x: 1, y: 1 }, 0.3),
    legs: [1], legLength: 5.5, offDeg: 0, steerDeg: 0, legGap: 0, speed: 16, launchTime: 0.05, brakeTime: 0.07, carry: 0.2, turnEase: 0.03, skidEase: 0.08,
    hitboxRadius: 0.84, parryKnockback: 10, strikeSound: 'razorDash',
  },
  // Zigzag: four, `offDeg` to either side of its locked aim by turns, the first short so they
  // cross the line of its aim, not just touch it. Through the wind-up it turns to face the way
  // the first will go, and halfway along each dash it starts turning to face the next, there
  // by the time it sets off. Each one's line of advance turns after the player by up to
  // `steerDeg`, while they're ahead.
  RazorZigzag: {
    type: 'bladeDash', tell: 'zigzag', cooldown: 5.5, range: 6, windUpTime: 0.7, lockTime: 0.2, duration: 0, recoveryTime: 0.45,
    damageMultiplier: 1, parryStunTime: 1.2, ...clearPath({ x: 1, y: 1 }, 0.3),
    legs: [0.6, 1, 1, 1], legLength: 4.2, offDeg: 38, steerDeg: 14, legGap: 0.05, speed: 15, launchTime: 0.04, brakeTime: 0.05, carry: 0.15, turnEase: 0.03, skidEase: 0.08,
    hitboxRadius: 0.84, parryKnockback: 10, strikeSound: 'razorDash', legSound: 'razorTurn',
  },
  // The Moray in the wall, never picked by its AI. It swims the shore (Shore) at its AI's
  // `moveSpeed` after the player, at `repositionSpeed` to one side of them, looking again every
  // `routeEvery`; its body follows the way its head went, `bodyLength` long, `peek` past the
  // outline at `peekSpeed` through an attack's wind-up, and back in after at `retractSpeed`.
  // Struck in the wall or peeking, it's flung `pop.distance` out onto the floor at `pop.speed`,
  // toward the blow, and lies stunned `pop.stun`; on the floor it crawls at `crawlSpeed` to the
  // nearest wall and sinks in at `diveSpeed`.
  MorayLurk: {
    type: 'wallLurk', cooldown: 0, range: 0, windUpTime: 0, duration: 0, recoveryTime: 0, damageMultiplier: 0, parryStunTime: 0,
    routeEvery: 0.3, peek: 0.1, peekSpeed: 5, retractSpeed: 9, crawlSpeed: 3.2, diveSpeed: 5, wakeEvery: 0.6,
    draw: 7, grow: 4, minLength: 0.5,
    pop: {
      distance: 3.2, speed: 15, stun: 1.1, hold: 0.06, shake: { duration: 0.18, strength: 0.14, frequency: 30 },
      flare: { flash: 2.6, ring: 1.6, time: 0.3, sparks: { count: 16, speed: 8, lifetime: 0.4, size: 0.3, coneDeg: 70 } },
    },
    surface: { count: 8, speed: 3.5, lifetime: 0.35, size: 0.26, coneDeg: 80 }, // where it sinks in or lands
  },
  // Bite: its head lunges `reach` out at `speed`, its body after it, then `whipDeg` round to the
  // side the player's on over `whipTime`. Parried, it hangs there stunned, then pulls back in.
  MorayBite: {
    type: 'morayBite', tell: 'morayBite', cooldown: 2.6, range: 4.4, windUpTime: 0.55, lockTime: 0.16, duration: 0, recoveryTime: 0.4,
    damageMultiplier: 1, parryStunTime: 1.6, hitboxRadius: 0.55, hitboxAhead: 0.25, reach: 4.2, speed: 20, whipDeg: 55, whipTime: 0.22,
    strikeSound: 'morayBite',
  },
  // Leap: right across the room at `speed`, through the player and into the wall beyond, if
  // that's at least `minLeap` away. Parried, it drops to the floor, stunned.
  MorayLeap: {
    type: 'morayLeap', tell: 'morayLeap', cooldown: 7, range: 16, minRange: 2, windUpTime: 0.75, lockTime: 0.22, duration: 0, recoveryTime: 0.2,
    damageMultiplier: 1.2, parryStunTime: 1.4, hitboxRadius: 0.6, hitboxAhead: 0.2, minLeap: 6, speed: 17,
    strikeSound: 'morayLeap',
  },
  // Spit: three shots, `spreadDeg` off its aim.
  MoraySpit: {
    type: 'moraySpit', tell: 'moraySpit', cooldown: 4, range: 10, minRange: 2.5, windUpTime: 0.6, lockTime: 0.15, duration: 0, recoveryTime: 0.4,
    damageMultiplier: 0.8, parryStunTime: 1.2, projectileSpeed: 7.5, projectileLifetime: 2.2, projectileSize: 0.32, chargeSize: 0.4, spawnDistance: 0.7, spreadDeg: [-22, 0, 22],
  },
  // The Collapsar's attacks all say what they'll do on the floor (COLLAPSAR.marks, drawn by its
  // rig): a ring as far as anything pulls, a disc filling up to where it will crush, and a line
  // down each lane a shot will fly. Nothing of it pulls but what's ringed.
  // Maw: over its wind-up it hauls the player in (`pull`, gathering over the first `pullRise`),
  // its reach ringed, the crush filling in up to `hitboxRadius`; then it crushes all round.
  // Walking straight out gets clear from its outer part; from nearer the middle only a dash does,
  // and standing still it drags them in from anywhere it would start this.
  CollapsarInhale: {
    type: 'inhale', tell: 'inhale', pose: 'inhale', cooldown: 6, range: 6, windUpTime: 1.2, lockTime: 0, duration: 0.14, recoveryTime: 0.9,
    damageMultiplier: 1, parryStunTime: 2.4, ...clearPath({ x: 1, y: 1 }, 0.7), cueAt: 1.6,
    hitboxRadius: 2.4, parryKnockback: 16, pull: { reach: 6.5, near: 6.5, curve: 0.6 }, pullRise: 0.25, crushShake: { duration: 0.2, strength: 0.28, frequency: 18 },
  },
  // Well: lobs a slow dark orb at where the player stands, which settles there into a gravity
  // well (`well`: at most `max` on a floor at once, their orbs in flight included) `time` seconds
  // long, pulling within its ring. Over its last `warn` seconds the lanes of its `shards` show,
  // `count` of them, and it caves in, flinging one down each. Its maker stunned, it lets go too;
  // its maker dead, it caves in at once, harmlessly (`fizzle` seconds). Parried, the orb's gone
  // and its maker stunned.
  CollapsarWell: {
    type: 'well', tell: 'lob', pose: 'gather', cooldown: 7, range: 11, minRange: 3, windUpTime: 0.9, lockTime: 0.15, duration: 0, recoveryTime: 0.6,
    damageMultiplier: 0.8, parryStunTime: 1.2, ...clearPath({ x: 0.8, y: 0.8 }, 0.7),
    look: 'darkOrb', projectileSpeed: 5, projectileSize: 0.56, spawnDistance: 1.3,
    well: { max: 2, time: 3.6, form: 0.35, warn: 0.9, fizzle: 0.25, reach: 3.5, near: 2.4, curve: 0.8, hard: 1, ease: 0.2,
      shards: { count: 6, look: 'coal', variant: 'violet', speed: 6.5, lifetime: 1.6, size: 0.32, damageMultiplier: 0.7, wallClear: 0.6 } },
  },
  // Ejecta: `waves` of shots flung straight out all round, `waveGap` apart, each `count` of them
  // evenly spaced, the first lanes either side of the player, the next filling in between them
  // (`offset`: in lanes). Each wave's lanes show on the floor before it goes. Any shot parried
  // stuns it, and whatever wave's still to come never does.
  CollapsarEjecta: {
    type: 'ejecta', tell: 'flare', pose: 'ejecta', cooldown: 5.5, range: 8, windUpTime: 0.9, lockTime: 0, duration: 0, recoveryTime: 1.1,
    damageMultiplier: 0.8, parryStunTime: 1, ...clearPath({ x: 1, y: 1 }, 0.7), look: 'coal', projectileSize: 0.34, chargeSize: 0.34,
    waves: [{ count: 8, offset: 0.5 }, { count: 8, offset: 0 }], waveGap: 0.55, radius: 1.1, projectileSpeed: 6.5, projectileLifetime: 1.8,
  },
  // The Revenant's afterimage: a passive, replaying the Revenant `delay` seconds behind, its
  // hitboxes and all, each for `damageMultiplier` of its damage (whatever isn't `noEcho`).
  // Parried it shatters, the Revenant dealt a parry's damage, knocked back and staggered for
  // `staggerTime`. Shattered either way (a parry of the Revenant's own blade too), it re-forms
  // once the stun's over, no sooner than `downTime`, fading in over `fadeTime`.
  RevenantAfterimage: {
    type: 'afterimage', cooldown: 0, range: 0, windUpTime: 0, duration: 0, recoveryTime: 0,
    delay: 0.7, damageMultiplier: 1, staggerTime: 0.5, downTime: 0.5, fadeTime: 0.55, parryKnockback: 7,
  },
  // Thrust: along its locked aim for `length` at `speed` (gathered over `launchTime`, leaving
  // it `carry` of it to skid off), through the player and on, needle first (`hitbox`, a thin
  // strip ahead of it, out past its point). Sometimes (`followUp`) it's straight into a Recall.
  RevenantThrust: {
    type: 'revenantThrust', tell: 'revenantThrust', ready: 'thrustReady', cooldown: 3.2, range: 5.6, minRange: 1.5, windUpTime: 0.55, lockTime: 0.15, duration: 0, recoveryTime: 0.12,
    damageMultiplier: 1, parryStunTime: 1.1, ...clearPath({ x: 0.6, y: 0.6 }, 0.3),
    length: 4.8, speed: 22, launchTime: 0.04, carry: 0.25, skidEase: 0.07, hitbox: { from: 0.1, length: 2.25, r: 0.17 },
    followUp: { ability: 'RevenantRecall', chance: 0.4 }, parryKnockback: 9, strikeSound: 'revenantThrust', echoSound: 'revenantThrustEcho',
  },
  // Cross: two slashes of its needle, one side then the other, `swingTime` each, the second
  // `gap` after the first, half its afterimage's delay so all four land on an even beat, its
  // own two then its echo's. It steps `stepDistance` [first, second] into them, the second
  // lunging well on, turned after the player by up to `turnDeg`, with its cue `cueLead` ahead
  // of it. `unstunned`: a parry turns a slash aside (its damage and all) but doesn't stop it:
  // no stun, no knockback, its afterimage left whole to repeat it all. Its cue and tell are red
  // for it.
  RevenantCross: {
    type: 'revenantCross', tell: 'revenantCross', ready: 'slashReady', cooldown: 3.4, range: 3.1, windUpTime: 0.48, lockTime: 0.12, duration: 0.5, recoveryTime: 0.3,
    damageMultiplier: 1, parryStunTime: 0, unstunned: true, ...clearPath({ x: 0.6, y: 0.6 }, 0.3),
    gap: 0.35, swingTime: 0.15, stepDistance: [0.95, 2], skidEase: 0.05, turnDeg: 28, cueLead: 0.2, bladeHit: { reach: [0.3, 2.05], radius: 0.14, samples: 4 },
    parryKnockback: 7, strikeSound: 'revenantSlash', echoSound: 'revenantSlashEcho',
  },
  // Recall: it blinks back to where its afterimage stands, at least `minGap` off with nothing
  // between them, cutting all along the line from where it stood to `past` beyond (as wide as
  // `hitboxRadius`). It only goes with the player within `lineReach` of that line. The afterimage
  // waits for it through the wind-up (`holdsEcho`), and the cut isn't echoed (`noEcho`): the
  // afterimage is taken back into it, recording afresh from there.
  RevenantRecall: {
    type: 'revenantRecall', tell: 'revenantRecall', ready: 'thrustReady', noEcho: true, holdsEcho: true, cooldown: 5, range: 8, windUpTime: 0.4, duration: 0.14, recoveryTime: 0.42,
    damageMultiplier: 1, parryStunTime: 1.1, minGap: 2.4, lineReach: 1.5, past: 1.6, hitboxRadius: 0.24,
    shake: { duration: 0.16, strength: 0.13, frequency: 30 }, parryKnockback: 8, strikeSound: 'revenantRecall',
  },
  // The Tyrant's guns: `volleys` of shots, one every `salvoInterval`, each straight out its
  // muzzle (`guns`), its barrels lying as `poses` says for each volley (TYRANT.poses). Unlike
  // the Gunner it doesn't always stand still, and it turns after the player as it fires, at up
  // to `turnRate` (rad/s) until `salvoLock` before each volley, aiming `lead` of the way to
  // where they'd be when the shot arrives (at most `maxLead` ahead). Any one shot parried
  // stuns it and stops the rest.
  // Snap: three fast tracers, the first where the player is, the others where they're going.
  TyrantSnap: {
    type: 'tyrantGuns', tell: 'snap', cooldown: 2.4, range: 13, windUpTime: 0.5, lockTime: 0.12, duration: 0, recoveryTime: 0.3,
    damageMultiplier: 1, parryStunTime: 0.9, ...clearPath({ x: 1, y: 1 }, 0.3),
    look: 'bolt', projectileSpeed: 10.5, projectileLifetime: 1.6, projectileSize: 0.3,
    ...guns(fan(1, 0), fan(1, 0), fan(1, 0)), poses: ['focus'], salvoInterval: 0.12, together: true, regrowTime: 0.1,
    turnRate: 7, salvoLock: 0, lead: 0.8, maxLead: 3, recoil: 0.5, cueEvery: 3, salvoSound: 'tyrantShot',
  },
  // Fan: seven across its whole front, then six in the gaps the seven left, then seven again,
  // so standing in a gap only lasts one volley.
  TyrantFan: {
    type: 'tyrantGuns', tell: 'splay', cooldown: 5, range: 11, windUpTime: 0.85, lockTime: 0.2, duration: 0, recoveryTime: 0.5,
    damageMultiplier: 1, parryStunTime: 1.1, ...clearPath({ x: 1, y: 1 }, 0.3),
    look: 'bolt', projectileSpeed: 7.7, projectileLifetime: 2.4, projectileSize: 0.36,
    ...guns(fan(7, 17), fan(6, 17), fan(7, 17)), poses: ['fan', 'gap', 'fan'], salvoInterval: 0.42, together: true, regrowTime: 0.25,
    turnRate: 1, salvoLock: 0.15, recoil: 1.1, salvoSound: 'tyrantFan',
  },
  // Hose: its barrels spin up and it walks after the player (`stalk`, stopping `stop` away)
  // pouring out a stream of shots, each off by up to `jitterDeg`, turning about as fast as they
  // can run round it from a few tiles off: get in close, get behind something, or parry.
  TyrantHose: {
    type: 'tyrantGuns', tell: 'spool', cooldown: 8, range: 12, windUpTime: 1, lockTime: 0, duration: 0, recoveryTime: 0.7,
    damageMultiplier: 1, parryStunTime: 1.6, ...clearPath({ x: 1, y: 1 }, 0.3),
    look: 'bolt', projectileSpeed: 8.75, projectileLifetime: 2, projectileSize: 0.26,
    ...guns(...Array.from({ length: 18 }, () => fan(1, 0))), poses: ['hose'], salvoInterval: 0.085,
    turnRate: 1.15, salvoLock: 0, jitterDeg: 3.5, recoil: 0, stalk: { speed: 1.3, stop: 4, ease: 0.2 }, cueEvery: 6,
    spoolSound: 'tyrantSpin', salvoSound: 'tyrantRattle',
  },
  // Flak: its barrels gather into one and lob a single great shell at where the player stands;
  // it goes off there (after `fuse` [min, max] s at most) or on whatever it hits first, in a ring
  // of `shards`, unless it's parried. Too close and it won't use it (`minRange`).
  TyrantFlak: {
    type: 'tyrantGuns', tell: 'heave', cooldown: 6.5, range: 14, minRange: 3.5, windUpTime: 0.8, lockTime: 0.2, duration: 0, recoveryTime: 0.5,
    damageMultiplier: 1.2, parryStunTime: 1.2, ...clearPath({ x: 1, y: 1 }, 0.3),
    look: 'shell', projectileSpeed: 5.6, projectileLifetime: 2, projectileSize: 0.6, fuse: [0.7, 2.3],
    ...guns(fan(1, 0)), poses: ['heavy'], salvoInterval: 0, recoil: 2, spoolSound: 'tyrantHeave', salvoSound: 'tyrantThump',
    shards: { count: 12, look: 'bolt', speed: 5.95, lifetime: 1.8, size: 0.3, damageMultiplier: 0.8, sound: 'tyrantFlak' },
  },
  // The Binary's beam attack, made by the two stars together: either one starts it and draws
  // the other in, when that one is free, no more than `pairRange` from the player, and their
  // beam isn't broken. Through the wind-up they spiral in close together: their middle is
  // pulled (`draw.pull`, damped by `draw.damp`, at up to `glide`) to a spot `stand` from the
  // player (as far as it is, within min–max), following them until the aim locks, while they
  // draw in to `close` apart by `draw.settle` of the wind-up, still circling each other as
  // they were but slowing, turning to lie side by side across the way to the player by its
  // end (the last `draw.settleTime` s of turning at most as fast); the beam between them
  // flares up. On the strike it burns `beamWidth` wide, hurting whoever it touches (once per
  // strike), and they fly apart round either side of a point `past` where the player stood
  // when the aim locked, as if orbiting it, out `wide` × as far as they are from it (on
  // average), and back in `beyond` it, `endApart` apart, at `speed` on average, setting off
  // at `launch` × that (0 → 2) and slowing to a stop, the beam sweeping over the player on
  // the way. Each star only ever eases toward the speed it wants, by `accel` units/s², so
  // they move with weight, drifting a little off their ways and catching up, and over the
  // recovery they drift to a stop where their ways end (`settle` /s toward them, braking
  // `brake` × as hard). Only the beam hurts, not the stars, which pass over the player and
  // the other enemies meanwhile. Parried, the beam breaks and both stars are stunned for
  // `parryStunTime` and hurt as if parried.
  BinaryOrbit: {
    type: 'binaryOrbit', tell: 'binary', cooldown: 4.5, range: 7.5, pairRange: 8.5, windUpTime: 0.9, lockTime: 0.3, duration: 0, recoveryTime: 0.6,
    damageMultiplier: 1, parryStunTime: 1.3, requireClearAttackPath: false,
    glide: 6, draw: { pull: 14, damp: 7, settle: 0.8, settleTime: 0.15 }, accel: 42, settle: 4, brake: 2.5,
    stand: { min: 3.5, max: 5.5 }, close: 0.9, past: 1.2, beyond: 2.4, wide: 0.85, endApart: 1.7, speed: 9.75, launch: 1,
    beamWidth: 0.36, parryKnockback: 6, strikeSound: 'binaryOrbit',
  },
  // Lash: a widowed star's one attack. The broken beam grows out of it over the wind-up,
  // `length` long, swung back `backDeg` from the player to the side it will come from, its
  // tip curled back `curl` radians further, then whips once round the star over `duration`,
  // `width` wide, hurting once; its tip trails its root by up to `lag` seconds, bending it.
  BinaryLash: {
    type: 'binaryLash', tell: 'lash', cooldown: 3.2, range: 3.2, windUpTime: 0.75, lockTime: 0.25, duration: 0.6, recoveryTime: 0.55,
    damageMultiplier: 1, parryStunTime: 1.1, requireClearAttackPath: false,
    length: 3.4, width: 0.32, backDeg: 140, curl: 0.6, turns: 1, lag: 0.09, parryKnockback: 5, strikeSound: 'binaryLash',
  },
  // The Alembic's parts (BLIGHT, blightRig.js): ten iris valves ring its rim, the first
  // straight ahead, and canisters of toxin sit in its body. Its orbs of toxin (`look:
  // 'blob'`, see BLOB) form over its valves and fly straight out; `parts` says how its parts
  // move (its rig).
  // Ring: the ten valves open, an orb forming over each through the wind-up, then all ten
  // fire straight out, evenly round, `salvos` times, `salvoInterval` apart, a fresh set
  // forming over `regrowTime` between. It turns after the player at up to `turnRate` the
  // whole time, so the valve in front always fires at them; only its orb is cued.
  BlightRing: {
    type: 'ring', tell: 'gape', cooldown: 5, range: 12, windUpTime: 1, lockTime: 0, duration: 0, recoveryTime: 0.6,
    damageMultiplier: 0.8, parryStunTime: 0.6, requireClearAttackPath: false,
    look: 'blob', projectileSpeed: 7, projectileLifetime: 3.5, projectileSize: 0.42,
    salvos: 3, salvoInterval: 0.65, together: true, regrowTime: 0.35, turnRate: 2.5, recoil: 0,
    salvoSound: 'ventVolley', parts: 'gape',
  },
  // Canisters: `count` of its canisters (none whose socket is still empty) strain outward
  // through the wind-up, pushed out `pushOut`, then launch and fly straight out away from
  // its centre, homing in on the player at up to `turnRate` from `homingDelay` until
  // `homingTime` after launch, through walls. A new one slides up into each socket over
  // `regrowTime` after `regrowDelay`. A parried canister only hurts the Alembic; it isn't
  // stunned.
  BlightHeads: {
    type: 'canisters', tell: 'loose', cooldown: 6, range: 13, windUpTime: 1, lockTime: 0.2, duration: 0, recoveryTime: 0.5,
    damageMultiplier: 1, parryStunTime: 0, requireClearAttackPath: false,
    look: 'canister', count: 3, pushOut: 0.24, projectileSpeed: 7.5, projectileLifetime: 5, projectileSize: 0.5,
    turnRate: 2.4, homingDelay: 0.35, homingTime: 3.2, passesWalls: true,
    regrowDelay: 1.5, regrowTime: 0.8, parts: 'loose',
  },
  // Spew: it builds pressure through the wind-up, every valve opening, then for `bursts` ×
  // `burstInterval` seconds, every `burstInterval`, `perBurst` of its valves at random each
  // fire an orb straight out, up to `jitterDeg` off: a steady stream all round. Only orbs
  // fired within `cueWithinDeg` of the player are cued. A parried orb only hurts the
  // Alembic; it isn't stunned and keeps spewing.
  BlightSpew: {
    type: 'spew', tell: 'spew', cooldown: 9, range: 9, windUpTime: 1.2, lockTime: 0, duration: 0, recoveryTime: 0.7,
    damageMultiplier: 0.7, parryStunTime: 0, requireClearAttackPath: false,
    look: 'blob', projectileSpeed: 7.5, projectileLifetime: 3, projectileSize: 0.4,
    bursts: 30, burstInterval: 0.1, perBurst: 1, jitterDeg: 12, cueWithinDeg: 30, parts: 'spew',
  },
  // Globs: big globs form over the valves `from` (its front three) through the wind-up,
  // then `globs` of them are lobbed, one every `globInterval`, from each of those valves in
  // turn, each at a spot around where the player is as it is thrown (turning after them at
  // up to `turnRate` meanwhile; each valve's next glob re-forms as the others go, and each
  // is cued as it is thrown): the first right at them, the rest `spread` (from, to) away,
  // evenly round (never past a wall). Each flies there at `projectileSpeed`, the spot marked
  // meanwhile, and splats into a pool of poison `pool.radius` round, which hurts the player
  // whenever their invincibility runs out for `pool.time` seconds, at
  // `pool.damageMultiplier`. One that hits the player on the way splats there; parried or
  // broken on a wall, it doesn't splat at all.
  BlightGlobs: {
    type: 'globs', tell: 'retch', cooldown: 6, range: 11, windUpTime: 1, lockTime: 0.25, duration: 0, recoveryTime: 0.6,
    damageMultiplier: 1.1, parryStunTime: 0.8, ...clearPath({ x: 1.2, y: 1.2 }, 1),
    look: 'blob', chargeSize: 0.8, projectileSize: 0.75, projectileSpeed: 9,
    globs: 5, globInterval: 0.6, turnRate: 1.5, from: [9, 0, 1], spread: [1.3, 3.2],
    pool: { radius: 1.7, time: 5, damageMultiplier: 0.25 },
    parts: 'lob',
  },
  // The Carillon's (CARILLON, carillonRig.js): its rig shows each one, tilting back to peal,
  // rocking to toll, rising to drop and trembling as it hums. Its Peal and Toll flash their
  // parry cue on it, at its rim (`cueAt`), the usual lead before each wave comes out, in red
  // (`unstunned`); an echo flashes its own on the floor before it chimes. Parried, a wave or
  // echo breaks and hurts the Carillon (a parry's damage, `damageMultiplier` of its own)
  // without stunning it.
  // Peal: tilted back through the wind-up, it swings through and back `peals` times,
  // `pealGap` apart, each swing through throwing a wave of sound ahead of it, an arc `arcDeg`
  // wide and `band` deep running out from `from` to `reach` at `speed`, each ringing its own
  // note (`notes`, × pitch). Between them it turns after the player at up to `turnRate`.
  // Parried, a wave breaks there (`breakDeg` wide).
  CarillonPeal: {
    type: 'peal', tell: 'peal', cooldown: 5, range: 7.5, windUpTime: 0.8, lockTime: 0.2, duration: 0, recoveryTime: 0.5,
    damageMultiplier: 0.8, parryStunTime: 0, unstunned: true, cueAt: 1.15, ...clearPath({ x: 1, y: 1 }, 0.5),
    peals: 3, pealGap: 0.55, arcDeg: 100, from: 1.2, reach: 9, speed: 9, band: 0.4, breakDeg: 34, turnRate: 2.5,
    notes: [1, 1.26, 1.5],
  },
  // Toll: rocking harder and harder through the wind-up, it rings, and `waves` rings of sound
  // run out across the floor from where it stood at `speed`, from `from` to `reach`, `waveGap`
  // apart: each a band `band` deep with `gaps` in it `gapDeg` wide, evenly round, the first
  // wave's `offsetDeg` round from the player one way or the other, each next turned `turnDeg`
  // on. Walls don't stop them. Nothing shows where the gaps will be until it rings. Parried, a
  // wave breaks there (`breakDeg` wide). Its toll is deeper the more it's been hurt
  // (`deepen`, × pitch at no health left).
  CarillonToll: {
    type: 'toll', tell: 'toll', cooldown: 5, range: 8, windUpTime: 1, lockTime: 0, duration: 0, recoveryTime: 0.5,
    damageMultiplier: 0.9, parryStunTime: 0, unstunned: true, cueAt: 1.15, requireClearAttackPath: false,
    waves: 3, waveGap: 0.65, speed: 6.5, from: 1.2, reach: 9, band: 0.45, gaps: 2, gapDeg: 48, offsetDeg: 55, turnDeg: 90, breakDeg: 34,
    deepen: 0.75,
  },
  // Drop: it rises out of reach over `riseTime`, its shadow following the player at up to
  // `trackSpeed` until `lockTime` before it falls (over `fallTime`, ending as the wind-up
  // does), and comes down there, crushing all within `radius` (ringed on the floor while it's
  // up), then lies toppled on its side through its recovery, open. Aloft, nothing touches it
  // and it passes over all but walls. Parried, it rings off-key and rocks, stunned. Landing, it
  // rings: a whole `ring` of sound runs out from the crush's edge across the floor, no gaps in
  // it, to `reach` at `speed` (`band` deep, `damageMultiplier` of its damage): parry it, which
  // breaks it there (`breakDeg` wide) and hurts the Carillon, or dash through it.
  CarillonDrop: {
    type: 'bellDrop', tell: 'rise', cooldown: 7, range: 10, windUpTime: 2.3, lockTime: 0.75, duration: 0.2, recoveryTime: 2.2,
    damageMultiplier: 1.4, parryStunTime: 2.2, requireClearAttackPath: false, cueAt: 0,
    riseTime: 0.45, fallTime: 0.14, trackSpeed: 5.5, radius: 2.1, parryKnockback: 0,
    shake: { duration: 0.3, strength: 0.4, frequency: 16 }, strikeSound: 'carillonLand',
    ring: { reach: 9, speed: 7, band: 0.45, breakDeg: 34, damageMultiplier: 0.8 },
  },
  // Echo: it hums through the wind-up, then every `every` seconds (`count` in all) leaves an
  // echo where the player stands, ringed `radius` round on the floor, which chimes `delay`
  // after, hurting within its ring for `burnTime`, the chimes climbing a scale (`notes`, ×
  // pitch). Parried, a chime is gone.
  CarillonEcho: {
    type: 'echo', tell: 'echo', cooldown: 6, range: 9, windUpTime: 0.7, lockTime: 0, duration: 2.75, recoveryTime: 0.7,
    damageMultiplier: 0.7, parryStunTime: 0, requireClearAttackPath: false,
    count: 6, every: 0.5, delay: 1, radius: 2.1, burnTime: 0.14, notes: [1, 1.122, 1.26, 1.335, 1.498, 1.682],
  },
  // The Ronin's (RONIN, roninRig.js): its katana is the weapon, the hitbox the blade wherever it
  // has swept since the last step (`bladeHit`: along it from `inner` from the root out to its
  // point, or a big cut's aura past it, as far as its smear shows, `radius` either side, at
  // `samples` points of its sweep a step), its parry cue flashing on it. Each cut is all but
  // instant (`swingTime`, two steps); what gives it away is the stance its katana is drawn
  // into first, its own for each attack, in silence. Parried, a cut stops there and glances off:
  // it's hurt, not stunned (`unstunned`), but for Oni giri's last cut and its riposte's.
  // Whatever a cut threw on is broken with it.
  // Iai: drawn back on one side, it cuts across stepping `stepDistance` in over `stepTime`,
  // throwing a slash on ahead (`wave`: a crescent `halfSpan` either side and `bulge` deep at its
  // middle, `thick` through, launched from `from` ahead and flying at `speed` out to `reach`,
  // `damageMultiplier` of its damage, stopped by walls; RONIN_THROWN). Parried, the slash breaks and hurts
  // the Ronin without stunning it. Now and then (`followChance`) a second cut comes `followGap`
  // after the first, back across the other way, turned after the player by up to `turnDeg`,
  // its own slash and cue with it.
  RoninIai: {
    type: 'roninIai', tell: 'roninIai', cooldown: 3, range: 6, windUpTime: 0.55, lockTime: 0.15, duration: 0, recoveryTime: 0.45,
    damageMultiplier: 1, parryStunTime: 0, unstunned: true, ...clearPath({ x: 1, y: 1 }, 0.5),
    swingTime: 0.04, stepDistance: 1.3, stepTime: 0.12, followChance: 0.5, followGap: 0.55, turnDeg: 35,
    bladeHit: { inner: 0, radius: 0.2, samples: 24 },
    wave: { ...RONIN_THROWN, from: 2.4, reach: 11, damageMultiplier: 0.7 },
    parryKnockback: 8, strikeSound: 'roninSlash',
  },
  // Step: its katana levelled at the player, it steps in over `stepTime` just far enough to
  // land its cut (`hitAt` short of where they are along its aim, at most `maxStep`, never into
  // a wall; its aim locks `lockTime` before it goes) and cuts as it lands. It's free again as
  // soon as its cut's done, but the cut follows through without it: `cleaves.count` slashes
  // thrown on along the way it cut, `every` apart from `first` after it cut, each from `from`
  // ahead of where it cut (behind it, if less than 0, but never from inside a wall) plus
  // `ahead` more than the last, flying at `speed` out `reach`, tilted `tiltDeg` one way then the other, `alpha` opaque (RONIN_THROWN). Parried, one
  // breaks and hurts the Ronin. Parrying the step's own cut doesn't stun it, and they still come.
  RoninStep: {
    type: 'roninStep', tell: 'roninStep', cooldown: 4.5, range: 10.5, windUpTime: 0.7, lockTime: 0.2, duration: 0, recoveryTime: 0.3,
    damageMultiplier: 1.1, parryStunTime: 0, unstunned: true, ...clearPath({ x: 1, y: 1 }, 0.5),
    maxStep: 10, hitAt: 2, stepTime: 0.16, swingTime: 0.04,
    bladeHit: { inner: 0, radius: 0.22, samples: 24 },
    cleaves: { ...RONIN_THROWN, count: 3, first: 0.5, every: 0.25, from: -3, ahead: 0, reach: 9, tiltDeg: 12, damageMultiplier: 0.8 },
    parryKnockback: 8, strikeSound: 'roninSlash',
  },
  // Whirl: with the player off to its side or behind it (more than `offDeg` off its facing,
  // within `range`), it twirls its katana once round itself (over `twirl` of its wind-up) into
  // place across its front, then sweeps it `sweepDeg` round its side toward them from
  // `startDeg`, and after `gap` on round the other side, each sweep its own cue. It doesn't
  // turn meanwhile. A sweep parried glances off: it isn't stunned, and the next still comes.
  RoninWhirl: {
    type: 'roninWhirl', tell: 'roninWhirl', cooldown: 3, range: 3.4, windUpTime: 0.75, lockTime: 0, duration: 0, recoveryTime: 0.45,
    damageMultiplier: 1, parryStunTime: 0, unstunned: true, requireClearAttackPath: false,
    offDeg: 65, startDeg: -20, sweepDeg: 200, twirl: 0.6, swingTime: 0.04, gap: 0.4,
    bladeHit: { inner: 0, radius: 0.24, samples: 32 },
    parryKnockback: 8, strikeSound: 'roninWhirl',
  },
  // Oni giri: it twirls its katana once round itself (over `twirl` of its wind-up) and lays it
  // straight back along its back, and it's gone. `goneTime` later (its parry cue flashing where
  // it was) it cuts straight through from there to `behind` past the player, and at least
  // `minTravel` from where it went (short of any wall; with no room past them, short of them):
  // the whole line hurts at once (`path`: as wide as its body, for `burn`, `damageMultiplier`
  // of its damage; parried, it hurts the Ronin without stunning it, its cue red), and
  // `dashTime` later it's there, turned to them. `holdTime` after (its aim locking `lockTime`
  // before) a big cut, dashing back in over `stepTime` just before it to land it `hitAt` short
  // of them (at most `maxStep`, never into a wall): parried, this cut stuns it
  // (for `parryStunTime`). Gone, nothing touches it.
  RoninOni: {
    type: 'roninOni', tell: 'roninOni', cooldown: 7, range: 9, windUpTime: 0.85, lockTime: 0.2, duration: 0, recoveryTime: 0.55,
    damageMultiplier: 1.3, parryStunTime: 1.5, ...clearPath({ x: 0.8, y: 0.8 }, 0.4),
    twirl: 0.6, goneTime: 0.5, dashTime: 0.08, behind: 1.9, minTravel: 10, holdTime: 0.55, swingTime: 0.04, aura: 0.9,
    hitAt: 1.8, maxStep: 10, stepTime: 0.14,
    path: { burn: 0.06, damageMultiplier: 1 },
    bladeHit: { inner: 0, radius: 0.24, samples: 24 },
    parryKnockback: 8, strikeSound: 'roninBigSlash',
  },
  // Riposte: never picked by its AI. Free, a blow of the player's sword from within `arcDeg`
  // ahead is now and then (`chance`, at most once a `cooldown`) parried on its katana, nothing
  // landing. It holds there, frozen, for `guardTime`, then with no warning cuts back at them,
  // a big cut from right where it stands, turned to them. Parried, that cut stuns it.
  RoninRiposte: {
    type: 'roninRiposte', tell: 'roninRiposte', cooldown: 6, range: 0, windUpTime: 0, lockTime: 0, duration: 0, recoveryTime: 0.55,
    damageMultiplier: 1.4, parryStunTime: 1.8, requireClearAttackPath: false,
    chance: 0.35, arcDeg: 220, guardTime: 0.5, swingTime: 0.04, aura: 1,
    bladeHit: { inner: 0, radius: 0.24, samples: 24 },
    parryKnockback: 10, strikeSound: 'roninBigSlash',
  },
  // The Centipede's (CENTIPEDE; centipedeBody.js, centipedeRig.js). Its crawl: never picked
  // by its AI, its body laid along the way its head went and its moving, in fits (`mode`s:
  // creeping at `creep` × its pace, darting at `dart` ×, freezing still, `odds` of the first
  // two, each lasting `time` [min, max]; chasing from `dartPast` beyond its reach, it darts).
  // Within `hug.reach` of a wall it runs along it, `hug.gap` off it (pulled back `hug.pull`),
  // turning back along it only for a way `hug.turn` along it, and leaves it only chasing
  // straight out (`hug.leave`); circling the player it drifts (`hug.drift`) for any wall
  // within `hug.seek`. Its head turns the way it goes (`turn`),
  // and it never turns round a circle tighter than `turnRadius`, so its body curves after it. Out of a wall it's been left
  // in, it works its way at `surfaceSpeed`. It skitters every `skitterEvery` [slow, fast];
  // shed legs grow back over `regrow`. It can be struck all along its body as wide as it's
  // drawn, its head `front` out ahead of its middle; its whole body is solid to the player,
  // `solid` × as thick as that.
  CentipedeCrawl: {
    type: 'centipedeCrawl', cooldown: 0, range: 0, windUpTime: 0, duration: 0, recoveryTime: 0, damageMultiplier: 0, parryStunTime: 0,
    creep: 0.45, dart: 1.25, odds: [0.42, 0.32], time: { creep: [1, 2.6], dart: [0.35, 0.8], freeze: [0.5, 1.3] }, dartPast: 3,
    hug: { reach: 1.7, gap: 0.06, pull: 2.5, turn: 0.25, leave: 0.55, seek: 5, drift: 0.7 },
    turn: 10, turnRadius: 0.9, surfaceSpeed: 6, skitterEvery: [0.22, 0.08], regrow: 1.6, front: 0.75, solid: 1,
  },
  // Lunge: its head rears up, fangs spreading, edging in at `creep`; then it strikes along its
  // locked aim, `reach` at most (short of walls), at `speed`. Parried, the bite's turned aside there
  // and it's hurt, not stunned (`unstunned`), carrying on into its recovery. Now and
  // then (`followUp.chance`) it goes straight on into one of `followUp.abilities` that's ready.
  CentipedeLunge: {
    type: 'centipedeLunge', tell: 'centipedeLunge', cooldown: 2.2, range: 7.5, minRange: 1.5, windUpTime: 0.65, lockTime: 0.18, duration: 0, recoveryTime: 0.55,
    damageMultiplier: 1, parryStunTime: 0, unstunned: true, ...clearPath({ x: 1, y: 1 }, 0.6),
    reach: 7.5, speed: 24, creep: 0.8, hitboxRadius: 0.75, hitboxAhead: 0.3, hitboxArcDeg: 170, strikeSound: 'centipedeLunge',
    followUp: { chance: 0.5, abilities: ['CentipedeWhip', 'CentipedeSpear'] },
  },
  // Coil: its legs bristle, rattling; then it runs at `speed` round the player, `radius` out
  // (its middle moved off them to keep the ring `clearance` off any wall; none to be had, it
  // doesn't), on `overlap` past a whole turn, walling them in. Closed, its legs curl up under it
  // (over `fold`) but `spikes` spaced round the ring (from segment `spikeFrom`), on its inside,
  // drawn back `cock` long and aimed at the middle through `curl`; then they spike in over
  // `spikeTime`, to `short` of the middle (`spikeRadius` thick, drawn `spikeThick` × as thick as
  // its legs), holding `spikeHold`. Given up
  // after `timeout` if it can't close. Parried, it's hurt, not stunned (`unstunned`), and the
  // spikes draw back out.
  CentipedeCoil: {
    type: 'centipedeCoil', tell: 'centipedeCoil', cooldown: 7, range: 6, minRange: 1.5, windUpTime: 0.8, lockTime: 0, duration: 0, recoveryTime: 0.7,
    damageMultiplier: 1.2, parryStunTime: 0, unstunned: true, requireClearAttackPath: false,
    radius: 2.94, clearance: 0.7, speed: 16, overlap: 1, timeout: 4,
    fold: 0.25, curl: 0.75, spikes: 4, spikeFrom: 3, cock: 0.8, spikeTime: 0.08, short: 0.15, spikeRadius: 0.14, spikeThick: 1.8, spikeHold: 0.22,
    strikeSound: 'centipedeCoil',
  },
  // Shed: `count` legs `spacing` segments apart (from segment `from`), on its side nearest the
  // player, stiffen and burn, turning out `legReach` at them, following them; it sheds them
  // `every` apart, each one's aim locking `lockTime` before it goes (the first) or `aimLock`
  // (the rest), each coming away whole and flying point first at `speed` for `lifetime`,
  // hurting all along it (`legRadius` thick); they grow back (CentipedeCrawl.regrow).
  // A leg parried breaks, hurting it, but it isn't stunned.
  CentipedeShed: {
    type: 'centipedeShed', tell: 'centipedeShed', cooldown: 5, range: 10, minRange: 2, windUpTime: 0.85, lockTime: 0.25, duration: 0, recoveryTime: 0.5,
    damageMultiplier: 0.6, parryStunTime: 0, unstunned: true, requireClearAttackPath: false,
    count: 5, spacing: 3, from: 3, legReach: 1.5, legRadius: 0.1, every: 0.26, aimLock: 0.12, speed: 15, lifetime: 1.2,
  },
  // Ambush: within `nearWall` of a wall it turns into it and sinks in at `sinkSpeed`, and runs
  // along inside at `travelSpeed` (looking again every `routeEvery`) toward the player, wholly in
  // the wall out of reach, for `minTravel` at least and `maxTravel` at most; then scratches at
  // the wall's edge nearest them for `peek` (stirring it `stir` every `stirEvery`) and bursts
  // out at them along its locked aim, `reach` at most, at `speed`. Parried, the bite's turned aside
  // and it's hurt, not stunned (`unstunned`).
  CentipedeAmbush: {
    type: 'centipedeAmbush', tell: 'centipedeAmbush', cooldown: 9, range: 14, minRange: 4, windUpTime: 0.45, lockTime: 0, duration: 0, recoveryTime: 0.5,
    damageMultiplier: 1.3, parryStunTime: 0, unstunned: true, requireClearAttackPath: false,
    nearWall: 1.6, sinkSpeed: 7, travelSpeed: 10, routeEvery: 0.3, minTravel: 0.9, maxTravel: 3.2, peek: 0.6, stir: 0.5, stirEvery: 0.12,
    reach: 7.5, speed: 22, hitboxRadius: 0.75, hitboxAhead: 0.3, hitboxArcDeg: 170, strikeSound: 'centipedeSink',
    shake: { duration: 0.2, strength: 0.25, frequency: 22 },
    dust: { count: 12, speed: 4.5, lifetime: 0.4, size: 0.28, coneDeg: 90 },
  },
  // Whip: one antenna lashing across its front, or one then the other, `lashRadius` thick (see
  // CentipedeWhipAbility for the rest). Straight after a Lunge, it winds up `chainWindUp`.
  CentipedeWhip: {
    type: 'centipedeWhip', tell: 'centipedeWhip', cooldown: 3.5, range: 4.4, minRange: 0, windUpTime: 0.7, lockTime: 0.2, duration: 0, recoveryTime: 0.5,
    damageMultiplier: 0.8, parryStunTime: 1.5, requireClearAttackPath: false,
    oneOdds: 0.5, cock: [[0.3, 1.2, 0.3], [0.7, 1.9, -0.35], [1, 2.1, -0.55]], rear: 0.35,
    across: -1, swingTime: 0.18, over: 0.3, settle: 0.14, lag: 1, snap: 0.6, delay: 0.5, lashRadius: 0.16,
    chainWindUp: 0.42, strikeSound: 'centipedeWhip',
  },
  // Spear: it steps in and thrusts its antennae out together as a spear, `lashRadius` thick
  // (see CentipedeSpearAbility for the rest). Straight after a Lunge, it winds up `chainWindUp`.
  CentipedeSpear: {
    type: 'centipedeSpear', tell: 'centipedeSpear', cooldown: 4, range: 6.6, minRange: 0, windUpTime: 0.8, lockTime: 0.2, duration: 0, recoveryTime: 0.6,
    damageMultiplier: 1.1, parryStunTime: 1.7, requireClearAttackPath: false,
    rear: 0.7, draw: [[0.3, 1.4, 0.3, 0.85, 0.4], [0.75, 0.95, -1.1, 0.6, 2.2], [1, 0.85, -1.25, 0.55, 2.5]],
    spear: { angle: 0.2, bend: -0.45 }, thrustTime: 0.12, straighten: 0.45, stretch: 1.1, hold: 0.22, step: 2, stepSpeed: 18, lashRadius: 0.17,
    chainWindUp: 0.48, strikeSound: 'centipedeThrust',
  },
  // The Nihil's (NIHIL, nihilRig.js): its hands show each one, held out as it casts. A black
  // fire or a star's burst parried breaks and hurts it (a parry's damage, `damageMultiplier` of
  // its own) without stunning it (`unstunned`, red cues); its great hand parried stuns it. Its
  // maelstrom can't be parried.
  // Rift: a whirlpool opens under it over its wind-up, and another, dim, where it'll come out:
  // `near` [min, max] from the player, room for it, in their sight, behind them if it can. It
  // sinks into the one, spinning (`sinkTime`), is gone `goneTime`, and comes out of the other
  // (`riseTime`), turned to them, untouchable meanwhile. Rare: once it has gone, not again for
  // `every` [min, max] s, nor before `first` [min, max] s into the fight (its `cooldown` unused).
  // Its AI does it from `minRange` to `range` off, going straight into `follow.ability`
  // `follow.chance` of the time; and wherever it is, once the player has been further than
  // `far.range` or out of its sight for `far.unseen` (either, for `far.after`), it goes to them
  // on its own, `far.near` from them, as soon as it can go again.
  NihilRift: {
    type: 'nihilRift', tell: 'nihilRift', cooldown: 0, range: 14, minRange: 3.5, windUpTime: 0.9, lockTime: 0, duration: 0, recoveryTime: 0.35,
    damageMultiplier: 0, parryStunTime: 0, requireClearAttackPath: false,
    every: [30, 60], first: [15, 30],
    sinkTime: 0.65, goneTime: 0.3, riseTime: 0.55, near: [2.2, 3.1],
    far: { range: 13, unseen: 2.5, after: 5, near: [3.2, 4.6] },
    follow: { ability: 'NihilGrasp', chance: 0.45 },
  },
  // Maelstrom: it holds a hand out through the wind-up, and a whirlpool opens where the player
  // is as it ends: harmless for `formTime` as it forms (its rim faint), then live for
  // `liveTime`, widening from `radius[0]` to `radius[1]`, hurting all within it (whenever their
  // invincibility runs out), then sinking in over `fadeTime`, harmless.
  NihilMaelstrom: {
    type: 'nihilMaelstrom', tell: 'nihilMaelstrom', cooldown: 7, range: 11, windUpTime: 0.75, lockTime: 0, duration: 0, recoveryTime: 0.55,
    damageMultiplier: 0.6, parryStunTime: 0, requireClearAttackPath: false, windupSound: 'nihilCast',
    formTime: 0.5, liveTime: 3, fadeTime: 0.35, radius: [1.1, 3],
  },
  // Black fires: a black flame in its hand through the wind-up, the hand drawn back round behind
  // it (`pose`: its wrist at [x, y] (y out to its side) and pointing `rot` rad round from its
  // facing, [as the wind-up starts, drawn back]), then `count` thrown out from it by turns, either
  // side, `launchDeg` round from its facing (behind it, away from the player), `gap` apart, each
  // flying at `speed` and curling round after the player at up to `turnRate` from `homingDelay`
  // to `homingTime` after it's thrown, for `lifetime`, passing through walls; each cued on the hand
  // that throws it. It turns after them at up to `turnRateBody` meanwhile.
  NihilFlames: {
    type: 'nihilFlames', tell: 'nihilFlames', cooldown: 5, range: 10, windUpTime: 0.85, lockTime: 0, duration: 0, recoveryTime: 0.5,
    damageMultiplier: 0.8, parryStunTime: 0, unstunned: true, requireClearAttackPath: false,
    pose: { x: [0.55, -0.5], y: [0.95, 1.12], rot: [0.9, 2.35] },
    count: 3, gap: 0.45, launchDeg: 140, speed: 11.5, turnRate: 6.5, homingDelay: 0.25, homingTime: 2, lifetime: 3.4, size: 0.55, turnRateBody: 3,
  },

  // Void stars: its hands spread through the wind-up, and `count` stars fly out from them over
  // `travelTime` to their places on a circle `radius` round the player, which follows them
  // (easing after them over `follow`) as the stars orbit it at `orbitSpeed` rad/s. The first bursts
  // at the player `first` s after they're there, the rest one at a time `every` apart,
  // in no order: each swells and flickers over its last `tellTime`, its aim fixed for its last
  // `aimLock`, its own cue flashing on it, nothing showing where it'll go; then it bursts into a
  // nebula billowing out at the player (`burst`: `halfDeg` either side, its front running out to
  // `length` over `runTime`, the nebula filling it as it goes, hurting until `burnTime` after).
  // It starts no other attack till the last star has burst (Enemy.holdAttacksUntil).
  NihilStars: {
    type: 'nihilStars', tell: 'nihilStars', cooldown: 8, range: 10, windUpTime: 0.7, lockTime: 0, duration: 0, recoveryTime: 0.6,
    damageMultiplier: 0.8, parryStunTime: 0, unstunned: true, requireClearAttackPath: false,
    count: 4, radius: 5, travelTime: 0.6, orbitSpeed: 0.7, follow: 0.1, first: 1.5, every: 0.7, tellTime: 0.5, aimLock: 0.15,
    burst: { length: 6.5, halfDeg: 15, runTime: 0.07, burnTime: 0.1, damageMultiplier: 0.8 },
  },
  // Great hand: a great hand grows out from under its cloak on one side through the wind-up
  // (NIHIL.grasp), drawn back, then sweeps across its front in `swingTime`, its hitbox the hand
  // wherever it has swept since the last step (at `samples` points of its sweep), held `hold`.
  NihilGrasp: {
    type: 'nihilGrasp', tell: 'nihilGrasp', cooldown: 2.5, range: 3.9, windUpTime: 0.6, lockTime: 0.18, duration: 0.28, recoveryTime: 0.45,
    damageMultiplier: 1.3, parryStunTime: 1.3, requireClearAttackPath: false,
    swingTime: 0.13, hold: 0.15, samples: 8, parryKnockback: 6, strikeSound: 'nihilGrasp',
  },
  WardenDash: {
    type: 'dash', tell: 'charge', cooldown: 3, range: 7, windUpTime: 1, duration: 1, recoveryTime: 0.5,
    damageMultiplier: 1, parryStunTime: 1, ...clearPath({ x: 1.25, y: 1.25 }, 0.35),
    dashForce: 700, hitboxRadius: 1.1, hitboxArcDeg: 150,
  },
  WardenGroundPound: {
    type: 'groundPound', tell: 'pound', cooldown: 6, range: 4, windUpTime: 1.5, duration: 0.3, recoveryTime: 1,
    damageMultiplier: 1.3, parryStunTime: 0.6, requireClearAttackPath: false, radius: 3.5, cueAt: 0,
  },
  WardenPunch: {
    type: 'punch', tell: 'punch', cooldown: 1.5, range: 4, windUpTime: 0.8, duration: 0.15, recoveryTime: 0.3,
    damageMultiplier: 0.6, parryStunTime: 0.4, ...clearPath({ x: 1, y: 1 }, 0.2),
    hitboxSize: 2.2, forwardOffset: 1.6, stepForce: 550,
  },
  WardenSlam: {
    type: 'slam', tell: 'slam', cooldown: 3, range: 4, windUpTime: 1, lockTime: 0.2, duration: 1, recoveryTime: 1,
    damageMultiplier: 1.2, parryStunTime: 0.5, ...clearPath({ x: 2.5, y: 2 }, 0.2),
    // Slam box: `range` long, `slamWidth` wide, both scaled by the Warden's 2x size.
    slamWidth: 2, sizeScale: 2,
  },
  SeraphDash: {
    type: 'dash', tell: 'charge', cooldown: 2.5, range: 6, windUpTime: 0.6, duration: 0.85, recoveryTime: 0.4,
    damageMultiplier: 0.8, parryStunTime: 1, ...clearPath({ x: 1.6, y: 1.6 }, 0.4),
    dashForce: 640, hitboxRadius: 1, hitboxArcDeg: 150, // carries ~3.7 units, a little short of the Warden's ~4.4
  },
  // Flies at `speed` along its locked aim until it hits a wall (or `duration` runs out).
  SeraphRam: {
    type: 'ram', tell: 'boost', cooldown: 6, range: 12, windUpTime: 1.4, lockTime: 0.15, duration: 2.5, recoveryTime: 0.6,
    damageMultiplier: 1.2, parryStunTime: 1.2, ...clearPath({ x: 1.6, y: 1.6 }, 0.4),
    speed: 17, hitboxRadius: 1, crashRecoveryTime: 1.1, bounceForce: 250, parryKnockback: 300,
    crashShake: { duration: 0.25, strength: 0.35, frequency: 18 },
  },
  // Two homing missiles, one from each engine, launched `launchAngleDeg` off the facing
  // (135 = 45° behind to either side). `launchPoint`: the right engine, in the enemy's
  // local units (+x forward); the left mirrors it. They fly through walls, steering at most
  // `turnRate` rad/s from `homingDelay` until `homingTime` after launch, then straight on
  // until `projectileLifetime`. A parried missile only hurts the Seraph: no `parryStunTime`, no stagger.
  SeraphMissiles: {
    type: 'missiles', tell: 'missiles', cooldown: 5, range: 10, windUpTime: 0.8, duration: 0, recoveryTime: 0.5,
    damageMultiplier: 1, parryStunTime: 0, ...clearPath({ x: 0.6, y: 0.6 }, 0.3),
    launchPoint: { x: -0.9, y: 0.45 }, launchAngleDeg: 135,
    projectileSpeed: 10, projectileLifetime: 7, projectileSize: 0.35, turnRate: 2, homingDelay: 0, homingTime: 4,
    passesWalls: true,
  },
  // A beam from the nose (`beamFrom` ahead of centre) to the first wall, held for
  // `duration` while the Seraph stays put. Standing in it hurts every time the player's
  // invincibility runs out.
  SeraphLaser: {
    type: 'laser', tell: 'beam', cooldown: 8, range: 12, windUpTime: 1.8, lockTime: 0.7, duration: 3, recoveryTime: 0.6,
    damageMultiplier: 1.2, parryStunTime: 1.2, ...clearPath({ x: 0.6, y: 0.6 }, 0.5),
    beamFrom: 0.85, beamWidth: 0.7, maxLength: 40, orbSize: 0.55, parryKnockback: 0,
  },
  // The Comet's wake (COMET.wake says how it burns), never picked by its AI: running at
  // `layFrom` or more it lays fire on the floor, `damageMultiplier` of its damage to touch,
  // `flareMultiplier` while it flares. It can't be parried; parrying any of the Comet's attacks
  // gutters all of it.
  CometWake: {
    type: 'cometWake', cooldown: 0, range: 0, windUpTime: 0, duration: 0, recoveryTime: 0,
    damageMultiplier: 0.5, flareMultiplier: 1, parryStunTime: 0, hissEvery: 0.3,
  },
  // Its attacks all run: it keeps circling through the wind-up at `strafeSpeed`, flies through
  // the player and whatever else is in its way but walls, gathering speed over `launchTime`, and
  // skids out over the recovery (`skidEase`), its one slow moment. The floor shows the way it will go.
  // Streak: straight through where the player stood when its aim locked and `past` on, within
  // [`minLength`, `maxLength`]. A wall in the way turns it aside, once, for what it had left to
  // run, at least `minGlance`.
  CometStreak: {
    type: 'cometStreak', tell: 'cometStreak', cooldown: 3, range: 10, minRange: 2, windUpTime: 0.6, lockTime: 0.16, duration: 0, recoveryTime: 0.5,
    damageMultiplier: 1, parryStunTime: 1.2, ...clearPath({ x: 0.8, y: 0.8 }, 0.3), strafeSpeed: 5,
    speed: 18, launchTime: 0.07, past: 7, minLength: 9, maxLength: 17, minGlance: 3.5, skidEase: 0.25,
    hitboxRadius: 0.6, parryKnockback: 12, strikeSound: 'cometStreak',
  },
  // Noose: a ring round where the player stood when its aim locked, `radii` (the widest with room
  // for it) out, settling onto it over its first `settleDeg`, `sweepDeg` [min, max] of the way
  // round the way with more room, or none if there's no room for `minSweepDeg`. `flareDelay` after
  // it's done the ring flares (COMET.wake.flare), `shots.count` embers spaced evenly along it
  // flying in to the middle and `reach` × the ring's radius on.
  CometNoose: {
    type: 'cometNoose', tell: 'cometNoose', cooldown: 6, range: 9, windUpTime: 0.8, lockTime: 0.2, duration: 0, recoveryTime: 0.7,
    damageMultiplier: 1, parryStunTime: 1.2, strafeSpeed: 5,
    radii: [4.5, 3.6], sweepDeg: [270, 320], minSweepDeg: 170, settleDeg: 70, speed: 16, launchTime: 0.1, flareDelay: 0.25, skidEase: 0.3,
    shots: { count: 3, speed: 7.5, reach: 1.5, size: 0.3, damageMultiplier: 0.6 },
    hitboxRadius: 0.6, parryKnockback: 12, strikeSound: 'cometIgnite',
  },
  // Sling: in along the tangent to a circle `pivot` round the player, giving up on that after
  // `inTime`, round it `sweepDeg`, an `embers` shot at them every `everyDeg` from `fromDeg` on (`count` in all),
  // then flung out along the tangent at `flingSpeed` for `outLength`.
  CometSling: {
    type: 'cometSling', tell: 'cometSling', cooldown: 4.5, range: 9, minRange: 3.4, windUpTime: 0.6, lockTime: 0.15, duration: 0, recoveryTime: 0.5,
    damageMultiplier: 1, parryStunTime: 1.2, strafeSpeed: 5,
    pivot: 2, sweepDeg: 205, speed: 15, launchTime: 0.08, inTime: 0.9, flingSpeed: 20, outLength: 6, skidEase: 0.25,
    embers: { count: 3, everyDeg: 65, fromDeg: 35, jitterDeg: 5, speed: 9, lifetime: 1.2, size: 0.28, damageMultiplier: 0.6 },
    hitboxRadius: 0.6, parryKnockback: 12, strikeSound: 'cometSling',
  },
};
