/* Ligne Étudiante – service worker
   À CHAQUE MISE À JOUR DU SITE : augmente VERSION (v1 → v2 → v3…)
   pour que les utilisateurs reçoivent la nouvelle version.
   Ce fichier ne touche jamais aux données (localStorage). */
const VERSION = 'v11';
const PREFIX = 'ligne-etudiante-';
const CACHE = PREFIX + VERSION;
const FONTS = PREFIX + 'fonts';
const MAX_FONTS = 30;
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png',
  './qr-code.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)));
  /* pas de skipWaiting automatique : la page propose « Mettre à jour » */
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((k) => k.startsWith(PREFIX) && k !== CACHE && k !== FONTS)
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

async function trim(name, max) {
  const c = await caches.open(name);
  const keys = await c.keys();
  for (let i = 0; i < keys.length - max; i++) await c.delete(keys[i]);
}

/* pages : réseau d'abord, cache en secours */
async function page(req) {
  const c = await caches.open(CACHE);
  try {
    /* no-cache : redemande toujours au serveur si la page a changé */
    const res = await fetch(new Request(req, { cache: 'no-cache' }));
    if (res && res.ok) c.put('./index.html', res.clone());
    return res;
  } catch (e) {
    return (await c.match('./index.html')) || (await c.match('./')) ||
      new Response('<!doctype html><meta charset="utf-8"><title>Hors ligne</title><p style="font-family:system-ui;padding:24px">Tu es hors ligne et le site n\'a pas encore été enregistré sur cet appareil. Ouvre-le une fois avec une connexion.</p>',
        { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
}

/* fichiers du site : cache d'abord, mise à jour en arrière-plan */
async function asset(req) {
  const c = await caches.open(CACHE);
  const hit = await c.match(req, { ignoreSearch: true });
  const net = fetch(new Request(req, { cache: 'no-cache' })).then((res) => {
    if (res && res.ok) c.put(req, res.clone());
    return res;
  }).catch(() => null);
  return hit || (await net) || Response.error();
}

/* polices Google : cache d'abord (cache séparé et limité) */
async function font(req) {
  const c = await caches.open(FONTS);
  const hit = await c.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res && (res.ok || res.type === 'opaque')) { c.put(req, res.clone()); trim(FONTS, MAX_FONTS); }
    return res;
  } catch (e) {
    /* hors ligne sans police en cache : la police système prend le relais */
    return req.destination === 'style'
      ? new Response('', { headers: { 'Content-Type': 'text/css' } })
      : Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    event.respondWith(req.mode === 'navigate' ? page(req) : asset(req));
  } else if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(font(req));
  }
  /* tout le reste : le navigateur s'en occupe, rien n'est mis en cache */
});
