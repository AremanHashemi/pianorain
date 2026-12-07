/**
 * Deterministic PRNG (Mulberry32) so the procedural concert-hall impulse response
 * sounds consistent across reloads and unit tests.
 */
function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a realistic stereo studio / concert-hall impulse response buffer:
 * - Subtle asymmetric early reflections (10–65 ms) for room dimension
 * - Smoothly diffused late reverb tail with progressive high-frequency air damping
 */
export function createHallImpulseResponse(
  ctx: AudioContext,
  durationSec = 2.05,
  decayRate = 3.15
): AudioBuffer {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  // Subtle early reflection taps (delay in seconds, amplitude)
  const earlyTapsL: Array<[number, number]> = [
    [0.011, 0.42],
    [0.019, 0.31],
    [0.029, 0.25],
    [0.043, 0.19],
    [0.058, 0.14],
  ];
  const earlyTapsR: Array<[number, number]> = [
    [0.013, 0.4],
    [0.023, 0.3],
    [0.034, 0.24],
    [0.047, 0.18],
    [0.064, 0.13],
  ];

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    const rand = createMulberry32(ch === 0 ? 0x51a90c11 : 0x72b3e4f9);
    const taps = ch === 0 ? earlyTapsL : earlyTapsR;

    // Seed early reflections
    for (const [delaySec, amp] of taps) {
      const idx = Math.floor(delaySec * sampleRate);
      if (idx < length) {
        data[idx] += amp * (ch === 0 ? 1 : -1);
      }
    }

    // Diffused late tail with progressive low-pass damping (air absorption)
    let lpState = 0;
    const preDelaySamples = Math.floor(0.014 * sampleRate);
    for (let i = preDelaySamples; i < length; i++) {
      const progress = (i - preDelaySamples) / Math.max(1, length - preDelaySamples);
      // Smooth fade-in over first 25 ms so the reverb blooms gently behind the hammer attack
      const fadeIn = Math.min(1, (i - preDelaySamples) / (0.025 * sampleRate));
      const env = fadeIn * Math.pow(1 - progress, decayRate);

      // White noise sample filtered with progressively lower cutoff as tail decays
      const white = rand() * 2 - 1;
      const alpha = Math.max(0.04, 0.36 * (1 - progress * 0.82));
      lpState += alpha * (white - lpState);

      data[i] += lpState * env * 0.55;
    }

    // Soft-normalize channel peak to keep wet bus headroom predictable
    let peak = 0;
    for (let i = 0; i < length; i++) {
      const abs = Math.abs(data[i]);
      if (abs > peak) peak = abs;
    }
    if (peak > 0.0001) {
      const scale = 0.72 / peak;
      for (let i = 0; i < length; i++) {
        data[i] *= scale;
      }
    }
  }

  return buffer;
}
