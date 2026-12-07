import { Midi } from '@tonejs/midi';

export const MAX_MIDI_FILE_BYTES = 512 * 1024; // 512 KB
export const MAX_MIDI_NOTES = 10000;

export type SongDifficulty = 'beginner' | 'early' | 'intermediate' | 'advanced';
export type SongGenre = 'classic-rock' | 'pop' | 'classical' | 'traditional' | 'custom';

export interface SongNote {
  id: string;
  midi: number;
  startTime: number; // seconds at 100% tempo
  duration: number;  // seconds
  velocity: number;  // 0..1
  hand: 'left' | 'right';
  finger?: 1 | 2 | 3 | 4 | 5;
}

export interface SongData {
  id: string;
  title: string;
  composer: string;
  difficulty: SongDifficulty;
  genre?: SongGenre;
  bpm: number;
  timeSignature: [number, number];
  duration: number;
  notes: SongNote[];
  description?: string;
  isCustom?: boolean;
}

export interface MidiTrackSummary {
  index: number;
  name: string;
  instrument: string;
  noteCount: number;
  avgMidi: number;
  suggestedHand: 'left' | 'right' | 'both';
}

export interface MidiInspection {
  title: string;
  bpm: number;
  timeSignature: [number, number];
  duration: number;
  tracks: MidiTrackSummary[];
}

export interface ParseMidiOptions {
  title?: string;
  composer?: string;
  splitPoint?: number; // default 60 (Middle C)
  handByTrack?: Record<number, 'left' | 'right' | 'auto' | 'ignore'>;
}

export function inspectMidiBuffer(buffer: ArrayBuffer, fallbackName = 'Imported Song'): MidiInspection {
  if (buffer.byteLength > MAX_MIDI_FILE_BYTES) {
    throw new Error('MIDI file exceeds the 512 KB size limit.');
  }
  const midi = new Midi(buffer);
  const bpm = Math.round(midi.header.tempos[0]?.bpm ?? 110);
  const ts = midi.header.timeSignatures[0]?.timeSignature ?? [4, 4];
  const tracks: MidiTrackSummary[] = midi.tracks
    .map((track, index) => {
      const noteCount = track.notes.length;
      const avgMidi =
        noteCount > 0
          ? track.notes.reduce((sum, n) => sum + n.midi, 0) / noteCount
          : 60;
      const lowerName = (track.name || '').toLowerCase();
      let suggestedHand: 'left' | 'right' | 'both' = 'both';
      if (lowerName.includes('left') || lowerName.includes('bass') || lowerName.includes('lh')) {
        suggestedHand = 'left';
      } else if (lowerName.includes('right') || lowerName.includes('melody') || lowerName.includes('rh')) {
        suggestedHand = 'right';
      } else if (avgMidi < 57) {
        suggestedHand = 'left';
      } else if (avgMidi >= 63) {
        suggestedHand = 'right';
      }
      return {
        index,
        name: track.name || `Track ${index + 1}`,
        instrument: track.instrument?.name || 'Piano',
        noteCount,
        avgMidi: Math.round(avgMidi),
        suggestedHand,
      };
    })
    .filter((t) => t.noteCount > 0);

  return {
    title: midi.name?.trim() || fallbackName.replace(/\.(mid|midi)$/i, ''),
    bpm,
    timeSignature: [ts[0] ?? 4, ts[1] ?? 4],
    duration: midi.duration,
    tracks,
  };
}

export function parseMidiToSong(
  buffer: ArrayBuffer,
  options: ParseMidiOptions = {}
): SongData {
  if (buffer.byteLength > MAX_MIDI_FILE_BYTES) {
    throw new Error('MIDI file exceeds the 512 KB size limit.');
  }
  const midi = new Midi(buffer);
  const splitPoint = options.splitPoint ?? 60;
  const bpm = Math.round(midi.header.tempos[0]?.bpm ?? 110);
  const ts = midi.header.timeSignatures[0]?.timeSignature ?? [4, 4];

  const nonEmptyTracks = midi.tracks
    .map((track, idx) => ({ track, idx }))
    .filter(({ track }) => track.notes.length > 0 && !track.instrument?.percussion);

  const twoTrackPiano = nonEmptyTracks.length === 2 && !options.handByTrack;
  let upperTrackIdx = -1;
  if (twoTrackPiano) {
    const avg0 =
      nonEmptyTracks[0].track.notes.reduce((s, n) => s + n.midi, 0) /
      nonEmptyTracks[0].track.notes.length;
    const avg1 =
      nonEmptyTracks[1].track.notes.reduce((s, n) => s + n.midi, 0) /
      nonEmptyTracks[1].track.notes.length;
    upperTrackIdx = avg0 >= avg1 ? nonEmptyTracks[0].idx : nonEmptyTracks[1].idx;
  }

  const notes: SongNote[] = [];
  let idCounter = 0;

  for (const { track, idx } of nonEmptyTracks) {
    const override = options.handByTrack?.[idx];
    if (override === 'ignore') continue;

    for (const n of track.notes) {
      if (notes.length >= MAX_MIDI_NOTES) break;
      if (n.midi < 21 || n.midi > 108) continue;
      let hand: 'left' | 'right';
      if (override === 'left' || override === 'right') {
        hand = override;
      } else if (twoTrackPiano) {
        hand = idx === upperTrackIdx ? 'right' : 'left';
      } else {
        hand = n.midi >= splitPoint ? 'right' : 'left';
      }

      notes.push({
        id: `midi-${idx}-${idCounter++}`,
        midi: n.midi,
        startTime: n.time,
        duration: Math.max(0.08, n.duration),
        velocity: Math.max(0.2, Math.min(1, n.velocity || 0.75)),
        hand,
      });
    }
  }

  notes.sort((a, b) => a.startTime - b.startTime || a.midi - b.midi);

  // Normalize start offset so song begins cleanly after a short 0.5s margin
  const firstStart = notes[0]?.startTime ?? 0;
  if (firstStart > 1.5) {
    const shift = firstStart - 0.5;
    for (const n of notes) {
      n.startTime = Math.max(0, n.startTime - shift);
    }
  }

  const duration = notes.reduce((max, n) => Math.max(max, n.startTime + n.duration), 0);

  return {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: options.title?.trim() || midi.name?.trim() || 'Imported MIDI Song',
    composer: options.composer?.trim() || 'Custom MIDI',
    difficulty: 'intermediate',
    bpm,
    timeSignature: [ts[0] ?? 4, ts[1] ?? 4],
    duration,
    notes,
    description: `${notes.length} notes imported from MIDI file`,
    isCustom: true,
  };
}

export interface RecordedNoteEvent {
  midi: number;
  startTime: number;
  duration: number;
  velocity: number;
}

export function exportNotesToMidiArray(
  notes: RecordedNoteEvent[],
  bpm = 100,
  title = 'PianoRain Recording'
): Uint8Array {
  const midi = new Midi();
  midi.header.setTempo(bpm);
  midi.name = title;

  const rightTrack = midi.addTrack();
  rightTrack.name = 'Right Hand';
  const leftTrack = midi.addTrack();
  leftTrack.name = 'Left Hand';

  for (const n of notes) {
    const targetTrack = n.midi >= 60 ? rightTrack : leftTrack;
    targetTrack.addNote({
      midi: n.midi,
      time: Math.max(0, n.startTime),
      duration: Math.max(0.08, n.duration),
      velocity: Math.max(0.15, Math.min(1, n.velocity)),
    });
  }

  return midi.toArray();
}

export function exportNotesToMidiBlob(
  notes: RecordedNoteEvent[],
  bpm = 100,
  title = 'PianoRain Recording'
): Blob {
  const bytes = exportNotesToMidiArray(notes, bpm, title);
  return new Blob([bytes as BlobPart], { type: 'audio/midi' });
}
