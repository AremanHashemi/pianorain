/**
 * Deterministic AudioWorkletProcessor for real-time piano pitch tracking & gapless take recording.
 * Runs on the dedicated Web Audio rendering thread (immune to UI jank, 30/120Hz display rates,
 * and background tab requestAnimationFrame throttling).
 */
class MicCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ringSize = 16384;
    this.ring = new Float32Array(this.ringSize);
    this.writeIndex = 0;
    this.filled = 0;

    this.hopSize = 1024; // ~21.3 ms at 48 kHz
    this.hopAccum = new Float32Array(this.hopSize);
    this.hopPos = 0;
    this.hopCounter = 0;
    this.recording = false;

    this.port.onmessage = (event) => {
      const data = event.data;
      if (data && data.type === 'set-recording') {
        this.recording = Boolean(data.recording);
      }
    };
  }

  extractLatest(length) {
    const out = new Float32Array(length);
    const start = (this.writeIndex - length + this.ringSize) % this.ringSize;
    const firstPart = Math.min(length, this.ringSize - start);
    out.set(this.ring.subarray(start, start + firstPart), 0);
    if (firstPart < length) {
      out.set(this.ring.subarray(0, length - firstPart), firstPart);
    }
    return out;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const channel = input[0];
    if (!channel) return true;

    for (let i = 0; i < channel.length; i++) {
      const sample = channel[i];
      this.ring[this.writeIndex] = sample;
      this.writeIndex = (this.writeIndex + 1) % this.ringSize;
      if (this.filled < this.ringSize) this.filled++;

      this.hopAccum[this.hopPos++] = sample;

      if (this.hopPos >= this.hopSize) {
        this.hopPos = 0;
        this.hopCounter++;

        const includeBass16k = this.filled >= 4096 && (this.hopCounter % 2 === 0 || this.hopCounter <= 2);
        const samples2048 = this.filled >= 2048 ? this.extractLatest(2048) : null;
        const samples4096 = this.filled >= 4096 ? this.extractLatest(4096) : null;
        const samples16384 =
          includeBass16k
            ? this.filled >= 16384
              ? this.extractLatest(16384)
              : null
            : null;
        const recordChunk = this.recording ? new Float32Array(this.hopAccum) : null;

        const transferList = [];
        if (samples2048) transferList.push(samples2048.buffer);
        if (samples4096) transferList.push(samples4096.buffer);
        if (samples16384) transferList.push(samples16384.buffer);
        if (recordChunk) transferList.push(recordChunk.buffer);

        this.port.postMessage(
          {
            type: 'hop',
            hopSamples: this.hopSize,
            audioTimeSec: currentTime,
            samples2048,
            samples4096,
            samples16384,
            recordChunk,
          },
          transferList
        );
      }
    }

    return true;
  }
}

registerProcessor('pianorain-mic-capture', MicCaptureProcessor);
