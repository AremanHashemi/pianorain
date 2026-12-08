import { useEffect, useState } from 'react';

export interface MobileViewportState {
  width: number;
  height: number;
  /** Narrow phone/small-tablet portrait (<768px) or phone rotated into compact landscape */
  isMobile: boolean;
  isLandscape: boolean;
  /** Phone physically turned sideways (landscape with short vertical height <= 540px) */
  isCompactLandscape: boolean;
}

export interface IosEnvironmentInfo {
  isIOS: boolean;
  isStandalone: boolean;
  isNotchedIOS: boolean;
}

export function detectIosEnvironment(): IosEnvironmentInfo {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { isIOS: false, isStandalone: false, isNotchedIOS: false };
  }
  const ua = navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  const navStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const mediaStandalone =
    typeof window.matchMedia === 'function' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches);
  const isStandalone = navStandalone || mediaStandalone;

  // All notched / Dynamic Island iPhones (iPhone X through 16 Pro Max, including Display Zoom 320x693)
  // have shortest edge < 500pt and either longEdge >= 812pt or a tall >= 2.0 aspect ratio
  // (excluding 16:9 iPhone SE/8 at 1.78 and iPads at >= 744pt short edge).
  const sw = window.screen?.width || window.innerWidth || 0;
  const sh = window.screen?.height || window.innerHeight || 0;
  const longEdge = Math.max(sw, sh);
  const shortEdge = Math.min(sw, sh);
  const isNotchedIOS =
    isIOS && shortEdge > 0 && shortEdge < 500 && (longEdge >= 812 || longEdge / shortEdge >= 2.0);

  return { isIOS, isStandalone, isNotchedIOS };
}

/**
 * Synchronizes iOS Home Screen standalone classes and exact physical screen dimensions on <html>.
 * Fixes two WebKit standalone PWA bugs when `apple-mobile-web-app-status-bar-style="black-translucent"`
 * is combined with `viewport-fit=cover`:
 * 1. `env(safe-area-inset-top)` cold-starting at `0px` (causing the iPhone notch / Dynamic Island to cover TopBar).
 * 2. `100dvh` / `innerHeight` under-reporting physical glass height by ~47–59px (leaving an empty band at the bottom).
 */
export function syncIosStandaloneViewport(): IosEnvironmentInfo {
  const env = detectIosEnvironment();
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return env;
  }

  const root = document.documentElement;
  root.classList.toggle('ios-standalone', env.isIOS && env.isStandalone);
  root.classList.toggle('ios-notched', env.isNotchedIOS);

  if (env.isIOS && env.isStandalone) {
    const vv = window.visualViewport;
    const w = Math.round(vv?.width ?? window.innerWidth);
    const h = Math.round(vv?.height ?? window.innerHeight);
    const sw = window.screen?.width || 0;
    const sh = window.screen?.height || 0;

    if (sw > 0 && sh > 0 && w > 0 && h > 0) {
      const portrait = w <= h;
      const expectedW = portrait ? Math.min(sw, sh) : Math.max(sw, sh);
      const expectedH = portrait ? Math.max(sw, sh) : Math.min(sw, sh);
      // Only expand to physical screen height when full-screen width matches (preserves iPad Split View)
      const isFullWidthWindow = Math.abs(w - expectedW) <= 8;
      const heightGap = expectedH - h;
      const resolvedW = isFullWidthWindow && Math.abs(expectedW - w) <= 8 ? expectedW : w;
      const resolvedH =
        isFullWidthWindow && heightGap >= 0 && heightGap <= 72 ? expectedH : h;

      root.style.setProperty('--app-width', `${resolvedW}px`);
      root.style.setProperty('--app-height', `${resolvedH}px`);
    }
  } else {
    root.style.removeProperty('--app-width');
    root.style.removeProperty('--app-height');
  }

  return env;
}

export function computeMobileViewport(width: number, height: number): MobileViewportState {
  const safeW = Number.isFinite(width) && width > 0 ? width : 1024;
  const safeH = Number.isFinite(height) && height > 0 ? height : 768;
  const isLandscape = safeW > safeH;
  const isCompactLandscape = isLandscape && safeH <= 540 && safeW <= 1024;
  const isMobile = safeW < 768 || isCompactLandscape;
  return {
    width: safeW,
    height: safeH,
    isMobile,
    isLandscape,
    isCompactLandscape,
  };
}

function readViewport(): MobileViewportState {
  if (typeof window === 'undefined') {
    return computeMobileViewport(1024, 768);
  }
  syncIosStandaloneViewport();
  const vv = window.visualViewport;
  const w = vv?.width ?? window.innerWidth;
  const h = vv?.height ?? window.innerHeight;
  return computeMobileViewport(w, h);
}

export function useMobileViewport(): MobileViewportState {
  const [viewport, setViewport] = useState<MobileViewportState>(() => readViewport());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let settleTimerA: number | null = null;
    let settleTimerB: number | null = null;

    const clearSettleTimers = () => {
      if (settleTimerA !== null) {
        window.clearTimeout(settleTimerA);
        settleTimerA = null;
      }
      if (settleTimerB !== null) {
        window.clearTimeout(settleTimerB);
        settleTimerB = null;
      }
    };

    const update = () => {
      const next = readViewport();
      setViewport((prev) =>
        prev.width === next.width &&
          prev.height === next.height &&
          prev.isMobile === next.isMobile &&
          prev.isCompactLandscape === next.isCompactLandscape
          ? prev
          : next
      );
    };

    const handleOrientationChange = () => {
      update();
      clearSettleTimers();
      // iOS WebKit finishes animated viewport resizing ~100–300ms after `orientationchange`
      settleTimerA = window.setTimeout(update, 120);
      settleTimerB = window.setTimeout(update, 320);
    };

    update();
    window.addEventListener('resize', update);
    window.addEventListener('pageshow', update);
    window.addEventListener('orientationchange', handleOrientationChange);
    window.visualViewport?.addEventListener('resize', update);

    return () => {
      clearSettleTimers();
      window.removeEventListener('resize', update);
      window.removeEventListener('pageshow', update);
      window.removeEventListener('orientationchange', handleOrientationChange);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);

  return viewport;
}
