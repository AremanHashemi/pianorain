import { CHORD_DEFINITIONS, type ChordQuality } from './chords';
import type { SongData, SongSection, SongSectionKind } from './midiParser';
import { midiToPitchClass, pitchClassToName } from './notes';

export interface BarChordInfo {
  bar: number;       // 1-indexed bar number
  subIndex: number;  // 0 for first half / full bar, 1 for second half
  startTime: number;
  endTime: number;
  rootPc: number;    // 0..11
  bassPc: number;    // 0..11
  quality: ChordQuality;
  symbol: string;
  confidence: number;
}

export interface SongHarmonicProfile {
  barDurationSec: number;
  totalBars: number;
  chords: BarChordInfo[];
  sections: SongSection[];
}

interface CuratedSectionSpec {
  kind: SongSectionKind;
  label: string;
  startBar: number;
  endBar: number;
}

// Flat keys use flat chord names for readable display
const FLAT_KEY_ROOTS = new Set([1, 3, 5, 8, 10]); // Db, Eb, F, Ab, Bb

const CHORD_MATCH_TEMPLATES: Array<{
  quality: ChordQuality;
  intervals: number[];
  priority: number;
}> = [
  { quality: 'maj', intervals: [0, 4, 7], priority: 10 },
  { quality: 'min', intervals: [0, 3, 7], priority: 10 },
  { quality: '7', intervals: [0, 4, 7, 10], priority: 9.5 },
  { quality: 'maj7', intervals: [0, 4, 7, 11], priority: 9.2 },
  { quality: 'min7', intervals: [0, 3, 7, 10], priority: 9.2 },
  { quality: 'dim', intervals: [0, 3, 6], priority: 8 },
  { quality: 'sus4', intervals: [0, 5, 7], priority: 7.4 },
  { quality: 'sus2', intervals: [0, 2, 7], priority: 7.4 },
  { quality: 'aug', intervals: [0, 4, 8], priority: 7 },
  { quality: 'dim7', intervals: [0, 3, 6, 9], priority: 7.8 },
  { quality: 'add9', intervals: [0, 2, 4, 7], priority: 8.2 },
];

/**
 * Verified bar layouts for hand-arranged built-in songs (`(Improvised)` arrangements).
 * MuseScore imported songs use automatic measure/phrase segmentation so bar numbers
 * never drift when scores are replaced or added.
 */
const CURATED_IMPROVISED_SECTIONS: Record<string, CuratedSectionSpec[]> = {
  'rodrigo-drivers-license': [
    { kind: 'verse', label: 'Verse 1', startBar: 1, endBar: 8 },
    { kind: 'chorus', label: 'Chorus 1', startBar: 9, endBar: 15 },
    { kind: 'verse', label: 'Verse 2', startBar: 16, endBar: 23 },
    { kind: 'chorus', label: 'Chorus 2', startBar: 24, endBar: 30 },
    { kind: 'bridge', label: 'Bridge', startBar: 31, endBar: 38 },
  ],
  'rodrigo-deja-vu': [
    { kind: 'intro', label: 'Intro & Verse Groove', startBar: 1, endBar: 8 },
    { kind: 'chorus', label: 'Chorus 1', startBar: 9, endBar: 16 },
    { kind: 'verse', label: 'Verse 2', startBar: 17, endBar: 24 },
    { kind: 'bridge', label: 'Bridge', startBar: 25, endBar: 30 },
  ],
  'rodrigo-traitor': [
    { kind: 'verse', label: 'Verse 1', startBar: 1, endBar: 8 },
    { kind: 'chorus', label: 'Chorus 1 (G7 Lift)', startBar: 9, endBar: 16 },
    { kind: 'verse', label: 'Verse 2', startBar: 17, endBar: 24 },
    { kind: 'bridge', label: 'Bridge', startBar: 25, endBar: 30 },
  ],
  'classic-let-it-be': [
    { kind: 'intro', label: 'Intro', startBar: 1, endBar: 4 },
    { kind: 'verse', label: 'Verse 1', startBar: 5, endBar: 12 },
    { kind: 'chorus', label: 'Chorus 1', startBar: 13, endBar: 16 },
    { kind: 'verse', label: 'Verse 2', startBar: 17, endBar: 24 },
    { kind: 'chorus', label: 'Chorus 2', startBar: 25, endBar: 28 },
    { kind: 'interlude', label: 'Gospel Interlude', startBar: 29, endBar: 32 },
  ],
  'classic-imagine': [
    { kind: 'intro', label: 'Intro', startBar: 1, endBar: 4 },
    { kind: 'verse', label: 'Verse 1', startBar: 5, endBar: 12 },
    { kind: 'chorus', label: 'Chorus', startBar: 27, endBar: 34 },
  ],
  'classic-bohemian-rhapsody': [
    { kind: 'intro', label: 'Intro & Ballad Opening', startBar: 1, endBar: 10 },
    { kind: 'chorus', label: 'Mama Chorus', startBar: 11, endBar: 16 },
    { kind: 'verse', label: 'Verse 2', startBar: 17, endBar: 24 },
    { kind: 'chorus', label: 'Dramatic Chorus 2', startBar: 25, endBar: 34 },
  ],
  'classic-tiny-dancer': [
    { kind: 'intro', label: 'Intro (C – F/C)', startBar: 1, endBar: 4 },
    { kind: 'verse', label: 'Verse 1', startBar: 5, endBar: 12 },
    { kind: 'pre-chorus', label: 'Pre-Chorus', startBar: 17, endBar: 24 },
    { kind: 'chorus', label: 'Chorus', startBar: 25, endBar: 32 },
  ],
  'classic-rocket-man': [
    { kind: 'intro', label: 'Intro', startBar: 1, endBar: 4 },
    { kind: 'verse', label: 'Verse 1 (Dorian Groove)', startBar: 5, endBar: 12 },
    { kind: 'chorus', label: 'Chorus 1', startBar: 13, endBar: 20 },
    { kind: 'verse', label: 'Verse 2', startBar: 21, endBar: 28 },
  ],
  'classic-hallelujah': [
    { kind: 'intro', label: 'Intro', startBar: 1, endBar: 4 },
    { kind: 'verse', label: 'Verse 1', startBar: 5, endBar: 12 },
    { kind: 'chorus', label: 'Hallelujah Chorus', startBar: 21, endBar: 30 },
  ],
  'pop-all-of-me': [
    { kind: 'intro', label: 'Intro', startBar: 1, endBar: 4 },
    { kind: 'verse', label: 'Verse 1', startBar: 5, endBar: 12 },
    { kind: 'pre-chorus', label: 'Pre-Chorus', startBar: 13, endBar: 18 },
    { kind: 'chorus', label: 'Chorus 1', startBar: 19, endBar: 26 },
    { kind: 'bridge', label: 'Bridge', startBar: 27, endBar: 32 },
  ],
  'pop-thousand-miles': [
    { kind: 'intro', label: 'Iconic Piano Intro', startBar: 1, endBar: 8 },
    { kind: 'verse', label: 'Verse 1', startBar: 9, endBar: 16 },
    { kind: 'pre-chorus', label: 'Pre-Chorus', startBar: 17, endBar: 20 },
    { kind: 'chorus', label: 'Chorus 1', startBar: 21, endBar: 28 },
  ],
  'canon-in-c': [
    { kind: 'intro', label: 'Theme Opening', startBar: 1, endBar: 8 },
    { kind: 'theme', label: 'Variation I', startBar: 9, endBar: 16 },
    { kind: 'chorus', label: 'Flowing Variation II', startBar: 17, endBar: 24 },
  ],
  'jingle-bells': [
    { kind: 'verse', label: 'Verse', startBar: 1, endBar: 8 },
    { kind: 'chorus', label: 'Chorus', startBar: 9, endBar: 16 },
  ],
};

export function getBarDurationSec(song: SongData): number {
  const secPerBeat = 60 / Math.max(30, song.bpm || 90);
  const num = song.timeSignature?.[0] || 4;
  const den = song.timeSignature?.[1] || 4;
  // 6/8 songs in PianoRain encode quarter-note beats where 1 bar = 3 quarter-beats (6 eighth-notes)
  const quarterBeatsPerBar = den === 8 ? num / 2 : num * (4 / den);
  return Math.max(0.5, quarterBeatsPerBar * secPerBeat);
}

/**
 * Infers a pitch-class-weighted chord from all notes sounding during a time window.
 * Works cleanly on both block-chord accompaniments and arpeggiated piano scores.
 */
function inferWeightedChord(
  notesInWindow: Array<{ midi: number; overlap: number; hand: 'left' | 'right'; velocity: number }>,
  preferFlats: boolean
): { rootPc: number; bassPc: number; quality: ChordQuality; symbol: string; confidence: number } | null {
  if (notesInWindow.length < 2) return null;

  const pcWeight = new Float64Array(12);
  let lowestMidi = 128;
  let lowestLhMidi = 128;
  let totalWeight = 0;

  for (const n of notesInWindow) {
    const pc = midiToPitchClass(n.midi);
    const durWeight = Math.max(0.08, Math.min(2.5, n.overlap));
    const handWeight = n.hand === 'left' ? 1.35 : 1.0;
    const w = durWeight * handWeight * Math.max(0.35, n.velocity);
    pcWeight[pc] += w;
    totalWeight += w;
    if (n.midi < lowestMidi) lowestMidi = n.midi;
    if (n.hand === 'left' && n.midi < lowestLhMidi) lowestLhMidi = n.midi;
  }

  if (totalWeight <= 0) return null;

  const activePcs: number[] = [];
  for (let pc = 0; pc < 12; pc++) {
    if (pcWeight[pc] >= totalWeight * 0.06) {
      activePcs.push(pc);
    }
  }
  if (activePcs.length < 2) return null;

  const bassMidi = lowestLhMidi < 128 ? lowestLhMidi : lowestMidi;
  const bassPc = midiToPitchClass(bassMidi);

  let best: { score: number; rootPc: number; quality: ChordQuality } | null = null;

  for (let rootPc = 0; rootPc < 12; rootPc++) {
    if (pcWeight[rootPc] < totalWeight * 0.05) continue;

    for (const tpl of CHORD_MATCH_TEMPLATES) {
      const expected = tpl.intervals.map((iv) => (rootPc + iv) % 12);
      const expectedSet = new Set(expected);

      let matchedWeight = 0;
      let matchedCount = 0;
      for (const epc of expected) {
        if (pcWeight[epc] >= totalWeight * 0.05) {
          matchedWeight += pcWeight[epc];
          matchedCount += 1;
        }
      }

      // Require root + third/defining tone (at least 2 for triads, 3 for 7ths)
      const minRequired = tpl.intervals.length === 3 ? 2 : 3;
      if (matchedCount < minRequired) continue;
      // For triads with only 2 tones matched, must include root and 3rd (or 4th/2nd for sus)
      if (tpl.intervals.length === 3 && matchedCount === 2) {
        const definingPc = (rootPc + tpl.intervals[1]) % 12;
        if (pcWeight[definingPc] < totalWeight * 0.06) continue;
      }

      const missingCount = tpl.intervals.length - matchedCount;
      const coverage = matchedWeight / totalWeight;
      let nonChordWeight = 0;
      for (let pc = 0; pc < 12; pc++) {
        if (!expectedSet.has(pc)) nonChordWeight += pcWeight[pc];
      }
      const nonChordRatio = nonChordWeight / totalWeight;

      let score =
        coverage * 58 -
        nonChordRatio * 28 -
        missingCount * 11 +
        tpl.priority * 0.9;

      if (rootPc === bassPc) score += 11;
      if (missingCount === 0) score += 8;

      if (!best || score > best.score) {
        best = { score, rootPc, quality: tpl.quality };
      }
    }
  }

  if (!best || best.score < 32) return null;

  const def = CHORD_DEFINITIONS[best.quality];
  const useFlats = preferFlats || FLAT_KEY_ROOTS.has(best.rootPc);
  const rootName = pitchClassToName(best.rootPc, useFlats);
  const bassName = pitchClassToName(bassPc, useFlats);
  const symbol =
    best.rootPc !== bassPc && lowestLhMidi < 128
      ? `${rootName}${def.symbol}/${bassName}`
      : `${rootName}${def.symbol}`;

  return {
    rootPc: best.rootPc,
    bassPc,
    quality: best.quality,
    symbol,
    confidence: Math.max(0, Math.min(1, best.score / 80)),
  };
}

function collectWindowNotes(
  song: SongData,
  startTime: number,
  endTime: number
): Array<{ midi: number; overlap: number; hand: 'left' | 'right'; velocity: number }> {
  const out: Array<{ midi: number; overlap: number; hand: 'left' | 'right'; velocity: number }> = [];
  for (const n of song.notes) {
    if (n.startTime >= endTime - 0.015) break;
    const nEnd = n.startTime + n.duration;
    if (nEnd <= startTime + 0.015) continue;
    const overlap = Math.min(endTime, nEnd) - Math.max(startTime, n.startTime);
    if (overlap > 0.015) {
      out.push({ midi: n.midi, overlap, hand: n.hand, velocity: n.velocity });
    }
  }
  return out;
}

/**
 * Extracts normalized bar/half-bar chords from a SongData.
 * Splits a 4/4 measure into two half-bar chords whenever distinct strong chords occur in each half.
 */
export function extractBarChords(song: SongData): BarChordInfo[] {
  if (song.notes.length === 0 || song.duration <= 0) return [];

  const barSec = getBarDurationSec(song);
  const totalBars = Math.max(1, Math.ceil(song.duration / barSec));
  const beatsPerBar = song.timeSignature?.[0] || 4;
  const allowHalfBarSplit = beatsPerBar >= 4 && song.timeSignature?.[1] !== 8;

  // Estimate global flat preference from bass pitch classes
  let flatCount = 0;
  let sharpCount = 0;
  for (const n of song.notes) {
    if (n.hand !== 'left') continue;
    const pc = midiToPitchClass(n.midi);
    if (pc === 10 || pc === 3 || pc === 8 || pc === 5) flatCount++;
    if (pc === 6 || pc === 1 || pc === 4 || pc === 9 || pc === 11) sharpCount++;
  }
  const preferFlats = flatCount > sharpCount;

  const chords: BarChordInfo[] = [];

  for (let b = 0; b < totalBars; b++) {
    const startTime = b * barSec;
    const endTime = Math.min(song.duration, (b + 1) * barSec);
    if (endTime - startTime < barSec * 0.25) break;

    if (allowHalfBarSplit && endTime - startTime >= barSec * 0.75) {
      const midTime = startTime + barSec * 0.5;
      const firstHalf = collectWindowNotes(song, startTime, midTime);
      const secondHalf = collectWindowNotes(song, midTime, endTime);
      const c1 = inferWeightedChord(firstHalf, preferFlats);
      const c2 = inferWeightedChord(secondHalf, preferFlats);

      if (
        c1 &&
        c2 &&
        (c1.rootPc !== c2.rootPc || c1.quality !== c2.quality) &&
        c1.confidence >= 0.48 &&
        c2.confidence >= 0.48
      ) {
        chords.push({
          bar: b + 1,
          subIndex: 0,
          startTime: Number(startTime.toFixed(3)),
          endTime: Number(midTime.toFixed(3)),
          ...c1,
        });
        chords.push({
          bar: b + 1,
          subIndex: 1,
          startTime: Number(midTime.toFixed(3)),
          endTime: Number(endTime.toFixed(3)),
          ...c2,
        });
        continue;
      }
    }

    const fullBar = collectWindowNotes(song, startTime, endTime);
    const full = inferWeightedChord(fullBar, preferFlats);
    if (full) {
      chords.push({
        bar: b + 1,
        subIndex: 0,
        startTime: Number(startTime.toFixed(3)),
        endTime: Number(endTime.toFixed(3)),
        ...full,
      });
    }
  }

  return chords;
}

/**
 * Automatically segments a SongData into musical 4-8 bar sections (Intro, Verse, Chorus, Bridge, Outro)
 * based on phrase density, register energy, and harmonic contrast.
 */
export function detectSongSections(song: SongData, precomputedChords?: BarChordInfo[]): SongSection[] {
  const barSec = getBarDurationSec(song);
  const totalBars = Math.max(1, Math.ceil(song.duration / barSec));

  // If song carries explicit sections, validate and return them
  if (song.sections && song.sections.length > 0) {
    return song.sections;
  }

  // Use verified curated sections for hand-arranged `(Improvised)` songs when bar span matches
  if (song.title.endsWith('(Improvised)') && CURATED_IMPROVISED_SECTIONS[song.id]) {
    const curated = CURATED_IMPROVISED_SECTIONS[song.id];
    const valid = curated
      .filter((s) => (s.startBar - 1) * barSec < song.duration - 1.5)
      .map((s, idx) => {
        const startTime = Number(((s.startBar - 1) * barSec).toFixed(3));
        const endTime = Number(Math.min(song.duration, s.endBar * barSec).toFixed(3));
        return {
          id: `${song.id}-sec-${idx}`,
          kind: s.kind,
          label: s.label,
          startBar: s.startBar,
          endBar: Math.min(totalBars, s.endBar),
          startTime,
          endTime,
        };
      })
      .filter((s) => s.endTime - s.startTime >= 3);
    if (valid.length > 0) return valid;
  }

  // Short pieces (<= 10 bars): single Intro / Main Theme section
  if (totalBars <= 10) {
    return [
      {
        id: `${song.id}-sec-0`,
        kind: 'intro',
        label: 'Main Theme',
        startBar: 1,
        endBar: totalBars,
        startTime: 0,
        endTime: Number(song.duration.toFixed(3)),
      },
    ];
  }

  const barChords = precomputedChords ?? extractBarChords(song);

  // Choose natural phrase length targeting ~14-24s per section:
  // slow ballads (<=78 BPM): 4 bars; standard (79-134 BPM): 8 bars; double-time (>=135 BPM): 12 or 16 bars
  const phraseBars =
    song.bpm <= 78 || totalBars < 24
      ? 4
      : song.bpm >= 135 && totalBars >= 48
        ? song.timeSignature?.[0] === 3
          ? 16
          : 12
        : 8;
  const phrases: Array<{
    startBar: number;
    endBar: number;
    startTime: number;
    endTime: number;
    noteCount: number;
    density: number;
    avgRhMidi: number;
    avgVel: number;
    chordSig: string;
    energy: number;
  }> = [];

  for (let startBar = 1; startBar <= totalBars; startBar += phraseBars) {
    const remaining = totalBars - startBar + 1;
    // Merge short trailing 1-2 bar tail into previous phrase
    if (remaining < 3 && phrases.length > 0) {
      const prev = phrases[phrases.length - 1];
      prev.endBar = totalBars;
      prev.endTime = Number(song.duration.toFixed(3));
      break;
    }

    const endBar = Math.min(totalBars, startBar + phraseBars - 1);
    const startTime = Number(((startBar - 1) * barSec).toFixed(3));
    const endTime = Number(Math.min(song.duration, endBar * barSec).toFixed(3));
    const dur = Math.max(0.5, endTime - startTime);

    let noteCount = 0;
    let rhMidiSum = 0;
    let rhCount = 0;
    let velSum = 0;

    for (const n of song.notes) {
      if (n.startTime >= endTime) break;
      if (n.startTime >= startTime) {
        noteCount++;
        velSum += n.velocity;
        if (n.hand === 'right') {
          rhMidiSum += n.midi;
          rhCount++;
        }
      }
    }

    const density = noteCount / dur;
    const avgRhMidi = rhCount > 0 ? rhMidiSum / rhCount : 64;
    const avgVel = noteCount > 0 ? velSum / noteCount : 0.7;
    const chordsInPhrase = barChords.filter((c) => c.bar >= startBar && c.bar <= endBar);
    const chordSig = chordsInPhrase.map((c) => `${c.rootPc}:${c.quality}`).join('-');

    // Chorus regions typically combine higher note density, elevated RH melody register, and stronger dynamics
    const energy = density * 1.1 + (avgRhMidi - 60) * 0.14 + avgVel * 4.5;

    phrases.push({
      startBar,
      endBar,
      startTime,
      endTime,
      noteCount,
      density,
      avgRhMidi,
      avgVel,
      chordSig,
      energy,
    });
  }

  // Filter out completely empty or sparse countdown phrases (< 16 notes when richer phrases exist)
  const nonEmpty = phrases.filter((p) => p.noteCount >= 12);
  if (nonEmpty.length === 0) {
    const anyNotes = phrases.filter((p) => p.noteCount >= 4);
    if (anyNotes.length > 0) {
      nonEmpty.push(...anyNotes);
    }
  }
  if (nonEmpty.length === 0) {
    return [
      {
        id: `${song.id}-sec-0`,
        kind: 'intro',
        label: 'Opening',
        startBar: 1,
        endBar: Math.min(totalBars, 8),
        startTime: 0,
        endTime: Number(Math.min(song.duration, 8 * barSec).toFixed(3)),
      },
    ];
  }

  // Pick the highest-energy interior phrase as Chorus 1 (between index 1 and 75% of song)
  let chorusIdx = -1;
  let bestChorusEnergy = -Infinity;
  const maxChorusIdx = Math.max(1, Math.floor(nonEmpty.length * 0.78));
  for (let i = 1; i < Math.min(nonEmpty.length, maxChorusIdx + 1); i++) {
    if (nonEmpty[i].energy > bestChorusEnergy) {
      bestChorusEnergy = nonEmpty[i].energy;
      chorusIdx = i;
    }
  }

  const sections: SongSection[] = [];
  let verseCount = 0;
  let chorusCount = 0;

  for (let i = 0; i < nonEmpty.length; i++) {
    const p = nonEmpty[i];
    let kind: SongSectionKind;
    let label: string;

    if (i === 0) {
      kind = 'intro';
      label = 'Intro';
    } else if (i === nonEmpty.length - 1 && nonEmpty.length >= 4) {
      kind = 'outro';
      label = 'Outro';
    } else if (
      i === chorusIdx ||
      (chorusIdx >= 0 &&
        p.chordSig.length > 0 &&
        p.chordSig === nonEmpty[chorusIdx].chordSig &&
        i > chorusIdx)
    ) {
      chorusCount++;
      kind = 'chorus';
      label = chorusCount === 1 ? 'Chorus 1' : `Chorus ${chorusCount}`;
    } else if (
      nonEmpty.length >= 5 &&
      i >= Math.floor(nonEmpty.length * 0.58) &&
      i < nonEmpty.length - 1 &&
      p.chordSig !== nonEmpty[0].chordSig &&
      (chorusIdx < 0 || p.chordSig !== nonEmpty[chorusIdx].chordSig)
    ) {
      kind = 'bridge';
      label = 'Bridge';
    } else {
      verseCount++;
      kind = 'verse';
      label = verseCount === 1 ? 'Verse 1' : `Verse ${verseCount}`;
    }

    sections.push({
      id: `${song.id}-sec-${i}`,
      kind,
      label,
      startBar: p.startBar,
      endBar: p.endBar,
      startTime: p.startTime,
      endTime: p.endTime,
    });
  }

  return sections;
}

const harmonicProfileCache = new WeakMap<SongData, SongHarmonicProfile>();

export function getSongHarmonicProfile(song: SongData): SongHarmonicProfile {
  const cached = harmonicProfileCache.get(song);
  if (cached) return cached;

  const barDurationSec = getBarDurationSec(song);
  const totalBars = Math.max(1, Math.ceil(song.duration / barDurationSec));
  const chords = extractBarChords(song);
  const sections = detectSongSections(song, chords);

  const profile: SongHarmonicProfile = {
    barDurationSec,
    totalBars,
    chords,
    sections,
  };
  harmonicProfileCache.set(song, profile);
  return profile;
}

export function getSongSections(song: SongData): SongSection[] {
  return getSongHarmonicProfile(song).sections;
}
