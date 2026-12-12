// The Shotgun aspect's blast, parry, shells, chain hook and icon. White hot cooling to amber and
// ember red; its shells and chain hook conjured out of white starlight.
import { seededRandom, lerp, clamp01, smoothStep01, TAU } from '../../../engine/math.js';
import { DEG, surface, rgba, polar, easeOut, glow, linear, radial, sparkle, space } from '../paint.js';
import { arcBlade, PARRY_ARC, PARRY_FRAMES, PARRY_PAD } from '../combat.js';
import { PLAYER } from '../../../data/player.js';

const FIRE = { white: '#ffffff', pale: '#ffe2b4', amber: '#ff9a3c', red: '#c8380e' };
const ASTRAL = { pale: '#dfe5ff', glow: '#8a9cff', deep: '#a58cff' };

// ---------------------------------------------------------------- the blast

// The blast's art: a square `size` across in world units, aiming along +x from the shot's origin
// (the player's centre), its left edge at x0 and the origin halfway down it. The mesh it's drawn
// on (ShotgunAspect.blastFan) is a fan `fan` long, `fanDeg` either side, from `apex`. It fills
// the cone the shot strikes (`reach`, `halfDeg`: data/aspects.js) to its edges, spilling a
// little past.
export const BLAST_ART = { size: 4.4, x0: -0.3, apex: -0.25, fanDeg: 50, fan: 3.2 };
const CONE = { reach: 2.4, halfDeg: 45, muzzle: 0.34 };

// A tongue of fire from `r0` to `r1` out along `a` (radians), `w` wide at its fattest, which is
// `peak` of the way along it, and pointed at both ends.
function tongue(a, r0, r1, w, peak = 0.62) {
  const c = Math.cos(a), s = Math.sin(a), at = (r, o) => [c * r - s * o, s * r + c * o];
  const m = lerp(r0, r1, peak), h = w / 2, path = new Path2D();
  path.moveTo(...at(r0, 0));
  path.bezierCurveTo(...at(lerp(r0, m, 0.5), h * 0.5), ...at(lerp(r0, m, 0.8), h), ...at(m, h));
  path.bezierCurveTo(...at(lerp(m, r1, 0.45), h), ...at(lerp(m, r1, 0.75), h * 0.25), ...at(r1, 0));
  path.bezierCurveTo(...at(lerp(m, r1, 0.75), -h * 0.25), ...at(lerp(m, r1, 0.45), -h), ...at(m, -h));
  path.bezierCurveTo(...at(lerp(r0, m, 0.8), -h), ...at(lerp(r0, m, 0.5), -h * 0.5), ...at(r0, 0));
  path.closePath();
  return path;
}

// The whole cone from `r0` out to a ragged front, `grow` × the reach.
function coneShape(r0, front, grow) {
  const path = new Path2D(), n = front.length - 1;
  path.moveTo(Math.cos(-CONE.halfDeg * DEG) * r0, Math.sin(-CONE.halfDeg * DEG) * r0);
  front.forEach((k, i) => {
    const a = lerp(-CONE.halfDeg, CONE.halfDeg, i / n) * DEG, r = CONE.reach * grow * k;
    path.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  });
  path.lineTo(Math.cos(CONE.halfDeg * DEG) * r0, Math.sin(CONE.halfDeg * DEG) * r0);
  path.closePath();
  return path;
}

// Goes off as one solid sheet of white fire filling the cone edge to edge, its front torn into
// points; then breaks into tongues that race outward and burn away from the muzzle up, over a
// glow still filling the whole cone, so all of what's struck stays readable to the end.
export function blastFrames(S = 440, count = 10) {
  const rand = seededRandom(1212), A = BLAST_ART;
  // The torn front: points and notches between them.
  const front = Array.from({ length: 41 }, (_, i) => (i % 2 ? lerp(1.02, 1.1, rand()) : lerp(0.88, 0.96, rand())));
  const tongues = Array.from({ length: 22 }, (_, i) => ({
    a: (lerp(-CONE.halfDeg, CONE.halfDeg, (i + 0.5) / 22) + lerp(-1, 1, rand())) * DEG,
    reach: lerp(0.9, 1.12, rand()), w: lerp(0.2, 0.34, rand()), late: rand() * 0.14,
  }));
  const flecks = Array.from({ length: 38 }, () => ({ a: lerp(-CONE.halfDeg, CONE.halfDeg, rand()) * DEG, r: lerp(0.45, 0.95, rand()), size: lerp(0.018, 0.045, rand()), late: rand() * 0.3 }));
  return Array.from({ length: count }, (_, i) => {
    const p = i / (count - 1), { c, ctx, px } = surface(S, S, S / A.size);
    ctx.translate(-A.x0, A.size / 2);

    // What's left glowing over the whole cone.
    const haze = 0.62 * (1 - p) ** 1.3, edge = coneShape(0.12, front.map((k) => lerp(k, 1, 0.5)), 1);
    const fire = (a) => radial(ctx, 0, 0, CONE.reach * 1.08, [rgba(FIRE.pale, a), rgba(FIRE.amber, a * 0.85), rgba(FIRE.red, a * 0.75)]);
    ctx.save();
    ctx.filter = `blur(${px * 0.045}px)`;
    ctx.fillStyle = fire(haze);
    ctx.fill(edge);
    ctx.restore();
    // Its outline, crisp: just how far the shot reaches.
    ctx.globalAlpha = 0.8 * (1 - p) ** 1.6;
    ctx.strokeStyle = fire(1);
    ctx.lineWidth = 0.035;
    ctx.stroke(edge);
    ctx.globalAlpha = 1;

    if (i < 2) {
      // The sheet of fire.
      const full = i ? 1.03 : 0.94, body = coneShape(0.1, front, full);
      glow(ctx, rgba(FIRE.amber, 1), px * 0.14, () => {
        ctx.fillStyle = radial(ctx, 0, 0, CONE.reach * 1.1, [FIRE.white, FIRE.white, FIRE.pale, FIRE.amber]);
        ctx.globalAlpha = i ? 0.9 : 1;
        ctx.fill(body);
      });
      ctx.globalAlpha = 1;
    }
    if (i > 0) {
      const burn = (i - 1) / (count - 2); // 0 … 1 from the sheet breaking up
      for (const T of tongues) {
        const t = clamp01((burn - T.late) / (1 - T.late));
        const r1 = CONE.reach * T.reach * lerp(0.94, 1.05, easeOut(t)), r0 = lerp(CONE.muzzle, r1 * 0.9, easeOut(t));
        const w = T.w * (1 - t) ** 0.8 * (r1 / CONE.reach);
        if (w < 0.012) continue;
        glow(ctx, rgba(FIRE.amber, 0.95), px * 0.07, () => {
          ctx.fillStyle = radial(ctx, 0, 0, r1, [FIRE.amber, t < 0.45 ? FIRE.pale : FIRE.amber, t < 0.6 ? FIRE.amber : FIRE.red]);
          ctx.fill(tongue(T.a, r0, r1, w));
        });
        if (t < 0.7) {
          ctx.fillStyle = rgba(FIRE.white, 1 - t / 0.7);
          ctx.fill(tongue(T.a, lerp(r0, r1, 0.08), lerp(r0, r1, 0.86), w * 0.5));
        }
      }
      for (const f of flecks) {
        const t = clamp01((burn - f.late) / (1 - f.late));
        const r = CONE.reach * f.r * lerp(0.85, 1.08, easeOut(t));
        sparkle(ctx, Math.cos(f.a) * r, Math.sin(f.a) * r, f.size * 2.4 * (1 - t), FIRE.pale, 1 - t * 0.5, f.a);
      }
    }
    return c;
  });
}

// ---------------------------------------------------------------- the parry

// Where the usual parry sweeps one blade round, this swings two barrels shut: a pair of thin
// bright rails closing in along the parry's arc from both ends, meeting in the middle with a
// star and a ring struck off it, then drawing in after them. Laid out and timed as parryFrames.
export function shotgunParryFrames(S = 256) {
  const { cx, cy, r } = PARRY_ARC, sweep = PLAYER.parry.look.sweepDeg, apart = 0.026;
  const rand = seededRandom(77);
  const sparks = Array.from({ length: 9 }, () => ({ a: lerp(-75, 75, rand()) * DEG, speed: lerp(0.1, 0.24, rand()), size: lerp(0.02, 0.042, rand()) }));
  return Array.from({ length: PARRY_FRAMES }, (_, j) => {
    const t = j / (PARRY_FRAMES - 1), { c, ctx, px } = surface(Math.round(S * (1 + 2 * PARRY_PAD)), undefined, S);
    ctx.translate(PARRY_PAD, PARRY_PAD);
    const head = sweep * (1 - smoothStep01(clamp01(t / 0.42))); // degrees off the middle
    const tail = sweep * (1 - smoothStep01(clamp01((t - 0.3) / 0.62)));
    const fade = 1 - smoothStep01(clamp01((t - 0.72) / 0.28)), shut = clamp01((t - 0.36) / 0.64);
    const mid = [cx + r, cy];

    if (shut > 0) {
      ctx.fillStyle = radial(ctx, ...mid, 0.24, [rgba(FIRE.pale, 0.7 * (1 - shut)), rgba(FIRE.amber, 0.3 * (1 - shut)), rgba(FIRE.amber, 0)]);
      ctx.fillRect(-PARRY_PAD, -PARRY_PAD, 1 + 2 * PARRY_PAD, 1 + 2 * PARRY_PAD);
    }
    ctx.globalAlpha = fade;
    if (tail - head > 0.8 || head < 0.8) {
      for (const side of [-1, 1]) for (const rail of [-1, 1]) {
        const from = side * Math.max(tail, head + 0.8), to = side * head;
        const blade = (width) => arcBlade({ cx, cy, r: r + rail * apart, from, to, width, profile: (s) => s ** 0.5 }, 40);
        glow(ctx, rgba(FIRE.amber, 0.95), px * 0.028, () => { ctx.fillStyle = FIRE.pale; ctx.fill(blade(0.03)); });
        ctx.fillStyle = FIRE.white;
        ctx.fill(blade(0.017));
      }
    }
    if (shut <= 0) {
      for (const side of [-1, 1]) sparkle(ctx, ...polar(cx, cy, side * head, r), 0.07, FIRE.white, 1, t * 3 * side);
    } else {
      // Shut: the star, two barrels' worth of ring rolling off it, and sparks thrown ahead.
      const s = 1 - easeOut(shut);
      ctx.globalAlpha = 1;
      glow(ctx, rgba(FIRE.amber, 1), px * 0.04, () => sparkle(ctx, ...mid, 0.05 + 0.15 * s, FIRE.white, 1 - shut * shut, shut * 0.6));
      ctx.globalAlpha = (1 - shut) ** 1.4;
      ctx.strokeStyle = FIRE.pale;
      ctx.lineWidth = lerp(0.016, 0.003, shut);
      for (const k of [1, 0.62]) {
        ctx.beginPath();
        ctx.ellipse(...mid, 0.085 * k * easeOut(shut) + 0.01, 0.17 * k * easeOut(shut) + 0.01, 0, 0, TAU);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      for (const q of sparks) {
        const d = q.speed * easeOut(shut);
        sparkle(ctx, mid[0] + Math.cos(q.a) * d, mid[1] + Math.sin(q.a) * d, q.size * (1 - shut), FIRE.pale, 1, q.a);
      }
    }
    return c;
  });
}

// ---------------------------------------------------------------- shells

// A shell lying along +x, its mouth to the right, conjured out of white starlight rather than
// made: a bright outline round a hull like thin glass, clear through the middle and clouding
// toward its edges, with stars in it, its base a band of solid light.
// Spent, it's paler and its mouth is coming apart into stardust.
export function shotgunShell(spent = false, S = 128) {
  const { c, ctx, px } = surface(S);
  const top = 0.32, h = 0.36, rimX = 0.09, baseX = 0.32, end = 0.9;
  const outline = new Path2D();
  outline.moveTo(rimX, top - 0.04);
  outline.lineTo(rimX + 0.08, top - 0.04);
  outline.lineTo(rimX + 0.08, top);
  outline.lineTo(end - 0.07, top);
  outline.quadraticCurveTo(end, top, end, top + 0.07);
  outline.lineTo(end, top + h - 0.07);
  outline.quadraticCurveTo(end, top + h, end - 0.07, top + h);
  outline.lineTo(rimX + 0.08, top + h);
  outline.lineTo(rimX + 0.08, top + h + 0.04);
  outline.lineTo(rimX, top + h + 0.04);
  outline.closePath();

  ctx.save();
  ctx.clip(outline);
  const clear = (a) => rgba('#ffffff', a);
  ctx.fillStyle = linear(ctx, 0, top, 0, top + h, [clear(0.7), clear(0.22), clear(0.04), clear(0.04), clear(0.16), clear(0.45)]);
  ctx.fillRect(baseX, 0, 1, 1);
  ctx.fillStyle = linear(ctx, rimX, 0, baseX, 0, [clear(1), clear(1), clear(0.85), clear(0.6)]);
  ctx.fillRect(0, 0, baseX, 1);
  ctx.restore();
  glow(ctx, rgba(ASTRAL.pale, 0.8), px * 0.05, () => {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.04;
    ctx.stroke(outline);
  });
  sparkle(ctx, 0.5, 0.56, 0.12, '#ffffff', 1, 0.2);
  sparkle(ctx, 0.7, 0.43, 0.16, '#ffffff', 1);
  if (spent) {
    // Its mouth worn away, the pieces drifting off.
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = linear(ctx, 0.5, 0, 0.92, 0, [rgba('#000000', 0.1), rgba('#000000', 0.45), '#000000']);
    ctx.fillRect(0.5, 0, 0.5, 1);
    ctx.restore();
    for (const [x, y, r] of [[0.8, 0.36, 0.1], [0.9, 0.52, 0.08], [0.78, 0.63, 0.09]]) sparkle(ctx, x, y, r, '#ffffff', 1, x);
  }
  return c;
}

// ---------------------------------------------------------------- the chain hook

// Something made of light: a white body shading to periwinkle along `light`, glowing.
function starlight(ctx, px, path, light) {
  ctx.fillStyle = linear(ctx, ...light, ['#ffffff', '#ffffff', ASTRAL.pale, ASTRAL.deep]);
  for (const blur of [0.09, 0.035]) glow(ctx, rgba(ASTRAL.glow, 1), px * blur, () => ctx.fill(path));
}

// The hook, its point to the right (the spot it bites, 0.85 along): a spearhead with two barbs
// swept back, on a shank ending in the eye its chain hangs from.
export function shotgunHook(S = 160) {
  const { c, ctx, px } = surface(S);
  const eye = new Path2D();
  eye.arc(0.23, 0.5, 0.105, 0, TAU);
  eye.arc(0.23, 0.5, 0.05, 0, TAU, true);
  starlight(ctx, px, eye, [0, 0.38, 0, 0.62]);
  const head = new Path2D();
  head.moveTo(0.94, 0.5);
  for (const s of [-1, 1]) {
    const y = (v) => 0.5 + s * v;
    const barb = [
      [0.8, y(0.075), 0.71, y(0.2)], [0.58, y(0.33), 0.3, y(0.345)], // out along the edge to the barb's tip
      [0.47, y(0.27), 0.53, y(0.15)], [0.555, y(0.085), 0.5, y(0.055)], // back in under it to the shank
    ];
    if (s < 0) {
      for (const q of barb) head.quadraticCurveTo(...q);
      head.lineTo(0.31, y(0.045));
    } else {
      // The same, the other way about.
      head.lineTo(0.31, y(0.045));
      head.lineTo(0.5, y(0.055));
      head.quadraticCurveTo(0.555, y(0.085), 0.53, y(0.15));
      head.quadraticCurveTo(0.47, y(0.27), 0.3, y(0.345));
      head.quadraticCurveTo(0.58, y(0.33), 0.71, y(0.2));
      head.quadraticCurveTo(0.8, y(0.075), 0.94, y(0));
    }
  }
  head.closePath();
  starlight(ctx, px, head, [0.5, 0.15, 0.62, 0.88]);
  // Deep space showing through its far barb, and stars in it.
  ctx.save();
  ctx.clip(head);
  ctx.fillStyle = radial(ctx, 0.62, 0.72, 0.24, [rgba('#5a3fc8', 0.75), rgba('#7a5cff', 0.4), rgba('#7a5cff', 0)]);
  ctx.fillRect(0, 0, 1, 1);
  ctx.restore();
  sparkle(ctx, 0.62, 0.7, 0.085, '#ffffff', 1, 0.3);
  sparkle(ctx, 0.86, 0.5, 0.13, '#ffffff', 1);
  return c;
}

// A link of its chain along +x: an oval ring, or (`side`) the same seen edge-on.
export function shotgunLink(side = false, S = 48) {
  const { c, ctx, px } = surface(S);
  const path = new Path2D();
  if (side) path.roundRect(0.1, 0.41, 0.8, 0.18, 0.09);
  else {
    path.ellipse(0.5, 0.5, 0.42, 0.28, 0, 0, TAU);
    path.ellipse(0.5, 0.5, 0.25, 0.115, 0, 0, TAU, true);
  }
  starlight(ctx, px, path, [0, 0.22, 0, 0.78]);
  return c;
}

// ---------------------------------------------------------------- icon

// The tones it's shaded in, from what faces the light to what's turned from it.
const TONE = { lit: '#ffffff', pale: '#dde4ff', shade: '#a7b5f6', dim: '#7484d2', dark: '#1a2054' };

// The outline round `pts`, always the same way about (so that many laid together fill solid).
function hull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => list.reduce((h, q) => {
    while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (q[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (q[0] - h.at(-2)[0]) <= 0) h.pop();
    h.push(q);
    return h;
  }, []).slice(0, -1);
  return [...half(p), ...half(p.reverse())];
}
function shapeOf(...outlines) {
  const path = new Path2D();
  for (const pts of outlines) {
    pts.forEach((q, i) => (i ? path.lineTo(...q) : path.moveTo(...q)));
    path.closePath();
  }
  return path;
}

// A smooth curve through `pts`, as n + 1 points.
function curveThrough(pts, n) {
  const at = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  return Array.from({ length: n + 1 }, (_, k) => {
    const u = (k / n) * (pts.length - 1), i = Math.min(Math.floor(u), pts.length - 2), t = u - i, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    return b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3));
  });
}

// A double-barreled shotgun in white starlight, coming up at the viewer out of the bottom left,
// its chain hook slung under the barrels. Set out in space (x along the barrels from the breech, y
// up, z toward its near side) and seen in perspective, but each part painted as one plain shape
// in a few tones, parted from the next by the dark between them.
export function shotgunIcon(S = 256) {
  const { c, ctx, px } = surface(S);
  space(ctx, seededRandom(27), {
    core: '#0d1233', edge: '#02030a', stars: 26,
    nebulae: [[0.55, 0.42, 0.46, '#4a5cff', 0.22], [0.74, 0.24, 0.28, '#b4c2ff', 0.14]],
  });
  ctx.fillStyle = radial(ctx, 0.56, 0.42, 0.46, [rgba('#dfe5ff', 0.24), rgba('#8a9cff', 0.1), rgba('#8a9cff', 0)]);
  ctx.fillRect(0, 0, 1, 1);

  // Where a point of it is on the tile, and how big a unit is there: rolled about its barrels to
  // show their tops, its muzzles swung toward the viewer, then tilted up the tile.
  const CAM = { at: [0.25, -0.2], roll: 0.46, yaw: 0.6, tilt: 0.77, far: 4.8, scale: 0.308, middle: [0.5, 0.52] };
  const [cr, sr, cy, sy, ct, st] = [CAM.roll, CAM.yaw, CAM.tilt].flatMap((a) => [Math.cos(a), Math.sin(a)]);
  const see = ([x, y, z]) => {
    x -= CAM.at[0]; y -= CAM.at[1];
    const y1 = y * cr - z * sr, z1 = y * sr + z * cr, x2 = x * cy - z1 * sy, k = (CAM.scale * CAM.far) / (CAM.far - x * sy - z1 * cy);
    return [CAM.middle[0] + (x2 * ct - y1 * st) * k, CAM.middle[1] - (x2 * st + y1 * ct) * k, k];
  };
  const ringOf = (x, y, z, r, n = 40) => Array.from({ length: n }, (_, i) => see([x, y + Math.sin((i / n) * TAU) * r, z + Math.cos((i / n) * TAU) * r]));

  // Laid out to fill the tile, then painted SIZE as big about its middle.
  const SIZE = 0.7, MID = [0.53, 0.49], placed = ([x, y]) => [0.5 + (x - MID[0]) * SIZE, 0.5 + (y - MID[1]) * SIZE];
  const layer = surface(S), g = layer.ctx, GAP = 0.012;
  g.translate(...placed([0, 0]));
  g.scale(SIZE, SIZE);
  const erase = (draw) => { g.save(); g.globalCompositeOperation = 'destination-out'; draw(); g.restore(); };
  const part = (path, tone, gap = GAP) => {
    if (gap) erase(() => { g.lineWidth = gap * 2; g.stroke(path); g.fill(path); });
    g.fillStyle = tone;
    g.fill(path);
  };
  // Tones across something round running from a to b (in space), r round, light side first.
  const ROUND = [TONE.pale, TONE.lit, TONE.lit, TONE.pale, TONE.shade, TONE.dim, TONE.shade];
  const round = (a, b, r, tones = ROUND) => {
    const [x0, y0, k0] = see(a), [x1, y1, k1] = see(b), l = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / l, ny = (x1 - x0) / l, w = (r * (k0 + k1)) / 2;
    const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
    return linear(g, mx - nx * w, my - ny * w, mx + nx * w, my + ny * w, tones);
  };
  const tube = (x0, x1, y, z, r0, r1 = r0, tones = ROUND, gap = GAP) => part(shapeOf(hull([...ringOf(x0, y, z, r0), ...ringOf(x1, y, z, r1)])), round([x0, y, z], [x1, y, z], (r0 + r1) / 2, tones), gap);
  // Something round bending along `pts`, size(t) round.
  const bend = (pts, size, tone, gap = GAP) => {
    const balls = pts.map((p, i) => { const [x, y, k] = see(p), r = size(i / (pts.length - 1)) * k; return Array.from({ length: 20 }, (_, j) => [x + Math.cos((j / 20) * TAU) * r, y + Math.sin((j / 20) * TAU) * r]); });
    const path = shapeOf(...balls.slice(1).map((b, i) => hull([...balls[i], ...b])));
    part(path, tone, gap);
    return path;
  };

  const L = 1.75, R = 0.2, Z = 0.205, Y = -0.64;
  // The fore-end under the barrels, and the trigger guard.
  part(shapeOf(hull([0.02, 1.05].flatMap((x) => Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * TAU; return see([x, -0.23 + Math.sin(a) * 0.2, Math.cos(a) * 0.32]); })))), round([0, -0.24, 0], [1, -0.24, 0], 0.22, [TONE.pale, TONE.shade, TONE.dim, '#5a69b8']));
  bend(curveThrough([[0.02, -0.24, 0], [-0.01, -0.45, 0], [-0.16, -0.57, 0], [-0.38, -0.55, 0], [-0.54, -0.42, 0], [-0.6, -0.24, 0]], 24), () => 0.034, linear(g, 0.36, 0.76, 0.5, 0.66, [TONE.shade, TONE.pale]));
  bend(curveThrough([[-0.27, -0.2, 0], [-0.31, -0.34, 0], [-0.25, -0.45, 0]], 8), (t) => lerp(0.04, 0.024, t), TONE.shade);

  // The grip, sweeping down and away to the cap on its butt.
  const spine = curveThrough([[-0.4, -0.06, 0], [-0.68, -0.05, 0], [-1.02, -0.18, 0], [-1.37, -0.5, 0], [-1.63, -0.95, 0]], 26);
  const slice = (i, grow = 0) => {
    const p = spine[i], q = spine[Math.min(26, i + 1)], o = spine[Math.max(0, i - 1)], l = Math.hypot(q[0] - o[0], q[1] - o[1]), n = [-(q[1] - o[1]) / l, (q[0] - o[0]) / l], t = i / 26;
    const w = lerp(0.3, 0.2, smoothStep01(t * 2)) + 0.03 * smoothStep01(t * 2.5 - 1.5) + grow, h = lerp(0.25, 0.2, smoothStep01(t * 2)) + 0.05 * smoothStep01(t * 2 - 1) + grow;
    return Array.from({ length: 36 }, (_, j) => { const a = (j / 36) * TAU, s = Math.sin(a) * h; return see([p[0] + n[0] * s, p[1] + n[1] * s, Math.cos(a) * w]); });
  };
  const swept = (from, to, grow) => shapeOf(...Array.from({ length: to - from }, (_, i) => hull([...slice(from + i, grow), ...slice(from + i + 1, grow)])));
  part(swept(23, 26, 0.03), linear(g, 0.2, 0.9, 0.39, 0.86, [TONE.pale, TONE.lit, TONE.lit, TONE.pale, TONE.shade]));
  part(swept(2, 23, 0), linear(g, 0.22, 0.8, 0.4, 0.76, [TONE.pale, '#c3cdfc', TONE.shade, TONE.dim, '#6474c4']));

  // The breech block: its top to the light, its near side a tone down with a star cut in it, its
  // back turned away.
  const B = { x0: -0.46, x1: 0.06, y0: -0.31, y1: 0.24, z: 0.45 }, e = 0.07;
  const corner = (x, y, z) => see([x, y, z]);
  const all = [B.x0, B.x1].flatMap((x) => [[B.y0, B.z - e], [B.y0 + e, B.z], [B.y1 - e, B.z], [B.y1, B.z - e], [B.y1, -B.z + e], [B.y1 - e, -B.z], [B.y0, -B.z]].map(([y, z]) => corner(x, y, z)));
  part(shapeOf(hull(all)), TONE.lit);
  const face = (x0, x1, a, b) => shapeOf(hull([corner(x0, ...a), corner(x1, ...a), corner(x0, ...b), corner(x1, ...b)]));
  const [tl, bl] = [see([B.x0, B.y1, B.z]), see([B.x0, B.y0, B.z])];
  part(face(B.x0, B.x1, [B.y1 - e, B.z], [B.y0 + e, B.z]), linear(g, tl[0], tl[1], bl[0], bl[1], [TONE.pale, '#c6d0ff', TONE.shade]), 0);
  part(face(B.x0, B.x1, [B.y0 + e, B.z], [B.y0, B.z - e]), TONE.dim, 0);
  part(shapeOf(hull(all.slice(7))), TONE.dim, 0); // its front, round the barrels
  const points = Array.from({ length: 33 }, (_, i) => { const a = (i / 32) * TAU, r = 0.2 * (Math.abs(Math.cos(a)) ** 0.55 + Math.abs(Math.sin(a)) ** 0.55) ** (-1 / 0.55) ; return see([-0.215 + Math.cos(a) * r, -0.035 + Math.sin(a) * r, B.z]); });
  erase(() => g.fill(shapeOf(points)));

  // The barrels, the far one first: each with a collar at its mouth, and a way down into it.
  for (const z of [-Z, Z]) {
    tube(0.04, L - 0.16, 0, z, R);
    tube(L - 0.17, L, 0, z, R * 1.16);
    part(shapeOf(ringOf(L, 0, z, R * 1.16)), linear(g, ...see([L, 0.2, z]).slice(0, 2), ...see([L, -0.2, z]).slice(0, 2), [TONE.lit, TONE.lit, TONE.pale]), 0);
    const mouth = shapeOf(ringOf(L, 0, z, R * 0.82));
    part(mouth, linear(g, ...see([L, 0.15, z]).slice(0, 2), ...see([L, -0.15, z]).slice(0, 2), [TONE.dark, '#3d4a98', TONE.dim]), 0);
    g.save();
    g.clip(mouth);
    part(shapeOf(ringOf(L - 0.2, 0, z, R * 0.82)), '#070a1e', 0);
    g.restore();
  }

  // The hook: four claws swept back from its point, and the shank it's held by in its launcher.
  const claw = (deg, tone) => {
    const a = deg * DEG, p = (x, d) => [x, Y + Math.sin(a) * d, Math.cos(a) * d];
    bend(curveThrough([p(1.4, 0.02), p(1.39, 0.17), p(1.28, 0.29), p(1.12, 0.35), p(0.96, 0.35)], 18), (t) => lerp(0.074, 0.006, t ** 1.6), tone);
  };
  claw(206, TONE.dim); claw(116, TONE.pale);
  tube(0.85, 1.36, Y, 0, 0.045);
  const bright = linear(g, 0.72, 0.3, 0.9, 0.52, [TONE.lit, TONE.lit, TONE.pale, TONE.shade]);
  claw(296, bright); claw(26, bright);
  part(shapeOf(hull([...ringOf(1.34, Y, 0, 0.1), see([1.7, Y, 0])])), round([1.34, Y, 0], [1.7, Y, 0], 0.07, [TONE.lit, TONE.lit, TONE.pale, TONE.shade, TONE.dim]));
  tube(0.16, 0.86, Y, 0, 0.1);
  tube(0.84, 0.97, Y, 0, 0.128);
  part(shapeOf(ringOf(0.97, Y, 0, 0.128)), TONE.pale, 0);
  part(shapeOf(ringOf(0.97, Y, 0, 0.078)), TONE.dark, 0);
  tube(0.95, 1.12, Y, 0, 0.045, 0.045, ROUND, 0);

  // The chain from under its mouth, looping back to the guard: links face on and edge on by turns.
  const hang = curveThrough([[0.91, Y - 0.14, 0], [0.8, Y - 0.42, 0], [0.48, Y - 0.6, 0], [0.16, Y - 0.46, 0], [-0.02, Y - 0.07, 0]], 160), run = [0], links = 8;
  for (let i = 1; i < hang.length; i++) run.push(run[i - 1] + Math.hypot(hang[i][0] - hang[i - 1][0], hang[i][1] - hang[i - 1][1]));
  const along = (k) => hang[run.findIndex((d) => d >= Math.min(1, k / links) * run.at(-1) - 1e-9)];
  for (let k = 0; k < links; k++) {
    const a = along(k), b = along(k + 1), m = a.map((v, i) => (v + b[i]) / 2), t = [(b[0] - a[0]) / 2, (b[1] - a[1]) / 2], l = Math.hypot(...t);
    const out = k % 2 ? [0, 0, 1] : [-t[1] / l, t[0] / l, 0], reach = (l + 0.032) / l;
    const path = shapeOf(Array.from({ length: 28 }, (_, i) => { const q = (i / 28) * TAU; return see([m[0] + t[0] * Math.cos(q) * reach + out[0] * Math.sin(q) * 0.068, m[1] + t[1] * Math.cos(q) * reach + out[1] * Math.sin(q) * 0.068, out[2] * Math.sin(q) * 0.068]); }));
    erase(() => { g.lineWidth = 0.028; g.stroke(path); });
    g.strokeStyle = k % 2 ? TONE.shade : TONE.pale;
    g.lineWidth = 0.0145;
    g.stroke(path);
  }

  for (const [blur, a] of [[0.09, 0.7], [0.03, 0.5]]) glow(ctx, rgba('#9aabff', a), px * blur, () => ctx.drawImage(layer.c, 0, 0, 1, 1));
  sparkle(ctx, ...placed(see([1.69, Y, 0])), 0.04, '#ffffff', 1);
  return c;
}
