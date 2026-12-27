const CACHE_NAME = "up-fitness-pwa-v2";
const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./styles.css",
  "./favicon.svg",
  "./manifest.webmanifest",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./js/app.js",
  "./js/agent.js",
  "./js/anatomy-svg.js",
  "./js/kb-data.js",
  "./js/kb.js",
  "./js/llm.js",
  "./js/markdown.js",
  "./js/planner.js",
  "./js/storage.js",
  "./js/ui-assets.js",
  "./js/validator.js",
  "./js/vision.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // 外部 API（DeepSeek / 维基 / PubMed）和本机代理一律直连不缓存
  if (url.origin !== self.location.origin || url.pathname.startsWith("/__")) return;

  // 同源静态资源采用 Network-First（在线时自动拿最新版，地下室无网自动读离线缓存）
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match("./index.html")))
  );
});
