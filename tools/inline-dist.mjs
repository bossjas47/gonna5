// Writes server/dist-inline.gen.js: every file of dist/ as a string, so the Worker can serve the game without
// the assets binding (wrangler.inline.jsonc). Used when the asset upload is not possible from where we deploy.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, extname } from 'node:path';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml' };
const out = {};
const walk = (d) => {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p);
    else if (TYPES[extname(n)]) out['/' + relative('dist', p).split('\\').join('/')] = { type: TYPES[extname(n)], body: readFileSync(p, 'utf8') };
    else throw new Error(`cannot inline ${p}: not a text file`);
  }
};
walk('dist');
writeFileSync('server/dist-inline.gen.js', `export default ${JSON.stringify(out)};\n`);
console.log('server/dist-inline.gen.js', Object.keys(out).length, 'files');
