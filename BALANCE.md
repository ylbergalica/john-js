# Balance changes: planned

A running list, implemented together. "Done" is built; the rest is still to decide.

Baseline used when comparing: about 2.9 sword hits a second at 1 damage while hitting (2.9/s), a dash every 2s, a parry every 2-4s. The parry streak holds while parries come within 3s of each other, up to 5.

## Done

- **Flash:** a kill by its own star resets its cooldown too, so a blink can chain from one wounded enemy to the next (press, kill, press...). Today the controller never sends an aspect its own events (`AspectController.others`), so Flash alone needs to receive its own kills. The star does 3 against enemies with 5-72 health, so chains only finish wounded enemies; with Last Dance (7.5) it can chain through early-floor packs, which is fine.
- **Oracle Discs:**
  - Out of enemies in reach it hasn't struck but with strikes left, it forgets who it's struck and carries on through them again.
  - Out of strikes, it roams (flies straight, bouncing off walls, striking what it passes) instead of fading out.
  - Note: the roam after the strikes is extra damage on top of today's.
- **Rift:** damage grows with the parry streak, +0.25 per level past the first: 1 at a streak of 1, 1.25, 1.5, 1.75, up to 2 at the streak's cap of 5. Every parry aspect then rewards keeping a rhythm (Astral adds blades, Oracle strikes). Spinning still re-hits (5-6 entries in its 1s), so a full streak gives about 10-12 per parry.

- **Wraith:** 1 → 2 damage per enemy cut.
- **Anchor:** stun 2.5s → 3s (it's harder to land in practice).
- **Momentum:** charged by any movement move, not just a dash: Flash's blink, Anchor's teleport and Predator's blink too. New description: "Your next strike after a dash or blink is empowered."
- **Predator:** no blink when the swing would already reach the enemy (it already worked this way: `swingWouldLand`). With Momentum, only the gap-closing swings are charged.
- **Phoenix:** bigger wings (`length` 2.8 → about 3.4, to try), and the burn deals its 12 over 3s instead of 5s (4/s instead of 2.4/s while it burns).
- **Gravebloom:** every burst deals 5 (the all-round `ring` is 4 today, the cone 5). A lotus set off by another lotus's burst goes off 0.2s later instead of the moment the wave reaches it, so chains ripple.
- **Moonsilk:** the web's stun 2s → 3s (the parry reel stays 3.5s).
- **Warding Amulet:** a ward every 6 counts instead of 8. A count is any damage the player deals (swings, parries, every aspect) to an enemy within 2 of the player's centre. A miss no longer loses the count; 5s without a count does.
- **Bloodthirst:** life steal instead of a flat 0.1 a hit, weaker the further the enemy hit is from the player's centre: 5% of the damage (1% while Exalted, which deals 10x) within 2, falling off evenly to 1% (0.2% Exalted) at 10, and 1% (0.2%) beyond. No cap; every enemy an area hit strikes heals. Burns still don't heal. A plain swing heals 0.05, an Exalted one 0.1. What's left hot: an area hit on a crowd right round the player (a Black Rose pulse through 5 enemies within 2 heals 2.5, about 7 a second), but that's when they're most in danger. If it still plays as unkillable there, add halving for each extra enemy in one hit.
- **Black Rose (bug):** a pulse must go off on every swing that lands, with no two of the same kind on screen at once. Today it skips: only one pulse may be going at a time, and one counts as going until whatever it pushed stops moving (`live` in src/aspects/blackrose.js), which runs past the 0.35s between swings that land. Fix: a pulse only blocks the next while it's drawn, and it's drawn in 0.3s (`time` 0.4 → 0.3, striking halfway through as now), so it's gone before the next normal swing. Zephyr's flurry (a swing every 0.135s) still gets one about every 0.3s. Same rule for the implosion.

- **Nebula:** the cloud still bursts ahead along the parry, but the parry streak grows it: for every level past the first it's thrown 0.5 further and is 0.3 bigger round (2.3 out and 2.5 round at a streak of 1, 4.3 and 3.7 at 5), and holds a star more every 2 levels (2, 2, 3, 3, 4). The stars coming home curve a little toward enemies near their path (only within about 1.5 tiles of it, each enemy struck once a star). Clouds linger 20s instead of 10s. The recall has no cooldown. At best (a full streak, every star landing) about +22/s.
- **Cleave (Gift):** every 3rd *connecting* swing (each swing that lands on an enemy counts once, however many it strikes; a miss changes nothing) throws the slash, for 2 (`attackShare` of the swing).

## Leaning, to confirm

- **Oracle Discs:** maybe 1 → 1.25 damage per strike. Its real strength is that every strike counts as a hit for Needle, Thunderclap, Bloodthirst and Gravebloom.


## Open questions

- **Black Rose's damage:** with a pulse on every landed swing it's about +29/s on one enemy (10 a swing, 2.9 swings a second), the same on everything within 3, plus 15 per parry: about 3x anything else. Trim the pulse to about 6 (about +17/s)?
- **Antlers:** very weak for most of a run (scale 0.1 at the start, climbing with kills).
- **Astral Blades:** leave it. It goes from weak (streak broken, 3 per parry) to top-Prestige (streak of 5, 15 per parry). If it feels weak, widen the streak window rather than raising its damage.

## Upgrade tiers (future system): Cleave

Every slash hits for 2 at every tier; tiers change how often and what else.

- **Prestige:** every 2nd swing, hit or miss (it becomes a ranged poke).
- **Mythic:** every 3rd slash that lands (once per slash, however many it pierces) calls 3 slashes onto that enemy. These don't count toward the next 3.
- **Secret:** slash hits charge an activatable domain: about 3s of slashes filling a circle round the player. Domain slashes don't charge it.
