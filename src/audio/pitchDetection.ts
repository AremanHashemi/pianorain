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
const UPPER_OVERTONE_SEMITONES = new Set([19, 24, 28, 31, 34, 36]);
const DECAY_HARMONIC_SEMITONES = new Set([12, 19, 24, 28]);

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
  const residual = subtractNoiseProfile(magnitudes, options.noiseProfile, 1.65);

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

  // Reject broadband noise, silence, and hammer thumps (low crest factor)
  if (globalMax < 1e-4 || globalMax < avgMag * 4.5) {
    return [];
  }

  const detected: Array<DetectedPitch & { fundPeak: number; overtoneScore: number }> = [];
  const usedMidis = new Set<number>();
  const detectedFundByMidi = new Map<number, number>();

  // Thresholds calibrated for clean separation on laptop mics
  const relThresholdBase = 0.34 - sensitivity * 0.21; // ~0.22 at 0.55, ~0.19 at 0.68, ~0.13 at 1.0
  const floorThreshold = Math.max(avgMag * (5.2 - sensitivity * 2.2), globalMax * relThresholdBase);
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

      // Require clear fundamental energy (relaxed for bass/speaker roll-off ONLY when backed by a full harmonic ladder)
      const baseMinFund = midi < 48 ? floorThreshold * 0.58 : floorThreshold * 0.72;
      const laptopBassFloor = midi < 58 ? floorThreshold * 0.16 : floorThreshold * 0.28;
      if (fund.peak < laptopBassFloor) continue;

      // Neighboring semitone spectral-skirt guard (±1 semitone)
      const neighborFund = Math.max(
        detectedFundByMidi.get(midi - 1) ?? 0,
        detectedFundByMidi.get(midi + 1) ?? 0
      );
      if (neighborFund > 0 && fund.peak < neighborFund * 0.42) continue;

      let score = fund.peak * HARMONIC_WEIGHTS[0];
      let activeHarmonics = 1;
      let h2Peak = 0;
      let h3Peak = 0;
      let h4Peak = 0;
      let overtoneSum = 0;

      for (let h = 2; h <= HARMONIC_WEIGHTS.length; h++) {
        const fh = f0 * h;
        const binh = fh / binHz;
        if (binh >= residual.length - 2) break;
        // Widen tolerance slightly at higher harmonics for stiff-string piano inharmonicity
        const tolh = Math.max(1.3, binh * (0.022 + 0.002 * h));
        const harm = sampleBinPeak(residual, binh, tolh);
        if (h === 2) h2Peak = harm.peak;
        if (h === 3) h3Peak = harm.peak;
        if (h === 4) h4Peak = harm.peak;

        const capped = Math.min(harm.peak, fund.peak * 1.45);
        score += capped * HARMONIC_WEIGHTS[h - 1];
        overtoneSum += harm.peak * HARMONIC_WEIGHTS[h - 1];
        if (harm.peak > avgMag * 3.0) activeHarmonics++;
      }

      // If fundamental is below baseMinFund (e.g. phone/laptop mic bass roll-off),
      // only allow it when backed by an unmistakable multi-harmonic ladder (h=2 AND h=3 present!)
      const hasStrongSpeakerLadder =
        activeHarmonics >= 3 && h2Peak > floorThreshold * 0.75 && h3Peak > floorThreshold * 0.55;
      if (fund.peak < baseMinFund && !hasStrongSpeakerLadder) continue;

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

    usedMidis.add(bestMidi);
    detectedFundByMidi.set(bestMidi, bestFundPeak);
    detected.push({
      midi: bestMidi,
      frequency: refinedFreq,
      cents: Math.max(-50, Math.min(50, cents)),
      confidence: Math.min(1, bestScore / (globalMax * 1.5)),
      amplitude: Math.min(1, bestFundPeak / Math.max(globalMax, 1e-6)),
      fundPeak: bestFundPeak,
      overtoneScore: bestOvertoneScore,
    });

    // Check whether this note exhibits a phone/laptop speaker bass-rolled-off harmonic profile:
    // On phone/laptop speakers with bass roll-off, even upper partials (h=4, h=5) exceed the fundamental,
    // whereas in a genuine two-hand chord (e.g. C3 + C4 + E4 + G4) h=4 & h=5 stay below the root.
    const h2Check = sampleBinPeak(residual, (refinedFreq * 2) / binHz, Math.max(1.5, ((refinedFreq * 2) / binHz) * 0.026));
    const h3Check = sampleBinPeak(residual, (refinedFreq * 3) / binHz, Math.max(1.5, ((refinedFreq * 3) / binHz) * 0.028));
    const h4Check = sampleBinPeak(residual, (refinedFreq * 4) / binHz, Math.max(1.5, ((refinedFreq * 4) / binHz) * 0.030));
    const h5Check = sampleBinPeak(residual, (refinedFreq * 5) / binHz, Math.max(1.5, ((refinedFreq * 5) / binHz) * 0.032));
    const isSpeakerBoostedOvertone =
      (Math.max(h2Check.peak, h3Check.peak) > bestFundPeak * 1.25 &&
        h4Check.peak > bestFundPeak * 1.1 &&
        h5Check.peak > bestFundPeak * 0.75) ||
      // Bass-attenuated register (< G3) where 2nd AND 5th/3rd harmonics tower over a weak fundamental
      (bestMidi < 59 &&
        h2Check.peak > bestFundPeak * 1.35 &&
        Math.max(h3Check.peak, h5Check.peak) > bestFundPeak * 1.2 &&
        h5Check.peak > bestFundPeak * 0.9);

    // Iterative harmonic subtraction at refinedFreq (h = 1..8) centered on actual peak bins
    for (let h = 1; h <= 8; h++) {
      const targetBin = (refinedFreq * h) / binHz;
      if (targetBin >= residual.length - 2) break;
      const searchTol = Math.max(1.5, targetBin * (0.020 + 0.0025 * h));
      const { peak, peakBin } = sampleBinPeak(residual, targetBin, searchTol);
      if (peak <= 0) continue;

      let subtractAmount: number;
      if (h === 1) {
        subtractAmount = peak * 0.99;
      } else if (isSpeakerBoostedOvertone) {
        // Phone/laptop speaker: overtones can be 2x-8x louder than fundamental -> erase full overtone peak
        subtractAmount = peak * 0.98;
      } else if (h === 2) {
        // Preserve genuine simultaneous octaves while fully erasing single-note 2nd harmonics
        const expectedCap = expectedSet?.has(bestMidi + 12) ? bestFundPeak * 0.70 : bestFundPeak * 0.92;
        subtractAmount = peak <= bestFundPeak * 1.05 ? peak * 0.97 : Math.min(peak, expectedCap) * 0.96;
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

      const cancelRadius = Math.max(2, Math.ceil(targetBin * 0.026));
      const lo = Math.max(0, Math.floor(peakBin - cancelRadius));
      const hi = Math.min(residual.length - 1, Math.ceil(peakBin + cancelRadius));
      for (let b = lo; b <= hi; b++) {
        const dist = Math.abs(b - peakBin) / (cancelRadius + 0.6);
        const shape = Math.max(0, 1 - dist * dist);
        residual[b] = Math.max(0, residual[b] - subtractAmount * shape);
      }
    }
  }

  // Pass 2: Harmonic-Ladder Pruner
  // Sort low-to-high and strip any residual upper overtones (h=3..8: +19, +24, +28, +31, +34, +36)
  // of a detected lower note unless explicitly expected in the current exercise.
  detected.sort((a, b) => a.midi - b.midi);
  const pruned: DetectedPitch[] = [];
  for (const cand of detected) {
    const isExpected = expectedSet?.has(cand.midi) ?? false;
    let isUpperOvertoneGhost = false;

    if (!isExpected) {
      for (const lower of pruned) {
        const interval = cand.midi - lower.midi;
        if (UPPER_OVERTONE_SEMITONES.has(interval)) {
          // For a 12th (+19, e.g. C4 -> G5 ghost vs C3 + G4 chord), prune ghosts below 0.62x root;
          // for 2+ octave upper partials (+24..+36), prune aggressively unless clearly independent.
          const pruneRatio = interval === 19 ? 0.62 : 0.95;
          if (cand.amplitude < lower.amplitude * pruneRatio) {
            isUpperOvertoneGhost = true;
            break;
          }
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
      });
    }
  }

  return pruned;
}

export interface TrackedNoteEvent {
  type: 'noteon' | 'noteoff';
  midi: number;
  cents: number;
  confidence: number;
  velocity: number;
}

export interface PitchTrackerFrameContext {
  hasOnset?: boolean;
  expectedMidis?: number[];
}

interface TrackerSlot {
  active: boolean;
  presentStreak: number;
  absentStreak: number;
  lastCents: number;
  lastConfidence: number;
  lastAmplitude: number;
  peakAmplitude: number;
}

interface RecentFundamental {
  amplitude: number;
  ttlFrames: number;
}

/**
 * Debounces raw per-frame pitch detections into stable NoteOn / NoteOff events
 * with decay-tail harmonic ghost suppression.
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
    context?: PitchTrackerFrameContext
  ): boolean {
    if (!context) return false;
    // Allow freshly struck notes or explicitly expected notes
    if (context.hasOnset) return false;
    if (context.expectedMidis?.includes(candidate.midi)) return false;

    // Check against currently active notes
    for (const [baseMidi, slot] of this.slots) {
      if (!slot.active || baseMidi >= candidate.midi) continue;
      const interval = candidate.midi - baseMidi;
      if (DECAY_HARMONIC_SEMITONES.has(interval)) {
        if (candidate.amplitude < slot.peakAmplitude * 0.62) {
          return true;
        }
      }
    }

    // Check against recently released notes (sustain/reverb tail)
    for (const [baseMidi, recent] of this.recentFundamentals) {
      if (baseMidi >= candidate.midi) continue;
      const interval = candidate.midi - baseMidi;
      if (DECAY_HARMONIC_SEMITONES.has(interval)) {
        if (candidate.amplitude < recent.amplitude * 0.62) {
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

    // Decay TTL on recently released fundamentals
    for (const [midi, rec] of this.recentFundamentals) {
      rec.ttlFrames--;
      if (rec.ttlFrames <= 0) {
        this.recentFundamentals.delete(midi);
      }
    }

    // Retroactive pre-attack harmonic cancellation:
    // If a lower fundamental arrives in this frame, cancel any not-yet-active pending slot
    // sitting on its harmonic partials (+12, +19, +24, +28) so 20-60ms pre-attack blips never fire.
    for (const [lowMidi] of seen) {
      for (const offset of DECAY_HARMONIC_SEMITONES) {
        const harmMidi = lowMidi + offset;
        if (context?.expectedMidis?.includes(harmMidi)) continue;
        const pending = this.slots.get(harmMidi);
        if (pending && !pending.active && !seen.has(harmMidi)) {
          pending.presentStreak = 0;
        }
      }
    }

    // Increment presence for detected notes
    for (const [midi, d] of seen) {
      let slot = this.slots.get(midi);
      const isAlreadyActive = slot?.active ?? false;

      // Suppress ringing decay-tail harmonic ghosts that weren't active before
      if (!isAlreadyActive && this.isDecayHarmonicGhost(d, context)) {
        continue;
      }

      if (!slot) {
        slot = {
          active: false,
          presentStreak: 0,
          absentStreak: 0,
          lastCents: d.cents,
          lastConfidence: d.confidence,
          lastAmplitude: d.amplitude,
          peakAmplitude: d.amplitude,
        };
        this.slots.set(midi, slot);
      }

      slot.presentStreak++;
      slot.absentStreak = 0;
      slot.lastCents = d.cents;
      slot.lastConfidence = d.confidence;
      slot.lastAmplitude = d.amplitude;
      slot.peakAmplitude = Math.max(slot.peakAmplitude, d.amplitude);

      // Adaptive onset debounce:
      // - Expected high-confidence notes: 1 frame faster during Wait Mode
      // - Quiet or high-register (C5+/E5+) unguided notes: +2 frames (~83ms) so 20-60ms pre-attack
      //   overtone spikes (e.g. A#5 before D#4, B5 before E4, D6 before G4) settle before firing.
      const isExpected = context?.expectedMidis?.includes(midi) ?? false;
      let requiredOnset = this.onsetFrames;
      if (isExpected && d.confidence >= 0.82 && this.onsetFrames > 2) {
        requiredOnset = this.onsetFrames - 1;
      } else if (context && !isExpected && (d.amplitude < 0.42 || midi >= 76)) {
        requiredOnset = this.onsetFrames + 2;
      }

      if (!slot.active && slot.presentStreak >= requiredOnset) {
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
        this.recentFundamentals.set(midi, {
          amplitude: slot.peakAmplitude,
          ttlFrames: 25, // ~400ms reverb/sustain-tail memory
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
