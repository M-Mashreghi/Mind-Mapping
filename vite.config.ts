import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

/** Every browser the app runs in reads WOFF2, so the older WOFF copy of each font stays out of the build. */
function woff2Only(): Plugin {
  return {
    name: 'woff2-only',
    enforce: 'pre',
    transform(code, id) {
      if (!/@fontsource.*\.css/.test(id)) return;
      return { code: code.replace(/,\s*url\([^)]*\.woff\)\s*format\('woff'\)/g, ''), map: null };
    },
  };
}

/** Tells the service worker which files this build is made of, so it can fetch them for offline use. */
function offlineFiles(): Plugin {
  let out = '';
  return {
    name: 'offline-files',
    apply: 'build',
    configResolved(c) { out = join(c.root, c.build.outDir); },
    writeBundle(_options, bundle) {
      const files = Object.keys(bundle).filter((f) => f.startsWith('assets/')).sort().map((f) => `./${f}`);
      // The app itself and the two fonts nearly every map uses; other fonts are kept once used.
      const core = files.filter((f) => /\.(js|css)$/.test(f) || /(inter-latin|vazirmatn-arabic)-\d+-normal/.test(f));
      const page = Object.values(bundle).find((f) => f.fileName === 'index.html');
      const version = createHash('sha256').update(files.join()).update(page?.type === 'asset' ? page.source : '').digest('hex').slice(0, 12);
      const path = join(out, 'sw.js');
      const build = JSON.stringify({ version, files, core });
      writeFileSync(path, readFileSync(path, 'utf8').replace(/const BUILD = .*;/, () => `const BUILD = ${build};`));
    },
  };
}

export default defineConfig({
  plugins: [react(), woff2Only(), offlineFiles()],
  // Relative paths so the build loads from file:// inside Electron.
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // The page's security policy does not allow fonts written into the CSS: keep them as files.
    assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined),
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{ts,tsx}'],
  },
});
