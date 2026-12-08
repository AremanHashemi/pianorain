import { Midi } from '@tonejs/midi';

export type SongDifficulty = 'beginner' | 'early' | 'intermediate' | 'advanced';
export type SongGenre = 'classic-rock' | 'cinematic' | 'video-game' | 'pop' | 'classical' | 'traditional' | 'custom';

export type SongSectionKind =
  | 'intro'
  | 'verse'
  | 'pre-chorus'
  | 'chorus'
  | 'bridge'
  | 'interlude'
  | 'theme'
  | 'outro';

export interface SongSection {
  id: string;
  kind: SongSectionKind;
  label: string;
  startBar: number;  // 1-indexed
  endBar: number;    // 1-indexed inclusive
  startTime: number; // seconds at 100% tempo
  endTime: number;   // seconds at 100% tempo
}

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
  sections?: SongSection[];
  description?: string;
  isCustom?: boolean;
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
