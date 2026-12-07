import React, { useEffect, useMemo } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock,
  Cloud,
  CloudOff,
  Compass,
  Ear,
  Flame,
  HardDrive,
  LogIn,
  Music2,
  Play,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { getDueSrsCards } from '../../learning/srsEngine';
import { CHORD_PROGRESSIONS } from '../../music/chords';
import { getRankForXp, getRecentDateKeys, getTodayDateKey } from '../../music/curriculum';
import { midiToNoteName, pitchClassToName } from '../../music/notes';
import { getScaleTitle } from '../../music/scales';
import { useAuth } from '../../store/AuthContext';
import { usePiano, type PracticeSessionMode } from '../../store/PianoContext';

function formatDuration(totalSec: number): string {
  const sec = Math.max(0, Math.round(totalSec));
  if (sec < 60) return `${sec}s`;
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
}

function formatShortDate(dateKey: string): string {
  const dt = new Date(`${dateKey}T12:00:00`);
  return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const MODE_META: Record<
  PracticeSessionMode,
  { label: string; barColor: string; badgeClass: string; icon: React.FC<{ className?: string }> }
> = {
  'falling-notes': {
    label: 'Falling Notes',
    barColor: 'bg-emerald-400',
    badgeClass: 'bg-emerald-500/15 text-emerald-300',
    icon: Music2,
  },
  'scales-chords': {
    label: 'Scales & Chords',
    barColor: 'bg-indigo-400',
    badgeClass: 'bg-indigo-500/15 text-indigo-300',
    icon: Sparkles,
  },
  'sight-reading': {
    label: 'Sight-Reading',
    barColor: 'bg-amber-400',
    badgeClass: 'bg-amber-500/15 text-amber-300',
    icon: BookOpen,
  },
  'ear-training': {
    label: 'Ear Training',
    barColor: 'bg-teal-400',
    badgeClass: 'bg-teal-500/15 text-teal-300',
    icon: Ear,
  },
  'daily-guide': {
    label: 'Daily Guide',
    barColor: 'bg-sky-400',
    badgeClass: 'bg-sky-500/15 text-sky-300',
    icon: Compass,
  },
  'free-play': {
    label: 'Free Play',
    barColor: 'bg-fuchsia-400',
    badgeClass: 'bg-fuchsia-500/15 text-fuchsia-300',
    icon: Play,
  },
};

export const ProgressDashboardMode: React.FC = () => {
  const { user, syncStatus, lastSyncedAt, setAuthModalOpen } = useAuth();
  const {
    dailyProgress,
    songScores,
    allSongs,
    sightReadingStats,
    scalesChordsStats,
    earTrainingStats,
    srsCards,
    practiceSessions,
    openSongInTrainer,
    setMode,
    setKeyHints,
    setPitchContextHint,
  } = usePiano();

  useEffect(() => {
    setKeyHints(new Map());
    setPitchContextHint({ preferredMode: 'poly' });
  }, [setKeyHints, setPitchContextHint]);

  const todayKey = getTodayDateKey();
  const last30Dates = useMemo(() => getRecentDateKeys(30), []);
  const last7Set = useMemo(() => new Set(getRecentDateKeys(7)), []);
  const practicedDatesSet = useMemo(
    () => new Set(dailyProgress.practiceDates),
    [dailyProgress.practiceDates]
  );

  const rankInfo = useMemo(() => getRankForXp(dailyProgress.totalXp), [dailyProgress.totalXp]);

  // Aggregate practice duration & sessions per day and per mode
  const analytics = useMemo(() => {
    let totalSec = 0;
    let last7Sec = 0;
    let accuracySum = 0;
    let accuracyCount = 0;

    const byDate: Record<string, { sec: number; sessions: number }> = {};
    const byMode: Record<PracticeSessionMode, { sec: number; sessions: number }> = {
      'falling-notes': { sec: 0, sessions: 0 },
      'scales-chords': { sec: 0, sessions: 0 },
      'sight-reading': { sec: 0, sessions: 0 },
      'ear-training': { sec: 0, sessions: 0 },
      'daily-guide': { sec: 0, sessions: 0 },
      'free-play': { sec: 0, sessions: 0 },
    };

    for (const s of practiceSessions) {
      totalSec += s.durationSec;
      if (last7Set.has(s.dateKey)) last7Sec += s.durationSec;
      if (typeof s.accuracy === 'number') {
        accuracySum += s.accuracy;
        accuracyCount += 1;
      }
      if (!byDate[s.dateKey]) byDate[s.dateKey] = { sec: 0, sessions: 0 };
      byDate[s.dateKey].sec += s.durationSec;
      byDate[s.dateKey].sessions += 1;

      if (byMode[s.mode]) {
        byMode[s.mode].sec += s.durationSec;
        byMode[s.mode].sessions += 1;
      }
    }

    const avgAccuracy = accuracyCount > 0 ? Math.round(accuracySum / accuracyCount) : null;
    return { totalSec, last7Sec, avgAccuracy, byDate, byMode };
  }, [practiceSessions, last7Set]);

  const fluencySummary = useMemo(() => {
    const dueCards = getDueSrsCards(srsCards, Date.now(), 50);
    const allCards = Object.values(srsCards);
    const rxCards = allCards.filter((c) => typeof c.avgReactionMs === 'number');
    const avgReactionMs =
      rxCards.length > 0
        ? Math.round(rxCards.reduce((s, c) => s + (c.avgReactionMs ?? 0), 0) / rxCards.length)
        : null;

    let earHits = 0;
    let earTotal = 0;
    for (const stat of Object.values(earTrainingStats)) {
      earHits += stat.hits;
      earTotal += stat.hits + stat.misses;
    }
    const earAcc = earTotal > 0 ? Math.round((earHits / earTotal) * 100) : null;
    const masteredCards = allCards.filter((c) => c.repetitions >= 3 && c.lastQuality >= 4).length;

    return {
      dueCount: dueCards.length,
      trackedCount: allCards.length,
      masteredCards,
      avgReactionMs,
      earAcc,
      earTotal,
    };
  }, [srsCards, earTrainingStats]);

  const masteredScales = useMemo(
    () =>
      Object.values(scalesChordsStats.scales).sort((a, b) => b.lastPracticedAt - a.lastPracticedAt),
    [scalesChordsStats.scales]
  );

  const masteredProgressions = useMemo(
    () =>
      Object.values(scalesChordsStats.progressions).sort(
        (a, b) => b.lastPracticedAt - a.lastPracticedAt
      ),
    [scalesChordsStats.progressions]
  );

  const practicedSongs = useMemo(() => {
    const songMap = new Map(allSongs.map((s) => [s.id, s]));
    return Object.entries(songScores)
      .map(([songId, rec]) => ({
        songId,
        title: songMap.get(songId)?.title ?? songId,
        composer: songMap.get(songId)?.composer ?? '',
        ...rec,
      }))
      .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt);
  }, [songScores, allSongs]);

  const weakSightReadingNotes = useMemo(() => {
    return Object.entries(sightReadingStats)
      .map(([midiStr, stat]) => {
        const total = stat.hits + stat.misses;
        const acc = total > 0 ? Math.round((stat.hits / total) * 100) : 100;
        return { midi: Number(midiStr), ...stat, total, acc };
      })
      .filter((x) => x.misses > 0)
      .sort((a, b) => a.acc - b.acc || b.misses - a.misses)
      .slice(0, 6);
  }, [sightReadingStats]);

  const modeBreakdownList = useMemo(() => {
    const modes: PracticeSessionMode[] = [
      'falling-notes',
      'scales-chords',
      'sight-reading',
      'daily-guide',
    ];
    const total = Math.max(1, analytics.totalSec);
    return modes.map((m) => ({
      mode: m,
      ...MODE_META[m],
      sec: analytics.byMode[m].sec,
      sessions: analytics.byMode[m].sessions,
      pct: Math.round((analytics.byMode[m].sec / total) * 100),
    }));
  }, [analytics]);

  const initials = user.displayName
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-[#0c1018] p-4 sm:p-6">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
        {/* Account & Sync Header Banner */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-gradient-to-br from-[#131a28] via-[#121723] to-[#0f1420] p-5">
          <div className="flex items-center gap-3.5">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName}
                className="h-12 w-12 rounded-2xl object-cover ring-2 ring-emerald-500/40"
              />
            ) : (
              <div
                className="flex h-12 w-12 items-center justify-center rounded-2xl text-sm font-bold text-slate-950"
                style={{ backgroundColor: user.avatarColor ?? '#10b981' }}
              >
                {initials}
              </div>
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-white">
                  {user.displayName}&apos;s Progress
                </h1>
                {user.provider === 'firebase' ? (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                      syncStatus === 'offline'
                        ? 'bg-amber-500/15 text-amber-300'
                        : syncStatus === 'error'
                          ? 'bg-rose-500/15 text-rose-300'
                          : 'bg-emerald-500/15 text-emerald-300'
                    }`}
                  >
                    {syncStatus === 'offline' ? (
                      <CloudOff className="h-3 w-3" />
                    ) : (
                      <Cloud className="h-3 w-3" />
                    )}
                    {syncStatus === 'syncing'
                      ? 'Syncing…'
                      : syncStatus === 'offline'
                        ? 'Offline (Cached)'
                        : syncStatus === 'error'
                          ? 'Sync Error'
                          : 'Cloud Synced'}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-0.5 text-[10px] font-semibold text-slate-300">
                    <HardDrive className="h-3 w-3 text-emerald-400" />
                    {user.provider === 'local' ? 'Local Profile' : 'Guest · Local Only'}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                {user.provider === 'firebase'
                  ? lastSyncedAt
                    ? `Backed up to Firebase · Last synced ${new Date(lastSyncedAt).toLocaleTimeString()}`
                    : 'Backed up automatically across your devices.'
                  : 'Sign in with Firebase for automatic multi-device sync, or switch local profiles & export backups.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-500/15 hover:bg-emerald-400"
          >
            <LogIn className="h-3.5 w-3.5" />
            {user.isGuest ? 'Sign In / Profiles' : 'Account & Backup'}
          </button>
        </div>

        {/* 4 Summary KPI Cards */}
        <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-800 bg-[#131823] p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Practice Time</span>
              <Clock className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-white">
              {formatDuration(analytics.totalSec)}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              Last 7 days: <span className="font-mono text-emerald-300">{formatDuration(analytics.last7Sec)}</span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#131823] p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Current Streak</span>
              <Flame
                className={`h-4 w-4 ${
                  dailyProgress.currentStreak > 0 ? 'text-amber-400' : 'text-slate-500'
                }`}
              />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-white">
              {dailyProgress.currentStreak}{' '}
              <span className="text-xs font-normal text-slate-400">
                day{dailyProgress.currentStreak === 1 ? '' : 's'}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              Best streak: <span className="font-mono text-amber-300">{dailyProgress.bestStreak}d</span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#131823] p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Pianist Rank</span>
              <Trophy className="h-4 w-4 text-amber-300" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold text-white">
                Lv.{rankInfo.current.level}
              </span>
              <span className={`truncate text-xs font-semibold ${rankInfo.current.badgeColor}`}>
                {rankInfo.current.title}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400"
                style={{ width: `${rankInfo.progressPct}%` }}
              />
            </div>
            <div className="mt-1 text-[10px] text-slate-400">
              {dailyProgress.totalXp.toLocaleString()} XP total
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#131823] p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Sessions &amp; Accuracy</span>
              <Target className="h-4 w-4 text-indigo-400" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-white">
              {practiceSessions.length}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              Avg accuracy:{' '}
              <span className="font-mono text-indigo-300">
                {analytics.avgAccuracy !== null ? `${analytics.avgAccuracy}%` : '—'}
              </span>
            </div>
          </div>
        </div>

        {/* 30-Day Practice Activity Heatmap + Mode Breakdown */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="rounded-2xl border border-slate-800 bg-[#131823] p-5 lg:col-span-7">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
                <CalendarDays className="h-4 w-4 text-emerald-400" />
                30-Day Practice Heatmap
              </h2>
              <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                <span>Less</span>
                <span className="h-3 w-3 rounded-xs bg-slate-800" />
                <span className="h-3 w-3 rounded-xs bg-emerald-900" />
                <span className="h-3 w-3 rounded-xs bg-emerald-600" />
                <span className="h-3 w-3 rounded-xs bg-emerald-400" />
                <span>More</span>
              </div>
            </div>

            <div className="grid grid-cols-10 gap-2 sm:grid-cols-15">
              {last30Dates.map((dateKey) => {
                const dayStat = analytics.byDate[dateKey];
                const mins = dayStat ? Math.round(dayStat.sec / 60) : 0;
                const practiced = Boolean(dayStat) || practicedDatesSet.has(dateKey);
                const isToday = dateKey === todayKey;

                let tone = 'bg-slate-800/70 text-slate-500';
                if (practiced) {
                  if (mins >= 20) tone = 'bg-emerald-400 text-slate-950 font-bold';
                  else if (mins >= 8) tone = 'bg-emerald-500/85 text-slate-950 font-bold';
                  else if (mins >= 2) tone = 'bg-emerald-700 text-emerald-100';
                  else tone = 'bg-emerald-900/90 text-emerald-200';
                }

                const dayNum = Number(dateKey.slice(-2));
                return (
                  <div
                    key={dateKey}
                    title={`${formatShortDate(dateKey)}: ${
                      dayStat
                        ? `${formatDuration(dayStat.sec)} (${dayStat.sessions} session${
                            dayStat.sessions === 1 ? '' : 's'
                          })`
                        : practiced
                          ? 'Practiced'
                          : 'No practice logged'
                    }`}
                    className={`flex aspect-square flex-col items-center justify-center rounded-lg text-[10px] transition-transform hover:scale-105 ${tone} ${
                      isToday ? 'ring-2 ring-amber-400/80' : ''
                    }`}
                  >
                    {dayNum}
                  </div>
                );
              })}
            </div>
            <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
              <span>{formatShortDate(last30Dates[0])}</span>
              <span>
                {last30Dates.filter((d) => analytics.byDate[d] || practicedDatesSet.has(d)).length} / 30 active days
              </span>
              <span>Today ({formatShortDate(todayKey)})</span>
            </div>
          </div>

          {/* Time by Mode */}
          <div className="rounded-2xl border border-slate-800 bg-[#131823] p-5 lg:col-span-5">
            <h2 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
              <BarChart3 className="h-4 w-4 text-indigo-400" />
              Practice By Studio Mode
            </h2>

            <div className="space-y-3">
              {modeBreakdownList.map((row) => {
                const Icon = row.icon;
                return (
                  <div key={row.mode}>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5 font-medium text-slate-200">
                        <Icon className="h-3.5 w-3.5 text-slate-400" />
                        {row.label}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {formatDuration(row.sec)} · {row.sessions} run{row.sessions === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all ${row.barColor}`}
                        style={{ width: `${row.sec > 0 ? Math.max(4, row.pct) : 0}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Scales & Chords Mastery */}
        <div className="rounded-2xl border border-slate-800 bg-[#131823] p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
              <Sparkles className="h-4 w-4 text-emerald-400" />
              Scales &amp; Chords Mastery
            </h2>
            <button
              type="button"
              onClick={() => setMode('scales-chords')}
              className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-800"
            >
              Open Scales &amp; Chords
            </button>
          </div>

          {masteredScales.length === 0 && masteredProgressions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 bg-[#0b0e14]/70 p-5 text-center text-xs text-slate-400">
              Complete a Scale Play-Through Drill or Chord Progression Loop in Scales &amp; Chords to build your technique mastery log.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Scales Practiced ({masteredScales.length})
                </div>
                {masteredScales.length === 0 ? (
                  <p className="text-xs text-slate-500">No scale drills completed yet.</p>
                ) : (
                  masteredScales.slice(0, 6).map((rec) => (
                    <div
                      key={rec.key}
                      className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0b0e14] px-3.5 py-2.5"
                    >
                      <div>
                        <div className="flex items-center gap-2 text-xs font-bold text-white">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                          {getScaleTitle(rec.rootPc, rec.scaleType)}
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                            {rec.hand === 'right' ? 'RH' : 'LH'}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-400">
                          {rec.completions} completion{rec.completions === 1 ? '' : 's'} · {rec.cleanRuns} clean run{rec.cleanRuns === 1 ? '' : 's'}
                        </div>
                      </div>
                      <span className="rounded-lg bg-emerald-500/15 px-2 py-1 font-mono text-xs font-bold text-emerald-300">
                        {rec.bestAccuracy}%
                      </span>
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Chord Progressions ({masteredProgressions.length})
                </div>
                {masteredProgressions.length === 0 ? (
                  <p className="text-xs text-slate-500">No chord progression loops completed yet.</p>
                ) : (
                  masteredProgressions.slice(0, 6).map((rec) => {
                    const progName =
                      CHORD_PROGRESSIONS.find((p) => p.id === rec.progressionId)?.name ??
                      rec.progressionId;
                    return (
                      <div
                        key={rec.key}
                        className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0b0e14] px-3.5 py-2.5"
                      >
                        <div>
                          <div className="flex items-center gap-2 text-xs font-bold text-white">
                            <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
                            {pitchClassToName(rec.rootPc)} {progName}
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                              {rec.hand === 'right' ? 'RH' : 'LH'}
                            </span>
                          </div>
                        </div>
                        <span className="rounded-lg bg-indigo-500/15 px-2 py-1 font-mono text-xs font-bold text-indigo-300">
                          {rec.completedLoops} loop{rec.completedLoops === 1 ? '' : 's'}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Song Repertoire + Sight-Reading Focus Row */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="rounded-2xl border border-slate-800 bg-[#131823] p-5 lg:col-span-7">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
                <Music2 className="h-4 w-4 text-emerald-400" />
                Song Repertoire ({practicedSongs.length})
              </h2>
              <button
                type="button"
                onClick={() => setMode('falling-notes')}
                className="text-[11px] font-medium text-emerald-300 hover:underline"
              >
                Browse Songs
              </button>
            </div>

            {practicedSongs.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-800 bg-[#0b0e14]/70 p-4 text-center text-xs text-slate-400">
                Finish a song in Falling Notes to record your best accuracy and score here.
              </p>
            ) : (
              <div className="space-y-2">
                {practicedSongs.slice(0, 6).map((song) => (
                  <div
                    key={song.songId}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0b0e14] px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-white">{song.title}</div>
                      <div className="text-[10px] text-slate-400">
                        {song.plays} play{song.plays === 1 ? '' : 's'} · Best score {song.bestScore.toLocaleString()}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="rounded-lg bg-emerald-500/15 px-2 py-1 font-mono text-xs font-bold text-emerald-300">
                        {song.bestAccuracy}%
                      </span>
                      <button
                        type="button"
                        onClick={() => openSongInTrainer(song.songId)}
                        className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
                      >
                        Play
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#131823] p-5 lg:col-span-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
                <AlertTriangle className="h-4 w-4 text-amber-400" />
                Sight-Reading Focus Notes
              </h2>
              <button
                type="button"
                onClick={() => setMode('sight-reading')}
                className="text-[11px] font-medium text-amber-300 hover:underline"
              >
                Drill Notes
              </button>
            </div>

            {weakSightReadingNotes.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-800 bg-[#0b0e14]/70 p-4 text-center text-xs text-slate-400">
                No missed notes recorded yet — practice Sight-Reading to pinpoint notes that need extra review.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {weakSightReadingNotes.map((n) => (
                  <div
                    key={n.midi}
                    className="rounded-xl border border-slate-800 bg-[#0b0e14] p-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-sm font-bold text-white">
                        {midiToNoteName(n.midi)}
                      </span>
                      <span className="font-mono text-xs font-bold text-amber-300">{n.acc}%</span>
                    </div>
                    <div className="mt-1 text-[10px] text-slate-400">
                      {n.hits} hit{n.hits === 1 ? '' : 's'} · {n.misses} miss{n.misses === 1 ? '' : 'es'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Learning Fluency & Spaced Repetition Card */}
        <div className="rounded-2xl border border-slate-800 bg-[#131823] p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
              <Ear className="h-4 w-4 text-teal-400" />
              Audiation &amp; Spaced-Repetition Fluency
            </h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMode('ear-training')}
                className="text-[11px] font-medium text-teal-300 hover:underline"
              >
                Open Ear Training
              </button>
              <span className="text-slate-600">·</span>
              <button
                type="button"
                onClick={() => setMode('sight-reading')}
                className="text-[11px] font-medium text-emerald-300 hover:underline"
              >
                Adaptive Sight-Reading
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-[#0b0e14] p-3">
              <div className="text-[10px] text-slate-400">Due SRS Reviews</div>
              <div className="mt-1 font-mono text-xl font-bold text-amber-300">
                {fluencySummary.dueCount}
              </div>
              <div className="text-[10px] text-slate-500">
                of {fluencySummary.trackedCount} tracked items
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0b0e14] p-3">
              <div className="text-[10px] text-slate-400">Long-Term Mastered</div>
              <div className="mt-1 font-mono text-xl font-bold text-emerald-400">
                {fluencySummary.masteredCards}
              </div>
              <div className="text-[10px] text-slate-500">3+ fluent recalls</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0b0e14] p-3">
              <div className="text-[10px] text-slate-400">Avg Recall Speed</div>
              <div className="mt-1 font-mono text-xl font-bold text-sky-300">
                {fluencySummary.avgReactionMs !== null ? `${fluencySummary.avgReactionMs}ms` : '—'}
              </div>
              <div className="text-[10px] text-slate-500">Target: &lt; 900ms</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0b0e14] p-3">
              <div className="text-[10px] text-slate-400">Ear Training Accuracy</div>
              <div className="mt-1 font-mono text-xl font-bold text-teal-300">
                {fluencySummary.earAcc !== null ? `${fluencySummary.earAcc}%` : '—'}
              </div>
              <div className="text-[10px] text-slate-500">
                {fluencySummary.earTotal} prompt{fluencySummary.earTotal === 1 ? '' : 's'} completed
              </div>
            </div>
          </div>
        </div>

        {/* Recent Practice Sessions Timeline */}
        <div className="rounded-2xl border border-slate-800 bg-[#131823] p-5">
          <h2 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
            <Clock className="h-4 w-4 text-sky-400" />
            Recent Practice Sessions
          </h2>

          {practiceSessions.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-800 bg-[#0b0e14]/70 p-4 text-center text-xs text-slate-400">
              Your completed songs, drills, sight-reading measures, and daily lessons will appear here as you practice.
            </p>
          ) : (
            <div className="space-y-2">
              {practiceSessions.slice(0, 12).map((session) => {
                const meta = MODE_META[session.mode] ?? MODE_META['free-play'];
                const Icon = meta.icon;
                return (
                  <div
                    key={session.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0b0e14] px-3.5 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className={`rounded-lg p-1.5 ${meta.badgeClass}`}>
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-white">
                          {session.label}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {meta.label} · {formatShortDate(session.dateKey)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      {typeof session.accuracy === 'number' && (
                        <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                          {session.accuracy}%
                        </span>
                      )}
                      {typeof session.xpEarned === 'number' && session.xpEarned > 0 && (
                        <span className="rounded bg-amber-500/15 px-2 py-0.5 text-amber-300">
                          +{session.xpEarned} XP
                        </span>
                      )}
                      <span className="text-slate-400">{formatDuration(session.durationSec)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
