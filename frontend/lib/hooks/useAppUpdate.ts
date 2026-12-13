'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

// Whether a new version of the app is downloaded and waiting, and a way to switch to it. The service
// worker (scripts/sw-template.js) precaches a new version in the background and then waits instead
// of taking over, so a home-screen app that iOS only ever resumes, never reloads, would otherwise
// keep showing the old one. This looks for a new version on launch and every time the app comes
// back to the front, and reports it once it's fully cached, so switching works with no signal.
//
// Nothing waits on the network: the checks are fire-and-forget, and a failed one just means no
// prompt. The first install is not an update (there's no page controller yet), so it never prompts.
// Production only, like useInstall: `pnpm dev` has no service worker.
export function useAppUpdate(): { ready: boolean; update: () => void } {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const switching = useRef(false);

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    const sw = navigator.serviceWorker;
    let registration: ServiceWorkerRegistration | undefined;

    const offer = (worker: ServiceWorker | null) => {
      if (worker && sw.controller) setWaiting(worker);
    };
    const watch = (reg: ServiceWorkerRegistration) => {
      offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const incoming = reg.installing;
        incoming?.addEventListener('statechange', () => {
          if (incoming.state === 'installed') offer(incoming);
        });
      });
    };
    const check = () => {
      if (document.visibilityState === 'visible') registration?.update().catch(() => {});
    };
    // Only a switch asked for here reloads the page; the very first install also changes the
    // controller, and that must not reload anything.
    const onControllerChange = () => {
      if (switching.current) window.location.reload();
    };

    sw.ready
      .then((reg) => {
        registration = reg;
        watch(reg);
        check();
      })
      .catch(() => {});
    document.addEventListener('visibilitychange', check);
    sw.addEventListener('controllerchange', onControllerChange);
    return () => {
      document.removeEventListener('visibilitychange', check);
      sw.removeEventListener('controllerchange', onControllerChange);
    };
  }, []);

  const update = useCallback(() => {
    if (!waiting) return;
    switching.current = true;
    waiting.postMessage('skip-waiting');
  }, [waiting]);

  return { ready: waiting !== null, update };
}
