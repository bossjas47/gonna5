// Draws the pixelfx terrain in Phaser: the map is cut into CHUNK x CHUNK tile blocks, each baked once into a
// CanvasTexture. When a tile changes (tree cut, rock mined) only the pixels around it are baked again.
import { worldToTile } from '../rules/iso.js';
import { prepare } from '../terrain/shader.js';
import { bakeRect, tileBounds, tileDirtyRect, CHUNK } from '../terrain/bake.js';

export default class TerrainLayer {
  constructor(scene, map, depth) {
    this.scene = scene;
    this.ctx = prepare(map);
    this.chunks = [];
    const t0 = performance.now();
    for (let cy = 0; cy < Math.ceil(map.h / CHUNK); cy++) {
      for (let cx = 0; cx < Math.ceil(map.w / CHUNK); cx++) {
        const x0 = cx * CHUNK;
        const y0 = cy * CHUNK;
        const x1 = Math.min(map.w, x0 + CHUNK);
        const y1 = Math.min(map.h, y0 + CHUNK);
        const rect = tileBounds(x0, y0, x1, y1);
        const key = `terrain-${cx}-${cy}`;
        if (scene.textures.exists(key)) scene.textures.remove(key);
        const tex = scene.textures.createCanvas(key, rect.w, rect.h);
        const owns = (wx, wy) => {
          const { tx, ty } = worldToTile(wx, wy);
          return tx >= x0 && tx < x1 && ty >= y0 && ty < y1;
        };
        const chunk = { rect, tex, owns, key };
        this.paint(chunk, rect);
        tex.refresh(); // upload to the GPU
        scene.add.image(rect.x, rect.y, key).setOrigin(0).setDepth(depth);
        this.chunks.push(chunk);
      }
    }
    this.bakeMs = Math.round(performance.now() - t0);
  }

  paint(chunk, r) {
    const rgba = bakeRect(this.ctx, r, chunk.owns);
    const img = new ImageData(rgba, r.w, r.h);
    chunk.tex.context.putImageData(img, r.x - chunk.rect.x, r.y - chunk.rect.y);
  }

  /** Re-bake the pixels around tile (x, y) in every chunk they fall in. */
  updateTile(x, y) {
    const d = tileDirtyRect(x, y);
    for (const chunk of this.chunks) {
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
