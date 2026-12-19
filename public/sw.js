/* Expensy iOS Web Push Service Worker (no financial API caching) */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "Expensy",
    body: "Open Expensy to check your reminders.",
    url: "/",
    tag: "expensy-reminder",
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        if (typeof parsed.title === "string" && parsed.title.trim()) {
          payload.title = parsed.title;
        }
        if (typeof parsed.body === "string" && parsed.body.trim()) {
          payload.body = parsed.body;
        }
        if (typeof parsed.url === "string" && parsed.url.startsWith("/")) {
          payload.url = parsed.url;
        }
        if (typeof parsed.tag === "string" && parsed.tag.trim()) {
          payload.tag = parsed.tag;
        }
      }
    } catch {
      const fallbackText = event.data.text();
      if (fallbackText && fallbackText.trim()) {
        payload.body = fallbackText;
      }
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: payload.tag,
      renotify: true,
      data: { url: payload.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const rawUrl =
    event.notification &&
    event.notification.data &&
    typeof event.notification.data.url === "string"
      ? event.notification.data.url
      : "/";
  const targetPath = rawUrl.startsWith("/") ? rawUrl : "/";
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if (client.url.startsWith(self.location.origin) && "focus" in client) {
            if ("navigate" in client) {
              return client.navigate(targetUrl).then(() => client.focus());
            }
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      }),
  );
});
