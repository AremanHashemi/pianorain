import { parseMidiBytes } from './midiFileParser';
import { parseMscxString } from './msczParser';
import { parseMusicXmlString } from './musicXmlParser';
import type { ParsedScore, ScoreSourceFormat } from './scoreTypes';
import { extractMsczXml, extractMxlXml, listZipEntries } from './zipReader';

const utf8Decoder = new TextDecoder('utf-8');

function decodeXmlBytes(bytes: Uint8Array): string {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return utf8Decoder.decode(bytes.subarray(3));
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  }
  return utf8Decoder.decode(bytes);
}

export function detectScoreFormat(bytes: Uint8Array, fileName: string): ScoreSourceFormat {
  const lower = fileName.toLowerCase();

  // Check binary magic headers first (handles misnamed downloads gracefully)
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x4d && // 'M'
    bytes[1] === 0x54 && // 'T'
    bytes[2] === 0x68 && // 'h'
    bytes[3] === 0x64    // 'd'
  ) {
    return 'midi';
  }

  if (
    bytes.length >= 4 &&
    bytes[0] === 0x50 && // 'P'
    bytes[1] === 0x4b && // 'K'
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  ) {
    if (lower.endsWith('.mscz')) return 'mscz';
    if (lower.endsWith('.mxl')) return 'mxl';
    // Inspect ZIP entries when extension is ambiguous
    const entries = listZipEntries(bytes);
    if (entries.some((e) => /\.mscx$/i.test(e.name))) return 'mscz';
    return 'mxl';
  }

  if (lower.endsWith('.mid') || lower.endsWith('.midi')) return 'midi';
  if (lower.endsWith('.mscx')) return 'mscx';

  const textHead = decodeXmlBytes(bytes.subarray(0, Math.min(bytes.length, 512)));
  if (/<museScore\b/i.test(textHead)) return 'mscx';
  return 'musicxml';
}

export async function parseScoreBytes(
  bytes: Uint8Array,
  fileName: string,
  options?: { expandRepeats?: boolean }
): Promise<ParsedScore> {
  const format = detectScoreFormat(bytes, fileName);
  const expandRepeats = options?.expandRepeats ?? true;

  switch (format) {
    case 'midi':
      return parseMidiBytes(bytes, fileName);
    case 'mxl': {
      const xml = await extractMxlXml(bytes);
      return parseMusicXmlString(xml, fileName, { expandRepeats, sourceFormat: 'mxl' });
    }
    case 'mscz': {
      const mscx = await extractMsczXml(bytes);
      return parseMscxString(mscx, fileName, { expandRepeats, sourceFormat: 'mscz' });
    }
    case 'mscx': {
      const mscx = decodeXmlBytes(bytes);
      return parseMscxString(mscx, fileName, { expandRepeats, sourceFormat: 'mscx' });
    }
    case 'musicxml':
    default: {
      const xml = decodeXmlBytes(bytes);
      return parseMusicXmlString(xml, fileName, { expandRepeats, sourceFormat: 'musicxml' });
    }
  }
}
