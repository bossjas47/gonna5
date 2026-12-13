// Grid searches that stay fast on a 2000 x 2000 map: no per-call allocation of map-sized arrays. Each search
// stamps the cells it touches with a generation number, so the scratch arrays are reused without clearing.
// Plain data, no Phaser. The scratch is a cache only: results never depend on it, so determinism holds.

const scratches = new Map(); // cell count -> { mark, prev, g, gen }

/** Scratch arrays for a key space of n cells (shared by every search of that size). */
export function scratch(n) {
  let s = scratches.get(n);
  if (!s) {
    s = { mark: new Uint32Array(n), prev: new Int32Array(n), g: new Float32Array(n), closed: new Uint32Array(n), gen: 0 };
    scratches.set(n, s);
  }
  s.gen += 1;
  if (s.gen >= 0xffffffff) {
    s.mark.fill(0);
    s.closed.fill(0);
    s.gen = 1;
  }
  return s;
}

/** Binary min-heap of (f, cell) in parallel typed arrays, grown on demand. */
class Heap {
  constructor() {
    this.f = new Float64Array(1024);
    this.c = new Int32Array(1024);
    this.n = 0;
  }
  push(f, c) {
    if (this.n === this.f.length) {
      const f2 = new Float64Array(this.n * 2), c2 = new Int32Array(this.n * 2);
      f2.set(this.f);
      c2.set(this.c);
      this.f = f2;
      this.c = c2;
    }
    let k = this.n++;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (this.f[p] <= f) break;
      this.f[k] = this.f[p];
      this.c[k] = this.c[p];
      k = p;
    }
    this.f[k] = f;
    this.c[k] = c;
  }
  pop() {
    const top = this.c[0];
    const f = this.f[--this.n], c = this.c[this.n];
    let k = 0;
    for (;;) {
      const l = 2 * k + 1, r = l + 1;
      let m = -1;
      let mf = f;
      if (l < this.n && this.f[l] < mf) (m = l), (mf = this.f[l]);
      if (r < this.n && this.f[r] < mf) m = r;
      if (m < 0) break;
      this.f[k] = this.f[m];
      this.c[k] = this.c[m];
      k = m;
    }
    this.f[k] = f;
    this.c[k] = c;
    return top;
  }
}
const heap = new Heap();

const D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];

/**
 * A* on a grid. Cells are keyed (y + o) * W + (x + o) over a W x H key space (o lets the search step o cells past
 * the map, for the sea's offshore ring).
 *   pass(x, y)  may stand there
 *   goal(x, y)  done (tested when a cell is taken from the queue; `adjacent` tests the neighbours of each cell
 *               instead, so a blocking target such as a tree is reached from beside it)
 *   to          { x, y } for the heuristic, or null for Dijkstra
 *   diag        8 directions without cutting corners
 *   greed       heuristic weight (1 = shortest path; more = fewer cells searched, a slightly longer path)
 * Returns { path: [[x, y], ...] from the start, tx, ty } or null.
 */
export function astar({ W, H, o = 0, sx, sy, pass, goal, to = null, diag = false, greed = 1, maxNodes = 50000, adjacent = false }) {
  const s = scratch(W * H);
  const { mark, prev, g, closed, gen } = s;
  const key = (x, y) => (y + o) * W + x + o;
  const dirs = diag ? D8 : D4;
  const hx = to
    ? diag
      ? (x, y) => {
          const dx = Math.abs(x - to.x), dy = Math.abs(y - to.y);
          return (Math.max(dx, dy) + 0.41 * Math.min(dx, dy)) * greed;
        }
      : (x, y) => (Math.abs(x - to.x) + Math.abs(y - to.y)) * greed
    : () => 0;
  const start = key(sx, sy);
  mark[start] = gen;
  prev[start] = -1;
  g[start] = 0;
  heap.n = 0;
  heap.push(hx(sx, sy), start);
  const unwind = (c) => {
    const out = [];
    for (let k = c; k >= 0; k = prev[k]) out.push([(k % W) - o, ((k / W) | 0) - o]);
    return out.reverse();
  };
  let n = 0;
  while (heap.n && n < maxNodes) {
    const c = heap.pop();
    if (closed[c] === gen) continue;
    closed[c] = gen;
    n++;
    const x = (c % W) - o, y = ((c / W) | 0) - o;
    if (adjacent) {
      for (const [dx, dy] of D4) if (goal(x + dx, y + dy)) return { path: unwind(c), tx: x + dx, ty: y + dy };
    } else if (goal(x, y)) return { path: unwind(c), tx: x, ty: y };
    const gc = g[c];
    for (const [dx, dy] of dirs) {
      const nx = x + dx, ny = y + dy;
      if (nx < -o || ny < -o || nx >= W - o || ny >= H - o) continue;
      if (!pass(nx, ny)) continue;
      if (dx && dy && (!pass(x + dx, y) || !pass(x, y + dy))) continue;
      const j = key(nx, ny);
      if (closed[j] === gen) continue;
      const ng = gc + (dx && dy ? 1.41 : 1);
      if (mark[j] === gen && g[j] <= ng) continue;
      mark[j] = gen;
      g[j] = ng;
      prev[j] = c;
      heap.push(ng + hx(nx, ny), j);
    }
  }
  return null;
}
