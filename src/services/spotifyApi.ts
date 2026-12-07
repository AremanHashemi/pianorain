/**
 * Browser-native Spotify Web API client using OAuth 2.0 Authorization Code with PKCE.
 * No backend server or Client Secret required — runs securely in the user's browser.
 */

export interface SpotifyTrackItem {
  id: string;
  name: string;
  artists: string[];
  album: string;
  albumArt?: string;
  popularity: number;
  spotifyUrl: string;
}

export interface SpotifyPlaylistItem {
  id: string;
  name: string;
  trackCount: number;
  imageUrl?: string;
  owner: string;
}

export interface SpotifyUserProfile {
  id: string;
  displayName: string;
  avatarUrl?: string;
}

interface StoredSpotifySession {
  clientId: string;
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
}

const SESSION_KEY = 'pianorain_spotify_session_v1';
const CLIENT_ID_KEY = 'pianorain_spotify_client_id';
const PKCE_VERIFIER_KEY = 'pianorain_spotify_pkce_verifier';
const PKCE_STATE_KEY = 'pianorain_spotify_pkce_state';

const SPOTIFY_SCOPES = [
  'user-top-read',
  'user-library-read',
  'playlist-read-private',
].join(' ');

export function getSpotifyRedirectUri(): string {
  if (typeof window === 'undefined') return 'http://127.0.0.1:5173/';
  return `${window.location.origin}/`;
}

export function getSavedSpotifyClientId(): string {
  try {
    return localStorage.getItem(CLIENT_ID_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveSpotifyClientId(clientId: string): void {
  try {
    localStorage.setItem(CLIENT_ID_KEY, clientId.trim());
  } catch {
    // ignore
  }
}

export function getStoredSpotifySession(): StoredSpotifySession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredSpotifySession;
  } catch {
    return null;
  }
}

export function clearSpotifySession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function generateRandomString(length = 64): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes).slice(0, length);
}

async function sha256Base64Url(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(new Uint8Array(digest));
}

export async function startSpotifyPkceLogin(clientId: string): Promise<void> {
  const trimmed = clientId.trim();
  if (!trimmed) throw new Error('Please enter your Spotify App Client ID.');

  saveSpotifyClientId(trimmed);
  const verifier = generateRandomString(64);
  const challenge = await sha256Base64Url(verifier);
  const state = generateRandomString(24);

  sessionStorage.setItem(PKCE_VERIFIER_KEY, verifier);
  sessionStorage.setItem(PKCE_STATE_KEY, state);

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: trimmed,
    scope: SPOTIFY_SCOPES,
    redirect_uri: getSpotifyRedirectUri(),
    state,
    code_challenge_method: 'S256',
    code_challenge: challenge,
  });

  window.location.href = `https://accounts.spotify.com/authorize?${params.toString()}`;
}

/**
 * Checks if the current URL contains a Spotify OAuth callback code and exchanges it for tokens.
 */
export async function handleSpotifyOAuthCallback(): Promise<{
  handled: boolean;
  connected: boolean;
  error?: string;
}> {
  if (typeof window === 'undefined') return { handled: false, connected: false };
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const error = params.get('error');
  const state = params.get('state');

  if (!code && !error) return { handled: false, connected: false };

  // Clean query parameters from URL immediately
  window.history.replaceState({}, document.title, window.location.pathname);

  if (error) {
    return { handled: true, connected: false, error: `Spotify authorization declined: ${error}` };
  }

  const expectedState = sessionStorage.getItem(PKCE_STATE_KEY);
  const verifier = sessionStorage.getItem(PKCE_VERIFIER_KEY);
  const clientId = getSavedSpotifyClientId();

  sessionStorage.removeItem(PKCE_STATE_KEY);
  sessionStorage.removeItem(PKCE_VERIFIER_KEY);

  if (!verifier || !clientId) {
    return { handled: true, connected: false, error: 'Missing PKCE session state. Please try connecting again.' };
  }
  if (expectedState && state !== expectedState) {
    return { handled: true, connected: false, error: 'OAuth state mismatch. Please retry connecting.' };
  }

  const body = new URLSearchParams({
    client_id: clientId,
    grant_type: 'authorization_code',
    code: code!,
    redirect_uri: getSpotifyRedirectUri(),
    code_verifier: verifier,
  });

  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return {
      handled: true,
      connected: false,
      error: `Spotify token exchange failed (${res.status}). Verify your Client ID and Redirect URI (${getSpotifyRedirectUri()}). ${errText.slice(0, 120)}`,
    };
  }

  const data = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
  };

  const session: StoredSpotifySession = {
    clientId,
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + Math.max(60, data.expires_in - 60) * 1000,
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));

  return { handled: true, connected: true };
}

async function getValidAccessToken(): Promise<string> {
  const session = getStoredSpotifySession();
  if (!session) throw new Error('Not connected to Spotify.');

  if (Date.now() < session.expiresAt) {
    return session.accessToken;
  }

  if (!session.refreshToken) {
    clearSpotifySession();
    throw new Error('Spotify session expired. Please reconnect.');
  }

  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: session.refreshToken,
    client_id: session.clientId,
  });

  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  if (!res.ok) {
    clearSpotifySession();
    throw new Error('Spotify token refresh failed. Please reconnect.');
  }

  const data = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
  };

  const updated: StoredSpotifySession = {
    clientId: session.clientId,
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? session.refreshToken,
    expiresAt: Date.now() + Math.max(60, data.expires_in - 60) * 1000,
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(updated));
  return updated.accessToken;
}

async function spotifyGet<T>(endpoint: string): Promise<T> {
  const token = await getValidAccessToken();
  const res = await fetch(`https://api.spotify.com/v1${endpoint}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    clearSpotifySession();
    throw new Error('Spotify session expired. Please reconnect.');
  }
  if (!res.ok) {
    throw new Error(`Spotify API error (${res.status}).`);
  }
  return (await res.json()) as T;
}

interface RawSpotifyTrack {
  id: string;
  name: string;
  artists: Array<{ name: string }>;
  album: { name: string; images?: Array<{ url: string }> };
  popularity?: number;
  external_urls?: { spotify?: string };
}

function normalizeTrack(t: RawSpotifyTrack): SpotifyTrackItem {
  return {
    id: t.id,
    name: t.name,
    artists: t.artists.map((a) => a.name),
    album: t.album?.name ?? '',
    albumArt: t.album?.images?.[1]?.url ?? t.album?.images?.[0]?.url,
    popularity: t.popularity ?? 50,
    spotifyUrl: t.external_urls?.spotify ?? `https://open.spotify.com/track/${t.id}`,
  };
}

export async function fetchSpotifyProfile(): Promise<SpotifyUserProfile> {
  const raw = await spotifyGet<{
    id: string;
    display_name?: string;
    images?: Array<{ url: string }>;
  }>('/me');
  return {
    id: raw.id,
    displayName: raw.display_name || raw.id,
    avatarUrl: raw.images?.[0]?.url,
  };
}

export async function fetchSpotifyTopTracks(
  timeRange: 'short_term' | 'medium_term' | 'long_term' = 'medium_term',
  limit = 30
): Promise<SpotifyTrackItem[]> {
  const raw = await spotifyGet<{ items: RawSpotifyTrack[] }>(
    `/me/top/tracks?time_range=${timeRange}&limit=${limit}`
  );
  return (raw.items ?? []).filter((t) => Boolean(t?.id)).map(normalizeTrack);
}

export async function fetchSpotifySavedTracks(limit = 30): Promise<SpotifyTrackItem[]> {
  const raw = await spotifyGet<{ items: Array<{ track: RawSpotifyTrack | null }> }>(
    `/me/tracks?limit=${limit}`
  );
  return (raw.items ?? [])
    .map((item) => item.track)
    .filter((t): t is RawSpotifyTrack => Boolean(t?.id))
    .map(normalizeTrack);
}

export async function fetchSpotifyPlaylists(limit = 15): Promise<SpotifyPlaylistItem[]> {
  const raw = await spotifyGet<{
    items: Array<{
      id: string;
      name: string;
      tracks?: { total: number };
      images?: Array<{ url: string }>;
      owner?: { display_name?: string };
    }>;
  }>(`/me/playlists?limit=${limit}`);

  return (raw.items ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    trackCount: p.tracks?.total ?? 0,
    imageUrl: p.images?.[0]?.url,
    owner: p.owner?.display_name ?? 'Spotify',
  }));
}

export async function fetchSpotifyPlaylistTracks(
  playlistId: string,
  limit = 40
): Promise<SpotifyTrackItem[]> {
  const raw = await spotifyGet<{ items: Array<{ track: RawSpotifyTrack | null }> }>(
    `/playlists/${encodeURIComponent(playlistId)}/tracks?limit=${limit}`
  );
  return (raw.items ?? [])
    .map((item) => item.track)
    .filter((t): t is RawSpotifyTrack => Boolean(t?.id))
    .map(normalizeTrack);
}

/**
 * Resolves a public Spotify track/playlist/artist URL via Spotify's no-auth oEmbed endpoint.
 */
export async function resolveSpotifyPublicUrl(
  url: string
): Promise<{ title: string; thumbnailUrl?: string } | null> {
  const clean = url.trim();
  if (!clean.includes('spotify.com')) return null;
  try {
    const res = await fetch(
      `https://open.spotify.com/oembed?url=${encodeURIComponent(clean)}`
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { title?: string; thumbnail_url?: string };
    if (!data.title) return null;
    return { title: data.title, thumbnailUrl: data.thumbnail_url };
  } catch {
    return null;
  }
}
