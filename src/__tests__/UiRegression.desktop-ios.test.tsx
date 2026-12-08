import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import App from '../App';
import { computeMobileViewport, syncIosStandaloneViewport } from '../hooks/useMobileViewport';

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function createCanvas2dStub() {
  return {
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
    setLineDash: vi.fn(),
    createLinearGradient: vi.fn().mockReturnValue({ addColorStop: vi.fn() }),
    createRadialGradient: vi.fn().mockReturnValue({ addColorStop: vi.fn() }),
  };
}

interface EnvPreset {
  width: number;
  height: number;
  userAgent?: string;
  standalone?: boolean;
  screen?: { width: number; height: number };
}

function withViewportEnv(preset: EnvPreset, fn: () => void): void {
  const origW = window.innerWidth;
  const origH = window.innerHeight;
  const origUA = navigator.userAgent;
  const origStandalone = (navigator as Navigator & { standalone?: boolean }).standalone;
  const origScreen = window.screen;

  Object.defineProperty(window, 'innerWidth', { value: preset.width, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: preset.height, configurable: true });
  if (preset.userAgent !== undefined) {
    Object.defineProperty(navigator, 'userAgent', { value: preset.userAgent, configurable: true });
  }
  Object.defineProperty(navigator, 'standalone', {
    value: preset.standalone,
    configurable: true,
  });
  if (preset.screen !== undefined) {
    Object.defineProperty(window, 'screen', { value: preset.screen, configurable: true });
  }

  syncIosStandaloneViewport();
  try {
    fn();
  } finally {
    cleanup();
    Object.defineProperty(window, 'innerWidth', { value: origW, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: origH, configurable: true });
    Object.defineProperty(navigator, 'userAgent', { value: origUA, configurable: true });
    Object.defineProperty(navigator, 'standalone', { value: origStandalone, configurable: true });
    Object.defineProperty(window, 'screen', { value: origScreen, configurable: true });
    document.documentElement.classList.remove('theme-daylight', 'ios-standalone', 'ios-notched');
    document.documentElement.style.removeProperty('--app-width');
    document.documentElement.style.removeProperty('--app-height');
    syncIosStandaloneViewport();
  }
}

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
const DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

describe('UI Regression Suite — Desktop & iOS Web App Flows', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.stubGlobal('ResizeObserver', MockResizeObserver);
    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue(createCanvas2dStub());
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  // =========================================================================
  // PART A: DESKTOP (COMPUTER) WEB APP FLOWS
  // =========================================================================

  describe('Desktop Web App (1280x800)', () => {
    it('completes the full Daily Guide -> Drill -> ActiveLessonBanner -> Next Step -> Falling Notes -> Return flow', () => {
      withViewportEnv(
        { width: 1280, height: 800, userAgent: DESKTOP_UA, standalone: false },
        () => {
          render(<App />);

          // Desktop shell invariants: left nav rail visible, no mobile bottom bar, 61-key keyboard visible, inline lesson detail visible
          expect(screen.getByLabelText('Studio Navigation')).toBeTruthy();
          expect(screen.queryByTestId('mobile-bottom-tab-bar')).toBeNull();
          expect(screen.queryByTestId('mobile-audio-capsule')).toBeNull();
          expect(document.querySelectorAll('[data-midi]').length).toBe(61);
          expect(screen.getByTestId('daily-lesson-detail')).toBeTruthy();

          // Learning track switching & persistence
          fireEvent.click(screen.getByRole('button', { name: /Pop & Grooves/i }));
          expect(screen.getByText('Pop & Grooves Track')).toBeTruthy();
          expect(window.localStorage.getItem('pianorain:selected-track')).toBe('pop');

          fireEvent.click(screen.getByRole('button', { name: /Classical/i }));
          expect(screen.getByText('Classical Mastery Track')).toBeTruthy();

          fireEvent.click(screen.getByRole('button', { name: /All 34 Days/i }));
          expect(screen.getByText('Complete 34-Day Path')).toBeTruthy();

          // Unlock All unlocks Day 5 & selecting Day 5 updates the inline lesson detail card
          fireEvent.click(screen.getByRole('button', { name: /Unlock All/i }));
          expect(screen.getByRole('button', { name: /All Unlocked/i })).toBeTruthy();

          fireEvent.click(screen.getByRole('button', { name: /Day 5:/i }));
          const detail = screen.getByTestId('daily-lesson-detail');
          expect(within(detail).getByText('DAY 5')).toBeTruthy();

          // Launch Day 5 Step 1 (Chord Drill -> Scales & Chords Studio)
          const practiceButtons = within(detail).getAllByRole('button', {
            name: /Practice Now|Jump to/i,
          });
          expect(practiceButtons.length).toBeGreaterThanOrEqual(2);
          fireEvent.click(practiceButtons[0]);

          expect(screen.getByText('Scales & Chords Studio')).toBeTruthy();
          expect(screen.getByText(/DAY 5/)).toBeTruthy();

          // Complete Step 1 from ActiveLessonBanner -> XP toast + Next Step button appears
          fireEvent.click(screen.getByRole('button', { name: /Complete Step/i }));
          expect(screen.getByText('Completed')).toBeTruthy();
          const nextStepBtn = screen.getByRole('button', { name: /Next/i });
          expect(nextStepBtn).toBeTruthy();

          // Click Next Step -> deep-links directly into Falling Notes with ActiveLessonBanner active
          fireEvent.click(nextStepBtn);
          expect(screen.getByTestId('falling-notes-transport')).toBeTruthy();
          expect(screen.getByRole('button', { name: /Complete Step/i })).toBeTruthy();

          // Return to Daily Guide via ActiveLessonBanner button (distinct from StudioNavRail's Daily Guide tab)
          const dailyGuideButtons = screen.getAllByRole('button', { name: /^Daily Guide$/i });
          expect(dailyGuideButtons.length).toBe(2);
          fireEvent.click(dailyGuideButtons[1]);
          expect(screen.getByTestId('daily-lesson-detail')).toBeTruthy();
          expect(screen.getByText(/Smart Daily Warm-Up/i)).toBeTruthy();

          // Smart Warm-Up shortcuts navigate to Sight-Reading and Ear Training
          fireEvent.click(screen.getByRole('button', { name: /Adaptive Sight-Read/i }));
          expect(screen.getByText('Sight-Reading & Sheet Music Studio')).toBeTruthy();
          // Dismiss banner cleanly, then return via nav rail
          fireEvent.click(screen.getByTitle('Dismiss lesson banner'));
          expect(screen.queryByTitle('Dismiss lesson banner')).toBeNull();
          fireEvent.click(screen.getByRole('button', { name: /^Daily Guide$/i }));
          fireEvent.click(screen.getByRole('button', { name: /Ear Warm-Up/i }));
          expect(screen.getByText('Ear Training & Audiation Studio')).toBeTruthy();
        }
      );
    });

    it('preserves all desktop Falling Notes controls: Library search/filter, Play/Pause, Wait/Flow/Listen, Hands, Tempo, A-B Loop, Chords, Fit Keys, Rotate & Zen', () => {
      withViewportEnv(
        { width: 1280, height: 800, userAgent: DESKTOP_UA, standalone: false },
        () => {
          render(<App />);
          fireEvent.click(screen.getByRole('button', { name: /Falling Notes/i }));

          // Desktop opens with Song Library panel open and desktop transport bar visible
          const library = screen.getByTestId('song-library-panel');
          expect(library).toBeTruthy();
          expect(screen.getByTestId('falling-notes-transport')).toBeTruthy();
          expect(screen.queryByTestId('mobile-portrait-hud')).toBeNull();

          // Search & category filter pills in Song Library
          const searchInput = within(library).getByPlaceholderText(/Search \d+ songs/i);
          fireEvent.change(searchInput, { target: { value: 'Ode to Joy' } });
          expect(within(library).getByText(/Ode to Joy/i)).toBeTruthy();
          fireEvent.change(searchInput, { target: { value: '' } });

          fireEvent.click(within(library).getByRole('button', { name: 'Pop' }));
          expect(within(library).getAllByText('Pop').length).toBeGreaterThanOrEqual(1);
          fireEvent.click(within(library).getByRole('button', { name: 'All' }));

          // Select a song from the library
          fireEvent.click(within(library).getByText(/Ode to Joy/i));

          // Practice mode switcher (Wait / Flow / Listen)
          fireEvent.click(screen.getByRole('button', { name: /^Flow$/i }));
          fireEvent.click(screen.getByRole('button', { name: /^Listen$/i }));
          fireEvent.click(screen.getByRole('button', { name: /^Wait Mode$/i }));

          // Hand isolation switcher (both / left / right)
          fireEvent.click(screen.getByRole('button', { name: /^left$/i }));
          fireEvent.click(screen.getByRole('button', { name: /^right$/i }));
          fireEvent.click(screen.getByRole('button', { name: /^both$/i }));

          // Play / Pause + Restart
          fireEvent.click(screen.getByRole('button', { name: /^Play$/i }));
          expect(screen.getByRole('button', { name: /^Pause$/i })).toBeTruthy();
          // Clicking Play auto-closes Song Library drawer
          expect(screen.queryByTestId('song-library-panel')).toBeNull();
          fireEvent.click(screen.getByRole('button', { name: /^Pause$/i }));
          expect(screen.getByRole('button', { name: /^Play$/i })).toBeTruthy();
          fireEvent.click(screen.getByTitle('Restart Song'));

          // Speed slider adjustment
          const speedSlider = screen.getByTitle('Playback Speed') as HTMLInputElement;
          fireEvent.change(speedSlider, { target: { value: '0.7' } });
          expect(speedSlider.value).toBe('0.7');

          // A-B Loop controls + Tempo Ladder toggle + Clear Loop
          fireEvent.click(screen.getByTitle('Set Loop Start (A)'));
          fireEvent.click(screen.getByTitle('Set Loop End (B)'));
          const ladderBtn = screen.getByTitle(/Tempo Ladder/i);
          fireEvent.click(ladderBtn);
          fireEvent.click(screen.getByTitle('Clear A-B Loop'));
          expect(screen.queryByTitle(/Tempo Ladder/i)).toBeNull();

          // Fit Keys shrinks and restores 61-key range
          expect(document.querySelectorAll('[data-midi]').length).toBe(61);
          fireEvent.click(screen.getByRole('button', { name: /Fit Keys/i }));
          expect(document.querySelectorAll('[data-midi]').length).toBeLessThan(61);
          fireEvent.click(screen.getByRole('button', { name: /Fit /i }));
          expect(document.querySelectorAll('[data-midi]').length).toBe(61);

          // Zen Mode & Exit Zen
          fireEvent.click(screen.getByRole('button', { name: /^Zen$/i }));
          expect(document.querySelector('header')?.getAttribute('data-zen')).toBe('true');
          fireEvent.click(screen.getByRole('button', { name: /^Exit Zen$/i }));
          expect(document.querySelector('header')?.getAttribute('data-zen')).toBe('false');

          // Re-open Song Library toggle works
          fireEvent.click(screen.getByTitle('Toggle Song Library'));
          expect(screen.getByTestId('song-library-panel')).toBeTruthy();
        }
      );
    });

    it('navigates all 7 desktop studio modes, settings drawer, mic calibration, and keyboard dock without regression', () => {
      withViewportEnv(
        { width: 1280, height: 800, userAgent: DESKTOP_UA, standalone: false },
        () => {
          render(<App />);

          // Cycle every mode via StudioNavRail
          fireEvent.click(screen.getByRole('button', { name: /^Falling Notes$/i }));
          expect(screen.getByText('Falling Notes Studio')).toBeTruthy();

          fireEvent.click(screen.getByRole('button', { name: /^Scales & Chords$/i }));
          expect(screen.getByText('Scales & Chords Studio')).toBeTruthy();

          fireEvent.click(screen.getByRole('button', { name: /^Sight-Reading$/i }));
          expect(screen.getByText('Sight-Reading & Sheet Music Studio')).toBeTruthy();

          fireEvent.click(screen.getByRole('button', { name: /^Ear Training$/i }));
          expect(screen.getByText('Ear Training & Audiation Studio')).toBeTruthy();

          fireEvent.click(screen.getByRole('button', { name: /^Free Play$/i }));
          expect(screen.getByText('Live Chord & Pitch Inspector')).toBeTruthy();
          // QWERTY chord input
          fireEvent.keyDown(window, { key: 'q' });
          fireEvent.keyDown(window, { key: 'e' });
          fireEvent.keyDown(window, { key: 't' });
          expect(screen.getByText('C Major')).toBeTruthy();
          fireEvent.keyUp(window, { key: 'q' });
          fireEvent.keyUp(window, { key: 'e' });
          fireEvent.keyUp(window, { key: 't' });

          fireEvent.click(screen.getByRole('button', { name: /^Progress$/i }));
          expect(screen.getByText('Progress & Mastery')).toBeTruthy();

          fireEvent.click(screen.getByRole('button', { name: /^Daily Guide$/i }));
          expect(screen.getByText('Daily Practice Guide')).toBeTruthy();

          // Keyboard dock collapse/expand + Studio Settings keyboard range change (37 -> 61)
          fireEvent.click(screen.getByRole('button', { name: /Hide Piano/i }));
          expect(document.querySelectorAll('[data-midi]').length).toBe(0);
          fireEvent.click(screen.getByRole('button', { name: /Show Piano/i }));
          expect(document.querySelectorAll('[data-midi]').length).toBe(61);

          fireEvent.click(screen.getByTitle('Keyboard & Studio Settings'));
          fireEvent.click(screen.getByRole('button', { name: '37 Keys' }));
          expect(document.querySelectorAll('[data-midi]').length).toBe(37);
          fireEvent.click(screen.getByRole('button', { name: '61 Keys' }));
          expect(document.querySelectorAll('[data-midi]').length).toBe(61);
          fireEvent.click(screen.getByTestId('settings-done-button'));

          // Mic Calibration modal opens and closes cleanly
          fireEvent.click(screen.getByRole('button', { name: /^Tune$/i }));
          expect(screen.getByText('Digital Piano Microphone Setup & Calibration')).toBeTruthy();
          fireEvent.click(screen.getByRole('button', { name: /^Done$/i }));
          expect(screen.queryByText('Digital Piano Microphone Setup & Calibration')).toBeNull();
        }
      );
    });
  });

  // =========================================================================
  // PART B: iOS WEB APP FLOWS (iPhone Safari, Standalone PWA, Rotate, Landscape)
  // =========================================================================

  describe('iOS Web App — iPhone Portrait Safari & Standalone PWA', () => {
    it('supports iPhone Home Screen standalone PWA Daily Guide sheet -> Lesson Step launch -> ActiveLessonBanner -> Bottom Tab Bar flows', () => {
      withViewportEnv(
        {
          width: 393,
          height: 793,
          userAgent: IPHONE_UA,
          standalone: true,
          screen: { width: 393, height: 852 },
        },
        () => {
          render(<App />);

          // Standalone PWA viewport classes & physical height sync
          expect(document.documentElement.classList.contains('ios-standalone')).toBe(true);
          expect(document.documentElement.classList.contains('ios-notched')).toBe(true);
          expect(document.documentElement.style.getPropertyValue('--app-height')).toBe('852px');

          // Daily Guide browse mode: Bottom tab bar visible, keyboard hidden for browse clarity, lesson detail collapsed until tapped
          expect(screen.getByTestId('mobile-bottom-tab-bar')).toBeTruthy();
          expect(screen.getByTestId('mobile-audio-capsule')).toBeTruthy();
          expect(document.querySelectorAll('[data-midi]').length).toBe(0);
          expect(screen.queryByTestId('daily-lesson-detail')).toBeNull();

          // Unlock All and tap Day 5 -> opens mobile slide-up Lesson Detail bottom sheet
          fireEvent.click(screen.getByRole('button', { name: /Unlock All/i }));
          fireEvent.click(screen.getByRole('button', { name: /Day 5:/i }));
          const sheet = screen.getByTestId('daily-lesson-detail');
          expect(sheet).toBeTruthy();
          expect(within(sheet).getByText('DAY 5')).toBeTruthy();

          // Launching Step 2 (Falling Notes) closes sheet, enters Play mode with 25-key window + Octave Rail + ActiveLessonBanner
          const practiceBtns = within(sheet).getAllByRole('button', { name: /Practice Now|Jump to/i });
          expect(practiceBtns.length).toBeGreaterThanOrEqual(2);
          fireEvent.click(practiceBtns[1]);

          expect(screen.queryByTestId('daily-lesson-detail')).toBeNull();
          expect(screen.getByTestId('mobile-portrait-hud')).toBeTruthy();
          expect(screen.getByTestId('mobile-octave-rail')).toBeTruthy();
          expect(document.querySelectorAll('[data-midi]').length).toBe(25);
          expect(screen.getByRole('button', { name: /Complete Step/i })).toBeTruthy();

          // Complete step from banner -> return to Daily Guide -> bottom tab bar reappears
          fireEvent.click(screen.getByRole('button', { name: /Complete Step/i }));
          expect(screen.getByText('Completed')).toBeTruthy();
          fireEvent.click(screen.getByRole('button', { name: /^Daily Guide$/i }));
          expect(screen.getByTestId('mobile-bottom-tab-bar')).toBeTruthy();
          expect(document.querySelectorAll('[data-midi]').length).toBe(0);
        }
      );
    });

    it('handles iPhone portrait Falling Notes bottom sheets (Song Library + Practice Controls), octave rail, multi-touch, and Safari vs Standalone Zen tip', () => {
      // 1. iPhone Safari (non-standalone): shows "Add to Home Screen" tip in Zen Mode
      withViewportEnv(
        {
          width: 390,
          height: 844,
          userAgent: IPHONE_UA,
          standalone: false,
          screen: { width: 390, height: 844 },
        },
        () => {
          render(<App />);

          // Switch to Falling Notes via Bottom Tab Bar ("Play")
          fireEvent.click(screen.getByRole('button', { name: /^Play$/i }));
          expect(screen.getByTestId('mobile-portrait-hud')).toBeTruthy();
          // Song Library starts closed on mobile
          expect(screen.queryByTestId('song-library-panel')).toBeNull();

          // Open Song Library bottom sheet from HUD pill, search & pick a song -> auto-closes sheet
          fireEvent.click(screen.getByTitle('Open Song Library'));
          const libSheet = screen.getByTestId('song-library-panel');
          expect(libSheet).toBeTruthy();
          const search = within(libSheet).getByPlaceholderText(/Search \d+ songs/i);
          fireEvent.change(search, { target: { value: 'Imagine' } });
          fireEvent.click(within(libSheet).getByText(/Imagine/i));
          expect(screen.queryByTestId('song-library-panel')).toBeNull();

          // Octave rail shifts 2-octave playable window up and down
          expect(screen.getByText('C3–C5')).toBeTruthy();
          fireEvent.click(screen.getByRole('button', { name: 'Shift keyboard up one octave' }));
          expect(screen.getByText('C4–C6')).toBeTruthy();
          fireEvent.click(screen.getByRole('button', { name: 'Shift keyboard down one octave' }));
          expect(screen.getByText('C3–C5')).toBeTruthy();

          // Multi-touch chord on mobile keyboard keys
          const k1 = document.querySelector('[data-midi="60"]') as HTMLElement;
          const k2 = document.querySelector('[data-midi="64"]') as HTMLElement;
          expect(k1).toBeTruthy();
          expect(k2).toBeTruthy();
          fireEvent.pointerDown(k1, { pointerId: 11, pointerType: 'touch' });
          fireEvent.pointerDown(k2, { pointerId: 12, pointerType: 'touch' });
          fireEvent.pointerUp(k1, { pointerId: 11, pointerType: 'touch' });
          fireEvent.pointerUp(k2, { pointerId: 12, pointerType: 'touch' });

          // Open Practice Controls bottom sheet -> change mode, tempo preset, hands, Loop A/B -> Enter Landscape Zen Stage
          fireEvent.click(screen.getByRole('button', { name: 'Practice Controls' }));
          const ctrlSheet = screen.getByTestId('mobile-controls-sheet');
          fireEvent.click(within(ctrlSheet).getByRole('button', { name: 'Flow' }));
          fireEvent.click(within(ctrlSheet).getByRole('button', { name: '75%' }));
          fireEvent.click(within(ctrlSheet).getByRole('button', { name: 'right' }));
          fireEvent.click(within(ctrlSheet).getByRole('button', { name: 'Set Loop A' }));
          fireEvent.click(within(ctrlSheet).getByRole('button', { name: 'Set Loop B' }));
          fireEvent.click(within(ctrlSheet).getByRole('button', { name: /Enter Landscape Zen Stage/i }));

          // Now in Rotated Mobile Zen: top chrome hidden, floating Exit Zen visible, Safari non-standalone tip visible
          expect(document.querySelector('[data-rotated-stage="true"]')).toBeTruthy();
          expect(document.querySelector('[data-mobile-zen="true"]')).toBeTruthy();
          expect(screen.queryByTestId('falling-notes-transport')).toBeNull();
          expect(screen.getByText(/Add to Home Screen/i)).toBeTruthy();

          // Dismiss Safari tip & exit Zen -> compact rotated transport bar with -5s/+5s appears
          fireEvent.click(screen.getByRole('button', { name: 'Dismiss fullscreen tip' }));
          expect(screen.queryByText(/Add to Home Screen/i)).toBeNull();
          fireEvent.click(screen.getByRole('button', { name: /^Exit Zen$/i }));
          expect(screen.getByTestId('falling-notes-transport')).toBeTruthy();
          expect(screen.getByTestId('mobile-seek-controls')).toBeTruthy();

          // Exit Rotate -> back to portrait HUD and 25 keys
          fireEvent.click(screen.getByRole('button', { name: /Exit Rotate/i }));
          expect(screen.getByTestId('mobile-portrait-hud')).toBeTruthy();
          expect(document.querySelectorAll('[data-midi]').length).toBe(25);
        }
      );

      // 2. iPhone Standalone PWA: does NOT show the "Add to Home Screen" tip in Zen Mode
      window.sessionStorage.clear();
      withViewportEnv(
        {
          width: 393,
          height: 793,
          userAgent: IPHONE_UA,
          standalone: true,
          screen: { width: 393, height: 852 },
        },
        () => {
          render(<App />);
          fireEvent.click(screen.getByRole('button', { name: /^Play$/i }));
          fireEvent.click(screen.getByRole('button', { name: 'Rotate' }));
          fireEvent.click(screen.getByRole('button', { name: /^Zen$/i }));
          expect(document.querySelector('[data-mobile-zen="true"]')).toBeTruthy();
          expect(screen.queryByText(/Add to Home Screen/i)).toBeNull();
        }
      );
    });

    it('handles iPhone physical compact landscape (844x390) with auto Fit-to-Song, seek controls, and Zen toggle', () => {
      const vp = computeMobileViewport(844, 390);
      expect(vp.isMobile).toBe(true);
      expect(vp.isLandscape).toBe(true);
      expect(vp.isCompactLandscape).toBe(true);

      withViewportEnv(
        {
          width: 844,
          height: 390,
          userAgent: IPHONE_UA,
          standalone: true,
          screen: { width: 390, height: 844 },
        },
        () => {
          render(<App />);

          // Mobile bottom tab bar is hidden in compact landscape; navigate to Falling Notes via sidebar/drawer
          expect(screen.queryByTestId('mobile-bottom-tab-bar')).toBeNull();
          const expandBtn = screen.queryByRole('button', { name: 'Expand sidebar' });
          if (expandBtn) fireEvent.click(expandBtn);
          fireEvent.click(screen.getByRole('button', { name: /^Falling Notes$/i }));

          // Falling Notes in compact landscape: desktop-style compact transport bar (no portrait HUD, no Rotate button), auto Fit-to-Song enabled, -5s/+5s visible
          expect(screen.queryByTestId('mobile-portrait-hud')).toBeNull();
          expect(screen.getByTestId('falling-notes-transport')).toBeTruthy();
          expect(screen.getByTestId('mobile-seek-controls')).toBeTruthy();
          expect(screen.queryByRole('button', { name: /^Rotate$/i })).toBeNull();
          expect(screen.queryByTestId('song-library-panel')).toBeNull();
          const fitBtn = screen.getByRole('button', { name: /^Fit /i });
          expect(fitBtn.getAttribute('aria-pressed')).toBe('true');

          // Zen in physical compact landscape hides top header & transport bar cleanly
          fireEvent.click(screen.getByRole('button', { name: /^Zen$/i }));
          expect(document.querySelector('[data-mobile-zen="true"]')).toBeTruthy();
          expect(document.querySelector('header')).toBeNull();
          expect(screen.queryByTestId('falling-notes-transport')).toBeNull();

          fireEvent.click(screen.getByRole('button', { name: /^Exit Zen$/i }));
          expect(screen.getByTestId('falling-notes-transport')).toBeTruthy();
          expect(document.querySelector('header')).toBeTruthy();
        }
      );
    });

    it('navigates all mobile bottom tabs, More drawer modes, Audio Sheet, and Settings Drawer cleanly on iPhone', () => {
      withViewportEnv(
        {
          width: 390,
          height: 844,
          userAgent: IPHONE_UA,
          standalone: true,
          screen: { width: 390, height: 844 },
        },
        () => {
          render(<App />);

          // Bottom Tab Bar primary tabs: Stats -> Today -> Drills -> More -> Sight-Reading -> More -> Free Play
          fireEvent.click(screen.getByRole('button', { name: /^Stats$/i }));
          expect(screen.getByText('Progress & Mastery')).toBeTruthy();
          expect(screen.getByTestId('mobile-bottom-tab-bar')).toBeTruthy();

          fireEvent.click(screen.getByRole('button', { name: /^Today$/i }));
          expect(screen.getByText('Daily Practice Guide')).toBeTruthy();

          fireEvent.click(screen.getByRole('button', { name: /^Drills$/i }));
          expect(screen.getByText('Scales & Chords Studio')).toBeTruthy();
          expect(document.querySelectorAll('[data-midi]').length).toBe(25);

          // Open slide-over nav drawer from TopBar to navigate to Sight-Reading & Free Play
          fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }));
          expect(screen.getByLabelText('Studio Navigation')).toBeTruthy();
          fireEvent.click(screen.getByRole('button', { name: /^Sight-Reading$/i }));
          expect(screen.getByText('Sight-Reading & Sheet Music Studio')).toBeTruthy();
          // Selecting a mode auto-closes the mobile nav drawer
          expect(screen.queryByLabelText('Studio Navigation')).toBeNull();

          // Audio Capsule sheet: must be portaled outside <header> (not trapped by backdrop-blur-md!)
          fireEvent.click(screen.getByTestId('mobile-audio-capsule'));
          const audioDialog = screen.getByRole('dialog', { name: 'Audio and Microphone Controls' });
          expect(audioDialog.closest('header')).toBeNull();
          expect(audioDialog.parentElement).toBe(document.body);
          expect(within(audioDialog).getByText(/Silent Switch/i)).toBeTruthy();
          fireEvent.click(within(audioDialog).getByRole('button', { name: /Echo-Guard/i }));
          fireEvent.click(within(audioDialog).getByRole('button', { name: /All Settings/i }));

          // Settings drawer opens and returns via Back to Studio
          expect(screen.getByRole('dialog', { name: 'Studio Settings' })).toBeTruthy();
          fireEvent.click(screen.getByRole('button', { name: 'Back to Studio' }));
          expect(screen.queryByRole('dialog', { name: 'Studio Settings' })).toBeNull();
        }
      );

      // Display Zoom iPhone (320x693, aspect ratio 2.17 >= 2.0) must still detect ios-notched for Dynamic Island clearance
      withViewportEnv(
        {
          width: 320,
          height: 693,
          userAgent: IPHONE_UA,
          standalone: true,
          screen: { width: 320, height: 693 },
        },
        () => {
          expect(document.documentElement.classList.contains('ios-standalone')).toBe(true);
          expect(document.documentElement.classList.contains('ios-notched')).toBe(true);
        }
      );
    });

    it('preserves iPadOS standalone PWA layout (non-notched full screen vs narrow Split View)', () => {
      const IPAD_UA =
        'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';

      // Full-screen iPad portrait (820x1180): uses desktop rail + inline Daily Guide detail + 61 keys, NOT notched iPhone class
      withViewportEnv(
        {
          width: 820,
          height: 1180,
          userAgent: IPAD_UA,
          standalone: true,
          screen: { width: 820, height: 1180 },
        },
        () => {
          render(<App />);
          expect(document.documentElement.classList.contains('ios-standalone')).toBe(true);
          expect(document.documentElement.classList.contains('ios-notched')).toBe(false);
          expect(screen.getByLabelText('Studio Navigation')).toBeTruthy();
          expect(screen.getByTestId('daily-lesson-detail')).toBeTruthy();
          expect(screen.queryByTestId('mobile-bottom-tab-bar')).toBeNull();
          expect(document.querySelectorAll('[data-midi]').length).toBe(61);
        }
      );

      // iPad Split View (500x1180): switches cleanly to mobile sheet UX without forcing screen-width height override
      withViewportEnv(
        {
          width: 500,
          height: 1180,
          userAgent: IPAD_UA,
          standalone: true,
          screen: { width: 820, height: 1180 },
        },
        () => {
          render(<App />);
          expect(screen.getByTestId('mobile-bottom-tab-bar')).toBeTruthy();
          expect(screen.queryByTestId('daily-lesson-detail')).toBeNull();
          expect(document.documentElement.style.getPropertyValue('--app-width')).toBe('500px');
        }
      );
    });
  });
});
