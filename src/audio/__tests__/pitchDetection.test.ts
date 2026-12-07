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

  it('suppresses decay-tail harmonic ghost notes (+12 / +19) when no new onset occurs', () => {
    const tracker = new PitchTracker(2, 5);
    const c4 = { midi: 60, frequency: 261.63, cents: 0, confidence: 0.92, amplitude: 0.85 };
    const ghostC5 = { midi: 72, frequency: 523.25, cents: 2, confidence: 0.55, amplitude: 0.30 };
    const ghostG5 = { midi: 79, frequency: 783.99, cents: -3, confidence: 0.50, amplitude: 0.25 };

    // Strike C4 with fresh onset
    tracker.update([c4], { hasOnset: true });
    const on = tracker.update([c4], { hasOnset: false });
    expect(on.map((e) => e.midi)).toEqual([60]);

    // While C4 rings out without a new onset, weak harmonic ghosts C5 & G5 appear
    expect(tracker.update([c4, ghostC5, ghostG5], { hasOnset: false })).toEqual([]);
    expect(tracker.update([c4, ghostC5, ghostG5], { hasOnset: false })).toEqual([]);
    expect(tracker.update([c4, ghostC5, ghostG5], { hasOnset: false })).toEqual([]);

    // Now genuinely strike C5 with a fresh onset -> should fire noteon cleanly
    const realC5 = { midi: 72, frequency: 523.25, cents: 0, confidence: 0.88, amplitude: 0.78 };
    tracker.update([c4, realC5], { hasOnset: true });
    const realOn = tracker.update([c4, realC5], { hasOnset: true });
    expect(realOn.map((e) => `${e.type}:${e.midi}`)).toEqual(['noteon:72']);
  });

  it('blocks 20-50ms pre-attack harmonic blips (e.g. B5 arriving 2 frames before E4)', () => {
    const tracker = new PitchTracker(3, 6);
    const preB5 = { midi: 83, frequency: 987.77, cents: 0, confidence: 0.65, amplitude: 0.36 };
    const realE4 = { midi: 64, frequency: 329.63, cents: 0, confidence: 0.90, amplitude: 0.75 };

    // Frames 1-2: B5 (+19) rises first during attack transient
    expect(tracker.update([preB5], { hasOnset: true })).toEqual([]);
    expect(tracker.update([preB5], { hasOnset: false })).toEqual([]);
    // Frames 3-5: real E4 arrives and cancels B5 -> ONLY E4 fires, never B5!
    expect(tracker.update([realE4], { hasOnset: true })).toEqual([]);
    expect(tracker.update([realE4], { hasOnset: false })).toEqual([]);
    const events = tracker.update([realE4], { hasOnset: false });
    expect(events.map((e) => `${e.type}:${e.midi}`)).toEqual(['noteon:64']);
  });
});

describe('audio/pitchDetection — Real-World Phone & Laptop Mic Ghost Rejection', () => {
  const sampleRate = 48000;
  const fftSize = 16384;

  it('rejects E5/B5/E6/G#6 harmonic ghosts when a phone speaker plays E4 with loud h=2..5 overtones', () => {
    // Reproduces phone/laptop speaker bass roll-off: fundamental E4 (64) is weaker than h=2,3,4,5
    const buf = new Float32Array(fftSize);
    const f0 = midiToFrequency(64, 440);
    const speakerHarmonics = [0.22, 0.78, 0.68, 0.55, 0.42, 0.20];
    for (let h = 1; h <= speakerHarmonics.length; h++) {
      const freq = f0 * h;
      const amp = speakerHarmonics[h - 1] * 0.25;
      const omega = (2 * Math.PI * freq) / sampleRate;
      for (let i = 0; i < fftSize; i++) {
        buf[i] += amp * Math.sin(omega * i);
      }
    }

    const mags = computeMagnitudeSpectrum(buf);
    const detected = detectPolyphonicPitches(mags, sampleRate, fftSize, {
      a4Hz: 440,
      minMidi: 36,
      maxMidi: 96,
      sensitivity: 0.55,
    });
    expect(detected.map((d) => d.midi)).toEqual([64]);
  });

  it('handles stiff-string piano inharmonicity and slight detuning without spawning upper ghosts', () => {
    const buf = new Float32Array(fftSize);
    const f0 = midiToFrequency(60, 440) * Math.pow(2, 14 / 1200); // +14 cents sharp
    const B = 0.00032; // acoustic/digital piano string stiffness
    const amps = [1.0, 0.85, 0.52, 0.34, 0.22];
    for (let h = 1; h <= amps.length; h++) {
      const freq = h * f0 * Math.sqrt(1 + B * h * h);
      const omega = (2 * Math.PI * freq) / sampleRate;
      for (let i = 0; i < fftSize; i++) {
        buf[i] += amps[h - 1] * 0.2 * Math.sin(omega * i);
      }
    }

    const mags = computeMagnitudeSpectrum(buf);
    const detected = detectPolyphonicPitches(mags, sampleRate, fftSize, {
      a4Hz: 440,
      minMidi: 36,
      maxMidi: 96,
      sensitivity: 0.55,
    });
    expect(detected.map((d) => d.midi)).toEqual([60]);
  });

  it('prevents sub-octave (octave-down) ghost when low rumble sits an octave below a loud note', () => {
    // Loud C4 (60) + small low rumble right at C3 (48) frequency
    const buf = synthesizePianoSignal([60], sampleRate, fftSize, 0.45);
    const c3Freq = midiToFrequency(48, 440);
    const omega = (2 * Math.PI * c3Freq) / sampleRate;
    for (let i = 0; i < fftSize; i++) {
      buf[i] += 0.055 * Math.sin(omega * i);
    }

    const mags = computeMagnitudeSpectrum(buf);
    const detected = detectPolyphonicPitches(mags, sampleRate, fftSize, {
      a4Hz: 440,
      minMidi: 36,
      maxMidi: 96,
      sensitivity: 0.55,
    });
    expect(detected.map((d) => d.midi)).toEqual([60]);
  });

  it('rejects broadband hammer thump noise and stationary 60Hz hum via noiseProfile subtraction', () => {
    // 1. Deterministic pseudo-random broadband noise (hammer thump / room hiss)
    const noise = new Float32Array(fftSize);
    let seed = 1337;
    for (let i = 0; i < fftSize; i++) {
      seed = (seed * 16807) % 2147483647;
      noise[i] = ((seed / 2147483647) * 2 - 1) * 0.2;
    }
    const noiseMags = computeMagnitudeSpectrum(noise);
    expect(
      detectPolyphonicPitches(noiseMags, sampleRate, fftSize, { sensitivity: 0.65 })
    ).toEqual([]);

    // 2. Stationary 60Hz (B1) + 120Hz (B2) mains hum captured in noiseProfile
    const hum = new Float32Array(fftSize);
    for (let i = 0; i < fftSize; i++) {
      hum[i] =
        0.12 * Math.sin((2 * Math.PI * 60 * i) / sampleRate) +
        0.08 * Math.sin((2 * Math.PI * 120 * i) / sampleRate);
    }
    const humProfile = computeMagnitudeSpectrum(hum);

    // Play A4 (69) over the exact same stationary 60Hz + 120Hz hum
    const pianoWithHum = synthesizePianoSignal([69], sampleRate, fftSize, 0.35);
    for (let i = 0; i < fftSize; i++) {
      pianoWithHum[i] += hum[i];
    }
    const combinedMags = computeMagnitudeSpectrum(pianoWithHum);
    const detected = detectPolyphonicPitches(combinedMags, sampleRate, fftSize, {
      a4Hz: 440,
      minMidi: 28,
      maxMidi: 96,
      sensitivity: 0.55,
      noiseProfile: humProfile,
    });
    expect(detected.map((d) => d.midi)).toEqual([69]);
  });

  it('eliminates 3rd-harmonic (+19) G5 ghost when playing C4 with strong midrange 3rd harmonic', () => {
    // Reproduces playing C4 (60) where h=3 (G5, 784Hz) is almost as loud as C4 (~0.95x),
    // while h=4/h=5 are normal/moderate (so not a full speaker bass-roll-off profile).
    const buf = new Float32Array(fftSize);
    const f0 = midiToFrequency(60, 440);
    const amps = [1.0, 0.72, 0.95, 0.35, 0.18];
    for (let h = 1; h <= amps.length; h++) {
      const freq = f0 * h;
      const omega = (2 * Math.PI * freq) / sampleRate;
      for (let i = 0; i < fftSize; i++) {
        buf[i] += amps[h - 1] * 0.22 * Math.sin(omega * i);
      }
    }

    const mags = computeMagnitudeSpectrum(buf);
    const detected = detectPolyphonicPitches(mags, sampleRate, fftSize, {
      a4Hz: 440,
      minMidi: 36,
      maxMidi: 96,
      sensitivity: 0.55,
    });
    expect(detected.map((d) => d.midi)).toEqual([60]);
  });

  it('eliminates +12 (E4) and +28 (G#5) harmonic ghosts on bass-attenuated E3 (C3-B3 octave)', () => {
    // Reproduces C3-B3 recording where bass fundamental E3 (52) is attenuated (~0.28)
    // while h=2 (E4=64) and h=5 (G#5=80) are strong, and h=4 (E5) is moderate.
    const buf = new Float32Array(fftSize);
    const f0 = midiToFrequency(52, 440);
    const amps = [0.28, 0.72, 0.52, 0.24, 0.65, 0.15];
    for (let h = 1; h <= amps.length; h++) {
      const freq = f0 * h;
      const omega = (2 * Math.PI * freq) / sampleRate;
      for (let i = 0; i < fftSize; i++) {
        buf[i] += amps[h - 1] * 0.22 * Math.sin(omega * i);
      }
    }

    const mags = computeMagnitudeSpectrum(buf);
    const detected = detectPolyphonicPitches(mags, sampleRate, fftSize, {
      a4Hz: 440,
      minMidi: 36,
      maxMidi: 96,
      sensitivity: 0.55,
    });
    expect(detected.map((d) => d.midi)).toEqual([52]);
  });

  it('still detects a genuine simultaneous octave chord (C3 + C4 + E4 + G4)', () => {
    const pcm = synthesizePianoSignal([48, 60, 64, 67], sampleRate, fftSize, 0.48);
    const mags = computeMagnitudeSpectrum(pcm);
    const detected = detectPolyphonicPitches(mags, sampleRate, fftSize, {
      a4Hz: 440,
      minMidi: 36,
      maxMidi: 96,
      sensitivity: 0.60,
    });
    expect(detected.map((d) => d.midi)).toEqual([48, 60, 64, 67]);
  });

  it('rescues bass-attenuated C3 under right-hand C4+E4+G4 without spawning G5/C6 ghosts', () => {
    // Piano Man bar 1: C3 (48) attenuated to 0.35x by laptop mic while C4+E4+G4 ring loudly,
    // plus boosted upper-mid harmonics so C4 (h=3) and G4 (h=2) constructively reinforce G5 (79).
    const buf = new Float32Array(fftSize);
    const addVoice = (midi: number, gain: number, harmAmps: number[]) => {
      const f0 = midiToFrequency(midi, 440);
      for (let h = 1; h <= harmAmps.length; h++) {
        const freq = f0 * h;
        if (freq > sampleRate * 0.45) break;
        const amp = gain * harmAmps[h - 1];
        const omega = (2 * Math.PI * freq) / sampleRate;
        for (let i = 0; i < fftSize; i++) {
          buf[i] += amp * Math.sin(omega * i);
        }
      }
    };

    addVoice(48, 0.055, [0.55, 0.70, 0.45, 0.25, 0.14]); // bass-attenuated C3
    addVoice(60, 0.14, [1.0, 0.70, 0.60, 0.32, 0.18]);   // C4 (h=3 -> G5, h=4 -> C6)
    addVoice(64, 0.12, [1.0, 0.62, 0.38, 0.20, 0.12]);   // E4
    addVoice(67, 0.13, [1.0, 0.72, 0.42, 0.22, 0.12]);   // G4 (h=2 -> G5)

    const mags = computeMagnitudeSpectrum(buf);
    const detected = detectPolyphonicPitches(mags, sampleRate, fftSize, {
      a4Hz: 440,
      minMidi: 36,
      maxMidi: 96,
      sensitivity: 0.55,
    });
    const midis = detected.map((d) => d.midi);
    expect(midis).toContain(48); // C3 bass rescued!
    expect(midis).toContain(60); // C4
    expect(midis).toContain(64); // E4
    expect(midis).toContain(67); // G4
    expect(midis).not.toContain(79); // no G5 dual-parent overtone ghost
    expect(midis).not.toContain(84); // no C6 dual-parent overtone ghost
    expect(midis).not.toContain(59); // no B3 semitone skirt ghost
    expect(midis).not.toContain(63); // no D#4 semitone skirt ghost
  });

  it('blocks ringing G5 decay overtone even when a new bass note F2 triggers global hasOnset', () => {
    // Reproduces Piano Man waltz transition: C4+G4 hold and decay while G5 stays flat (localOnsetRatio=0.95)
    // and appears loud relative to the shrunken decay frame (amplitude=0.78, but low rawAmplitude=0.014).
    // Simultaneously, left hand strikes F2 (41) causing global hasOnset=true.
    const tracker = new PitchTracker(3, 6);
    const c4 = {
      midi: 60, frequency: 261.63, cents: 0, confidence: 0.92,
      amplitude: 0.95, rawAmplitude: 0.085, localOnsetRatio: 3.2,
    };
    const g4 = {
      midi: 67, frequency: 392.0, cents: 0, confidence: 0.90,
      amplitude: 0.88, rawAmplitude: 0.078, localOnsetRatio: 3.0,
    };

    // Establish active C4 + G4 chord
    for (let i = 0; i < 3; i++) {
      tracker.update([c4, g4], { hasOnset: i === 0 });
    }

    // Chord decays, new bass F2 strikes (global hasOnset=true), ringing G5 overtone surfaces with
    // high relative amplitude (0.78) but low rawAmplitude (0.018) and flat localOnsetRatio (0.95).
    const f2Strike = {
      midi: 41, frequency: 87.31, cents: 0, confidence: 0.85,
      amplitude: 0.72, rawAmplitude: 0.045, localOnsetRatio: 4.5,
    };
    const ghostG5 = {
      midi: 79, frequency: 783.99, cents: 1, confidence: 0.65,
      amplitude: 0.78, rawAmplitude: 0.018, localOnsetRatio: 0.95,
    };

    const firedMidis: number[] = [];
    for (let i = 0; i < 6; i++) {
      const evs = tracker.update([f2Strike, ghostG5], { hasOnset: i < 2 });
      for (const ev of evs) {
        if (ev.type === 'noteon') firedMidis.push(ev.midi);
      }
    }

    expect(firedMidis).toContain(41);     // F2 bass fires cleanly
    expect(firedMidis).not.toContain(79); // G5 decay overtone blocked!
  });

  it('rejects adjacent-semitone skirt bleed (D#4 next to D4, B3 next to C4) while allowing real fresh strikes', () => {
    const tracker = new PitchTracker(3, 6);
    const c4 = {
      midi: 60, frequency: 261.63, cents: 0, confidence: 0.95,
      amplitude: 0.95, rawAmplitude: 0.09, localOnsetRatio: 3.5,
    };
    // Establish C4
    for (let i = 0; i < 3; i++) {
      tracker.update([c4], { hasOnset: i === 0 });
    }

    // Weak spectral-bleed B3 (59) appears next to active C4 without a real local strike
    const bleedB3 = {
      midi: 59, frequency: 246.94, cents: 4, confidence: 0.50,
      amplitude: 0.42, rawAmplitude: 0.025, localOnsetRatio: 1.1,
    };
    const bleedEvents: number[] = [];
    for (let i = 0; i < 8; i++) {
      const evs = tracker.update([c4, bleedB3], { hasOnset: false });
      for (const ev of evs) if (ev.type === 'noteon') bleedEvents.push(ev.midi);
    }
    expect(bleedEvents).toEqual([]);

    // Now genuinely strike B3 with strong local onset -> should fire cleanly!
    const realB3 = {
      midi: 59, frequency: 246.94, cents: 0, confidence: 0.88,
      amplitude: 0.85, rawAmplitude: 0.08, localOnsetRatio: 4.2,
    };
    const realEvents: number[] = [];
    for (let i = 0; i < 4; i++) {
      const evs = tracker.update([c4, realB3], { hasOnset: i === 0 });
      for (const ev of evs) if (ev.type === 'noteon') realEvents.push(ev.midi);
    }
    expect(realEvents).toEqual([59]);
  });
});
