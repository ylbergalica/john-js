// Dev-only ruler, switched on from the dev menu (U): a grid of world units over everything,
// the same squares walls are built on. While the left mouse button is held, a line from the player's
// middle to the cursor with a notch at every whole unit, the squares it crosses lit, and
// how many units long it is beside the cursor.
import { Graphics } from 'pixi.js';
import { h, DomWriter } from './dom.js';
import { devFlags } from '../game/devFlags.js';

const COLOR = 0x7fd4ff;

export class DevRuler {
  constructor(root, scene) {
    this.scene = scene;
    this.dom = new DomWriter();
    this.g = new Graphics();
    scene.world.layers.fx.addChild(this.g);
    this.label = h('div', { class: 'dev-ruler hidden' });
    root.append(this.label);
  }

  update(alpha) {
    const g = this.g, { world, input, summary } = this.scene, cam = world.camera;
    const on = devFlags.ruler && !summary, p = on && input.held.has('Mouse0') ? world.livePlayer : null;
    g.clear();
    g.visible = on;
    this.dom.set(this.label, 'hidden', !p);
    if (!on) return;

    const px = 1 / cam.ppu, r = cam.viewRect(); // px: a screen pixel, in units
    for (let x = Math.ceil(r.x0); x <= r.x1; x++) g.moveTo(x, r.y0).lineTo(x, r.y1);
    for (let y = Math.ceil(r.y0); y <= r.y1; y++) g.moveTo(r.x0, y).lineTo(r.x1, y);
    g.stroke({ width: px, color: COLOR, alpha: 0.22 });
    if (!p) return;

    const { mouse } = input, a = p.body.lerpPos(alpha), b = cam.screenToWorld(mouse.x, mouse.y);
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    for (const c of crossed(a, b)) g.rect(c.x, c.y, 1, 1);
    g.fill({ color: COLOR, alpha: 0.2 }).stroke({ width: px, color: COLOR, alpha: 0.6 });
    g.moveTo(a.x, a.y).lineTo(b.x, b.y);
    for (let i = 1; i <= d; i++) { // a notch across the line
      const x = a.x + (dx / d) * i, y = a.y + (dy / d) * i, nx = (-dy / d) * 0.14, ny = (dx / d) * 0.14;
      g.moveTo(x - nx, y - ny).lineTo(x + nx, y + ny);
    }
    g.stroke({ width: px * 2, color: 0xffffff, alpha: 0.9 });
    g.circle(b.x, b.y, px * 4).fill({ color: 0xffffff });
    this.dom.set(this.label, 'text', d.toFixed(2));
    this.label.style.transform = `translate(${mouse.x}px, ${mouse.y}px) translate(-50%, calc(-100% - 14px))`;
  }

  destroy() {
    this.g.destroy();
    this.label.remove();
  }
}

// The unit squares the line from `a` to `b` passes through, by their top left corners.
function crossed(a, b) {
  const cuts = [0, 1]; // how far along it crosses each grid line
  for (const k of ['x', 'y']) {
    const lo = Math.min(a[k], b[k]), hi = Math.max(a[k], b[k]);
    for (let n = Math.ceil(lo); n < hi; n++) cuts.push((n - a[k]) / (b[k] - a[k]));
  }
  cuts.sort((m, n) => m - n);
  const cells = [];
  for (let i = 1; i < cuts.length; i++) {
    if (cuts[i] - cuts[i - 1] < 1e-9) continue;
    const t = (cuts[i] + cuts[i - 1]) / 2;
    cells.push({ x: Math.floor(a.x + (b.x - a.x) * t), y: Math.floor(a.y + (b.y - a.y) * t) });
  }
  return cells;
}
