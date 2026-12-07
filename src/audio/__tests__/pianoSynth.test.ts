import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  computeStereoPan,
  PianoSynthEngine,
  UNDAMPED_MIDI_THRESHOLD,
} from '../pianoSynth';
import { createHallImpulseResponse } from '../reverbImpulse';
import { findNearestLoadedSample } from '../sampleLoader';
import { sanitizeDeviceSettings } from '../../storage/progressMerge';

function makeAudioParam(initial = 0) {
  return {
    value: initial,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  };
}

function createMockAudioContext() {
  const oscillators: Array<{
    type: OscillatorType;
    frequency: ReturnType<typeof makeAudioParam>;
    detune: ReturnType<typeof makeAudioParam>;
    connect: ReturnType<typeof vi.fn>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
  }> = [];

  const bufferSources: Array<{
    buffer: AudioBuffer | null;
    playbackRate: ReturnType<typeof makeAudioParam>;
    connect: ReturnType<typeof vi.fn>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
  }> = [];

  const panners: Array<{
    pan: ReturnType<typeof makeAudioParam>;
    connect: ReturnType<typeof vi.fn>;
  }> = [];

  const convolvers: Array<{
    buffer: AudioBuffer | null;
    connect: ReturnType<typeof vi.fn>;
  }> = [];

  const ctx = {
    currentTime: 1.0,
    sampleRate: 44100,
    state: 'running' as AudioContextState,
    destination: { connect: vi.fn() },
    resume: vi.fn().mockResolvedValue(undefined),
    createGain: vi.fn(() => ({
      gain: makeAudioParam(1),
      connect: vi.fn(),
    })),
    createBiquadFilter: vi.fn(() => ({
      type: 'lowpass' as BiquadFilterType,
      frequency: makeAudioParam(1000),
      Q: makeAudioParam(1),
      gain: makeAudioParam(0),
      connect: vi.fn(),
    })),
    createDynamicsCompressor: vi.fn(() => ({
      threshold: makeAudioParam(-12),
      knee: makeAudioParam(20),
      ratio: makeAudioParam(5),
      attack: makeAudioParam(0.004),
      release: makeAudioParam(0.16),
      connect: vi.fn(),
    })),
    createOscillator: vi.fn(() => {
      const osc = {
        type: 'sine' as OscillatorType,
        frequency: makeAudioParam(440),
        detune: makeAudioParam(0),
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      oscillators.push(osc);
      return osc;
    }),
    createBufferSource: vi.fn(() => {
      const src = {
        buffer: null as AudioBuffer | null,
        playbackRate: makeAudioParam(1),
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      bufferSources.push(src);
      return src;
    }),
    createStereoPanner: vi.fn(() => {
      const panner = {
        pan: makeAudioParam(0),
        connect: vi.fn(),
      };
      panners.push(panner);
      return panner;
    }),
    createConvolver: vi.fn(() => {
      const conv = {
        buffer: null as AudioBuffer | null,
        connect: vi.fn(),
      };
      convolvers.push(conv);
      return conv;
    }),
    createBuffer: vi.fn((channels: number, length: number, sampleRate: number) => {
      const chData = Array.from({ length: channels }, () => new Float32Array(length));
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        duration: length / sampleRate,
        getChannelData: (c: number) => chData[c],
      } as unknown as AudioBuffer;
    }),
    decodeAudioData: vi.fn(),
  };

  return { ctx, oscillators, bufferSources, panners, convolvers };
}

describe('Piano acoustic utilities', () => {
  it('computes pianist-perspective stereo panning across the keyboard', () => {
    expect(computeStereoPan(60)).toBeCloseTo(0, 5);
    expect(computeStereoPan(21)).toBeLessThan(-0.25);
    expect(computeStereoPan(108)).toBeGreaterThan(0.25);
    expect(computeStereoPan(0)).toBe(-0.38);
    expect(computeStereoPan(127)).toBe(0.38);
  });

  it('generates a decaying stereo hall impulse response', () => {
    const { ctx } = createMockAudioContext();
    const ir = createHallImpulseResponse(ctx as unknown as AudioContext, 1.0, 3.0);
    expect(ir.numberOfChannels).toBe(2);
    expect(ir.length).toBe(44100);

    const left = ir.getChannelData(0);
    const right = ir.getChannelData(1);

    let earlyEnergy = 0;
    for (let i = 0; i < 4410; i++) earlyEnergy += Math.abs(left[i]);
    let lateEnergy = 0;
    for (let i = 39690; i < 44100; i++) lateEnergy += Math.abs(left[i]);

    expect(earlyEnergy).toBeGreaterThan(0);
    expect(earlyEnergy).toBeGreaterThan(lateEnergy * 5);
    // Stereo channels should differ for natural room width
    expect(left[1000]).not.toBe(right[1000]);
  });

  it('matches nearest loaded sample and applies custom A4 tuning', () => {
    const fakeBuf = { duration: 4 } as AudioBuffer;
    const map = new Map<number, AudioBuffer>([
      [60, fakeBuf],
      [63, fakeBuf],
    ]);

    const exact = findNearestLoadedSample(60, map, 440);
    expect(exact).not.toBeNull();
    expect(exact?.sampleMidi).toBe(60);
    expect(exact?.playbackRate).toBeCloseTo(1, 5);

    const shifted = findNearestLoadedSample(61, map, 440);
    expect(shifted?.sampleMidi).toBe(60);
    expect(shifted?.semitoneShift).toBe(1);
    expect(shifted?.playbackRate).toBeCloseTo(Math.pow(2, 1 / 12), 5);

    const tuned442 = findNearestLoadedSample(60, map, 442);
    expect(tuned442?.playbackRate).toBeCloseTo(442 / 440, 5);

    // Too far from loaded samples -> returns null so procedural fallback plays cleanly
    expect(findNearestLoadedSample(30, map, 440)).toBeNull();
  });

  it('sanitizes pianoPreset and reverbMix in DeviceSettings', () => {
    const valid = sanitizeDeviceSettings({ pianoPreset: 'warm-upright', reverbMix: 0.45 });
    expect(valid.pianoPreset).toBe('warm-upright');
    expect(valid.reverbMix).toBe(0.45);

    const invalid = sanitizeDeviceSettings({ pianoPreset: 'bogus', reverbMix: 9 });
    expect(invalid.pianoPreset).toBe('concert-grand');
    expect(invalid.reverbMix).toBe(1);
  });
});

describe('PianoSynthEngine', () => {
  let mockAudio: ReturnType<typeof createMockAudioContext>;
  let originalAudioContext: unknown;
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    vi.useFakeTimers();
    mockAudio = createMockAudioContext();
    originalAudioContext = window.AudioContext;
    originalFetch = globalThis.fetch;
    vi.stubGlobal(
      'AudioContext',
      vi.fn(() => mockAudio.ctx)
    );
    // Keep fetch mocked so sample preload does not attempt real network requests in tests
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline in test')));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.stubGlobal('AudioContext', originalAudioContext);
    vi.stubGlobal('fetch', originalFetch);
  });

  it('builds stereo panner and hall convolver reverb on noteOn', () => {
    const engine = new PianoSynthEngine();
    engine.setPreset('studio-synth');
    engine.noteOn(48, 0.8);

    expect(mockAudio.convolvers.length).toBe(1);
    expect(mockAudio.convolvers[0].buffer).not.toBeNull();
    expect(mockAudio.panners.length).toBe(1);
    expect(mockAudio.panners[0].pan.setValueAtTime).toHaveBeenCalledWith(
      computeStereoPan(48),
      expect.any(Number)
    );
    expect(mockAudio.oscillators.length).toBeGreaterThanOrEqual(4);
  });

  it('holds notes while sustain pedal is down and releases them on pedal up', () => {
    const engine = new PianoSynthEngine();
    engine.setPreset('studio-synth');
    engine.setSustainPedal(true);

    engine.noteOn(60, 0.8);
    const createdOscs = [...mockAudio.oscillators];
    expect(createdOscs.length).toBeGreaterThan(0);

    // Releasing key while sustain pedal is down must NOT stop the voice
    engine.noteOff(60);
    for (const osc of createdOscs) {
      expect(osc.stop).not.toHaveBeenCalled();
    }

    // Releasing sustain pedal damps the sustained voice
    engine.setSustainPedal(false);
    for (const osc of createdOscs) {
      expect(osc.stop).toHaveBeenCalledTimes(1);
    }
  });

  it('leaves high treble notes above F#6 (MIDI 90) undamped on noteOff', () => {
    const engine = new PianoSynthEngine();
    engine.setPreset('studio-synth');

    engine.noteOn(UNDAMPED_MIDI_THRESHOLD + 6, 0.75);
    const trebleOscs = [...mockAudio.oscillators];
    engine.noteOff(UNDAMPED_MIDI_THRESHOLD + 6);

    for (const osc of trebleOscs) {
      expect(osc.stop).not.toHaveBeenCalled();
    }
  });

  it('respects echoGuard mute while allowing forceAudible previews', () => {
    const engine = new PianoSynthEngine();
    engine.setPreset('studio-synth');
    engine.setMuted(true);

    engine.noteOn(60, 0.8, false);
    expect(mockAudio.oscillators.length).toBe(0);

    engine.noteOn(60, 0.8, true);
    expect(mockAudio.oscillators.length).toBeGreaterThan(0);
  });

  it('plays electric-piano preset and cancels scheduled playChord notes on stopAll', () => {
    const engine = new PianoSynthEngine();
    engine.setPreset('electric-piano');
    engine.playChord([60, 64, 67], 100, 1.0, true);

    vi.advanceTimersByTime(10);
    const countAfterFirst = mockAudio.oscillators.length;
    expect(countAfterFirst).toBeGreaterThan(0);

    engine.stopAll();
    vi.advanceTimersByTime(500);
    // Remaining arpeggio timers were cancelled cleanly
    expect(mockAudio.oscillators.length).toBe(countAfterFirst);
  });

  it('recovers from suspended or iOS interrupted AudioContext states on unlock and noteOn', async () => {
    mockAudio.ctx.state = 'interrupted' as AudioContextState;
    mockAudio.ctx.resume = vi.fn().mockImplementation(() => {
      mockAudio.ctx.state = 'running';
      return Promise.resolve();
    });

    const engine = new PianoSynthEngine();
    engine.setPreset('studio-synth');
    engine.noteOn(60, 0.8);

    expect(mockAudio.ctx.resume).toHaveBeenCalled();
    await Promise.resolve();
    await Promise.resolve();
    expect(mockAudio.oscillators.length).toBeGreaterThan(0);
  });

  it('tears down dead AudioContext on iOS background/return and creates a fresh AudioContext on next tap', () => {
    const firstMock = createMockAudioContext();
    const secondMock = createMockAudioContext();
    let createdCount = 0;
    vi.stubGlobal(
      'AudioContext',
      vi.fn(() => {
        createdCount++;
        return createdCount === 1 ? firstMock.ctx : secondMock.ctx;
      })
    );
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true });

    const engine = new PianoSynthEngine();
    engine.setPreset('studio-synth');
    const cleanup = engine.installUnlockListeners();

    // 1. Play before leaving page -> uses first AudioContext
    engine.noteOn(60, 0.8);
    expect(createdCount).toBe(1);
    expect(firstMock.oscillators.length).toBeGreaterThan(0);

    // 2. Simulate iPhone user leaving Safari tab (visibilityState -> hidden) and returning (visible)
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));

    // 3. First touch on return synchronously creates a brand-new AudioContext (#2) and plays!
    window.dispatchEvent(new Event('touchstart'));
    engine.noteOn(64, 0.8);
    expect(createdCount).toBe(2);
    expect(secondMock.oscillators.length).toBeGreaterThan(0);

    cleanup();
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 0, configurable: true });
  });

  it('detects and rebuilds a WebKit zombie AudioContext whose currentTime freezes while state is running', () => {
    const firstMock = createMockAudioContext();
    const secondMock = createMockAudioContext();
    let createdCount = 0;
    vi.stubGlobal(
      'AudioContext',
      vi.fn(() => {
        createdCount++;
        return createdCount === 1 ? firstMock.ctx : secondMock.ctx;
      })
    );

    const engine = new PianoSynthEngine();
    engine.setPreset('studio-synth');
    engine.noteOn(60, 0.8);
    expect(createdCount).toBe(1);

    // Hardware clock advances normally during initial play
    firstMock.ctx.currentTime = 4.5;
    vi.advanceTimersByTime(100);
    engine.noteOn(62, 0.8);
    expect(createdCount).toBe(1);

    // Now CoreAudio dies silently: wall clock advances 400ms while currentTime stays frozen at 4.5
    vi.advanceTimersByTime(400);
    engine.unlock();
    engine.noteOn(64, 0.8);

    expect(createdCount).toBe(2);
    expect(secondMock.oscillators.length).toBeGreaterThan(0);
  });

  it('escapes a permanently hung WebKit resume() promise and rebuilds on next gesture', () => {
    const firstMock = createMockAudioContext();
    firstMock.ctx.state = 'suspended';
    // Hung promise that never resolves or rejects (classic WebKit post-interruption bug)
    firstMock.ctx.resume = vi.fn(() => new Promise<void>(() => {}));
    const secondMock = createMockAudioContext();
    let createdCount = 0;
    vi.stubGlobal(
      'AudioContext',
      vi.fn(() => {
        createdCount++;
        return createdCount === 1 ? firstMock.ctx : secondMock.ctx;
      })
    );

    const engine = new PianoSynthEngine();
    engine.setPreset('studio-synth');
    engine.noteOn(60, 0.8);
    expect(createdCount).toBe(1);

    // After 180ms timeout, engine flags the wedged context for rebuild on next tap
    vi.advanceTimersByTime(200);
    engine.unlock();
    engine.noteOn(64, 0.8);
    expect(createdCount).toBe(2);
    expect(secondMock.oscillators.length).toBeGreaterThan(0);
  });
});
