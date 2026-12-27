self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : { title: "DSA tracker", body: "" };
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body, tag: data.tag, icon: "/icon-192.png", badge: "/badge-96.png", data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data.url, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((tabs) => {
      const open = tabs.find((t) => new URL(t.url).origin === self.location.origin);
      return open ? open.focus().then((t) => t.navigate(url)).catch(() => self.clients.openWindow(url)) : self.clients.openWindow(url);
    }),
  );
});
