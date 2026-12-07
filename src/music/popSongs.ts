import type { SongData } from './midiParser';
import { POP_PIANO_SONGS_PART_1 } from './popSongsPart1';
import { POP_PIANO_SONGS_PART_2 } from './popSongsPart2';

export const POP_PIANO_SONGS: SongData[] = [
  ...POP_PIANO_SONGS_PART_1,
  ...POP_PIANO_SONGS_PART_2,
];
