import { frequencyToMidiCents, midiToFrequency } from '../music/notes';

export interface DetectedPitch {
  midi: number;
  frequency: number;
  cents: number;
  confidence: number; // 0..1
  amplitude: number;  // normalized strength 0..1
}

export interface MonophonicOptions {
  a4Hz?: number;
  minFreq?: number;
  maxFreq?: number;
  yinThreshold?: number;
  noiseGateDb?: number;
}

export interface PolyphonicOptions {
  a4Hz?: number;
  minMidi?: number;
  maxMidi?: number;
  maxNotes?: number;
  sensitivity?: number; // 0.1..1.0 (higher = more sensitive)
  expectedMidis?: number[];
}

export function computeRmsDb(samples: Float32Array): { rms: number; db: number } {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    sum += s * s;
  }
  const rms = Math.sqrt(sum / Math.max(1, samples.length));
  const db = 20 * Math.log10(Math.max(rms, 1e-7));
  return { rms, db };
}

/**
 * YIN monophonic pitch detector with parabolic interpolation.
 * Ideal for single-note melodies, scales, sight-reading, and tuning calibration.
 */
export function detectMonophonicPitch(
  samples: Float32Array,
  sampleRate: number,
  options: MonophonicOptions = {}
): DetectedPitch | null {
  const a4Hz = options.a4Hz ?? 440;
  const minFreq = options.minFreq ?? 27.0;  // below A0
  const maxFreq = options.maxFreq ?? 4200;  // above C8
  const yinThreshold = options.yinThreshold ?? 0.16;
  const noiseGateDb = options.noiseGateDb ?? -52;

  const { rms, db } = computeRmsDb(samples);
  if (db < noiseGateDb) return null;

  const minLag = Math.max(2, Math.floor(sampleRate / maxFreq));
  const windowSize = Math.min(1024, Math.floor(samples.length / 2));
  const maxLag = Math.min(samples.length - windowSize - 1, Math.ceil(sampleRate / minFreq));
  if (maxLag <= minLag + 2) return null;

  // Step 1 & 2: Difference function + Cumulative Mean Normalized Difference (CMNDF)
  const cmndf = new Float32Array(maxLag + 1);
  cmndf[0] = 1;
  let runningSum = 0;

  for (let tau = 1; tau <= maxLag; tau++) {
    let diffSum = 0;
    for (let i = 0; i < windowSize; i++) {
      const d = samples[i] - samples[i + tau];
      diffSum += d * d;
    }
    runningSum += diffSum;
    cmndf[tau] = runningSum > 0 ? (diffSum * tau) / runningSum : 1;
  }

  // Step 3: Absolute threshold — first local minimum below threshold
  let bestTau = -1;
  for (let tau = minLag; tau < maxLag; tau++) {
    if (cmndf[tau] < yinThreshold) {
      while (tau + 1 < maxLag && cmndf[tau + 1] < cmndf[tau]) {
        tau++;
      }
      bestTau = tau;
      break;
    }
  }

  // Fallback: global minimum if still fairly periodic (helps noisy rooms / soft attacks)
  if (bestTau === -1) {
    let minVal = 1;
    for (let tau = minLag; tau < maxLag; tau++) {
      if (cmndf[tau] < minVal) {
        minVal = cmndf[tau];
        bestTau = tau;
      }
    }
    if (minVal > Math.min(0.28, yinThreshold + 0.1)) return null;
  }

  // Step 4: Parabolic interpolation around bestTau
  let betterTau = bestTau;
  if (bestTau > minLag && bestTau < maxLag) {
    const s0 = cmndf[bestTau - 1];
    const s1 = cmndf[bestTau];
    const s2 = cmndf[bestTau + 1];
    const denom = 2 * s1 - s2 - s0;
    if (Math.abs(denom) > 1e-9) {
      betterTau = bestTau + (s2 - s0) / (2 * denom);
    }
  }

  const frequency = sampleRate / betterTau;
  if (frequency < minFreq || frequency > maxFreq) return null;

  const { midi, cents } = frequencyToMidiCents(frequency, a4Hz);
  if (midi < 21 || midi > 108) return null;

  const confidence = Math.max(0, Math.min(1, 1 - cmndf[bestTau]));
  return {
    midi,
    frequency,
    cents,
    confidence,
    amplitude: Math.min(1, rms * 4),
  };
}

/**
 * Pure TypeScript radix-2 FFT returning linear magnitude spectrum (length N/2)
 * with Hann windowing. Used for offline testing and fallback DSP.
 */
export function computeMagnitudeSpectrum(samples: Float32Array): Float32Array {
  let n = 1;
  while (n * 2 <= samples.length) n *= 2;
  const real = new Float32Array(n);
  const imag = new Float32Array(n);

  // Apply Hann window
  const denom = n - 1;
  for (let i = 0; i < n; i++) {
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / denom));
    real[i] = samples[i] * w;
  }

  // Bit-reversal permutation
  let j = 0;
  for (let i = 0; i < n; i++) {
    if (i < j) {
      const tr = real[i];
      real[i] = real[j];
      real[j] = tr;
    }
    let m = n >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  // Cooley-Tukey iterative FFT
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const angleStep = (-2 * Math.PI) / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k++) {
        const angle = k * angleStep;
        const wr = Math.cos(angle);
        const wi = Math.sin(angle);
        const idx1 = start + k;
        const idx2 = idx1 + half;
        const tr = wr * real[idx2] - wi * imag[idx2];
        const ti = wr * imag[idx2] + wi * real[idx2];
        real[idx2] = real[idx1] - tr;
        imag[idx2] = imag[idx1] - ti;
        real[idx1] += tr;
        imag[idx1] += ti;
      }
    }
  }

  const mags = new Float32Array(n / 2);
  const scale = 2 / n;
  for (let i = 0; i < mags.length; i++) {
    mags[i] = Math.hypot(real[i], imag[i]) * scale;
  }
  return mags;
}

/**
 * Converts Web Audio AnalyserNode dB frequency data into linear magnitudes.
 */
export function dbSpectrumToLinear(dbData: Float32Array): Float32Array {
  const out = new Float32Array(dbData.length);
  for (let i = 0; i < dbData.length; i++) {
    const db = dbData[i];
    out[i] = db > -130 ? Math.pow(10, db / 20) : 0;
  }
  return out;
}

const HARMONIC_WEIGHTS = [1.0, 0.72, 0.48, 0.32, 0.20];

function sampleBinPeak(
  spec: Float32Array,
  targetBin: number,
  toleranceBins: number
): { peak: number; peakBin: number } {
  const lo = Math.max(1, Math.floor(targetBin - toleranceBins));
  const hi = Math.min(spec.length - 2, Math.ceil(targetBin + toleranceBins));
  let peak = 0;
  let peakBin = Math.round(targetBin);
  for (let b = lo; b <= hi; b++) {
    if (spec[b] > peak) {
      peak = spec[b];
      peakBin = b;
    }
  }
  return { peak, peakBin };
}

function interpolateBin(spec: Float32Array, bin: number): number {
  if (bin <= 1 || bin >= spec.length - 2) return bin;
  const a = spec[bin - 1];
  const b = spec[bin];
  const c = spec[bin + 1];
  const denom = a - 2 * b + c;
  if (Math.abs(denom) < 1e-12) return bin;
  const delta = 0.5 * (a - c) / denom;
  return bin + Math.max(-0.5, Math.min(0.5, delta));
}

/**
 * Polyphonic piano pitch detector using harmonic salience + iterative harmonic cancellation.
 * Accurately separates chords (3-6 notes) while suppressing ghost octave/fifth overtones.
 */
export function detectPolyphonicPitches(
  magnitudes: Float32Array,
  sampleRate: number,
  fftSize: number,
  options: PolyphonicOptions = {}
): DetectedPitch[] {
  const a4Hz = options.a4Hz ?? 440;
  const minMidi = options.minMidi ?? 28; // E1
  const maxMidi = options.maxMidi ?? 96; // C7
  const maxNotes = options.maxNotes ?? 6;
  const sensitivity = options.sensitivity ?? 0.65;
  const expectedSet = options.expectedMidis ? new Set(options.expectedMidis) : null;

  const binHz = sampleRate / fftSize;

  // Estimate global peak and spectral floor
  let globalMax = 0;
  let sumMag = 0;
  const maxUsefulBin = Math.min(magnitudes.length - 1, Math.ceil(6000 / binHz));
  for (let i = 2; i <= maxUsefulBin; i++) {
    const v = magnitudes[i];
    if (v > globalMax) globalMax = v;
    sumMag += v;
  }
  const avgMag = sumMag / Math.max(1, maxUsefulBin - 1);
  if (globalMax < 1e-4 || globalMax < avgMag * 3.0) {
    return [];
  }

  const residual = new Float32Array(magnitudes);
  const detected: DetectedPitch[] = [];
  const usedMidis = new Set<number>();

  // Thresholds scaled by sensitivity (higher sensitivity => lower threshold)
  const relThresholdBase = 0.28 - sensitivity * 0.17; // ~0.11 at sens=1.0, ~0.17 at sens=0.65
  const floorThreshold = Math.max(avgMag * (4.5 - sensitivity * 2.0), globalMax * relThresholdBase);

  for (let iter = 0; iter < maxNotes; iter++) {
    let bestMidi = -1;
    let bestScore = 0;
    let bestPeakBin = 0;
    let bestFundPeak = 0;

    for (let midi = minMidi; midi <= maxMidi; midi++) {
      if (usedMidis.has(midi)) continue;
      // Avoid spurious half-step smearing right next to an already-detected very strong note unless strong
      const f0 = midiToFrequency(midi, a4Hz);
      const bin0 = f0 / binHz;
      if (bin0 < 2 || bin0 >= residual.length - 2) continue;

      const tol0 = Math.max(1, bin0 * 0.022); // ~±38 cents window
      const fund = sampleBinPeak(residual, bin0, tol0);

      // Require clear fundamental energy (relaxed slightly for deep bass notes < F2)
      const minFund = midi < 42 ? floorThreshold * 0.35 : floorThreshold * 0.65;
      if (fund.peak < minFund) continue;

      let score = fund.peak * HARMONIC_WEIGHTS[0];
      let activeHarmonics = 1;

      for (let h = 2; h <= HARMONIC_WEIGHTS.length; h++) {
        const fh = f0 * h;
        const binh = fh / binHz;
        if (binh >= residual.length - 2) break;
        const tolh = Math.max(1.2, binh * 0.024);
        const harm = sampleBinPeak(residual, binh, tolh);
        // Cap harmonic contribution relative to fundamental so pure overtone of another note can't dominate
        const capped = Math.min(harm.peak, fund.peak * (midi < 42 ? 2.0 : 1.35));
        score += capped * HARMONIC_WEIGHTS[h - 1];
        if (harm.peak > avgMag * 2.5) activeHarmonics++;
      }

      // Slight preference for notes with harmonic confirmation
      if (activeHarmonics >= 2) score *= 1.12;
      if (expectedSet && expectedSet.has(midi)) {
        score *= 1.2;
      }

      // Penalize candidates that are exact 1-semitone neighbors of an already-found note (spectral leakage)
      if (usedMidis.has(midi - 1) || usedMidis.has(midi + 1)) {
        score *= 0.68;
      }

      if (score > bestScore) {
        bestScore = score;
        bestMidi = midi;
        bestPeakBin = fund.peakBin;
        bestFundPeak = fund.peak;
      }
    }

    const iterThreshold =
      iter === 0
        ? floorThreshold * 1.15
        : floorThreshold * (1.05 + iter * 0.1);

    if (bestMidi === -1 || bestScore < iterThreshold) {
      break;
    }

    // Refine exact frequency via parabolic interpolation on the fundamental bin
    const refinedBin = interpolateBin(residual, bestPeakBin);
    const freq = refinedBin * binHz;
    const { cents } = frequencyToMidiCents(freq, a4Hz);

    usedMidis.add(bestMidi);
    detected.push({
      midi: bestMidi,
      frequency: freq,
      cents: Math.max(-50, Math.min(50, cents)),
      confidence: Math.min(1, bestScore / (globalMax * 1.6)),
      amplitude: Math.min(1, bestFundPeak / Math.max(globalMax, 1e-6)),
    });

    // Iterative harmonic subtraction: suppress fundamental + overtones of bestMidi
    const f0 = midiToFrequency(bestMidi, a4Hz);
    for (let h = 1; h <= 6; h++) {
      const binh = (f0 * h) / binHz;
      if (binh >= residual.length - 2) break;
      const cancelRadius = Math.max(2, Math.ceil(binh * 0.028));
      const { peak } = sampleBinPeak(residual, binh, cancelRadius);
      // Cancel slightly less on h=2..3 if another genuine octave/fifth might coexist, but strong enough to kill ghost harmonics
      const cancelFactor = h === 1 ? 0.98 : h === 2 ? 0.86 : 0.82;
      const subtractAmount = Math.min(peak, bestFundPeak * (h === 1 ? 1.1 : 0.95)) * cancelFactor;
      const lo = Math.max(0, Math.floor(binh - cancelRadius));
      const hi = Math.min(residual.length - 1, Math.ceil(binh + cancelRadius));
      for (let b = lo; b <= hi; b++) {
        const dist = Math.abs(b - binh) / (cancelRadius + 0.5);
        const shape = Math.max(0, 1 - dist * dist);
        residual[b] = Math.max(0, residual[b] - subtractAmount * shape);
      }
    }
  }

  detected.sort((a, b) => a.midi - b.midi);
  return detected;
}

export interface TrackedNoteEvent {
  type: 'noteon' | 'noteoff';
  midi: number;
  cents: number;
  confidence: number;
  velocity: number;
}

interface TrackerSlot {
  active: boolean;
  presentStreak: number;
  absentStreak: number;
  lastCents: number;
  lastConfidence: number;
  lastAmplitude: number;
}

/**
 * Debounces raw per-frame pitch detections into stable NoteOn / NoteOff events.
 */
export class PitchTracker {
  private slots = new Map<number, TrackerSlot>();
  private onsetFrames: number;
  private releaseFrames: number;

  constructor(onsetFrames = 2, releaseFrames = 5) {
    this.onsetFrames = onsetFrames;
    this.releaseFrames = releaseFrames;
  }

  public update(detections: DetectedPitch[]): TrackedNoteEvent[] {
    const events: TrackedNoteEvent[] = [];
    const seen = new Map<number, DetectedPitch>();
    for (const d of detections) {
      seen.set(d.midi, d);
    }

    // Increment presence for detected notes
    for (const [midi, d] of seen) {
      let slot = this.slots.get(midi);
      if (!slot) {
        slot = {
          active: false,
          presentStreak: 0,
          absentStreak: 0,
          lastCents: d.cents,
          lastConfidence: d.confidence,
          lastAmplitude: d.amplitude,
        };
        this.slots.set(midi, slot);
      }
      slot.presentStreak++;
      slot.absentStreak = 0;
      slot.lastCents = d.cents;
      slot.lastConfidence = d.confidence;
      slot.lastAmplitude = d.amplitude;

      if (!slot.active && slot.presentStreak >= this.onsetFrames) {
        slot.active = true;
        events.push({
          type: 'noteon',
          midi,
          cents: d.cents,
          confidence: d.confidence,
          velocity: Math.max(0.35, Math.min(1, d.amplitude)),
        });
      }
    }

    // Increment absence for notes not seen in this frame
    for (const [midi, slot] of this.slots) {
      if (seen.has(midi)) continue;
      slot.presentStreak = 0;
      slot.absentStreak++;
      if (slot.active && slot.absentStreak >= this.releaseFrames) {
        slot.active = false;
        events.push({
          type: 'noteoff',
          midi,
          cents: slot.lastCents,
          confidence: slot.lastConfidence,
          velocity: 0,
        });
        this.slots.delete(midi);
      } else if (!slot.active && slot.absentStreak >= 3) {
        this.slots.delete(midi);
      }
    }

    return events;
  }

  public reset(): TrackedNoteEvent[] {
    const events: TrackedNoteEvent[] = [];
    for (const [midi, slot] of this.slots) {
      if (slot.active) {
        events.push({
          type: 'noteoff',
          midi,
          cents: 0,
          confidence: 0,
          velocity: 0,
        });
      }
    }
    this.slots.clear();
    return events;
  }
}
