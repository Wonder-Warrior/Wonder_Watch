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
    wrap.className = 'fixed inset-0 pm-scrim z-[95] hidden items-center justify-center p-3 sm:p-4';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-label', 'How WonderWatch Works');
    wrap.addEventListener('pointerdown', (e) => { wrap._bdDown = (e.target === wrap); });
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap && wrap._bdDown) closeGuide();
      wrap._bdDown = false;
    });

    wrap.innerHTML = `
      <div class="ww-modal-card pm-modal relative w-full max-w-2xl p-5 sm:p-6 space-y-5 max-h-[90dvh] overflow-y-auto">
        <!-- Header -->
        <div class="flex items-start justify-between gap-4 pb-4 border-b border-hairline">
          <div class="space-y-1">
            <span class="pm-mono-label text-accent">Documentation / Guide</span>
            <h3 class="pm-display text-lg sm:text-xl text-ink-primary">How WonderWatch Works</h3>
            <p class="text-xs sm:text-sm text-ink-secondary">Personal anime library, local media player, and hash-verified watch rooms.</p>
          </div>
          <button type="button" id="wwGuideCloseBtn" class="pm-btn pm-btn-secondary pm-btn-icon flex-shrink-0" aria-label="Close guide">
            <i class="fa-solid fa-xmark text-xs"></i>
          </button>
        </div>

        <!-- Tabs -->
        <div class="pm-tabs grid grid-cols-3 w-full">
          <button type="button" data-ww-guide-tab="watch" class="pm-tab">
            <i class="fa-solid fa-play text-[10px]"></i><span>Playback</span>
          </button>
          <button type="button" data-ww-guide-tab="sources" class="pm-tab">
            <i class="fa-solid fa-sliders text-[10px]"></i><span>Sources &amp; Iframe</span>
          </button>
          <button type="button" data-ww-guide-tab="features" class="pm-tab">
            <i class="fa-solid fa-bolt text-[10px]"></i><span>Capabilities</span>
          </button>
        </div>

        <!-- TAB 1: How to Watch -->
        <div data-ww-guide-panel="watch" class="space-y-4 text-sm">
          <div class="rounded-control bg-canvas border border-hairline px-4 py-3 text-xs sm:text-sm text-ink-secondary leading-body">
            <strong class="text-ink-primary font-medium">WonderWatch does not host videos.</strong> It tracks your anime catalog via public metadata APIs (AniList &amp; MyAnimeList) and plays the files or personal servers <em>you</em> supply—stored 100% locally in your browser.
          </div>

          <div class="border border-hairline rounded-card divide-y divide-hairline bg-canvas">
            <div class="p-4 flex items-start gap-4">
              <span class="pm-mono-label text-accent pt-0.5 flex-shrink-0">01</span>
              <div class="space-y-1 min-w-0">
                <h4 class="text-sm font-medium text-ink-primary">Local Episode Library</h4>
                <p class="text-xs text-ink-secondary leading-body">
                  Select <strong class="text-ink-primary font-medium">Local File</strong> (or drop an <code class="font-mono text-accent">.mp4</code>, <code class="font-mono text-accent">.webm</code>, or <code class="font-mono text-accent">.mkv</code> onto the player). The file handle persists in your local library per episode so you never have to re-select it.
                </p>
              </div>
            </div>

            <div class="p-4 flex items-start gap-4">
              <span class="pm-mono-label text-accent pt-0.5 flex-shrink-0">02</span>
              <div class="space-y-1 min-w-0">
                <h4 class="text-sm font-medium text-ink-primary">Personal Media Server</h4>
                <p class="text-xs text-ink-secondary leading-body">
                  Store anime on <strong class="text-ink-primary font-medium">Jellyfin, Plex, a NAS, or a local HTTP server</strong>? Configure one URL template in <strong class="text-ink-primary font-medium">Sources</strong> and every episode resolves automatically when switching episodes.
                </p>
              </div>
            </div>

            <div class="p-4 flex items-start gap-4">
              <span class="pm-mono-label text-accent pt-0.5 flex-shrink-0">03</span>
              <div class="space-y-1 min-w-0">
                <h4 class="text-sm font-medium text-ink-primary">Official YouTube Media</h4>
                <p class="text-xs text-ink-secondary leading-body">
                  Play official <strong class="text-ink-primary font-medium">Trailers</strong>, <strong class="text-ink-primary font-medium">Opening</strong>, and <strong class="text-ink-primary font-medium">Ending</strong> themes from YouTube directly from the source selector or theme cards below the player.
                </p>
              </div>
            </div>
          </div>
        </div>

        <!-- TAB 2: Sources & Iframe -->
        <div data-ww-guide-panel="sources" class="hidden space-y-4 text-sm">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="rounded-card bg-canvas border border-hairline p-4 space-y-2">
              <div class="flex items-center justify-between gap-2">
                <span class="pm-tag pm-tag-accent">HTML5 / HLS</span>
                <span class="pm-mono-label text-ink-muted">Direct Media</span>
              </div>
              <p class="text-xs text-ink-secondary leading-body">
                Use when your URL resolves directly to a video or playlist (<code class="font-mono text-ink-primary">.mp4</code>, <code class="font-mono text-ink-primary">.webm</code>, <code class="font-mono text-ink-primary">.mkv</code>, <code class="font-mono text-ink-primary">.m3u8</code>). Enables the Cinema Player with OP/ED Skip, <code class="font-mono text-ink-primary">.vtt/.srt</code> subtitles, speed control, and real-time Upscaler.
              </p>
            </div>

            <div class="rounded-card bg-canvas border border-hairline p-4 space-y-2">
              <div class="flex items-center justify-between gap-2">
                <span class="pm-tag">Iframe</span>
                <span class="pm-mono-label text-ink-muted">Web Embed</span>
              </div>
              <p class="text-xs text-ink-secondary leading-body">
                Use when your source is a <strong class="text-ink-primary font-medium">web page with a built-in player</strong> (Jellyfin/Plex web UI, personal cloud <code class="font-mono text-ink-primary">/preview</code>, PeerTube/Vimeo <code class="font-mono text-ink-primary">/embed</code>, or YouTube embed). Leave on <strong class="text-ink-primary font-medium">Auto Detect</strong> if unsure.
              </p>
            </div>
          </div>

          <div class="rounded-card bg-canvas border border-hairline p-4 space-y-2.5">
            <div class="flex items-center justify-between">
              <h4 class="text-xs font-medium text-ink-primary uppercase font-mono tracking-micro">URL Placeholders</h4>
              <span class="pm-mono-label text-ink-muted">Local Storage Only</span>
            </div>
            <p class="text-xs text-ink-secondary leading-body">
              Insert tokens like <code class="font-mono text-accent">{mal_id}</code>, <code class="font-mono text-accent">{anilist_id}</code>, <code class="font-mono text-accent">{title_slug}</code>, or <code class="font-mono text-accent">{episode}</code> once—WonderWatch substitutes them automatically per episode:
            </p>
            <div class="rounded-control bg-surface-1 border border-hairline px-3 py-2.5 font-mono text-[11px] space-y-1 overflow-x-auto">
              <div class="text-ink-muted">TEMPLATE  <span class="text-ink-primary">https://my-server.local/anime/<span class="text-accent">{mal_id}</span>/ep-<span class="text-accent">{episode}</span>.m3u8</span></div>
              <div class="text-ink-muted">RESOLVED  <span class="text-accent">https://my-server.local/anime/16498/ep-5.m3u8</span></div>
            </div>
            <p class="text-[11px] text-ink-muted">
              Use <strong class="text-ink-secondary font-medium">Export JSON / Import JSON</strong> in Sources or Settings to transfer templates between devices.
            </p>
          </div>
        </div>

        <!-- TAB 3: Smart Features -->
        <div data-ww-guide-panel="features" class="hidden">
          <div class="border border-hairline rounded-card divide-y divide-hairline bg-canvas">
            <div class="p-4 space-y-1">
              <div class="flex items-center justify-between gap-2">
                <h4 class="text-sm font-medium text-ink-primary">Automatic Opening &amp; Ending Detection</h4>
                <span class="pm-tag">AniSkip</span>
              </div>
              <p class="text-xs text-ink-secondary leading-body">
                Retrieves community Opening &amp; Ending intervals via AniSkip (with chapter fallback). Markers appear on the scrub bar alongside a skip button (hotkey <kbd class="px-1.5 py-0.5 rounded-tag bg-surface-2 border border-hairline-hover text-ink-primary font-mono text-[10px]">S</kbd>, or toggle Auto-Skip in Settings).
              </p>
            </div>

            <div class="p-4 space-y-1">
              <div class="flex items-center justify-between gap-2">
                <h4 class="text-sm font-medium text-ink-primary">Hash-Verified Watch Together &amp; Voice</h4>
                <span class="pm-tag pm-tag-accent">SHA-256</span>
              </div>
              <p class="text-xs text-ink-secondary leading-body">
                Each participant plays their own local or personal media independently. Stream URLs are never transmitted—duration parity is verified via a one-way SHA-256 hash while syncing playback timestamps, WebRTC voice chat, and ephemeral plain-text chat.
              </p>
            </div>

            <div class="p-4 space-y-2">
              <div class="flex items-center justify-between gap-2">
                <h4 class="text-sm font-medium text-ink-primary">Playback Shortcuts &amp; Sync</h4>
                <span class="pm-tag">Keyboard</span>
              </div>
              <p class="text-xs text-ink-secondary leading-body">
                Sign in to sync Continue Watching, Watch Later, and Favourites across devices. Desktop player shortcuts:
              </p>
              <div class="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-ink-secondary font-mono">
                <span><kbd class="px-1.5 py-0.5 rounded-tag bg-surface-2 border border-hairline-hover text-ink-primary">Space</kbd> Play</span>
                <span><kbd class="px-1.5 py-0.5 rounded-tag bg-surface-2 border border-hairline-hover text-ink-primary">←/→</kbd> ±10s</span>
                <span><kbd class="px-1.5 py-0.5 rounded-tag bg-surface-2 border border-hairline-hover text-ink-primary">S</kbd> Skip OP/ED</span>
                <span><kbd class="px-1.5 py-0.5 rounded-tag bg-surface-2 border border-hairline-hover text-ink-primary">F</kbd> Fullscreen</span>
                <span><kbd class="px-1.5 py-0.5 rounded-tag bg-surface-2 border border-hairline-hover text-ink-primary">M</kbd> Mute</span>
              </div>
            </div>
          </div>
        </div>

        <div class="flex items-center justify-end pt-3 border-t border-hairline">
          <button type="button" id="wwGuideDoneBtn" class="pm-btn pm-btn-primary">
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
      btn.className = isAct ? 'pm-tab is-active' : 'pm-tab';
      btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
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
