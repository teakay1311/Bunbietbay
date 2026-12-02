self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    await self.clients.claim();
    const pages = await self.clients.matchAll({ type: 'window' });
    await Promise.allSettled(pages.map((page) => page.navigate(page.url)));
  })());
});
