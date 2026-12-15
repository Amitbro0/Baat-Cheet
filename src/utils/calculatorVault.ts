// ==========================================
// CONFIGURATION
// ==========================================
// Dynamic Time-Lock: Vault opens ONLY when the entered expression matches
// the current local clock hour (e.g. "10" at 10:xx, or 12h/24h HH / HHMM).

declare global {
  interface Window {
    Capacitor?: { isNativePlatform?: () => boolean };
    cordova?: unknown;
    ReactNativeWebView?: unknown;
    __isCallActive?: boolean;
    __isFilePickerOpen?: boolean;
  }
}

/**
 * Strict Mobile App detection:
 * Returns true ONLY inside Capacitor, Cordova, React Native WebView, Android WebView,
 * Standalone installed PWA, or explicit `?app=mobile` launch parameter.
 * Normal desktop and mobile web browsers ALWAYS return false.
 */
export function isMobileApp(): boolean {
  if (typeof window === 'undefined') return false;
  const isCapacitor = Boolean(
    window.Capacitor &&
      window.Capacitor.isNativePlatform &&
      window.Capacitor.isNativePlatform()
  );
  const isCordova = Boolean(window.cordova);
  const isReactNativeWebView = Boolean(window.ReactNativeWebView);
  const isAndroidWebView = /; wv\)/i.test(navigator.userAgent);
  const isStandalonePWA =
    Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches) ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone === true);
  const hasAppFlag =
    new URLSearchParams(window.location.search).get('app') === 'mobile';

  return (
    isCapacitor ||
    isCordova ||
    isReactNativeWebView ||
    isAndroidWebView ||
    isStandalonePWA ||
    hasAppFlag
  );
}

let domFilePickerOpen = false;
let activeModalPickerCount = 0;

function syncFilePickerGlobalFlag() {
  if (typeof window !== 'undefined') {
    window.__isFilePickerOpen = domFilePickerOpen || activeModalPickerCount > 0;
  }
}

/**
 * Marks an in-app camera or media modal as active so auto-lock waits cleanly.
 * Returns a cleanup callback to decrement on unmount/close.
 */
export function retainModalPickerGuard(): () => void {
  activeModalPickerCount += 1;
  syncFilePickerGlobalFlag();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeModalPickerCount = Math.max(0, activeModalPickerCount - 1);
    syncFilePickerGlobalFlag();
  };
}

/**
 * Installs global capture listeners on native file pickers (`<input type="file">`)
 * so Android WebView background transitions during gallery/document picking
 * never accidentally lock the user out. Returns a cleanup function.
 */
export function installGlobalFilePickerGuard(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  window.__isCallActive = window.__isCallActive ?? false;
  domFilePickerOpen = false;
  syncFilePickerGlobalFlag();

  let clearTimer: number | null = null;
  const scheduleClear = (delayMs = 900) => {
    if (clearTimer !== null) window.clearTimeout(clearTimer);
    clearTimer = window.setTimeout(() => {
      domFilePickerOpen = false;
      syncFilePickerGlobalFlag();
      clearTimer = null;
    }, delayMs);
  };

  const onCaptureClick = (e: Event) => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      target.tagName === 'INPUT' &&
      (target as HTMLInputElement).type === 'file'
    ) {
      if (clearTimer !== null) {
        window.clearTimeout(clearTimer);
        clearTimer = null;
      }
      domFilePickerOpen = true;
      syncFilePickerGlobalFlag();
    }
  };

  const onCaptureChangeOrCancel = (e: Event) => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      target.tagName === 'INPUT' &&
      (target as HTMLInputElement).type === 'file'
    ) {
      scheduleClear(600);
    }
  };

  const onWindowFocus = () => {
    if (domFilePickerOpen) {
      scheduleClear(900);
    }
  };

  const onVisibilityChange = () => {
    if (!document.hidden && domFilePickerOpen) {
      scheduleClear(900);
    }
  };

  document.addEventListener('click', onCaptureClick, true);
  document.addEventListener('change', onCaptureChangeOrCancel, true);
  document.addEventListener('cancel', onCaptureChangeOrCancel, true);
  window.addEventListener('focus', onWindowFocus);
  document.addEventListener('visibilitychange', onVisibilityChange);

  return () => {
    if (clearTimer !== null) window.clearTimeout(clearTimer);
    domFilePickerOpen = false;
    syncFilePickerGlobalFlag();
    document.removeEventListener('click', onCaptureClick, true);
    document.removeEventListener('change', onCaptureChangeOrCancel, true);
    document.removeEventListener('cancel', onCaptureChangeOrCancel, true);
    window.removeEventListener('focus', onWindowFocus);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };
}

export function getCurrentTimeUnlockCodes(now = new Date()): string[] {
  const h24 = now.getHours(); // 0..23
  const m = now.getMinutes(); // 0..59
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12; // 1..12
  const hh24 = String(h24).padStart(2, '0');
  const hh12 = String(h12).padStart(2, '0');
  const mm = String(m).padStart(2, '0');

  return Array.from(
    new Set([
      String(h12),
      hh12,
      String(h24),
      hh24,
      `${h12}${mm}`,
      `${hh12}${mm}`,
      `${h24}${mm}`,
      `${hh24}${mm}`,
    ])
  );
}

export function isCurrentTimeUnlockCode(exp: string, now = new Date()): boolean {
  if (!exp) return false;
  return getCurrentTimeUnlockCodes(now).includes(exp);
}

export const CALC_OPERATORS = ['+', '-', '*', '/'] as const;

export function formatCalculatorDisplay(exp: string): string {
  if (!exp) return '0';
  return exp.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−');
}

export function evaluateCalculatorExpression(rawExp: string): string {
  const safeTrimmed = rawExp.replace(/[+\-*/.]+$/, '');
  if (!safeTrimmed) return '';

  // Strict allowlist: digits, arithmetic operators, decimals, spaces, parentheses only
  if (!/^[0-9+\-*/.() ]+$/.test(safeTrimmed)) {
    throw new Error('Invalid expression');
  }

  // Strip leading zeros on integers (e.g. 05+2 -> 5+2) while preserving 0.x decimals
  const normalized = safeTrimmed.replace(/(^|[+\-*/( ])0+(?=\d)/g, '$1');

  const result = Function(`"use strict"; return (${normalized})`)();
  if (typeof result !== 'number' || !Number.isFinite(result)) {
    throw new Error('Math error');
  }
  return String(Number(result.toFixed(10)));
}
