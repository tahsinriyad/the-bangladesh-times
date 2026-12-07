// Service worker for The Bangladesh Times push notifications.
// Version: 2026-12-08.2 (bumped so phones drop any stale shell;
// this worker still does NO caching and NO fetching).
// Kept at the site root (client/public/sw.js) so its scope is the
// whole site. It does no caching and no fetching — it only shows a
// notification when the push service delivers one, and opens the
// linked story when the reader taps it.

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = { title: "The Bangladesh Times", body: "", url: "/" };
  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        if (typeof parsed.title === "string" && parsed.title) {
          data.title = parsed.title;
        }
        if (typeof parsed.body === "string") data.body = parsed.body;
        if (typeof parsed.url === "string" && parsed.url) {
          data.url = parsed.url;
        }
        if (typeof parsed.tag === "string" && parsed.tag) {
          data.tag = parsed.tag;
        }
      }
    }
  } catch {
    // A push without a JSON payload still shows the site name.
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body || undefined,
      icon: "/favicon.png",
      badge: "/favicon.png",
      data: { url: data.url },
      // One tray entry per notification: the server sends
      // tag "tbt-<id>"; the fixed tag it used to send meant a
      // second push silently replaced the first unread one.
      tag: data.tag || "tbt-breaking",
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url =
    event.notification.data && typeof event.notification.data.url === "string"
      ? event.notification.data.url
      : "/";
  const target = new URL(url, self.location.origin).href;
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if (client.url === target && "focus" in client) {
            return client.focus();
          }
        }
        if (self.clients.openWindow) return self.clients.openWindow(target);
        return undefined;
      }),
  );
});
