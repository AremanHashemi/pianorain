import { describe, expect, it } from 'vitest';
import { midiToFrequency } from '../../music/notes';
import {
  computeMagnitudeSpectrum,
  detectMultiResolutionPitches,
  detectPolyphonicPitches,
  PitchTracker,
  whitenMagnitudeSpectrum,
} from '../pitchDetection';
import {
  assignHandsToRecordedNotes,
  cleanRecordedNotes,
  detectOnsetPeaksOffline,
  quantizeRecordedNotes,
  refineRecordedPianoTake,
} from '../postTakeRefiner';

function renderStretchedNotePcm(
  target: Float32Array,
  startSample: number,
  durationSamples: number,
  midi: number,
  sampleRate: number,
  gain = 0.28,
  inharmonicityB = 0.00025
): void {
  const f0 = midiToFrequency(midi, 440);
  const partials = [1.0, 0.65, 0.42, 0.25, 0.16, 0.10];
  const endSample = Math.min(target.length, startSample + durationSamples);
  const attackSamples = Math.max(1, Math.floor(0.006 * sampleRate));

  for (let h = 1; h <= partials.length; h++) {
    const fh = h * f0 * Math.sqrt(1 + inharmonicityB * h * h);
    if (fh >= sampleRate * 0.45) break;
    const omega = (2 * Math.PI * fh) / sampleRate;
    const hAmp = gain * partials[h - 1];

    for (let i = startSample; i < endSample; i++) {
      const local = i - startSample;
      const attack = Math.min(1, local / attackSamples);
      const decay = Math.exp((-local / sampleRate) * (2.4 + h * 0.4));
      target[i] += hAmp * attack * decay * Math.sin(omega * local);
    }
  }
}

describe('Dual-Pass Piano Detection & Post-Take Studio Refiner', () => {
  const sampleRate = 48000;

  it('handles high upright-piano string inharmonicity (B = 0.0009) and Klapuri spectral whitening cleanly', () => {
    const fftSize = 16384;
    const pcm = new Float32Array(fftSize);
    // C5 (MIDI 72) with strong stiff-string dispersion stretching upper partials +35..+50 cents sharp
    renderStretchedNotePcm(pcm, 0, fftSize, 72, sampleRate, 0.32, 0.0009);

    const mags = computeMagnitudeSpectrum(pcm);
    const whitened = whitenMagnitudeSpectrum(mags, sampleRate, fftSize);
    expect(whitened.length).toBe(mags.length);

    const detected = detectPolyphonicPitches(mags, sampleRate, fftSize, {
      a4Hz: 440,
      minMidi: 24,
      maxMidi: 105,
      sensitivity: 0.58,
      spectralWhitening: true,
    });
    expect(detected.map((d) => d.midi)).toEqual([72]);
  });

  it('fuses 2048/4096/16384 multi-resolution windows and gates stale 341ms bass tails when released', () => {
    const full16k = new Float32Array(16384);
    // Simultaneous A2 (45) + E4 (64) + C6 (84)
    renderStretchedNotePcm(full16k, 0, 16384, 45, sampleRate, 0.24, 0.0002);
    renderStretchedNotePcm(full16k, 0, 16384, 64, sampleRate, 0.22, 0.0003);
    renderStretchedNotePcm(full16k, 0, 16384, 84, sampleRate, 0.20, 0.0008);

    const liveRes = detectMultiResolutionPitches(
      {
        samples2048: full16k.subarray(16384 - 2048),
        samples4096: full16k.subarray(16384 - 4096),
        samples16384: full16k,
        sampleRate,
      },
      { minMidi: 24, maxMidi: 105, sensitivity: 0.62, spectralWhitening: true }
    );
    expect(liveRes.detected.map((d) => d.midi)).toEqual([45, 64, 84]);

    // Simulate user releasing A2 90ms ago: A2 is still loud inside the first 250ms of the 16k buffer,
    // while the latest 4096 samples contain ONLY E4 + C6. A2 must be gated off immediately!
    const released16k = new Float32Array(16384);
    renderStretchedNotePcm(released16k, 0, 12000, 45, sampleRate, 0.30, 0.0002); // ended before last 4096 samples!
    renderStretchedNotePcm(released16k, 0, 16384, 64, sampleRate, 0.22, 0.0003);
    renderStretchedNotePcm(released16k, 0, 16384, 84, sampleRate, 0.20, 0.0008);

    const gatedRes = detectMultiResolutionPitches(
      {
        samples2048: released16k.subarray(16384 - 2048),
        samples4096: released16k.subarray(16384 - 4096),
        samples16384: released16k,
        sampleRate,
      },
      { minMidi: 24, maxMidi: 105, sensitivity: 0.62, spectralWhitening: true }
    );
    expect(gatedRes.detected.map((d) => d.midi)).toEqual([64, 84]);
  });

  it('re-triggers repeated strikes of the same key and back-dates onset timestamps in PitchTracker', () => {
    const tracker = new PitchTracker(3, 6);

    // Strike 1 at t = 100ms (21.3ms AudioWorklet hops)
    const strike1 = {
      midi: 60,
      frequency: 261.63,
      cents: 0,
      confidence: 0.94,
      amplitude: 0.9,
      rawAmplitude: 0.12,
      localOnsetRatio: 3.8,
    };

    let firstNoteOnTs: number | undefined;
    for (let h = 0; h < 4; h++) {
      const evs = tracker.update([strike1], {
        hasOnset: h === 0,
        timestampMs: 100 + h * 21.33,
        dtMs: 21.33,
      });
      for (const e of evs) {
        if (e.type === 'noteon') firstNoteOnTs = e.onsetTimestampMs;
      }
    }
    // Back-dated to the initial transient at t = 100ms (not confirmation at 142ms!)
    expect(firstNoteOnTs).toBe(100);

    // Decay into valley while key is still ringing (t = 185..250ms)
    const decaying = {
      ...strike1,
      amplitude: 0.42,
      rawAmplitude: 0.045,
      localOnsetRatio: 0.92,
    };
    for (let h = 0; h < 4; h++) {
      expect(
        tracker.update([decaying], {
          hasOnset: false,
          timestampMs: 185 + h * 21.33,
          dtMs: 21.33,
        })
      ).toEqual([]);
    }

    // Strike 2 on the SAME C4 key at t = 280ms without ever dropping to silence!
    const strike2 = {
      ...strike1,
      amplitude: 0.88,
      rawAmplitude: 0.115,
      localOnsetRatio: 2.6,
    };
    const restrikeEvents = tracker.update([strike2], {
      hasOnset: true,
      timestampMs: 280,
      dtMs: 21.33,
    });

    expect(restrikeEvents.map((e) => e.type)).toEqual(['noteoff', 'noteon']);
    expect(restrikeEvents[1].onsetTimestampMs).toBe(280);
  });

  it('transcribes repeated notes and chords accurately in Pass-2 offline PCM Studio Refiner', () => {
    // 1.5-second recording at 48 kHz:
    // 0.12s: C4 (60), 0.45s: repeated C4 (60), 0.82s: E4 (64) + G4 (67) dyad
    const totalSamples = Math.floor(1.5 * sampleRate);
    const pcm = new Float32Array(totalSamples);

    renderStretchedNotePcm(pcm, Math.floor(0.12 * sampleRate), Math.floor(0.28 * sampleRate), 60, sampleRate, 0.32);
    renderStretchedNotePcm(pcm, Math.floor(0.45 * sampleRate), Math.floor(0.30 * sampleRate), 60, sampleRate, 0.34);
    renderStretchedNotePcm(pcm, Math.floor(0.82 * sampleRate), Math.floor(0.45 * sampleRate), 64, sampleRate, 0.28);
    renderStretchedNotePcm(pcm, Math.floor(0.82 * sampleRate), Math.floor(0.45 * sampleRate), 67, sampleRate, 0.28);

    const peaks = detectOnsetPeaksOffline(pcm, sampleRate, -48);
    expect(peaks.length).toBeGreaterThanOrEqual(3);

    const refined = refineRecordedPianoTake(pcm, sampleRate, [], {
      a4Hz: 440,
      sensitivity: 0.62,
      noiseGateDb: -48,
    });

    expect(refined.refinedFromAudio).toBe(true);
    const c4Notes = refined.notes.filter((n) => n.midi === 60);
    // Must detect TWO distinct C4 notes (not merged into one!)
    expect(c4Notes.length).toBe(2);
    expect(Math.abs(c4Notes[0].startTime - 0.12)).toBeLessThan(0.06);
    expect(Math.abs(c4Notes[1].startTime - 0.45)).toBeLessThan(0.06);

    const chordMidis = refined.notes
      .filter((n) => n.startTime >= 0.74)
      .map((n) => n.midi)
      .sort((a, b) => a - b);
    expect(chordMidis).toContain(64);
    expect(chordMidis).toContain(67);
  });

  it('separates LH/RH voice streams intelligently and quantizes without overlapping repeated keys', () => {
    // Wide two-hand chord (C3 + E4 + G4) followed by RH melody dipping below Middle C4 to A3 (57)
    const raw = [
      { midi: 48, startTime: 0.0, duration: 0.8, velocity: 0.7 },
      { midi: 64, startTime: 0.01, duration: 0.4, velocity: 0.8 },
      { midi: 67, startTime: 0.01, duration: 0.4, velocity: 0.8 },
      { midi: 62, startTime: 0.42, duration: 0.2, velocity: 0.75 },
      { midi: 60, startTime: 0.63, duration: 0.2, velocity: 0.75 },
      { midi: 57, startTime: 0.84, duration: 0.3, velocity: 0.75 }, // A3 melody dip!
    ];

    const assigned = assignHandsToRecordedNotes(raw);
    const c3 = assigned.find((n) => n.midi === 48);
    const a3Dip = assigned.find((n) => n.midi === 57);
    expect(c3?.hand).toBe('left');
    // Unlike naive midi >= 60 split, voice-stream tracking keeps A3 in the Right Hand melody!
    expect(a3Dip?.hand).toBe('right');

    // Quantize slightly jittered 120 BPM 16th-note repeats (0.125s grid)
    const jitteredRepeats = cleanRecordedNotes([
      { midi: 60, startTime: 0.0, duration: 0.14, velocity: 0.8 },
      { midi: 60, startTime: 0.132, duration: 0.14, velocity: 0.8 },
      { midi: 60, startTime: 0.01, duration: 0.02, velocity: 0.3 }, // <45ms noise blip stripped
    ]);
    expect(jitteredRepeats.length).toBe(2);

    const snapped = quantizeRecordedNotes(jitteredRepeats, 120, 1.0, 4);
    expect(snapped[0].startTime).toBeCloseTo(0, 4);
    expect(snapped[1].startTime).toBeCloseTo(0.125, 4);
    expect(snapped[0].startTime + snapped[0].duration).toBeLessThanOrEqual(snapped[1].startTime);
  });
});
