import type { SongData, SongGenre } from '../midiParser';
import type { WishlistEntry } from './scoreTypes';

const NOISE_PATTERNS: RegExp[] = [
  /\s*\(\d+\)\s*$/g, // Browser duplicate suffix e.g. "(1)", "(2)"
  /\b(piano\s+solo|solo\s+piano|easy\s+piano|intermediate\s+piano|advanced\s+piano)\b/gi,
  /\b(sheet\s+music|piano\s+tutorial|piano\s+arrangement|piano\s+cover|piano\s+version|full\s+score|official\s+score)\b/gi,
  /\b(musescore|synthesia|transcription|transcribed\s+by\s+[^-–—()[\]]+|arr\.?\s*(?:by)?\s+[^-–—()[\]]+)\b/gi,
  /[\s\-_]+\b(mcs\d+|ms\d+|\d{6,10})\b\s*$/gi, // Trailing MuseScore numeric score IDs
];

const GENRE_KEYWORDS: Record<string, SongGenre> = {
  pop: 'pop',
  rock: 'classic-rock',
  'classic-rock': 'classic-rock',
  classic: 'classic-rock',
  cinematic: 'cinematic',
  film: 'cinematic',
  soundtrack: 'cinematic',
  ost: 'cinematic',
  anime: 'cinematic',
  game: 'video-game',
  vgm: 'video-game',
  'video-game': 'video-game',
  classical: 'classical',
  traditional: 'traditional',
};

const STOP_WORDS = new Set(['the', 'of', 'in', 'no', 'op', 'and', 'from', 'theme', 'main', 'full']);

function collapseWhitespace(text: string): string {
  return text
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—:|·•]+|[\s\-–—:|·•]+$/g, '')
    .trim();
}

function stripEmptyBrackets(text: string): string {
  return text
    .replace(/\(\s*[-–—,:;.]*\s*\)/g, '')
    .replace(/\[\s*[-–—,:;.]*\s*\]/g, '');
}

export function stripFileExtension(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? fileName;
  return base.replace(/\.(mxl|musicxml|xml|mscz|mscx|midi|mid)$/i, '');
}

export function cleanRawMusicString(raw: string): string {
  let out = raw.replace(/_/g, ' ');
  for (const pat of NOISE_PATTERNS) {
    out = out.replace(pat, ' ');
  }
  out = stripEmptyBrackets(out);
  return collapseWhitespace(out);
}

/**
 * Cleans built-in PianoRain catalog titles & composers into crisp MuseScore search metadata:
 * e.g. `"Piano Man (Waltz Accompaniment)"` -> `"Piano Man"`,
 *      `"Billy Joel (Arr. PianoRain)"` -> `"Billy Joel"`.
 */
export function cleanLibrarySongForWishlist(song: Pick<SongData, 'id' | 'title' | 'composer' | 'genre'>): WishlistEntry {
  const cleanComposer = collapseWhitespace(
    song.composer
      .replace(/\(Arr\.[^)]*\)/gi, '')
      .replace(/\s*\/\s*Traditional/gi, '')
      .replace(/^Traditional\s*\/\s*/gi, '')
  );

  // Strip descriptive arrangement subtitles like "(Full Gospel Piano Ballad)" while keeping
  // famous work identifiers like "(Amélie)", "(Howl's Moving Castle)", "(La La Land)"
  const cleanTitle = collapseWhitespace(
    song.title.replace(/\(([^)]+)\)/g, (full, inner: string) => {
      if (
        /\b(full|complete|waltz|ballad|arrangement|solo|theme|variation|verses?|bars?|groove|anthem|build|classic|ragtime|crescendo|mvt|op\.|bwv|calm)\b/i.test(
          inner
        )
      ) {
        return '';
      }
      return full;
    })
  );

  // Build optimal MuseScore search query
  const searchTitle = cleanTitle.replace(/[—–]/g, ' ').replace(/\s+/g, ' ').trim();
  const searchArtist = cleanComposer === 'Traditional' ? '' : cleanComposer;
  const searchQuery = collapseWhitespace(`${searchArtist} ${searchTitle}`);
  const genre: SongGenre = song.genre ?? 'pop';
  const rawLine = `${cleanComposer} - ${cleanTitle} [${genre}] @${song.id}`;

  return {
    rawLine,
    artist: cleanComposer,
    title: cleanTitle,
    genre,
    targetId: song.id,
    searchQuery,
  };
}

/**
 * Generates a formatted `scores/wishlist.txt` covering all songs in `songs` grouped by genre.
 */
export function buildLibraryWishlistText(
  songs: ReadonlyArray<Pick<SongData, 'id' | 'title' | 'composer' | 'genre'>>
): string {
  const groups: Array<{ genre: SongGenre; heading: string }> = [
    { genre: 'pop', heading: 'Modern Pop' },
    { genre: 'classic-rock', heading: 'Classic Rock & Piano Anthems' },
    { genre: 'cinematic', heading: 'Cinematic & Neoclassical' },
    { genre: 'video-game', heading: 'Video Game Soundtracks' },
    { genre: 'classical', heading: 'Classical & Traditional Repertoire' },
    { genre: 'traditional', heading: 'Traditional' },
  ];

  const lines: string[] = [
    '# PianoRain — Complete Built-In Song Library Batch Wishlist',
    '# Format: Artist - Song Title [genre] @target-song-id',
    '#',
    '# Run `npm run musescore:library` to open the Batch Staging Desk pre-loaded with',
    '# every song in PianoRain. Any MuseScore file (.mxl, .mscz, .mid) you download',
    '# auto-matches its @target-song-id and upgrades that built-in song in-place!',
    '',
  ];

  const emitted = new Set<string>();
  for (const g of groups) {
    const matching = songs.filter((s) => (s.genre ?? 'classical') === g.genre);
    if (matching.length === 0) continue;
    lines.push(`# ── ${g.heading} (${matching.length}) ──────────────────────────────────────────`);
    for (const s of matching) {
      const entry = cleanLibrarySongForWishlist(s);
      lines.push(entry.rawLine);
      emitted.add(s.id);
    }
    lines.push('');
  }

  const remaining = songs.filter((s) => !emitted.has(s.id));
  if (remaining.length > 0) {
    lines.push('# ── Other Songs ──────────────────────────────────────────────────────────');
    for (const s of remaining) {
      lines.push(cleanLibrarySongForWishlist(s).rawLine);
    }
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Parses lines from `scores/wishlist.txt` (or pasted multi-line wishlist text).
 * Supports formats:
 * - `Artist - Song Title [pop] @pop-clocks`
 * - `Artist - Song Title [pop]`
 * - `Artist - Song Title`
 * - `Song Title`
 * Ignores empty lines and `#` comment lines.
 */
export function parseWishlistText(text: string): WishlistEntry[] {
  const entries: WishlistEntry[] = [];
  const lines = text.split(/\r?\n/);

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    let working = trimmed;
    let targetId: string | undefined;
    let genre: SongGenre | undefined;

    // Extract optional trailing `@target-id`
    const idTagMatch = working.match(/\s+@([a-zA-Z0-9_-]{1,64})\s*$/);
    if (idTagMatch) {
      targetId = idTagMatch[1];
      working = working.slice(0, idTagMatch.index).trim();
    }

    // Extract optional `[genre]` tag
    const genreTagMatch = working.match(/\[([a-zA-Z0-9_-]+)\]\s*$/);
    if (genreTagMatch) {
      const key = genreTagMatch[1].toLowerCase();
      if (GENRE_KEYWORDS[key]) {
        genre = GENRE_KEYWORDS[key];
      }
      working = working.slice(0, genreTagMatch.index).trim();
    }

    const splitParts = working.split(/\s+[-–—]\s+/);
    let artist = '';
    let title = working;
    if (splitParts.length >= 2) {
      artist = collapseWhitespace(splitParts[0]);
      title = collapseWhitespace(splitParts.slice(1).join(' - '));
    } else {
      title = collapseWhitespace(working);
    }

    if (!title) continue;
    const cleanSearchTitle = title.replace(/[—–]/g, ' ').replace(/\s+/g, ' ').trim();
    const searchArtist = artist.toLowerCase() === 'traditional' ? '' : artist;
    const searchQuery = collapseWhitespace(`${searchArtist} ${cleanSearchTitle}`);

    entries.push({
      rawLine: trimmed,
      artist,
      title,
      ...(genre ? { genre } : {}),
      ...(targetId ? { targetId } : {}),
      searchQuery,
    });
  }

  return entries;
}

function stripDiacritics(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function tokenizeNormalized(text: string): string[] {
  return stripDiacritics(text)
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((t) => t.length > 1 || /^\d$/.test(t))
    // Normalize colloquial "-in'" vs "-ing" endings (e.g. "Believin'" <-> "Believing")
    .map((t) => (t.length >= 6 && t.endsWith('ing') ? t.slice(0, -1) : t));
}

/**
 * Fuzzy-matches a downloaded score's raw title/composer/filename against wishlist entries
 * (accent-insensitive and franchise-subtitle aware) so batch downloads inherit exact
 * `@target-song-id`, Artist, Title, and Genre automatically.
 */
export function matchWishlistEntry(
  candidates: { fileName: string; xmlTitle: string; xmlComposer: string },
  wishlist: WishlistEntry[]
): WishlistEntry | undefined {
  if (wishlist.length === 0) return undefined;

  const fileBase = stripFileExtension(candidates.fileName);
  // Direct filename-equals-targetId match (e.g. user saved file as `classic-piano-man.mxl`)
  const normalizedFileSlug = stripDiacritics(fileBase)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '');
  const exactIdHit = wishlist.find(
    (w) => w.targetId && w.targetId.toLowerCase() === normalizedFileSlug
  );
  if (exactIdHit) return exactIdHit;

  const combinedText = `${fileBase} ${candidates.xmlTitle} ${candidates.xmlComposer}`;
  const haystackTokens = new Set(tokenizeNormalized(combinedText));
  if (haystackTokens.size === 0) return undefined;

  let bestEntry: WishlistEntry | undefined;
  let bestScore = 0;

  for (const item of wishlist) {
    // Allow matching either the full title ("Interstellar — Cornfield Chase") OR primary half ("Cornfield Chase" / "Sweden")
    const titleSegments = item.title
      .split(/\s+[—–-]\s+|\s*[()]\s*/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 3);
    const candidateTokenSets = [
      tokenizeNormalized(item.title),
      ...titleSegments.map((seg) => tokenizeNormalized(seg)),
    ].filter((arr) => arr.length > 0);

    if (candidateTokenSets.length === 0) continue;

    let bestTitleRecall = 0;
    let matchedTokenLen = 0;
    for (const toks of candidateTokenSets) {
      const coreToks = toks.filter((t) => !STOP_WORDS.has(t));
      const evalToks = coreToks.length > 0 ? coreToks : toks;
      const hits = evalToks.filter((t) => haystackTokens.has(t)).length;
      const recall = hits / evalToks.length;
      if (recall > bestTitleRecall || (recall === bestTitleRecall && evalToks.length > matchedTokenLen)) {
        bestTitleRecall = recall;
        matchedTokenLen = evalToks.length;
      }
    }

    if (bestTitleRecall < 0.75) continue;

    const artistTokens = tokenizeNormalized(item.artist).filter((t) => !STOP_WORDS.has(t));
    const matchedArtist =
      artistTokens.length > 0
        ? artistTokens.filter((t) => haystackTokens.has(t)).length / artistTokens.length
        : 0;

    // Single-word titles (e.g. "Time", "vampire", "Experience") require artist match unless 100% title + composer match
    if (matchedTokenLen === 1 && artistTokens.length > 0 && matchedArtist === 0) {
      // Allow if XML title itself is that exact single word
      const xmlTitleToks = tokenizeNormalized(candidates.xmlTitle);
      const exactSingleXmlTitle =
        xmlTitleToks.length === 1 && candidateTokenSets[0].includes(xmlTitleToks[0]);
      if (!exactSingleXmlTitle) continue;
    }

    const score =
      bestTitleRecall * 0.7 +
      matchedArtist * 0.24 +
      Math.min(0.06, matchedTokenLen * 0.015);
    if (score > bestScore) {
      bestScore = score;
      bestEntry = item;
    }
  }

  return bestScore >= 0.7 ? bestEntry : undefined;
}

export interface CleanedScoreMetadata {
  id: string;
  title: string;
  composer: string;
  genre: SongGenre;
  matchedWishlist?: WishlistEntry;
}

export function slugifySongId(title: string, genre: SongGenre, existingIds: Set<string>): string {
  const prefix =
    genre === 'classic-rock'
      ? 'classic'
      : genre === 'video-game'
        ? 'vgm'
        : genre === 'cinematic'
          ? 'cinematic'
          : genre === 'classical'
            ? 'classical'
            : 'pop';

  const baseSlug = stripDiacritics(title)
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 46);

  const core = baseSlug || 'imported-score';
  const candidate = core.startsWith(`${prefix}-`) ? core : `${prefix}-${core}`;
  if (!existingIds.has(candidate)) {
    return candidate;
  }

  let suffix = 2;
  while (existingIds.has(`${candidate}-${suffix}`)) {
    suffix++;
  }
  return `${candidate}-${suffix}`;
}

export function cleanScoreMetadata(params: {
  fileName: string;
  rawTitle: string;
  rawComposer: string;
  defaultGenre?: SongGenre;
  wishlist?: WishlistEntry[];
  existingIds?: Set<string>;
  /** IDs already claimed by OTHER staged files in the active batch (prevents two batch files colliding on the same @targetId) */
  stagedBatchIds?: Set<string>;
}): CleanedScoreMetadata {
  const existingIds = params.existingIds ?? new Set<string>();
  const stagedBatchIds = params.stagedBatchIds ?? new Set<string>();
  const wishlist = params.wishlist ?? [];
  const matched = matchWishlistEntry(
    {
      fileName: params.fileName,
      xmlTitle: params.rawTitle,
      xmlComposer: params.rawComposer,
    },
    wishlist
  );

  const genre: SongGenre = matched?.genre ?? params.defaultGenre ?? 'pop';

  if (matched) {
    const title = matched.title;
    const composer =
      matched.artist ||
      cleanRawMusicString(params.rawComposer) ||
      'MuseScore Arrangement';

    let targetSongId: string;
    if (matched.targetId && !stagedBatchIds.has(matched.targetId)) {
      // Preserve exact @target-song-id so this score upgrades the existing built-in song in-place!
      targetSongId = matched.targetId;
    } else {
      const combinedReserved = new Set([...existingIds, ...stagedBatchIds]);
      targetSongId = matched.targetId
        ? slugifySongId(matched.targetId, genre, combinedReserved)
        : slugifySongId(title, genre, combinedReserved);
    }

    return {
      id: targetSongId,
      title,
      composer,
      genre,
      matchedWishlist: matched,
    };
  }

  const cleanedXmlTitle = cleanRawMusicString(params.rawTitle);
  const cleanedFileBase = cleanRawMusicString(stripFileExtension(params.fileName));
  let cleanedComposer = cleanRawMusicString(params.rawComposer);

  const isGenericXmlTitle =
    !cleanedXmlTitle ||
    /^(untitled|score|piano|track\s*\d*|movement\s*\d*|musicxml)$/i.test(cleanedXmlTitle);

  let workingTitle = isGenericXmlTitle ? cleanedFileBase : cleanedXmlTitle;

  if (!cleanedComposer) {
    const sourceForSplit = workingTitle.includes(' - ')
      ? workingTitle
      : cleanedFileBase;
    const dashParts = sourceForSplit
      .split(/\s+[-–—]\s+/)
      .map(collapseWhitespace)
      .filter(Boolean);

    if (dashParts.length === 2) {
      if (
        cleanedXmlTitle &&
        dashParts[0].toLowerCase() === cleanedXmlTitle.toLowerCase()
      ) {
        workingTitle = dashParts[0];
        cleanedComposer = dashParts[1];
      } else if (
        cleanedXmlTitle &&
        dashParts[1].toLowerCase() === cleanedXmlTitle.toLowerCase()
      ) {
        cleanedComposer = dashParts[0];
        workingTitle = dashParts[1];
      } else if (/^by\s+/i.test(dashParts[1])) {
        workingTitle = dashParts[0];
        cleanedComposer = dashParts[1].replace(/^by\s+/i, '').trim();
      } else {
        cleanedComposer = dashParts[0];
        workingTitle = dashParts[1];
      }
    }
  } else {
    const escapedArtist = cleanedComposer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    workingTitle = collapseWhitespace(
      workingTitle
        .replace(new RegExp(`^${escapedArtist}\\s*[-–—:]\\s*`, 'i'), '')
        .replace(new RegExp(`\\s*[-–—]\\s*(?:by\\s+)?${escapedArtist}$`, 'i'), '')
    );
  }

  const finalTitle = workingTitle || stripFileExtension(params.fileName) || 'Imported Piano Score';
  const finalComposer = cleanedComposer || 'Piano Arrangement';
  const combinedReserved = new Set([...existingIds, ...stagedBatchIds]);

  return {
    id: slugifySongId(finalTitle, genre, combinedReserved),
    title: finalTitle,
    composer: finalComposer,
    genre,
  };
}
