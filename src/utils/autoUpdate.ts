const CURRENT_APP_VERSION =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';

const RELOAD_GUARD_KEY = 'baatcheet_auto_update_guard_v1';

interface UpdateGuardRecord {
  version: string;
  at: number;
}

declare global {
  interface Window {
    __isVaultLocked?: boolean;
  }
}

function canAttemptReloadFor(targetVersion: string): boolean {
  try {
    const raw = sessionStorage.getItem(RELOAD_GUARD_KEY);
    if (!raw) return true;
    const parsed = JSON.parse(raw) as UpdateGuardRecord;
    if (parsed.version === targetVersion && Date.now() - parsed.at < 60_000) {
      return false;
    }
    return true;
  } catch {
    return true;
  }
}

function markReloadAttempt(targetVersion: string) {
  try {
    sessionStorage.setItem(
      RELOAD_GUARD_KEY,
      JSON.stringify({ version: targetVersion, at: Date.now() } satisfies UpdateGuardRecord)
    );
  } catch {
    // Ignore storage errors
  }
}

function isSafeToReloadNow(): boolean {
  return !window.__isCallActive && !window.__isFilePickerOpen;
}

/**
 * Checks `/version.json` in the background and reloads seamlessly whenever a newer
 * Cloudflare deployment goes live — deferring automatically if a call or file upload is active.
 */
export function installLiveAutoUpdater(onUpdating?: (version: string) => void): () => void {
  if (typeof window === 'undefined' || CURRENT_APP_VERSION === 'dev') {
    return () => {};
  }

  let stopped = false;
  let lastCheckAt = 0;
  let pendingVersion: string | null = null;
  let deferredTimer: number | null = null;
  let reloadScheduled = false;

  const triggerReload = async (version: string) => {
    if (stopped || reloadScheduled || !canAttemptReloadFor(version)) return;
    reloadScheduled = true;
    markReloadAttempt(version);

    if ('serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          await reg.update().catch(() => {});
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
        }
      } catch {
        // Ignore SW update errors
      }
    }

    if (window.__isVaultLocked) {
      window.location.reload();
      return;
    }

    onUpdating?.(version);
    window.setTimeout(() => {
      if (!stopped && isSafeToReloadNow()) {
        window.location.reload();
      } else {
        reloadScheduled = false;
      }
    }, 900);
  };

  const scheduleDeferredCheck = () => {
    if (deferredTimer !== null || stopped) return;
    deferredTimer = window.setInterval(() => {
      if (stopped || !pendingVersion) {
        if (deferredTimer !== null) {
          clearInterval(deferredTimer);
          deferredTimer = null;
        }
        return;
      }
      if (isSafeToReloadNow()) {
        const target = pendingVersion;
        pendingVersion = null;
        if (deferredTimer !== null) {
          clearInterval(deferredTimer);
          deferredTimer = null;
        }
        void triggerReload(target);
      }
    }, 2000);
  };

  const checkForUpdate = async (force = false) => {
    if (stopped || !navigator.onLine) return;
    const now = Date.now();
    if (!force && now - lastCheckAt < 25_000) return;
    lastCheckAt = now;

    try {
      const res = await fetch(`/version.json?t=${now}`, { cache: 'no-store' });
      if (!res.ok) return;
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) return;
      const data = (await res.json()) as { version?: string } | null;
      const remoteVersion = typeof data?.version === 'string' ? data.version.trim() : '';
      if (!remoteVersion || remoteVersion === CURRENT_APP_VERSION) return;

      if (!canAttemptReloadFor(remoteVersion)) return;

      if (isSafeToReloadNow()) {
        void triggerReload(remoteVersion);
      } else {
        pendingVersion = remoteVersion;
        scheduleDeferredCheck();
      }
    } catch {
      // Ignore transient network errors
    }
  };

  const onVisibleOrFocus = () => {
    if (document.visibilityState === 'visible') {
      void checkForUpdate(false);
    }
  };

  const onOnline = () => {
    void checkForUpdate(true);
  };

  const initialTimer = window.setTimeout(() => void checkForUpdate(true), 1500);
  const pollTimer = window.setInterval(() => void checkForUpdate(false), 180_000);
  window.addEventListener('focus', onVisibleOrFocus);
  window.addEventListener('online', onOnline);
  document.addEventListener('visibilitychange', onVisibleOrFocus);

  return () => {
    stopped = true;
    clearTimeout(initialTimer);
    clearInterval(pollTimer);
    if (deferredTimer !== null) clearInterval(deferredTimer);
    window.removeEventListener('focus', onVisibleOrFocus);
    window.removeEventListener('online', onOnline);
    document.removeEventListener('visibilitychange', onVisibleOrFocus);
  };
}
