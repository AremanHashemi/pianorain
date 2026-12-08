import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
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

    // Enter Falling Notes and choose Piano Man (first note is D3 at beat 0 / midi 50)
    fireEvent.click(screen.getByRole('button', { name: /Falling Notes/i }));
    fireEvent.click(screen.getAllByText(/^Piano Man$/i)[1]);

    // Start playing in Wait Mode (default)
    fireEvent.click(screen.getByRole('button', { name: /^Play$/i }));

    // Advance past the -1.2s lead-in so Wait Mode locks onto D3 (midi 50)
    act(() => {
      stepFrames(50, 40);
    });

    expect(screen.getByText(/Waiting for:/i)).toBeTruthy();
    const firstKey = document.querySelector('[data-midi="50"]') as HTMLButtonElement;
    expect(firstKey).toBeTruthy();
    expect(firstKey.className).toContain('ring-amber-400');
    expect(firstKey.className).toContain('from-indigo-100');

    // Switch from Wait Mode -> Listen Mode (the exact repro from the bug)
    fireEvent.click(screen.getByRole('button', { name: /^Listen$/i }));

    // Prompt pill and waiting ring must disappear immediately
    expect(screen.queryByText(/Waiting for:/i)).toBeNull();
    expect(firstKey.className).not.toContain('ring-amber-400');

    // Advance playback ~7 seconds forward so the opening chords (0..5.85s) are well in the past
    act(() => {
      stepFrames(200, 40);
    });

    // Opening D3 must no longer remain highlighted at all
    expect(screen.queryByText(/Waiting for:/i)).toBeNull();
    expect(firstKey.className).not.toContain('ring-amber-400');
    expect(firstKey.className).not.toContain('from-indigo-100');

    // Switching back to Wait Mode should not revive the old D3 from beat 0
    fireEvent.click(screen.getByRole('button', { name: /^Wait Mode$/i }));
    act(() => {
      stepFrames(2, 40);
    });
    expect(firstKey.className).not.toContain('ring-amber-400');
  });

  it('clears waiting state when switching from Wait Mode to Flow mode', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Falling Notes/i }));
    fireEvent.click(screen.getAllByText(/^Piano Man$/i)[1]);
    fireEvent.click(screen.getByRole('button', { name: /^Play$/i }));

    act(() => {
      stepFrames(50, 40);
    });

    const firstKey = document.querySelector('[data-midi="50"]') as HTMLButtonElement;
    expect(screen.getByText(/Waiting for:/i)).toBeTruthy();
    expect(firstKey.className).toContain('ring-amber-400');

    fireEvent.click(screen.getByRole('button', { name: /^Flow$/i }));

    expect(screen.queryByText(/Waiting for:/i)).toBeNull();
    expect(firstKey.className).not.toContain('ring-amber-400');
  });

  it('does not highlight keys before the falling note hits the keyboard, then lights up on contact', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Falling Notes/i }));
    fireEvent.click(screen.getAllByText(/^Piano Man$/i)[1]);
    fireEvent.click(screen.getByRole('button', { name: /^Listen$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Play$/i }));

    const firstKey = document.querySelector('[data-midi="50"]') as HTMLButtonElement;
    expect(firstKey).toBeTruthy();

    // Advance from -1.2s to roughly -0.18s (30 frames * 40ms * 0.85 = 1.02s -> t = -0.18s):
    // Previously, the 0.45s lookahead lit it up early; now it must stay unlit until t >= 0.
    act(() => {
      stepFrames(30, 40);
    });
    expect(firstKey.className).not.toContain('from-indigo-100');

    // Advance past t = 0 so the falling bar contacts the keyboard hit line
    act(() => {
      stepFrames(8, 40);
    });
    expect(firstKey.className).toContain('from-indigo-100');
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
    fireEvent.click(screen.getAllByText(/^Piano Man$/i)[1]);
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

  it('launches a Daily Guide Song Spotlight at the matched Chorus/Intro, adapts notes live across skill levels, and completes the step at section end', () => {
    render(<App />);

    // Unlock All in Daily Guide and select Day 10 (vampire Chromatic Ballad -> Song Spotlight)
    fireEvent.click(screen.getByRole('button', { name: /Unlock All/i }));
    fireEvent.click(screen.getByRole('button', { name: /Day 10:/i }));

    // Verify Skill Level selector & Song Spotlight card are rendered
    const skillSelector = screen.getByTestId('daily-skill-selector');
    expect(skillSelector).toBeTruthy();
    const spotlightCard = screen.getByTestId('spotlight-step-day-10-s2');
    expect(spotlightCard).toBeTruthy();
    expect(spotlightCard.textContent).toMatch(/Song Spotlight/i);

    // Jump right into Falling Notes at the matched Intro/Chorus
    const jumpBtn = spotlightCard.querySelector('button.bg-emerald-500') as HTMLButtonElement;
    expect(jumpBtn).toBeTruthy();
    fireEvent.click(jumpBtn);

    // Section Spotlight bar is visible and Song Library is auto-closed
    const spotlightBar = screen.getByTestId('section-spotlight-bar');
    expect(spotlightBar).toBeTruthy();
    expect(screen.queryByTestId('song-library-panel')).toBeNull();

    // Switching skill levels live inside the Spotlight bar updates note count (Beginner <= Full)
    const transport = screen.getByTestId('falling-notes-transport');
    const noteCountBefore = within(transport).getByText(/\/\d+ notes/i).textContent;
    fireEvent.click(screen.getByRole('button', { name: /^Full$/i }));
    const noteCountFull = within(transport).getByText(/\/\d+ notes/i).textContent;
    expect(noteCountBefore).toBeTruthy();
    expect(noteCountFull).toBeTruthy();
    const parseTotal = (s: string | null) => Number((s?.match(/\/(\d+) notes/) ?? [])[1] ?? 0);
    expect(parseTotal(noteCountBefore)).toBeLessThanOrEqual(parseTotal(noteCountFull));

    // Switch back to Beginner, switch to Flow Mode so playback runs through section without stalling on Wait Mode, and seek near section end
    fireEvent.click(screen.getByRole('button', { name: /^Beginner$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Flow$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Play$/i }));

    // Advance playback past section end via scrubber to trigger Section Complete modal + auto-complete Daily Guide step
    const rangeInputs = document.querySelectorAll('input[type="range"]');
    const scrubber = rangeInputs[rangeInputs.length - 1] as HTMLInputElement;
    const maxVal = parseFloat(scrubber.max);
    fireEvent.change(scrubber, { target: { value: String(maxVal) } });

    act(() => {
      stepFrames(15, 40);
    });

    // Section Complete modal appears and Daily Guide step is marked Completed
    expect(screen.getByText(/Complete!$/i)).toBeTruthy();
    expect(screen.getByText('Completed')).toBeTruthy();

    // Clicking Play Full Song exits Spotlight mode cleanly
    fireEvent.click(screen.getByRole('button', { name: /Play Full Song/i }));
    expect(screen.queryByTestId('section-spotlight-bar')).toBeNull();
  });
});
