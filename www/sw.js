const CACHE = 'sintotermico-f597ce463749';
const ASSETS = ["./",".nojekyll","app.js","fonts/bricolage-grotesque-latin-700-normal-4VRD6Q6M.woff","fonts/bricolage-grotesque-latin-700-normal-TDD6IXKC.woff2","fonts/ibm-plex-mono-latin-400-normal-4MWPPJAM.woff","fonts/ibm-plex-mono-latin-400-normal-A2WATXFY.woff2","fonts/ibm-plex-mono-latin-500-normal-33HAQIPI.woff2","fonts/ibm-plex-mono-latin-500-normal-EJMP6L36.woff","fonts/inter-latin-400-normal-55WT6UWF.woff2","fonts/inter-latin-400-normal-FR5HOXA4.woff","fonts/inter-latin-500-normal-W62DVTXI.woff2","fonts/inter-latin-500-normal-ZNGIZ2YB.woff","fonts/inter-latin-600-normal-R6Y2SZCR.woff2","fonts/inter-latin-600-normal-ZYHV6QZT.woff","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable-512.png","index.html","manifest.webmanifest","styles.css"];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request).catch(() => caches.match('./'))));
});
