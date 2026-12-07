import React from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Compass,
  Disc3,
  Ear,
  Music2,
  SlidersHorizontal,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../store/AuthContext';
import { usePiano, type AppMode } from '../store/PianoContext';

const LEARN_NAV: Array<{
  id: AppMode;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'daily-guide', label: 'Daily Guide', shortLabel: 'Daily', icon: Compass },
  { id: 'falling-notes', label: 'Falling Notes', shortLabel: 'Songs', icon: Music2 },
  { id: 'scales-chords', label: 'Scales & Chords', shortLabel: 'Theory', icon: Sparkles },
  { id: 'sight-reading', label: 'Sight-Reading', shortLabel: 'Sight', icon: BookOpen },
  { id: 'ear-training', label: 'Ear Training', shortLabel: 'Ear', icon: Ear },
];

const STUDIO_NAV: Array<{
  id: AppMode;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'free-play', label: 'Free Play', shortLabel: 'Free Play', icon: Disc3 },
  { id: 'progress', label: 'Progress', shortLabel: 'Progress', icon: BarChart3 },
];

export const StudioNavRail: React.FC = () => {
  const {
    mode,
    setMode,
    setSettingsOpen,
    navCollapsed,
    setNavCollapsed,
    zenMode,
    isMobile,
  } = usePiano();
  const { user, syncStatus, setAuthModalOpen } = useAuth();

  // Fully collapsed left pane — re-openable via the TopBar sidebar toggle
  if (navCollapsed) {
    return null;
  }

  const handleSelectMode = (nextMode: AppMode) => {
    setMode(nextMode);
    if (isMobile) setNavCollapsed(true);
  };

  const userInitials = user.displayName
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const syncDotClass =
    user.provider === 'firebase'
      ? syncStatus === 'synced'
        ? 'bg-emerald-400'
        : syncStatus === 'syncing'
          ? 'bg-amber-400 animate-pulse'
          : syncStatus === 'error'
            ? 'bg-rose-400'
            : 'bg-amber-300'
      : user.provider === 'local'
        ? 'bg-sky-400'
        : 'bg-slate-500';

  const compact = zenMode && !isMobile;

  const railContent = (
    <aside
      aria-label="Studio Navigation"
      data-zen={zenMode ? 'true' : 'false'}
      className={`flex shrink-0 flex-col justify-between border-r border-white/[0.07] bg-[#0c0f17] transition-all duration-200 ${
        isMobile
          ? 'safe-top safe-bottom h-full w-64 px-3 py-3 shadow-2xl'
          : compact
            ? 'w-12 px-1.5 py-2 opacity-60 hover:opacity-100'
            : 'w-[68px] px-2 py-3 lg:w-52 lg:px-3'
      }`}
    >
      <div className={compact ? 'space-y-3' : 'space-y-5'}>
        {/* Brand (+ Mobile Drawer Close button) */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => handleSelectMode('daily-guide')}
            title="PianoRain Studio — Daily Guide"
            className={`group flex min-w-0 flex-1 items-center rounded-xl transition-colors hover:bg-white/[0.04] ${
              compact
                ? 'justify-center p-1'
                : isMobile
                  ? 'justify-start gap-2.5 px-1.5 py-1.5 text-left'
                  : 'justify-center gap-2.5 px-1.5 py-1.5 text-left lg:justify-start'
            }`}
          >
            <div
              className={`flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 via-teal-400 to-amber-300 shadow-lg shadow-emerald-500/20 ${
                compact ? 'h-7 w-7 rounded-lg' : 'h-9 w-9'
              }`}
            >
              <Activity className={`${compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} stroke-[2.6] text-slate-950`} />
            </div>
            {!compact && (
              <div className={`${isMobile ? 'block' : 'hidden lg:block'} min-w-0 leading-tight`}>
                <div className="flex items-center gap-1.5 text-sm font-bold tracking-tight text-white">
                  <span>PianoRain</span>
                  <span className="rounded-md bg-amber-400/15 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-amber-300">
                    STUDIO
                  </span>
                </div>
                <p className="truncate text-[10px] text-slate-400">Interactive Piano Coach</p>
              </div>
            )}
          </button>

          {isMobile && (
            <button
              type="button"
              onClick={() => setNavCollapsed(true)}
              aria-label="Close navigation menu"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-white/[0.06] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Primary Mode Navigation */}
        <nav className={compact ? 'space-y-2.5' : 'space-y-4'}>
          <div className="space-y-1">
            {!compact && (
              <div
                className={`${
                  isMobile ? 'block' : 'hidden lg:block'
                } px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-widest text-slate-500`}
              >
                Learn
              </div>
            )}
            {LEARN_NAV.map((tab) => {
              const Icon = tab.icon;
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-label={tab.label}
                  aria-current={active ? 'page' : undefined}
                  title={tab.label}
                  onClick={() => handleSelectMode(tab.id)}
                  className={`group relative flex w-full items-center rounded-xl font-medium transition-all ${
                    compact
                      ? 'h-8 justify-center px-1.5'
                      : isMobile
                        ? 'flex-row justify-start gap-2.5 px-3 py-2.5 text-xs'
                        : 'flex-col justify-center gap-1 px-2 py-2 text-[11px] lg:flex-row lg:justify-start lg:gap-2.5 lg:px-3 lg:py-2.5 lg:text-xs'
                  } ${
                    active
                      ? 'bg-emerald-400/12 text-emerald-200 ring-1 ring-emerald-400/25 shadow-sm'
                      : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
                  }`}
                >
                  {active && !compact && (
                    <span
                      className={`absolute left-0 top-2 bottom-2 w-0.5 rounded-r-full bg-emerald-400 ${
                        isMobile ? 'block' : 'hidden lg:block'
                      }`}
                    />
                  )}
                  <Icon
                    className={`${compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} shrink-0 transition-colors ${
                      active ? 'text-emerald-300' : 'text-slate-500 group-hover:text-slate-300'
                    }`}
                  />
                  {!compact && (
                    <>
                      {!isMobile && (
                        <span className="text-[10px] leading-none lg:hidden">{tab.shortLabel}</span>
                      )}
                      <span className={`${isMobile ? 'inline' : 'hidden lg:inline'} truncate`}>
                        {tab.label}
                      </span>
                    </>
                  )}
                </button>
              );
            })}
          </div>

          <div className={`space-y-1 border-t border-white/[0.06] ${compact ? 'pt-2' : 'pt-3'}`}>
            {!compact && (
              <div
                className={`${
                  isMobile ? 'block' : 'hidden lg:block'
                } px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-widest text-slate-500`}
              >
                Studio
              </div>
            )}
            {STUDIO_NAV.map((tab) => {
              const Icon = tab.icon;
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-label={tab.label}
                  aria-current={active ? 'page' : undefined}
                  title={tab.label}
                  onClick={() => handleSelectMode(tab.id)}
                  className={`group relative flex w-full items-center rounded-xl font-medium transition-all ${
                    compact
                      ? 'h-8 justify-center px-1.5'
                      : isMobile
                        ? 'flex-row justify-start gap-2.5 px-3 py-2.5 text-xs'
                        : 'flex-col justify-center gap-1 px-2 py-2 text-[11px] lg:flex-row lg:justify-start lg:gap-2.5 lg:px-3 lg:py-2.5 lg:text-xs'
                  } ${
                    active
                      ? 'bg-emerald-400/12 text-emerald-200 ring-1 ring-emerald-400/25 shadow-sm'
                      : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
                  }`}
                >
                  {active && !compact && (
                    <span
                      className={`absolute left-0 top-2 bottom-2 w-0.5 rounded-r-full bg-emerald-400 ${
                        isMobile ? 'block' : 'hidden lg:block'
                      }`}
                    />
                  )}
                  <Icon
                    className={`${compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} shrink-0 transition-colors ${
                      active ? 'text-emerald-300' : 'text-slate-500 group-hover:text-slate-300'
                    }`}
                  />
                  {!compact && (
                    <>
                      {!isMobile && (
                        <span className="text-[10px] leading-none lg:hidden">{tab.shortLabel}</span>
                      )}
                      <span className={`${isMobile ? 'inline' : 'hidden lg:inline'} truncate`}>
                        {tab.label}
                      </span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Bottom Utility Shortcuts */}
      <div className={`space-y-1.5 border-t border-white/[0.07] ${compact ? 'pt-2' : 'pt-3'}`}>
        <button
          type="button"
          onClick={() => {
            setSettingsOpen(true);
            if (isMobile) setNavCollapsed(true);
          }}
          title="Open Studio Settings"
          aria-label="Open Studio Settings"
          className={`flex w-full items-center rounded-xl font-medium text-slate-400 transition-colors hover:bg-white/[0.04] hover:text-slate-100 ${
            compact
              ? 'h-8 justify-center px-1.5'
              : isMobile
                ? 'flex-row justify-start gap-2.5 px-3 py-2 text-xs'
                : 'flex-col justify-center gap-1 px-2 py-2 text-xs lg:flex-row lg:justify-start lg:gap-2.5 lg:px-3'
          }`}
        >
          <SlidersHorizontal className={`${compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} shrink-0 text-slate-500`} />
          {!compact && (
            <>
              {!isMobile && <span className="text-[10px] leading-none lg:hidden">Settings</span>}
              <span className={`${isMobile ? 'inline' : 'hidden lg:inline'} truncate`}>
                Studio Settings
              </span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            setAuthModalOpen(true);
            if (isMobile) setNavCollapsed(true);
          }}
          title={`${user.displayName} · Account & Sync`}
          aria-label={`${user.displayName} account and sync`}
          className={`flex w-full items-center rounded-xl border border-white/[0.07] bg-[#121622] text-left transition-colors hover:border-emerald-400/30 ${
            compact
              ? 'justify-center p-1.5'
              : isMobile
                ? 'justify-start gap-2.5 px-2.5 py-2'
                : 'justify-center gap-2.5 px-2 py-2 lg:justify-start lg:px-2.5'
          }`}
        >
          <span className="relative flex h-6 w-6 shrink-0 items-center justify-center">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName}
                className="h-6 w-6 rounded-full object-cover"
              />
            ) : user.isGuest ? (
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/[0.07] text-slate-300">
                <User className="h-3.5 w-3.5" />
              </span>
            ) : (
              <span
                className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold text-slate-950"
                style={{ backgroundColor: user.avatarColor ?? '#34d399' }}
              >
                {userInitials}
              </span>
            )}
            <span
              className={`absolute -right-0.5 -bottom-0.5 h-2 w-2 rounded-full ring-2 ring-[#121622] ${syncDotClass}`}
            />
          </span>
          {!compact && (
            <div className={`${isMobile ? 'block' : 'hidden lg:block'} min-w-0 flex-1 leading-tight`}>
              <div className="truncate text-xs font-semibold text-slate-100">{user.displayName}</div>
              <div className="truncate text-[10px] text-slate-400">
                {user.provider === 'firebase'
                  ? `Cloud · ${syncStatus}`
                  : user.provider === 'local'
                    ? 'Local Profile'
                    : 'Guest Mode'}
              </div>
            </div>
          )}
        </button>
      </div>
    </aside>
  );

  // On mobile viewports, render as a slide-over drawer with dim backdrop so it never steals piano width
  if (isMobile) {
    return (
      <div className="fixed inset-0 z-50 flex">
        {railContent}
        <button
          type="button"
          aria-label="Dismiss navigation backdrop"
          onClick={() => setNavCollapsed(true)}
          className="flex-1 bg-black/60 backdrop-blur-[2px]"
        />
      </div>
    );
  }

  return railContent;
};
