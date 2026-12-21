import { defineConfig, Plugin } from 'vite';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const d = new Date();
const pad = (n: number) => String(n).padStart(2, '0');
const stamp = `${pad(d.getMonth() + 1)}${pad(d.getDate())}.${pad(d.getHours())}${pad(d.getMinutes())}`;
const sha = (process.env.GITHUB_SHA ?? '').slice(0, 7);
const VERSION = `${pkg.version}-b${stamp}${sha ? '.' + sha : ''}`;
const pages = ['index.html', 'docs/map-study.html'];

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? listFiles(p) : [p];
  });
}

/** Emits sw.js with a precache list of every built asset, keyed by version. */
function serviceWorker(): Plugin {
  return {
    name: 'offline-sw',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const files = new Set<string>(['./', ...pages.map(page => './'+page)]);
      for (const name of Object.keys(bundle)) files.add('./' + name);
      for (const p of listFiles('public')) files.add('./' + relative('public', p).replace(/\\/g, '/'));
      files.delete('./sw.js');
      const src = readFileSync('src/sw-template.js', 'utf8')
        .replace('__VERSION__', VERSION)
        .replace('__ASSETS__', JSON.stringify([...files], null, 1));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: src });
    },
  };
}

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(VERSION) },
  plugins: [serviceWorker()],
  build: { target: 'es2020', assetsInlineLimit: 0, rolldownOptions: { input: pages } },
});
