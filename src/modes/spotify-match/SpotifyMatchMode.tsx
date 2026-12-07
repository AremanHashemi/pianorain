import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Disc3,
  ExternalLink,
  Heart,
  Link2,
  LogOut,
  Music2,
  Play,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  clearSpotifySession,
  fetchSpotifyPlaylists,
  fetchSpotifyPlaylistTracks,
  fetchSpotifyProfile,
  fetchSpotifySavedTracks,
  fetchSpotifyTopTracks,
  getSavedSpotifyClientId,
  getSpotifyRedirectUri,
  getStoredSpotifySession,
  resolveSpotifyPublicUrl,
  startSpotifyPkceLogin,
  type SpotifyPlaylistItem,
  type SpotifyTrackItem,
  type SpotifyUserProfile,
} from '../../services/spotifyApi';
import {
  analyzeSpotifyTracksForPiano,
  recommendFromTasteQuery,
  type PianoRecommendation,
} from '../../music/spotifyRecommendations';
import { usePiano } from '../../store/PianoContext';

type SpotifySourceId = 'top_short' | 'top_medium' | 'top_long' | 'saved' | 'playlist';

const QUICK_TASTE_PRESETS = [
  { label: 'Billy Joel & Elton John', query: 'Billy Joel, Elton John, Piano Man, Tiny Dancer' },
  { label: 'Olivia Rodrigo & Taylor Swift', query: 'Olivia Rodrigo, Taylor Swift, Gracie Abrams, Adele' },
  { label: 'Beatles, Queen & Classics', query: 'The Beatles, Queen, John Lennon, Journey' },
  { label: 'Coldplay & Pop Ballads', query: 'Coldplay, Adele, John Legend, Vanessa Carlton' },
  { label: 'Chopin, Debussy & Bach', query: 'Chopin, Debussy, Bach, Ludovico Einaudi' },
];

export const SpotifyMatchMode: React.FC = () => {
  const { allSongs, openSongInTrainer, setMode, spotifyCallbackError, setKeyHints, setPitchContextHint } =
    usePiano();

  const [clientId, setClientId] = useState(() => getSavedSpotifyClientId());
  const [connected, setConnected] = useState(() => Boolean(getStoredSpotifySession()));
  const [profile, setProfile] = useState<SpotifyUserProfile | null>(null);
  const [source, setSource] = useState<SpotifySourceId>('top_medium');
  const [playlists, setPlaylists] = useState<SpotifyPlaylistItem[]>([]);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState('');
  const [tracks, setTracks] = useState<SpotifyTrackItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(spotifyCallbackError);
  const [copiedUri, setCopiedUri] = useState(false);

  // Instant Taste & URL Matcher (works with or without Spotify OAuth!)
  const [tasteInput, setTasteInput] = useState('Billy Joel, Olivia Rodrigo, Coldplay');
  const [resolvedUrlTitle, setResolvedUrlTitle] = useState<string | null>(null);
  const [resolvingUrl, setResolvingUrl] = useState(false);

  useEffect(() => {
    setKeyHints(new Map());
    setPitchContextHint({ preferredMode: 'poly' });
  }, [setKeyHints, setPitchContextHint]);

  useEffect(() => {
    if (spotifyCallbackError) setError(spotifyCallbackError);
  }, [spotifyCallbackError]);

  const loadSpotifyLibrary = useCallback(
    async (targetSource: SpotifySourceId, playlistId?: string) => {
      if (!getStoredSpotifySession()) {
        setConnected(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const [prof, pls] = await Promise.all([
          profile ? Promise.resolve(profile) : fetchSpotifyProfile(),
          playlists.length > 0 ? Promise.resolve(playlists) : fetchSpotifyPlaylists(20),
        ]);
        setProfile(prof);
        setPlaylists(pls);

        let fetchedTracks: SpotifyTrackItem[] = [];
        if (targetSource === 'top_short') {
          fetchedTracks = await fetchSpotifyTopTracks('short_term', 30);
        } else if (targetSource === 'top_medium') {
          fetchedTracks = await fetchSpotifyTopTracks('medium_term', 30);
        } else if (targetSource === 'top_long') {
          fetchedTracks = await fetchSpotifyTopTracks('long_term', 30);
        } else if (targetSource === 'saved') {
          fetchedTracks = await fetchSpotifySavedTracks(30);
        } else if (targetSource === 'playlist') {
          const pid = playlistId || selectedPlaylistId || pls[0]?.id;
          if (pid) {
            setSelectedPlaylistId(pid);
            fetchedTracks = await fetchSpotifyPlaylistTracks(pid, 40);
          }
        }
        setTracks(fetchedTracks);
        setConnected(true);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to load Spotify data.';
        setError(msg);
        if (!getStoredSpotifySession()) {
          setConnected(false);
          setProfile(null);
        }
      } finally {
        setLoading(false);
      }
    },
    [profile, playlists, selectedPlaylistId]
  );

  useEffect(() => {
    if (connected) {
      void loadSpotifyLibrary(source);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected]);

  const handleConnect = async () => {
    setError(null);
    try {
      await startSpotifyPkceLogin(clientId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start Spotify sign-in.');
    }
  };

  const handleDisconnect = () => {
    clearSpotifySession();
    setConnected(false);
    setProfile(null);
    setTracks([]);
    setPlaylists([]);
  };

  const handleCopyRedirectUri = async () => {
    try {
      await navigator.clipboard.writeText(getSpotifyRedirectUri());
      setCopiedUri(true);
      window.setTimeout(() => setCopiedUri(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleTasteAnalyze = async () => {
    const trimmed = tasteInput.trim();
    if (!trimmed) return;
    if (trimmed.includes('open.spotify.com')) {
      setResolvingUrl(true);
      setResolvedUrlTitle(null);
      const info = await resolveSpotifyPublicUrl(trimmed);
      setResolvingUrl(false);
      if (info?.title) {
        setResolvedUrlTitle(info.title);
      } else {
        setError('Could not read that Spotify link directly — try pasting the artist or song names instead!');
      }
    } else {
      setResolvedUrlTitle(null);
    }
  };

  const spotifyAnalysis = useMemo(() => {
    if (!connected || tracks.length === 0) return null;
    return analyzeSpotifyTracksForPiano(tracks, allSongs);
  }, [connected, tracks, allSongs]);

  const tasteRecommendations = useMemo<PianoRecommendation[]>(() => {
    const query = resolvedUrlTitle ? `${resolvedUrlTitle}, ${tasteInput}` : tasteInput;
    return recommendFromTasteQuery(query, allSongs);
  }, [resolvedUrlTitle, tasteInput, allSongs]);

  const activeRecommendations =
    spotifyAnalysis && spotifyAnalysis.recommendations.length > 0
      ? spotifyAnalysis.recommendations
      : tasteRecommendations;

  const redirectUri = getSpotifyRedirectUri();

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-[#0c1018] p-4 sm:p-6">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-bold text-white">
              <Radio className="h-5 w-5 text-[#1DB954]" />
              Spotify Piano Match
            </h1>
            <p className="text-xs text-slate-400">
              Connect your Spotify account via secure browser PKCE OAuth (or paste favorite artists/links) to find playable piano songs matching your taste.
            </p>
          </div>

          {connected && profile && (
            <div className="flex items-center gap-2 rounded-xl border border-[#1DB954]/40 bg-[#1DB954]/10 px-3 py-1.5 text-xs">
              <span className="h-2 w-2 rounded-full bg-[#1DB954]" />
              <span className="font-semibold text-white">{profile.displayName}</span>
              <button
                onClick={handleDisconnect}
                className="ml-1 flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-slate-300 hover:bg-slate-800 hover:text-rose-300"
                title="Disconnect Spotify"
              >
                <LogOut className="h-3 w-3" /> Disconnect
              </button>
            </div>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        {/* Top 2-Card Grid: Spotify Web API Connect + Instant Taste Matcher */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Spotify Web API PKCE Connection Card */}
          <div className="rounded-2xl border border-slate-800 bg-[#131823] p-5 lg:col-span-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                <Disc3 className="h-4 w-4 text-[#1DB954]" />
                {connected ? 'Your Connected Spotify Library' : 'Connect Your Spotify API (PKCE)'}
              </h2>
              <span className="rounded-full bg-[#1DB954]/15 px-2 py-0.5 text-[10px] font-semibold text-[#1DB954]">
                Browser OAuth · No Secret Needed
              </span>
            </div>

            {!connected ? (
              <div className="space-y-3 text-xs">
                <p className="text-slate-400">
                  PianoRain connects directly from your browser to Spotify&apos;s Web API to scan your Top Tracks, Liked Songs, and Playlists.
                </p>

                <div className="rounded-xl border border-slate-800 bg-[#0b0e14] p-3 text-[11px] text-slate-300 space-y-1.5">
                  <div className="font-semibold text-slate-200">30-Second Setup:</div>
                  <div>
                    1. Open{' '}
                    <a
                      href="https://developer.spotify.com/dashboard"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 font-semibold text-[#1DB954] underline"
                    >
                      developer.spotify.com/dashboard
                      <ExternalLink className="h-3 w-3" />
                    </a>{' '}
                    and click <strong>Create App</strong> (select <em>Web API</em>).
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span>2. Add Redirect URI:</span>
                    <code className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                      {redirectUri}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopyRedirectUri()}
                      className="inline-flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300 hover:text-white"
                    >
                      {copiedUri ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                      {copiedUri ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <div>3. Paste your <strong>Client ID</strong> below and click Connect!</div>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    placeholder="Paste your Spotify Client ID..."
                    className="flex-1 rounded-xl border border-slate-700 bg-[#0b0e14] px-3 py-2 font-mono text-xs text-white placeholder-slate-500 outline-none focus:border-[#1DB954]"
                  />
                  <button
                    onClick={() => void handleConnect()}
                    className="rounded-xl bg-[#1DB954] px-4 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-[#1ed760]"
                  >
                    Connect Spotify
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'top_short', label: 'Recent Top' },
                      { id: 'top_medium', label: '6-Month Top' },
                      { id: 'top_long', label: 'All-Time Top' },
                      { id: 'saved', label: 'Liked Songs' },
                      { id: 'playlist', label: 'Playlist' },
                    ] as Array<{ id: SpotifySourceId; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => {
                        setSource(opt.id);
                        void loadSpotifyLibrary(opt.id);
                      }}
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                        source === opt.id
                          ? 'bg-[#1DB954]/20 text-[#1DB954] ring-1 ring-[#1DB954]/50'
                          : 'bg-[#0b0e14] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}

                  <button
                    onClick={() => void loadSpotifyLibrary(source)}
                    disabled={loading}
                    className="ml-auto rounded-lg border border-slate-700 bg-slate-800/80 p-1.5 text-slate-300 hover:text-white disabled:opacity-50"
                    title="Refresh Spotify tracks"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                {source === 'playlist' && playlists.length > 0 && (
                  <select
                    value={selectedPlaylistId}
                    onChange={(e) => {
                      setSelectedPlaylistId(e.target.value);
                      void loadSpotifyLibrary('playlist', e.target.value);
                    }}
                    className="w-full rounded-xl border border-slate-700 bg-[#0b0e14] px-3 py-2 text-xs text-slate-200 outline-none focus:border-[#1DB954]"
                  >
                    {playlists.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.trackCount} tracks)
                      </option>
                    ))}
                  </select>
                )}

                <div className="rounded-xl border border-slate-800 bg-[#0b0e14] p-3 text-[11px] text-slate-300">
                  {loading
                    ? 'Scanning your Spotify tracks for piano-friendly matches...'
                    : `Analyzed ${tracks.length} tracks from your Spotify library and matched them against PianoRain's ${allSongs.length}-song catalog!`}
                </div>
              </div>
            )}
          </div>

          {/* Instant Taste & Spotify URL Matcher (No API Setup Needed!) */}
          <div className="rounded-2xl border border-slate-800 bg-[#131823] p-5 lg:col-span-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                <Sparkles className="h-4 w-4 text-amber-400" />
                Instant Artist / Spotify Link Matcher
              </h2>
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                Works Instantly
              </span>
            </div>

            <p className="mb-3 text-xs text-slate-400">
              Type artists or songs you listen to on Spotify (or paste a public Spotify track/playlist URL) to get instant piano picks right now:
            </p>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-500" />
                <input
                  type="text"
                  value={tasteInput}
                  onChange={(e) => setTasteInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleTasteAnalyze();
                  }}
                  placeholder="e.g. Billy Joel, Taylor Swift, Coldplay, or Spotify URL..."
                  className="w-full rounded-xl border border-slate-700 bg-[#0b0e14] py-2 pr-3 pl-8 text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-500"
                />
              </div>
              <button
                onClick={() => void handleTasteAnalyze()}
                disabled={resolvingUrl}
                className="flex items-center gap-1 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                <Link2 className="h-3.5 w-3.5" />
                {resolvingUrl ? 'Reading...' : 'Match'}
              </button>
            </div>

            {resolvedUrlTitle && (
              <div className="mt-2 rounded-lg bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-300">
                Resolved Spotify Link: <strong>{resolvedUrlTitle}</strong>
              </div>
            )}

            <div className="mt-3 flex flex-wrap gap-1.5">
              {QUICK_TASTE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  onClick={() => {
                    setResolvedUrlTitle(null);
                    setTasteInput(preset.query);
                  }}
                  className="rounded-lg border border-slate-800 bg-[#0b0e14] px-2.5 py-1 text-[10px] font-medium text-slate-300 hover:border-emerald-500/40 hover:text-emerald-300"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Personalized Playable Piano Recommendations */}
        <div className="rounded-2xl border border-slate-800 bg-[#131823] p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                <Music2 className="h-4 w-4 text-emerald-400" />
                {spotifyAnalysis
                  ? 'Recommended Piano Songs Based on Your Spotify'
                  : 'Playable Piano Matches for Your Taste'}
              </h2>
              <p className="text-[11px] text-slate-400">
                Click any song to launch directly into Falling Notes Wait Mode on your digital piano.
              </p>
            </div>
            <button
              onClick={() => setMode('free-play')}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              <Upload className="h-3.5 w-3.5 text-indigo-400" />
              Import Any .mid File
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {activeRecommendations.map((rec) => (
              <div
                key={rec.song.id}
                className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0b0e14] p-3.5 transition-all hover:border-emerald-500/40"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-white">{rec.song.title}</div>
                      <div className="truncate text-[11px] text-slate-400">{rec.song.composer}</div>
                    </div>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        rec.matchType === 'exact-track'
                          ? 'bg-[#1DB954]/20 text-[#1DB954]'
                          : rec.matchType === 'same-artist'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-indigo-500/20 text-indigo-300'
                      }`}
                    >
                      {rec.matchType === 'exact-track'
                        ? 'Exact Match'
                        : rec.matchType === 'same-artist'
                          ? 'Artist Match'
                          : 'Vibe Match'}
                    </span>
                  </div>
                  <p className="mt-2 text-[11px] text-emerald-300/90">{rec.reason}</p>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-2.5">
                  <span className="font-mono text-[10px] text-slate-400">
                    {rec.song.bpm} BPM · {rec.song.difficulty}
                  </span>
                  <button
                    onClick={() => openSongInTrainer(rec.song.id)}
                    className="flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1 text-[11px] font-bold text-slate-950 hover:bg-emerald-400"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    Play Now
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Connected Spotify Tracks Ranked by Piano-Friendliness */}
        {spotifyAnalysis && spotifyAnalysis.analyzedTracks.length > 0 && (
          <div className="rounded-2xl border border-slate-800 bg-[#131823] p-5">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
              <Heart className="h-4 w-4 text-[#1DB954]" />
              Your Spotify Tracks — Ranked by Piano Playability
            </h2>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {spotifyAnalysis.analyzedTracks.slice(0, 14).map(({ track, pianoScore, matchedSong, suggestedStyle }) => (
                <div
                  key={track.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0b0e14] p-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {track.albumArt ? (
                      <img
                        src={track.albumArt}
                        alt={track.album}
                        className="h-10 w-10 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-slate-400">
                        <Music2 className="h-4 w-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-white">{track.name}</div>
                      <div className="truncate text-[11px] text-slate-400">
                        {track.artists.join(', ')} · {suggestedStyle}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                      {pianoScore}% Piano
                    </span>
                    {matchedSong ? (
                      <button
                        onClick={() => openSongInTrainer(matchedSong.id)}
                        className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[10px] font-bold text-slate-950 hover:bg-emerald-400"
                      >
                        Play
                      </button>
                    ) : (
                      <a
                        href={track.spotifyUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:text-white"
                        title="Open in Spotify"
                      >
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
