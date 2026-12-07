import type { SongData } from './midiParser';
import type { SpotifyTrackItem } from '../services/spotifyApi';

export interface PianoRecommendation {
  song: SongData;
  score: number;
  matchType: 'exact-track' | 'same-artist' | 'vibe-match';
  reason: string;
}

export interface AnalyzedSpotifyTrack {
  track: SpotifyTrackItem;
  pianoScore: number; // 0..100 how piano-friendly this track/artist is
  matchedSong?: SongData;
  suggestedStyle: string;
}

// Maps artists & keywords to PianoRain catalog song IDs & affinity tags
const ARTIST_AFFINITY_MAP: Array<{
  keywords: string[];
  songIds: string[];
  vibeLabel: string;
  pianoBonus: number;
}> = [
  {
    keywords: ['billy joel', 'stevie wonder', 'carole king', 'randy newman', 'ben folds'],
    songIds: ['classic-piano-man', 'classic-let-it-be', 'classic-tiny-dancer', 'classic-your-song'],
    vibeLabel: 'Classic Piano Bar & Singer-Songwriter',
    pianoBonus: 35,
  },
  {
    keywords: ['elton john', 'bernie taupin', 'phil collins', 'bruce hornsby'],
    songIds: ['classic-tiny-dancer', 'classic-rocket-man', 'classic-your-song', 'classic-piano-man'],
    vibeLabel: 'Classic Piano Rock Ballads',
    pianoBonus: 35,
  },
  {
    keywords: ['beatles', 'john lennon', 'paul mccartney', 'george harrison', 'simon & garfunkel', 'fleetwood mac'],
    songIds: ['classic-let-it-be', 'classic-imagine', 'classic-hallelujah', 'classic-piano-man'],
    vibeLabel: 'Timeless Classic Rock & Folk Piano',
    pianoBonus: 30,
  },
  {
    keywords: ['queen', 'freddie mercury', 'david bowie', 'journey', 'toto', 'bon jovi', 'aerosmith'],
    songIds: ['classic-bohemian-rhapsody', 'classic-dont-stop-believin', 'classic-rocket-man'],
    vibeLabel: 'Epic Rock Piano Anthems',
    pianoBonus: 30,
  },
  {
    keywords: ['olivia rodrigo', 'gracie abrams', 'taylor swift', 'billie eilish', 'sabrina carpenter', 'conan gray', 'lorde', 'phoebe bridgers', 'lana del rey'],
    songIds: ['rodrigo-drivers-license', 'rodrigo-vampire', 'rodrigo-traitor', 'rodrigo-deja-vu', 'pop-someone-like-you'],
    vibeLabel: 'Modern Confessional Pop Piano Ballads',
    pianoBonus: 32,
  },
  {
    keywords: ['coldplay', 'keane', 'radiohead', 'snow patrol', 'one republic', 'onerepublic', 'the fray', 'muse'],
    songIds: ['pop-clocks', 'pop-the-scientist', 'classic-hallelujah', 'rodrigo-drivers-license'],
    vibeLabel: 'Anthemic Alt-Pop Piano',
    pianoBonus: 32,
  },
  {
    keywords: ['adele', 'john legend', 'alicia keys', 'sam smith', 'lewis capaldi', 'bruno mars', 'ed sheeran', 'lady gaga', 'sara bareilles', 'vanessa carlton', 'christina perri', 'sia'],
    songIds: ['pop-someone-like-you', 'pop-all-of-me', 'pop-thousand-miles', 'rodrigo-vampire', 'classic-your-song'],
    vibeLabel: 'Soulful Vocal & Pop Piano Ballads',
    pianoBonus: 34,
  },
  {
    keywords: ['leonard cohen', 'jeff buckley', 'hozier', 'bon iver', 'bob dylan', 'cat stevens', 'james taylor'],
    songIds: ['classic-hallelujah', 'classic-imagine', 'classic-let-it-be'],
    vibeLabel: 'Lyrical Acoustic & 6/8 Ballads',
    pianoBonus: 26,
  },
  {
    keywords: ['beethoven', 'bach', 'chopin', 'debussy', 'satie', 'mozart', 'joplin', 'einaudi', 'yiruma', 'max richter', 'hans zimmer', 'joe hisaishi', 'piano', 'classical'],
    songIds: [
      'classical-clair-de-lune',
      'classical-bach-prelude-c',
      'classical-chopin-nocturne',
      'fur-elise',
      'gymnopedie-1',
      'moonlight-sonata',
      'classical-entertainer',
    ],
    vibeLabel: 'Classical, Cinematic & Solo Piano',
    pianoBonus: 40,
  },
];

function cleanStr(s: string): string {
  return s
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, '')
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function findDirectCatalogMatch(
  trackName: string,
  artists: string[],
  catalog: SongData[]
): { song: SongData; type: 'exact-track' | 'same-artist' } | null {
  const cleanTrack = cleanStr(trackName);
  const cleanArtists = artists.map(cleanStr);

  // 1. Exact/strong title match
  for (const song of catalog) {
    const cleanSongTitle = cleanStr(song.title);
    if (
      cleanTrack.length >= 4 &&
      (cleanSongTitle.includes(cleanTrack) || cleanTrack.includes(cleanSongTitle))
    ) {
      return { song, type: 'exact-track' };
    }
  }

  // 2. Same artist match
  for (const song of catalog) {
    const cleanComposer = cleanStr(song.composer);
    for (const artist of cleanArtists) {
      if (artist.length >= 4 && cleanComposer.includes(artist)) {
        return { song, type: 'same-artist' };
      }
    }
  }

  return null;
}

export function analyzeSpotifyTracksForPiano(
  tracks: SpotifyTrackItem[],
  catalog: SongData[]
): {
  recommendations: PianoRecommendation[];
  analyzedTracks: AnalyzedSpotifyTrack[];
} {
  const songScores = new Map<
    string,
    { song: SongData; score: number; matchType: PianoRecommendation['matchType']; reasons: Set<string> }
  >();
  const catalogById = new Map(catalog.map((s) => [s.id, s]));

  const addScore = (
    song: SongData,
    points: number,
    matchType: PianoRecommendation['matchType'],
    reason: string
  ) => {
    const existing = songScores.get(song.id);
    if (!existing) {
      songScores.set(song.id, {
        song,
        score: points,
        matchType,
        reasons: new Set([reason]),
      });
    } else {
      existing.score += points;
      if (
        matchType === 'exact-track' ||
        (matchType === 'same-artist' && existing.matchType === 'vibe-match')
      ) {
        existing.matchType = matchType;
      }
      existing.reasons.add(reason);
    }
  };

  const analyzedTracks: AnalyzedSpotifyTrack[] = [];

  for (const track of tracks) {
    const hay = `${track.name} ${track.artists.join(' ')} ${track.album}`.toLowerCase();
    const direct = findDirectCatalogMatch(track.name, track.artists, catalog);

    let pianoScore = 52;
    let suggestedStyle = 'Pop / Contemporary';

    if (direct) {
      pianoScore += direct.type === 'exact-track' ? 45 : 32;
      addScore(
        direct.song,
        direct.type === 'exact-track' ? 120 : 65,
        direct.type,
        direct.type === 'exact-track'
          ? `Direct match for "${track.name}" in your Spotify library`
          : `Because you listen to ${track.artists[0]}`
      );
    }

    for (const group of ARTIST_AFFINITY_MAP) {
      const matchedKeyword = group.keywords.find((kw) => hay.includes(kw));
      if (matchedKeyword) {
        pianoScore = Math.max(pianoScore, 55 + group.pianoBonus);
        suggestedStyle = group.vibeLabel;
        group.songIds.forEach((songId, idx) => {
          const song = catalogById.get(songId);
          if (!song) return;
          addScore(
            song,
            Math.max(18, 42 - idx * 6),
            'vibe-match',
            `Matches your ${group.vibeLabel} taste (${track.artists[0] || track.name})`
          );
        });
      }
    }

    if (hay.includes('acoustic') || hay.includes('piano') || hay.includes('ballad')) {
      pianoScore += 18;
    }

    analyzedTracks.push({
      track,
      pianoScore: Math.min(99, pianoScore),
      matchedSong: direct?.song,
      suggestedStyle,
    });
  }

  analyzedTracks.sort((a, b) => b.pianoScore - a.pianoScore);

  const recommendations: PianoRecommendation[] = Array.from(songScores.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 10)
    .map((entry) => ({
      song: entry.song,
      score: entry.score,
      matchType: entry.matchType,
      reason: Array.from(entry.reasons)[0] ?? 'Recommended for piano practice',
    }));

  // If Spotify library had niche genres with few direct hits, suggest accessible classics
  if (recommendations.length < 4) {
    const fallbackIds = [
      'classic-piano-man',
      'rodrigo-drivers-license',
      'classic-let-it-be',
      'pop-clocks',
      'classical-bach-prelude-c',
    ];
    for (const id of fallbackIds) {
      if (recommendations.some((r) => r.song.id === id)) continue;
      const song = catalogById.get(id);
      if (song) {
        recommendations.push({
          song,
          score: 20,
          matchType: 'vibe-match',
          reason: 'Crowd-favorite piano essential to expand your repertoire',
        });
      }
      if (recommendations.length >= 6) break;
    }
  }

  return { recommendations, analyzedTracks };
}

/**
 * Matches free-text artist/song tastes (e.g. "Billy Joel, Taylor Swift, Coldplay") to playable songs.
 */
export function recommendFromTasteQuery(
  queryText: string,
  catalog: SongData[]
): PianoRecommendation[] {
  const parts = queryText
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (parts.length === 0) return [];

  const syntheticTracks: SpotifyTrackItem[] = parts.map((p, idx) => ({
    id: `taste-${idx}`,
    name: p,
    artists: [p],
    album: '',
    popularity: 80,
    spotifyUrl: 'https://open.spotify.com',
  }));

  return analyzeSpotifyTracksForPiano(syntheticTracks, catalog).recommendations;
}
