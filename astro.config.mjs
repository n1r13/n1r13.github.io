import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import { readdir, readFile, writeFile } from 'node:fs/promises';

// With a relative prefix, scripts look for each other in assets/assets. They already sit side by side.
const siblingScripts = {
  name: 'sibling-scripts',
  hooks: {
    async 'astro:build:done'({ dir }) {
      const folder = new URL('assets/', dir);
      for (const f of (await readdir(folder)).filter((f) => f.endsWith('.js'))) {
        const code = await readFile(new URL(f, folder), 'utf8');
        if (code.includes('./assets/')) await writeFile(new URL(f, folder), code.replaceAll('./assets/', './'));
      }
    },
  },
};

export default defineConfig({
  integrations: [react(), siblingScripts],
  publicDir: '.generated/public', // filled by scripts/prepare.mjs
  devToolbar: { enabled: false },
  build: {
    format: 'file', // robot-arm.html, at the top level
    assets: 'assets',
    assetsPrefix: '.', // relative links, so the site works at any address
  },
});
