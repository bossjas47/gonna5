import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // relative paths so the build runs from any folder (itch.io, GitHub Pages)
  // `npx wrangler dev --port 8787` runs the room server; the dev page reaches it through /api
  server: { host: true, proxy: { '/api': { target: 'http://localhost:8787', ws: true } } },
});
