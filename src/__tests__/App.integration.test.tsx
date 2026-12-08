import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import App from '../App';
import { syncIosStandaloneViewport } from '../hooks/useMobileViewport';

// Mock ResizeObserver and Canvas 2D context for jsdom
class MockResizeObserver {
  observe() { }
  unobserve() { }
  disconnect() { }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', MockResizeObserver);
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

describe('PianoRain App Integration', () => {
  it('renders Daily Guide, progression bonuses, learning tracks, and 61-key Interactive Piano Keyboard', () => {
    render(<App />);
    expect(screen.getByText('PianoRain')).toBeTruthy();
    expect(screen.getByText(/Daily Piano Path · Day 1/i)).toBeTruthy();
    expect(screen.getByText(/Today's Daily Lesson Bonuses/i)).toBeTruthy();
    expect(screen.getByText(/Choose Your Learning Track/i)).toBeTruthy();
    expect(screen.getByText('Complete 34-Day Path')).toBeTruthy();

    // Switch to Blues & Jazz elective track and verify roadmap filters cleanly
    fireEvent.click(screen.getByRole('button', { name: /Blues & Jazz/i }));
    expect(screen.getByText('Blues, Jazz & Improv Track')).toBeTruthy();
    expect(screen.getByText(/Unit 6 · Blues, Jazz & Improvisation Lab/i)).toBeTruthy();

    // Switch back to All 34 Days
    fireEvent.click(screen.getByRole('button', { name: /All 34 Days/i }));
    expect(screen.getByText('Complete 34-Day Path')).toBeTruthy();

    expect(screen.getByRole('region', { name: 'Interactive Piano Keyboard' })).toBeTruthy();
    const keys = document.querySelectorAll('[data-midi]');
    expect(keys.length).toBe(61);
  });

  it('completes a daily lesson step, unlocks daily bonus claim, and deep-links to Falling Notes', () => {
    render(<App />);

    // Complete Step 1 of Day 1 -> unlocks Daily Practice Chest bonus
    const markDoneButtons = screen.getAllByRole('button', { name: 'Mark Done' });
    fireEvent.click(markDoneButtons[0]);

    const claimBtn = screen.getByRole('button', { name: 'Claim Bonus' });
    fireEvent.click(claimBtn);
    expect(screen.getByText('Claimed')).toBeTruthy();

    // Launch Day 1 Step 2 (Mary Had a Little Lamb) directly into Falling Notes with Active Lesson Banner
    const practiceBtns = screen.getAllByRole('button', { name: /Practice Now/i });
    fireEvent.click(practiceBtns[0]);
    expect(screen.getByText('Song Library')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Complete Step/i })).toBeTruthy();
  });

  it('switches cleanly across all studio modes and opens Mic Calibration modal', () => {
    render(<App />);

    // 1. Falling Notes + Olivia Rodrigo Pop pack
    fireEvent.click(screen.getByRole('button', { name: /Falling Notes/i }));
    expect(screen.getByText('Song Library')).toBeTruthy();
    expect(screen.getAllByText(/drivers license/i).length).toBeGreaterThan(0);

    // 2. Scales & Chords
    fireEvent.click(screen.getByRole('button', { name: /Scales & Chords/i }));
    expect(screen.getByText('Scales & Chords Studio')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Chords & Progressions/i }));
    expect(screen.getByText(/Chord Progression Play-Through/i)).toBeTruthy();

    // 3. Sight-Reading
    fireEvent.click(screen.getByRole('button', { name: /Sight-Reading/i }));
    expect(screen.getByText('Sight-Reading & Sheet Music Studio')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Musical Grand Staff' })).toBeTruthy();

    // 4. Free Play Studio & Live Chord Detection via QWERTY keyboard (Q=C4, E=E4, T=G4)
    fireEvent.click(screen.getByRole('button', { name: /Free Play/i }));
    expect(screen.getByText('Live Chord & Pitch Inspector')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'q' });
    fireEvent.keyDown(window, { key: 'e' });
    fireEvent.keyDown(window, { key: 't' });
    expect(screen.getByText('C Major')).toBeTruthy();
    fireEvent.keyUp(window, { key: 'q' });
    fireEvent.keyUp(window, { key: 'e' });
    fireEvent.keyUp(window, { key: 't' });

    // 5. Mic Calibration Modal
    fireEvent.click(screen.getByRole('button', { name: /Tune/i }));
    expect(screen.getByText('Digital Piano Microphone Setup & Calibration')).toBeTruthy();
    expect(screen.getByText(/Echo-Guard/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  });

  it('keeps Web MIDI opt-in via Settings and does not request MIDI access on page load', () => {
    const requestMIDIAccess = vi.fn().mockResolvedValue({
      inputs: new Map(),
      onstatechange: null,
    });
    Object.defineProperty(navigator, 'requestMIDIAccess', {
      value: requestMIDIAccess,
      configurable: true,
    });

    render(<App />);
    expect(requestMIDIAccess).not.toHaveBeenCalled();

    // Open Keyboard & Studio Settings popover
    fireEvent.click(screen.getByTitle('Keyboard & Studio Settings'));
    const midiToggle = screen.getByLabelText(/USB MIDI Keyboard/i) as HTMLInputElement;
    expect(midiToggle.checked).toBe(false);

    // Opt in -> requests read-only MIDI access (sysex: false)
    fireEvent.click(midiToggle);
    expect(requestMIDIAccess).toHaveBeenCalledTimes(1);
    expect(requestMIDIAccess).toHaveBeenCalledWith({ sysex: false });
  });

  it('supports collapsing/expanding the Piano Keyboard dock and toggling Zen Mode in Falling Notes', () => {
    render(<App />);

    // Collapse the piano dock on Daily Guide
    fireEvent.click(screen.getByRole('button', { name: /Hide Piano/i }));
    expect(screen.getByText('Piano Docked')).toBeTruthy();
    expect(document.querySelectorAll('[data-midi]').length).toBe(0);

    // Expand it back
    fireEvent.click(screen.getByRole('button', { name: /Show Piano/i }));
    expect(document.querySelectorAll('[data-midi]').length).toBe(61);

    // Collapse and expand the left Studio Navigation pane
    expect(screen.getByLabelText('Studio Navigation')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Collapse sidebar$/i }));
    expect(screen.queryByLabelText('Studio Navigation')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Expand sidebar$/i }));
    expect(screen.getByLabelText('Studio Navigation')).toBeTruthy();

    // Enter Falling Notes, pick a compact beginner piece for Fit Keys, and toggle Zen Mode
    fireEvent.click(screen.getByRole('button', { name: /Falling Notes/i }));
    expect(screen.getByText('Song Library')).toBeTruthy();
    fireEvent.click(screen.getByText(/Ode to Joy/i));
    fireEvent.click(screen.getByRole('button', { name: /Zen/i }));
    expect(screen.queryByText('Song Library')).toBeNull();
    expect(screen.getByRole('button', { name: /Exit Zen/i })).toBeTruthy();
    expect(screen.getByLabelText('Studio Navigation').getAttribute('data-zen')).toBe('true');
    expect(document.querySelector('header')?.getAttribute('data-zen')).toBe('true');

    // Exiting Zen Mode restores full TopBar and left pane
    fireEvent.click(screen.getByRole('button', { name: /Exit Zen/i }));
    expect(screen.getByLabelText('Studio Navigation').getAttribute('data-zen')).toBe('false');
    expect(document.querySelector('header')?.getAttribute('data-zen')).toBe('false');

    // Fit Keys cuts piano width strictly to the active song's played key span
    const initialKeyCount = document.querySelectorAll('[data-midi]').length;
    expect(initialKeyCount).toBe(61);
    fireEvent.click(screen.getByRole('button', { name: /Fit Keys/i }));
    const fittedKeyCount = document.querySelectorAll('[data-midi]').length;
    expect(fittedKeyCount).toBeLessThan(initialKeyCount);
    expect(fittedKeyCount).toBeGreaterThanOrEqual(12);

    // Turning Fit Keys off restores the 61-key keyboard
    fireEvent.click(screen.getByRole('button', { name: /Fit /i }));
    expect(document.querySelectorAll('[data-midi]').length).toBe(61);

    // Rotate enters full-screen 90-degree landscape stage with auto Fit-to-Song,
    // shorter keyboard, and hidden Harmony / Left Hand / Right Hand overlays
    fireEvent.click(screen.getByRole('button', { name: /^Rotate$/i }));
    expect(document.querySelector('[data-rotated-stage="true"]')).toBeTruthy();
    expect(document.querySelectorAll('[data-midi]').length).toBeLessThan(61);
    expect(screen.queryByText('Right Hand')).toBeNull();
    expect(screen.queryByText('Left Hand')).toBeNull();
    expect(screen.queryByText('Harmony')).toBeNull();
    const kbRegion = screen.getByRole('region', { name: 'Interactive Piano Keyboard' });
    expect(kbRegion.className).toContain('h-[26%]');

    // Zen while rotated removes all top bars completely (transport bar + header)
    fireEvent.click(screen.getByRole('button', { name: /^Zen$/i }));
    expect(screen.queryByTestId('falling-notes-transport')).toBeNull();
    expect(document.querySelector('header')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Exit Zen$/i }));
    expect(screen.getByTestId('falling-notes-transport')).toBeTruthy();

    // Multi-touch chord works simultaneously with distinct pointerIds
    const c4 = document.querySelector('[data-midi="60"]') as HTMLElement | null;
    const e4 = document.querySelector('[data-midi="64"]') as HTMLElement | null;
    if (c4 && e4) {
      fireEvent.pointerDown(c4, { pointerId: 1, pointerType: 'touch' });
      fireEvent.pointerDown(e4, { pointerId: 2, pointerType: 'touch' });
      fireEvent.pointerUp(c4, { pointerId: 1, pointerType: 'touch' });
      fireEvent.pointerUp(e4, { pointerId: 2, pointerType: 'touch' });
    }

    // Exit Rotate restores normal workspace and full 61-key range
    fireEvent.click(screen.getByRole('button', { name: /Exit Rotate/i }));
    expect(document.querySelector('[data-rotated-stage="true"]')).toBeNull();
    expect(document.querySelectorAll('[data-midi]').length).toBe(61);
  });

  it('supports Ear Training studio, Circle of Fifths, Voice Leading, and adaptive Sight-Reading controls', () => {
    render(<App />);

    // 1. Ear Training Studio (Phase 2)
    fireEvent.click(screen.getByRole('button', { name: /Ear Training/i }));
    expect(screen.getByText('Ear Training & Audiation Studio')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Replay Prompt/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Chord Color/i }));
    expect(screen.getByText(/Chord Quality Recognition/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Scale Degrees/i }));
    expect(screen.getByText(/Scale Degree in/i)).toBeTruthy();

    // 2. Circle of Fifths & Smooth Voice Leading (Phase 4)
    fireEvent.click(screen.getByRole('button', { name: /Scales & Chords/i }));
    fireEvent.click(screen.getByRole('button', { name: /Chords & Progressions/i }));
    const voiceLeadingBtn = screen.getByRole('button', { name: /Voice Leading/i });
    expect(voiceLeadingBtn).toBeTruthy();
    fireEvent.click(voiceLeadingBtn);
    fireEvent.click(voiceLeadingBtn);

    fireEvent.click(screen.getByRole('button', { name: /Circle of Fifths/i }));
    expect(screen.getByRole('img', { name: 'Interactive Circle of Fifths' })).toBeTruthy();
    expect(screen.getByText(/7 Diatonic Chords in/i)).toBeTruthy();

    // 3. Adaptive Sight-Reading Patterns & Landmarks (Phase 3)
    fireEvent.click(screen.getByRole('button', { name: /Sight-Reading/i }));
    expect(screen.getByRole('button', { name: /Adaptive SRS/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Melodic Contour/i }));
    fireEvent.click(screen.getByRole('button', { name: /Chord Shapes/i }));
    const landmarksBtn = screen.getByRole('button', { name: /Landmarks/i });
    expect(landmarksBtn).toBeTruthy();
    fireEvent.click(landmarksBtn);

    // 4. Falling Notes Live Harmony Overlay toggle (Phase 1)
    fireEvent.click(screen.getByRole('button', { name: /Falling Notes/i }));
    const chordsBtn = screen.getByRole('button', { name: /^Chords$/i });
    expect(chordsBtn).toBeTruthy();
    fireEvent.click(chordsBtn);
  });

  it('delivers Apple mobile UX on iPhone portrait: bottom tab bar, Audio Capsule, lesson sheet, playable 2-octave keyboard rail, and iOS control sheet', () => {
    const origW = window.innerWidth;
    const origH = window.innerHeight;
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });

    try {
      render(<App />);

      // 1. Thumb-zone bottom tab bar renders on mobile Daily Guide
      expect(screen.getByTestId('mobile-bottom-tab-bar')).toBeTruthy();

      // 2. Mobile Audio Capsule replaces cryptic header icons & opens Audio Sheet with iPhone Silent Switch tip
      fireEvent.click(screen.getByTestId('mobile-audio-capsule'));
      expect(screen.getByText(/iPhone tip: Make sure the side Silent Switch/i)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Close audio controls' }));

      // 3. Tapping Day 1 opens slide-up Lesson Detail Sheet (instead of off-screen card)
      expect(screen.queryByTestId('daily-lesson-detail')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: /Day 1: Middle C/i }));
      expect(screen.getByTestId('daily-lesson-detail')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Close lesson details' }));

      // 4. Switch to Play via bottom tab bar -> 25-key playable portrait window + Octave Rail + Compact HUD
      window.sessionStorage.removeItem('pianorain_mic_tip_dismissed');
      fireEvent.click(screen.getByRole('button', { name: /^Play$/i }));
      expect(screen.getByTestId('mobile-portrait-hud')).toBeTruthy();
      expect(screen.getByTestId('mobile-octave-rail')).toBeTruthy();
      expect(document.querySelectorAll('[data-midi]').length).toBe(25);
      expect(screen.getByText('C3–C5')).toBeTruthy();

      // Mobile Mic Tip has a cancel button that dismisses it
      expect(screen.getByText(/Tip: Enable Mic to play with your digital piano/i)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Dismiss mic tip' }));
      expect(screen.queryByText(/Tip: Enable Mic to play with your digital piano/i)).toBeNull();

      // Rotate into mobile landscape (not in Zen mode): -5s / +5s buttons appear to the left of Wait | Flow | Listen
      fireEvent.click(screen.getByRole('button', { name: 'Rotate' }));
      const seekControls = screen.getByTestId('mobile-seek-controls');
      const waitBtn = screen.getByRole('button', { name: 'Wait Mode' });
      expect(seekControls.compareDocumentPosition(waitBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Forward 5 seconds' }));
      fireEvent.click(screen.getByRole('button', { name: 'Rewind 5 seconds' }));

      // Entering Zen mode hides the mobile -5s / +5s controls; exiting Zen restores them
      fireEvent.click(screen.getByRole('button', { name: /^Zen$/i }));
      expect(screen.queryByTestId('mobile-seek-controls')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: /^Exit Zen$/i }));
      expect(screen.getByTestId('mobile-seek-controls')).toBeTruthy();

      // Exit Rotate back to portrait for remaining mobile checks
      fireEvent.click(screen.getByRole('button', { name: /Exit Rotate/i }));
      expect(screen.getByTestId('mobile-portrait-hud')).toBeTruthy();

      // Shifting octave rail updates the playable 2-octave window
      fireEvent.click(screen.getByRole('button', { name: 'Shift keyboard up one octave' }));
      expect(screen.getByText('C4–C6')).toBeTruthy();

      // 5. Practice Controls opens iOS bottom sheet with 44pt mode & tempo controls
      fireEvent.click(screen.getByRole('button', { name: 'Practice Controls' }));
      expect(screen.getByTestId('mobile-controls-sheet')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: /^Done$/i }));
      expect(screen.queryByTestId('mobile-controls-sheet')).toBeNull();

      // 6. Daylight Ivory appearance toggle works from Studio Settings and returns cleanly via Done / Back
      fireEvent.click(screen.getByTitle('Keyboard & Studio Settings'));
      fireEvent.click(screen.getByRole('button', { name: /Daylight Ivory/i }));
      expect(document.documentElement.classList.contains('theme-daylight')).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: /Obsidian Dark/i }));
      expect(document.documentElement.classList.contains('theme-daylight')).toBe(false);
      fireEvent.click(screen.getByTestId('settings-done-button'));
      expect(screen.queryByRole('dialog', { name: 'Studio Settings' })).toBeNull();

      // Re-open settings, change Keyboard & Display setting, and return via < Back button
      fireEvent.click(screen.getByTitle('Keyboard & Studio Settings'));
      fireEvent.click(screen.getByRole('button', { name: '37 Keys' }));
      fireEvent.click(screen.getByRole('button', { name: 'Back to Studio' }));
      expect(screen.queryByRole('dialog', { name: 'Studio Settings' })).toBeNull();
    } finally {
      Object.defineProperty(window, 'innerWidth', { value: origW, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: origH, configurable: true });
      document.documentElement.classList.remove('theme-daylight');
    }
  });

  it('keeps WaterfallCanvas aligned to un-transformed keyboard width in 90° Rotate mode and syncs iOS Home Screen standalone viewport', () => {
    const origW = window.innerWidth;
    const origH = window.innerHeight;
    const origUA = navigator.userAgent;
    const origScreen = window.screen;

    Object.defineProperty(window, 'innerWidth', { value: 393, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 793, configurable: true });
    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15',
      configurable: true,
    });
    Object.defineProperty(navigator, 'standalone', {
      value: true,
      configurable: true,
    });
    Object.defineProperty(window, 'screen', {
      value: { width: 393, height: 852 },
      configurable: true,
    });

    try {
      const env = syncIosStandaloneViewport();
      expect(env.isIOS).toBe(true);
      expect(env.isStandalone).toBe(true);
      expect(env.isNotchedIOS).toBe(true);
      expect(document.documentElement.classList.contains('ios-standalone')).toBe(true);
      expect(document.documentElement.classList.contains('ios-notched')).toBe(true);
      // Eliminates the 59px WebKit `black-translucent` standalone bottom chin gap (793 -> 852px)
      expect(document.documentElement.style.getPropertyValue('--app-height')).toBe('852px');

      render(<App />);
      fireEvent.click(screen.getByRole('button', { name: /^Play$/i }));
      fireEvent.click(screen.getByRole('button', { name: 'Rotate' }));

      const canvas = document.querySelector('canvas') as HTMLCanvasElement;
      expect(canvas).toBeTruthy();
      const container = canvas.parentElement as HTMLElement;

      // Under CSS `transform: rotate(90deg)`, browser `clientWidth/clientHeight` remain un-rotated
      // (832 x 240, matching PianoKeyboard %), while `getBoundingClientRect()` swaps width & height (240 x 832).
      Object.defineProperty(container, 'clientWidth', { value: 832, configurable: true });
      Object.defineProperty(container, 'clientHeight', { value: 240, configurable: true });
      container.getBoundingClientRect = () =>
        ({
          width: 240,
          height: 832,
          top: 0,
          left: 0,
          right: 240,
          bottom: 832,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        }) as DOMRect;

      fireEvent(window, new Event('resize'));
      expect(canvas.width).toBe(832);
      expect(canvas.height).toBe(240);
      expect(canvas.style.width).toBe('');
    } finally {
      Object.defineProperty(window, 'innerWidth', { value: origW, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: origH, configurable: true });
      Object.defineProperty(navigator, 'userAgent', { value: origUA, configurable: true });
      Object.defineProperty(navigator, 'standalone', { value: undefined, configurable: true });
      Object.defineProperty(window, 'screen', { value: origScreen, configurable: true });
      syncIosStandaloneViewport();
    }
  });

  it('switches iOS audioSession to play-and-record before getUserMedia, surfaces mic permission errors in Mobile Audio Sheet, and wraps Free Play header cleanly', async () => {
    const origW = window.innerWidth;
    const origH = window.innerHeight;
    const origUA = navigator.userAgent;
    const origMediaDevices = navigator.mediaDevices;
    const origAudioSession = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    const origAudioCtx = window.AudioContext;

    const audioSession = { type: 'playback' };
    let sessionTypeAtGetUserMedia: string | undefined;
    const getUserMediaMock = vi.fn().mockImplementation(async () => {
      sessionTypeAtGetUserMedia = audioSession.type;
      const err = new Error('Permission denied');
      err.name = 'NotAllowedError';
      throw err;
    });

    const fakeParam = (value = 0) => ({
      value,
      setValueAtTime: vi.fn(),
      setTargetAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
      cancelScheduledValues: vi.fn(),
    });
    const fakeNode = () => ({
      gain: fakeParam(1),
      threshold: fakeParam(0),
      knee: fakeParam(0),
      ratio: fakeParam(1),
      attack: fakeParam(0),
      release: fakeParam(0),
      frequency: fakeParam(0),
      Q: fakeParam(1),
      type: 'lowpass',
      connect: vi.fn(),
      disconnect: vi.fn(),
    });

    class StubAudioContext {
      state = 'running';
      sampleRate = 48000;
      currentTime = 0;
      destination = {};
      createGain = vi.fn(fakeNode);
      createDynamicsCompressor = vi.fn(fakeNode);
      createBiquadFilter = vi.fn(fakeNode);
      createConvolver = vi.fn(() => ({ buffer: null, connect: vi.fn(), disconnect: vi.fn() }));
      createBuffer = vi.fn(() => ({ getChannelData: () => new Float32Array(1) }));
      createBufferSource = vi.fn(() => ({ buffer: null, connect: vi.fn(), start: vi.fn() }));
      resume = vi.fn().mockResolvedValue(undefined);
      close = vi.fn().mockResolvedValue(undefined);
    }

    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });
    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15',
      configurable: true,
    });
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
    Object.defineProperty(navigator, 'audioSession', { value: audioSession, configurable: true });
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: getUserMediaMock, enumerateDevices: vi.fn().mockResolvedValue([]) },
      configurable: true,
    });
    Object.defineProperty(window, 'AudioContext', { value: StubAudioContext, configurable: true });

    try {
      render(<App />);

      // Open Mobile Audio Sheet and tap Enable Piano Microphone
      fireEvent.click(screen.getByTestId('mobile-audio-capsule'));
      const micBtn = screen.getByRole('button', { name: /Enable Piano Microphone/i });
      expect(micBtn.getAttribute('data-mic-trigger')).toBe('true');
      fireEvent.click(micBtn);

      // Wait for async rejection -> error alert must be surfaced in Mobile Audio Sheet
      const alert = await screen.findByRole('alert');
      expect(sessionTypeAtGetUserMedia).toBe('play-and-record');
      expect(getUserMediaMock).toHaveBeenCalledTimes(1);
      expect(alert.textContent).toMatch(/iOS Settings.*Safari.*Microphone/i);
      fireEvent.click(screen.getByRole('button', { name: 'Close audio controls' }));

      // Navigate to Free Play via More drawer and verify clean header wrapping/spacing
      fireEvent.click(screen.getByRole('button', { name: 'More studio modes' }));
      fireEvent.click(screen.getByRole('button', { name: /Free Play/i }));
      const badge = screen.getByText('Polyphonic Listening');
      expect(badge.className).toContain('whitespace-nowrap');
      expect(badge.parentElement?.className).toContain('flex-wrap');
    } finally {
      Object.defineProperty(window, 'innerWidth', { value: origW, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: origH, configurable: true });
      Object.defineProperty(navigator, 'userAgent', { value: origUA, configurable: true });
      Object.defineProperty(navigator, 'standalone', { value: undefined, configurable: true });
      Object.defineProperty(navigator, 'audioSession', { value: origAudioSession, configurable: true });
      Object.defineProperty(navigator, 'mediaDevices', { value: origMediaDevices, configurable: true });
      Object.defineProperty(window, 'AudioContext', { value: origAudioCtx, configurable: true });
      syncIosStandaloneViewport();
    }
  });
});
