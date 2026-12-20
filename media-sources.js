/* ============================================================================
 *  WonderWatch — Client-Side Bring-Your-Own-Stream (BYOS) Media Sources
 *  100% Local Browser Storage Only (localStorage).
 *  User-configured media URLs & templates are NEVER sent to any server,
 *  database, or remote peer.
 * ============================================================================ */
(function (global) {
  'use strict';

  const LS_SOURCES_KEY = 'ww_byos_sources_v1';
  const LS_ACTIVE_SOURCE_KEY = 'ww_byos_active_source_v1';

  const PLACEHOLDERS = [
    { token: '{anilist_id}', label: 'AniList ID', example: '16498', desc: 'Numeric AniList media ID' },
    { token: '{mal_id}', label: 'MAL ID', example: '16498', desc: 'Numeric MyAnimeList ID' },
    { token: '{title_slug}', label: 'Title Slug', example: 'attack-on-titan', desc: 'URL-friendly lowercase anime title' },
    { token: '{season}', label: 'Season', example: '1', desc: 'Detected season number (default 1)' },
    { token: '{season_padded}', label: 'Season (01)', example: '01', desc: 'Zero-padded 2-digit season number' },
    { token: '{episode}', label: 'Episode', example: '1', desc: 'Current episode number' },
    { token: '{episode_padded}', label: 'Episode (01)', example: '01', desc: 'Zero-padded 2-digit episode number' },
    { token: '{time}', label: 'Timestamp (sec)', example: '0', desc: 'Saved resume position in seconds' },
    { token: '{audio}', label: 'Audio (sub/dub)', example: 'sub', desc: 'Preferred audio track (sub or dub)' },
    { token: '{autoplay}', label: 'Autoplay (1/0)', example: '1', desc: 'Autoplay flag (1 or 0)' },
    { token: '{color}', label: 'Theme Hex', example: 'B4F030', desc: 'Active theme accent color without #' }
  ];

  const VALID_MODES = new Set(['auto', 'video', 'iframe']);

  function generateId() {
    return 'src_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function slugifyTitle(title) {
    const raw = String(title || '').trim();
    if (!raw) return 'anime';
    return raw
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'anime';
  }

  function extractSeasonNumber(title, metadata) {
    const candidates = [
      String(title || ''),
      String(metadata?.title?.english || ''),
      String(metadata?.title?.romaji || '')
    ];

    for (const text of candidates) {
      if (!text) continue;
      const mSeason = text.match(/\bseason\s*(\d{1,2})\b/i);
      if (mSeason) {
        const n = parseInt(mSeason[1], 10);
        if (n >= 1 && n <= 30) return n;
      }
      const mOrdinal = text.match(/\b(\d{1,2})(?:st|nd|rd|th)\s*season\b/i);
      if (mOrdinal) {
        const n = parseInt(mOrdinal[1], 10);
        if (n >= 1 && n <= 30) return n;
      }
      const mShort = text.match(/\bS(\d{1,2})\b/);
      if (mShort) {
        const n = parseInt(mShort[1], 10);
        if (n >= 1 && n <= 30) return n;
      }
      const mRoman = text.match(/\s(II|III|IV|V|VI|VII|VIII|IX|X)\s*$/);
      if (mRoman) {
        const romanMap = { II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 };
        if (romanMap[mRoman[1]]) return romanMap[mRoman[1]];
      }
    }
    return 1;
  }

  function validateTemplate(template) {
    const trimmed = String(template || '').trim();
    if (!trimmed) {
      return { ok: false, error: 'Please enter a media URL template.' };
    }
    if (!/^https?:\/\//i.test(trimmed)) {
      return { ok: false, error: 'URL template must start with http:// or https://.' };
    }
    if (/[\s<>"]/.test(trimmed)) {
      return { ok: false, error: 'URL template cannot contain spaces or angle brackets.' };
    }
    // Check that host portion is valid when placeholders are temporarily substituted
    try {
      const probe = trimmed
        .replace(/\{anilist_id\}/gi, '1')
        .replace(/\{mal_id\}/gi, '1')
        .replace(/\{title_slug\}/gi, 'sample-title')
        .replace(/\{season_padded\}/gi, '01')
        .replace(/\{season\}/gi, '1')
        .replace(/\{episode_padded\}/gi, '01')
        .replace(/\{episode\}/gi, '1')
        .replace(/\{timestamp\}/gi, '0')
        .replace(/\{time\}/gi, '0')
        .replace(/\{audio\}/gi, 'sub')
        .replace(/\{autoplay\}/gi, '1')
        .replace(/\{color\}/gi, 'B4F030');
      const parsed = new URL(probe);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { ok: false, error: 'Only http:// and https:// URLs are allowed.' };
      }
      if (!parsed.hostname) {
        return { ok: false, error: 'URL template must include a valid hostname.' };
      }
    } catch (_) {
      return { ok: false, error: 'URL template is not a valid URL format.' };
    }
    return { ok: true, error: '' };
  }

  function sanitizeSourceRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const template = String(raw.template || '').trim();
    if (!validateTemplate(template).ok) return null;
    const name = String(raw.name || '').trim().slice(0, 60) || 'Custom Media Source';
    const mode = VALID_MODES.has(raw.mode) ? raw.mode : 'auto';
    return {
      id: String(raw.id || generateId()),
      name,
      template,
      mode,
      enabled: raw.enabled !== false,
      createdAt: Number(raw.createdAt) || Date.now()
    };
  }

  function getSources() {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_SOURCES_KEY) || '[]');
      if (!Array.isArray(raw)) return [];
      const seen = new Set();
      const cleaned = [];
      for (const item of raw) {
        const rec = sanitizeSourceRecord(item);
        if (rec && !seen.has(rec.id)) {
          seen.add(rec.id);
          cleaned.push(rec);
        }
      }
      return cleaned;
    } catch (_) {
      return [];
    }
  }

  function saveSources(list) {
    const cleaned = Array.isArray(list)
      ? list.map(sanitizeSourceRecord).filter(Boolean)
      : [];
    try {
      localStorage.setItem(LS_SOURCES_KEY, JSON.stringify(cleaned));
    } catch (_) {}
    // Ensure active source ID remains valid
    const activeId = getActiveSourceId();
    if (activeId && !cleaned.some(s => s.id === activeId && s.enabled)) {
      const firstEnabled = cleaned.find(s => s.enabled);
      setActiveSourceId(firstEnabled ? firstEnabled.id : '');
    }
    return cleaned;
  }

  function getEnabledSources() {
    return getSources().filter(s => s.enabled);
  }

  function getActiveSourceId() {
    try {
      return String(localStorage.getItem(LS_ACTIVE_SOURCE_KEY) || '');
    } catch (_) {
      return '';
    }
  }

  function setActiveSourceId(id) {
    try {
      const val = String(id || '');
      if (val) localStorage.setItem(LS_ACTIVE_SOURCE_KEY, val);
      else localStorage.removeItem(LS_ACTIVE_SOURCE_KEY);
    } catch (_) {}
  }

  function getActiveSource() {
    const enabled = getEnabledSources();
    if (!enabled.length) return null;
    const activeId = getActiveSourceId();
    const matched = enabled.find(s => s.id === activeId);
    if (matched) return matched;
    setActiveSourceId(enabled[0].id);
    return enabled[0];
  }

  function addSource({ name, template, mode = 'auto', enabled = true }) {
    const check = validateTemplate(template);
    if (!check.ok) return { ok: false, error: check.error, source: null };
    const list = getSources();
    const record = sanitizeSourceRecord({
      id: generateId(),
      name: String(name || '').trim() || 'Custom Media Source',
      template: String(template).trim(),
      mode: VALID_MODES.has(mode) ? mode : 'auto',
      enabled: enabled !== false,
      createdAt: Date.now()
    });
    list.push(record);
    saveSources(list);
    if (record.enabled && !getActiveSourceId()) {
      setActiveSourceId(record.id);
    }
    return { ok: true, error: '', source: record };
  }

  function updateSource(id, patch) {
    const list = getSources();
    const idx = list.findIndex(s => s.id === id);
    if (idx === -1) return { ok: false, error: 'Source not found.', source: null };
    const nextTemplate = patch && patch.template !== undefined ? String(patch.template).trim() : list[idx].template;
    const check = validateTemplate(nextTemplate);
    if (!check.ok) return { ok: false, error: check.error, source: null };

    const updated = sanitizeSourceRecord({
      ...list[idx],
      ...(patch || {}),
      id: list[idx].id,
      template: nextTemplate
    });
    list[idx] = updated;
    saveSources(list);
    return { ok: true, error: '', source: updated };
  }

  function toggleSource(id) {
    const list = getSources();
    const idx = list.findIndex(s => s.id === id);
    if (idx === -1) return null;
    list[idx].enabled = !list[idx].enabled;
    saveSources(list);
    if (list[idx].enabled && !getActiveSourceId()) {
      setActiveSourceId(list[idx].id);
    }
    return list[idx];
  }

  function deleteSource(id) {
    const list = getSources().filter(s => s.id !== id);
    saveSources(list);
    if (getActiveSourceId() === id) {
      const next = list.find(s => s.enabled);
      setActiveSourceId(next ? next.id : '');
    }
    return list;
  }

  function resolveTemplate(template, ctx = {}) {
    const check = validateTemplate(template);
    if (!check.ok) {
      return { ok: false, url: '', missingPlaceholders: [], error: check.error };
    }

    const anilistId = ctx.anilistId !== undefined && ctx.anilistId !== null && String(ctx.anilistId).trim() !== ''
      ? String(ctx.anilistId).trim()
      : '';
    const malId = ctx.malId !== undefined && ctx.malId !== null && String(ctx.malId).trim() !== ''
      ? String(ctx.malId).trim()
      : '';
    const titleSlug = ctx.titleSlug ? String(ctx.titleSlug) : slugifyTitle(ctx.title || '');
    const seasonNum = Math.max(1, parseInt(ctx.season, 10) || extractSeasonNumber(ctx.title || '', ctx.metadata));
    const seasonPadded = String(seasonNum).padStart(2, '0');
    const episodeNum = Math.max(1, parseInt(ctx.episode, 10) || 1);
    const episodePadded = String(episodeNum).padStart(2, '0');
    const timeSec = Math.max(0, Math.floor(Number(ctx.time) || 0));
    const audioPref = String(ctx.audio || 'sub').toLowerCase() === 'dub' ? 'dub' : 'sub';
    const autoplayFlag = ctx.autoplay === false || ctx.autoplay === 0 || ctx.autoplay === '0' ? '0' : '1';
    const accentHex = String(ctx.color || 'B4F030').replace(/^#/, '').replace(/[^a-fA-F0-9]/g, '') || 'B4F030';

    const missing = [];
    if (/\{anilist_id\}/i.test(template) && !anilistId) missing.push('{anilist_id}');
    if (/\{mal_id\}/i.test(template) && !malId) missing.push('{mal_id}');

    const resolved = String(template).trim()
      .replace(/\{anilist_id\}/gi, encodeURIComponent(anilistId))
      .replace(/\{mal_id\}/gi, encodeURIComponent(malId))
      .replace(/\{title_slug\}/gi, encodeURIComponent(titleSlug))
      .replace(/\{season_padded\}/gi, seasonPadded)
      .replace(/\{season\}/gi, String(seasonNum))
      .replace(/\{episode_padded\}/gi, episodePadded)
      .replace(/\{episode\}/gi, String(episodeNum))
      .replace(/\{timestamp\}/gi, String(timeSec))
      .replace(/\{time\}/gi, String(timeSec))
      .replace(/\{audio\}/gi, audioPref)
      .replace(/\{autoplay\}/gi, autoplayFlag)
      .replace(/\{color\}/gi, accentHex);

    try {
      const parsed = new URL(resolved);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { ok: false, url: '', missingPlaceholders: missing, error: 'Resolved URL must use http:// or https://.' };
      }
      return {
        ok: missing.length === 0,
        url: parsed.toString(),
        missingPlaceholders: missing,
        error: missing.length ? `Missing metadata for ${missing.join(', ')}` : ''
      };
    } catch (_) {
      return { ok: false, url: '', missingPlaceholders: missing, error: 'Resolved URL is invalid.' };
    }
  }

  function detectPlaybackKind(url, mode = 'auto') {
    const cleanMode = VALID_MODES.has(mode) ? mode : 'auto';
    if (cleanMode === 'iframe') return 'iframe';

    let pathname = '';
    let search = '';
    try {
      const u = new URL(String(url || ''));
      pathname = (u.pathname || '').toLowerCase();
      search = (u.search || '').toLowerCase();
    } catch (_) {
      pathname = String(url || '').toLowerCase();
    }

    const isHls = /\.m3u8($|\?)/i.test(pathname) || /[?&](format|type)=m3u8\b/i.test(search) || /\.m3u8\b/i.test(search);
    if (isHls) return 'hls';

    const isDirectVideo = /\.(mp4|webm|mkv|ogg|ogv|mov|m4v)($|\?)/i.test(pathname);
    if (isDirectVideo || cleanMode === 'video') return 'video';

    return 'iframe';
  }

  function getHostLabel(template) {
    try {
      const probe = String(template || '')
        .replace(/\{[a-z0-9_]+\}/gi, '1');
      return new URL(probe).host;
    } catch (_) {
      return String(template || '').slice(0, 36);
    }
  }

  function exportSourcesJson() {
    const payload = {
      app: 'WonderWatch',
      version: 1,
      exportedAt: new Date().toISOString(),
      sources: getSources().map(({ name, template, mode, enabled }) => ({
        name,
        template,
        mode,
        enabled: enabled !== false
      }))
    };
    return JSON.stringify(payload, null, 2);
  }

  function importSourcesJson(jsonText) {
    let parsed;
    try {
      parsed = JSON.parse(String(jsonText || ''));
    } catch (_) {
      return { ok: false, added: 0, skipped: 0, error: 'Invalid JSON file.' };
    }
    const rawList = Array.isArray(parsed)
      ? parsed
      : (Array.isArray(parsed?.sources) ? parsed.sources : null);
    if (!rawList) {
      return { ok: false, added: 0, skipped: 0, error: 'JSON must be an array or an object with a "sources" array.' };
    }

    const existing = getSources();
    const existingTemplates = new Set(existing.map(s => s.template.trim()));
    let added = 0;
    let skipped = 0;

    for (const item of rawList) {
      const rec = sanitizeSourceRecord(item);
      if (!rec) {
        skipped++;
        continue;
      }
      if (existingTemplates.has(rec.template.trim())) {
        skipped++;
        continue;
      }
      rec.id = generateId();
      existing.push(rec);
      existingTemplates.add(rec.template.trim());
      added++;
    }

    if (added > 0) {
      saveSources(existing);
      if (!getActiveSourceId()) {
        const firstEnabled = existing.find(s => s.enabled);
        if (firstEnabled) setActiveSourceId(firstEnabled.id);
      }
    }
    return { ok: true, added, skipped, error: '' };
  }

  global.WWMediaSources = {
    LS_SOURCES_KEY,
    LS_ACTIVE_SOURCE_KEY,
    PLACEHOLDERS,
    slugifyTitle,
    extractSeasonNumber,
    validateTemplate,
    getSources,
    saveSources,
    getEnabledSources,
    getActiveSourceId,
    setActiveSourceId,
    getActiveSource,
    addSource,
    updateSource,
    toggleSource,
    deleteSource,
    exportSourcesJson,
    importSourcesJson,
    resolveTemplate,
    detectPlaybackKind,
    getHostLabel
  };
})(window);
