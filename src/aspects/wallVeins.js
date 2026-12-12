// What a Crystallhage swing does inside the wall it hits: a wave of rose light runs into it from
// where the sword struck and dies away, and faint veins shoot out with it as fast as the clusters
// grow, each as far as it happens to, a few slivers of crystal sprouting off them. Then it all fades. Purely for show.
// A cluster has some at its root too, for as long as it stands.
// Drawn under the floor (LevelView.under), so only what's inside the walls is seen.
import { Container, Sprite } from 'pixi.js';
import { Entity } from '../game/entity.js';
import { FIXED_DT } from '../data/config.js';
import { clamp01, lerp, randInt, randRange, randSign } from '../engine/math.js';
import { tex } from '../render/assets.js';
import { Strand } from '../render/fx.js';
import { RING_RADIUS } from '../render/sprites/combat.js';
import { SPIKE_ART, SPIKES } from '../render/sprites/aspects/crystallhage.js';

const DEG = Math.PI / 180;
const STEP = 0.14; // how far apart a vein's points are
const pick = ([min, max]) => randRange(min, max);
const easeOut = (t) => 1 - (1 - t) ** 3;

export class WallVeins extends Entity {
  // at: where on the wall; inward: the angle into it; look: the data's, as fx.veins.
  constructor(world, fx, at, inward, look = fx.veins) {
    super(world);
    this.fx = fx;
    const V = this.look = look;
    this.at = at;
    this.born = world.time;
    this.view = world.levelView.under.addChild(new Container());
    this.view.position.set(at.x, at.y);
    const light = (texture) => this.view.addChild(new Sprite({ texture, anchor: 0.5, blendMode: 'add', tint: fx.color }));
    this.mist = light(tex.mist);
    this.waves = V.waves.map((wave) => ({ ...wave, view: light(tex.ring) }));
    this.veins = []; // { strand, path: [{ x, y, a }], from (how far out it starts), half }
    for (let i = 0; i < V.count; i++) {
      // From all along `base` either side, turned the way they're off to.
      const k = lerp(-1, 1, (i + Math.random()) / V.count), off = k * (V.base ?? 0);
      this.vein(-Math.sin(inward) * off, Math.cos(inward) * off, inward + k * V.spread * DEG, pick(V.reach), V.width, 0, true);
    }

    // Slivers here and there along them.
    const C = V.crystals, A = SPIKE_ART;
    this.crystals = Array.from({ length: randInt(C.count[0], C.count[1] + 1) }, () => {
      const v = this.veins[randInt(0, this.veins.length)], i = Math.floor(randRange(0.35, 1) * (v.path.length - 1)), p = v.path[i];
      const len = pick(C.length), half = pick(C.width);
      const view = this.view.addChild(new Sprite({ texture: tex[`crystal_long_${randInt(0, SPIKES.long)}`], anchor: { x: A.root, y: 0.5 }, rotation: p.a + randSign() * pick(C.lean) * DEG, position: { x: p.x, y: p.y }, visible: false }));
      return { view, w: len / (A.tip - A.root) / view.texture.width, h: half / A.half / view.texture.height };
    });
  }

  // A vein wandering from (x, y) for `length`, maybe with a fork off it.
  vein(x, y, a, length, half, from, forks) {
    const V = this.look, path = [{ x, y, a }];
    for (let n = Math.max(2, Math.round(length / STEP)); n > 0; n--) {
      a += randRange(-V.wander, V.wander) * DEG;
      x += Math.cos(a) * STEP; y += Math.sin(a) * STEP;
      path.push({ x, y, a });
    }
    this.veins.push({ strand: new Strand(this.view, path.length, 1, 0.35, this.fx.color), path, from, half });
    if (!forks || Math.random() >= V.fork.chance) return;
    const i = Math.floor(path.length * randRange(0.3, 0.6)), p = path[i];
    this.vein(p.x, p.y, p.a + randSign() * pick(V.fork.deg) * DEG, (path.length - i) * STEP * V.fork.length, half * 0.7, from + i * STEP, false);
  }

  step() {
    const V = this.look;
    if (this.world.time >= this.born + V.hold + V.fade) this.destroy();
  }

  render(alpha) {
    const V = this.look, G = this.fx.grow, t = Math.max(0, this.world.time - (1 - alpha) * FIXED_DT - this.born);
    const left = 1 - clamp01((t - V.hold) / V.fade), out = V.reach[1] * easeOut(clamp01(t / G.time)); // out: how far the veins have got

    for (const { view, reach, time, delay, alpha: bright } of this.waves) {
      const k = clamp01((t - delay) / time);
      view.visible = k > 0 && k < 1;
      view.width = view.height = (reach * easeOut(k)) / RING_RADIUS;
      view.alpha = bright * (1 - k) ** 1.3;
    }
    this.mist.width = this.mist.height = V.mist.size * lerp(0.4, 1, easeOut(clamp01(t / 0.3)));
    this.mist.alpha = V.mist.alpha * lerp(V.mist.linger ?? 0, 1, Math.exp(-t * 4)) * left;

    for (const vein of this.veins) {
      const { strand, path, from, half } = vein;
      const n = path.length, k = clamp01((out - from) / ((n - 1) * STEP)) * (n - 1); // how many points along it's got
      strand.mesh.visible = k > 0 && left > 0;
      if (!strand.mesh.visible) continue;
      strand.mesh.alpha = (V.alpha + (1 - V.alpha) * 0.6 * Math.exp(-t * 6)) * left;
      if (vein.drawn === k) continue;
      vein.drawn = k;
      for (let i = 0; i < n; i++) {
        // Drawn out along its way as it grows.
        const s = (i / (n - 1)) * k, j = Math.min(n - 2, Math.floor(s)), f = s - j;
        strand.pts[i * 2] = lerp(path[j].x, path[j + 1].x, f);
        strand.pts[i * 2 + 1] = lerp(path[j].y, path[j + 1].y, f);
        strand.widths[i] = half * lerp(1, 0.3, i / (n - 1));
      }
      strand.build();
    }
    for (const c of this.crystals) {
      const k = easeOut(clamp01((t - G.late) / G.time));
      c.view.visible = k > 0 && left > 0;
      c.view.scale.set(c.w * k, c.h * k);
      c.view.alpha = V.crystals.alpha * left;
    }
  }

  dispose() { this.view.destroy({ children: true }); }
}
