/* Offline shell for Home Board. Calendar feeds are never cached here. */
var CACHE = "home-board-v6";
var FILES = [
  "./",
  "./index.html",
  "./css/app.css",
  "./js/ics.js",
  "./js/db.js",
  "./js/model.js",
  "./js/sync.js",
  "./js/app.js",
  "./manifest.webmanifest",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./fonts/Barlow-Regular.ttf",
  "./fonts/Barlow-Bold.ttf",
  "./samples/family-sample.ics"
];

self.addEventListener("install", function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) {
    return cache.addAll(FILES);
  }));
  if (self.skipWaiting) self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (key) {
      return key !== CACHE;
    }).map(function (key) {
      return caches.delete(key);
    }));
  }));
  if (self.clients && self.clients.claim) self.clients.claim();
});

self.addEventListener("fetch", function (event) {
  var url;
  if (event.request.method !== "GET") return;
  try { url = new URL(event.request.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf("/api/") === 0) return;
  event.respondWith(fetch(event.request).then(function (res) {
    if (res && res.ok) {
      var copy = res.clone();
      caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
    }
    return res;
  }).catch(function () {
    return caches.match(event.request).then(function (cached) {
      if (cached) return cached;
      if (event.request.mode === "navigate") return caches.match("./index.html");
      return new Response("", { status: 504, statusText: "Offline" });
    });
  }));
});
