import type { SongData } from '../midiParser';
import {
  packSongForMuseScoreModule,
  type PackedMuseScoreSong,
} from '../musescoreSongs';

const BEGIN_MARKER = '// BEGIN_PACKED_MUSESCORE_SONGS';
const END_MARKER = '// END_PACKED_MUSESCORE_SONGS';

export function parsePackedSongsFromModuleSource(sourceText: string): PackedMuseScoreSong[] {
  const startIdx = sourceText.indexOf(BEGIN_MARKER);
  const endIdx = sourceText.indexOf(END_MARKER);
  if (startIdx < 0 || endIdx < 0 || endIdx <= startIdx) {
    throw new Error(
      'Could not find BEGIN_PACKED_MUSESCORE_SONGS / END_PACKED_MUSESCORE_SONGS markers in musescoreSongs.ts.'
    );
  }

  const block = sourceText.slice(startIdx + BEGIN_MARKER.length, endIdx);
  const eqIdx = block.indexOf('=');
  if (eqIdx < 0) return [];

  let jsonCandidate = block.slice(eqIdx + 1).trim();
  if (jsonCandidate.endsWith(';')) {
    jsonCandidate = jsonCandidate.slice(0, -1).trim();
  }
  if (!jsonCandidate || jsonCandidate === '[]') {
    return [];
  }

  const parsed = JSON.parse(jsonCandidate) as unknown;
  if (!Array.isArray(parsed)) {
    throw new Error('PACKED_MUSESCORE_SONGS block is not a valid JSON array.');
  }
  return parsed as PackedMuseScoreSong[];
}

export function serializePackedSongsBlock(songs: PackedMuseScoreSong[]): string {
  if (songs.length === 0) {
    return `${BEGIN_MARKER}\nexport const PACKED_MUSESCORE_SONGS: PackedMuseScoreSong[] = [];\n${END_MARKER}`;
  }

  const entryStrings = songs.map((song) => {
    const noteLines = song.notes.map((tuple) => `      ${JSON.stringify(tuple)}`).join(',\n');
    const metaFields: string[] = [
      `    "id": ${JSON.stringify(song.id)}`,
      `    "title": ${JSON.stringify(song.title)}`,
      `    "composer": ${JSON.stringify(song.composer)}`,
      `    "difficulty": ${JSON.stringify(song.difficulty)}`,
      `    "genre": ${JSON.stringify(song.genre)}`,
      `    "bpm": ${song.bpm}`,
      `    "timeSignature": [${song.timeSignature[0]}, ${song.timeSignature[1]}]`,
    ];
    if (song.description) {
      metaFields.push(`    "description": ${JSON.stringify(song.description)}`);
    }
    metaFields.push(`    "notes": [\n${noteLines}\n    ]`);
    return `  {\n${metaFields.join(',\n')}\n  }`;
  });

  return `${BEGIN_MARKER}\nexport const PACKED_MUSESCORE_SONGS: PackedMuseScoreSong[] = [\n${entryStrings.join(',\n')}\n];\n${END_MARKER}`;
}

function replaceMarkedSection(sourceText: string, replacementBlock: string): string {
  const startIdx = sourceText.indexOf(BEGIN_MARKER);
  const endIdx = sourceText.indexOf(END_MARKER);
  if (startIdx < 0 || endIdx < 0 || endIdx <= startIdx) {
    throw new Error('Missing PACKED_MUSESCORE_SONGS markers in musescoreSongs.ts.');
  }
  return (
    sourceText.slice(0, startIdx) +
    replacementBlock +
    sourceText.slice(endIdx + END_MARKER.length)
  );
}

export function upsertSongsIntoModuleSource(
  sourceText: string,
  incomingSongs: SongData[]
): { nextSource: string; added: number; updated: number; total: number } {
  const existing = parsePackedSongsFromModuleSource(sourceText);
  const byId = new Map<string, PackedMuseScoreSong>();
  const order: string[] = [];

  for (const s of existing) {
    byId.set(s.id, s);
    order.push(s.id);
  }

  let added = 0;
  let updated = 0;
  for (const song of incomingSongs) {
    const packed = packSongForMuseScoreModule(song);
    if (byId.has(packed.id)) {
      byId.set(packed.id, packed);
      updated++;
    } else {
      byId.set(packed.id, packed);
      order.push(packed.id);
      added++;
    }
  }

  const merged = order.map((id) => byId.get(id)!);
  const nextSource = replaceMarkedSection(sourceText, serializePackedSongsBlock(merged));

  return {
    nextSource,
    added,
    updated,
    total: merged.length,
  };
}

export function removeSongsFromModuleSource(
  sourceText: string,
  idsToRemove: string[]
): { nextSource: string; removed: string[]; total: number } {
  const removeSet = new Set(idsToRemove.map((s) => s.trim()).filter(Boolean));
  const existing = parsePackedSongsFromModuleSource(sourceText);
  const removed: string[] = [];
  const kept: PackedMuseScoreSong[] = [];

  for (const s of existing) {
    if (removeSet.has(s.id)) {
      removed.push(s.id);
    } else {
      kept.push(s);
    }
  }

  const nextSource = replaceMarkedSection(sourceText, serializePackedSongsBlock(kept));
  return {
    nextSource,
    removed,
    total: kept.length,
  };
}
