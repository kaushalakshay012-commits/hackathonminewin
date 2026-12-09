const CACHE_NAME = "mydpyojana-v2.4.2-c5ba482a0eafbbd7";
const CORE_ASSETS = [
  "/",
  "/index.html",
  "/logo.png",
  "/icon-192.png",
  "/favicon.png",
  "/favicon.svg",
  "/assets/display-regular.woff",
  "/assets/display-bold.woff",
  "/guide/",
  "/developer/",
  "/disclaimer/",
  "/hi/guide/",
  "/hi/developer/",
  "/hi/disclaimer/",

  "/assets/plan-deva.woff",
  "/assets/plan-deva-bold.woff",
  "/assets/plan-latin.woff",
  "/assets/plan-latin-bold.woff",
  "/assets/netlify-identity-CTi21O6E.js",
  "/manifest.webmanifest",
  "/templates/hda.csv",
  "/templates/inventory.csv",
  "/templates/finance.csv",
  "/assets/workspace-ee49e070bb.css",
  "/assets/workspace-8e666698cb.js",
  "/assets/planning.worker-IwDKPJt1.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("mydpyojana-") && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const skuKey = data.skuKey || "";
  const sku = data.sku || "";
  const targetUrl = sku
    ? "/?sku=" + encodeURIComponent(sku) + "&tab=stock"
    : "/";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ("focus" in client && ["/", "/index.html"].includes(new URL(client.url).pathname)) {
            client.postMessage({
              type: "OPEN_SKU_DECISION",
              skuKey,
              sku,
            });
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
      }),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/.netlify/")) return;

  if (
    url.pathname.startsWith("/assets/") ||
    url.pathname === "/logo.png" ||
    url.pathname === "/og-card.png" ||
    url.pathname === "/icon-192.png" ||
    url.pathname === "/favicon.png" ||
    url.pathname === "/favicon.svg"
  ) {
    event.respondWith(
      caches.match(req).then(
        (cached) =>
          cached ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((cached) =>
          cached ||
          (req.mode === "navigate"
            ? caches.match("/index.html")
            : Response.error()),
        ),
      ),
  );
});
