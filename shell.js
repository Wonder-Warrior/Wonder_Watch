// WonderWatch — Collapsible Left Sidebar App Shell Controller
(function () {
  var LS_KEY = 'ww_sidebar_collapsed';

  // Apply persisted desktop rail state synchronously before first paint to prevent layout shift
  try {
    if (localStorage.getItem(LS_KEY) === '1') {
      document.documentElement.setAttribute('data-sidebar', 'collapsed');
    } else {
      document.documentElement.setAttribute('data-sidebar', 'expanded');
    }
  } catch (_) {}

  function toggleAppSidebar() {
    if (typeof window.playSoundCue === 'function') window.playSoundCue('click');
    var collapsed = document.documentElement.getAttribute('data-sidebar') === 'collapsed';
    var next = collapsed ? 'expanded' : 'collapsed';
    document.documentElement.setAttribute('data-sidebar', next);
    try { localStorage.setItem(LS_KEY, next === 'collapsed' ? '1' : '0'); } catch (_) {}
  }

  function openMobileSidebar() {
    var sb = document.getElementById('appSidebar');
    var scrim = document.getElementById('appSidebarScrim');
    var icon = document.getElementById('mobileMenuIcon');
    if (sb) sb.classList.add('is-open');
    if (scrim) scrim.classList.add('is-open');
    if (icon) icon.classList.add('is-open');
  }

  function closeMobileSidebar() {
    var sb = document.getElementById('appSidebar');
    var scrim = document.getElementById('appSidebarScrim');
    var icon = document.getElementById('mobileMenuIcon');
    if (sb) sb.classList.remove('is-open');
    if (scrim) scrim.classList.remove('is-open');
    if (icon) icon.classList.remove('is-open');
  }

  function toggleMobileSidebar(e) {
    if (e && e.stopPropagation) e.stopPropagation();
    if (typeof window.playSoundCue === 'function') window.playSoundCue('click');
    var sb = document.getElementById('appSidebar');
    if (!sb) return;
    if (sb.classList.contains('is-open')) closeMobileSidebar();
    else openMobileSidebar();
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeMobileSidebar();
  });

  // Hide native app download links automatically when running inside Desktop/Android/PWA client
  document.addEventListener('DOMContentLoaded', function () {
    var isClient = Boolean(
      window.__WONDERWATCH_DESKTOP__ ||
      window.__WONDERWATCH_APP__ ||
      /WonderWatchDesktop|WonderWatchApp/i.test(navigator.userAgent || '') ||
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true
    );
    if (isClient) {
      ['navAppsLink', 'mobileNavAppsLink', 'sbAppsLink'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.style.display = 'none';
      });
    }
  });

  window.toggleAppSidebar = toggleAppSidebar;
  window.openMobileSidebar = openMobileSidebar;
  window.closeMobileSidebar = closeMobileSidebar;
  window.toggleMobileSidebar = toggleMobileSidebar;
})();
