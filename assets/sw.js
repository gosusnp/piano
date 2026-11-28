/* Service worker: makes the app installable and usable offline.
 *
 * VERSION and PRECACHE are stamped at image build time by scripts/stamp-sw.sh (version = the commit, file list = everything in
 * assets/). Served from source (make serve) they stay as placeholders and this worker does nothing, so local development is never
 * served from a cache.
 *
 * Two caches:
 *   piano-static : vendor/ and samples/ — their names carry versions and never change, so they survive across releases
 *                  (a deploy does not re-download the 2 MB of piano samples)
 *   piano-app-<VERSION> : everything else; replaced as a unit on every release
 */
const VERSION = '__VERSION__';
const PRECACHE = /*PRECACHE*/[];
const DEV = VERSION.startsWith('__');
const STATIC = 'piano-static';
const APP = 'piano-app-' + VERSION;
const isStatic = (path) => path.startsWith('vendor/') || path.startsWith('samples/');
// App files are fetched with cache:'reload' (skips the browser's HTTP cache) AND a ?v=<release> query (a URL no CDN or proxy
// can have cached from an earlier release), so "version = commit" holds even behind a cache that ignores our headers.
// Lookups use ignoreSearch, so the page's plain /style.css still finds the entry.
// (vendor/ and samples/ are immutable by name, so the plain URL is fine for them.)
const fresh = (path) => new Request(path + (path.includes('?') ? '&' : '?') + 'v=' + VERSION, { cache: 'reload' });

self.addEventListener('install', (event) => {
  if (DEV) return;
  event.waitUntil((async () => {
    const stat = await caches.open(STATIC), app = await caches.open(APP);
    for (const path of PRECACHE) {
      if (isStatic(path)) { if (!(await stat.match(path))) await stat.add(path); }
    }
    await app.addAll(['./', ...PRECACHE.filter((p) => !isStatic(p))].map(fresh));
    // no skipWaiting() here: the page offers "Reload" so an update never swaps code under someone mid-song
  })());
});

self.addEventListener('message', (event) => { if (event.data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    if (DEV) { await self.registration.unregister(); return; }
    for (const key of await caches.keys()) if (key.startsWith('piano-app-') && key !== APP) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (DEV || req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  event.respondWith((async () => {
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try { return await fetch(req); }
    catch (e) {
      if (req.mode === 'navigate') { const home = await caches.match('./'); if (home) return home; }   // offline, unknown page → the app
      throw e;
    }
  })());
});
