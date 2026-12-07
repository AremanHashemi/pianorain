import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  createGoogleAuthProvider,
  getFirebaseAuth,
  isFirebaseConfigured,
} from '../firebase/config';
import {
  ACTIVE_LOCAL_PROFILE_KEY,
  createEmptyAccountProgress,
  getProgressStorageKey,
  GUEST_PROGRESS_KEY,
  hasMeaningfulProgress,
  loadAccountProgress,
  LOCAL_PROFILES_KEY,
  mergeAccountProgress,
  saveAccountProgress,
} from '../storage/progressMerge';
import type { AuthUserSummary, LocalProfileMeta, SyncStatus } from '../types/progress';

export const PROFILE_AVATAR_COLORS = [
  '#10b981', // emerald
  '#6366f1', // indigo
  '#f59e0b', // amber
  '#ec4899', // pink
  '#06b6d4', // cyan
  '#8b5cf6', // violet
];

function loadLocalProfiles(): LocalProfileMeta[] {
  try {
    const raw = localStorage.getItem(LOCAL_PROFILES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is LocalProfileMeta =>
        Boolean(p && typeof p === 'object' && typeof p.id === 'string' && typeof p.displayName === 'string')
    );
  } catch {
    return [];
  }
}

function saveLocalProfiles(profiles: LocalProfileMeta[]): void {
  try {
    localStorage.setItem(LOCAL_PROFILES_KEY, JSON.stringify(profiles));
  } catch {
    // ignore
  }
}

function loadActiveLocalProfileId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_LOCAL_PROFILE_KEY) || null;
  } catch {
    return null;
  }
}

function saveActiveLocalProfileId(id: string | null): void {
  try {
    if (id) {
      localStorage.setItem(ACTIVE_LOCAL_PROFILE_KEY, id);
    } else {
      localStorage.removeItem(ACTIVE_LOCAL_PROFILE_KEY);
    }
  } catch {
    // ignore
  }
}

const MIN_PASSWORD_LENGTH = 8;

function sanitizePhotoUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:') {
      return parsed.toString().slice(0, 512);
    }
    return null;
  } catch {
    return null;
  }
}

function formatFirebaseAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return `Password should be at least ${MIN_PASSWORD_LENGTH} characters.`;
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before completing.';
    case 'auth/popup-blocked':
      return 'Pop-up was blocked by your browser. Please allow pop-ups and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Check your internet connection and try again.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }
}

interface AuthContextValue {
  firebaseEnabled: boolean;
  user: AuthUserSummary;
  activeStorageKey: string;
  authLoading: boolean;
  authBusy: boolean;
  authError: string | null;
  clearAuthError: () => void;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;

  // Firebase Auth actions
  signInWithGoogle: () => Promise<boolean>;
  signInWithEmail: (email: string, password: string) => Promise<boolean>;
  signUpWithEmail: (displayName: string, email: string, password: string) => Promise<boolean>;
  sendPasswordReset: (email: string) => Promise<boolean>;
  signOut: () => Promise<void>;

  // Local Profiles (always available offline / without Firebase)
  localProfiles: LocalProfileMeta[];
  createLocalProfile: (
    displayName: string,
    options?: { migrateGuest?: boolean; avatarColor?: string }
  ) => LocalProfileMeta;
  selectLocalProfile: (profileId: string | null, options?: { migrateGuest?: boolean }) => void;
  deleteLocalProfile: (profileId: string) => void;

  // Sync status (managed jointly with PianoContext)
  syncStatus: SyncStatus;
  lastSyncedAt: number | null;
  syncError: string | null;
  setSyncState: (status: SyncStatus, error?: string | null, syncedAt?: number | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [displayNameOverride, setDisplayNameOverride] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(isFirebaseConfigured);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [localProfiles, setLocalProfiles] = useState<LocalProfileMeta[]>(() => loadLocalProfiles());
  const [activeLocalProfileId, setActiveLocalProfileId] = useState<string | null>(() =>
    loadActiveLocalProfileId()
  );

  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) {
      setAuthLoading(false);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
      setDisplayNameOverride(null);
      setAuthLoading(false);
      if (!fbUser) {
        setSyncStatus('local');
        setSyncError(null);
      }
    });
    return () => unsubscribe();
  }, []);

  const user = useMemo<AuthUserSummary>(() => {
    if (firebaseUser) {
      const fallbackName = firebaseUser.email?.split('@')[0] || 'Pianist';
      return {
        uid: firebaseUser.uid,
        displayName: displayNameOverride || firebaseUser.displayName?.trim() || fallbackName,
        email: firebaseUser.email,
        photoURL: sanitizePhotoUrl(firebaseUser.photoURL),
        isGuest: false,
        provider: 'firebase',
      };
    }

    if (activeLocalProfileId) {
      const found = localProfiles.find((p) => p.id === activeLocalProfileId);
      if (found) {
        return {
          uid: found.id,
          displayName: found.displayName,
          email: null,
          photoURL: null,
          avatarColor: found.avatarColor,
          isGuest: false,
          provider: 'local',
        };
      }
    }

    return {
      uid: 'guest',
      displayName: 'Guest Pianist',
      email: null,
      photoURL: null,
      avatarColor: '#64748b',
      isGuest: true,
      provider: 'guest',
    };
  }, [firebaseUser, displayNameOverride, activeLocalProfileId, localProfiles]);

  const activeStorageKey = useMemo(() => getProgressStorageKey(user), [user]);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const setSyncState = useCallback(
    (status: SyncStatus, error: string | null = null, syncedAt?: number | null) => {
      setSyncStatus(status);
      setSyncError(error);
      if (syncedAt !== undefined) {
        setLastSyncedAt(syncedAt);
      }
    },
    []
  );

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    const auth = getFirebaseAuth();
    if (!auth) {
      setAuthError('Firebase is not configured yet. Add VITE_FIREBASE_* keys to .env.');
      return false;
    }
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, createGoogleAuthProvider());
      setAuthModalOpen(false);
      return true;
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string): Promise<boolean> => {
    const auth = getFirebaseAuth();
    if (!auth) {
      setAuthError('Firebase is not configured yet. Add VITE_FIREBASE_* keys to .env.');
      return false;
    }
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      setAuthModalOpen(false);
      return true;
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signUpWithEmail = useCallback(
    async (displayName: string, email: string, password: string): Promise<boolean> => {
      const auth = getFirebaseAuth();
      if (!auth) {
        setAuthError('Firebase is not configured yet. Add VITE_FIREBASE_* keys to .env.');
        return false;
      }
      if (password.length < MIN_PASSWORD_LENGTH) {
        setAuthError(`Password should be at least ${MIN_PASSWORD_LENGTH} characters.`);
        return false;
      }
      setAuthBusy(true);
      setAuthError(null);
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        const trimmedName = displayName.trim().slice(0, 120);
        if (trimmedName) {
          await updateProfile(cred.user, { displayName: trimmedName });
          setDisplayNameOverride(trimmedName);
        }
        setAuthModalOpen(false);
        return true;
      } catch (err) {
        setAuthError(formatFirebaseAuthError(err));
        return false;
      } finally {
        setAuthBusy(false);
      }
    },
    []
  );

  const sendPasswordReset = useCallback(async (email: string): Promise<boolean> => {
    const auth = getFirebaseAuth();
    if (!auth) {
      setAuthError('Firebase is not configured yet.');
      return false;
    }
    setAuthBusy(true);
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      return true;
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signOut = useCallback(async (): Promise<void> => {
    setAuthError(null);
    const auth = getFirebaseAuth();
    if (auth && firebaseUser) {
      setAuthBusy(true);
      try {
        await firebaseSignOut(auth);
      } finally {
        setAuthBusy(false);
      }
    }
    setActiveLocalProfileId(null);
    saveActiveLocalProfileId(null);
    setSyncStatus('local');
    setSyncError(null);
    setLastSyncedAt(null);
  }, [firebaseUser]);

  const createLocalProfile = useCallback(
    (
      displayName: string,
      options?: { migrateGuest?: boolean; avatarColor?: string }
    ): LocalProfileMeta => {
      const cleanName = displayName.trim() || 'Pianist';
      const id = `lp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      const color =
        options?.avatarColor ??
        PROFILE_AVATAR_COLORS[localProfiles.length % PROFILE_AVATAR_COLORS.length];

      const profile: LocalProfileMeta = {
        id,
        displayName: cleanName,
        avatarColor: color,
        createdAt: Date.now(),
      };

      const targetKey = getProgressStorageKey({ provider: 'local', uid: id });
      const shouldMigrate = options?.migrateGuest ?? true;
      if (shouldMigrate && user.isGuest) {
        const guestProgress = loadAccountProgress(GUEST_PROGRESS_KEY);
        if (hasMeaningfulProgress(guestProgress)) {
          saveAccountProgress(targetKey, { ...guestProgress, updatedAt: Date.now() });
          saveAccountProgress(GUEST_PROGRESS_KEY, createEmptyAccountProgress(0));
        }
      }

      const nextProfiles = [...localProfiles, profile];
      setLocalProfiles(nextProfiles);
      saveLocalProfiles(nextProfiles);

      setActiveLocalProfileId(id);
      saveActiveLocalProfileId(id);
      setSyncStatus('local');
      return profile;
    },
    [localProfiles, user.isGuest]
  );

  const selectLocalProfile = useCallback(
    (profileId: string | null, options?: { migrateGuest?: boolean }) => {
      if (profileId && options?.migrateGuest && user.isGuest) {
        const guestProgress = loadAccountProgress(GUEST_PROGRESS_KEY);
        if (hasMeaningfulProgress(guestProgress)) {
          const targetKey = getProgressStorageKey({ provider: 'local', uid: profileId });
          const existing = loadAccountProgress(targetKey);
          const merged = mergeAccountProgress(guestProgress, existing);
          saveAccountProgress(targetKey, merged);
          saveAccountProgress(GUEST_PROGRESS_KEY, createEmptyAccountProgress(0));
        }
      }
      setActiveLocalProfileId(profileId);
      saveActiveLocalProfileId(profileId);
      setSyncStatus('local');
    },
    [user.isGuest]
  );

  const deleteLocalProfile = useCallback(
    (profileId: string) => {
      const nextProfiles = localProfiles.filter((p) => p.id !== profileId);
      setLocalProfiles(nextProfiles);
      saveLocalProfiles(nextProfiles);
      try {
        localStorage.removeItem(getProgressStorageKey({ provider: 'local', uid: profileId }));
      } catch {
        // ignore
      }
      if (activeLocalProfileId === profileId) {
        setActiveLocalProfileId(null);
        saveActiveLocalProfileId(null);
      }
    },
    [localProfiles, activeLocalProfileId]
  );

  const value: AuthContextValue = {
    firebaseEnabled: isFirebaseConfigured,
    user,
    activeStorageKey,
    authLoading,
    authBusy,
    authError,
    clearAuthError,
    authModalOpen,
    setAuthModalOpen,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    signOut,
    localProfiles,
    createLocalProfile,
    selectLocalProfile,
    deleteLocalProfile,
    syncStatus,
    lastSyncedAt,
    syncError,
    setSyncState,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
