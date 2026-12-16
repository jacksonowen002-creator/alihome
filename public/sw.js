/* Alihome service worker: precaches the offline page and brand assets, serves pages
   network-first (offline page as fallback) and static assets cache-first. */
const VERSION = "alihome-v1";
const OFFLINE = "/offline";
const PRECACHE = [OFFLINE, "/brand/icon-192.png", "/brand/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((c) => Promise.all(PRECACHE.map((u) => c.add(u).catch(() => undefined))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE).then((r) => r || Response.error())));
    return;
  }

  const isStatic = url.pathname.startsWith("/_next/static/") || /^\/(design|photos|brand|fonts)\//.test(url.pathname) || url.pathname.startsWith("/_next/image");
  if (isStatic) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(VERSION).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});

/* Push: shown when Alihome isn't in front of the person (the open page has its own banner). Safari takes the
   permission away from sites that receive a push without showing it, so there it is always shown. */
self.addEventListener("push", (event) => {
  let m = {};
  try {
    m = event.data.json();
  } catch {
    /* an empty or unreadable push still has to show something */
  }
  const safari = /AppleWebKit/.test(self.navigator.userAgent) && !/Chrome|Chromium|Android/.test(self.navigator.userAgent);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((open) => {
      if (!safari && open.some((c) => c.visibilityState === "visible" && c.focused)) return;
      return self.registration.showNotification(m.title || "Alihome", {
        body: m.body || "You have a new notification",
        icon: "/brand/icon-192.png",
        badge: "/brand/icon-192.png",
        tag: m.tag || "alihome",
        renotify: true,
        data: { href: m.href },
      });
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Only ever a page of this site.
  let url = new URL("/", self.location.origin);
  try {
    const u = new URL(event.notification.data?.href || "/", self.location.origin);
    if (u.origin === self.location.origin) url = u;
  } catch {
    /* home page */
  }
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (open) => {
      for (const c of open) {
        try {
          await c.focus();
          if (c.url !== url.href) await c.navigate(url.href);
          return;
        } catch {
          /* a page this worker doesn't control yet: try the next, or open a new one */
        }
      }
      await self.clients.openWindow(url.href);
    }),
  );
});
