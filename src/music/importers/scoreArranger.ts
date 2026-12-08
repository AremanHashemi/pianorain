import type { SongData, SongDifficulty, SongGenre, SongNote } from '../midiParser';
import { isBlackKey } from '../notes';
import { cleanScoreMetadata } from './metadataCleaner';
import type {
  ArrangeOptions,
  HandAssignmentMode,
  ParsedPart,
  ParsedScore,
  RawScoreNote,
  SongValidationReport,
  WishlistEntry,
} from './scoreTypes';

type Finger = 1 | 2 | 3 | 4 | 5;

interface WorkingNote {
  midi: number;
  startSec: number;
  durationSec: number;
  velocity: number;
  hand: 'left' | 'right';
  finger?: Finger;
  isVocal?: boolean;
}

function wrapMidiIntoPianoBounds(midi: number): number {
  let m = Math.round(midi);
  while (m < 21) m += 12;
  while (m > 108) m -= 12;
  return m;
}

/**
 * Infers smart default `ArrangeOptions` for any parsed MuseScore / MusicXML / MIDI file:
 * - Auto-selects 2-staff Grand Staff Piano (Staff 1 -> RH, Staff 2 -> LH) or paired piano tracks
 * - Auto-detects companion Vocal / Lead Melody staff on Piano+Vocal pop sheets for RH merging
 * - Auto-cleans Title, Artist, Genre, and collision-free Song ID via `cleanScoreMetadata`
 */
export function inferDefaultArrangeOptions(
  score: ParsedScore,
  context?: {
    defaultGenre?: SongGenre;
    wishlist?: WishlistEntry[];
    existingIds?: Set<string>;
    stagedBatchIds?: Set<string>;
  }
): { options: ArrangeOptions; matchedWishlist?: WishlistEntry } {
  const cleaned = cleanScoreMetadata({
    fileName: score.fileName,
    rawTitle: score.title,
    rawComposer: score.composer,
    defaultGenre: context?.defaultGenre,
    wishlist: context?.wishlist,
    existingIds: context?.existingIds,
    stagedBatchIds: context?.stagedBatchIds,
  });

  const staffAssignments: Record<string, HandAssignmentMode> = {};
  const mergeVocalPartIds: string[] = [];

  const playableParts = score.parts.filter((p) => !p.isPercussion && p.notes.length > 0);
  // Default every part/staff to 'exclude' first, then enable chosen piano/accompaniment staves
  for (const part of score.parts) {
    const stCount = Math.max(1, part.staves);
    for (let s = 1; s <= stCount; s++) {
      staffAssignments[`${part.id}:${s}`] = 'exclude';
    }
  }

  // 1. Prefer a 2-staff Grand Staff piano part (classic MuseScore Piano Solo or Piano+Vocal accompaniment)
  const twoStaffPiano =
    playableParts.find((p) => p.role === 'piano' && p.staves >= 2) ??
    playableParts.find((p) => p.staves >= 2);

  if (twoStaffPiano) {
    staffAssignments[`${twoStaffPiano.id}:1`] = 'right';
    staffAssignments[`${twoStaffPiano.id}:2`] = 'left';
    for (let s = 3; s <= twoStaffPiano.staves; s++) {
      staffAssignments[`${twoStaffPiano.id}:${s}`] = 'left';
    }

    // Check if there is a separate Vocal / Lead Melody part above or alongside the 2-staff Piano
    const vocalCandidates = playableParts.filter(
      (p) =>
        p.id !== twoStaffPiano.id &&
        p.staves === 1 &&
        (p.role === 'vocal' || p.role === 'melody') &&
        p.notes.length >= 16
    );
    if (vocalCandidates.length > 0) {
      // Pick the primary lead vocal (highest note count among vocal/melody staves)
      const leadVocal = [...vocalCandidates].sort((a, b) => b.notes.length - a.notes.length)[0];
      mergeVocalPartIds.push(leadVocal.id);
    }
  } else if (playableParts.length === 1) {
    // Single-staff score or single-track MIDI -> dynamic Viterbi hand split
    const only = playableParts[0];
    staffAssignments[`${only.id}:1`] = 'auto';
  } else if (playableParts.length >= 2) {
    // Multi-track 1-staff score (e.g. multi-track MIDI or separate Treble + Bass parts)
    const pianoParts = playableParts.filter((p) => p.role === 'piano');
    if (pianoParts.length >= 2) {
      const sortedByPitch = [...pianoParts].sort((a, b) => b.medianMidi - a.medianMidi);
      staffAssignments[`${sortedByPitch[0].id}:1`] = 'right';
      staffAssignments[`${sortedByPitch[sortedByPitch.length - 1].id}:1`] = 'left';
    } else if (pianoParts.length === 1) {
      const p = pianoParts[0];
      const bassPart = playableParts.find((x) => x.id !== p.id && x.role === 'bass');
      if (bassPart) {
        staffAssignments[`${p.id}:1`] = p.maxMidi - p.minMidi >= 24 ? 'auto' : 'right';
        staffAssignments[`${bassPart.id}:1`] = 'left';
      } else {
        staffAssignments[`${p.id}:1`] = 'auto';
      }
      const vocalPart = playableParts.find(
        (x) => x.id !== p.id && (x.role === 'vocal' || x.role === 'melody')
      );
      if (vocalPart) {
        mergeVocalPartIds.push(vocalPart.id);
      }
    } else {
      // General ensemble/pop multi-track: pick highest lead/harmony track(s) + lowest bass/harmony track
      const sortedByPitch = [...playableParts].sort((a, b) => b.medianMidi - a.medianMidi);
      staffAssignments[`${sortedByPitch[0].id}:1`] = 'right';
      staffAssignments[`${sortedByPitch[sortedByPitch.length - 1].id}:1`] = 'left';
    }
  }

  return {
    options: {
      staffAssignments,
      mergeVocalPartIds,
      autoFingering: true,
      expandRepeats: true,
      transposeSemitones: 0,
      trimLeadingSilence: true,
      id: cleaned.id,
      title: cleaned.title,
      composer: cleaned.composer,
      genre: cleaned.genre,
    },
    matchedWishlist: cleaned.matchedWishlist,
  };
}

/**
 * Dynamic-programming Viterbi hand-separation for single-staff / single-track piano streams.
 * Minimizes intra-hand chord stretch (>12 semitones), inter-beat hand-centroid jumps, and hand crossings.
 */
export function viterbiSplitHands(rawNotes: RawScoreNote[]): WorkingNote[] {
  if (rawNotes.length === 0) return [];
  const sorted = [...rawNotes].sort((a, b) => a.startSec - b.startSec || a.midi - b.midi);

  // Group simultaneous onset clusters within 30ms
  const clusters: RawScoreNote[][] = [];
  for (const n of sorted) {
    const last = clusters[clusters.length - 1];
    if (last && n.startSec - last[0].startSec <= 0.03) {
      last.push(n);
    } else {
      clusters.push([n]);
    }
  }

  for (const cl of clusters) {
    cl.sort((a, b) => a.midi - b.midi);
  }

  interface SplitState {
    splitIdx: number; // [0..cl.length]: notes < splitIdx -> LH, notes >= splitIdx -> RH
    lhCenter: number | null;
    rhCenter: number | null;
    localCost: number;
  }

  const statesPerCluster: SplitState[][] = clusters.map((cl) => {
    const k = cl.length;
    const states: SplitState[] = [];

    for (let splitIdx = 0; splitIdx <= k; splitIdx++) {
      const lhCount = splitIdx;
      const rhCount = k - splitIdx;

      const lhSpan = lhCount >= 2 ? cl[splitIdx - 1].midi - cl[0].midi : 0;
      const rhSpan = rhCount >= 2 ? cl[k - 1].midi - cl[splitIdx].midi : 0;

      let cost = 0;
      // Anatomical hand-span penalties (>1 octave painful, >14 semitones nearly unplayable)
      if (lhSpan > 12) cost += (lhSpan - 12) * 7 + (lhSpan > 14 ? (lhSpan - 14) * 35 : 0);
      if (rhSpan > 12) cost += (rhSpan - 12) * 7 + (rhSpan > 14 ? (rhSpan - 14) * 35 : 0);
      if (lhCount > 5) cost += (lhCount - 5) * 20;
      if (rhCount > 5) cost += (rhCount - 5) * 20;

      let lhSum = 0;
      for (let i = 0; i < splitIdx; i++) {
        const m = cl[i].midi;
        lhSum += m;
        if (m > 62) cost += (m - 62) * 0.36;
      }

      let rhSum = 0;
      for (let i = splitIdx; i < k; i++) {
        const m = cl[i].midi;
        rhSum += m;
        if (m < 58) cost += (58 - m) * 0.36;
      }

      states.push({
        splitIdx,
        lhCenter: lhCount > 0 ? lhSum / lhCount : null,
        rhCenter: rhCount > 0 ? rhSum / rhCount : null,
        localCost: cost,
      });
    }

    return states;
  });

  // Forward Viterbi pass tracking running hand centroids (carry forward active centroids across rests)
  interface DpCell {
    totalCost: number;
    prevStateIdx: number;
    effLhCenter: number;
    effRhCenter: number;
  }

  const dp: DpCell[][] = [];
  dp.push(
    statesPerCluster[0].map((st) => ({
      totalCost: st.localCost,
      prevStateIdx: -1,
      effLhCenter: st.lhCenter ?? 48,
      effRhCenter: st.rhCenter ?? 67,
    }))
  );

  for (let t = 1; t < clusters.length; t++) {
    const dt = Math.max(0.03, clusters[t][0].startSec - clusters[t - 1][0].startSec);
    // Relax jump penalty after long phrase rests
    const jumpWeight = dt > 1.0 ? 0.14 : dt > 0.45 ? 0.28 : 0.44;
    const prevRow = dp[t - 1];
    const curStates = statesPerCluster[t];

    const curRow: DpCell[] = curStates.map((st) => {
      let bestCost = Infinity;
      let bestPrev = 0;
      let bestLh = st.lhCenter ?? 48;
      let bestRh = st.rhCenter ?? 67;

      for (let p = 0; p < prevRow.length; p++) {
        const prevCell = prevRow[p];
        const nextLh = st.lhCenter ?? prevCell.effLhCenter;
        const nextRh = st.rhCenter ?? prevCell.effRhCenter;

        let transCost = 0;
        if (st.lhCenter !== null) {
          transCost += Math.abs(st.lhCenter - prevCell.effLhCenter) * jumpWeight;
        }
        if (st.rhCenter !== null) {
          transCost += Math.abs(st.rhCenter - prevCell.effRhCenter) * jumpWeight;
        }
        if (nextLh > nextRh) {
          transCost += 14 + (nextLh - nextRh) * 1.5;
        }

        const cand = prevCell.totalCost + st.localCost + transCost;
        if (cand < bestCost) {
          bestCost = cand;
          bestPrev = p;
          bestLh = nextLh;
          bestRh = nextRh;
        }
      }

      return {
        totalCost: bestCost,
        prevStateIdx: bestPrev,
        effLhCenter: bestLh,
        effRhCenter: bestRh,
      };
    });

    dp.push(curRow);
  }

  // Backtrace optimal split path
  const chosenSplits = new Array<number>(clusters.length);
  let lastRow = dp[dp.length - 1];
  let bestEndIdx = 0;
  for (let i = 1; i < lastRow.length; i++) {
    if (lastRow[i].totalCost < lastRow[bestEndIdx].totalCost) {
      bestEndIdx = i;
    }
  }
  let curIdx = bestEndIdx;
  for (let t = clusters.length - 1; t >= 0; t--) {
    chosenSplits[t] = statesPerCluster[t][curIdx].splitIdx;
    curIdx = dp[t][curIdx].prevStateIdx;
  }

  const out: WorkingNote[] = [];
  for (let t = 0; t < clusters.length; t++) {
    const cl = clusters[t];
    const split = chosenSplits[t];
    for (let i = 0; i < cl.length; i++) {
      const n = cl[i];
      out.push({
        midi: n.midi,
        startSec: n.startSec,
        durationSec: n.durationSec,
        velocity: n.velocity,
        hand: i < split ? 'left' : 'right',
        ...(n.finger !== undefined ? { finger: n.finger } : {}),
      });
    }
  }

  // Ensure both hands receive notes when score has >= 4 notes (so high-register or low-register
  // 1-track files still support 2-hand isolation & pass library validation)
  const hasLeft = out.some((n) => n.hand === 'left');
  const hasRight = out.some((n) => n.hand === 'right');
  if ((!hasLeft || !hasRight) && out.length >= 4) {
    const sortedPitches = out.map((n) => n.midi).sort((a, b) => a - b);
    const pivot = sortedPitches[Math.floor(sortedPitches.length * 0.38)];
    for (const n of out) {
      n.hand = n.midi < pivot || (n.midi === pivot && !out.some((x) => x.midi < pivot)) ? 'left' : 'right';
    }
  }

  return out;
}

/**
 * Weaves a Vocal / Lead Melody part into the Right Hand while keeping every chord
 * physically playable by one human right hand (<= 12 semitones span, <= 5 fingers, unison deduplicated).
 */
export function mergeVocalIntoRightHand(
  rhNotes: WorkingNote[],
  vocalNotes: RawScoreNote[],
  transposeSemitones: number
): WorkingNote[] {
  if (vocalNotes.length === 0) return rhNotes;

  const taggedVocal: WorkingNote[] = vocalNotes.map((v) => ({
    midi: wrapMidiIntoPianoBounds(v.midi + transposeSemitones),
    startSec: v.startSec,
    durationSec: v.durationSec,
    velocity: Math.min(0.96, Math.max(0.68, v.velocity + 0.06)),
    hand: 'right',
    isVocal: true,
  }));

  const combined = [...rhNotes, ...taggedVocal].sort(
    (a, b) => a.startSec - b.startSec || a.midi - b.midi
  );

  // Cluster simultaneous onsets within 35ms for unison dedup + 1-octave span enforcement
  const clusters: WorkingNote[][] = [];
  for (const n of combined) {
    const last = clusters[clusters.length - 1];
    if (last && n.startSec - last[0].startSec <= 0.035) {
      last.push(n);
    } else {
      clusters.push([n]);
    }
  }

  const playableRh: WorkingNote[] = [];

  for (const cl of clusters) {
    // 1. Deduplicate identical MIDI pitches in the same onset cluster
    const byMidi = new Map<number, WorkingNote>();
    for (const n of cl) {
      const existing = byMidi.get(n.midi);
      if (!existing) {
        byMidi.set(n.midi, { ...n });
      } else {
        existing.durationSec = Math.max(existing.durationSec, n.durationSec);
        existing.velocity = Math.max(existing.velocity, n.velocity);
        existing.isVocal = Boolean(existing.isVocal || n.isVocal);
        if (!existing.finger && n.finger) existing.finger = n.finger;
      }
    }

    const unique = Array.from(byMidi.values()).sort((a, b) => a.midi - b.midi);
    const hasVocalInCluster = unique.some((n) => n.isVocal);

    if (hasVocalInCluster && unique.length > 1) {
      // Trim lowest non-vocal inner accompaniment notes if combined chord exceeds 1 octave (12 st) or 5 notes
      while (
        unique.length > 1 &&
        (unique[unique.length - 1].midi - unique[0].midi > 12 || unique.length > 5)
      ) {
        const dropIdx = unique.findIndex((n) => !n.isVocal);
        if (dropIdx >= 0) {
          unique.splice(dropIdx, 1);
        } else {
          // Even vocal harmony exceeds 1 octave -> drop lowest voice
          unique.shift();
        }
      }
    }

    playableRh.push(...unique);
  }

  return playableRh;
}

function assignChordFingers(sortedMidis: number[], hand: 'left' | 'right'): Finger[] {
  const k = sortedMidis.length;
  const span = k >= 2 ? sortedMidis[k - 1] - sortedMidis[0] : 0;

  if (hand === 'right') {
    if (k === 2) {
      if (span >= 9) return [1, 5];
      if (span >= 6) return [1, 4];
      if (span >= 4) return [1, 3];
      return [1, 2];
    }
    if (k === 3) {
      const gap1 = sortedMidis[1] - sortedMidis[0];
      const gap2 = sortedMidis[2] - sortedMidis[1];
      if (span <= 4) return [1, 2, 3];
      if (span <= 6) {
        if (gap1 <= 2 && gap2 >= 3) return [1, 2, 4];
        if (gap1 >= 3 && gap2 <= 2) return [1, 3, 4];
        return [1, 3, 5];
      }
      if (span <= 9) {
        return gap1 <= 3 && gap2 >= 5 ? [1, 2, 5] : [1, 3, 5];
      }
      return gap1 <= 4 ? [1, 2, 5] : [1, 3, 5];
    }
    if (k === 4) {
      if (span <= 6) return [1, 2, 3, 4];
      return sortedMidis[3] - sortedMidis[2] <= 3 ? [1, 2, 4, 5] : [1, 2, 3, 5];
    }
    return sortedMidis.map((_, idx) => Math.min(5, idx + 1) as Finger);
  } else {
    // Left hand: lowest pitch = pinky (5), highest pitch = thumb (1)
    if (k === 2) {
      if (span >= 9) return [5, 1];
      if (span >= 6) return [4, 1];
      if (span >= 4) return [3, 1];
      return [2, 1];
    }
    if (k === 3) {
      const gap1 = sortedMidis[1] - sortedMidis[0];
      const gap2 = sortedMidis[2] - sortedMidis[1];
      if (span <= 4) return [3, 2, 1];
      if (span <= 6) {
        if (gap2 <= 2 && gap1 >= 3) return [4, 2, 1];
        if (gap2 >= 3 && gap1 <= 2) return [4, 3, 1];
        return [5, 3, 1];
      }
      if (span <= 9) {
        return gap2 <= 3 && gap1 >= 5 ? [5, 2, 1] : [5, 3, 1];
      }
      return gap2 <= 4 ? [5, 2, 1] : [5, 3, 1];
    }
    if (k === 4) {
      if (span <= 6) return [4, 3, 2, 1];
      return sortedMidis[1] - sortedMidis[0] <= 3 ? [5, 4, 2, 1] : [5, 3, 2, 1];
    }
    return sortedMidis.map((_, idx) => Math.max(1, 5 - idx) as Finger);
  }
}

const OVERLAP_TOLERANCE_SEC = 0.045;
const SUSTAINED_FRAME_MIN_OVERLAP_SEC = 0.14;
const MAX_REACHABLE_HAND_SPAN_SEMIS = 12;

/**
 * Ergonomic `1–5` piano fingering generator for a single hand stream.
 * Preserves explicit score `<fingering>` tags, assigns anatomical chord shapes,
 * anchors sustained/overlapping arpeggio hand frames, runs an overlap-aware melodic
 * Viterbi pass, and enforces a final collision guard so no reachable held finger is reused.
 */
export function assignErgonomicFingerings(notes: WorkingNote[], hand: 'left' | 'right'): void {
  if (notes.length === 0) return;

  notes.sort((a, b) => a.startSec - b.startSec || a.midi - b.midi);
  const explicitNotes = new Set<WorkingNote>(notes.filter((n) => n.finger !== undefined));
  const FINGERS: Finger[] = [1, 2, 3, 4, 5];
  // Signed outward direction: +1 for RH ascending, -1 for LH ascending (so f2 - f1 > 0 means moving thumb -> pinky)
  const dirSign = hand === 'right' ? 1 : -1;

  const clusters: WorkingNote[][] = [];
  for (const n of notes) {
    const last = clusters[clusters.length - 1];
    if (last && n.startSec - last[0].startSec <= 0.028) {
      last.push(n);
    } else {
      clusters.push([n]);
    }
  }

  // Pass 1a: Fill simultaneous multi-note chord clusters lacking explicit fingerings
  for (const cl of clusters) {
    cl.sort((a, b) => a.midi - b.midi);
    if (cl.length >= 2 && cl.some((n) => n.finger === undefined)) {
      const defaults = assignChordFingers(
        cl.map((n) => n.midi),
        hand
      );
      for (let i = 0; i < cl.length; i++) {
        if (cl[i].finger === undefined) {
          cl[i].finger = defaults[i];
        }
      }
    }
  }

  // Precompute effective finger-hold end time for each note:
  // If a subsequent note in the same hand jumps > 12 semitones away from `notes[i]`,
  // a human hand physically had to release `notes[i]` (leaving it on the sustain pedal),
  // so that finger is free again for later arpeggio notes.
  const effectiveHoldEnd = new Array<number>(notes.length);
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    let holdEnd = n.startSec + n.durationSec;
    for (let j = i + 1; j < notes.length; j++) {
      const later = notes[j];
      if (later.startSec >= holdEnd - OVERLAP_TOLERANCE_SEC) break;
      if (Math.abs(later.midi - n.midi) > MAX_REACHABLE_HAND_SPAN_SEMIS) {
        holdEnd = Math.min(holdEnd, later.startSec);
        break;
      }
    }
    effectiveHoldEnd[i] = holdEnd;
  }

  // Build quick index lookup from note object -> sorted index in `notes`
  const noteIndexMap = new Map<WorkingNote, number>();
  for (let i = 0; i < notes.length; i++) {
    noteIndexMap.set(notes[i], i);
  }

  // Helper: collect notes physically overlapping a target note within a reachable <= 12 semitone hand span
  const getOverlappingReachable = (
    target: WorkingNote,
    targetIdx: number,
    toleranceSec: number
  ): WorkingNote[] => {
    const tStart = target.startSec;
    const tEnd = effectiveHoldEnd[targetIdx];
    const result: WorkingNote[] = [];
    // Scan backwards up to 8s of prior onsets (covers even very slow sustained pedal notes)
    for (let j = targetIdx - 1; j >= 0; j--) {
      const prev = notes[j];
      if (tStart - prev.startSec > 8) break;
      if (prev.midi === target.midi) continue;
      const prevEnd = effectiveHoldEnd[j];
      const overlap = Math.min(tEnd, prevEnd) - Math.max(tStart, prev.startSec);
      if (overlap >= toleranceSec && Math.abs(prev.midi - target.midi) <= MAX_REACHABLE_HAND_SPAN_SEMIS) {
        result.push(prev);
      }
    }
    // Scan forwards while onsets still overlap target
    for (let j = targetIdx + 1; j < notes.length; j++) {
      const next = notes[j];
      if (next.startSec >= tEnd - toleranceSec) break;
      if (next.midi === target.midi) continue;
      const nextEnd = effectiveHoldEnd[j];
      const overlap = Math.min(tEnd, nextEnd) - Math.max(tStart, next.startSec);
      if (overlap >= toleranceSec && Math.abs(next.midi - target.midi) <= MAX_REACHABLE_HAND_SPAN_SEMIS) {
        result.push(next);
      }
    }
    return result;
  };

  // Pass 1b: Detect sustained overlapping arpeggio / polyphonic hand frames
  // (e.g. staggered notes held together within <= 12 semitones like G#4-E5-B4-A4 -> 1-5-3-2).
  // Evaluate larger simultaneous pitch frames first so a 4-note arpeggio establishes its full shape.
  interface SustainedFrame {
    members: WorkingNote[];
    distinctMidis: number[];
    span: number;
  }
  const candidateFrames: SustainedFrame[] = [];
  for (let i = 0; i < notes.length; i++) {
    const cur = notes[i];
    const tOn = cur.startSec;
    const curEnd = effectiveHoldEnd[i];
    const activeAtOnset: WorkingNote[] = [cur];
    for (let j = i - 1; j >= 0; j--) {
      const prev = notes[j];
      if (tOn - prev.startSec > 8) break;
      const prevEnd = effectiveHoldEnd[j];
      const overlap = Math.min(prevEnd, curEnd) - tOn;
      if (overlap >= SUSTAINED_FRAME_MIN_OVERLAP_SEC) {
        activeAtOnset.push(prev);
      }
    }
    if (activeAtOnset.length < 2) continue;

    // Keep the subset closest in pitch to `cur` whose total span stays within <= 12 semitones
    activeAtOnset.sort(
      (a, b) => Math.abs(a.midi - cur.midi) - Math.abs(b.midi - cur.midi) || b.startSec - a.startSec
    );
    const frameMembers: WorkingNote[] = [];
    let minM = cur.midi;
    let maxM = cur.midi;
    for (const m of activeAtOnset) {
      const nextMin = Math.min(minM, m.midi);
      const nextMax = Math.max(maxM, m.midi);
      if (nextMax - nextMin <= MAX_REACHABLE_HAND_SPAN_SEMIS) {
        frameMembers.push(m);
        minM = nextMin;
        maxM = nextMax;
      }
    }

    const distinctMidis = Array.from(new Set(frameMembers.map((m) => m.midi))).sort((a, b) => a - b);
    if (distinctMidis.length >= 3 && distinctMidis.length <= 5) {
      candidateFrames.push({
        members: frameMembers,
        distinctMidis,
        span: distinctMidis[distinctMidis.length - 1] - distinctMidis[0],
      });
    }
  }

  // Anchor largest sustained frames first
  candidateFrames.sort((a, b) => b.distinctMidis.length - a.distinctMidis.length || b.span - a.span);
  for (const frame of candidateFrames) {
    const shapeFingers = assignChordFingers(frame.distinctMidis, hand);
    const pitchToFinger = new Map<number, Finger>();
    for (let k = 0; k < frame.distinctMidis.length; k++) {
      pitchToFinger.set(frame.distinctMidis[k], shapeFingers[k]);
    }

    // Check if any already-assigned member in this frame conflicts with the proposed shape
    let conflict = false;
    for (const m of frame.members) {
      if (m.finger !== undefined && m.finger !== pitchToFinger.get(m.midi)) {
        conflict = true;
        break;
      }
    }
    if (conflict) continue;

    for (const m of frame.members) {
      if (m.finger === undefined) {
        m.finger = pitchToFinger.get(m.midi);
      }
    }
  }

  // Pass 2: Overlap-aware Viterbi DP across clusters for remaining single-note melodic runs
  const dpCosts: number[][] = [];
  const dpPrev: number[][] = [];

  for (let t = 0; t < clusters.length; t++) {
    const cl = clusters[t];
    const isSingle = cl.length === 1;
    const note = cl[0];
    const black = isBlackKey(note.midi);

    // Anchor finger for chords: RH uses top melody finger (or bottom), LH uses bass/anchor finger
    const fixedFinger = isSingle ? note.finger : cl[hand === 'right' ? cl.length - 1 : 0].finger;

    // Gather already-assigned overlapping reachable notes to constrain single-note candidates
    const overlappingAssigned =
      isSingle && fixedFinger === undefined
        ? getOverlappingReachable(note, noteIndexMap.get(note) ?? 0, OVERLAP_TOLERANCE_SEC).filter(
            (o) => o.finger !== undefined
          )
        : [];

    const rowCost = new Array<number>(5).fill(Infinity);
    const rowPrev = new Array<number>(5).fill(0);

    for (let fIdx = 0; fIdx < 5; fIdx++) {
      const f = FINGERS[fIdx];
      if (fixedFinger !== undefined && f !== fixedFinger) continue;

      let local = 0;
      if (isSingle && fixedFinger === undefined) {
        // Avoid thumb (1) or pinky (5) on isolated black keys when possible
        if (black && f === 1) local += 2.4;
        if (black && f === 5) local += 1.1;
        // Slight comfort preference for middle fingers 2, 3, 4 on phrase openings
        if (f === 2 || f === 3) local -= 0.15;

        // Strong polyphonic overlap constraints against already-anchored held notes
        for (const held of overlappingAssigned) {
          const hf = held.finger!;
          if (hf === f) {
            local += 45;
          } else {
            const rel = (note.midi - held.midi) * dirSign;
            if ((rel > 0 && f <= hf) || (rel < 0 && f >= hf)) {
              local += 18;
            }
          }
        }
      }

      if (t === 0) {
        rowCost[fIdx] = local;
        rowPrev[fIdx] = -1;
        continue;
      }

      const prevCl = clusters[t - 1];
      const prevAnchor = prevCl[hand === 'right' ? prevCl.length - 1 : 0];
      const dt = Math.max(0.01, note.startSec - prevAnchor.startSec);

      // Phrase boundary reset after long rest >= 0.65s (only if previous note is no longer physically held)
      const prevAnchorIdx = noteIndexMap.get(prevAnchor) ?? 0;
      const prevStillHeld =
        effectiveHoldEnd[prevAnchorIdx] > note.startSec + OVERLAP_TOLERANCE_SEC &&
        Math.abs(note.midi - prevAnchor.midi) <= MAX_REACHABLE_HAND_SPAN_SEMIS;

      if (dt >= 0.65 && !prevStillHeld) {
        let bestP = 0;
        for (let p = 1; p < 5; p++) {
          if (dpCosts[t - 1][p] < dpCosts[t - 1][bestP]) bestP = p;
        }
        rowCost[fIdx] = dpCosts[t - 1][bestP] + local;
        rowPrev[fIdx] = bestP;
        continue;
      }

      const signedSemis = (note.midi - prevAnchor.midi) * dirSign;

      for (let pIdx = 0; pIdx < 5; pIdx++) {
        const prevCost = dpCosts[t - 1][pIdx];
        if (!Number.isFinite(prevCost)) continue;
        const pf = FINGERS[pIdx];
        const df = f - pf;

        let trans = 0;
        if (signedSemis === 0) {
          // Repeated pitch: keeping same finger (or quick 3-2-1 alternation on very fast repeats)
          trans = df === 0 ? 0 : dt < 0.14 && Math.abs(df) === 1 ? 0.2 : 1.2;
        } else if (df === 0) {
          // Reusing the exact same finger on a different pitch while still holding the previous note is impossible
          trans = prevStillHeld ? 55 : dt < 0.35 ? 6.5 : 3.2;
        } else if (signedSemis > 0) {
          // Moving thumb -> pinky direction
          if (df > 0) {
            const idealSemis = df * 2;
            trans = Math.abs(signedSemis - idealSemis) * 0.42;
            if (signedSemis > df * 3 + 2) trans += 4.0;
          } else {
            // Thumb-under crossing! Valid when thumb (f === 1) crosses under 2, 3, or 4 on small upward step
            if (f === 1 && (pf === 2 || pf === 3 || pf === 4) && signedSemis <= 4 && !black && !prevStillHeld) {
              trans = 0.85;
            } else {
              trans = prevStillHeld ? 22 : 7.5;
            }
          }
        } else {
          // Moving pinky -> thumb direction (signedSemis < 0)
          const stepDown = -signedSemis;
          if (df < 0) {
            const idealSemis = -df * 2;
            trans = Math.abs(stepDown - idealSemis) * 0.42;
            if (stepDown > -df * 3 + 2) trans += 4.0;
          } else {
            // Finger-over-thumb crossing! Valid when 2, 3, or 4 crosses over thumb (pf === 1)
            if (pf === 1 && (f === 2 || f === 3 || f === 4) && stepDown <= 4 && !prevStillHeld) {
              trans = 0.85;
            } else {
              trans = prevStillHeld ? 22 : 7.5;
            }
          }
        }

        const total = prevCost + local + trans;
        if (total < rowCost[fIdx]) {
          rowCost[fIdx] = total;
          rowPrev[fIdx] = pIdx;
        }
      }
    }

    dpCosts.push(rowCost);
    dpPrev.push(rowPrev);
  }

  // Backtrace single-note melodic fingerings
  let bestLast = 0;
  const lastRow = dpCosts[dpCosts.length - 1];
  for (let i = 1; i < 5; i++) {
    if (lastRow[i] < lastRow[bestLast]) bestLast = i;
  }

  let curFIdx = bestLast;
  for (let t = clusters.length - 1; t >= 0; t--) {
    const cl = clusters[t];
    if (cl.length === 1 && cl[0].finger === undefined) {
      cl[0].finger = FINGERS[curFIdx];
    }
    curFIdx = dpPrev[t][curFIdx];
    if (curFIdx < 0) curFIdx = 0;
  }

  // Pass 3: Deterministic overlap collision guard
  // Ensures no auto-assigned note reuses a finger still held on another pitch within <= 12 semitones.
  for (let i = 0; i < notes.length; i++) {
    const cur = notes[i];
    if (explicitNotes.has(cur) || cur.finger === undefined) continue;

    // Collect currently physically-held prior notes within <= 12 semitones of `cur`
    const held: WorkingNote[] = [];
    for (let j = i - 1; j >= 0; j--) {
      const prev = notes[j];
      if (cur.startSec - prev.startSec > 8) break;
      if (prev.midi === cur.midi || prev.finger === undefined) continue;
      if (
        effectiveHoldEnd[j] > cur.startSec + OVERLAP_TOLERANCE_SEC &&
        Math.abs(prev.midi - cur.midi) <= MAX_REACHABLE_HAND_SPAN_SEMIS
      ) {
        held.push(prev);
      }
    }
    if (held.length === 0) continue;

    const usedByHeld = new Set<Finger>(held.map((h) => h.finger!));
    const hasCollision = usedByHeld.has(cur.finger);
    if (!hasCollision) continue;

    // Also inspect upcoming overlapping notes that already have fingers to avoid creating a forward clash
    const futureHeld: WorkingNote[] = [];
    const curEnd = effectiveHoldEnd[i];
    for (let j = i + 1; j < notes.length; j++) {
      const next = notes[j];
      if (next.startSec >= curEnd - OVERLAP_TOLERANCE_SEC) break;
      if (next.midi === cur.midi || next.finger === undefined) continue;
      if (Math.abs(next.midi - cur.midi) <= MAX_REACHABLE_HAND_SPAN_SEMIS) {
        futureHeld.push(next);
      }
    }

    const freeFingers = FINGERS.filter((f) => !usedByHeld.has(f));
    if (freeFingers.length === 0) continue; // Physically > 5 simultaneous pitches held (pedaled)

    const curBlack = isBlackKey(cur.midi);
    let bestFinger = freeFingers[0];
    let bestScore = Infinity;

    for (const f of freeFingers) {
      let score = 0;
      if (curBlack && f === 1) score += 1.5;
      if (curBlack && f === 5) score += 0.7;

      for (const h of held) {
        const hf = h.finger!;
        const signedSemis = (cur.midi - h.midi) * dirSign;
        const df = f - hf;
        if ((signedSemis > 0 && df <= 0) || (signedSemis < 0 && df >= 0)) {
          score += 25;
        } else {
          score += Math.abs(Math.abs(signedSemis) - Math.abs(df) * 2) * 0.6;
        }
      }

      for (const fut of futureHeld) {
        if (fut.finger === f) score += 8;
      }

      if (score < bestScore) {
        bestScore = score;
        bestFinger = f;
      }
    }

    cur.finger = bestFinger;
  }
}

export function estimateSongDifficulty(notes: SongNote[], durationSec: number): SongDifficulty {
  if (notes.length === 0 || durationSec <= 0) return 'beginner';

  const nps = notes.length / Math.max(1, durationSec);
  let minM = 108;
  let maxM = 21;
  let chordClusters = 0;
  let totalClusters = 0;
  let lastStart = -1;
  let clusterCount = 0;

  for (const n of notes) {
    if (n.midi < minM) minM = n.midi;
    if (n.midi > maxM) maxM = n.midi;
    if (lastStart < 0 || n.startTime - lastStart > 0.03) {
      if (clusterCount >= 3) chordClusters++;
      if (clusterCount > 0) totalClusters++;
      lastStart = n.startTime;
      clusterCount = 1;
    } else {
      clusterCount++;
    }
  }
  if (clusterCount >= 3) chordClusters++;
  if (clusterCount > 0) totalClusters++;

  const polyRatio = totalClusters > 0 ? chordClusters / totalClusters : 0;
  const span = maxM - minM;
  const score = nps * 1.15 + polyRatio * 3.2 + Math.max(0, span - 24) * 0.055;

  if (score < 2.6) return 'beginner';
  if (score < 4.5) return 'early';
  if (score < 7.2) return 'intermediate';
  return 'advanced';
}

export function validateSongForLibrary(
  song: SongData,
  existingBuiltinIds?: Set<string>
): SongValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(song.id)) {
    errors.push(`Invalid song ID "${song.id}" (must be 1..64 alphanumeric/hyphen chars).`);
  }
  if (existingBuiltinIds?.has(song.id)) {
    warnings.push(`ID "${song.id}" already exists in library (will overwrite/update on save).`);
  }

  let rightHandNotes = 0;
  let leftHandNotes = 0;
  let fingeredNotes = 0;
  let minMidi = 108;
  let maxMidi = 21;
  let prevStart = -Infinity;

  for (const n of song.notes) {
    if (n.hand === 'right') rightHandNotes++;
    else leftHandNotes++;
    if (n.finger !== undefined) fingeredNotes++;
    if (n.midi < minMidi) minMidi = n.midi;
    if (n.midi > maxMidi) maxMidi = n.midi;

    if (!Number.isInteger(n.midi) || n.midi < 21 || n.midi > 108) {
      errors.push(`Out-of-range MIDI note ${n.midi} detected.`);
      break;
    }
    if (!Number.isFinite(n.startTime) || n.startTime < 0 || n.startTime < prevStart) {
      errors.push('Notes are not sorted monotonically from 0s.');
      break;
    }
    if (!Number.isFinite(n.duration) || n.duration <= 0) {
      errors.push('Non-positive note duration detected.');
      break;
    }
    prevStart = n.startTime;
  }

  if (song.notes.length < 60) {
    errors.push(`Only ${song.notes.length} notes (built-in library tests require >= 60 notes).`);
  }
  if (song.duration < 30) {
    errors.push(
      `Duration is ${song.duration.toFixed(1)}s (built-in library tests require >= 30.0s).`
    );
  }
  if (rightHandNotes === 0) {
    errors.push('Missing Right-Hand notes (both hands are required for built-in songs).');
  }
  if (leftHandNotes === 0) {
    errors.push('Missing Left-Hand notes (both hands are required for built-in songs).');
  }

  if (song.notes.length > 8500) {
    warnings.push(`Very dense score (${song.notes.length} notes).`);
  }

  const stats = {
    totalNotes: song.notes.length,
    rightHandNotes,
    leftHandNotes,
    fingeredNotes,
    durationSec: song.duration,
    minMidi: song.notes.length > 0 ? minMidi : 60,
    maxMidi: song.notes.length > 0 ? maxMidi : 60,
    notesPerSec: song.duration > 0 ? Number((song.notes.length / song.duration).toFixed(2)) : 0,
  };

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    stats,
  };
}

/**
 * Arranges a `ParsedScore` into a finished PianoRain `SongData` using `ArrangeOptions`.
 */
export function arrangeScoreToSong(
  score: ParsedScore,
  options: ArrangeOptions
): SongData {
  const transpose = Math.round(options.transposeSemitones || 0);
  const rhWorking: WorkingNote[] = [];
  const lhWorking: WorkingNote[] = [];
  const autoPool: RawScoreNote[] = [];

  const partMap = new Map<string, ParsedPart>();
  for (const p of score.parts) partMap.set(p.id, p);

  for (const part of score.parts) {
    if (part.isPercussion || part.notes.length === 0) continue;

    // Group part notes by 1-indexed staff number
    const byStaff = new Map<number, RawScoreNote[]>();
    for (const n of part.notes) {
      const list = byStaff.get(n.staff) ?? [];
      list.push(n);
      byStaff.set(n.staff, list);
    }

    for (const [staffNum, staffNotes] of byStaff.entries()) {
      const key = `${part.id}:${staffNum}`;
      const mode: HandAssignmentMode = options.staffAssignments[key] ?? 'exclude';
      if (mode === 'exclude') continue;

      if (mode === 'auto') {
        for (const sn of staffNotes) {
          autoPool.push({
            ...sn,
            midi: wrapMidiIntoPianoBounds(sn.midi + transpose),
          });
        }
      } else {
        const target = mode === 'left' ? lhWorking : rhWorking;
        for (const sn of staffNotes) {
          target.push({
            midi: wrapMidiIntoPianoBounds(sn.midi + transpose),
            startSec: sn.startSec,
            durationSec: sn.durationSec,
            velocity: sn.velocity,
            hand: mode,
            ...(sn.finger !== undefined ? { finger: sn.finger } : {}),
          });
        }
      }
    }
  }

  if (autoPool.length > 0) {
    const split = viterbiSplitHands(autoPool);
    for (const wn of split) {
      if (wn.hand === 'left') lhWorking.push(wn);
      else rhWorking.push(wn);
    }
  }

  // Merge selected Vocal / Lead Melody parts into Right Hand with <=1 octave playable chord reduction
  let finalRh = rhWorking;
  if (options.mergeVocalPartIds.length > 0) {
    const vocalNotes: RawScoreNote[] = [];
    for (const vid of options.mergeVocalPartIds) {
      const vp = partMap.get(vid);
      if (vp && !vp.isPercussion) {
        vocalNotes.push(...vp.notes);
      }
    }
    finalRh = mergeVocalIntoRightHand(finalRh, vocalNotes, transpose);
  }

  // Fallback: if all included notes landed in one hand (e.g. a 1-hand treble score), split via Viterbi
  // so both hands are populated for two-hand practice & library invariants
  if ((finalRh.length === 0 || lhWorking.length === 0) && finalRh.length + lhWorking.length >= 4) {
    const mergedRaw: RawScoreNote[] = [...finalRh, ...lhWorking].map((w) => ({
      midi: w.midi,
      startSec: w.startSec,
      durationSec: w.durationSec,
      velocity: w.velocity,
      staff: 1,
      voice: 1,
      ...(w.finger !== undefined ? { finger: w.finger } : {}),
    }));
    const resplit = viterbiSplitHands(mergedRaw);
    finalRh = resplit.filter((n) => n.hand === 'right');
    lhWorking.length = 0;
    lhWorking.push(...resplit.filter((n) => n.hand === 'left'));
  }

  // Optional tempo override scaling (scales all timestamps proportionally when user overrides BPM)
  const baseBpm = Math.max(20, Math.min(300, score.weightedBpm || score.initialBpm || 120));
  const targetBpm =
    options.bpmOverride && Number.isFinite(options.bpmOverride)
      ? Math.max(20, Math.min(300, Math.round(options.bpmOverride)))
      : baseBpm;
  const timeScale = targetBpm !== baseBpm ? baseBpm / targetBpm : 1;

  const allWorking = [...finalRh, ...lhWorking];
  if (timeScale !== 1) {
    for (const wn of allWorking) {
      wn.startSec *= timeScale;
      wn.durationSec *= timeScale;
    }
  }

  // Trim leading empty silence so playback starts cleanly without multi-bar blank dead air
  if (options.trimLeadingSilence && allWorking.length > 0) {
    let minStart = Infinity;
    for (const wn of allWorking) {
      if (wn.startSec < minStart) minStart = wn.startSec;
    }
    if (minStart > 0.001) {
      for (const wn of allWorking) {
        wn.startSec = Math.max(0, wn.startSec - minStart);
      }
    }
  }

  // Resolve overlapping identical-MIDI strikes so WaterfallCanvas always renders distinct re-strike bars
  const dedupedByPitch = new Map<number, WorkingNote[]>();
  allWorking.sort((a, b) => a.startSec - b.startSec || a.midi - b.midi);

  for (const wn of allWorking) {
    const bucket = dedupedByPitch.get(wn.midi) ?? [];
    const prev = bucket[bucket.length - 1];
    if (prev && Math.abs(wn.startSec - prev.startSec) <= 0.015 && prev.hand === wn.hand) {
      // Exact duplicate note in two voices on same hand at same timestamp
      prev.durationSec = Math.max(prev.durationSec, wn.durationSec);
      prev.velocity = Math.max(prev.velocity, wn.velocity);
      if (!prev.finger && wn.finger) prev.finger = wn.finger;
      continue;
    }
    if (prev && prev.startSec + prev.durationSec > wn.startSec - 0.012) {
      const trimmedDur = wn.startSec - 0.012 - prev.startSec;
      if (trimmedDur >= 0.03) {
        prev.durationSec = trimmedDur;
      } else {
        prev.durationSec = Math.max(0.025, wn.startSec - prev.startSec - 0.004);
      }
    }
    bucket.push(wn);
    dedupedByPitch.set(wn.midi, bucket);
  }

  const cleanRh: WorkingNote[] = [];
  const cleanLh: WorkingNote[] = [];
  for (const list of dedupedByPitch.values()) {
    for (const wn of list) {
      if (wn.hand === 'right') cleanRh.push(wn);
      else cleanLh.push(wn);
    }
  }

  if (options.autoFingering) {
    assignErgonomicFingerings(cleanRh, 'right');
    assignErgonomicFingerings(cleanLh, 'left');
  }

  const finalCombined = [...cleanRh, ...cleanLh].sort(
    (a, b) => a.startSec - b.startSec || a.midi - b.midi
  );

  const songId = (options.id?.trim() || 'pop-imported-score')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .slice(0, 64);

  const songNotes: SongNote[] = finalCombined.map((wn, idx) => ({
    id: `${songId}-${idx}`,
    midi: wn.midi,
    startTime: Number(Math.max(0, wn.startSec).toFixed(4)),
    duration: Number(Math.max(0.025, Math.min(30, wn.durationSec)).toFixed(4)),
    velocity: Number(Math.max(0.1, Math.min(0.98, wn.velocity)).toFixed(3)),
    hand: wn.hand,
    ...(wn.finger !== undefined ? { finger: wn.finger } : {}),
  }));

  const duration = songNotes.reduce((m, n) => Math.max(m, n.startTime + n.duration), 0);
  const difficulty = options.difficulty ?? estimateSongDifficulty(songNotes, duration);
  const genre: SongGenre = options.genre ?? 'pop';
  const title = options.title?.trim() || score.title?.trim() || 'Imported Piano Arrangement';
  const composer = options.composer?.trim() || score.composer?.trim() || 'MuseScore Arrangement';
  const description =
    options.description?.trim() ||
    `Exact two-hand piano arrangement (${songNotes.length} notes${
      options.mergeVocalPartIds.length > 0 ? ', vocal melody woven into right hand' : ''
    }).`;

  return {
    id: songId,
    title,
    composer,
    difficulty,
    genre,
    bpm: targetBpm,
    timeSignature: score.timeSignature,
    duration: Number(duration.toFixed(4)),
    description,
    notes: songNotes,
  };
}
