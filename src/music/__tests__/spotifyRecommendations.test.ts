import { describe, expect, it } from 'vitest';
import { BUILTIN_SONGS } from '../songLibrary';
import {
  analyzeSpotifyTracksForPiano,
  recommendFromTasteQuery,
} from '../spotifyRecommendations';

describe('music/spotifyRecommendations', () => {
  it('matches exact Spotify tracks and artists directly to PianoRain songs', () => {
    const { recommendations, analyzedTracks } = analyzeSpotifyTracksForPiano(
      [
        {
          id: 't1',
          name: 'Piano Man',
          artists: ['Billy Joel'],
          album: 'Piano Man',
          popularity: 85,
          spotifyUrl: 'https://open.spotify.com/track/t1',
        },
        {
          id: 't2',
          name: 'drivers license',
          artists: ['Olivia Rodrigo'],
          album: 'SOUR',
          popularity: 90,
          spotifyUrl: 'https://open.spotify.com/track/t2',
        },
      ],
      BUILTIN_SONGS
    );

    expect(analyzedTracks[0].matchedSong).toBeDefined();
    expect(recommendations.some((r) => r.song.id === 'classic-piano-man' && r.matchType === 'exact-track')).toBe(true);
    expect(recommendations.some((r) => r.song.id === 'rodrigo-drivers-license' && r.matchType === 'exact-track')).toBe(true);
  });

  it('recommends piano songs from related artists via vibe affinity', () => {
    const recs = recommendFromTasteQuery('Taylor Swift, Gracie Abrams, Ludovico Einaudi', BUILTIN_SONGS);
    expect(recs.length).toBeGreaterThanOrEqual(4);
    expect(recs.some((r) => r.song.genre === 'pop')).toBe(true);
    expect(recs.some((r) => r.song.genre === 'classical')).toBe(true);
  });
});
