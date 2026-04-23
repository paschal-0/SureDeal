self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {};
  }

  const title = payload.title || "SureDeal";
  const options = {
    body: payload.body || "You have a new update.",
    icon: "/next.svg",
    badge: "/next.svg",
    data: {
      link: payload.link || "/dashboard/notifications",
      type: payload.type || "SYSTEM",
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link =
    event.notification && event.notification.data && event.notification.data.link
      ? event.notification.data.link
      : "/dashboard/notifications";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if ("focus" in client) {
            client.navigate(link);
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(link);
        }
        return undefined;
      })
  );
});

