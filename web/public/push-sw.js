/* Service worker des notifications push ChessBar (messages Firebase Cloud Messaging).
 * Aucun SDK chargé ici : on affiche le titre et le texte reçus, puis on ouvre le lien au clic.
 */

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {};
  }
  const notification = payload.notification || {};
  const data = payload.data || {};
  const link = (payload.fcmOptions && payload.fcmOptions.link) || data.url || "/espace/notifications";
  event.waitUntil(
    self.registration.showNotification(notification.title || "ChessBar", {
      body: notification.body || "",
      icon: "/favicon.ico",
      data: { link },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const raw = (event.notification.data && event.notification.data.link) || "/";
  // Uniquement des liens vers notre propre site
  const target = new URL(raw, self.location.origin);
  const url = target.origin === self.location.origin ? target.href : self.location.origin;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => w.url === url);
      return open ? open.focus() : self.clients.openWindow(url);
    }),
  );
});
