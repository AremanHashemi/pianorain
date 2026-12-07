import React from 'react';
import {
  BarChart3,
  Compass,
  Headphones,
  Menu,
  Music2,
  Sparkles,
} from 'lucide-react';
import { usePiano, type AppMode } from '../store/PianoContext';

const PRIMARY_TABS: Array<{
  id: AppMode;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'daily-guide', label: 'Today', icon: Compass },
  { id: 'falling-notes', label: 'Play', icon: Music2 },
  { id: 'scales-chords', label: 'Drills', icon: Sparkles },
  { id: 'ear-training', label: 'Ear', icon: Headphones },
  { id: 'progress', label: 'Stats', icon: BarChart3 },
];

/**
 * Native iOS-style thumb-zone frosted bottom tab bar for mobile portrait screens.
 * Shown on browsing/progress screens (and whenever the piano keyboard is collapsed)
 * so one-handed navigation never requires reaching the top-left corner.
 */
export const MobileBottomTabBar: React.FC = () => {
  const {
    mode,
    setMode,
    isMobile,
    isCompactLandscape,
    rotatedStage,
    zenMode,
    keyboardCollapsed,
    setNavCollapsed,
  } = usePiano();

  const shouldShow =
    isMobile &&
    !isCompactLandscape &&
    !rotatedStage &&
    !zenMode &&
    (mode === 'daily-guide' || mode === 'progress' || keyboardCollapsed);

  if (!shouldShow) return null;

  return (
    <nav
      aria-label="Mobile Bottom Navigation"
      data-testid="mobile-bottom-tab-bar"
      className="safe-bottom z-30 flex shrink-0 items-center justify-around border-t border-white/[0.09] bg-[#0c0f17]/95 px-1.5 pt-1.5 pb-1.5 backdrop-blur-xl"
    >
      {PRIMARY_TABS.map((tab) => {
        const Icon = tab.icon;
        const active = mode === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            aria-current={active ? 'page' : undefined}
            onClick={() => setMode(tab.id)}
            className={`flex min-h-11 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 transition-colors ${
              active
                ? 'text-emerald-300'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Icon className={`h-4 w-4 ${active ? 'text-emerald-300' : 'text-slate-400'}`} />
            <span className={`text-[10px] leading-none ${active ? 'font-bold' : 'font-medium'}`}>
              {tab.label}
            </span>
          </button>
        );
      })}

      <button
        type="button"
        aria-label="More studio modes"
        onClick={() => setNavCollapsed(false)}
        className="flex min-h-11 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-slate-400 transition-colors hover:text-slate-100"
      >
        <Menu className="h-4 w-4 text-slate-400" />
        <span className="text-[10px] leading-none font-medium">More</span>
      </button>
    </nav>
  );
};
