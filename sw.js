const cache = "krikbuzz-v3";
self.oninstall = (e) =>
  e.waitUntil(
    caches
      .open(cache)
      .then((c) =>
        c.addAll([
          "/",
          "/style.css",
          "/app.js",
          "/manifest.webmanifest",
          "/icon.svg",
        ]),
      ),
  );
self.onfetch = (e) => {
  if (
    ![
      "/",
      "/style.css",
      "/app.js",
      "/manifest.webmanifest",
      "/icon.svg",
    ].includes(new URL(e.request.url).pathname)
  )
    return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
};

self.onpush = (e) => {
  const m = e.data.json();
  e.waitUntil(
    self.registration.showNotification(m.title, {
      tag: "wicket-" + m.seq,
      icon: "/icon.svg",
    }),
  );
};
self.onnotificationclick = (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow("/"));
};
self.onactivate = (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("krikbuzz-") && k !== cache)
            .map((k) => caches.delete(k)),
        ),
      ),
  );
