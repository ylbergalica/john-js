// The Centipede's body in 3D (tuning in CENTIPEDE), worked out from points along its spine
// and drawn through a painter (poly, line, dot), so the game (centipedeRig.js) and its
// portrait draw it the same way. Each segment is an elliptic ring standing on the floor; by
// a wall it rolls up onto it, its back turned out, seen side on, its legs hooked over the
// rim. Seen from straight above: what faces away is culled, the rest sorted back to front.
import { CENTIPEDE as C } from '../data/effects.js';
import { clamp01, lerp, smoothStep01, TAU } from '../engine/math.js';

const N = C.segments;
const sstep = (a, b, x) => smoothStep01((x - a) / (b - a));
const nrm3 = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
const LV = nrm3(...C.light), HV = nrm3(LV[0], LV[1], LV[2] + 1);

// Half its width across at segment `i` (0 its head).
export function widthOf(i) {
  const D = C.width;
  if (i === 0) return D.head;
  const k = i / (N - 1);
  return D.base + D.swell * Math.sin(Math.min(1, k * D.swellBy) * Math.PI / 2) - D.taper * Math.max(0, k - D.taperFrom) / (1 - D.taperFrom);
}

// How far it's rolled onto a wall, 0…1, `d` from the wall's face (less than 0: inside it).
export function rollOf(d) {
  const R = C.roll;
  return d >= 0 ? 1 - sstep(R.near, R.far, d) : 1 - clamp01(-d / R.sink);
}

// Where the wall nearest (x, y) is: `d` from its face (less than 0 inside it, that far from the
// floor), and the way out of it, unit (nx, ny). Past `reach`, no wall: d Infinity.
export function wallInfo(physics, x, y, reach = C.roll.far + 0.2) {
  const cx = Math.floor(x), cy = Math.floor(y);
  if (physics.isWall(cx, cy)) {
    let best = null, bd = Infinity;
    for (let ty = cy - 2; ty <= cy + 2; ty++) {
      for (let tx = cx - 2; tx <= cx + 2; tx++) {
        if (physics.isWall(tx, ty)) continue;
        const px = Math.max(tx, Math.min(x, tx + 1)), py = Math.max(ty, Math.min(y, ty + 1)), d = (px - x) ** 2 + (py - y) ** 2;
        if (d < bd) { bd = d; best = { x: px, y: py }; }
      }
    }
    if (!best) return { d: -2.5, nx: 0, ny: 0 };
    const dx = best.x - x, dy = best.y - y, l = Math.hypot(dx, dy) || 1e-6;
    return { d: -l, nx: dx / l, ny: dy / l };
  }
  const p = physics.wallPoint(x, y, reach);
  if (!p) return { d: Infinity, nx: 0, ny: 0 };
  const dx = x - p.x, dy = y - p.y, l = Math.hypot(dx, dy) || 1e-6;
  return { d: l, nx: dx / l, ny: dy / l };
}

// A small fixed random per segment and slot, the same every time.
const hash = (i, k) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
// Its star specks: per segment, { a (along it, of its length), th (round it), tw (twinkle phase) }.
export const SPECKS = Array.from({ length: N }, (_, i) => Array.from({ length: C.specks.count }, (_, k) => ({
  a: (hash(i, k) - 0.5) * 0.6, th: 0.3 + hash(i, k + 9) * 2.5, tw: hash(i, k + 17) * TAU,
})));
const HUES = Array.from({ length: N }, (_, i) => hash(i, 41));

// Each segment's frame. pts: [{ x, y, d, nx, ny, lift }] head first (`d`, `nx`, `ny` as
// wallInfo gives; `lift` raising it off the floor); headAngle: the way its head faces.
// → [{ c: [x, y, z], t, u, n, r, W, H, d }]: its middle, its unit axes (t along it toward its
// head, u its back, n across it), how far it's rolled, half its width and depth.
export function frames(pts, headAngle) {
  const out = [], n = pts.length;
  // Wall normals and rolls, smoothed between neighbours (a corner flips the nearest wall).
  const sm = pts.map((p, i) => {
    let nx = 0, ny = 0, r = 0, w = 0;
    for (let j = Math.max(0, i - 1); j <= Math.min(n - 1, i + 1); j++) {
      const q = pts[j], k = j === i ? 2 : 1;
      nx += q.nx * k; ny += q.ny * k; r += rollOf(q.d) * k; w += k;
    }
    const l = Math.hypot(nx, ny);
    return { nx: l > 1e-6 ? nx / l : 0, ny: l > 1e-6 ? ny / l : 0, r: r / w };
  });
  for (let i = 0; i < n; i++) {
    let tx, ty;
    if (i === 0) { tx = Math.cos(headAngle); ty = Math.sin(headAngle); }
    else {
      const a = pts[i - 1], b = pts[Math.min(n - 1, i + 1)];
      tx = a.x - b.x; ty = a.y - b.y;
      const l = Math.hypot(tx, ty) || 1;
      tx /= l; ty /= l;
    }
    const { nx, ny, r } = sm[i], th = (r * Math.PI) / 2;
    let u0 = nx * Math.sin(th), u1 = ny * Math.sin(th), u2 = Math.cos(th);
    const dot = u0 * tx + u1 * ty;
    [u0, u1, u2] = nrm3(u0 - dot * tx, u1 - dot * ty, u2);
    const lift = pts[i].lift ?? 0, grow = 1 + lift * C.rearGrow * (1 - r); // nearer the eye, raised
    const W = widthOf(i) * grow, H = W * C.depth, z = (H + lift) * (1 - r);
    out.push({ c: [pts[i].x, pts[i].y, z], t: [tx, ty, 0], u: [u0, u1, u2], n: [ty * u2, -tx * u2, tx * u1 - ty * u0], r, W, H, d: pts[i].d });
  }
  return out;
}

// Half of how wide segment frame `f` shows across the screen, square to its length.
export function screenHalfWidth(f) {
  const px = -f.t[1], py = f.t[0];
  return Math.hypot(f.W * (f.n[0] * px + f.n[1] * py), f.H * (f.u[0] * px + f.u[1] * py));
}

const add = (c, ...v) => {
  const o = [c[0], c[1], c[2]];
  for (const [vec, k] of v) { o[0] += vec[0] * k; o[1] += vec[1] * k; o[2] += vec[2] * k; }
  return o;
};
const rgb = (r, g, b) => (Math.min(255, Math.max(0, r | 0)) << 16) | (Math.min(255, Math.max(0, g | 0)) << 8) | Math.min(255, Math.max(0, b | 0));
const mix = (a, b, k) => {
  if (k <= 0) return a;
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255, br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return rgb(ar + (br - ar) * k, ag + (bg - ag) * k, ab + (bb - ab) * k);
};

// A quadratic curve A → B → D as `k` + 1 points.
function curve(A, B, D, k) {
  const out = [];
  for (let j = 0; j <= k; j++) {
    const q = j / k, a = (1 - q) * (1 - q), b = 2 * q * (1 - q), d = q * q;
    out.push([A[0] * a + B[0] * b + D[0] * d, A[1] * a + B[1] * b + D[1] * d]);
  }
  return out;
}

// A strip along `pts` tapering from w0 to w1 across, as one polygon (flat x, y list).
function ribbon(pts, w0, w1) {
  const n = pts.length, left = [], right = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1, w = lerp(w0, w1, i / (n - 1)) / 2;
    dx /= l; dy /= l;
    left.push(pts[i][0] - dy * w, pts[i][1] + dx * w);
    right.push(pts[i][0] + dy * w, pts[i][1] - dx * w);
  }
  const out = left;
  for (let i = n - 1; i >= 0; i--) out.push(right[i * 2], right[i * 2 + 1]);
  return out;
}

// Draws the body. F: frames(...), head first. paint(i): the painter for segment i ({ poly(flat,
// color, alpha), dot(x, y, r, color, alpha) }), or null to leave it out. s: the moment's look:
//   time, gait (leg phase), stride (0…1, how high its feet lift), gape (0…1, its fangs open),
//   flash (0…1, white), heat(i) (0…1 toward C.heat),
//   leg(i, side) → null or { aim: { x, y } unit, k 0…1, reach, shed 0…1, thick (× as thick) }, fold(i, side) (0…1,
//   that leg curled up), curl (0…1, dying), rear (0…1, its head raised),
//   antenna(side) → null or an antenna's pose (see antennaPts).
export function paintBody(F, paint, s) {
  const n = F.length;
  const tone = (col, i) => mix(mix(col, C.heat, (s.heat?.(i) ?? 0) * C.heatAlpha), 0xffffff, (s.flash ?? 0) * C.flash);
  // Its tail feelers, under everything.
  {
    const i = n - 1, f = F[i], p = paint(i);
    if (p && n > 2) {
      const bt = [-f.t[0], -f.t[1], 0];
      for (const sd of [-1, 1]) paintFeeler(p, feelerPts(add(f.c, [bt, 0.2], [f.n, sd * 0.14]), bt, sd, f, C.feelers.tail.length, C.feelers.tail.spread, 0, sd * 2 + 1, s, 0), tone(C.feelers.color, i));
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    const p = paint(i);
    if (!p) continue;
    const f = F[i], legs = i > 0 && i < n - 1;
    if (legs) for (const sd of [-1, 1]) leg(p, f, i, sd, true, s, tone);
    segment(p, f, i === 0 ? 0.66 : C.spacing * 1.24, i === 0 ? 0.6 : i === n - 1 ? 0.7 : 0.84, i, s, tone);
    if (legs) for (const sd of [-1, 1]) leg(p, f, i, sd, false, s, tone);
  }
  const p = paint(0);
  if (!p) return;
  const f = F[0], gape = s.gape ?? C.fangs.rest, G = C.fangs;
  for (const sd of [-1, 1]) {
    const P0 = add(f.c, [f.t, 0.14], [f.n, sd * 0.34], [f.u, -0.05]);
    const P1 = add(f.c, [f.t, 0.66], [f.n, sd * (0.5 + gape * G.gape)]);
    const P2 = add(f.c, [f.t, 0.84], [f.n, sd * (0.12 - gape * 0.05)]);
    p.poly(ribbon(curve(P0, P1, P2, 10), G.width[0], G.width[1]), tone(G.color, 0), 1);
    const mid = [(P1[0] + P2[0]) / 2, (P1[1] + P2[1]) / 2];
    p.poly(ribbon(curve(mid, [(mid[0] + P2[0]) / 2, (mid[1] + P2[1]) / 2], P2, 4), G.tipWidth[0], G.tipWidth[1]), tone(G.tip, 0), 0.8);
  }
  for (const sd of [-1, 1]) {
    const pose = s.antenna?.(sd), color = mix(tone(C.feelers.color, 0), C.heat, (pose?.heat ?? 0) * 0.85);
    paintFeeler(p, antennaPts(f, sd, s), color, pose?.stiff ?? 0);
  }
}

// Its antenna on side `sd` (from its head's frame `f`) as points [[x, y]], root first: at rest
// opening out `spread`, swaying and waving; or as an attack holds it (s.antenna(sd)): { angle
// (at its root, off the way its head faces, + out to its side), bend (radians it turns along
// its length, + outward), coil (radians its middle turns out past that and back, curling it in
// an S: back, then forward again), stiff (0…1, how little it waves), len (× its length) }.
export function antennaPts(f, sd, s) {
  const A = C.feelers.antenna, droop = s.curl ?? 0, pose = s.antenna?.(sd);
  const root = add(f.c, [f.t, 0.32], [f.n, sd * 0.16]);
  if (pose) return feelerPts(root, f.t, sd, f, A.length * (pose.len ?? 1), pose.angle, pose.bend ?? 0, sd * 3, s, pose.stiff ?? 0, pose.coil ?? 0);
  const spread = A.spread + A.sway * Math.sin(s.time * 0.9 + sd * 1.3) + (s.rear ?? 0) * 0.3 - droop * 0.25;
  return feelerPts(root, f.t, sd, f, A.length * (1 - droop * 0.3), spread, 0, sd * 3, s, 0);
}

// One segment's shell: `L` long, its front `fs` the size of its back.
function segment(p, f, L, fs, i, s, tone) {
  const { c, t, u, n, W, H } = f, K = C.facets, ov = C.overlap, S = C.shell;
  const P = (a, th, sc) => {
    const cw = Math.cos(th) * W * sc, sh = Math.sin(th) * H * sc;
    return [c[0] + t[0] * a + n[0] * cw + u[0] * sh, c[1] + t[1] * a + n[1] * cw + u[1] * sh, c[2] + n[2] * cw + u[2] * sh];
  };
  const NRM = (th) => nrm3(
    (n[0] * Math.cos(th)) / W + (u[0] * Math.sin(th)) / H,
    (n[1] * Math.cos(th)) / W + (u[1] * Math.sin(th)) / H,
    (n[2] * Math.cos(th)) / W + (u[2] * Math.sin(th)) / H);
  const fac = [];
  for (let k = 0; k < K; k++) {
    const t0 = (k / K) * TAU, t1 = ((k + 1) / K) * TAU, tm = (t0 + t1) / 2, nm = NRM(tm);
    if (nm[2] <= 0.01) continue;
    fac.push({ t0, t1, nm, z: c[2] + n[2] * Math.cos(tm) * W + u[2] * Math.sin(tm) * H, k });
  }
  fac.sort((a, b) => a.z - b.z);
  const h = HUES[i] ?? 0.5;
  let seamDif = 0, seamN = 0;
  for (const q of fac) {
    const A = P(-L / 2 - 0.01, q.t0 - ov, 1), B = P(-L / 2 - 0.01, q.t1 + ov, 1), Cc = P(L / 2 + 0.01, q.t1 + ov, fs), D = P(L / 2 + 0.01, q.t0 - ov, fs);
    const nm = q.nm, dif = Math.max(0, nm[0] * LV[0] + nm[1] * LV[1] + nm[2] * LV[2]);
    const sp = Math.max(0, nm[0] * HV[0] + nm[1] * HV[1] + nm[2] * HV[2]) ** S.shine, rim = (1 - nm[2]) ** S.rimPower * S.rimLight;
    const col = rgb(
      S.base[0] + h * S.hue[0] + dif * S.diffuse[0] + sp * S.gloss[0] + rim * S.rim[0],
      S.base[1] + h * S.hue[1] + dif * S.diffuse[1] + sp * S.gloss[1] + rim * S.rim[1],
      S.base[2] + h * S.hue[2] + dif * S.diffuse[2] + sp * S.gloss[2] + rim * S.rim[2]);
    p.poly([A[0], A[1], B[0], B[1], Cc[0], Cc[1], D[0], D[1]], tone(col, i), 1);
    if (nm[2] > 0.2) { seamDif += dif; seamN++; }
  }
  // The seam at its back edge, across its top.
  if (seamN) {
    const M = C.seam, pts = [], top = Math.atan2(u[2] / H, n[2] / W); // round to what faces up most
    for (let k = 0; k <= 16; k++) {
      const th = top - Math.PI / 2 + (k / 16) * Math.PI;
      if (NRM(th)[2] > 0.2) { const q = P(-L / 2, th, 1); pts.push([q[0], q[1]]); }
    }
    if (pts.length > 1) p.poly(ribbon(pts, M.width, M.width), tone(rgb(...M.color), i), M.alpha[0] + (M.alpha[1] * seamDif) / seamN);
  }
  if ((s.flash ?? 0) > 0.5) return;
  // Star specks on its back, twinkling.
  const K2 = C.specks;
  for (const sp of SPECKS[i] ?? []) {
    const nm = NRM(sp.th);
    if (nm[2] < 0.25) continue;
    const q = P(sp.a * L, sp.th, 1.01), tw = 0.5 + 0.5 * Math.sin(s.time * K2.twinkle + sp.tw);
    p.dot(q[0], q[1], K2.size, K2.color, (K2.alpha[0] + K2.alpha[1] * tw) * nm[2]);
  }
  // A pulse running down its back.
  const Pu = C.pulse, top = NRM(Math.PI / 2);
  if (top[2] > 0.1 && i > 0 && f.r < 0.5) {
    const q = P(0.05, Math.PI / 2, 1.02), pul = Math.max(0, Math.sin(s.time * Pu.speed - i * Pu.lag)) ** Pu.sharp;
    if (pul > 0.01) p.dot(q[0], q[1], Pu.size[0] + pul * Pu.size[1], Pu.color, Pu.alpha * pul * top[2]);
  }
}

// One leg of segment `i` on side `sd`, if it's on the side asked for (`under`: below its body).
function leg(p, F, i, sd, under, s, tone) {
  const L = C.legs, { c, t, u, n: nn, r, W, H } = F;
  const ph = (s.gait ?? 0) - i * L.wave + (sd > 0 ? Math.PI : 0);
  const sw = Math.sin(ph);
  const lf = Math.max(0, Math.cos(ph)) ** 2 * (s.stride ?? 0);
  const vary = 1 + L.vary * Math.sin(i * 7.3 + sd * 2.1), span = (L.span[0] + (L.span[1] * i) / N) * vary, bk = (L.back[0] + (L.back[1] * i) / N) * vary;
  const reach = L.reach * r, dying = s.curl ?? 0, curl = Math.max(dying, s.fold?.(i, sd) ?? 0), bristle = s.bristle?.(i) ?? 0;
  const hip = add(c, [nn, sd * W * 0.85], [u, -H * 0.25]);
  if ((hip[2] < c[2] - 0.01) !== under) return;
  let knee = add(c, [nn, sd * (W + span * 0.32)], [u, H * (1.7 - 2.5 * r) + lf * L.lift + bristle * 0.25], [t, sw * L.stride + 0.18]);
  let foot = add(c, [nn, sd * (W + span)], [u, -(H + 0.04 + reach) + lf * 0.22 + bristle * 0.35], [t, sw * L.swing - bk]);
  let bend = add(knee, [nn, sd * span * 0.2], [u, H * 0.6 * (1 - r) - r * 0.42], [t, -bk * 0.05 - r * 0.12]);
  if (curl > 0) { // curled up, drawn in under it; dying, twitching
    const tw = Math.sin(s.time * (19 + i % 5) + i) * C.curl.twitch * dying * (1 - dying);
    knee = lerpPt(knee, add(c, [nn, sd * (W + span * 0.15)], [u, H * 0.8], [t, tw]), curl);
    foot = lerpPt(foot, add(c, [nn, sd * W * 0.6], [u, H * 0.9], [t, -0.1 + tw]), curl);
    bend = lerpPt(bend, add(knee, [u, 0.1]), curl);
  }
  const pose = s.leg?.(i, sd);
  // Faint under it on a wall, fading as its hip goes under (never popping as it crosses).
  let color = C.legs.color, al = lerp(L.alpha, L.under, clamp01((c[2] - hip[2]) / 0.12) * clamp01((r - 0.3) / 0.4));
  if (pose) { // stiffened, aimed out at them
    const len = pose.reach, tip = [hip[0] + pose.aim.x * len, hip[1] + pose.aim.y * len, hip[2] + 0.2];
    knee = lerpPt(knee, lerpPt(hip, tip, 0.45), pose.k);
    bend = lerpPt(bend, lerpPt(hip, tip, 0.75), pose.k);
    foot = lerpPt(foot, tip, pose.k);
    color = mix(color, C.heat, pose.k * 0.8);
    al = lerp(al, 0.95, pose.k);
    if (pose.shed > 0) { // shed: grown back from its hip
      const g = 1 - pose.shed;
      knee = lerpPt(hip, knee, g); bend = lerpPt(hip, bend, g); foot = lerpPt(hip, foot, g);
      if (g < 0.05) return;
    }
  }
  const col = tone(color, i), th = pose ? lerp(1, pose.thick ?? 1, pose.k) : 1;
  p.poly(ribbon([[hip[0], hip[1]], [knee[0], knee[1]]], L.femur[0] * th, L.femur[1] * th), col, al * (1 - 0.75 * r));
  const tib = curve(knee, bend, foot, 8);
  p.poly(ribbon(tib.slice(0, 5), L.tibia[0] * th, lerp(L.tibia[0], L.tibia[1], 0.5) * th), col, al);
  p.poly(ribbon(tib.slice(4), lerp(L.tibia[0], L.tibia[1], 0.5) * th, L.tibia[1] * th), col, al * lerp(1, L.fade, 0.6));
}

const lerpPt = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

// A feeler's points from `c` along `dir`, `len` long, opening `base` to side `sd` and turning
// `bend` along it, its middle turned `coil` further out (an S), waving (less the `stiff`er it's held).
function feelerPts(c, dir, sd, f, len, base, bend, ph, s, stiff, coil = 0) {
  const K = 20, Fe = C.feelers, pts = [[c[0], c[1]]], loose = 1 - stiff;
  let a = base, x = c[0], y = c[1];
  for (let k = 0; k < K; k++) {
    a += bend / K + coil * (Math.sin((Math.PI * (k + 1)) / K) - Math.sin((Math.PI * k) / K)) + loose * Fe.wave * Math.sin(s.time * 1.6 + k * 0.5 + ph);
    const dx = dir[0] * Math.cos(a) + f.n[0] * Math.sin(a) * sd + f.u[0] * 0.1, dy = dir[1] * Math.cos(a) + f.n[1] * Math.sin(a) * sd + f.u[1] * 0.1;
    x += (dx * len) / K; y += (dy * len) / K;
    pts.push([x, y]);
  }
  return pts;
}

// A feeler along `pts`; `held` (0…1) stiff as a weapon, thicker and plainer (C.feelers.held).
function paintFeeler(p, pts, color, held = 0) {
  const Fe = C.feelers, H = Fe.held, mid = Math.round((pts.length - 1) / 2), th = lerp(1, H.width, held);
  const w0 = Fe.width[0] * th, w1 = Fe.width[1] * th, wm = lerp(w0, w1, 0.5);
  const a0 = lerp(Fe.alpha[0], H.alpha[0], held), a1 = lerp(Fe.alpha[1], H.alpha[1], held);
  p.poly(ribbon(pts.slice(0, mid + 1), w0, wm), color, a0);
  p.poly(ribbon(pts.slice(mid), wm, w1), color, lerp(a0, a1, 0.6));
}
