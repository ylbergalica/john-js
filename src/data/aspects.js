// Aspects: equippable perks bought with coins, and their tiers. A tier's box takes `hits`
// clicks to break open. The demo build (DEMO) sells a box at its `demoPrice`, shown as a
// discount on the full price.

export const AspectTier = { Gift: 0, Prestige: 1, Mythic: 2 };
export const TIERS = [
  { tier: AspectTier.Gift, name: 'Gift', price: 1000, demoPrice: 100, hits: 5, color: 'var(--gift)' },
  { tier: AspectTier.Prestige, name: 'Prestige', price: 5000, demoPrice: 300, hits: 8, color: 'var(--prestige)' },
  { tier: AspectTier.Mythic, name: 'Mythic', price: 15000, hits: 10, color: 'var(--mythic)' },
];
export const MAX_EQUIPPED_ASPECTS = 3;
// What the run summary counts for an aspect (none for `stat: null`). `counts` is what adds to it:
// 'uses', each time it fires (Aspect.used: activated, or for a passive, triggered); 'hits',
// every hit it lands (each enemy struck, every time it's struck); or 'tally', amounts the
// aspect adds itself (Aspect.tally). `label` is shown when hovering it there, and `unit` is
// how its number reads: 'times' (×n, the default), 'seconds' or 'health' (+n).
export const AspectStat = {
  Uses: { counts: 'uses', label: 'Times used' },
  Hits: { counts: 'hits', label: 'Hits landed' },
  Shots: { counts: 'tally', label: 'Shots fired' },
  Bursts: { counts: 'uses', label: 'Blooms burst' },
  Fooled: { counts: 'tally', label: 'Enemies fooled' },
  BrinkTime: { counts: 'tally', label: 'Time on the brink', unit: 'seconds' },
  StunTime: { counts: 'tally', label: 'Stun dealt', unit: 'seconds' },
  BurnTime: { counts: 'tally', label: 'Burn dealt', unit: 'seconds' },
  Healed: { counts: 'tally', label: 'Life drained', unit: 'health' },
};

// `id` values are save keys; never rename them.
export const ASPECTS = [
  {
    id: 'anchor', displayName: 'Anchor', tier: AspectTier.Gift, icon: 'anchor_icon', activatable: true, stat: AspectStat.StunTime,
    quote: "Now you see me, now you don't.",
    description: 'Throw an anchor which you can teleport to at any time. Expanding a stunning shockwave at the destination.',
    throwImpulse: 25, settleSpeedThreshold: 0.2, settleGraceTime: 0.25, retrievalRadius: 0.45,
    // The shockwave where you land stuns every enemy it sweeps over for stunTime, calling off
    // whatever it was about to do, and knocks it back.
    teleportWindUpTime: 0.5, teleportRecoverTime: 0.5, windRadius: 5, windDuration: 1, windForce: 30, stunTime: 3,
    anchorMass: 1, anchorDamping: 5, anchorSize: 0.36 * 2, anchorRadius: 0.18,
    teleportDotScale: 0.08, windRingWidth: 0.45,
    // The look (src/aspects/anchor.js): blue light pinches in on you as you shrink away
    // (over teleportWindUpTime) and blooms where you land, and the shockwave is a thick
    // ring of blue mist. Sizes in world units, times in seconds, [min, max] picks at random.
    fx: {
      color: 0x3d63ff, hot: 0xcfe0ff,
      depart: {
        flash: { size: 1.6, shrink: 0.2, alpha: 0.8 },
        glints: { count: 6, speed: [1, 2.5], size: [0.12, 0.22], life: [0.3, 0.5] },
      },
      arrive: {
        flash: { size: 1.2, grow: 2, time: 0.45, alpha: 0.9 },
        star: { size: 1.8, time: 0.4 },
        glints: { count: 9, speed: [1.5, 3.5], size: [0.14, 0.26], life: [0.5, 0.9] },
      },
      ring: {
        color: 0x4f7dff, alpha: 0.9, spin: 0.5, // two hazy layers turning opposite ways
        edge: 0xa9c4ff, edgeAlpha: 0.45, // a soft leading edge
        puffs: { rate: 40, size: [0.7, 1.3], life: [0.5, 0.9], alpha: 0.35 }, // mist shed behind the wave
      },
    },
  },
  {
    id: 'assassin', displayName: 'Predator', tier: AspectTier.Gift, icon: 'predator_icon', activatable: false, stat: AspectStat.Uses,
    quote: "You miss 100% of the shots you don't take.",
    description: 'Attacks aimed at an enemy blink you into ideal melee range.',
    targetAcquireDistance: 10, aimDotThreshold: 0.5, minimumBlinkDistance: 0.2,
    // The blink's look (src/aspects/predator.js), kept small: where you left, a few glints
    // and a little light-blue mist blown back the way you came; where you land, a faint puff
    // and a star. Sizes in world units, times in seconds, [min, max] picks at random.
    fx: {
      color: 0x5cc8ff, hot: 0xd6f2ff,
      depart: {
        glints: { count: 5, speed: [0.6, 1.6], size: [0.1, 0.18], life: [0.25, 0.45] },
        // Wisps like the dash's launch puffs, fanning up to spreadDeg either side of straight
        // back and cooling to `fade` as they go.
        mist: { count: 7, speed: [1.6, 3.2], spreadDeg: 75, size: [0.25, 0.36], life: [0.3, 0.42], alpha: 0.35, grow: 2.4, fade: 0x1f5fb0 },
      },
      arrive: {
        flash: { size: 0.9, grow: 1.6, time: 0.28, alpha: 0.45 },
        star: { size: 1.3, time: 0.28 },
        glints: { count: 6, speed: [1, 2.5], size: [0.1, 0.2], life: [0.3, 0.55] },
      },
    },
  },
  {
    id: 'crescent', displayName: 'Cleave', tier: AspectTier.Gift, icon: 'cleave_icon', activatable: false, stat: AspectStat.Hits,
    quote: 'A system not based purely on strength is boring.',
    description: 'Every third hit sends a flying slash forward.',
    // Every everyHits-th swing to land on an enemy (one count a swing, however many it strikes;
    // a miss changes nothing) launches a slash along it, dealing attackShare of
    // that swing's damage (2 for a plain one), whatever made it stronger or weaker (Exalted,
    // buffs, a charged swing, Zephyr's lighter ones...). The HUD fills its icon toward the next.
    everyHits: 3, attackShare: 2, speed: 25, travelDistance: 6, spawnForwardOffset: 0.5, enemyKnockbackForce: 6,
    hitboxDepth: 0.36178464 * 1.5, hitboxWidth: 1.765077 * 1.5, spriteSize: 2 * 1.5, alpha: 1,
    // The slash's trail (src/aspects/cleave.js): red motes shed from along its edge, `rate` a
    // second, coasting `forward` behind it and up to `spread` sideways, cooling to `fade`;
    // and it fades out over its last fadeTime. World units and seconds, [min, max] at random.
    fx: {
      fadeTime: 0.05,
      motes: { rate: 70, size: [0.12, 0.24], life: [0.2, 0.4], forward: [1, 4], spread: 0.8, color: 0xd11a2a, fade: 0x4a0510, alpha: 0.75 },
    },
  },
  {
    id: 'flash', displayName: 'Flash', tier: AspectTier.Gift, icon: 'flash_icon', activatable: true, stat: AspectStat.Uses,
    quote: 'F for flash.',
    description: 'Blink a short distance, flashing damage at the destination.',
    // Each of your attacks landing on an enemy, and each parry, takes cooldownReductionPerTrigger
    // seconds off the cooldown; a kill (not by its own star) ends it.
    maxBlinkDistance: 6, baseCooldown: 7, cooldownReductionPerTrigger: 0,
    // Where you land, a star of light flashes out (arrive.star and its fainter twin, `cross`),
    // striking every enemy and prop its points or its middle touch, once, as it flashes:
    // within armWidth of a point's line, or `core` of its centre.
    damage: 3, enemyKnockbackForce: 6, armWidth: 0.3, core: 0.9,
    // The blink's look (src/aspects/flash.js): light folds in where you leave, a streak
    // of it joins the two spots, and it bursts out where you land in a star like its icon's:
    // two four-point flares crossed `cross.deg` apart, the one behind `cross.scale` the size.
    // Sizes in world units, times in seconds, [min, max] picks at random.
    fx: {
      color: 0xffb81f, hot: 0xffe27a,
      depart: {
        flash: { size: 2.6, shrink: 0.3, time: 0.22, alpha: 0.9 },
        star: { size: 2, time: 0.2 },
        glints: { count: 7, speed: [1, 3], size: [0.14, 0.26], life: [0.3, 0.55] },
      },
      streak: { width: 0.7, time: 0.22, alpha: 0.7 },
      arrive: {
        flash: { size: 1.4, grow: 2.2, time: 0.5, alpha: 1 },
        star: { size: 6, time: 0.55, spin: 1.2 }, // spin: radians a second, either way
        cross: { deg: 38, scale: 0.75, alpha: 0.7 },
        hit: { sparks: { count: 10, speed: 8, lifetime: 0.3, size: 0.3, coneDeg: 40, color: 0xffd04a }, impactTint: 0xffe27a },
        sparks: { count: 20, speed: 8, lifetime: 0.6, size: 0.3, coneDeg: 180 },
        glints: { count: 12, speed: [2, 5], size: [0.16, 0.3], life: [0.8, 1.4] },
      },
    },
  },
  {
    id: 'rift', displayName: 'Rift', tier: AspectTier.Gift, icon: 'rift_icon', activatable: false, stat: AspectStat.Hits,
    quote: 'Compact violent solutions.',
    description: 'Connecting a parry unfolds damaging rift-blades on each side.',
    // Each enemy entering the blades takes `damage`, plus perStreak for every level of the parry
    // streak past the first (1 up to 2 at the streak's cap of 5).
    activeTime: 1, damage: 1, perStreak: 0.25, enemyKnockbackForce: 5,
    hitboxDepth: 0.6074743 * 0.8, hitboxWidth: 4.5242996 * 0.8, spriteW: 1 * 0.8, spriteH: 5 * 0.8,
    // Motes shed off the blades while they're out, in the player's tint (src/aspects/rift.js): `rate` a
    // second, drifting `outward` from the player and `back` from its facing, world units
    // and seconds, [min, max] picks at random.
    motes: { rate: 40, size: [0.2, 0.4], life: [0.35, 0.7], outward: [0.3, 1.4], back: [0.4, 1.6], jitter: 0.4 },
  },
  {
    id: 'wraith', displayName: 'Wraith', tier: AspectTier.Gift, icon: 'wraith_icon', activatable: false, stat: AspectStat.Hits,
    quote: 'Shackled by regret, unable to leave.',
    description: 'Dashing turns you to mist that cuts through enemies.',
    // While mist the player passes through enemies and nothing hits them; each enemy passed
    // through is cut once a dash, thrown aside from its line. Still inside one as the dash
    // runs out, it carries on through it, up to lingerTime longer, so they're never left stuck in it.
    // hitRadius: how far out from the player's centre it cuts, swept along the dash (the body's
    // radius is 0.4).
    damage: 2, enemyKnockbackForce: 5, hitRadius: 0.8, lingerTime: 0.15,
    // The look (src/aspects/wraith.js): the body bursts into mist and a small black shard of it
    // pops out, white-hot at the tip, rimmed in the player's tint, pointing along the dash and
    // shedding black and white wisps and a few pale motes; as the dash ends the mist is drawn
    // back in, the shard collapses and the body swells back out of it. The whites warm with the
    // rest of the player while Exalted. Sizes in world units, times in seconds, [min, max]
    // picks at random.
    fx: {
      form: { length: 1.2, width: 0.5, from: 0.2, formTime: 0.08, flicker: 0.06 }, // pops out from `from` of its size over formTime, overshooting
      wisps: { rate: 120, speed: [1, 2.5], spread: 1.5, size: [0.3, 0.55], grow: 1.8, life: [0.25, 0.45], alpha: 1, color: 0x000000, fade: 0x0d0a18 },
      white: { share: 0.2, color: 0xffffff, fade: 0xa8a0d0, alpha: 0.85 }, // a share of every lot of wisps is pure white mist
      tip: { rate: 220, speed: [0.3, 1.2], size: [0.15, 0.28], life: [0.12, 0.22] }, // white mist streaming off the shard's tip
      haze: { share: 0.5, size: 1.6, alpha: 0.13, color: 0x6a5fa0, fade: 0x1a1530 }, // faint light under a share of the black wisps, so they show on the dark floor
      motes: { rate: 30, speed: [0.5, 1.5], size: [0.08, 0.16], life: [0.25, 0.45], color: 0xd9d4ff },
      // Turning to mist: the body blows apart into a cloud of black, in a white flash, rays of
      // light and a ring of haze, mist blasted out all around and harder back the way it came,
      // with a jolt of the camera.
      burst: {
        flash: { size: 0.6, grow: 1.5, time: 0.1, alpha: 0.8 },
        ring: { from: 0.3, to: 1.3, time: 0.24, alpha: 0.55, color: 0x8a80c0 }, // band radius
        core: { count: 4, speed: [0.5, 1.5], size: [0.7, 0.9], grow: 2.6, life: [0.25, 0.35] }, // black only
        rays: { count: 16, speed: 12, lifetime: 0.22, size: 0.5, coneDeg: 180 },
        around: { count: 22, speed: [4, 9], spreadDeg: 180, size: [0.35, 0.6], life: [0.25, 0.45] },
        back: { count: 10, speed: [3, 6], spreadDeg: 50, size: [0.4, 0.7], life: [0.3, 0.5] },
        shake: { duration: 0.08, strength: 0.05, frequency: 30 },
      },
      // Re-forming: wisps are drawn in from `radius` away (arriving as they fade) while the shard
      // collapses over `collapse`, and the body swells from `from` of its size past full and
      // settles over `time`, in a small white flash.
      reform: {
        time: 0.3, from: 0.15, collapse: 0.07,
        wisps: { count: 24, radius: [0.8, 1.4], size: [0.35, 0.6], life: [0.15, 0.22] },
        flash: { size: 0.5, grow: 2.4, time: 0.22, alpha: 0.9 },
      },
      cut: {
        wisps: { count: 5, speed: [1.5, 3.5], spreadDeg: 35, size: [0.3, 0.5], life: [0.25, 0.4] }, // dragged on through the enemy
        sparks: { count: 10, speed: 9, lifetime: 0.25, size: 0.3, coneDeg: 15, color: 0xd9d4ff },
        impactTint: 0xd9d4ff,
      },
    },
  },
  {
    id: 'needle', displayName: 'Needle', tier: AspectTier.Gift, icon: 'needle_icon', activatable: false, stat: AspectStat.Uses,
    quote: 'Death by a thousand pricks.',
    description: 'Every third time you damage an enemy, a needle homes in on it.',
    // Counts any damage to enemies but its own. Every everyHits-th hit sends a needle out of the
    // player's back: from anywhere across the middle backShare of the half of them facing away
    // from their aim, spawnDistance from their centre, heading straight out from it. Flying at
    // `speed`, it turns toward that enemy at turnRate radians a second, quickening by turnRamp
    // every second it flies so it can't circle round it. It breaks on the first enemy it meets
    // (within hitRadius of its tip) or on a wall. If its enemy dies it never picks another,
    // flying on straight for orphanTime; it gives up after `lifetime`. comboTime without a
    // hit loses the count. The HUD fills its icon toward the next one.
    everyHits: 3, comboTime: 30, damage: 2, speed: 24, turnRate: 20, turnRamp: 20, backShare: 0.6, spawnDistance: 0.5, hitRadius: 0.1, orphanTime: 1, lifetime: 3,
    // The look (src/aspects/needle.js): a small near-white spike, white along one edge to its tip,
    // trailing a streak of bright white light `length` long back from its tip and shedding white motes. It
    // leaves in a flash, a ring and a puff of glints along its flight; it breaks on an enemy or a
    // wall (`hit`) in a brighter flash and a spray of sparks, with the usual hit impact shown at
    // `impact` of its size; giving out in the air (`fizzle`) is a smaller one. World units and
    // seconds, [min, max] picks at random.
    fx: {
      length: 0.42, width: 0.07, color: 0xeef1f8, tip: 0xffffff,
      streak: { length: 1.8, width: 0.34, anchor: 0.92, color: 0xffffff, alpha: 0.85 },
      motes: { rate: 90, size: [0.07, 0.14], life: [0.15, 0.3], spread: 0.6, color: 0xffffff, fade: 0xa8b0c0, alpha: 0.95 },
      spawn: {
        flash: { size: 0.7, grow: 1.6, time: 0.16, alpha: 0.8 },
        ring: { from: 0.2, to: 0.9, time: 0.18, alpha: 0.6 },
        glints: { count: 6, speed: 5, lifetime: 0.18, size: 0.2, coneDeg: 30, color: 0xffffff },
      },
      hit: {
        flash: { size: 0.9, grow: 1.8, time: 0.2, alpha: 0.9 },
        sparks: { count: 10, speed: 8, lifetime: 0.2, size: 0.24, coneDeg: 45, color: 0xffffff },
        impact: 0.6,
      },
      fizzle: {
        flash: { size: 0.5, grow: 1.4, time: 0.15, alpha: 0.6 },
        sparks: { count: 5, speed: 4, lifetime: 0.15, size: 0.18, coneDeg: 60, color: 0xf0f2f8 },
      },
    },
  },
  {
    id: 'momentum', displayName: 'Momentum', tier: AspectTier.Gift, icon: 'momentum_icon', activatable: false, stat: AspectStat.Uses,
    quote: 'Never let them see you stop.',
    description: 'Your next strike after a dash or blink is empowered.',
    // Charged the moment a dash starts or a blink lands (Flash, Anchor, Predator), until `window`
    // seconds after the dash ends or the blink; the next swing to
    // land on an enemy or a prop strikes everything it hits for `multiplier` times the damage
    // (src/aspects/momentum.js). A swing started while charged counts even if it lands later.
    multiplier: 2.5, window: 0.5,
    // The look: while charged the player sheds embers (`motes`, `rate` a second, `spread` from its
    // centre, drifting outward at `drift`); a charged hit lands in a flash, a ring, the hit impact
    // at `impact` times its size in `hot`, a spray of sparks, a `stream` of short red sparks
    // thrown the way the blade came down (coneDeg either side), and a shake.
    // A charged swing that lands on an enemy is drawn as an empowered chop (`strike`), the hitbox unchanged:
    // its shape and frames are CHOP's (src/render/sprites/combat.js), over alternate shoulders.
    // It shoots out to its point on the far edge of the hitbox over `draw`, slamming there in
    // a flash and chips kicked back off it (`colors`: from, to); holds whole for `hold`; then
    // is wiped away from its thick back toward the point over `follow`, as if carrying on
    // down into the floor.
    // World units and seconds, [min, max] at random.
    fx: {
      color: 0xff7a2e, hot: 0xffd9a8,
      motes: { rate: 45, size: [0.14, 0.26], life: [0.3, 0.5], spread: [0.3, 0.6], drift: [0.6, 1.4], alpha: 0.9 },
      strike: {
        draw: 0.03, hold: 0.02, follow: 0.11,
        land: {
          colors: [0xffffff, 0x8a9cff],
          flash: { size: 1.3, grow: 1.6, time: 0.16, alpha: 0.85 },
          chips: { count: 8, speed: 6, lifetime: 0.25, size: 0.24, coneDeg: 70 },
        },
      },
      hit: {
        flash: { size: 1.2, grow: 2, time: 0.22, alpha: 0.9 },
        ring: { from: 0.4, to: 3.2, time: 0.25, alpha: 0.7 },
        impact: 1.8,
        sparks: { count: 16, speed: 10, lifetime: 0.3, size: 0.35, coneDeg: 50 },
        stream: { count: 30, speed: 20, lifetime: 0.13, size: 0.13, coneDeg: 8, color: 0xff2a14 },
        // Piercing it (an enemy, not a prop): sparks out of its far side along the blow (`exit`, and
        // hot white ones straighter, `exitHot`) and back out of where it went in (`entry`).
        pierce: {
          exit: { count: 28, speed: 16, lifetime: 0.32, size: 0.32, coneDeg: 24, color: 0xff6a2a },
          exitHot: { count: 14, speed: 22, lifetime: 0.22, size: 0.22, coneDeg: 10, color: 0xffffff },
          entry: { count: 20, speed: 11, lifetime: 0.26, size: 0.3, coneDeg: 40, color: 0xffb070 },
        },
        shake: { duration: 0.14, strength: 0.12, frequency: 28 },
      },
    },
  },
  {
    id: 'afterimage', displayName: 'Afterimage', tier: AspectTier.Gift, icon: 'afterimage_icon', activatable: false, stat: AspectStat.Fooled,
    quote: 'They never saw you leave.',
    description: 'Dashing leaves an afterimage behind that draws the enemies away.',
    // Setting off on a dash leaves a copy of the player where they stood, for `lifetime`: every
    // enemy hunts it instead of the player meanwhile (src/aspects/afterimage.js). Their blows
    // still hurt the player if they happen to land. `cooldown` from when it's left; each kill
    // takes cooldownReductionPerKill off.
    lifetime: 5, cooldown: 10, cooldownReductionPerKill: 10,
    // The look: the copy is the player's body and tail exactly, wobbling and breathing on, its
    // tail settling in behind it. Meanwhile the real player is drawn see-through (`unseen`),
    // easing there over `time`. Left behind, a ring closes onto it in a faint flash and a few
    // glints; over its last `flicker.from` seconds it flickers, down to `flicker.alpha`, `rate`
    // times a second; then it swells by `grow` and fades over `time` in a flash, a ring racing
    // out, glints and pale mist. World units and seconds, [min, max] picks at random.
    fx: {
      color: 0xa8c4ff, hot: 0xffffff,
      unseen: { alpha: 0.35, time: 0.15 },
      appear: {
        ring: { from: 1.5, to: 0.5, time: 0.22, alpha: 0.6 }, // band radius
        flash: { size: 1.4, time: 0.2, alpha: 0.35 },
        glints: { count: 5, speed: [0.4, 1.2], size: [0.1, 0.18], life: [0.3, 0.5] },
      },
      flicker: { from: 0.5, rate: 12, alpha: 0.45 },
      vanish: {
        time: 0.25, grow: 1.3,
        flash: { size: 1, grow: 1.8, time: 0.25, alpha: 0.6 },
        ring: { from: 0.5, to: 1.4, time: 0.3, alpha: 0.5 }, // band radius
        glints: { count: 9, speed: [1, 2.6], size: [0.1, 0.2], life: [0.35, 0.6] },
        mist: { count: 7, speed: [0.4, 1.2], size: [0.4, 0.7], life: [0.35, 0.55], alpha: 0.25, grow: 1.8 },
      },
    },
  },
  {
    id: 'cornered', displayName: 'Last Dance', tier: AspectTier.Gift, icon: 'last_dance_icon', activatable: false, stat: AspectStat.BrinkTime,
    quote: 'Broken, but still beating.',
    description: 'The lower your health, the harder you hit.',
    // Every bit of damage the player deals, whatever deals it, grows with the health they've
    // lost, from 1x at full up to `multiplier` at `threshold` of their health and below
    // (src/aspects/cornered.js). Driven that low counts as a use. The HUD fills its icon
    // as health is lost, full at `threshold`.
    multiplier: 2.5, threshold: 0.5,
    // The look, only while it's at its height: the player burns with a dark red light, a wide
    // soft `halo`, a brighter `core` close round the body and a `rim` of light hugging its
    // edge, all swelling with a heartbeat (`beat` seconds apart, a second softer beat `second`
    // after the first) and flickering a little, and motes of light drift off it. Driven there,
    // the light flares up `flare` times its size and settles over `time`, in a flash, a ring
    // and a spray of sparks; healed out of it, it all eases away over `fadeOut`. Sizes scale
    // with the body. World units and seconds, [min, max] at random.
    fx: {
      color: 0xa8101c, hot: 0xff6a5e, deep: 0x2a0206,
      fadeOut: 0.3,
      light: {
        halo: { size: 4.2, alpha: 1 },
        core: { size: 2, alpha: 0.75 },
        rim: { radius: 0.46, alpha: 0.65 }, // band radius
        flicker: { rate: 7, amount: 0.08 },
      },
      beat: { every: 0.8, second: 0.2, decay: 10, swell: 0.15 },
      motes: { rate: 22, size: [0.1, 0.18], life: [0.5, 0.9], spread: 0.3, speed: [0.3, 0.9], alpha: 0.8 },
      enter: {
        flare: 1.8, time: 0.4,
        flash: { size: 1.4, grow: 1.8, time: 0.25, alpha: 0.7 },
        ring: { from: 0.4, to: 2.2, time: 0.3, alpha: 0.7 }, // band radius
        sparks: { count: 24, speed: 9, lifetime: 0.3, size: 0.3, coneDeg: 180 },
        shake: { duration: 0.12, strength: 0.08, frequency: 30 },
      },
    },
  },
  {
    id: 'astral', displayName: 'Astral Blades', tier: AspectTier.Prestige, icon: 'astral_icon', activatable: false, stat: AspectStat.Hits,
    quote: 'The stars remember who struck first.',
    description: 'Parrying conjures a blade of light that hunts down the attacker.',
    // Each parry draws a blade out of the player for every level of the parry streak (up to
    // the streak's cap), a moment apart: `stagger` seconds at a streak of 2, closing evenly to
    // the second figure at the cap. Each glides out to its own spot on an arc
    // `arcDeg` wide behind the player (from the enemy parried), `distance` out, easing to a
    // stop over settleTime while turning to point at it; launchDelay after it appeared it
    // flies at it (or, if it's dead, at whichever enemy is nearest the player) at `speed`,
    // turning toward it at up to turnRate radians a second, through walls. It breaks on the
    // first enemy it meets, cutting props on the way without stopping, and gives up after
    // `lifetime` in flight. With no enemy left to fly at, it keeps guard at its spot behind the
    // player (from the way they face), trailing after them and easing in by `follow` a
    // second, swaying up to `sway` radians round and `bob` of its distance out and in, and
    // pointing the way they face, until the next parry sets them all on the enemy parried,
    // `stagger` apart. Blades still out (or still to come) at the end of a floor carry over to
    // the next, keeping guard there from when the player appears.
    damage: 3, enemyKnockbackForce: 4, hitRadius: 0.15,
    stagger: [0.4, 0.1], arcDeg: 150, distance: [1.7, 2.2], settleTime: 1, launchDelay: 1,
    speed: 20, turnRate: 10, aimRate: 8, lifetime: 4,
    guard: { follow: 5, sway: 0.12, swaySpeed: 1.3, bob: 0.06, bobSpeed: 2.1, stagger: 0.08 },
    // The look (src/aspects/astral.js): a small sword-shaped silhouette of bright blue light,
    // `length` long, growing out of the player over growTime as it leaves them, trailing a thin line
    // of blue light `trail` seconds long, `width` at the head and tapering away. It bursts in a
    // small blue flash where it strikes. While the player is Exalted it all turns the dark
    // crimson of `exalted`. World units and seconds.
    fx: {
      length: 0.5, color: 0x5aa8ff, grow: 0.12, growTime: 0.25,
      trail: { time: 0.14, width: 0.13, alpha: 1, color: 0x62b4ff, core: 0xeaf6ff, coreWidth: 0.4 },
      halo: { length: 2.2, width: 1.2, color: 0x3d9bff, alpha: 0.85 }, // a soft glow under the blade, in units of its length
      launch: { size: 0.5, time: 0.16, alpha: 0.7 },
      hit: { sparks: { count: 10, speed: 8, lifetime: 0.22, size: 0.28, coneDeg: 25, color: 0x8fb8ff }, impactTint: 0x8fb8ff },
      exalted: { color: 0xff2a48, trail: 0xff3450, core: 0xffe4e8, halo: 0xff1438, haloAlpha: 1, hit: 0xff8090 },
    },
  },
  {
    id: 'thunder', displayName: 'Thunderclap', tier: AspectTier.Prestige, icon: 'thunder_icon', activatable: false, stat: AspectStat.Uses,
    quote: 'The sky keeps count.',
    description: 'Stringing hits on different enemies calls down thunder that leaps between foes.',
    // Counts any damage to enemies but its own. Hits on chainHits different enemies (hitting
    // one already in the chain again neither adds to it nor breaks it) call thunder out of the
    // last enemy hit, back along the chain through every enemy in it. Any enemy within `reach`
    // of the chain's lines is struck too, by a fork off the nearest point of it, and each fork
    // stretches the area further, nearest enemy first, until maxTargets enemies are struck or
    // no more are in reach. sameHits hits in a row on one enemy instead strike it alone for
    // soloDamage, the thunder crawling out around it for soloTime, its arcs hitting every other
    // enemy and prop they touch for arcDamage, once each. A chain's bolts hit every prop they
    // touch for `damage` (sprouts don't hit anything). Touching: within hitRadius of the bolt.
    // Either way the count starts over; there's no cooldown, but comboTime without a hit
    // loses it. The HUD fills its icon as it builds, by the chain so far or, once past
    // sameShownAfter hits in a row on one enemy, by those (whichever is further). twitchDelay
    // after it's all out it twitches once into a new shape, with a second clap of thunder, then
    // holds still for `hold` and fades over `fade`.
    chainHits: 3, sameHits: 5, sameShownAfter: 0, comboTime: 6, reach: 7, maxTargets: 10,
    damage: 4, soloDamage: 6, arcDamage: 2, hitRadius: 0.3, enemyKnockbackForce: 2,
    speed: 150, minJumpTime: 0.01, // how fast it runs along a line, and the least any one jump takes
    twitchDelay: 0.05, hold: 0.35, fade: 0.35, soloTime: 0.06, soloReach: 4.5, // how far out from the enemy alone its arcs crawl
    // The look (src/aspects/thunder.js): jagged bolts, white-hot down the middle in a
    // wide band of purple, under a soft purple glow, with thin forked sprouts off them, each
    // laid down once where things are as it sets off. Every line is cut into pieces no longer
    // than `step` and its midpoints knocked sideways by up to `rough` of each piece's length.
    // Alone, `burst` arcs leap out at once and more follow, `rate` a second, from the enemy or a
    // fork of an arc already out, up to soloReach away. World units and seconds, [min, max] at random.
    fx: {
      color: 0xa94dff, core: 0xffffff, glow: 0x7a2cff,
      width: 0.14, coreWidth: 0.05, glowWidth: [0.55, 0.28], glowAlpha: [0.1, 0.2],
      step: 0.28, rough: 0.42,
      // Sprouts: off a share of a bolt's points, `width` of the bolt's and thinning to `taper` of
      // that. A `share` of them are long, out to 5 units though mostly nearer the low end, with
      // short twigs off them `twig` as wide as a short sprout.
      sprouts: {
        chance: 0.2, length: [0.3, 1], spreadDeg: [25, 70], width: 0.45, taper: 0.4, step: 0.14, rough: 0.5,
        long: { share: 0.08, length: [1.5, 4], width: 0.6, twig: 0.8, step: 0.2, rough: 0.42 },
      },
      solo: { rate: 60, burst: 6, length: [1.2, 2.8], fork: 0.45, width: 0.75 },
      // Static crackling over every enemy in the count so far: `arcs` little jagged arcs hugging
      // its outline (one more for each hit in a row on the enemy hit last, up to maxArcs), from
      // `from` to `to` times its radius out, each `turnDeg` round it, laid anew every `every`.
      static: {
        arcs: 2, maxArcs: 6, from: [0.9, 1.15], to: [0.9, 1.3], turnDeg: [30, 75], step: 0.12, rough: 0.7,
        width: 0.05, glowWidth: 0.24, glowAlpha: 0.35, alpha: [0.6, 1], every: 0.06,
      },
      strike: { size: 2.6, time: 0.32, alpha: 0.95 }, // the flash where it comes out
      hit: {
        flash: { size: 1.3, time: 0.22, alpha: 0.8 },
        sparks: { count: 12, speed: 9, lifetime: 0.25, size: 0.3, coneDeg: 60, color: 0xc89bff },
        impactTint: 0xc89bff,
      },
      shake: { duration: 0.12, strength: 0.08, frequency: 30 },
    },
  },
  {
    id: 'phoenix', displayName: 'Phoenix', tier: AspectTier.Prestige, icon: 'phoenix_icon', activatable: false, stat: AspectStat.BurnTime,
    quote: 'Ash remembers the shape of wings.',
    description: 'Dashing unfurls wings of fire that set alight whatever they touch.',
    // Every dash bursts out as fire and unfurls a wing of it on each side of the player,
    // `length` long (from the player's centre to its furthest flame). They sweep open over
    // openTime and, from flapAt, flap forward over flapTime, turning flapDeg toward the dash
    // and bending up to bendDeg further toward their tips, so they curl around in front; the
    // moment they stop they flap back over foldTime, past where they opened by foldDeg and up
    // to foldBendDeg more toward their tips, so they sweep back behind, folding at the player's
    // back and sides as they shrink to foldScale of their size; from fadeAt, once folded, they go
    // out over fadeTime. Each stroke speeds up over the first [0] of it and brakes to a stop over
    // the last [1] of it (flapEase, foldEase). Every
    // enemy and prop the wings or the dashing
    // player (within bodyReach of its body) touch catches fire, up to burnUntil of the way
    // through the fade: catching fire is a hit for catchDamage, and then it burns for burnTime,
    // taking `burn` damage more in all, a little every step. Catching again hits again and starts
    // the burn over; the burn itself isn't a hit: no flinch, flash or knockback, so it
    // interrupts nothing, and nothing that counts hits counts it.
    length: 3.4, catchDamage: 1, burn: 12, burnTime: 3, bodyReach: 0.2,
    openTime: 0.07, flapAt: 0.03, flapTime: 0.18, flapEase: [0.3, 0.15], flapDeg: 35, bendDeg: 80,
    foldTime: 0.17, foldEase: [0.15, 0.3], foldDeg: 30, foldBendDeg: 40, foldScale: 0.7, fadeAt: 0.36, fadeTime: 0.12, burnUntil: 0.5,
    // The look (src/aspects/phoenix.js): nothing but fire in the shape of wings. Each is a
    // blazing arm under a soft glow, trailing tongues of flame (an orange `outer` one with a
    // hot `core` inside), rippling by up to `wave` of their length and flickering by `flicker`,
    // all wreathed in flames licking off them that ride along with the player, and more left
    // behind with embers. While the wings are out the player burns too. The dash bursts out
    // in fire, and the wings burst into a flurry of it as they burn away. What burns
    // flickers with flames, embers and a haze, dying down over its last `ebb`. World units and
    // seconds, [min, max] picks at random; rates are per second, per wing for the wings.
    fx: {
      tongue: {
        outer: { color: 0xff5a0c, width: 1.35, alpha: 0.85 }, core: { color: 0xffd270, width: 0.55, alpha: 0.9 },
        wave: 0.16, waveSpeed: 26, flicker: 0.25,
      },
      arm: { color: 0xfff0b8, alpha: 0.9, width: [0.5, 0.16], glow: 0xff6a10, glowAlpha: 0.7, glowWidth: 3 },
      under: { color: 0xff4a08, alpha: 0.8, size: 2.8 }, // a glow under each wing
      flames: { rate: 950, color: 0xffb440, fade: 0xc8280a, size: [0.7, 1.3], life: [0.12, 0.24], speed: [0.5, 1.6], alpha: 0.9 },
      trail: { rate: 110, color: 0xffb040, fade: 0x701004, size: [0.4, 0.7], life: [0.2, 0.35], speed: [0.3, 1.2], alpha: 0.55 },
      embers: { rate: 70, color: 0xffe080, fade: 0xff3000, size: [0.07, 0.14], life: [0.4, 0.8], speed: [1.5, 4] },
      body: { rate: 240, radius: 0.45, color: 0xffd060, fade: 0xc02008, size: [0.5, 0.85], life: [0.15, 0.3], speed: [1, 2.5], alpha: 0.9 },
      launch: {
        flames: { count: 26, speed: [3, 8], spreadDeg: 55, size: [0.5, 0.9], life: [0.18, 0.32] }, // out the back, in `flames` colours
        sparks: { count: 16, speed: 10, lifetime: 0.3, size: 0.32, coneDeg: 40, color: 0xffa030 },
        flash: { size: 1.4, time: 0.16, alpha: 0.7, color: 0xff7a18 },
      },
      dissolve: { flames: 25, embers: 30 }, // per wing, as they start going out
      catch: {
        flash: { size: 1.2, time: 0.2, alpha: 0.75, color: 0xff7a18 },
        sparks: { count: 10, speed: 7, lifetime: 0.3, size: 0.3, coneDeg: 50, color: 0xffb040 },
      },
      burning: {
        ebb: 1,
        flames: { rate: 90, color: 0xffd060, fade: 0xa01a04, size: [0.6, 1], life: [0.3, 0.5], speed: [1.2, 2.4], alpha: 1 },
        haze: { rate: 12, color: 0xff6a14, fade: 0x400400, size: [1.8, 2.4], life: [0.4, 0.7], alpha: 0.4 }, // sizes in units of its radius
        embers: { rate: 9, color: 0xffd070, fade: 0xff2a00, size: [0.06, 0.12], life: [0.5, 0.9], speed: [1, 2.4] },
      },
    },
  },
  {
    id: 'gravebloom', displayName: 'Gravebloom', tier: AspectTier.Prestige, icon: 'gravebloom_icon', activatable: false, stat: AspectStat.Bursts,
    quote: 'Every grave a garden.',
    description: 'The pain of foes bloom lotus flowers that burst when shaken.',
    // Every enemy killed (its own bursts' kills too) leaves a lotus where it fell
    // (src/aspects/gravebloom.js); armTime after, it can be struck by anything of the player's
    // that deals damage, like a prop. Struck, it bursts in a wave out along the blow (along the
    // swing, for the player's own; else away from where the blow came from): a `cone`
    // `halfDeg` either side, its front racing out from `from` to `range` over `time` (easing
    // out), striking every enemy and prop it passes over, not through walls, once. Set off any
    // other way, it bursts all round instead, in a `ring`: struck by another's burst, `delay`
    // after an enemy is killed within `nearby` of it while it's ready, or grown from a burst's
    // kill, which sets itself off once it's bloomed (doom.at after it appears, bursting
    // doom.delay later, swelling meanwhile). And every pain.hits-th hit on any enemy (any
    // damage but its bursts', the count kept however long between) grows a lotus somewhere up
    // to pain.reach out from the edge of the one hit, clear of walls. There's
    // no limit to how many there are; each wilts after `lifetime`, over wiltTime. radius: how far
    // out from its centre it can be struck (a little past its petals).
    doom: { at: 0.75, delay: 0.12 },
    pain: { hits: 5, reach: 2 },
    // Caught in another's burst, a lotus bursts all round chainDelay later.
    lifetime: 20, wiltTime: 0.8, armTime: 0.4, radius: 0.3, nearby: 2.5, delay: 0.12, chainDelay: 0.2,
    cone: { damage: 5, enemyKnockbackForce: 8, halfDeg: 50, from: 0.4, range: 5.5, time: 0.4 },
    ring: { damage: 5, enemyKnockbackForce: 6, from: 0.3, range: 4.2, time: 0.4 },
    // The look: a small pale lotus (about half the player's size), pink at its petal tips and
    // white within round a pale green seed pod, see-through, breathing and swaying a little
    // under a soft pink glow and shedding motes (pink, white and a little green). It blooms out of
    // nothing (`open`): a closed bud swells up over `emerge`, its petals `closed` (length,
    // width) of their full size; each ring's petals start opening at its `starts` (plus up to
    // `jitter`, each), taking `time` to fall open, turning `twist` radians as they go; the
    // seed pod shows from core[0] over core[1]. The glow comes up over growTime. It glints once
    // when it's ready. Set off, it swells by `swell` and brightens until it goes. Its burst: a flash, the flower's petals popping out in light, a
    // wave of pink light with a white edge and a faint green haze trailing it, petals and glints
    // flung along it (`spreadDeg` either side of it, or all round) and a spray of sparks. Wilting,
    // it sheds its petals and fades. World units and seconds, [min, max] at random.
    fx: {
      pink: 0xff7eb6, white: 0xfff2f8, green: 0x9fe0b4, deep: 0xc0306e,
      size: 0.48, alpha: 0.75, growTime: 1, swell: 1.35,
      // As it blooms, `count` misty lines (`lime` of them lime, the rest pink) wander in to it from
      // `radius` out, each setting off `delay` after it appears and taking `time` to run in, its
      // trail `trail` of its length long; `layers`: haze, band and thread (half-width, alpha,
      // colour), over `points` points each. src/aspects/gravebloom.js (gather) for `wander`.
      gather: {
        count: 7, lime: 2, radius: [1, 2], delay: [0, 0.3], time: 0.75, trail: 0.55, points: 16,
        wander: { amp: [2, 5], freq: [1.5, 4], free: 35, pull: 8 },
        layers: [{ width: 0.07, alpha: 0.3 }, { width: 0.025, alpha: 0.45 }, { width: 0.008, alpha: 0.75 }],
        colors: { pink: [0xff6aa8, 0xff9cc8, 0xffe0ee], lime: [0x9fe060, 0xc4f580, 0xeaffc8] },
      },
      open: { emerge: 0.35, starts: [0.1, 0.24, 0.4, 0.55], jitter: 0.08, time: 0.6, closed: [0.25, 0.45], twist: 0.35, core: [0.6, 0.35] },
      glow: { size: 1.1, alpha: [0.22, 0.34], pulse: 0.5, color: 0xff6aa8 },
      breathe: { rate: 2.2, amount: 0.03, sway: 0.05 },
      motes: { rate: 2, size: [0.06, 0.12], life: [0.9, 1.6], spread: 0.22, rise: [0.3, 0.7], alpha: 0.75, greenShare: 0.25 },
      sprout: {
        flash: { size: 0.6, grow: 1.6, time: 0.3, alpha: 0.4 },
        motes: { count: 6, speed: [0.4, 1.2], size: [0.08, 0.16], life: [0.5, 0.9] }, // green, rising out of the ground
      },
      ready: { ring: { from: 0.15, to: 0.5, time: 0.35, alpha: 0.5 }, glints: { count: 4, speed: [0.3, 0.9], size: [0.1, 0.18], life: [0.3, 0.5] } },
      burst: {
        flash: { size: 1.6, grow: 1.8, time: 0.28, alpha: 0.85 },
        // All round: a bigger, brighter flash, a disc of pink haze swelling out to the ring's
        // range under its rings, and a harder shake.
        round: { flash: { size: 2.6, grow: 2, time: 0.35, alpha: 1 }, disc: { alpha: 0.4, time: 1.2 }, shake: { duration: 0.16, strength: 0.12, frequency: 30 } },
        pop: { grow: 1.9, time: 0.3, alpha: 0.9 },
        wave: { alpha: 0.9, fade: 0.6, edge: 0.65, green: 0.3, lag: 0.05 }, // the white edge and the green haze behind
        rings: [
          { from: 0.1, to: 1, time: 1, alpha: 1, fade: 0.4, mist: true }, // band radius in units of the ring's range, time in units of its
          { from: 0.08, to: 1, time: 1, alpha: 1, fade: 0.5 },
          { from: 0.05, to: 0.82, time: 1.2, alpha: 0.6, delay: 0.05, mist: true },
          { from: 0.1, to: 0.7, time: 1.4, alpha: 0.35, delay: 0.08, mist: true, green: true },
        ],
        petals: { count: 26, ringCount: 40, speed: [4, 11], spreadDeg: 50, size: [0.35, 0.55], life: [0.55, 1], alpha: 0.9, sway: 6 },
        glints: { count: 10, ringCount: 22, speed: [2, 6], size: [0.12, 0.24], life: [0.35, 0.65] },
        sparks: { count: 14, ringCount: 30, speed: 9, lifetime: 0.3, size: 0.3 },
        shake: { duration: 0.1, strength: 0.07, frequency: 30 },
      },
      hit: { sparks: { count: 8, speed: 7, lifetime: 0.25, size: 0.26, coneDeg: 40, color: 0xffb3d4 }, impactTint: 0xffc2dc },
      wilt: { petals: 5 },
    },
  },
  {
    id: 'warding', displayName: 'Warding Amulet', tier: AspectTier.Prestige, icon: 'warding_icon', activatable: false, stat: AspectStat.Uses,
    quote: 'Strike true, and be spared.',
    description: 'Keep hurting enemies up close to gain protection.',
    // Every everyHits times the player damages an enemy within `reach` of their centre (any
    // damage: swings, parries, aspects; each enemy struck counts once, by one of the Shotgun's
    // shots too, however many of its pellets strike it) gives them a ward, the
    // one props drop (BUFFS.ward), stacking with any held, unless they already hold maxWards or
    // more (src/aspects/warding.js). comboTime without one loses the count. The HUD fills its
    // icon toward the next one.
    everyHits: 6, reach: 2, comboTime: 5, maxWards: 3,
  },
  {
    id: 'bloodthirst', displayName: 'Bloodthirst', tier: AspectTier.Prestige, icon: 'bloodthirst_icon', activatable: false, stat: AspectStat.Healed,
    quote: 'Every wound a mouthful.',
    description: 'Draw life from every wound you deal.',
    // Every hit on an enemy (any damage dealt but a burn's) heals the player a share of its
    // damage (src/aspects/bloodthirst.js), once the mist it draws out reaches them: steal.share,
    // or steal.exalted while Exalted (which deals 10x), for an enemy within steal.near of their
    // centre, falling off evenly to farShare of that at steal.far and beyond. No cap.
    steal: { share: 0.05, exalted: 0.01, near: 2, far: 10, farShare: 0.2 },
    // The look: faint red mist. Each hit draws `count` lines of it out of the enemy (no more
    // than `max` about at once), each setting off `delay` after the hit and taking `time`
    // to run in to the player, its trail `trail` of its length long, rushing in faster as it
    // goes (`rush`, the power of its ease); the player is healed as the first one's head
    // reaches them. Each leaves the enemy turned up to `spreadDeg` (plus `jitterDeg`) off
    // the straight line, wavering (`amp`, `freq`: two random turns laid over each other,
    // dying away as it nears) and steered toward the player by `pull`, ever harder toward the
    // end (`tighten`), so it curls in. `layers`: haze, band and thread (half-width, alpha,
    // colour), over `points` points each. A puff of red mist and motes where it's drawn out,
    // and a faint red bloom on the player as each line sinks in. World units and seconds,
    // [min, max] at random.
    fx: {
      red: 0xe0162a, deep: 0x5a0008, bright: 0xff6a6a,
      lines: {
        count: [2, 3], max: 36, delay: [0, 0.12], time: 0.55, trail: 0.6, rush: 1.6, points: 16,
        wander: { spreadDeg: 70, jitterDeg: 20, amp: [2, 5], freq: [1.5, 4], pull: 3, tighten: 8 },
        layers: [
          { width: 0.14, alpha: 0.32, color: 0xa0081a },
          { width: 0.045, alpha: 0.5, color: 0xe0162a },
          { width: 0.012, alpha: 0.8, color: 0xff8a8a },
        ],
      },
      puff: { size: 0.7, grow: 1.6, time: 0.3, alpha: 0.3 },
      motes: { count: 4, speed: [0.3, 1], size: [0.06, 0.12], life: [0.4, 0.8], alpha: 0.7 },
      absorb: { size: 0.9, grow: 1.4, time: 0.25, alpha: 0.22 },
    },
  },
  {
    id: 'antlers', displayName: 'Antlers', tier: AspectTier.Prestige, icon: 'antlers_icon', activatable: false, stat: AspectStat.Hits,
    quote: 'A crown is grown, not given.',
    description: 'Gore whatever your antlers touch. Charge in to strike harder.',
    // Antlers on the player's brow (src/aspects/antlers.js), facing where they aim. An enemy
    // they touch takes touchDamage (once every touchCooldown seconds, each); one the player
    // dashes into them takes ramDamage instead (once a dash, each), as does a prop. Both are
    // scaled by `scale`: `start`, plus a step for every `every` kills of the run (by
    // anything), up to maxKills, the first `step` and each after `grow` more than the last.
    // The antlers grow with every kill until halfway there, then whiten instead, from the
    // base out, over the other half.
    touchDamage: 0.5, ramDamage: 2, touchCooldown: 0.5,
    touchKnockback: 6, ramKnockback: 22,
    scale: { start: 0.1, step: 0.2, grow: 0.02, every: 20, maxKills: 500 },
    // The antler (the right one; the left mirrors it), +x forward, world units (src/render/
    // antlerShape.js, which the icon draws full grown too): its beam leaves `base`, inside the
    // body, `length` long when full grown, and grows out to it by beamBy of the way to full growth
    // from `nub` of it (two little nubs to begin with), its heading along it running smoothly
    // through `curve` ([how far along, degrees off forward]); young, it curls ahead instead, from
    // nubCurve[0] degrees at its root to nubCurve[1] at its tip, giving way to that sweep over the
    // first nubFor of its growth, and while it's still growing its tip curls ahead (to curl.to
    // degrees over its last curl.length). `width`: its half-width at the
    // base, nub to full grown. Every branch thins to `taper` of its base width toward its tip,
    // coming to a sharp point over the last tipLength (thinning as its distance from the tip to
    // the power `point`), with a point every `spacing` or so along it. A branch (`tines`, on the
    // beam or on another branch) forks off at `at` of its parent's length, `width` of the
    // parent's width there, `angle` degrees off the parent's heading there (out and back
    // positive, ahead and in negative), bending by `bend` over its `length` and swaying `sway`
    // degrees one way then the other along it (its own, or the shape's toward the side it left
    // on); it grows out once its parent reaches it, over tineTime of the way to full
    // growth (forkTime times that for each fork deeper). Hit, each part strikes `reach` beyond
    // its half-width.
    shape: {
      base: [0.1, 0.15], length: 2.15, nub: 0.15, nubCurve: [55, -25], nubFor: 0.35, curl: { length: 0.4, to: -20 }, beamBy: 0.72, points: 60,
      curve: [[0, 34], [0.1, 30], [0.3, 126], [0.42, 120], [0.56, 10], [0.8, -6], [1, -10]], // ahead, out and back to the side, ahead again
      width: [0.05, 0.085], taper: 0.6, tipLength: 0.2, point: 0.9, sway: 14, spacing: 0.04, tineTime: 0.22, forkTime: 0.6, reach: 0.04,
      tines: [
        { at: 0.12, angle: -32, bend: -4, length: 0.56, width: 0.92, tines: [ // brow
          { at: 0.4, angle: 58, bend: -14, length: 0.27, width: 0.85 },
        ] },
        { at: 0.33, angle: 78, bend: -20, length: 0.46, width: 0.9, tines: [ // out behind
          { at: 0.42, angle: -62, bend: 6, length: 0.23, width: 0.82 },
        ] },
        { at: 0.48, angle: -108, bend: 8, length: 0.64, width: 0.92, tines: [ // straight ahead off the bend
          { at: 0.45, angle: -52, bend: 10, length: 0.27, width: 0.85 },
        ] },
        { at: 0.63, angle: 58, bend: -30, length: 0.46, width: 0.9, tines: [ // out behind
          { at: 0.42, angle: -62, bend: 6, length: 0.22, width: 0.8 },
        ] },
        { at: 0.77, angle: -96, bend: 10, length: 0.48, width: 0.9, tines: [ // the crown, fanning out
          { at: 0.32, angle: -50, bend: 8, length: 0.27, width: 0.8 },
        ] },
        { at: 0.92, angle: 78, bend: -14, length: 0.32, width: 0.86 },
      ],
    },
    // The look: bone (`color`), all one shade, in an `outline` (`outer` outside its edge and
    // `inner` within, but never more than `keep` of its half-width, carried on `point` times
    // `outer` past each tip; `color`, cooling to `white` as the bone whitens). They come out of
    // the body black (`root`), coming into colour from `from` to `to` out from its centre,
    // inside its outline. Whitening, the white spreads out from the base
    // along each part, `band` of the way out between the two, and glows: soft light along it
    // (`glow`, each puff `size` times the width across, breathing at `pulse` Hz) and glints
    // drifting off the white (`glints`, `rate` a second when all white). It eases into each
    // new size over `ease` seconds. A touch throws off a few bone-coloured sparks, a ram
    // more and a hit flash, with a little shake. While the player is Exalted it all turns to
    // `exalted`'s colours, the bone crimson and the white purple.
    fx: {
      color: 0xc8955a, white: 0xffffff, outline: { outer: 0.012, inner: 0.026, keep: 0.5, point: 2.5, color: 0x3a2210, white: 0xb4bcd4 },
      exalted: { color: 0xc42430, white: 0xc98cff, outline: { color: 0x3c0408, white: 0x6e3cb4 } },
      root: { from: 0.11, to: 0.29, color: 0x000000 }, band: 0.22, ease: 0.35,
      glow: { size: 7, spacing: 0.05, alpha: 0.13, pulse: 0.4, breathe: 0.25 },
      glints: { rate: 3, size: [0.08, 0.15], life: [0.5, 0.9], speed: [0.1, 0.4], alpha: 0.85 },
      touch: { sparks: { count: 5, speed: 5, lifetime: 0.2, size: 0.22, coneDeg: 50 } },
      ram: {
        sparks: { count: 12, speed: 9, lifetime: 0.3, size: 0.32, coneDeg: 40 },
        shake: { duration: 0.1, strength: 0.08, frequency: 30 },
      },
    },
  },
  {
    id: 'oracle', displayName: 'Oracle Discs', tier: AspectTier.Prestige, icon: 'oracle_icon', activatable: false, stat: AspectStat.Hits,
    quote: 'Every path already walked.',
    description: 'Parrying launches a disc that ricochets between enemies.',
    // Every parry throws a disc out of the player (src/aspects/oracle.js) at the enemy nearest
    // them within `reach` (none there, it's thrown off in a random direction to roam, below),
    // flying at `speed` and turning instantly, through walls, always straight for its target's
    // centre, passing over anything else. Reaching it,
    // it strikes it and ricochets on to the live enemy nearest it that it hasn't struck yet,
    // within `reach`. It has `targets` strikes in all, plus perStreak for every level of the
    // parry streak past the first. If its target dies on the way it picks the next the same way.
    // Having struck every enemy in reach with strikes to spare, it forgets them and starts over
    // (on the nearest but the one it's just struck).
    // With no enemy it hasn't struck in reach:
    // - only one enemy in the fight (in reach of the player): it's knocked off that one in a random direction, flies on
    //   (bouncing off walls) for arc.out, then swings back round, either way, at arc.turnRate
    //   radians a second until it faces it, and curves in to strike it again, over and over;
    // - else it flies off the way it was heading, bouncing off walls, for `roam` seconds, striking
    //   every enemy it passes through (once each time through, struck before or not), and
    //   setting off after any enemy it hasn't struck that comes in reach, or arcing in at the
    //   only enemy left in the fight.
    // Out of strikes, it roams like that one last time, for `roam` seconds (nothing calls it
    // back); roamed out, it flies on and fades out. It gives up after `lifetime` going for a
    // target without reaching it.
    damage: 1, enemyKnockbackForce: 4, targets: 5, perStreak: 1, speed: 21, reach: 13, lifetime: 3, roam: 5,
    arc: { out: 0.1, turnRate: 20 },
    // The look: a disc almost the player's size, a thin ring of white metal (its hole 70% of its
    // radius) with teal round the outside of half of it, spinning so fast it blurs into one pale
    // teal and glows: a ring of teal light under it (`glow`, `size` times the disc's) and white
    // over it (`core`), breathing with the spin. It comes out of the player growing from `grow`
    // of its size over growTime in a teal flash; each strike is a flash, the hit impact in teal
    // and a spray of sparks; each bounce off a wall, a few sparks; done, it flies on, slowing,
    // for `fade` while it shrinks and dims. While the player is Exalted it all turns crimson
    // (`exalted`). World units and seconds.
    fx: {
      size: 0.7, spin: 30, grow: 0.4, growTime: 0.08, fade: 0.2,
      color: 0x2fe0cc, hot: 0xe8fffb,
      glow: { size: 1.9, alpha: 0.4, pulse: 0.15 },
      core: { alpha: 0.175 },
      launch: { size: 1.2, grow: 1.6, time: 0.18, alpha: 0.8 },
      hit: {
        flash: { size: 1.1, grow: 1.6, time: 0.16, alpha: 0.85 },
        sparks: { count: 10, speed: 9, lifetime: 0.22, size: 0.28, coneDeg: 50, color: 0x9ff7ec },
        impact: 0.8, impactTint: 0x9ff7ec,
      },
      bounce: { sparks: { count: 6, speed: 6, lifetime: 0.2, size: 0.22, coneDeg: 60, color: 0x9ff7ec } },
      exalted: { color: 0xe8142e, hot: 0xffe4e8, sparks: 0xff8090 }, // the teal turned crimson while the player is Exalted
    },
  },
  {
    id: 'moonsilk', displayName: 'Moonsilk', tier: AspectTier.Prestige, icon: 'moonsilk_icon', activatable: true, stat: AspectStat.StunTime,
    quote: 'All threads lead home.',
    description: 'Fling a web of moonsilk that drags in whatever it catches.',
    // The slot key flings strands of silk (src/aspects/moonsilk.js) fanning out along the aim, one
    // homing on everything in a cone web.angleDeg wide and web.reach long that the player could
    // see (enemies and props), and more between them so the cone is always strung across
    // (web.strands at least, within web.max). Each is a loose rope paid out behind its head as it
    // flies (strand.speed, slowing to strand.slow of it by its reach, weaving `weave` radians
    // either way), draping over walls and round bodies. Its head touching an enemy or prop winds
    // round it (once a cast each), striking it for web.damage (none as it stands) and stunning an
    // enemy for web.stun seconds; a wall stops it. A Weaver's thread is flown on through (cut, if
    // it does damage).
    // Whatever's caught is hauled in toward the player by a steady web.force (so the heavier it
    // is, the slower it comes), at web.maxSpeed at most, up to web.pull, stopping web.gap short
    // of them.
    // A strand that misses, or lets go, is drawn back in (strand.retract), whipping (strand.whip);
    // then `cooldown`. Any kill, its own included, ends the cooldown.
    // Pressed within reel.window of a parry instead, it twirls a lasso round the player
    // (reel.twirlTime), throws it at the enemy parried, however far (at reel.shootSpeed, through
    // walls, bowing out `bow` of the way), drops it over it and cinches it (reel.cinchTime),
    // stunning it for reel.stun seconds, and reels it in by reel.force (at reel.maxSpeed at most),
    // up to reel.pull, to reel.gap from the player, striking it for reel.damage reel.strikeDelay
    // seconds into the pull.
    // A reel costs nothing and can be thrown on cooldown. Either haul stops against a wall and
    // gives up after maxTime. A Moray in its wall and anything rooted (a spawner) are stunned or
    // caught but stay put. The run summary counts the seconds of stun it dealt.
    cooldown: 6,
    web: { angleDeg: 70, reach: 5.5, strands: 7, max: 14, damage: 0, stun: 3, pull: 10, gap: 0.9, force: 220, maxSpeed: 24, maxTime: 1.1, delay: 0.05 },
    strand: { speed: 42, slow: 0.55, turn: 16, weave: 0.35, points: 16, retract: 30, hold: 0.12, head: 0.12, whip: 0.035 },
    reel: {
      window: 0.7, damage: 5, strikeDelay: 0.2, stun: 3.5, pull: 10, gap: 0.12, force: 300, maxSpeed: 32, maxTime: 1.3,
      twirlTime: 0.13, twirlRadius: 0.65, shootSpeed: 70, bow: 0.18, cinchTime: 0.08, loop: 0.6, points: 20,
    },
    // The look: moonsilk is plain white, a fine `width` thread in a faint white haze (`haze`
    // wide, hazeAlpha strong); the lasso's rope a little thicker (reel.width). A strand that
    // catches something winds `wrap.loops` loops round it over wrap.time, each tilted its own way
    // so they cross; let go, they loosen (`loose`) and slip off as the strand is drawn back in.
    // Side by side, the strands are spun together into a web: threads cross from each to the next
    // at web.rings along them (each a little off, by up to web.jitter), sagging `sag` of their span
    // toward the hand, once both have paid out that far; one stretched past web.span snaps.
    // The lasso's loop wobbles as it spins (`wobble`) and is seen tipped (`tip`) as it twirls and
    // flies, a knot where the rope meets it; hauling, a few `glints` run down the rope to the
    // player. Catches are a white flash, glints and sparks. Sizes are world units.
    fx: {
      width: 0.03, haze: 0.11, hazeAlpha: 0.12, alpha: 0.95,
      wrap: { loops: 3, time: 0.14, pad: 0.06 },
      web: { rings: [0.7, 1.3, 2, 2.75, 3.55, 4.4], jitter: 0.12, sag: 0.18, span: 2.6, width: 0.7, alpha: 0.85 },
      loose: 0.25,
      catch: { sparks: { count: 7, speed: 6, lifetime: 0.22, size: 0.22, coneDeg: 70, color: 0xffffff } },
      reel: {
        width: 0.045, haze: 0.2, hazeAlpha: 0.16, alpha: 0.95, wobble: 0.08, tip: 0.72, knot: 0.07,
        glints: { spacing: 1.3, speed: 9, size: 0.18 },
        hook: {
          flash: { size: 1.4, grow: 1.8, time: 0.28, alpha: 0.8 },
          star: { size: 1.2, time: 0.3 },
          glints: { count: 9, speed: [1.5, 4], size: [0.12, 0.22], life: [0.4, 0.8] },
          sparks: { count: 10, speed: 8, lifetime: 0.28, size: 0.26, coneDeg: 80, color: 0xffffff },
        },
        land: { glints: { count: 6, speed: [1, 3], size: [0.1, 0.2], life: [0.3, 0.6] } },
      },
    },
  },
  {
    id: 'zephyr', displayName: 'Zephyr', tier: AspectTier.Prestige, icon: 'zephyr_icon', activatable: false, stat: null,
    quote: 'The wind never stops to breathe.',
    description: 'Your blade turns to wind. Hold to keep cutting.',
    // It changes the player's swings (AspectController.attack, over PLAYER.attack): they come
    // `cooldown` apart, hit or miss, each over by the next (attackDuration), and holding the
    // attack key keeps them coming (`hold`). Each deals attackDamage (half the usual), knocks
    // enemies back far less (enemyKnockbackForce) and the player barely recoils
    // (playerKnockbackForce), so they stay in reach; a hit holds the world still `hitstop` as long
    // as usual (a kill killHitstop) and shakes the camera `shake` as hard, so the flurry
    // doesn't stutter. Its swings are its own (`ownLook`, src/aspects/zephyr.js) and sound
    // softer (`sound`). The hitbox is the usual one.
    attack: {
      cooldown: 0.135, cooldownAfterHit: 0.135, attackDuration: 0.08, attackDamage: 0.5, // 7 steps apart: ~7.1 a second
      enemyKnockbackForce: 3, playerKnockbackForce: 0.25,
      hitstop: 0.2, killHitstop: 0.6, shake: 0.35,
      hold: true, ownLook: true, sound: 'zephyrSwing',
    },
    // The look: each swing is a round crescent in the usual swings' white over periwinkle,
    // sweeping about the player (ZEPHYR_ARC, src/render/sprites/aspects/zephyr.js) over `time`,
    // drawn `alpha` see-through, every other one the other way, centred on the aim so it reaches
    // as far round either side, and scaled up to `scale` either way at random. Its
    // head sheds `motes` as it sweeps, blown on round the arc. Sizes in world units, [min, max]
    // picks at random.
    fx: {
      time: 0.14, alpha: 0.68, scale: 0.06,
      motes: { rate: 90, size: [0.07, 0.14], life: [0.14, 0.26], speed: [1.5, 3.5], alpha: 0.6, color: 0xffffff, fade: 0x8a9cff },
    },
  },
  {
    id: 'blackrose', displayName: 'Black Rose', tier: AspectTier.Mythic, icon: 'blackrose_icon', activatable: false, stat: null,
    // Two events at the cursor (src/aspects/blackrose.js), each `time` long and striking at
    // `strikeAt` everything (enemies and props) touching the circle of `radius` round it:
    // - a swing landing (once a swing, on an enemy: props don't count) sets off a pulse: black energy
    //   bursting out, striking for pulse.damage and driving whatever it strikes out to
    //   pulse.to from the centre (at least pulse.min) over pulse.moveTime;
    // - a parry sets off an implosion: black energy caving in, striking for implode.damage
    //   and dragging whatever it strikes `fill` of the way into the centre over its moveTime.
    // How far a body is moved is scaled by its knockback resistance, and for anything heavier
    // than `heavy` by heavy / its mass (so guardians barely budge, and the spawner not at all).
    // Only one of each shows at a time: while a pulse (or an implosion) is still showing, for
    // `time`, another of the same kind is not set off (but for what replaces the sword: every one
    // of the Shotgun's shots that lands sets off its own, over the last). `time` is under the 0.35s between swings
    // that land, so every one of those pulses; Zephyr's flurry about every 0.3s. World units
    // and seconds.
    radius: 3, time: 0.3, strikeAt: 0.15, heavy: 6,
    // It takes the player over (AspectController.identity): their swings and parry go black,
    // a faint white `glow` under them (blurred `blur` screen pixels) so they show on black
    // floors, fading as Exalted turns them red; every red of Exalted deepens `exaltedDarken` of
    // the way to black; and the wings they spread entering it are black, the glow and fire
    // round them turned to black smoke.
    identity: {
      swing: 0x000000,
      glow: { color: 0xffffff, alpha: 0.22, blur: 5 },
      exaltedDarken: 0.5,
      wings: { feather: 0x050407, echo: 0x000000, strand: 0x09080b, smoke: 0x060508, smokeFade: 0x000000, shed: 0x050407 },
    },
    pulse: { damage: 10, to: 4.6, min: 1.2, moveTime: 0.2 },
    implode: { damage: 15, fill: 0.92, moveTime: 0.12 },
    // The look: the world itself tears where it happens (src/render/distortion.js: gone black,
    // tear.opacity at its ragged edge and within, and space stretched out in random bands and
    // wedges, `stretch` how hard, and warped), under black mist: for a pulse, a ring of it
    // bursting out to the edge by the strike and blowing on past it as it thins; for an
    // implosion, a ring of it rushing in from past the edge to the centre by the strike,
    // collapsing into a black knot that bursts and is gone. Black streaks are flung out (or
    // sucked in) with it. `ink`: the black. Sizes in world units, [min, max] picks at random.
    fx: {
      ink: 0x000000,
      tear: { strength: 1, stretch: 1, opacity: [0.75, 0.4] },
      mist: { count: 22, size: [1.1, 1.8], alpha: 0.85 },
      core: { size: 2.2, alpha: 0.4 },
      streaks: { count: 16, size: [0.5, 0.9], alpha: 0.9 },
      ring: { width: 0.5, alpha: 0.9 },
      shake: { duration: 0.12, strength: 0.09, frequency: 28 },
    },
  },
  {
    id: 'nebula', displayName: 'Nebula', tier: AspectTier.Mythic, icon: 'nebula_icon', activatable: true, stat: AspectStat.Hits,
    quote: 'Every star was dust once.',
    description: 'Parrying bursts a cloud of stardust. Call it home.',
    // Every parry bursts a cloud of space dust (src/aspects/nebula.js) `reach` out ahead of the
    // player along the parry, `radius` round, striking everything (enemies and props) it touches
    // for burst.damage as it bursts, knocking it away from the middle. The cloud hangs there for
    // `lifetime`. The slot key draws every cloud in: each compacts into `stars` stars over
    // gather.time, and they fly home to the player, each striking everything it
    // passes within star.radius for star.damage (twice the burst's), once a flight, through walls.
    // Its stars set off straight at the player the moment it starts drawing in, at star.speed,
    // speeding up ever faster (`surge` times the square of how long it's flown) to maxSpeed, and turns after them as they move at no more than `turn` radians a second, plus
    // turnGrow more for every second it's flown (so it can't circle them forever). On the way it
    // curves toward any enemy it hasn't struck within star.home.reach ahead of it, at the same
    // turn rate. After maxTime it's home whatever.
    // The higher the parry streak, the bigger the cloud: for every level past the first it's
    // thrown perStreak.reach further, perStreak.radius bigger round, and holds a star more every
    // starEvery levels (2, 2, 3, 3, 4 stars up to the streak's cap of 5).
    reach: 2.3, radius: 2.5, lifetime: 20,
    perStreak: { reach: 0.5, radius: 0.3, starEvery: 2 },
    burst: { damage: 5, enemyKnockbackForce: 7 },
    stars: 2,
    // Each star sets off up to gather.late after the cloud starts drawing in, at random, forming
    // there meanwhile.
    gather: { time: 0.3, late: 0.5 },
    star: { damage: 10, enemyKnockbackForce: 5, radius: 0.5, speed: 1, surge: 60, maxSpeed: 44, turn: 5, turnGrow: 16, maxTime: 2.5, home: { reach: 1.5 } },
    // The look. Each cloud takes one vivid colour at random as it bursts (`colors`: any hue, at
    // `saturation` and `lightness`, its puffs shading toward hues `shift` degrees either side and
    // toward a `light` one; never dark, grey or white; warm.boost thicker toward warm.hue, within
    // warm.width degrees, so yellows and oranges stay bright rather than going brown), mostly
    // see-through: `puffs` of mist (`size` across, `alpha`) lying within `spread` of the radius,
    // slowly turning and drifting round the middle (`drift`, radians a second at most) and
    // breathing (`breathe`: how much, how fast); `glow` of them lighter and glowing; `specks` of
    // dust twinkling in it (`rate` a second). It's blasted out of the parry, burst.from ahead of
    // the player: a `flash` there, sparks and specks thrown forward, and every puff flying from
    // there to its place in the cloud (setting off up to burst.delay late, taking burst.time,
    // bowing up to burst.bow aside, easing to a stop), billowing from burst.size of its size and
    // glowing burst.glare brighter at first, a faint `ring` spreading to the cloud's edge as it
    // settles. It fades out over fadeTime at the end. Gathering (over gather.time), each puff
    // is drawn into its star as the star sets off, following it, swirling round it (`swirl`,
    // radians), shrinking and turning white, the star growing out of it. A star: a white `core`
    // glint, `glow` round it in its colour; its trail is the way it came over its last `trail`
    // seconds, drawn smooth through `points` points, in
    // `layers` (haze, band, thread: half-width, alpha, how far from its colour to white), and it
    // bursts into the player as `arrive`. World units and seconds, [min, max] at random.
    fx: {
      colors: { saturation: [0.85, 1], lightness: [0.52, 0.6], light: 0.8, shift: 22, warm: { hue: 48, width: 50, boost: 1 } },
      fadeTime: 1.2,
      puffs: { count: 24, size: [1.8, 2.8], alpha: [0.09, 0.17], spread: 0.68, drift: 0.12, breathe: [0.08, 0.6] },
      glow: { count: 6, size: [1.2, 2], alpha: [0.06, 0.11] },
      specks: { rate: 9, size: [0.08, 0.16], life: [0.6, 1.4], speed: [0.05, 0.3], alpha: 0.9 },
      burst: {
        from: 0.6, delay: [0, 0.08], time: [0.45, 0.8], bow: 0.35, size: 0.25, glare: 1.2,
        flash: { size: 1.4, grow: 2, time: 0.3, alpha: 0.7 },
        ring: { delay: 0.08, time: 0.5, alpha: 0.25 },
        sparks: { count: 12, speed: 10, lifetime: 0.35, size: 0.3, coneDeg: 45 },
        specks: { count: 18, speed: [3, 8], spreadDeg: 50, size: [0.1, 0.2], life: [0.5, 1] },
        shake: { duration: 0.1, strength: 0.06, frequency: 28 },
        hit: { sparks: { count: 6, speed: 6, lifetime: 0.22, size: 0.24, coneDeg: 50 } },
      },
      swirl: 1.4,
      core: { size: 0.95, spin: 2.5 },
      starGlow: { size: 1.7, alpha: 0.6 },
      trail: 0.22, points: 32,
      layers: [
        { width: 0.42, alpha: 0.5, white: 0.1 },
        { width: 0.16, alpha: 0.85, white: 0.5 },
        { width: 0.055, alpha: 1, white: 1 },
      ],
      hit: { flash: { size: 1.1, grow: 1.6, time: 0.18, alpha: 0.8 }, sparks: { count: 9, speed: 9, lifetime: 0.25, size: 0.28, coneDeg: 40 } },
      arrive: { size: 1.1, grow: 1.6, time: 0.3, alpha: 0.55, glints: { count: 3, speed: [1, 2.5], size: [0.1, 0.2], life: [0.25, 0.45] } },
    },
  },
  {
    id: 'shotgun', displayName: 'Shotgun', tier: AspectTier.Mythic, icon: 'shotgun_icon', activatable: true, stat: AspectStat.Shots,
    quote: 'Double the barrels, double the fun.',
    description: 'Trade your sword for a double barrel shotgun with a chain hook.',
    // It replaces the sword (`weapon`, AspectController.weapon). The gun itself is never drawn,
    // only what it does. A shot strikes everything in a cone (`cone`) ahead at once for
    // attackDamage, knocking it back harder than the sword, and throws the player back
    // (`recoil`: a push of `speed` easing off over `time`, hit or miss). `cooldown` is the gap
    // between its two barrels.
    attack: {
      weapon: true, cooldown: 0.19, cooldownAfterHit: 0.19, attackDuration: 0.06, attackDamage: 4, // 10 steps apart: 0.2s
      enemyKnockbackForce: 28, playerKnockbackForce: 0,
      hitstop: 1.2, killHitstop: 1, shake: 1.6, ownLook: true, sound: 'shotgunBlast',
    },
    recoil: { speed: 12, time: 0.22 },
    // With an aspect that keeps the attack coming while held (Zephyr, its attack's `hold`), it
    // never runs dry: it fires on and on, as quick as its two barrels, each shot weaker by as much as that
    // aspect weakens the sword, knocking back and kicking (× `recoil`) half as hard, and
    // stopping and shaking the world less, so it doesn't stutter. A spent shell flips out with each.
    held: { enemyKnockbackForce: 14, hitstop: 0.4, killHitstop: 0.6, shake: 0.7, recoil: 0.5 },
    // Out to `reach` from the player's centre (2 past their edge), `halfDeg` either side of the
    // aim, starting `root` wide either side of it at the player.
    cone: { reach: 2.4, halfDeg: 45, root: 0.24 },
    // Each shot also throws out `count` pellets from `from` ahead of the player, one at random
    // in each even slice of the cone (so they cover it), flying on until they meet anything.
    // Each deals attackShare of the shot's damage (2), so it's stronger or weaker with the shot.
    pellets: { count: 6, attackShare: 0.5, from: 0.5, speed: [26, 32], hitRadius: 0.09, enemyKnockbackForce: 2, lifetime: 3 },
    // `time` after the last shot both barrels are loaded again (after only one shot too, if the
    // other isn't fired meanwhile; haste speeds it up). On the way the spent shells jump out at
    // `eject` (`topUp` with a barrel still loaded), and new ones drop into the player from
    // `load` on, taking loadTime each.
    barrels: 2,
    reload: { time: 1.5, eject: 0.25, topUp: 0.5, load: [0.7, 0.9], loadTime: 0.4 },
    // A parry fires a shot of its own, free, from where it connected along the parry, `delay`
    // after it: like any other, but for every level of the parry streak past the first its cone
    // is `scale` bigger, it deals `damage` more (4 up to 8) and throws `pellets` more.
    parryLook: 'shotgun_parry',
    parry: { delay: 0.2, damage: 4, perStreak: { scale: 0.14, damage: 1, pellets: 1 } },
    // The slot key throws the chain hook along the aim, up to `range`. It bites into the first
    // thing it meets: an enemy or prop, struck for `damage` and (an enemy) held stunned until
    // the player arrives and stunTime more; or a wall. `bite` later the player is hauled to it
    // at pullSpeed, over anything in the way, stopping `gap` from it. A dash or a blink lets go
    // early, as does maxTime. Meeting nothing, it comes back. Any kill readies it again.
    // It leans into enemies (`home`): the farthest one it has a clear way to, within `radius`
    // of the line it was thrown along and `deg` off it, passing by any nearer (though one
    // right in its way still stops it), turning at up to turnDeg a second. One that gets out
    // of that is let go, and the hook flies straight on.
    hook: {
      home: { radius: 1.5, deg: 12, turnDeg: 260 },
      cooldown: 5, range: 15, speed: 48, hitRadius: 0.18, damage: 2, stunTime: 0.6, bite: 0.07, pullSpeed: 27, gap: 0.3, maxTime: 1.4, returnSpeed: 55,
    },
    // The look (src/aspects/shotgun.js; the cone's art is BLAST_ART, sized to the cone above):
    // white hot cooling to amber, but its shells and chain white starlight fading to violet
    // (`astral`). World units and seconds, [min, max] picks at random.
    fx: {
      hot: 0xfff1d6, color: 0xff9a3c, ember: 0xb8300c,
      astral: { hot: 0xffffff, color: 0xb4c2ff, fade: 0x7a5cff },
      blast: {
        time: 0.26, glare: 0.5, // glare: how strongly it's lit up again over itself, at first
        shake: { duration: 0.16, strength: 0.17, frequency: 30 },
        flash: { size: 1.5, grow: 1.6, time: 0.14, alpha: 0.9 },
        sparks: { count: 20, speed: 15, lifetime: 0.28, size: 0.4, color: 0xffb45a },
        smoke: { count: 7, speed: [1.5, 4.5], size: [0.5, 0.9], life: [0.45, 0.85], alpha: 0.2, grow: 2, color: 0xb49a88, fade: 0x2a2430 },
        embers: { count: 8, speed: [4, 9], size: [0.07, 0.14], life: [0.35, 0.7], alpha: 0.9 },
        hit: { count: 12, speed: 11, lifetime: 0.28, size: 0.36, coneDeg: 45, color: 0xffb45a },
        streak: { ring: 0.9, rays: 2, length: [1.1, 1.6] }, // a parry streak's: a shockwave, and rays a level, × the cone's reach
      },
      pellet: {
        length: 1.1, width: 0.42, core: 0.55,
        wall: { count: 5, speed: 6, lifetime: 0.2, size: 0.26, coneDeg: 55, color: 0xffb45a },
        hit: { count: 6, speed: 8, lifetime: 0.2, size: 0.28, coneDeg: 40, color: 0xffc878 },
        flash: { size: 0.6, grow: 1.6, time: 0.12, alpha: 0.8 },
        impact: 0.55,
      },
      // Spent shells flip out over the shoulders (`deg` off straight back) and skitter to rest;
      // new ones pop up beside the player and drop in, each with a flash; a ring closes on them
      // as the gun snaps shut. All of them shed stardust (`dust`) and cast light, not shadow
      // (`light`), the spent ones coming apart into it as they fade.
      shell: {
        dust: { rate: 34, fading: 70, speed: 0.5, size: [0.08, 0.17], life: [0.3, 0.6], alpha: 0.9 },
        light: { size: 1, alpha: 0.22 },
        size: 0.45, gravity: 11, bounce: 0.42, life: 1.5, fade: 0.4,
        out: { speed: [1.8, 2.8], up: [3, 3.8], spin: [9, 17], deg: 40, spreadDeg: 25 },
        load: { from: 1.15, height: 0.55, deg: [75, 115], turns: 1.25, flash: { size: 1, grow: 1.5, time: 0.18, alpha: 0.8 } },
        ready: { from: 0.95, to: 0.42, time: 0.2, alpha: 0.75 },
      },
      // Before a parry's shot: two muzzles of light swelling where it connected, `apart` either
      // side of its line, and a ring closing on them.
      charge: { apart: 0.17, size: [0.25, 0.85], glow: 1.3, ring: { from: 1, to: 0.2, alpha: 0.7 } },
      hook: {
        size: 0.62, link: 0.21, spacing: 0.14, hand: 0.36, wave: 0.2,
        stars: { every: 5, size: 0.42, rate: 7 }, // twinkling on every fifth link
        bite: { count: 14, speed: 9, lifetime: 0.28, size: 0.32, coneDeg: 70, color: 0xdfe5ff },
        flash: { size: 1.1, grow: 1.5, time: 0.18, alpha: 0.8 },
        shake: { duration: 0.12, strength: 0.12, frequency: 30 },
        land: { count: 5, speed: [1, 2.5], size: [0.35, 0.6], life: [0.25, 0.45], alpha: 0.25, color: 0xb4c2ff, fade: 0x2a2050 },
        trail: { rate: 90, size: [0.1, 0.2], life: [0.2, 0.4], alpha: 0.7 },
      },
    },
  },
  {
    id: 'crystallhage', displayName: 'Crystallhage', tier: AspectTier.Mythic, icon: 'crystallhage_icon', activatable: false, stat: AspectStat.Hits,
    quote: 'Some hearts are only quarries.',
    description: 'Getting hit bursts crystals out of you. Hit back, and the walls bleed them too.',
    // Every hit that hurts the player bursts crystals out of their body (`body`), and may draw
    // clusters of big ones out of the walls round them (`hurt`); any damage to an enemy but its
    // own may draw one at that enemy (`wound`), and a swing reaching a wall some out of any
    // walls round the player (`strike`). A druse breaking bursts into a ball of them (`ball`)
    // (src/aspects/crystallhage.js). They all stand
    // for `hold` once grown, then break up and draw back, striking whatever they touch from
    // the moment they break out until then: each thing once by the body's lot or a ball, and once by each cluster.
    // World units and seconds, [min, max] picks at random.
    hold: 1,
    // reach: from its middle
    body: { damage: 5, reach: 2.5, enemyKnockbackForce: 6 },
    ball: { prop: 'druse', damage: 5, reach: 2.5, enemyKnockbackForce: 8 },
    // It's certain within `sure` of a wall. Past that the chance falls evenly from there to
    // `least` at `range` from the nearest one, and there's none farther out. All
    // distances from a wall are from the body's edge. Which wall a cluster grows out of is picked at random from
    // all those within `range` of what it's aimed at with nothing in between.
    // For a hit on the player there's one for each enemy within `range` of them, at least
    // count[0] and at most count[1], each aimed at its own; any left over shoot out past the
    // player, within `stray` of them.
    hurt: { range: 7, damage: [20, 6], sure: 2, least: 0.25, count: [2, 4], stray: [0.8, 2.2] },
    // Every hit on an enemy that draws nothing adds `bonus` to the chance of the next, whichever
    // enemy that's on, until one does. `rest`: how long before the same enemy can draw another;
    // hits on it until then neither roll nor add to the bonus.
    wound: { range: 12, damage: [12, 4], sure: 2, least: 0.1, bonus: 0.1, rest: 0.5 },
    // A swing at a wall always draws `count`, and another at every one of `more` + a multiple of
    // `every` enemies (3, 5, 7...) within `range` of the player.
    // They break out of any side of any wall within `range`, facing the player or not, at least `apart`,
    // each at an enemy of its own in sight of there, or straight out give or take `lean` degrees.
    // `far`: how strongly they favour spots far from the player (the odds go as the distance to
    // this power); `seek`: how many times likelier spots with an enemy to aim at are. `rest`: how
    // long before the next swing can.
    strike: { range: 7, damage: [12, 4], count: 2, more: 3, every: 2, far: 2, seek: 4, apart: 1.5, lean: 28, rest: 0.5 },
    // A cluster deals its `damage`[0] to what's touching a wall (any wall) down to damage[1] at its
    // `range` from one. Its middle crystal grows `size` × `range` long however near what it's
    // aimed at is, or on `past` that if it's farther (never over `range`), and stops short only
    // where it meets another wall.
    // `width`: the middle one's half width, a share of its length, within `thick`.
    cluster: {
      enemyKnockbackForce: 4, size: [0.7, 1], past: 0.8, width: 0.065, thick: [0.34, 0.62],
      // The crystals round the middle one, from the farthest out in: how far along the wall
      // (× the middle one's half width), how far turned out from it, and their length and half
      // width (× its), each a little off at random.
      flanks: [
        { along: 2.6, deg: 46, length: 0.15, width: 0.5 },
        { along: 1.7, deg: 30, length: 0.27, width: 0.62 },
        { along: 0.95, deg: 15, length: 0.48, width: 0.72 },
      ],
    },
    // The look: rose crystals like the druse's. A cluster bursts out of the wall over
    // grow.time, its crystals up to `late` apart, overshooting by `over`, white-hot and cooling over
    // `flash`, light swelling at its root, the wall jolted and chips flung off it. Once they've
    // stood, over `end` they snap apart from the tip down (`breaks`: into how many, at most)
    // while what's left sinks back into the wall, a few whole. `alpha`: how solid they stand.
    fx: {
      color: 0xff8ac8, hot: 0xffe0f0, deep: 0xb0407e, shards: [0xff8ac8, 0xffd0e8, 0xe0609e, 0x8e2a62, 0xfff0f8],
      alpha: 0.9,
      grow: { time: 0.09, late: 0.05, over: 0.07, flash: 0.28 },
      end: { time: 0.4, breaks: 4, whole: 0.25, drift: [0.6, 2], spin: 3 },
      wall: {
        glow: { size: 3.4, alpha: 0.55 },
        bloom: { size: 3.2, alpha: 0.55 }, // and over its base
        // In the wall behind it: each crystal's end, splintering away over `deep`, and roots from
        // `base` either side (as `veins`).
        deep: [1.1, 1.8],
        roots: {
          count: 9, base: 0.9, spread: 62, reach: [0.6, 1.7], width: 0.08, wander: 22, alpha: 0.6,
          fork: { chance: 0.6, deg: [25, 55], length: 0.7 },
          crystals: { count: [3, 5], length: [0.25, 0.55], width: [0.035, 0.06], lean: [15, 50], alpha: 0.8 },
          waves: [], mist: { size: 4.6, alpha: 0.8, linger: 0.55 },
        },
        flash: { size: 3, grow: 1.7, time: 0.25, alpha: 0.9 },
        sparks: { count: 26, speed: 16, lifetime: 0.35, size: 0.5, coneDeg: 38, color: 0xff8ac8 },
        hot: { count: 12, speed: 22, lifetime: 0.28, size: 0.5, coneDeg: 12, color: 0xffffff },
        chips: { count: 10, speed: [3, 8], size: [0.12, 0.3], spin: 12, life: [0.8, 1.4] },
        tip: { size: 1.4, time: 0.22 }, // a star where the point of it stops
        shake: { duration: 0.16, strength: 0.13, frequency: 28 },
      },
      body: {
        flash: { size: 2, grow: 1.7, time: 0.22, alpha: 0.8 },
        sparks: { count: 22, speed: 10, lifetime: 0.3, size: 0.36, coneDeg: 180, color: 0xff8ac8 },
      },
      // The ball's and the body's, in rings laid over one another: `length` × its reach.
      ball: {
        rings: [
          { count: 15, length: [0.82, 1], width: [0.22, 0.32] },
          { count: 12, length: [0.55, 0.78], width: [0.2, 0.3] },
          { count: 9, length: [0.28, 0.46], width: [0.15, 0.22] },
        ],
        from: 0.12, tilt: 14, bend: { share: 0.5, at: [0.42, 0.58], deg: [22, 66] },
        flash: { size: 4.2, grow: 1.6, time: 0.26, alpha: 0.9 },
        sparks: { count: 40, speed: 17, lifetime: 0.36, size: 0.5, coneDeg: 180, color: 0xff8ac8 },
      },
      // Inside the wall a swing strikes (src/aspects/wallVeins.js): `waves` of light running `reach`
      // into it, and `count` veins shooting out as fast as a cluster grows, up to `spread` degrees either side of straight
      // in, with a few `crystals` off them. They stay for `hold`, then `fade`.
      veins: {
        count: 9, spread: 80, reach: [0.6, 2], width: 0.07, wander: 24, alpha: 0.6, hold: 0.55, fade: 0.6,
        fork: { chance: 0.5, deg: [25, 55], length: 0.7 },
        crystals: { count: [4, 6], length: [0.3, 0.65], width: [0.035, 0.06], lean: [15, 50], alpha: 0.7 },
        waves: [{ reach: 2.8, time: 0.5, delay: 0, alpha: 0.6 }, { reach: 2, time: 0.5, delay: 0.1, alpha: 0.3 }],
        mist: { size: 4.5, alpha: 0.7 },
        burst: { // back out at the player
          flash: { size: 1.5, grow: 1.6, time: 0.22, alpha: 0.7 },
          sparks: { count: 18, speed: 13, lifetime: 0.3, size: 0.4, coneDeg: 70, color: 0xff8ac8 },
          chips: { count: 6, speed: [2, 6], size: [0.08, 0.2], spin: 12, life: [0.7, 1.2] },
        },
      },
      hit: { count: 16, speed: 12, lifetime: 0.3, size: 0.4, coneDeg: 35, color: 0xffb0da },
      splinters: { count: 3, speed: [1, 3.5], size: [0.1, 0.26], spin: 10, life: [0.6, 1.2] }, // off every piece that snaps
      snap: { count: 5, speed: 5, lifetime: 0.25, size: 0.28, coneDeg: 180, color: 0xffd0e8 },
    },
  },
];
