import { assignErgonomicFingerings, estimateSongDifficulty } from './importers/scoreArranger';
import type { SongData, SongDifficulty, SongNote, SongSection } from './midiParser';
import type { DailyProgressState } from '../types/progress';

export type SkillLevelPreference = 'auto' | SongDifficulty;

export interface SkillLevelMeta {
  level: SongDifficulty;
  shortLabel: string;
  label: string;
  description: string;
  accentClasses: string;
}

export const SKILL_LEVEL_ORDER: SongDifficulty[] = [
  'beginner',
  'early',
  'intermediate',
  'advanced',
];

export const SKILL_LEVEL_META: Record<SongDifficulty, SkillLevelMeta> = {
  beginner: {
    level: 'beginner',
    shortLabel: 'Beginner',
    label: 'Level 1 · Beginner',
    description: 'Clean melody/chord pulse + single bass roots in Wait Mode',
    accentClasses: 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200',
  },
  early: {
    level: 'early',
    shortLabel: 'Early',
    label: 'Level 2 · Early',
    description: 'Simplified 2-hand triads & bass roots, pruned ornaments',
    accentClasses: 'border-sky-400/45 bg-sky-500/15 text-sky-200',
  },
  intermediate: {
    level: 'intermediate',
    shortLabel: 'Interm.',
    label: 'Level 3 · Intermediate',
    description: 'Full 2-hand feel with heavy clusters & grace notes smoothed',
    accentClasses: 'border-indigo-400/45 bg-indigo-500/15 text-indigo-200',
  },
  advanced: {
    level: 'advanced',
    shortLabel: 'Full',
    label: 'Level 4 · Original Score',
    description: '100% original unsimplified piano score at target speed',
    accentClasses: 'border-amber-400/45 bg-amber-500/15 text-amber-200',
  },
};

export interface SkillAdaptationPreset {
  skillLevel: SongDifficulty;
  handFilter: 'both' | 'right' | 'left';
  tempoScale: number;
  practiceStyle: 'wait' | 'flow';
  summaryBadge: string;
}

export interface AdaptedSectionExcerpt {
  excerptSong: SongData;
  originalNoteCount: number;
  adaptedNoteCount: number;
  wasSimplified: boolean;
  preset: SkillAdaptationPreset;
}

/**
 * Infers a sensible learner skill level from Daily Guide progress & XP.
 */
export function inferSkillLevelFromProgress(dailyProgress: DailyProgressState): SongDifficulty {
  const completedCount = dailyProgress.completedLessonIds.length;
  const xp = dailyProgress.totalXp;

  if (completedCount >= 24 || xp >= 2100) return 'advanced';
  if (completedCount >= 14 || xp >= 1100) return 'intermediate';
  if (completedCount >= 5 || xp >= 350) return 'early';
  return 'beginner';
}

export function getNextSkillLevel(current: SongDifficulty): SongDifficulty | null {
  const idx = SKILL_LEVEL_ORDER.indexOf(current);
  if (idx < 0 || idx >= SKILL_LEVEL_ORDER.length - 1) return null;
  return SKILL_LEVEL_ORDER[idx + 1];
}

export function getSkillPresetForSection(
  skillLevel: SongDifficulty,
  preferredStyle: 'wait' | 'flow' = 'wait'
): SkillAdaptationPreset {
  switch (skillLevel) {
    case 'beginner':
      return {
        skillLevel,
        handFilter: 'both',
        tempoScale: 0.75,
        practiceStyle: 'wait',
        summaryBadge: 'Beginner · Simple Chords & Bass · Wait · 75%',
      };
    case 'early':
      return {
        skillLevel,
        handFilter: 'both',
        tempoScale: 0.8,
        practiceStyle: 'wait',
        summaryBadge: 'Early · Simplified 2-Hand · Wait · 80%',
      };
    case 'intermediate':
      return {
        skillLevel,
        handFilter: 'both',
        tempoScale: 0.85,
        practiceStyle: preferredStyle,
        summaryBadge: `Intermediate · 2-Hand · ${preferredStyle === 'flow' ? 'Flow' : 'Wait'} · 85%`,
      };
    case 'advanced':
      return {
        skillLevel,
        handFilter: 'both',
        tempoScale: preferredStyle === 'flow' ? 0.95 : 0.9,
        practiceStyle: preferredStyle,
        summaryBadge: `Original Score · Full Arrangement · ${preferredStyle === 'flow' ? 'Flow 95%' : 'Wait 90%'}`,
      };
  }
}

interface OnsetCluster {
  startTime: number;
  notes: SongNote[];
}

function groupByOnset(notes: SongNote[], windowSec = 0.035): OnsetCluster[] {
  const sorted = [...notes].sort((a, b) => a.startTime - b.startTime || a.midi - b.midi);
  const clusters: OnsetCluster[] = [];
  for (const n of sorted) {
    const last = clusters[clusters.length - 1];
    if (last && n.startTime - last.startTime <= windowSec) {
      last.notes.push(n);
    } else {
      clusters.push({ startTime: n.startTime, notes: [n] });
    }
  }
  for (const cl of clusters) {
    cl.notes.sort((a, b) => a.midi - b.midi);
  }
  return clusters;
}

/** Removes duplicate pitch classes (octave doublings) inside a single-hand chord cluster. */
function dropOctaveDoublings(sortedAsc: SongNote[], keepHighest: boolean): SongNote[] {
  if (sortedAsc.length <= 1) return sortedAsc;
  const seenPcs = new Set<number>();
  const kept: SongNote[] = [];
  const ordered = keepHighest ? [...sortedAsc].reverse() : sortedAsc;
  for (const n of ordered) {
    const pc = ((n.midi % 12) + 12) % 12;
    if (!seenPcs.has(pc)) {
      seenPcs.add(pc);
      kept.push(n);
    }
  }
  return kept.sort((a, b) => a.midi - b.midi);
}

/** Caps a chord cluster to `maxNotes` and `maxSpanSemitones`, anchoring top (RH) or bottom (LH). */
function trimClusterVoicing(
  sortedAsc: SongNote[],
  maxNotes: number,
  maxSpanSemitones: number,
  anchor: 'top' | 'bottom'
): SongNote[] {
  if (sortedAsc.length === 0) return [];
  let working = [...sortedAsc];

  if (anchor === 'top') {
    const top = working[working.length - 1];
    working = working.filter((n) => top.midi - n.midi <= maxSpanSemitones);
    if (working.length > maxNotes) {
      // Preserve top melody note + lowest anchor + inner harmony tone(s)
      if (maxNotes === 1) {
        working = [top];
      } else if (maxNotes === 2) {
        working = [working[0], top];
      } else {
        const picked: SongNote[] = [working[0]];
        const midIdx = Math.floor(working.length / 2);
        if (midIdx > 0 && midIdx < working.length - 1) {
          picked.push(working[midIdx]);
        }
        picked.push(top);
        working = picked.slice(0, maxNotes);
      }
    }
  } else {
    const bottom = working[0];
    working = working.filter((n) => n.midi - bottom.midi <= maxSpanSemitones);
    if (working.length > maxNotes) {
      if (maxNotes === 1) {
        working = [bottom];
      } else if (maxNotes === 2) {
        // Keep bass root + highest reachable tone (usually the 5th)
        working = [bottom, working[working.length - 1]];
      } else {
        working = working.slice(0, maxNotes);
      }
    }
  }

  return working.sort((a, b) => a.midi - b.midi);
}

function isNearStrongBeat(
  timeSec: number,
  sectionStart: number,
  secPerBeat: number,
  beatsPerBar: number
): boolean {
  const beatOffset = (timeSec - sectionStart) / Math.max(0.15, secPerBeat);
  const nearestBeat = Math.round(beatOffset);
  if (Math.abs(beatOffset - nearestBeat) > 0.16) return false;
  const beatInBar = ((nearestBeat % beatsPerBar) + beatsPerBar) % beatsPerBar;
  return beatInBar === 0 || (beatsPerBar >= 4 && beatInBar === 2);
}

function simplifyHandNotes(
  handNotes: SongNote[],
  hand: 'left' | 'right',
  skillLevel: SongDifficulty,
  sectionStart: number,
  sectionEnd: number,
  secPerBeat: number,
  beatsPerBar: number
): SongNote[] {
  if (handNotes.length === 0) return [];
  const clusters = groupByOnset(handNotes);
  const out: SongNote[] = [];

  if (skillLevel === 'intermediate') {
    // Keep 95%+ of the authentic arrangement: only trim tiny grace notes and 4+ note stacks
    const minGraceDur = Math.min(0.09, secPerBeat * 0.16);
    for (let i = 0; i < clusters.length; i++) {
      const cl = clusters[i];
      const next = clusters[i + 1];
      if (
        cl.notes.length === 1 &&
        cl.notes[0].duration < minGraceDur &&
        next &&
        next.startTime - cl.startTime < Math.min(0.14, secPerBeat * 0.24)
      ) {
        continue;
      }
      const trimmed = trimClusterVoicing(
        cl.notes,
        3,
        12,
        hand === 'right' ? 'top' : 'bottom'
      );
      out.push(...trimmed);
    }
  } else if (skillLevel === 'early') {
    // Preserve the full recognizable RH melody/riff (wall-clock capped so slow 60-70 BPM ballads stay authentic)
    // while removing octave doublings, 4+ note stacks, and busy LH inner patterns
    const minStep =
      hand === 'right'
        ? Math.min(0.16, secPerBeat * 0.25)
        : Math.min(0.42, secPerBeat * 0.55);
    let lastKeptTime = -Infinity;

    for (const cl of clusters) {
      const strong = isNearStrongBeat(cl.startTime, sectionStart, secPerBeat, beatsPerBar);
      if (cl.startTime - lastKeptTime < minStep && !strong) continue;

      const deduped = dropOctaveDoublings(cl.notes, hand === 'right');
      const maxVoices = hand === 'right' ? (strong ? 3 : 2) : strong ? 2 : 1;
      const maxSpan = hand === 'right' ? 10 : 8;
      const trimmed = trimClusterVoicing(
        deduped,
        maxVoices,
        maxSpan,
        hand === 'right' ? 'top' : 'bottom'
      );

      for (const n of trimmed) {
        const minHold = hand === 'left' ? Math.min(0.45, secPerBeat * 0.6) : Math.min(0.2, secPerBeat * 0.3);
        out.push({
          ...n,
          duration: Number(
            Math.min(Math.max(n.duration, minHold), Math.max(0.08, sectionEnd - n.startTime + 0.15)).toFixed(4)
          ),
        });
      }
      lastKeptTime = cl.startTime;
    }
  } else {
    // beginner: keep the authentic lead melody/hook in RH (capped to 1-2 reachable notes)
    // paired with clean single bass-root anchors in LH so the song sounds unmistakably like the original
    const minStep =
      hand === 'right'
        ? Math.min(0.28, secPerBeat * 0.48)
        : Math.min(0.75, secPerBeat * 0.95);
    let lastKeptTime = -Infinity;

    for (const cl of clusters) {
      const strong = isNearStrongBeat(cl.startTime, sectionStart, secPerBeat, beatsPerBar);
      if (
        cl.startTime - lastKeptTime < minStep &&
        !(strong && cl.startTime - lastKeptTime >= minStep * 0.65)
      ) {
        continue;
      }

      const deduped = dropOctaveDoublings(cl.notes, hand === 'right');
      const maxVoices = hand === 'right' ? (strong ? 2 : 1) : 1;
      const maxSpan = hand === 'right' ? 8 : 7;
      const trimmed = trimClusterVoicing(
        deduped,
        maxVoices,
        maxSpan,
        hand === 'right' ? 'top' : 'bottom'
      );

      for (const n of trimmed) {
        const minHold = hand === 'left' ? Math.min(0.95, secPerBeat * 1.1) : Math.min(0.26, secPerBeat * 0.45);
        out.push({
          ...n,
          duration: Number(
            Math.min(Math.max(n.duration, minHold), Math.max(0.1, sectionEnd - n.startTime + 0.15)).toFixed(4)
          ),
        });
      }
      lastKeptTime = cl.startTime;
    }
  }

  // Safety guard: never drop a hand completely if the section originally had notes in that hand
  const finalNotes = out.length > 0 ? out : [clusters[0].notes[hand === 'right' ? clusters[0].notes.length - 1 : 0]];

  // Prevent overlapping same-pitch notes after extending beginner/early durations
  finalNotes.sort((a, b) => a.startTime - b.startTime || a.midi - b.midi);
  const lastByMidi = new Map<number, SongNote>();
  for (const n of finalNotes) {
    const prev = lastByMidi.get(n.midi);
    if (prev && prev.startTime + prev.duration > n.startTime - 0.02) {
      prev.duration = Number(Math.max(0.05, n.startTime - prev.startTime - 0.02).toFixed(4));
    }
    lastByMidi.set(n.midi, n);
  }

  // Re-compute ergonomic fingerings cleanly whenever notes were simplified
  const working: Array<{
    midi: number;
    startSec: number;
    durationSec: number;
    velocity: number;
    hand: 'left' | 'right';
    finger?: 1 | 2 | 3 | 4 | 5;
  }> = finalNotes.map((n) => ({
    midi: n.midi,
    startSec: n.startTime,
    durationSec: n.duration,
    velocity: n.velocity,
    hand,
  }));
  assignErgonomicFingerings(working, hand);

  return finalNotes.map((n, idx) => ({
    ...n,
    finger: working[idx]?.finger ?? n.finger,
  }));
}

/**
 * Slices a song to `section` and adapts its falling notes non-destructively for `skillLevel`.
 * Keeps original timestamps aligned to the song's measure grid so beat lines & timestamps stay exact.
 */
export function adaptSongSectionForSkill(
  song: SongData,
  section: SongSection,
  skillLevel: SongDifficulty,
  preferredStyle: 'wait' | 'flow' = 'wait'
): AdaptedSectionExcerpt {
  const secPerBeat = 60 / Math.max(30, song.bpm || 90);
  const beatsPerBar = song.timeSignature?.[0] || 4;
  const preset = getSkillPresetForSection(skillLevel, preferredStyle);

  // Extract notes starting inside [section.startTime, section.endTime)
  const rawSectionNotes = song.notes
    .filter(
      (n) => n.startTime >= section.startTime - 0.025 && n.startTime < section.endTime - 0.02
    )
    .map((n) => ({
      ...n,
      duration: Number(
        Math.max(0.05, Math.min(n.duration, section.endTime - n.startTime + 0.35)).toFixed(4)
      ),
    }));

  // Fallback if section slice was unexpectedly empty (e.g. pickup notes)
  const baseNotes =
    rawSectionNotes.length > 0
      ? rawSectionNotes
      : song.notes.slice(0, Math.min(24, song.notes.length));

  const sectionDur = Math.max(1, section.endTime - section.startTime);
  const naturalDiff = estimateSongDifficulty(baseNotes, sectionDur);

  // Advanced always returns untouched original notes; Intermediate also skips pruning if section is already <= intermediate
  const shouldSimplify =
    skillLevel === 'beginner' ||
    skillLevel === 'early' ||
    (skillLevel === 'intermediate' && naturalDiff === 'advanced');

  let adaptedNotes: SongNote[];
  if (!shouldSimplify) {
    adaptedNotes = baseNotes;
  } else {
    const rhOrig = baseNotes.filter((n) => n.hand === 'right');
    const lhOrig = baseNotes.filter((n) => n.hand === 'left');
    const rhSimple = simplifyHandNotes(
      rhOrig,
      'right',
      skillLevel,
      section.startTime,
      section.endTime,
      secPerBeat,
      beatsPerBar
    );
    const lhSimple = simplifyHandNotes(
      lhOrig,
      'left',
      skillLevel,
      section.startTime,
      section.endTime,
      secPerBeat,
      beatsPerBar
    );
    adaptedNotes = [...rhSimple, ...lhSimple].sort(
      (a, b) => a.startTime - b.startTime || a.midi - b.midi
    );
  }

  const excerptSong: SongData = {
    ...song,
    notes: adaptedNotes,
  };

  return {
    excerptSong,
    originalNoteCount: baseNotes.length,
    adaptedNoteCount: adaptedNotes.length,
    wasSimplified: shouldSimplify && adaptedNotes.length < baseNotes.length,
    preset,
  };
}
