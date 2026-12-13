// Draws the pixelfx terrain in Phaser, streamed: the map is cut into CHUNK x CHUNK tile blocks, and only blocks
// near the camera that the player has explored are baked, a few strips per frame within a time budget, each into
// its own CanvasTexture. Blocks far from the camera are dropped when there are too many. When a tile changes
// (tree cut, rock mined) only the pixels around it are baked again.
import { worldToTile } from '../rules/iso.js';
import { prepare, refreshTile, lookKey } from '../terrain/shader.js';
import { bakeRect, tileBounds, tileDirtyRect, CHUNK } from '../terrain/bake.js';

const STRIP = 24; // px rows baked per step
const KEEP = 110; // chunks kept baked at most (about 60 MB of canvases)
const MARGIN = 160; // world px around the view that is baked ahead

export default class TerrainLayer {
  /**
   * @param explored (x0, y0, x1, y1) -> bool: any tile of the block is explored (unexplored blocks stay unbaked)
   * @param hooks { ready(chunk), drop(chunk) }: a block finished baking / was dropped (props come and go with it)
   */
  constructor(scene, map, depth, explored = () => true, hooks = {}) {
    this.scene = scene;
    this.map = map;
    this.depth = depth;
    this.explored = explored;
    this.hooks = hooks;
    this.ctx = prepare(map);
    this.chunks = new Map(); // "cx,cy" -> chunk
    this.frame = 0;
    this.bakeMs = 0;
  }

  key(cx, cy) {
    return `${cx},${cy}`;
  }

  /** The chunk holding tile (x, y), if it is baked. */
  chunkAt(x, y) {
    const c = this.chunks.get(this.key(Math.floor(x / CHUNK), Math.floor(y / CHUNK)));
    return c && c.done ? c : null;
  }

  make(cx, cy) {
    const { map, scene } = this;
    const x0 = cx * CHUNK, y0 = cy * CHUNK;
    const x1 = Math.min(map.w, x0 + CHUNK), y1 = Math.min(map.h, y0 + CHUNK);
    const rect = tileBounds(x0, y0, x1, y1);
    const key = `terrain-${cx}-${cy}`;
    if (scene.textures.exists(key)) scene.textures.remove(key);
    const tex = scene.textures.createCanvas(key, rect.w, rect.h);
    const owns = (wx, wy) => {
      const { tx, ty } = worldToTile(wx, wy);
      return tx >= x0 && tx < x1 && ty >= y0 && ty < y1;
    };
    const img = scene.add.image(rect.x, rect.y, key).setOrigin(0).setDepth(this.depth).setVisible(false);
    const chunk = { cx, cy, x0, y0, x1, y1, rect, tex, img, owns, key, row: 0, done: false, used: this.frame, look: this.lookKey };
    this.chunks.set(this.key(cx, cy), chunk);
    return chunk;
  }

  paint(chunk, r) {
    const rgba = bakeRect(this.ctx, r, chunk.owns);
    chunk.tex.context.putImageData(new ImageData(rgba, r.w, r.h), r.x - chunk.rect.x, r.y - chunk.rect.y);
  }

  /** Bake the next strip of a chunk; true when the chunk is finished. */
  step(chunk) {
    const { rect } = chunk;
    const h = Math.min(STRIP, rect.h - chunk.row);
    this.paint(chunk, { x: rect.x, y: rect.y + chunk.row, w: rect.w, h });
    chunk.row += h;
    if (chunk.row < rect.h) return false;
    chunk.tex.refresh(); // upload to the GPU once, whole
    if (chunk.stale) { // a new season baked over the old one, which stayed on screen meanwhile
      chunk.stale = false;
      chunk.done = true;
      return true;
    }
    chunk.img.setVisible(true);
    chunk.done = true;
    this.hooks.ready?.(chunk);
    return true;
  }

  drop(chunk) {
    if (chunk.done) this.hooks.drop?.(chunk);
    chunk.img.destroy();
    this.scene.textures.remove(chunk.key);
    this.chunks.delete(this.key(chunk.cx, chunk.cy));
  }

  /** Chunks whose pixels meet the world rect, nearest the rect's centre first. */
  chunksIn(r) {
    const corners = [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]].map(([x, y]) => worldToTile(x, y));
    const tx0 = Math.min(...corners.map((c) => c.tx)), tx1 = Math.max(...corners.map((c) => c.tx));
    const ty0 = Math.min(...corners.map((c) => c.ty)), ty1 = Math.max(...corners.map((c) => c.ty));
    const n = Math.ceil(this.map.w / CHUNK), m = Math.ceil(this.map.h / CHUNK);
    const out = [];
    for (let cy = Math.max(0, Math.floor(ty0 / CHUNK) - 1); cy <= Math.min(m - 1, Math.floor(ty1 / CHUNK) + 1); cy++) {
      for (let cx = Math.max(0, Math.floor(tx0 / CHUNK) - 1); cx <= Math.min(n - 1, Math.floor(tx1 / CHUNK) + 1); cx++) {
        const b = tileBounds(cx * CHUNK, cy * CHUNK, Math.min(this.map.w, cx * CHUNK + CHUNK), Math.min(this.map.h, cy * CHUNK + CHUNK));
        if (b.x > r.x + r.w || b.x + b.w < r.x || b.y > r.y + r.h || b.y + b.h < r.y) continue;
        const d = Math.hypot(b.x + b.w / 2 - (r.x + r.w / 2), b.y + b.h / 2 - (r.y + r.h / 2));
        out.push({ cx, cy, d });
      }
    }
    return out.sort((a, b) => a.d - b.d);
  }

  /**
   * Keep the chunks around the camera view baked: start the explored ones that are missing, bake strips until
   * `budget` ms are used (Infinity: all of it now), and drop the farthest when too many are kept.
   */
  update(view, budget = 6) {
    this.frame++;
    const r = { x: view.x - MARGIN, y: view.y - MARGIN, w: view.width + 2 * MARGIN, h: view.height + 2 * MARGIN };
    const want = [];
    for (const { cx, cy } of this.chunksIn(r)) {
      let c = this.chunks.get(this.key(cx, cy));
      if (!c) {
        const x0 = cx * CHUNK, y0 = cy * CHUNK;
        if (!this.explored(x0, y0, Math.min(this.map.w, x0 + CHUNK), Math.min(this.map.h, y0 + CHUNK))) continue;
        c = this.make(cx, cy);
      }
      c.used = this.frame;
      if (c.done && c.look !== this.lookKey) { // the season changed: bake it again behind the old picture
        c.look = this.lookKey;
        c.done = false;
        c.stale = true;
        c.row = 0;
      }
      if (!c.done) want.push(c);
    }
    const t0 = performance.now();
    for (const c of want) {
      while (!c.done && performance.now() - t0 < budget) this.step(c);
      if (performance.now() - t0 >= budget) break;
    }
    this.bakeMs += performance.now() - t0;
    if (this.chunks.size > KEEP) {
      const old = [...this.chunks.values()].filter((c) => c.used !== this.frame).sort((a, b) => a.used - b.used);
      for (const c of old.slice(0, this.chunks.size - KEEP)) this.drop(c);
    }
  }

  /** A new season's look (shader.js LOOK): chunks in view are baked again, a few strips a frame. */
  setLook(look) {
    this.ctx.look = { ...look };
    this.lookKey = lookKey(look);
    for (const c of this.chunks.values()) if (!c.done) { c.row = 0; c.look = this.lookKey; } // half-baked: start over
  }

  /** Re-bake the pixels around tile (x, y) in every baked chunk they fall in. */
  updateTile(x, y) {
    refreshTile(this.ctx, x, y);
    const d = tileDirtyRect(x, y);
    for (let cy = Math.floor((y - 2) / CHUNK); cy <= Math.floor((y + 2) / CHUNK); cy++) {
      for (let cx = Math.floor((x - 2) / CHUNK); cx <= Math.floor((x + 2) / CHUNK); cx++) {
        const chunk = this.chunks.get(this.key(cx, cy));
        if (!chunk) continue;
        if (!chunk.done) {
          chunk.row = Math.min(chunk.row, Math.max(0, d.y - chunk.rect.y)); // re-bake from above the change
          continue;
        }
        const c = chunk.rect;
        const ix = Math.max(d.x, c.x);
        const iy = Math.max(d.y, c.y);
        const iw = Math.min(d.x + d.w, c.x + c.w) - ix;
        const ih = Math.min(d.y + d.h, c.y + c.h) - iy;
        if (iw <= 0 || ih <= 0) continue;
        this.paint(chunk, { x: ix, y: iy, w: iw, h: ih });
        chunk.tex.refresh();
      }
    }
  }
}
