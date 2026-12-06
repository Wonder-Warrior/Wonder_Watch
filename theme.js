(function() {
  var THEMES = {
    wonder:    { name: 'Wonder Neon',   b300: '#9effab', b400: '#6aff7f', b500: '#3BFF53', b600: '#22cc37', rgb: '59, 255, 83',   bg: '#050608', s900: '#0b0c10', s850: '#111218', s800: '#171821' },
    christmas: { name: 'Christmas',     b300: '#ffd1dc', b400: '#ff6b81', b500: '#FF3B5C', b600: '#d62847', rgb: '255, 59, 92',   bg: '#050d09', s900: '#0a1711', s850: '#0f2118', s800: '#152c21', limited: true, interactive: true },
    sakura:    { name: 'Sakura Night',  b300: '#ffc2d7', b400: '#ff8fb6', b500: '#FF6B9D', b600: '#e0487c', rgb: '255, 107, 157', bg: '#09060b', s900: '#110c14', s850: '#17111c', s800: '#1f1726' },
    cyberpunk: { name: 'Cyber Cyan',    b300: '#9ef4ff', b400: '#5cecff', b500: '#00E5FF', b600: '#00b8d4', rgb: '0, 229, 255',   bg: '#040810', s900: '#09101d', s850: '#0f1828', s800: '#152136' },
    crimson:   { name: 'Crimson Demon', b300: '#ff9eae', b400: '#ff6b84', b500: '#FF3B5C', b600: '#d92344', rgb: '255, 59, 92',   bg: '#0a0507', s900: '#130a0e', s850: '#1a0f14', s800: '#24151c' },
    amber:     { name: 'Solar Gold',    b300: '#ffe09e', b400: '#ffcc66', b500: '#FFB830', b600: '#e09612', rgb: '255, 184, 48',  bg: '#090805', s900: '#12100a', s850: '#1a170f', s800: '#231f14' },
    amethyst:  { name: 'Void Amethyst', b300: '#d8b4fe', b400: '#c084fc', b500: '#A855F7', b600: '#9333ea', rgb: '168, 85, 247',  bg: '#07050c', s900: '#100c18', s850: '#161121', s800: '#1e172c' }
  };

  window.WW_THEMES = THEMES;

  // =========================================================================
  //  INTERACTIVE CHRISTMAS THEME ENGINE (LIMITED EDITION)
  // =========================================================================
  var xmasState = null;

  function playFestiveChime(freq, dur) {
    try {
      var s = JSON.parse(localStorage.getItem('ww_settings_v1') || '{}');
      if (s && s.soundCues === false) return;
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!xmasState._actx) xmasState._actx = new Ctx();
      var ctx = xmasState._actx;
      if (ctx.state === 'suspended') ctx.resume().catch(function() {});
      var now = ctx.currentTime;
      var osc = ctx.createOscillator();
      var osc2 = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc2.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc2.frequency.setValueAtTime(freq * 2, now);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + (dur || 0.35));
      osc.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc2.start(now);
      osc.stop(now + (dur || 0.35));
      osc2.stop(now + (dur || 0.35));
    } catch (_) {}
  }

  function playJingleBellsPhrase() {
    var notes = [659.25, 659.25, 659.25, 659.25, 783.99, 523.25, 587.33, 659.25];
    var delays = [0, 120, 240, 420, 540, 660, 780, 900];
    notes.forEach(function(n, idx) {
      setTimeout(function() { if (xmasState) playFestiveChime(n, 0.25); }, delays[idx]);
    });
  }

  function destroyChristmasFX() {
    if (!xmasState) return;
    if (xmasState.raf) cancelAnimationFrame(xmasState.raf);
    if (xmasState.santaTimer) clearInterval(xmasState.santaTimer);
    if (xmasState.blizzardTimer) clearTimeout(xmasState.blizzardTimer);
    if (xmasState.onResize) window.removeEventListener('resize', xmasState.onResize);
    if (xmasState.onMove) window.removeEventListener('pointermove', xmasState.onMove);
    if (xmasState.onClick) window.removeEventListener('pointerdown', xmasState.onClick);
    ['ww-xmas-canvas', 'ww-xmas-lights', 'ww-xmas-santa', 'ww-xmas-gift', 'ww-xmas-css'].forEach(function(id) {
      var el = document.getElementById(id);
      if (el) el.remove();
    });
    xmasState = null;
  }

  function mountChristmasFX() {
    if (xmasState) return;
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', mountChristmasFX, { once: true });
      return;
    }

    var state = {
      raf: 0,
      santaTimer: 0,
      blizzardTimer: 0,
      blizzard: false,
      mouseX: -9999,
      mouseY: -9999,
      flakes: [],
      sparks: [],
      _actx: null
    };
    xmasState = state;

    // 1. Extra festive CSS for bulbs, santa, and gift widget
    var css = document.createElement('style');
    css.id = 'ww-xmas-css';
    css.textContent =
      '#ww-xmas-canvas{position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:9990;}' +
      '#ww-xmas-lights{position:fixed;top:0;left:0;right:0;height:28px;pointer-events:none;z-index:9991;display:flex;justify-content:space-around;align-items:flex-start;overflow:hidden;padding:0 8px;}' +
      '.ww-bulb-wrap{position:relative;display:flex;flex-direction:column;align-items:center;pointer-events:auto;cursor:pointer;padding:0 4px 6px;}' +
      '.ww-bulb-cap{width:6px;height:5px;background:#27272a;border-radius:2px 2px 0 0;}' +
      '.ww-bulb{width:10px;height:14px;border-radius:50% 50% 50% 50% / 40% 40% 60% 60%;transition:transform 0.18s ease,filter 0.18s ease;animation:wwBulbGlow 2.4s ease-in-out infinite alternate;}' +
      '.ww-bulb-wrap:hover .ww-bulb{transform:scale(1.45);filter:brightness(1.5);}' +
      '@keyframes wwBulbGlow{0%{opacity:0.65;filter:brightness(0.95);}100%{opacity:1;filter:brightness(1.35);}}' +
      '#ww-xmas-santa{position:fixed;top:58px;left:-180px;z-index:9992;cursor:pointer;user-select:none;font-size:22px;filter:drop-shadow(0 0 12px rgba(255,215,90,0.75));transition:transform 0.2s ease;display:flex;align-items:center;gap:4px;white-space:nowrap;}' +
      '#ww-xmas-santa:hover{transform:scale(1.18);}' +
      '#ww-xmas-gift{position:fixed;right:18px;bottom:18px;z-index:9992;width:46px;height:46px;border-radius:16px;background:linear-gradient(135deg,#FF3B5C,#c81e3d);border:1px solid rgba(255,215,100,0.55);color:#fff;display:flex;align-items:center;justify-content:center;font-size:18px;cursor:pointer;box-shadow:0 10px 30px rgba(255,59,92,0.45),0 0 16px rgba(255,215,100,0.25);transition:transform 0.2s cubic-bezier(0.22,1,0.36,1),box-shadow 0.2s ease;}' +
      '#ww-xmas-gift:hover{transform:translateY(-3px) scale(1.08) rotate(-6deg);box-shadow:0 14px 36px rgba(255,59,92,0.65);}' +
      '#ww-xmas-gift:active{transform:scale(0.92);}';
    document.head.appendChild(css);

    // 2. Interactive Physics Snowfall + Sparkle Burst Canvas
    var canvas = document.createElement('canvas');
    canvas.id = 'ww-xmas-canvas';
    document.body.appendChild(canvas);
    var ctx = canvas.getContext('2d');

    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    resize();
    state.onResize = resize;
    window.addEventListener('resize', resize, { passive: true });

    var isMobile = window.innerWidth < 768;
    var flakeCount = isMobile ? 42 : 85;
    for (var i = 0; i < flakeCount; i++) {
      state.flakes.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        r: 1.2 + Math.random() * 3.1,
        vy: 0.45 + Math.random() * 1.15,
        vx: (Math.random() - 0.5) * 0.45,
        wobble: Math.random() * Math.PI * 2,
        wobbleSpeed: 0.01 + Math.random() * 0.025,
        alpha: 0.35 + Math.random() * 0.55,
        crystal: Math.random() < 0.22
      });
    }

    function spawnBurst(x, y, count, colors) {
      var palette = colors || ['#FFD764', '#FF3B5C', '#3BFF85', '#FFFFFF', '#7CE8FF'];
      for (var k = 0; k < count; k++) {
        var ang = Math.random() * Math.PI * 2;
        var spd = 1.4 + Math.random() * 4.4;
        state.sparks.push({
          x: x,
          y: y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 1.2,
          r: 1.6 + Math.random() * 2.8,
          color: palette[k % palette.length],
          life: 1,
          decay: 0.016 + Math.random() * 0.018
        });
      }
    }

    state.onMove = function(e) {
      state.mouseX = e.clientX;
      state.mouseY = e.clientY;
    };
    state.onClick = function(e) {
      spawnBurst(e.clientX, e.clientY, 12);
    };
    window.addEventListener('pointermove', state.onMove, { passive: true });
    window.addEventListener('pointerdown', state.onClick, { passive: true });

    // 3. Interactive String of Twinkling Christmas Lights (hover/click to chime!)
    var lights = document.createElement('div');
    lights.id = 'ww-xmas-lights';
    var bulbColors = [
      { c: '#FF3B5C', glow: 'rgba(255,59,92,0.85)', note: 523.25 },
      { c: '#FFD764', glow: 'rgba(255,215,100,0.85)', note: 587.33 },
      { c: '#2EE676', glow: 'rgba(46,230,118,0.85)', note: 659.25 },
      { c: '#5CE1FF', glow: 'rgba(92,225,255,0.85)', note: 783.99 },
      { c: '#FF7AD9', glow: 'rgba(255,122,217,0.85)', note: 880.00 }
    ];
    var bulbCount = isMobile ? 12 : 24;
    for (var b = 0; b < bulbCount; b++) {
      (function(idx) {
        var info = bulbColors[idx % bulbColors.length];
        var wrap = document.createElement('div');
        wrap.className = 'ww-bulb-wrap';
        wrap.title = 'Click or hover to chime!';
        var cap = document.createElement('div');
        cap.className = 'ww-bulb-cap';
        var bulb = document.createElement('div');
        bulb.className = 'ww-bulb';
        bulb.style.background = info.c;
        bulb.style.boxShadow = '0 0 12px ' + info.glow + ', 0 0 4px #fff';
        bulb.style.animationDelay = (idx * 0.17) + 's';
        wrap.appendChild(cap);
        wrap.appendChild(bulb);
        var chimeIt = function(ev) {
          ev.stopPropagation();
          playFestiveChime(info.note, 0.32);
          var rect = bulb.getBoundingClientRect();
          spawnBurst(rect.left + rect.width / 2, rect.top + rect.height / 2, 14, [info.c, '#FFFFFF', '#FFD764']);
        };
        wrap.addEventListener('mouseenter', chimeIt);
        wrap.addEventListener('click', chimeIt);
        lights.appendChild(wrap);
      })(b);
    }
    document.body.appendChild(lights);

    // 4. Interactive Flying Santa Sleigh Easter Egg
    var santa = document.createElement('div');
    santa.id = 'ww-xmas-santa';
    santa.title = 'Click Santa for a surprise!';
    santa.innerHTML = '<span>🛷🎅</span><span style="font-size:15px;">🦌✨</span>';
    var santaX = -200;
    var santaActive = false;

    function launchSanta() {
      if (!xmasState || santaActive) return;
      santaActive = true;
      santaX = -180;
      santa.style.top = (56 + Math.random() * 80) + 'px';
    }
    santa.addEventListener('click', function(e) {
      e.stopPropagation();
      playJingleBellsPhrase();
      var r = santa.getBoundingClientRect();
      spawnBurst(r.left + r.width / 2, r.top + r.height / 2, 42);
    });
    document.body.appendChild(santa);
    setTimeout(launchSanta, 3500);
    state.santaTimer = setInterval(launchSanta, 38000);

    // 5. Interactive Corner Gift Box (Triggers Blizzard + Festive Burst!)
    var gift = document.createElement('button');
    gift.id = 'ww-xmas-gift';
    gift.type = 'button';
    gift.title = 'Tap for Holiday Blizzard!';
    gift.innerHTML = '<i class="fa-solid fa-gift"></i>';
    gift.addEventListener('click', function(e) {
      e.stopPropagation();
      playJingleBellsPhrase();
      var r = gift.getBoundingClientRect();
      spawnBurst(r.left + r.width / 2, r.top + r.height / 2, 48);
      state.blizzard = true;
      clearTimeout(state.blizzardTimer);
      state.blizzardTimer = setTimeout(function() { if (xmasState) xmasState.blizzard = false; }, 5500);
    });
    document.body.appendChild(gift);

    // 6. Main Animation Loop
    function tick() {
      if (!xmasState) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      var speedMul = state.blizzard ? 2.8 : 1.0;
      var windX = state.blizzard ? 2.2 : 0.2;

      for (var i = 0; i < state.flakes.length; i++) {
        var f = state.flakes[i];
        f.wobble += f.wobbleSpeed * speedMul;
        f.x += f.vx + Math.sin(f.wobble) * 0.55 + windX;
        f.y += f.vy * speedMul;

        // Cursor repulsion / swirl physics
        var dx = f.x - state.mouseX;
        var dy = f.y - state.mouseY;
        var distSq = dx * dx + dy * dy;
        if (distSq < 11000 && distSq > 1) {
          var dist = Math.sqrt(distSq);
          var force = (105 - dist) / 105;
          f.x += (dx / dist) * force * 3.4;
          f.y += (dy / dist) * force * 2.2;
        }

        if (f.y > canvas.height + 10) { f.y = -10; f.x = Math.random() * canvas.width; }
        if (f.x > canvas.width + 10) f.x = -10;
        if (f.x < -10) f.x = canvas.width + 10;

        ctx.save();
        ctx.globalAlpha = f.alpha;
        ctx.fillStyle = '#ffffff';
        if (f.crystal && f.r > 2.4) {
          ctx.strokeStyle = 'rgba(220,245,255,0.85)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(f.x - f.r, f.y); ctx.lineTo(f.x + f.r, f.y);
          ctx.moveTo(f.x, f.y - f.r); ctx.lineTo(f.x, f.y + f.r);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Update Santa sleigh flight + gold stardust trail
      if (santaActive) {
        santaX += isMobile ? 2.4 : 3.2;
        var bob = Math.sin(santaX * 0.03) * 8;
        santa.style.left = santaX + 'px';
        santa.style.transform = 'translateY(' + bob.toFixed(1) + 'px)';
        if (Math.random() < 0.45) {
          state.sparks.push({
            x: santaX + 12,
            y: parseFloat(santa.style.top || '60') + 14 + bob,
            vx: -0.6 - Math.random(),
            vy: (Math.random() - 0.5) * 0.8,
            r: 1.4 + Math.random() * 1.8,
            color: '#FFD764',
            life: 1,
            decay: 0.03
          });
        }
        if (santaX > canvas.width + 180) {
          santaActive = false;
          santa.style.left = '-220px';
        }
      }

      // Render sparkle bursts
      for (var j = state.sparks.length - 1; j >= 0; j--) {
        var p = state.sparks[j];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.07;
        p.life -= p.decay;
        if (p.life <= 0) {
          state.sparks.splice(j, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * p.life, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      state.raf = requestAnimationFrame(tick);
    }
    state.raf = requestAnimationFrame(tick);
  }

  window.applyWonderWatchTheme = function(themeId) {
    var id = (themeId && THEMES[themeId]) ? themeId : 'wonder';
    var t = THEMES[id];
    var el = document.getElementById('ww-theme-style');
    if (id !== 'christmas') {
      destroyChristmasFX();
    }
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

    if (id === 'christmas') {
      mountChristmasFX();
    }
  };

  try {
    var saved = JSON.parse(localStorage.getItem('ww_settings_v1') || '{}');
    if (saved && saved.theme) window.applyWonderWatchTheme(saved.theme);
  } catch (_) {}
})();
