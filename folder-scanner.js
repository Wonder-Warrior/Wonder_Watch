/* ==========================================================================
   WonderWatch — Local Anime Folder Scanner & Auto-Importer (folder-scanner.js)
   100% client-side folder scanning (Desktop native bridge, File System Access
   showDirectoryPicker, or webkitdirectory fallback) with AniList GraphQL
   auto-matching and per-episode Local Vault import.
   ========================================================================== */
(function (global) {
  'use strict';

  const MODAL_ID = 'wwFolderImportModal';
  const VIDEO_EXT_RE = /\.(mp4|webm|mkv|m4v|mov|ogg|ogv)$/i;
  const SUB_EXT_RE = /\.(vtt|srt)$/i;
  const GENERIC_DIR_RE = /^(anime|videos?|movies?|downloads?|media|library|series|shows?|episodes?|eps?|season\s*\d+|s\d{1,2}|part\s*\d+|cour\s*\d+|specials?|ova|ona|bd|bluray|sub|dub|dual\s*audio|1080p|720p|2160p|4k|ncop|nced|extras?)$/i;

  const anilistCache = new Map();
  let scanState = {
    rootName: '',
    groups: [],
    importing: false,
    onImported: null
  };

  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function isDesktopBridge() {
    return Boolean(global.chrome && global.chrome.webview && typeof global.chrome.webview.postMessage === 'function');
  }

  function stripExtension(name) {
    return String(name || '').replace(/\.[^.]+$/, '');
  }

  function cleanTitleFragment(raw) {
    let s = String(raw || '');
    s = s.replace(/\[[^\]]*\]/g, ' ');
    s = s.replace(/\((?:1080p|720p|480p|2160p|4k|bd|bluray|blu-ray|web-dl|webrip|bdrip|dvdrip|hevc|x264|x265|h\.?264|h\.?265|10bit|8bit|aac|flac|opus|dual\s*audio|multi|eng|jpn|sub|dub|uncensored|repack|v\d+)[^)]*\)/gi, ' ');
    s = s.replace(/\b(1080p|720p|480p|2160p|4k|bluray|blu-ray|bdrip|web-dl|webrip|dvdrip|hevc|x264|x265|h\.?264|h\.?265|10bit|8bit|aac|flac|opus|dual\s*audio|multi-audio|av1|remux)\b/gi, ' ');
    s = s.replace(/[._]+/g, ' ');
    s = s.replace(/\s*\(\s*\)\s*/g, ' ');
    s = s.replace(/\s+/g, ' ').trim();
    s = s.replace(/^[-–—:\s]+|[-–—:\s]+$/g, '').trim();
    return s;
  }

  function extractSeasonFromText(text) {
    const s = String(text || '');
    const m1 = s.match(/\bS(?:eason)?\s*0?(\d{1,2})\s*(?:E|EP|Episode|\b)/i);
    if (m1) return parseInt(m1[1], 10);
    const m2 = s.match(/\b(\d{1,2})(?:nd|rd|th)\s+Season\b/i);
    if (m2) return parseInt(m2[1], 10);
    return 1;
  }

  function parseAnimeFileEntry(relativePath, fileName, rootName) {
    const relNorm = String(relativePath || fileName || '').replace(/\\/g, '/');
    const parts = relNorm.split('/').filter(Boolean);
    const dirs = parts.slice(0, -1);
    const stem = stripExtension(fileName || parts[parts.length - 1] || '');
    const cleaned = cleanTitleFragment(stem);

    let season = 1;
    let episode = null;
    let titleFromFile = '';

    // 1. S02E05 / 2x05 pattern
    let m = cleaned.match(/^(.*?)\bS0?(\d{1,2})\s*[Ex]\s*(\d{1,4})(?:v\d+)?\b/i);
    if (m) {
      titleFromFile = m[1].trim();
      season = parseInt(m[2], 10) || 1;
      episode = parseInt(m[3], 10);
    }

    // 2. "Title - 05" / "Title - Ep 05" pattern (common in fansub/anime naming)
    if (episode === null) {
      m = cleaned.match(/^(.*?)\s+[-–—]\s+(?:Ep(?:isode)?\.?\s*)?0*(\d{1,4})(?:v\d+)?(?:\b|\s)/i);
      if (m) {
        titleFromFile = m[1].trim();
        episode = parseInt(m[2], 10);
      }
    }

    // 3. "Title Episode 05" / "Title Ep.05" / "Episode 05"
    if (episode === null) {
      m = cleaned.match(/^(.*?)\b(?:Episode|Ep\.?|E)\s*0*(\d{1,4})(?:v\d+)?\b/i);
      if (m) {
        titleFromFile = m[1].trim();
        episode = parseInt(m[2], 10);
      }
    }

    // 4. Trailing standalone number (avoid 4-digit years like 2016 or 1999)
    if (episode === null) {
      m = cleaned.match(/^(.*?)\s+0*(\d{1,3})(?:v\d+)?$/);
      if (m && m[1].trim().length >= 2) {
        titleFromFile = m[1].trim();
        episode = parseInt(m[2], 10);
      }
    }

    // Inspect parent folders for season & series title
    let titleFromDir = '';
    for (let i = dirs.length - 1; i >= 0; i--) {
      const d = dirs[i].trim();
      if (!d) continue;
      const dirSeason = extractSeasonFromText(d);
      if (dirSeason > 1 && season === 1) season = dirSeason;
      if (!titleFromDir && !GENERIC_DIR_RE.test(d)) {
        const cleanedDir = cleanTitleFragment(d).replace(/\bSeason\s*\d+\b/gi, '').replace(/\bS0?\d{1,2}\b/gi, '').trim();
        if (cleanedDir.length >= 2) titleFromDir = cleanedDir;
      }
    }

    if (!titleFromDir && rootName && !GENERIC_DIR_RE.test(rootName)) {
      const cleanedRoot = cleanTitleFragment(rootName).replace(/\bSeason\s*\d+\b/gi, '').replace(/\bS0?\d{1,2}\b/gi, '').trim();
      if (cleanedRoot.length >= 2) titleFromDir = cleanedRoot;
    }

    const cleanFileTitle = titleFromFile
      .replace(/\bSeason\s*\d+\b/gi, '')
      .replace(/\b\d+(?:nd|rd|th)\s+Season\b/gi, '')
      .replace(/^[-–—:\s]+|[-–—:\s]+$/g, '')
      .trim();

    if (season === 1) {
      season = extractSeasonFromText(stem);
    }

    // Prefer file title when substantive; fall back to parent folder name (e.g. "Attack on Titan/Episode 01.mkv")
    const seriesTitle = (cleanFileTitle.length >= 3 && !/^(ep|episode|ova|special)$/i.test(cleanFileTitle))
      ? cleanFileTitle
      : (titleFromDir || cleanFileTitle || cleaned || 'Unknown Anime');

    const resolvedEp = (episode !== null && Number.isFinite(episode) && episode >= 1) ? episode : 1;
    const seriesKey = `${seriesTitle.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}::s${season}`;

    return {
      seriesTitle,
      seriesKey,
      season,
      episode: resolvedEp
    };
  }

  async function searchAniListAnime(queryText) {
    const q = String(queryText || '').trim();
    if (!q) return [];
    const cacheKey = q.toLowerCase();
    if (anilistCache.has(cacheKey)) return anilistCache.get(cacheKey);

    const gql = `
      query ($search: String) {
        Page(page: 1, perPage: 6) {
          media(search: $search, type: ANIME, sort: SEARCH_MATCH) {
            id
            idMal
            format
            episodes
            seasonYear
            title { english romaji native }
            coverImage { large medium }
            relations {
              edges {
                relationType
                node {
                  id
                  idMal
                  type
                  format
                  episodes
                  seasonYear
                  title { english romaji }
                  coverImage { large medium }
                }
              }
            }
          }
        }
      }
    `;

    try {
      const res = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ query: gql, variables: { search: q } })
      });
      if (!res.ok) return [];
      const json = await res.json();
      const list = Array.isArray(json?.data?.Page?.media) ? json.data.Page.media : [];
      anilistCache.set(cacheKey, list);
      return list;
    } catch (_) {
      return [];
    }
  }

  async function matchSeriesGroupOnAniList(group) {
    const baseQuery = group.seriesTitle;
    let candidates = [];

    if (group.season > 1) {
      candidates = await searchAniListAnime(`${baseQuery} Season ${group.season}`);
      if (!candidates.length) {
        await new Promise(r => setTimeout(r, 260));
        candidates = await searchAniListAnime(`${baseQuery} ${group.season}`);
      }
    }

    if (!candidates.length) {
      candidates = await searchAniListAnime(baseQuery);
      // If Season > 1 and we matched Season 1, follow its direct SEQUEL chain if available
      if (group.season === 2 && candidates[0]?.relations?.edges) {
        const seq = candidates[0].relations.edges.find(e => e?.relationType === 'SEQUEL' && e?.node?.type === 'ANIME' && e?.node?.format === 'TV');
        if (seq && seq.node) {
          return seq.node;
        }
      }
    }

    // Prefer TV/MOVIE over MUSIC/SPECIAL when scores are close
    const preferred = candidates.find(m => m && (m.format === 'TV' || m.format === 'MOVIE' || m.format === 'OVA' || m.format === 'ONA'));
    return preferred || candidates[0] || null;
  }

  // ── Desktop Folder Bridge ──────────────────────────────────────────────
  let pendingDesktopFolderCb = null;
  global.__wwOnDesktopFolderPicked = function (data) {
    const cb = pendingDesktopFolderCb;
    pendingDesktopFolderCb = null;
    if (typeof cb === 'function') cb(data || { cancelled: true });
  };

  let pendingDesktopSubCb = null;
  global.__wwOnDesktopSubtitleRead = function (data) {
    const cb = pendingDesktopSubCb;
    pendingDesktopSubCb = null;
    if (typeof cb === 'function') cb(data || { ok: false });
  };

  function pickDesktopFolder() {
    return new Promise((resolve) => {
      pendingDesktopFolderCb = resolve;
      try {
        global.chrome.webview.postMessage('ww:pick_local_folder');
      } catch (_) {
        pendingDesktopFolderCb = null;
        resolve({ cancelled: true });
      }
    });
  }

  function readDesktopSubtitleText(subPath) {
    return new Promise((resolve) => {
      if (!subPath || !isDesktopBridge()) { resolve(''); return; }
      const t = setTimeout(() => { pendingDesktopSubCb = null; resolve(''); }, 3000);
      pendingDesktopSubCb = (data) => {
        clearTimeout(t);
        resolve(data && data.ok ? String(data.text || '') : '');
      };
      try {
        global.chrome.webview.postMessage('ww:read_local_subtitle|' + String(subPath));
      } catch (_) {
        clearTimeout(t);
        pendingDesktopSubCb = null;
        resolve('');
      }
    });
  }

  // ── Web Folder Picker (showDirectoryPicker + webkitdirectory fallback) ─
  async function scanDirectoryHandleRecursive(dirHandle, prefix, videos, subtitles, limit = 1500) {
    if (videos.length >= limit) return;
    for await (const [name, handle] of dirHandle.entries()) {
      if (videos.length >= limit) break;
      const rel = prefix ? `${prefix}/${name}` : name;
      if (handle.kind === 'directory') {
        await scanDirectoryHandleRecursive(handle, rel, videos, subtitles, limit);
      } else if (handle.kind === 'file') {
        if (VIDEO_EXT_RE.test(name)) {
          videos.push({ kind: 'handle', handle, relativePath: rel, name });
        } else if (SUB_EXT_RE.test(name)) {
          subtitles.set(rel.replace(/\.[^.]+$/, '').toLowerCase(), { handle, name });
        }
      }
    }
  }

  async function pickWebDirectory() {
    if (typeof global.showDirectoryPicker === 'function') {
      try {
        const dirHandle = await global.showDirectoryPicker({ mode: 'read' });
        const videos = [];
        const subtitles = new Map();
        await scanDirectoryHandleRecursive(dirHandle, '', videos, subtitles, 1500);
        videos.forEach(v => {
          const stemKey = v.relativePath.replace(/\.[^.]+$/, '').toLowerCase();
          const sub = subtitles.get(stemKey);
          if (sub) { v.subtitleHandle = sub.handle; v.subtitleName = sub.name; }
        });
        return { cancelled: false, rootName: dirHandle.name || 'Folder', files: videos };
      } catch (err) {
        if (err && err.name === 'AbortError') return { cancelled: true };
      }
    }

    // Fallback: hidden <input type="file" webkitdirectory multiple>
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.multiple = true;
      input.setAttribute('webkitdirectory', '');
      input.setAttribute('directory', '');
      input.style.display = 'none';
      document.body.appendChild(input);

      let settled = false;
      const finish = (res) => {
        if (settled) return;
        settled = true;
        try { input.remove(); } catch (_) {}
        resolve(res);
      };

      input.addEventListener('change', () => {
        const all = Array.from(input.files || []);
        if (!all.length) { finish({ cancelled: true }); return; }
        const firstRel = String(all[0].webkitRelativePath || all[0].name);
        const rootName = firstRel.includes('/') ? firstRel.split('/')[0] : 'Folder';
        const subtitles = new Map();
        all.forEach(f => {
          const rel = String(f.webkitRelativePath || f.name);
          if (SUB_EXT_RE.test(f.name)) {
            subtitles.set(rel.replace(/\.[^.]+$/, '').toLowerCase(), f);
          }
        });
        const videos = all
          .filter(f => VIDEO_EXT_RE.test(f.name))
          .slice(0, 1500)
          .map(f => {
            const rel = String(f.webkitRelativePath || f.name);
            const sub = subtitles.get(rel.replace(/\.[^.]+$/, '').toLowerCase());
            return {
              kind: 'blob',
              file: f,
              relativePath: rel.startsWith(rootName + '/') ? rel.slice(rootName.length + 1) : rel,
              name: f.name,
              size: f.size,
              mimeType: f.type || 'video/mp4',
              subtitleFile: sub || null,
              subtitleName: sub ? sub.name : ''
            };
          });
        finish({ cancelled: false, rootName, files: videos });
      });

      input.addEventListener('cancel', () => finish({ cancelled: true }));
      input.click();
    });
  }

  // ── Grouping & Modal UI ────────────────────────────────────────────────
  function groupScannedFiles(rootName, files) {
    const map = new Map();
    for (const f of files) {
      const parsed = parseAnimeFileEntry(f.relativePath, f.name, rootName);
      if (!map.has(parsed.seriesKey)) {
        map.set(parsed.seriesKey, {
          key: parsed.seriesKey,
          seriesTitle: parsed.seriesTitle,
          season: parsed.season,
          selected: true,
          match: null,
          files: []
        });
      }
      map.get(parsed.seriesKey).files.push({
        ...f,
        episode: parsed.episode
      });
    }

    const groups = Array.from(map.values());
    groups.forEach(g => {
      g.files.sort((a, b) => a.episode - b.episode || String(a.name).localeCompare(String(b.name)));
      // Deduplicate identical episode numbers by keeping the larger file
      const byEp = new Map();
      g.files.forEach(item => {
        const prev = byEp.get(item.episode);
        if (!prev || (Number(item.size) || 0) > (Number(prev.size) || 0)) {
          byEp.set(item.episode, item);
        }
      });
      g.files = Array.from(byEp.values()).sort((a, b) => a.episode - b.episode);
    });
    return groups;
  }

  function ensureModalMounted() {
    if (document.getElementById(MODAL_ID)) return;
    const wrap = document.createElement('div');
    wrap.id = MODAL_ID;
    wrap.className = 'fixed inset-0 pm-scrim z-[96] hidden items-center justify-center p-3 sm:p-4';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-label', 'Import Anime Folder');
    wrap.addEventListener('pointerdown', (e) => { wrap._bdDown = (e.target === wrap); });
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap && wrap._bdDown && !scanState.importing) closeModal();
      wrap._bdDown = false;
    });

    wrap.innerHTML = `
      <div class="ww-modal-card pm-modal relative w-full max-w-2xl p-5 sm:p-6 space-y-5 max-h-[90dvh] flex flex-col">
        <div class="flex items-start justify-between gap-4 pb-4 border-b border-hairline flex-shrink-0">
          <div class="space-y-1">
            <span class="pm-mono-label text-accent">Local Library / Importer</span>
            <h3 class="pm-display text-lg sm:text-xl text-ink-primary">Import Anime Folder</h3>
            <p class="text-xs text-ink-secondary">Detect series, seasons, episodes, and matching sidecar subtitles locally.</p>
          </div>
          <button type="button" id="wwFolderCloseBtn" class="pm-btn pm-btn-secondary pm-btn-icon flex-shrink-0" aria-label="Close">
            <i class="fa-solid fa-xmark text-xs"></i>
          </button>
        </div>

        <!-- Stage 1: Start / Pick Folder -->
        <div id="wwFolderStageStart" class="space-y-4">
          <div class="rounded-control bg-canvas border border-hairline p-4 space-y-2.5 text-xs text-ink-secondary leading-body">
            <p>Select a single anime folder or your full local anime directory. WonderWatch scans video files (<code class="font-mono text-accent">.mp4</code>, <code class="font-mono text-accent">.mkv</code>, <code class="font-mono text-accent">.webm</code>) and sidecar subtitles (<code class="font-mono text-accent">.vtt</code>, <code class="font-mono text-accent">.srt</code>), matches each series via AniList, and assigns every episode automatically.</p>
            <p class="pm-mono-label text-ink-muted flex items-center gap-2 pt-1 border-t border-hairline">
              <span class="pm-status-dot"></span>
              100% Client-Side — files and directory paths never leave this device
            </p>
          </div>
          <button type="button" id="wwFolderPickBtn" class="pm-btn pm-btn-primary w-full py-3">
            <i class="fa-solid fa-folder-open text-xs"></i> Choose Folder to Scan
          </button>
        </div>

        <!-- Stage 2: Scanning / Matching Progress -->
        <div id="wwFolderStageProgress" class="hidden py-8 space-y-4 text-center">
          <div class="flex items-center justify-center">
            <span class="pm-spinner"></span>
          </div>
          <div class="space-y-1">
            <p id="wwFolderProgressTitle" class="text-sm font-medium text-ink-primary">Scanning folder...</p>
            <p id="wwFolderProgressSub" class="text-xs text-ink-secondary font-mono">Reading video files and detecting episode numbers</p>
          </div>
          <div class="max-w-xs mx-auto w-full h-1 rounded-tag bg-surface-2 overflow-hidden">
            <div id="wwFolderProgressBar" class="h-full bg-accent transition-all duration-150" style="width: 15%"></div>
          </div>
        </div>

        <!-- Stage 3: Review Matches -->
        <div id="wwFolderStageReview" class="hidden flex-1 min-h-0 flex flex-col gap-3">
          <div class="flex items-center justify-between gap-2 text-xs text-ink-secondary flex-shrink-0">
            <span id="wwFolderReviewSummary" class="font-mono text-[11px] uppercase tracking-micro text-ink-primary"></span>
            <button type="button" id="wwFolderRescanBtn" class="pm-btn pm-btn-ghost py-1.5 px-2.5 text-xs text-accent">
              <i class="fa-solid fa-folder-open text-[10px]"></i> Choose Another
            </button>
          </div>
          <div id="wwFolderReviewList" class="flex-1 min-h-0 overflow-y-auto pr-1 space-y-2 max-h-[46vh]"></div>
          <div class="flex items-center justify-end gap-2 pt-3 border-t border-hairline flex-shrink-0">
            <button type="button" id="wwFolderCancelBtn" class="pm-btn pm-btn-secondary">Cancel</button>
            <button type="button" id="wwFolderImportBtn" class="pm-btn pm-btn-primary">
              <i class="fa-solid fa-hard-drive text-xs"></i> Import to Local Library
            </button>
          </div>
        </div>

        <!-- Stage 4: Done Summary -->
        <div id="wwFolderStageDone" class="hidden space-y-4">
          <div class="rounded-control bg-canvas border border-hairline p-4 space-y-1">
            <span class="pm-mono-label text-semantic-success">Import Complete</span>
            <h4 id="wwFolderDoneTitle" class="pm-section-title text-base text-ink-primary">Import Complete</h4>
            <p id="wwFolderDoneSub" class="text-xs text-ink-secondary"></p>
          </div>
          <div id="wwFolderDoneLinks" class="space-y-1.5 max-h-52 overflow-y-auto pr-1"></div>
          <div class="flex justify-end pt-3 border-t border-hairline">
            <button type="button" id="wwFolderDoneCloseBtn" class="pm-btn pm-btn-primary">Done</button>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(wrap);

    wrap.querySelector('#wwFolderCloseBtn')?.addEventListener('click', () => { if (!scanState.importing) closeModal(); });
    wrap.querySelector('#wwFolderCancelBtn')?.addEventListener('click', () => { if (!scanState.importing) closeModal(); });
    wrap.querySelector('#wwFolderDoneCloseBtn')?.addEventListener('click', () => closeModal());
    wrap.querySelector('#wwFolderPickBtn')?.addEventListener('click', startFolderScan);
    wrap.querySelector('#wwFolderRescanBtn')?.addEventListener('click', startFolderScan);
    wrap.querySelector('#wwFolderImportBtn')?.addEventListener('click', executeFolderImport);
  }

  function showStage(stageName) {
    ['Start', 'Progress', 'Review', 'Done'].forEach(s => {
      document.getElementById(`wwFolderStage${s}`)?.classList.toggle('hidden', s !== stageName);
    });
  }

  function setProgress(pct, title, sub) {
    const bar = document.getElementById('wwFolderProgressBar');
    const tEl = document.getElementById('wwFolderProgressTitle');
    const sEl = document.getElementById('wwFolderProgressSub');
    if (bar) bar.style.width = `${Math.max(5, Math.min(100, Math.round(pct)))}%`;
    if (tEl && title) tEl.innerText = title;
    if (sEl && sub) sEl.innerText = sub;
  }

  function renderReviewList() {
    const listEl = document.getElementById('wwFolderReviewList');
    const sumEl = document.getElementById('wwFolderReviewSummary');
    if (!listEl) return;

    const totalEps = scanState.groups.reduce((acc, g) => acc + g.files.length, 0);
    if (sumEl) {
      sumEl.innerText = `Found ${totalEps} ${totalEps === 1 ? 'episode' : 'episodes'} across ${scanState.groups.length} ${scanState.groups.length === 1 ? 'series' : 'series'} in "${scanState.rootName}"`;
    }

    listEl.innerHTML = scanState.groups.map((g, idx) => {
      const m = g.match;
      const title = m ? (m.title?.english || m.title?.romaji || g.seriesTitle) : g.seriesTitle;
      const cover = m?.coverImage?.medium || m?.coverImage?.large || '';
      const epNums = g.files.map(f => f.episode);
      const minEp = Math.min(...epNums);
      const maxEp = Math.max(...epNums);
      const isMovieMatch = Boolean(m && m.format === 'MOVIE' && g.files.length === 1);
      const epRange = isMovieMatch ? 'Movie' : (minEp === maxEp ? `Ep ${minEp}` : `Ep ${minEp}–${maxEp}`);
      const subCount = g.files.filter(f => f.subtitlePath || f.subtitleHandle || f.subtitleFile).length;

      return `
        <div class="rounded-card bg-canvas border ${m ? 'border-hairline' : 'border-semantic-warning/50'} p-3 space-y-2.5">
          <div class="flex items-center gap-3">
            <input type="checkbox" ${g.selected && m ? 'checked' : ''} ${!m ? 'disabled' : ''} onchange="window.WWFolderScanner._toggleGroup(${idx}, this.checked)" class="w-4 h-4 accent-accent rounded-tag cursor-pointer flex-shrink-0">
            <div class="w-10 h-14 rounded-tag bg-surface-1 border border-hairline overflow-hidden flex-shrink-0 flex items-center justify-center">
              ${cover ? `<img src="${esc(cover)}" class="w-full h-full object-cover" alt="">` : '<i class="fa-solid fa-film text-ink-muted text-xs"></i>'}
            </div>
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="text-xs font-medium text-ink-primary truncate">${esc(title)}</span>
                ${m?.format ? `<span class="pm-tag">${esc(m.format)}</span>` : ''}
                ${!m ? '<span class="pm-tag pm-tag-warning">No Match</span>' : ''}
              </div>
              <div class="font-mono text-[11px] text-ink-secondary mt-0.5 tabular-nums">
                ${g.files.length} ${g.files.length === 1 ? 'file' : 'files'} (${epRange})${subCount > 0 ? ` · ${subCount} sub` : ''}
              </div>
              <div class="text-[11px] text-ink-muted truncate">Detected: ${esc(g.seriesTitle)}${g.season > 1 ? ` · S${g.season}` : ''}</div>
            </div>
            <button type="button" onclick="window.WWFolderScanner._toggleRematch(${idx})" class="pm-btn pm-btn-secondary py-1.5 px-2.5 text-[11px] flex-shrink-0">
              Change
            </button>
          </div>
          <div id="wwRematchBox_${idx}" class="hidden pt-2.5 border-t border-hairline space-y-2">
            <div class="flex items-center gap-1.5">
              <input id="wwRematchInput_${idx}" type="text" value="${esc(g.seriesTitle)}" placeholder="Search AniList title..." onkeydown="if(event.key==='Enter'){event.preventDefault();window.WWFolderScanner._runRematch(${idx});}" class="pm-input py-1.5 text-xs">
              <button type="button" onclick="window.WWFolderScanner._runRematch(${idx})" class="pm-btn pm-btn-primary py-1.5 px-3 text-xs flex-shrink-0">Search</button>
            </div>
            <div id="wwRematchResults_${idx}" class="space-y-1 max-h-36 overflow-y-auto"></div>
          </div>
        </div>
      `;
    }).join('');
  }

  async function startFolderScan() {
    if (scanState.importing) return;
    showStage('Progress');
    setProgress(10, 'Opening folder picker...', 'Select your anime folder');

    const picked = isDesktopBridge() ? await pickDesktopFolder() : await pickWebDirectory();
    if (!picked || picked.cancelled) {
      showStage(scanState.groups.length ? 'Review' : 'Start');
      return;
    }

    const files = Array.isArray(picked.files) ? picked.files : [];
    if (!files.length) {
      showStage('Start');
      if (typeof global.showToast === 'function') {
        global.showToast('<i class="fa-solid fa-circle-info text-semantic-warning"></i> No video files (.mp4, .mkv, .webm) found in that folder');
      }
      return;
    }

    scanState.rootName = picked.rootName || 'Folder';
    scanState.groups = groupScannedFiles(scanState.rootName, files);

    for (let i = 0; i < scanState.groups.length; i++) {
      const g = scanState.groups[i];
      const pct = 20 + ((i + 1) / scanState.groups.length) * 75;
      setProgress(pct, `Matching anime on AniList (${i + 1} / ${scanState.groups.length})`, g.seriesTitle);
      g.match = await matchSeriesGroupOnAniList(g);
      g.selected = Boolean(g.match);
      if (i < scanState.groups.length - 1) {
        await new Promise(r => setTimeout(r, 280));
      }
    }

    renderReviewList();
    showStage('Review');
  }

  function addImportedAnimeToLocalLibrary(media) {
    if (!media || !media.id) return;
    try {
      const raw = JSON.parse(localStorage.getItem('ww_watch_later') || '[]');
      const list = Array.isArray(raw) ? raw : [];
      if (!list.some(x => String(x?.id) === String(media.id))) {
        list.unshift({
          id: Number(media.id),
          malId: Number(media.idMal) || Number(media.id),
          title: media.title?.english || media.title?.romaji || 'Anime',
          image: media.coverImage?.large || media.coverImage?.medium || '',
          episodes: Number(media.episodes) || 12,
          format: media.format || 'TV',
          addedAt: Date.now()
        });
        localStorage.setItem('ww_watch_later', JSON.stringify(list.slice(0, 200)));
      }
    } catch (_) {}
  }

  async function executeFolderImport() {
    if (scanState.importing || !global.WWLocalVault) return;
    const chosen = scanState.groups.filter(g => g.selected && g.match && g.match.id);
    if (!chosen.length) {
      if (typeof global.showToast === 'function') {
        global.showToast('<i class="fa-solid fa-triangle-exclamation text-semantic-warning"></i> Select at least one matched anime to import');
      }
      return;
    }

    scanState.importing = true;
    showStage('Progress');
    const totalFiles = chosen.reduce((acc, g) => acc + g.files.length, 0);
    let doneCount = 0;
    const importedSummary = [];

    for (const g of chosen) {
      const m = g.match;
      const animeIdStr = String(m.id);
      const displayTitle = m.title?.english || m.title?.romaji || g.seriesTitle;
      let savedForSeries = 0;

      for (const f of g.files) {
        doneCount++;
        setProgress((doneCount / totalFiles) * 100, `Importing to Local Library (${doneCount} / ${totalFiles})`, `${displayTitle} — Episode ${f.episode}`);

        let subVtt = null;
        let subName = f.subtitleName || '';
        try {
          if (f.subtitlePath && isDesktopBridge()) {
            const rawSub = await readDesktopSubtitleText(f.subtitlePath);
            if (rawSub) subVtt = global.WWLocalVault.srtToWebVtt(rawSub);
          } else if (f.subtitleHandle) {
            const sf = await f.subtitleHandle.getFile();
            subVtt = global.WWLocalVault.srtToWebVtt(await sf.text());
          } else if (f.subtitleFile) {
            subVtt = global.WWLocalVault.srtToWebVtt(await f.subtitleFile.text());
          }
        } catch (_) {}

        try {
          if (f.path && isDesktopBridge() && typeof global.WWLocalVault.saveEpisodeDesktopPath === 'function') {
            await global.WWLocalVault.saveEpisodeDesktopPath(animeIdStr, f.episode, f.path, {
              name: f.name, size: f.size || 0, mimeType: f.mimeType || 'video/mp4', subtitleVtt: subVtt, subtitleName: subName
            });
            savedForSeries++;
          } else if (f.kind === 'handle' && f.handle) {
            const fileObj = await f.handle.getFile();
            await global.WWLocalVault.saveEpisodeHandle(animeIdStr, f.episode, f.handle, {
              name: f.name, size: fileObj.size || 0, mimeType: fileObj.type || 'video/mp4', subtitleVtt: subVtt, subtitleName: subName
            });
            savedForSeries++;
          } else if (f.kind === 'blob' && f.file) {
            await global.WWLocalVault.saveEpisodeBlob(animeIdStr, f.episode, f.file, {
              name: f.name, size: f.file.size || 0, mimeType: f.file.type || 'video/mp4', subtitleVtt: subVtt, subtitleName: subName
            });
            savedForSeries++;
          }
        } catch (_) {}
      }

      if (savedForSeries > 0) {
        addImportedAnimeToLocalLibrary(m);
        importedSummary.push({
          id: m.id,
          malId: m.idMal || m.id,
          title: displayTitle,
          episodes: m.episodes || g.files.length,
          firstEp: g.files[0]?.episode || 1,
          count: savedForSeries,
          cover: m.coverImage?.medium || m.coverImage?.large || ''
        });
      }
    }

    scanState.importing = false;
    const totalSaved = importedSummary.reduce((a, x) => a + x.count, 0);
    const doneTitle = document.getElementById('wwFolderDoneTitle');
    const doneSub = document.getElementById('wwFolderDoneSub');
    const doneLinks = document.getElementById('wwFolderDoneLinks');
    if (doneTitle) doneTitle.innerText = `Imported ${totalSaved} ${totalSaved === 1 ? 'Episode' : 'Episodes'}`;
    if (doneSub) doneSub.innerText = `${importedSummary.length} ${importedSummary.length === 1 ? 'series' : 'series'} matched and saved to your Local Library.`;
    if (doneLinks) {
      doneLinks.innerHTML = importedSummary.map(item => {
        const href = `watch.html?id=${encodeURIComponent(item.id)}&malId=${encodeURIComponent(item.malId)}&title=${encodeURIComponent(item.title)}&eps=${encodeURIComponent(item.episodes)}&ep=${encodeURIComponent(item.firstEp)}`;
        return `
          <a href="${href}" class="flex items-center justify-between gap-3 p-2.5 rounded-control bg-canvas hover:bg-surface-2 border border-hairline hover:border-hairline-hover transition">
            <div class="flex items-center gap-2.5 min-w-0">
              ${item.cover ? `<img src="${esc(item.cover)}" class="w-8 h-11 rounded-tag object-cover flex-shrink-0 border border-hairline" alt="">` : ''}
              <div class="min-w-0">
                <div class="text-xs font-medium text-ink-primary truncate">${esc(item.title)}</div>
                <div class="pm-mono-label text-accent mt-0.5">${item.count} ${item.count === 1 ? 'episode' : 'episodes'} saved</div>
              </div>
            </div>
            <span class="pm-tag pm-tag-accent flex-shrink-0">Watch</span>
          </a>
        `;
      }).join('');
    }
    showStage('Done');
    if (typeof scanState.onImported === 'function') {
      try { scanState.onImported(importedSummary); } catch (_) {}
    }
  }

  function openModal(opts = {}) {
    ensureModalMounted();
    scanState.onImported = typeof opts.onImported === 'function' ? opts.onImported : null;
    scanState.groups = [];
    scanState.importing = false;
    showStage('Start');
    const modal = document.getElementById(MODAL_ID);
    if (!modal) return;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }

  function closeModal() {
    const modal = document.getElementById(MODAL_ID);
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }

  global.WWFolderScanner = {
    open: openModal,
    close: closeModal,
    parseAnimeFileEntry,
    groupScannedFiles,
    _toggleGroup(idx, checked) {
      if (scanState.groups[idx]) scanState.groups[idx].selected = Boolean(checked);
    },
    _toggleRematch(idx) {
      document.getElementById(`wwRematchBox_${idx}`)?.classList.toggle('hidden');
    },
    async _runRematch(idx) {
      const input = document.getElementById(`wwRematchInput_${idx}`);
      const box = document.getElementById(`wwRematchResults_${idx}`);
      const q = (input?.value || '').trim();
      if (!q || !box) return;
      box.innerHTML = '<div class="font-mono text-[11px] text-ink-secondary py-1">Searching AniList...</div>';
      const hits = await searchAniListAnime(q);
      if (!hits.length) {
        box.innerHTML = '<div class="font-mono text-[11px] text-ink-muted py-1">No matches found.</div>';
        return;
      }
      global.WWFolderScanner._lastHits = hits;
      box.innerHTML = hits.map((h, hIdx) => {
        const t = h.title?.english || h.title?.romaji || 'Anime';
        return `
          <button type="button" onclick="window.WWFolderScanner._pickRematch(${idx}, ${hIdx})" class="w-full text-left px-2.5 py-1.5 rounded-control bg-surface-1 hover:bg-surface-2 border border-hairline hover:border-hairline-hover text-xs text-ink-primary flex items-center justify-between gap-2 transition">
            <span class="truncate">${esc(t)}</span>
            <span class="pm-mono-label text-ink-muted flex-shrink-0">${esc(h.format || 'TV')}${h.seasonYear ? ' · ' + h.seasonYear : ''}</span>
          </button>
        `;
      }).join('');
    },
    _pickRematch(groupIdx, hitIdx) {
      const hit = global.WWFolderScanner._lastHits?.[hitIdx];
      if (!hit || !scanState.groups[groupIdx]) return;
      scanState.groups[groupIdx].match = hit;
      scanState.groups[groupIdx].selected = true;
      renderReviewList();
    }
  };
})(window);
