/**
 * Lightweight, zero-dependency ZIP archive reader built strictly on Web-standard
 * `Uint8Array`, `DataView`, `TextDecoder`, and `DecompressionStream('deflate-raw')`
 * so it compiles cleanly under browser/DOM TypeScript AND runs natively in Node 20+.
 *
 * Used to unpack compressed MusicXML (`.mxl`) and MuseScore 3/4 (`.mscz`) files.
 */

export interface ZipEntryInfo {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_DIR_SIGNATURE = 0x02014b50;
const LOCAL_FILE_SIGNATURE = 0x04034b50;

const utf8Decoder = new TextDecoder('utf-8');

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream is not available in this runtime.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  // Copy into a standalone ArrayBuffer slice so Stream write accepts strict BufferSource
  const chunk = new Uint8Array(compressed.byteLength);
  chunk.set(compressed);
  void writer.write(chunk);
  void writer.close();

  const ab = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(ab);
}

function findEndOfCentralDirectory(view: DataView): number {
  const minOffset = Math.max(0, view.byteLength - 65557);
  for (let offset = view.byteLength - 22; offset >= minOffset; offset--) {
    if (view.getUint32(offset, true) === EOCD_SIGNATURE) {
      return offset;
    }
  }
  throw new Error('Invalid ZIP archive: End of Central Directory signature not found.');
}

export function listZipEntries(bytes: Uint8Array): ZipEntryInfo[] {
  if (bytes.byteLength < 22) {
    throw new Error('Invalid ZIP archive: file too small.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocdOffset = findEndOfCentralDirectory(view);
  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const centralDirOffset = view.getUint32(eocdOffset + 16, true);

  const entries: ZipEntryInfo[] = [];
  let ptr = centralDirOffset;

  for (let i = 0; i < totalEntries && ptr + 46 <= view.byteLength; i++) {
    const sig = view.getUint32(ptr, true);
    if (sig !== CENTRAL_DIR_SIGNATURE) {
      throw new Error(`Corrupt ZIP Central Directory header at offset ${ptr}.`);
    }
    const compressionMethod = view.getUint16(ptr + 10, true);
    const compressedSize = view.getUint32(ptr + 20, true);
    const uncompressedSize = view.getUint32(ptr + 24, true);
    const fileNameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);

    const nameBytes = bytes.subarray(ptr + 46, ptr + 46 + fileNameLen);
    const name = utf8Decoder.decode(nameBytes);

    entries.push({
      name,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });

    ptr += 46 + fileNameLen + extraLen + commentLen;
  }

  return entries;
}

export async function extractZipEntryBytes(
  archiveBytes: Uint8Array,
  entry: ZipEntryInfo
): Promise<Uint8Array> {
  const view = new DataView(
    archiveBytes.buffer,
    archiveBytes.byteOffset,
    archiveBytes.byteLength
  );
  const ptr = entry.localHeaderOffset;
  if (ptr + 30 > view.byteLength || view.getUint32(ptr, true) !== LOCAL_FILE_SIGNATURE) {
    throw new Error(`Invalid ZIP local file header for "${entry.name}".`);
  }

  const fileNameLen = view.getUint16(ptr + 26, true);
  const extraLen = view.getUint16(ptr + 28, true);
  const dataStart = ptr + 30 + fileNameLen + extraLen;
  const dataEnd = dataStart + entry.compressedSize;

  if (dataEnd > archiveBytes.byteLength) {
    throw new Error(`Truncated ZIP entry data for "${entry.name}".`);
  }

  const rawSlice = archiveBytes.subarray(dataStart, dataEnd);
  if (entry.compressionMethod === 0) {
    return rawSlice.slice();
  }
  if (entry.compressionMethod === 8) {
    return inflateRawBytes(rawSlice);
  }
  throw new Error(
    `Unsupported ZIP compression method ${entry.compressionMethod} for "${entry.name}".`
  );
}

export async function extractZipEntryText(
  archiveBytes: Uint8Array,
  entry: ZipEntryInfo
): Promise<string> {
  const raw = await extractZipEntryBytes(archiveBytes, entry);
  // Strip UTF-8 BOM if present
  if (raw.length >= 3 && raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf) {
    return utf8Decoder.decode(raw.subarray(3));
  }
  // Support UTF-16LE / UTF-16BE MusicXML exports (e.g. Finale / Sibelius)
  if (raw.length >= 2 && raw[0] === 0xff && raw[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(raw.subarray(2));
  }
  if (raw.length >= 2 && raw[0] === 0xfe && raw[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(raw.subarray(2));
  }
  return utf8Decoder.decode(raw);
}

/**
 * Extracts the primary MusicXML string from a compressed `.mxl` ZIP container.
 * Follows the MusicXML `META-INF/container.xml` `<rootfile full-path="..."/>` standard,
 * falling back to the largest non-META-INF `.xml` / `.musicxml` file.
 */
export async function extractMxlXml(archiveBytes: Uint8Array): Promise<string> {
  const entries = listZipEntries(archiveBytes).filter((e) => !e.name.endsWith('/'));
  const containerEntry = entries.find(
    (e) => e.name.toLowerCase() === 'meta-inf/container.xml'
  );

  if (containerEntry) {
    const containerXml = await extractZipEntryText(archiveBytes, containerEntry);
    const match = containerXml.match(/full-path\s*=\s*["']([^"']+)["']/i);
    if (match?.[1]) {
      const targetPath = match[1].replace(/^\/+/, '');
      const rootEntry =
        entries.find((e) => e.name === targetPath) ??
        entries.find((e) => e.name.toLowerCase() === targetPath.toLowerCase());
      if (rootEntry && /\.(musicxml|xml)$/i.test(rootEntry.name)) {
        return extractZipEntryText(archiveBytes, rootEntry);
      }
    }
  }

  const xmlCandidates = entries
    .filter(
      (e) =>
        !e.name.toLowerCase().startsWith('meta-inf/') &&
        /\.(musicxml|xml)$/i.test(e.name)
    )
    .sort((a, b) => b.uncompressedSize - a.uncompressedSize);

  if (xmlCandidates.length === 0) {
    throw new Error('No MusicXML (.xml / .musicxml) score found inside .mxl archive.');
  }
  return extractZipEntryText(archiveBytes, xmlCandidates[0]);
}

/**
 * Extracts the primary `.mscx` XML score string from a compressed MuseScore `.mscz` archive.
 */
export async function extractMsczXml(archiveBytes: Uint8Array): Promise<string> {
  const entries = listZipEntries(archiveBytes).filter((e) => !e.name.endsWith('/'));
  const mscxCandidates = entries
    .filter((e) => /\.mscx$/i.test(e.name))
    .sort((a, b) => b.uncompressedSize - a.uncompressedSize);

  if (mscxCandidates.length === 0) {
    throw new Error('No MuseScore (.mscx) score XML found inside .mscz archive.');
  }
  return extractZipEntryText(archiveBytes, mscxCandidates[0]);
}
