self.addEventListener("install", event => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const root = new URL("/", self.location.href);
    const windows = await self.clients.matchAll({type: "window", includeUncontrolled: true});
    const planner = windows.find(client => new URL(client.url).origin === root.origin && new URL(client.url).pathname === "/");
    if (planner) { await planner.focus(); planner.postMessage({action:"view-planning-alerts"}); }
    else await self.clients.openWindow("/#alerts");
  })());
});
