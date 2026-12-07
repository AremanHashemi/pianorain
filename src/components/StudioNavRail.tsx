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
  const { mode, setMode, setSettingsOpen } = usePiano();
  const { user, syncStatus, setAuthModalOpen } = useAuth();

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

  return (
    <aside
      aria-label="Studio Navigation"
      className="flex w-[68px] shrink-0 flex-col justify-between border-r border-white/[0.07] bg-[#0c0f17] px-2 py-3 lg:w-52 lg:px-3"
    >
      <div className="space-y-5">
        {/* Brand */}
        <button
          type="button"
          onClick={() => setMode('daily-guide')}
          className="group flex w-full items-center justify-center gap-2.5 rounded-xl px-1.5 py-1.5 text-left transition-colors hover:bg-white/[0.04] lg:justify-start"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 via-teal-400 to-amber-300 shadow-lg shadow-emerald-500/20">
            <Activity className="h-4 w-4 stroke-[2.6] text-slate-950" />
          </div>
          <div className="hidden min-w-0 leading-tight lg:block">
            <div className="flex items-center gap-1.5 text-sm font-bold tracking-tight text-white">
              <span>PianoRain</span>
              <span className="rounded-md bg-amber-400/15 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-amber-300">
                STUDIO
              </span>
            </div>
            <p className="truncate text-[10px] text-slate-400">Interactive Piano Coach</p>
          </div>
        </button>

        {/* Primary Mode Navigation */}
        <nav className="space-y-4">
          <div className="space-y-1">
            <div className="hidden px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-widest text-slate-500 lg:block">
              Learn
            </div>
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
                  onClick={() => setMode(tab.id)}
                  className={`group relative flex w-full flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-[11px] font-medium transition-all lg:flex-row lg:justify-start lg:gap-2.5 lg:px-3 lg:py-2.5 lg:text-xs ${
                    active
                      ? 'bg-emerald-400/12 text-emerald-200 ring-1 ring-emerald-400/25 shadow-sm'
                      : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
                  }`}
                >
                  {active && (
                    <span className="absolute left-0 top-2 bottom-2 hidden w-0.5 rounded-r-full bg-emerald-400 lg:block" />
                  )}
                  <Icon
                    className={`h-4 w-4 shrink-0 transition-colors ${
                      active ? 'text-emerald-300' : 'text-slate-500 group-hover:text-slate-300'
                    }`}
                  />
                  <span className="text-[10px] leading-none lg:hidden">{tab.shortLabel}</span>
                  <span className="hidden truncate lg:inline">{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-1 border-t border-white/[0.06] pt-3">
            <div className="hidden px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-widest text-slate-500 lg:block">
              Studio
            </div>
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
                  onClick={() => setMode(tab.id)}
                  className={`group relative flex w-full flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-[11px] font-medium transition-all lg:flex-row lg:justify-start lg:gap-2.5 lg:px-3 lg:py-2.5 lg:text-xs ${
                    active
                      ? 'bg-emerald-400/12 text-emerald-200 ring-1 ring-emerald-400/25 shadow-sm'
                      : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
                  }`}
                >
                  {active && (
                    <span className="absolute left-0 top-2 bottom-2 hidden w-0.5 rounded-r-full bg-emerald-400 lg:block" />
                  )}
                  <Icon
                    className={`h-4 w-4 shrink-0 transition-colors ${
                      active ? 'text-emerald-300' : 'text-slate-500 group-hover:text-slate-300'
                    }`}
                  />
                  <span className="text-[10px] leading-none lg:hidden">{tab.shortLabel}</span>
                  <span className="hidden truncate lg:inline">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Bottom Utility Shortcuts */}
      <div className="space-y-1.5 border-t border-white/[0.07] pt-3">
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          title="Open Studio Settings"
          className="flex w-full flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-xs font-medium text-slate-400 transition-colors hover:bg-white/[0.04] hover:text-slate-100 lg:flex-row lg:justify-start lg:gap-2.5 lg:px-3"
        >
          <SlidersHorizontal className="h-4 w-4 shrink-0 text-slate-500" />
          <span className="text-[10px] leading-none lg:hidden">Settings</span>
          <span className="hidden truncate lg:inline">Studio Settings</span>
        </button>

        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          title={`${user.displayName} · Account & Sync`}
          className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-white/[0.07] bg-[#121622] px-2 py-2 text-left transition-colors hover:border-emerald-400/30 lg:justify-start lg:px-2.5"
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
          <div className="hidden min-w-0 flex-1 leading-tight lg:block">
            <div className="truncate text-xs font-semibold text-slate-100">{user.displayName}</div>
            <div className="truncate text-[10px] text-slate-400">
              {user.provider === 'firebase' ? `Cloud · ${syncStatus}` : user.provider === 'local' ? 'Local Profile' : 'Guest Mode'}
            </div>
          </div>
        </button>
      </div>
    </aside>
  );
};
