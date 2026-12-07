import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
} from 'firebase/firestore';
import { getFirebaseDb } from '../firebase/config';
import type { SongData } from '../music/midiParser';
import type { AccountProgressState, AuthUserSummary } from '../types/progress';
import { sanitizeAccountProgress } from './progressMerge';

interface FirestoreUserDoc {
  schemaVersion: 1;
  profile: {
    displayName: string;
    email: string | null;
    photoURL: string | null;
  };
  dailyProgress: AccountProgressState['dailyProgress'];
  songScores: AccountProgressState['songScores'];
  sightReadingStats: AccountProgressState['sightReadingStats'];
  scalesChordsStats: AccountProgressState['scalesChordsStats'];
  practiceSessions: AccountProgressState['practiceSessions'];
  deletedCustomSongIds: string[];
  updatedAt: number;
}

export function isOfflineError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code) : '';
  const msg = 'message' in err ? String((err as { message?: unknown }).message).toLowerCase() : '';
  return (
    code === 'unavailable' ||
    code === 'failed-precondition' ||
    msg.includes('offline') ||
    msg.includes('network')
  );
}

export async function loadCloudProgress(uid: string): Promise<AccountProgressState | null> {
  const db = getFirebaseDb();
  if (!db) return null;

  const userRef = doc(db, 'users', uid);
  const [userSnap, songsSnap] = await Promise.all([
    getDoc(userRef),
    getDocs(collection(db, 'users', uid, 'customSongs')),
  ]);

  const customSongs: SongData[] = [];
  songsSnap.forEach((songDoc) => {
    const data = songDoc.data() as SongData;
    if (data && typeof data.id === 'string' && Array.isArray(data.notes)) {
      customSongs.push(data);
    }
  });

  if (!userSnap.exists() && customSongs.length === 0) {
    return null;
  }

  const rawData = userSnap.exists() ? (userSnap.data() as Partial<FirestoreUserDoc>) : {};
  return sanitizeAccountProgress({
    ...rawData,
    customSongs,
  });
}

export async function saveCloudProgress(
  user: AuthUserSummary,
  progress: AccountProgressState
): Promise<void> {
  const db = getFirebaseDb();
  if (!db) return;

  const userRef = doc(db, 'users', user.uid);
  const payload: FirestoreUserDoc = {
    schemaVersion: 1,
    profile: {
      displayName: user.displayName,
      email: user.email,
      photoURL: user.photoURL,
    },
    dailyProgress: progress.dailyProgress,
    songScores: progress.songScores,
    sightReadingStats: progress.sightReadingStats,
    scalesChordsStats: progress.scalesChordsStats,
    practiceSessions: progress.practiceSessions,
    deletedCustomSongIds: progress.deletedCustomSongIds,
    updatedAt: progress.updatedAt || Date.now(),
  };

  await setDoc(userRef, payload, { merge: true });
}

export async function syncCloudCustomSongs(
  uid: string,
  songs: SongData[],
  deletedIds: string[]
): Promise<void> {
  const db = getFirebaseDb();
  if (!db) return;

  await Promise.all([
    ...songs.map((song) => setDoc(doc(db, 'users', uid, 'customSongs', song.id), song)),
    ...deletedIds.map((id) => deleteDoc(doc(db, 'users', uid, 'customSongs', id)).catch(() => undefined)),
  ]);
}

export async function upsertCloudCustomSong(uid: string, song: SongData): Promise<void> {
  const db = getFirebaseDb();
  if (!db) return;
  await setDoc(doc(db, 'users', uid, 'customSongs', song.id), song);
}

export async function deleteCloudCustomSong(uid: string, songId: string): Promise<void> {
  const db = getFirebaseDb();
  if (!db) return;
  await deleteDoc(doc(db, 'users', uid, 'customSongs', songId));
}
