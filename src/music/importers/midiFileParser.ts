import { Midi } from '@tonejs/midi';
import {
  applySustainPedalRegions,
  classifyPartRole,
  computeMedianMidi,
} from './musicXmlParser';
import type { ParsedPart, ParsedScore, RawScoreNote } from './scoreTypes';

function extractPedalIntervalsFromCc64(
  ccEvents: Array<{ time: number; value: number }> | undefined,
  maxSongSec: number
): Array<[number, number]> {
  if (!ccEvents || ccEvents.length === 0) return [];
  const sorted = [...ccEvents].sort((a, b) => a.time - b.time);
  const intervals: Array<[number, number]> = [];
  let downAt: number | null = null;

  for (const ev of sorted) {
    const isDown = ev.value >= 0.5;
    if (isDown && downAt === null) {
      downAt = Math.max(0, ev.time);
    } else if (!isDown && downAt !== null) {
      if (ev.time > downAt + 0.02) {
        intervals.push([downAt, ev.time]);
      }
      downAt = null;
    }
  }
  if (downAt !== null && maxSongSec > downAt + 0.02) {
    intervals.push([downAt, maxSongSec]);
  }
  return intervals;
}

export function parseMidiBytes(bytes: Uint8Array, fileName: string): ParsedScore {
  const midi = new Midi(bytes);
  const warnings: string[] = [];

  const tempos = [...midi.header.tempos]
    .filter((t) => Number.isFinite(t.bpm) && t.bpm >= 15 && t.bpm <= 360)
    .sort((a, b) => (a.time ?? 0) - (b.time ?? 0));

  const initialBpm = Math.round(tempos[0]?.bpm ?? 120);
  const hasTempoChanges =
    tempos.length > 1 && tempos.some((t) => Math.abs(t.bpm - tempos[0].bpm) >= 1.5);

  const tsRaw = midi.header.timeSignatures[0]?.timeSignature;
  const timeSignature: [number, number] =
    Array.isArray(tsRaw) && tsRaw.length >= 2 && tsRaw[0] > 0 && tsRaw[1] > 0
      ? [tsRaw[0], tsRaw[1]]
      : [4, 4];

  const keySig = midi.header.keySignatures[0];
  const KEY_TO_FIFTHS: Record<string, number> = {
    C: 0,
    G: 1,
    D: 2,
    A: 3,
    E: 4,
    B: 5,
    'F#': 6,
    Gb: -6,
    Db: -5,
    Ab: -4,
    Eb: -3,
    Bb: -2,
    F: -1,
  };
  const keyFifths = keySig?.key ? KEY_TO_FIFTHS[keySig.key] ?? 0 : 0;

  let maxEndSec = 0;
  const nonEmptyTracks = midi.tracks.filter((t) => t.notes.length > 0);
  for (const tr of nonEmptyTracks) {
    for (const n of tr.notes) {
      const end = n.time + n.duration;
      if (end > maxEndSec) maxEndSec = end;
    }
  }

  let weightedBpm = initialBpm;
  if (tempos.length > 1 && maxEndSec > 0.1) {
    let weightedSum = 0;
    let coveredSec = 0;
    for (let i = 0; i < tempos.length; i++) {
      const start = Math.max(0, tempos[i].time ?? 0);
      const end = i + 1 < tempos.length ? Math.min(maxEndSec, tempos[i + 1].time ?? maxEndSec) : maxEndSec;
      const span = Math.max(0, end - start);
      weightedSum += tempos[i].bpm * span;
      coveredSec += span;
    }
    if (coveredSec > 0.1) {
      weightedBpm = Math.max(20, Math.min(300, Math.round(weightedSum / coveredSec)));
    }
  }

  // Detect standard MuseScore 2-track Solo Piano MIDI export (two non-percussion piano tracks: RH + LH)
  const pitchedTracks = nonEmptyTracks.filter(
    (t) => t.channel !== 9 && !t.instrument?.percussion
  );

  const convertTrackNotes = (track: (typeof midi.tracks)[number], staffNum: number): RawScoreNote[] => {
    const raw: RawScoreNote[] = [];
    for (const n of track.notes) {
      const m = Math.round(n.midi);
      if (m < 21 || m > 108) continue;
      raw.push({
        midi: m,
        startSec: Math.max(0, n.time),
        durationSec: Math.max(0.035, n.duration),
        velocity: Math.max(0.12, Math.min(0.98, n.velocity)),
        staff: staffNum,
        voice: 1,
      });
    }
    const cc64 = track.controlChanges?.[64];
    const pedalRegions = extractPedalIntervalsFromCc64(cc64, maxEndSec);
    return applySustainPedalRegions(raw, pedalRegions);
  };

  const parts: ParsedPart[] = [];

  const isTwoTrackGrandPiano =
    pitchedTracks.length === 2 &&
    pitchedTracks.every((t) => {
      const prog = t.instrument?.number ?? 0;
      const label = `${t.name} ${t.instrument?.name ?? ''}`.toLowerCase();
      return (
        (prog >= 0 && prog <= 7) ||
        /\b(piano|right|left|rh|lh|treble|bass|staff)\b/.test(label)
      );
    });

  if (isTwoTrackGrandPiano) {
    const t0Notes = convertTrackNotes(pitchedTracks[0], 1);
    const t1Notes = convertTrackNotes(pitchedTracks[1], 2);
    const m0 = computeMedianMidi(t0Notes).medianMidi;
    const m1 = computeMedianMidi(t1Notes).medianMidi;
    const name0 = pitchedTracks[0].name.toLowerCase();
    const name1 = pitchedTracks[1].name.toLowerCase();

    // Ensure Staff 1 is always Right Hand (higher register / named Right) and Staff 2 is Left Hand
    const swapOrder =
      /\b(left|lh|bass)\b/.test(name0) ||
      /\b(right|rh|treble)\b/.test(name1) ||
      (!/\b(right|rh|treble)\b/.test(name0) && m0 + 3 < m1);

    const rhNotes = (swapOrder ? t1Notes : t0Notes).map((n) => ({ ...n, staff: 1 }));
    const lhNotes = (swapOrder ? t0Notes : t1Notes).map((n) => ({ ...n, staff: 2 }));
    const combined = [...rhNotes, ...lhNotes].sort(
      (a, b) => a.startSec - b.startSec || a.midi - b.midi
    );
    const stats = computeMedianMidi(combined);

    parts.push({
      id: 'P1',
      name: pitchedTracks[0].name?.trim() || 'Piano',
      instrumentName: pitchedTracks[0].instrument?.name,
      midiProgram: pitchedTracks[0].instrument?.number ?? 0,
      role: 'piano',
      staves: 2,
      isPercussion: false,
      ...stats,
      notes: combined,
    });
  } else {
    for (let i = 0; i < nonEmptyTracks.length; i++) {
      const tr = nonEmptyTracks[i];
      const isPercussion = tr.channel === 9 || Boolean(tr.instrument?.percussion);
      const notes = isPercussion ? [] : convertTrackNotes(tr, 1);
      const stats = computeMedianMidi(notes);
      const name = tr.name?.trim() || tr.instrument?.name || `Track ${i + 1}`;
      const prog = tr.instrument?.number;
      const role = classifyPartRole({
        name,
        instrumentName: tr.instrument?.name,
        midiProgram: prog,
        staves: 1,
        isPercussion,
        medianMidi: stats.medianMidi,
      });

      parts.push({
        id: `T${i + 1}`,
        name,
        ...(tr.instrument?.name ? { instrumentName: tr.instrument.name } : {}),
        ...(prog !== undefined ? { midiProgram: prog } : {}),
        role,
        staves: 1,
        isPercussion,
        ...stats,
        notes,
      });
    }
  }

  return {
    sourceFormat: 'midi',
    fileName,
    title: midi.name?.trim() ?? '',
    composer: '',
    initialBpm,
    weightedBpm,
    hasTempoChanges,
    timeSignature,
    keyFifths,
    parts,
    warnings,
  };
}
