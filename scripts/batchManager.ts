import { execFile, execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { SongGenre } from '../src/music/midiParser';
import {
  buildLibraryWishlistText,
  cleanScoreMetadata,
  parseWishlistText,
} from '../src/music/importers/metadataCleaner';
import {
  parsePackedSongsFromModuleSource,
  removeSongsFromModuleSource,
  upsertSongsIntoModuleSource,
} from '../src/music/importers/musescoreCodegen';
import { parseScoreBytes } from '../src/music/importers/parseScoreFile';
import {
  arrangeScoreToSong,
  inferDefaultArrangeOptions,
  validateSongForLibrary,
} from '../src/music/importers/scoreArranger';
import type {
  ArrangeOptions,
  ParsedScore,
  StagedBatchItem,
  WishlistEntry,
} from '../src/music/importers/scoreTypes';
import { BASE_BUILTIN_SONGS, BUILTIN_SONGS } from '../src/music/songLibrary';

const execFileAsync = promisify(execFile);

export const SUPPORTED_SCORE_EXT_RE = /\.(mxl|musicxml|xml|mscz|mscx|mid|midi)$/i;
const TEMP_DOWNLOAD_EXT_RE = /\.(crdownload|part|tmp|download)$/i;

export interface BatchPaths {
  repoRoot: string;
  inboxDir: string;
  archiveDir: string;
  wishlistFile: string;
  musescoreSongsFile: string;
  downloadsDir: string;
}

export function isWslEnvironment(): boolean {
  if (process.platform !== 'linux') return false;
  if (process.env.WSL_DISTRO_NAME || process.env.WSL_INTEROP) return true;
  try {
    return /microsoft/i.test(fs.readFileSync('/proc/version', 'utf8'));
  } catch {
    return false;
  }
}

function resolveDefaultDownloadsDir(): string {
  if (process.env.PIANORAIN_DOWNLOADS_DIR) {
    return process.env.PIANORAIN_DOWNLOADS_DIR;
  }
  if (isWslEnvironment()) {
    try {
      const winProfile = execFileSync('cmd.exe', ['/c', 'echo', '%USERPROFILE%'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      if (winProfile && !winProfile.includes('%USERPROFILE%')) {
        const wslProfile = execFileSync('wslpath', ['-u', winProfile], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
        }).trim();
        const winDownloads = path.join(wslProfile, 'Downloads');
        if (fs.existsSync(winDownloads)) return winDownloads;
      }
    } catch {
      // Fall back to Linux home Downloads below
    }
  }
  return path.join(os.homedir(), 'Downloads');
}

export function resolveBatchPaths(repoRoot: string): BatchPaths {
  const scoresDir = path.join(repoRoot, 'scores');
  return {
    repoRoot,
    inboxDir: path.join(scoresDir, 'inbox'),
    archiveDir: path.join(scoresDir, 'archive'),
    wishlistFile: path.join(scoresDir, 'wishlist.txt'),
    musescoreSongsFile: path.join(repoRoot, 'src', 'music', 'musescoreSongs.ts'),
    downloadsDir: resolveDefaultDownloadsDir(),
  };
}

export function ensureScoreDirectories(paths: BatchPaths): void {
  fs.mkdirSync(paths.inboxDir, { recursive: true });
  fs.mkdirSync(paths.archiveDir, { recursive: true });
}

export function detectLocalMuseScoreBinary(): string | null {
  const candidates = [
    process.env.MSCORE_PATH,
    'C:\\Program Files\\MuseScore 4\\bin\\MuseScore4.exe',
    'C:\\Program Files\\MuseScore 3\\bin\\MuseScore3.exe',
    ...(isWslEnvironment()
      ? [
          '/mnt/c/Program Files/MuseScore 4/bin/MuseScore4.exe',
          '/mnt/c/Program Files/MuseScore 3/bin/MuseScore3.exe',
        ]
      : []),
    '/Applications/MuseScore 4.app/Contents/MacOS/mscore',
    '/usr/bin/mscore',
  ].filter((c): c is string => Boolean(c));

  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return c;
    } catch {
      // ignore
    }
  }
  return null;
}

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function getOpenUrlCommand(
  url: string,
  platform: NodeJS.Platform = process.platform,
  isWsl: boolean = isWslEnvironment()
): { command: string; args: string[] } {
  if (platform === 'win32') {
    // Use rundll32 ShellExecute directly instead of cmd.exe /c start so '&' in query
    // strings isn't split by cmd.exe and WSL UNC working directories don't interfere.
    return {
      command: 'rundll32.exe',
      args: ['url.dll,FileProtocolHandler', url],
    };
  }
  if (isWsl) {
    const wslRundll = '/mnt/c/Windows/System32/rundll32.exe';
    return {
      command: fs.existsSync(wslRundll) ? wslRundll : 'rundll32.exe',
      args: ['url.dll,FileProtocolHandler', url],
    };
  }
  if (platform === 'darwin') {
    return { command: 'open', args: [url] };
  }
  return { command: 'xdg-open', args: [url] };
}

export function openUrlInBrowser(url: string): boolean {
  if (!isSafeHttpUrl(url)) return false;
  try {
    const isWsl = isWslEnvironment();
    const { command, args } = getOpenUrlCommand(url, process.platform, isWsl);
    const spawnOptions: { detached: boolean; stdio: 'ignore'; cwd?: string } = {
      detached: true,
      stdio: 'ignore',
    };
    if (isWsl && fs.existsSync('/mnt/c')) {
      spawnOptions.cwd = '/mnt/c';
    }
    const child = spawn(command, args, spawnOptions);
    child.on('error', () => {
      // Non-fatal if running in headless environment or launcher binary is unavailable
    });
    child.unref();
    return true;
  } catch {
    // Non-fatal if running in headless environment
    return false;
  }
}

export async function openUrlsInBrowser(
  urls: string[],
  delayMs = 220
): Promise<{ opened: number; urls: string[] }> {
  const validUrls = urls.filter((u): u is string => typeof u === 'string' && isSafeHttpUrl(u));
  let opened = 0;
  for (let i = 0; i < validUrls.length; i++) {
    if (i > 0 && delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    if (openUrlInBrowser(validUrls[i])) {
      opened++;
    }
  }
  return { opened, urls: validUrls };
}

export function buildMuseScoreSearchUrl(
  query: string,
  mode: 'solo-piano' | 'piano-vocal' = 'solo-piano'
): string {
  const encoded = encodeURIComponent(query.trim());
  // MuseScore instrumentation=114 filters strictly to Solo Piano; sort=view_count surfaces proven arrangements first
  if (mode === 'solo-piano') {
    return `https://musescore.com/sheetmusic?text=${encoded}&instrumentation=114&sort=view_count`;
  }
  return `https://musescore.com/sheetmusic?text=${encoded}+piano+vocal&sort=view_count`;
}

export function collectScoreFilesFromTarget(targetPath: string): string[] {
  if (!fs.existsSync(targetPath)) return [];
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) {
    return SUPPORTED_SCORE_EXT_RE.test(targetPath) ? [path.resolve(targetPath)] : [];
  }
  if (stat.isDirectory()) {
    const entries = fs.readdirSync(targetPath, { withFileTypes: true });
    const out: string[] = [];
    for (const entry of entries) {
      if (entry.isFile() && SUPPORTED_SCORE_EXT_RE.test(entry.name)) {
        out.push(path.resolve(targetPath, entry.name));
      }
    }
    return out.sort((a, b) => a.localeCompare(b));
  }
  return [];
}

export function listRecentDownloads(downloadsDir: string, limit = 15): Array<{
  fullPath: string;
  fileName: string;
  mtimeMs: number;
  sizeBytes: number;
}> {
  if (!fs.existsSync(downloadsDir)) return [];
  const entries = fs.readdirSync(downloadsDir, { withFileTypes: true });
  const matches: Array<{
    fullPath: string;
    fileName: string;
    mtimeMs: number;
    sizeBytes: number;
  }> = [];

  for (const e of entries) {
    if (!e.isFile() || !SUPPORTED_SCORE_EXT_RE.test(e.name) || TEMP_DOWNLOAD_EXT_RE.test(e.name)) {
      continue;
    }
    const fullPath = path.join(downloadsDir, e.name);
    try {
      const st = fs.statSync(fullPath);
      if (st.size > 0) {
        matches.push({
          fullPath,
          fileName: e.name,
          mtimeMs: st.mtimeMs,
          sizeBytes: st.size,
        });
      }
    } catch {
      // ignore transient files
    }
  }

  return matches.sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, limit);
}

function hashFileContents(filePath: string): string | null {
  try {
    const buf = fs.readFileSync(filePath);
    return crypto.createHash('sha256').update(buf).digest('hex');
  } catch {
    return null;
  }
}

export class MuseScoreBatchManager {
  readonly paths: BatchPaths;
  readonly mscoreBinary: string | null;
  private items: StagedBatchItem[] = [];
  private stagedSourcePaths = new Set<string>();
  private stagedContentHashes = new Map<string, string>();
  private itemHashes = new Map<string, string>();
  private committedContentHashes = new Set<string>();
  private listeners = new Set<() => void>();
  private defaultGenre: SongGenre;
  private nextSeq = 1;

  constructor(repoRoot: string, defaultGenre: SongGenre = 'pop') {
    this.paths = resolveBatchPaths(repoRoot);
    ensureScoreDirectories(this.paths);
    this.mscoreBinary = detectLocalMuseScoreBinary();
    this.defaultGenre = defaultGenre;
    this.loadArchivedHashes();
  }

  private loadArchivedHashes(): void {
    try {
      for (const f of collectScoreFilesFromTarget(this.paths.archiveDir)) {
        const h = hashFileContents(f);
        if (h) this.committedContentHashes.add(h);
      }
    } catch {
      // ignore archive read issues
    }
  }

  getDownloadStatus(filePath: string): 'staged' | 'imported' | 'new' {
    const resolved = path.resolve(filePath);
    if (this.stagedSourcePaths.has(resolved)) return 'staged';
    const hash = hashFileContents(resolved);
    if (hash) {
      if (this.stagedContentHashes.has(hash)) return 'staged';
      if (this.committedContentHashes.has(hash)) return 'imported';
    }
    return 'new';
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
        // ignore listener errors
      }
    }
  }

  getItems(): StagedBatchItem[] {
    return this.items;
  }

  readWishlistText(): string {
    try {
      if (fs.existsSync(this.paths.wishlistFile)) {
        return fs.readFileSync(this.paths.wishlistFile, 'utf8');
      }
    } catch {
      // ignore
    }
    return '';
  }

  writeWishlistText(text: string): WishlistEntry[] {
    fs.mkdirSync(path.dirname(this.paths.wishlistFile), { recursive: true });
    fs.writeFileSync(this.paths.wishlistFile, text, 'utf8');
    // Re-match any untitled/unmatched items against updated wishlist
    this.notify();
    return parseWishlistText(text);
  }

  getWishlistEntries(): WishlistEntry[] {
    return parseWishlistText(this.readWishlistText());
  }

  /**
   * Populates `scores/wishlist.txt` directly from PianoRain's current `BASE_BUILTIN_SONGS` catalog
   * (optionally filtered to a single genre), tagging every song with `[genre]` and `@target-id`.
   */
  syncWishlistFromCurrentLibrary(filterGenre?: SongGenre): {
    syncedCount: number;
    alreadyUpgradedCount: number;
  } {
    const sourceSongs = filterGenre
      ? BASE_BUILTIN_SONGS.filter((s) => (s.genre ?? 'classical') === filterGenre)
      : BASE_BUILTIN_SONGS;
    const text = buildLibraryWishlistText(sourceSongs);
    this.writeWishlistText(text);
    const upgradedIds = this.getAlreadyUpgradedIds();
    const alreadyUpgradedCount = sourceSongs.filter((s) => upgradedIds.has(s.id)).length;
    return {
      syncedCount: sourceSongs.length,
      alreadyUpgradedCount,
    };
  }

  getAlreadyUpgradedIds(): Set<string> {
    const ids = new Set<string>();
    try {
      if (fs.existsSync(this.paths.musescoreSongsFile)) {
        const src = fs.readFileSync(this.paths.musescoreSongsFile, 'utf8');
        for (const p of parsePackedSongsFromModuleSource(src)) {
          ids.add(p.id);
        }
      }
    } catch {
      // ignore
    }
    return ids;
  }

  getBaseBuiltinMap(): Map<string, { title: string; notesCount: number }> {
    return new Map(
      BASE_BUILTIN_SONGS.map((s) => [s.id, { title: s.title, notesCount: s.notes.length }])
    );
  }

  getExistingLibraryIds(): Set<string> {
    const ids = new Set<string>(BUILTIN_SONGS.map((s) => s.id));
    try {
      if (fs.existsSync(this.paths.musescoreSongsFile)) {
        const src = fs.readFileSync(this.paths.musescoreSongsFile, 'utf8');
        for (const p of parsePackedSongsFromModuleSource(src)) {
          ids.add(p.id);
        }
      }
    } catch {
      // ignore
    }
    return ids;
  }

  private getStagedIds(excludeStagingId?: string): Set<string> {
    const ids = new Set<string>();
    for (const item of this.items) {
      if (item.stagingId !== excludeStagingId) {
        ids.add(item.song.id);
      }
    }
    return ids;
  }

  private async parseWithOptionalMscoreFallback(
    filePath: string,
    expandRepeats: boolean
  ): Promise<ParsedScore> {
    const rawBuf = fs.readFileSync(filePath);
    const bytes = new Uint8Array(rawBuf.buffer, rawBuf.byteOffset, rawBuf.byteLength);
    const fileName = path.basename(filePath);

    try {
      return await parseScoreBytes(bytes, fileName, { expandRepeats });
    } catch (primaryErr) {
      if (/\.mscz$/i.test(fileName) && this.mscoreBinary) {
        const tempMxl = path.join(
          os.tmpdir(),
          `pianorain_mscore_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.mxl`
        );
        try {
          let outArg = tempMxl;
          let inArg = filePath;
          if (isWslEnvironment() && this.mscoreBinary.toLowerCase().endsWith('.exe')) {
            outArg = execFileSync('wslpath', ['-w', tempMxl], { encoding: 'utf8' }).trim();
            inArg = execFileSync('wslpath', ['-w', filePath], { encoding: 'utf8' }).trim();
          }
          await execFileAsync(this.mscoreBinary, ['-o', outArg, inArg], { timeout: 25000 });
          const mxlBuf = fs.readFileSync(tempMxl);
          const mxlBytes = new Uint8Array(mxlBuf.buffer, mxlBuf.byteOffset, mxlBuf.byteLength);
          return await parseScoreBytes(mxlBytes, fileName.replace(/\.mscz$/i, '.mxl'), {
            expandRepeats,
          });
        } finally {
          try {
            if (fs.existsSync(tempMxl)) fs.unlinkSync(tempMxl);
          } catch {
            // ignore
          }
        }
      }
      throw primaryErr;
    }
  }

  async stageFile(filePath: string): Promise<StagedBatchItem | null> {
    const resolved = path.resolve(filePath);
    if (this.stagedSourcePaths.has(resolved)) {
      return this.items.find((x) => x.sourcePath === resolved) ?? null;
    }
    if (!fs.existsSync(resolved)) return null;

    // Deduplicate by exact file content hash so copies in Downloads + scores/inbox never double-stage
    const contentHash = hashFileContents(resolved);
    if (contentHash) {
      const existingStagingId = this.stagedContentHashes.get(contentHash);
      if (existingStagingId) {
        const existingItem = this.items.find((x) => x.stagingId === existingStagingId);
        if (existingItem) {
          this.stagedSourcePaths.add(resolved);
          return existingItem;
        }
        this.stagedContentHashes.delete(contentHash);
      }
    }

    const wishlist = this.getWishlistEntries();
    const existingBuiltinIds = this.getExistingLibraryIds();
    const stagedIds = this.getStagedIds();

    const parsed = await this.parseWithOptionalMscoreFallback(resolved, true);
    const { options, matchedWishlist } = inferDefaultArrangeOptions(parsed, {
      defaultGenre: this.defaultGenre,
      wishlist,
      existingIds: existingBuiltinIds,
      stagedBatchIds: stagedIds,
    });

    const song = arrangeScoreToSong(parsed, options);
    const validation = validateSongForLibrary(song, existingBuiltinIds);
    const stagingId = `stage_${this.nextSeq++}`;

    const item: StagedBatchItem = {
      stagingId,
      sourcePath: resolved,
      fileName: path.basename(resolved),
      addedAt: Date.now(),
      selected: validation.valid,
      parsed,
      options,
      song,
      validation,
      ...(matchedWishlist ? { matchedWishlist } : {}),
      duplicateExistingId: existingBuiltinIds.has(song.id),
    };

    this.stagedSourcePaths.add(resolved);
    if (contentHash) {
      this.stagedContentHashes.set(contentHash, stagingId);
      this.itemHashes.set(stagingId, contentHash);
    }
    this.items.push(item);
    this.notify();
    return item;
  }

  async stageInboxFiles(): Promise<StagedBatchItem[]> {
    const files = collectScoreFilesFromTarget(this.paths.inboxDir);
    const added: StagedBatchItem[] = [];
    for (const f of files) {
      try {
        const item = await this.stageFile(f);
        if (item) added.push(item);
      } catch (err) {
        console.warn(
          `[MuseScore Import] Skipped "${path.basename(f)}": ${
            err instanceof Error ? err.message : String(err)
          }`
        );
      }
    }
    return added;
  }

  async updateItem(
    stagingId: string,
    patch: Partial<ArrangeOptions> & { selected?: boolean }
  ): Promise<StagedBatchItem | null> {
    const idx = this.items.findIndex((i) => i.stagingId === stagingId);
    if (idx < 0) return null;

    const current = this.items[idx];
    const nextExpandRepeats = patch.expandRepeats ?? current.options.expandRepeats;

    let parsed = current.parsed;
    if (nextExpandRepeats !== current.options.expandRepeats && fs.existsSync(current.sourcePath)) {
      parsed = await this.parseWithOptionalMscoreFallback(current.sourcePath, nextExpandRepeats);
    }

    const nextOptions: ArrangeOptions = {
      ...current.options,
      ...patch,
      staffAssignments: patch.staffAssignments
        ? { ...patch.staffAssignments }
        : current.options.staffAssignments,
      mergeVocalPartIds: patch.mergeVocalPartIds
        ? [...patch.mergeVocalPartIds]
        : current.options.mergeVocalPartIds,
    };

    // If genre or title changed without an explicit custom ID in this patch, refresh slug cleanly
    // (unless this item was matched to an explicit @targetId in the library wishlist and title wasn't edited)
    if ((patch.genre || patch.title) && patch.id === undefined) {
      const keepTargetId =
        !patch.title &&
        current.matchedWishlist?.targetId &&
        current.song.id === current.matchedWishlist.targetId;
      if (!keepTargetId) {
        const existingIds = this.getExistingLibraryIds();
        const stagedIds = this.getStagedIds(stagingId);
        const cleaned = cleanScoreMetadata({
          fileName: current.fileName,
          rawTitle: nextOptions.title ?? parsed.title,
          rawComposer: nextOptions.composer ?? parsed.composer,
          defaultGenre: nextOptions.genre ?? this.defaultGenre,
          existingIds,
          stagedBatchIds: stagedIds,
        });
        nextOptions.id = cleaned.id;
      }
    }

    const existingBuiltinIds = this.getExistingLibraryIds();
    const song = arrangeScoreToSong(parsed, nextOptions);
    const validation = validateSongForLibrary(song, existingBuiltinIds);
    const selected =
      patch.selected !== undefined
        ? patch.selected
        : current.selected && validation.valid
          ? true
          : validation.valid && !current.validation.valid
            ? true
            : current.selected;

    const updated: StagedBatchItem = {
      ...current,
      parsed,
      options: nextOptions,
      song,
      validation,
      selected,
      duplicateExistingId: existingBuiltinIds.has(song.id),
    };

    this.items[idx] = updated;
    this.notify();
    return updated;
  }

  async bulkSetGenre(genre: SongGenre): Promise<void> {
    this.defaultGenre = genre;
    for (const item of [...this.items]) {
      await this.updateItem(item.stagingId, { genre });
    }
  }

  removeItemFromStaging(stagingId: string): boolean {
    const idx = this.items.findIndex((i) => i.stagingId === stagingId);
    if (idx < 0) return false;
    const [removed] = this.items.splice(idx, 1);
    this.stagedSourcePaths.delete(removed.sourcePath);
    const hash = this.itemHashes.get(stagingId);
    if (hash) {
      this.stagedContentHashes.delete(hash);
      this.itemHashes.delete(stagingId);
    }
    this.notify();
    return true;
  }

  commitSelected(options?: {
    allowInvalid?: boolean;
    archiveSourceFiles?: boolean;
  }): {
    committedSongs: StagedBatchItem[];
    added: number;
    updated: number;
    totalInLibrary: number;
  } {
    const allowInvalid = options?.allowInvalid ?? false;
    const archiveSourceFiles = options?.archiveSourceFiles ?? true;

    const chosen = this.items.filter(
      (i) => i.selected && (allowInvalid || i.validation.valid)
    );
    if (chosen.length === 0) {
      const currentSrc = fs.readFileSync(this.paths.musescoreSongsFile, 'utf8');
      return {
        committedSongs: [],
        added: 0,
        updated: 0,
        totalInLibrary: parsePackedSongsFromModuleSource(currentSrc).length,
      };
    }

    const sourceText = fs.readFileSync(this.paths.musescoreSongsFile, 'utf8');
    const result = upsertSongsIntoModuleSource(
      sourceText,
      chosen.map((c) => c.song)
    );
    fs.writeFileSync(this.paths.musescoreSongsFile, result.nextSource, 'utf8');

    // Archive raw score files that lived inside `scores/inbox/` so the inbox stays clean
    if (archiveSourceFiles) {
      const inboxPrefix = path.resolve(this.paths.inboxDir).toLowerCase();
      for (const item of chosen) {
        const srcResolved = path.resolve(item.sourcePath);
        if (
          srcResolved.toLowerCase().startsWith(inboxPrefix) &&
          fs.existsSync(srcResolved)
        ) {
          const destName = `${Date.now()}_${path.basename(srcResolved)}`;
          const destPath = path.join(this.paths.archiveDir, destName);
          try {
            fs.renameSync(srcResolved, destPath);
          } catch {
            // ignore cross-volume or locked-file rename issues
          }
        }
      }
    }

    const committedIds = new Set(chosen.map((c) => c.stagingId));
    for (const c of chosen) {
      this.stagedSourcePaths.delete(c.sourcePath);
      const hash = this.itemHashes.get(c.stagingId);
      if (hash) {
        this.stagedContentHashes.delete(hash);
        this.itemHashes.delete(c.stagingId);
        this.committedContentHashes.add(hash);
      }
    }
    this.items = this.items.filter((i) => !committedIds.has(i.stagingId));
    this.notify();

    return {
      committedSongs: chosen,
      added: result.added,
      updated: result.updated,
      totalInLibrary: result.total,
    };
  }

  /**
   * Watches both `scores/inbox/` and `~/Downloads` in the background during a download spree.
   * Any newly finished `.mxl`, `.mscz`, `.musicxml`, or `.mid` in `~/Downloads` is automatically
   * copied into `scores/inbox/` and staged within ~1 second!
   */
  startDownloadWatcher(options?: {
    watchDownloadsDir?: boolean;
    onStaged?: (item: StagedBatchItem) => void;
    onError?: (fileName: string, err: unknown) => void;
  }): () => void {
    const watchDownloads = options?.watchDownloadsDir ?? true;
    const startedAtMs = Date.now() - 1500;
    const seenDownloads = new Set<string>();
    const pendingSizes = new Map<string, number>();

    // Snapshot pre-existing files in ~/Downloads so we only auto-grab NEW downloads during this session
    if (watchDownloads && fs.existsSync(this.paths.downloadsDir)) {
      for (const entry of fs.readdirSync(this.paths.downloadsDir)) {
        seenDownloads.add(path.join(this.paths.downloadsDir, entry));
      }
    }

    let busy = false;
    const tick = async () => {
      if (busy) return;
      busy = true;
      try {
        // 1. Check ~/Downloads for newly completed MuseScore files
        if (watchDownloads && fs.existsSync(this.paths.downloadsDir)) {
          const dlEntries = fs.readdirSync(this.paths.downloadsDir, { withFileTypes: true });
          for (const e of dlEntries) {
            if (!e.isFile() || TEMP_DOWNLOAD_EXT_RE.test(e.name) || !SUPPORTED_SCORE_EXT_RE.test(e.name)) {
              continue;
            }
            const fullDlPath = path.join(this.paths.downloadsDir, e.name);
            if (seenDownloads.has(fullDlPath)) continue;

            let stat: fs.Stats;
            try {
              stat = fs.statSync(fullDlPath);
            } catch {
              continue;
            }
            if (stat.mtimeMs < startedAtMs || stat.size <= 0) {
              seenDownloads.add(fullDlPath);
              continue;
            }

            // Wait for file size to stabilize across 2 ticks so large downloads aren't read mid-write
            const prevSize = pendingSizes.get(fullDlPath);
            if (prevSize === undefined || prevSize !== stat.size) {
              pendingSizes.set(fullDlPath, stat.size);
              continue;
            }

            pendingSizes.delete(fullDlPath);
            seenDownloads.add(fullDlPath);

            // Skip copying if this exact file content is already staged or present in scores/inbox/
            const dlHash = hashFileContents(fullDlPath);
            if (dlHash && this.stagedContentHashes.has(dlHash)) {
              this.stagedSourcePaths.add(path.resolve(fullDlPath));
              continue;
            }
            const existingInboxCopy = collectScoreFilesFromTarget(this.paths.inboxDir).find(
              (f) => dlHash && hashFileContents(f) === dlHash
            );
            if (existingInboxCopy) {
              try {
                const staged = await this.stageFile(existingInboxCopy);
                if (staged) options?.onStaged?.(staged);
              } catch (err) {
                options?.onError?.(e.name, err);
              }
              continue;
            }

            // Copy into `scores/inbox/` and stage immediately
            const safeInboxTarget = path.join(
              this.paths.inboxDir,
              fs.existsSync(path.join(this.paths.inboxDir, e.name))
                ? `${Date.now()}_${e.name}`
                : e.name
            );
            try {
              fs.copyFileSync(fullDlPath, safeInboxTarget);
              const staged = await this.stageFile(safeInboxTarget);
              if (staged) {
                this.stagedSourcePaths.add(path.resolve(fullDlPath));
                options?.onStaged?.(staged);
              }
            } catch (err) {
              options?.onError?.(e.name, err);
            }
          }
        }

        // 2. Check `scores/inbox/` for any files dropped directly into the inbox folder
        const inboxFiles = collectScoreFilesFromTarget(this.paths.inboxDir);
        for (const f of inboxFiles) {
          if (this.stagedSourcePaths.has(f)) continue;
          let stat: fs.Stats;
          try {
            stat = fs.statSync(f);
          } catch {
            continue;
          }
          if (stat.size <= 0) continue;
          const prevSize = pendingSizes.get(f);
          if (prevSize === undefined || prevSize !== stat.size) {
            pendingSizes.set(f, stat.size);
            continue;
          }
          pendingSizes.delete(f);
          try {
            const staged = await this.stageFile(f);
            if (staged) options?.onStaged?.(staged);
          } catch (err) {
            options?.onError?.(path.basename(f), err);
          }
        }
      } finally {
        busy = false;
      }
    };

    const timer = setInterval(() => {
      void tick();
    }, 850);

    return () => clearInterval(timer);
  }
}

export function listInstalledMuseScoreSongs(musescoreSongsFile: string) {
  if (!fs.existsSync(musescoreSongsFile)) return [];
  const src = fs.readFileSync(musescoreSongsFile, 'utf8');
  return parsePackedSongsFromModuleSource(src);
}

export function removeInstalledMuseScoreSongs(musescoreSongsFile: string, ids: string[]) {
  const src = fs.readFileSync(musescoreSongsFile, 'utf8');
  const res = removeSongsFromModuleSource(src, ids);
  fs.writeFileSync(musescoreSongsFile, res.nextSource, 'utf8');
  return res;
}
