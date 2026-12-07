import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import App from '../../../App';

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe('FallingNotesMode Wait Mode highlight cleanup', () => {
  let nowMs = 0;
  let rafIdCounter = 0;
  let rafQueue = new Map<number, FrameRequestCallback>();

  const stepFrames = (count: number, stepMs = 40) => {
    for (let i = 0; i < count; i++) {
      nowMs += stepMs;
      const callbacks = Array.from(rafQueue.entries());
      rafQueue.clear();
      for (const [, cb] of callbacks) {
        cb(nowMs);
      }
    }
  };

  beforeEach(() => {
    nowMs = 0;
    rafIdCounter = 0;
    rafQueue = new Map();

    vi.stubGlobal('ResizeObserver', MockResizeObserver);
    vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      const id = ++rafIdCounter;
      rafQueue.set(id, cb);
      return id;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => {
      rafQueue.delete(id);
    });

    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
      save: vi.fn(),
      restore: vi.fn(),
      scale: vi.fn(),
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      arc: vi.fn(),
      fillText: vi.fn(),
      createLinearGradient: vi.fn().mockReturnValue({ addColorStop: vi.fn() }),
      createRadialGradient: vi.fn().mockReturnValue({ addColorStop: vi.fn() }),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('clears the stuck C3 Wait Mode highlight and prompt when switching to Listen or Flow mode', () => {
    render(<App />);

    // Enter Falling Notes and choose Piano Man (first note is C3 at beat 0 / midi 48)
    fireEvent.click(screen.getByRole('button', { name: /Falling Notes/i }));
    fireEvent.click(screen.getAllByText(/Piano Man \(Waltz Accompaniment\)/i)[1]);

    // Start playing in Wait Mode (default)
    fireEvent.click(screen.getByRole('button', { name: /^Play$/i }));

    // Advance past the -1.2s lead-in so Wait Mode locks onto C3 (midi 48)
    act(() => {
      stepFrames(50, 40);
    });

    expect(screen.getByText(/Waiting for:/i)).toBeTruthy();
    const c3Key = document.querySelector('[data-midi="48"]') as HTMLButtonElement;
    expect(c3Key).toBeTruthy();
    expect(c3Key.className).toContain('ring-amber-400');
    expect(c3Key.className).toContain('from-indigo-100');

    // Switch from Wait Mode -> Listen Mode (the exact repro from the bug)
    fireEvent.click(screen.getByRole('button', { name: /^Listen$/i }));

    // Prompt pill and waiting ring must disappear immediately
    expect(screen.queryByText(/Waiting for:/i)).toBeNull();
    expect(c3Key.className).not.toContain('ring-amber-400');

    // Advance playback ~2 seconds forward so C3 is well in the past
    act(() => {
      stepFrames(60, 40);
    });

    // C3 must no longer remain highlighted at all
    expect(screen.queryByText(/Waiting for:/i)).toBeNull();
    expect(c3Key.className).not.toContain('ring-amber-400');
    expect(c3Key.className).not.toContain('from-indigo-100');

    // Switching back to Wait Mode should not revive the old C3 from beat 0
    fireEvent.click(screen.getByRole('button', { name: /^Wait Mode$/i }));
    act(() => {
      stepFrames(2, 40);
    });
    expect(c3Key.className).not.toContain('ring-amber-400');
  });

  it('clears waiting state when switching from Wait Mode to Flow mode', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Falling Notes/i }));
    fireEvent.click(screen.getAllByText(/Piano Man \(Waltz Accompaniment\)/i)[1]);
    fireEvent.click(screen.getByRole('button', { name: /^Play$/i }));

    act(() => {
      stepFrames(50, 40);
    });

    const c3Key = document.querySelector('[data-midi="48"]') as HTMLButtonElement;
    expect(screen.getByText(/Waiting for:/i)).toBeTruthy();
    expect(c3Key.className).toContain('ring-amber-400');

    fireEvent.click(screen.getByRole('button', { name: /^Flow$/i }));

    expect(screen.queryByText(/Waiting for:/i)).toBeNull();
    expect(c3Key.className).not.toContain('ring-amber-400');
  });

  it('does not highlight keys before the falling note hits the keyboard, then lights up on contact', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Falling Notes/i }));
    fireEvent.click(screen.getAllByText(/Piano Man \(Waltz Accompaniment\)/i)[1]);
    fireEvent.click(screen.getByRole('button', { name: /^Listen$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Play$/i }));

    const c3Key = document.querySelector('[data-midi="48"]') as HTMLButtonElement;
    expect(c3Key).toBeTruthy();

    // Advance from -1.2s to roughly -0.18s (30 frames * 40ms * 0.85 = 1.02s -> t = -0.18s):
    // Previously, the 0.45s lookahead lit C3 up early; now it must stay unlit until t >= 0.
    act(() => {
      stepFrames(30, 40);
    });
    expect(c3Key.className).not.toContain('from-indigo-100');

    // Advance past t = 0 so C3's falling bar contacts the keyboard hit line
    act(() => {
      stepFrames(8, 40);
    });
    expect(c3Key.className).toContain('from-indigo-100');
  });

  it('does not tear down or resize-wipe the WaterfallCanvas while A-B loop is active during playback', () => {
    let disconnectCount = 0;
    class TrackingResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {
        disconnectCount++;
      }
    }
    vi.stubGlobal('ResizeObserver', TrackingResizeObserver);

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Falling Notes/i }));
    fireEvent.click(screen.getAllByText(/Piano Man \(Waltz Accompaniment\)/i)[1]);
    fireEvent.click(screen.getByRole('button', { name: /^Listen$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Play$/i }));

    // Advance into the song and set A-B loop
    act(() => {
      stepFrames(40, 40);
    });
    fireEvent.click(screen.getByTitle('Set Loop Start (A)'));
    act(() => {
      stepFrames(35, 40);
    });
    fireEvent.click(screen.getByTitle('Set Loop End (B)'));

    const disconnectsBeforeLoopPlayback = disconnectCount;
    // Advance multiple UI sync cycles (65ms+) while loop is active
    act(() => {
      stepFrames(45, 40);
    });
    // Canvas ResizeObserver / rAF loop must NOT have torn down and wiped the canvas!
    expect(disconnectCount).toBe(disconnectsBeforeLoopPlayback);
  });
});
