(function() {
  var THEMES = {
    wonder:    { name: 'Wonder Neon',   b300: '#9effab', b400: '#6aff7f', b500: '#3BFF53', b600: '#22cc37', rgb: '59, 255, 83',   bg: '#050608', s900: '#0b0c10', s850: '#111218', s800: '#171821' },
    sakura:    { name: 'Sakura Night',  b300: '#ffc2d7', b400: '#ff8fb6', b500: '#FF6B9D', b600: '#e0487c', rgb: '255, 107, 157', bg: '#09060b', s900: '#110c14', s850: '#17111c', s800: '#1f1726' },
    cyberpunk: { name: 'Cyber Cyan',    b300: '#9ef4ff', b400: '#5cecff', b500: '#00E5FF', b600: '#00b8d4', rgb: '0, 229, 255',   bg: '#040810', s900: '#09101d', s850: '#0f1828', s800: '#152136' },
    crimson:   { name: 'Crimson Demon', b300: '#ff9eae', b400: '#ff6b84', b500: '#FF3B5C', b600: '#d92344', rgb: '255, 59, 92',   bg: '#0a0507', s900: '#130a0e', s850: '#1a0f14', s800: '#24151c' },
    amber:     { name: 'Solar Gold',    b300: '#ffe09e', b400: '#ffcc66', b500: '#FFB830', b600: '#e09612', rgb: '255, 184, 48',  bg: '#090805', s900: '#12100a', s850: '#1a170f', s800: '#231f14' },
    amethyst:  { name: 'Void Amethyst', b300: '#d8b4fe', b400: '#c084fc', b500: '#A855F7', b600: '#9333ea', rgb: '168, 85, 247',  bg: '#07050c', s900: '#100c18', s850: '#161121', s800: '#1e172c' }
  };

  window.WW_THEMES = THEMES;

  window.applyWonderWatchTheme = function(themeId) {
    var id = (themeId && THEMES[themeId]) ? themeId : 'wonder';
    var t = THEMES[id];
    var el = document.getElementById('ww-theme-style');
    if (id === 'wonder') {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement('style');
      el.id = 'ww-theme-style';
      document.head.appendChild(el);
    }
    el.textContent =
      'html, body, .bg-surface-950 { background-color: ' + t.bg + ' !important; }' +
      '.bg-surface-900, .bg-surface-900\\/90, .bg-surface-900\\/95 { background-color: ' + t.s900 + ' !important; }' +
      '.bg-surface-850 { background-color: ' + t.s850 + ' !important; }' +
      '.bg-surface-800 { background-color: ' + t.s800 + ' !important; }' +
      '.ww-sticky-header { background: ' + t.bg + 'f2 !important; box-shadow: 0 -240px 0 0 ' + t.bg + ' !important; }' +
      '.text-brand-300 { color: ' + t.b300 + ' !important; }' +
      '.text-brand-400, .hover\\:text-brand-400:hover, .hover\\:text-brand-300:hover { color: ' + t.b400 + ' !important; }' +
      '.text-brand-500 { color: ' + t.b500 + ' !important; }' +
      '.bg-brand-500 { background-color: ' + t.b500 + ' !important; }' +
      '.bg-brand-400, .hover\\:bg-brand-400:hover { background-color: ' + t.b400 + ' !important; }' +
      '.bg-brand-500\\/10 { background-color: rgba(' + t.rgb + ', 0.10) !important; }' +
      '.bg-brand-500\\/12 { background-color: rgba(' + t.rgb + ', 0.12) !important; }' +
      '.bg-brand-500\\/15 { background-color: rgba(' + t.rgb + ', 0.15) !important; }' +
      '.bg-brand-500\\/20, .hover\\:bg-brand-500\\/25:hover { background-color: rgba(' + t.rgb + ', 0.22) !important; }' +
      '.border-brand-500, .focus\\:border-brand-500:focus, .hover\\:border-brand-500:hover { border-color: ' + t.b500 + ' !important; }' +
      '.border-brand-500\\/20 { border-color: rgba(' + t.rgb + ', 0.20) !important; }' +
      '.border-brand-500\\/30, .border-brand-500\\/35 { border-color: rgba(' + t.rgb + ', 0.35) !important; }' +
      '.border-brand-500\\/45, .border-brand-500\\/50, .hover\\:border-brand-500\\/50:hover { border-color: rgba(' + t.rgb + ', 0.50) !important; }' +
      '.border-brand-500\\/55, .border-brand-500\\/60 { border-color: rgba(' + t.rgb + ', 0.60) !important; }' +
      '.from-brand-500 { --tw-gradient-from: ' + t.b500 + ' !important; }' +
      '.from-brand-600 { --tw-gradient-from: ' + t.b600 + ' !important; }' +
      '.via-brand-500 { --tw-gradient-via: ' + t.b500 + ' !important; }' +
      '.to-brand-300 { --tw-gradient-to: ' + t.b300 + ' !important; }' +
      '.shadow-brand-500\\/20, .shadow-brand-500\\/25, .shadow-brand-500\\/15 { --tw-shadow-color: rgba(' + t.rgb + ', 0.25) !important; }' +
      '.ww-toast { border-color: rgba(' + t.rgb + ', 0.35) !important; }' +
      '.ww-switch[aria-checked="true"] { background: rgba(' + t.rgb + ', 0.22) !important; border-color: rgba(' + t.rgb + ', 0.65) !important; }' +
      '.ww-switch[aria-checked="true"]::after { background: ' + t.b500 + ' !important; }' +
      '::-webkit-scrollbar-thumb:hover { background: ' + t.b500 + ' !important; }';
  };

  try {
    var saved = JSON.parse(localStorage.getItem('ww_settings_v1') || '{}');
    if (saved && saved.theme) window.applyWonderWatchTheme(saved.theme);
  } catch (_) {}
})();
