// The Ronin's katana and what its attacks leave behind (tuning in RONIN).
//   KatanaRig  its katana, floating off its body as if held: at its hip, point back, as if
//              sheathed, until an attack draws it; posed from the attacks' cuts (cutPose, which
//              their hitboxes follow too), easing between, with a clean filled smear of
//              see-through white over each cut.
//   OniView    its Oni giri's cut through, a great slash along the line it went, an impact
//              frame flashing over the whole screen the instant it cuts.
// Cosmetic, but for the poses its hitboxes share.
import { Graphics, Sprite } from 'pixi.js';
import { DEATH_FX, RONIN as R } from '../data/config.js';
import { clamp01, deltaAngle, lerp, seededRandom, smoothStep01, TAU } from '../engine/math.js';
import { tex } from '../render/assets.js';
import { clearGraphics } from '../render/fx.js';
import { KATANA_ART as A } from '../render/sprites/enemies/ronin.js';

const DEG = Math.PI / 180, LEN = R.katana.len;
const easeOut = (t) => 1 - (1 - t) ** 2;
// Its inverse: how far through its time a cut has got once it's swept `v` of the way.
const easeOutInverse = (v) => 1 - Math.sqrt(1 - clamp01(v));

// From `a` to `b`, `t` of the way, the blade turning the short way round.
export const mixPose = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), rot: a.rot + deltaAngle(a.rot, b.rot) * t, aura: lerp(a.aura ?? 0, b.aura ?? 0, t) });

// A named pose (RONIN.poses), on `side` (1 as given, -1 mirrored).
export const katanaPose = (name, side = 1) => {
  const P = R.poses[name];
  return { x: P.x, y: P.y * side, rot: P.rot * side * DEG, aura: 0 };
};

// Where the katana is `t` seconds into `cut`: { kind: 'cut' | 'bigCut' | 'whirl', side, time,
// aura, and for a whirl, from and to (degrees round from its facing, toward `side`) }.
export function cutPose(cut, t) {
  const u = easeOut(clamp01(t / cut.time)), s = cut.side;
  if (cut.kind === 'whirl') {
    const W = R.whirl, a = s * lerp(cut.from, cut.to, u) * DEG;
    return { x: Math.cos(a) * W.r, y: Math.sin(a) * W.r, rot: a - s * W.lag * DEG, aura: cut.aura ?? 0 };
  }
  const K = R[cut.kind], phi = s * lerp(K.phi[0], K.phi[1], u) * DEG;
  return { x: Math.cos(phi) * K.r, y: Math.sin(phi) * K.r, rot: s * lerp(K.rot[0], K.rot[1], u) * DEG, aura: cut.aura ?? 0 };
}

// Where a cut starts: the pose to be drawn back into for it.
export const cutReady = (cut) => cutPose({ ...cut, time: 1 }, 0);

// A point `along` the blade from its guard, in the Ronin's frame for `pose`.
export const onKatana = (pose, along) => ({ x: pose.x + Math.cos(pose.rot) * along, y: pose.y + Math.sin(pose.rot) * along });

// How far a cut reaches along the blade: to its point, and a big one's aura past it.
export const reachOf = (pose) => LEN + (pose.aura ?? 0);

export class KatanaRig {
  constructor(enemy) {
    this.enemy = enemy;
    const v = enemy.view;
    this.smear = new Graphics(); // over the body, under the blade
    v.addChild(this.smear);
    this.blade = this.bladeSprite(tex.ronin_katana, v);
    this.tint = this.bladeSprite(tex.ronin_katana_white, v);
    this.tint.visible = false;
    this.pose = katanaPose('idle');
    this.gait = 0;
    this.flashing = false;
  }

  get world() { return this.enemy.world; }

  bladeSprite(texture, parent) {
    const s = new Sprite(texture);
    s.anchor.set(A.rootX / A.w, A.rootY / A.h);
    s.scale.set(1 / A.unit);
    parent.addChild(s);
    return s;
  }

  // After EnemyAttackFx has placed and posed the enemy's view for render time `now`.
  render(now, dt) {
    const e = this.enemy;
    this.pose = this.posed(now, dt);
    const p = this.pose;
    for (const s of [this.blade, this.tint]) {
      s.position.set(p.x, p.y);
      s.rotation = p.rot;
    }
    const fx = e.attackFx.tint;
    this.tint.visible = !this.flashing && fx.visible;
    this.tint.alpha = fx.alpha;
    this.tint.tint = fx.tint;
    clearGraphics(this.smear);
    for (const a of e.abilities.values()) if (a.cut) this.drawSmear(a.cut, now);
    if (e.aloft) e.view.visible = false; // gone (Oni giri)
  }

  // Driven by a cut under way; else easing toward whatever an attack is drawing it back into,
  // a stunned droop, or its hip.
  posed(now, dt) {
    const e = this.enemy;
    let target = null, ease = R.ease.rest;
    if (e.stunned) {
      const W = R.stunWobble;
      target = katanaPose('stunned');
      target.rot += Math.sin(now * W.freq * TAU) * W.deg * DEG;
    } else {
      for (const a of e.abilities.values()) {
        const driven = a.bladePose?.(now);
        if (driven) return driven;
        const ready = a.readyPose?.(now);
        if (ready) {
          target = ready;
          ease = a.phase === 'guard' ? R.ease.guard : R.ease.windup;
        }
      }
      target ??= this.rest(now, dt);
    }
    return mixPose(this.pose, target, 1 - Math.exp(-Math.max(0, dt) / ease));
  }

  // At its hip, swaying with its stride and bobbing.
  rest(now, dt) {
    const e = this.enemy, v = e.body.vel, speed = Math.hypot(v.x, v.y), pose = katanaPose('idle');
    this.gait = (this.gait + speed * dt * R.stride) % TAU;
    pose.rot += Math.sin(this.gait) * clamp01(speed / e.type.ai.moveSpeed) * R.sway * DEG;
    const bob = Math.sin(now * R.hover.freq * TAU) * R.hover.amount;
    pose.x += bob * 0.5;
    pose.y -= bob;
    return pose;
  }

  // A clean crescent of see-through white, one flat fill, over where the blade has swept: from inner
  // out to its reach, the tail tapering to a point, the head too once the cut's done, all of
  // it fading over RONIN.smear.life.
  drawSmear(cut, now) {
    const S = R.smear, e = now - cut.at, fade = 1 - clamp01((e - cut.time) / S.life);
    if (e <= 0 || fade <= 0) return;
    const swept = easeOut(clamp01(e / cut.time)), done = clamp01((e - cut.time) / (S.life * 0.6)), n = S.samples;
    const outer = [], inner = [];
    for (let i = 0; i <= n; i++) {
      // Evenly along the sweep (the cut slows as it goes, so not evenly in time).
      const u = i / n, pose = cutPose(cut, cut.time * easeOutInverse(swept * u)), reach = reachOf(pose);
      const w = smoothStep01(clamp01(u / S.tail)) * (1 - done * smoothStep01(clamp01((u - 0.55) / 0.45)));
      outer.push(onKatana(pose, reach));
      inner.push(onKatana(pose, lerp(reach, LEN * R.inner, w)));
    }
    const g = this.smear, pts = [];
    for (const q of outer) pts.push(q.x, q.y);
    for (let i = inner.length - 1; i >= 0; i--) pts.push(inner[i].x, inner[i].y);
    g.poly(pts).fill({ color: S.color, alpha: S.alpha * fade });
  }

  // Where the parry cue flashes: toward the point, as last posed.
  cuePoints() { return [onKatana(this.pose, LEN * R.katana.cue)]; }

  setFlash(on) {
    this.flashing = on;
    this.blade.texture = on ? tex.ronin_katana_white : tex.ronin_katana;
  }

  // The katana pops white and swells away with the body.
  onDeath() {
    const e = this.enemy, D = DEATH_FX.enemy.pop, b = e.body, pose = this.pose, root = e.attackFx.toWorld(pose);
    this.world.deathFx.flare(tex.ronin_katana_white, root.x, root.y, e.view.rotation + pose.rot, {
      time: D.time, w0: A.w, h0: A.h, w1: A.w * D.scale, h1: A.h * D.scale, color0: 0xffffff, color1: e.type.hitColor, fade: 1.5, anchorX: A.rootX / A.w, anchorY: A.rootY / A.h,
    });
    this.world.effects.burst(b.pos.x, b.pos.y, Math.random() * TAU, R.deathSparks);
  }

  destroy() {}
}

// A point in an enemy's frame → the world, by its body as simulated.
export function inWorld(enemy, q) {
  const b = enemy.body, c = Math.cos(b.rotation), s = Math.sin(b.rotation);
  return { x: b.pos.x + c * q.x - s * q.y, y: b.pos.y + s * q.x + c * q.y };
}

function floorGraphics(world, layer = world.layers.zones) {
  const g = new Graphics();
  g.blendMode = 'add';
  layer.addChild(g);
  return g;
}

// ── Oni giri ───────────────────────────────────────────────────────
// The line it cut through (`ability.dash`: from, to, when, a seed): a great slash of white
// along it, a white-hot line down its middle, streaks peeling off it to either side and fading.
export class OniView {
  constructor(ability) {
    this.ability = ability;
    this.gfx = floorGraphics(ability.world, ability.world.layers.fx);
    this.impact = new Graphics(); // over everything in the world
    ability.world.root.addChild(this.impact);
    this.impactOf = null; // the dash its impact frame is for, and when it first showed (real ms)
    this.impactAt = 0;
  }

  render(now) {
    const g = this.gfx, O = R.oni, d = this.ability.dash;
    clearGraphics(g);
    this.renderImpact(d);
    if (!d) return;
    const t = Math.max(0, now - d.at); // from the frame it cut (render time trails the world by a step)
    if (t > O.time) return;
    const dx = d.to.x - d.from.x, dy = d.to.y - d.from.y, l = Math.hypot(dx, dy) || 1;
    const ux = dx / l, uy = dy / l, nx = -uy, ny = ux, mx = (d.from.x + d.to.x) / 2, my = (d.from.y + d.to.y) / 2;
    // The slash: a long lens over the line and past both ends, thinning as it fades.
    const S = O.slash, k = clamp01(t / S.fade), half = l / 2 + S.over, n = 28, top = [], bottom = [];
    if (k < 1) {
      for (let i = 0; i <= n; i++) {
        const s = -1 + (2 * i) / n, w = (S.width / 2) * (1 - s * s) ** 0.7 * (1 - 0.7 * k), x = mx + ux * s * half, y = my + uy * s * half;
        top.push(x + nx * w, y + ny * w);
        bottom.push([x - nx * w, y - ny * w]);
      }
      for (let i = bottom.length - 1; i >= 0; i--) top.push(...bottom[i]);
      g.poly(top).fill({ color: O.color, alpha: S.alpha * (1 - k) ** 1.5 });
    }
    const kc = clamp01(t / O.coreFade);
    if (kc < 1) {
      g.moveTo(mx - ux * half, my - uy * half).lineTo(mx + ux * half, my + uy * half).stroke({ width: O.core * (1 - kc), color: O.color, alpha: 1 });
    }
    // Streaks peeling off to either side.
    const L = O.lines, rand = seededRandom(d.seed);
    for (let i = 0; i < L.count; i++) {
      const u = -S.over / l + rand() * (1 + (2 * S.over) / l), len = lerp(L.length[0], L.length[1], rand()) * l, side = rand() < 0.5 ? -1 : 1;
      const start = rand() * 0.25, spread = L.spread * (0.35 + 0.65 * rand()), life = O.time * (0.55 + 0.45 * rand());
      const e = easeOut(clamp01(t / life));
      if (e >= 1) continue;
      const off = side * (start + spread * e), cx = d.from.x + dx * u + nx * off, cy = d.from.y + dy * u + ny * off, h = (len / 2) * (1 - 0.4 * e);
      g.moveTo(cx - ux * h, cy - uy * h).lineTo(cx + ux * h, cy + uy * h).stroke({ width: L.width * (1 - 0.5 * e), color: i % 3 ? O.color : O.neon, alpha: L.alpha * (1 - e) });
    }
  }

  // The impact frame: real time from the first frame it shows, so it flashes through the hold.
  renderImpact(d) {
    const g = this.impact, I = R.oni.impact, cam = this.ability.world.camera;
    clearGraphics(g);
    if (!d) return;
    const ms = performance.now();
    if (this.impactOf !== d) { this.impactOf = d; this.impactAt = ms; }
    const t = (ms - this.impactAt) / 1000, white = t < I.white;
    if (t >= I.white + I.black) return;
    const hw = cam.viewW / 2 / cam.ppu + 2, hh = cam.viewH / 2 / cam.ppu + 2;
    g.rect(cam.viewX - hw, cam.viewY - hh, hw * 2, hh * 2).fill({ color: white ? 0xffffff : 0x000000, alpha: I.alpha[white ? 0 : 1] });
    const ink = white ? 0x000000 : 0xffffff, O = R.oni, S = O.slash;
    const dx = d.to.x - d.from.x, dy = d.to.y - d.from.y, l = Math.hypot(dx, dy) || 1;
    const ux = dx / l, uy = dy / l, nx = -uy, ny = ux, mx = (d.from.x + d.to.x) / 2, my = (d.from.y + d.to.y) / 2;
    const half = l / 2 + S.over * 1.6, n = 28, top = [], bottom = [];
    for (let i = 0; i <= n; i++) {
      const s = -1 + (2 * i) / n, w = (S.width * I.widen / 2) * (1 - s * s), x = mx + ux * s * half, y = my + uy * s * half;
      top.push(x + nx * w, y + ny * w);
      bottom.push([x - nx * w, y - ny * w]);
    }
    for (let i = bottom.length - 1; i >= 0; i--) top.push(...bottom[i]);
    g.poly(top).fill({ color: ink, alpha: 1 });
    // Streaks either side, flung out with it.
    const L = O.lines, rand = seededRandom(d.seed ^ 0x5bd1);
    for (let i = 0; i < L.count; i++) {
      const u = rand() * 1.2 - 0.1, side = rand() < 0.5 ? -1 : 1, off = side * (0.5 + rand() * L.spread * 1.4), len = lerp(0.2, 0.6, rand()) * l;
      const cx = d.from.x + dx * u + nx * off, cy = d.from.y + dy * u + ny * off;
      g.moveTo(cx - ux * len / 2, cy - uy * len / 2).lineTo(cx + ux * len / 2, cy + uy * len / 2).stroke({ width: L.width * 1.5, color: ink, alpha: 0.9 });
    }
  }

  destroy() {
    this.gfx.destroy();
    this.impact.destroy();
  }
}

// The moment it cuts through: a flash of light along the line, flares at either end, mist
// rising off it (staggered from where it went to where it's coming), a shake and a hold.
export function oniBurst(world, from, to) {
  const O = R.oni, F = O.flash, M = O.mist, dx = to.x - from.x, dy = to.y - from.y, l = Math.hypot(dx, dy) || 1, a = Math.atan2(dy, dx);
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, long = l + 2 * O.slash.over;
  world.deathFx.flare(tex.mist, mid.x, mid.y, a, { time: F.time, w0: long * 0.8, h0: F.width * 0.4, w1: long * 1.15, h1: F.width, alpha: F.alpha, color0: 0xffffff, color1: O.neon });
  for (const at of [from, to]) world.flareAt(at, O.flare, O.neon);
  for (let i = 0; i < M.count; i++) {
    const u = (i + Math.random()) / M.count, off = (Math.random() * 2 - 1) * 0.5;
    world.deathFx.flare(tex.mist, from.x + dx * u - (dy / l) * off, from.y + dy * u + (dx / l) * off, Math.random() * TAU, {
      delay: u * 0.05, time: M.time, w0: M.size, h0: M.size, w1: M.grow, h1: M.grow, alpha: M.alpha, fade: 1.4, color0: 0xffffff, color1: M.color,
    });
  }
  world.camera.shakeAtLeast(O.shake);
  world.holdStill(O.hold);
}
