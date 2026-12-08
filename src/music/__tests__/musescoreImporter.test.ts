import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Midi } from '@tonejs/midi';
import {
  buildMuseScoreSearchUrl,
  getOpenUrlCommand,
  isSafeHttpUrl,
  MuseScoreBatchManager,
} from '../../../scripts/batchManager';
import { DESK_HTML, startBatchReviewServer } from '../../../scripts/batchReviewServer';
import {
  buildLibraryWishlistText,
  cleanScoreMetadata,
  parseWishlistText,
} from '../importers/metadataCleaner';
import {
  parsePackedSongsFromModuleSource,
  removeSongsFromModuleSource,
  upsertSongsIntoModuleSource,
} from '../importers/musescoreCodegen';
import { parseScoreBytes } from '../importers/parseScoreFile';
import {
  arrangeScoreToSong,
  assignErgonomicFingerings,
  inferDefaultArrangeOptions,
  validateSongForLibrary,
} from '../importers/scoreArranger';
import { MUSESCORE_SONGS, unpackMuseScoreSong } from '../musescoreSongs';
import { BASE_BUILTIN_SONGS } from '../songLibrary';

const encoder = new TextEncoder();

async function deflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate-raw');
  const writer = cs.writable.getWriter();
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  void writer.write(copy);
  void writer.close();
  return new Uint8Array(await new Response(cs.readable).arrayBuffer());
}

/**
 * Builds a minimal valid DEFLATE ZIP archive in memory so `.mxl` and `.mscz`
 * extraction is tested end-to-end without external fixture files.
 */
async function buildTestZipArchive(
  files: Array<{ name: string; content: string; compress?: boolean }>
): Promise<Uint8Array> {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const rawBytes = encoder.encode(file.content);
    const useDeflate = file.compress !== false;
    const bodyBytes = useDeflate ? await deflateRaw(rawBytes) : rawBytes;
    const method = useDeflate ? 8 : 0;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, method, true);
    lv.setUint32(18, bodyBytes.length, true);
    lv.setUint32(22, rawBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    localHeader.set(nameBytes, 30);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, method, true);
    cv.setUint32(20, bodyBytes.length, true);
    cv.setUint32(24, rawBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, bodyBytes);
    centralParts.push(centralHeader);
    offset += localHeader.length + bodyBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let ptr = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    out.set(part, ptr);
    ptr += part.length;
  }
  return out;
}

describe('MuseScore Multi-Format Importer & Batch Pipeline', () => {
  it('unpacks compressed .mxl MusicXML with Grand Staff RH/LH, cross-bar ties, repeats, and voltas', async () => {
    const musicXml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>Clocks</work-title></work>
  <identification><creator type="composer">Coldplay</creator></identification>
  <part-list>
    <score-part id="P1"><part-name>Piano</part-name></score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <barline location="left"><repeat direction="forward"/></barline>
      <attributes>
        <divisions>4</divisions>
        <key><fifths>-3</fifths></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <staves>2</staves>
      </attributes>
      <direction><sound tempo="120"/></direction>
      <!-- RH quarter C5 + dotted half G4 tied into measure 2 -->
      <note>
        <pitch><step>C</step><octave>5</octave></pitch>
        <duration>4</duration>
        <voice>1</voice>
        <staff>1</staff>
        <notations><technical><fingering>5</fingering></technical></notations>
      </note>
      <note>
        <pitch><step>G</step><octave>4</octave></pitch>
        <duration>12</duration>
        <tie type="start"/>
        <voice>1</voice>
        <staff>1</staff>
      </note>
      <backup><duration>16</duration></backup>
      <!-- LH whole chord C3 + G3 -->
      <note>
        <pitch><step>C</step><octave>3</octave></pitch>
        <duration>16</duration>
        <voice>5</voice>
        <staff>2</staff>
      </note>
      <note>
        <chord/>
        <pitch><step>G</step><octave>3</octave></pitch>
        <duration>16</duration>
        <voice>5</voice>
        <staff>2</staff>
      </note>
    </measure>
    <measure number="2">
      <!-- Continuation of tied G4 for 1 quarter beat, then E4 for 3 beats -->
      <note>
        <pitch><step>G</step><octave>4</octave></pitch>
        <duration>4</duration>
        <tie type="stop"/>
        <voice>1</voice>
        <staff>1</staff>
      </note>
      <note>
        <pitch><step>E</step><octave>4</octave></pitch>
        <duration>12</duration>
        <voice>1</voice>
        <staff>1</staff>
      </note>
      <backup><duration>16</duration></backup>
      <note>
        <pitch><step>F</step><octave>2</octave></pitch>
        <duration>16</duration>
        <voice>5</voice>
        <staff>2</staff>
      </note>
      <barline location="right"><repeat direction="backward" times="2"/></barline>
    </measure>
  </part>
</score-partwise>`;

    const mxlBytes = await buildTestZipArchive([
      {
        name: 'META-INF/container.xml',
        content: `<?xml version="1.0"?><container><rootfiles><rootfile full-path="scores/clocks.musicxml"/></rootfiles></container>`,
      },
      { name: 'scores/clocks.musicxml', content: musicXml },
    ]);

    const parsed = await parseScoreBytes(mxlBytes, 'Clocks_Piano_Solo.mxl');
    expect(parsed.sourceFormat).toBe('mxl');
    expect(parsed.title).toBe('Clocks');
    expect(parsed.composer).toBe('Coldplay');
    expect(parsed.initialBpm).toBe(120);
    expect(parsed.parts).toHaveLength(1);
    expect(parsed.parts[0].staves).toBe(2);

    const { options } = inferDefaultArrangeOptions(parsed);
    const song = arrangeScoreToSong(parsed, options);

    // Repeat unrolled 2 passes:
    // Per pass: RH has C5 (0.5s), tied G4 (3 + 1 = 4 beats = 2.0s * 0.95 = 1.9s), E4 (1.5s); LH has C3, G3, F2 => 6 notes/pass * 2 = 12 notes!
    expect(song.notes).toHaveLength(12);
    expect(song.notes.filter((n) => n.hand === 'right')).toHaveLength(6);
    expect(song.notes.filter((n) => n.hand === 'left')).toHaveLength(6);

    // Explicit fingering=5 preserved on C5, and auto-fingering populated on all other notes
    const firstC5 = song.notes.find((n) => n.midi === 72);
    expect(firstC5?.finger).toBe(5);
    expect(song.notes.every((n) => n.finger !== undefined)).toBe(true);

    // Tied G4 (midi 67) merged into one 4-beat (~1.9s) sustained bar instead of two strikes
    const firstG4 = song.notes.find((n) => n.midi === 67)!;
    expect(firstG4.duration).toBeGreaterThan(1.8);
  });

  it('unpacks native MuseScore 4 .mscz archives with 2-staff piano parts, tuplets, ties, and tempo tags', async () => {
    const mscx = `<?xml version="1.0" encoding="UTF-8"?>
<museScore version="4.20">
  <Score>
    <Division>480</Division>
    <metaTag name="workTitle">Vienna</metaTag>
    <metaTag name="composer">Billy Joel</metaTag>
    <Part id="1">
      <Staff id="1"/>
      <Staff id="2"/>
      <trackName>Piano</trackName>
      <Instrument><longName>Grand Piano</longName></Instrument>
    </Part>
    <Staff id="1">
      <Measure>
        <voice>
          <TimeSig><sigN>4</sigN><sigD>4</sigD></TimeSig>
          <Tempo><tempo>2</tempo></Tempo>
          <Chord>
            <durationType>half</durationType>
            <Note>
              <pitch>65</pitch>
              <Fingering><text>2</text></Fingering>
              <Spanner type="Tie"><next><location><fractions>1/2</fractions></location></next></Spanner>
            </Note>
          </Chord>
          <Chord>
            <durationType>half</durationType>
            <Note>
              <pitch>65</pitch>
              <Spanner type="Tie"><prev><location><fractions>-1/2</fractions></location></prev></Spanner>
            </Note>
          </Chord>
        </voice>
      </Measure>
    </Staff>
    <Staff id="2">
      <Measure>
        <voice>
          <Chord>
            <durationType>whole</durationType>
            <Note><pitch>46</pitch></Note>
            <Note><pitch>53</pitch></Note>
          </Chord>
        </voice>
      </Measure>
    </Staff>
  </Score>
</museScore>`;

    const msczBytes = await buildTestZipArchive([{ name: 'Vienna.mscx', content: mscx }]);
    const parsed = await parseScoreBytes(msczBytes, 'Vienna.mscz');

    expect(parsed.sourceFormat).toBe('mscz');
    expect(parsed.title).toBe('Vienna');
    expect(parsed.composer).toBe('Billy Joel');
    expect(parsed.initialBpm).toBe(120); // tempo=2 quarter-notes/sec -> 120 BPM

    const { options } = inferDefaultArrangeOptions(parsed);
    const song = arrangeScoreToSong(parsed, options);

    // RH tied half+half F4 (midi 65) becomes 1 whole note (~1.9s), LH has Bb2 (46) + F3 (53)
    expect(song.notes).toHaveLength(3);
    const rhF4 = song.notes.find((n) => n.hand === 'right' && n.midi === 65)!;
    expect(rhF4.finger).toBe(2);
    expect(rhF4.duration).toBeGreaterThan(1.85);
    expect(song.notes.filter((n) => n.hand === 'left').map((n) => n.midi)).toEqual([46, 53]);
  });

  it('auto-detects 3-staff Piano+Vocal pop scores and weaves Vocal into Right Hand within <= 1 octave span', async () => {
    const pianoVocalXml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>Someone Like You</work-title></work>
  <part-list>
    <score-part id="PV"><part-name>Lead Vocal</part-name></score-part>
    <score-part id="PP"><part-name>Piano</part-name></score-part>
  </part-list>
  <part id="PV">
    <measure number="1">
      <attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
      <direction><sound tempo="68"/></direction>
      ${Array.from(
        { length: 16 },
        () => `<note><pitch><step>C</step><sharp>1</sharp><alter>1</alter><octave>5</octave></pitch><duration>1</duration><voice>1</voice><staff>1</staff></note>`
      ).join('')}
    </measure>
  </part>
  <part id="PP">
    <measure number="1">
      <attributes><divisions>4</divisions><staves>2</staves></attributes>
      <!-- Wide Piano RH chord spanning A3 (57) + E4 (64) + A4 (69); merging Vocal C#5 (73) would span 16 semitones unless A3 is trimmed! -->
      <note><pitch><step>A</step><octave>3</octave></pitch><duration>4</duration><voice>1</voice><staff>1</staff></note>
      <note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><staff>1</staff></note>
      <note><chord/><pitch><step>A</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><staff>1</staff></note>
      <backup><duration>4</duration></backup>
      <note><pitch><step>A</step><octave>2</octave></pitch><duration>4</duration><voice>5</voice><staff>2</staff></note>
    </measure>
  </part>
</score-partwise>`;

    const parsed = await parseScoreBytes(encoder.encode(pianoVocalXml), 'Adele - Someone Like You.musicxml');
    const { options } = inferDefaultArrangeOptions(parsed);

    expect(options.mergeVocalPartIds).toEqual(['PV']);
    const song = arrangeScoreToSong(parsed, options);

    // At t=0 in Right Hand, A3 (57) should be trimmed so [E4(64), A4(69), C#5(73)] spans 9 <= 12 semitones!
    const t0Rh = song.notes.filter((n) => n.hand === 'right' && n.startTime < 0.02);
    const t0Midis = t0Rh.map((n) => n.midi);
    expect(t0Midis).toContain(73); // Vocal lead melody preserved
    expect(Math.max(...t0Midis) - Math.min(...t0Midis)).toBeLessThanOrEqual(12);
  });

  it('cleans messy MuseScore filenames, matches wishlists, splits 1-track MIDIs via Viterbi, and batch-upserts codegen', async () => {
    const wishlist = parseWishlistText(`
      # Pop batch wishlist
      Coldplay - Viva La Vida [pop]
      Queen - Bohemian Rhapsody [classic-rock]
    `);
    expect(wishlist).toHaveLength(2);

    const existingIds = new Set<string>(['pop-existing']);
    const cleaned1 = cleanScoreMetadata({
      fileName: 'Viva_La_Vida_Piano_Solo_Sheet_Music (1).mxl',
      rawTitle: 'Untitled',
      rawComposer: '',
      wishlist,
      existingIds,
    });
    expect(cleaned1.title).toBe('Viva La Vida');
    expect(cleaned1.composer).toBe('Coldplay');
    expect(cleaned1.genre).toBe('pop');
    expect(cleaned1.id).toBe('pop-viva-la-vida');

    const cleaned2 = cleanScoreMetadata({
      fileName: 'Elton_John_-_Your_Song_Easy_Piano_1234567.mscz',
      rawTitle: '',
      rawComposer: '',
      existingIds,
    });
    expect(cleaned2.composer).toBe('Elton John');
    expect(cleaned2.title).toBe('Your Song');

    // Build a 1-track full-length (>30s, >=60 notes) MIDI with LH bass + RH melody to test Viterbi split & validation
    const midi = new Midi();
    midi.header.setTempo(120);
    const tr = midi.addTrack();
    tr.name = 'Solo Piano';
    for (let beat = 0; beat < 72; beat++) {
      const t = beat * 0.5; // 36 seconds total
      tr.addNote({ midi: 48 + (beat % 4) * 2, time: t, duration: 0.45, velocity: 0.65 }); // LH C3..F#3
      tr.addNote({ midi: 67 + (beat % 5) * 2, time: t, duration: 0.45, velocity: 0.82 }); // RH G4..D#5
    }

    const parsedMidi = await parseScoreBytes(midi.toArray(), 'Viva_La_Vida_Piano_Solo (1).mid');
    const { options } = inferDefaultArrangeOptions(parsedMidi, { wishlist });
    const song = arrangeScoreToSong(parsedMidi, options);
    const report = validateSongForLibrary(song);

    expect(report.valid).toBe(true);
    expect(report.stats.totalNotes).toBe(144);
    expect(report.stats.leftHandNotes).toBe(72);
    expect(report.stats.rightHandNotes).toBe(72);

    // Verify batch codegen upsert -> unpack -> remove round-trip
    const templateSource = [
      "import type { PackedMuseScoreSong } from './musescoreSongs';",
      '// BEGIN_PACKED_MUSESCORE_SONGS',
      'export const PACKED_MUSESCORE_SONGS: PackedMuseScoreSong[] = [];',
      '// END_PACKED_MUSESCORE_SONGS',
    ].join('\n');

    const upserted = upsertSongsIntoModuleSource(templateSource, [song]);
    expect(upserted.added).toBe(1);
    const unpackedList = parsePackedSongsFromModuleSource(upserted.nextSource).map(
      unpackMuseScoreSong
    );
    expect(unpackedList).toHaveLength(1);
    expect(unpackedList[0].id).toBe('pop-viva-la-vida');
    expect(unpackedList[0].notes).toHaveLength(144);

    const afterRemove = removeSongsFromModuleSource(upserted.nextSource, ['pop-viva-la-vida']);
    expect(afterRemove.removed).toEqual(['pop-viva-la-vida']);
    expect(afterRemove.total).toBe(0);
  });

  it('generates the complete 50-song library wishlist with @target-id tags and matches accent/subtitle downloads in-place', () => {
    const wishlistText = buildLibraryWishlistText(BASE_BUILTIN_SONGS);
    const entries = parseWishlistText(wishlistText);
    expect(entries.length).toBe(BASE_BUILTIN_SONGS.length);
    expect(entries.every((e) => Boolean(e.targetId))).toBe(true);

    const existingIds = new Set(BASE_BUILTIN_SONGS.map((s) => s.id));

    // 1. Billy Joel - Piano Man upgrades `classic-piano-man` in-place (no `-2` suffix!)
    const pianoMan = cleanScoreMetadata({
      fileName: 'Billy_Joel_-_Piano_Man_Piano_Solo.mxl',
      rawTitle: 'Piano Man',
      rawComposer: 'Billy Joel',
      wishlist: entries,
      existingIds,
    });
    expect(pianoMan.id).toBe('classic-piano-man');
    expect(pianoMan.genre).toBe('classic-rock');

    // 2. Accent-stripped filename "Fur_Elise.mscz" matches `Für Elise` -> `@fur-elise`
    const furElise = cleanScoreMetadata({
      fileName: 'Fur_Elise_Piano_Solo (1).mscz',
      rawTitle: 'Fur Elise',
      rawComposer: 'Beethoven',
      wishlist: entries,
      existingIds,
    });
    expect(furElise.id).toBe('fur-elise');

    // 3. Subtitle match "Cornfield_Chase.mxl" matches `Interstellar — Cornfield Chase` -> `@cinematic-interstellar`
    const interstellar = cleanScoreMetadata({
      fileName: 'Cornfield_Chase_Hans_Zimmer.mxl',
      rawTitle: 'Cornfield Chase',
      rawComposer: 'Hans Zimmer',
      wishlist: entries,
      existingIds,
    });
    expect(interstellar.id).toBe('cinematic-interstellar');

    // 4. Colloquial "-ing" vs "-in'" match: "Don't Stop Believing" -> `@classic-dont-stop-believin`
    const dontStop = cleanScoreMetadata({
      fileName: 'dont-stop-believing-piano.mxl',
      rawTitle: "Don't Stop Believing",
      rawComposer: 'King Lucentio',
      wishlist: entries,
      existingIds,
    });
    expect(dontStop.id).toBe('classic-dont-stop-believin');
    expect(dontStop.composer).toBe('Journey');
    expect(dontStop.genre).toBe('classic-rock');

    // 5. Second file in the SAME staged batch matching `classic-piano-man` gets `-2` to prevent intra-batch collision
    const duplicateInBatch = cleanScoreMetadata({
      fileName: 'Piano_Man_Alternate_Version.mxl',
      rawTitle: 'Piano Man',
      rawComposer: 'Billy Joel',
      wishlist: entries,
      existingIds,
      stagedBatchIds: new Set(['classic-piano-man']),
    });
    expect(duplicateInBatch.id).toBe('classic-piano-man-2');
  });
});

describe('Batch Review Desk & Multi-Tab Launcher', () => {
  it('renders DESK_HTML with valid JS syntax and zero inline onclick/onchange handlers', () => {
    expect(DESK_HTML).not.toMatch(/\bonclick\s*=/i);
    expect(DESK_HTML).not.toMatch(/\bonchange\s*=/i);

    const match = DESK_HTML.match(/<script>([\s\S]*?)<\/script>/);
    expect(match).not.toBeNull();
    const scriptBody = match![1];

    // Compiles without SyntaxError (previously failed when \' collapsed inside template literal)
    expect(() => new Function(scriptBody)).not.toThrow();
  });

  it('uses rundll32 url.dll,FileProtocolHandler on Win32/WSL so & query params stay intact', () => {
    const searchUrl = buildMuseScoreSearchUrl('Coldplay Clocks', 'solo-piano');
    expect(searchUrl).toContain('&instrumentation=114&sort=view_count');

    const winCmd = getOpenUrlCommand(searchUrl, 'win32', false);
    expect(winCmd.command).toBe('rundll32.exe');
    expect(winCmd.args).toEqual(['url.dll,FileProtocolHandler', searchUrl]);

    const wslCmd = getOpenUrlCommand(searchUrl, 'linux', true);
    expect(wslCmd.command.endsWith('rundll32.exe')).toBe(true);
    expect(wslCmd.args).toEqual(['url.dll,FileProtocolHandler', searchUrl]);

    const macCmd = getOpenUrlCommand(searchUrl, 'darwin', false);
    expect(macCmd).toEqual({ command: 'open', args: [searchUrl] });

    const linuxCmd = getOpenUrlCommand(searchUrl, 'linux', false);
    expect(linuxCmd).toEqual({ command: 'xdg-open', args: [searchUrl] });

    expect(isSafeHttpUrl(searchUrl)).toBe(true);
    expect(isSafeHttpUrl('http://127.0.0.1:4455')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('file:///etc/passwd')).toBe(false);
  });

  it('opens next 5 MuseScore URLs via POST /api/open-urls and binds delegated UI handlers cleanly', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pianorain-batch-test-'));
    fs.mkdirSync(path.join(tmpRoot, 'src', 'music'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpRoot, 'src', 'music', 'musescoreSongs.ts'),
      '// BEGIN_PACKED_MUSESCORE_SONGS\nexport const PACKED_MUSESCORE_SONGS = [];\n// END_PACKED_MUSESCORE_SONGS\n',
      'utf8'
    );

    const launchedBatches: string[][] = [];
    const manager = new MuseScoreBatchManager(tmpRoot, 'pop');
    manager.writeWishlistText(
      [
        'Coldplay - Clocks [pop]',
        'Adele - Someone Like You [pop]',
        'Billy Joel - Vienna [pop]',
        'Queen - Bohemian Rhapsody [classic-rock]',
        'Hans Zimmer - Time [cinematic]',
        'Beethoven - Fur Elise [classical]',
      ].join('\n')
    );

    const server = await startBatchReviewServer(manager, {
      port: 4480,
      autoOpenBrowser: false,
      openUrls: async (urls) => {
        launchedBatches.push(urls);
        return { opened: urls.length, urls };
      },
    });

    try {
      // 1. Verify GET / returns DESK_HTML and POST /api/open-urls preserves all 5 URLs with & params
      const pageRes = await fetch(server.url);
      expect(pageRes.status).toBe(200);
      const html = await pageRes.text();
      expect(html).toBe(DESK_HTML);

      const stateRes = await fetch(`${server.url}/api/state`);
      const initialState = (await stateRes.json()) as {
        wishlist: Array<{ soloUrl: string; rawLine: string }>;
      };
      expect(initialState.wishlist).toHaveLength(6);

      const fiveUrls = initialState.wishlist.slice(0, 5).map((w) => w.soloUrl);
      const openRes = await fetch(`${server.url}/api/open-urls`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urls: [...fiveUrls, 'javascript:alert(1)'] }),
      });
      expect(openRes.status).toBe(200);
      const openPayload = (await openRes.json()) as { opened: number; urls: string[] };
      expect(openPayload.opened).toBe(5);
      expect(openPayload.urls).toEqual(fiveUrls);
      expect(launchedBatches).toEqual([fiveUrls]);
      expect(launchedBatches[0].every((u) => u.includes('&instrumentation=114&sort=view_count'))).toBe(
        true
      );

      // Rejects invalid-only URL lists with 400
      const badRes = await fetch(`${server.url}/api/open-urls`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urls: ['file:///C:/Windows/System32/calc.exe'] }),
      });
      expect(badRes.status).toBe(400);

      // Verify POST /api/upload saves a score file into scores/inbox and stages it without Explorer/UNC access
      const uploadMidi = new Midi();
      uploadMidi.header.setTempo(120);
      const track = uploadMidi.addTrack();
      track.name = 'Piano';
      for (let i = 0; i < 40; i++) {
        track.addNote({ midi: 48, time: i * 0.5, duration: 0.4, velocity: 0.7 });
        track.addNote({ midi: 67, time: i * 0.5, duration: 0.4, velocity: 0.8 });
      }
      const uploadRes = await fetch(`${server.url}/api/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          files: [
            {
              fileName: 'Coldplay_-_Clocks.mid',
              base64: Buffer.from(uploadMidi.toArray()).toString('base64'),
            },
          ],
        }),
      });
      expect(uploadRes.status).toBe(200);
      const uploadPayload = (await uploadRes.json()) as {
        stagedCount: number;
        failed: unknown[];
        state: { items: Array<{ fileName: string }> };
      };
      expect(uploadPayload.stagedCount).toBe(1);
      expect(uploadPayload.failed).toEqual([]);
      expect(uploadPayload.state.items).toHaveLength(1);
      expect(uploadPayload.state.items[0].fileName).toBe('Coldplay_-_Clocks.mid');

      // Re-staging an identical copy from a different path deduplicates by SHA-256 content hash
      const dupPath = path.join(tmpRoot, 'copy_of_clocks.mid');
      fs.writeFileSync(dupPath, Buffer.from(uploadMidi.toArray()));
      expect(manager.getDownloadStatus(dupPath)).toBe('staged');
      await manager.stageFile(dupPath);
      expect(manager.getItems()).toHaveLength(1);

      // 2. Execute the desk script in JSDOM and verify delegated handlers + Open Next 5 button
      const bodyMatch = DESK_HTML.match(/<body>([\s\S]*?)<script>/);
      const scriptMatch = DESK_HTML.match(/<script>([\s\S]*?)<\/script>/);
      document.body.innerHTML = bodyMatch![1];

      const fetchCalls: Array<{ path: string; body?: Record<string, unknown> }> = [];
      const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
      const originalFetch = globalThis.fetch;
      const originalEventSource = globalThis.EventSource;

      // Stub EventSource + fetch for JSDOM execution
      class FakeEventSource {
        onmessage: ((ev: { data: string }) => void) | null = null;
        close() {}
      }
      globalThis.EventSource = FakeEventSource as unknown as typeof EventSource;
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const reqPath = String(input);
        const parsedBody = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
        fetchCalls.push({ path: reqPath, body: parsedBody });
        if (reqPath === '/api/state') {
          return { ok: true, status: 200, json: async () => initialState } as Response;
        }
        if (reqPath === '/api/open-urls') {
          const urls = (parsedBody?.urls as string[]) ?? [];
          return { ok: true, status: 200, json: async () => ({ opened: urls.length, urls }) } as Response;
        }
        return { ok: true, status: 200, json: async () => initialState } as Response;
      }) as typeof fetch;

      try {
        // Run the embedded page script
        new Function(scriptMatch![1])();
        // Wait a microtask tick for init() -> api('/api/state') -> renderAll()
        await new Promise((r) => setTimeout(r, 20));

        // Click "Open Next 5 on MuseScore ↗"
        const openBtn = document.getElementById('openNextBatchBtn') as HTMLButtonElement;
        expect(openBtn).not.toBeNull();
        openBtn.click();
        await new Promise((r) => setTimeout(r, 20));

        expect(openSpy).not.toHaveBeenCalled();
        const openCall = fetchCalls.find((c) => c.path === '/api/open-urls');
        expect(openCall).toBeDefined();
        expect(openCall?.body?.urls).toEqual(fiveUrls);

        // Verify delegated genre filter click updates active filter button
        const rockFilterBtn = document.querySelector(
          '#genreFilters button[data-genre="classic-rock"]'
        ) as HTMLButtonElement;
        expect(rockFilterBtn).not.toBeNull();
        rockFilterBtn.click();
        const activeBtn = document.querySelector('#genreFilters button.fbtn.active');
        expect(activeBtn?.getAttribute('data-genre')).toBe('classic-rock');
      } finally {
        globalThis.fetch = originalFetch;
        globalThis.EventSource = originalEventSource;
        openSpy.mockRestore();
      }
    } finally {
      await server.close();
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('assigns non-colliding anatomical fingers to sustained overlapping arpeggios and all imported MuseScore songs', () => {
    // Exact Runaway right-hand sustained arpeggio pattern (G#4 -> E5 -> B4 -> A4 held simultaneously)
    const runawayRh: Array<{
      midi: number;
      startSec: number;
      durationSec: number;
      velocity: number;
      hand: 'right';
      finger?: 1 | 2 | 3 | 4 | 5;
    }> = [
      { midi: 68, startSec: 49.3125, durationSec: 1.11, velocity: 0.86, hand: 'right' },
      { midi: 76, startSec: 49.5, durationSec: 1.485, velocity: 0.86, hand: 'right' },
      { midi: 71, startSec: 49.6875, durationSec: 1.485, velocity: 0.86, hand: 'right' },
      { midi: 69, startSec: 50.0625, durationSec: 1.485, velocity: 0.86, hand: 'right' },
    ];
    assignErgonomicFingerings(runawayRh, 'right');

    // Should form a clean ascending 1-2-3-5 hand shape (G#4=1, A4=2, B4=3, E5=5) with zero reuse
    expect(runawayRh.map((n) => n.finger)).toEqual([1, 5, 3, 2]);
    expect(new Set(runawayRh.map((n) => n.finger)).size).toBe(4);

    // Close adjacent 3-note sustained frame (D4 -> E4 -> F4, span = 3 semitones) must use 1-2-3, not 1-3-5
    const closeClusterRh: Array<{
      midi: number;
      startSec: number;
      durationSec: number;
      velocity: number;
      hand: 'right';
      finger?: 1 | 2 | 3 | 4 | 5;
    }> = [
      { midi: 62, startSec: 0.0, durationSec: 1.5, velocity: 0.8, hand: 'right' },
      { midi: 64, startSec: 0.3, durationSec: 1.2, velocity: 0.8, hand: 'right' },
      { midi: 65, startSec: 0.6, durationSec: 0.9, velocity: 0.8, hand: 'right' },
    ];
    assignErgonomicFingerings(closeClusterRh, 'right');
    expect(closeClusterRh.map((n) => n.finger)).toEqual([1, 2, 3]);

    // Mirror check for left hand close cluster (D3 -> E3 -> F3 -> 3-2-1)
    const closeClusterLh: Array<{
      midi: number;
      startSec: number;
      durationSec: number;
      velocity: number;
      hand: 'left';
      finger?: 1 | 2 | 3 | 4 | 5;
    }> = [
      { midi: 50, startSec: 0.0, durationSec: 1.5, velocity: 0.7, hand: 'left' },
      { midi: 52, startSec: 0.3, durationSec: 1.2, velocity: 0.7, hand: 'left' },
      { midi: 53, startSec: 0.6, durationSec: 0.9, velocity: 0.7, hand: 'left' },
    ];
    assignErgonomicFingerings(closeClusterLh, 'left');
    expect(closeClusterLh.map((n) => n.finger)).toEqual([3, 2, 1]);

    // Verify zero physically playable (<= 5 active reachable notes) overlapping same-finger collisions across MUSESCORE_SONGS
    for (const song of MUSESCORE_SONGS) {
      for (const hand of ['left', 'right'] as const) {
        const hn = song.notes
          .filter((n) => n.hand === hand && n.finger !== undefined)
          .sort((a, b) => a.startTime - b.startTime || a.midi - b.midi);
        const effEnd = hn.map((n, i) => {
          let end = n.startTime + n.duration;
          for (let j = i + 1; j < hn.length; j++) {
            if (hn[j].startTime >= end - 0.045) break;
            if (Math.abs(hn[j].midi - n.midi) > 12) {
              end = Math.min(end, hn[j].startTime);
              break;
            }
          }
          return end;
        });

        for (let i = 0; i < hn.length; i++) {
          const a = hn[i];
          for (let j = i + 1; j < hn.length; j++) {
            const b = hn[j];
            if (b.startTime >= effEnd[i] - 0.045) break;
            if (a.midi !== b.midi && Math.abs(a.midi - b.midi) <= 12 && a.finger === b.finger) {
              const activePitches = new Set<number>();
              for (let k = 0; k <= j; k++) {
                if (effEnd[k] > b.startTime + 0.045 && Math.abs(hn[k].midi - b.midi) <= 12) {
                  activePitches.add(hn[k].midi);
                }
              }
              expect(
                activePitches.size,
                `${song.id} (${hand}) finger ${a.finger} clash between midi ${a.midi}@${a.startTime} and ${b.midi}@${b.startTime}`
              ).toBeGreaterThan(5);
            }
          }
        }
      }
    }
  });
});
