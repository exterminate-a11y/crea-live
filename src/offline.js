// Asks the browser to keep the app and the houses on the phone. The app works without either, so a
// refusal is not shown to anybody.

const CHECK_MS = 60 * 60 * 1000; // a home screen app can stay open for days, so it looks for updates on return

export function startOffline({ navigator, document, now = Date.now }) {
  quietly(async () => {
    const { storage } = navigator;
    if (storage?.persist && !(await storage.persisted())) await storage.persist();
  });
  quietly(async () => {
    const workers = navigator.serviceWorker; // missing on pages without https
    if (!workers) return;
    let checked = now();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || now() - checked < CHECK_MS) return;
      checked = now();
      quietly(async () => (await workers.register('sw.js')).update());
    });
    await workers.register('sw.js'); // opening the page already makes the browser look for an update
  });
}

async function quietly(work) {
  try {
    await work();
  } catch (e) {
    console.warn(e);
  }
}
