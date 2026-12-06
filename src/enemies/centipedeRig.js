// The Centipede drawn every frame (centipedeBody.js; tuning in CENTIPEDE): its whole body
// along the way its head went (enemy.crawler), lit in 3D, rolling up onto walls, a soft shadow
// under each segment on the floor. What's inside a wall (an Ambush) is drawn under the floor,
// dim, seen only through the walls, the outline swelling over it. Its view's sprites stay
// hidden: they're only its silhouette, for its hit flash and death. Cosmetic; where it can be
// struck is its crawl's (outline).
import { Graphics, Sprite } from 'pixi.js';
import { CENTIPEDE as C } from '../data/config.js';
import { clamp01, smoothStep01, TAU } from '../engine/math.js';
import { tex } from '../render/assets.js';
import { clearGraphics } from '../render/fx.js';
import { antennaPts, frames, paintBody } from './centipedeBody.js';

const MARGIN = 5; // tiles round it past which it's off screen (its legs and feelers reach out)

// Draws into a Graphics.
class Painter {
  constructor(g) { this.g = g; }
  poly(pts, color, alpha) { if (alpha > 0.003) this.g.poly(pts).fill({ color, alpha }); }
  dot(x, y, r, color, alpha) { if (alpha > 0.003) this.g.circle(x, y, r).fill({ color, alpha }); }
}

export class CentipedeRig {
  constructor(enemy) {
    this.enemy = enemy;
    const w = enemy.world;
    for (const s of [enemy.voidSprite, enemy.outline, enemy.stars?.container]) if (s) s.renderable = false;
    this.g = new Graphics();
    w.layers.enemies.addChild(this.g);
    this.ghost = new Graphics();
    this.ghost.alpha = C.ghost;
    w.levelView.under.addChild(this.ghost);
    this.out = new Painter(this.g);
    this.inWall = new Painter(this.ghost);
    this.shadows = Array.from({ length: C.segments }, () => {
      const s = new Sprite(tex.mist);
      s.anchor.set(0.5);
      s.tint = 0x000000;
      w.layers.telegraphs.addChild(s);
      return s;
    });
    this.gape = C.fangs.rest;
    this.flashing = false;
    this.trails = new Map([[1, []], [-1, []]]); // antenna side → [{ at, tip, mid }], for its smears
  }

  get world() { return this.enemy.world; }

  // How far its fangs should spread, 0…1.
  wantGape(now) {
    const e = this.enemy;
    if (e.dying) return 0.6 + 0.4 * Math.sin(now * 23) ** 2;
    if (e.stunned) return 0.45;
    let g = C.fangs.rest;
    for (const a of e.abilities.values()) g = Math.max(g, a.gapeWant?.(now) ?? 0);
    return g;
  }

  // How hot each segment burns just now (0…1): as its attack says (`heatAt(i, now, k)`, k the
  // wind-up's glow), or near its head as it winds up.
  heat(now) {
    const e = this.enemy, t = e.attackFx.tint, k = t.visible ? Math.min(1, t.alpha * 1.4) : 0;
    if (e.dying) return null;
    let by = null;
    for (const a of e.abilities.values()) if (a.phase === 'windup' || a.phase === 'active') by = a;
    if (by?.heatAt) return (i) => by.heatAt(i, now, k);
    return k > 0 ? (i) => k * Math.max(0, 1 - i / C.neck) : null;
  }

  render(now, dt) {
    const e = this.enemy, cr = e.crawler, v = e.view;
    this.gape += (this.wantGape(now) - this.gape) * (1 - Math.exp(-dt * 18));
    const pts = cr.segments(v.position.x, v.position.y);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) {
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
    }
    const view = this.world.camera.viewRect(2), seen = x1 + MARGIN >= view.x0 && x0 - MARGIN <= view.x1 && y1 + MARGIN >= view.y0 && y0 - MARGIN <= view.y1;
    clearGraphics(this.g);
    clearGraphics(this.ghost);
    this.g.visible = this.ghost.visible = seen;
    if (!seen) { for (const s of this.shadows) s.visible = false; return; }
    const F = frames(pts, v.rotation);
    this.drawShadows(F);
    this.swell(F);
    const dying = e.dying ? smoothStep01((now - e.dying.at) / C.curl.time) : 0;
    const heat = this.heat(now);
    paintBody(F, (i) => (F[i].d < -0.15 ? this.inWall : this.out), {
      time: now,
      gait: cr.gait,
      stride: clamp01(cr.speed / 1.5) * (1 - dying),
      gape: this.gape,
      flash: this.flashing ? 1 : 0,
      heat,
      bristle: cr.bristle > 0.01 ? (i) => cr.bristle * (0.75 + 0.25 * Math.sin(now * 5 - i * 0.5)) : null, // a slow ripple down it
      leg: (i, side) => cr.legPose(i, side, now),
      fold: (i, side) => cr.foldAt(i, side, now),
      antenna: (sd) => cr.antennaPose(sd, now),
      curl: dying,
      rear: cr.rear,
    });
    this.drawSmears(F, now);
  }

  // Over where each antenna an attack's swinging has just been (C.smear): its outer part's
  // places over the last moments, one flat see-through fill, tapering to a point at the oldest.
  drawSmears(F, now) {
    const S = C.smear, cr = this.enemy.crawler;
    for (const [sd, T] of this.trails) {
      const pose = cr.smearing(sd, now) ? cr.antennaPose(sd, now) : null;
      if (pose && !(T.length && T[T.length - 1].at >= now)) {
        const pts = antennaPts(F[0], sd, { time: now, antenna: () => pose });
        T.push({ at: now, tip: pts[pts.length - 1], mid: pts[Math.round((pts.length - 1) * S.inner)] });
      }
      while (T.length && now - T[0].at > S.life) T.shift();
      if (T.length < 2 || !this.g.visible) continue;
      const out = [], back = [], n = T.length - 1;
      T.forEach((q, i) => {
        const w = smoothStep01(i / n / S.tail);
        out.push(q.tip[0], q.tip[1]);
        back.unshift(q.tip[0] + (q.mid[0] - q.tip[0]) * w, q.tip[1] + (q.mid[1] - q.tip[1]) * w);
      });
      const fade = pose ? 1 : 1 - clamp01((now - T[n].at) / S.life);
      this.out.poly([...out, ...back], S.color, S.alpha * fade);
    }
  }

  // A soft shadow under each segment on the floor, falling further off it the higher it is.
  drawShadows(F) {
    const S = C.shadow;
    F.forEach((f, i) => {
      const s = this.shadows[i], a = S.alpha * (1 - f.r) * (f.d > 0 ? 1 : 0);
      s.visible = a > 0.01;
      if (!s.visible) return;
      const o = S.drop + f.c[2] * S.rise;
      s.position.set(f.c[0] + o * S.off[0], f.c[1] + o * S.off[1]);
      s.rotation = Math.atan2(f.t[1], f.t[0]);
      s.width = C.spacing * S.size[1] * 2;
      s.height = f.W * S.size[0] * 2;
      s.alpha = a;
    });
  }

  // Where it runs in the wall under the outline, the outline swells out over it.
  swell(F) {
    const lv = this.world.levelView;
    for (let i = 0; i < F.length; i += 4) if (F[i].d < -0.05 && F[i].d > -1.2) lv.swell(F[i].c[0], F[i].c[1], 0.1);
  }

  setFlash(on) { this.flashing = on; }

  // Sparks all along it as it bursts (Enemy.burst), with the usual burst at its head.
  onDeath() {
    const e = this.enemy, cr = e.crawler, color = e.hitColor, F = frames(cr.segments(e.body.pos.x, e.body.pos.y), e.body.rotation);
    for (let i = 0; i < F.length; i += C.deathEvery) if (F[i].d > -0.15) this.world.effects.burst(F[i].c[0], F[i].c[1], Math.random() * TAU, { ...C.deathSparks, color });
  }

  destroy() {
    this.g.destroy();
    this.ghost.destroy();
    for (const s of this.shadows) s.destroy();
  }
}
