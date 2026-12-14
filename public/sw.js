// Cache only a neutral offline page. Never cache session traffic, credentials,
// personal media, navigation responses or an old app shell during a rehearsal.
const CACHE = "wayhome-phone-offline-v1";
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.add("offline.html")),
  );
});
// No skipWaiting: an update never interrupts an active presentation.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith("wayhome-phone-offline-") && key !== CACHE,
            )
            .map((key) => caches.delete(key)),
        ),
      ),
  );
});
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate" || event.request.method !== "GET")
    return;
  event.respondWith(
    fetch(event.request).catch(() =>
      caches
        .match(new URL("offline.html", self.registration.scope))
        .then((cached) => cached || Response.error()),
    ),
  );
});
