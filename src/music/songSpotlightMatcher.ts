import { CHORD_DEFINITIONS, CHORD_PROGRESSIONS, type ChordQuality } from './chords';
import type { SongData, SongDifficulty, SongSection, SongSectionKind } from './midiParser';
import { pitchClassToName } from './notes';
import {
  getSongHarmonicProfile,
  type BarChordInfo,
} from './songSections';

export interface TargetChordSpec {
  rootPc: number; // 0..11
  quality: ChordQuality;
}

export interface SongSpotlightSpec {
  /** Human-readable lesson harmony label shown in the spotlight card */
  conceptLabel: string;
  /** References an entry in CHORD_PROGRESSIONS (e.g. 'pop-4', 'rodrigo-vampire') */
  progressionId?: string;
  /** Primary tonic pitch class (0..11) for the progression or key */
  rootPc?: number;
  /** Optional explicit chord targets (used for modal/groove lessons like C-Cmaj7-F or Eb-Bbm-Fm) */
  targetChords?: TargetChordSpec[];
  /** Allow matching the same Roman-numeral progression in other keys (default: true) */
  allowTransposedMatch?: boolean;
  /** Preferred section types in priority order (default: ['chorus', 'intro', 'verse', 'bridge']) */
  preferredSectionKinds?: SongSectionKind[];
  /** Soft ranking preference for the day's iconic signature song when matched */
  preferredSongId?: string;
  /** Target practice style for Intermediate/Advanced players */
  practiceStyle?: 'wait' | 'flow';
}

export interface MatchedSongSection {
  song: SongData;
  section: SongSection;
  matchReason: string;
  matchedChords: string[];
  isExactKeyMatch: boolean;
  isExactScore: boolean;
  score: number;
}

const FLAT_KEY_PCS = new Set([1, 3, 5, 8, 10]);

const DIFFICULTY_RANK: Record<SongDifficulty, number> = {
  beginner: 0,
  early: 1,
  intermediate: 2,
  advanced: 3,
};

const POPULAR_GENRES = new Set(['pop', 'classic-rock', 'cinematic', 'video-game', 'custom']);

function formatTargetChord(rootPc: number, quality: ChordQuality, preferFlats: boolean): string {
  const pc = ((rootPc % 12) + 12) % 12;
  const def = CHORD_DEFINITIONS[quality];
  return `${pitchClassToName(pc, preferFlats || FLAT_KEY_PCS.has(pc))}${def.symbol}`;
}

/**
 * Returns similarity 0..1 between a detected chord quality and a lesson's target chord quality.
 * Real piano scores frequently color triads with 7ths, add9, or sus tones.
 */
function qualityCompatibility(detected: ChordQuality, target: ChordQuality): number {
  if (detected === target) return 1.0;
  if (target === 'maj' && (detected === 'maj7' || detected === 'add9' || detected === 'sus2' || detected === 'sus4')) {
    return 0.82;
  }
  if (target === 'min' && detected === 'min7') return 0.88;
  if (target === 'min7' && detected === 'min') return 0.78;
  if (target === 'maj7' && (detected === 'maj' || detected === 'add9')) return 0.78;
  if (target === '7' && detected === 'maj') return 0.65;
  if (target === 'maj' && detected === '7') return 0.65;
  if ((target === 'sus2' || target === 'sus4') && detected === 'maj') return 0.7;
  return 0;
}

/** Collapse consecutive identical root+quality chords into a clean harmonic flow list. */
function dedupBarChords(chords: BarChordInfo[]): BarChordInfo[] {
  const out: BarChordInfo[] = [];
  for (const c of chords) {
    const prev = out[out.length - 1];
    if (prev && prev.rootPc === c.rootPc && prev.quality === c.quality) {
      continue;
    }
    out.push(c);
  }
  return out;
}

/**
 * Measures ordered subsequence coverage of `targets` inside `sequence` (allowing passing chords between).
 * Returns average match quality [0..1] across target chords and the matched display symbols.
 */
function scoreOrderedSubsequence(
  sequence: BarChordInfo[],
  targets: TargetChordSpec[]
): { ratio: number; matchedSymbols: string[]; contiguousBonus: number } {
  if (targets.length === 0 || sequence.length === 0) {
    return { ratio: 0, matchedSymbols: [], contiguousBonus: 0 };
  }

  let bestRatio = 0;
  let bestSymbols: string[] = [];
  let bestContiguous = 0;

  // Try starting alignment from every chord index in the section (handles mid-phrase cycles)
  for (let start = 0; start < sequence.length; start++) {
    let seqIdx = start;
    let totalSim = 0;
    let contiguousHits = 0;
    let lastMatchIdx = -1;
    const symbols: string[] = [];

    for (const target of targets) {
      const targetPc = ((target.rootPc % 12) + 12) % 12;
      let foundIdx = -1;
      let foundSim = 0;
      const searchEnd = Math.min(sequence.length, seqIdx + 3);
      for (let k = seqIdx; k < searchEnd; k++) {
        if (sequence[k].rootPc === targetPc) {
          const sim = qualityCompatibility(sequence[k].quality, target.quality);
          if (sim > foundSim) {
            foundSim = sim;
            foundIdx = k;
          }
        }
      }
      if (foundIdx >= 0 && foundSim > 0) {
        totalSim += foundSim;
        symbols.push(sequence[foundIdx].symbol);
        if (lastMatchIdx >= 0 && foundIdx === lastMatchIdx + 1) {
          contiguousHits++;
        }
        lastMatchIdx = foundIdx;
        seqIdx = foundIdx + 1;
      }
    }

    const ratio = totalSim / targets.length;
    const contiguousBonus = targets.length > 1 ? contiguousHits / (targets.length - 1) : 0;
    if (ratio + contiguousBonus * 0.1 > bestRatio + bestContiguous * 0.1) {
      bestRatio = ratio;
      bestSymbols = symbols;
      bestContiguous = contiguousBonus;
    }
  }

  return { ratio: bestRatio, matchedSymbols: bestSymbols, contiguousBonus: bestContiguous };
}

/**
 * Measures unordered set overlap between a section's chords and target chords.
 */
function scoreChordSetOverlap(
  sequence: BarChordInfo[],
  targets: TargetChordSpec[]
): { ratio: number; matchedSymbols: string[] } {
  if (targets.length === 0 || sequence.length === 0) {
    return { ratio: 0, matchedSymbols: [] };
  }

  // Deduplicate unique target chords
  const uniqueTargets: TargetChordSpec[] = [];
  const seen = new Set<string>();
  for (const t of targets) {
    const key = `${((t.rootPc % 12) + 12) % 12}:${t.quality}`;
    if (!seen.has(key)) {
      seen.add(key);
      uniqueTargets.push(t);
    }
  }

  let totalSim = 0;
  const matchedSymbols: string[] = [];

  for (const target of uniqueTargets) {
    const targetPc = ((target.rootPc % 12) + 12) % 12;
    let bestSim = 0;
    let bestSym = '';
    for (const c of sequence) {
      if (c.rootPc === targetPc) {
        const sim = qualityCompatibility(c.quality, target.quality);
        if (sim > bestSim) {
          bestSim = sim;
          bestSym = c.symbol;
        }
      }
    }
    if (bestSim > 0) {
      totalSim += bestSim;
      matchedSymbols.push(bestSym);
    }
  }

  return { ratio: totalSim / uniqueTargets.length, matchedSymbols };
}

function buildTargetChordsFromSpec(spec: SongSpotlightSpec): TargetChordSpec[] {
  if (spec.targetChords && spec.targetChords.length > 0) {
    return spec.targetChords;
  }
  if (spec.progressionId) {
    const prog = CHORD_PROGRESSIONS.find((p) => p.id === spec.progressionId);
    if (prog) {
      const root = ((spec.rootPc ?? 0) % 12 + 12) % 12;
      return prog.steps.map((s) => ({
        rootPc: (root + s.rootOffset) % 12,
        quality: s.quality,
      }));
    }
  }
  if (spec.rootPc !== undefined) {
    const root = ((spec.rootPc % 12) + 12) % 12;
    // Default diatonic I - IV - V - vi family in major
    return [
      { rootPc: root, quality: 'maj' },
      { rootPc: (root + 5) % 12, quality: 'maj' },
      { rootPc: (root + 7) % 12, quality: 'maj' },
    ];
  }
  return [];
}

function getSectionKindBonus(kind: SongSectionKind, preferredKinds: SongSectionKind[]): number {
  const idx = preferredKinds.indexOf(kind);
  if (idx === 0) return 15;
  if (idx === 1) return 12;
  if (idx === 2) return 7;
  if (idx >= 3) return 4;
  if (kind === 'chorus') return 13;
  if (kind === 'intro') return 11;
  if (kind === 'verse') return 6;
  if (kind === 'bridge') return 4;
  return 1;
}

/**
 * Finds and ranks popular song sections (Chorus, Intro, Verse, Bridge) across `songs`
 * whose actual chord progression matches the lesson's taught chord or progression.
 */
export function findSongSectionMatches(
  songs: SongData[],
  spec: SongSpotlightSpec,
  skillLevel: SongDifficulty,
  maxResults = 5
): MatchedSongSection[] {
  if (songs.length === 0) return [];

  const preferredKinds: SongSectionKind[] = spec.preferredSectionKinds ?? [
    'chorus',
    'intro',
    'verse',
    'bridge',
  ];
  const allowTransposed = spec.allowTransposedMatch !== false;
  const progDef = spec.progressionId
    ? CHORD_PROGRESSIONS.find((p) => p.id === spec.progressionId)
    : undefined;
  const exactTargets = buildTargetChordsFromSpec(spec);
  const preferFlats = spec.rootPc !== undefined && FLAT_KEY_PCS.has(((spec.rootPc % 12) + 12) % 12);

  // Filter to popular repertoire (plus preferredSongId if specified)
  const candidateSongs = songs.filter(
    (s) =>
      s.id === spec.preferredSongId ||
      (s.genre ? POPULAR_GENRES.has(s.genre) : false)
  );
  const pool = candidateSongs.length > 0 ? candidateSongs : songs;

  const bestPerSong: MatchedSongSection[] = [];

  for (const song of pool) {
    const profile = getSongHarmonicProfile(song);
    if (profile.sections.length === 0) continue;

    const isExactScore = !song.title.endsWith('(Improvised)');
    const isPreferredSong = song.id === spec.preferredSongId;
    const diffGap = Math.abs(DIFFICULTY_RANK[song.difficulty] - DIFFICULTY_RANK[skillLevel]);
    const skillBonus =
      DIFFICULTY_RANK[song.difficulty] <= DIFFICULTY_RANK[skillLevel]
        ? 8 - diffGap * 1.5
        : Math.max(0, 6 - diffGap * 2.5);

    let bestForThisSong: MatchedSongSection | null = null;

    for (const section of profile.sections) {
      // Skip very short (< 4s) or outro-only sections unless nothing else exists
      if (section.endTime - section.startTime < 4 && profile.sections.length > 1) continue;
      if (section.kind === 'outro' && profile.sections.length > 2) continue;

      const secChords = profile.chords.filter(
        (c) => c.bar >= section.startBar && c.bar <= section.endBar
      );
      const flow = dedupBarChords(secChords);

      let harmonicScore = 0;
      let isExactKeyMatch = false;
      let matchReason = '';
      let matchedChords: string[] = [];

      // 1. Exact key ordered subsequence check
      if (exactTargets.length > 0 && flow.length > 0) {
        const exactSeq = scoreOrderedSubsequence(flow, exactTargets);
        const exactSet = scoreChordSetOverlap(flow, exactTargets);
        const combinedExact = Math.max(
          exactSeq.ratio * 60 + exactSeq.contiguousBonus * 10,
          exactSet.ratio * 46
        );

        if (combinedExact >= 28) {
          harmonicScore = combinedExact;
          isExactKeyMatch = true;
          matchedChords =
            exactSeq.matchedSymbols.length >= exactSet.matchedSymbols.length
              ? exactSeq.matchedSymbols
              : exactSet.matchedSymbols;
          const uniqueDisplay = Array.from(new Set(matchedChords)).slice(0, 5);
          matchReason =
            exactSeq.ratio >= 0.72
              ? `Uses ${spec.conceptLabel} (${uniqueDisplay.join(' → ')})`
              : `Features ${uniqueDisplay.join(' · ')} from this lesson`;
        }
      }

      // 2. Transposed Roman-numeral progression check (all 12 keys)
      if (allowTransposed && progDef && flow.length >= 2) {
        let bestTransRatio = 0;
        let bestTransRoot = 0;
        let bestTransSymbols: string[] = [];
        let bestTransContig = 0;

        for (let tonic = 0; tonic < 12; tonic++) {
          if (spec.rootPc !== undefined && tonic === ((spec.rootPc % 12) + 12) % 12) continue;
          const transTargets: TargetChordSpec[] = progDef.steps.map((st) => ({
            rootPc: (tonic + st.rootOffset) % 12,
            quality: st.quality,
          }));
          const res = scoreOrderedSubsequence(flow, transTargets);
          if (res.ratio + res.contiguousBonus * 0.1 > bestTransRatio + bestTransContig * 0.1) {
            bestTransRatio = res.ratio;
            bestTransRoot = tonic;
            bestTransSymbols = res.matchedSymbols;
            bestTransContig = res.contiguousBonus;
          }
        }

        const transScore = bestTransRatio * 46 + bestTransContig * 8;
        if (bestTransRatio >= 0.68 && transScore > harmonicScore) {
          harmonicScore = transScore;
          isExactKeyMatch = false;
          matchedChords = bestTransSymbols;
          const keyName = pitchClassToName(bestTransRoot, FLAT_KEY_PCS.has(bestTransRoot));
          const uniqueDisplay = Array.from(new Set(bestTransSymbols)).slice(0, 5);
          matchReason = `Same ${progDef.steps.map((s) => s.roman).join(' – ')} pattern in ${keyName} (${uniqueDisplay.join(' → ')})`;
        }
      }

      // Require a genuine harmonic match unless this is the lesson's curated preferredSongId fallback
      if (harmonicScore < 26 && !isPreferredSong) continue;

      if (harmonicScore < 26 && isPreferredSong) {
        // Preferred song fallback: display section's actual detected chords or lesson targets
        const sectionSymbols = Array.from(new Set(flow.map((c) => c.symbol))).slice(0, 4);
        matchedChords =
          sectionSymbols.length > 0
            ? sectionSymbols
            : exactTargets.slice(0, 4).map((t) => formatTargetChord(t.rootPc, t.quality, preferFlats));
        matchReason = `Spotlight section for ${spec.conceptLabel}`;
        harmonicScore = 24;
        isExactKeyMatch = true;
      }

      const sectionBonus = getSectionKindBonus(section.kind, preferredKinds);
      // Strongly favor authentic MuseScore exact scores over `(Improvised)` hand-arranged placeholders
      const exactScoreBonus = isExactScore ? 38 : 0;
      // Full preferred-song continuity bonus only for authentic exact scores; small tie-breaker if improvised
      const preferredSongBonus = isPreferredSong ? (isExactScore ? 18 : 5) : 0;
      const totalScore = harmonicScore + sectionBonus + exactScoreBonus + preferredSongBonus + skillBonus;

      const candidate: MatchedSongSection = {
        song,
        section,
        matchReason,
        matchedChords: Array.from(new Set(matchedChords)).slice(0, 5),
        isExactKeyMatch,
        isExactScore,
        score: Number(totalScore.toFixed(2)),
      };

      if (!bestForThisSong || candidate.score > bestForThisSong.score) {
        bestForThisSong = candidate;
      }
    }

    if (bestForThisSong) {
      bestPerSong.push(bestForThisSong);
    }
  }

  bestPerSong.sort((a, b) => b.score - a.score || a.song.title.localeCompare(b.song.title));

  // Ultimate safety fallback if somehow no song matched
  if (bestPerSong.length === 0) {
    const fallbackSong =
      songs.find((s) => s.id === spec.preferredSongId) ?? pool[0] ?? songs[0];
    const sections = getSongHarmonicProfile(fallbackSong).sections;
    const pickedSection =
      sections.find((s) => preferredKinds.includes(s.kind)) ?? sections[0];
    if (pickedSection) {
      bestPerSong.push({
        song: fallbackSong,
        section: pickedSection,
        matchReason: `Practice ${spec.conceptLabel} in context`,
        matchedChords: exactTargets
          .slice(0, 4)
          .map((t) => formatTargetChord(t.rootPc, t.quality, preferFlats)),
        isExactKeyMatch: true,
        isExactScore: !fallbackSong.title.endsWith('(Improvised)'),
        score: 10,
      });
    }
  }

  return bestPerSong.slice(0, Math.max(1, maxResults));
}
