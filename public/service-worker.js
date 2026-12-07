const STATIC_CACHE = 'attendo-static-assets-v2';
const APP_SCOPE = self.registration.scope;
const OFFLINE_URL = new URL('offline.html', APP_SCOPE).href;
const STATIC_ASSET_PREFIX = new URL('assets/', APP_SCOPE).pathname;
const PRECACHE_URLS = [
  OFFLINE_URL,
  new URL('manifest.webmanifest', APP_SCOPE).href,
  new URL('student.webmanifest', APP_SCOPE).href,
  new URL('icons/icon-180.png', APP_SCOPE).href,
  new URL('icons/icon-192.png', APP_SCOPE).href,
  new URL('icons/icon-512.png', APP_SCOPE).href,
  new URL('icons/icon-maskable-512.png', APP_SCOPE).href
];
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then(cache => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(key => key.startsWith('attendo-static-') && key !== STATIC_CACHE)
        .map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

function isPublicStaticAsset(request, url) {
  return request.method === 'GET'
    && url.origin === self.location.origin
    && url.pathname.startsWith(STATIC_ASSET_PREFIX)
    && !request.headers.has('authorization');
}

function isCacheableStaticResponse(response) {
  if (!response.ok || response.type !== 'basic') return false;
  const cacheControl = response.headers.get('cache-control') || '';
  if (/\b(private|no-store)\b/i.test(cacheControl)) return false;
  const contentType = response.headers.get('content-type') || '';
  return /^(text\/css|text\/javascript|application\/javascript|image\/|font\/|application\/font)/i.test(contentType);
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(new Request(request, { cache: 'no-store' })).catch(async () => (
        await (await caches.open(STATIC_CACHE)).match(OFFLINE_URL)
        || new Response('You are offline. Connect to the internet and refresh to continue using Attendo.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        })
      ))
    );
    return;
  }

  if (!isPublicStaticAsset(request, url)) return;

  event.respondWith((async () => {
    const cache = await caches.open(STATIC_CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;

    const response = await fetch(request);
    if (isCacheableStaticResponse(response)) {
      await cache.put(request, response.clone());
    }
    return response;
  })());
});
