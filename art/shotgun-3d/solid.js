// A little renderer for icons of solid things: shapes built out of curved sheets, turned to the
// viewer in perspective, lit by one light with its shadow, and shaded by what each is made of.
// Everything's in the model's own units, y up; `camera` (see Solid.render) places it on the tile.
import { lerp, clamp01, smoothStep01, TAU } from '../../src/engine/math.js';

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// `n` points and the last along a smooth curve through `pts`.
export function spline(pts, n) {
  const at = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))], out = [];
  for (let k = 0; k <= n; k++) {
    const u = (k / n) * (pts.length - 1), i = Math.min(Math.floor(u), pts.length - 2), t = u - i;
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    out.push(a.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)));
  }
  return out;
}

export class Solid {
  constructor() { this.sheets = []; }

  // A sheet of (nu + 1) × (nv + 1) points, f(u, v) of 0 → 1 each, smooth all over.
  sheet(nu, nv, f, mat) {
    const p = [];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) p.push(f(i / nu, j / nv));
    this.sheets.push({ nu, nv, p, mat });
  }

  // Turned on a lathe: `profile` of [along, radius], each stretch between two its own hard-edged
  // ring, round the line from `at` along `axis`.
  lathe(at, axis, profile, mat, sides = 40) {
    const a = unit(axis), b = unit(cross(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), c = cross(a, b);
    for (let i = 1; i < profile.length; i++) {
      const [x0, r0] = profile[i - 1], [x1, r1] = profile[i], n = Math.max(1, Math.ceil(Math.abs(x1 - x0) / 0.3));
      this.sheet(n, sides, (u, v) => {
        const r = lerp(r0, r1, u), k = v * TAU;
        return add(add(add(at, a, lerp(x0, x1, u)), b, Math.cos(k) * r), c, Math.sin(k) * r);
      }, mat);
    }
  }

  // A bar swept along `path` (points), its section size(t) → [half across `side`, half the
  // other way], rounder or squarer by `square` (2 an ellipse, more a rounded box), its ends
  // domed over, `dome` of its thickness long (0 flat).
  sweep(path, size, side, mat, { square = 2, sides = 20, dome = 1 } = {}) {
    const n = path.length - 1, rings = [];
    path.forEach((p, i) => {
      const t = unit(sub(path[Math.min(n, i + 1)], path[Math.max(0, i - 1)]));
      const s = unit(add(side, t, -dot(side, t))), up = cross(t, s), [w, h] = size(i / n);
      rings.push({ p, t, s, up, w, h });
    });
    const domed = [];
    const cap = (r, way) => {
      const out = [];
      for (let k = 1; k <= 5; k++) {
        const a = (k / 5) * Math.PI / 2, f = Math.max(Math.cos(a), 0.001);
        out.push({ ...r, p: add(r.p, r.t, way * Math.sin(a) * Math.min(r.w, r.h) * dome), w: r.w * f, h: r.h * f });
      }
      return out;
    };
    const skin = (list) => this.sheet(list.length - 1, sides, (u, v) => {
      const { p, s, up, w, h } = list[Math.round(u * (list.length - 1))], a = v * TAU, c = Math.cos(a), d = Math.sin(a);
      const e = 2 / square;
      return add(add(p, s, w * Math.sign(c) * Math.abs(c) ** e), up, h * Math.sign(d) * Math.abs(d) ** e);
    }, mat);
    if (dome > 0) skin(domed.concat(cap(rings[0], -1).reverse(), rings, cap(rings[n], 1)));
    else {
      skin(rings);
      for (const r of [rings[0], rings[n]]) skin([r, { ...r, w: 0.0001, h: 0.0001 }]);
    }
  }

  // camera: { at: the point of the model at the middle, roll (round its own x), yaw (its +x end
  // toward the viewer), turn (on the tile, anticlockwise), radians; far: how far off the viewer
  // is; scale: tiles a unit; middle: where `at` lands on the tile }. Draws it S pixels square, `ss`²
  // samples a pixel. materials: by name, (n, seen) → [r, g, b] of 0 → 1, adding to it as it
  // likes: n the way its surface faces (x right, y up, z to the viewer), seen: { lit (0 in shadow
  // or facing away → 1), open (0 hemmed in → 1), p (the model's own point), glint, rim, sky(reflected) }.
  // light: the way to it. Returns { canvas, place(point) → [x, y] on the tile }.
  render({ S, ss = 2, camera: C, light, materials }) {
    const W = S * ss, names = Object.keys(materials);
    const [cr, sr, cy, sy, ct, st] = [C.roll, C.yaw, C.turn].flatMap((a) => [Math.cos(a), Math.sin(a)]);
    const view = (p) => {
      const x = p[0] - C.at[0], y = p[1] - C.at[1], z = p[2] - C.at[2];
      const y1 = y * cr - z * sr, z1 = y * sr + z * cr, x2 = x * cy - z1 * sy, z2 = x * sy + z1 * cy;
      return [x2 * ct - y1 * st, x2 * st + y1 * ct, z2];
    };
    const project = ([x, y, z]) => { const k = (C.scale * C.far) / (C.far - z); return [C.middle[0] + x * k, C.middle[1] - y * k]; };

    // Every corner's place, facing and own point, as seen.
    const meshes = this.sheets.map(({ nu, nv, p, mat }) => {
      const v = p.map(view), row = nv + 1;
      const closed = Math.hypot(...sub(p[0], p[nv])) < 1e-6 && Math.hypot(...sub(p[nu * row], p[nu * row + nv])) < 1e-6;
      const normals = v.map((_, i) => {
        const r = Math.floor(i / row), c = i % row;
        const c0 = c > 0 ? c - 1 : closed ? nv - 1 : 0, c1 = c < nv ? c + 1 : closed ? 1 : nv;
        const across = sub(v[r * row + c1], v[r * row + c0]), along = sub(v[Math.min(nu, r + 1) * row + c], v[Math.max(0, r - 1) * row + c]);
        return unit(cross(across, along));
      });
      return { nu, nv, row, p, v, normals, mat: names.indexOf(mat), s: v.map(project).map(([x, y]) => [x * W, y * W]) };
    });

    const L = unit(light), Lx = unit(cross([0, 1, 0], L)), Ly = cross(L, Lx);
    const M = 480, span = 1.7, toLight = (v) => [(dot(v, Lx) / span + 0.5) * M, (dot(v, Ly) / span + 0.5) * M, dot(v, L)];
    const shade = new Float32Array(M * M).fill(-1e9);
    const depth = new Float32Array(W * W).fill(-1e9), which = new Int8Array(W * W).fill(-1);
    const N = new Float32Array(W * W * 3), P = new Float32Array(W * W * 3);

    // Fills triangle abc ([x, y]) over a w × w grid: put(index, weights).
    const fill = (a, b, c, w, put) => {
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(area) < 1e-9) return;
      const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5)), x1 = Math.min(w - 1, Math.floor(Math.max(a[0], b[0], c[0]) - 0.5));
      const y0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5)), y1 = Math.min(w - 1, Math.floor(Math.max(a[1], b[1], c[1]) - 0.5));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const X = x + 0.5, Y = y + 0.5;
          const wb = ((X - a[0]) * (c[1] - a[1]) - (Y - a[1]) * (c[0] - a[0])) / area, wc = ((b[0] - a[0]) * (Y - a[1]) - (b[1] - a[1]) * (X - a[0])) / area;
          const wa = 1 - wb - wc;
          if (wa >= -1e-6 && wb >= -1e-6 && wc >= -1e-6) put(y * w + x, wa, wb, wc);
        }
      }
    };
    const corners = (m, draw) => {
      for (let i = 0; i < m.nu; i++) for (let j = 0; j < m.nv; j++) {
        const a = i * m.row + j, b = a + 1, c = a + m.row, d = c + 1;
        draw(a, b, d); draw(a, d, c);
      }
    };
    for (const m of meshes) {
      const l = m.v.map(toLight);
      corners(m, (a, b, c) => fill(l[a], l[b], l[c], M, (i, wa, wb, wc) => {
        const z = l[a][2] * wa + l[b][2] * wb + l[c][2] * wc;
        if (z > shade[i]) shade[i] = z;
      }));
      corners(m, (a, b, c) => fill(m.s[a], m.s[b], m.s[c], W, (i, wa, wb, wc) => {
        const z = m.v[a][2] * wa + m.v[b][2] * wb + m.v[c][2] * wc;
        if (z <= depth[i]) return;
        depth[i] = z;
        which[i] = m.mat;
        for (let k = 0; k < 3; k++) {
          N[i * 3 + k] = m.normals[a][k] * wa + m.normals[b][k] * wb + m.normals[c][k] * wc;
          P[i * 3 + k] = m.p[a][k] * wa + m.p[b][k] * wb + m.p[c][k] * wc;
        }
      }));
    }

    // How hemmed in each spot is: how much nearer what's around it is, over two distances.
    // (At a scatter of spots turned about from one sample to the next, so it blends smooth.)
    const spots = Array.from({ length: 10 }, (_, k) => [k * 2.39996, Math.sqrt((k + 0.5) / 10) * 0.036 * W]);
    const turns = Array.from({ length: 16 }, (_, k) => spots.map(([a, r]) => [Math.round(Math.cos(a + k * 1.7) * r), Math.round(Math.sin(a + k * 1.7) * r)]));
    const out = new Float32Array(S * S * 4);
    const half = unit(add(L, [0, 0, 1]));
    for (let y = 0; y < W; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (which[i] < 0) continue;
        const z = depth[i], k = (C.far - z) / (C.scale * C.far);
        const v = [((x + 0.5) / W - C.middle[0]) * k, (C.middle[1] - (y + 0.5) / W) * k, z];
        const eye = unit([-v[0], -v[1], C.far - z]);
        let n = unit([N[i * 3], N[i * 3 + 1], N[i * 3 + 2]]);
        if (dot(n, eye) < 0) n = [-n[0], -n[1], -n[2]];
        let hemmed = 0;
        for (const [dx, dy] of turns[(x * 5 + y * 7 + ((x * y) >> 2)) & 15]) {
          const X = x + dx, Y = y + dy;
          if (X < 0 || Y < 0 || X >= W || Y >= W) continue;
          const j = Y * W + X;
          if (which[j] < 0) continue;
          // How far above this spot's own surface that one stands, against how far off it is.
          const ax = (dx / W) * k, ay = (-dy / W) * k, az = depth[j] - z, up = ax * n[0] + ay * n[1] + az * n[2], d = Math.hypot(ax, ay, az);
          hemmed += clamp01((up / d - 0.12) * 1.3) / (1 + (d * 5) ** 2);
        }
        const facing = dot(n, L);
        let lit = 0;
        if (facing > 0) {
          const [lx, ly, lz] = toLight(v), bias = 0.014 + 0.024 * (1 - facing);
          for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
            const X = Math.floor(lx + a * 1.5), Y = Math.floor(ly + b * 1.5);
            if (X < 0 || Y < 0 || X >= M || Y >= M || shade[Y * M + X] < lz + bias) lit += 1 / 9;
          }
        }
        const e = dot(n, eye), bounce = [2 * e * n[0] - eye[0], 2 * e * n[1] - eye[1], 2 * e * n[2] - eye[2]];
        const color = materials[names[which[i]]](n, {
          lit: lit * facing, shadow: lit, open: 1 - clamp01((hemmed / spots.length) * 1.9), p: [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]],
          glint: lit * Math.max(0, dot(n, half)), rim: (1 - clamp01(e)) ** 3, bounce,
        });
        const o = (Math.floor(y / ss) * S + Math.floor(x / ss)) * 4;
        for (let c = 0; c < 3; c++) out[o + c] += clamp01(color[c]);
        out[o + 3] += 1;
      }
    }
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = S;
    const ctx = canvas.getContext('2d'), img = ctx.createImageData(S, S);
    for (let i = 0; i < S * S; i++) {
      const a = out[i * 4 + 3];
      if (!a) continue;
      for (let c = 0; c < 3; c++) img.data[i * 4 + c] = (out[i * 4 + c] / a) * 255;
      img.data[i * 4 + 3] = (a / (ss * ss)) * 255;
    }
    ctx.putImageData(img, 0, 0);
    return { canvas, place: (p) => project(view(p)) };
  }
}

// Blends colours ([r, g, b]) laid out at `stops` [[at, colour], ...], smoothly, at t.
export function ramp(stops, t) {
  if (t <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (t > stops[i][0]) continue;
    const [a, A] = stops[i - 1], [b, B] = stops[i], k = smoothStep01((t - a) / (b - a));
    return [lerp(A[0], B[0], k), lerp(A[1], B[1], k), lerp(A[2], B[2], k)];
  }
  return stops.at(-1)[1];
}
