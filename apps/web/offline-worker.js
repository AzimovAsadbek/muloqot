const bundle = /* build manifest */ null;
const prefix = 'imkon-encounter-';

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(bundle.cacheName);
      try {
        const files = Object.entries(bundle.assets).map(
          ([path, hash]) =>
            new Request(new URL(path, self.location.origin), {
              credentials: 'omit',
              cache: 'reload',
              redirect: 'error',
              integrity: 'sha256-' + hash,
            }),
        );
        await cache.addAll(files);
      } catch (error) {
        await caches.delete(bundle.cacheName);
        throw error;
      }
    })(),
  );
});

self.addEventListener('activate', (event) => {
  // The browser activates updates after clients of the previous worker close.
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith(prefix) && name !== bundle.cacheName) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.search) return;
  const path =
    request.mode === 'navigate' && url.pathname === '/yonma-yon' ? bundle.shell : url.pathname;
  if (!Object.hasOwn(bundle.assets, path)) return;
  event.respondWith(
    (async () =>
      (await caches.match(new URL(path, url.origin), { cacheName: bundle.cacheName })) ||
      fetch(request))(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data !== 'encounter-package-status' || !event.ports[0]) return;
  event.waitUntil(
    (async () => {
      const present = await caches.has(bundle.cacheName);
      const files = present ? await (await caches.open(bundle.cacheName)).keys() : [];
      const paths = new Set(files.map((file) => new URL(file.url).pathname));
      event.ports[0].postMessage(Object.keys(bundle.assets).every((path) => paths.has(path)));
    })(),
  );
});
