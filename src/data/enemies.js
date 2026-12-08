// Enemy types: stats, drops, visuals and AI. Chasers are the floor bosses. A `hurtbox`
// (convex polygon in the enemy's frame, +x forward) is where it can be struck, if not its
// round body (see game/hurtbox.js). One knocked `alongBlow` flies the way the player's
// swing was aimed, not straight away from it.

const AI_DEFAULTS = {
  aggroRange: 12, orbitRadius: 4, attackEngageRange: 0,
  moveSpeed: 3, orbitSpeed: 2, repositionSpeed: 2,
  movementResponsiveness: 0.35, preservedExternalVelocityLimit: 6,
  pathRefreshInterval: 0.25, pathGoalSearchRadius: 2, chaserPathGoalSearchRadius: 8,
  decisionDelayRange: { x: 0.8, y: 1.5 }, recoverDuration: 0.5,
  orbitPreference: 0.5, repositionDurationRange: { x: 0.5, y: 1.5 },
  turnSmoothTime: 0.1, maxTurnSpeed: Infinity, // rad/s
};

export const ENEMY_TYPES = {
  striker: {
    name: 'Striker', maxHealth: 7, damage: 1, radius: 0.5, mass: 3, linearDamping: 1,
    knockbackResistance: 0, knockbackMovementPause: 0.12,
    minAdrenalineDrops: 2, maxAdrenalineDrops: 3, isChaser: false, flashDuration: 0.14, particleOffset: 0.08, hitColor: 0xffad3b, sfxPitch: 1,
    visual: { kind: 'sprite', outline: 'striker_idle', void: 'striker_idle_void', size: 1.5, sparkleCount: 22 },
    ai: { ...AI_DEFAULTS, aggroRange: 12, orbitRadius: 3, moveSpeed: 3, orbitSpeed: 3, repositionSpeed: 3, maxTurnSpeed: 5,
      attacks: [{ ability: 'StrikerDash', weight: 1 }] },
  },
  goblin: {
    name: 'Goblin', maxHealth: 5, damage: 1, radius: 0.5 * 0.9, mass: 3, linearDamping: 1,
    knockbackResistance: 0, knockbackMovementPause: 0.12,
    minAdrenalineDrops: 2, maxAdrenalineDrops: 3, isChaser: false, flashDuration: 0.14, particleOffset: 0.08, hitColor: 0x3ddc84, sfxPitch: 1.2,
    visual: { kind: 'sprite', outline: 'goblin_idle', void: 'goblin_idle_void', size: 1.5 * 0.9, sparkleCount: 20 },
    ai: { ...AI_DEFAULTS, aggroRange: 15, orbitRadius: 5, moveSpeed: 3, orbitSpeed: 3, repositionSpeed: 3, maxTurnSpeed: 3.5,
      attacks: [{ ability: 'GoblinThrow', weight: 1 }] },
  },
  // A hulking brute hauling a star-maul, a haft topped with a chunk of fallen star. Slow and
  // heavy, it steps into every blow: a wide swing, or an overhead slam down a long strip.
  // The maul is its own sprite, swung by the attacks (`rig`, see maulerRig.js).
  mauler: {
    name: 'Mauler', maxHealth: 13, damage: 1.5, radius: 0.52, mass: 5, linearDamping: 1,
    knockbackResistance: 0.2, knockbackMovementPause: 0.12,
    minAdrenalineDrops: 2, maxAdrenalineDrops: 3, isChaser: false, flashDuration: 0.14, particleOffset: 0.1, hitColor: 0xd2742f, sfxPitch: 0.8,
    visual: { kind: 'sprite', outline: 'mauler_idle', void: 'mauler_idle_void', size: 1.47, sparkleCount: 22, rig: 'maul' },
    ai: { ...AI_DEFAULTS, aggroRange: 12, orbitRadius: 3.5, moveSpeed: 2.4, orbitSpeed: 2, repositionSpeed: 2, maxTurnSpeed: 3,
      attacks: [{ ability: 'MaulerSwing', weight: 0.65 }, { ability: 'MaulerSlam', weight: 0.35 }] },
  },
  // A dark grey shadow, its back drawn out into three points split by sharp notches, its
  // arms crescent blades that float free at its sides, folded round its body at rest. It
  // steps into a stab-and-slash from one side, then the other, or cocks both arms and
  // lunges with them in a dash much like the player's. The arms are their own sprites,
  // moved by the attacks (`rig`, see shadeRig.js).
  shade: {
    name: 'Shade', maxHealth: 10, damage: 1.3, radius: 0.5, mass: 3, linearDamping: 1,
    knockbackResistance: 0.1, knockbackMovementPause: 0.12,
    minAdrenalineDrops: 2, maxAdrenalineDrops: 3, isChaser: false, flashDuration: 0.14, particleOffset: 0.08, hitColor: 0x9aa1ad, sfxPitch: 1.05,
    visual: { kind: 'sprite', outline: 'shade_idle', void: 'shade_idle_void', size: 1.62, sparkleCount: 22, rig: 'blades' },
    ai: { ...AI_DEFAULTS, aggroRange: 12, orbitRadius: 3.5, moveSpeed: 3.2, orbitSpeed: 2.6, repositionSpeed: 2.6, maxTurnSpeed: 4.5,
      attacks: [{ ability: 'ShadeSlashes', weight: 0.6 }, { ability: 'ShadeLunge', weight: 0.4 }] },
  },
  // A dark blue caster, a half-circle gulf cut into its front and a round hole through it
  // to either side behind. It sees far, keeps its distance and conjures balls of mist bigger
  // than itself: one it throws up out of sight to come down where the player is heading,
  // the other it hurls straight at them.
  seer: {
    name: 'Seer', maxHealth: 9, damage: 1.3, radius: 0.47, mass: 3, linearDamping: 1,
    knockbackResistance: 0, knockbackMovementPause: 0.12,
    minAdrenalineDrops: 2, maxAdrenalineDrops: 3, isChaser: false, flashDuration: 0.14, particleOffset: 0.08, hitColor: 0x3d63ff, sfxPitch: 0.9,
    visual: { kind: 'sprite', outline: 'seer_idle', void: 'seer_idle_void', size: 1.45, sparkleCount: 20 },
    ai: { ...AI_DEFAULTS, aggroRange: 22, orbitRadius: 6.5, moveSpeed: 2.6, orbitSpeed: 2.4, repositionSpeed: 2.4, maxTurnSpeed: 3.5,
      attacks: [{ ability: 'SeerOmen', weight: 0.6 }, { ability: 'SeerBolt', weight: 0.4 }] },
  },
  // A dark green ball with brown patches and a long ringed tail ending in a spade, which
  // lags after it and whips round as it turns (`rig`, see lemurRig.js). Nimble, it keeps its
  // distance and flings spinning crescents: whirling round one way then the other, a crescent
  // flung out to each side to curve back in on the player, or turning its back on them and
  // firing two straight down its tail.
  lemur: {
    name: 'Lemur', maxHealth: 12, damage: 1.5, radius: 0.45, mass: 3, linearDamping: 1,
    knockbackResistance: 0, knockbackMovementPause: 0.12,
    minAdrenalineDrops: 2, maxAdrenalineDrops: 3, isChaser: false, flashDuration: 0.14, particleOffset: 0.08, hitColor: 0x7fbf4f, sfxPitch: 1.1,
    visual: { kind: 'sprite', outline: 'lemur_idle', void: 'lemur_idle_void', size: 1.45, sparkleCount: 18, rig: 'tail' },
    ai: { ...AI_DEFAULTS, aggroRange: 14, orbitRadius: 5, moveSpeed: 3.2, orbitSpeed: 3, repositionSpeed: 3, maxTurnSpeed: 7,
      attacks: [{ ability: 'LemurSpin', weight: 0.55 }, { ability: 'LemurVolley', weight: 0.45 }] },
  },
  // A dark red decagon, a brawler. It has no hands until it fights: it conjures red fists
  // out of thin air, detached from its body, that grow as they swing (`rig`, see
  // boxerRig.js). As quick as the Striker but heavier-hitting: a hook from one side as it
  // steps in; both fists drawn behind its back, then brought round to clap together in
  // front, striking all round there like the Mauler's slam; or a big step in and a flurry
  // of punches across a wide cone that only a parry stops.
  boxer: {
    name: 'Boxer', maxHealth: 23, damage: 1.7, radius: 0.56, mass: 4, linearDamping: 1,
    knockbackResistance: 0.15, knockbackMovementPause: 0.12,
    minAdrenalineDrops: 2, maxAdrenalineDrops: 3, isChaser: false, flashDuration: 0.14, particleOffset: 0.1, hitColor: 0xd8303e, sfxPitch: 0.9,
    visual: { kind: 'sprite', outline: 'boxer_idle', void: 'boxer_idle_void', size: 1.7, sparkleCount: 24, rig: 'fists' },
    ai: { ...AI_DEFAULTS, aggroRange: 12, orbitRadius: 3.2, moveSpeed: 3, orbitSpeed: 2.6, repositionSpeed: 2.6, maxTurnSpeed: 4.5,
      attacks: [{ ability: 'BoxerHook', weight: 0.5 }, { ability: 'BoxerClap', weight: 0.25 }, { ability: 'BoxerFlurry', weight: 0.25 }] },
  },
  // A light blue gun platform: a bubbly ring of six bumps with three cannons side by side
  // across its front, the middle one a little shorter. It keeps its distance and fires all
  // three straight ahead: one after another in a random order, or all at once, three times over.
  gunner: {
    name: 'Gunner', maxHealth: 20, damage: 1.5, radius: 0.5, mass: 4, linearDamping: 1,
    knockbackResistance: 0.1, knockbackMovementPause: 0.12,
    minAdrenalineDrops: 2, maxAdrenalineDrops: 3, isChaser: false, flashDuration: 0.14, particleOffset: 0.1, hitColor: 0x7fd6ff, sfxPitch: 0.95,
    visual: { kind: 'sprite', outline: 'gunner_idle', void: 'gunner_idle_void', size: 1.65, sparkleCount: 22 },
    ai: { ...AI_DEFAULTS, aggroRange: 15, orbitRadius: 6, moveSpeed: 2.6, orbitSpeed: 2.4, repositionSpeed: 2.4, maxTurnSpeed: 3,
      attacks: [{ ability: 'GunnerCascade', weight: 0.55 }, { ability: 'GunnerBarrage', weight: 0.45 }] },
  },
  // A dark yellow swordsman with pale patches, a white cape hanging off the back of its
  // shoulders that streams and flaps as it moves (`rig`, see corsairRig.js and cape.js). It
  // holds a scimitar at one side and swings it across to the other: a big step in with a
  // swing, or a rush of swinging steps, picking up speed, straight ahead until it hits
  // something.
  corsair: {
    name: 'Corsair', maxHealth: 22, damage: 1.6, radius: 0.5, mass: 4, linearDamping: 1,
    knockbackResistance: 0.1, knockbackMovementPause: 0.12,
    minAdrenalineDrops: 2, maxAdrenalineDrops: 3, isChaser: false, flashDuration: 0.14, particleOffset: 0.1, hitColor: 0xe8b830, sfxPitch: 0.95,
    visual: { kind: 'sprite', outline: 'corsair_idle', void: 'corsair_idle_void', size: 1.6, sparkleCount: 22, rig: 'scimitar' },
    ai: { ...AI_DEFAULTS, aggroRange: 13, orbitRadius: 3, moveSpeed: 3.2, orbitSpeed: 2.6, repositionSpeed: 2.6, maxTurnSpeed: 4.5,
      attacks: [{ ability: 'CorsairSlash', weight: 0.6 }, { ability: 'CorsairRush', weight: 0.4 }] },
  },
  // A small spider of starlight, all but black, with a dim silver edge, a pale hourglass on
  // its abdomen and a cluster of glowing eyes, scuttling on eight legs that plant and step
  // (`rig`, see weaverRig.js). Its one attack is a ball of web thrown on a line that,
  // catching the player, reels them in for a bite. Whatever else is going on, it strings
  // the room with threads from wall to wall that hurt whoever touches them, left there for
  // good (its passive weave, web.js), and out of the fight it wanders the room (`wander`:
  // to a spot up to `reach` away at `speed`, pausing `pause` s between), weaving more slowly.
  // It sees far, so weaving out to the walls doesn't take it out of the fight.
  weaver: {
    name: 'Weaver', maxHealth: 18, damage: 1.5, radius: 0.36, mass: 3.5, linearDamping: 1,
    knockbackResistance: 0.05, knockbackMovementPause: 0.12,
    minAdrenalineDrops: 2, maxAdrenalineDrops: 3, isChaser: false, flashDuration: 0.14, particleOffset: 0.08, hitColor: 0xa99be8, sfxPitch: 1.05,
    visual: { kind: 'sprite', outline: 'weaver_idle', void: 'weaver_idle_void', size: 1.15, sparkleCount: 10, rig: 'legs' },
    ai: { ...AI_DEFAULTS, aggroRange: 20, orbitRadius: 5.5, moveSpeed: 3.6, orbitSpeed: 3, repositionSpeed: 3.2, maxTurnSpeed: 6,
      wander: { speed: 1.6, reach: 6, pause: [0.8, 2.2] },
      attacks: [{ ability: 'WeaverReel', weight: 1 }], passives: [{ ability: 'WeaverWeave' }] },
  },
  // A ball of light in every colour, flickering faster and faster as it closes in (`rig`,
  // see novaRig.js). It rushes the player, swells up and bursts in a supernova that hurts
  // anything near, enemies too. Light, it barely resists knockback: a hit sends it flying,
  // still swelling, and a parry launches it to burst on whatever it hits.
  nova: {
    name: 'Nova', maxHealth: 8, damage: 4, radius: 0.4, mass: 1, linearDamping: 1.5,
    knockbackResistance: 0.15, knockbackMovementPause: 0.45, alongBlow: true,
    minAdrenalineDrops: 2, maxAdrenalineDrops: 3, isChaser: false, flashDuration: 0.14, particleOffset: 0.08, hitColor: 0xffd27a, sfxPitch: 1.15,
    visual: { kind: 'sprite', outline: 'nova_idle', void: 'nova_idle_void', size: 1.36, sparkleCount: 8, rig: 'nova' },
    ai: { ...AI_DEFAULTS, aggroRange: 13, orbitRadius: 5, moveSpeed: 3, orbitSpeed: 2.4, repositionSpeed: 2.55, maxTurnSpeed: 8,
      preservedExternalVelocityLimit: 20, decisionDelayRange: { x: 0.4, y: 1 },
      attacks: [{ ability: 'NovaFlare', weight: 1 }] },
  },
  // A squat slate-grey brute, broad and shallow, crouched behind a great curved shield it
  // always turns to face the player, slowly (`rig`, see bulwarkRig.js). A blow coming from
  // within `guard.arcDeg` of its facing glances off the shield with a spark and a ping (only
  // a parry's counter gets through), so it can only be hurt from the sides and back. Its
  // hurtbox takes in the shield, so a blow on it lands there to glance; with the shield
  // gone it's the body alone (`guard.hurtbox`). It bashes shield-first, and parried there
  // its guard breaks: the shield flies off its arm and it's open all round for
  // `guard.brokenTime`, until the shield flies back. Or it plants the shield, sending a
  // shockwave along the floor in a cone ahead. Squat, it doesn't block the others' line of
  // attack (`shootOver`): they shoot past it.
  bulwark: {
    name: 'Bulwark', maxHealth: 27, damage: 1.6, radius: 0.58, mass: 6, linearDamping: 1,
    knockbackResistance: 0.35, knockbackMovementPause: 0.12, shootOver: true,
    minAdrenalineDrops: 2, maxAdrenalineDrops: 3, isChaser: false, flashDuration: 0.14, particleOffset: 0.1, hitColor: 0x8e9db3, sfxPitch: 0.8,
    visual: { kind: 'sprite', outline: 'bulwark_idle', void: 'bulwark_idle_void', size: 1.5, sparkleCount: 22, rig: 'shield' },
    // The shield's outer edge (SHIELD_ART: r + thick / 2 out from SHIELD.poses.idle.ahead,
    // ±span / 2) round the body's back.
    hurtbox: [[0.57, 0], [0.52, 0.26], [0.37, 0.48], [0.13, 0.63], [-0.12, 0.57], [-0.33, 0.47], [-0.42, 0.26],
      [-0.42, -0.26], [-0.33, -0.47], [-0.12, -0.57], [0.13, -0.63], [0.37, -0.48], [0.52, -0.26]],
    guard: {
      arcDeg: 140, brokenTime: 2.6,
      hurtbox: [[0.34, 0.44], [0.22, 0.56], [-0.12, 0.56], [-0.33, 0.47], [-0.42, 0.26],
        [-0.42, -0.26], [-0.33, -0.47], [-0.12, -0.56], [0.22, -0.56], [0.34, -0.44]],
    },
    ai: { ...AI_DEFAULTS, aggroRange: 12, orbitRadius: 3.2, moveSpeed: 2.3, orbitSpeed: 1.7, repositionSpeed: 1.9, maxTurnSpeed: 4.6,
      turnSmoothTime: 0.22,
      attacks: [{ ability: 'BulwarkBash', weight: 0.55 }, { ability: 'BulwarkPlant', weight: 0.45 }] },
  },
  // A jet rimmed orange running to red, kin to the Seraph and a little bigger than the player:
  // an arrowhead with straight wings and clipped tips, twin engines burning at its back (`rig`,
  // see jetRig.js). It keeps far off, circling, and never stops to wind up: it dashes straight
  // through where the player stood and on as far again past, over walls and all, up to three
  // times in a row; or swoops out to one side and comes round onto them.
  jet: {
    name: 'Jet', maxHealth: 20, damage: 1.6, radius: 0.44, mass: 3.2, linearDamping: 1,
    knockbackResistance: 0.05, knockbackMovementPause: 0.12,
    minAdrenalineDrops: 2, maxAdrenalineDrops: 3, isChaser: false, flashDuration: 0.14, particleOffset: 0.1, hitColor: 0xff7a2a, sfxPitch: 1.05,
    visual: { kind: 'sprite', outline: 'jet_idle', void: 'jet_idle_void', size: 1.33, sparkleCount: 12, rig: 'jet' },
    hurtbox: [[0.48, 0], [-0.4, 0.45], [-0.47, 0.39], [-0.48, 0.17], [-0.48, -0.17], [-0.47, -0.39], [-0.4, -0.45]], // nose, wingtips and engines
    ai: { ...AI_DEFAULTS, aggroRange: 16, orbitRadius: 6.5, moveSpeed: 6.1, orbitSpeed: 5.4, repositionSpeed: 5.8, maxTurnSpeed: 6,
      turnSmoothTime: 0.12,
      attacks: [{ ability: 'JetDash', weight: 0.6 }, { ability: 'JetSwoop', weight: 0.4 }] },
  },
  // A binary star: two small suns, one blue-white, one gold (its `twin` look), each a ring of
  // eight rays round a disc that turns slowly (`rig`, see binaryRig.js), always spawned
  // together and bound by a faint thread of light between them (Tether, tether.js; `pair`:
  // how far `apart` they keep, circling each other at `spin` rad/s, steered there at `pull`
  // /s). In a fight the thread flares into a beam that hurts: they draw in close together,
  // then fly apart round either side of the player and back together beyond them, the beam
  // sweeping over them. Parried, the beam breaks for `relight` seconds and both are stunned.
  // With one gone, the other is `widowed`: its thread snaps loose, it goes `pace` times as
  // fast and whips the broken beam round itself.
  binary: {
    name: 'Binary', maxHealth: 18, damage: 1.7, radius: 0.4, mass: 2.6, linearDamping: 1,
    knockbackResistance: 0.05, knockbackMovementPause: 0.12,
    minAdrenalineDrops: 1, maxAdrenalineDrops: 2, isChaser: false, flashDuration: 0.14, particleOffset: 0.08, hitColor: 0x8ab8ff, sfxPitch: 1.1,
    visual: { kind: 'sprite', outline: 'binary_idle', void: 'binary_idle_void', size: 1.2, sparkleCount: 10, rig: 'binary',
      twin: { outline: 'binary_twin_idle', void: 'binary_twin_idle_void', hitColor: 0xffb84a } },
    pair: { apart: 2.8, spin: 1.3, pull: 2.4, relight: 3 },
    widowed: { pace: 1.3 },
    ai: { ...AI_DEFAULTS, aggroRange: 14, orbitRadius: 5, moveSpeed: 3.4, orbitSpeed: 2.8, repositionSpeed: 3, maxTurnSpeed: 5,
      attacks: [{ ability: 'BinaryOrbit', weight: 1 }, { ability: 'BinaryLash', weight: 1 }] },
  },
  // A pale white ball with a V on its front, ringed by razor blades spinning so fast they blur
  // into a thick disc, a little way out from its body (`rig`, see razorRig.js). The disc hurts
  // whoever touches it, always (RazorBlades), and it's what a blow lands on (`hurtbox`). It
  // circles right up against the player (`orbitRadius`; `circlesFirst` has it keep circling
  // until it's time to attack, from within `attackEngageRange`; `holdOff` keeps it from closing
  // in any further with no attack to hand), then dashes through them, or four times in a
  // zigzag at them.
  razor: {
    name: 'Razor', maxHealth: 36, damage: 3, radius: 0.42, mass: 3, linearDamping: 1,
    knockbackResistance: 0.05, knockbackMovementPause: 0.12,
    minAdrenalineDrops: 2, maxAdrenalineDrops: 3, isChaser: false, flashDuration: 0.14, particleOffset: 0.1, hitColor: 0xe8edf5, sfxPitch: 1.1,
    visual: { kind: 'sprite', outline: 'razor_idle', void: 'razor_idle_void', size: 1.3, sparkleCount: 10, rig: 'razor' },
    hurtbox: Array.from({ length: 16 }, (_, i) => [0.84 * Math.cos((i * Math.PI) / 8), 0.84 * Math.sin((i * Math.PI) / 8)]), // the disc, RAZOR.disc.outer round
    ai: { ...AI_DEFAULTS, aggroRange: 14, orbitRadius: 1.4, holdOff: 1.5, circlesFirst: true, attackEngageRange: 3, moveSpeed: 4.6, orbitSpeed: 3.8, repositionSpeed: 4.4, maxTurnSpeed: 7,
      decisionDelayRange: { x: 1, y: 2 }, repositionDurationRange: { x: 1, y: 2 },
      attacks: [{ ability: 'RazorDash', weight: 0.6 }, { ability: 'RazorZigzag', weight: 0.4 }], passives: [{ ability: 'RazorBlades' }] },
  },
  // The last word in guns: a horned hull in hazard yellow with slit eyes, hazard chevrons down
  // its back and a crown of seven barrels across its front, which splay, bunch or spin to show
  // what's coming (`rig`, see tyrantRig.js). It keeps far off and each attack throws a different
  // number of shots: three quick tracers aimed where the player's going; seven, six and seven
  // across its whole front, each volley in the last one's gaps; a stream of eighteen as it walks
  // after them; or one great shell that bursts into twelve.
  tyrant: {
    name: 'Tyrant', maxHealth: 50, damage: 2, radius: 0.56, mass: 5, linearDamping: 1,
    knockbackResistance: 0.2, knockbackMovementPause: 0.12,
    minAdrenalineDrops: 2, maxAdrenalineDrops: 3, isChaser: false, flashDuration: 0.14, particleOffset: 0.1, hitColor: 0xffd400, sfxPitch: 0.9,
    visual: { kind: 'sprite', outline: 'tyrant_idle', void: 'tyrant_idle_void', size: 1.8, sparkleCount: 16, rig: 'guns' },
    hurtbox: [[0.5, 0], [0.36, 0.3], [0.07, 0.46], [-0.29, 0.62], [-0.43, 0.22], [-0.43, -0.22], [-0.29, -0.62], [0.07, -0.46], [0.36, -0.3]], // hull and horns, the barrels' roots
    ai: { ...AI_DEFAULTS, aggroRange: 18, orbitRadius: 7, attackEngageRange: 9, moveSpeed: 3, orbitSpeed: 2.6, repositionSpeed: 2.8, maxTurnSpeed: 4.5,
      turnSmoothTime: 0.14, decisionDelayRange: { x: 0.5, y: 1.1 },
      attacks: [{ ability: 'TyrantSnap', weight: 0.3 }, { ability: 'TyrantFan', weight: 0.3 }, { ability: 'TyrantFlak', weight: 0.2 }, { ability: 'TyrantHose', weight: 0.2 }] },
  },
  // A long eel in orchid and bone that lives in the walls (`rig`, see morayRig.js): it swims
  // along behind the outline, swelling it out as it passes, seen only dimly through the wall,
  // and can't be aimed at there, though anything reaching it hits it, and being hit there
  // pops it out onto the floor, stunned, to crawl back to the nearest wall (MorayLurk). Out of
  // the wall it lunges at the player and whips aside; hurls itself across the room, through
  // them, into the wall beyond; or spits a fan of shots.
  moray: {
    name: 'Moray', maxHealth: 40, damage: 2.6, radius: 0.5, mass: 3, linearDamping: 1,
    knockbackResistance: 0.05, knockbackMovementPause: 0.12,
    minAdrenalineDrops: 2, maxAdrenalineDrops: 3, isChaser: false, flashDuration: 0.14, particleOffset: 0.1, hitColor: 0xff4fa8, sfxPitch: 0.95,
    visual: { kind: 'sprite', outline: 'moray_idle', void: 'moray_idle_void', size: 1.7, sparkleCount: 12, rig: 'eel' },
    ai: { ...AI_DEFAULTS, aggroRange: 16, orbitRadius: 6, moveSpeed: 6, repositionSpeed: 4, maxTurnSpeed: 8,
      decisionDelayRange: { x: 0.5, y: 1.2 }, recoverDuration: 0.3, repositionDurationRange: { x: 0.8, y: 1.6 },
      attacks: [{ ability: 'MorayBite', weight: 0.5 }, { ability: 'MorayLeap', weight: 0.25 }, { ability: 'MoraySpit', weight: 0.35 }], passives: [{ ability: 'MorayLurk' }] },
  },
  // A heavy dead star: a near-black sphere in a burning accretion disc, orange into violet at
  // its rim, spinning faster as it gathers itself (`rig`, see collapsarRig.js). The first
  // enemy whose threat is forced movement, always ringed on the floor where it pulls. It
  // lumbers after the player and hauls them in toward a crush filling in round it (Maw); lobs
  // a dark orb that settles into a gravity well and caves in, flinging shards down the lanes
  // it shows; or throws waves of shots straight out all round, each wave's lanes drawn first.
  // Parry the crush and its disc unravels and its gravity lets go. It's what a blow lands on,
  // its disc's bright band (`hurtbox`). Killed, it implodes, then blasts.
  collapsar: {
    name: 'Collapsar', maxHealth: 72, damage: 3.2, radius: 0.62, mass: 8, linearDamping: 1,
    knockbackResistance: 0.75, knockbackMovementPause: 0.12,
    minAdrenalineDrops: 3, maxAdrenalineDrops: 4, isChaser: false, flashDuration: 0.14, particleOffset: 0.1, hitColor: 0xff8a3c, sfxPitch: 0.8,
    visual: { kind: 'sprite', outline: 'collapsar_idle', void: 'collapsar_idle_void', size: 2, sparkleCount: 6, rig: 'collapsar' },
    hurtbox: Array.from({ length: 16 }, (_, i) => [0.95 * Math.cos((i * Math.PI) / 8), 0.95 * Math.sin((i * Math.PI) / 8)]),
    ai: { ...AI_DEFAULTS, aggroRange: 15, orbitRadius: 5, moveSpeed: 1.7, orbitSpeed: 1.2, repositionSpeed: 1.4, maxTurnSpeed: 2.2, turnSmoothTime: 0.25,
      movementResponsiveness: 0.12, decisionDelayRange: { x: 0.6, y: 1.3 }, repositionDurationRange: { x: 0.8, y: 1.6 },
      attacks: [{ ability: 'CollapsarInhale', weight: 0.4 }, { ability: 'CollapsarWell', weight: 0.3 }, { ability: 'CollapsarEjecta', weight: 0.3 }] },
  },
  // A gaunt duelist in pale verdigris with a long needle (`rig`, see revenantRig.js), and always,
  // 0.7s behind it, its afterimage: the same silhouette in ghostly light, repeating everything
  // it does, blade and all (RevenantAfterimage). So every attack comes twice: a long thrust, a
  // pair of crossing slashes. Or it blinks back to where its afterimage stands, cutting along
  // the line between them. Its afterimage can't be struck, only parried.
  revenant: {
    name: 'Revenant', maxHealth: 46, damage: 3, radius: 0.46, mass: 3, linearDamping: 1,
    knockbackResistance: 0.05, knockbackMovementPause: 0.12,
    minAdrenalineDrops: 2, maxAdrenalineDrops: 3, isChaser: false, flashDuration: 0.14, particleOffset: 0.1, hitColor: 0x7fe0c0, sfxPitch: 1.05,
    visual: { kind: 'sprite', outline: 'revenant_idle', void: 'revenant_idle_void', size: 1.5, sparkleCount: 10, rig: 'revenant' },
    ai: { ...AI_DEFAULTS, aggroRange: 15, orbitRadius: 3.6, attackEngageRange: 5.4, moveSpeed: 5.4, orbitSpeed: 4.6, repositionSpeed: 5, maxTurnSpeed: 9,
      decisionDelayRange: { x: 0.5, y: 1.1 }, recoverDuration: 0.35, repositionDurationRange: { x: 0.7, y: 1.4 },
      attacks: [{ ability: 'RevenantThrust', weight: 0.45 }, { ability: 'RevenantCross', weight: 0.45 }, { ability: 'RevenantRecall', weight: 0.3 }], passives: [{ ability: 'RevenantAfterimage' }] },
  },
  // A burning racer in ice blue, its head a teardrop streaming a tail that lengthens with its
  // speed (`rig`, see cometRig.js). It never holds still: it laps the player (`circlesFirst`,
  // `holdOff` as far off as it attacks from, so it goes on circling with no attack to hand),
  // slides into its turns (`movementResponsiveness`) and ambles out of the fight (`wander`).
  // Running fast it lays a wake that burns on the floor (CometWake): it streaks through the
  // player, glancing off a wall; rings them with it and flares it; or slings round them, spraying
  // embers. Parried, the whole wake gutters out.
  comet: {
    name: 'Comet', maxHealth: 38, damage: 2.8, radius: 0.42, mass: 2.5, linearDamping: 1,
    knockbackResistance: 0, knockbackMovementPause: 0.12,
    minAdrenalineDrops: 2, maxAdrenalineDrops: 3, isChaser: false, flashDuration: 0.14, particleOffset: 0.1, hitColor: 0x6fe8ff, sfxPitch: 1.05,
    visual: { kind: 'sprite', outline: 'comet_idle', void: 'comet_idle_void', size: 1.4, sparkleCount: 10, rig: 'comet' },
    ai: { ...AI_DEFAULTS, aggroRange: 16, orbitRadius: 4, holdOff: 8, circlesFirst: true, attackEngageRange: 8, moveSpeed: 7.5, orbitSpeed: 5, repositionSpeed: 6.5,
      movementResponsiveness: 0.1, maxTurnSpeed: 8, orbitPreference: 1, recoverDuration: 0.15,
      decisionDelayRange: { x: 0.4, y: 0.9 }, repositionDurationRange: { x: 0.5, y: 1.1 }, wander: { reach: 9, speed: 5, pause: [0, 0.25] },
      attacks: [{ ability: 'CometStreak', weight: 0.5 }, { ability: 'CometNoose', weight: 0.5 }, { ability: 'CometSling', weight: 0.35 }], passives: [{ ability: 'CometWake' }] },
  },
  warden: {
    name: 'Warden', maxHealth: 700, damage: 6.5, radius: 0.49 * 2, mass: 100, linearDamping: 1,
    knockbackResistance: 0, knockbackMovementPause: 0.12,
    minAdrenalineDrops: 3, maxAdrenalineDrops: 5, isChaser: true, flashDuration: 0.14, particleOffset: 0.08, hitColor: 0xc8cfff, sfxPitch: 0.55,
    navFootprint: 3, // tiles; the Warden needs 3-wide passages
    visual: { kind: 'hexagon', width: 2, height: 0.890625 * 2, color: 0xffffff },
    hurtbox: [[1, 0], [0.5, 0.89], [-0.5, 0.89], [-1, 0], [-0.5, -0.89], [0.5, -0.89]], // its hexagon
    ai: { ...AI_DEFAULTS, aggroRange: 12, orbitRadius: 4, attackEngageRange: 3.5, moveSpeed: 2, orbitSpeed: 1, repositionSpeed: 1, maxTurnSpeed: 2.5,
      attacks: [
        { ability: 'WardenDash', weight: 0.25 },
        { ability: 'WardenSlam', weight: 0.2 },
        { ability: 'WardenPunch', weight: 0.35 },
        { ability: 'WardenGroundPound', weight: 0.2 },
      ] },
  },
  // An astral star-fighter: a delta wing with twin engines. Keeps its distance and attacks
  // from range more than the Warden does.
  seraph: {
    name: 'Seraph', maxHealth: 600, damage: 9, radius: 0.9, mass: 100, linearDamping: 1,
    knockbackResistance: 0, knockbackMovementPause: 0.12,
    minAdrenalineDrops: 3, maxAdrenalineDrops: 5, isChaser: true, flashDuration: 0.14, particleOffset: 0.08, hitColor: 0xb9a4ff, sfxPitch: 0.75,
    navFootprint: 3,
    visual: { kind: 'sprite', outline: 'seraph_idle', void: 'seraph_idle_void', size: 2.2, sparkleCount: 0 },
    hurtbox: [[0.88, 0], [-0.77, 0.7], [-0.77, -0.7]], // nose and wingtips, leaving out the tail
    ai: { ...AI_DEFAULTS, aggroRange: 12, orbitRadius: 6, attackEngageRange: 8, moveSpeed: 2.5, orbitSpeed: 1.6, repositionSpeed: 1.6,
      turnSmoothTime: 0.2,
      attacks: [
        { ability: 'SeraphDash', weight: 0.3 },
        { ability: 'SeraphRam', weight: 0.25 },
        { ability: 'SeraphMissiles', weight: 0.25 },
        { ability: 'SeraphLaser', weight: 0.2 },
      ] },
  },
  // The Alembic: a still for poison made a guardian, a ten-sided shell of plates round a
  // heart of toxic nebula, an iris valve at each corner, canisters of toxin in its body and
  // a star of poison at its core (`rig`, see blightRig.js): idle it pumps, its gears turn,
  // toxin runs out to its valves and they vent; dying, its valves and canisters blow off one
  // by one before it bursts (`dying`, over DEATH_FX).
  // Slow, it keeps its distance and floods the floor with toxin: rings of orbs out of every
  // valve, canisters launched to hunt the player, a spew all round, and globs that splat
  // into pools of poison.
  blight: {
    name: 'Alembic', maxHealth: 1100, damage: 7, radius: 1.15, mass: 120, linearDamping: 1,
    knockbackResistance: 0, knockbackMovementPause: 0.12,
    minAdrenalineDrops: 3, maxAdrenalineDrops: 5, isChaser: true, flashDuration: 0.14, particleOffset: 0.1, hitColor: 0x7cd23a, sfxPitch: 0.7,
    navFootprint: 3,
    visual: { kind: 'sprite', outline: 'blight_idle', void: 'blight_idle_void', size: 3.2, sparkleCount: 34, rig: 'alembic' },
    dying: { time: 2.8, sound: 'blightDying' },
    ai: { ...AI_DEFAULTS, aggroRange: 12, orbitRadius: 6, attackEngageRange: 8, moveSpeed: 2.5, orbitSpeed: 1.5, repositionSpeed: 1.5,
      maxTurnSpeed: 2, turnSmoothTime: 0.25,
      attacks: [
        { ability: 'BlightRing', weight: 0.3 },
        { ability: 'BlightHeads', weight: 0.25 },
        { ability: 'BlightSpew', weight: 0.2 },
        { ability: 'BlightGlobs', weight: 0.25 },
      ] },
  },
  // The Carillon: a great bell cast from fallen star-iron, hanging in the air, seen from above
  // as rings: its lip, an engraved band, its shoulder and the crown it hangs from (`rig`, see
  // carillonRig.js, which tilts it to show its mouth and the star it rings with, lifts it and
  // lays it on its side, swaying as it goes). Slow and in rhythm, every attack a bell's: it
  // peals waves of sound at the player, three notes, tolls rings of sound across the floor
  // with gaps to walk through, rises and drops where they stand, lying toppled after, and
  // hums echoes that chime where they stood.
  carillon: {
    name: 'Carillon', maxHealth: 1000, damage: 7, radius: 1.05, mass: 120, linearDamping: 1,
    knockbackResistance: 0, knockbackMovementPause: 0.12,
    minAdrenalineDrops: 3, maxAdrenalineDrops: 5, isChaser: true, flashDuration: 0.14, particleOffset: 0.1, hitColor: 0xffc45c, sfxPitch: 0.8,
    navFootprint: 3,
    visual: { kind: 'sprite', outline: 'carillon_idle', void: 'carillon_idle_void', size: 3, sparkleCount: 26, rig: 'bell' },
    dying: { time: 2.4, sound: 'carillonDying' },
    ai: { ...AI_DEFAULTS, aggroRange: 12, orbitRadius: 5, attackEngageRange: 5.5, moveSpeed: 3, orbitSpeed: 1.8, repositionSpeed: 1.8,
      maxTurnSpeed: 2.6, turnSmoothTime: 0.2, decisionDelayRange: { x: 0.35, y: 0.75 }, repositionDurationRange: { x: 0.3, y: 0.9 }, recoverDuration: 0.3,
      attacks: [
        { ability: 'CarillonPeal', weight: 0.25 },
        { ability: 'CarillonToll', weight: 0.3 },
        { ability: 'CarillonDrop', weight: 0.2 },
        { ability: 'CarillonEcho', weight: 0.25 },
      ] },
  },
  // The Ronin: a samurai of star-iron in dark armour trimmed in gold, a crest of golden horns on
  // its helmet, its katana floating at its hip as if sheathed (`rig`, see roninRig.js). Quick
  // and exact: it steps in cutting, throwing slashes that fly on; steps across the floor to
  // just where the player stands, its cut falling on them three times more after it's gone;
  // whirls its blade round itself when they get round it; vanishes and reappears behind them;
  // and now and then turns their blow on its blade and answers with one of its own.
  ronin: {
    name: 'Ronin', maxHealth: 1800, damage: 7, radius: 0.72, mass: 100, linearDamping: 1,
    knockbackResistance: 0, knockbackMovementPause: 0.1,
    minAdrenalineDrops: 3, maxAdrenalineDrops: 5, isChaser: true, flashDuration: 0.12, particleOffset: 0.08, hitColor: 0xeaff1a, sfxPitch: 1,
    navFootprint: 2,
    visual: { kind: 'sprite', outline: 'ronin_idle', void: 'ronin_idle_void', size: 2.4, sparkleCount: 0, rig: 'katana' },
    dying: { time: 2, sound: 'roninDying' },
    ai: { ...AI_DEFAULTS, aggroRange: 12, orbitRadius: 4, attackEngageRange: 9, moveSpeed: 4.4, orbitSpeed: 2.6, repositionSpeed: 2.8,
      maxTurnSpeed: 6, turnSmoothTime: 0.1, decisionDelayRange: { x: 0.45, y: 0.85 }, repositionDurationRange: { x: 0.3, y: 0.8 }, recoverDuration: 0.4,
      attacks: [
        { ability: 'RoninIai', weight: 0.4 },
        { ability: 'RoninStep', weight: 0.35 },
        { ability: 'RoninWhirl', weight: 1.2 },
        { ability: 'RoninOni', weight: 0.3 },
      ],
      repeatWeight: 0.15,
      passives: [{ ability: 'RoninRiposte' }] },
  },
  // The Centipede: a great centipede of glossy black chitin flecked with stars, forty segments
  // long, on pale spindly legs (`rig`, see centipedeRig.js). It crawls in fits, creeping,
  // darting, freezing still, and keeps to the walls, rolled up onto them side on, its legs
  // hooked over the rim (CentipedeCrawl); all of it is solid. It rears and strikes; runs a ring
  // round the player and spikes its legs in at them; sheds its legs at them; sinks into the
  // wall to come up by them and burst out; and lashes and thrusts with its antennae, now and
  // then straight after a strike. Only its antennae's attacks are stunned by a parry; the rest
  // glance off it, hurting it.
  centipede: {
    name: 'Centipede', maxHealth: 2000, damage: 7, radius: 0.5, mass: 100, linearDamping: 1,
    knockbackResistance: 1, knockbackMovementPause: 0,
    minAdrenalineDrops: 3, maxAdrenalineDrops: 5, isChaser: true, flashDuration: 0.12, particleOffset: 0.1, hitColor: 0xb6a4ff, sfxPitch: 1,
    navFootprint: 1, sprayAtHit: true,
    visual: { kind: 'sprite', outline: 'centipede_idle', void: 'centipede_idle_void', size: 1.4, sparkleCount: 0, rig: 'centipede' },
    dying: { time: 2.2, sound: 'centipedeDying' },
    ai: { ...AI_DEFAULTS, aggroRange: 14, orbitRadius: 5, attackEngageRange: 7, moveSpeed: 3.5, orbitSpeed: 3.2, repositionSpeed: 3.4,
      maxTurnSpeed: 7, turnSmoothTime: 0.08, decisionDelayRange: { x: 0.4, y: 0.9 }, repositionDurationRange: { x: 0.6, y: 1.4 }, recoverDuration: 0.4,
      movementResponsiveness: 0.25,
      attacks: [
        { ability: 'CentipedeLunge', weight: 0.3 },
        { ability: 'CentipedeCoil', weight: 0.2 },
        { ability: 'CentipedeShed', weight: 0.2 },
        { ability: 'CentipedeAmbush', weight: 0.15 },
        { ability: 'CentipedeWhip', weight: 0.2 },
        { ability: 'CentipedeSpear', weight: 0.15 },
      ],
      repeatWeight: 0.15,
      passives: [{ ability: 'CentipedeCrawl' }] },
  },
  // The Nihil: a hooded cloak of the void covering it whole, dark purple, stars here and there in
  // it (`sparkleColor`), a pale mask in the hood, its hem ragged, dark mist drifting off it; hands
  // of mist forming at random spots round it as it drags itself along, and where it casts from
  // (`rig`, see nihilRig.js). It opens a whirlpool and sinks into it, coming out of another by
  // the player, wherever they are; casts a maelstrom where they stand; throws black fires that
  // curl round after them; sets void stars orbiting them that burst at them one by one; and
  // sweeps a great hand across its front.
  nihil: {
    name: 'Nihil', maxHealth: 1700, damage: 7, radius: 0.9, mass: 100, linearDamping: 1,
    knockbackResistance: 0, knockbackMovementPause: 0.12,
    minAdrenalineDrops: 3, maxAdrenalineDrops: 5, isChaser: true, flashDuration: 0.12, particleOffset: 0.1, hitColor: 0xb57cff, sfxPitch: 1,
    navFootprint: 2,
    visual: { kind: 'sprite', outline: 'nihil_idle', void: 'nihil_idle_void', silhouette: 'nihil_shape', size: 3.6, sparkleCount: 36, sparkleColor: 0xd8c8ff, rig: 'void' },
    dying: { time: 2.2, sound: 'nihilDying' },
    ai: { ...AI_DEFAULTS, aggroRange: 14, orbitRadius: 5.5, attackEngageRange: 9, moveSpeed: 3.4, orbitSpeed: 2.2, repositionSpeed: 2.4,
      maxTurnSpeed: 5, turnSmoothTime: 0.12, decisionDelayRange: { x: 0.45, y: 0.9 }, repositionDurationRange: { x: 0.4, y: 1 }, recoverDuration: 0.4,
      attacks: [
        { ability: 'NihilMaelstrom', weight: 0.3 },
        { ability: 'NihilFlames', weight: 0.3 },
        { ability: 'NihilStars', weight: 0.22 },
        { ability: 'NihilGrasp', weight: 0.9 },
        { ability: 'NihilRift', weight: 0.16 },
      ],
      repeatWeight: 0.15 },
  },
};

// Guardians lose patience as a floor drags on (src/game/guardianRage.js). A floor's fill
// time is how long the player should take there to fill the adrenaline meter they arrived
// with: `secondsPerPoint` for each point of it, so a bigger meter buys more time. For
// `calm` fill times the floor's guardians keep their pace, then it climbs by `climb` (×
// their own) with each fill time more, up to `max`. Reaching `angry` they roar (a sign over
// them, or at the screen's edge toward them, ANGER_SIGN); an Exalted state started on the
// floor (not one carried in) running out, or the first of the floor's spawners broken,
// drives them straight there, the clock jumping ahead to it. Breaking the last spawner
// drives them all the way to `max`, and they roar again. Pace speeds up only their
// walking, turning and decisions; their wind-ups, recoveries and cooldowns stay as they
// are. `glow`: the red haze an impatient guardian smoulders in, × its radius, full at
// `max`; `embers` a second.
export const GUARDIAN_RAGE = {
  secondsPerPoint: 6, calm: 1, climb: 1, angry: 2, max: 3,
  glow: { size: 5, alpha: 0.7, pulse: [0.8, 2.4] },
  embers: { rate: 14, count: 1, speed: 2.2, lifetime: 0.7, size: 0.32, coneDeg: 25, color: 0xff3a24 },
  roarVolume: 0.7, // heard at least this loud however far off it is
};

// A stunned enemy (parried, or by Anchor's shockwave; not one just recovering) has `count`
// little stars circling over it (src/enemies/stunMark.js): on a ring `orbit` × its radius
// out, squashed to `tilt` of that, centred `lift` × its radius up the screen (as if round its
// head), `speed` turns a second, each `size` × its radius across and twinkling `twinkle`
// times a second; they pop in over `popTime` and out the same.
export const STUN_MARK = {
  count: 3, orbit: 1.1, tilt: 0.4, lift: 0.8, speed: 0.8, size: 1.15, twinkle: 3, popTime: 0.12,
  color: 0xffe680, glow: { color: 0xffc830, size: 2.2, alpha: 0.6 }, alpha: 1,
};

// How many enemies can be attacking the player at once (from wind-up through the strike;
// the rest wait their turn), by floor (attackersOn in src/level/difficulty.js): `steps`
// set it from each listed floor on, and past the last one more joins every `every` + (as
// many as there are by then) floors: 4 from floor 9, 5 from 18, 6 from 28, 7 from 39...
// The playground keeps `playground`.
export const ENEMY_COMBAT = {
  attackers: { steps: [[1, 1], [2, 2], [4, 3], [9, 4]], every: 5, playground: 3 },
};
