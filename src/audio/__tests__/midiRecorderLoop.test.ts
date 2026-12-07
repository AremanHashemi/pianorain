import { describe, expect, it } from 'vitest';
import { BUILTIN_SONGS } from '../../music/songLibrary';
import { midiToFrequency, midiToNoteName } from '../../music/notes';
import type { RecordedNoteEvent } from '../../music/midiParser';
import { refineRecordedPianoTake } from '../postTakeRefiner';

interface GroundTruthNote {
  midi: number;
  startTime: number;
  duration: number;
  velocity: number;
}

/**
 * Deterministic PRNG for reproducible acoustic room noise & felt hammer transients.
 */
function makeRng(seed = 0x51a90c11): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Synthesizes realistic digital-piano-over-speakers + laptop-mic PCM audio from MIDI notes:
 * - Stiff-string inharmonic piano partials (h=1..6) with per-partial decay
 * - Laptop/speaker EQ coloration (bass roll-off < 200Hz, midrange boost 600-1600Hz)
 * - Short broadband felt hammer strike transient (~18ms)
 * - Multi-tap room reverb reflections (~320ms tail)
 * - Stationary room noise (ambient hiss + 60Hz hum + subtle laptop fan/coil whine)
 */
function renderMidiToRoomAudio(
  notes: GroundTruthNote[],
  options: {
    sampleRate?: number;
    leadSilenceSec?: number;
    tailSilenceSec?: number;
    roomNoiseAmp?: number;
    humAmp?: number;
    fanWhineAmp?: number;
    speakerRollOff?: boolean;
  } = {}
): { pcm: Float32Array; sampleRate: number; shiftedNotes: GroundTruthNote[] } {
  const sampleRate = options.sampleRate ?? 48000;
  const lead = options.leadSilenceSec ?? 0.6;
  const tail = options.tailSilenceSec ?? 0.8;
  const roomNoiseAmp = options.roomNoiseAmp ?? 0.0022;
  const humAmp = options.humAmp ?? 0.004;
  const fanWhineAmp = options.fanWhineAmp ?? 0.0018;
  const speakerRollOff = options.speakerRollOff ?? true;

  const shiftedNotes = notes.map((n) => ({
    ...n,
    startTime: n.startTime + lead,
  }));

  const maxEnd = shiftedNotes.reduce((m, n) => Math.max(m, n.startTime + n.duration), lead);
  const totalSec = maxEnd + tail;
  const totalSamples = Math.ceil(totalSec * sampleRate);
  const dry = new Float32Array(totalSamples);
  const rng = makeRng(42);

  const speakerGain = (freqHz: number): number => {
    if (!speakerRollOff) return 1.0;
    // Realistic small speaker + laptop mic curve: bass rolls off below 220Hz, presence bump around 800-1500Hz
    const bassAtten = freqHz < 220 ? Math.max(0.28, Math.pow(freqHz / 220, 1.1)) : 1.0;
    const midBoost =
      freqHz >= 500 && freqHz <= 1800
        ? 1.0 + 0.35 * Math.sin(((freqHz - 500) / 1300) * Math.PI)
        : 1.0;
    return bassAtten * midBoost;
  };

  const baseHarmonicAmps = [1.0, 0.62, 0.38, 0.22, 0.14, 0.08];

  for (const note of shiftedNotes) {
    const f0 = midiToFrequency(note.midi, 440);
    const inharmB = 0.00026 * Math.pow(2, (note.midi - 60) / 18);
    const startIdx = Math.floor(note.startTime * sampleRate);
    const releaseSec = 0.18;
    const noteTotalSamples = Math.floor((note.duration + releaseSec) * sampleRate);
    const holdSamples = Math.floor(note.duration * sampleRate);
    const velGain = 0.16 * Math.max(0.25, Math.min(1, note.velocity));

    // Precompute harmonic parameters
    const partials: Array<{ omega: number; amp: number; decayRate: number }> = [];
    for (let h = 1; h <= baseHarmonicAmps.length; h++) {
      const freq = h * f0 * Math.sqrt(1 + inharmB * h * h);
      if (freq > sampleRate * 0.44) break;
      const amp = velGain * baseHarmonicAmps[h - 1] * speakerGain(freq);
      // Higher partials decay faster, though h=2..3 ring warmly on digital piano
      const decayRate = (0.75 + (h - 1) * 0.45) / sampleRate;
      partials.push({ omega: (2 * Math.PI * freq) / sampleRate, amp, decayRate });
    }

    const attackSamples = Math.floor(0.006 * sampleRate);
    const hammerSamples = Math.floor(0.018 * sampleRate);

    for (let k = 0; k < noteTotalSamples; k++) {
      const idx = startIdx + k;
      if (idx >= totalSamples) break;

      const atkEnv = k < attackSamples ? k / attackSamples : 1.0;
      const relEnv =
        k > holdSamples ? Math.exp(-((k - holdSamples) / (0.045 * sampleRate))) : 1.0;
      const env = atkEnv * relEnv;

      let sample = 0;
      for (let p = 0; p < partials.length; p++) {
        const part = partials[p];
        sample += part.amp * Math.exp(-part.decayRate * k) * Math.sin(part.omega * k);
      }

      // Subtle felt hammer transient on attack
      if (k < hammerSamples) {
        const hEnv = (1 - k / hammerSamples) * velGain * 0.18;
        sample += (rng() * 2 - 1) * hEnv;
      }

      dry[idx] += sample * env;
    }
  }

  // Apply light room reverb (early reflections + diffused tail) + stationary room noise
  const pcm = new Float32Array(totalSamples);
  const taps: Array<[number, number]> = [
    [Math.floor(0.017 * sampleRate), 0.18],
    [Math.floor(0.039 * sampleRate), 0.13],
    [Math.floor(0.078 * sampleRate), 0.09],
    [Math.floor(0.145 * sampleRate), 0.055],
    [Math.floor(0.240 * sampleRate), 0.03],
  ];

  // Stationary room hum (60 Hz + 120 Hz) + subtle laptop coil/fan whine (around F#5 / B5 / A7)
  const w60 = (2 * Math.PI * 60) / sampleRate;
  const w120 = (2 * Math.PI * 120) / sampleRate;
  const wFan1 = (2 * Math.PI * 988) / sampleRate; // ~B5
  const wFan2 = (2 * Math.PI * 3520) / sampleRate; // ~A7

  for (let i = 0; i < totalSamples; i++) {
    let val = dry[i];
    for (let t = 0; t < taps.length; t++) {
      const d = i - taps[t][0];
      if (d >= 0) val += dry[d] * taps[t][1];
    }
    // Stationary noise floor
    val +=
      (rng() * 2 - 1) * roomNoiseAmp +
      humAmp * (Math.sin(w60 * i) + 0.45 * Math.sin(w120 * i)) +
      fanWhineAmp * (Math.sin(wFan1 * i) + 0.65 * Math.sin(wFan2 * i));

    pcm[i] = Math.max(-0.98, Math.min(0.98, val));
  }

  return { pcm, sampleRate, shiftedNotes };
}

interface BenchmarkScore {
  name: string;
  truthCount: number;
  recordedCount: number;
  tp: number;
  fp: number;
  fn: number;
  precision: number;
  recall: number;
  f1: number;
  ghostSummary: string;
}

function evaluateRecording(
  name: string,
  truth: GroundTruthNote[],
  recorded: RecordedNoteEvent[],
  onsetToleranceSec = 0.18
): BenchmarkScore {
  const matchedRec = new Set<number>();
  let tp = 0;

  for (const gt of truth) {
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < recorded.length; i++) {
      if (matchedRec.has(i)) continue;
      const r = recorded[i];
      if (r.midi !== gt.midi) continue;
      const dist = Math.abs(r.startTime - gt.startTime);
      if (dist <= onsetToleranceSec && dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    if (bestIdx !== -1) {
      matchedRec.add(bestIdx);
      tp++;
    }
  }

  const ghosts = recorded.filter((_, i) => !matchedRec.has(i));
  const fp = ghosts.length;
  const fn = truth.length - tp;
  const precision = recorded.length > 0 ? tp / recorded.length : truth.length === 0 ? 1 : 0;
  const recall = truth.length > 0 ? tp / truth.length : 1;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

  const ghostCounts = new Map<string, number>();
  for (const g of ghosts) {
    const label = midiToNoteName(g.midi);
    ghostCounts.set(label, (ghostCounts.get(label) ?? 0) + 1);
  }
  const ghostSummary =
    ghosts.length === 0
      ? 'NONE'
      : Array.from(ghostCounts.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 8)
          .map(([k, v]) => `${k}×${v}`)
          .join(', ');

  return {
    name,
    truthCount: truth.length,
    recordedCount: recorded.length,
    tp,
    fp,
    fn,
    precision: Number((precision * 100).toFixed(1)),
    recall: Number((recall * 100).toFixed(1)),
    f1: Number((f1 * 100).toFixed(1)),
    ghostSummary,
  };
}

describe('Closed-Loop MIDI-to-Audio-to-Recorder Ghost Benchmark', () => {
  it('accurately records repeated C4 strikes and real MIDI songs with minimal ghosting', () => {
    const scenarios: Array<{ name: string; notes: GroundTruthNote[]; minMidi?: number; maxMidi?: number }> = [
      {
        name: 'Repeated C4 (4x)',
        minMidi: 36,
        maxMidi: 96,
        notes: [
          { midi: 60, startTime: 0.0, duration: 1.0, velocity: 0.8 },
          { midi: 60, startTime: 1.8, duration: 1.0, velocity: 0.78 },
          { midi: 60, startTime: 3.6, duration: 1.0, velocity: 0.82 },
          { midi: 60, startTime: 5.4, duration: 1.0, velocity: 0.76 },
        ],
      },
      {
        name: 'Chromatic C4-G4 + C3-G3',
        minMidi: 36,
        maxMidi: 96,
        notes: [60, 61, 62, 63, 64, 65, 66, 67, 48, 49, 50, 51, 52, 53, 54, 55].map((midi, i) => ({
          midi,
          startTime: i * 0.65,
          duration: 0.48,
          velocity: 0.78,
        })),
      },
    ];

    // Add real built-in MIDI song excerpts (Mary Had a Little Lamb, Interstellar, Piano Man)
    for (const [id, label, clipSec] of [
      ['mary-lamb', 'Mary Had a Little Lamb (8s)', 8],
      ['cinematic-interstellar', 'Interstellar Theme (8s)', 8],
      ['classic-piano-man', 'Piano Man Chords (7s)', 7],
    ] as const) {
      const song = BUILTIN_SONGS.find((s) => s.id === id);
      if (song) {
        scenarios.push({
          name: label,
          minMidi: 36,
          maxMidi: 96,
          notes: song.notes
            .filter((n) => n.startTime < clipSec)
            .map((n) => ({
              midi: n.midi,
              startTime: n.startTime,
              duration: Math.min(n.duration, clipSec - n.startTime + 0.3),
              velocity: n.velocity,
            })),
        });
      }
    }

    const results: BenchmarkScore[] = [];
    for (const sc of scenarios) {
      const { pcm, sampleRate, shiftedNotes } = renderMidiToRoomAudio(sc.notes);
      const refined = refineRecordedPianoTake(pcm, sampleRate, [], {
        a4Hz: 440,
        sensitivity: 0.55,
        noiseGateDb: -44,
        minMidi: sc.minMidi,
        maxMidi: sc.maxMidi,
      });
      const score = evaluateRecording(sc.name, shiftedNotes, refined.notes);
      results.push(score);
      if (process.env.DEBUG_LOOP && (score.fp > 0 || score.fn > 0)) {
        console.log(`\n=== DEBUG ${sc.name} ===`);
        console.log(
          'TRUTH:',
          shiftedNotes
            .map((n) => `${midiToNoteName(n.midi)}@${n.startTime.toFixed(2)}(${n.duration.toFixed(2)})`)
            .join(' ')
        );
        console.log(
          'REC  :',
          refined.notes
            .map((n) => `${midiToNoteName(n.midi)}@${n.startTime.toFixed(2)}(${n.duration.toFixed(2)},v${n.velocity.toFixed(2)})`)
            .join(' ')
        );
      }
    }

    console.table(results);

    // Quality targets:
    // 1. Repeated C4: ZERO ghosts, 100% recall!
    const c4Res = results[0];
    expect(c4Res.fp, `Repeated C4 ghosts: ${c4Res.ghostSummary}`).toBe(0);
    expect(c4Res.tp).toBe(4);

    // 2. Chromatic scale across C4-G4 and C3-G3: >= 90% precision & >= 85% recall
    const chromRes = results[1];
    expect(chromRes.precision, `Chromatic ghosts: ${chromRes.ghostSummary}`).toBeGreaterThanOrEqual(90);
    expect(chromRes.recall).toBeGreaterThanOrEqual(85);

    // 3. Real MIDI songs: high precision (minimal ghosting) & strong recall
    for (const songRes of results.slice(2)) {
      expect(songRes.precision, `${songRes.name} ghosts: ${songRes.ghostSummary}`).toBeGreaterThanOrEqual(82);
      expect(songRes.recall, `${songRes.name} recall`).toBeGreaterThanOrEqual(70);
    }
  }, 30000);
});
