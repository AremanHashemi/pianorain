import { useEffect, useState } from 'react';

export interface MobileViewportState {
  width: number;
  height: number;
  /** Narrow phone/small-tablet portrait (<768px) or phone rotated into compact landscape */
  isMobile: boolean;
  isLandscape: boolean;
  /** Phone physically turned sideways (landscape with short vertical height <= 520px) */
  isCompactLandscape: boolean;
}

export function computeMobileViewport(width: number, height: number): MobileViewportState {
  const safeW = Number.isFinite(width) && width > 0 ? width : 1024;
  const safeH = Number.isFinite(height) && height > 0 ? height : 768;
  const isLandscape = safeW > safeH;
  const isCompactLandscape = isLandscape && safeH <= 520 && safeW <= 980;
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
  const vv = window.visualViewport;
  const w = vv?.width ?? window.innerWidth;
  const h = vv?.height ?? window.innerHeight;
  return computeMobileViewport(w, h);
}

export function useMobileViewport(): MobileViewportState {
  const [viewport, setViewport] = useState<MobileViewportState>(() => readViewport());

  useEffect(() => {
    if (typeof window === 'undefined') return;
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

    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.visualViewport?.addEventListener('resize', update);

    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);

  return viewport;
}
