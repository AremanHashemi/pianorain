import type { RecordedNoteEvent } from '../music/midiParser';
import { midiToFrequency } from '../music/notes';
import {
  computeMagnitudeSpectrum,
  computeRmsDb,
  detectMultiResolutionPitches,
  detectPolyphonicPitches,
  PitchTracker,
  type DetectedPitch,
} from './pitchDetection';

export interface PostTakeRefineOptions {
  a4Hz?: number;
  sensitivity?: number;
  noiseGateDb?: number;
  minMidi?: number;
  maxMidi?: number;
}

export interface PostTakeRefineResult {
  notes: RecordedNoteEvent[];
  onsetPeaksSec: number[];
  refinedFromAudio: boolean;
}

export interface HandAssignedNote extends RecordedNoteEvent {
  hand: 'left' | 'right';
}

/**
 * Computes log-compressed positive spectral flux onset curve (SuperFlux-inspired)
 * and picks sample-accurate hammer-strike onset peaks using a bidirectional local median threshold.
 */
export function detectOnsetPeaksOffline(
  pcm: Float32Array,
  sampleRate: number,
  noiseGateDb = -46
): number[] {
  const winSize = 2048;
  const hopSize = 512; // ~10.7 ms at 48 kHz
  if (pcm.length < winSize) return [];

  const numFrames = Math.floor((pcm.length - winSize) / hopSize) + 1;
  if (numFrames < 3) return [];

  const flux = new Float32Array(numFrames);
  const frameDb = new Float32Array(numFrames);
  const binHz = sampleRate / winSize;
  const maxBin = Math.min(winSize / 2, Math.ceil(4800 / binHz));

  let prevLogSpec: Float32Array | null = null;

  for (let f = 0; f < numFrames; f++) {
    const start = f * hopSize;
    const slice = pcm.subarray(start, start + winSize);
    frameDb[f] = computeRmsDb(slice).db;

    const spec = computeMagnitudeSpectrum(slice);
    const logSpec = new Float32Array(maxBin);
    let posFlux = 0;
    for (let b = 2; b < maxBin; b++) {
      // Log compression makes soft inner-voice hammer attacks stand out cleanly
      const lv = Math.log1p(spec[b] * 35);
      logSpec[b] = lv;
      if (prevLogSpec) {
        const diff = lv - prevLogSpec[b];
        if (diff > 0) posFlux += diff;
      }
    }
    flux[f] = frameDb[f] >= noiseGateDb - 4 ? posFlux / Math.max(1, maxBin - 2) : 0;
    prevLogSpec = logSpec;
  }

  // Bidirectional adaptive local median threshold (±12 frames ≈ ±128 ms)
  const radius = 12;
  const minPeakGapFrames = Math.max(4, Math.round(0.052 / (hopSize / sampleRate))); // ~52 ms
  const peaksSec: number[] = [];
  let lastPeakFrame = -minPeakGapFrames * 2;

  // Global flux scale for minimum floor
  let maxFlux = 0;
  for (let f = 0; f < numFrames; f++) {
    if (flux[f] > maxFlux) maxFlux = flux[f];
  }
  if (maxFlux < 1e-4) return [];

  const windowVals: number[] = [];
  for (let f = 1; f < numFrames - 1; f++) {
    const val = flux[f];
    if (val <= 0 || val < flux[f - 1] || val < flux[f + 1]) continue;
    if (frameDb[f] < noiseGateDb) continue;

    windowVals.length = 0;
    const lo = Math.max(0, f - radius);
    const hi = Math.min(numFrames - 1, f + radius);
    for (let k = lo; k <= hi; k++) windowVals.push(flux[k]);
    windowVals.sort((a, b) => a - b);
    const median = windowVals[Math.floor(windowVals.length * 0.5)] ?? 0;

    const adaptiveThresh = median * 1.45 + maxFlux * 0.065;
    if (val >= adaptiveThresh) {
      if (f - lastPeakFrame >= minPeakGapFrames) {
        // Center of the first half of the window corresponds to the acoustic attack front
        const attackTimeSec = Math.max(0, (f * hopSize + winSize * 0.25) / sampleRate);
        peaksSec.push(attackTimeSec);
        lastPeakFrame = f;
      } else if (peaksSec.length > 0) {
        const prevFrame = lastPeakFrame;
        if (val > flux[prevFrame]) {
          peaksSec[peaksSec.length - 1] = Math.max(0, (f * hopSize + winSize * 0.25) / sampleRate);
          lastPeakFrame = f;
        }
      }
    }
  }

  return peaksSec;
}

/**
 * Cleans raw or offline-transcribed note lists:
 * - Heals tiny <25ms room-acoustics dropout gaps on the same MIDI key (when not a re-strike)
 * - Strips isolated <45ms low-velocity room-noise blips
 */
export function cleanRecordedNotes(
  notes: ReadonlyArray<RecordedNoteEvent>,
  onsetPeaksSec: ReadonlyArray<number> = []
): RecordedNoteEvent[] {
  if (notes.length === 0) return [];

  const sorted = [...notes]
    .filter((n) => Number.isFinite(n.startTime) && Number.isFinite(n.duration) && n.duration > 0)
    .sort((a, b) => a.startTime - b.startTime || a.midi - b.midi)
    .map((n) => ({ ...n }));

  // Group by MIDI pitch to heal sub-28ms phase-cancellation gaps (unless an onset peak sits inside the gap)
  const byMidi = new Map<number, RecordedNoteEvent[]>();
  for (const n of sorted) {
    const list = byMidi.get(n.midi) ?? [];
    list.push(n);
    byMidi.set(n.midi, list);
  }

  const merged: RecordedNoteEvent[] = [];
  for (const [, list] of byMidi) {
    let cur = list[0];
    for (let i = 1; i < list.length; i++) {
      const next = list[i];
      const curEnd = cur.startTime + cur.duration;
      const gap = next.startTime - curEnd;
      const hasStrikeBetween = onsetPeaksSec.some(
        (p) => p >= curEnd - 0.025 && p <= next.startTime + 0.03
      );

      const isStaleAdjacentTailSplit =
        gap >= -0.015 &&
        gap <= 0.095 &&
        next.duration <= 0.17 &&
        cur.duration >= 0.35 &&
        sorted.some(
          (other) =>
            other.midi !== cur.midi &&
            Math.abs(other.midi - cur.midi) <= 2 &&
            other.startTime >= next.startTime - 0.03 &&
            other.startTime <= next.startTime + 0.14 &&
            other.duration > next.duration * 1.8
        );

      if ((gap >= -0.015 && gap <= 0.028 && !hasStrikeBetween) || isStaleAdjacentTailSplit) {
        const newEnd = Math.max(curEnd, next.startTime + next.duration);
        cur = {
          ...cur,
          duration: newEnd - cur.startTime,
          velocity: Math.max(cur.velocity, next.velocity),
        };
      } else {
        // Prevent overlapping same-pitch notes on rapid re-strikes
        if (curEnd > next.startTime && next.startTime > cur.startTime + 0.03) {
          cur = { ...cur, duration: Math.max(0.035, next.startTime - cur.startTime - 0.005) };
        }
        merged.push(cur);
        cur = next;
      }
    }
    merged.push(cur);
  }

  // Strip ultra-short (<45ms) low-energy noise blips AND short pre-attack/decay harmonic ghosts
  // sitting at +12/+19/+24/+28 above a much longer/stronger lower note sounding at the same time
  const baseFiltered = merged
    .filter((n) => n.duration >= 0.045 || n.velocity >= 0.62)
    .sort((a, b) => a.startTime - b.startTime || a.midi - b.midi);

  const HARMONIC_GHOST_OFFSETS = new Set([12, 19, 24, 28, 31, 36]);
  return baseFiltered.filter((cand) => {
    // Only consider pruning short (< 180ms) harmonic transients
    if (cand.duration >= 0.18) return true;
    for (const lower of baseFiltered) {
      if (lower === cand || lower.midi >= cand.midi) continue;
      const interval = cand.midi - lower.midi;
      if (!HARMONIC_GHOST_OFFSETS.has(interval)) continue;
      const lowerEnd = lower.startTime + lower.duration;
      const candEnd = cand.startTime + cand.duration;
      // Pre-attack Band-2 overtone blip starting up to 165ms before slower Band-1 bass confirmation
      // and vanishing once the bass note locks in, OR weak short overtone blip inside lower note's ring
      const isPreAttackBassOvertone =
        cand.startTime >= lower.startTime - 0.165 &&
        cand.startTime <= lower.startTime + 0.03 &&
        candEnd <= lower.startTime + 0.14;
      const isOverlapOvertone =
        cand.startTime >= lower.startTime - 0.11 &&
        cand.startTime <= lowerEnd + 0.05;
      if ((isPreAttackBassOvertone || isOverlapOvertone) && lower.duration > cand.duration * 1.6) {
        return false;
      }
    }
    return true;
  });
}

/**
 * Pass-2 Studio Refiner:
 * Non-causal offline transcription pass over the recorded mono PCM audio buffer.
 * Combines bidirectional SuperFlux onset peak picking, ambient noise profiling from the
 * quietest frames of the take, multi-resolution whitened STFT, and exact attack-envelope
 * velocity measurement.
 */
export function refineRecordedPianoTake(
  pcm: Float32Array,
  sampleRate: number,
  liveDraftNotes: ReadonlyArray<RecordedNoteEvent> = [],
  options: PostTakeRefineOptions = {}
): PostTakeRefineResult {
  const a4Hz = options.a4Hz ?? 440;
  const sensitivity = options.sensitivity ?? 0.58;
  const minMidi = options.minMidi ?? 24;
  const maxMidi = options.maxMidi ?? 105;

  if (!pcm || pcm.length < 4096 || !Number.isFinite(sampleRate) || sampleRate < 8000) {
    return {
      notes: cleanRecordedNotes(liveDraftNotes),
      onsetPeaksSec: [],
      refinedFromAudio: false,
    };
  }

  // 1. Estimate ambient noise floor from the quietest 3% of frames in the take.
  //    Using p03 instead of p15 prevents continuous music (>85% active audio) from
  //    inflating the noise gate into musical sustain/soft-note levels.
  const hopSize = 1024; // ~21.3 ms at 48 kHz
  const dtMs = (hopSize / sampleRate) * 1000;
  const frameDbs: Array<{ start: number; db: number }> = [];
  for (let pos = 0; pos + 2048 <= pcm.length; pos += 2048) {
    frameDbs.push({ start: pos, db: computeRmsDb(pcm.subarray(pos, pos + 2048)).db });
  }
  frameDbs.sort((a, b) => a.db - b.db);

  const quietCount = Math.max(1, Math.floor(frameDbs.length * 0.03));
  const p03Db = frameDbs[quietCount - 1]?.db ?? -58;
  const hasTrueQuietFloor = p03Db < -36;
  const ambientGateDb = hasTrueQuietFloor ? p03Db + 5 : -46;
  const effectiveGateDb =
    options.noiseGateDb !== undefined
      ? Math.max(options.noiseGateDb - 2, Math.min(options.noiseGateDb + 6, ambientGateDb))
      : Math.max(-56, Math.min(-34, ambientGateDb));

  let bassNoiseProfile: Float32Array | null = null;
  let midNoiseProfile: Float32Array | null = null;
  let fastNoiseProfile: Float32Array | null = null;
  if (pcm.length >= 16384 && hasTrueQuietFloor && p03Db < effectiveGateDb - 2) {
    // Capture stationary room-noise profiles for all 3 STFT bands from a contiguous quiet span
    const quietCeilingDb = p03Db + 3.5;
    for (let start = 0; start + 16384 <= pcm.length; start += 2048) {
      let allQuiet = true;
      for (let sub = start; sub < start + 16384; sub += 2048) {
        if (computeRmsDb(pcm.subarray(sub, sub + 2048)).db > quietCeilingDb) {
          allQuiet = false;
          break;
        }
      }
      if (allQuiet) {
        bassNoiseProfile = computeMagnitudeSpectrum(pcm.subarray(start, start + 16384));
        midNoiseProfile = computeMagnitudeSpectrum(pcm.subarray(start, start + 4096));
        fastNoiseProfile = computeMagnitudeSpectrum(pcm.subarray(start, start + 2048));
        break;
      }
    }
  }

  // 2. Detect bidirectional onset peaks across the full take
  const onsetPeaksSec = detectOnsetPeaksOffline(pcm, sampleRate, effectiveGateDb);

  // 3. Step through the entire PCM take deterministically with Multi-Resolution STFT + PitchTracker
  const tracker = new PitchTracker(2, 4);
  const openNotes = new Map<number, { startTimeSec: number; peakAmp: number }>();
  const rawNotes: RecordedNoteEvent[] = [];

  let prevFastSpec: Float32Array | null = null;
  let prevMidSpec: Float32Array | null = null;
  let prevBassSpec: Float32Array | null = null;
  let cachedBassSlice: Float32Array | null = null;

  const updateEma = (prev: Float32Array | null, next: Float32Array, alpha: number) => {
    if (!prev || prev.length !== next.length) return new Float32Array(next);
    for (let i = 0; i < next.length; i++) {
      prev[i] = prev[i] * (1 - alpha) + next[i] * alpha;
    }
    return prev;
  };

  let hopIdx = 0;
  for (let endSample = 2048; endSample <= pcm.length; endSample += hopSize) {
    hopIdx++;
    const centerTimeSec = (endSample - 1024) / sampleRate;
    const timestampMs = centerTimeSec * 1000;

    const samples2048 = pcm.subarray(endSample - 2048, endSample);
    const { db, rms } = computeRmsDb(samples2048);

    const nearOnsetPeak = onsetPeaksSec.some((p) => Math.abs(p - centerTimeSec) <= 0.045);

    let detected: DetectedPitch[] = [];
    let hasOnset = nearOnsetPeak;

    if (db >= effectiveGateDb) {
      if (endSample >= 4096) {
        const samples4096 = pcm.subarray(endSample - 4096, endSample);
        if (endSample >= 16384) {
          cachedBassSlice = pcm.subarray(endSample - 16384, endSample);
        }
        const bassInput = cachedBassSlice ?? samples4096;

        const multi = detectMultiResolutionPitches(
          {
            samples2048,
            samples4096,
            samples16384: bassInput,
            sampleRate,
          },
          {
            a4Hz,
            minMidi,
            maxMidi,
            maxNotes: 6,
            sensitivity,
            spectralWhitening: true,
            bassNoiseProfile:
              bassNoiseProfile && bassNoiseProfile.length * 2 === bassInput.length
                ? bassNoiseProfile
                : null,
            midNoiseProfile,
            fastNoiseProfile,
            prevFastSpec,
            prevMidSpec,
            prevBassSpec,
          }
        );

        detected = multi.detected;
        if (multi.fastFlux > 0.14) hasOnset = true;

        prevFastSpec = updateEma(prevFastSpec, multi.fastSpec, 0.3);
        prevMidSpec = updateEma(prevMidSpec, multi.midSpec, 0.3);
        prevBassSpec = updateEma(prevBassSpec, multi.bassSpec, 0.25);
      } else {
        const spec2k = computeMagnitudeSpectrum(samples2048);
        detected = detectPolyphonicPitches(spec2k, sampleRate, 2048, {
          a4Hz,
          minMidi: Math.max(minMidi, 48),
          maxMidi,
          maxNotes: 5,
          sensitivity,
          spectralWhitening: true,
          prevMagnitudes: prevFastSpec,
        });
        prevFastSpec = updateEma(prevFastSpec, spec2k, 0.3);
      }
    } else {
      // Decay short-term spectral baselines during silent gaps so repeated strikes show crisp onset ratios
      if (prevFastSpec) for (let i = 0; i < prevFastSpec.length; i++) prevFastSpec[i] *= 0.65;
      if (prevMidSpec) for (let i = 0; i < prevMidSpec.length; i++) prevMidSpec[i] *= 0.65;
      if (prevBassSpec) for (let i = 0; i < prevBassSpec.length; i++) prevBassSpec[i] *= 0.65;
    }

    const events = tracker.update(detected, {
      hasOnset,
      timestampMs,
      dtMs,
    });

    const hasSameFrameRestrike = new Set<number>();
    for (const ev of events) {
      if (ev.type === 'noteon') hasSameFrameRestrike.add(ev.midi);
    }

    for (const ev of events) {
      if (ev.type === 'noteon') {
        let startSec = Math.max(0, (ev.onsetTimestampMs ?? timestampMs) / 1000);
        // Snap onset cleanly to nearest SuperFlux hammer attack peak within ±52ms
        let bestPeakDist = 0.052;
        for (const p of onsetPeaksSec) {
          const dist = Math.abs(p - startSec);
          if (dist < bestPeakDist) {
            bestPeakDist = dist;
            startSec = p;
          }
        }
        const rmsVel = Math.min(1, Math.pow(Math.min(1, rms * 5.2), 0.65));
        const blendedVel = Math.max(0.24, Math.min(0.98, ev.velocity * 0.55 + rmsVel * 0.45));
        openNotes.set(ev.midi, { startTimeSec: startSec, peakAmp: blendedVel });
      } else if (ev.type === 'noteoff') {
        const started = openNotes.get(ev.midi);
        if (started) {
          openNotes.delete(ev.midi);
          const isRestrike = hasSameFrameRestrike.has(ev.midi);
          const releaseCompSec = isRestrike ? 0.01 : ((4 * 16.67) / 1000) * 0.6;
          const endSec = Math.max(started.startTimeSec + 0.045, centerTimeSec - releaseCompSec);
          rawNotes.push({
            midi: ev.midi,
            startTime: started.startTimeSec,
            duration: endSec - started.startTimeSec,
            velocity: started.peakAmp,
          });
        }
      }
    }
  }

  // Flush any notes still ringing at the end of the PCM buffer
  const totalSec = pcm.length / sampleRate;
  for (const [midi, started] of openNotes) {
    rawNotes.push({
      midi,
      startTime: started.startTimeSec,
      duration: Math.max(0.08, totalSec - started.startTimeSec),
      velocity: started.peakAmp,
    });
  }

  // 4. Measure true attack-window partial energy for velocity refinement on each extracted note
  for (const n of rawNotes) {
    const attackStart = Math.max(0, Math.floor(n.startTime * sampleRate));
    const attackEnd = Math.min(pcm.length, attackStart + 2048);
    if (attackEnd - attackStart >= 1024) {
      const attackSlice = pcm.subarray(attackStart, attackEnd);
      const { rms } = computeRmsDb(attackSlice);
      // Weight slightly by pitch register (high piano strings carry lower raw RMS than bass strings)
      const f0 = midiToFrequency(n.midi, a4Hz);
      const registerComp = f0 > 523 ? 1.18 : f0 < 130 ? 0.88 : 1.0;
      const measuredVel = Math.max(
        0.22,
        Math.min(0.98, Math.pow(Math.min(1, rms * 5.0 * registerComp), 0.6))
      );
      n.velocity = Number((n.velocity * 0.45 + measuredVel * 0.55).toFixed(3));
    }
  }

  const cleaned = cleanRecordedNotes(rawNotes, onsetPeaksSec);

  // If the PCM buffer was silent or failed to extract anything while live draft notes exist, keep cleaned draft
  if (cleaned.length === 0 && liveDraftNotes.length > 0) {
    return {
      notes: cleanRecordedNotes(liveDraftNotes, onsetPeaksSec),
      onsetPeaksSec,
      refinedFromAudio: false,
    };
  }

  return {
    notes: cleaned,
    onsetPeaksSec,
    refinedFromAudio: true,
  };
}

/**
 * Continuity-aware Left-Hand / Right-Hand voice stream separation:
 * Splits wide two-hand chords (> 14 semitones) at their largest internal interval gap,
 * and tracks running LH/RH pitch centroids so melodies crossing below Middle C4 stay
 * in the correct hand lane instead of flipping abruptly at MIDI 60.
 */
export function assignHandsToRecordedNotes(
  notes: ReadonlyArray<RecordedNoteEvent>
): HandAssignedNote[] {
  if (notes.length === 0) return [];

  const sorted = [...notes].sort((a, b) => a.startTime - b.startTime || a.midi - b.midi);
  const result: HandAssignedNote[] = [];

  // Group simultaneous or near-simultaneous notes (within 38ms) into chord clusters
  const clusters: RecordedNoteEvent[][] = [];
  for (const n of sorted) {
    const lastCluster = clusters[clusters.length - 1];
    if (lastCluster && n.startTime - lastCluster[0].startTime <= 0.038) {
      lastCluster.push(n);
    } else {
      clusters.push([n]);
    }
  }

  let lhCentroid = 48; // C3
  let rhCentroid = 65; // F4

  for (const cluster of clusters) {
    cluster.sort((a, b) => a.midi - b.midi);
    const span = cluster[cluster.length - 1].midi - cluster[0].midi;

    // Two-hand cluster: span wider than a human single-hand 9th/10th (> 15 semitones)
    if (cluster.length >= 2 && span > 15) {
      let bestSplitIdx = 1;
      let largestGap = -1;
      for (let i = 1; i < cluster.length; i++) {
        const gap = cluster[i].midi - cluster[i - 1].midi;
        if (gap > largestGap) {
          largestGap = gap;
          bestSplitIdx = i;
        }
      }

      const leftPart = cluster.slice(0, bestSplitIdx);
      const rightPart = cluster.slice(bestSplitIdx);

      const leftMean = leftPart.reduce((s, n) => s + n.midi, 0) / leftPart.length;
      const rightMean = rightPart.reduce((s, n) => s + n.midi, 0) / rightPart.length;
      lhCentroid = lhCentroid * 0.65 + leftMean * 0.35;
      rhCentroid = rhCentroid * 0.65 + rightMean * 0.35;

      for (const n of leftPart) result.push({ ...n, hand: 'left' });
      for (const n of rightPart) result.push({ ...n, hand: 'right' });
      continue;
    }

    // Single-hand cluster or melody note: assign to closer hand stream with natural register priors
    const meanMidi = cluster.reduce((s, n) => s + n.midi, 0) / cluster.length;
    let hand: 'left' | 'right';
    if (meanMidi < 47) {
      hand = 'left';
    } else if (meanMidi > 69) {
      hand = 'right';
    } else {
      const distLh = Math.abs(meanMidi - lhCentroid);
      const distRh = Math.abs(meanMidi - rhCentroid);
      hand = distRh <= distLh + 1.5 ? 'right' : 'left';
    }

    if (hand === 'left') {
      lhCentroid = Math.min(58, lhCentroid * 0.72 + meanMidi * 0.28);
    } else {
      rhCentroid = Math.max(55, rhCentroid * 0.72 + meanMidi * 0.28);
    }

    for (const n of cluster) {
      result.push({ ...n, hand });
    }
  }

  return result.sort((a, b) => a.startTime - b.startTime || a.midi - b.midi);
}

/**
 * Non-destructive rhythmic quantization towards a musical beat subdivision grid.
 * strength = 0 keeps exact human timing; 0.5 tightens by 50%; 1.0 snaps to exact 16th notes.
 */
export function quantizeRecordedNotes(
  notes: ReadonlyArray<RecordedNoteEvent>,
  bpm: number,
  strength: number,
  subdivisionsPerBeat = 4
): RecordedNoteEvent[] {
  const clampedStrength = Math.max(0, Math.min(1, strength));
  if (notes.length === 0 || clampedStrength <= 0.001) {
    return notes.map((n) => ({ ...n }));
  }

  const safeBpm = Math.max(30, Math.min(260, bpm));
  const gridSec = 60 / safeBpm / Math.max(1, subdivisionsPerBeat);

  const sorted = [...notes].sort((a, b) => a.startTime - b.startTime || a.midi - b.midi);
  const anchor = sorted[0].startTime;

  const quantized = sorted.map((n) => {
    const rel = n.startTime - anchor;
    const snappedRel = Math.round(rel / gridSec) * gridSec;
    const blendedRel = rel + (snappedRel - rel) * clampedStrength;
    return {
      ...n,
      startTime: Math.max(0, anchor + blendedRel),
    };
  });

  // Prevent repeated notes on the same key from overlapping after grid snap
  const lastByMidi = new Map<number, RecordedNoteEvent>();
  for (const n of quantized) {
    const prev = lastByMidi.get(n.midi);
    if (prev && prev.startTime + prev.duration > n.startTime) {
      if (n.startTime > prev.startTime + 0.02) {
        prev.duration = Math.max(0.03, n.startTime - prev.startTime - 0.005);
      } else {
        n.startTime = prev.startTime + Math.min(prev.duration, gridSec * 0.5);
      }
    }
    lastByMidi.set(n.midi, n);
  }

  return quantized.sort((a, b) => a.startTime - b.startTime || a.midi - b.midi);
}

/**
 * Executes Pass-2 Studio Refinement inside a background Web Worker when available
 * (falling back cleanly to non-blocking microtask execution in test/non-worker environments).
 */
export function runPostTakeRefinerAsync(
  pcm: Float32Array,
  sampleRate: number,
  liveDraftNotes: ReadonlyArray<RecordedNoteEvent>,
  options: PostTakeRefineOptions = {}
): Promise<PostTakeRefineResult> {
  if (typeof Worker !== 'undefined') {
    try {
      return new Promise((resolve) => {
        const worker = new Worker(new URL('./postTakeRefiner.worker.ts', import.meta.url), {
          type: 'module',
        });

        const pcmCopy = new Float32Array(pcm);
        const finish = (res: PostTakeRefineResult) => {
          worker.terminate();
          resolve(res);
        };

        worker.onmessage = (ev: MessageEvent<PostTakeRefineResult>) => {
          finish(ev.data);
        };
        worker.onerror = () => {
          finish(refineRecordedPianoTake(pcm, sampleRate, liveDraftNotes, options));
        };

        worker.postMessage(
          {
            pcm: pcmCopy,
            sampleRate,
            liveDraftNotes: [...liveDraftNotes],
            options,
          },
          [pcmCopy.buffer]
        );
      });
    } catch {
      // Fall through to async direct execution
    }
  }

  return Promise.resolve().then(() =>
    refineRecordedPianoTake(pcm, sampleRate, liveDraftNotes, options)
  );
}
