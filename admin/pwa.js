'use strict';

(() => {
  const byId = id => document.getElementById(id);
  const offlineBanner = byId('pwa-offline-banner');
  const installCard = byId('pwa-install-card');
  const installButton = byId('pwa-install-button');
  const installDismiss = byId('pwa-install-dismiss');
  const updateBanner = byId('pwa-update-banner');
  const updateButton = byId('pwa-update-button');
  let deferredInstallPrompt = null;
  let waitingWorker = null;
  let reloadAfterUpdate = false;

  function updateNetworkStatus() {
    if (offlineBanner) offlineBanner.hidden = navigator.onLine;
    document.documentElement.classList.toggle('pwa-is-offline', !navigator.onLine);
  }

  window.addEventListener('online', updateNetworkStatus);
  window.addEventListener('offline', updateNetworkStatus);
  updateNetworkStatus();

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredInstallPrompt = event;
    if (installCard) installCard.hidden = false;
  });

  installButton?.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    const promptEvent = deferredInstallPrompt;
    deferredInstallPrompt = null;
    try {
      await promptEvent.prompt();
      await promptEvent.userChoice;
    } catch (_) {
      // Browser-managed install prompt may be unavailable or dismissed.
    }
    if (installCard) installCard.hidden = true;
  });

  installDismiss?.addEventListener('click', () => {
    if (installCard) installCard.hidden = true;
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    if (installCard) installCard.hidden = true;
  });

  function showUpdate(worker) {
    waitingWorker = worker || null;
    if (updateBanner && waitingWorker) updateBanner.hidden = false;
  }

  updateButton?.addEventListener('click', () => {
    if (!waitingWorker) return;
    reloadAfterUpdate = true;
    updateButton.disabled = true;
    updateButton.textContent = 'Memperbarui…';
    waitingWorker.postMessage({ type: 'PROXYZ_SKIP_WAITING' });
  });

  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloadAfterUpdate) window.location.reload();
    });

    navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' })
      .then(registration => {
        if (registration.waiting && navigator.serviceWorker.controller) showUpdate(registration.waiting);

        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              showUpdate(registration.waiting || installing);
            }
          });
        });

        const checkForUpdate = () => {
          if (navigator.onLine && document.visibilityState !== 'hidden') {
            registration.update().catch(() => {});
          }
        };
        checkForUpdate();
        window.addEventListener('online', checkForUpdate);
        document.addEventListener('visibilitychange', checkForUpdate);
      })
      .catch(() => {
        // PWA enhancement must never block normal Admin Web login or startup.
      });
  }
})();
