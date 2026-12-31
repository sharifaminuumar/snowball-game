// Keeps the game's files on the phone after the first visit, so it opens fast
// and still starts with a weak connection. Bump VERSION when the files change.
const VERSION = 'chale-snow-3d-v2';
const FILES = [
  './', 'index.html', 'style.css', 'manifest.webmanifest',
  'js/core.js', 'js/audio.js', 'js/art.js', 'js/fx.js', 'js/world3d.js', 'js/fighters3d.js',
  'js/three/three.module.min.js', 'js/three/GLTFLoader.js', 'js/three/BufferGeometryUtils.js',
  'models/fighters.glb', 'models/street.glb', 'models/props.glb',
  'js/fight.js', 'js/fightai.js', 'js/pad.js', 'js/input.js', 'js/view.js', 'js/main.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-180.png',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok && new URL(e.request.url).origin === location.origin) {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(e.request, copy));
      }
      return res;
    }).catch(() => hit))
  );
});
