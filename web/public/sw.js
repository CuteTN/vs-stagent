// 📱 The phone app's service worker (Phase 29c, wiki/devices.md). It runs even when the app is closed: the phone wakes it
// for each push from your PC (encrypted for this phone only), and it shows the notification.
// - one notification per item: the tag replaces an older one for the same session / reminder (D-1068)
// - each push says which items still wait (`still`): the others are closed, best effort (D-1081)
// - a waiting session's notification has [👁️ Seen] where the phone shows buttons (Android) (D-1077)
// - ⛽ a capped session's notification has [▶ Auto cont] (or [▶ Continue] past the reset) (Phase 29e, D-1102)
// - a tap opens the app on that item
// - 🩺 a connection test's push tells the open app it arrived (D-1107)

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let p;
  try {
    p = e.data ? e.data.json() : {};
  } catch {
    p = { title: 'VS-Stagent', body: e.data ? e.data.text() : '' };
  }
  e.waitUntil(
    (async () => {
      if (Array.isArray(p.still)) {
        for (const n of await self.registration.getNotifications()) if (n.tag && n.tag !== p.tag && n.tag !== 'test' && !p.still.includes(n.tag)) n.close();
      }
      const seen = (p.kind === 'wait' || p.kind === 'alarm') && p.item;
      const cont = p.kind === 'capped' && p.item && (p.cont === 'auto' || p.cont === 'now');
      await self.registration.showNotification(p.title || 'VS-Stagent', {
        body: p.body || '',
        tag: p.tag || 'stagent',
        renotify: true,
        icon: '/icon-192.png',
        timestamp: p.at || Date.now(),
        data: { item: p.item || null },
        actions: seen ? [{ action: 'seen', title: '👁️ Seen' }] : cont ? [{ action: 'cont', title: p.cont === 'now' ? '▶ Continue' : '▶ Auto cont' }] : [],
      });
      // 🩺 a connection test: tell the open app it arrived (D-1107)
      if (p.kind === 'test' && p.test) for (const w of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) w.postMessage({ type: 'test-arrived', id: p.test });
    })(),
  );
});

// a button pressed on a phone that just woke up: its Tailscale may need a few seconds to be back, so a failed try is
// tried again (3 tries over ~15 s) before "Can't reach your PC" (D-1106). The PC ignores a repeat of the same press
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function actWithRetry(body) {
  for (const wait of [0, 3000, 8000]) {
    if (wait) await sleep(wait);
    const r = await fetch('/phone/api/act', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(6000) }).catch(() => undefined);
    if (r && r.status < 500) return r;
  }
  return undefined;
}

self.addEventListener('notificationclick', (e) => {
  const n = e.notification;
  const item = n.data && n.data.item;
  n.close();
  e.waitUntil(
    (async () => {
      if ((e.action === 'seen' || e.action === 'cont') && item) {
        // 👁️ / ⛽ straight to the PC, without opening the app
        const r = await actWithRetry({ action: e.action, id: item });
        const what = e.action === 'seen' ? '“Seen” wasn’t saved' : 'Auto continue wasn’t set';
        if (!r || r.status >= 500 || r.status === 401) await self.registration.showNotification('Can’t reach your PC', { body: `${what}. Is Tailscale on, on this phone? Open the app to try again.`, tag: 'offline', icon: '/icon-192.png' });
        else if (e.action === 'cont' || !r.ok) {
          // the PC's answer ("⛽ Continues at 3:46pm." / "That session isn’t capped any more."), quietly
          const b = await r.json().catch(() => ({}));
          if (b.message) await self.registration.showNotification(b.message, { body: n.title, tag: item, icon: '/icon-192.png', silent: true });
        }
        return;
      }
      const url = item ? `/?item=${encodeURIComponent(item)}` : '/';
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const w of wins) {
        await w.focus();
        w.postMessage({ type: 'open', item: item || null });
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
