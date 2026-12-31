// Cache hors ligne : coquille du site (réseau d'abord) et images des cartes (cache d'abord).
const VERSION = "corvan-v2";
const COQUILLE = ["./", "index.html", "style.css", "app.js", "config.js", "manifest.webmanifest", "icones/icone.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(COQUILLE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== "corvan-images").map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const estImage = /\/(c|t)\/[0-9a-f]{24}_[0-9a-f]{8}\.webp$/.test(url.pathname);
  if (estImage) {
    e.respondWith(caches.open("corvan-images").then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const rep = await fetch(req);
      if (rep.ok || rep.type === "opaque") c.put(req, rep.clone());
      return rep;
    }));
    return;
  }
  if (url.origin !== location.origin) return;
  e.respondWith(fetch(req).then((rep) => {
    if (rep.ok) caches.open(VERSION).then((c) => c.put(req, rep.clone()));
    return rep;
  }).catch(() => caches.match(req).then((r) => r || caches.match("index.html"))));
});

// toucher une notification « le MJ te confie une carte » : on revient sur le site, directement sur le paquet à découvrir
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const fenetres = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const ici = fenetres.find((c) => new URL(c.url).pathname.startsWith(new URL(self.registration.scope).pathname));
    if (ici) {
      await ici.focus();
      ici.postMessage({ corvan: "paquet" });
    } else {
      await self.clients.openWindow(new URL("./?paquet=1", self.registration.scope).href);
    }
  })());
});
