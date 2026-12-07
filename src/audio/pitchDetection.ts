import { frequencyToMidiCents, midiToFrequency } from '../music/notes';

export interface DetectedPitch {
  midi: number;
  frequency: number;
  cents: number;
  confidence: number; // 0..1
  amplitude: number;  // normalized strength 0..1 (relative to frame peak)
  rawAmplitude?: number; // absolute linear magnitude at fundamental (stable across decay frames)
  localOnsetRatio?: number; // ratio of current bin energy to recent baseline (>1.6 = fresh local strike)
}

export interface MonophonicOptions {
  a4Hz?: number;
  minFreq?: number;
  maxFreq?: number;
  minMidi?: number;
  maxMidi?: number;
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
  noiseProfile?: Float32Array | null;
  prevMagnitudes?: Float32Array | null;
  spectralWhitening?: boolean;
  /** Full-spectrum pre-subtraction peak floor so residual bands never amplify -40 dB noise to 100% */
  referenceGlobalMax?: number;
  /** Full-spectrum pre-subtraction average magnitude floor */
  referenceAvgMag?: number;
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
 * Computes positive half-wave spectral flux between consecutive linear magnitude spectra.
 * High flux indicates a freshly struck piano attack; low flux indicates sustain/decay.
 */
export function computeSpectralFlux(
  current: Float32Array,
  previous: Float32Array | null,
  maxBin?: number
): number {
  if (!previous || previous.length !== current.length) return 1;
  const limit = Math.min(current.length, maxBin ?? current.length);
  let posDiff = 0;
  let totalEnergy = 0;
  for (let i = 2; i < limit; i++) {
    const cur = current[i];
    const diff = cur - previous[i];
    if (diff > 0) posDiff += diff;
    totalEnergy += cur;
  }
  return totalEnergy > 1e-6 ? posDiff / totalEnergy : 0;
}

/**
 * Subtracts a learned stationary room-noise magnitude profile (60Hz hum, fan whine, AC rumble)
 * from a live linear magnitude spectrum.
 */
export function subtractNoiseProfile(
  magnitudes: Float32Array,
  noiseProfile: Float32Array | null | undefined,
  overSubtraction = 1.65
): Float32Array {
  if (!noiseProfile || noiseProfile.length !== magnitudes.length) {
    return new Float32Array(magnitudes);
  }
  const cleaned = new Float32Array(magnitudes.length);
  for (let i = 0; i < magnitudes.length; i++) {
    const v = magnitudes[i] - noiseProfile[i] * overSubtraction;
    cleaned[i] = v > 0 ? v : 0;
  }
  return cleaned;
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
  const minMidi = options.minMidi ?? 21;
  const maxMidi = options.maxMidi ?? 108;
  const minFreq = options.minFreq ?? Math.max(27.0, midiToFrequency(minMidi, a4Hz) * 0.94);
  const maxFreq = options.maxFreq ?? Math.min(4200, midiToFrequency(maxMidi, a4Hz) * 1.06);
  const yinThreshold = options.yinThreshold ?? 0.15;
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

  // Fallback: global minimum if still strongly periodic
  if (bestTau === -1) {
    let minVal = 1;
    for (let tau = minLag; tau < maxLag; tau++) {
      if (cmndf[tau] < minVal) {
        minVal = cmndf[tau];
        bestTau = tau;
      }
    }
    if (minVal > Math.min(0.24, yinThreshold + 0.08)) return null;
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
  if (midi < minMidi || midi > maxMidi) return null;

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
// Semitone offsets for exact overtones h = 2..8
const ALL_OVERTONE_SEMITONES = new Set([12, 19, 24, 28, 31, 34, 36]);
const UPPER_OVERTONE_SEMITONES = new Set([19, 24, 28, 31, 34, 36]);
const DECAY_HARMONIC_SEMITONES = new Set([12, 19, 24, 28, 31, 36]);

/**
 * Upper bound on stiff-string piano inharmonicity coefficient B(midi) across acoustic
 * upright and grand pianos (Fletcher's dispersion: f_h = h * f0 * sqrt(1 + B * h^2)).
 */
export function estimateMaxPianoInharmonicity(midi: number): number {
  if (midi < 36) return 0.00032;
  if (midi <= 60) return 0.00036;
  return Math.min(0.0016, 0.00036 * Math.pow(2, (midi - 60) / 15));
}

/**
 * Klapuri (2006) inspired log-subband spectral whitening:
 * Estimates smooth 1/3-octave local spectral envelope and gently compresses dominant
 * resonances / mic bass roll-off without amplifying silent noise floors.
 */
export function whitenMagnitudeSpectrum(
  magnitudes: Float32Array,
  sampleRate: number,
  fftSize: number,
  gamma = 0.33
): Float32Array {
  const binHz = sampleRate / fftSize;
  const out = new Float32Array(magnitudes.length);
  const minBin = Math.max(2, Math.floor(26 / binHz));
  const maxBin = Math.min(magnitudes.length - 1, Math.ceil(6400 / binHz));
  if (maxBin <= minBin + 4) {
    out.set(magnitudes);
    return out;
  }

  // Prefix sum for O(1) log-proportional subband moving average (~1/3 octave around each bin)
  const prefix = new Float64Array(magnitudes.length + 1);
  let activeSum = 0;
  let activeCount = 0;
  for (let i = 0; i < magnitudes.length; i++) {
    prefix[i + 1] = prefix[i] + magnitudes[i];
    if (i >= minBin && i <= maxBin && magnitudes[i] > 0) {
      activeSum += magnitudes[i];
      activeCount++;
    }
  }

  const refEnv = activeCount > 0 ? activeSum / activeCount : 0;
  if (refEnv < 1e-6) {
    out.set(magnitudes);
    return out;
  }

  const envFloor = refEnv * 0.35;
  for (let i = 0; i < magnitudes.length; i++) {
    if (i < minBin || i > maxBin) {
      out[i] = magnitudes[i];
      continue;
    }
    const halfSpan = Math.max(4, Math.round(i * 0.14)); // ~±2.3 semitones
    const lo = Math.max(minBin, i - halfSpan);
    const hi = Math.min(maxBin, i + halfSpan);
    const localMean = (prefix[hi + 1] - prefix[lo]) / Math.max(1, hi - lo + 1);
    const weight = Math.max(
      0.58,
      Math.min(2.15, Math.pow(refEnv / Math.max(localMean, envFloor), gamma))
    );
    out[i] = magnitudes[i] * weight;
  }
  return out;
}

interface TonalPeakSample {
  peak: number;
  peakBin: number;
  isLocalMax: boolean;
  localFloor: number;
  prominence: number;
}

function sampleBinPeak(
  spec: Float32Array,
  targetBin: number,
  toleranceBins: number,
  upperExtraBins = 0
): { peak: number; peakBin: number } {
  const lo = Math.max(1, Math.floor(targetBin - toleranceBins));
  const hi = Math.min(spec.length - 2, Math.ceil(targetBin + toleranceBins + upperExtraBins));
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

/**
 * Samples harmonic h >= 2 using an asymmetric upward-stretched window covering both
 * pure digital harmonics (B = 0) and stiff-string acoustic upright/grand partials.
 */
function sampleHarmonicPeak(
  spec: Float32Array,
  f0: number,
  h: number,
  midi: number,
  binHz: number,
  baseRelTol = 0.022
): { peak: number; peakBin: number } {
  const pureBin = (f0 * h) / binHz;
  const maxB = estimateMaxPianoInharmonicity(midi);
  const stretchedBin = (h * f0 * Math.sqrt(1 + maxB * h * h)) / binHz;
  const tol = Math.max(1.3, pureBin * (baseRelTol + 0.0015 * h));
  const stretchExtra = Math.max(0, stretchedBin - pureBin);
  return sampleBinPeak(spec, pureBin, tol, stretchExtra);
}

/**
 * Samples the strongest bin within tolerance AND evaluates whether it is a sharp tonal
 * local maximum standing clearly above its local spectral neighborhood (rejects skirts & noise).
 */
function sampleTonalPeak(
  spec: Float32Array,
  targetBin: number,
  toleranceBins: number,
  avgMag: number
): TonalPeakSample {
  const lo = Math.max(1, Math.floor(targetBin - toleranceBins));
  const hi = Math.min(spec.length - 2, Math.ceil(targetBin + toleranceBins));

  // Prefer the strongest true local maximum inside the search window
  let bestLocalPeak = 0;
  let bestLocalBin = -1;
  let fallbackPeak = 0;
  let fallbackBin = Math.round(targetBin);

  for (let b = lo; b <= hi; b++) {
    const v = spec[b];
    if (v > fallbackPeak) {
      fallbackPeak = v;
      fallbackBin = b;
    }
    if (v >= spec[b - 1] && v >= spec[b + 1] && v > bestLocalPeak) {
      bestLocalPeak = v;
      bestLocalBin = b;
    }
  }

  const isLocalMax = bestLocalBin !== -1;
  const peak = isLocalMax ? bestLocalPeak : fallbackPeak;
  const peakBin = isLocalMax ? bestLocalBin : fallbackBin;

  // Estimate local floor from flanking bins 4..10 bins outside the main lobe
  let sumFloor = 0;
  let countFloor = 0;
  const innerGap = Math.max(3, Math.ceil(toleranceBins * 1.1));
  const outerGap = innerGap + 7;

  const leftStart = Math.max(1, peakBin - outerGap);
  const leftEnd = Math.max(1, peakBin - innerGap);
  for (let b = leftStart; b <= leftEnd; b++) {
    sumFloor += spec[b];
    countFloor++;
  }

  const rightStart = Math.min(spec.length - 2, peakBin + innerGap);
  const rightEnd = Math.min(spec.length - 2, peakBin + outerGap);
  for (let b = rightStart; b <= rightEnd; b++) {
    sumFloor += spec[b];
    countFloor++;
  }

  const localFloor = countFloor > 0 ? sumFloor / countFloor : avgMag;
  const baseline = Math.max(localFloor, avgMag * 0.5, 1e-6);
  const prominence = peak / baseline;

  return { peak, peakBin, isLocalMax, localFloor, prominence };
}

function interpolateBin(spec: Float32Array, bin: number): number {
  if (bin <= 1 || bin >= spec.length - 2) return bin;
  const a = spec[bin - 1];
  const b = spec[bin];
  const c = spec[bin + 1];
  const denom = a - 2 * b + c;
  if (Math.abs(denom) < 1e-12) return bin;
  const delta = (0.5 * (a - c)) / denom;
  return bin + Math.max(-0.5, Math.min(0.5, delta));
}

/**
 * Polyphonic piano pitch detector using tonal peak prominence, odd-harmonic root
 * validation, inharmonicity-aware harmonic cancellation, and harmonic-ladder pruning.
 * Designed for digital/acoustic piano speakers captured by laptop/PC microphones.
 */
export function detectPolyphonicPitches(
  magnitudes: Float32Array,
  sampleRate: number,
  fftSize: number,
  options: PolyphonicOptions = {}
): DetectedPitch[] {
  const a4Hz = options.a4Hz ?? 440;
  const minMidi = options.minMidi ?? 36; // C2 (avoids sub-65 Hz 60Hz hum unless 88-key requested)
  const maxMidi = options.maxMidi ?? 96; // C7
  const maxNotes = options.maxNotes ?? 5;
  const sensitivity = Math.max(0.1, Math.min(1, options.sensitivity ?? 0.55));
  const expectedSet = options.expectedMidis ? new Set(options.expectedMidis) : null;

  const binHz = sampleRate / fftSize;
  const noiseCleaned = subtractNoiseProfile(magnitudes, options.noiseProfile, 1.65);
  const residual = options.spectralWhitening
    ? whitenMagnitudeSpectrum(noiseCleaned, sampleRate, fftSize)
    : noiseCleaned;
  // Keep an immutable pre-subtraction copy so bass notes (e.g. C3 in C3+C4+E4+G4) can still confirm
  // shared chord harmonics after upper chord tones are extracted, and to guard semitone skirts.
  const cleanedSpec = new Float32Array(residual);
  const prevCleaned =
    options.prevMagnitudes && options.prevMagnitudes.length === magnitudes.length
      ? subtractNoiseProfile(options.prevMagnitudes, options.noiseProfile, 1.65)
      : null;

  // Estimate global peak and spectral floor across useful piano range
  let globalMax = 0;
  let sumMag = 0;
  const minUsefulBin = Math.max(2, Math.floor((midiToFrequency(minMidi, a4Hz) * 0.9) / binHz));
  const maxUsefulBin = Math.min(residual.length - 1, Math.ceil(6200 / binHz));
  for (let i = minUsefulBin; i <= maxUsefulBin; i++) {
    const v = residual[i];
    if (v > globalMax) globalMax = v;
    sumMag += v;
  }
  const avgMag = sumMag / Math.max(1, maxUsefulBin - minUsefulBin + 1);
  const refMaxScaled = (options.referenceGlobalMax ?? 0) * 0.72;
  const effectiveGlobalMax = Math.max(globalMax, refMaxScaled);
  const effectiveAvgMag = Math.max(avgMag, (options.referenceAvgMag ?? 0) * 0.75);

  // Reject broadband noise, silence, hammer thumps, and empty post-subtraction residual bands
  if (globalMax < 1e-4 || globalMax < avgMag * 4.2) {
    return [];
  }
  if (options.referenceGlobalMax && globalMax < options.referenceGlobalMax * (0.14 - sensitivity * 0.08)) {
    return [];
  }

  const detected: Array<DetectedPitch & { fundPeak: number; overtoneScore: number }> = [];
  const usedMidis = new Set<number>();
  const detectedFundByMidi = new Map<number, number>();

  // Thresholds calibrated against the true full-spectrum energy so post-subtraction noise never scores 100%
  const relThresholdBase = 0.34 - sensitivity * 0.21; // ~0.22 at 0.55, ~0.19 at 0.68, ~0.13 at 1.0
  const floorThreshold = Math.max(
    effectiveAvgMag * (5.2 - sensitivity * 2.2),
    effectiveGlobalMax * relThresholdBase
  );
  const minProminence = 3.4 - sensitivity * 1.1; // ~2.8 at 0.55, ~2.6 at 0.68

  for (let iter = 0; iter < maxNotes; iter++) {
    let bestMidi = -1;
    let bestScore = 0;
    let bestPeakBin = 0;
    let bestFundPeak = 0;
    let bestOvertoneScore = 0;

    for (let midi = minMidi; midi <= maxMidi; midi++) {
      if (usedMidis.has(midi)) continue;
      const f0 = midiToFrequency(midi, a4Hz);
      const bin0 = f0 / binHz;
      if (bin0 < 2 || bin0 >= residual.length - 2) continue;

      const tol0 = Math.max(1, bin0 * 0.022); // ~±38 cents
      const fund = sampleTonalPeak(residual, bin0, tol0, avgMag);

      // Must be a genuine sharp tonal peak (rejects skirts of louder neighbors and broadband noise)
      if (!fund.isLocalMax || fund.prominence < minProminence) continue;

      // Interpolated peak frequency MUST actually belong to this MIDI key (±48 cents),
      // preventing band-boundary semitone theft (e.g. Band 2 G#3 stealing Band 1 G3's peak bin!)
      const interpBin = interpolateBin(residual, fund.peakBin);
      const interpFreq = interpBin * binHz;
      if (Math.abs(1200 * Math.log2(interpFreq / f0)) > 48) continue;

      // Require clear fundamental energy (relaxed for bass/speaker roll-off ONLY when backed by a full harmonic ladder)
      const baseMinFund = midi < 48 ? floorThreshold * 0.58 : floorThreshold * 0.72;
      const laptopBassFloor = midi < 58 ? floorThreshold * 0.16 : floorThreshold * 0.28;
      if (fund.peak < laptopBassFloor) continue;

      // Neighboring semitone spectral-skirt guard (±1 semitone)
      // Rejects spectral leakage & subtraction shoulders (e.g. D#4 next to D4/E4, B3 next to C4, G#2 next to A2/G2).
      const neighborFund = Math.max(
        detectedFundByMidi.get(midi - 1) ?? 0,
        detectedFundByMidi.get(midi + 1) ?? 0
      );
      const isExpectedNote = expectedSet?.has(midi) ?? false;
      if (neighborFund > 0 && !isExpectedNote) {
        if (fund.peak < neighborFund * 0.58 || fund.prominence < minProminence + 1.1) continue;
      }

      // Also guard against a weak skirt next to an unextracted loud semitone neighbor in cleanedSpec
      if (!isExpectedNote) {
        const lowerNeighborBin = midiToFrequency(midi - 1, a4Hz) / binHz;
        const upperNeighborBin = midiToFrequency(midi + 1, a4Hz) / binHz;
        const rawNeighborPeak = Math.max(
          lowerNeighborBin >= 2 ? sampleBinPeak(cleanedSpec, lowerNeighborBin, Math.max(1, lowerNeighborBin * 0.02)).peak : 0,
          upperNeighborBin < cleanedSpec.length - 2 ? sampleBinPeak(cleanedSpec, upperNeighborBin, Math.max(1, upperNeighborBin * 0.02)).peak : 0
        );
        if (rawNeighborPeak > fund.peak * 2.1 && fund.prominence < minProminence + 1.6) {
          continue;
        }
      }

      let score = fund.peak * HARMONIC_WEIGHTS[0];
      let activeHarmonics = 1;
      let sharedChordHarmonics = 0;
      let h2Peak = 0;
      let h3Peak = 0;
      let h4Peak = 0;
      let overtoneSum = 0;

      const harmonicSemitoneOffsets = [0, 0, 12, 19, 24, 28];
      for (let h = 2; h <= HARMONIC_WEIGHTS.length; h++) {
        const fh = f0 * h;
        const binh = fh / binHz;
        if (binh >= residual.length - 2) break;
        const harm = sampleHarmonicPeak(residual, f0, h, midi, binHz, 0.022);
        let effectiveHarmPeak = harm.peak;

        // Shared-harmonic bass rescue (e.g. C3 bass while right hand already claimed C4/G4/C5):
        // If an already-detected chord tone sits on this bass note's exact harmonic, consult the
        // pre-subtraction spectrum so the bass fundamental isn't wrongly rejected for "missing harmonics".
        const harmonicMidi = midi + (harmonicSemitoneOffsets[h] ?? 0);
        if (midi < 60 && usedMidis.has(harmonicMidi) && effectiveHarmPeak < avgMag * 3.0) {
          const rawHarm = sampleHarmonicPeak(cleanedSpec, f0, h, midi, binHz, 0.022);
          if (rawHarm.peak > avgMag * 3.5) {
            effectiveHarmPeak = Math.min(rawHarm.peak, fund.peak * 0.85);
            sharedChordHarmonics++;
          }
        }

        if (h === 2) h2Peak = effectiveHarmPeak;
        if (h === 3) h3Peak = effectiveHarmPeak;
        if (h === 4) h4Peak = effectiveHarmPeak;

        const capped = Math.min(effectiveHarmPeak, fund.peak * 1.45);
        score += capped * HARMONIC_WEIGHTS[h - 1];
        overtoneSum += effectiveHarmPeak * HARMONIC_WEIGHTS[h - 1];
        if (effectiveHarmPeak > avgMag * 3.0) activeHarmonics++;
      }

      // If fundamental is below baseMinFund (e.g. phone/laptop mic bass roll-off),
      // allow when backed by a multi-harmonic ladder OR a genuine sharp bass fundamental whose
      // harmonics are shared with already-detected upper chord tones (e.g. C3 under C4+E4+G4).
      const hasStrongSpeakerLadder =
        activeHarmonics >= 3 && h2Peak > floorThreshold * 0.75 && h3Peak > floorThreshold * 0.55;
      const hasSharedChordBassSupport =
        midi < 55 &&
        sharedChordHarmonics >= 1 &&
        activeHarmonics >= 2 &&
        fund.peak >= floorThreshold * 0.36 &&
        fund.prominence >= minProminence + 0.5;
      if (fund.peak < baseMinFund && !hasStrongSpeakerLadder && !hasSharedChordBassSupport) continue;

      // Bass notes (< C3) must have harmonic confirmation to reject room/hum rumble
      if (midi < 48 && activeHarmonics < 2) continue;

      // Odd-harmonic Sub-Octave Ghost Guard:
      // A false note 1 octave below a real note has huge h=2 & h=4 (the real note's h=1 & h=2)
      // while its own odd harmonics h=1 and h=3 are weak or absent.
      if (h2Peak > floorThreshold && fund.peak < h2Peak * 0.28 && h3Peak < h2Peak * 0.18) {
        score *= 0.22;
      }

      // Harmonic confirmation bonus
      if (activeHarmonics >= 3 && h3Peak > avgMag * 3.0) {
        score *= 1.18;
      } else if (activeHarmonics >= 2) {
        score *= 1.10;
      }

      // Reward true roots when phone/laptop speakers attenuate fundamental below h=2..4
      if (hasStrongSpeakerLadder && h4Peak > floorThreshold * 0.45) {
        score = Math.max(score, (fund.peak + h2Peak * 0.55 + h3Peak * 0.45) * 1.12);
      }

      if (expectedSet && expectedSet.has(midi)) {
        score *= 1.22;
      }

      if (neighborFund > 0) {
        score *= 0.62;
      }

      if (score > bestScore) {
        bestScore = score;
        bestMidi = midi;
        bestPeakBin = fund.peakBin;
        bestFundPeak = fund.peak;
        bestOvertoneScore = overtoneSum;
      }
    }

    const iterThreshold =
      iter === 0
        ? floorThreshold * 1.20
        : floorThreshold * (1.12 + iter * 0.12);

    if (bestMidi === -1 || bestScore < iterThreshold) {
      break;
    }

    // Odd-Harmonic Root Promotion:
    // If bestMidi is actually the 2nd (+12), 3rd (+19), 4th (+24), or 5th (+28) harmonic of a
    // bass-attenuated lower note (common on C2-B3 through phone/laptop speakers), promote the true
    // lower fundamental FIRST so its entire harmonic ladder gets cancelled cleanly in one sweep.
    for (const subOffset of [12, 19, 24, 28]) {
      const rootMidi = bestMidi - subOffset;
      if (rootMidi < minMidi || usedMidis.has(rootMidi)) continue;
      const rootF0 = midiToFrequency(rootMidi, a4Hz);
      const rootBin0 = rootF0 / binHz;
      if (rootBin0 < 2 || rootBin0 >= residual.length - 2) continue;

      const rootFund = sampleTonalPeak(residual, rootBin0, Math.max(1, rootBin0 * 0.022), avgMag);
      const rootMinPeak = rootMidi < 58 ? floorThreshold * 0.15 : floorThreshold * 0.26;
      if (!rootFund.isLocalMax || rootFund.prominence < Math.max(2.2, minProminence - 0.5) || rootFund.peak < rootMinPeak) {
        continue;
      }

      const rootH2 = sampleBinPeak(residual, (rootF0 * 2) / binHz, Math.max(1.3, ((rootF0 * 2) / binHz) * 0.026));
      const rootH3 = sampleBinPeak(residual, (rootF0 * 3) / binHz, Math.max(1.3, ((rootF0 * 3) / binHz) * 0.028));
      const rootH4 = sampleBinPeak(residual, (rootF0 * 4) / binHz, Math.max(1.3, ((rootF0 * 4) / binHz) * 0.030));

      // Proof that rootMidi is a genuine fundamental (not a sub-octave ghost):
      // Its odd 3rd harmonic (rootH3) MUST be strong — a note 1 octave up has NO energy at 3*rootF0!
      const hasOddHarmonicProof =
        rootH3.peak > floorThreshold * 0.50 &&
        rootH2.peak > floorThreshold * 0.50 &&
        (rootH4.peak > floorThreshold * 0.30 || rootFund.peak > floorThreshold * 0.40);

      if (hasOddHarmonicProof) {
        bestMidi = rootMidi;
        bestPeakBin = rootFund.peakBin;
        bestFundPeak = rootFund.peak;
        bestScore = Math.max(bestScore, rootFund.peak + rootH2.peak * 0.72 + rootH3.peak * 0.48);
        break;
      }
    }

    // Refine exact frequency via parabolic interpolation on the fundamental bin
    const refinedBin = interpolateBin(residual, bestPeakBin);
    const refinedFreq = refinedBin * binHz;
    const { cents } = frequencyToMidiCents(refinedFreq, a4Hz);

    // Measure per-note local onset ratio on the UNWHITENED noise-cleaned spectrum vs recent baseline
    // (comparing whitened residual against unwhitened prevMagnitudes biases loud notes downward by 0.58x!)
    let localOnsetRatio: number | undefined;
    if (prevCleaned) {
      const onsetTol = Math.max(1.2, refinedBin * 0.022);
      const curRaw = sampleBinPeak(noiseCleaned, refinedBin, onsetTol).peak;
      const prevRaw = sampleBinPeak(prevCleaned, refinedBin, onsetTol).peak;
      localOnsetRatio = curRaw / Math.max(prevRaw, avgMag * 1.5, 1e-6);
    }

    usedMidis.add(bestMidi);
    detectedFundByMidi.set(bestMidi, bestFundPeak);
    detected.push({
      midi: bestMidi,
      frequency: refinedFreq,
      cents: Math.max(-50, Math.min(50, cents)),
      confidence: Math.min(1, bestScore / (effectiveGlobalMax * 1.5)),
      amplitude: Math.min(1, bestFundPeak / Math.max(effectiveGlobalMax, 1e-6)),
      rawAmplitude: bestFundPeak,
      ...(localOnsetRatio !== undefined ? { localOnsetRatio } : {}),
      fundPeak: bestFundPeak,
      overtoneScore: bestOvertoneScore,
    });

    // Detect whether an independent right-hand chord is sounding above this bass note
    // (e.g. E4 at +16 above C3 in C3+C4+E4+G4). Non-harmonic interior tones never appear in a
    // single note's harmonic series, so their presence proves this is a polyphonic two-hand chord
    // rather than a single bass-rolled-off speaker note.
    let hasUpperChordContext = false;
    if (bestMidi < 60) {
      for (const nonHarmOffset of [14, 15, 16, 17, 21, 22]) {
        const chordMidi = bestMidi + nonHarmOffset;
        if (chordMidi > maxMidi) continue;
        const cBin = midiToFrequency(chordMidi, a4Hz) / binHz;
        if (cBin < 2 || cBin >= residual.length - 2) continue;
        const cPeak = sampleTonalPeak(residual, cBin, Math.max(1, cBin * 0.022), avgMag);
        if (cPeak.isLocalMax && cPeak.prominence >= minProminence && cPeak.peak > Math.max(floorThreshold, bestFundPeak * 0.85)) {
          hasUpperChordContext = true;
          break;
        }
      }
    }

    // Check whether this note exhibits a phone/laptop speaker bass-rolled-off harmonic profile:
    // On phone/laptop speakers with bass roll-off, even upper partials (h=4, h=5) exceed the fundamental,
    // whereas in a genuine two-hand chord (e.g. C3 + C4 + E4 + G4) we preserve upper chord tones.
    const h2Check = sampleBinPeak(residual, (refinedFreq * 2) / binHz, Math.max(1.5, ((refinedFreq * 2) / binHz) * 0.026));
    const h3Check = sampleBinPeak(residual, (refinedFreq * 3) / binHz, Math.max(1.5, ((refinedFreq * 3) / binHz) * 0.028));
    const h4Check = sampleBinPeak(residual, (refinedFreq * 4) / binHz, Math.max(1.5, ((refinedFreq * 4) / binHz) * 0.030));
    const h5Check = sampleBinPeak(residual, (refinedFreq * 5) / binHz, Math.max(1.5, ((refinedFreq * 5) / binHz) * 0.032));
    const isSpeakerBoostedOvertone =
      !hasUpperChordContext &&
      ((Math.max(h2Check.peak, h3Check.peak) > bestFundPeak * 1.25 &&
        h4Check.peak > bestFundPeak * 1.1 &&
        h5Check.peak > bestFundPeak * 0.75) ||
        // Bass-attenuated register (< G3) where 2nd AND 5th/3rd harmonics tower over a weak fundamental
        (bestMidi < 59 &&
          h2Check.peak > bestFundPeak * 1.35 &&
          Math.max(h3Check.peak, h5Check.peak) > bestFundPeak * 1.2 &&
          h5Check.peak > bestFundPeak * 0.9));

    // Iterative harmonic subtraction at refinedFreq (h = 1..8) centered on actual (stretched) peak bins
    for (let h = 1; h <= 8; h++) {
      const targetBin = (refinedFreq * h) / binHz;
      if (targetBin >= residual.length - 2) break;
      const { peak, peakBin } =
        h === 1
          ? sampleBinPeak(residual, targetBin, Math.max(1.5, targetBin * 0.022))
          : sampleHarmonicPeak(residual, refinedFreq, h, bestMidi, binHz, 0.020);
      if (peak <= 0) continue;

      let subtractAmount: number;
      if (h === 1) {
        subtractAmount = peak * 0.99;
      } else if (isSpeakerBoostedOvertone) {
        // Phone/laptop speaker: overtones can be 2x-8x louder than fundamental -> erase full overtone peak
        subtractAmount = peak * 0.98;
      } else if (h === 2) {
        // Preserve genuine simultaneous octaves while fully erasing single-note 2nd harmonics.
        // For deep bass notes (< C3, e.g. F2/G2/A2), speaker bass roll-off routinely boosts h=2 up to ~1.5x;
        // check whether h=6 (the upper octave's own 3rd harmonic) confirms a real played upper octave.
        const expectedOct = expectedSet?.has(bestMidi + 12) ?? false;
        const h6Bin = (refinedFreq * 6) / binHz;
        const h6Peak =
          h6Bin < residual.length - 2
            ? sampleBinPeak(residual, h6Bin, Math.max(1.5, h6Bin * 0.032)).peak
            : 0;
        const bassSingleLimit = bestMidi < 48 && !hasUpperChordContext && h6Peak < peak * 0.22 ? 2.05 : 1.08;
        const expectedCap = expectedOct ? bestFundPeak * 0.70 : bestFundPeak * 0.92;
        subtractAmount = peak <= bestFundPeak * bassSingleLimit ? peak * 0.97 : Math.min(peak, expectedCap) * 0.96;
      } else if (h === 3) {
        // Distinguish a genuine played 12th (e.g. C3 + G4) from a 3rd-harmonic ghost (e.g. C4 -> G5):
        // A truly struck note at 3*f0 carries its OWN 3rd harmonic at 9*f0 and exceeds root amplitude.
        const h9Bin = (refinedFreq * 9) / binHz;
        const h9Peak =
          h9Bin < residual.length - 2
            ? sampleBinPeak(residual, h9Bin, Math.max(1.5, h9Bin * 0.036)).peak
            : 0;
        const looksLikeRealTwelfth =
          (expectedSet?.has(bestMidi + 19) ?? false) ||
          (peak > bestFundPeak * 1.05 && h9Peak > avgMag * 3.5 && h9Peak > bestFundPeak * 0.12);

        if (looksLikeRealTwelfth) {
          const cap = expectedSet?.has(bestMidi + 19) ? bestFundPeak * 0.50 : bestFundPeak * 0.62;
          subtractAmount = Math.min(peak, cap) * 0.96;
        } else {
          // 3rd-harmonic ghost (e.g. G5 on C4, G#5 on C#4) -> erase cleanly
          subtractAmount = peak * 0.97;
        }
      } else {
        // h=4..8 (+24, +28, +31, +34, +36): erase full overtone peak unless explicitly expected
        const harmonicOffsets: Record<number, number> = { 4: 24, 5: 28, 6: 31, 7: 34, 8: 36 };
        const isExpectedUpper = expectedSet?.has(bestMidi + (harmonicOffsets[h] ?? 0)) ?? false;
        subtractAmount = isExpectedUpper ? Math.min(peak, bestFundPeak * 0.55) * 0.92 : peak * 0.98;
      }

      // Flat-top Tukey-like cancellation window wipes out the full spectral main lobe
      // without carving a center hole that leaves two artificial local-max "shoulders" at ±1 semitone.
      const cancelRadius = Math.max(3, Math.ceil(targetBin * 0.032));
      const flatCore = Math.max(1.2, cancelRadius * 0.45);
      const lo = Math.max(0, Math.floor(peakBin - cancelRadius));
      const hi = Math.min(residual.length - 1, Math.ceil(peakBin + cancelRadius));
      for (let b = lo; b <= hi; b++) {
        const absDist = Math.abs(b - peakBin);
        let shape: number;
        if (absDist <= flatCore) {
          shape = 1.0;
        } else {
          const t = (absDist - flatCore) / Math.max(0.5, cancelRadius - flatCore + 0.5);
          shape = t >= 1 ? 0 : 0.5 * (1 + Math.cos(Math.PI * t));
        }
        residual[b] = Math.max(0, residual[b] - subtractAmount * shape);
      }
    }
  }

  // Pass 2: Harmonic-Ladder & Dual-Parent Convergence Pruner
  // Sort low-to-high and strip residual upper overtones (+19..+36) AND constructive dual-parent
  // overtone convergences (e.g. C4 + G4 converging on G5, or C4 + F4 converging on C6).
  detected.sort((a, b) => a.midi - b.midi);
  const pruned: DetectedPitch[] = [];
  for (const cand of detected) {
    const isExpected = expectedSet?.has(cand.midi) ?? false;
    let isUpperOvertoneGhost = false;

    if (!isExpected) {
      let overtoneParentCount = 0;
      let overtoneParentAmpSum = 0;

      for (const lower of pruned) {
        const interval = cand.midi - lower.midi;
        if (ALL_OVERTONE_SEMITONES.has(interval)) {
          overtoneParentCount++;
          overtoneParentAmpSum += lower.amplitude;
        }
        if (UPPER_OVERTONE_SEMITONES.has(interval)) {
          // For a 12th (+19): allow genuine midrange chord fifths (e.g. C3 + G4) at 0.62x,
          // while pruning high upper-register overtone ghosts (D5+, e.g. C4 -> G5) up to 0.78x;
          // for 2+ octave upper partials (+24..+36), prune aggressively unless clearly independent.
          const pruneRatio = interval === 19 ? (cand.midi >= 74 ? 0.78 : 0.62) : 0.96;
          if (cand.amplitude < lower.amplitude * pruneRatio) {
            isUpperOvertoneGhost = true;
            break;
          }
        }
      }

      // Constructive dual-parent harmonic convergence guard:
      // e.g. C4 (h=3 -> G5) + G4 (h=2 -> G5), or C4 (h=4 -> C6) + F4 (h=3 -> C6).
      if (!isUpperOvertoneGhost && overtoneParentCount >= 2 && cand.midi >= 74) {
        if (cand.amplitude < overtoneParentAmpSum * 0.65) {
          isUpperOvertoneGhost = true;
        }
      }
    }

    if (!isUpperOvertoneGhost) {
      pruned.push({
        midi: cand.midi,
        frequency: cand.frequency,
        cents: cand.cents,
        confidence: cand.confidence,
        amplitude: cand.amplitude,
        ...(cand.rawAmplitude !== undefined ? { rawAmplitude: cand.rawAmplitude } : {}),
        ...(cand.localOnsetRatio !== undefined ? { localOnsetRatio: cand.localOnsetRatio } : {}),
      });
    }
  }

  return pruned;
}

export interface MultiResolutionInput {
  samples2048: Float32Array;
  samples4096: Float32Array;
  samples16384: Float32Array;
  sampleRate: number;
}

export interface MultiResolutionResult {
  detected: DetectedPitch[];
  fastSpec: Float32Array;
  midSpec: Float32Array;
  bassSpec: Float32Array;
  fastFlux: number;
}

/**
 * Breaks the single-window Gabor time-frequency trade-off by fusing three STFT resolutions:
 * - 2048 samples (~42.7 ms): crisp attack transients, NoteOffs, and treble G#4–C8 (MIDI 68..108)
 * - 4096 samples (~85.3 ms): tight mid-register tracking G#3–G4 (MIDI 56..67)
 * - 16384 samples (~341.3 ms): high-resolution bass A0–G3 (MIDI 21..55), gated by 4096 live energy
 *   so released bass keys stop within ~55 ms instead of ringing across a stale 341 ms window.
 */
export function detectMultiResolutionPitches(
  input: MultiResolutionInput,
  options: PolyphonicOptions & {
    prevFastSpec?: Float32Array | null;
    prevMidSpec?: Float32Array | null;
    prevBassSpec?: Float32Array | null;
    bassNoiseProfile?: Float32Array | null;
    midNoiseProfile?: Float32Array | null;
    fastNoiseProfile?: Float32Array | null;
  } = {}
): MultiResolutionResult {
  const { samples2048, samples4096, samples16384, sampleRate } = input;
  const minMidi = options.minMidi ?? 24;
  const maxMidi = options.maxMidi ?? 105;

  const fastSpec = computeMagnitudeSpectrum(samples2048);
  const midSpec = computeMagnitudeSpectrum(samples4096);
  const bassSpec = computeMagnitudeSpectrum(samples16384);

  const fastBinHz = sampleRate / (fastSpec.length * 2);
  const midBinHz = sampleRate / (midSpec.length * 2);
  const bassBinHz = sampleRate / (bassSpec.length * 2);

  // Subtract stationary room noise profiles on ALL 3 bands BEFORE computing full-spectrum reference peaks
  const midNoNoise = subtractNoiseProfile(midSpec, options.midNoiseProfile, 1.65);
  const fastNoNoise = subtractNoiseProfile(fastSpec, options.fastNoiseProfile, 1.65);

  const measureSpecStats = (spec: Float32Array, binHz: number) => {
    const maxBin = Math.min(spec.length - 1, Math.ceil(6200 / binHz));
    let maxVal = 0;
    let sum = 0;
    for (let i = 2; i <= maxBin; i++) {
      const v = spec[i];
      if (v > maxVal) maxVal = v;
      sum += v;
    }
    return { maxVal, avgVal: sum / Math.max(1, maxBin - 1) };
  };

  // Pre-subtraction full-spectrum reference peaks (after optional whitening, matching Band 2/3 scale)
  const midPreRef = options.spectralWhitening
    ? whitenMagnitudeSpectrum(midNoNoise, sampleRate, midSpec.length * 2)
    : midNoNoise;
  const fastPreRef = options.spectralWhitening
    ? whitenMagnitudeSpectrum(fastNoNoise, sampleRate, fastSpec.length * 2)
    : fastNoNoise;
  const midRefStats = measureSpecStats(midPreRef, midBinHz);
  const fastRefStats = measureSpecStats(fastPreRef, fastBinHz);

  const fastFlux = computeSpectralFlux(
    fastSpec,
    options.prevFastSpec ?? null,
    Math.min(fastSpec.length, Math.ceil(5000 / fastBinHz))
  );

  const merged: DetectedPitch[] = [];

  // Instantaneous 42.7ms/85.3ms envelope sensor for ANY pitch (A0..C8):
  // Requires fundamental presence in midSpec/fastSpec for notes >= G2 (98 Hz) so a subsequent
  // chord's shared overtone (e.g. G4's 2nd harmonic at 784 Hz = C4's 3rd harmonic!) never keeps
  // a released C4 falsely alive!
  const measureFastVoiceEnergy = (
    fSpec: Float32Array,
    mSpec: Float32Array,
    f0: number,
    midi: number
  ): number => {
    const midF0Bin = f0 / midBinHz;
    const fastF0Bin = f0 / fastBinHz;
    const fundPeak =
      midi >= 55 && fastF0Bin >= 4
        ? sampleBinPeak(fSpec, fastF0Bin, Math.max(1.2, fastF0Bin * 0.035)).peak
        : midF0Bin >= 3
          ? sampleBinPeak(mSpec, midF0Bin, Math.max(1.2, midF0Bin * 0.035)).peak
          : sampleBinPeak(fSpec, (f0 * 2) / fastBinHz, 1.5).peak;

    // If fundamental has already stopped vibrating for notes >= G2 (MIDI 43), return 0 immediately
    if (midi >= 43 && fundPeak < 1e-4) {
      return 0;
    }

    const h2Bin = (f0 * 2) / fastBinHz;
    const h2Peak =
      h2Bin >= 2 && h2Bin < fSpec.length - 2
        ? sampleBinPeak(fSpec, h2Bin, Math.max(1.2, h2Bin * 0.035)).peak
        : 0;

    // Cap h2 contribution relative to live fundamental so shared upper chord harmonics can't spoof energy
    const safeH2 = midi >= 43 ? Math.min(h2Peak, fundPeak * 1.6) : h2Peak;
    return fundPeak + safeH2 * 0.55;
  };

  // 1. Bass band: MIDI 21..55 (A0..G3) from 16384 STFT (2.93 Hz/bin),
  //    with temporal gating, rawAmplitude, and localOnsetRatio driven by the 42.7ms/85.3ms windows!
  //    Keeping G#3..E5 (56..76) together in Band 2 eliminates timing skew between C4 and its C5 overtone!
  const cleanedMidSpec = new Float32Array(midPreRef);
  const cleanedFastSpec = new Float32Array(fastPreRef);

  const cancelDetectedFromSpectrum = (
    spec: Float32Array,
    rawSpec: Float32Array,
    specBinHz: number,
    note: DetectedPitch,
    prevSpec?: Float32Array | null
  ) => {
    const f0 = note.frequency;
    const rootBin = f0 / specBinHz;
    const rootRawPeak = sampleBinPeak(
      rawSpec,
      rootBin,
      Math.max(1.5, rootBin * 0.03)
    ).peak;
    const prevRootPeak = prevSpec
      ? sampleBinPeak(prevSpec, rootBin, Math.max(1.5, rootBin * 0.03)).peak
      : 0;
    const rootIsFresh = prevSpec ? rootRawPeak > Math.max(prevRootPeak, 1e-5) * 1.40 : false;
    const isDeepBassRollOff = note.midi < 48;
    const isMidBassRollOff = note.midi <= 55; // <= G3 (196 Hz), still inside small-speaker bass roll-off (<220 Hz)

    for (let h = 1; h <= 8; h++) {
      const targetBin = (f0 * h) / specBinHz;
      if (targetBin >= spec.length - 2) break;
      const { peak, peakBin } =
        h === 1
          ? sampleBinPeak(spec, targetBin, Math.max(1.5, targetBin * 0.03))
          : sampleHarmonicPeak(spec, f0, h, note.midi, specBinHz, 0.025);
      if (peak <= 0) continue;

      // Measure harmonic-to-root ratio and fresh onset on UNWHITENED rawSpec vs prevSpec (apples-to-apples!)
      const harmRawPeak = sampleBinPeak(rawSpec, peakBin, Math.max(1.5, targetBin * 0.03)).peak;
      const prevHarmPeak =
        h > 1 && prevSpec
          ? sampleBinPeak(prevSpec, peakBin, Math.max(1.5, targetBin * 0.03)).peak
          : 0;
      const harmHasIndependentStrike =
        h > 1 &&
        Boolean(prevSpec) &&
        !rootIsFresh &&
        harmRawPeak > Math.max(prevHarmPeak, 1e-5) * 1.65 &&
        harmRawPeak > rootRawPeak * (isDeepBassRollOff ? 0.90 : 0.72);
      // Scale subtraction caps from raw harmonic ratio into whitened `spec` units
      const rawToSpec = harmRawPeak > 1e-7 ? peak / harmRawPeak : 1.0;

      let sub: number;
      if (h === 1) {
        sub = peak * 0.99;
      } else if (h === 2) {
        // Erase single-note 2nd harmonics cleanly — even when room comb-filtering + speaker bass roll-off
        // boosts h=2 up to ~2.3x above the fundamental! Confirm a real played octave using either:
        // (a) an independent fresh strike at 2*f0 while f0 is decaying, OR
        // (b) strong energy at 6*f0 (the upper octave's own 3rd harmonic, ~0.35-0.48x vs ~0.10x for a single note).
        const isExpectedOct = options.expectedMidis?.includes(note.midi + 12) ?? false;
        const h6Bin = (f0 * 6) / specBinHz;
        const h6RawPeak =
          h6Bin < rawSpec.length - 2
            ? sampleBinPeak(rawSpec, h6Bin, Math.max(1.5, h6Bin * 0.036)).peak
            : 0;
        const hasOctaveH3Proof = h6RawPeak >= harmRawPeak * 0.27;
        const singleOctLimit =
          isMidBassRollOff && !hasOctaveH3Proof
            ? 2.45
            : isDeepBassRollOff
              ? 1.85
              : isMidBassRollOff
                ? 1.45
                : 1.18;
        if (isExpectedOct) {
          sub = Math.min(peak, rootRawPeak * 0.72 * rawToSpec) * 0.94;
        } else if (harmHasIndependentStrike || harmRawPeak > rootRawPeak * singleOctLimit) {
          sub = Math.min(peak, rootRawPeak * (isDeepBassRollOff ? 1.15 : isMidBassRollOff ? 1.0 : 0.85) * rawToSpec) * 0.92;
        } else {
          sub = peak * 0.98;
        }
      } else if (h === 3) {
        // Preserve genuine played 12ths (e.g. A2 + E4, C3 + G4, A3 + E5):
        // A real struck note at 3*f0 carries its OWN strong 3rd harmonic at 9*f0 (>= 20% of its peak),
        // whereas a single note's 9th partial is negligible (< 5% of h=3) even with speaker bass roll-off.
        const h9Bin = (f0 * 9) / specBinHz;
        const h9RawPeak =
          h9Bin < rawSpec.length - 2
            ? sampleBinPeak(rawSpec, h9Bin, Math.max(1.5, h9Bin * 0.04)).peak
            : 0;
        const looksLikeRealTwelfth =
          (options.expectedMidis?.includes(note.midi + 19) ?? false) ||
          harmHasIndependentStrike ||
          (harmRawPeak > rootRawPeak * 1.05 &&
            h9RawPeak > Math.max(rootRawPeak * 0.14, harmRawPeak * 0.20));
        sub = looksLikeRealTwelfth
          ? Math.min(peak, rootRawPeak * 0.58 * rawToSpec) * 0.92
          : peak * 0.98;
      } else {
        // h=4..8: erase single-note upper partials, but protect freshly struck right-hand chord tones
        // sitting 2+ octaves above a held bass note (e.g. C5 over C3, B4 over B2, A4 over A2, E4 over E2)!
        const harmonicSemitones: Record<number, number> = { 4: 24, 5: 28, 6: 31, 7: 34, 8: 36 };
        const isExpectedUpper =
          options.expectedMidis?.includes(note.midi + (harmonicSemitones[h] ?? 0)) ?? false;
        const ownH2Bin = (f0 * h * 2) / specBinHz;
        const ownH2RawPeak =
          ownH2Bin < rawSpec.length - 2
            ? sampleBinPeak(rawSpec, ownH2Bin, Math.max(1.5, ownH2Bin * 0.035)).peak
            : 0;
        const singleUpperLimit = isDeepBassRollOff ? 1.35 : isMidBassRollOff ? 1.12 : 0.85;
        const looksLikeRealChordTone =
          isExpectedUpper ||
          harmHasIndependentStrike ||
          (harmRawPeak > rootRawPeak * singleUpperLimit && ownH2RawPeak > harmRawPeak * 0.22);
        sub = looksLikeRealChordTone
          ? Math.min(peak, rootRawPeak * (isDeepBassRollOff ? 0.80 : 0.42) * rawToSpec) * 0.90
          : peak * 0.98;
      }

      // Flat-top Tukey window wide enough to wipe the entire Hann main lobe without blasting sideways
      // across multiple low-frequency semitones
      const radius = Math.max(h === 1 ? 2 : 3, Math.ceil(targetBin * (h === 1 ? 0.026 : 0.034)));
      const flatCore = Math.max(h === 1 ? 1.0 : 1.5, radius * 0.50);
      const lo = Math.max(0, Math.floor(peakBin - radius));
      const hi = Math.min(spec.length - 1, Math.ceil(peakBin + radius));
      for (let b = lo; b <= hi; b++) {
        const absDist = Math.abs(b - peakBin);
        let shape: number;
        if (absDist <= flatCore) {
          shape = 1.0;
        } else {
          const t = (absDist - flatCore) / Math.max(0.5, radius - flatCore + 0.5);
          shape = t >= 1 ? 0 : 0.5 * (1 + Math.cos(Math.PI * t));
        }
        spec[b] = Math.max(0, spec[b] - sub * shape);
      }
    }
  };

  if (minMidi <= 55) {
    const bassCandidates = detectPolyphonicPitches(bassSpec, sampleRate, bassSpec.length * 2, {
      ...options,
      minMidi,
      maxMidi: Math.min(maxMidi, 55),
      maxNotes: 4,
      noiseProfile: options.bassNoiseProfile ?? options.noiseProfile ?? null,
      prevMagnitudes: options.prevBassSpec ?? null,
    });

    for (const b of bassCandidates) {
      const fastLiveEnergy = measureFastVoiceEnergy(fastSpec, midSpec, b.frequency, b.midi);
      const bassH2Bin = (b.frequency * 2) / bassBinHz;
      const bassWindowEnergy =
        (b.rawAmplitude ?? sampleBinPeak(bassSpec, b.frequency / bassBinHz, 2).peak) +
        sampleBinPeak(bassSpec, bassH2Bin, Math.max(2, bassH2Bin * 0.03)).peak * 0.55;

      // Gate stale 341ms bass tails using instantaneous 42.7ms/85.3ms fundamental energy
      if (bassWindowEnergy <= 0 || fastLiveEnergy >= bassWindowEnergy * 0.24) {
        const prevFastEnergy =
          options.prevFastSpec && options.prevMidSpec
            ? measureFastVoiceEnergy(options.prevFastSpec, options.prevMidSpec, b.frequency, b.midi)
            : undefined;
        const fastOnsetRatio =
          prevFastEnergy !== undefined
            ? fastLiveEnergy / Math.max(prevFastEnergy, 1e-4)
            : b.localOnsetRatio;
        // Combine fast onset responsiveness with 16384-FFT frequency selectivity so adjacent
        // semitone attacks (e.g. C#3 striking 0.67 bins from C3 in midSpec) never falsely
        // spike C3's localOnsetRatio and trigger a ghost re-strike!
        const selectiveOnsetRatio =
          fastOnsetRatio !== undefined && b.localOnsetRatio !== undefined
            ? Math.min(fastOnsetRatio, b.localOnsetRatio * 1.05)
            : fastOnsetRatio;

        const enriched: DetectedPitch = {
          ...b,
          rawAmplitude: fastLiveEnergy,
          ...(selectiveOnsetRatio !== undefined ? { localOnsetRatio: selectiveOnsetRatio } : {}),
        };
        merged.push(enriched);
        cancelDetectedFromSpectrum(cleanedMidSpec, midNoNoise, midBinHz, b, options.prevMidSpec);
        cancelDetectedFromSpectrum(cleanedFastSpec, fastNoNoise, fastBinHz, b, options.prevFastSpec);
      }
    }
  }

  // 2. Mid band: MIDI 56..76 (G#3..E5) from 4096 STFT (~85 ms window), with 42.7ms fast envelope.
  //    Because C4 (60) and C5 (72) share this exact window, C4 cancels C5 on frame 1 with zero skew!
  if (maxMidi >= 56 && minMidi <= 76) {
    const midCandidates = detectPolyphonicPitches(cleanedMidSpec, sampleRate, midSpec.length * 2, {
      ...options,
      minMidi: Math.max(minMidi, 56),
      maxMidi: Math.min(maxMidi, 76),
      maxNotes: 5,
      spectralWhitening: false,
      noiseProfile: null,
      referenceGlobalMax: midRefStats.maxVal,
      referenceAvgMag: midRefStats.avgVal,
      prevMagnitudes: options.prevMidSpec ?? null,
    });
    for (const m of midCandidates) {
      // Guard against a premature Band-2 single-note octave overtone (e.g. C4..G4) firing 1-2 frames
      // before its Band-1 bass root (C3..G3) finishes filling the 16384 window.
      // Skip this guard when multiple Band-2 chord tones are present (e.g. C4+E4+G4 in Piano Man)!
      const subMidi = m.midi - 12;
      if (
        midCandidates.length === 1 &&
        subMidi >= minMidi &&
        subMidi <= 55 &&
        !merged.some((p) => p.midi === subMidi) &&
        !(options.expectedMidis?.includes(m.midi) ?? false)
      ) {
        const subF0 = midiToFrequency(subMidi, options.a4Hz ?? 440);
        const subBin = subF0 / midBinHz;
        const subH3Bin = (subF0 * 3) / midBinHz;
        if (subBin >= 3 && subH3Bin < midPreRef.length - 2) {
          const subPeak = sampleBinPeak(midPreRef, subBin, 1.5).peak;
          const mPeak = sampleBinPeak(midPreRef, m.frequency / midBinHz, 1.5).peak;
          const subH3Peak = sampleBinPeak(midPreRef, subH3Bin, Math.max(1.5, subH3Bin * 0.03)).peak;
          if (subPeak > mPeak * 0.38 && subH3Peak > mPeak * 0.32) {
            continue;
          }
        }
      }

      const fastLiveEnergy = measureFastVoiceEnergy(fastSpec, midSpec, m.frequency, m.midi);
      const prevFastEnergy =
        options.prevFastSpec && options.prevMidSpec
          ? measureFastVoiceEnergy(options.prevFastSpec, options.prevMidSpec, m.frequency, m.midi)
          : undefined;
      const fastOnsetRatio =
        prevFastEnergy !== undefined
          ? fastLiveEnergy / Math.max(prevFastEnergy, 1e-4)
          : m.localOnsetRatio;
      // Measure true unwhitened 4096-FFT onset ratio (apples-to-apples against prevMidSpec)
      // so adjacent semitones in 2048-FFT (e.g. D#4 vs E4) can't bleed, while real repeated keys re-strike!
      let midRawOnsetRatio = m.localOnsetRatio;
      if (options.prevMidSpec && options.prevMidSpec.length === midNoNoise.length) {
        const mBin = m.frequency / midBinHz;
        const tol = Math.max(1.2, mBin * 0.022);
        const curMid = sampleBinPeak(midNoNoise, mBin, tol).peak;
        const prevMid = sampleBinPeak(options.prevMidSpec, mBin, tol).peak;
        midRawOnsetRatio = curMid / Math.max(prevMid, 1e-4);
      }
      const selectiveOnsetRatio =
        fastOnsetRatio !== undefined && midRawOnsetRatio !== undefined
          ? Math.min(fastOnsetRatio, midRawOnsetRatio * 1.12)
          : fastOnsetRatio;

      merged.push({
        ...m,
        rawAmplitude: fastLiveEnergy,
        ...(selectiveOnsetRatio !== undefined ? { localOnsetRatio: selectiveOnsetRatio } : {}),
      });
      cancelDetectedFromSpectrum(cleanedFastSpec, fastNoNoise, fastBinHz, m, options.prevFastSpec);
    }
  }

  // 3. Treble band: MIDI 77..108 (F5..C8) from 2048 STFT (~42.7 ms window)
  if (maxMidi >= 77) {
    const trebleCandidates = detectPolyphonicPitches(cleanedFastSpec, sampleRate, fastSpec.length * 2, {
      ...options,
      minMidi: Math.max(minMidi, 77),
      maxMidi,
      maxNotes: 4,
      spectralWhitening: false,
      noiseProfile: null,
      referenceGlobalMax: fastRefStats.maxVal,
      referenceAvgMag: fastRefStats.avgVal,
      prevMagnitudes: options.prevFastSpec ?? null,
    });
    for (const t of trebleCandidates) {
      const fastLiveEnergy = measureFastVoiceEnergy(fastSpec, midSpec, t.frequency, t.midi);
      merged.push({
        ...t,
        rawAmplitude: fastLiveEnergy,
      });
    }
  }

  // Cross-band harmonic ladder pruning (so bass notes in 16k prune their upper harmonics in 4k/2k)
  merged.sort((a, b) => a.midi - b.midi);
  const expectedSet = options.expectedMidis ? new Set(options.expectedMidis) : null;
  const finalPitches: DetectedPitch[] = [];

  for (const cand of merged) {
    if (finalPitches.some((p) => p.midi === cand.midi)) continue;
    const isExpected = expectedSet?.has(cand.midi) ?? false;
    let isCrossBandGhost = false;

    if (!isExpected) {
      for (const lower of finalPitches) {
        const interval = cand.midi - lower.midi;
        const lowerRaw = lower.rawAmplitude ?? lower.amplitude;
        const candRaw = cand.rawAmplitude ?? cand.amplitude;

        // Adjacent semitone bleed across band boundary (e.g. D#4 in Band 1 vs E4 in Band 2)
        if (interval === 1 && candRaw < lowerRaw * 0.48) {
          isCrossBandGhost = true;
          break;
        }

        if (ALL_OVERTONE_SEMITONES.has(interval)) {
          // Only allow an independent strike override if the candidate also carries meaningful energy
          const hasStrongIndependentStrike =
            (cand.localOnsetRatio ?? 0) >= 2.2 && candRaw >= lowerRaw * 0.42;
          if (!hasStrongIndependentStrike) {
            const ratioLimit = interval === 12 ? 0.85 : interval === 19 ? 0.78 : 0.96;
            if (candRaw < lowerRaw * ratioLimit) {
              isCrossBandGhost = true;
              break;
            }
          }
        }
      }
    }

    if (!isCrossBandGhost) {
      finalPitches.push(cand);
    }
  }

  const maxTotal = options.maxNotes ?? 6;
  if (finalPitches.length > maxTotal) {
    finalPitches.sort((a, b) => b.confidence - a.confidence);
    finalPitches.length = maxTotal;
    finalPitches.sort((a, b) => a.midi - b.midi);
  }

  return {
    detected: finalPitches,
    fastSpec,
    midSpec,
    bassSpec,
    fastFlux,
  };
}

export interface TrackedNoteEvent {
  type: 'noteon' | 'noteoff';
  midi: number;
  cents: number;
  confidence: number;
  velocity: number;
  /** Acoustic onset timestamp (ms), back-dated to initial transient start for tight rhythm recording */
  onsetTimestampMs?: number;
}

export interface PitchTrackerFrameContext {
  hasOnset?: boolean;
  expectedMidis?: number[];
  /** Deterministic audio/monotonic timestamp in ms */
  timestampMs?: number;
  /** Elapsed ms since previous frame (normalizes behavior across 30Hz, 60Hz, 120Hz, and 10.7ms AudioWorklet hops) */
  dtMs?: number;
}

interface TrackerSlot {
  active: boolean;
  presentStreak: number;
  absentStreak: number;
  activeAgeUnits: number;
  lastCents: number;
  lastConfidence: number;
  lastAmplitude: number;
  peakAmplitude: number;
  peakRawAmplitude: number;
  valleyAmplitude: number;
  valleyRawAmplitude: number;
  reStrikeArmedTtl: number;
  hadLocalOnset: boolean;
  firstSeenTimestampMs?: number;
}

interface RecentFundamental {
  amplitude: number;
  rawAmplitude: number;
  ttlFrames: number;
}

const RECENT_FUNDAMENTAL_TTL_FRAMES = 38; // ~630ms sustain/reverb tail memory

/**
 * Debounces raw per-frame pitch detections into stable NoteOn / NoteOff events
 * with per-note onset gating, absolute-energy decay-tail harmonic suppression,
 * and active-neighbor semitone bleed rejection.
 */
export class PitchTracker {
  private slots = new Map<number, TrackerSlot>();
  private recentFundamentals = new Map<number, RecentFundamental>();
  private onsetFrames: number;
  private releaseFrames: number;

  constructor(onsetFrames = 3, releaseFrames = 6) {
    this.onsetFrames = onsetFrames;
    this.releaseFrames = releaseFrames;
  }

  private isDecayHarmonicGhost(
    candidate: DetectedPitch,
    slotHadLocalOnset: boolean,
    context?: PitchTrackerFrameContext
  ): boolean {
    if (!context) return false;
    if (context.expectedMidis?.includes(candidate.midi)) return false;

    // When per-note local onset energy is available, require an actual energy jump at THIS
    // note's own frequency (so striking a bass note F2 does not unmask a ringing G5 overtone!).
    // Fall back to global context.hasOnset when localOnsetRatio is omitted (e.g. unit tests).
    const hasFreshStrike =
      candidate.localOnsetRatio !== undefined
        ? slotHadLocalOnset || candidate.localOnsetRatio >= 1.65
        : Boolean(context.hasOnset);
    if (hasFreshStrike) return false;

    const candRaw = candidate.rawAmplitude;

    // Check against currently active notes
    for (const [baseMidi, slot] of this.slots) {
      if (!slot.active || baseMidi >= candidate.midi) continue;
      const interval = candidate.midi - baseMidi;
      if (DECAY_HARMONIC_SEMITONES.has(interval)) {
        if (candRaw !== undefined && slot.peakRawAmplitude > 0) {
          if (candRaw < slot.peakRawAmplitude * 0.72) return true;
        } else if (candidate.amplitude < slot.peakAmplitude * 0.62) {
          return true;
        }
      }
    }

    // Check against recently released notes (sustain/reverb tail)
    for (const [baseMidi, recent] of this.recentFundamentals) {
      if (baseMidi >= candidate.midi) continue;
      const interval = candidate.midi - baseMidi;
      if (DECAY_HARMONIC_SEMITONES.has(interval)) {
        if (candRaw !== undefined && recent.rawAmplitude > 0) {
          if (candRaw < recent.rawAmplitude * 0.72) return true;
        } else if (candidate.amplitude < recent.amplitude * 0.62) {
          return true;
        }
      }
    }

    return false;
  }

  private isSemitoneBleedGhost(
    candidate: DetectedPitch,
    slotHadLocalOnset: boolean,
    context?: PitchTrackerFrameContext
  ): boolean {
    if (!context) return false;
    if (context.expectedMidis?.includes(candidate.midi)) return false;

    const hasStrongLocalStrike =
      candidate.localOnsetRatio !== undefined
        ? slotHadLocalOnset || candidate.localOnsetRatio >= 1.85
        : false;
    if (hasStrongLocalStrike) return false;

    const candRaw = candidate.rawAmplitude;

    for (const offset of [-1, 1]) {
      const neighborMidi = candidate.midi + offset;
      const activeNeighbor = this.slots.get(neighborMidi);
      if (activeNeighbor?.active) {
        if (candRaw !== undefined && activeNeighbor.peakRawAmplitude > 0) {
          if (candRaw < activeNeighbor.peakRawAmplitude * 0.62) return true;
        } else if (candidate.amplitude < activeNeighbor.peakAmplitude * 0.56) {
          return true;
        }
      }

      const recentNeighbor = this.recentFundamentals.get(neighborMidi);
      // Only guard recent semitone neighbors for ~220ms after release (spectral transition bleed)
      if (recentNeighbor && recentNeighbor.ttlFrames >= RECENT_FUNDAMENTAL_TTL_FRAMES - 14) {
        if (candRaw !== undefined && recentNeighbor.rawAmplitude > 0) {
          if (candRaw < recentNeighbor.rawAmplitude * 0.52) return true;
        } else if (candidate.amplitude < recentNeighbor.amplitude * 0.48) {
          return true;
        }
      }
    }

    return false;
  }

  public update(
    detections: DetectedPitch[],
    context?: PitchTrackerFrameContext
  ): TrackedNoteEvent[] {
    const events: TrackedNoteEvent[] = [];
    const seen = new Map<number, DetectedPitch>();
    for (const d of detections) {
      seen.set(d.midi, d);
    }

    const stepUnits =
      context?.dtMs !== undefined && Number.isFinite(context.dtMs) && context.dtMs > 0
        ? Math.max(0.25, Math.min(4.0, context.dtMs / 16.6667))
        : 1;

    // Decay TTL on recently released fundamentals
    for (const [midi, rec] of this.recentFundamentals) {
      rec.ttlFrames -= stepUnits;
      if (rec.ttlFrames <= 0) {
        this.recentFundamentals.delete(midi);
      }
    }

    // Retroactive pre-attack harmonic & semitone cancellation:
    // If a stronger fundamental arrives in this frame, cancel any not-yet-active pending slot
    // sitting on its harmonic partials (+12..+36) or ±1 semitone skirts so 20-60ms attack blips never fire.
    for (const [lowMidi, lowDet] of seen) {
      for (const offset of DECAY_HARMONIC_SEMITONES) {
        const harmMidi = lowMidi + offset;
        if (context?.expectedMidis?.includes(harmMidi)) continue;
        const pending = this.slots.get(harmMidi);
        if (pending && !pending.active && !seen.has(harmMidi)) {
          pending.presentStreak = 0;
        }
      }
      for (const semiOffset of [-1, 1]) {
        const adjMidi = lowMidi + semiOffset;
        if (context?.expectedMidis?.includes(adjMidi)) continue;
        const pending = this.slots.get(adjMidi);
        if (pending && !pending.active && pending.peakAmplitude < lowDet.amplitude * 0.72) {
          pending.presentStreak = 0;
        }
      }
    }

    // Increment presence for detected notes
    for (const [midi, d] of seen) {
      let slot = this.slots.get(midi);
      const isAlreadyActive = slot?.active ?? false;
      const isExpected = context?.expectedMidis?.includes(midi) ?? false;

      // Reject ultra-low-confidence floor sparkles in unguided live mic mode
      if (!isAlreadyActive && context && !isExpected && d.confidence < 0.30) {
        continue;
      }

      const prevLocalOnset = slot?.hadLocalOnset ?? false;
      const thisFrameLocalOnset =
        d.localOnsetRatio !== undefined ? d.localOnsetRatio >= 1.65 : false;

      // Suppress ringing decay-tail harmonic ghosts and adjacent-semitone skirt leaks
      if (
        !isAlreadyActive &&
        (this.isDecayHarmonicGhost(d, prevLocalOnset, context) ||
          this.isSemitoneBleedGhost(d, prevLocalOnset, context))
      ) {
        continue;
      }

      if (!slot) {
        slot = {
          active: false,
          presentStreak: 0,
          absentStreak: 0,
          activeAgeUnits: 0,
          lastCents: d.cents,
          lastConfidence: d.confidence,
          lastAmplitude: d.amplitude,
          peakAmplitude: d.amplitude,
          peakRawAmplitude: d.rawAmplitude ?? 0,
          valleyAmplitude: d.amplitude,
          valleyRawAmplitude: d.rawAmplitude ?? d.amplitude,
          reStrikeArmedTtl: 0,
          hadLocalOnset: thisFrameLocalOnset,
          firstSeenTimestampMs: context?.timestampMs,
        };
        this.slots.set(midi, slot);
      }

      if (slot.presentStreak === 0) {
        slot.firstSeenTimestampMs = context?.timestampMs;
      }

      // Per-note Re-Strike Detection (supports rapid repeated keys while resisting room-reverb comb beating):
      // Step A: Arm re-strike when an active key has decayed into a clear valley and receives a crisp onset spark.
      // Step B: Fire noteoff + noteon once the new strike's amplitude climbs clearly above the valley.
      if (slot.active && slot.activeAgeUnits >= 5.0) {
        const curRaw = d.rawAmplitude;
        const hadValley =
          curRaw !== undefined && slot.peakRawAmplitude > 0
            ? slot.valleyRawAmplitude <= slot.peakRawAmplitude * 0.78
            : slot.valleyAmplitude <= slot.peakAmplitude * 0.78;

        // Require an energy jump at THIS note's own frequency when localOnsetRatio is available,
        // allowing a slightly gentler local jump when global spectral flux also confirms a hammer strike.
        const onsetSpark =
          d.localOnsetRatio !== undefined
            ? d.localOnsetRatio >= 1.55 || (Boolean(context?.hasOnset) && d.localOnsetRatio >= 1.26)
            : Boolean(context?.hasOnset);

        if (hadValley && onsetSpark) {
          slot.reStrikeArmedTtl = 3.2;
        }

        if (slot.reStrikeArmedTtl > 0) {
          const climbedAboveValley =
            curRaw !== undefined && slot.peakRawAmplitude > 0
              ? curRaw >= Math.max(slot.valleyRawAmplitude * 1.42, slot.peakRawAmplitude * 0.36)
              : d.amplitude >= Math.max(0.28, slot.valleyAmplitude * 1.42);

          if (climbedAboveValley) {
            events.push({
              type: 'noteoff',
              midi,
              cents: slot.lastCents,
              confidence: slot.lastConfidence,
              velocity: 0,
            });
            const strikeVel = Math.max(0.35, Math.min(1, d.amplitude));
            slot.activeAgeUnits = 0;
            slot.reStrikeArmedTtl = 0;
            slot.peakAmplitude = d.amplitude;
            slot.peakRawAmplitude = d.rawAmplitude ?? 0;
            slot.valleyAmplitude = d.amplitude;
            slot.valleyRawAmplitude = d.rawAmplitude ?? d.amplitude;
            slot.firstSeenTimestampMs = context?.timestampMs;
            events.push({
              type: 'noteon',
              midi,
              cents: d.cents,
              confidence: d.confidence,
              velocity: strikeVel,
              ...(context?.timestampMs !== undefined
                ? { onsetTimestampMs: context.timestampMs }
                : {}),
            });
            continue;
          }
          slot.reStrikeArmedTtl = Math.max(0, slot.reStrikeArmedTtl - stepUnits);
        }
      }

      slot.presentStreak += stepUnits;
      slot.absentStreak = 0;
      if (slot.active) {
        slot.activeAgeUnits += stepUnits;
        if (slot.activeAgeUnits >= 2.0) {
          slot.valleyAmplitude = Math.min(slot.valleyAmplitude, d.amplitude);
          if (d.rawAmplitude !== undefined) {
            slot.valleyRawAmplitude = Math.min(slot.valleyRawAmplitude, d.rawAmplitude);
          }
        }
      }
      slot.lastCents = d.cents;
      slot.lastConfidence = d.confidence;
      slot.lastAmplitude = d.amplitude;
      slot.peakAmplitude = Math.max(slot.peakAmplitude, d.amplitude);
      if (d.rawAmplitude !== undefined) {
        slot.peakRawAmplitude = Math.max(slot.peakRawAmplitude, d.rawAmplitude);
      }
      if (thisFrameLocalOnset) {
        slot.hadLocalOnset = true;
      }

      // Adaptive onset debounce:
      // - Expected high-confidence notes: 1 frame faster during Wait Mode
      // - Weak floor-level / low-confidence unguided notes: +3 frames (~100ms) to filter transient blips
      // - Moderate-quiet or high-register (D5+) unguided notes: +2 frames (~83ms) so attack overtones settle
      let requiredOnset = this.onsetFrames;
      if (isExpected && d.confidence >= 0.82 && this.onsetFrames > 2) {
        requiredOnset = this.onsetFrames - 1;
      } else if (context && !isExpected && (d.amplitude < 0.38 || d.confidence < 0.45)) {
        requiredOnset = this.onsetFrames + 3;
      } else if (context && !isExpected && (d.amplitude < 0.46 || midi >= 74)) {
        requiredOnset = this.onsetFrames + 2;
      }

      if (!slot.active && slot.presentStreak >= requiredOnset) {
        slot.active = true;
        slot.activeAgeUnits = 0;
        slot.valleyAmplitude = d.amplitude;
        slot.valleyRawAmplitude = d.rawAmplitude ?? d.amplitude;
        const onsetTs = slot.firstSeenTimestampMs ?? context?.timestampMs;
        events.push({
          type: 'noteon',
          midi,
          cents: d.cents,
          confidence: d.confidence,
          velocity: Math.max(0.35, Math.min(1, d.amplitude)),
          ...(onsetTs !== undefined ? { onsetTimestampMs: onsetTs } : {}),
        });
      }
    }

    // Increment absence for notes not seen in this frame
    for (const [midi, slot] of this.slots) {
      if (seen.has(midi)) continue;
      slot.presentStreak = 0;
      slot.absentStreak += stepUnits;
      if (slot.active) {
        slot.activeAgeUnits += stepUnits;
        // Only reset valley to 0 after 2+ absent units so a single 1-frame flicker never spoofs a fake re-strike
        if (slot.absentStreak >= 2.0) {
          slot.valleyAmplitude = 0;
          slot.valleyRawAmplitude = 0;
        }
      }
      if (slot.active && slot.absentStreak >= this.releaseFrames) {
        slot.active = false;
        this.recentFundamentals.set(midi, {
          amplitude: slot.peakAmplitude,
          rawAmplitude: slot.peakRawAmplitude,
          ttlFrames: RECENT_FUNDAMENTAL_TTL_FRAMES,
        });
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
    this.recentFundamentals.clear();
    return events;
  }
}
