/* ============================================================================
 *  WonderWatch — Local Media Vault (local-vault.js)
 *  100% Client-Side Persistent Per-Episode Local File & Subtitle Storage.
 *  Uses IndexedDB + File System Access API (zero-copy FileSystemFileHandle)
 *  with automatic Blob fallback for browsers without showOpenFilePicker.
 *  User files NEVER leave the device.
 * ============================================================================ */
(function (global) {
  'use strict';

  const DB_NAME = 'ww_local_vault_v1';
  const DB_VERSION = 1;
  const STORE_EPISODES = 'episode_files';

  let dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!global.indexedDB) {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = global.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_EPISODES)) {
          const store = db.createObjectStore(STORE_EPISODES, { keyPath: 'key' });
          store.createIndex('animeId', 'animeId', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Failed to open Local Vault'));
    });
    return dbPromise;
  }

  function makeKey(animeId, episode) {
    return `ep_${String(animeId || '0')}_${Math.max(1, parseInt(episode, 10) || 1)}`;
  }

  function supportsFileSystemAccess() {
    return typeof global.showOpenFilePicker === 'function';
  }

  async function saveEpisodeHandle(animeId, episode, handle, meta = {}) {
    const db = await openDb();
    const key = makeKey(animeId, episode);
    const record = {
      key,
      animeId: String(animeId || '0'),
      episode: Math.max(1, parseInt(episode, 10) || 1),
      kind: 'handle',
      handle,
      name: String(meta.name || handle?.name || 'Local Video'),
      size: Number(meta.size) || 0,
      mimeType: String(meta.mimeType || 'video/mp4'),
      subtitleVtt: meta.subtitleVtt || null,
      subtitleName: meta.subtitleName || '',
      savedAt: Date.now()
    };
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_EPISODES, 'readwrite');
      tx.objectStore(STORE_EPISODES).put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => reject(tx.error || new Error('Failed to save file handle'));
    });
  }

  async function saveEpisodeDesktopPath(animeId, episode, filePath, meta = {}) {
    const db = await openDb();
    const key = makeKey(animeId, episode);
    const record = {
      key,
      animeId: String(animeId || '0'),
      episode: Math.max(1, parseInt(episode, 10) || 1),
      kind: 'desktop_path',
      filePath: String(filePath || ''),
      name: String(meta.name || 'Local Video'),
      size: Number(meta.size) || 0,
      mimeType: String(meta.mimeType || 'video/mp4'),
      subtitleVtt: meta.subtitleVtt || null,
      subtitleName: meta.subtitleName || '',
      savedAt: Date.now()
    };
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_EPISODES, 'readwrite');
      tx.objectStore(STORE_EPISODES).put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => reject(tx.error || new Error('Failed to save local file path'));
    });
  }

  async function saveEpisodeBlob(animeId, episode, file, meta = {}) {
    const db = await openDb();
    const key = makeKey(animeId, episode);
    const record = {
      key,
      animeId: String(animeId || '0'),
      episode: Math.max(1, parseInt(episode, 10) || 1),
      kind: 'blob',
      blob: file,
      name: String(meta.name || file?.name || 'Local Video'),
      size: Number(file?.size) || 0,
      mimeType: String(file?.type || meta.mimeType || 'video/mp4'),
      subtitleVtt: meta.subtitleVtt || null,
      subtitleName: meta.subtitleName || '',
      savedAt: Date.now()
    };
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_EPISODES, 'readwrite');
      tx.objectStore(STORE_EPISODES).put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => reject(tx.error || new Error('Failed to save file blob'));
    });
  }

  async function getEpisodeRecord(animeId, episode) {
    try {
      const db = await openDb();
      const key = makeKey(animeId, episode);
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_EPISODES, 'readonly');
        const req = tx.objectStore(STORE_EPISODES).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch (_) {
      return null;
    }
  }

  async function saveEpisodeSubtitle(animeId, episode, vttText, subtitleName) {
    const db = await openDb();
    const key = makeKey(animeId, episode);
    const existing = await getEpisodeRecord(animeId, episode);
    const record = existing
      ? { ...existing, subtitleVtt: vttText, subtitleName: String(subtitleName || 'Subtitles.vtt'), savedAt: Date.now() }
      : {
          key,
          animeId: String(animeId || '0'),
          episode: Math.max(1, parseInt(episode, 10) || 1),
          kind: 'subtitle_only',
          name: '',
          size: 0,
          mimeType: '',
          subtitleVtt: vttText,
          subtitleName: String(subtitleName || 'Subtitles.vtt'),
          savedAt: Date.now()
        };
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_EPISODES, 'readwrite');
      tx.objectStore(STORE_EPISODES).put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function deleteEpisodeRecord(animeId, episode) {
    try {
      const db = await openDb();
      const key = makeKey(animeId, episode);
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_EPISODES, 'readwrite');
        tx.objectStore(STORE_EPISODES).delete(key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
    } catch (_) {
      return false;
    }
  }

  async function listAnimeVaultEpisodes(animeId) {
    try {
      const db = await openDb();
      const targetId = String(animeId || '0');
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_EPISODES, 'readonly');
        const idx = tx.objectStore(STORE_EPISODES).index('animeId');
        const req = idx.getAll(targetId);
        req.onsuccess = () => {
          const rows = (req.result || []).filter(r => r && (r.kind === 'handle' || r.kind === 'blob' || r.kind === 'desktop_path'));
          resolve(rows);
        };
        req.onerror = () => reject(req.error);
      });
    } catch (_) {
      return [];
    }
  }

  async function countAllVaultedEpisodes() {
    try {
      const db = await openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_EPISODES, 'readonly');
        const req = tx.objectStore(STORE_EPISODES).getAll();
        req.onsuccess = () => {
          const rows = (req.result || []).filter(r => r && (r.kind === 'handle' || r.kind === 'blob' || r.kind === 'desktop_path'));
          resolve(rows.length);
        };
        req.onerror = () => reject(req.error);
      });
    } catch (_) {
      return 0;
    }
  }

  async function resolveRecordToFile(record, { requestPermission = false } = {}) {
    if (!record) return { status: 'missing', file: null };
    if (record.kind === 'blob' && record.blob) {
      return { status: 'ready', file: record.blob, name: record.name };
    }
    if (record.kind === 'handle' && record.handle) {
      try {
        const h = record.handle;
        let perm = 'granted';
        if (typeof h.queryPermission === 'function') {
          perm = await h.queryPermission({ mode: 'read' });
        }
        if (perm !== 'granted') {
          if (!requestPermission) {
            return { status: 'needs_permission', file: null, name: record.name, record };
          }
          if (typeof h.requestPermission === 'function') {
            perm = await h.requestPermission({ mode: 'read' });
          }
        }
        if (perm !== 'granted') {
          return { status: 'needs_permission', file: null, name: record.name, record };
        }
        const file = await h.getFile();
        return { status: 'ready', file, name: file.name || record.name };
      } catch (err) {
        return { status: 'error', file: null, error: err?.message || 'File moved or inaccessible', name: record.name };
      }
    }
    return { status: 'missing', file: null };
  }

  async function pickVideoFileWithHandle() {
    if (!supportsFileSystemAccess()) return null;
    const [handle] = await global.showOpenFilePicker({
      multiple: false,
      excludeAcceptAllOption: false,
      types: [
        {
          description: 'Video Files',
          accept: {
            'video/*': ['.mp4', '.webm', '.mkv', '.mov', '.m4v', '.ogg']
          }
        }
      ]
    });
    if (!handle) return null;
    const file = await handle.getFile();
    return { handle, file };
  }

  function srtToWebVtt(srtText) {
    const clean = String(srtText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
    if (/^WEBVTT/i.test(clean)) return clean;
    const body = clean
      .replace(/^\uFEFF/, '')
      .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
    return 'WEBVTT\n\n' + body + '\n';
  }

  global.WWLocalVault = {
    makeKey,
    supportsFileSystemAccess,
    saveEpisodeHandle,
    saveEpisodeDesktopPath,
    saveEpisodeBlob,
    saveEpisodeSubtitle,
    getEpisodeRecord,
    deleteEpisodeRecord,
    listAnimeVaultEpisodes,
    countAllVaultedEpisodes,
    resolveRecordToFile,
    pickVideoFileWithHandle,
    srtToWebVtt
  };
})(window);
