import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  HardDrive,
  LogIn,
  LogOut,
  RefreshCw,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { PROFILE_AVATAR_COLORS, useAuth } from '../store/AuthContext';
import { usePiano } from '../store/PianoContext';
import {
  GUEST_PROGRESS_KEY,
  hasMeaningfulProgress,
  loadAccountProgress,
  MAX_BACKUP_JSON_BYTES,
} from '../storage/progressMerge';

type ModalTab = 'cloud' | 'local' | 'backup';
type EmailFlow = 'signin' | 'signup' | 'reset';

export const AuthModal: React.FC = () => {
  const {
    firebaseEnabled,
    user,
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
  } = useAuth();

  const { exportProgressBackup, importProgressBackup, forceSyncNow } = usePiano();

  const [tab, setTab] = useState<ModalTab>(firebaseEnabled ? 'cloud' : 'local');
  const [emailFlow, setEmailFlow] = useState<EmailFlow>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetSent, setResetSent] = useState(false);

  // Local profile creation state
  const [newProfileName, setNewProfileName] = useState('');
  const [newProfileColor, setNewProfileColor] = useState(PROFILE_AVATAR_COLORS[0]);
  const [migrateGuest, setMigrateGuest] = useState(true);

  // Backup import/export state
  const [importStrategy, setImportStrategy] = useState<'merge' | 'replace'>('merge');
  const [backupMessage, setBackupMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!authModalOpen) return null;

  const guestHasData = user.isGuest && hasMeaningfulProgress(loadAccountProgress(GUEST_PROGRESS_KEY));

  const handleClose = () => {
    clearAuthError();
    setResetSent(false);
    setBackupMessage(null);
    setAuthModalOpen(false);
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    setResetSent(false);

    if (emailFlow === 'reset') {
      const ok = await sendPasswordReset(email);
      if (ok) setResetSent(true);
      return;
    }
    if (emailFlow === 'signup') {
      await signUpWithEmail(displayName, email, password);
    } else {
      await signInWithEmail(email, password);
    }
  };

  const handleCreateLocalProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProfileName.trim()) return;
    createLocalProfile(newProfileName, {
      migrateGuest: guestHasData ? migrateGuest : false,
      avatarColor: newProfileColor,
    });
    setNewProfileName('');
    handleClose();
  };

  const handleExportBackup = () => {
    const payload = exportProgressBackup();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = user.displayName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'pianist';
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `pianorain-${safeName}-${dateStamp}.pianorain.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setBackupMessage({ text: 'Backup downloaded (.pianorain.json).', ok: true });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > MAX_BACKUP_JSON_BYTES) {
        throw new Error('Backup file is too large (maximum size is 2 MB).');
      }
      const text = await file.text();
      importProgressBackup(text, importStrategy);
      setBackupMessage({
        text:
          importStrategy === 'merge'
            ? 'Backup merged into your current progress!'
            : 'Progress replaced from backup file!',
        ok: true,
      });
    } catch (err) {
      setBackupMessage({
        text: err instanceof Error ? err.message : 'Failed to import backup file.',
        ok: false,
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const initials = user.displayName
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div
      onClick={handleClose}
      className="safe-top safe-bottom fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Account and Progress Sync"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-[#131823] shadow-2xl"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-3">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName}
                className="h-9 w-9 rounded-full object-cover ring-2 ring-emerald-500/40"
              />
            ) : (
              <div
                className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold text-slate-950"
                style={{ backgroundColor: user.avatarColor ?? '#10b981' }}
              >
                {initials}
              </div>
            )}
            <div>
              <h2 className="text-sm font-bold text-white">{user.displayName}</h2>
              <p className="text-[11px] text-slate-400">
                {user.provider === 'firebase'
                  ? user.email ?? 'Signed in with Cloud Sync'
                  : user.provider === 'local'
                    ? 'Local Pianist Profile · Saved on this device'
                    : 'Guest Mode · Progress saved in this browser'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close account modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* If already signed in via Firebase, show Cloud Account + Backup panel */}
        {user.provider === 'firebase' ? (
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
            <div className="rounded-xl border border-slate-800 bg-[#0b0e14] p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  {syncStatus === 'offline' ? (
                    <CloudOff className="h-5 w-5 text-amber-400" />
                  ) : (
                    <Cloud
                      className={`h-5 w-5 ${
                        syncStatus === 'error'
                          ? 'text-rose-400'
                          : syncStatus === 'syncing'
                            ? 'animate-pulse text-amber-300'
                            : 'text-emerald-400'
                      }`}
                    />
                  )}
                  <div>
                    <div className="text-xs font-bold text-white">
                      {syncStatus === 'syncing'
                        ? 'Syncing to Cloud…'
                        : syncStatus === 'offline'
                          ? 'Offline (Cached Locally)'
                          : syncStatus === 'error'
                            ? 'Sync Needs Attention'
                            : 'Cloud Sync Active'}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {syncError
                        ? syncError
                        : lastSyncedAt
                          ? `Last synced ${new Date(lastSyncedAt).toLocaleTimeString()}`
                          : 'Synced with Firebase Firestore'}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void forceSyncNow()}
                  disabled={syncStatus === 'syncing'}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                  Sync Now
                </button>
              </div>
            </div>

            {/* Portable Backup Section */}
            <div className="rounded-xl border border-slate-800 bg-[#0b0e14] p-4">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                Portable Backup
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/30 hover:bg-emerald-500/25"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export JSON
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Import JSON
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </div>
              {backupMessage && (
                <p
                  className={`mt-2 text-xs ${
                    backupMessage.ok ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {backupMessage.text}
                </p>
              )}
            </div>

            <div className="flex justify-end border-t border-slate-800 pt-3">
              <button
                type="button"
                onClick={() => void signOut().then(handleClose)}
                disabled={authBusy}
                className="flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Navigation Tabs */}
            <div className="flex shrink-0 border-b border-slate-800 bg-[#0e131d] px-4 pt-2">
              {(
                [
                  { id: 'cloud', label: 'Cloud Sync', icon: Cloud },
                  { id: 'local', label: 'Local Profiles', icon: Users },
                  { id: 'backup', label: 'Backup', icon: HardDrive },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      clearAuthError();
                    }}
                    className={`flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-emerald-400 text-emerald-300'
                        : 'border-transparent text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-5">
              {/* TAB 1: FIREBASE CLOUD SIGN-IN */}
              {tab === 'cloud' && (
                <div className="space-y-4">
                  {!firebaseEnabled ? (
                    <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-100">
                      <div className="flex items-center gap-2 font-bold text-amber-300">
                        <CloudOff className="h-4 w-4" />
                        Firebase Cloud Sync Not Configured Yet
                      </div>
                      <p className="text-amber-100/85">
                        PianoRain is running in <strong>Local-First Mode</strong>. Your progress is safely saved in this browser, and you can create Local Profiles or export JSON backups right now.
                      </p>
                      <div className="rounded-lg border border-amber-500/20 bg-[#0b0e14]/80 p-3 font-mono text-[11px] text-slate-300">
                        <div>1. Copy <span className="text-emerald-300">.env.example</span> to <span className="text-emerald-300">.env</span></div>
                        <div>2. Add your <span className="text-emerald-300">VITE_FIREBASE_*</span> keys</div>
                        <div>3. Enable Google / Email Auth + Firestore &amp; deploy <span className="text-emerald-300">firestore.rules</span></div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab('local')}
                        className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                      >
                        Use Local Profiles Now
                      </button>
                    </div>
                  ) : (
                    <>
                      {guestHasData && (
                        <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-[11px] text-emerald-200">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                          <span>
                            Your Guest progress (XP, streaks, song scores, and practice sessions) will automatically merge into your cloud account when you sign in.
                          </span>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => void signInWithGoogle()}
                        disabled={authBusy}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-slate-900 shadow hover:bg-slate-100 disabled:opacity-50"
                      >
                        <LogIn className="h-4 w-4" />
                        Continue with Google
                      </button>

                      <div className="flex items-center gap-3 text-[10px] uppercase tracking-wider text-slate-500">
                        <div className="h-px flex-1 bg-slate-800" />
                        <span>or email</span>
                        <div className="h-px flex-1 bg-slate-800" />
                      </div>

                      <form onSubmit={handleEmailSubmit} className="space-y-3">
                        {emailFlow === 'signup' && (
                          <div>
                            <label className="mb-1 block text-[11px] font-medium text-slate-300">
                              Display Name
                            </label>
                            <input
                              type="text"
                              value={displayName}
                              onChange={(e) => setDisplayName(e.target.value)}
                              placeholder="e.g. Alex"
                              className="w-full rounded-xl border border-slate-700 bg-[#0b0e14] px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                            />
                          </div>
                        )}

                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-300">
                            Email
                          </label>
                          <input
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="you@example.com"
                            className="w-full rounded-xl border border-slate-700 bg-[#0b0e14] px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                          />
                        </div>

                        {emailFlow !== 'reset' && (
                          <div>
                            <label className="mb-1 block text-[11px] font-medium text-slate-300">
                              Password
                            </label>
                            <input
                              type="password"
                              required
                              minLength={8}
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              placeholder="At least 8 characters"
                              className="w-full rounded-xl border border-slate-700 bg-[#0b0e14] px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                            />
                          </div>
                        )}

                        {authError && (
                          <div className="flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                            <AlertCircle className="h-4 w-4 shrink-0" />
                            <span>{authError}</span>
                          </div>
                        )}

                        {resetSent && (
                          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                            Password reset email sent! Check your inbox.
                          </div>
                        )}

                        <button
                          type="submit"
                          disabled={authBusy}
                          className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                        >
                          {emailFlow === 'signup'
                            ? 'Create Account & Sync'
                            : emailFlow === 'reset'
                              ? 'Send Reset Link'
                              : 'Sign In'}
                        </button>
                      </form>

                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <button
                          type="button"
                          onClick={() => {
                            clearAuthError();
                            setResetSent(false);
                            setEmailFlow(emailFlow === 'signup' ? 'signin' : 'signup');
                          }}
                          className="text-emerald-300 hover:underline"
                        >
                          {emailFlow === 'signup'
                            ? 'Already have an account? Sign in'
                            : 'Need an account? Sign up'}
                        </button>
                        {emailFlow !== 'reset' && (
                          <button
                            type="button"
                            onClick={() => {
                              clearAuthError();
                              setEmailFlow('reset');
                            }}
                            className="hover:text-slate-200 hover:underline"
                          >
                            Forgot password?
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* TAB 2: LOCAL MULTI-PROFILES */}
              {tab === 'local' && (
                <div className="space-y-4">
                  <p className="text-xs text-slate-400">
                    Switch between separate pianists on this device. Each profile tracks its own XP, streaks, song scores, and practice history while sharing your keyboard &amp; mic calibration.
                  </p>

                  {/* Profile List */}
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        selectLocalProfile(null);
                        handleClose();
                      }}
                      className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                        user.isGuest
                          ? 'border-emerald-500/50 bg-emerald-500/10'
                          : 'border-slate-800 bg-[#0b0e14] hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-700 text-[11px] font-bold text-slate-200">
                          GP
                        </div>
                        <div>
                          <div className="text-xs font-bold text-white">Guest Pianist</div>
                          <div className="text-[10px] text-slate-400">Default browser session</div>
                        </div>
                      </div>
                      {user.isGuest && (
                        <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
                          <Check className="h-3.5 w-3.5" /> Active
                        </span>
                      )}
                    </button>

                    {localProfiles.map((profile) => {
                      const active = user.provider === 'local' && user.uid === profile.id;
                      const profInitials = profile.displayName
                        .split(/\s+/)
                        .map((w) => w[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase();
                      return (
                        <div
                          key={profile.id}
                          className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${
                            active
                              ? 'border-emerald-500/50 bg-emerald-500/10'
                              : 'border-slate-800 bg-[#0b0e14]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              selectLocalProfile(profile.id, { migrateGuest: false });
                              handleClose();
                            }}
                            className="flex flex-1 items-center gap-2.5 text-left"
                          >
                            <div
                              className="flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold text-slate-950"
                              style={{ backgroundColor: profile.avatarColor }}
                            >
                              {profInitials}
                            </div>
                            <div>
                              <div className="text-xs font-bold text-white">{profile.displayName}</div>
                              <div className="text-[10px] text-slate-400">Local Profile</div>
                            </div>
                          </button>
                          <div className="flex items-center gap-2">
                            {active ? (
                              <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
                                <Check className="h-3.5 w-3.5" /> Active
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  selectLocalProfile(profile.id, { migrateGuest: false });
                                  handleClose();
                                }}
                                className="rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
                              >
                                Switch
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => deleteLocalProfile(profile.id)}
                              aria-label={`Delete profile ${profile.displayName}`}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Create New Profile Form */}
                  <form
                    onSubmit={handleCreateLocalProfile}
                    className="space-y-3 rounded-xl border border-slate-800 bg-[#0b0e14] p-3.5"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
                      <UserPlus className="h-3.5 w-3.5 text-emerald-400" />
                      Create Local Profile
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newProfileName}
                        onChange={(e) => setNewProfileName(e.target.value)}
                        placeholder="Pianist name (e.g. Maya)"
                        className="flex-1 rounded-lg border border-slate-700 bg-[#131823] px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                      />
                      <button
                        type="submit"
                        disabled={!newProfileName.trim()}
                        className="rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                      >
                        Create
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {PROFILE_AVATAR_COLORS.map((color) => (
                          <button
                            key={color}
                            type="button"
                            onClick={() => setNewProfileColor(color)}
                            aria-label={`Pick color ${color}`}
                            className={`h-5 w-5 rounded-full transition-transform ${
                              newProfileColor === color
                                ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#0b0e14]'
                                : 'opacity-70 hover:opacity-100'
                            }`}
                            style={{ backgroundColor: color }}
                          />
                        ))}
                      </div>
                    </div>

                    {guestHasData && (
                      <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-300">
                        <input
                          type="checkbox"
                          checked={migrateGuest}
                          onChange={(e) => setMigrateGuest(e.target.checked)}
                          className="h-3.5 w-3.5 accent-emerald-500"
                        />
                        <span>Move my current Guest progress into this new profile</span>
                      </label>
                    )}
                  </form>
                </div>
              )}

              {/* TAB 3: PORTABLE BACKUP */}
              {tab === 'backup' && (
                <div className="space-y-4">
                  <p className="text-xs text-slate-400">
                    Export your progress (Daily Path, XP, streaks, song scores, sight-reading stats, Scales &amp; Chords mastery, practice history, and saved studio takes) as a portable JSON file.
                  </p>

                  <div className="rounded-xl border border-slate-800 bg-[#0b0e14] p-4">
                    <div className="mb-2 text-xs font-bold text-white">Export Current Profile</div>
                    <button
                      type="button"
                      onClick={handleExportBackup}
                      className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Backup (.pianorain.json)
                    </button>
                  </div>

                  <div className="space-y-3 rounded-xl border border-slate-800 bg-[#0b0e14] p-4">
                    <div className="text-xs font-bold text-white">Import Backup File</div>
                    <div className="flex gap-2">
                      {(
                        [
                          { id: 'merge', label: 'Merge (Keep Best)' },
                          { id: 'replace', label: 'Replace Current' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setImportStrategy(opt.id)}
                          className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                            importStrategy === opt.id
                              ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                              : 'border border-slate-700 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Choose Backup JSON File
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={handleImportFile}
                      className="hidden"
                    />
                  </div>

                  {backupMessage && (
                    <div
                      className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                        backupMessage.ok
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                          : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                      }`}
                    >
                      {backupMessage.text}
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
