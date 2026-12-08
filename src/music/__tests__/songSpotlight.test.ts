import { describe, expect, it } from 'vitest';
import { DAILY_CURRICULUM } from '../curriculum';
import {
  adaptSongSectionForSkill,
  getNextSkillLevel,
  inferSkillLevelFromProgress,
  SKILL_LEVEL_ORDER,
} from '../skillAdapter';
import { BUILTIN_SONGS } from '../songLibrary';
import { extractBarChords, getSongSections } from '../songSections';
import { findSongSectionMatches } from '../songSpotlightMatcher';
import { DEFAULT_DAILY_PROGRESS } from '../../storage/progressMerge';

describe('music/songSections & songSpotlightMatcher & skillAdapter', () => {
  it('segments every built-in song (hand-arranged and MuseScore) into valid measure-aligned sections', () => {
    expect(BUILTIN_SONGS.length).toBeGreaterThanOrEqual(46);

    for (const song of BUILTIN_SONGS) {
      const sections = getSongSections(song);
      expect(sections.length, `${song.id} has sections`).toBeGreaterThanOrEqual(1);
      for (const sec of sections) {
        expect(sec.startBar, `${song.id} ${sec.label} startBar`).toBeGreaterThanOrEqual(1);
        expect(sec.endBar, `${song.id} ${sec.label} endBar`).toBeGreaterThanOrEqual(sec.startBar);
        expect(sec.startTime, `${song.id} ${sec.label} startTime`).toBeGreaterThanOrEqual(0);
        expect(sec.endTime, `${song.id} ${sec.label} endTime`).toBeGreaterThan(sec.startTime);
        expect(sec.endTime, `${song.id} ${sec.label} within duration`).toBeLessThanOrEqual(
          song.duration + 0.05
        );
      }
    }
  });

  it('extracts accurate bar chords from both block-chord and arpeggiated MuseScore songs', () => {
    const byId = new Map(BUILTIN_SONGS.map((s) => [s.id, s]));

    // Hand-arranged block chords: drivers license (Bb - Gm - Eb - Bb)
    const driversChords = extractBarChords(byId.get('rodrigo-drivers-license')!);
    expect(driversChords.length).toBeGreaterThanOrEqual(20);
    const driverRoots = new Set(driversChords.slice(0, 8).map((c) => c.rootPc));
    expect(driverRoots.has(10)).toBe(true); // Bb
    expect(driverRoots.has(7)).toBe(true); // G (Gm)
    expect(driverRoots.has(3)).toBe(true); // Eb

    // Exact MuseScore arpeggio score: Clocks (Eb - Bbm - Fm)
    const clocksChords = extractBarChords(byId.get('pop-clocks')!);
    expect(clocksChords.length).toBeGreaterThanOrEqual(4);
    const clocksRoots = new Set(clocksChords.slice(0, 8).map((c) => c.rootPc));
    expect(clocksRoots.has(3)).toBe(true); // Eb
    expect(clocksRoots.has(10)).toBe(true); // Bb (Bbm)
    expect(clocksRoots.has(5)).toBe(true); // F (Fm)

    // Exact MuseScore jazz standard: Fly Me to the Moon
    const flyMe = byId.get('pop-fly-me-to-the-moon');
    expect(flyMe).toBeTruthy();
    const flyMeChords = extractBarChords(flyMe!);
    expect(flyMeChords.length).toBeGreaterThanOrEqual(8);
  });

  it('matches popular song sections by exact key and transposed Roman-numeral progressions, prioritizing authentic MuseScore scores', () => {
    // Classic Pop I - V - vi - IV in C should discover multiple popular songs and rank exact MuseScore scores ahead of improvised ones
    const pop4Matches = findSongSectionMatches(
      BUILTIN_SONGS,
      {
        conceptLabel: 'Classic Pop (I – V – vi – IV)',
        progressionId: 'pop-4',
        rootPc: 0,
        preferredSectionKinds: ['chorus', 'intro', 'verse'],
        preferredSongId: 'classic-let-it-be',
      },
      'early',
      5
    );
    expect(pop4Matches.length).toBeGreaterThanOrEqual(2);
    expect(pop4Matches[0].isExactScore).toBe(true);
    expect(['intro', 'chorus', 'verse']).toContain(pop4Matches[0].section.kind);
    expect(pop4Matches[0].matchedChords.length).toBeGreaterThanOrEqual(2);

    // Chromatic vampire progression (F - A7 - Bb - Bbm) matches vampire's exact MuseScore section
    const vampireMatches = findSongSectionMatches(
      BUILTIN_SONGS,
      {
        conceptLabel: 'Chromatic Ballad (F – A7 – Bb – Bbm)',
        progressionId: 'rodrigo-vampire',
        rootPc: 5,
        preferredSectionKinds: ['intro', 'chorus'],
        preferredSongId: 'rodrigo-vampire',
      },
      'beginner',
      4
    );
    expect(vampireMatches.length).toBeGreaterThanOrEqual(1);
    expect(vampireMatches[0].song.id).toBe('rodrigo-vampire');
    expect(vampireMatches[0].isExactScore).toBe(true);
  });

  it('simplifies dense MuseScore sections progressively across skill tiers while keeping valid note invariants', () => {
    const vampire = BUILTIN_SONGS.find((s) => s.id === 'rodrigo-vampire')!;
    const sections = getSongSections(vampire);
    const chorus = sections.find((s) => s.kind === 'chorus') ?? sections[0];

    const beg = adaptSongSectionForSkill(vampire, chorus, 'beginner');
    const early = adaptSongSectionForSkill(vampire, chorus, 'early');
    const interm = adaptSongSectionForSkill(vampire, chorus, 'intermediate');
    const adv = adaptSongSectionForSkill(vampire, chorus, 'advanced');

    // Progressive complexity: beginner <= early <= intermediate <= advanced
    expect(beg.adaptedNoteCount).toBeGreaterThan(0);
    expect(beg.adaptedNoteCount).toBeLessThanOrEqual(early.adaptedNoteCount);
    expect(early.adaptedNoteCount).toBeLessThanOrEqual(interm.adaptedNoteCount);
    expect(interm.adaptedNoteCount).toBeLessThanOrEqual(adv.adaptedNoteCount);
    expect(adv.wasSimplified).toBe(false);
    expect(beg.wasSimplified).toBe(true);

    // Every adapted excerpt satisfies strict SongData note invariants
    for (const excerpt of [beg, early, interm, adv]) {
      let prevStart = -Infinity;
      for (const n of excerpt.excerptSong.notes) {
        expect(n.midi).toBeGreaterThanOrEqual(21);
        expect(n.midi).toBeLessThanOrEqual(108);
        expect(n.startTime).toBeGreaterThanOrEqual(prevStart);
        expect(n.duration).toBeGreaterThan(0);
        if (n.finger !== undefined) {
          expect(n.finger).toBeGreaterThanOrEqual(1);
          expect(n.finger).toBeLessThanOrEqual(5);
        }
        prevStart = n.startTime;
      }
    }
  });

  it('infers skill level from Daily Guide progress and steps through tiers cleanly', () => {
    expect(inferSkillLevelFromProgress({ ...DEFAULT_DAILY_PROGRESS, totalXp: 0, completedLessonIds: [] })).toBe('beginner');
    expect(inferSkillLevelFromProgress({ ...DEFAULT_DAILY_PROGRESS, totalXp: 400, completedLessonIds: ['day-1', 'day-2', 'day-3', 'day-4', 'day-5'] })).toBe('early');
    expect(inferSkillLevelFromProgress({ ...DEFAULT_DAILY_PROGRESS, totalXp: 1200, completedLessonIds: [] })).toBe('intermediate');
    expect(inferSkillLevelFromProgress({ ...DEFAULT_DAILY_PROGRESS, totalXp: 2300, completedLessonIds: [] })).toBe('advanced');

    expect(getNextSkillLevel('beginner')).toBe('early');
    expect(getNextSkillLevel('early')).toBe('intermediate');
    expect(getNextSkillLevel('intermediate')).toBe('advanced');
    expect(getNextSkillLevel('advanced')).toBeNull();
  });

  it('resolves playable adapted excerpts for every Song Spotlight step in the 34-day curriculum across all 4 skill levels', () => {
    const spotlightSteps = DAILY_CURRICULUM.flatMap((lesson) =>
      lesson.steps
        .filter((s) => Boolean(s.preset.spotlight))
        .map((step) => ({ lesson, step }))
    );

    expect(spotlightSteps.length).toBeGreaterThanOrEqual(18);

    for (const { lesson, step } of spotlightSteps) {
      for (const skill of SKILL_LEVEL_ORDER) {
        const matches = findSongSectionMatches(BUILTIN_SONGS, step.preset.spotlight!, skill, 3);
        expect(matches.length, `${lesson.id}/${step.id} (${skill})`).toBeGreaterThanOrEqual(1);
        const top = matches[0];
        expect(top.isExactScore, `${lesson.id}/${step.id} top pick uses exact MuseScore score`).toBe(
          true
        );
        const adapted = adaptSongSectionForSkill(top.song, top.section, skill);
        expect(
          adapted.excerptSong.notes.length,
          `${lesson.id}/${step.id} ${top.song.id} (${skill}) notes`
        ).toBeGreaterThan(0);
      }
    }
  });
});
