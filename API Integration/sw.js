/* Lets the installed app open without a connection.
   Only the app's own files and fonts are stored. Weather is never stored,
   so an old forecast can't appear as if it were current. */
const CACHE = "weather-app-3";
const FILES = [
  "./", "styles.css", "script.js", "js/conditions.js", "js/api.js", "js/charts.js",
  "js/sky.js", "js/install.js", "icon.svg", "icons/icon-192.png", "manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
    .then(() => self.clients.claim()));
});

async function store(request, response) {
  if (response.ok && !response.redirected) await (await caches.open(CACHE)).put(request, response.clone());
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin === location.origin) {
    // Newest files first, stored files only when the network fails.
    event.respondWith(fetch(request).then((response) => store(request, response)).catch(async () =>
      (await caches.match(request, { ignoreSearch: true })) || (request.mode === "navigate" ? caches.match("./") : Response.error())));
  } else if (["fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname)) {
    event.respondWith(caches.match(request).then((hit) => hit || fetch(request).then((response) => store(request, response))));
  }
});
