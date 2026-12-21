async function mount() {
  const root = document.getElementById('app')!;
  if (!new URLSearchParams(location.search).has('radio')) {
    const [{ GameController }, { mountGame }, { openAcousticRoom }] = await Promise.all([
      import('./games/naval/controller'), import('./games/naval/ui'), import('./net/acoustic-room'),
    ]);
    let store: Storage | undefined;
    try { store = window.localStorage; } catch { /* Play can continue without a save. */ }
    const controller = new GameController(openAcousticRoom, store);
    const unmount = mountGame(root, controller);
    window.addEventListener('pagehide', () => { unmount(); void controller.close(); }, { once: true });
  } else {
    const [{ station }, { mountStation }] = await Promise.all([import('./station'), import('./station-view/station')]);
    const unmount = mountStation(root);
    window.addEventListener('pagehide', () => { unmount(); void station.stop(); }, { once: true });
  }
}

void mount();
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });

if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) {
  const update = document.querySelector<HTMLButtonElement>('#update')!;
  let updating = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (updating) location.reload();
  });
  const offerUpdate = (worker: ServiceWorker) => {
    update.hidden = false;
    update.onclick = () => {
      updating = true;
      worker.postMessage('skipWaiting');
    };
  };
  navigator.serviceWorker.register('./sw.js').then(reg => {
    if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(worker);
      });
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void reg.update().catch(() => {});
    });
  }).catch(error => console.warn('Offline installation unavailable', error));
}
