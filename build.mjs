import * as esbuild from 'esbuild';
import { mkdirSync, copyFileSync, rmSync, readdirSync, statSync, readFileSync, writeFileSync, cpSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';

rmSync('www', { recursive: true, force: true });
mkdirSync('www', { recursive: true });
copyFileSync('src/index.html', 'www/index.html');
copyFileSync('src/manifest.webmanifest', 'www/manifest.webmanifest');
writeFileSync('www/.nojekyll', '');
cpSync('src/icons', 'www/icons', { recursive: true });

await esbuild.build({
  entryPoints: ['src/app.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['safari15'],
  outfile: 'www/app.js',
});

await esbuild.build({
  entryPoints: ['src/styles.css'],
  bundle: true,
  minify: true,
  target: ['safari15'],
  loader: { '.woff2': 'file', '.woff': 'file' },
  assetNames: 'fonts/[name]-[hash]',
  outfile: 'www/styles.css',
});

// service worker: guarda todos los archivos para usar la app sin conexión
const files = [];
const walk = d => readdirSync(d).forEach(f => { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push(relative('www', p).split('\\').join('/')); });
walk('www');
const hash = createHash('sha256'); files.sort().forEach(f => hash.update(f).update(readFileSync(join('www', f))));
const version = hash.digest('hex').slice(0, 12);
const assets = ['./', ...files.filter(f => f !== 'sw.js')];
writeFileSync('www/sw.js', `const CACHE = 'sintotermico-${version}';
const ASSETS = ${JSON.stringify(assets)};
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request).catch(() => caches.match('./'))));
});
`);
console.log('www listo · versión ' + version + ' · ' + assets.length + ' archivos');
