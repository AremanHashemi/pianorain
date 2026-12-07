import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import type { SongDifficulty, SongGenre } from '../src/music/midiParser';
import { midiToNoteName } from '../src/music/notes';
import type { HandAssignmentMode, StagedBatchItem } from '../src/music/importers/scoreTypes';
import {
  buildMuseScoreSearchUrl,
  collectScoreFilesFromTarget,
  listInstalledMuseScoreSongs,
  listRecentDownloads,
  MuseScoreBatchManager,
  openUrlInBrowser,
  removeInstalledMuseScoreSongs,
} from './batchManager';
import { startBatchReviewServer } from './batchReviewServer';

const VALID_GENRES: SongGenre[] = [
  'pop',
  'classic-rock',
  'cinematic',
  'video-game',
  'classical',
  'traditional',
];

const VALID_DIFFICULTIES: SongDifficulty[] = [
  'beginner',
  'early',
  'intermediate',
  'advanced',
];

function pad(text: string, width: number): string {
  const truncated = text.length > width ? `${text.slice(0, Math.max(1, width - 1))}…` : text;
  return truncated.padEnd(width, ' ');
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function printBatchTable(items: StagedBatchItem[]): void {
  console.log('\n═══════════════════════════════════════════════════════════════════════════════════════════════════════════');
  console.log('  PIANORAIN · MUSESCORE BATCH STAGING QUEUE');
  console.log('───────────────────────────────────────────────────────────────────────────────────────────────────────────');
  console.log(
    `  ${pad('#', 3)} ${pad('Sel', 4)} ${pad('Status', 9)} ${pad('Title', 26)} ${pad(
      'Artist / Composer',
      20
    )} ${pad('Genre', 12)} ${pad('Diff', 7)} ${pad('BPM', 4)} ${pad('RH / LH', 12)} Arrangement`
  );
  console.log('───────────────────────────────────────────────────────────────────────────────────────────────────────────');

  items.forEach((item, idx) => {
    const sel = item.selected ? '[x]' : '[ ]';
    const voc = item.options.mergeVocalPartIds.length > 0;
    const status = !item.validation.valid
      ? '⚠ CHECK'
      : voc
        ? '★ VOC→RH'
        : '✓ READY';
    const st = item.validation.stats;
    const rhLh = `${st.rightHandNotes}/${st.leftHandNotes}`;
    const span =
      st.totalNotes > 0
        ? `${midiToNoteName(st.minMidi)}-${midiToNoteName(st.maxMidi)} (${formatDuration(
            st.durationSec
          )})`
        : 'empty';

    console.log(
      `  ${pad(String(idx + 1), 3)} ${pad(sel, 4)} ${pad(status, 9)} ${pad(
        item.song.title,
        26
      )} ${pad(item.song.composer, 20)} ${pad(item.song.genre ?? 'pop', 12)} ${pad(
        item.song.difficulty.slice(0, 5),
        7
      )} ${pad(String(item.song.bpm), 4)} ${pad(rhLh, 12)} ${span}`
    );
    if (!item.validation.valid) {
      console.log(`       ↳ ⚠ ${item.validation.errors.join(' | ')}`);
    }
  });

  const readySelected = items.filter((i) => i.selected && i.validation.valid).length;
  const flagged = items.filter((i) => !i.validation.valid).length;
  console.log('───────────────────────────────────────────────────────────────────────────────────────────────────────────');
  console.log(
    `  ${readySelected} ready & selected to import` +
      (flagged > 0 ? ` · ${flagged} flagged (unselected by default)` : '')
  );
  console.log('═══════════════════════════════════════════════════════════════════════════════════════════════════════════');
}

async function inspectSingleItem(
  rl: readline.Interface,
  manager: MuseScoreBatchManager,
  stagingId: string
): Promise<void> {
  while (true) {
    const item = manager.getItems().find((i) => i.stagingId === stagingId);
    if (!item) return;

    const st = item.validation.stats;
    const vocalParts = item.parsed.parts.filter(
      (p) => !p.isPercussion && (p.role === 'vocal' || p.role === 'melody') && p.notes.length > 0
    );
    const vocalOn = item.options.mergeVocalPartIds.length > 0;

    console.log('\n┌─────────────────────────────────────────────────────────────────────────────┐');
    console.log(`│  PART & METADATA INSPECTOR: ${pad(item.fileName, 47)} │`);
    console.log('└─────────────────────────────────────────────────────────────────────────────┘');
    console.log(`  Title / ID   : ${item.song.title}  (id: ${item.song.id})`);
    console.log(`  Composer     : ${item.song.composer}`);
    console.log(`  Genre / Diff : ${item.song.genre} · ${item.song.difficulty}`);
    console.log(
      `  Tempo / Time : ${item.song.bpm} BPM${
        item.parsed.hasTempoChanges ? ' (multi-tempo curve preserved)' : ''
      } · ${item.song.timeSignature[0]}/${item.song.timeSignature[1]} · ${formatDuration(
        st.durationSec
      )}`
    );
    console.log(
      `  Notes & Span : ${st.totalNotes} total (RH: ${st.rightHandNotes}, LH: ${
        st.leftHandNotes
      }) · ${midiToNoteName(st.minMidi)}–${midiToNoteName(st.maxMidi)}`
    );
    console.log(
      `  Options      : Auto-Fingering=${item.options.autoFingering ? 'ON' : 'OFF'} · Expand-Repeats=${
        item.options.expandRepeats ? 'ON' : 'OFF'
      } · Transpose=${item.options.transposeSemitones >= 0 ? '+' : ''}${
        item.options.transposeSemitones
      } st`
    );
    console.log('  Parts & Staves:');
    for (const p of item.parsed.parts) {
      for (let s = 1; s <= Math.max(1, p.staves); s++) {
        const key = `${p.id}:${s}`;
        const assigned = item.options.staffAssignments[key] ?? 'exclude';
        const staffCount = p.notes.filter((n) => n.staff === s).length;
        const isMergedVocal = item.options.mergeVocalPartIds.includes(p.id);
        console.log(
          `    • [${key}] ${pad(p.name, 22)} (${p.role}, ${staffCount} notes) → ${
            isMergedVocal ? 'MERGED VOCAL → RH' : assigned.toUpperCase()
          }`
        );
      }
    }
    if (item.validation.errors.length > 0) {
      console.log(`  ⚠ Validation : ${item.validation.errors.join(' | ')}`);
    } else {
      console.log('  ✓ Validation : Passes all PianoRain BUILTIN_SONGS checks');
    }

    console.log('\n  Commands:');
    console.log('    [Enter/b] Back to Batch Table     [x] Toggle Selected (' + (item.selected ? 'ON' : 'OFF') + ')');
    if (vocalParts.length > 0) {
      console.log(`    [v] Toggle Merge Vocal Melody → RH (currently ${vocalOn ? 'ON' : 'OFF'})`);
    }
    console.log('    [p] Remap Part/Staff Hands        [m] Edit Title / Artist / Genre / Diff / BPM');
    console.log('    [f] Toggle Auto-Fingering         [r] Toggle Repeat Expansion');
    console.log('    [t] Transpose Semitones');

    const ans = (await rl.question('\n  Inspector choice: ')).trim().toLowerCase();
    if (!ans || ans === 'b') {
      return;
    }
    if (ans === 'x') {
      await manager.updateItem(stagingId, { selected: !item.selected });
    } else if (ans === 'v' && vocalParts.length > 0) {
      await manager.updateItem(stagingId, {
        mergeVocalPartIds: vocalOn ? [] : vocalParts.map((p) => p.id),
      });
    } else if (ans === 'f') {
      await manager.updateItem(stagingId, { autoFingering: !item.options.autoFingering });
    } else if (ans === 'r') {
      await manager.updateItem(stagingId, { expandRepeats: !item.options.expandRepeats });
    } else if (ans === 't') {
      const stRaw = (await rl.question('  Semitones to transpose (e.g. -2, 0, +3): ')).trim();
      const semi = parseInt(stRaw, 10);
      if (Number.isFinite(semi) && semi >= -24 && semi <= 24) {
        await manager.updateItem(stagingId, { transposeSemitones: semi });
      }
    } else if (ans === 'p') {
      const nextMap: Record<string, HandAssignmentMode> = { ...item.options.staffAssignments };
      for (const p of item.parsed.parts) {
        if (p.isPercussion) continue;
        for (let s = 1; s <= Math.max(1, p.staves); s++) {
          const key = `${p.id}:${s}`;
          const cur = nextMap[key] ?? 'exclude';
          const choice = (
            await rl.question(
              `    Assign [${key}] "${p.name}" Staff ${s} (r=right, l=left, a=auto-viterbi, e=exclude) [${cur}]: `
            )
          )
            .trim()
            .toLowerCase();
          if (choice === 'r' || choice === 'right') nextMap[key] = 'right';
          else if (choice === 'l' || choice === 'left') nextMap[key] = 'left';
          else if (choice === 'a' || choice === 'auto') nextMap[key] = 'auto';
          else if (choice === 'e' || choice === 'exclude') nextMap[key] = 'exclude';
        }
      }
      await manager.updateItem(stagingId, { staffAssignments: nextMap });
    } else if (ans === 'm') {
      const nextTitle = (await rl.question(`  Title [${item.song.title}]: `)).trim();
      const nextComp = (await rl.question(`  Artist/Composer [${item.song.composer}]: `)).trim();
      const nextGenreRaw = (
        await rl.question(`  Genre (${VALID_GENRES.join('/')}) [${item.song.genre}]: `)
      )
        .trim()
        .toLowerCase();
      const nextDiffRaw = (
        await rl.question(
          `  Difficulty (${VALID_DIFFICULTIES.join('/')}) [${item.song.difficulty}]: `
        )
      )
        .trim()
        .toLowerCase();
      const nextBpmRaw = (await rl.question(`  BPM [${item.song.bpm}]: `)).trim();
      const nextIdRaw = (await rl.question(`  Song ID [auto / ${item.song.id}]: `)).trim();

      await manager.updateItem(stagingId, {
        ...(nextTitle ? { title: nextTitle } : {}),
        ...(nextComp ? { composer: nextComp } : {}),
        ...(VALID_GENRES.includes(nextGenreRaw as SongGenre)
          ? { genre: nextGenreRaw as SongGenre }
          : {}),
        ...(VALID_DIFFICULTIES.includes(nextDiffRaw as SongDifficulty)
          ? { difficulty: nextDiffRaw as SongDifficulty }
          : {}),
        ...(nextBpmRaw && Number.isFinite(Number(nextBpmRaw))
          ? { bpmOverride: Number(nextBpmRaw) }
          : {}),
        ...(nextIdRaw ? { id: nextIdRaw } : {}),
      });
    }
  }
}

interface ParsedCliArgs {
  batchUi: boolean;
  syncLibrary: boolean;
  openNextCount: number;
  yes: boolean;
  list: boolean;
  removeIds: string[];
  findQueries: string[];
  genre: SongGenre;
  genreExplicit: boolean;
  targets: string[];
  port?: number;
}

export function parseCliArgs(argv: string[]): ParsedCliArgs {
  const out: ParsedCliArgs = {
    batchUi: false,
    syncLibrary: false,
    openNextCount: 0,
    yes: false,
    list: false,
    removeIds: [],
    findQueries: [],
    genre: 'pop',
    genreExplicit: false,
    targets: [],
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--batch-ui' || arg === '--ui' || arg === '-b') {
      out.batchUi = true;
    } else if (arg === '--sync-library' || arg === '--library') {
      out.syncLibrary = true;
    } else if (arg === '--open-next') {
      const n = parseInt(argv[++i] ?? '5', 10);
      out.openNextCount = Number.isFinite(n) && n > 0 ? Math.min(n, 20) : 5;
    } else if (arg === '--yes' || arg === '-y') {
      out.yes = true;
    } else if (arg === '--list' || arg === '-l') {
      out.list = true;
    } else if (arg === '--remove' || arg === '--delete') {
      const val = argv[++i] ?? '';
      out.removeIds.push(
        ...val
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      );
    } else if (arg === '--find' || arg === '-f') {
      const val = argv[++i] ?? '';
      if (val) out.findQueries.push(val);
    } else if (arg === '--genre' || arg === '-g') {
      const val = (argv[++i] ?? '').toLowerCase() as SongGenre;
      if (VALID_GENRES.includes(val)) {
        out.genre = val;
        out.genreExplicit = true;
      }
    } else if (arg === '--port') {
      const p = parseInt(argv[++i] ?? '', 10);
      if (Number.isFinite(p) && p > 0) out.port = p;
    } else if (!arg.startsWith('-')) {
      out.targets.push(arg);
    }
  }

  return out;
}

export async function runCli(argv: string[], explicitRepoRoot?: string): Promise<void> {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = explicitRepoRoot ?? path.resolve(__dirname, '..');
  const args = parseCliArgs(argv);
  const manager = new MuseScoreBatchManager(repoRoot, args.genre);

  // 1. --list
  if (args.list) {
    const installed = listInstalledMuseScoreSongs(manager.paths.musescoreSongsFile);
    if (installed.length === 0) {
      console.log('No imported MuseScore songs in src/music/musescoreSongs.ts yet.');
      return;
    }
    console.log(`\nInstalled MuseScore Songs (${installed.length}):`);
    for (const s of installed) {
      console.log(
        `  • ${pad(s.id, 30)} | ${pad(s.title, 28)} | ${pad(s.composer, 20)} | ${s.genre} · ${
          s.difficulty
        } · ${s.notes.length} notes`
      );
    }
    return;
  }

  // 2. --remove <id1,id2>
  if (args.removeIds.length > 0) {
    const res = removeInstalledMuseScoreSongs(manager.paths.musescoreSongsFile, args.removeIds);
    console.log(
      `Removed ${res.removed.length} song(s) (${res.removed.join(', ') || 'none matched'}). ${
        res.total
      } song(s) remain in musescoreSongs.ts.`
    );
    return;
  }

  // 2b. --sync-library: Populate scores/wishlist.txt from current BASE_BUILTIN_SONGS
  if (args.syncLibrary) {
    const filterGenre = args.genreExplicit ? args.genre : undefined;
    const syncInfo = manager.syncWishlistFromCurrentLibrary(filterGenre);
    console.log(
      `✓ Synced ${syncInfo.syncedCount} built-in library song(s)${
        filterGenre ? ` [genre=${filterGenre}]` : ''
      } into scores/wishlist.txt (${syncInfo.alreadyUpgradedCount} already upgraded in musescoreSongs.ts).`
    );
    if (!args.batchUi && !args.yes && args.openNextCount === 0 && args.targets.length === 0 && args.findQueries.length === 0) {
      return;
    }
  }

  if (args.openNextCount > 0) {
    const upgraded = manager.getAlreadyUpgradedIds();
    const pending = manager
      .getWishlistEntries()
      .filter((w) => !w.targetId || !upgraded.has(w.targetId))
      .slice(0, args.openNextCount);
    for (const w of pending) {
      const u = buildMuseScoreSearchUrl(w.searchQuery, 'solo-piano');
      console.log(`Opening MuseScore search [${w.targetId ?? w.title}]: ${u}`);
      openUrlInBrowser(u);
    }
  }
  // Stage any existing inbox files + explicitly passed target paths
  await manager.stageInboxFiles();
  for (const target of args.targets) {
    const files = collectScoreFilesFromTarget(path.resolve(target));
    for (const f of files) {
      await manager.stageFile(f);
    }
  }

  // Open any `--find` queries on MuseScore (Solo Piano, sorted by popularity)
  for (const q of args.findQueries) {
    const searchUrl = buildMuseScoreSearchUrl(q, 'solo-piano');
    console.log(`Opening MuseScore Solo Piano search: ${searchUrl}`);
    openUrlInBrowser(searchUrl);
  }

  // 3. --batch-ui: Launch live ~/Downloads watcher + Visual Browser Batch Staging Desk
  if (args.batchUi) {
    const stopWatcher = manager.startDownloadWatcher({
      onStaged: (item) => {
        console.log(
          `  + [Auto-Staged] ${item.song.title} — ${item.song.composer} (${item.song.notes.length} notes · ${
            item.validation.valid ? '✓ Ready' : '⚠ Check'
          })`
        );
      },
      onError: (name, err) => {
        console.warn(`  ! Could not parse "${name}": ${err instanceof Error ? err.message : err}`);
      },
    });

    const server = await startBatchReviewServer(manager, { port: args.port });
    console.log('\n═══════════════════════════════════════════════════════════════════════════');
    console.log('  PIANORAIN · MUSESCORE BATCH STAGING DESK RUNNING');
    console.log(`  URL           : ${server.url}`);
    console.log(`  Watching Live : ${manager.paths.downloadsDir}`);
    console.log(`                  ${manager.paths.inboxDir}`);
    console.log('  Press Ctrl+C when finished importing your batch.');
    console.log('═══════════════════════════════════════════════════════════════════════════\n');

    await new Promise<void>((resolve) => {
      const shutdown = () => {
        stopWatcher();
        void server.close().then(resolve);
      };
      process.once('SIGINT', shutdown);
      process.once('SIGTERM', shutdown);
    });
    return;
  }

  // 4. --yes: Headless zero-prompt batch import
  if (args.yes) {
    const result = manager.commitSelected();
    console.log(
      `Batch imported ${result.committedSongs.length} valid song(s) (${result.added} added, ${result.updated} updated; ${result.totalInLibrary} total in musescoreSongs.ts).`
    );
    return;
  }

  // 5. Interactive Terminal Batch Workflow
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  let stopWatcher: (() => void) | null = null;

  try {
    // If `--find` was passed or queue is empty, start live watcher and offer quick discovery choices
    if (manager.getItems().length === 0 || args.findQueries.length > 0) {
      stopWatcher = manager.startDownloadWatcher({
        onStaged: (item) => {
          console.log(
            `\n  ✓ Caught download: "${item.fileName}" → ${item.song.title} (${item.song.composer}) [${item.song.notes.length} notes]`
          );
        },
      });
    }

    if (manager.getItems().length === 0) {
      const recent = listRecentDownloads(manager.paths.downloadsDir, 10);
      console.log('\nNo score files queued in scores/inbox/ yet.');
      if (recent.length > 0) {
        console.log('\nRecent score files found in ~/Downloads:');
        recent.forEach((d, idx) => {
          console.log(`  [${idx + 1}] ${d.fileName} (${Math.max(1, Math.round(d.sizeBytes / 1024))} KB)`);
        });
      }
      console.log('\nOptions:');
      if (recent.length > 0) {
        console.log('  [1..N / all] Stage file(s) from ~/Downloads (e.g. "1,2,3" or "all")');
      }
      console.log('  [u] Open Visual Browser Batch Staging Desk (recommended for many downloads)');
      console.log('  [s] Search MuseScore.com in browser & catch downloads live');
      console.log('  [Enter] Continue once you finish downloading in your browser');
      console.log('  [q] Quit');

      const pick = (await rl.question('\nChoice: ')).trim();
      if (pick.toLowerCase() === 'q') return;

      if (pick.toLowerCase() === 'u') {
        rl.close();
        if (stopWatcher) stopWatcher();
        await runCli([...argv, '--batch-ui']);
        return;
      } else if (pick.toLowerCase() === 's') {
        const q = (await rl.question('Search query (e.g. "Coldplay Clocks"): ')).trim();
        if (q) {
          openUrlInBrowser(buildMuseScoreSearchUrl(q, 'solo-piano'));
        }
        await rl.question(
          'Watching ~/Downloads live — download as many scores as you want, then press Enter here to review the batch…'
        );
      } else if (pick.toLowerCase() === 'all' && recent.length > 0) {
        for (const d of recent) await manager.stageFile(d.fullPath);
      } else if (/^[\d,\s]+$/.test(pick) && pick.length > 0 && recent.length > 0) {
        const nums = pick
          .split(/[,\s]+/)
          .map((n) => parseInt(n, 10) - 1)
          .filter((i) => i >= 0 && i < recent.length);
        for (const i of nums) await manager.stageFile(recent[i].fullPath);
      }
    } else if (args.findQueries.length > 0) {
      await rl.question(
        '\nWatching ~/Downloads live — download your score(s) in the browser, then press Enter to review the batch…'
      );
    }

    // Unified Terminal Batch Staging Table Loop
    while (manager.getItems().length > 0) {
      const items = manager.getItems();
      printBatchTable(items);
      console.log('  Batch Actions:');
      console.log('    [Enter / a] Approve & Import ALL selected valid songs in one step');
      console.log('    [1..N]      Inspect / edit parts, Vocal→RH merge, or metadata for row #');
      console.log('    [g]         Bulk-set genre for entire batch');
      console.log('    [x 2,4]     Toggle selection on row number(s)');
      console.log('    [u]         Open Visual Browser Batch Staging Desk (with 8s audio audition)');
      console.log('    [q]         Quit without importing');

      const cmd = (await rl.question('\n  Batch command [Enter = Approve All]: ')).trim();
      const lower = cmd.toLowerCase();

      if (lower === '' || lower === 'a' || lower === 'y') {
        const res = manager.commitSelected();
        console.log(
          `\n✓ Imported ${res.committedSongs.length} song(s) into src/music/musescoreSongs.ts (${res.added} new, ${res.updated} updated; ${res.totalInLibrary} total MuseScore songs).\n`
        );
        return;
      } else if (lower === 'q') {
        console.log('Cancelled without modifying musescoreSongs.ts.');
        return;
      } else if (lower === 'u') {
        rl.close();
        if (stopWatcher) stopWatcher();
        await runCli(['--batch-ui']);
        return;
      } else if (lower === 'g') {
        const gRaw = (await rl.question(`  Genre for all (${VALID_GENRES.join('/')}): `))
          .trim()
          .toLowerCase() as SongGenre;
        if (VALID_GENRES.includes(gRaw)) {
          await manager.bulkSetGenre(gRaw);
        }
      } else if (lower.startsWith('x ')) {
        const indices = lower
          .slice(2)
          .split(/[,\s]+/)
          .map((s) => parseInt(s, 10) - 1)
          .filter((idx) => idx >= 0 && idx < items.length);
        for (const idx of indices) {
          const target = items[idx];
          await manager.updateItem(target.stagingId, { selected: !target.selected });
        }
      } else if (/^\d+$/.test(lower)) {
        const idx = parseInt(lower, 10) - 1;
        if (idx >= 0 && idx < items.length) {
          await inspectSingleItem(rl, manager, items[idx].stagingId);
        }
      }
    }
  } finally {
    if (stopWatcher) stopWatcher();
    rl.close();
  }
}
