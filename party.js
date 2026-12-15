/* ==========================================================================
   WonderWatch — Watch Together & Built-in WebRTC Voice Chat (party.js)
   Star-topology P2P room sync + Full-mesh WebRTC voice chat via PeerJS
   Works seamlessly on Web browsers, Windows Desktop (WebView2), and Android
   ========================================================================== */
(function () {
  'use strict';

  const PEER_PREFIX = 'ww-party-';
  const GUEST_PREFIX = 'ww-guest-';
  const LS_NICKNAME = 'ww_party_nickname';
  const LS_MIC_ID = 'ww_party_mic_id';
  const LS_PTT = 'ww_party_ptt';
  const LS_VOICE_ISOLATION = 'ww_party_voice_isolation';
  const SS_REJOIN = 'ww_party_rejoin_v1';
  const SS_CLIENT_ID = 'ww_party_client_id_v1';
  const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

  const ICE_SERVERS = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
    {
      urls: [
        'turn:openrelay.metered.ca:80',
        'turn:openrelay.metered.ca:443',
        'turn:openrelay.metered.ca:443?transport=tcp',
        'turns:openrelay.metered.ca:443?transport=tcp'
      ],
      username: 'openrelayproject',
      credential: 'openrelayproject'
    }
  ];

  const REACTIONS = ['🔥', '😂', '😱', '😭', '❤️', '👏'];

  // ── Runtime State ───────────────────────────────────────────────────────
  const state = {
    active: false,
    connecting: false,
    isHost: false,
    roomCode: '',
    clientId: '',
    myPeerId: '',
    myName: '',
    myAvatar: '',
    hostPeerId: '',
    hostControlsOnly: true,
    isSynced: false,
    autoSyncOnWelcome: null,
    syncRequestFallbackTimer: null,
    bufferGraceUntil: 0,
    pendingUrlJoin: null,
    autoSeekEnabled: true,
    peer: null,
    // Host: Map<peerId, DataConnection>; Guest: single hostConn
    guestConns: new Map(),
    hostConn: null,
    // Roster: Map<peerId, { peerId, clientId, uid, name, avatar, isHost, inVoice, muted, deafened, speaking, lastSeenAt }>
    members: new Map(),
    // Room playback state (authoritative on host, mirrored on guest — metadata, timestamps & SHA-256 hash ONLY, never user media URLs)
    roomState: {
      animeId: '',
      malId: '',
      animeTitle: '',
      totalEpisodes: 12,
      episode: 1,
      timeSec: 0,
      timestamp: 0,
      paused: true,
      isPlaying: false,
      mediaHash: '',
      hasTelemetry: false,
      hasPausedTelemetry: false,
      updatedAt: 0
    },
    // One-way SHA-256 media match verification state (never hashes URLs or filenames)
    localMediaHash: '',
    localMediaHashKey: '',
    mediaMatchStatus: 'no_media', // 'matched' | 'mismatch' | 'no_media' | 'host_pending'
    forceSyncOverride: false,
    mismatchPromptOpen: false,
    hashComputeSeq: 0,
    // Sync guards
    remoteApplyingUntil: 0,
    lastBroadcastAt: 0,
    lastSeekBroadcastAt: 0,
    pauseDebounceTimer: null,
    seekDebounceTimer: null,
    pendingSeekBroadcast: null,
    lastHardSeekAt: 0,
    lastKnownPaused: true,
    lastKnownTime: 0,
    lastKnownTimeAt: 0,
    guestLastTime: 0,
    guestLastTimeAt: 0,
    guestLastPaused: null,
    lastRemoteSeekTarget: null,
    lastRemoteSeekAt: 0,
    estimatedRttMs: 0,
    heartbeatTimer: null,
    pingTimer: null,
    syncUiTimer: null,
    // Chat
    messages: [],
    unreadCount: 0,
    panelCollapsed: false,
    activeTab: 'chat', // 'chat' | 'members'
    // Voice Chat
    inVoice: false,
    joiningVoice: false,
    switchingMic: false,
    hasRealMic: false,
    muted: false,
    deafened: false,
    wasMutedBeforeDeafen: false,
    pttEnabled: localStorage.getItem(LS_PTT) === 'true',
    pttHolding: false,
    pttReleaseTimer: null,
    voiceIsolation: ['strong', 'standard', 'off'].includes(localStorage.getItem(LS_VOICE_ISOLATION))
      ? localStorage.getItem(LS_VOICE_ISOLATION)
      : 'strong',
    selectedMicId: localStorage.getItem(LS_MIC_ID) || '',
    activeMicLabel: '',
    micDevices: [],
    rawMicStream: null,
    localStream: null,
    dspNodes: null,
    dspNoiseFloor: 6,
    dspGateOpen: false,
    dspGateHoldUntil: 0,
    dspTimer: null,
    dummyAudioCtx: null,
    audioCtx: null,
    localSourceNode: null,
    localAnalyser: null,
    localMicLevel: 0,
    localSpeaking: false,
    localSpeakHoldUntil: 0,
    pendingIncomingCalls: [],
    // Map<remotePeerId, { call, stream, connected, audioEl, analyser, sourceNode, volume, speaking, speakHoldUntil, createdAt }>
    voicePeers: new Map(),
    vadTimer: null,
    voiceHealTimer: null,
    audioBlockedByAutoplay: false,
    volumePopoverPeerId: null,
    settingsOpen: false,
    // Reconnect & initial frame sync
    reconnecting: false,
    reconnectAttempt: 0,
    explicitCloseByHost: false,
    pendingInitialSync: null,
    reconnectTimer: null,
    navigatingIntentionally: false
  };

  // ── One-Way SHA-256 Media Match Verification ────────────────────────────
  // Hashes ONLY (anilist_id + episode + Math.round(durationSec)).
  // NEVER hashes, stores, or transmits any stream URL, template, filename, or path.
  const SHA256_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);

  function sha256SyncHex(str) {
    const bytes = new TextEncoder().encode(String(str));
    const bitLen = bytes.length * 8;
    const paddedLen = (((bytes.length + 9 + 63) >> 6) << 6);
    const buf = new Uint8Array(paddedLen);
    buf.set(bytes);
    buf[bytes.length] = 0x80;
    const view = new DataView(buf.buffer);
    view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
    view.setUint32(paddedLen - 4, bitLen >>> 0, false);

    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const w = new Uint32Array(64);

    for (let off = 0; off < paddedLen; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
        const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ ((~e) & g);
        const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7].map(n => n.toString(16).padStart(8, '0')).join('');
  }

  async function computeMediaHash(anilistId, episode, durationSec) {
    const dur = Math.round(Number(durationSec) || 0);
    const aid = String(anilistId || '').trim();
    const ep = Math.max(1, Math.floor(Number(episode) || 1));
    if (!aid || dur <= 0) return '';
    const canonical = `${aid}:${ep}:${dur}`;
    try {
      if (window.crypto && window.crypto.subtle && typeof window.crypto.subtle.digest === 'function') {
        const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
        return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
      }
    } catch (_) {}
    return sha256SyncHex(canonical);
  }

  function isGuestSyncPermitted() {
    if (state.isHost) return true;
    return state.mediaMatchStatus === 'matched' || Boolean(state.forceSyncOverride);
  }

  function evaluateGuestMediaMatch() {
    if (state.isHost) {
      state.mediaMatchStatus = state.localMediaHash ? 'matched' : 'no_media';
      return state.mediaMatchStatus;
    }
    const guestHash = String(state.localMediaHash || '');
    const hostHash = String(state.roomState.mediaHash || '');
    let nextStatus = 'no_media';
    if (!guestHash) {
      nextStatus = 'no_media';
    } else if (!hostHash) {
      nextStatus = 'host_pending';
    } else if (guestHash === hostHash) {
      nextStatus = 'matched';
    } else {
      nextStatus = 'mismatch';
    }

    const prevStatus = state.mediaMatchStatus;
    state.mediaMatchStatus = nextStatus;

    if (nextStatus === 'matched') {
      state.mismatchPromptOpen = false;
      state.forceSyncOverride = false;
      if (prevStatus === 'mismatch' || prevStatus === 'no_media' || prevStatus === 'host_pending') {
        if (state.active) {
          toast('<i class="fa-solid fa-shield-check text-brand-400"></i> Video source verified! Press <b>Sync</b> to sync with the host.');
        }
      }
    } else if (!state.forceSyncOverride && state.active && state.isSynced) {
      // Automatically pause sync whenever the guest's loaded media does not match the host's hash!
      state.isSynced = false;
      state.pendingInitialSync = null;
      state.lastRemoteSeekTarget = null;
      const me = state.members.get(state.myPeerId);
      if (me) me.synced = false;
      sendToHost({ type: 'sync_mode', synced: false });
      const b = bridge();
      if (b) b.applyPlaybackCommand('reset_rate', 0);
    }

    if (state.active) {
      renderHashBanner();
      renderSyncStrip();
    }
    return nextStatus;
  }

  async function refreshLocalMediaHash(broadcastIfHostChanged = true) {
    const b = bridge();
    if (!b) return '';
    const cur = b.getState();
    const dur = Math.round(Number(cur.durationSec) || 0);
    const key = (cur.animeId && dur > 0) ? `${cur.animeId}:${cur.episode}:${dur}` : '';

    if (key === state.localMediaHashKey) {
      if (state.isHost) {
        state.roomState.mediaHash = state.localMediaHash;
      } else {
        evaluateGuestMediaMatch();
      }
      return state.localMediaHash;
    }

    const seq = ++state.hashComputeSeq;
    state.localMediaHashKey = key;
    const nextHash = key ? await computeMediaHash(cur.animeId, cur.episode, dur) : '';
    if (seq !== state.hashComputeSeq) return state.localMediaHash;

    const prevHash = state.localMediaHash;
    state.localMediaHash = nextHash;

    if (state.isHost) {
      state.roomState.mediaHash = nextHash;
      state.roomState.timestamp = state.roomState.timeSec;
      state.roomState.isPlaying = !state.roomState.paused;
      if (broadcastIfHostChanged && state.active && prevHash !== nextHash && state.guestConns.size > 0) {
        broadcastToGuests({
          type: 'state_sync',
          action: 'sync',
          timestamp: state.roomState.timeSec,
          isPlaying: !state.roomState.paused,
          mediaHash: nextHash,
          roomState: state.roomState,
          forceSeek: false
        });
      }
      if (state.active) renderSyncStrip();
    } else {
      evaluateGuestMediaMatch();
    }
    return nextHash;
  }

  function onLocalMediaMetadataChanged() {
    refreshLocalMediaHash(true);
  }

  function enableForceSyncOverride() {
    if (!state.active || state.isHost) return;
    state.forceSyncOverride = true;
    state.mismatchPromptOpen = false;
    setSyncedMode(true, { fromForceOverride: true });
  }

  function disableForceSyncOverride() {
    if (!state.active || state.isHost) return;
    state.forceSyncOverride = false;
    if (state.mediaMatchStatus !== 'matched' && state.isSynced) {
      setSyncedMode(false, { reason: 'hash_mismatch' });
    }
    renderHashBanner();
    renderSyncStrip();
  }

  // ── Helpers ─────────────────────────────────────────────────────────────
  function bridge() {
    return window.__wwWatchBridge || null;
  }

  function isNativeClient() {
    const b = bridge();
    if (b && typeof b.isNativeClient === 'function') return Boolean(b.isNativeClient());
    return Boolean(
      window.__WONDERWATCH_DESKTOP__ ||
      window.__WONDERWATCH_APP__ ||
      (window.chrome && window.chrome.webview && typeof window.chrome.webview.postMessage === 'function') ||
      (window.WonderWatchAndroid && typeof window.WonderWatchAndroid.controlPartyVideo === 'function') ||
      /WonderWatchDesktop|WonderWatchApp/i.test(navigator.userAgent || '')
    );
  }

  function isLoggedIn() {
    const b = bridge();
    if (b && typeof b.isLoggedIn === 'function') return Boolean(b.isLoggedIn());
    const u = b && typeof b.getUserInfo === 'function' ? b.getUserInfo() : null;
    return Boolean(u && u.uid);
  }

  function canUseWatchTogether() {
    return isNativeClient() && isLoggedIn();
  }

  function guardWatchTogetherAccess() {
    if (!isNativeClient()) {
      toast('<i class="fa-solid fa-desktop text-amber-400"></i> Watch Together is only available in the WonderWatch Desktop &amp; Android apps.');
      return false;
    }
    if (!isLoggedIn()) {
      toast('<i class="fa-solid fa-user-lock text-amber-400"></i> Please log in to use Watch Together.');
      const b = bridge();
      if (b && typeof b.openAuthLogin === 'function') b.openAuthLogin();
      return false;
    }
    return true;
  }

  function esc(str) {
    const b = bridge();
    if (b && typeof b.escapeHtml === 'function') return b.escapeHtml(String(str ?? ''));
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(html) {
    const b = bridge();
    if (b && typeof b.showToast === 'function') b.showToast(html);
  }

  function generateCode(len = 6) {
    let out = '';
    const arr = new Uint8Array(len);
    if (window.crypto && crypto.getRandomValues) {
      crypto.getRandomValues(arr);
      for (let i = 0; i < len; i++) out += CODE_ALPHABET[arr[i] % CODE_ALPHABET.length];
    } else {
      for (let i = 0; i < len; i++) out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    }
    return out;
  }

  function normalizeRoomCode(raw) {
    if (!raw) return '';
    const str = String(raw).trim();
    // Allow pasting full invite URLs like https://.../watch.html?id=21&party=K7M9XP
    const m = str.match(/[?&]party=([A-Za-z0-9_-]{4,12})/i);
    if (m) return m[1].toUpperCase();
    return str.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 10);
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    if (hrs > 0) {
      return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  function getEstimatedHostTime() {
    const rs = state.roomState;
    if (!rs) return 0;
    let t = Number(rs.timeSec) || 0;
    if (!rs.paused && rs.updatedAt > 0) {
      const elapsedSec = Math.max(0, (Date.now() - rs.updatedAt + (state.estimatedRttMs * 0.5)) / 1000);
      t += elapsedSec;
    }
    return Math.max(0, t);
  }

  function getDefaultNickname() {
    const b = bridge();
    const u = b ? b.getUserInfo() : {};
    if (u && u.name) return u.name.trim().slice(0, 24);
    const saved = (localStorage.getItem(LS_NICKNAME) || '').trim();
    if (saved) return saved.slice(0, 24);
    return 'Watcher-' + generateCode(4);
  }

  function getUserAvatar() {
    const b = bridge();
    const u = b ? b.getUserInfo() : {};
    return (u && u.photoURL) ? u.photoURL : '';
  }

  function getUserUid() {
    const b = bridge();
    const u = b ? b.getUserInfo() : {};
    return (u && u.uid) ? String(u.uid) : '';
  }

  function getClientId() {
    if (state.clientId) return state.clientId;
    try {
      const existing = sessionStorage.getItem(SS_CLIENT_ID);
      if (existing && existing.length >= 6) {
        state.clientId = existing;
        return existing;
      }
      const created = 'cid_' + generateCode(10).toLowerCase();
      sessionStorage.setItem(SS_CLIENT_ID, created);
      state.clientId = created;
      return created;
    } catch (_) {
      state.clientId = 'cid_' + generateCode(10).toLowerCase();
      return state.clientId;
    }
  }

  function getInitial(name) {
    const clean = String(name || 'W').trim();
    return clean ? clean.charAt(0).toUpperCase() : 'W';
  }

  // Subtle Web Audio cues for party & voice chat (respects soundCues setting)
  let cueCtx = null;
  function playVoiceTone(kind) {
    try {
      const raw = JSON.parse(localStorage.getItem('ww_user_settings_v1') || '{}');
      if (raw && raw.soundCues === false) return;
    } catch (_) {}
    try {
      if (!cueCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        cueCtx = new Ctx();
      }
      if (cueCtx.state === 'suspended') cueCtx.resume().catch(() => {});
      const now = cueCtx.currentTime;
      const playNote = (freq, startOffset, dur, vol = 0.04, type = 'sine') => {
        const osc = cueCtx.createOscillator();
        const gain = cueCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(0.0001, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(vol, now + startOffset + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + dur);
        osc.connect(gain);
        gain.connect(cueCtx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + dur + 0.02);
      };

      if (kind === 'join') {
        playNote(523.25, 0, 0.09, 0.045);
        playNote(659.25, 0.07, 0.12, 0.045);
      } else if (kind === 'leave') {
        playNote(523.25, 0, 0.09, 0.04);
        playNote(392.0, 0.07, 0.13, 0.04);
      } else if (kind === 'mute') {
        playNote(340, 0, 0.07, 0.035);
      } else if (kind === 'unmute') {
        playNote(580, 0, 0.07, 0.035);
      } else if (kind === 'chat') {
        playNote(740, 0, 0.06, 0.022);
      } else if (kind === 'tick') {
        playNote(660, 0, 0.08, 0.05);
      } else if (kind === 'go') {
        playNote(880, 0, 0.14, 0.06);
        playNote(1174.66, 0.07, 0.18, 0.05);
      }
    } catch (_) {}
  }

  // Lazy load PeerJS with CDN fallback
  let peerJsPromise = null;
  function ensurePeerJsLoaded() {
    if (typeof window.Peer === 'function') return Promise.resolve();
    if (peerJsPromise) return peerJsPromise;
    peerJsPromise = new Promise((resolve, reject) => {
      const urls = [
        'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js',
        'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js'
      ];
      let idx = 0;
      const tryNext = () => {
        if (typeof window.Peer === 'function') return resolve();
        if (idx >= urls.length) {
          peerJsPromise = null;
          return reject(new Error('Could not load PeerJS library. Check your internet connection.'));
        }
        const s = document.createElement('script');
        s.src = urls[idx++];
        s.async = true;
        s.onload = () => {
          if (typeof window.Peer === 'function') resolve();
          else tryNext();
        };
        s.onerror = () => tryNext();
        document.head.appendChild(s);
      };
      tryNext();
    });
    return peerJsPromise;
  }

  // ── UI Injection (Styles + Modal + Panel + Overlays) ───────────────────
  let uiInjected = false;
  function injectPartyStylesAndMarkup() {
    if (uiInjected) return;
    uiInjected = true;

    const style = document.createElement('style');
    style.id = 'wwPartyStyles';
    style.textContent = `
      @keyframes wwPartyFloatUp {
        0% { transform: translateY(0) scale(0.75); opacity: 0; }
        15% { transform: translateY(-18px) scale(1.12); opacity: 1; }
        80% { opacity: 0.95; }
        100% { transform: translateY(-150px) scale(1.0); opacity: 0; }
      }
      .ww-party-reaction-pop {
        animation: wwPartyFloatUp 2.1s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        filter: drop-shadow(0 6px 14px rgba(0, 0, 0, 0.75));
      }
      @keyframes wwVoiceRingPulse {
        0%, 100% { box-shadow: 0 0 0 2px rgba(59, 255, 83, 0.9), 0 0 14px rgba(59, 255, 83, 0.45); }
        50% { box-shadow: 0 0 0 3px rgba(59, 255, 83, 1), 0 0 22px rgba(59, 255, 83, 0.7); }
      }
      .ww-speaking-ring {
        animation: wwVoiceRingPulse 0.9s ease-in-out infinite;
      }
      @keyframes wwEqBar {
        0%, 100% { transform: scaleY(0.32); }
        50% { transform: scaleY(1); }
      }
      .ww-eq-bars span {
        display: inline-block;
        width: 2.5px;
        height: 11px;
        border-radius: 9999px;
        background: var(--ww-brand-400, #3BFF53);
        transform-origin: bottom;
        animation: wwEqBar 0.55s ease-in-out infinite;
      }
      .ww-eq-bars span:nth-child(2) { animation-delay: 0.14s; height: 14px; }
      .ww-eq-bars span:nth-child(3) { animation-delay: 0.28s; height: 9px; }
      #wwPartyAudioSink {
        position: fixed;
        left: -9999px;
        top: 0;
        width: 1px;
        height: 1px;
        overflow: hidden;
        pointer-events: none;
      }
    `;
    document.head.appendChild(style);

    // Hidden container for remote WebRTC <audio> elements
    const sink = document.createElement('div');
    sink.id = 'wwPartyAudioSink';
    document.body.appendChild(sink);

    // Inject in-player overlays (reactions, live speaking HUD) inside .ww-player-shell
    const shell = document.querySelector('.ww-player-shell');
    if (shell && !document.getElementById('wwPartyReactionLayer')) {
      const overlayHtml = `
        <div id="wwPartyVoiceHud" class="hidden absolute top-3 left-3 z-20 pointer-events-none flex flex-wrap items-center gap-1.5 max-w-[75%]"></div>
        <div id="wwPartyReactionLayer" class="absolute inset-0 z-20 pointer-events-none overflow-hidden rounded-3xl"></div>
      `;
      shell.insertAdjacentHTML('beforeend', overlayHtml);
    }

    // Inject Watch Together Launcher Modal
    if (!document.getElementById('wwPartyModal')) {
      const modalHtml = `
        <div id="wwPartyModal" onpointerdown="this._bdDown=(event.target===this)" onclick="if(event.target===this && this._bdDown) window.WWParty.closeModal(); this._bdDown=false;" class="fixed inset-0 bg-black/80 backdrop-blur-md z-[88] hidden items-center justify-center p-3 sm:p-4">
          <div class="relative w-full max-w-md bg-surface-900 border border-zinc-700/80 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-2xl space-y-4 ring-1 ring-white/5 max-h-[90dvh] overflow-y-auto">
            <button type="button" onclick="window.WWParty.closeModal()" class="absolute top-4 right-4 w-8 h-8 rounded-xl bg-surface-800 hover:bg-surface-750 border border-zinc-700/60 text-zinc-400 hover:text-white flex items-center justify-center text-xs transition" aria-label="Close">
              <i class="fa-solid fa-xmark"></i>
            </button>

            <div class="flex items-center gap-3 pr-8">
              <div class="w-10 h-10 rounded-2xl bg-brand-500/15 border border-brand-500/35 text-brand-400 flex items-center justify-center text-base flex-shrink-0">
                <i class="fa-solid fa-users"></i>
              </div>
              <div>
                <h3 class="text-base sm:text-lg font-heading font-black text-white leading-tight">Watch Together</h3>
                <p class="text-[11px] text-zinc-400">Sync playback &amp; talk in real-time voice chat</p>
              </div>
            </div>

            <!-- Tabs -->
            <div class="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-surface-950 border border-zinc-800/90">
              <button type="button" id="wwPartyTabCreate" onclick="window.WWParty.switchModalTab('create')" class="py-2 rounded-xl text-xs font-heading font-bold transition bg-brand-500 text-black shadow">
                <i class="fa-solid fa-plus mr-1"></i> Create Party
              </button>
              <button type="button" id="wwPartyTabJoin" onclick="window.WWParty.switchModalTab('join')" class="py-2 rounded-xl text-xs font-heading font-bold transition text-zinc-400 hover:text-white">
                <i class="fa-solid fa-right-to-bracket mr-1"></i> Join Party
              </button>
            </div>

            <!-- Display Name -->
            <div class="space-y-1.5">
              <label for="wwPartyNickInput" class="block text-[11px] font-heading font-bold uppercase tracking-wider text-zinc-400">Display Name</label>
              <input id="wwPartyNickInput" type="text" maxlength="24" placeholder="Your name in the room" class="w-full bg-surface-950 border border-zinc-800 focus:border-brand-500 rounded-xl px-3.5 py-2.5 text-sm sm:text-xs text-white placeholder-zinc-500 focus:outline-none transition" />
            </div>

            <!-- Create Panel -->
            <div id="wwPartyCreateView" class="space-y-3">
              <label class="flex items-center justify-between gap-3 p-3 rounded-2xl bg-surface-950/90 border border-zinc-800/80 cursor-pointer hover:border-zinc-700 transition">
                <div class="min-w-0">
                  <div class="text-xs font-bold text-white flex items-center gap-1.5"><i class="fa-solid fa-crown text-amber-400 text-[10px]"></i> Host-Only Controls</div>
                  <div class="text-[11px] text-zinc-400">Only you can change episodes or seek playback</div>
                </div>
                <input id="wwPartyHostOnlyCheck" type="checkbox" checked class="w-4 h-4 accent-[#3BFF53] rounded cursor-pointer flex-shrink-0" />
              </label>

              <label class="flex items-center justify-between gap-3 p-3 rounded-2xl bg-surface-950/90 border border-zinc-800/80 cursor-pointer hover:border-zinc-700 transition">
                <div class="min-w-0">
                  <div class="text-xs font-bold text-white flex items-center gap-1.5"><i class="fa-solid fa-microphone text-brand-400 text-[10px]"></i> Start with Voice Chat</div>
                  <div class="text-[11px] text-zinc-400">Connect your microphone right when the room opens</div>
                </div>
                <input id="wwPartyCreateVoiceCheck" type="checkbox" checked class="w-4 h-4 accent-[#3BFF53] rounded cursor-pointer flex-shrink-0" />
              </label>

              <button id="wwPartyCreateSubmitBtn" type="button" onclick="window.WWParty.createRoomFromModal()" class="w-full bg-brand-500 hover:bg-brand-400 text-black font-heading font-black py-3 px-4 rounded-xl text-xs uppercase tracking-wider transition shadow-lg shadow-brand-500/20 flex items-center justify-center gap-2">
                <i class="fa-solid fa-tower-broadcast"></i> Create Watch Party
              </button>
            </div>

            <!-- Join Panel -->
            <div id="wwPartyJoinView" class="hidden space-y-3">
              <div class="space-y-1.5">
                <label for="wwPartyCodeInput" class="block text-[11px] font-heading font-bold uppercase tracking-wider text-zinc-400">Room Code or Invite Link</label>
                <input id="wwPartyCodeInput" type="text" autocomplete="off" placeholder="e.g. K7M9XP or paste invite link" class="w-full bg-surface-950 border border-zinc-800 focus:border-brand-500 rounded-xl px-3.5 py-2.5 text-sm font-heading font-bold tracking-widest uppercase text-brand-400 placeholder-zinc-500 placeholder:tracking-normal placeholder:font-sans placeholder:normal-case focus:outline-none transition" />
              </div>

              <label class="flex items-center justify-between gap-3 p-3 rounded-2xl bg-surface-950/90 border border-zinc-800/80 cursor-pointer hover:border-zinc-700 transition">
                <div class="min-w-0">
                  <div class="text-xs font-bold text-white flex items-center gap-1.5"><i class="fa-solid fa-headset text-brand-400 text-[10px]"></i> Join Voice Chat</div>
                  <div class="text-[11px] text-zinc-400">Connect voice audio automatically (starts muted if no mic)</div>
                </div>
                <input id="wwPartyJoinVoiceCheck" type="checkbox" checked class="w-4 h-4 accent-[#3BFF53] rounded cursor-pointer flex-shrink-0" />
              </label>

              <button id="wwPartyJoinSubmitBtn" type="button" onclick="window.WWParty.joinRoomFromModal()" class="w-full bg-brand-500 hover:bg-brand-400 text-black font-heading font-black py-3 px-4 rounded-xl text-xs uppercase tracking-wider transition shadow-lg shadow-brand-500/20 flex items-center justify-center gap-2">
                <i class="fa-solid fa-right-to-bracket"></i> Join Party
              </button>
            </div>

            <div id="wwPartyModalError" class="hidden text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-xl px-3 py-2"></div>
          </div>
        </div>
      `;
      document.body.insertAdjacentHTML('beforeend', modalHtml);

      // Submit on Enter inside room code input
      const codeInput = document.getElementById('wwPartyCodeInput');
      if (codeInput) {
        codeInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            window.WWParty.joinRoomFromModal();
          }
        });
      }
    }

    // Bind global hotkeys (M = mute mic, V = Push-to-Talk, Escape = close modal)
    document.addEventListener('keydown', handlePartyKeyDown);
    document.addEventListener('keyup', handlePartyKeyUp);
    // Mobile browsers block async <audio>.play() until a touch/click gesture — auto-unlock on next tap anywhere!
    const tryUnlockMobileAudio = () => {
      if (!state.active || !state.inVoice) return;
      if (state.audioCtx && state.audioCtx.state === 'suspended') {
        state.audioCtx.resume().catch(() => {});
      }
      let anyBlocked = state.audioBlockedByAutoplay;
      state.voicePeers.forEach(vp => {
        if (vp.audioEl && vp.stream && vp.audioEl.paused) anyBlocked = true;
      });
      if (anyBlocked) {
        unlockBlockedVoiceAudio(true);
      }
    };
    document.addEventListener('touchstart', tryUnlockMobileAudio, { passive: true });
    document.addEventListener('click', tryUnlockMobileAudio, { passive: true });
    window.addEventListener('blur', () => {
      if (state.pttHolding) {
        state.pttHolding = false;
        applyLocalMicEnabled();
        renderVoiceSection();
      }
    });
    window.addEventListener('beforeunload', () => {
      if (state.active && !state.navigatingIntentionally) {
        notifyLeavingQuietly();
      }
    });
  }

  // ── Modal Controls ──────────────────────────────────────────────────────
  function openModal(defaultTab = 'create', prefillCode = '') {
    if (!guardWatchTogetherAccess()) return;
    injectPartyStylesAndMarkup();
    const modal = document.getElementById('wwPartyModal');
    if (!modal) return;
    if (state.active) {
      // Already in a party — scroll to and expand the live party panel
      state.panelCollapsed = false;
      renderPartyPanel();
      const panel = document.getElementById('wwPartySidebarCard');
      if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    const nickInput = document.getElementById('wwPartyNickInput');
    if (nickInput && !nickInput.value.trim()) {
      nickInput.value = getDefaultNickname();
    }
    const codeInput = document.getElementById('wwPartyCodeInput');
    if (codeInput && prefillCode) {
      codeInput.value = normalizeRoomCode(prefillCode);
    }
    hideModalError();
    switchModalTab(prefillCode ? 'join' : defaultTab);
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    if (prefillCode || defaultTab === 'join') {
      setTimeout(() => codeInput?.focus(), 60);
    }
  }

  function closeModal() {
    const modal = document.getElementById('wwPartyModal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }

  function switchModalTab(tab) {
    const isCreate = tab !== 'join';
    const cBtn = document.getElementById('wwPartyTabCreate');
    const jBtn = document.getElementById('wwPartyTabJoin');
    const cView = document.getElementById('wwPartyCreateView');
    const jView = document.getElementById('wwPartyJoinView');
    if (cBtn && jBtn) {
      cBtn.className = isCreate
        ? 'py-2 rounded-xl text-xs font-heading font-bold transition bg-brand-500 text-black shadow'
        : 'py-2 rounded-xl text-xs font-heading font-bold transition text-zinc-400 hover:text-white';
      jBtn.className = !isCreate
        ? 'py-2 rounded-xl text-xs font-heading font-bold transition bg-brand-500 text-black shadow'
        : 'py-2 rounded-xl text-xs font-heading font-bold transition text-zinc-400 hover:text-white';
    }
    if (cView) cView.classList.toggle('hidden', !isCreate);
    if (jView) jView.classList.toggle('hidden', isCreate);
    hideModalError();
  }

  function showModalError(msg) {
    const el = document.getElementById('wwPartyModalError');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  function hideModalError() {
    const el = document.getElementById('wwPartyModalError');
    if (el) el.classList.add('hidden');
  }

  function setModalBusy(busy, label = '') {
    const cBtn = document.getElementById('wwPartyCreateSubmitBtn');
    const jBtn = document.getElementById('wwPartyJoinSubmitBtn');
    if (cBtn) {
      cBtn.disabled = busy;
      cBtn.innerHTML = busy
        ? `<span class="spinner !w-3.5 !h-3.5 !border-black !border-t-transparent"></span> ${esc(label || 'Creating...')}`
        : '<i class="fa-solid fa-tower-broadcast"></i> Create Watch Party';
    }
    if (jBtn) {
      jBtn.disabled = busy;
      jBtn.innerHTML = busy
        ? `<span class="spinner !w-3.5 !h-3.5 !border-black !border-t-transparent"></span> ${esc(label || 'Connecting...')}`
        : '<i class="fa-solid fa-right-to-bracket"></i> Join Party';
    }
  }

  // ── Room Lifecycle: Create & Join ───────────────────────────────────────
  async function createRoomFromModal() {
    primeMobileAudioContext();
    const nick = (document.getElementById('wwPartyNickInput')?.value || '').trim() || getDefaultNickname();
    const hostOnly = Boolean(document.getElementById('wwPartyHostOnlyCheck')?.checked);
    const joinVoice = Boolean(document.getElementById('wwPartyCreateVoiceCheck')?.checked);
    localStorage.setItem(LS_NICKNAME, nick);
    await startHostRoom({ nickname: nick, hostControlsOnly: hostOnly, joinVoice });
  }

  async function joinRoomFromModal() {
    primeMobileAudioContext();
    const nick = (document.getElementById('wwPartyNickInput')?.value || '').trim() || getDefaultNickname();
    const rawCode = document.getElementById('wwPartyCodeInput')?.value || '';
    const code = normalizeRoomCode(rawCode);
    const joinVoice = Boolean(document.getElementById('wwPartyJoinVoiceCheck')?.checked);
    if (!code || code.length < 4) {
      showModalError('Please enter a valid 6-character room code or invite link.');
      return;
    }
    localStorage.setItem(LS_NICKNAME, nick);
    await joinRoom({ roomCode: code, nickname: nick, joinVoice });
  }

  async function startHostRoom({ roomCode = '', nickname = '', hostControlsOnly = true, joinVoice = false } = {}) {
    if (!guardWatchTogetherAccess()) return;
    if (state.connecting) return;
    injectPartyStylesAndMarkup();
    state.connecting = true;
    hideModalError();
    setModalBusy(true, 'Starting room...');

    try {
      await ensurePeerJsLoaded();
      if (state.active) {
        notifyLeavingQuietly();
        leaveVoiceChat();
      }
      cleanupPeerOnly();

      const code = normalizeRoomCode(roomCode) || generateCode(6);
      const hostPeerId = PEER_PREFIX + code;
      const myName = (nickname || getDefaultNickname()).slice(0, 24);
      const myAvatar = getUserAvatar();
      const myClientId = getClientId();
      const myUid = getUserUid();

      const peer = await openPeerWithRetry(hostPeerId, Boolean(roomCode));
      const actualPeerId = peer.id || hostPeerId;
      const actualCode = actualPeerId.startsWith(PEER_PREFIX) ? actualPeerId.slice(PEER_PREFIX.length) : code;
      state.peer = peer;
      state.active = true;
      state.connecting = false;
      state.isHost = true;
      state.roomCode = actualCode;
      state.myPeerId = actualPeerId;
      state.hostPeerId = actualPeerId;
      state.myName = myName;
      state.myAvatar = myAvatar;
      state.hostControlsOnly = hostControlsOnly;
      state.messages = [];
      state.unreadCount = 0;
      state.members.clear();
      state.guestConns.clear();

      // Snapshot current watch state (metadata & timestamps only; each participant uses their own local/BYOS media source)
      const b = bridge();
      const cur = b ? b.getState() : {};
      state.isSynced = true;
      state.bufferGraceUntil = 0;
      state.forceSyncOverride = false;
      state.mismatchPromptOpen = false;
      const initDur = Math.round(Number(cur.durationSec) || 0);
      const initHash = initDur > 0 ? await computeMediaHash(cur.animeId, cur.episode, initDur) : '';
      state.localMediaHash = initHash;
      state.localMediaHashKey = initDur > 0 ? `${cur.animeId}:${cur.episode}:${initDur}` : '';
      state.roomState = {
        animeId: String(cur.animeId || ''),
        malId: String(cur.malId || ''),
        animeTitle: String(cur.animeTitle || 'Anime'),
        totalEpisodes: Number(cur.totalEpisodes) || 12,
        episode: Number(cur.episode) || 1,
        timeSec: Math.max(0, Number(cur.timeSec) || 0),
        timestamp: Math.max(0, Number(cur.timeSec) || 0),
        paused: Boolean(cur.paused),
        isPlaying: !Boolean(cur.paused),
        mediaHash: initHash,
        hasTelemetry: Boolean(cur.hasTelemetry),
        hasPausedTelemetry: Boolean(cur.hasPausedTelemetry),
        updatedAt: Date.now()
      };
      state.lastKnownPaused = state.roomState.paused;
      state.lastKnownTime = state.roomState.timeSec;
      state.lastKnownTimeAt = Date.now();

      state.members.set(actualPeerId, {
        peerId: actualPeerId,
        clientId: myClientId,
        uid: myUid,
        name: myName,
        avatar: myAvatar,
        isHost: true,
        synced: true,
        inVoice: false,
        muted: false,
        deafened: false,
        speaking: false,
        lastSeenAt: Date.now()
      });

      wirePeerEvents(peer);
      updateUrlWithPartyCode(actualCode, true);
      notifyNativePartyActive(true);
      startHostHeartbeat();

      addSystemMessage(`Room ${actualCode} created! Share the code or invite link with friends.`);
      playVoiceTone('join');
      closeModal();
      setModalBusy(false);
      renderAllPartyUI();
      toast(`<i class="fa-solid fa-users text-brand-400"></i> Watch Party <b>${esc(actualCode)}</b> is live!`);

      if (joinVoice) {
        await joinVoiceChat();
      }
    } catch (err) {
      state.connecting = false;
      setModalBusy(false);
      const msg = err?.message || 'Failed to create Watch Party.';
      showModalError(msg);
      toast(`<i class="fa-solid fa-triangle-exclamation text-amber-400"></i> ${esc(msg)}`);
    }
  }

  async function joinRoom({ roomCode, nickname = '', joinVoice = false, silentOnError = false, autoSync = null } = {}) {
    if (!guardWatchTogetherAccess()) return;
    const code = normalizeRoomCode(roomCode);
    if (!code) return;
    if (state.connecting) return;
    injectPartyStylesAndMarkup();
    state.connecting = true;
    state.autoSyncOnWelcome = typeof autoSync === 'boolean' ? autoSync : null;
    hideModalError();
    setModalBusy(true, `Joining ${code}...`);

    try {
      await ensurePeerJsLoaded();
      if (state.active) {
        notifyLeavingQuietly();
        leaveVoiceChat();
      }
      cleanupPeerOnly();

      const hostPeerId = PEER_PREFIX + code;
      const guestPeerId = GUEST_PREFIX + generateCode(8).toLowerCase();
      const myName = (nickname || getDefaultNickname()).slice(0, 24);
      const myAvatar = getUserAvatar();
      const myClientId = getClientId();
      const myUid = getUserUid();

      const peer = await openPeerWithId(guestPeerId);
      state.peer = peer;
      state.myPeerId = guestPeerId;
      state.hostPeerId = hostPeerId;
      state.roomCode = code;
      state.myName = myName;
      state.myAvatar = myAvatar;
      state.isHost = false;

      wirePeerEvents(peer);

      // Connect DataChannel to Host with timeout
      const conn = await new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            try { c.close(); } catch (_) {}
            reject(new Error(`Could not find room "${code}". Make sure the host is live.`));
          }
        }, 12000);

        const onPeerErr = (e) => {
          if (!settled && (e?.type === 'peer-unavailable' || e?.type === 'network' || e?.type === 'server-error')) {
            settled = true;
            clearTimeout(timer);
            peer.off('error', onPeerErr);
            reject(new Error(
              e?.type === 'peer-unavailable'
                ? `Room "${code}" was not found or has ended.`
                : `Connection error (${e.type}). Please try again.`
            ));
          }
        };
        peer.on('error', onPeerErr);

        const c = peer.connect(hostPeerId, {
          reliable: true,
          serialization: 'json',
          metadata: { name: myName, avatar: myAvatar }
        });

        c.on('open', () => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            peer.off('error', onPeerErr);
            resolve(c);
          }
        });
        c.on('error', (err) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            peer.off('error', onPeerErr);
            reject(err || new Error('Failed to connect to room host.'));
          }
        });
        c.on('close', () => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            peer.off('error', onPeerErr);
            reject(new Error('Host closed the connection.'));
          }
        });
      });

      state.hostConn = conn;
      state.active = true;
      state.connecting = false;
      state.isSynced = false;
      state.bufferGraceUntil = 0;
      state.messages = [];
      state.unreadCount = 0;
      state.members.clear();

      wireGuestHostConn(conn);
      updateUrlWithPartyCode(code, false);
      notifyNativePartyActive(true);
      startGuestPingLoop();

      // Send join_hello with stable clientId so Host deduplicates reconnects cleanly
      sendToHost({
        type: 'join_hello',
        peerId: guestPeerId,
        clientId: myClientId,
        uid: myUid,
        name: myName,
        avatar: myAvatar
      });

      playVoiceTone('join');
      closeModal();
      setModalBusy(false);
      renderAllPartyUI();
      toast(`<i class="fa-solid fa-users text-brand-400"></i> Joined Watch Party <b>${esc(code)}</b>!`);

      if (joinVoice) {
        await joinVoiceChat();
      }
    } catch (err) {
      state.connecting = false;
      cleanupPeerOnly();
      setModalBusy(false);
      const msg = err?.message || 'Could not join Watch Party.';
      if (!silentOnError) {
        showModalError(msg);
      } else {
        const cur = bridge() ? bridge().getState() : {};
        if (!cur.hasExplicitAnime) {
          openModal('join', code);
          showModalError(msg);
        }
      }
      toast(`<i class="fa-solid fa-triangle-exclamation text-amber-400"></i> ${esc(msg)}`);
      renderAllPartyUI();
    }
  }

  async function openPeerWithRetry(peerId, isReclaim = false) {
    const attempts = isReclaim ? 3 : 2;
    let lastErr = null;
    for (let i = 0; i < attempts; i++) {
      const targetId = (!isReclaim && i > 0) ? (PEER_PREFIX + generateCode(6)) : peerId;
      try {
        const peer = await openPeerWithId(targetId);
        if (!isReclaim && targetId !== peerId) {
          state.roomCode = targetId.slice(PEER_PREFIX.length);
        }
        return peer;
      } catch (err) {
        lastErr = err;
        if (err && /already in use/i.test(err.message) && i < attempts - 1) {
          await new Promise(r => setTimeout(r, isReclaim ? 1100 : 250));
          continue;
        }
        throw err;
      }
    }
    throw lastErr || new Error('Could not open signaling session.');
  }

  function openPeerWithId(peerId) {
    return new Promise((resolve, reject) => {
      let done = false;
      const peer = new window.Peer(peerId, {
        debug: 0,
        config: { iceServers: ICE_SERVERS }
      });
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          try { peer.destroy(); } catch (_) {}
          reject(new Error('Timed out connecting to signaling server.'));
        }
      }, 12000);

      peer.on('open', () => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          resolve(peer);
        }
      });
      peer.on('error', (err) => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          try { peer.destroy(); } catch (_) {}
          if (err?.type === 'unavailable-id') {
            reject(new Error('That room code is already in use. Trying again...'));
          } else {
            reject(new Error(err?.message || `Signaling error (${err?.type || 'unknown'})`));
          }
        }
      });
    });
  }

  function wirePeerEvents(peer) {
    peer.on('disconnected', () => {
      if (state.active && peer && !peer.destroyed) {
        try { peer.reconnect(); } catch (_) {}
      }
    });

    peer.on('error', (err) => {
      if (!state.active) return;
      if (err?.type === 'network' || err?.type === 'server-error') {
        toast('<i class="fa-solid fa-wifi text-amber-400"></i> Party signaling reconnecting...');
      }
    });

    // Host accepts incoming guest DataChannels
    peer.on('connection', (conn) => {
      if (!state.isHost) {
        try { conn.close(); } catch (_) {}
        return;
      }
      wireHostGuestConn(conn);
    });

    // Both Host & Guests accept incoming WebRTC Voice Calls
    peer.on('call', (call) => {
      handleIncomingVoiceCall(call);
    });
  }

  function wireHostGuestConn(conn) {
    const remotePeerId = conn.peer;
    conn.on('open', () => {
      const prevConn = state.guestConns.get(remotePeerId);
      if (prevConn && prevConn !== conn) {
        try { prevConn.close(); } catch (_) {}
      }
      state.guestConns.set(remotePeerId, conn);
    });
    conn.on('data', (msg) => {
      const m = state.members.get(remotePeerId);
      if (m) m.lastSeenAt = Date.now();
      handleHostIncomingMessage(remotePeerId, conn, msg);
    });
    const onDrop = () => {
      if (state.guestConns.get(remotePeerId) !== conn) return;
      handleGuestDisconnected(remotePeerId);
    };
    conn.on('close', onDrop);
    conn.on('error', onDrop);
  }

  function handleGuestDisconnected(remotePeerId, silent = false) {
    state.guestConns.delete(remotePeerId);
    const member = state.members.get(remotePeerId);
    if (member) {
      state.members.delete(remotePeerId);
      closeVoicePeer(remotePeerId);
      if (!silent) {
        addSystemMessage(`${member.name} left the party.`);
        playVoiceTone('leave');
        broadcastToGuests({ type: 'system_notice', text: `${member.name} left the party.` });
      }
      broadcastToGuests({ type: 'roster_update', members: serializeMembers(), hostControlsOnly: state.hostControlsOnly });
      renderAllPartyUI();
    }
  }

  function wireGuestHostConn(conn) {
    state.reconnecting = false;
    state.reconnectAttempt = 0;
    state.explicitCloseByHost = false;
    clearTimeout(state.reconnectTimer);
    state.reconnectTimer = null;

    let dropped = false;
    const onDrop = () => {
      if (dropped) return;
      if (!state.active || state.navigatingIntentionally || state.explicitCloseByHost) return;
      if (state.hostConn !== conn) return;
      dropped = true;
      scheduleGuestReconnect();
    };

    conn.on('data', (msg) => {
      handleGuestIncomingMessage(msg);
    });
    conn.on('close', onDrop);
    conn.on('error', onDrop);
  }

  function scheduleGuestReconnect() {
    if (!state.active || state.isHost || state.explicitCloseByHost || state.navigatingIntentionally) return;
    if (state.reconnectTimer) return;
    const delays = [1500, 3000, 5000, 8000, 12000];
    if (state.reconnectAttempt >= delays.length) {
      toast('<i class="fa-solid fa-plug-circle-xmark text-amber-400"></i> Lost connection to party host.');
      leaveRoom(true);
      return;
    }
    state.reconnecting = true;
    const waitMs = delays[state.reconnectAttempt++];
    renderSyncStrip();
    if (state.reconnectAttempt === 1) {
      toast('<i class="fa-solid fa-wifi text-amber-400"></i> Connection interrupted — reconnecting to party...');
    }
    state.reconnectTimer = setTimeout(() => {
      state.reconnectTimer = null;
      if (!state.active || state.isHost || state.explicitCloseByHost) return;
      if (!state.peer || state.peer.destroyed) {
        leaveRoom(true);
        return;
      }
      if (state.peer.disconnected) {
        try { state.peer.reconnect(); } catch (_) {}
      }
      try {
        const oldConn = state.hostConn;
        const nextConn = state.peer.connect(state.hostPeerId, {
          reliable: true,
          serialization: 'json',
          metadata: { name: state.myName, avatar: state.myAvatar }
        });
        state.hostConn = nextConn;
        if (oldConn && oldConn !== nextConn) {
          try { oldConn.close(); } catch (_) {}
        }
        let settled = false;
        const attemptTimer = setTimeout(() => {
          if (!settled && state.hostConn === nextConn) {
            settled = true;
            try { nextConn.close(); } catch (_) {}
            scheduleGuestReconnect();
          }
        }, 7000);
        nextConn.on('open', () => {
          if (settled || state.hostConn !== nextConn) return;
          settled = true;
          clearTimeout(attemptTimer);
          wireGuestHostConn(nextConn);
          state.autoSyncOnWelcome = state.isSynced;
          sendToHost({
            type: 'join_hello',
            peerId: state.myPeerId,
            clientId: getClientId(),
            uid: getUserUid(),
            name: state.myName,
            avatar: state.myAvatar
          });
          if (state.inVoice) {
            sendToHost({ type: 'voice_state', inVoice: true, muted: state.muted, deafened: state.deafened });
          }
          renderAllPartyUI();
          toast('<i class="fa-solid fa-circle-check text-brand-400"></i> Reconnected to Watch Party!');
        });
        nextConn.on('error', () => {
          if (!settled && state.hostConn === nextConn) {
            settled = true;
            clearTimeout(attemptTimer);
            scheduleGuestReconnect();
          }
        });
      } catch (_) {
        scheduleGuestReconnect();
      }
    }, waitMs);
  }

  function serializeMembers() {
    return Array.from(state.members.values()).map(m => ({
      peerId: m.peerId,
      clientId: m.clientId || '',
      name: m.name,
      avatar: m.avatar || '',
      isHost: Boolean(m.isHost),
      synced: m.isHost ? true : Boolean(m.synced),
      inVoice: Boolean(m.inVoice),
      muted: Boolean(m.muted),
      deafened: Boolean(m.deafened)
    }));
  }

  function broadcastToGuests(payload, excludePeerId = null) {
    if (!state.isHost) return;
    state.guestConns.forEach((conn, pid) => {
      if (excludePeerId && pid === excludePeerId) return;
      try {
        if (conn && conn.open) conn.send(payload);
      } catch (_) {}
    });
  }

  function sendToHost(payload) {
    if (state.isHost) return;
    try {
      if (state.hostConn && state.hostConn.open) state.hostConn.send(payload);
    } catch (_) {}
  }

  // ── Host Message Handling ───────────────────────────────────────────────
  function handleHostIncomingMessage(peerId, conn, msg) {
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'join_hello') {
      const cleanName = String(msg.name || 'Watcher').trim().slice(0, 24) || 'Watcher';
      const cleanAvatar = typeof msg.avatar === 'string' ? msg.avatar.slice(0, 500) : '';
      const cleanClientId = typeof msg.clientId === 'string' ? msg.clientId.trim().slice(0, 48) : '';
      const cleanUid = typeof msg.uid === 'string' ? msg.uid.trim().slice(0, 64) : '';
      const now = Date.now();

      // Evict any duplicate / ghost clones from previous connections or page reloads of the same client!
      let wasReconnect = state.members.has(peerId);
      const stalePeerIds = [];
      state.members.forEach((existing, pid) => {
        if (existing.isHost || pid === peerId) return;
        const oldConn = state.guestConns.get(pid);
        const sameClient = Boolean(cleanClientId && existing.clientId && existing.clientId === cleanClientId);
        const sameUid = Boolean(cleanUid && existing.uid && existing.uid === cleanUid);
        const sameDeadName = existing.name === cleanName && (!oldConn || !oldConn.open || (now - (existing.lastSeenAt || 0)) > 5000);
        if (sameClient || sameUid || sameDeadName) {
          stalePeerIds.push(pid);
        }
      });
      stalePeerIds.forEach((oldPid) => {
        wasReconnect = true;
        const oldConn = state.guestConns.get(oldPid);
        state.guestConns.delete(oldPid);
        state.members.delete(oldPid);
        closeVoicePeer(oldPid);
        if (oldConn && oldConn !== conn) {
          try { oldConn.close(); } catch (_) {}
        }
      });

      const prevSameConn = state.guestConns.get(peerId);
      if (prevSameConn && prevSameConn !== conn) {
        try { prevSameConn.close(); } catch (_) {}
      }
      state.guestConns.set(peerId, conn);
      state.members.set(peerId, {
        peerId,
        clientId: cleanClientId,
        uid: cleanUid,
        name: cleanName,
        avatar: cleanAvatar,
        isHost: false,
        synced: !state.hostControlsOnly,
        inVoice: false,
        muted: false,
        deafened: false,
        speaking: false,
        lastSeenAt: now
      });

      refreshHostRoomStateFromPlayer();

      // Send full room welcome to the newly joined guest
      try {
        conn.send({
          type: 'welcome',
          roomCode: state.roomCode,
          hostControlsOnly: state.hostControlsOnly,
          roomState: state.roomState,
          members: serializeMembers(),
          recentMessages: state.messages.slice(-40)
        });
      } catch (_) {}

      if (!wasReconnect) {
        addSystemMessage(`${cleanName} joined the party!`);
        playVoiceTone('join');
        broadcastToGuests({ type: 'system_notice', text: `${cleanName} joined the party!` }, peerId);
      }
      broadcastToGuests({ type: 'roster_update', members: serializeMembers(), hostControlsOnly: state.hostControlsOnly }, peerId);
      reconcileVoiceMesh();
      renderAllPartyUI();
      return;
    }

    if (msg.type === 'ping') {
      try {
        conn.send({ type: 'pong', sentAt: msg.sentAt, serverNow: Date.now() });
      } catch (_) {}
      return;
    }

    if (msg.type === 'sync_mode') {
      const m = state.members.get(peerId);
      if (!m) return;
      m.synced = Boolean(msg.synced);
      broadcastToGuests({ type: 'roster_update', members: serializeMembers(), hostControlsOnly: state.hostControlsOnly });
      renderAllPartyUI();
      return;
    }

    if (msg.type === 'sync_request') {
      refreshHostRoomStateFromPlayer();
      try {
        conn.send({
          type: 'state_sync',
          action: 'sync',
          timestamp: state.roomState.timeSec,
          isPlaying: !state.roomState.paused,
          mediaHash: state.roomState.mediaHash || '',
          roomState: state.roomState,
          forceSeek: Boolean(msg.forceSeek),
          fromSyncBtn: Boolean(msg.fromSyncBtn)
        });
      } catch (_) {}
      return;
    }

    if (msg.type === 'chat_msg') {
      const sender = state.members.get(peerId);
      const text = String(msg.text || '').trim().slice(0, 400);
      if (!sender || !text) return;
      const entry = {
        id: 'm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        peerId,
        name: sender.name,
        avatar: sender.avatar,
        isHost: false,
        text,
        ts: Date.now()
      };
      appendChatMessage(entry);
      broadcastToGuests({ type: 'chat_msg', entry });
      playVoiceTone('chat');
      return;
    }

    if (msg.type === 'reaction') {
      const sender = state.members.get(peerId);
      const emoji = String(msg.emoji || '').slice(0, 8);
      if (!sender || !REACTIONS.includes(emoji)) return;
      spawnFloatingReaction(emoji, sender.name);
      broadcastToGuests({ type: 'reaction', emoji, name: sender.name }, peerId);
      return;
    }

    if (msg.type === 'voice_state') {
      const m = state.members.get(peerId);
      if (!m) return;
      const prevInVoice = m.inVoice;
      m.inVoice = Boolean(msg.inVoice);
      m.muted = Boolean(msg.muted);
      m.deafened = Boolean(msg.deafened);
      if (!m.inVoice) closeVoicePeer(peerId);

      if (!prevInVoice && m.inVoice) {
        addSystemMessage(`${m.name} joined voice chat.`);
        broadcastToGuests({ type: 'system_notice', text: `${m.name} joined voice chat.` }, peerId);
        playVoiceTone('join');
      } else if (prevInVoice && !m.inVoice) {
        addSystemMessage(`${m.name} left voice chat.`);
        broadcastToGuests({ type: 'system_notice', text: `${m.name} left voice chat.` }, peerId);
        playVoiceTone('leave');
      }

      broadcastToGuests({ type: 'roster_update', members: serializeMembers(), hostControlsOnly: state.hostControlsOnly });
      reconcileVoiceMesh();
      renderAllPartyUI();
      return;
    }

    if (msg.type === 'voice_redial') {
      const targetPeerId = String(msg.targetPeerId || '');
      if (targetPeerId === state.myPeerId || !targetPeerId) {
        // Guest asked Host to redial its voice call cleanly (e.g. after mic switch or ICE drop)
        if (state.inVoice && state.localStream) {
          redialVoicePeerNow(peerId);
        }
      } else {
        // Relay redial request to another guest peer
        const targetConn = state.guestConns.get(targetPeerId);
        if (targetConn && targetConn.open) {
          try { targetConn.send({ type: 'voice_redial', fromPeerId: peerId }); } catch (_) {}
        }
      }
      return;
    }

    if (msg.type === 'control_action') {
      if (state.hostControlsOnly) return;
      const sender = state.members.get(peerId);
      const actor = sender ? sender.name : 'Guest';
      applyHostDelegatedControl(msg, actor, peerId);
      return;
    }

    if (msg.type === 'leave') {
      handleGuestDisconnected(peerId);
      try { conn.close(); } catch (_) {}
    }
  }

  function applyHostDelegatedControl(msg, actorName, fromPeerId) {
    const b = bridge();
    if (!b) return;
    state.remoteApplyingUntil = Date.now() + 2000;

    if (msg.action === 'episode' && Number(msg.episode) > 0) {
      const ep = Math.floor(Number(msg.episode));
      b.applyEpisode(ep, 0);
      state.roomState.episode = ep;
      state.roomState.timeSec = 0;
      state.roomState.timestamp = 0;
      state.roomState.paused = false;
      state.roomState.isPlaying = true;
      state.roomState.mediaHash = '';
      state.localMediaHash = '';
      state.localMediaHashKey = '';
      state.roomState.updatedAt = Date.now();
      addSystemMessage(`${actorName} switched to Episode ${ep}.`);
      broadcastToGuests({
        type: 'state_sync',
        action: 'episode',
        timestamp: 0,
        isPlaying: true,
        mediaHash: '',
        roomState: state.roomState,
        forceSeek: true,
        actor: actorName
      });
      broadcastToGuests({ type: 'system_notice', text: `${actorName} switched to Episode ${ep}.` });
    } else if (msg.action === 'play' || msg.action === 'pause' || msg.action === 'seek') {
      const sec = Math.max(0, Math.floor(Number(msg.timeSec) || 0));
      state.roomState.timeSec = sec;
      if (msg.action === 'play') state.roomState.paused = false;
      if (msg.action === 'pause') state.roomState.paused = true;
      state.roomState.updatedAt = Date.now();
      b.applyPlaybackCommand(msg.action, sec, false);
      broadcastToGuests({
        type: 'playback_cmd',
        action: msg.action,
        timestamp: sec,
        timeSec: sec,
        isPlaying: !state.roomState.paused,
        paused: state.roomState.paused,
        mediaHash: state.roomState.mediaHash || '',
        updatedAt: state.roomState.updatedAt,
        actor: actorName
      }, fromPeerId);
    }
    renderSyncStrip();
  }

  // ── Guest Message Handling ──────────────────────────────────────────────
  function handleGuestIncomingMessage(msg) {
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'welcome') {
      state.hostControlsOnly = Boolean(msg.hostControlsOnly);
      // When Host-Only Controls is ON, guests start Unsynced and press Sync to let the host control their player
      if (typeof state.autoSyncOnWelcome === 'boolean') {
        state.isSynced = state.autoSyncOnWelcome;
        state.autoSyncOnWelcome = null;
      } else {
        state.isSynced = !state.hostControlsOnly;
      }
      if (Array.isArray(msg.members)) {
        syncMembersFromArray(msg.members);
      }
      const me = state.members.get(state.myPeerId);
      if (me) me.synced = state.isSynced;
      sendToHost({ type: 'sync_mode', synced: state.isSynced });
      if (Array.isArray(msg.recentMessages)) {
        state.messages = msg.recentMessages.slice(-60);
      }
      if (msg.roomState) {
        state.roomState = { ...state.roomState, ...msg.roomState, updatedAt: Date.now() };
        state.forceSyncOverride = false;
        state.mismatchPromptOpen = false;
        refreshLocalMediaHash(false).then(() => {
          const permitted = isGuestSyncPermitted();
          if (state.isSynced && !permitted) {
            state.isSynced = false;
            const meNow = state.members.get(state.myPeerId);
            if (meNow) meNow.synced = false;
            sendToHost({ type: 'sync_mode', synced: false });
          }
          if (state.isSynced && permitted) {
            applyRemoteRoomState(msg.roomState, true, true);
          } else {
            const b = bridge();
            const cur = b ? b.getState() : {};
            if (b && msg.roomState.animeId && !cur.hasExplicitAnime && typeof b.loadRoomAnime === 'function') {
              state.remoteApplyingUntil = Date.now() + 2600;
              b.loadRoomAnime({
                animeId: String(msg.roomState.animeId),
                malId: String(msg.roomState.malId || ''),
                animeTitle: String(msg.roomState.animeTitle || 'Anime'),
                totalEpisodes: Number(msg.roomState.totalEpisodes) || 12,
                episode: Number(msg.roomState.episode) || 1,
                timeSec: 0
              });
            }
            if (!permitted) {
              toast('<i class="fa-solid fa-triangle-exclamation text-amber-400"></i> Load a matching video file or source to enable playback sync.');
            } else {
              toast('<i class="fa-solid fa-link-slash text-amber-400"></i> Joined Unsynced — press <b>Sync</b> to sync with the host.');
            }
          }
          renderAllPartyUI();
        });
      }
      reconcileVoiceMesh();
      renderAllPartyUI();
      return;
    }

    if (msg.type === 'pong') {
      if (typeof msg.sentAt === 'number') {
        const rtt = Math.max(0, Math.min(2000, Date.now() - msg.sentAt));
        state.estimatedRttMs = state.estimatedRttMs ? (state.estimatedRttMs * 0.65 + rtt * 0.35) : rtt;
      }
      return;
    }

    if (msg.type === 'roster_update') {
      if (typeof msg.hostControlsOnly === 'boolean') {
        state.hostControlsOnly = msg.hostControlsOnly;
      }
      if (Array.isArray(msg.members)) {
        syncMembersFromArray(msg.members);
      }
      reconcileVoiceMesh();
      renderAllPartyUI();
      return;
    }

    if (msg.type === 'state_sync' && msg.roomState) {
      if (msg.fromSyncBtn) {
        clearTimeout(state.syncRequestFallbackTimer);
        state.syncRequestFallbackTimer = null;
      }
      const prevHostEp = Number(state.roomState.episode) || 0;
      const nextHostEp = Number(msg.roomState.episode) || prevHostEp;
      if (prevHostEp && nextHostEp && prevHostEp !== nextHostEp) {
        state.forceSyncOverride = false;
      }
      state.roomState = {
        ...state.roomState,
        ...msg.roomState,
        mediaHash: typeof msg.mediaHash === 'string' ? msg.mediaHash : (msg.roomState.mediaHash || state.roomState.mediaHash || ''),
        updatedAt: Date.now()
      };
      evaluateGuestMediaMatch();
      if (!state.isSynced || !isGuestSyncPermitted()) {
        renderHashBanner();
        renderSyncStrip();
        return;
      }
      applyRemoteRoomState(state.roomState, Boolean(msg.forceSeek), Boolean(msg.fromSyncBtn));
      renderHashBanner();
      renderSyncStrip();
      return;
    }

    if (msg.type === 'playback_cmd') {
      const cmdSec = Math.max(0, Number(msg.timestamp !== undefined ? msg.timestamp : msg.timeSec) || 0);
      const cmdPaused = typeof msg.isPlaying === 'boolean' ? !msg.isPlaying : Boolean(msg.paused);
      state.roomState.timeSec = cmdSec;
      state.roomState.timestamp = cmdSec;
      state.roomState.paused = cmdPaused;
      state.roomState.isPlaying = !cmdPaused;
      if (typeof msg.mediaHash === 'string') {
        state.roomState.mediaHash = msg.mediaHash;
      }
      state.roomState.hasTelemetry = true;
      state.roomState.hasPausedTelemetry = true;
      state.roomState.updatedAt = Date.now();
      evaluateGuestMediaMatch();
      // While Unsynced or Hash Mismatched (without Force Override), Host actions NEVER affect the guest's player!
      if (!state.isSynced || !isGuestSyncPermitted()) {
        renderHashBanner();
        renderSyncStrip();
        return;
      }
      const targetSec = getEstimatedHostTime();
      const b = bridge();
      if (b) {
        const cur = b.getState();
        const now = Date.now();
        state.remoteApplyingUntil = now + 2600;
        if (msg.action === 'seek') {
          state.lastHardSeekAt = now;
          state.bufferGraceUntil = now + 20000;
          state.lastRemoteSeekTarget = targetSec;
          state.lastRemoteSeekAt = now;
          state.guestLastTime = targetSec;
          state.guestLastTimeAt = now;
          state.guestLastPaused = Boolean(msg.paused);
          b.applyPlaybackCommand('seek', targetSec);
          if (cur.hasTelemetry && Boolean(cur.paused) !== Boolean(msg.paused)) {
            b.applyPlaybackCommand(msg.paused ? 'pause' : 'play', targetSec);
          }
        } else {
          state.guestLastPaused = msg.action === 'pause' ? true : (msg.action === 'play' ? false : state.guestLastPaused);
          if (msg.action === 'play' && cur.hasTelemetry && Math.abs(targetSec - (Number(cur.timeSec) || 0)) > 4.5) {
            state.lastHardSeekAt = now;
            state.bufferGraceUntil = now + 20000;
            state.lastRemoteSeekTarget = targetSec;
            state.lastRemoteSeekAt = now;
          }
          b.applyPlaybackCommand(msg.action, targetSec);
        }
      }
      if (msg.actor && (msg.action === 'pause' || msg.action === 'play')) {
        toast(`<i class="fa-solid fa-${msg.action === 'pause' ? 'pause' : 'play'} text-brand-400"></i> ${esc(msg.actor)} ${msg.action === 'pause' ? 'paused' : 'resumed'} at ${formatTime(targetSec)}`);
      }
      renderSyncStrip();
      return;
    }

    if (msg.type === 'voice_redial' && msg.fromPeerId) {
      if (state.inVoice && state.localStream) {
        redialVoicePeerNow(String(msg.fromPeerId));
      }
      return;
    }

    if (msg.type === 'navigate_anime' && msg.target) {
      if (!state.isSynced) {
        state.roomState.animeId = String(msg.target.id || state.roomState.animeId);
        state.roomState.malId = String(msg.target.malId || state.roomState.malId);
        state.roomState.animeTitle = String(msg.target.title || state.roomState.animeTitle);
        state.roomState.totalEpisodes = Number(msg.target.eps) || state.roomState.totalEpisodes;
        state.roomState.episode = Number(msg.target.ep) || 1;
        toast(`<i class="fa-solid fa-film text-amber-400"></i> Host switched to <b>${esc(msg.target.title || 'next season')}</b> — press <b>Sync</b> to follow.`);
        renderSyncStrip();
        return;
      }
      toast(`<i class="fa-solid fa-film text-brand-400"></i> Host switched anime to <b>${esc(msg.target.title || 'next season')}</b>...`);
      saveRejoinSession();
      state.navigatingIntentionally = true;
      const b = bridge();
      if (b && typeof b.navigateToAnime === 'function') {
        setTimeout(() => b.navigateToAnime(msg.target, state.roomCode, false), 900);
      }
      return;
    }

    if (msg.type === 'chat_msg' && msg.entry) {
      if (msg.entry.peerId !== state.myPeerId) {
        appendChatMessage(msg.entry);
        playVoiceTone('chat');
      }
      return;
    }

    if (msg.type === 'system_notice' && msg.text) {
      addSystemMessage(msg.text);
      return;
    }

    if (msg.type === 'reaction' && msg.emoji) {
      spawnFloatingReaction(msg.emoji, msg.name || '');
      return;
    }

    if (msg.type === 'kicked') {
      state.explicitCloseByHost = true;
      toast('<i class="fa-solid fa-ban text-red-400"></i> You were removed from the Watch Party by the host.');
      leaveRoom(true);
      return;
    }

    if (msg.type === 'room_closed') {
      state.explicitCloseByHost = true;
      toast('<i class="fa-solid fa-door-open text-amber-400"></i> The host ended the Watch Party.');
      leaveRoom(true);
    }
  }

  function syncMembersFromArray(arr) {
    // Deduplicate by clientId (keep latest entry) as an extra UI safeguard against stale clones
    const deduped = [];
    const seenClientIdx = new Map();
    arr.forEach(item => {
      if (!item || !item.peerId) return;
      if (item.clientId) {
        if (seenClientIdx.has(item.clientId)) {
          const prevIdx = seenClientIdx.get(item.clientId);
          // Prefer our own peerId or host entry if duplicated
          if (item.peerId === state.myPeerId || item.isHost) {
            deduped[prevIdx] = item;
          } else if (deduped[prevIdx].peerId !== state.myPeerId && !deduped[prevIdx].isHost) {
            deduped[prevIdx] = item;
          }
          return;
        }
        seenClientIdx.set(item.clientId, deduped.length);
      }
      deduped.push(item);
    });

    const nextIds = new Set();
    deduped.forEach(item => {
      nextIds.add(item.peerId);
      const prev = state.members.get(item.peerId);
      state.members.set(item.peerId, {
        ...item,
        speaking: prev ? prev.speaking : false
      });
    });
    Array.from(state.members.keys()).forEach(pid => {
      if (!nextIds.has(pid)) {
        state.members.delete(pid);
        closeVoicePeer(pid);
      }
    });
  }

  function setSyncedMode(synced, opts = {}) {
    if (!state.active || state.isHost) return;
    const next = Boolean(synced);

    // Phase 3 Hash Verification Gate: when trying to Sync with a mismatched/missing video source,
    // prompt user to load the same source as the host (unless Force Sync Override is explicitly enabled).
    if (next && !isGuestSyncPermitted()) {
      evaluateGuestMediaMatch();
      if (!isGuestSyncPermitted()) {
        state.mismatchPromptOpen = true;
        state.isSynced = false;
        renderHashBanner();
        renderSyncStrip();
        toast('<i class="fa-solid fa-triangle-exclamation text-amber-400"></i> Please load the same video source or local file as the host to sync.');
        return;
      }
    }

    state.isSynced = next;
    clearTimeout(state.syncRequestFallbackTimer);
    state.syncRequestFallbackTimer = null;

    const me = state.members.get(state.myPeerId);
    if (me) me.synced = next;
    sendToHost({ type: 'sync_mode', synced: next });

    const b = bridge();
    if (next) {
      state.guestLastTimeAt = 0;
      state.guestLastPaused = null;
      // Request one fresh authoritative state snapshot from Host so we perform EXACTLY ONE clean seek!
      if (state.hostConn && state.hostConn.open) {
        sendToHost({ type: 'sync_request', forceSeek: true, fromSyncBtn: true });
        state.syncRequestFallbackTimer = setTimeout(() => {
          state.syncRequestFallbackTimer = null;
          if (state.active && !state.isHost && state.isSynced && isGuestSyncPermitted() && state.roomState.animeId) {
            applyRemoteRoomState(state.roomState, true, true);
          }
        }, 1200);
      } else if (state.roomState.animeId) {
        applyRemoteRoomState(state.roomState, true, true);
      }
      playVoiceTone('join');
      if (opts && opts.fromForceOverride) {
        toast('<i class="fa-solid fa-triangle-exclamation text-amber-400"></i> Force Sync enabled (unverified source) — drift or timestamp jumps may occur.');
      } else {
        toast('<i class="fa-solid fa-link text-brand-400"></i> Synced — Host now controls playback.');
      }
    } else {
      state.pendingInitialSync = null;
      state.lastRemoteSeekTarget = null;
      if (b) b.applyPlaybackCommand('reset_rate', 0);
      playVoiceTone('leave');
      const reason = opts && opts.reason;
      if (reason === 'manual_seek') {
        toast('<i class="fa-solid fa-link-slash text-amber-400"></i> Unsynced (timestamp changed manually) — press <b>Sync</b> to follow Host again.');
      } else if (reason === 'manual_pause') {
        toast('<i class="fa-solid fa-link-slash text-amber-400"></i> Unsynced (paused/resumed manually) — press <b>Sync</b> to follow Host again.');
      } else if (reason === 'manual_episode') {
        toast('<i class="fa-solid fa-link-slash text-amber-400"></i> Unsynced (switched episode) — press <b>Sync</b> to follow Host again.');
      } else if (reason === 'hash_mismatch') {
        toast('<i class="fa-solid fa-link-slash text-amber-400"></i> Sync paused — load a matching local file or source to sync.');
      } else {
        toast('<i class="fa-solid fa-link-slash text-zinc-300"></i> Unsynced — Host will not affect your player.');
      }
    }
    renderAllPartyUI();
  }

  function toggleSyncMode() {
    if (!state.active || state.isHost) return;
    setSyncedMode(!state.isSynced);
  }

  function applyRemoteRoomState(rs, forceSeek = false, isInitialJoin = false) {
    const b = bridge();
    if (!b || !rs) return;

    state.roomState = {
      ...state.roomState,
      ...rs,
      updatedAt: Date.now() // normalize to local clock using RTT compensation in getEstimatedHostTime
    };

    // Guard: never alter guest player while Unsynced or Hash Mismatched (without Force Sync Override)!
    if (!state.isHost && (!state.isSynced || !isGuestSyncPermitted())) return;

    const cur = b.getState();
    const targetSec = getEstimatedHostTime();

    // If guest joined from homepage (?party=CODE without ?id=) OR host is on a different anime
    if (rs.animeId && (!cur.hasExplicitAnime || String(cur.animeId) !== String(rs.animeId))) {
      if (typeof b.loadRoomAnime === 'function') {
        const now = Date.now();
        state.remoteApplyingUntil = now + 2800;
        state.lastHardSeekAt = now;
        state.bufferGraceUntil = now + 20000;
        state.lastRemoteSeekTarget = targetSec;
        state.lastRemoteSeekAt = now;
        b.loadRoomAnime({
          animeId: String(rs.animeId),
          malId: String(rs.malId || ''),
          animeTitle: String(rs.animeTitle || 'Anime'),
          totalEpisodes: Number(rs.totalEpisodes) || 12,
          episode: Number(rs.episode) || 1,
          timeSec: targetSec
        });
        toast(`<i class="fa-solid fa-clapperboard text-brand-400"></i> Synced to <b>${esc(rs.animeTitle || 'Host')}</b> • Ep ${Number(rs.episode) || 1}`);
        if (rs.hasTelemetry && (targetSec > 2 || rs.hasPausedTelemetry)) {
          state.pendingInitialSync = { timeSec: targetSec, paused: Boolean(rs.paused), hasPausedTelemetry: Boolean(rs.hasPausedTelemetry), setAt: now };
        }
        return;
      }
    }

    let reloaded = false;
    const nowNav = Date.now();
    if (rs.episode && Number(rs.episode) !== Number(cur.episode)) {
      state.remoteApplyingUntil = nowNav + 2800;
      state.lastHardSeekAt = nowNav;
      state.bufferGraceUntil = nowNav + 20000;
      state.lastRemoteSeekTarget = targetSec;
      state.lastRemoteSeekAt = nowNav;
      b.applyEpisode(Number(rs.episode), targetSec);
      reloaded = true;
      toast(`<i class="fa-solid fa-forward-step text-brand-400"></i> Synced to Episode ${Number(rs.episode)}`);
    }

    if (reloaded && rs.hasTelemetry && (targetSec > 2 || rs.hasPausedTelemetry)) {
      state.pendingInitialSync = { timeSec: targetSec, paused: Boolean(rs.paused), hasPausedTelemetry: Boolean(rs.hasPausedTelemetry), setAt: Date.now() };
      return;
    }

    if (!reloaded && rs.hasTelemetry) {
      // If guest synced while player iframe is still booting up (no telemetry yet), queue initial sync!
      if ((isInitialJoin || forceSeek) && !cur.hasTelemetry && (targetSec > 2 || rs.hasPausedTelemetry)) {
        state.pendingInitialSync = { timeSec: targetSec, paused: Boolean(rs.paused), hasPausedTelemetry: Boolean(rs.hasPausedTelemetry), setAt: Date.now() };
      }

      const localSec = Number(cur.timeSec) || 0;
      const drift = Math.abs(targetSec - localSec);
      const now = Date.now();
      const inBufferGrace = now < state.bufferGraceUntil || Boolean(cur.buffering);
      const canHardSeek = !inBufferGrace && (now - state.lastHardSeekAt) > 20000;
      const needPauseSync = Boolean(rs.hasPausedTelemetry && cur.hasTelemetry && (Boolean(rs.paused) !== Boolean(cur.paused) || forceSeek));

      if ((forceSeek && targetSec > 1 && drift > 2.0) || (isInitialJoin && cur.hasTelemetry && targetSec > 3 && drift > 2.5)) {
        // Exact seek to Host timestamp + 20s anti-loop buffer settle window (adaptive playbackRate absorbs any real buffer delay!)
        state.remoteApplyingUntil = now + 2600;
        state.lastHardSeekAt = now;
        state.bufferGraceUntil = now + 20000;
        state.lastRemoteSeekTarget = targetSec;
        state.lastRemoteSeekAt = now;
        state.guestLastTime = targetSec;
        state.guestLastTimeAt = now;
        b.applyPlaybackCommand('seek', targetSec);
      } else if (cur.hasTelemetry) {
        if (drift > 15.0 && canHardSeek) {
          // Extreme drift (> 15s, not buffering, > 20s since last seek): single clean hard seek to exact Host time
          state.remoteApplyingUntil = now + 2600;
          state.lastHardSeekAt = now;
          state.bufferGraceUntil = now + 20000;
          state.lastRemoteSeekTarget = targetSec;
          state.lastRemoteSeekAt = now;
          state.guestLastTime = targetSec;
          state.guestLastTimeAt = now;
          b.applyPlaybackCommand('seek', targetSec);
        } else if (cur.supportsRateSync && !rs.paused && !cur.buffering && (now - state.lastHardSeekAt) > 3000) {
          // Adaptive proportional playbackRate catchup (1.04x-1.12x) — smoothly closes whatever buffer lag occurred, zero guessing!
          b.applyPlaybackCommand('sync', targetSec);
        }
      }

      if (needPauseSync) {
        state.remoteApplyingUntil = now + 2200;
        state.guestLastPaused = Boolean(rs.paused);
        b.applyPlaybackCommand(rs.paused ? 'pause' : 'play', targetSec);
      }
    }
  }

  function applyPendingInitialSyncNow() {
    if (!state.active || state.isHost || !state.isSynced || !isGuestSyncPermitted()) return;
    const pending = state.pendingInitialSync;
    if (!pending) return;
    state.pendingInitialSync = null;
    if (Date.now() - pending.setAt > 25000) return;
    const b = bridge();
    if (!b) return;
    const liveSec = getEstimatedHostTime();
    const now = Date.now();
    state.remoteApplyingUntil = now + 2600;
    if (liveSec > 2) {
      state.lastHardSeekAt = now;
      state.bufferGraceUntil = now + 20000;
      state.lastRemoteSeekTarget = liveSec;
      state.lastRemoteSeekAt = now;
      state.guestLastTime = liveSec;
      state.guestLastTimeAt = now;
      b.applyPlaybackCommand('seek', liveSec);
    }
    if (pending.hasPausedTelemetry || state.roomState.hasPausedTelemetry) {
      state.guestLastPaused = Boolean(state.roomState.paused);
      b.applyPlaybackCommand(state.roomState.paused ? 'pause' : 'play', liveSec);
    }
  }

  function onPlayerFrameLoaded() {
    if (!state.active || state.isHost || !state.isSynced) return;
    if (!state.pendingInitialSync) return;
    setTimeout(() => {
      if (!state.active || state.isHost || !state.isSynced || !state.pendingInitialSync) return;
      applyPendingInitialSyncNow();
    }, 1200);
  }

  // ── Host Heartbeat & Guest Ping Loops ───────────────────────────────────
  function refreshHostRoomStateFromPlayer() {
    const b = bridge();
    if (!b) return;
    const cur = b.getState();
    const curSec = Math.max(0, Number(cur.timeSec) || 0);
    const curPaused = Boolean(cur.paused);
    state.roomState = {
      animeId: String(cur.animeId || state.roomState.animeId),
      malId: String(cur.malId || state.roomState.malId),
      animeTitle: String(cur.animeTitle || state.roomState.animeTitle),
      totalEpisodes: Number(cur.totalEpisodes) || state.roomState.totalEpisodes || 12,
      episode: Number(cur.episode) || 1,
      timeSec: curSec,
      timestamp: curSec,
      paused: curPaused,
      isPlaying: !curPaused,
      mediaHash: state.localMediaHash || state.roomState.mediaHash || '',
      hasTelemetry: Boolean(cur.hasTelemetry),
      hasPausedTelemetry: Boolean(cur.hasPausedTelemetry),
      updatedAt: Date.now()
    };
    refreshLocalMediaHash(false);
  }

  function startHostHeartbeat() {
    clearInterval(state.heartbeatTimer);
    clearInterval(state.syncUiTimer);
    state.heartbeatTimer = setInterval(() => {
      if (!state.active || !state.isHost) return;
      const now = Date.now();

      // Prune dead/stale guest connections so ghost clones NEVER linger in roster or voice bar!
      const deadPeers = [];
      state.members.forEach((m, pid) => {
        if (m.isHost) return;
        const c = state.guestConns.get(pid);
        const ice = c?.peerConnection?.iceConnectionState || '';
        const stale = m.lastSeenAt > 0 && (now - m.lastSeenAt) > 15000;
        if (!c || !c.open || ice === 'failed' || ice === 'closed' || stale) {
          deadPeers.push(pid);
        }
      });
      deadPeers.forEach((pid) => {
        const c = state.guestConns.get(pid);
        state.guestConns.delete(pid);
        try { if (c) c.close(); } catch (_) {}
        handleGuestDisconnected(pid);
      });

      const b = bridge();
      if (b && typeof b.requestPlayerState === 'function') b.requestPlayerState();
      refreshHostRoomStateFromPlayer();
      if (state.guestConns.size > 0) {
        broadcastToGuests({
          type: 'state_sync',
          action: 'sync',
          timestamp: state.roomState.timeSec,
          isPlaying: !state.roomState.paused,
          mediaHash: state.roomState.mediaHash || '',
          roomState: state.roomState,
          forceSeek: false
        });
      }
    }, 3500);
    state.syncUiTimer = setInterval(() => {
      if (state.active) renderSyncStrip();
    }, 1000);
  }

  function startGuestPingLoop() {
    clearInterval(state.pingTimer);
    clearInterval(state.syncUiTimer);
    const sendPing = () => {
      if (!state.active || state.isHost) return;
      const b = bridge();
      if (b && typeof b.requestPlayerState === 'function') b.requestPlayerState();
      sendToHost({ type: 'ping', sentAt: Date.now() });
    };
    sendPing();
    state.pingTimer = setInterval(sendPing, 4000);
    state.syncUiTimer = setInterval(() => {
      if (state.active) renderSyncStrip();
    }, 1000);
  }

  // ── Watch Page Playback Hooks ───────────────────────────────────────────
  function canControlRoom() {
    return state.active && (state.isHost || !state.hostControlsOnly);
  }

  function flushHostSeekBroadcast() {
    clearTimeout(state.seekDebounceTimer);
    state.seekDebounceTimer = null;
    const pending = state.pendingSeekBroadcast;
    state.pendingSeekBroadcast = null;
    if (!pending || !state.active || !state.isHost) return;
    state.lastSeekBroadcastAt = Date.now();
    broadcastToGuests({
      type: 'playback_cmd',
      action: 'seek',
      timestamp: pending.timeSec,
      timeSec: pending.timeSec,
      isPlaying: !Boolean(state.roomState.paused),
      paused: Boolean(state.roomState.paused),
      mediaHash: state.roomState.mediaHash || '',
      updatedAt: Date.now(),
      actor: state.myName
    });
  }

  function onLocalPlaybackEvent(kind, currentTime, paused) {
    if (!state.active) return;

    // On guest, if initial sync was waiting for video to report first telemetry, apply it immediately!
    if (!state.isHost && state.isSynced && state.pendingInitialSync && Date.now() >= state.remoteApplyingUntil) {
      applyPendingInitialSyncNow();
      return;
    }

    if (Date.now() < state.remoteApplyingUntil) {
      if (!state.isHost) {
        const s0 = Math.max(0, Number(currentTime) || 0);
        if (s0 >= 0 && (s0 > 0 || kind === 'seek')) {
          state.guestLastTime = s0;
          state.guestLastTimeAt = Date.now();
        }
        if (typeof paused === 'boolean') state.guestLastPaused = paused;
        if (kind === 'seek' && state.lastRemoteSeekTarget !== null && Math.abs(s0 - state.lastRemoteSeekTarget) <= 5.0) {
          state.lastRemoteSeekTarget = null;
        }
      }
      return;
    }

    const sec = Math.max(0, Number(currentTime) || 0);
    const now = Date.now();

    if (state.isHost) {
      const pauseChanged = typeof paused === 'boolean' && paused !== state.lastKnownPaused;
      // Compute expected playback position based on elapsed wall time so normal playback NEVER triggers a fake seek!
      const elapsedSec = state.lastKnownTimeAt > 0 ? Math.max(0, (now - state.lastKnownTimeAt) / 1000) : 0;
      const expectedSec = state.lastKnownTimeAt > 0
        ? (state.lastKnownPaused ? state.lastKnownTime : (state.lastKnownTime + elapsedSec))
        : sec;
      const isExplicitSeek = kind === 'seek' && (Math.abs(sec - expectedSec) >= 1.2 || sec <= 2 || state.lastKnownTime === 0);
      const isBigJump = (kind === 'time' || kind === 'seek') && sec > 0 && state.lastKnownTime > 0 && Math.abs(sec - expectedSec) >= 3.5;
      const isRealScrub = isExplicitSeek || (!pauseChanged && isBigJump);

      if (sec >= 0 && (sec > 0 || kind === 'seek')) {
        state.lastKnownTime = sec;
        state.lastKnownTimeAt = now;
      }
      if (typeof paused === 'boolean') state.lastKnownPaused = paused;

      state.roomState.timeSec = sec;
      if (typeof paused === 'boolean') state.roomState.paused = paused;
      state.roomState.hasTelemetry = true;
      if (typeof paused === 'boolean') state.roomState.hasPausedTelemetry = true;
      state.roomState.updatedAt = now;

      if (isRealScrub) {
        // Cancel any brief mid-scrub pause debounce so guests seek smoothly without pause/play stutter!
        clearTimeout(state.pauseDebounceTimer);
        state.pauseDebounceTimer = null;
        state.pendingSeekBroadcast = { timeSec: sec };
        const sinceLast = now - state.lastSeekBroadcastAt;
        if (sinceLast >= 320) {
          flushHostSeekBroadcast();
        } else if (!state.seekDebounceTimer) {
          state.seekDebounceTimer = setTimeout(flushHostSeekBroadcast, Math.max(80, 320 - sinceLast));
        }
      } else if (pauseChanged) {
        if (paused === true) {
          // Debounce pause by 220ms so scrubbing (pause -> seeked -> play within 100ms) never spams a fake pause!
          clearTimeout(state.pauseDebounceTimer);
          state.pauseDebounceTimer = setTimeout(() => {
            state.pauseDebounceTimer = null;
            if (!state.active || !state.isHost || !state.roomState.paused) return;
            state.lastBroadcastAt = Date.now();
            broadcastToGuests({
              type: 'playback_cmd',
              action: 'pause',
              timestamp: state.roomState.timeSec,
              timeSec: state.roomState.timeSec,
              isPlaying: false,
              paused: true,
              mediaHash: state.roomState.mediaHash || '',
              updatedAt: Date.now(),
              actor: state.myName
            });
          }, 220);
        } else {
          // Resume broadcasts immediately (0ms delay)!
          clearTimeout(state.pauseDebounceTimer);
          state.pauseDebounceTimer = null;
          state.lastBroadcastAt = now;
          broadcastToGuests({
            type: 'playback_cmd',
            action: 'play',
            timestamp: sec,
            timeSec: sec,
            isPlaying: true,
            paused: false,
            mediaHash: state.roomState.mediaHash || '',
            updatedAt: now,
            actor: state.myName
          });
        }
      }
      renderSyncStrip();
    } else if (!state.isSynced) {
      // Guest is Unsynced: local playback stays 100% independent!
      if (sec >= 0 && (sec > 0 || kind === 'seek')) {
        state.guestLastTime = sec;
        state.guestLastTimeAt = now;
      }
      if (typeof paused === 'boolean') state.guestLastPaused = paused;
      return;
    } else {
      // Guest IS Synced: ignore slow-network completion of our own recent remote seek so it never falsely desyncs!
      if (state.lastRemoteSeekTarget !== null && (now - state.lastRemoteSeekAt) < 12000 && Math.abs(sec - state.lastRemoteSeekTarget) <= 5.0 && (kind === 'seek' || kind === 'time')) {
        state.guestLastTime = sec;
        state.guestLastTimeAt = now;
        if (typeof paused === 'boolean') state.guestLastPaused = paused;
        if (kind === 'seek') state.lastRemoteSeekTarget = null;
        return;
      }

      const curState = bridge() ? bridge().getState() : {};
      const elapsedGuest = state.guestLastTimeAt > 0 ? Math.max(0, (now - state.guestLastTimeAt) / 1000) : 0;
      const expectedGuestSec = state.guestLastTimeAt > 0
        ? (state.guestLastPaused ? state.guestLastTime : (state.guestLastTime + elapsedGuest))
        : sec;
      const manualPauseOrPlay = (kind === 'pause' || kind === 'play') && typeof paused === 'boolean' && state.roomState.hasPausedTelemetry && paused !== state.roomState.paused;
      const manualExplicitSeek = kind === 'seek' && state.guestLastTimeAt > 0 && (Math.abs(sec - expectedGuestSec) >= 2.0 || (sec <= 2 && state.guestLastTime > 4));
      const manualTimeJump = kind === 'time' && !curState.buffering && state.guestLastTimeAt > 0 && Math.abs(sec - expectedGuestSec) >= 5.0;

      if (sec >= 0 && (sec > 0 || kind === 'seek')) {
        state.guestLastTime = sec;
        state.guestLastTimeAt = now;
      }
      if (typeof paused === 'boolean') state.guestLastPaused = paused;

      if (state.hostControlsOnly) {
        // Manual pause/play or manual timestamp change automatically desyncs the user instead of fighting them!
        if (manualExplicitSeek || manualTimeJump) {
          setSyncedMode(false, { reason: 'manual_seek' });
          return;
        }
        if (manualPauseOrPlay) {
          setSyncedMode(false, { reason: 'manual_pause' });
          return;
        }
      } else {
        if (kind === 'pause' || kind === 'play' || kind === 'seek') {
          if (now - state.lastBroadcastAt > 350) {
            state.lastBroadcastAt = now;
            sendToHost({ type: 'control_action', action: kind, timeSec: sec });
          }
        }
      }
    }
  }

  function onLocalEpisodeChange(epNum) {
    if (!state.active || Date.now() < state.remoteApplyingUntil) return;
    if (state.isHost) {
      refreshHostRoomStateFromPlayer();
      state.roomState.episode = epNum;
      state.roomState.timeSec = 0;
      state.roomState.timestamp = 0;
      state.roomState.paused = false;
      state.roomState.isPlaying = true;
      state.roomState.mediaHash = '';
      state.localMediaHash = '';
      state.localMediaHashKey = '';
      state.roomState.updatedAt = Date.now();
      broadcastToGuests({
        type: 'state_sync',
        action: 'episode',
        timestamp: 0,
        isPlaying: true,
        mediaHash: '',
        roomState: state.roomState,
        forceSeek: true,
        actor: state.myName
      });
      addSystemMessage(`Switched to Episode ${epNum}.`);
      broadcastToGuests({ type: 'system_notice', text: `${state.myName} switched to Episode ${epNum}.` });
      renderSyncStrip();
    } else if (!state.isSynced) {
      // Guest is Unsynced: can browse episodes freely without affecting or snapping back to Host
      return;
    } else if (!state.hostControlsOnly) {
      sendToHost({ type: 'control_action', action: 'episode', episode: epNum });
    } else if (state.roomState.episode && Number(epNum) !== Number(state.roomState.episode)) {
      // Switching episode manually automatically desyncs the guest instead of snapping back!
      setSyncedMode(false, { reason: 'manual_episode' });
    }
  }

  function onLocalAnimeNavigate(target) {
    if (!state.active) return false;
    if (!state.isHost) {
      // Guest clicking another season leaves the party naturally
      return false;
    }
    // Host switching season/series keeps the whole party together!
    saveRejoinSession();
    state.navigatingIntentionally = true;
    broadcastToGuests({ type: 'navigate_anime', target });
    const b = bridge();
    if (b && typeof b.navigateToAnime === 'function') {
      setTimeout(() => b.navigateToAnime(target, state.roomCode, true), 180);
      return true;
    }
    return false;
  }

  // ── Built-in WebRTC Voice Chat (Full-Mesh Audio + Voice Isolation DSP) ──
  function primeMobileAudioContext() {
    try {
      const ctx = ensureAudioContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    } catch (_) {}
  }

  function notifyNativeVoiceActive(active) {
    try {
      if (window.WonderWatchAndroid && typeof window.WonderWatchAndroid.setVoiceActive === 'function') {
        window.WonderWatchAndroid.setVoiceActive(Boolean(active));
      }
    } catch (_) {}
  }

  // Tune WebRTC Opus codec for crisp mono speech, Discontinuous Transmission (silence saving), and mobile FEC
  function optimizeVoiceSdp(sdp) {
    try {
      if (!sdp || typeof sdp !== 'string') return sdp;
      const m = sdp.match(/a=rtpmap:(\d+)\s+opus\/48000/i);
      if (!m) return sdp;
      const pt = m[1];
      const fmtpRe = new RegExp(`(a=fmtp:${pt}\\s+[^\\r\\n]+)`, 'i');
      if (fmtpRe.test(sdp)) {
        return sdp.replace(fmtpRe, (line) => {
          let out = line;
          if (!/useinbandfec=/i.test(out)) out += ';useinbandfec=1';
          if (!/usedtx=/i.test(out)) out += ';usedtx=1';
          if (!/stereo=/i.test(out)) out += ';stereo=0';
          if (!/maxaveragebitrate=/i.test(out)) out += ';maxaveragebitrate=48000';
          return out;
        });
      }
      return sdp.replace(
        new RegExp(`(a=rtpmap:${pt}\\s+opus\\/48000[^\\r\\n]*)`, 'i'),
        `$1\r\na=fmtp:${pt} minptime=10;useinbandfec=1;usedtx=1;stereo=0;maxaveragebitrate=48000`
      );
    } catch (_) {
      return sdp;
    }
  }

  function teardownVoiceIsolationPipeline() {
    clearInterval(state.dspTimer);
    state.dspTimer = null;
    state.dspGateOpen = false;
    if (state.dspNodes) {
      const n = state.dspNodes;
      try { if (n.source) n.source.disconnect(); } catch (_) {}
      try { if (n.highpass) n.highpass.disconnect(); } catch (_) {}
      try { if (n.lowpass) n.lowpass.disconnect(); } catch (_) {}
      try { if (n.compressor) n.compressor.disconnect(); } catch (_) {}
      try { if (n.preGateAnalyser) n.preGateAnalyser.disconnect(); } catch (_) {}
      try { if (n.gateGain) n.gateGain.disconnect(); } catch (_) {}
      try { if (n.postAnalyser) n.postAnalyser.disconnect(); } catch (_) {}
      try {
        if (n.dest && n.dest.stream) {
          n.dest.stream.getTracks().forEach(t => { try { t.stop(); } catch (_) {} });
        }
      } catch (_) {}
      state.dspNodes = null;
    }
  }

  function sampleVoiceBandLevel(analyser, sampleRate) {
    if (!analyser) return 0;
    const buf = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(buf);
    const sr = Number(sampleRate) || 48000;
    const binHz = sr / Math.max(1, analyser.fftSize || 512);
    // Focus strictly on human vocal formant band (180 Hz – 3800 Hz), ignoring low fan hum & high keyboard clacks!
    const lo = Math.max(1, Math.floor(180 / binHz));
    const hi = Math.min(buf.length - 1, Math.ceil(3800 / binHz));
    if (hi <= lo) return 0;
    let sum = 0;
    for (let i = lo; i <= hi; i++) sum += buf[i];
    return sum / (hi - lo + 1);
  }

  function startVoiceGateLoop() {
    clearInterval(state.dspTimer);
    state.dspTimer = null;
    if (!state.dspNodes || !state.inVoice || !state.hasRealMic) return;
    if (state.voiceIsolation !== 'strong') {
      const ctx = state.audioCtx;
      if (ctx && state.dspNodes.gateGain) {
        try { state.dspNodes.gateGain.gain.setTargetAtTime(1.0, ctx.currentTime, 0.015); } catch (_) {}
      }
      state.dspGateOpen = true;
      return;
    }

    state.dspNoiseFloor = 6;
    state.dspGateOpen = false;
    state.dspGateHoldUntil = 0;

    state.dspTimer = setInterval(() => {
      const n = state.dspNodes;
      const ctx = state.audioCtx;
      if (!n || !ctx || !state.inVoice || !state.hasRealMic) return;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
        return;
      }

      const shouldTransmit = !state.deafened && (state.pttEnabled ? state.pttHolding : !state.muted);
      if (!shouldTransmit) {
        if (state.dspGateOpen) {
          state.dspGateOpen = false;
          try { n.gateGain.gain.setTargetAtTime(0.0005, ctx.currentTime, 0.02); } catch (_) {}
        }
        return;
      }

      const lvl = sampleVoiceBandLevel(n.preGateAnalyser, ctx.sampleRate);
      const now = Date.now();

      // Auto-adapt ambient noise floor (tracks steady fans/AC gently without drifting up during speech)
      if (!state.dspGateOpen) {
        const alpha = lvl < state.dspNoiseFloor ? 0.14 : 0.035;
        state.dspNoiseFloor = Math.max(2, Math.min(26, state.dspNoiseFloor * (1 - alpha) + lvl * alpha));
      } else if (lvl < state.dspNoiseFloor) {
        state.dspNoiseFloor = Math.max(2, state.dspNoiseFloor * 0.9 + lvl * 0.1);
      }

      const openThresh = Math.max(11, state.dspNoiseFloor * 1.65 + 5.0);
      const holdThresh = Math.max(8, state.dspNoiseFloor * 1.25 + 3.0);

      if (lvl >= openThresh) {
        if (!state.dspGateOpen) {
          state.dspGateOpen = true;
          try { n.gateGain.gain.setTargetAtTime(1.0, ctx.currentTime, 0.007); } catch (_) {}
        }
        state.dspGateHoldUntil = now + 280;
      } else if (state.dspGateOpen && lvl >= holdThresh) {
        state.dspGateHoldUntil = now + 220;
      } else if (state.dspGateOpen && now >= state.dspGateHoldUntil) {
        state.dspGateOpen = false;
        try { n.gateGain.gain.setTargetAtTime(0.0008, ctx.currentTime, 0.045); } catch (_) {}
      }
    }, 28);
  }

  function buildProcessedVoiceStream(rawStream) {
    teardownVoiceIsolationPipeline();
    if (!rawStream || state.voiceIsolation === 'off') {
      return rawStream;
    }
    try {
      const ctx = ensureAudioContext();
      if (!ctx || typeof ctx.createMediaStreamDestination !== 'function' || typeof ctx.createBiquadFilter !== 'function') {
        return rawStream;
      }
      const source = ctx.createMediaStreamSource(rawStream);

      // 1) High-pass filter (95 Hz): strips AC hum, PC fans, desk bumps, breathing pops
      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 95;
      highpass.Q.value = 0.8;

      // 2) Low-pass de-hiss filter (7.6 kHz): strips high-frequency static & sharp keyboard clacks
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 7600;
      lowpass.Q.value = 0.7;

      // 3) Gentle vocal dynamics compressor: boosts quiet speech & prevents loud laughs from clipping
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -24;
      compressor.knee.value = 18;
      compressor.ratio.value = 3.5;
      compressor.attack.value = 0.006;
      compressor.release.value = 0.16;

      // 4) Pre-gate voice-band analyser + smooth noise-gate gain stage
      const preGateAnalyser = ctx.createAnalyser();
      preGateAnalyser.fftSize = 512;
      preGateAnalyser.smoothingTimeConstant = 0.35;

      const gateGain = ctx.createGain();
      gateGain.gain.value = state.voiceIsolation === 'strong' ? 0.0008 : 1.0;

      // 5) Post-gate analyser for live UI meter & speaking ring
      const postAnalyser = ctx.createAnalyser();
      postAnalyser.fftSize = 256;
      postAnalyser.smoothingTimeConstant = 0.5;

      const dest = ctx.createMediaStreamDestination();

      source.connect(highpass);
      highpass.connect(lowpass);
      lowpass.connect(compressor);
      compressor.connect(preGateAnalyser);
      preGateAnalyser.connect(gateGain);
      gateGain.connect(postAnalyser);
      postAnalyser.connect(dest);

      state.dspNodes = { source, highpass, lowpass, compressor, preGateAnalyser, gateGain, postAnalyser, dest };
      state.localAnalyser = postAnalyser;
      startVoiceGateLoop();
      return dest.stream;
    } catch (_) {
      teardownVoiceIsolationPipeline();
      return rawStream;
    }
  }

  async function setVoiceIsolationMode(mode) {
    const clean = (mode === 'standard' || mode === 'off') ? mode : 'strong';
    if (state.voiceIsolation === clean) return;
    const prev = state.voiceIsolation;
    state.voiceIsolation = clean;
    localStorage.setItem(LS_VOICE_ISOLATION, clean);

    if (state.inVoice && state.hasRealMic && state.rawMicStream) {
      // Live instant toggle between Strong <-> Standard (no track swap or call drop!)
      if (prev !== 'off' && clean !== 'off' && state.dspNodes) {
        startVoiceGateLoop();
      } else {
        // Switching to/from Off rebuilds processed stream cleanly and updates WebRTC senders
        const nextOutgoing = buildProcessedVoiceStream(state.rawMicStream);
        state.localStream = nextOutgoing;
        applyLocalMicEnabled();
        if (clean === 'off') setupLocalAnalyser();
        const tr = nextOutgoing && nextOutgoing.getAudioTracks && nextOutgoing.getAudioTracks()[0];
        if (tr) {
          const { failedPeerIds } = await replaceOutgoingAudioTrack(tr);
          if (failedPeerIds.length > 0) requestVoiceRedial(failedPeerIds);
        }
      }
    }
    renderPartySettings();
    const labelMap = { strong: 'Strong (Noise Gate + Filters)', standard: 'Standard (Filters Only)', off: 'Off (Raw Mic)' };
    toast(`<i class="fa-solid fa-wand-magic-sparkles text-brand-400"></i> Voice Isolation: <b>${labelMap[clean]}</b>`);
  }

  function createSilentAudioStream() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      const ctx = new Ctx();
      const dest = ctx.createMediaStreamDestination();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.value = 0;
      osc.connect(gain);
      gain.connect(dest);
      osc.start();
      state.dummyAudioCtx = ctx;
      return dest.stream;
    } catch (_) {
      return null;
    }
  }

  async function refreshMicDevices(skipRender = false) {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
      const devices = await navigator.mediaDevices.enumerateDevices();
      state.micDevices = devices.filter(d => d.kind === 'audioinput');
      if (!skipRender) renderPartySettings();
    } catch (_) {}
  }

  async function acquireMicStream(deviceId = '', { skipUiRefresh = false, releaseOldOnBusy = false } = {}) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return { stream: null, error: 'unavailable' };
    }

    const richAudio = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      voiceIsolation: true,
      channelCount: { ideal: 1 },
      sampleRate: { ideal: 48000 },
      googEchoCancellation: true,
      googNoiseSuppression: true,
      googNoiseSuppression2: true,
      googHighpassFilter: true,
      googAutoGainControl: true,
      googTypingNoiseDetection: true
    };
    const stdAudio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };

    const attempts = [];
    if (deviceId) {
      attempts.push({ audio: { ...richAudio, deviceId: { exact: deviceId } }, video: false });
      attempts.push({ audio: { ...stdAudio, deviceId: { exact: deviceId } }, video: false });
      // Some Windows USB/Bluetooth/virtual mic drivers reject AEC/NS constraints when paired with exact deviceId
      attempts.push({ audio: { deviceId: { exact: deviceId } }, video: false });
      attempts.push({ audio: { ...stdAudio, deviceId: { ideal: deviceId } }, video: false });
    } else {
      attempts.push({ audio: richAudio, video: false });
      attempts.push({ audio: stdAudio, video: false });
    }
    attempts.push({ audio: true, video: false });

    let lastErr = null;
    let releasedOld = false;
    for (let i = 0; i < attempts.length; i++) {
      try {
        const s = await navigator.mediaDevices.getUserMedia(attempts[i]);
        const tr = s && s.getAudioTracks && s.getAudioTracks()[0];
        if (tr && tr.readyState === 'live') {
          await refreshMicDevices(skipUiRefresh);
          return { stream: s, error: null };
        }
        if (s) s.getTracks().forEach(t => { try { t.stop(); } catch (_) {} });
      } catch (err) {
        lastErr = err;
        if (err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
          return { stream: null, error: err.name };
        }
        // On Windows WASAPI / Bluetooth HFP, holding the old capture device open can lock the new mic with NotReadableError
        if (releaseOldOnBusy && !releasedOld && err && (err.name === 'NotReadableError' || err.name === 'AbortError')) {
          releasedOld = true;
          if (state.rawMicStream) {
            state.rawMicStream.getTracks().forEach(t => { try { t.stop(); } catch (_) {} });
          } else if (state.localStream) {
            state.localStream.getTracks().forEach(t => { try { t.stop(); } catch (_) {} });
          }
          await new Promise(r => setTimeout(r, 180));
          i--; // retry same exact-device constraint now that the old device is released
          continue;
        }
      }
    }
    return { stream: null, error: lastErr?.name || 'unavailable' };
  }

  function bindLocalTrackEndedHandler(track) {
    if (!track || track.__wwEndedBound) return;
    track.__wwEndedBound = true;
    track.addEventListener('ended', () => {
      // Only recover if this ended track is still our active hardware mic track while in voice
      if (!state.active || !state.inVoice || state.switchingMic) return;
      const srcStream = state.rawMicStream || state.localStream;
      if (!srcStream) return;
      const activeTracks = srcStream.getAudioTracks();
      if (!activeTracks.includes(track)) return;
      toast('<i class="fa-solid fa-microphone-slash text-amber-400"></i> Microphone disconnected — switching to Default mic...');
      switchMicDevice('');
    });
  }

  async function replaceOutgoingAudioTrack(newTrack) {
    const failedPeerIds = [];
    if (!newTrack) return { replacedCount: 0, failedPeerIds: Array.from(state.voicePeers.keys()) };
    let replacedCount = 0;
    const jobs = [];
    state.voicePeers.forEach((vp, pid) => {
      jobs.push((async () => {
        try {
          const pc = vp.call && vp.call.peerConnection;
          if (!pc || pc.signalingState === 'closed' || pc.connectionState === 'closed') {
            failedPeerIds.push(pid);
            return;
          }
          const senders = typeof pc.getSenders === 'function' ? pc.getSenders() : [];
          let sender = senders.find(s => s.track && s.track.kind === 'audio');
          if (!sender && typeof pc.getTransceivers === 'function') {
            const tr = pc.getTransceivers().find(t =>
              (t.sender && t.sender.track && t.sender.track.kind === 'audio') ||
              (t.receiver && t.receiver.track && t.receiver.track.kind === 'audio')
            );
            if (tr) sender = tr.sender;
          }
          if (!sender && senders.length === 1) sender = senders[0];
          if (!sender || typeof sender.replaceTrack !== 'function') {
            failedPeerIds.push(pid);
            return;
          }
          await sender.replaceTrack(newTrack);
          replacedCount++;
        } catch (_) {
          failedPeerIds.push(pid);
        }
      })());
    });
    await Promise.allSettled(jobs);
    return { replacedCount, failedPeerIds };
  }

  function redialVoicePeerNow(remotePeerId) {
    if (!state.active || !state.inVoice || !state.peer || !state.localStream) return;
    if (!remotePeerId || remotePeerId === state.myPeerId) return;
    const member = state.members.get(remotePeerId);
    if (!member || !member.inVoice) return;
    closeVoicePeer(remotePeerId);
    try {
      const call = state.peer.call(remotePeerId, state.localStream, {
        metadata: { name: state.myName },
        sdpTransform: optimizeVoiceSdp
      });
      if (call) attachVoiceCall(remotePeerId, call);
    } catch (_) {}
  }

  function requestVoiceRedial(peerIds) {
    if (!state.active || !state.inVoice || !state.localStream) return;
    const list = Array.isArray(peerIds) ? peerIds : Array.from(state.voicePeers.keys());
    list.forEach((pid) => {
      if (!pid || pid === state.myPeerId) return;
      const member = state.members.get(pid);
      if (!member || !member.inVoice) return;
      if (state.myPeerId > pid) {
        redialVoicePeerNow(pid);
      } else {
        closeVoicePeer(pid);
        if (state.isHost) {
          const c = state.guestConns.get(pid);
          if (c && c.open) {
            try { c.send({ type: 'voice_redial', fromPeerId: state.myPeerId }); } catch (_) {}
          }
        } else {
          sendToHost({ type: 'voice_redial', targetPeerId: pid });
        }
      }
    });
  }

  async function joinVoiceChat() {
    if (!state.active || state.inVoice || state.joiningVoice) return;
    primeMobileAudioContext();
    notifyNativeVoiceActive(true);
    state.joiningVoice = true;

    const { stream: micStream, error: micErr } = await acquireMicStream(state.selectedMicId, { skipUiRefresh: true });
    state.joiningVoice = false;
    if (!state.active) {
      if (micStream) micStream.getTracks().forEach(t => { try { t.stop(); } catch (_) {} });
      notifyNativeVoiceActive(false);
      return;
    }

    const hasRealMic = Boolean(micStream);
    let stream = null;

    if (!hasRealMic) {
      state.rawMicStream = null;
      stream = createSilentAudioStream();
      if (!stream) {
        notifyNativeVoiceActive(false);
        toast('<i class="fa-solid fa-triangle-exclamation text-red-400"></i> Audio subsystem unavailable on this browser.');
        return;
      }
      state.activeMicLabel = '';
    } else {
      state.rawMicStream = micStream;
      const tr = micStream.getAudioTracks()[0];
      state.activeMicLabel = tr?.label || '';
      if (tr) {
        const realId = tr.getSettings && tr.getSettings().deviceId;
        if (realId && !state.selectedMicId) state.selectedMicId = realId;
        bindLocalTrackEndedHandler(tr);
      }
      state.inVoice = true;
      state.hasRealMic = true;
      state.muted = state.pttEnabled;
      state.deafened = false;
      stream = buildProcessedVoiceStream(micStream);
    }

    state.localStream = stream;
    state.inVoice = true;
    state.hasRealMic = hasRealMic;
    state.muted = !hasRealMic || state.pttEnabled;
    state.deafened = false;

    applyLocalMicEnabled();
    if (!state.dspNodes) setupLocalAnalyser();
    else startVoiceGateLoop();
    startVadLoop();
    startVoiceMeshHealer();
    broadcastMyVoiceState();

    // Answer any incoming calls that arrived while waiting for getUserMedia
    if (state.pendingIncomingCalls.length > 0) {
      const queued = state.pendingIncomingCalls.splice(0);
      queued.forEach(c => handleIncomingVoiceCall(c));
    }
    reconcileVoiceMesh();

    playVoiceTone('join');
    renderAllPartyUI();

    if (!hasRealMic) {
      const denied = micErr === 'NotAllowedError' || micErr === 'PermissionDeniedError';
      toast(denied
        ? '<i class="fa-solid fa-microphone-slash text-amber-400"></i> Voice connected (Muted — allow mic permission to talk)'
        : '<i class="fa-solid fa-microphone-slash text-amber-400"></i> Voice connected (Muted — no microphone detected)');
    } else {
      toast('<i class="fa-solid fa-microphone text-brand-400"></i> Voice Chat connected!');
    }
  }

  function leaveVoiceChat() {
    state.joiningVoice = false;
    state.switchingMic = false;
    state.pendingIncomingCalls.forEach(c => { try { c.close(); } catch (_) {} });
    state.pendingIncomingCalls = [];
    notifyNativeVoiceActive(false);
    if (!state.inVoice) return;
    state.inVoice = false;
    state.hasRealMic = false;
    state.muted = false;
    state.deafened = false;
    state.localSpeaking = false;
    state.localMicLevel = 0;
    state.activeMicLabel = '';
    state.audioBlockedByAutoplay = false;

    clearInterval(state.vadTimer);
    clearInterval(state.voiceHealTimer);
    state.vadTimer = null;
    state.voiceHealTimer = null;

    teardownVoiceIsolationPipeline();
    if (state.localSourceNode) {
      try { state.localSourceNode.disconnect(); } catch (_) {}
      state.localSourceNode = null;
    }
    if (state.rawMicStream) {
      state.rawMicStream.getTracks().forEach(t => { try { t.stop(); } catch (_) {} });
      state.rawMicStream = null;
    }
    if (state.localStream) {
      state.localStream.getTracks().forEach(t => { try { t.stop(); } catch (_) {} });
      state.localStream = null;
    }
    if (state.dummyAudioCtx) {
      try { state.dummyAudioCtx.close(); } catch (_) {}
      state.dummyAudioCtx = null;
    }
    state.localAnalyser = null;

    Array.from(state.voicePeers.keys()).forEach(pid => closeVoicePeer(pid));

    broadcastMyVoiceState();
    playVoiceTone('leave');
    renderAllPartyUI();
  }

  function applyLocalMicEnabled() {
    const shouldTransmit = state.inVoice && state.hasRealMic && !state.deafened && (
      state.pttEnabled ? state.pttHolding : !state.muted
    );
    if (state.rawMicStream) {
      state.rawMicStream.getAudioTracks().forEach(track => { track.enabled = shouldTransmit; });
    }
    if (state.localStream) {
      state.localStream.getAudioTracks().forEach(track => { track.enabled = shouldTransmit; });
    }
    if (!shouldTransmit) {
      state.localSpeaking = false;
      state.dspGateOpen = false;
    }
  }

  async function toggleMute() {
    primeMobileAudioContext();
    if (!state.inVoice) {
      await joinVoiceChat();
      return;
    }
    // If muted because we don't have a real mic track yet, seamlessly request & hot-swap mic in-place!
    if (!state.hasRealMic) {
      if (state.switchingMic) return;
      state.switchingMic = true;
      const { stream: micStream, error: micErr } = await acquireMicStream(state.selectedMicId, { skipUiRefresh: true });
      state.switchingMic = false;
      if (!state.inVoice) {
        if (micStream) micStream.getTracks().forEach(t => { try { t.stop(); } catch (_) {} });
        return;
      }
      if (!micStream) {
        const denied = micErr === 'NotAllowedError' || micErr === 'PermissionDeniedError';
        toast(denied
          ? '<i class="fa-solid fa-microphone-slash text-amber-400"></i> Microphone permission blocked — allow mic access in browser/app settings.'
          : '<i class="fa-solid fa-microphone-slash text-amber-400"></i> No microphone detected on this device.');
        return;
      }
      const rawTrack = micStream.getAudioTracks()[0];
      const oldStream = state.localStream;
      if (state.deafened) {
        state.deafened = false;
        applyDeafenToRemoteAudio();
      }
      state.rawMicStream = micStream;
      state.hasRealMic = true;
      state.muted = state.pttEnabled ? true : false;
      if (rawTrack) {
        rawTrack.enabled = !state.muted && !state.deafened;
        state.activeMicLabel = rawTrack.label || '';
        bindLocalTrackEndedHandler(rawTrack);
      }
      const processedStream = buildProcessedVoiceStream(micStream);
      const outTrack = processedStream.getAudioTracks()[0];
      if (outTrack) outTrack.enabled = !state.muted && !state.deafened;
      const peerIds = Array.from(state.voicePeers.keys());
      await replaceOutgoingAudioTrack(outTrack);
      if (oldStream && oldStream !== processedStream && oldStream !== micStream) {
        oldStream.getTracks().forEach(t => { try { t.stop(); } catch (_) {} });
      }
      if (state.dummyAudioCtx) {
        try { state.dummyAudioCtx.close(); } catch (_) {}
        state.dummyAudioCtx = null;
      }
      state.localStream = processedStream;
      applyLocalMicEnabled();
      if (!state.dspNodes) setupLocalAnalyser();
      else startVoiceGateLoop();
      broadcastMyVoiceState();
      // Renegotiate voice calls cleanly when upgrading from silent dummy AudioContext to a real hardware mic
      if (peerIds.length > 0) requestVoiceRedial(peerIds);
      playVoiceTone('unmute');
      renderAllPartyUI();
      toast('<i class="fa-solid fa-microphone text-brand-400"></i> Microphone connected!');
      return;
    }

    if (state.deafened) {
      state.deafened = false;
      state.muted = false;
      applyDeafenToRemoteAudio();
    } else {
      state.muted = !state.muted;
    }
    applyLocalMicEnabled();
    broadcastMyVoiceState();
    playVoiceTone(state.muted ? 'mute' : 'unmute');
    renderAllPartyUI();
  }

  function toggleDeafen() {
    if (!state.inVoice) return;
    if (!state.deafened) {
      state.wasMutedBeforeDeafen = state.muted;
      state.deafened = true;
      state.muted = true;
    } else {
      state.deafened = false;
      state.muted = !state.hasRealMic ? true : state.wasMutedBeforeDeafen;
    }
    applyLocalMicEnabled();
    applyDeafenToRemoteAudio();
    broadcastMyVoiceState();
    playVoiceTone(state.deafened ? 'mute' : 'unmute');
    renderAllPartyUI();
  }

  function applyDeafenToRemoteAudio() {
    state.voicePeers.forEach(vp => {
      if (vp.audioEl) {
        vp.audioEl.muted = state.deafened;
      }
    });
  }

  function togglePttMode() {
    state.pttEnabled = !state.pttEnabled;
    localStorage.setItem(LS_PTT, state.pttEnabled ? 'true' : 'false');
    state.pttHolding = false;
    if (state.inVoice && state.hasRealMic) {
      state.muted = state.pttEnabled ? true : false;
      applyLocalMicEnabled();
      broadcastMyVoiceState();
    }
    renderAllPartyUI();
    toast(state.pttEnabled
      ? '<i class="fa-solid fa-walkie-talkie text-brand-400"></i> Push-to-Talk ON — hold <b>V</b> to speak'
      : '<i class="fa-solid fa-microphone text-brand-400"></i> Open Mic mode enabled');
  }

  async function switchMicDevice(deviceId) {
    primeMobileAudioContext();
    const requestedId = deviceId || '';
    state.selectedMicId = requestedId;
    localStorage.setItem(LS_MIC_ID, requestedId);
    if (!state.inVoice) return;
    if (state.switchingMic) return;
    state.switchingMic = true;

    const oldRawStream = state.rawMicStream;
    const oldOutgoingStream = state.localStream;
    const wasDummy = !state.hasRealMic;
    try {
      const { stream: newRawStream } = await acquireMicStream(requestedId, { skipUiRefresh: true, releaseOldOnBusy: true });
      if (!state.inVoice) {
        if (newRawStream) newRawStream.getTracks().forEach(t => { try { t.stop(); } catch (_) {} });
        return;
      }
      if (!newRawStream) {
        toast('<i class="fa-solid fa-triangle-exclamation text-amber-400"></i> Could not open selected microphone.');
        renderPartySettings();
        return;
      }
      const newRawTrack = newRawStream.getAudioTracks()[0];
      if (!newRawTrack) {
        newRawStream.getTracks().forEach(t => { try { t.stop(); } catch (_) {} });
        return;
      }

      state.hasRealMic = true;
      if (wasDummy && !state.deafened) {
        state.muted = state.pttEnabled ? true : false;
      }
      const shouldTransmit = state.inVoice && !state.deafened && (state.pttEnabled ? state.pttHolding : !state.muted);
      newRawTrack.enabled = shouldTransmit;
      state.activeMicLabel = newRawTrack.label || '';
      const actualId = (newRawTrack.getSettings && newRawTrack.getSettings().deviceId) || requestedId;
      if (actualId) {
        state.selectedMicId = actualId;
        localStorage.setItem(LS_MIC_ID, actualId);
      }
      bindLocalTrackEndedHandler(newRawTrack);

      const newOutgoingStream = buildProcessedVoiceStream(newRawStream);
      const newOutgoingTrack = newOutgoingStream.getAudioTracks()[0] || newRawTrack;
      if (newOutgoingTrack) newOutgoingTrack.enabled = shouldTransmit;

      // IMPORTANT: await replaceTrack BEFORE stopping old tracks so WebRTC never transmits an ended track!
      const peerIds = Array.from(state.voicePeers.keys());
      await replaceOutgoingAudioTrack(newOutgoingTrack);

      if (oldRawStream && oldRawStream !== newRawStream) {
        oldRawStream.getTracks().forEach(t => { try { t.stop(); } catch (_) {} });
      }
      if (oldOutgoingStream && oldOutgoingStream !== newOutgoingStream && oldOutgoingStream !== oldRawStream) {
        oldOutgoingStream.getTracks().forEach(t => { try { t.stop(); } catch (_) {} });
      }
      if (state.dummyAudioCtx) {
        try { state.dummyAudioCtx.close(); } catch (_) {}
        state.dummyAudioCtx = null;
      }

      state.rawMicStream = newRawStream;
      state.localStream = newOutgoingStream;
      applyLocalMicEnabled();
      if (!state.dspNodes) setupLocalAnalyser();
      else startVoiceGateLoop();
      broadcastMyVoiceState();

      // Cleanly re-establish peer voice calls with the new hardware mic so PeerJS call.localStream
      // and the Opus encoder always match the new device's sample rate & channel layout
      state.switchingMic = false;
      if (state.pendingIncomingCalls.length > 0) {
        const queued = state.pendingIncomingCalls.splice(0);
        queued.forEach(c => handleIncomingVoiceCall(c));
      }
      if (peerIds.length > 0) {
        requestVoiceRedial(peerIds);
      }

      renderAllPartyUI();
      const shortLabel = state.activeMicLabel ? state.activeMicLabel.slice(0, 32) : 'new microphone';
      toast(`<i class="fa-solid fa-microphone text-brand-400"></i> Switched to ${esc(shortLabel)}`);
    } finally {
      state.switchingMic = false;
    }
  }

  function broadcastMyVoiceState() {
    const me = state.members.get(state.myPeerId);
    if (me) {
      me.inVoice = state.inVoice;
      me.muted = state.muted;
      me.deafened = state.deafened;
    }
    if (state.isHost) {
      broadcastToGuests({ type: 'roster_update', members: serializeMembers(), hostControlsOnly: state.hostControlsOnly });
    } else {
      sendToHost({
        type: 'voice_state',
        inVoice: state.inVoice,
        muted: state.muted,
        deafened: state.deafened
      });
    }
  }

  function startVoiceMeshHealer() {
    clearInterval(state.voiceHealTimer);
    state.voiceHealTimer = setInterval(() => {
      if (!state.active || !state.inVoice || !state.localStream || state.switchingMic) return;
      const now = Date.now();
      // Drop stale/failed calls (> 9s with no stream, or ICE failed/closed)
      const needsRedial = [];
      state.voicePeers.forEach((vp, pid) => {
        const iceState = vp.call?.peerConnection?.iceConnectionState || '';
        const stalled = !vp.connected && (now - vp.createdAt) > 9000;
        if (stalled || iceState === 'failed' || iceState === 'closed') {
          closeVoicePeer(pid);
          needsRedial.push(pid);
        }
      });
      // Also detect voice members we should be connected to who have NO active call (including Guest -> Host!)
      state.members.forEach((member, pid) => {
        if (pid === state.myPeerId || !member.inVoice) return;
        if (!state.voicePeers.has(pid) && !needsRedial.includes(pid)) {
          needsRedial.push(pid);
        }
      });
      if (needsRedial.length > 0) {
        requestVoiceRedial(needsRedial);
      }
    }, 4500);
  }

  // Deterministic full-mesh voice connection: lexicographically larger peerId dials!
  function reconcileVoiceMesh() {
    if (!state.active || !state.inVoice || !state.peer || !state.localStream) return;

    state.members.forEach((member, pid) => {
      if (pid === state.myPeerId) return;
      if (!member.inVoice) {
        if (state.voicePeers.has(pid)) closeVoicePeer(pid);
        return;
      }
      if (state.voicePeers.has(pid)) return;

      if (state.myPeerId > pid) {
        try {
          const call = state.peer.call(pid, state.localStream, {
            metadata: { name: state.myName },
            sdpTransform: optimizeVoiceSdp
          });
          if (call) attachVoiceCall(pid, call);
        } catch (_) {}
      }
    });
  }

  function handleIncomingVoiceCall(call) {
    if (!state.active) {
      try { call.close(); } catch (_) {}
      return;
    }
    if ((state.joiningVoice && !state.localStream) || state.switchingMic) {
      state.pendingIncomingCalls.push(call);
      return;
    }
    if (!state.inVoice || !state.localStream) {
      try { call.close(); } catch (_) {}
      return;
    }
    const remotePeerId = call.peer;
    if (state.voicePeers.has(remotePeerId)) {
      closeVoicePeer(remotePeerId);
    }
    try {
      call.answer(state.localStream, { sdpTransform: optimizeVoiceSdp });
      attachVoiceCall(remotePeerId, call);
    } catch (_) {}
  }

  function tryPlayRemoteAudio(entry) {
    if (!entry || !entry.audioEl || !entry.stream) return;
    entry.audioEl.muted = state.deafened;
    entry.audioEl.volume = Math.max(0, Math.min(1, entry.volume / 100));
    const p = entry.audioEl.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        if (state.audioBlockedByAutoplay) {
          state.audioBlockedByAutoplay = false;
          renderVoiceSection();
        }
        if (!entry.analyser && entry.stream) {
          attachRemoteAnalyser(entry, entry.stream);
        }
      }).catch(() => {
        state.audioBlockedByAutoplay = true;
        renderVoiceSection();
      });
    }
  }

  function attachVoiceCall(remotePeerId, call) {
    const sink = document.getElementById('wwPartyAudioSink');
    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.playsInline = true;
    audioEl.setAttribute('autoplay', '');
    audioEl.setAttribute('playsinline', '');
    audioEl.setAttribute('webkit-playsinline', '');
    audioEl.muted = state.deafened;
    audioEl.volume = 1.0;
    if (sink) sink.appendChild(audioEl);

    const entry = {
      call,
      stream: null,
      connected: false,
      audioEl,
      analyser: null,
      sourceNode: null,
      monitorTrack: null,
      volume: 100,
      speaking: false,
      speakHoldUntil: 0,
      createdAt: Date.now()
    };
    state.voicePeers.set(remotePeerId, entry);

    const pc = call.peerConnection;
    if (pc && typeof pc.addEventListener === 'function') {
      pc.addEventListener('iceconnectionstatechange', () => {
        if (state.voicePeers.get(remotePeerId) !== entry) return;
        const st = pc.iceConnectionState;
        if (st === 'failed' || st === 'closed') {
          closeVoicePeer(remotePeerId);
          renderVoiceSection();
        }
      });
    }

    call.on('stream', (remoteStream) => {
      entry.stream = remoteStream;
      entry.connected = true;
      audioEl.srcObject = remoteStream;
      tryPlayRemoteAudio(entry);
      // On mobile browsers, remote WebRTC audio tracks often arrive muted until first RTP packet decodes
      try {
        remoteStream.getAudioTracks().forEach(tr => {
          tr.onunmute = () => {
            if (state.voicePeers.get(remotePeerId) === entry) tryPlayRemoteAudio(entry);
          };
        });
        remoteStream.onaddtrack = () => {
          if (state.voicePeers.get(remotePeerId) === entry) tryPlayRemoteAudio(entry);
        };
      } catch (_) {}
      renderVoiceSection();
    });

    call.on('close', () => {
      if (state.voicePeers.get(remotePeerId) === entry) {
        closeVoicePeer(remotePeerId);
        renderVoiceSection();
      }
    });

    call.on('error', () => {
      if (state.voicePeers.get(remotePeerId) === entry) {
        closeVoicePeer(remotePeerId);
        renderVoiceSection();
      }
    });
  }

  function closeVoicePeer(remotePeerId) {
    const vp = state.voicePeers.get(remotePeerId);
    if (!vp) return;
    state.voicePeers.delete(remotePeerId);
    try { if (vp.call) vp.call.close(); } catch (_) {}
    try { if (vp.sourceNode) vp.sourceNode.disconnect(); } catch (_) {}
    try { if (vp.monitorTrack) vp.monitorTrack.stop(); } catch (_) {}
    try {
      if (vp.audioEl) {
        vp.audioEl.pause();
        vp.audioEl.srcObject = null;
        if (vp.audioEl.parentNode) vp.audioEl.parentNode.removeChild(vp.audioEl);
      }
    } catch (_) {}
    const m = state.members.get(remotePeerId);
    if (m) m.speaking = false;
  }

  function unlockBlockedVoiceAudio(silent = false) {
    state.audioBlockedByAutoplay = false;
    primeMobileAudioContext();
    state.voicePeers.forEach(vp => {
      if (vp.audioEl && vp.stream) {
        vp.audioEl.muted = state.deafened;
        vp.audioEl.volume = Math.max(0, Math.min(1, vp.volume / 100));
        vp.audioEl.play().then(() => {
          if (!vp.analyser && vp.stream) attachRemoteAnalyser(vp, vp.stream);
        }).catch(() => {
          state.audioBlockedByAutoplay = true;
        });
      }
    });
    renderVoiceSection();
    if (!silent) toast('<i class="fa-solid fa-volume-high text-brand-400"></i> Voice audio enabled!');
  }

  function setPeerVolume(remotePeerId, volPct) {
    const v = Math.max(0, Math.min(100, Math.round(Number(volPct) || 0)));
    const vp = state.voicePeers.get(remotePeerId);
    if (vp) {
      vp.volume = v;
      if (vp.audioEl) vp.audioEl.volume = v / 100;
    }
    const lbl = document.getElementById('wwVolVal_' + remotePeerId);
    if (lbl) lbl.textContent = v + '%';
  }

  // ── Voice Activity Detection (Web Audio AnalyserNode) ───────────────────
  function ensureAudioContext() {
    if (!state.audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) state.audioCtx = new Ctx();
    }
    if (state.audioCtx && state.audioCtx.state === 'suspended') {
      state.audioCtx.resume().catch(() => {});
    }
    return state.audioCtx;
  }

  function setupLocalAnalyser() {
    if (state.localSourceNode) {
      try { state.localSourceNode.disconnect(); } catch (_) {}
      state.localSourceNode = null;
    }
    state.localAnalyser = null;
    state.localMicLevel = 0;
    if (!state.localStream || !state.hasRealMic) return;
    try {
      const ctx = ensureAudioContext();
      if (!ctx) return;
      const src = ctx.createMediaStreamSource(state.localStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.5;
      src.connect(analyser); // Never connect local mic to ctx.destination (zero echo!)
      state.localSourceNode = src;
      state.localAnalyser = analyser;
    } catch (_) {}
  }

  function attachRemoteAnalyser(entry, stream) {
    try {
      const ctx = ensureAudioContext();
      // NEVER attach createMediaStreamSource directly to a live remote WebRTC stream when AudioContext is suspended
      // or without cloning the track — on mobile Safari & Android Chrome/WebView that silences <audio> playback!
      if (!ctx || ctx.state !== 'running') return;
      const tracks = stream && typeof stream.getAudioTracks === 'function' ? stream.getAudioTracks() : [];
      const firstTrack = tracks[0];
      if (!firstTrack || typeof firstTrack.clone !== 'function' || typeof window.MediaStream !== 'function') return;
      if (entry.sourceNode) {
        try { entry.sourceNode.disconnect(); } catch (_) {}
      }
      if (entry.monitorTrack) {
        try { entry.monitorTrack.stop(); } catch (_) {}
      }
      const cloned = firstTrack.clone();
      const monitorStream = new window.MediaStream([cloned]);
      const src = ctx.createMediaStreamSource(monitorStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.5;
      src.connect(analyser); // Passive monitor on cloned track; live audio plays untouched via <audio>
      entry.monitorTrack = cloned;
      entry.sourceNode = src;
      entry.analyser = analyser;
    } catch (_) {}
  }

  function sampleAnalyserLevel(analyser) {
    if (!analyser) return 0;
    const buf = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(buf);
    let sum = 0;
    const end = Math.min(36, buf.length);
    for (let i = 2; i < end; i++) sum += buf[i];
    return sum / Math.max(1, end - 2);
  }

  function startVadLoop() {
    clearInterval(state.vadTimer);
    state.vadTimer = setInterval(() => {
      if (!state.inVoice) return;
      const now = Date.now();
      let changed = false;

      // Local VAD + live mic level bar (updates settings meter smoothly without rebuilding DOM)
      const localCanSpeak = state.hasRealMic && !state.deafened && (state.pttEnabled ? state.pttHolding : !state.muted);
      let nextLocalSpeak = false;
      let rawMicLvl = 0;
      if (state.hasRealMic && state.localAnalyser) {
        if (state.audioCtx && state.audioCtx.state === 'suspended') {
          state.audioCtx.resume().catch(() => {});
        }
        rawMicLvl = sampleAnalyserLevel(state.localAnalyser);
      }
      state.localMicLevel = localCanSpeak ? rawMicLvl : 0;
      const meterBar = document.getElementById('wwPartyMicMeterBar');
      if (meterBar) {
        const pct = Math.min(100, Math.round((state.localMicLevel / 65) * 100));
        meterBar.style.width = pct + '%';
      }
      if (localCanSpeak && rawMicLvl > 16) {
        state.localSpeakHoldUntil = now + 260;
        nextLocalSpeak = true;
      } else if (localCanSpeak && now < state.localSpeakHoldUntil) {
        nextLocalSpeak = true;
      }
      if (nextLocalSpeak !== state.localSpeaking) {
        state.localSpeaking = nextLocalSpeak;
        const me = state.members.get(state.myPeerId);
        if (me) me.speaking = nextLocalSpeak;
        changed = true;
      }

      // Remote peers VAD
      state.voicePeers.forEach((vp, pid) => {
        const m = state.members.get(pid);
        if (!m) return;
        let nextSpeak = false;
        if (!state.deafened && !m.muted && vp.analyser) {
          const lvl = sampleAnalyserLevel(vp.analyser);
          if (lvl > 15) {
            vp.speakHoldUntil = now + 260;
            nextSpeak = true;
          } else if (now < vp.speakHoldUntil) {
            nextSpeak = true;
          }
        }
        if (nextSpeak !== vp.speaking) {
          vp.speaking = nextSpeak;
          m.speaking = nextSpeak;
          changed = true;
        }
      });

      if (changed) {
        updateSpeakingVisuals();
      }
    }, 95);
  }

  function updateSpeakingVisuals() {
    // Update avatar speaking rings in-place (zero flicker, doesn't rebuild sliders)
    state.members.forEach((m, pid) => {
      const av = document.querySelector(`[data-ww-voice-avatar="${CSS.escape(pid)}"]`);
      const eq = document.querySelector(`[data-ww-voice-eq="${CSS.escape(pid)}"]`);
      if (av) av.classList.toggle('ww-speaking-ring', Boolean(m.speaking));
      if (eq) eq.classList.toggle('hidden', !m.speaking);
    });

    // Update floating live speaker pill over player corner
    const hud = document.getElementById('wwPartyVoiceHud');
    if (!hud) return;
    const activeSpeakers = Array.from(state.members.values()).filter(m => m.inVoice && m.speaking);
    if (!state.active || !state.inVoice || activeSpeakers.length === 0) {
      hud.classList.add('hidden');
      hud.innerHTML = '';
      return;
    }
    hud.classList.remove('hidden');
    hud.innerHTML = activeSpeakers.slice(0, 4).map(m => `
      <div class="flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-full bg-black/75 border border-brand-400/50 backdrop-blur-md shadow-lg">
        <span class="w-5 h-5 rounded-full bg-brand-500 text-black font-black text-[10px] flex items-center justify-center overflow-hidden flex-shrink-0">
          ${m.avatar ? `<img src="${esc(m.avatar)}" class="w-full h-full object-cover" alt="">` : esc(getInitial(m.name))}
        </span>
        <span class="text-[11px] font-heading font-bold text-white max-w-[90px] truncate">${esc(m.name)}</span>
        <span class="ww-eq-bars flex items-end gap-[2px] h-3"><span></span><span></span><span></span></span>
      </div>
    `).join('');
  }

  // ── Keyboard Shortcuts (M = Mute, V = Push-to-Talk) ─────────────────────
  function isTypingInField(target) {
    if (!target) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }

  function handlePartyKeyDown(e) {
    if (e.key === 'Escape') {
      const m = document.getElementById('wwPartyModal');
      if (m && !m.classList.contains('hidden')) closeModal();
      if (state.volumePopoverPeerId) {
        state.volumePopoverPeerId = null;
        renderVoiceSection();
      }
      return;
    }
    if (!state.active || !state.inVoice || isTypingInField(e.target)) return;

    if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.altKey && !e.metaKey && !state.pttEnabled) {
      e.preventDefault();
      toggleMute();
    } else if ((e.key === 'v' || e.key === 'V') && state.pttEnabled && state.hasRealMic && !e.repeat) {
      clearTimeout(state.pttReleaseTimer);
      if (!state.pttHolding) {
        state.pttHolding = true;
        applyLocalMicEnabled();
        playVoiceTone('unmute');
        renderVoiceSection();
      }
    }
  }

  function handlePartyKeyUp(e) {
    if (!state.active || !state.inVoice || !state.pttEnabled) return;
    if (e.key === 'v' || e.key === 'V') {
      clearTimeout(state.pttReleaseTimer);
      state.pttReleaseTimer = setTimeout(() => {
        if (state.pttHolding) {
          state.pttHolding = false;
          applyLocalMicEnabled();
          renderVoiceSection();
        }
      }, 180);
    }
  }

  // ── Chat & Reactions ────────────────────────────────────────────────────
  function sendChatMessage() {
    const input = document.getElementById('wwPartyChatInput');
    if (!input || !state.active) return;
    const text = input.value.trim().slice(0, 400);
    if (!text) return;
    input.value = '';

    if (state.isHost) {
      const entry = {
        id: 'm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        peerId: state.myPeerId,
        name: state.myName,
        avatar: state.myAvatar,
        isHost: true,
        text,
        ts: Date.now()
      };
      appendChatMessage(entry);
      broadcastToGuests({ type: 'chat_msg', entry });
    } else {
      const entry = {
        id: 'm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        peerId: state.myPeerId,
        name: state.myName,
        avatar: state.myAvatar,
        isHost: false,
        text,
        ts: Date.now()
      };
      appendChatMessage(entry);
      sendToHost({ type: 'chat_msg', text });
    }
  }

  function sendReaction(emoji) {
    if (!state.active || !REACTIONS.includes(emoji)) return;
    spawnFloatingReaction(emoji, state.myName);
    if (state.isHost) {
      broadcastToGuests({ type: 'reaction', emoji, name: state.myName });
    } else {
      sendToHost({ type: 'reaction', emoji });
    }
  }

  function spawnFloatingReaction(emoji, senderName) {
    const layer = document.getElementById('wwPartyReactionLayer');
    if (!layer) return;
    const el = document.createElement('div');
    const rightOffset = 14 + Math.floor(Math.random() * 68);
    el.className = 'ww-party-reaction-pop absolute bottom-10 flex flex-col items-center select-none';
    el.style.right = rightOffset + 'px';
    el.innerHTML = `
      <span class="text-2xl sm:text-3xl leading-none">${esc(emoji)}</span>
      ${senderName ? `<span class="mt-0.5 px-1.5 py-0.5 rounded-full bg-black/75 text-[9px] font-bold text-zinc-200 max-w-[72px] truncate">${esc(senderName)}</span>` : ''}
    `;
    layer.appendChild(el);
    setTimeout(() => { try { el.remove(); } catch (_) {} }, 2200);
  }

  function addSystemMessage(text) {
    appendChatMessage({
      id: 'sys_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      system: true,
      text: String(text),
      ts: Date.now()
    });
  }

  function appendChatMessage(entry) {
    state.messages.push(entry);
    if (state.messages.length > 100) state.messages.shift();
    if (state.panelCollapsed || state.activeTab !== 'chat') {
      if (!entry.system && entry.peerId !== state.myPeerId) state.unreadCount++;
    }
    renderChatMessages();
    renderHeaderButton();
  }

  // ── Room Utilities (Copy, Kick, Toggle Host-Only, Leave) ────────────────
  function getInviteUrl() {
    const b = bridge();
    const cur = b ? b.getState() : {};
    const url = new URL(window.location.href);
    url.searchParams.set('party', state.roomCode);
    if (cur.animeId) url.searchParams.set('id', cur.animeId);
    if (cur.malId) url.searchParams.set('malId', cur.malId);
    if (cur.animeTitle) url.searchParams.set('title', cur.animeTitle);
    if (cur.totalEpisodes) url.searchParams.set('eps', String(cur.totalEpisodes));
    if (cur.episode) url.searchParams.set('ep', String(cur.episode));
    url.searchParams.delete('host');
    return url.toString();
  }

  async function copyText(text, successMsg) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      toast(`<i class="fa-solid fa-check text-brand-400"></i> ${successMsg}`);
    } catch (_) {
      toast('<i class="fa-solid fa-circle-info text-amber-400"></i> Copy failed — code: <b>' + esc(state.roomCode) + '</b>');
    }
  }

  function copyInviteLink() {
    if (!state.active) return;
    copyText(getInviteUrl(), 'Invite link copied! Send it to friends.');
  }

  function copyRoomCode() {
    if (!state.active) return;
    copyText(state.roomCode, `Room code <b>${esc(state.roomCode)}</b> copied!`);
  }

  function kickMember(peerId) {
    if (!state.isHost || peerId === state.myPeerId) return;
    const conn = state.guestConns.get(peerId);
    const m = state.members.get(peerId);
    if (conn) {
      try { conn.send({ type: 'kicked' }); } catch (_) {}
      setTimeout(() => { try { conn.close(); } catch (_) {} }, 120);
    }
    handleGuestDisconnected(peerId);
    if (m) toast(`<i class="fa-solid fa-user-slash text-amber-400"></i> Removed ${esc(m.name)} from the party.`);
  }

  function toggleHostOnlyControls() {
    if (!state.isHost) return;
    state.hostControlsOnly = !state.hostControlsOnly;
    broadcastToGuests({ type: 'roster_update', members: serializeMembers(), hostControlsOnly: state.hostControlsOnly });
    const msg = state.hostControlsOnly ? 'Host-only playback controls enabled.' : 'Everyone can now control playback!';
    addSystemMessage(msg);
    broadcastToGuests({ type: 'system_notice', text: msg });
    renderAllPartyUI();
  }

  function toggleVolumePopover(peerId) {
    state.volumePopoverPeerId = state.volumePopoverPeerId === peerId ? null : peerId;
    renderVoiceSection();
  }

  function toggleSettingsPopover() {
    state.settingsOpen = !state.settingsOpen;
    if (state.settingsOpen) refreshMicDevices();
    renderPartySettings();
  }

  function togglePanelCollapsed() {
    state.panelCollapsed = !state.panelCollapsed;
    if (!state.panelCollapsed) state.unreadCount = 0;
    renderPartyPanel();
    renderHeaderButton();
  }

  function switchPanelTab(tab) {
    state.activeTab = tab === 'members' ? 'members' : 'chat';
    if (state.activeTab === 'chat') state.unreadCount = 0;
    renderPartyPanel();
    renderHeaderButton();
  }

  function saveRejoinSession() {
    try {
      sessionStorage.setItem(SS_REJOIN, JSON.stringify({
        roomCode: state.roomCode,
        isHost: state.isHost,
        isSynced: state.isSynced,
        inVoice: state.inVoice,
        muted: state.muted,
        deafened: state.deafened,
        nickname: state.myName,
        hostControlsOnly: state.hostControlsOnly,
        ts: Date.now()
      }));
    } catch (_) {}
  }

  function notifyLeavingQuietly() {
    try {
      if (state.isHost) {
        broadcastToGuests({ type: 'room_closed' });
      } else {
        sendToHost({ type: 'leave' });
      }
    } catch (_) {}
  }

  function cleanupPeerOnly() {
    clearInterval(state.heartbeatTimer);
    clearInterval(state.pingTimer);
    clearInterval(state.syncUiTimer);
    clearTimeout(state.reconnectTimer);
    clearTimeout(state.pauseDebounceTimer);
    clearTimeout(state.seekDebounceTimer);
    clearTimeout(state.syncRequestFallbackTimer);
    state.heartbeatTimer = null;
    state.pingTimer = null;
    state.syncUiTimer = null;
    state.reconnectTimer = null;
    state.pauseDebounceTimer = null;
    state.seekDebounceTimer = null;
    state.syncRequestFallbackTimer = null;
    state.pendingSeekBroadcast = null;
    state.reconnecting = false;
    state.pendingInitialSync = null;
    state.bufferGraceUntil = 0;
    state.guestLastTime = 0;
    state.guestLastTimeAt = 0;
    state.guestLastPaused = null;
    state.lastRemoteSeekTarget = null;
    state.lastRemoteSeekAt = 0;

    state.guestConns.forEach(c => { try { c.close(); } catch (_) {} });
    state.guestConns.clear();
    if (state.hostConn) {
      try { state.hostConn.close(); } catch (_) {}
      state.hostConn = null;
    }
    if (state.peer) {
      try { state.peer.destroy(); } catch (_) {}
      state.peer = null;
    }
  }

  function leaveRoom(silent = false) {
    if (!state.active && !state.peer) return;
    if (!silent) notifyLeavingQuietly();
    leaveVoiceChat();
    cleanupPeerOnly();
    state.active = false;
    state.connecting = false;
    state.isHost = false;
    state.isSynced = false;
    state.roomCode = '';
    state.localMediaHash = '';
    state.localMediaHashKey = '';
    state.mediaMatchStatus = 'no_media';
    state.forceSyncOverride = false;
    state.mismatchPromptOpen = false;
    state.members.clear();
    state.messages = [];
    state.unreadCount = 0;
    state.settingsOpen = false;
    state.volumePopoverPeerId = null;
    const bLeave = bridge();
    if (bLeave) {
      if (typeof bLeave.setPartyStreamLocked === 'function') bLeave.setPartyStreamLocked(false);
      if (typeof bLeave.applyPlaybackCommand === 'function') bLeave.applyPlaybackCommand('reset_rate', 0);
    }
    updateUrlWithPartyCode('', false);
    notifyNativePartyActive(false);

    const hud = document.getElementById('wwPartyVoiceHud');
    if (hud) { hud.classList.add('hidden'); hud.innerHTML = ''; }

    renderAllPartyUI();
    if (!silent) {
      playVoiceTone('leave');
      toast('<i class="fa-solid fa-door-open text-zinc-300"></i> Left the Watch Party');
    }
  }

  function updateUrlWithPartyCode(code, isHost) {
    try {
      const url = new URL(window.location.href);
      if (code) {
        url.searchParams.set('party', code);
        if (isHost) url.searchParams.delete('host');
      } else {
        url.searchParams.delete('party');
        url.searchParams.delete('host');
      }
      window.history.replaceState({}, '', url.toString());
    } catch (_) {}
  }

  function notifyNativePartyActive(active) {
    try {
      if (window.WonderWatchAndroid && typeof window.WonderWatchAndroid.setPartyActive === 'function') {
        window.WonderWatchAndroid.setPartyActive(Boolean(active));
      }
    } catch (_) {}
  }

  // ── UI Rendering ────────────────────────────────────────────────────────
  function renderAllPartyUI() {
    renderHeaderButton();
    renderPartyPanel();
    updateSpeakingVisuals();
  }

  function renderHeaderButton() {
    const btn = document.getElementById('watchPartyBtn');
    const dropBtn = document.getElementById('dropdownWatchPartyBtn');
    const lbl = document.getElementById('watchPartyBtnLabel');
    const dot = document.getElementById('watchPartyBtnDot');
    const countBadge = document.getElementById('watchPartyBtnCount');
    const allowed = canUseWatchTogether();

    if (dropBtn) {
      dropBtn.classList.toggle('hidden', !allowed);
      dropBtn.classList.toggle('flex', allowed);
    }
    if (!btn) return;
    if (!allowed) {
      btn.classList.add('hidden');
      btn.classList.remove('inline-flex');
      return;
    }
    btn.classList.remove('hidden');

    if (state.active) {
      btn.className = 'bg-brand-500/15 hover:bg-brand-500/25 border border-brand-500/60 text-xs font-semibold px-3 py-2 rounded-xl text-brand-400 transition cursor-pointer shadow-sm shadow-brand-500/15 inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0';
      const voiceLbl = state.deafened ? 'Deafened' : (state.muted ? 'Muted' : 'Mic On');
      if (lbl) lbl.textContent = state.inVoice ? voiceLbl : 'Party Live';
      if (dot) dot.classList.remove('hidden');
      if (countBadge) {
        countBadge.textContent = String(state.members.size);
        countBadge.classList.remove('hidden');
      }
    } else {
      btn.className = 'bg-surface-800 hover:bg-surface-750 border border-zinc-700/80 hover:border-brand-500/50 text-xs font-semibold px-3 py-2 rounded-xl text-zinc-200 hover:text-white transition cursor-pointer shadow-sm inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0';
      if (lbl) lbl.textContent = 'Watch Together';
      if (dot) dot.classList.add('hidden');
      if (countBadge) countBadge.classList.add('hidden');
    }
  }

  function renderPartyPanel() {
    const hostMount = document.getElementById('wwPartySidebarMount');
    if (!hostMount) return;

    if (!state.active) {
      hostMount.classList.add('hidden');
      hostMount.innerHTML = '';
      return;
    }

    hostMount.classList.remove('hidden');

    if (!document.getElementById('wwPartySidebarCard')) {
      hostMount.innerHTML = `
        <div id="wwPartySidebarCard" class="bg-surface-900 border border-brand-500/35 rounded-2xl overflow-hidden shadow-xl shadow-brand-500/5 flex flex-col">
          <!-- Party Header -->
          <div class="px-4 py-3 bg-gradient-to-r from-brand-500/12 via-surface-900 to-surface-900 border-b border-zinc-800/80 flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="w-2 h-2 rounded-full bg-brand-400 animate-pulse flex-shrink-0"></span>
              <span class="font-heading font-black text-xs tracking-wider uppercase text-white">Watch Party</span>
              <button type="button" id="wwPartyCodeChip" onclick="window.WWParty.copyRoomCode()" class="px-2 py-0.5 rounded-lg bg-brand-500/15 hover:bg-brand-500/25 border border-brand-500/40 text-[11px] font-heading font-black tracking-widest text-brand-400 transition" title="Copy room code"></button>
            </div>
            <div class="flex items-center gap-1 flex-shrink-0">
              <button type="button" onclick="window.WWParty.copyInviteLink()" class="w-7 h-7 rounded-lg bg-surface-800 hover:bg-brand-500/20 border border-zinc-700/70 hover:border-brand-500/40 text-zinc-300 hover:text-brand-400 flex items-center justify-center text-[11px] transition" title="Copy Invite Link">
                <i class="fa-solid fa-link"></i>
              </button>
              <button type="button" onclick="window.WWParty.toggleSettingsPopover()" class="w-7 h-7 rounded-lg bg-surface-800 hover:bg-surface-750 border border-zinc-700/70 text-zinc-300 hover:text-white flex items-center justify-center text-[11px] transition" title="Party & Voice Settings">
                <i class="fa-solid fa-sliders"></i>
              </button>
              <button type="button" id="wwPartyCollapseBtn" onclick="window.WWParty.togglePanelCollapsed()" class="w-7 h-7 rounded-lg bg-surface-800 hover:bg-surface-750 border border-zinc-700/70 text-zinc-300 hover:text-white flex items-center justify-center text-[11px] transition" title="Collapse/Expand">
                <i class="fa-solid fa-chevron-up"></i>
              </button>
              <button type="button" onclick="window.WWParty.leaveRoom()" class="w-7 h-7 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-400 flex items-center justify-center text-[11px] transition" title="Leave Party">
                <i class="fa-solid fa-right-from-bracket"></i>
              </button>
            </div>
          </div>

          <!-- Collapsible Body -->
          <div id="wwPartyCardBody" class="flex flex-col">
            <!-- Settings Drawer (hidden by default) -->
            <div id="wwPartySettingsBox" class="hidden px-4 py-3 bg-surface-950/90 border-b border-zinc-800/80 space-y-2.5 text-xs"></div>

            <!-- Playback Sync Strip -->
            <div id="wwPartySyncStrip" class="px-4 py-2.5 bg-surface-950/60 border-b border-zinc-800/70 flex flex-wrap items-center justify-between gap-2"></div>

            <!-- SHA-256 Media Hash Verification / Mismatch Banner -->
            <div id="wwPartyHashBanner" class="hidden px-4 py-2.5 border-b border-zinc-800/80 text-xs"></div>

            <!-- Built-in Voice Chat Dock -->
            <div id="wwPartyVoiceBox" class="px-4 py-3 border-b border-zinc-800/80 space-y-2.5"></div>

            <!-- Chat / Members Tabs -->
            <div class="px-4 pt-2.5 flex items-center justify-between gap-2">
              <div class="inline-flex bg-surface-950 border border-zinc-800/80 p-0.5 rounded-xl">
                <button type="button" id="wwPartyPanelTabChat" onclick="window.WWParty.switchPanelTab('chat')" class="px-2.5 py-1 rounded-lg text-[11px] font-heading font-bold transition"></button>
                <button type="button" id="wwPartyPanelTabMembers" onclick="window.WWParty.switchPanelTab('members')" class="px-2.5 py-1 rounded-lg text-[11px] font-heading font-bold transition"></button>
              </div>
              <div class="flex items-center gap-1">
                ${REACTIONS.map(em => `<button type="button" onclick="window.WWParty.sendReaction('${em}')" class="w-6 h-6 rounded-lg hover:bg-surface-800 text-xs flex items-center justify-center transition hover:scale-110 active:scale-95" title="Send reaction">${em}</button>`).join('')}
              </div>
            </div>

            <!-- Chat View (Plain-text ephemeral chat — zero hyperlinks, zero DB storage) -->
            <div id="wwPartyChatTabView" class="px-4 py-2.5 flex flex-col gap-2">
              <div id="wwPartyChatFeed" class="h-44 overflow-y-auto pr-1 space-y-1.5 text-xs"></div>
              <div class="flex items-center gap-1.5">
                <input id="wwPartyChatInput" type="text" maxlength="400" placeholder="Plain-text message..." class="flex-1 min-w-0 bg-surface-950 border border-zinc-800 focus:border-brand-500 rounded-xl px-3 py-2 text-sm sm:text-xs text-white placeholder-zinc-500 focus:outline-none transition" />
                <button type="button" onclick="window.WWParty.sendChatMessage()" class="w-8 h-8 rounded-xl bg-brand-500 hover:bg-brand-400 text-black flex items-center justify-center text-xs transition flex-shrink-0 shadow shadow-brand-500/20" title="Send">
                  <i class="fa-solid fa-paper-plane"></i>
                </button>
              </div>
              <p class="text-[9px] text-zinc-500 text-center">Plain-text ephemeral chat • cleared when room closes</p>
            </div>

            <!-- Members View -->
            <div id="wwPartyMembersTabView" class="hidden px-4 py-2.5 max-h-56 overflow-y-auto space-y-1.5"></div>
          </div>
        </div>
      `;

      const chatInput = document.getElementById('wwPartyChatInput');
      if (chatInput) {
        chatInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendChatMessage();
          }
        });
      }
      const cardEl = document.getElementById('wwPartySidebarCard');
      if (cardEl) {
        cardEl.addEventListener('click', () => {
          if (state.audioBlockedByAutoplay) unlockBlockedVoiceAudio();
        });
      }
    }

    const codeChip = document.getElementById('wwPartyCodeChip');
    if (codeChip) codeChip.textContent = state.roomCode;

    const body = document.getElementById('wwPartyCardBody');
    const colBtn = document.getElementById('wwPartyCollapseBtn');
    if (body) body.classList.toggle('hidden', state.panelCollapsed);
    if (colBtn) {
      colBtn.innerHTML = state.panelCollapsed
        ? '<i class="fa-solid fa-chevron-down"></i>'
        : '<i class="fa-solid fa-chevron-up"></i>';
    }

    const chatTabBtn = document.getElementById('wwPartyPanelTabChat');
    const memTabBtn = document.getElementById('wwPartyPanelTabMembers');
    const chatView = document.getElementById('wwPartyChatTabView');
    const memView = document.getElementById('wwPartyMembersTabView');

    const isChat = state.activeTab === 'chat';
    if (chatTabBtn) {
      chatTabBtn.className = isChat
        ? 'px-2.5 py-1 rounded-lg text-[11px] font-heading font-bold transition bg-brand-500 text-black'
        : 'px-2.5 py-1 rounded-lg text-[11px] font-heading font-bold transition text-zinc-400 hover:text-white';
      chatTabBtn.innerHTML = `<i class="fa-solid fa-comments mr-1"></i>Chat${state.unreadCount > 0 ? ` <span class="ml-1 px-1 rounded-full bg-red-500 text-white text-[9px]">${state.unreadCount}</span>` : ''}`;
    }
    if (memTabBtn) {
      memTabBtn.className = !isChat
        ? 'px-2.5 py-1 rounded-lg text-[11px] font-heading font-bold transition bg-brand-500 text-black'
        : 'px-2.5 py-1 rounded-lg text-[11px] font-heading font-bold transition text-zinc-400 hover:text-white';
      memTabBtn.innerHTML = `<i class="fa-solid fa-users mr-1"></i>People (${state.members.size})`;
    }
    if (chatView) chatView.classList.toggle('hidden', !isChat);
    if (memView) memView.classList.toggle('hidden', isChat);

    renderPartySettings();
    renderSyncStrip();
    renderHashBanner();
    renderVoiceSection();
    renderChatMessages();
    renderMembersList();
  }

  function renderHashBanner() {
    const banner = document.getElementById('wwPartyHashBanner');
    if (!banner || !state.active) return;

    if (state.isHost) {
      banner.classList.add('hidden');
      banner.innerHTML = '';
      return;
    }

    if (state.mediaMatchStatus === 'matched') {
      banner.classList.add('hidden');
      banner.innerHTML = '';
      return;
    }

    banner.classList.remove('hidden');

    if (state.forceSyncOverride) {
      banner.className = 'px-4 py-2.5 border-b border-amber-500/30 bg-amber-500/10 text-xs space-y-1.5';
      banner.innerHTML = `
        <div class="flex items-center justify-between gap-2">
          <span class="text-[11px] font-bold text-amber-300 flex items-center gap-1.5">
            <i class="fa-solid fa-triangle-exclamation text-[10px]"></i> Force Sync Active (Unverified Source)
          </span>
          <button type="button" onclick="window.WWParty.disableForceSyncOverride()" class="px-2 py-0.5 rounded-lg bg-surface-900 hover:bg-surface-800 border border-amber-500/40 text-[10px] font-bold text-amber-200 transition">Turn Off</button>
        </div>
        <p class="text-[10px] text-amber-200/80 leading-snug">Source hash does not match the host. Timestamps or scenes may drift.</p>
      `;
      return;
    }

    banner.className = `px-4 py-3 border-b ${state.mismatchPromptOpen ? 'border-amber-400/60 bg-amber-500/15' : 'border-amber-500/25 bg-amber-500/8'} text-xs space-y-2`;
    banner.innerHTML = `
      <div class="flex items-start gap-2">
        <i class="fa-solid fa-shield-halved text-amber-400 text-xs mt-0.5 flex-shrink-0"></i>
        <div class="space-y-1 min-w-0">
          <p class="text-[11px] font-semibold text-amber-200 leading-snug">
            Your loaded video source or duration does not match the host's stream. Playback sync is disabled until you load a matching local file or stream.
          </p>
          ${state.mismatchPromptOpen ? `<p class="text-[10px] font-bold text-white leading-snug">Please load the same local file or media source as the host so your episode duration matches.</p>` : ''}
        </div>
      </div>
      <details class="pt-0.5 text-[10px] text-zinc-400">
        <summary class="cursor-pointer select-none text-zinc-500 hover:text-zinc-300 transition">Advanced: Force sync anyway</summary>
        <div class="mt-2 p-2.5 rounded-xl bg-surface-950/90 border border-zinc-800 space-y-2">
          <p class="text-[10px] text-zinc-400 leading-relaxed">
            <strong class="text-amber-300">Warning:</strong> Forcing sync across mismatched sources or durations may cause persistent timestamp drift, out-of-sync scenes (different openings, recaps, or cuts), seeking past the end of your video, or repeated buffering loops.
          </p>
          <button type="button" onclick="window.WWParty.enableForceSyncOverride()" class="w-full py-1.5 px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-heading font-bold text-[10px] transition">
            I Understand — Enable Force Sync Anyway
          </button>
        </div>
      </details>
    `;
  }

  function renderPartySettings() {
    const box = document.getElementById('wwPartySettingsBox');
    if (!box) return;
    box.classList.toggle('hidden', !state.settingsOpen);
    if (!state.settingsOpen) return;

    const micOptions = state.micDevices.length > 0
      ? state.micDevices.map((d, idx) => `<option value="${esc(d.deviceId)}" ${d.deviceId === state.selectedMicId ? 'selected' : ''}>${esc(d.label || ('Microphone ' + (idx + 1)))}</option>`).join('')
      : '<option value="">Default Microphone</option>';

    box.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <span class="text-[11px] font-heading font-bold uppercase tracking-wider text-zinc-400">Party &amp; Voice Settings</span>
        <button type="button" onclick="window.WWParty.toggleSettingsPopover()" class="text-[11px] text-zinc-500 hover:text-white"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <div class="space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <label class="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Microphone Input</label>
          <span id="wwPartyMicStatusLabel" class="text-[10px] font-semibold ${state.hasRealMic && !state.muted && !state.deafened ? 'text-brand-400' : 'text-zinc-500'}">
            ${!state.inVoice ? 'Not in voice' : (!state.hasRealMic ? 'No mic' : (state.deafened ? 'Deafened' : (state.muted ? 'Muted' : 'Live')))}
          </span>
        </div>
        <select onchange="window.WWParty.switchMicDevice(this.value)" class="w-full bg-surface-900 border border-zinc-800 rounded-xl px-2.5 py-1.5 text-[11px] text-zinc-200 focus:outline-none focus:border-brand-500">
          ${micOptions}
        </select>
        ${state.inVoice ? `
        <div class="h-1.5 w-full rounded-full bg-surface-900 border border-zinc-800/80 overflow-hidden" title="Live microphone input level">
          <div id="wwPartyMicMeterBar" class="h-full bg-brand-400 transition-[width] duration-75" style="width:${Math.min(100, Math.round((state.localMicLevel / 65) * 100))}%"></div>
        </div>` : ''}
      </div>
      <div class="space-y-1">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[11px] font-bold text-zinc-200">Voice Isolation</span>
          <span class="text-[10px] text-zinc-500">${state.voiceIsolation === 'strong' ? 'Gate + Filters' : (state.voiceIsolation === 'standard' ? 'Filters Only' : 'Raw Mic')}</span>
        </div>
        <div class="grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-surface-900 border border-zinc-800">
          <button type="button" onclick="window.WWParty.setVoiceIsolationMode('strong')" class="py-1 rounded-lg text-[10px] font-bold transition ${state.voiceIsolation === 'strong' ? 'bg-brand-500 text-black' : 'text-zinc-400 hover:text-white'}">Strong</button>
          <button type="button" onclick="window.WWParty.setVoiceIsolationMode('standard')" class="py-1 rounded-lg text-[10px] font-bold transition ${state.voiceIsolation === 'standard' ? 'bg-brand-500 text-black' : 'text-zinc-400 hover:text-white'}">Standard</button>
          <button type="button" onclick="window.WWParty.setVoiceIsolationMode('off')" class="py-1 rounded-lg text-[10px] font-bold transition ${state.voiceIsolation === 'off' ? 'bg-brand-500 text-black' : 'text-zinc-400 hover:text-white'}">Off</button>
        </div>
      </div>
      <div class="flex items-center justify-between gap-2">
        <div>
          <div class="text-[11px] font-bold text-zinc-200">Push-to-Talk (Hold V)</div>
          <div class="text-[10px] text-zinc-500">Mute mic unless holding V key</div>
        </div>
        <button type="button" onclick="window.WWParty.togglePttMode()" class="px-2.5 py-1 rounded-lg text-[10px] font-bold border transition ${state.pttEnabled ? 'bg-brand-500/20 border-brand-500/50 text-brand-400' : 'bg-surface-800 border-zinc-700 text-zinc-400'}">
          ${state.pttEnabled ? 'ON' : 'OFF'}
        </button>
      </div>
      ${state.isHost ? `
      <div class="flex items-center justify-between gap-2">
        <div>
          <div class="text-[11px] font-bold text-zinc-200">Host-Only Controls</div>
          <div class="text-[10px] text-zinc-500">Guests press Sync to let you control their player</div>
        </div>
        <button type="button" onclick="window.WWParty.toggleHostOnlyControls()" class="px-2.5 py-1 rounded-lg text-[10px] font-bold border transition ${state.hostControlsOnly ? 'bg-brand-500/20 border-brand-500/50 text-brand-400' : 'bg-surface-800 border-zinc-700 text-zinc-400'}">
          ${state.hostControlsOnly ? 'ON' : 'OFF'}
        </button>
      </div>` : `
      <div class="flex items-center justify-between gap-2">
        <div>
          <div class="text-[11px] font-bold text-zinc-200">Sync Mode</div>
          <div class="text-[10px] text-zinc-500">${state.isSynced ? 'Host controls your playback' : 'Independent playback (host will not affect you)'}</div>
        </div>
        <button type="button" onclick="window.WWParty.toggleSyncMode()" class="px-2.5 py-1 rounded-lg text-[10px] font-bold border transition ${state.isSynced ? 'bg-brand-500/20 border-brand-500/50 text-brand-400' : 'bg-surface-800 border-zinc-700 text-zinc-300'}">
          ${state.isSynced ? 'Synced' : 'Unsynced'}
        </button>
      </div>
      <div class="pt-1 border-t border-zinc-800/80 text-[10px] text-zinc-500 leading-relaxed">
        Each participant plays from their own local video file or custom media source. Only anime, episode, and timestamps are shared.
      </div>`}
    `;
  }

  function renderSyncStrip() {
    const strip = document.getElementById('wwPartySyncStrip');
    if (!strip || !state.active) return;

    const b = bridge();
    const cur = b ? b.getState() : {};
    const estSec = state.isHost
      ? Math.max(0, Math.floor(Number(cur.timeSec) || state.roomState.timeSec || 0))
      : getEstimatedHostTime();
    const isPaused = state.roomState.paused;
    const ep = state.roomState.episode || 1;
    const pingText = !state.isHost && state.estimatedRttMs > 0 ? ` • ${Math.round(state.estimatedRttMs)}ms` : '';

    let rightControls = '';
    if (state.reconnecting) {
      rightControls = `<span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-[10px] font-heading font-bold text-amber-300 flex-shrink-0"><i class="fa-solid fa-circle-notch fa-spin text-[9px]"></i> Reconnecting</span>`;
    } else if (state.isHost) {
      const hashBadge = state.roomState.mediaHash
        ? '<span class="px-1.5 py-0.5 rounded bg-brand-500/12 text-brand-400 text-[9px] font-mono" title="SHA-256 media hash active">SHA-256</span>'
        : '';
      rightControls = `<div class="flex items-center gap-1.5 flex-shrink-0">${hashBadge}<span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-brand-500/12 border border-brand-500/30 text-[10px] font-heading font-bold text-brand-400"><span class="w-1.5 h-1.5 rounded-full bg-brand-400 animate-pulse"></span> Host • Live</span></div>`;
    } else if (state.isSynced) {
      const syncTag = state.forceSyncOverride && state.mediaMatchStatus !== 'matched'
        ? '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-[10px] font-heading font-bold text-amber-300"><i class="fa-solid fa-triangle-exclamation text-[8px]"></i> Force Synced</span>'
        : '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-500/12 border border-brand-500/30 text-[10px] font-heading font-bold text-brand-400"><span class="w-1.5 h-1.5 rounded-full bg-brand-400 animate-pulse"></span> Synced</span>';
      rightControls = `
        <div class="flex items-center gap-1.5 flex-shrink-0">
          ${syncTag}
          <button type="button" onclick="window.WWParty.toggleSyncMode()" class="px-2 py-0.5 rounded-lg bg-surface-800 hover:bg-red-500/20 border border-zinc-700/80 hover:border-red-500/40 text-[10px] font-heading font-bold text-zinc-300 hover:text-red-300 transition cursor-pointer" title="Switch to Unsynced so Host does not affect your player">Unsync</button>
        </div>
      `;
    } else {
      const isVerified = state.mediaMatchStatus === 'matched';
      rightControls = `
        <div class="flex items-center gap-1.5 flex-shrink-0">
          <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full ${isVerified ? 'bg-brand-500/10 border-brand-500/30 text-brand-400' : 'bg-zinc-800/90 border-zinc-700/70 text-zinc-400'} border text-[10px] font-heading font-bold">${isVerified ? 'Verified' : 'Unsynced'}</span>
          <button type="button" onclick="window.WWParty.toggleSyncMode()" class="px-2.5 py-0.5 rounded-lg ${isVerified ? 'bg-brand-500 hover:bg-brand-400 text-black shadow shadow-brand-500/20' : 'bg-surface-800 hover:bg-surface-750 border border-zinc-700 text-zinc-300'} text-[10px] font-heading font-black transition cursor-pointer flex items-center gap-1" title="${isVerified ? 'Sync to Host and let Host control your playback' : 'Load a matching video source to enable verified sync'}"><i class="fa-solid fa-arrows-rotate text-[9px]"></i> Sync</button>
        </div>
      `;
    }

    strip.innerHTML = `
      <div class="flex items-center gap-1.5 text-[11px] text-zinc-300 font-semibold min-w-0">
        <i class="fa-solid fa-${isPaused ? 'pause text-amber-400' : 'play text-brand-400'} text-[10px]"></i>
        <span class="truncate">${state.isHost ? '' : 'Host: '}Ep ${ep} • ${formatTime(estSec)}${pingText}</span>
      </div>
      ${rightControls}
    `;
  }

  function renderVoiceSection() {
    const box = document.getElementById('wwPartyVoiceBox');
    if (!box || !state.active) return;

    const voiceMembers = Array.from(state.members.values()).filter(m => m.inVoice);

    if (!state.inVoice) {
      box.innerHTML = `
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <div class="w-8 h-8 rounded-xl bg-brand-500/12 border border-brand-500/30 text-brand-400 flex items-center justify-center text-xs flex-shrink-0">
              <i class="fa-solid fa-headset"></i>
            </div>
            <div class="min-w-0">
              <div class="text-xs font-heading font-bold text-white">Voice Chat</div>
              <div class="text-[10px] text-zinc-400 truncate">${voiceMembers.length > 0 ? `${voiceMembers.length} in voice` : 'No one in voice yet'}</div>
            </div>
          </div>
          <button type="button" onclick="window.WWParty.joinVoiceChat()" class="px-3 py-1.5 rounded-xl bg-brand-500 hover:bg-brand-400 text-black font-heading font-bold text-[11px] transition shadow shadow-brand-500/20 flex items-center gap-1.5 flex-shrink-0">
            <i class="fa-solid fa-microphone text-[10px]"></i> Join Voice
          </button>
        </div>
      `;
      return;
    }

    const autoplayBanner = state.audioBlockedByAutoplay ? `
      <button type="button" onclick="window.WWParty.unlockBlockedVoiceAudio()" class="w-full py-1.5 px-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px] font-bold flex items-center justify-center gap-1.5 hover:bg-amber-500/25 transition">
        <i class="fa-solid fa-volume-high"></i> Tap here to unmute incoming voice audio
      </button>
    ` : '';

    const peersHtml = voiceMembers.map(m => {
      const isMe = m.peerId === state.myPeerId;
      const vp = !isMe ? state.voicePeers.get(m.peerId) : null;
      const vol = vp ? vp.volume : 100;
      const statusBadge = m.deafened
        ? '<span class="w-4 h-4 rounded-full bg-red-500 text-white flex items-center justify-center text-[8px] absolute -bottom-0.5 -right-0.5 border border-surface-900"><i class="fa-solid fa-volume-xmark"></i></span>'
        : m.muted
          ? '<span class="w-4 h-4 rounded-full bg-red-500 text-white flex items-center justify-center text-[8px] absolute -bottom-0.5 -right-0.5 border border-surface-900"><i class="fa-solid fa-microphone-slash"></i></span>'
          : (!isMe && (!vp || !vp.connected))
            ? '<span class="w-4 h-4 rounded-full bg-amber-500 text-black flex items-center justify-center text-[8px] absolute -bottom-0.5 -right-0.5 border border-surface-900" title="Connecting voice audio..."><i class="fa-solid fa-circle-notch fa-spin"></i></span>'
            : '';

      const showVol = !isMe && state.volumePopoverPeerId === m.peerId;

      return `
        <div class="relative flex flex-col items-center gap-1 w-14 flex-shrink-0">
          <button type="button" ${!isMe ? `onclick="window.WWParty.toggleVolumePopover('${esc(m.peerId)}')"` : ''} class="relative w-10 h-10 rounded-full bg-surface-800 border border-zinc-700 flex items-center justify-center font-heading font-black text-xs text-white transition ${m.speaking ? 'ww-speaking-ring' : ''} ${!isMe ? 'hover:border-brand-400 cursor-pointer' : 'cursor-default'}" data-ww-voice-avatar="${esc(m.peerId)}" title="${esc(m.name)}${!isMe ? ' (Click for volume)' : ' (You)'}">
            ${m.avatar
              ? `<img src="${esc(m.avatar)}" class="w-full h-full rounded-full object-cover" alt="">`
              : `<span>${esc(getInitial(m.name))}</span>`}
            ${m.isHost ? '<i class="fa-solid fa-crown text-[8px] text-amber-400 absolute -top-1.5 left-1/2 -translate-x-1/2 drop-shadow"></i>' : ''}
            ${statusBadge}
          </button>
          <div class="flex items-center gap-0.5 max-w-full">
            <span class="text-[10px] font-semibold ${isMe ? 'text-brand-400' : 'text-zinc-300'} truncate max-w-[46px]">${esc(isMe ? 'You' : m.name)}</span>
            <span data-ww-voice-eq="${esc(m.peerId)}" class="${m.speaking ? '' : 'hidden'} ww-eq-bars flex items-end gap-[1.5px] h-2.5 flex-shrink-0"><span></span><span></span><span></span></span>
          </div>
          ${showVol ? `
            <div class="absolute top-12 left-1/2 -translate-x-1/2 z-40 w-36 bg-surface-950 border border-zinc-700 rounded-xl p-2.5 shadow-2xl space-y-1.5">
              <div class="flex items-center justify-between text-[10px] font-bold text-zinc-300">
                <span class="truncate">${esc(m.name)}</span>
                <span id="wwVolVal_${esc(m.peerId)}" class="text-brand-400">${vol}%</span>
              </div>
              <input type="range" min="0" max="100" value="${vol}" oninput="window.WWParty.setPeerVolume('${esc(m.peerId)}', this.value)" class="w-full accent-[#3BFF53] h-1.5 cursor-pointer" />
            </div>
          ` : ''}
        </div>
      `;
    }).join('');

    const micActive = state.hasRealMic && !state.deafened && (state.pttEnabled ? state.pttHolding : !state.muted);
    const micBtnClass = micActive
      ? 'bg-brand-500/15 hover:bg-brand-500/25 border-brand-500/50 text-brand-400'
      : 'bg-red-500/15 hover:bg-red-500/25 border-red-500/40 text-red-400';

    const micLabel = state.deafened
      ? 'Muted'
      : (state.pttEnabled && state.hasRealMic)
        ? (state.pttHolding ? 'Talking (V)' : 'Hold V')
        : (micActive ? 'Mic On' : 'Muted');

    box.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <span class="text-[10px] font-heading font-extrabold uppercase tracking-wider text-brand-400 flex items-center gap-1.5">
          <span class="w-1.5 h-1.5 rounded-full bg-brand-400 animate-pulse"></span>
          Voice Connected (${voiceMembers.length})
        </span>
        <span class="text-[10px] text-zinc-500">${state.pttEnabled ? 'PTT: Hold V' : 'M to mute'}</span>
      </div>
      ${autoplayBanner}
      <div class="flex items-start gap-2 overflow-x-auto no-scrollbar py-1">
        ${peersHtml}
      </div>
      <div class="flex items-center gap-1.5">
        <button type="button" onclick="window.WWParty.toggleMute()" class="flex-1 py-1.5 px-2.5 rounded-xl border text-[11px] font-heading font-bold transition flex items-center justify-center gap-1.5 ${micBtnClass}">
          <i class="fa-solid fa-${micActive ? 'microphone' : 'microphone-slash'} text-[11px]"></i>
          <span>${micLabel}</span>
        </button>
        <button type="button" onclick="window.WWParty.toggleDeafen()" class="px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition ${state.deafened ? 'bg-red-500/15 border-red-500/40 text-red-400' : 'bg-surface-800 hover:bg-surface-750 border-zinc-700/70 text-zinc-300 hover:text-white'}" title="${state.deafened ? 'Undeafen' : 'Deafen'}">
          <i class="fa-solid fa-${state.deafened ? 'volume-xmark' : 'headphones'}"></i>
        </button>
        <button type="button" onclick="window.WWParty.leaveVoiceChat()" class="px-2.5 py-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-400 text-[11px] font-bold transition" title="Disconnect Voice">
          <i class="fa-solid fa-phone-slash"></i>
        </button>
      </div>
    `;
  }

  function renderChatMessages() {
    const feed = document.getElementById('wwPartyChatFeed');
    if (!feed) return;
    feed.textContent = '';

    if (state.messages.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'h-full flex flex-col items-center justify-center text-center text-zinc-500 text-[11px] px-4';
      const ico = document.createElement('i');
      ico.className = 'fa-regular fa-comments text-lg mb-1 opacity-60';
      const lbl = document.createElement('span');
      lbl.textContent = 'No messages yet. Say hi to your party!';
      empty.appendChild(ico);
      empty.appendChild(lbl);
      feed.appendChild(empty);
      return;
    }

    // Strict plain-text rendering via DOM textContent — zero clickable hyperlinks, zero HTML/embeds, zero previews
    const frag = document.createDocumentFragment();
    state.messages.forEach(m => {
      if (m.system) {
        const row = document.createElement('div');
        row.className = 'text-center text-[10px] text-zinc-500 py-0.5 px-2';
        const pill = document.createElement('span');
        pill.className = 'bg-surface-950/90 border border-zinc-800/70 rounded-full px-2.5 py-0.5 inline-block';
        pill.textContent = String(m.text || '');
        row.appendChild(pill);
        frag.appendChild(row);
        return;
      }
      const isMe = m.peerId === state.myPeerId;
      const timeStr = new Date(m.ts || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      const wrap = document.createElement('div');
      wrap.className = `flex flex-col ${isMe ? 'items-end' : 'items-start'}`;

      const meta = document.createElement('div');
      meta.className = 'flex items-center gap-1 text-[10px] text-zinc-500 px-1 mb-0.5';
      if (m.isHost) {
        const crown = document.createElement('i');
        crown.className = 'fa-solid fa-crown text-[8px] text-amber-400';
        meta.appendChild(crown);
      }
      const nameSpan = document.createElement('span');
      nameSpan.className = `font-bold ${isMe ? 'text-brand-400' : 'text-zinc-300'}`;
      nameSpan.textContent = isMe ? 'You' : String(m.name || 'Guest');
      const timeSpan = document.createElement('span');
      timeSpan.textContent = timeStr;
      meta.appendChild(nameSpan);
      meta.appendChild(timeSpan);

      const bubble = document.createElement('div');
      bubble.className = `max-w-[88%] px-3 py-1.5 rounded-2xl text-xs leading-snug break-words whitespace-pre-wrap ${
        isMe
          ? 'bg-brand-500/18 border border-brand-500/35 text-zinc-100 rounded-tr-sm'
          : 'bg-surface-800 border border-zinc-700/60 text-zinc-200 rounded-tl-sm'
      }`;
      bubble.textContent = String(m.text || '');

      wrap.appendChild(meta);
      wrap.appendChild(bubble);
      frag.appendChild(wrap);
    });
    feed.appendChild(frag);
    feed.scrollTop = feed.scrollHeight;
  }

  function renderMembersList() {
    const list = document.getElementById('wwPartyMembersTabView');
    if (!list) return;

    const members = Array.from(state.members.values());
    list.innerHTML = members.map(m => {
      const isMe = m.peerId === state.myPeerId;
      return `
        <div class="flex items-center justify-between gap-2 p-2 rounded-xl bg-surface-950/80 border border-zinc-800/80">
          <div class="flex items-center gap-2 min-w-0">
            <div class="w-7 h-7 rounded-full bg-surface-800 border border-zinc-700 flex items-center justify-center font-heading font-black text-[11px] text-white overflow-hidden flex-shrink-0">
              ${m.avatar ? `<img src="${esc(m.avatar)}" class="w-full h-full object-cover" alt="">` : esc(getInitial(m.name))}
            </div>
            <div class="min-w-0">
              <div class="text-xs font-bold text-white truncate flex items-center gap-1.5">
                <span>${esc(m.name)}</span>
                ${isMe ? '<span class="text-[9px] text-brand-400 font-normal">(You)</span>' : ''}
                ${m.isHost ? '<span class="px-1.5 py-0.2 rounded bg-amber-400/15 border border-amber-400/35 text-amber-300 text-[9px] font-heading font-bold uppercase">Host</span>' : ''}
              </div>
              <div class="text-[10px] text-zinc-400 flex items-center gap-1.5">
                ${m.inVoice
                  ? `<span class="${m.deafened || m.muted ? 'text-red-400' : 'text-brand-400'}"><i class="fa-solid fa-${m.deafened ? 'volume-xmark' : (m.muted ? 'microphone-slash' : 'microphone')} mr-1"></i>${m.deafened ? 'Deafened' : (m.muted ? 'Muted' : 'Mic On')}</span>`
                  : '<span>Watching</span>'}
                ${!m.isHost ? `<span class="px-1.5 py-0.2 rounded ${m.synced ? 'bg-brand-500/12 text-brand-400' : 'bg-zinc-800 text-zinc-400'} text-[9px] font-bold">${m.synced ? 'Synced' : 'Unsynced'}</span>` : ''}
              </div>
            </div>
          </div>
          ${state.isHost && !isMe ? `
            <button type="button" onclick="window.WWParty.kickMember('${esc(m.peerId)}')" class="w-7 h-7 rounded-lg bg-red-500/10 hover:bg-red-500/25 border border-red-500/30 text-red-400 flex items-center justify-center text-[10px] transition flex-shrink-0" title="Remove from party">
              <i class="fa-solid fa-user-xmark"></i>
            </button>
          ` : ''}
        </div>
      `;
    }).join('');
  }

  // ── Auto-Join / Rejoin on Page Load ─────────────────────────────────────
  function initOnWatchPage() {
    injectPartyStylesAndMarkup();
    renderHeaderButton();

    const params = new URLSearchParams(window.location.search);
    const urlParty = normalizeRoomCode(params.get('party') || '');
    const urlHost = params.get('host') === '1';

    // Check sessionStorage seamless season-switch rejoin
    let rejoin = null;
    try {
      const raw = sessionStorage.getItem(SS_REJOIN);
      if (raw) {
        sessionStorage.removeItem(SS_REJOIN);
        const parsed = JSON.parse(raw);
        if (parsed && parsed.roomCode && (Date.now() - (parsed.ts || 0)) < 30000) {
          rejoin = parsed;
        }
      }
    } catch (_) {}

    if (!isNativeClient()) {
      if (urlParty) {
        toast('<i class="fa-solid fa-desktop text-amber-400"></i> Watch Together is available in the WonderWatch Desktop &amp; Android apps.');
      }
      return;
    }

    const executeAutoJoin = (job) => {
      if (!job || !canUseWatchTogether()) return;
      if (job.kind === 'host') {
        startHostRoom(job.opts);
      } else {
        setTimeout(() => joinRoom(job.opts), job.delayMs || 0);
      }
    };

    let autoJob = null;
    if (rejoin && (!urlParty || urlParty === rejoin.roomCode)) {
      if (rejoin.isHost || urlHost) {
        autoJob = {
          kind: 'host',
          opts: {
            roomCode: rejoin.roomCode,
            nickname: rejoin.nickname,
            hostControlsOnly: rejoin.hostControlsOnly !== false,
            joinVoice: Boolean(rejoin.inVoice)
          }
        };
      } else {
        autoJob = {
          kind: 'join',
          delayMs: 1200,
          opts: {
            roomCode: rejoin.roomCode,
            nickname: rejoin.nickname,
            joinVoice: Boolean(rejoin.inVoice),
            silentOnError: true,
            autoSync: typeof rejoin.isSynced === 'boolean' ? rejoin.isSynced : null
          }
        };
      }
    } else if (urlParty) {
      if (urlHost) {
        autoJob = { kind: 'host', opts: { roomCode: urlParty, nickname: getDefaultNickname(), joinVoice: false } };
      } else {
        autoJob = { kind: 'join', delayMs: 0, opts: { roomCode: urlParty, nickname: getDefaultNickname(), joinVoice: false, silentOnError: true } };
      }
    }

    if (autoJob) {
      if (isLoggedIn()) {
        executeAutoJoin(autoJob);
      } else {
        // Wait for Firebase Auth to resolve on page load; onAuthChanged() will execute it if logged in
        state.pendingUrlJoin = autoJob;
      }
    }
  }

  function onAuthChanged() {
    renderHeaderButton();

    // If user logged out while in an active Watch Party, leave immediately
    if (!isLoggedIn()) {
      if (state.active) {
        toast('<i class="fa-solid fa-user-lock text-amber-400"></i> Left Watch Party (logged out).');
        leaveRoom(true);
      }
      if (state.pendingUrlJoin) {
        state.pendingUrlJoin = null;
        toast('<i class="fa-solid fa-user-lock text-amber-400"></i> Log in to join this Watch Party.');
      }
      return;
    }

    // Complete any queued invite/rejoin link now that Firebase Auth resolved as logged in!
    if (state.pendingUrlJoin && !state.active && isNativeClient()) {
      const job = state.pendingUrlJoin;
      state.pendingUrlJoin = null;
      if (job.kind === 'host') startHostRoom(job.opts);
      else setTimeout(() => joinRoom(job.opts), job.delayMs || 0);
      return;
    }

    if (!state.active) return;
    const b = bridge();
    const u = b ? b.getUserInfo() : {};
    if (u && u.name && state.myName.startsWith('Watcher-')) {
      state.myName = u.name.slice(0, 24);
    }
    if (u && u.photoURL) {
      state.myAvatar = u.photoURL;
    }
    const me = state.members.get(state.myPeerId);
    if (me) {
      me.name = state.myName;
      me.avatar = state.myAvatar;
    }
    if (state.isHost) {
      broadcastToGuests({ type: 'roster_update', members: serializeMembers(), hostControlsOnly: state.hostControlsOnly });
    }
    renderAllPartyUI();
  }

  // Expose Public API
  window.WWParty = {
    init: initOnWatchPage,
    isActive: () => state.active,
    isHost: () => state.isHost,
    isSynced: () => state.isHost || state.isSynced,
    openModal,
    closeModal,
    switchModalTab,
    createRoomFromModal,
    joinRoomFromModal,
    startHostRoom,
    joinRoom,
    leaveRoom,
    copyInviteLink,
    copyRoomCode,
    kickMember,
    toggleHostOnlyControls,
    toggleSyncMode,
    setSyncedMode,
    toggleSettingsPopover,
    togglePanelCollapsed,
    switchPanelTab,
    joinVoiceChat,
    leaveVoiceChat,
    toggleMute,
    toggleDeafen,
    togglePttMode,
    setVoiceIsolationMode,
    switchMicDevice,
    toggleVolumePopover,
    setPeerVolume,
    unlockBlockedVoiceAudio,
    sendChatMessage,
    sendReaction,
    onLocalPlaybackEvent,
    onLocalEpisodeChange,
    onLocalAnimeNavigate,
    onLocalMediaMetadataChanged,
    computeMediaHash,
    enableForceSyncOverride,
    disableForceSyncOverride,
    getMediaMatchInfo: () => ({
      localMediaHash: state.localMediaHash,
      hostMediaHash: state.roomState.mediaHash || '',
      mediaMatchStatus: state.mediaMatchStatus,
      forceSyncOverride: state.forceSyncOverride,
      syncPermitted: isGuestSyncPermitted()
    }),
    onPlayerFrameLoaded,
    onAuthChanged,
    normalizeRoomCode
  };
})();
