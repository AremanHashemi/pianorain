interface FullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

/**
 * Returns true when running as an installed Home Screen / PWA standalone app
 * (e.g. iOS "Add to Home Screen" or Android TWA/PWA), where the browser URL bar is already hidden.
 */
export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  if (typeof window.matchMedia === 'function') {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches
    );
  }
  return false;
}

/**
 * Returns true when running inside iPhone/iPod Safari (or in-app iOS browser) NOT launched
 * from the Home Screen, where Apple disables the Web Fullscreen API for non-video elements.
 */
export function isIosBrowserNotStandalone(): boolean {
  if (typeof window === 'undefined' || isStandalonePwa()) return false;
  const ua = window.navigator.userAgent || '';
  return /iPhone|iPod/i.test(ua);
}

export function isBrowserFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

/**
 * Requests native browser fullscreen (hides URL bar on Desktop, Android Chrome, and iPadOS Safari).
 * Must be called synchronously inside a user interaction handler (like tapping Zen Mode).
 * Gracefully no-ops on iPhone Safari where Apple restricts non-video fullscreen.
 */
export function enterBrowserFullscreen(): void {
  if (typeof document === 'undefined' || isStandalonePwa() || isBrowserFullscreen()) return;
  const el = document.documentElement as FullscreenElement;
  try {
    if (typeof el.requestFullscreen === 'function') {
      const p = el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
      if (p && typeof (p as Promise<void>).catch === 'function') {
        (p as Promise<void>).catch(() => {});
      }
    } else if (typeof el.webkitRequestFullscreen === 'function') {
      el.webkitRequestFullscreen();
    }
  } catch {
    // Ignore when browser disallows fullscreen (e.g. iPhone Safari)
  }
}

export function exitBrowserFullscreen(): void {
  if (typeof document === 'undefined' || !isBrowserFullscreen()) return;
  const doc = document as FullscreenDocument;
  try {
    if (typeof doc.exitFullscreen === 'function') {
      const p = doc.exitFullscreen();
      if (p && typeof (p as Promise<void>).catch === 'function') {
        (p as Promise<void>).catch(() => {});
      }
    } else if (typeof doc.webkitExitFullscreen === 'function') {
      doc.webkitExitFullscreen();
    }
  } catch {
    // Ignore fullscreen exit errors
  }
}
