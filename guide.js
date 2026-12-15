/* ==========================================================================
   WonderWatch — Interactive "How It Works" User Guide Modal (guide.js)
   Helps new users understand Local Vault, Custom Sources (HTML5/HLS vs Iframe),
   Auto OP/ED Detection, Official YouTube Themes, and Watch Together Sync.
   ========================================================================== */
(function () {
  'use strict';

  const MODAL_ID = 'wwHowItWorksModal';
  let activeTab = 'watch';

  function ensureModalMounted() {
    if (document.getElementById(MODAL_ID)) return;

    const wrap = document.createElement('div');
    wrap.id = MODAL_ID;
    wrap.className = 'fixed inset-0 bg-black/82 backdrop-blur-md z-[95] hidden items-center justify-center p-3 sm:p-4';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-label', 'How WonderWatch Works');
    wrap.addEventListener('pointerdown', (e) => { wrap._bdDown = (e.target === wrap); });
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap && wrap._bdDown) closeGuide();
      wrap._bdDown = false;
    });

    wrap.innerHTML = `
      <div class="relative w-full max-w-2xl bg-surface-900 border border-zinc-700/80 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-2xl space-y-4 ring-1 ring-white/5 max-h-[90dvh] overflow-y-auto">
        <button type="button" id="wwGuideCloseBtn" class="absolute top-3.5 right-3.5 sm:top-4 sm:right-4 w-8 h-8 rounded-xl bg-surface-800 hover:bg-surface-750 border border-zinc-700/60 text-zinc-400 hover:text-white flex items-center justify-center text-xs transition" aria-label="Close guide">
          <i class="fa-solid fa-xmark"></i>
        </button>

        <!-- Header -->
        <div class="flex items-center gap-3 pr-9">
          <div class="w-10 h-10 rounded-2xl bg-brand-500/15 border border-brand-500/35 text-brand-400 flex items-center justify-center text-base flex-shrink-0">
            <i class="fa-solid fa-compass"></i>
          </div>
          <div>
            <h3 class="text-base sm:text-lg font-heading font-black text-white leading-tight">How WonderWatch Works</h3>
            <p class="text-[11px] sm:text-xs text-zinc-400">Personal anime library, media player, and synchronized watch rooms</p>
          </div>
        </div>

        <!-- Tabs -->
        <div class="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-surface-950 border border-zinc-800/90">
          <button type="button" data-ww-guide-tab="watch" class="py-2 px-2 rounded-xl text-[11px] sm:text-xs font-heading font-bold transition flex items-center justify-center gap-1.5">
            <i class="fa-solid fa-play text-[10px]"></i><span>How to Watch</span>
          </button>
          <button type="button" data-ww-guide-tab="sources" class="py-2 px-2 rounded-xl text-[11px] sm:text-xs font-heading font-bold transition flex items-center justify-center gap-1.5">
            <i class="fa-solid fa-sliders text-[10px]"></i><span>Sources &amp; Iframe</span>
          </button>
          <button type="button" data-ww-guide-tab="features" class="py-2 px-2 rounded-xl text-[11px] sm:text-xs font-heading font-bold transition flex items-center justify-center gap-1.5">
            <i class="fa-solid fa-wand-magic-sparkles text-[10px]"></i><span>Smart Features</span>
          </button>
        </div>

        <!-- TAB 1: How to Watch -->
        <div data-ww-guide-panel="watch" class="space-y-3 text-xs">
          <div class="rounded-2xl bg-surface-950/90 border border-zinc-800/80 p-3.5 text-zinc-300 leading-relaxed">
            <strong class="text-white">WonderWatch does not host videos.</strong> It tracks your anime catalog using official public databases (AniList &amp; MyAnimeList) and plays the videos <em>you</em> bring — keeping your files and server links 100% private inside your browser.
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div class="rounded-2xl bg-surface-950 border border-zinc-800/90 p-3.5 space-y-2">
              <div class="w-8 h-8 rounded-xl bg-brand-500/15 border border-brand-500/30 text-brand-400 flex items-center justify-center text-sm">
                <i class="fa-solid fa-folder-open"></i>
              </div>
              <h4 class="font-heading font-black text-white text-xs">1. Local Episode Vault</h4>
              <p class="text-[11px] text-zinc-400 leading-relaxed">
                Click <strong class="text-zinc-200">Local File</strong> (or drag &amp; drop an <code class="text-brand-300">.mp4</code>, <code class="text-brand-300">.webm</code>, or <code class="text-brand-300">.mkv</code> onto the player). It saves to that episode in your browser vault automatically so you never have to re-pick it.
              </p>
            </div>

            <div class="rounded-2xl bg-surface-950 border border-zinc-800/90 p-3.5 space-y-2">
              <div class="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center text-sm">
                <i class="fa-solid fa-server"></i>
              </div>
              <h4 class="font-heading font-black text-white text-xs">2. Personal Media Server</h4>
              <p class="text-[11px] text-zinc-400 leading-relaxed">
                Have anime on <strong class="text-zinc-200">Jellyfin, Plex, a NAS, or a local folder</strong>? Add one URL template in <strong class="text-zinc-200">Sources</strong> once, and every episode loads automatically as you switch episodes.
              </p>
            </div>

            <div class="rounded-2xl bg-surface-950 border border-zinc-800/90 p-3.5 space-y-2">
              <div class="w-8 h-8 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 flex items-center justify-center text-sm">
                <i class="fa-brands fa-youtube"></i>
              </div>
              <h4 class="font-heading font-black text-white text-xs">3. Official YouTube</h4>
              <p class="text-[11px] text-zinc-400 leading-relaxed">
                Watch official <strong class="text-zinc-200">Trailers</strong>, <strong class="text-zinc-200">Opening (OP)</strong>, and <strong class="text-zinc-200">Ending (ED)</strong> themes from YouTube directly via the source menu or theme cards below the player.
              </p>
            </div>
          </div>
        </div>

        <!-- TAB 2: Sources & Iframe -->
        <div data-ww-guide-panel="sources" class="hidden space-y-3 text-xs">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div class="rounded-2xl bg-surface-950 border border-brand-500/30 p-3.5 space-y-2">
              <div class="flex items-center gap-2">
                <span class="px-2 py-0.5 rounded-md bg-brand-500/15 text-brand-400 text-[10px] font-heading font-black uppercase">HTML5 / HLS</span>
                <span class="text-[11px] font-bold text-white">Direct Video Files</span>
              </div>
              <p class="text-[11px] text-zinc-400 leading-relaxed">
                Select this mode when your source URL points directly to a media file (<code class="text-brand-300">.mp4</code>, <code class="text-brand-300">.webm</code>, <code class="text-brand-300">.mkv</code>, or <code class="text-brand-300">.m3u8</code>). Enables WonderWatch's Cinema Player with <strong class="text-zinc-200">Opening &amp; Ending Skip</strong>, <code class="text-zinc-200">.vtt/.srt</code> subtitles, playback speed, and Anime4K.
              </p>
            </div>

            <div class="rounded-2xl bg-surface-950 border border-sky-500/30 p-3.5 space-y-2">
              <div class="flex items-center gap-2">
                <span class="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-400 text-[10px] font-heading font-black uppercase">Iframe</span>
                <span class="text-[11px] font-bold text-white">Web Player Pages</span>
              </div>
              <p class="text-[11px] text-zinc-400 leading-relaxed">
                Select this mode when your source is a <strong class="text-zinc-200">web page with its own built-in player</strong>, such as a Jellyfin/Plex web interface, personal cloud <code class="text-sky-300">/preview</code>, PeerTube/Vimeo <code class="text-sky-300">/embed</code>, or official YouTube embed. Leave on <strong class="text-zinc-200">Auto Detect</strong> when unsure.
              </p>
            </div>
          </div>

          <div class="rounded-2xl bg-surface-950 border border-zinc-800/90 p-3.5 space-y-2">
            <h4 class="font-heading font-bold text-white text-xs flex items-center gap-1.5">
              <i class="fa-solid fa-brackets-curly text-brand-400 text-[11px]"></i> How URL Placeholders Work
            </h4>
            <p class="text-[11px] text-zinc-400 leading-relaxed">
              Write placeholders like <code class="text-brand-300">{mal_id}</code>, <code class="text-brand-300">{anilist_id}</code>, <code class="text-brand-300">{title_slug}</code>, or <code class="text-brand-300">{episode}</code> into your template once — WonderWatch swaps them automatically for each episode:
            </p>
            <div class="rounded-xl bg-black/50 border border-zinc-800 px-3 py-2 font-mono text-[10px] sm:text-[11px] space-y-1 overflow-x-auto">
              <div class="text-zinc-400">Template: <span class="text-zinc-200">https://my-media-server.local/anime/<span class="text-brand-400">{mal_id}</span>/ep-<span class="text-brand-400">{episode}</span>.m3u8</span></div>
              <div class="text-zinc-400">Episode 5: <span class="text-brand-300">https://my-media-server.local/anime/16498/ep-5.m3u8</span></div>
            </div>
            <p class="text-[10px] text-zinc-500">
              Tip: Use <strong class="text-zinc-300">Export JSON / Import JSON</strong> in Sources or Settings to move your personal source list between devices.
            </p>
          </div>
        </div>

        <!-- TAB 3: Smart Features -->
        <div data-ww-guide-panel="features" class="hidden space-y-2.5 text-xs">
          <div class="rounded-2xl bg-surface-950 border border-zinc-800/90 p-3.5 flex items-start gap-3">
            <div class="w-8 h-8 rounded-xl bg-brand-500/15 border border-brand-500/30 text-brand-400 flex items-center justify-center text-xs flex-shrink-0 mt-0.5">
              <i class="fa-solid fa-forward-fast"></i>
            </div>
            <div class="space-y-1">
              <h4 class="font-heading font-bold text-white">Automatic Opening (OP) &amp; Ending (ED) Detection</h4>
              <p class="text-[11px] text-zinc-400 leading-relaxed">
                WonderWatch retrieves community Opening &amp; Ending timestamps via AniSkip (with embedded video chapter fallback). Markers appear on the timeline alongside a <strong class="text-zinc-200">Skip Opening / Skip Ending</strong> button (shortcut <kbd class="px-1.5 py-0.5 rounded bg-surface-800 border border-zinc-700 text-zinc-200 font-mono text-[10px]">S</kbd>, or enable <strong class="text-zinc-200">Auto-Skip Opening &amp; Ending</strong> in Settings).
              </p>
            </div>
          </div>

          <div class="rounded-2xl bg-surface-950 border border-zinc-800/90 p-3.5 flex items-start gap-3">
            <div class="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center text-xs flex-shrink-0 mt-0.5">
              <i class="fa-solid fa-users"></i>
            </div>
            <div class="space-y-1">
              <h4 class="font-heading font-bold text-white">Zero-URL Watch Together &amp; Voice Chat</h4>
              <p class="text-[11px] text-zinc-400 leading-relaxed">
                Each person plays their own local file or custom source. WonderWatch never shares your stream URLs — it verifies everyone's episode length matches using a one-way <strong class="text-zinc-200">SHA-256 hash</strong> and syncs timestamps, play/pause, WebRTC voice chat, and ephemeral plain-text chat.
              </p>
            </div>
          </div>

          <div class="rounded-2xl bg-surface-950 border border-zinc-800/90 p-3.5 flex items-start gap-3">
            <div class="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center text-xs flex-shrink-0 mt-0.5">
              <i class="fa-solid fa-bookmark"></i>
            </div>
            <div class="space-y-1">
              <h4 class="font-heading font-bold text-white">Watchlist, Resume Timestamps &amp; Keyboard Shortcuts</h4>
              <p class="text-[11px] text-zinc-400 leading-relaxed">
                Sign in to sync your Continue Watching, Watch Later, and Favourites across devices. On desktop Cinema Player: <kbd class="px-1 py-0.5 rounded bg-surface-800 border border-zinc-700 text-zinc-200 font-mono text-[10px]">Space</kbd> Play/Pause, <kbd class="px-1 py-0.5 rounded bg-surface-800 border border-zinc-700 text-zinc-200 font-mono text-[10px]">←/→</kbd> ±10s, <kbd class="px-1 py-0.5 rounded bg-surface-800 border border-zinc-700 text-zinc-200 font-mono text-[10px]">S</kbd> Skip OP/ED, <kbd class="px-1 py-0.5 rounded bg-surface-800 border border-zinc-700 text-zinc-200 font-mono text-[10px]">F</kbd> Fullscreen, <kbd class="px-1 py-0.5 rounded bg-surface-800 border border-zinc-700 text-zinc-200 font-mono text-[10px]">M</kbd> Mute.
              </p>
            </div>
          </div>
        </div>

        <div class="flex items-center justify-end pt-1">
          <button type="button" id="wwGuideDoneBtn" class="px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-400 text-black font-heading font-bold text-xs transition shadow-lg shadow-brand-500/20">
            Close
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(wrap);

    wrap.querySelector('#wwGuideCloseBtn')?.addEventListener('click', closeGuide);
    wrap.querySelector('#wwGuideDoneBtn')?.addEventListener('click', closeGuide);
    wrap.querySelectorAll('[data-ww-guide-tab]').forEach(btn => {
      btn.addEventListener('click', () => switchGuideTab(btn.getAttribute('data-ww-guide-tab')));
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const el = document.getElementById(MODAL_ID);
        if (el && !el.classList.contains('hidden')) closeGuide();
      }
    });
  }

  function switchGuideTab(tab) {
    activeTab = ['watch', 'sources', 'features'].includes(tab) ? tab : 'watch';
    const modal = document.getElementById(MODAL_ID);
    if (!modal) return;
    modal.querySelectorAll('[data-ww-guide-tab]').forEach(btn => {
      const isAct = btn.getAttribute('data-ww-guide-tab') === activeTab;
      btn.className = isAct
        ? 'py-2 px-2 rounded-xl text-[11px] sm:text-xs font-heading font-bold transition flex items-center justify-center gap-1.5 bg-brand-500 text-black shadow'
        : 'py-2 px-2 rounded-xl text-[11px] sm:text-xs font-heading font-bold transition flex items-center justify-center gap-1.5 text-zinc-400 hover:text-white';
    });
    modal.querySelectorAll('[data-ww-guide-panel]').forEach(panel => {
      panel.classList.toggle('hidden', panel.getAttribute('data-ww-guide-panel') !== activeTab);
    });
  }

  function openGuide(tab = 'watch') {
    ensureModalMounted();
    switchGuideTab(tab);
    const modal = document.getElementById(MODAL_ID);
    if (!modal) return;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }

  function closeGuide() {
    const modal = document.getElementById(MODAL_ID);
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }

  window.WWGuide = { open: openGuide, close: closeGuide, switchTab: switchGuideTab };
  window.openHowItWorksModal = openGuide;
  window.closeHowItWorksModal = closeGuide;
})();
