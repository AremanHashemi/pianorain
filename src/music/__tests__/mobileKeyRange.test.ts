import { describe, expect, it } from 'vitest';
import { computeMobileViewport } from '../../hooks/useMobileViewport';
import { sanitizeDeviceSettings } from '../../storage/progressMerge';
import {
  computeSongKeyboardRange,
  getKeyLayout,
  isBlackKey,
  KEYBOARD_RANGES,
} from '../notes';

describe('Mobile & Fit-to-Song Keyboard Range', () => {
  it('provides a compact 25-key preset and accepts it in DeviceSettings', () => {
    expect(KEYBOARD_RANGES['25']).toEqual({
      id: '25',
      label: '25 Keys (C3–C5)',
      shortLabel: '25 Keys',
      minMidi: 48,
      maxMidi: 72,
    });
    const settings = sanitizeDeviceSettings({ keyboardRange: '25' });
    expect(settings.keyboardRange).toBe('25');
  });

  it('trims keyboard range tightly to played song notes with white-key boundaries', () => {
    // Melody spanning F#4 (66) to C#5 (73) — both black keys!
    const notes = [
      { midi: 66, hand: 'right' as const },
      { midi: 69, hand: 'right' as const },
      { midi: 73, hand: 'right' as const },
    ];
    const fitted = computeSongKeyboardRange(notes, 'both', {
      padWhiteKeys: 1,
      minSemitones: 14,
    });

    expect(fitted).not.toBeNull();
    expect(isBlackKey(fitted!.minMidi)).toBe(false);
    expect(isBlackKey(fitted!.maxMidi)).toBe(false);
    expect(fitted!.minMidi).toBeLessThan(66);
    expect(fitted!.maxMidi).toBeGreaterThan(73);
    expect(fitted!.maxMidi - fitted!.minMidi).toBeGreaterThanOrEqual(14);
    // Much narrower than 61 keys (61 total)
    expect(fitted!.totalKeyCount).toBeLessThan(28);

    // Produces clean normalized [0..1] geometry
    const layout = getKeyLayout(fitted!.minMidi, fitted!.maxMidi);
    const whites = layout.filter((k) => !k.isBlack);
    expect(whites.length).toBe(fitted!.whiteKeyCount);
    expect(whites[0].x).toBeCloseTo(0, 5);
    const lastWhite = whites[whites.length - 1];
    expect(lastWhite.x + lastWhite.width).toBeCloseTo(1, 5);
  });

  it('narrows range further when isolating a single hand', () => {
    const twoHandNotes = [
      { midi: 36, hand: 'left' as const }, // C2
      { midi: 43, hand: 'left' as const }, // G2
      { midi: 60, hand: 'right' as const }, // C4
      { midi: 72, hand: 'right' as const }, // C5
    ];

    const both = computeSongKeyboardRange(twoHandNotes, 'both');
    const rightOnly = computeSongKeyboardRange(twoHandNotes, 'right');
    const leftOnly = computeSongKeyboardRange(twoHandNotes, 'left');

    expect(both).not.toBeNull();
    expect(rightOnly).not.toBeNull();
    expect(leftOnly).not.toBeNull();

    expect(rightOnly!.totalKeyCount).toBeLessThan(both!.totalKeyCount);
    expect(leftOnly!.totalKeyCount).toBeLessThan(both!.totalKeyCount);
    expect(rightOnly!.minMidi).toBeGreaterThanOrEqual(48);
    expect(leftOnly!.maxMidi).toBeLessThanOrEqual(60);
  });

  it('detects iPhone portrait, iPhone landscape, and desktop viewports accurately', () => {
    const iphonePortrait = computeMobileViewport(390, 844);
    expect(iphonePortrait.isMobile).toBe(true);
    expect(iphonePortrait.isLandscape).toBe(false);
    expect(iphonePortrait.isCompactLandscape).toBe(false);

    const iphoneLandscape = computeMobileViewport(844, 390);
    expect(iphoneLandscape.isMobile).toBe(true);
    expect(iphoneLandscape.isLandscape).toBe(true);
    expect(iphoneLandscape.isCompactLandscape).toBe(true);

    const desktop = computeMobileViewport(1440, 900);
    expect(desktop.isMobile).toBe(false);
    expect(desktop.isLandscape).toBe(true);
    expect(desktop.isCompactLandscape).toBe(false);
  });
});
