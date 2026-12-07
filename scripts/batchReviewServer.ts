import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { SongGenre } from '../src/music/midiParser';
import { midiToNoteName } from '../src/music/notes';
import {
  buildMuseScoreSearchUrl,
  isSafeHttpUrl,
  listRecentDownloads,
  openUrlInBrowser,
  openUrlsInBrowser,
  SUPPORTED_SCORE_EXT_RE,
  type MuseScoreBatchManager,
} from './batchManager';

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function serializeState(manager: MuseScoreBatchManager) {
  const items = manager.getItems();
  const wishlist = manager.getWishlistEntries();
  const upgradedIds = manager.getAlreadyUpgradedIds();
  const baseMap = manager.getBaseBuiltinMap();
  const stagedSongIds = new Set(items.map((i) => i.song.id));
  const matchedRawLines = new Set(
    items.map((i) => i.matchedWishlist?.rawLine).filter((x): x is string => Boolean(x))
  );

  return {
    inboxDir: manager.paths.inboxDir,
    downloadsDir: manager.paths.downloadsDir,
    mscoreDetected: Boolean(manager.mscoreBinary),
    totalBaseLibraryCount: baseMap.size,
    alreadyUpgradedCount: Array.from(upgradedIds).filter((id) => baseMap.has(id)).length,
    wishlistText: manager.readWishlistText(),
    wishlist: wishlist.map((w) => {
      const upgraded = Boolean(w.targetId && upgradedIds.has(w.targetId));
      const staged =
        matchedRawLines.has(w.rawLine) || Boolean(w.targetId && stagedSongIds.has(w.targetId));
      return {
        ...w,
        upgraded,
        matched: upgraded || staged,
        soloUrl: buildMuseScoreSearchUrl(w.searchQuery, 'solo-piano'),
        vocalUrl: buildMuseScoreSearchUrl(w.searchQuery, 'piano-vocal'),
      };
    }),
    recentDownloads: listRecentDownloads(manager.paths.downloadsDir, 12).map((d) => ({
      ...d,
      status: manager.getDownloadStatus(d.fullPath),
    })),
    items: items.map((item) => {
      // Slice first 12s of active notes for lightweight instant browser audio audition
      const firstOnset = item.song.notes[0]?.startTime ?? 0;
      const previewNotes = item.song.notes
        .filter((n) => n.startTime <= firstOnset + 10)
        .slice(0, 180)
        .map((n) => ({
          m: n.midi,
          t: Number((n.startTime - firstOnset).toFixed(3)),
          d: Number(n.duration.toFixed(3)),
          v: n.velocity,
          h: n.hand,
        }));

      const vocalParts = item.parsed.parts.filter(
        (p) => !p.isPercussion && (p.role === 'vocal' || p.role === 'melody') && p.notes.length > 0
      );

      return {
        stagingId: item.stagingId,
        fileName: item.fileName,
        sourceFormat: item.parsed.sourceFormat,
        selected: item.selected,
        duplicateExistingId: item.duplicateExistingId,
        upgradesBuiltinNotes: baseMap.get(item.song.id)?.notesCount ?? null,
        matchedWishlistLine: item.matchedWishlist?.rawLine ?? null,
        options: item.options,
        parts: item.parsed.parts.map((p) => ({
          id: p.id,
          name: p.name,
          role: p.role,
          staves: p.staves,
          isPercussion: p.isPercussion,
          noteCount: p.notes.length,
          rangeLabel:
            p.notes.length > 0
              ? `${midiToNoteName(p.minMidi)}–${midiToNoteName(p.maxMidi)}`
              : 'Empty',
        })),
        vocalPartIdsAvailable: vocalParts.map((p) => p.id),
        songMeta: {
          id: item.song.id,
          title: item.song.title,
          composer: item.song.composer,
          genre: item.song.genre ?? 'pop',
          difficulty: item.song.difficulty,
          bpm: item.song.bpm,
          timeSignature: item.song.timeSignature,
          duration: item.song.duration,
          rangeLabel:
            item.song.notes.length > 0
              ? `${midiToNoteName(item.validation.stats.minMidi)}–${midiToNoteName(
                  item.validation.stats.maxMidi
                )}`
              : '—',
        },
        validation: item.validation,
        previewNotes,
      };
    }),
  };
}

export const DESK_HTML = String.raw`<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>PianoRain — MuseScore Batch Download & 1-Click Approval Desk</title>
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>
    :root {
      --bg: #080a0f;
      --surface: #111622;
      --panel: #161d2d;
      --border: rgba(255,255,255,0.09);
      --emerald: #34d399;
      --amber: #fbbf24;
      --rose: #fb7185;
      --sky: #38bdf8;
      --text: #f8fafc;
      --muted: #94a3b8;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: Inter, system-ui, -apple-system, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.45;
    }
    header {
      position: sticky;
      top: 0;
      z-index: 30;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 22px;
      background: rgba(11, 15, 24, 0.92);
      backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--border);
    }
    .brand { display: flex; align-items: center; gap: 12px; }
    .badge-live {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 4px 10px; border-radius: 999px;
      font-size: 11px; font-weight: 600;
      background: rgba(52,211,153,0.13); color: var(--emerald);
      border: 1px solid rgba(52,211,153,0.35);
    }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--emerald); box-shadow: 0 0 8px var(--emerald); }
    .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    button, select, input, textarea {
      font-family: inherit;
      font-size: 12px;
      color: var(--text);
      background: #0b0f18;
      border: 1px solid var(--border);
      border-radius: 9px;
      padding: 7px 10px;
    }
    button {
      cursor: pointer;
      font-weight: 600;
      background: var(--panel);
      transition: all 0.14s ease;
    }
    button:hover { border-color: rgba(255,255,255,0.24); }
    button.primary {
      background: var(--emerald);
      color: #05130e;
      border-color: transparent;
      font-weight: 700;
      padding: 9px 16px;
      font-size: 13px;
    }
    button.primary:hover { background: #6ee7b7; }
    button.primary:disabled { opacity: 0.4; cursor: not-allowed; }
    button.sky { background: rgba(56,189,248,0.14); color: #bae6fd; border-color: rgba(56,189,248,0.35); }
    main { max-width: 1460px; margin: 0 auto; padding: 18px 22px 60px; display: flex; flex-direction: column; gap: 18px; }
    .grid-top { display: grid; grid-template-columns: 1.3fr 1fr; gap: 16px; }
    @media (max-width: 980px) { .grid-top { grid-template-columns: 1fr; } }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 16px;
    }
    .card h2 { margin: 0 0 6px; font-size: 14px; display: flex; align-items: center; justify-content: space-between; }
    .sub { font-size: 12px; color: var(--muted); margin-bottom: 10px; }
    textarea { width: 100%; min-height: 105px; resize: vertical; font-family: ui-monospace, monospace; font-size: 12px; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; max-height: 150px; overflow-y: auto; }
    .chip {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 4px 9px; border-radius: 999px; font-size: 11px;
      background: #0b0f18; border: 1px solid var(--border); text-decoration: none; color: var(--text);
    }
    .chip.done { border-color: rgba(52,211,153,0.4); background: rgba(52,211,153,0.1); color: #a7f3d0; }
    .chip.opened { border-color: rgba(56,189,248,0.45); background: rgba(56,189,248,0.12); color: #bae6fd; }
    .dl-list { display: flex; flex-direction: column; gap: 6px; max-height: 220px; overflow-y: auto; }
    .dl-row {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 7px 10px; border-radius: 10px; background: #0b0f18; border: 1px solid var(--border); font-size: 12px;
    }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th {
      text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em;
      color: var(--muted); padding: 10px 8px; border-bottom: 1px solid var(--border);
    }
    td { padding: 9px 8px; border-bottom: 1px solid rgba(255,255,255,0.05); vertical-align: middle; }
    tr.unselected { opacity: 0.55; }
    .pill {
      display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 10px; font-weight: 700;
    }
    .pill.ok { background: rgba(52,211,153,0.15); color: var(--emerald); }
    .pill.warn { background: rgba(251,113,133,0.16); color: var(--rose); }
    .pill.voc { background: rgba(56,189,248,0.16); color: var(--sky); }
    .pill.upg { background: rgba(192,132,252,0.18); color: #e9d5ff; }
    .filter-row { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; align-items: center; }
    .fbtn { padding: 4px 10px; border-radius: 999px; font-size: 11px; background: #0b0f18; color: var(--muted); }
    .fbtn.active { background: rgba(56,189,248,0.18); color: #bae6fd; border-color: rgba(56,189,248,0.45); }
    .in-sm { width: 100%; min-width: 120px; padding: 5px 8px; }
    .in-num { width: 62px; padding: 5px 6px; text-align: center; font-family: ui-monospace, monospace; }
    .mono { font-family: ui-monospace, monospace; font-size: 11px; color: #cbd5e1; }
    .toast {
      position: fixed; bottom: 20px; right: 20px; z-index: 50;
      padding: 12px 18px; border-radius: 12px; font-size: 13px; font-weight: 600;
      background: #064e3b; color: #ecfdf5; border: 1px solid var(--emerald);
      box-shadow: 0 12px 32px rgba(0,0,0,0.6); display: none;
    }
    .empty { text-align: center; padding: 42px 20px; color: var(--muted); font-size: 13px; }
    .dropzone {
      border: 1.5px dashed rgba(56,189,248,0.4);
      background: rgba(56,189,248,0.06);
      border-radius: 12px;
      padding: 12px 14px;
      margin-bottom: 10px;
      text-align: center;
      font-size: 12px;
      color: #bae6fd;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .dropzone:hover, .dropzone.dragover {
      border-color: var(--emerald);
      background: rgba(52,211,153,0.12);
      color: #ecfdf5;
    }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      <div style="font-size:16px;font-weight:800;">PianoRain · MuseScore Batch Staging Desk</div>
      <span class="badge-live"><span class="dot"></span> <span id="watchingLabel">Watching Downloads &amp; scores/inbox live</span></span>
    </div>
    <div class="actions">
      <button id="selectAllValidBtn" type="button">Select All Valid</button>
      <button id="unselectAllBtn" type="button">Unselect All</button>
      <select id="bulkGenre">
        <option value="">Bulk Set Genre…</option>
        <option value="pop">All → Pop</option>
        <option value="classic-rock">All → Classics / Rock</option>
        <option value="cinematic">All → Cinematic</option>
        <option value="video-game">All → Video Games</option>
        <option value="classical">All → Classical</option>
      </select>
      <button id="commitBtn" class="primary" type="button">Approve &amp; Import Selected (0)</button>
    </div>
  </header>

  <main>
    <div class="grid-top">
      <div class="card">
        <h2>
          <span>1. Song Library &amp; Batch MuseScore Launcher <span id="libProgress" style="font-weight:500;font-size:12px;color:var(--emerald);margin-left:6px;"></span></span>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button id="syncLibraryBtn" type="button" title="Load all 50 current PianoRain built-in songs">↻ Load Current Library (50)</button>
            <button id="openNextBatchBtn" class="sky" type="button">Open Next 5 on MuseScore ↗</button>
            <button id="saveWishlistBtn" type="button">Save List</button>
          </div>
        </h2>
        <div class="sub">
          Filter by genre or click <strong>Open Next 5 on MuseScore</strong>, then hit Download (<code>.mxl</code>, <code>.mscz</code>, or <code>.mid</code>) on each tab—every download auto-matches its <code>@song-id</code> and upgrades that built-in song in-place!
        </div>
        <div id="genreFilters" class="filter-row"></div>
        <textarea id="wishlistInput" placeholder="Billy Joel - Vienna [pop]&#10;Coldplay - Clocks [pop]&#10;Adele - Someone Like You [pop]"></textarea>
        <div id="wishlistChips" class="chips"></div>
      </div>

      <div class="card">
        <h2>
          <span>Add Score Files &amp; Recent Downloads</span>
          <button id="stageAllRecentBtn" type="button">Stage All Shown</button>
        </h2>
        <div class="sub">Downloads from MuseScore auto-appear from <code id="downloadsDirLabel">Downloads</code>. You can also drop or pick files right here—no need to open <code>\\wsl.localhost</code> in Explorer.</div>
        <div id="dropZone" class="dropzone" role="button" tabindex="0">
          Drop <strong>.mxl</strong>, <strong>.mscz</strong>, or <strong>.mid</strong> files here, or <u>click to browse Windows files</u>
          <input id="fileUploadInput" type="file" multiple accept=".mxl,.musicxml,.xml,.mscz,.mscx,.mid,.midi" style="display:none;" />
        </div>
        <div id="recentDownloads" class="dl-list"></div>
      </div>
    </div>

    <div class="card" style="padding:0;overflow-x:auto;">
      <div style="padding:14px 16px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;">
        <div>
          <strong style="font-size:14px;">2. Staged Batch Queue</strong>
          <span id="queueStats" style="margin-left:10px;font-size:12px;color:var(--muted);"></span>
        </div>
        <span style="font-size:11px;color:var(--muted);">Tap ▶ to audition 8s of the arranged RH+LH notes before approving</span>
      </div>
      <div id="tableContainer"></div>
    </div>
  </main>

  <div id="toast" class="toast"></div>

  <script>
    let state = { items: [], wishlist: [], recentDownloads: [] };
    let activeWishlistGenre = 'all';
    let openedWishlistLines = new Set();
    let audioCtx = null;
    let activeTimers = [];
    let playingId = null;

    function showToast(msg) {
      const el = document.getElementById('toast');
      el.textContent = msg;
      el.style.display = 'block';
      clearTimeout(window.__toastT);
      window.__toastT = setTimeout(() => { el.style.display = 'none'; }, 4200);
    }

    async function api(path, body) {
      const res = await fetch(path, {
        method: body !== undefined ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json' },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || ('Request failed (' + res.status + ')'));
      }
      return data;
    }

    function stopPreview() {
      for (const t of activeTimers) clearTimeout(t);
      activeTimers = [];
      playingId = null;
    }

    function togglePreview(stagingId) {
      if (playingId === stagingId) {
        stopPreview();
        renderTable();
        return;
      }
      stopPreview();
      const item = state.items.find((x) => x.stagingId === stagingId);
      if (!item || !item.previewNotes.length) return;
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      playingId = stagingId;
      renderTable();

      let maxEnd = 0;
      for (const n of item.previewNotes) {
        if (n.t + n.d > maxEnd) maxEnd = n.t + n.d;
        const timer = setTimeout(() => {
          if (playingId !== stagingId) return;
          const now = audioCtx.currentTime;
          const freq = 440 * Math.pow(2, (n.m - 69) / 12);
          const osc = audioCtx.createOscillator();
          const osc2 = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.type = 'triangle';
          osc2.type = 'sine';
          osc.frequency.value = freq;
          osc2.frequency.value = freq * 2;
          const peak = Math.min(0.22, (n.v || 0.7) * (n.h === 'right' ? 0.2 : 0.13));
          const dur = Math.max(0.08, Math.min(2.0, n.d));
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.exponentialRampToValueAtTime(peak, now + 0.012);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.12);
          const g2 = audioCtx.createGain();
          g2.gain.value = 0.25;
          osc.connect(gain);
          osc2.connect(g2);
          g2.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start(now);
          osc2.start(now);
          osc.stop(now + dur + 0.15);
          osc2.stop(now + dur + 0.15);
        }, n.t * 1000);
        activeTimers.push(timer);
      }
      activeTimers.push(setTimeout(() => {
        if (playingId === stagingId) {
          playingId = null;
          renderTable();
        }
      }, Math.min(10500, (maxEnd + 0.3) * 1000)));
    }

    async function saveWishlist() {
      const text = document.getElementById('wishlistInput').value;
      state = await api('/api/wishlist', { text });
      renderAll(false);
      showToast('Wishlist saved to scores/wishlist.txt');
    }

    async function syncLibraryWishlist() {
      state = await api('/api/sync-library', {});
      renderAll(true);
      showToast('Loaded all ' + state.wishlist.length + ' current PianoRain library songs into wishlist!');
    }

    function setWishlistGenre(g) {
      activeWishlistGenre = g;
      renderWishlist();
    }

    function filteredWishlist() {
      if (activeWishlistGenre === 'all') return state.wishlist;
      return state.wishlist.filter((w) => (w.genre || 'pop') === activeWishlistGenre);
    }

    async function openNextBatch(count) {
      if (!state.wishlist.length) {
        showToast('Wishlist is empty — click "↻ Load Current Library (50)" first!');
        return;
      }
      const pool = filteredWishlist();
      const unmatched = pool.filter((w) => !w.matched);
      if (!unmatched.length) {
        showToast('All songs in this genre filter are already matched/upgraded!');
        return;
      }
      let pending = unmatched.filter((w) => !openedWishlistLines.has(w.rawLine));
      if (!pending.length) {
        for (const w of unmatched) openedWishlistLines.delete(w.rawLine);
        pending = unmatched;
      }
      const batch = pending.slice(0, count);
      const urls = batch.map((w) => w.soloUrl);
      const btn = document.getElementById('openNextBatchBtn');
      if (btn) btn.disabled = true;
      for (const w of batch) {
        openedWishlistLines.add(w.rawLine);
      }
      renderWishlist();
      try {
        const res = await api('/api/open-urls', { urls });
        showToast('Opened ' + (res.opened ?? urls.length) + ' MuseScore tab(s) in your browser');
      } catch (err) {
        showToast('Failed to open MuseScore tabs: ' + (err && err.message ? err.message : String(err)));
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    async function stageDownload(fullPath) {
      state = await api('/api/stage-path', { fullPath });
      renderAll(false);
    }

    async function stageAllRecent() {
      const toStage = state.recentDownloads.filter((d) => !d.status || d.status === 'new');
      if (!toStage.length) {
        showToast('All shown downloads are already staged or imported!');
        return;
      }
      for (const d of toStage) {
        state = await api('/api/stage-path', { fullPath: d.fullPath });
      }
      renderAll(false);
      showToast('Staged ' + toStage.length + ' new score download(s)');
    }

    function arrayBufferToBase64(buf) {
      const bytes = new Uint8Array(buf);
      let bin = '';
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
      }
      return btoa(bin);
    }

    async function uploadScoreFiles(fileList) {
      const files = Array.from(fileList || []);
      if (!files.length) return;
      const payloadFiles = [];
      for (const f of files) {
        const buf = await f.arrayBuffer();
        payloadFiles.push({ fileName: f.name, base64: arrayBufferToBase64(buf) });
      }
      try {
        const res = await api('/api/upload', { files: payloadFiles });
        state = res.state;
        renderAll(false);
        const failedMsg = res.failed && res.failed.length ? ' (' + res.failed.length + ' failed)' : '';
        showToast('Staged ' + res.stagedCount + ' uploaded file(s)' + failedMsg);
      } catch (err) {
        showToast('Upload failed: ' + (err && err.message ? err.message : String(err)));
      }
    }

    function formatDisplayDir(dir) {
      if (!dir) return 'Downloads';
      const m = String(dir).match(/^\/mnt\/([a-zA-Z])\/(.*)$/);
      if (m) return m[1].toUpperCase() + ':\\' + m[2].replace(/\//g, '\\');
      return dir;
    }

    async function patchItem(stagingId, patch) {
      state = await api('/api/update-item', { stagingId, patch });
      renderAll(false);
    }

    async function removeItem(stagingId) {
      state = await api('/api/remove-item', { stagingId });
      renderAll(false);
    }

    async function selectAllValid(flag) {
      for (const item of state.items) {
        const nextSel = flag ? item.validation.valid : false;
        if (item.selected !== nextSel) {
          state = await api('/api/update-item', { stagingId: item.stagingId, patch: { selected: nextSel } });
        }
      }
      renderAll(false);
    }

    async function applyBulkGenre(genre) {
      if (!genre) return;
      state = await api('/api/bulk-genre', { genre });
      document.getElementById('bulkGenre').value = '';
      renderAll(false);
      showToast('Updated genre across all staged songs');
    }

    async function commitSelected() {
      const res = await api('/api/commit', {});
      state = res.state;
      renderAll(false);
      showToast('Imported ' + res.committedCount + ' song(s) into src/music/musescoreSongs.ts (' + res.totalInLibrary + ' total MuseScore songs)!');
    }

    function esc(s) {
      return String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function fmtDur(sec) {
      const m = Math.floor(sec / 60);
      const s = Math.round(sec % 60);
      return m + ':' + String(s).padStart(2, '0');
    }

    function renderWishlist() {
      const progEl = document.getElementById('libProgress');
      if (state.totalBaseLibraryCount) {
        progEl.textContent = '(' + (state.alreadyUpgradedCount || 0) + '/' + state.totalBaseLibraryCount + ' upgraded)';
      }

      const genres = ['all', 'pop', 'classic-rock', 'cinematic', 'video-game', 'classical'];
      const filterEl = document.getElementById('genreFilters');
      filterEl.innerHTML = genres.map((g) => {
        const list = g === 'all' ? state.wishlist : state.wishlist.filter((w) => (w.genre || 'pop') === g);
        const done = list.filter((w) => w.matched).length;
        const cls = activeWishlistGenre === g ? 'fbtn active' : 'fbtn';
        return '<button type="button" class="' + cls + '" data-genre="' + esc(g) + '">' +
          esc(g) + ' (' + done + '/' + list.length + ')</button>';
      }).join('');

      const wrap = document.getElementById('wishlistChips');
      const shown = filteredWishlist();
      if (!shown.length) {
        wrap.innerHTML = '<span style="font-size:11px;color:var(--muted);">Click <strong>↻ Load Current Library (50)</strong> above to load all built-in songs.</span>';
        return;
      }
      wrap.innerHTML = shown.map((w) => {
        const isOpened = openedWishlistLines.has(w.rawLine);
        const cls = w.matched ? 'chip done' : isOpened ? 'chip opened' : 'chip';
        const icon = w.upgraded ? '★' : w.matched ? '✓' : isOpened ? '●' : '↗';
        return '<a class="' + cls + '" href="' + esc(w.soloUrl) + '" target="_blank" rel="noreferrer" title="' + esc(w.targetId ? '@' + w.targetId : '') + '">' +
          '<span>' + icon + '</span><span>' + esc(w.artist ? w.artist + ' — ' + w.title : w.title) + '</span></a>';
      }).join('');
    }

    function renderRecent() {
      const dlLabel = formatDisplayDir(state.downloadsDir);
      const dlEl = document.getElementById('downloadsDirLabel');
      if (dlEl) dlEl.textContent = dlLabel;
      const watchEl = document.getElementById('watchingLabel');
      if (watchEl) watchEl.textContent = 'Watching ' + dlLabel + ' live';

      const wrap = document.getElementById('recentDownloads');
      if (!state.recentDownloads.length) {
        wrap.innerHTML = '<div style="font-size:12px;color:var(--muted);">No .mxl / .mscz / .mid files found in ' + esc(dlLabel) + ' yet.</div>';
        return;
      }
      wrap.innerHTML = state.recentDownloads.map((d) => {
        const kb = Math.max(1, Math.round(d.sizeBytes / 1024));
        const actionHtml =
          d.status === 'staged'
            ? '<button type="button" disabled style="opacity:0.55;cursor:default;">✓ Staged</button>'
            : d.status === 'imported'
              ? '<button type="button" data-stage-path="' + esc(d.fullPath) + '" title="Already imported earlier — click to stage again">✓ Imported</button>'
              : '<button type="button" data-stage-path="' + esc(d.fullPath) + '">+ Stage</button>';
        return '<div class="dl-row">' +
          '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="' + esc(d.fileName) + '">' + esc(d.fileName) + ' <span class="mono">(' + kb + ' KB)</span></span>' +
          actionHtml +
        '</div>';
      }).join('');
    }

    function renderTable() {
      const selectedValid = state.items.filter((i) => i.selected && i.validation.valid).length;
      const btn = document.getElementById('commitBtn');
      btn.textContent = 'Approve & Import Selected (' + selectedValid + ')';
      btn.disabled = selectedValid === 0;

      document.getElementById('queueStats').textContent =
        state.items.length + ' staged · ' + selectedValid + ' ready & selected';

      const container = document.getElementById('tableContainer');
      if (!state.items.length) {
        container.innerHTML = '<div class="empty">Waiting for downloads… Download any <strong>.mxl</strong>, <strong>.mscz</strong>, or <strong>.mid</strong> from MuseScore (or drop files into <code>scores/inbox/</code>) and they will appear here automatically.</div>';
        return;
      }

      const rows = state.items.map((item) => {
        const v = item.validation;
        const st = v.stats;
        const isPlaying = playingId === item.stagingId;
        const vocalMerged = item.options.mergeVocalPartIds && item.options.mergeVocalPartIds.length > 0;
        const hasVocalAvail = item.vocalPartIdsAvailable.length > 0;
        const errTitle = [...v.errors, ...v.warnings].join(' | ');

        let statusHtml = v.valid
          ? '<span class="pill ok" title="' + esc(errTitle || 'Passes all library checks') + '">✓ Ready</span>'
          : '<span class="pill warn" title="' + esc(errTitle) + '">⚠ Check</span>';
        if (vocalMerged) {
          statusHtml += ' <span class="pill voc" title="Vocal melody woven into Right Hand (<=1 oct)">★ Vocal→RH</span>';
        }
        if (item.upgradesBuiltinNotes !== null) {
          statusHtml += ' <span class="pill upg" title="Replaces built-in ' + esc(item.songMeta.id) + ' (' + item.upgradesBuiltinNotes + ' → ' + st.totalNotes + ' notes)">↻ Upgrades Built-In</span>';
        }

        const vocalToggleHtml = hasVocalAvail
          ? '<label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;font-size:11px;">' +
            '<input type="checkbox" data-field="mergeVocal" ' + (vocalMerged ? 'checked' : '') + ' /> Vocal→RH</label>'
          : '<span class="mono">' + item.parts.filter((p) => !p.isPercussion).length + ' part(s)</span>';

        return '<tr class="' + (item.selected ? '' : 'unselected') + '" data-staging-id="' + esc(item.stagingId) + '">' +
          '<td><input type="checkbox" data-field="selected" ' + (item.selected ? 'checked' : '') + ' /></td>' +
          '<td>' + statusHtml + '<div class="mono" style="margin-top:3px;">' + esc(item.sourceFormat.toUpperCase()) + '</div></td>' +
          '<td><button type="button" data-action="preview">' + (isPlaying ? '■ Stop' : '▶ 8s') + '</button></td>' +
          '<td><input class="in-sm" data-field="title" value="' + esc(item.songMeta.title) + '" />' +
            '<div class="mono" style="margin-top:2px;" title="' + esc(item.fileName) + '">id: ' + esc(item.songMeta.id) + '</div></td>' +
          '<td><input class="in-sm" data-field="composer" value="' + esc(item.songMeta.composer) + '" /></td>' +
          '<td><select data-field="genre">' +
            ['pop','classic-rock','cinematic','video-game','classical','traditional'].map((g) =>
              '<option value="' + g + '"' + (item.songMeta.genre === g ? ' selected' : '') + '>' + g + '</option>'
            ).join('') + '</select></td>' +
          '<td><select data-field="difficulty">' +
            ['beginner','early','intermediate','advanced'].map((d) =>
              '<option value="' + d + '"' + (item.songMeta.difficulty === d ? ' selected' : '') + '>' + d + '</option>'
            ).join('') + '</select></td>' +
          '<td><input class="in-num" type="number" min="25" max="280" data-field="bpmOverride" value="' + esc(item.songMeta.bpm) + '" /></td>' +
          '<td><input class="in-num" type="number" min="-12" max="12" data-field="transposeSemitones" value="' + esc(item.options.transposeSemitones || 0) + '" /></td>' +
          '<td>' + vocalToggleHtml + '</td>' +
          '<td class="mono">RH ' + st.rightHandNotes + ' · LH ' + st.leftHandNotes + '<br/>' +
            fmtDur(st.durationSec) + ' · ' + esc(item.songMeta.rangeLabel) +
            (v.errors.length ? '<div style="color:var(--rose);max-width:210px;white-space:normal;">' + esc(v.errors[0]) + '</div>' : '') +
          '</td>' +
          '<td><button type="button" data-action="remove" title="Remove from queue">✕</button></td>' +
        '</tr>';
      }).join('');

      container.innerHTML = '<table><thead><tr>' +
        '<th></th><th>Status</th><th>Audition</th><th>Title &amp; ID</th><th>Artist / Composer</th>' +
        '<th>Genre</th><th>Difficulty</th><th>BPM</th><th>Transp</th><th>Parts</th><th>Notes &amp; Span</th><th></th>' +
        '</tr></thead><tbody>' + rows + '</tbody></table>';
    }

    function renderAll(syncTextarea = true) {
      if (syncTextarea) {
        document.getElementById('wishlistInput').value = state.wishlistText || '';
      }
      renderWishlist();
      renderRecent();
      renderTable();
    }

    function bindEvents() {
      document.getElementById('selectAllValidBtn').addEventListener('click', () => {
        void selectAllValid(true);
      });
      document.getElementById('unselectAllBtn').addEventListener('click', () => {
        void selectAllValid(false);
      });
      document.getElementById('bulkGenre').addEventListener('change', (ev) => {
        void applyBulkGenre(ev.currentTarget.value);
      });
      document.getElementById('commitBtn').addEventListener('click', () => {
        void commitSelected();
      });
      document.getElementById('syncLibraryBtn').addEventListener('click', () => {
        void syncLibraryWishlist();
      });
      document.getElementById('openNextBatchBtn').addEventListener('click', () => {
        void openNextBatch(5);
      });
      document.getElementById('saveWishlistBtn').addEventListener('click', () => {
        void saveWishlist();
      });
      document.getElementById('stageAllRecentBtn').addEventListener('click', () => {
        void stageAllRecent();
      });

      const dropZone = document.getElementById('dropZone');
      const fileInput = document.getElementById('fileUploadInput');
      if (dropZone && fileInput) {
        dropZone.addEventListener('click', () => fileInput.click());
        dropZone.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            fileInput.click();
          }
        });
        fileInput.addEventListener('change', () => {
          if (fileInput.files && fileInput.files.length) {
            void uploadScoreFiles(fileInput.files);
            fileInput.value = '';
          }
        });
        dropZone.addEventListener('dragover', (ev) => {
          ev.preventDefault();
          dropZone.classList.add('dragover');
        });
        dropZone.addEventListener('dragleave', () => {
          dropZone.classList.remove('dragover');
        });
        dropZone.addEventListener('drop', (ev) => {
          ev.preventDefault();
          dropZone.classList.remove('dragover');
          if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length) {
            void uploadScoreFiles(ev.dataTransfer.files);
          }
        });
      }

      document.getElementById('genreFilters').addEventListener('click', (ev) => {
        const target = ev.target instanceof Element ? ev.target : null;
        const btn = target ? target.closest('button[data-genre]') : null;
        if (!btn) return;
        setWishlistGenre(btn.dataset.genre);
      });

      document.getElementById('recentDownloads').addEventListener('click', (ev) => {
        const target = ev.target instanceof Element ? ev.target : null;
        const btn = target ? target.closest('button[data-stage-path]') : null;
        if (!btn) return;
        void stageDownload(btn.dataset.stagePath);
      });

      const tableContainer = document.getElementById('tableContainer');
      tableContainer.addEventListener('click', (ev) => {
        const target = ev.target instanceof Element ? ev.target : null;
        const btn = target ? target.closest('button[data-action]') : null;
        if (!btn) return;
        const row = btn.closest('tr[data-staging-id]');
        if (!row) return;
        const stagingId = row.dataset.stagingId;
        if (btn.dataset.action === 'preview') {
          togglePreview(stagingId);
        } else if (btn.dataset.action === 'remove') {
          void removeItem(stagingId);
        }
      });

      tableContainer.addEventListener('change', (ev) => {
        const target = ev.target instanceof Element ? ev.target : null;
        const el = target ? target.closest('[data-field]') : null;
        if (!el) return;
        const row = el.closest('tr[data-staging-id]');
        if (!row) return;
        const stagingId = row.dataset.stagingId;
        const field = el.dataset.field;
        if (field === 'selected') {
          void patchItem(stagingId, { selected: el.checked });
        } else if (field === 'mergeVocal') {
          const item = state.items.find((x) => x.stagingId === stagingId);
          const vocalIds = item ? item.vocalPartIdsAvailable : [];
          void patchItem(stagingId, { mergeVocalPartIds: el.checked ? vocalIds : [] });
        } else if (field === 'bpmOverride' || field === 'transposeSemitones') {
          const num = Number(el.value);
          if (Number.isFinite(num)) {
            void patchItem(stagingId, { [field]: num });
          }
        } else if (
          field === 'title' ||
          field === 'composer' ||
          field === 'genre' ||
          field === 'difficulty'
        ) {
          void patchItem(stagingId, { [field]: el.value });
        }
      });
    }

    async function init() {
      bindEvents();
      state = await api('/api/state');
      renderAll(true);
      const es = new EventSource('/api/events');
      es.onmessage = (ev) => {
        state = JSON.parse(ev.data);
        renderAll(false);
      };
    }
    init();
  </script>
</body>
</html>`;

export async function startBatchReviewServer(
  manager: MuseScoreBatchManager,
  options?: {
    port?: number;
    autoOpenBrowser?: boolean;
    openUrls?: (urls: string[]) => Promise<{ opened: number; urls: string[] }>;
  }
): Promise<{ url: string; close: () => Promise<void> }> {
  const sseClients = new Set<http.ServerResponse>();
  const openUrlsHandler = options?.openUrls ?? ((urls: string[]) => openUrlsInBrowser(urls));

  const broadcast = () => {
    if (sseClients.size === 0) return;
    const payload = `data: ${JSON.stringify(serializeState(manager))}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(payload);
      } catch {
        sseClients.delete(res);
      }
    }
  };

  const unsubscribe = manager.subscribe(broadcast);

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');

      if (req.method === 'GET' && url.pathname === '/') {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(DESK_HTML);
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/state') {
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        });
        res.end(JSON.stringify(serializeState(manager)));
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        });
        res.write(`data: ${JSON.stringify(serializeState(manager))}\n\n`);
        sseClients.add(res);
        req.on('close', () => sseClients.delete(res));
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/wishlist') {
        const body = await readJsonBody(req);
        manager.writeWishlistText(String(body.text ?? ''));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(serializeState(manager)));
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/sync-library') {
        const body = await readJsonBody(req);
        const filterGenre = typeof body.genre === 'string' ? (body.genre as SongGenre) : undefined;
        manager.syncWishlistFromCurrentLibrary(filterGenre);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(serializeState(manager)));
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/open-urls') {
        const body = await readJsonBody(req);
        const rawUrls = Array.isArray(body.urls) ? body.urls : [];
        const validUrls = rawUrls
          .filter((u): u is string => typeof u === 'string' && isSafeHttpUrl(u))
          .slice(0, 20);
        if (validUrls.length === 0) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'No valid http(s) URLs provided', opened: 0 }));
          return;
        }
        const result = await openUrlsHandler(validUrls);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ opened: result.opened, urls: result.urls }));
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/upload') {
        const body = await readJsonBody(req);
        const list = Array.isArray(body.files)
          ? body.files
          : typeof body.fileName === 'string' && typeof body.base64 === 'string'
            ? [{ fileName: body.fileName, base64: body.base64 }]
            : [];
        let stagedCount = 0;
        const failed: Array<{ fileName: string; error: string }> = [];
        for (const entry of list) {
          if (!entry || typeof entry !== 'object') continue;
          const rawName = String((entry as Record<string, unknown>).fileName ?? '');
          const b64 = String((entry as Record<string, unknown>).base64 ?? '');
          const safeName = path.basename(rawName).replace(/[\\/:*?"<>|]+/g, '_');
          if (!safeName || !SUPPORTED_SCORE_EXT_RE.test(safeName)) {
            failed.push({ fileName: rawName || '(unnamed)', error: 'Unsupported score file format' });
            continue;
          }
          const bytes = Buffer.from(b64, 'base64');
          if (bytes.length === 0 || bytes.length > 25 * 1024 * 1024) {
            failed.push({ fileName: safeName, error: 'File empty or exceeds 25 MB limit' });
            continue;
          }
          fs.mkdirSync(manager.paths.inboxDir, { recursive: true });
          const directTarget = path.join(manager.paths.inboxDir, safeName);
          const targetPath = fs.existsSync(directTarget)
            ? path.join(manager.paths.inboxDir, `${Date.now()}_${safeName}`)
            : directTarget;
          try {
            fs.writeFileSync(targetPath, bytes);
            const staged = await manager.stageFile(targetPath);
            if (staged) stagedCount++;
          } catch (err) {
            failed.push({
              fileName: safeName,
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            stagedCount,
            failed,
            state: serializeState(manager),
          })
        );
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/stage-path') {
        const body = await readJsonBody(req);
        if (typeof body.fullPath === 'string') {
          await manager.stageFile(body.fullPath);
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(serializeState(manager)));
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/update-item') {
        const body = await readJsonBody(req);
        const stagingId = String(body.stagingId ?? '');
        const patch = (body.patch ?? {}) as Record<string, unknown>;
        await manager.updateItem(stagingId, patch as never);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(serializeState(manager)));
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/bulk-genre') {
        const body = await readJsonBody(req);
        await manager.bulkSetGenre((body.genre as SongGenre) || 'pop');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(serializeState(manager)));
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/remove-item') {
        const body = await readJsonBody(req);
        manager.removeItemFromStaging(String(body.stagingId ?? ''));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(serializeState(manager)));
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/commit') {
        const result = manager.commitSelected();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            committedCount: result.committedSongs.length,
            added: result.added,
            updated: result.updated,
            totalInLibrary: result.totalInLibrary,
            state: serializeState(manager),
          })
        );
        return;
      }

      res.writeHead(404);
      res.end('Not found');
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
    }
  });

  const preferredPort = options?.port ?? 4455;
  const boundPort = await new Promise<number>((resolve, reject) => {
    const tryListen = (p: number) => {
      server.once('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'EADDRINUSE' && p < preferredPort + 15) {
          tryListen(p + 1);
        } else {
          reject(err);
        }
      });
      server.listen(p, '127.0.0.1', () => resolve(p));
    };
    tryListen(preferredPort);
  });

  const serverUrl = `http://127.0.0.1:${boundPort}`;
  if (boundPort !== preferredPort) {
    console.warn(
      `[MuseScore Desk] Port ${preferredPort} was already in use (likely an older desk instance). ` +
        `Serving updated desk on ${serverUrl} — make sure to use ${serverUrl} instead of :${preferredPort}.`
    );
  }
  if (options?.autoOpenBrowser !== false) {
    openUrlInBrowser(serverUrl);
  }

  return {
    url: serverUrl,
    close: () =>
      new Promise<void>((resolve) => {
        unsubscribe();
        for (const client of sseClients) client.end();
        sseClients.clear();
        server.close(() => resolve());
      }),
  };
}
