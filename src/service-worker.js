/* Stores the app's own files so it works offline. Google Drive requests are never touched. */
const CACHE = 'photobooth-__VERSION__'
const FILES = __FILES__

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))),
  )
})

// No skipWaiting: a new version only takes over once every open tab is closed, never mid-batch.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('photobooth-') && k !== CACHE).map((k) => caches.delete(k))),
    ),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const key = request.mode === 'navigate' ? 'index.html' : request
      return (await cache.match(key, { ignoreSearch: request.mode === 'navigate' })) ?? fetch(request)
    }),
  )
})
