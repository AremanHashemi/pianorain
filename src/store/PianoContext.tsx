import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { micInputEngine, type MicEngineConfig, type MicTelemetry } from '../audio/micInput';
import { midiInputEngine, type MidiNoteCallbackEvent } from '../audio/midiInput';
import type { PianoPresetId } from '../audio/pianoPresets';
import { pianoSynth } from '../audio/pianoSynth';
import type { SampleLoadStatus } from '../audio/sampleLoader';
import { useMobileViewport } from '../hooks/useMobileViewport';
import { reviewSrsCard } from '../learning/srsEngine';
import {
  computeUpdatedStreak,
  DAILY_CURRICULUM,
  getDailyBonusesForDate,
  getStreakMultiplier,
  getTodayDateKey,
  type LessonLaunchPreset,
} from '../music/curriculum';
import type { SongData, SongDifficulty } from '../music/midiParser';
import { KEYBOARD_RANGES, type FittedKeyRange, type KeyboardRangeId } from '../music/notes';
import type { ScaleType } from '../music/scales';
import {
  getSkillPresetForSection,
  inferSkillLevelFromProgress,
  type SkillLevelPreference,
} from '../music/skillAdapter';
import { BUILTIN_SONGS } from '../music/songLibrary';
import {
  findSongSectionMatches,
  type MatchedSongSection,
} from '../music/songSpotlightMatcher';
import { enterBrowserFullscreen, exitBrowserFullscreen } from '../utils/fullscreen';
import {
  deleteCloudCustomSong,
  isOfflineError,
  loadCloudProgress,
  saveCloudProgress,
  syncCloudCustomSongs,
  upsertCloudCustomSong,
} from '../storage/firestoreSync';
import {
  buildProgressBackupPayload,
  createEmptyAccountProgress,
  DEFAULT_DAILY_PROGRESS,
  GUEST_PROGRESS_KEY,
  hasMeaningfulProgress,
  loadAccountProgress,
  loadDeviceSettings,
  MAX_PRACTICE_DATES,
  MAX_PRACTICE_SESSIONS,
  mergeAccountProgress,
  parseProgressBackupJson,
  saveAccountProgress,
  saveDeviceSettings,
} from '../storage/progressMerge';
import type {
  AccountProgressState,
  ChordProgMasteryRecord,
  DailyProgressState,
  DeviceSettings,
  EarTrainingStatRecord,
  PracticeSessionMode,
  PracticeSessionRecord,
  ProgressBackupPayload,
  ScaleMasteryRecord,
  ScalesChordsStats,
  SightReadingNoteStat,
  SongScoreRecord,
  SrsCard,
} from '../types/progress';
import { useAuth } from './AuthContext';

export type {
  ChordProgMasteryRecord,
  DailyProgressState,
  EarTrainingStatRecord,
  PracticeSessionMode,
  PracticeSessionRecord,
  ScaleMasteryRecord,
  ScalesChordsStats,
  SightReadingNoteStat,
  SongScoreRecord,
  SrsCard,
};

export type AppMode =
  | 'daily-guide'
  | 'falling-notes'
  | 'scales-chords'
  | 'sight-reading'
  | 'ear-training'
  | 'free-play'
  | 'progress';
export type NoteSource = 'mic' | 'midi' | 'keyboard' | 'pointer';

export interface ActiveNoteState {
  midi: number;
  source: NoteSource;
  velocity: number;
  cents?: number;
  startedAt: number;
}

export interface UnifiedNoteEvent {
  type: 'noteon' | 'noteoff';
  midi: number;
  velocity: number;
  source: NoteSource;
  cents?: number;
  timestamp: number;
  /** Back-dated acoustic strike timestamp (ms) when detected via microphone */
  onsetTimestamp?: number;
}

export interface KeyboardKeyHint {
  targetHand?: 'right' | 'left' | 'both';
  waiting?: boolean;
  finger?: number;
  scaleDot?: boolean;
  isRoot?: boolean;
  feedback?: 'correct' | 'wrong';
}

export interface ActiveLessonSession {
  lessonId: string;
  stepId: string;
  preset: LessonLaunchPreset;
  nonce: number;
}

export interface XpToast {
  id: number;
  message: string;
  xp: number;
}

export interface RecordPracticeSessionInput {
  mode: PracticeSessionMode;
  label: string;
  durationSec: number;
  itemId?: string;
  accuracy?: number;
  xpEarned?: number;
}

export interface RecordScaleMasteryInput {
  rootPc: number;
  scaleType: ScaleType;
  hand: 'right' | 'left';
  mistakes: number;
  totalNotes: number;
}

export interface RecordChordProgMasteryInput {
  rootPc: number;
  progressionId: string;
  hand: 'right' | 'left';
}

// Two-octave QWERTY keyboard mapping (C3–E5) for quick testing without a piano
export const COMPUTER_KEY_TO_MIDI: Record<string, number> = {
  z: 48, s: 49, x: 50, d: 51, c: 52, v: 53, g: 54, b: 55, h: 56, n: 57, j: 58, m: 59,
  q: 60, '2': 61, w: 62, '3': 63, e: 64, r: 65, '5': 66, t: 67, '6': 68, y: 69, '7': 70, u: 71,
  i: 72, '9': 73, o: 74, '0': 75, p: 76,
};

export const MIDI_TO_COMPUTER_KEY: Record<number, string> = Object.fromEntries(
  Object.entries(COMPUTER_KEY_TO_MIDI).map(([k, m]) => [m, k.toUpperCase()])
);

type NoteEventListener = (ev: UnifiedNoteEvent) => void;

const CLOUD_SYNC_DEBOUNCE_MS = 2500;
const SKILL_LEVEL_STORAGE_KEY = 'pianorain:skill-level';

function readInitialSkillPreference(): SkillLevelPreference {
  try {
    const raw = window.localStorage.getItem(SKILL_LEVEL_STORAGE_KEY);
    if (
      raw === 'auto' ||
      raw === 'beginner' ||
      raw === 'early' ||
      raw === 'intermediate' ||
      raw === 'advanced'
    ) {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

export type StudioTheme = 'obsidian' | 'daylight';

interface PianoContextValue {
  mode: AppMode;
  setMode: (mode: AppMode) => void;

  activeNotes: Map<number, ActiveNoteState>;
  activeMidiList: number[];
  triggerNoteOn: (
    midi: number,
    velocity: number,
    source: NoteSource,
    cents?: number,
    onsetTimestamp?: number
  ) => void;
  triggerNoteOff: (midi: number, source: NoteSource) => void;
  subscribeNoteEvents: (listener: NoteEventListener) => () => void;

  // Keyboard UI (device-local)
  keyboardRange: KeyboardRangeId;
  setKeyboardRange: (r: KeyboardRangeId) => void;
  fitToSong: boolean;
  setFitToSong: (v: boolean) => void;
  songKeyRangeOverride: FittedKeyRange | null;
  setSongKeyRangeOverride: (range: FittedKeyRange | null) => void;
  activeKeyRangeLabel: string;
  minMidi: number;
  maxMidi: number;
  isMobilePortraitWindow: boolean;
  mobileOctaveStart: number;
  setMobileOctaveStart: (midi: number) => void;
  theme: StudioTheme;
  setTheme: (theme: StudioTheme) => void;
  showNoteLabels: boolean;
  setShowNoteLabels: (v: boolean) => void;
  showFingerNumbers: boolean;
  setShowFingerNumbers: (v: boolean) => void;
  showComputerKeys: boolean;
  setShowComputerKeys: (v: boolean) => void;
  keyHints: Map<number, KeyboardKeyHint>;
  setKeyHints: (hints: Map<number, KeyboardKeyHint>) => void;

  // Audio & Microphone (device-local)
  micRunning: boolean;
  micError: string | null;
  micTelemetry: MicTelemetry;
  micConfig: MicEngineConfig;
  updateMicConfig: (partial: Partial<MicEngineConfig>) => void;
  startMic: (deviceId?: string) => Promise<void>;
  stopMic: () => Promise<void>;
  setPitchContextHint: (hint: { preferredMode?: 'mono' | 'poly'; expectedMidis?: number[] }) => void;
  echoGuard: boolean;
  setEchoGuard: (v: boolean) => void;
  synthVolume: number;
  setSynthVolume: (v: number) => void;
  pianoPreset: PianoPresetId;
  setPianoPreset: (preset: PianoPresetId) => void;
  reverbMix: number;
  setReverbMix: (mix: number) => void;
  sustainActive: boolean;
  sustainLatched: boolean;
  setSustainLatched: (latched: boolean) => void;
  sampleStatus: SampleLoadStatus;
  sampleLoadedCount: number;
  sampleTotalCount: number;
  midiEnabled: boolean;
  midiConnecting: boolean;
  midiError: string | null;
  setMidiEnabled: (enabled: boolean) => Promise<void>;
  midiDevices: string[];
  calibrationOpen: boolean;
  setCalibrationOpen: (open: boolean) => void;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  keyboardCollapsed: boolean;
  setKeyboardCollapsed: (collapsed: boolean) => void;
  navCollapsed: boolean;
  setNavCollapsed: (collapsed: boolean) => void;
  zenMode: boolean;
  setZenMode: (zen: boolean) => void;
  isMobile: boolean;
  isLandscape: boolean;
  isCompactLandscape: boolean;
  rotatedStage: boolean;
  setRotatedStage: (rotated: boolean) => void;

  // Songs & Progress (account-scoped)
  allSongs: SongData[];
  selectedSongId: string;
  setSelectedSongId: (id: string) => void;
  addCustomSong: (song: SongData) => void;
  removeCustomSong: (id: string) => void;
  openSongInTrainer: (songId: string) => void;
  songScores: Record<string, SongScoreRecord>;
  recordSongScore: (songId: string, accuracy: number, score: number) => void;
  sightReadingStats: Record<number, SightReadingNoteStat>;
  recordSightReadingAttempt: (midi: number, correct: boolean) => void;
  resetSightReadingStats: () => void;

  // Enhanced Progress Tracking (Scales/Chords mastery + Ear Training + SRS + Practice sessions + Backup/Sync)
  scalesChordsStats: ScalesChordsStats;
  recordScaleMastery: (input: RecordScaleMasteryInput) => void;
  recordChordProgMastery: (input: RecordChordProgMasteryInput) => void;
  earTrainingStats: Record<string, EarTrainingStatRecord>;
  recordEarTrainingAttempt: (itemKey: string, correct: boolean) => void;
  srsCards: Record<string, SrsCard>;
  reviewSrsItem: (params: {
    id: string;
    kind: SrsCard['kind'];
    label: string;
    quality: number;
    reactionMs?: number;
  }) => void;
  gateMicForAudioPrompt: (durationMs: number) => void;
  practiceSessions: PracticeSessionRecord[];
  recordPracticeSession: (input: RecordPracticeSessionInput) => void;
  exportProgressBackup: () => ProgressBackupPayload;
  importProgressBackup: (rawJson: string, strategy: 'merge' | 'replace') => void;
  forceSyncNow: () => Promise<void>;

  // Daily Curriculum & Progression
  dailyProgress: DailyProgressState;
  skillLevelPreference: SkillLevelPreference;
  setSkillLevelPreference: (pref: SkillLevelPreference) => void;
  inferredSkillLevel: SongDifficulty;
  effectiveSkillLevel: SongDifficulty;
  activeLessonSession: ActiveLessonSession | null;
  xpToast: XpToast | null;
  launchLessonStep: (
    lessonId: string,
    stepId: string,
    spotlightOverride?: MatchedSongSection
  ) => void;
  completeLessonStep: (lessonId: string, stepId: string) => void;
  claimDailyBonus: (bonusId: string) => void;
  setUnlockAllLessons: (unlock: boolean) => void;
  clearActiveLesson: () => void;
  resetDailyProgress: () => void;
}

const PianoContext = createContext<PianoContextValue | null>(null);

export const PianoProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, activeStorageKey, setSyncState } = useAuth();
  const { isMobile, isLandscape, isCompactLandscape } = useMobileViewport();

  const [deviceSettings, setDeviceSettings] = useState<DeviceSettings>(() => loadDeviceSettings());
  const [progress, setProgress] = useState<AccountProgressState>(() =>
    loadAccountProgress(activeStorageKey)
  );
  const [mode, setMode] = useState<AppMode>('daily-guide');
  const [activeNotes, setActiveNotes] = useState<Map<number, ActiveNoteState>>(() => new Map());
  const [showComputerKeys, setShowComputerKeys] = useState(false);
  const [keyHints, setKeyHints] = useState<Map<number, KeyboardKeyHint>>(() => new Map());
  const [selectedSongId, setSelectedSongId] = useState<string>(BUILTIN_SONGS[0].id);
  const [skillLevelPreference, setSkillLevelPreferenceState] = useState<SkillLevelPreference>(() =>
    readInitialSkillPreference()
  );
  const [activeLessonSession, setActiveLessonSession] = useState<ActiveLessonSession | null>(null);
  const [xpToast, setXpToast] = useState<XpToast | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [micRunning, setMicRunning] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [micTelemetry, setMicTelemetry] = useState<MicTelemetry>({
    rmsDb: -90,
    level: 0,
    detected: [],
    isRunning: false,
  });
  const [midiDevices, setMidiDevices] = useState<string[]>([]);
  const [midiConnecting, setMidiConnecting] = useState(false);
  const [midiError, setMidiError] = useState<string | null>(null);
  const [calibrationOpen, setCalibrationOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [keyboardCollapsed, setKeyboardCollapsed] = useState(false);
  const [navCollapsed, setNavCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [zenMode, setZenModeState] = useState(false);
  const setZenMode = useCallback((zen: boolean) => {
    setZenModeState(zen);
    if (zen) {
      enterBrowserFullscreen();
    } else {
      exitBrowserFullscreen();
    }
  }, []);
  const [fitToSong, setFitToSong] = useState(false);
  const [songKeyRangeOverride, setSongKeyRangeOverride] = useState<FittedKeyRange | null>(null);
  const [rotatedStage, setRotatedStage] = useState(false);
  const [mobileOctaveStart, setMobileOctaveStartState] = useState<number>(48); // C3–C5 default playable window on mobile portrait
  const [theme, setThemeState] = useState<StudioTheme>(() => {
    try {
      return window.localStorage.getItem('pianorain_theme_v1') === 'daylight' ? 'daylight' : 'obsidian';
    } catch {
      return 'obsidian';
    }
  });
  const [sustainLatched, setSustainLatchedState] = useState(false);
  const [sustainActive, setSustainActive] = useState(false);
  const [sampleInfo, setSampleInfo] = useState(() => pianoSynth.getSampleStatus());

  const listenersRef = useRef<Set<NoteEventListener>>(new Set());
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const sustainSourcesRef = useRef({ latched: false, space: false, midi: false });

  // Sync control refs
  const activeKeyRef = useRef(activeStorageKey);
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const userRef = useRef(user);
  userRef.current = user;
  const isDirtyCloudRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);
  const suppressNextCloudScheduleRef = useRef(false);

  // Persist device-local settings
  useEffect(() => {
    saveDeviceSettings(deviceSettings);
  }, [deviceSettings]);

  // Reload account progress when active profile / Firebase account changes
  useEffect(() => {
    const keyChanged = activeKeyRef.current !== activeStorageKey;
    activeKeyRef.current = activeStorageKey;

    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    isDirtyCloudRef.current = false;

    if (keyChanged) {
      setActiveLessonSession(null);
      suppressNextCloudScheduleRef.current = true;
      const loaded = loadAccountProgress(activeStorageKey);
      setProgress(loaded);
    }

    if (user.provider !== 'firebase') {
      setSyncState('local', null);
      return;
    }

    let cancelled = false;
    const hydrateFromCloud = async () => {
      setSyncState('syncing', null);
      try {
        const localCache = loadAccountProgress(activeStorageKey);
        const guestCache = loadAccountProgress(GUEST_PROGRESS_KEY);
        const shouldMigrateGuest = hasMeaningfulProgress(guestCache);

        let combinedLocal = shouldMigrateGuest
          ? mergeAccountProgress(guestCache, localCache)
          : localCache;

        const remote = await loadCloudProgress(user.uid);
        if (cancelled) return;

        const merged = remote
          ? mergeAccountProgress(combinedLocal, remote)
          : combinedLocal;

        suppressNextCloudScheduleRef.current = true;
        setProgress(merged);
        saveAccountProgress(activeStorageKey, merged);

        if (shouldMigrateGuest) {
          saveAccountProgress(GUEST_PROGRESS_KEY, createEmptyAccountProgress(0));
        }

        if (hasMeaningfulProgress(merged) || remote !== null) {
          await saveCloudProgress(user, merged);
          if (merged.customSongs.length > 0 || merged.deletedCustomSongIds.length > 0) {
            await syncCloudCustomSongs(user.uid, merged.customSongs, merged.deletedCustomSongIds);
          }
        }

        if (!cancelled) {
          isDirtyCloudRef.current = false;
          setSyncState('synced', null, Date.now());
        }
      } catch (err) {
        if (cancelled) return;
        if (isOfflineError(err)) {
          setSyncState(
            'offline',
            'Offline — progress is saved locally and will sync when back online.'
          );
        } else {
          setSyncState(
            'error',
            err instanceof Error ? err.message : 'Cloud sync failed. Local copy is safe.'
          );
        }
      }
    };

    void hydrateFromCloud();
    return () => {
      cancelled = true;
    };
  }, [activeStorageKey, user, setSyncState]);

  const flushCloudSync = useCallback(async () => {
    const currentUser = userRef.current;
    if (currentUser.provider !== 'firebase') return;

    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }

    const snapshot = progressRef.current;
    setSyncState('syncing', null);
    try {
      await saveCloudProgress(currentUser, snapshot);
      isDirtyCloudRef.current = false;
      setSyncState('synced', null, Date.now());
    } catch (err) {
      if (isOfflineError(err)) {
        setSyncState(
          'offline',
          'Offline — changes saved locally and will sync automatically when online.'
        );
      } else {
        setSyncState(
          'error',
          err instanceof Error ? err.message : 'Unable to sync progress to cloud.'
        );
      }
    }
  }, [setSyncState]);

  // Persist account progress to localStorage immediately + debounce Firestore sync
  useEffect(() => {
    saveAccountProgress(activeStorageKey, progress);

    if (suppressNextCloudScheduleRef.current) {
      suppressNextCloudScheduleRef.current = false;
      return;
    }

    if (user.provider !== 'firebase') return;

    isDirtyCloudRef.current = true;
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = window.setTimeout(() => {
      void flushCloudSync();
    }, CLOUD_SYNC_DEBOUNCE_MS);
  }, [progress, activeStorageKey, user.provider, flushCloudSync]);

  // Flush pending cloud sync on tab hide or reconnect
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && isDirtyCloudRef.current) {
        void flushCloudSync();
      }
    };
    const onOnline = () => {
      if (userRef.current.provider === 'firebase' && isDirtyCloudRef.current) {
        void flushCloudSync();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('online', onOnline);
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
    };
  }, [flushCloudSync]);

  // Sync synth mute / volume / tuning / preset / reverb / iOS audioSession coordination
  useEffect(() => {
    const shouldMute = micRunning && deviceSettings.echoGuard;
    pianoSynth.setMicActive(micRunning);
    pianoSynth.setMuted(shouldMute);
    pianoSynth.setVolume(deviceSettings.synthVolume);
    pianoSynth.setA4Hz(deviceSettings.micConfig.a4Hz);
    pianoSynth.setPreset(deviceSettings.pianoPreset);
    pianoSynth.setReverbMix(deviceSettings.reverbMix);
  }, [
    micRunning,
    deviceSettings.echoGuard,
    deviceSettings.synthVolume,
    deviceSettings.micConfig.a4Hz,
    deviceSettings.pianoPreset,
    deviceSettings.reverbMix,
  ]);

  // Recover microphone stream if iOS Safari killed the MediaStreamTrack or interrupted mic AudioContext while backgrounded
  useEffect(() => {
    if (!micRunning) return;
    const onVisibilityRecoverMic = () => {
      if (document.visibilityState === 'visible' && !micInputEngine.hasHealthyStream()) {
        pianoSynth.setMicActive(true);
        void micInputEngine
          .start(deviceSettings.micConfig.deviceId)
          .then(() => setMicRunning(true))
          .catch(() => {
            pianoSynth.setMicActive(false);
            setMicRunning(false);
          });
      }
    };
    document.addEventListener('visibilitychange', onVisibilityRecoverMic);
    window.addEventListener('pageshow', onVisibilityRecoverMic);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityRecoverMic);
      window.removeEventListener('pageshow', onVisibilityRecoverMic);
    };
  }, [micRunning, deviceSettings.micConfig.deviceId]);

  // Subscribe to concert grand sample bank loading progress
  // Install mobile/desktop user-gesture audio unlock listeners (handles iOS Safari Silent Switch & interrupted state)
  useEffect(() => {
    return pianoSynth.installUnlockListeners();
  }, []);

  useEffect(() => {
    return pianoSynth.subscribeSampleStatus((status, loadedCount, totalCount) => {
      setSampleInfo({ status, loadedCount, totalCount });
    });
  }, []);

  const syncSustainPedal = useCallback(() => {
    const s = sustainSourcesRef.current;
    const active = s.latched || s.space || s.midi;
    setSustainActive(active);
    pianoSynth.setSustainPedal(active);
  }, []);

  const setSustainLatched = useCallback(
    (latched: boolean) => {
      sustainSourcesRef.current.latched = latched;
      setSustainLatchedState(latched);
      syncSustainPedal();
    },
    [syncSustainPedal]
  );

  // Sync mic config & active keyboard bounds (prevents sub-range 60Hz hum ghosts)
  useEffect(() => {
    micInputEngine.updateConfig(deviceSettings.micConfig);
  }, [deviceSettings.micConfig]);

  // Keep physical microphone detection spanning full piano range even when visual UI is zoomed
  // to 25 or 37 keys on mobile; unlock sub-C1 A0..B0 (26 Hz HPF) when 88-key range is chosen.
  useEffect(() => {
    const physicalMin = deviceSettings.keyboardRange === '88' ? 21 : 24;
    const physicalMax = deviceSettings.keyboardRange === '88' ? 108 : 105;
    micInputEngine.setKeyboardRange(physicalMin, physicalMax);
  }, [deviceSettings.keyboardRange]);

  const emitNoteEvent = useCallback((ev: UnifiedNoteEvent) => {
    listenersRef.current.forEach((fn) => fn(ev));
  }, []);

  const triggerNoteOn = useCallback(
    (
      midi: number,
      velocity = 0.8,
      source: NoteSource = 'pointer',
      cents?: number,
      onsetTimestamp?: number
    ) => {
      if (midi < 21 || midi > 108) return;
      const now = performance.now();
      const effectiveStart = onsetTimestamp !== undefined ? Math.min(now, onsetTimestamp) : now;

      if (source !== 'mic') {
        pianoSynth.noteOn(midi, velocity);
      }

      setActiveNotes((prev) => {
        const next = new Map(prev);
        next.set(midi, { midi, source, velocity, cents, startedAt: effectiveStart });
        return next;
      });

      emitNoteEvent({
        type: 'noteon',
        midi,
        velocity,
        source,
        cents,
        timestamp: now,
        onsetTimestamp: effectiveStart,
      });
    },
    [emitNoteEvent]
  );

  const triggerNoteOff = useCallback(
    (midi: number, source: NoteSource = 'pointer') => {
      if (source !== 'mic') {
        pianoSynth.noteOff(midi);
      }

      setActiveNotes((prev) => {
        const existing = prev.get(midi);
        if (!existing || existing.source !== source) return prev;
        const next = new Map(prev);
        next.delete(midi);
        return next;
      });

      emitNoteEvent({
        type: 'noteoff',
        midi,
        velocity: 0,
        source,
        timestamp: performance.now(),
      });
    },
    [emitNoteEvent]
  );

  const subscribeNoteEvents = useCallback((listener: NoteEventListener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  // Wire up Mic Engine callbacks
  useEffect(() => {
    micInputEngine.setCallbacks(
      (ev) => {
        if (ev.type === 'noteon') {
          triggerNoteOn(ev.midi, ev.velocity, 'mic', ev.cents, ev.onsetTimestampMs);
        } else {
          triggerNoteOff(ev.midi, 'mic');
        }
      },
      (telemetry) => {
        setMicTelemetry(telemetry);
      }
    );
  }, [triggerNoteOn, triggerNoteOff]);

  const handleMidiEvent = useCallback(
    (ev: MidiNoteCallbackEvent) => {
      if (ev.type === 'sustain') {
        sustainSourcesRef.current.midi = ev.down;
        syncSustainPedal();
        return;
      }
      if (ev.type === 'noteon') {
        triggerNoteOn(ev.midi, ev.velocity, 'midi');
      } else {
        triggerNoteOff(ev.midi, 'midi');
      }
    },
    [triggerNoteOn, triggerNoteOff, syncSustainPedal]
  );

  // Only connect Web MIDI if the user has explicitly opted in via Settings
  useEffect(() => {
    if (!deviceSettings.midiEnabled) {
      midiInputEngine.disconnect();
      return;
    }

    let cancelled = false;
    setMidiConnecting(true);
    setMidiError(null);

    void midiInputEngine
      .connect(handleMidiEvent, (names) => {
        if (!cancelled) setMidiDevices(names);
      })
      .then((res) => {
        if (cancelled) return;
        setMidiConnecting(false);
        if (!res.ok) {
          setMidiError(res.error ?? 'Unable to connect to MIDI.');
          setDeviceSettings((d) => (d.midiEnabled ? { ...d, midiEnabled: false } : d));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [deviceSettings.midiEnabled, handleMidiEvent]);

  const setMidiEnabled = useCallback(async (enabled: boolean) => {
    setMidiError(null);
    if (!enabled) {
      midiInputEngine.disconnect();
      setMidiDevices([]);
      setDeviceSettings((d) => ({ ...d, midiEnabled: false }));
      return;
    }
    setDeviceSettings((d) => ({ ...d, midiEnabled: true }));
  }, []);

  // Computer keyboard piano input + Spacebar sustain pedal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space' && tag !== 'BUTTON' && tag !== 'A') {
        e.preventDefault();
        if (!sustainSourcesRef.current.space) {
          sustainSourcesRef.current.space = true;
          syncSustainPedal();
        }
        return;
      }

      const key = e.key.toLowerCase();
      const midi = COMPUTER_KEY_TO_MIDI[key];
      if (midi !== undefined && !pressedKeysRef.current.has(key)) {
        pressedKeysRef.current.add(key);
        const humanizedVel = 0.76 + (Math.random() - 0.5) * 0.06;
        triggerNoteOn(midi, humanizedVel, 'keyboard');
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && sustainSourcesRef.current.space) {
        sustainSourcesRef.current.space = false;
        syncSustainPedal();
        return;
      }
      const key = e.key.toLowerCase();
      const midi = COMPUTER_KEY_TO_MIDI[key];
      if (midi !== undefined && pressedKeysRef.current.has(key)) {
        pressedKeysRef.current.delete(key);
        triggerNoteOff(midi, 'keyboard');
      }
    };
    const onBlur = () => {
      for (const key of pressedKeysRef.current) {
        const midi = COMPUTER_KEY_TO_MIDI[key];
        if (midi !== undefined) triggerNoteOff(midi, 'keyboard');
      }
      pressedKeysRef.current.clear();
      if (sustainSourcesRef.current.space) {
        sustainSourcesRef.current.space = false;
        syncSustainPedal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [triggerNoteOn, triggerNoteOff, syncSustainPedal]);

  // Clean up mic on unmount
  useEffect(() => {
    return () => {
      void micInputEngine.stop();
    };
  }, []);

  const startMic = useCallback(async (deviceId?: string) => {
    setMicError(null);
    // Switch pianoSynth's iOS audioSession to 'play-and-record' synchronously BEFORE getUserMedia
    // so touch/pointer unlock listeners never clobber audioSession back to 'playback' mid-prompt.
    pianoSynth.setMicActive(true);
    try {
      await micInputEngine.start(deviceId);
      setMicRunning(true);
      if (deviceId) {
        setDeviceSettings((d) => ({ ...d, micConfig: { ...d.micConfig, deviceId } }));
      }
    } catch (err) {
      pianoSynth.setMicActive(false);
      const message = err instanceof Error ? err.message : 'Unable to access microphone';
      setMicError(message);
      setMicRunning(false);
    }
  }, []);

  const stopMic = useCallback(async () => {
    await micInputEngine.stop();
    setMicRunning(false);
  }, []);

  const updateMicConfig = useCallback((partial: Partial<MicEngineConfig>) => {
    setDeviceSettings((d) => ({ ...d, micConfig: { ...d.micConfig, ...partial } }));
  }, []);

  const setPitchContextHint = useCallback(
    (hint: { preferredMode?: 'mono' | 'poly'; expectedMidis?: number[] }) => {
      micInputEngine.setContextHint(hint);
    },
    []
  );

  const allSongs = useMemo(
    () => [...BUILTIN_SONGS, ...progress.customSongs],
    [progress.customSongs]
  );

  const addCustomSong = useCallback((song: SongData) => {
    setProgress((p) => ({
      ...p,
      customSongs: [song, ...p.customSongs.filter((s) => s.id !== song.id)],
      deletedCustomSongIds: p.deletedCustomSongIds.filter((id) => id !== song.id),
      updatedAt: Date.now(),
    }));
    if (userRef.current.provider === 'firebase') {
      void upsertCloudCustomSong(userRef.current.uid, song).catch(() => undefined);
    }
  }, []);

  const removeCustomSong = useCallback((id: string) => {
    setProgress((p) => ({
      ...p,
      customSongs: p.customSongs.filter((s) => s.id !== id),
      deletedCustomSongIds: Array.from(new Set([...p.deletedCustomSongIds, id])),
      updatedAt: Date.now(),
    }));
    if (userRef.current.provider === 'firebase') {
      void deleteCloudCustomSong(userRef.current.uid, id).catch(() => undefined);
    }
  }, []);

  const openSongInTrainer = useCallback((songId: string) => {
    setSelectedSongId(songId);
    setKeyboardCollapsed(false);
    setMode('falling-notes');
  }, []);

  const recordSongScore = useCallback((songId: string, accuracy: number, score: number) => {
    setProgress((p) => {
      const prev = p.songScores[songId];
      return {
        ...p,
        songScores: {
          ...p.songScores,
          [songId]: {
            bestAccuracy: Math.max(prev?.bestAccuracy ?? 0, accuracy),
            bestScore: Math.max(prev?.bestScore ?? 0, score),
            plays: (prev?.plays ?? 0) + 1,
            lastPlayedAt: Date.now(),
          },
        },
        updatedAt: Date.now(),
      };
    });
  }, []);

  const recordSightReadingAttempt = useCallback((midi: number, correct: boolean) => {
    setProgress((p) => {
      const prev = p.sightReadingStats[midi] ?? { hits: 0, misses: 0 };
      return {
        ...p,
        sightReadingStats: {
          ...p.sightReadingStats,
          [midi]: {
            hits: prev.hits + (correct ? 1 : 0),
            misses: prev.misses + (correct ? 0 : 1),
          },
        },
        updatedAt: Date.now(),
      };
    });
  }, []);

  const resetSightReadingStats = useCallback(() => {
    setProgress((p) => ({ ...p, sightReadingStats: {}, updatedAt: Date.now() }));
  }, []);

  const recordEarTrainingAttempt = useCallback((itemKey: string, correct: boolean) => {
    const now = Date.now();
    setProgress((p) => {
      const prev = p.earTrainingStats[itemKey] ?? { hits: 0, misses: 0, lastPracticedAt: 0 };
      return {
        ...p,
        earTrainingStats: {
          ...p.earTrainingStats,
          [itemKey]: {
            hits: prev.hits + (correct ? 1 : 0),
            misses: prev.misses + (correct ? 0 : 1),
            lastPracticedAt: now,
          },
        },
        updatedAt: now,
      };
    });
  }, []);

  const reviewSrsItem = useCallback(
    (params: {
      id: string;
      kind: SrsCard['kind'];
      label: string;
      quality: number;
      reactionMs?: number;
    }) => {
      const now = Date.now();
      setProgress((p) => {
        const updated = reviewSrsCard(p.srsCards[params.id], { ...params, nowMs: now });
        return {
          ...p,
          srsCards: {
            ...p.srsCards,
            [params.id]: updated,
          },
          updatedAt: now,
        };
      });
    },
    []
  );

  const micPromptGateTimerRef = useRef<number | null>(null);
  const gateMicForAudioPrompt = useCallback(
    (durationMs: number) => {
      const safeMs = Math.max(300, Math.min(8000, durationMs));
      if (micRunning) {
        micInputEngine.pauseDetectionFor(safeMs + 220);
        if (deviceSettings.echoGuard) {
          pianoSynth.setMuted(false);
          if (micPromptGateTimerRef.current !== null) {
            window.clearTimeout(micPromptGateTimerRef.current);
          }
          micPromptGateTimerRef.current = window.setTimeout(() => {
            pianoSynth.setMuted(true);
            micPromptGateTimerRef.current = null;
          }, safeMs + 160);
        }
      }
    },
    [micRunning, deviceSettings.echoGuard]
  );

  useEffect(() => {
    return () => {
      if (micPromptGateTimerRef.current !== null) {
        window.clearTimeout(micPromptGateTimerRef.current);
      }
    };
  }, []);

  const recordScaleMastery = useCallback((input: RecordScaleMasteryInput) => {
    const key = `${input.rootPc}:${input.scaleType}:${input.hand}`;
    const totalAttempts = Math.max(1, input.totalNotes + input.mistakes);
    const accuracy = Math.round((input.totalNotes / totalAttempts) * 100);
    const isClean = input.mistakes === 0;

    setProgress((p) => {
      const prev = p.scalesChordsStats.scales[key];
      const nextRec: ScaleMasteryRecord = {
        key,
        rootPc: input.rootPc,
        scaleType: input.scaleType,
        hand: input.hand,
        completions: (prev?.completions ?? 0) + 1,
        cleanRuns: (prev?.cleanRuns ?? 0) + (isClean ? 1 : 0),
        bestAccuracy: Math.max(prev?.bestAccuracy ?? 0, accuracy),
        lastPracticedAt: Date.now(),
      };
      return {
        ...p,
        scalesChordsStats: {
          ...p.scalesChordsStats,
          scales: {
            ...p.scalesChordsStats.scales,
            [key]: nextRec,
          },
        },
        updatedAt: Date.now(),
      };
    });
  }, []);

  const recordChordProgMastery = useCallback((input: RecordChordProgMasteryInput) => {
    const key = `${input.rootPc}:${input.progressionId}:${input.hand}`;
    setProgress((p) => {
      const prev = p.scalesChordsStats.progressions[key];
      const nextRec: ChordProgMasteryRecord = {
        key,
        rootPc: input.rootPc,
        progressionId: input.progressionId,
        hand: input.hand,
        completedLoops: (prev?.completedLoops ?? 0) + 1,
        lastPracticedAt: Date.now(),
      };
      return {
        ...p,
        scalesChordsStats: {
          ...p.scalesChordsStats,
          progressions: {
            ...p.scalesChordsStats.progressions,
            [key]: nextRec,
          },
        },
        updatedAt: Date.now(),
      };
    });
  }, []);

  const recordPracticeSession = useCallback((input: RecordPracticeSessionInput) => {
    const now = Date.now();
    const todayKey = getTodayDateKey();
    const durationSec = Math.max(5, Math.min(7200, Math.round(input.durationSec)));
    const session: PracticeSessionRecord = {
      id: `ps_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      mode: input.mode,
      dateKey: todayKey,
      startedAt: now,
      durationSec,
      label: input.label,
      ...(input.itemId ? { itemId: input.itemId } : {}),
      ...(typeof input.accuracy === 'number'
        ? { accuracy: Math.max(0, Math.min(100, Math.round(input.accuracy))) }
        : {}),
      ...(typeof input.xpEarned === 'number' ? { xpEarned: Math.max(0, Math.round(input.xpEarned)) } : {}),
    };

    setProgress((p) => {
      const dp = p.dailyProgress;
      const streakInfo = computeUpdatedStreak(
        dp.currentStreak,
        dp.bestStreak,
        dp.lastPracticeDate,
        todayKey
      );
      const nextPracticeDates = dp.practiceDates.includes(todayKey)
        ? dp.practiceDates
        : [...dp.practiceDates, todayKey].sort().slice(-MAX_PRACTICE_DATES);

      return {
        ...p,
        dailyProgress: {
          ...dp,
          currentStreak: streakInfo.currentStreak,
          bestStreak: streakInfo.bestStreak,
          lastPracticeDate: streakInfo.lastPracticeDate,
          practiceDates: nextPracticeDates,
        },
        practiceSessions: [session, ...p.practiceSessions].slice(0, MAX_PRACTICE_SESSIONS),
        updatedAt: now,
      };
    });
  }, []);

  const exportProgressBackup = useCallback((): ProgressBackupPayload => {
    return buildProgressBackupPayload(progressRef.current, userRef.current.displayName);
  }, []);

  const importProgressBackup = useCallback((rawJson: string, strategy: 'merge' | 'replace') => {
    const incoming = parseProgressBackupJson(rawJson);
    setProgress((prev) =>
      strategy === 'merge'
        ? mergeAccountProgress(prev, incoming)
        : { ...incoming, updatedAt: Date.now() }
    );
  }, []);

  const forceSyncNow = useCallback(async () => {
    await flushCloudSync();
  }, [flushCloudSync]);

  const showXpToast = useCallback((message: string, xp: number) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setXpToast({ id: Date.now(), message, xp });
    toastTimerRef.current = window.setTimeout(() => {
      setXpToast(null);
    }, 3600);
  }, []);

  const setSkillLevelPreference = useCallback((pref: SkillLevelPreference) => {
    setSkillLevelPreferenceState(pref);
    try {
      window.localStorage.setItem(SKILL_LEVEL_STORAGE_KEY, pref);
    } catch {
      // ignore storage errors
    }
  }, []);

  const inferredSkillLevel = useMemo(
    () => inferSkillLevelFromProgress(progress.dailyProgress),
    [progress.dailyProgress]
  );

  const effectiveSkillLevel: SongDifficulty =
    skillLevelPreference === 'auto' ? inferredSkillLevel : skillLevelPreference;

  const launchLessonStep = useCallback(
    (lessonId: string, stepId: string, spotlightOverride?: MatchedSongSection) => {
      const lesson = DAILY_CURRICULUM.find((l) => l.id === lessonId);
      const step = lesson?.steps.find((s) => s.id === stepId);
      if (!lesson || !step) return;

      let resolvedPreset: LessonLaunchPreset = { ...step.preset };

      if (step.preset.mode === 'falling-notes' && step.preset.spotlight) {
        const match =
          spotlightOverride ??
          findSongSectionMatches(allSongs, step.preset.spotlight, effectiveSkillLevel, 1)[0];
        if (match) {
          const skillPreset = getSkillPresetForSection(
            effectiveSkillLevel,
            step.preset.spotlight.practiceStyle ??
              (step.preset.practiceStyle === 'flow' ? 'flow' : 'wait')
          );
          resolvedPreset = {
            ...resolvedPreset,
            songId: match.song.id,
            handFilter: skillPreset.handFilter,
            tempoScale: skillPreset.tempoScale,
            practiceStyle: skillPreset.practiceStyle,
            sectionStartSec: match.section.startTime,
            sectionEndSec: match.section.endTime,
            sectionLabel: match.section.label,
            sectionKind: match.section.kind,
            sectionStartBar: match.section.startBar,
            sectionEndBar: match.section.endBar,
            skillLevel: effectiveSkillLevel,
            matchedChordsLabel: match.matchedChords.join(' → '),
            spotlightConceptLabel: step.preset.spotlight.conceptLabel,
          };
        }
      }

      if (resolvedPreset.songId) {
        setSelectedSongId(resolvedPreset.songId);
      }
      setActiveLessonSession({
        lessonId,
        stepId,
        preset: resolvedPreset,
        nonce: Date.now(),
      });
      setKeyboardCollapsed(false);
      setMode(resolvedPreset.mode);
    },
    [allSongs, effectiveSkillLevel]
  );

  const completeLessonStep = useCallback(
    (lessonId: string, stepId: string) => {
      const lesson = DAILY_CURRICULUM.find((l) => l.id === lessonId);
      const step = lesson?.steps.find((s) => s.id === stepId);
      if (!lesson || !step) return;

      const todayKey = getTodayDateKey();
      const now = Date.now();
      let awardedXp = 0;
      let toastMessage = '';

      setProgress((p) => {
        const dp = p.dailyProgress;
        const alreadyDone = dp.completedStepIds.includes(stepId);

        const streakInfo = computeUpdatedStreak(
          dp.currentStreak,
          dp.bestStreak,
          dp.lastPracticeDate,
          todayKey
        );
        const mult = getStreakMultiplier(streakInfo.currentStreak);

        const nextPracticeDates = dp.practiceDates.includes(todayKey)
          ? dp.practiceDates
          : [...dp.practiceDates, todayKey].sort().slice(-MAX_PRACTICE_DATES);

        const nextCompletedSteps = alreadyDone
          ? dp.completedStepIds
          : [...dp.completedStepIds, stepId];

        const todaySteps = dp.dailyStepsCompleted[todayKey] ?? [];
        const nextTodaySteps = todaySteps.includes(stepId) ? todaySteps : [...todaySteps, stepId];

        const lessonNowComplete = lesson.steps.every((s) => nextCompletedSteps.includes(s.id));
        const lessonAlreadyDone = dp.completedLessonIds.includes(lessonId);

        const nextCompletedLessons =
          lessonNowComplete && !lessonAlreadyDone
            ? [...dp.completedLessonIds, lessonId]
            : dp.completedLessonIds;

        const todayLessons = dp.dailyLessonsCompleted[todayKey] ?? [];
        const nextTodayLessons =
          lessonNowComplete && !todayLessons.includes(lessonId)
            ? [...todayLessons, lessonId]
            : todayLessons;

        let xpGain = 0;
        if (!alreadyDone) {
          xpGain += Math.round(step.xp * mult);
        }
        if (lessonNowComplete && !lessonAlreadyDone) {
          xpGain += Math.round(lesson.completionBonusXp * mult);
          toastMessage = `Day ${lesson.day} Complete! Lesson Bonus Unlocked`;
        } else if (!alreadyDone) {
          toastMessage = `Step Complete: ${step.title}`;
        } else {
          xpGain += 10;
          toastMessage = `Practice Refreshed: ${step.title}`;
        }
        awardedXp = xpGain;

        const lessonSession: PracticeSessionRecord = {
          id: `ls_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          mode: 'daily-guide',
          dateKey: todayKey,
          startedAt: now,
          durationSec: Math.max(60, step.durationMin * 60),
          label: `Day ${lesson.day}: ${step.title}`,
          itemId: step.id,
          xpEarned: xpGain,
        };

        return {
          ...p,
          dailyProgress: {
            ...dp,
            totalXp: dp.totalXp + xpGain,
            currentStreak: streakInfo.currentStreak,
            bestStreak: streakInfo.bestStreak,
            lastPracticeDate: streakInfo.lastPracticeDate,
            practiceDates: nextPracticeDates,
            completedStepIds: nextCompletedSteps,
            completedLessonIds: nextCompletedLessons,
            dailyStepsCompleted: {
              ...dp.dailyStepsCompleted,
              [todayKey]: nextTodaySteps,
            },
            dailyLessonsCompleted: {
              ...dp.dailyLessonsCompleted,
              [todayKey]: nextTodayLessons,
            },
          },
          practiceSessions: [lessonSession, ...p.practiceSessions].slice(0, MAX_PRACTICE_SESSIONS),
          updatedAt: now,
        };
      });

      if (awardedXp > 0 && toastMessage) {
        showXpToast(toastMessage, awardedXp);
      }
    },
    [showXpToast]
  );

  const claimDailyBonus = useCallback(
    (bonusId: string) => {
      const todayKey = getTodayDateKey();
      const bonuses = getDailyBonusesForDate(todayKey);
      const quest = bonuses.find((b) => b.id === bonusId);
      if (!quest) return;

      let awardedXp = 0;
      setProgress((p) => {
        const dp = p.dailyProgress;
        if (dp.claimedBonusIds.includes(bonusId)) return p;
        const mult = getStreakMultiplier(Math.max(1, dp.currentStreak));
        const xpGain = Math.round(quest.xpReward * mult);
        awardedXp = xpGain;
        return {
          ...p,
          dailyProgress: {
            ...dp,
            totalXp: dp.totalXp + xpGain,
            claimedBonusIds: [...dp.claimedBonusIds, bonusId],
          },
          updatedAt: Date.now(),
        };
      });

      if (awardedXp > 0) {
        showXpToast(`Daily Bonus Claimed: ${quest.title}`, awardedXp);
      }
    },
    [showXpToast]
  );

  const setUnlockAllLessons = useCallback((unlock: boolean) => {
    setProgress((p) => ({
      ...p,
      dailyProgress: { ...p.dailyProgress, unlockAllLessons: unlock },
      updatedAt: Date.now(),
    }));
  }, []);

  const clearActiveLesson = useCallback(() => {
    setActiveLessonSession(null);
  }, []);

  const resetDailyProgress = useCallback(() => {
    setProgress((p) => ({
      ...p,
      dailyProgress: {
        ...DEFAULT_DAILY_PROGRESS,
        practiceDates: [],
        completedStepIds: [],
        completedLessonIds: [],
        claimedBonusIds: [],
        dailyStepsCompleted: {},
        dailyLessonsCompleted: {},
      },
      updatedAt: Date.now(),
    }));
    setActiveLessonSession(null);
  }, []);

  // Reset CSS-rotated stage automatically if leaving Falling Notes or physically rotating phone sideways
  useEffect(() => {
    if (mode !== 'falling-notes' && rotatedStage) {
      setRotatedStage(false);
    }
  }, [mode, rotatedStage]);

  useEffect(() => {
    if (isCompactLandscape && rotatedStage) {
      setRotatedStage(false);
    }
  }, [isCompactLandscape, rotatedStage]);

  // Auto-collapse nav drawer when transitioning into mobile viewport
  const prevIsMobileRef = useRef(isMobile);
  useEffect(() => {
    if (isMobile && !prevIsMobileRef.current) {
      setNavCollapsed(true);
    }
    prevIsMobileRef.current = isMobile;
  }, [isMobile]);

  const setMobileOctaveStart = useCallback((midi: number) => {
    const snapped = Math.round(midi / 12) * 12;
    setMobileOctaveStartState(Math.max(36, Math.min(72, snapped)));
  }, []);

  const setTheme = useCallback((next: StudioTheme) => {
    setThemeState(next);
    try {
      window.localStorage.setItem('pianorain_theme_v1', next);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.toggle('theme-daylight', theme === 'daylight');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'daylight' ? '#f6f3ec' : '#080a0f');
    }
  }, [theme]);

  const activeMidiList = useMemo(
    () => Array.from(activeNotes.keys()).sort((a, b) => a - b),
    [activeNotes]
  );

  const rangeCfg = KEYBOARD_RANGES[deviceSettings.keyboardRange];
  const usingFittedRange =
    mode === 'falling-notes' && fitToSong && songKeyRangeOverride !== null;
  const isMobilePortraitWindow =
    isMobile && !isCompactLandscape && !rotatedStage && !usingFittedRange;
  const effectiveMinMidi = usingFittedRange
    ? songKeyRangeOverride.minMidi
    : isMobilePortraitWindow
      ? mobileOctaveStart
      : rangeCfg.minMidi;
  const effectiveMaxMidi = usingFittedRange
    ? songKeyRangeOverride.maxMidi
    : isMobilePortraitWindow
      ? mobileOctaveStart + 24
      : rangeCfg.maxMidi;
  const activeKeyRangeLabel = usingFittedRange
    ? `Fit · ${songKeyRangeOverride.label}`
    : isMobilePortraitWindow
      ? `C${Math.floor(mobileOctaveStart / 12) - 1}–C${Math.floor((mobileOctaveStart + 24) / 12) - 1}`
      : rangeCfg.shortLabel;

  const value: PianoContextValue = {
    mode,
    setMode,
    activeNotes,
    activeMidiList,
    triggerNoteOn,
    triggerNoteOff,
    subscribeNoteEvents,
    keyboardRange: deviceSettings.keyboardRange,
    setKeyboardRange: (r) => setDeviceSettings((d) => ({ ...d, keyboardRange: r })),
    fitToSong,
    setFitToSong,
    songKeyRangeOverride,
    setSongKeyRangeOverride,
    activeKeyRangeLabel,
    minMidi: effectiveMinMidi,
    maxMidi: effectiveMaxMidi,
    isMobilePortraitWindow,
    mobileOctaveStart,
    setMobileOctaveStart,
    theme,
    setTheme,
    showNoteLabels: deviceSettings.showNoteLabels,
    setShowNoteLabels: (v) => setDeviceSettings((d) => ({ ...d, showNoteLabels: v })),
    showFingerNumbers: deviceSettings.showFingerNumbers,
    setShowFingerNumbers: (v) => setDeviceSettings((d) => ({ ...d, showFingerNumbers: v })),
    showComputerKeys,
    setShowComputerKeys,
    keyHints,
    setKeyHints,
    micRunning,
    micError,
    micTelemetry,
    micConfig: deviceSettings.micConfig,
    updateMicConfig,
    startMic,
    stopMic,
    setPitchContextHint,
    echoGuard: deviceSettings.echoGuard,
    setEchoGuard: (v) => setDeviceSettings((d) => ({ ...d, echoGuard: v })),
    synthVolume: deviceSettings.synthVolume,
    setSynthVolume: (v) => setDeviceSettings((d) => ({ ...d, synthVolume: v })),
    pianoPreset: deviceSettings.pianoPreset,
    setPianoPreset: (preset) => setDeviceSettings((d) => ({ ...d, pianoPreset: preset })),
    reverbMix: deviceSettings.reverbMix,
    setReverbMix: (mix) => setDeviceSettings((d) => ({ ...d, reverbMix: Math.max(0, Math.min(1, mix)) })),
    sustainActive,
    sustainLatched,
    setSustainLatched,
    sampleStatus: sampleInfo.status,
    sampleLoadedCount: sampleInfo.loadedCount,
    sampleTotalCount: sampleInfo.totalCount,
    midiEnabled: deviceSettings.midiEnabled,
    midiConnecting,
    midiError,
    setMidiEnabled,
    midiDevices,
    calibrationOpen,
    setCalibrationOpen,
    settingsOpen,
    setSettingsOpen,
    keyboardCollapsed,
    setKeyboardCollapsed,
    navCollapsed,
    setNavCollapsed,
    zenMode,
    setZenMode,
    isMobile,
    isLandscape,
    isCompactLandscape,
    rotatedStage,
    setRotatedStage,
    allSongs,
    selectedSongId,
    setSelectedSongId,
    addCustomSong,
    removeCustomSong,
    openSongInTrainer,
    songScores: progress.songScores,
    recordSongScore,
    sightReadingStats: progress.sightReadingStats,
    recordSightReadingAttempt,
    resetSightReadingStats,
    scalesChordsStats: progress.scalesChordsStats,
    recordScaleMastery,
    recordChordProgMastery,
    earTrainingStats: progress.earTrainingStats,
    recordEarTrainingAttempt,
    srsCards: progress.srsCards,
    reviewSrsItem,
    gateMicForAudioPrompt,
    practiceSessions: progress.practiceSessions,
    recordPracticeSession,
    exportProgressBackup,
    importProgressBackup,
    forceSyncNow,
    dailyProgress: progress.dailyProgress,
    skillLevelPreference,
    setSkillLevelPreference,
    inferredSkillLevel,
    effectiveSkillLevel,
    activeLessonSession,
    xpToast,
    launchLessonStep,
    completeLessonStep,
    claimDailyBonus,
    setUnlockAllLessons,
    clearActiveLesson,
    resetDailyProgress,
  };

  return <PianoContext.Provider value={value}>{children}</PianoContext.Provider>;
};

export function usePiano(): PianoContextValue {
  const ctx = useContext(PianoContext);
  if (!ctx) throw new Error('usePiano must be used within PianoProvider');
  return ctx;
}
