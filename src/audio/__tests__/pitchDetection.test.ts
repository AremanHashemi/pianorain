import { describe, expect, it } from 'vitest';
import {
  computeMagnitudeSpectrum,
  detectMonophonicPitch,
  detectPolyphonicPitches,
  PitchTracker,
} from '../pitchDetection';
import { midiToFrequency } from '../../music/notes';

/**
 * Generates a realistic synthetic digital-piano PCM waveform with harmonic overtones.
 */
function synthesizePianoSignal(
  midis: number[],
  sampleRate = 48000,
  length = 16384,
  amplitude = 0.25
): Float32Array {
  const buf = new Float32Array(length);
  const harmonicAmps = [1.0, 0.55, 0.30, 0.16, 0.08];
  const perNoteAmp = amplitude / Math.max(1, midis.length);

  for (const midi of midis) {
    const f0 = midiToFrequency(midi, 440);
    for (let h = 1; h <= harmonicAmps.length; h++) {
      const freq = f0 * h;
      if (freq > sampleRate * 0.45) break;
      const amp = perNoteAmp * harmonicAmps[h - 1];
      const omega = (2 * Math.PI * freq) / sampleRate;
      for (let i = 0; i < length; i++) {
        buf[i] += amp * Math.sin(omega * i);
      }
    }
  }
  return buf;
}

describe('audio/pitchDetection — Monophonic YIN', () => {
  const sampleRate = 48000;

  it('rejects silence below noise gate', () => {
    const silence = new Float32Array(4096);
    expect(detectMonophonicPitch(silence, sampleRate)).toBeNull();
  });

  it.each([
    { name: 'C2', midi: 36 },
    { name: 'A3', midi: 57 },
    { name: 'C4 (Middle C)', midi: 60 },
    { name: 'A4 (440Hz)', midi: 69 },
    { name: 'F#5', midi: 78 },
    { name: 'C7', midi: 96 },
  ])('accurately detects single piano note $name (MIDI $midi)', ({ midi }) => {
    const pcm = synthesizePianoSignal([midi], sampleRate, 4096, 0.35);
    const result = detectMonophonicPitch(pcm, sampleRate, { a4Hz: 440, noiseGateDb: -50 });
    expect(result).not.toBeNull();
    expect(result!.midi).toBe(midi);
    expect(Math.abs(result!.cents)).toBeLessThanOrEqual(5);
    expect(result!.confidence).toBeGreaterThan(0.8);
  });
});

describe('audio/pitchDetection — Polyphonic Harmonic Cancellation', () => {
  const sampleRate = 48000;
  const fftSize = 16384;

  it('detects C Major triad (C4-E4-G4) without ghost octave false positives', () => {
    const pcm = synthesizePianoSignal([60, 64, 67], sampleRate, fftSize, 0.45);
    const mags = computeMagnitudeSpectrum(pcm);
    const detected = detectPolyphonicPitches(mags, sampleRate, fftSize, {
      a4Hz: 440,
      sensitivity: 0.68,
    });
    const midis = detected.map((d) => d.midi);
    expect(midis).toEqual([60, 64, 67]);
  });

  it('detects 4-note Fmaj7 chord (F3-A3-C4-E4) cleanly', () => {
    const pcm = synthesizePianoSignal([53, 57, 60, 64], sampleRate, fftSize, 0.45);
    const mags = computeMagnitudeSpectrum(pcm);
    const detected = detectPolyphonicPitches(mags, sampleRate, fftSize, {
      a4Hz: 440,
      sensitivity: 0.72,
    });
    const midis = detected.map((d) => d.midi);
    expect(midis).toEqual([53, 57, 60, 64]);
  });

  it('detects A Minor triad (A3-C4-E4) accurately', () => {
    const pcm = synthesizePianoSignal([57, 60, 64], sampleRate, fftSize, 0.45);
    const mags = computeMagnitudeSpectrum(pcm);
    const detected = detectPolyphonicPitches(mags, sampleRate, fftSize, {
      a4Hz: 440,
      sensitivity: 0.68,
    });
    expect(detected.map((d) => d.midi)).toEqual([57, 60, 64]);
  });
});

describe('audio/PitchTracker debounce & hysteresis', () => {
  it('requires onsetFrames before noteon and releaseFrames before noteoff', () => {
    const tracker = new PitchTracker(2, 3);
    const c4 = [{ midi: 60, frequency: 261.63, cents: 0, confidence: 0.95, amplitude: 0.7 }];

    // Frame 1: not active yet
    expect(tracker.update(c4)).toEqual([]);
    // Frame 2: triggers noteon
    const onEvents = tracker.update(c4);
    expect(onEvents.length).toBe(1);
    expect(onEvents[0].type).toBe('noteon');
    expect(onEvents[0].midi).toBe(60);

    // 2 empty frames: still held (hysteresis)
    expect(tracker.update([])).toEqual([]);
    expect(tracker.update([])).toEqual([]);

    // 3rd empty frame: releases noteoff
    const offEvents = tracker.update([]);
    expect(offEvents.length).toBe(1);
    expect(offEvents[0].type).toBe('noteoff');
    expect(offEvents[0].midi).toBe(60);
  });
});
