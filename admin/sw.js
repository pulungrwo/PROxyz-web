'use strict';

// PROxyz Admin PWA: cache the public app shell only.
// API calls, authentication responses, OTP challenges and user data are never cached.
const CACHE_PREFIX = 'proxyz-admin-shell-';
const CACHE_VERSION = 'v1.5.54';
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}`;
const SCOPE_URL = new URL(self.registration.scope);
const BASE_PATH = SCOPE_URL.pathname.endsWith('/') ? SCOPE_URL.pathname : `${SCOPE_URL.pathname}/`;
const OFFLINE_URL = new URL('offline.html', SCOPE_URL).href;
const INDEX_URL = new URL('index.html', SCOPE_URL).href;
const INSTALL_URL = new URL('install/index.html', SCOPE_URL).href;

const STATIC_FILES = new Set([
  'admin.css',
  'admin.js',
  'offline-store.js',
  'config.js',
  'index.html',
  'install/index.html',
  'pwa.js',
  'manifest.webmanifest',
  'icons/proxyz-admin.svg',
  'icons/proxyz-admin-180.png',
  'icons/proxyz-admin-192.png',
  'icons/proxyz-admin-512.png'
]);

const PRECACHE_URLS = [
  'index.html?v=1.5.54',
  'install/index.html?v=1.5.54',
  'admin.css?v=1.5.54',
  'config.js?v=242',
  'admin.js?v=1.5.54',
  'offline-store.js?v=1.5.54',
  'pwa.js?v=1.5.54',
  'manifest.webmanifest?v=1.5.54',
  'icons/proxyz-admin.svg',
  'icons/proxyz-admin-180.png',
  'icons/proxyz-admin-192.png',
  'icons/proxyz-admin-512.png'
].map(path => new URL(path, SCOPE_URL).href);

function isInScope(url) {
  return url.origin === self.location.origin && url.pathname.startsWith(BASE_PATH);
}

function isAdminEntry(url) {
  return url.pathname === BASE_PATH || url.pathname === `${BASE_PATH}index.html`;
}

function isInstallEntry(url) {
  return url.pathname === `${BASE_PATH}install/` || url.pathname === `${BASE_PATH}install/index.html`;
}

function isStaticAsset(url) {
  if (!isInScope(url)) return false;
  return STATIC_FILES.has(url.pathname.slice(BASE_PATH.length));
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Offline fallback is required; optional shell files fail independently so one
    // transient CDN/static-host issue cannot prevent the worker from installing.
    await cache.add(new Request(OFFLINE_URL, { cache: 'reload' }));
    await Promise.all(PRECACHE_URLS.map(async href => {
      try {
        const response = await fetch(new Request(href, { cache: 'reload', credentials: 'same-origin' }));
        if (response.ok && response.type === 'basic') await cache.put(href, response.clone());
      } catch (_) {
        // The asset is retried on the next successful page visit.
      }
    }));
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames
      .filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'PROXYZ_SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Explicitly bypass cross-origin API hosts and every URL outside /admin/.
  if (!isInScope(url)) return;

  if (request.mode === 'navigate' && (isAdminEntry(url) || isInstallEntry(url))) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const isInstall = isInstallEntry(url);
      const cacheKey = isInstall ? INSTALL_URL : INDEX_URL;
      try {
        // Prefer the current public HTML, but keep an app-shell copy for cold offline starts.
        const response = await fetch(new Request(request, { cache: 'no-store' }));
        if (response.ok && response.type === 'basic') await cache.put(cacheKey, response.clone());
        return response;
      } catch (_) {
        const cachedShell = await cache.match(cacheKey, { ignoreSearch: true });
        if (cachedShell) return cachedShell;
        return await cache.match(OFFLINE_URL) || new Response(
          'PROxyz sedang offline. Sambungkan kembali internet lalu muat ulang halaman.',
          { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }
        );
      }
    })());
    return;
  }

  if (!isStaticAsset(url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(request);
      if (response.ok && response.type === 'basic') await cache.put(request, response.clone());
      return response;
    } catch (_) {
      const cached = await cache.match(request) || await cache.match(request, { ignoreSearch: true });
      return cached || new Response('', { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
  })());
});
