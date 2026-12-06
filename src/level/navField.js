// Flow field toward a single goal (the player), shared by every enemy with the same
// footprint. One Dijkstra pass (8-way, costs 5/7 ≈ 1:√2, no corner cutting) per goal change
// instead of a full-grid search per enemy.
//
// For one tile across, it's toward the player's cell, with Dial's bucket queue. Anything bigger
// can't go everywhere the player can (a narrow passage, a pocket), so its field is laid off the
// one-tile field (`base`): every cell it fits in starts at `STRANDED` × how far the player is
// from there on foot, the walk it would leave undone, and the field is how little it can get
// that down to by walking. STRANDED outweighs any walk, so it heads for the player by the way
// it fits however long that is, and cut off from them, for where it fits nearest them on foot.

const ORTHO_COST = 5;
const DIAG_COST = 7;
const BUCKETS = 8; // > max edge cost
const UNREACHED = 0xffffffff;
const STRANDED = 1000; // what a step of the player's walk it can't make costs, in its own steps
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export class NavField {
  // footprint: square actor size in tiles. A cell is walkable when the whole footprint on it
  // is floor: centred on it, or for an even one (a body as wide as the gap between walls),
  // any placement covering it.
  constructor(grid, footprint) {
    this.W = grid.width;
    this.H = grid.height;
    const n = this.W * this.H, size = Math.max(1, Math.round(footprint));
    this.walkable = new Uint8Array(n);
    this.dist = new Uint32Array(n).fill(UNREACHED);
    this.buckets = Array.from({ length: BUCKETS }, () => []);
    this.goalCell = -1;
    this.nextRebuildTime = -Infinity;
    this.version = 0; // counts rebuilds (a bigger field follows its base's)
    this.baseVersion = -1;

    const fits = (x0, y0) => {
      for (let y = y0; y < y0 + size; y++) for (let x = x0; x < x0 + size; x++) if (!grid.isFloor(x, y)) return false;
      return true;
    };
    for (let y = 0; y < this.H; y++) {
      for (let x = 0; x < this.W; x++) {
        let ok = false;
        if (size % 2) ok = fits(x - (size - 1) / 2, y - (size - 1) / 2);
        else for (let oy = 0; oy < size && !ok; oy++) for (let ox = 0; ox < size && !ok; ox++) ok = fits(x - ox, y - oy);
        this.walkable[x + y * this.W] = ok ? 1 : 0;
      }
    }
  }

  isWalkable(x, y) { return x >= 0 && y >= 0 && x < this.W && y < this.H && this.walkable[x + y * this.W] === 1; }

  // Retargets the field at world position `target`. Rebuilds at most once per `interval`
  // seconds, and only when the goal moved to another cell. Given `base` (the one-tile field,
  // already retargeted), it's laid off that instead, whenever that's been rebuilt.
  update(target, time, interval, searchRadius, base = null) {
    if (time < this.nextRebuildTime) return;
    if (base) {
      if (base.version === this.baseVersion) return;
      this.baseVersion = base.version;
      this.nextRebuildTime = time + interval;
      this.rebuildFrom(base);
      this.version++;
      return;
    }
    const goal = this.nearestWalkable(Math.floor(target.x), Math.floor(target.y), searchRadius);
    const cell = goal ? goal.x + goal.y * this.W : -1;
    if (cell === this.goalCell) return;
    this.goalCell = cell;
    this.nextRebuildTime = time + interval;
    this.rebuild();
    this.version++;
  }

  rebuild() {
    const { dist, walkable, buckets, W } = this;
    dist.fill(UNREACHED);
    if (this.goalCell < 0) return;
    for (const b of buckets) b.length = 0;
    dist[this.goalCell] = 0;
    buckets[0].push(this.goalCell);
    let pending = 1;
    for (let d = 0; pending > 0; d++) {
      const bucket = buckets[d % BUCKETS];
      while (bucket.length > 0) {
        const cur = bucket.pop();
        pending--;
        if (dist[cur] !== d) continue; // stale entry
        const cx = cur % W, cy = (cur - cx) / W;
        for (let i = 0; i < 8; i++) {
          const dx = DIRS[i][0], dy = DIRS[i][1];
          if (!this.isWalkable(cx + dx, cy + dy)) continue;
          if (dx !== 0 && dy !== 0 && !(walkable[cur + dx] && walkable[cur + dy * W])) continue;
          const n = cur + dx + dy * W;
          const nd = d + (dx !== 0 && dy !== 0 ? DIAG_COST : ORTHO_COST);
          if (nd < dist[n]) {
            dist[n] = nd;
            buckets[nd % BUCKETS].push(n);
            pending++;
          }
        }
      }
    }
  }

  // From the one-tile field: each cell it fits in starts at STRANDED × the player's walk from
  // there, then Dijkstra (a binary heap: the starts are all over) brings that down by walking.
  rebuildFrom(base) {
    const { dist, walkable, W } = this, heap = new CellHeap(dist);
    dist.fill(UNREACHED);
    this.goalCell = -1;
    for (let i = 0; i < dist.length; i++) {
      if (!walkable[i] || base.dist[i] === UNREACHED) continue;
      dist[i] = Math.min(base.dist[i] * STRANDED, UNREACHED - 1);
      if (dist[i] === 0) this.goalCell = i;
      heap.push(i);
    }
    while (heap.size) {
      const cur = heap.pop(), cx = cur % W, cy = (cur - cx) / W, d = dist[cur];
      for (let i = 0; i < 8; i++) {
        const dx = DIRS[i][0], dy = DIRS[i][1];
        if (!this.isWalkable(cx + dx, cy + dy)) continue;
        if (dx !== 0 && dy !== 0 && !(walkable[cur + dx] && walkable[cur + dy * W])) continue;
        const n = cur + dx + dy * W, nd = d + (dx !== 0 && dy !== 0 ? DIAG_COST : ORTHO_COST);
        if (nd < dist[n]) { dist[n] = nd; heap.push(n); }
      }
    }
  }

  // Where an actor at world `pos` should head next:
  //   { x, y } cell centre to steer toward, 'goal' when already in the goal cell (or where,
  //   cut off from it, it can get nearest it), or null when the goal is unreachable from here.
  nextWaypoint(pos) {
    const { dist, walkable, W } = this;
    let cx = Math.floor(pos.x), cy = Math.floor(pos.y);
    if (!this.isWalkable(cx, cy) || dist[cx + cy * W] === UNREACHED) {
      // Hugging a wall: step back onto the nearest reached cell first.
      const near = this.bestAround(cx, cy);
      return near ? { x: near.x + 0.5, y: near.y + 0.5 } : null;
    }
    const cur = cx + cy * W;
    if (dist[cur] === 0) return 'goal';
    let best = null, bestD = dist[cur];
    for (let i = 0; i < 8; i++) {
      const dx = DIRS[i][0], dy = DIRS[i][1];
      if (!this.isWalkable(cx + dx, cy + dy)) continue;
      if (dx !== 0 && dy !== 0 && !(walkable[cur + dx] && walkable[cur + dy * W])) continue;
      const d = dist[cur + dx + dy * W];
      if (d < bestD) { bestD = d; best = { x: cx + dx + 0.5, y: cy + dy + 0.5 }; }
    }
    return best ?? 'goal'; // nowhere better: as near as it gets
  }

  bestAround(cx, cy) {
    let best = null, bestD = UNREACHED;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!this.isWalkable(cx + dx, cy + dy)) continue;
        const d = this.dist[cx + dx + (cy + dy) * this.W];
        if (d < bestD) { bestD = d; best = { x: cx + dx, y: cy + dy }; }
      }
    }
    return best;
  }

  nearestWalkable(cx, cy, radius) {
    if (this.isWalkable(cx, cy)) return { x: cx, y: cy };
    for (let r = 1; r <= radius; r++) {
      let best = null, bestD = Infinity;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !this.isWalkable(cx + dx, cy + dy)) continue;
          const d = dx * dx + dy * dy;
          if (d < bestD) { bestD = d; best = { x: cx + dx, y: cy + dy }; }
        }
      }
      if (best) return best;
    }
    return null;
  }
}

// A min-heap of cells by `key[cell]`; a cell pushed again with a lower key leaves a stale
// entry behind, skipped as it comes off.
class CellHeap {
  constructor(key) {
    this.key = key;
    this.cells = [];
    this.keys = [];
  }

  get size() { return this.cells.length; }

  push(cell) {
    const c = this.cells, k = this.keys, v = this.key[cell];
    let i = c.length;
    c.push(cell); k.push(v);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= v) break;
      c[i] = c[p]; k[i] = k[p];
      i = p;
    }
    c[i] = cell; k[i] = v;
  }

  // The cell with the lowest key still current.
  pop() {
    for (;;) {
      const c = this.cells, k = this.keys, top = c[0], topKey = k[0];
      const lastC = c.pop(), lastK = k.pop();
      if (c.length) {
        let i = 0;
        for (;;) {
          const l = 2 * i + 1, r = l + 1;
          let m = i, mk = lastK;
          if (l < c.length && k[l] < mk) { m = l; mk = k[l]; }
          if (r < c.length && k[r] < mk) { m = r; mk = k[r]; }
          if (m === i) break;
          c[i] = c[m]; k[i] = k[m];
          i = m;
        }
        c[i] = lastC; k[i] = lastK;
      }
      if (topKey === this.key[top] || !c.length) return top;
    }
  }
}
