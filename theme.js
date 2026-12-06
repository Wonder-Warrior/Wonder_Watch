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

  var SANTA_SVG =
    '<svg viewBox="0 0 210 68" width="168" height="54" fill="none" xmlns="http://www.w3.org/2000/svg">' +
      '<defs>' +
        '<linearGradient id="wwSleighRed" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#ff4d6d"/><stop offset="100%" stop-color="#b51736"/></linearGradient>' +
        '<linearGradient id="wwGold" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#ffe57f"/><stop offset="100%" stop-color="#ffb703"/></linearGradient>' +
        '<filter id="wwGlow"><feGaussianBlur stdDeviation="2.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
      '</defs>' +
      /* Magic Reins */
      '<path d="M74 34 Q118 42 162 28" stroke="#ffd166" stroke-width="1.3" stroke-dasharray="3 2" opacity="0.85"/>' +
      /* Gift Sack */
      '<ellipse cx="32" cy="27" rx="11" ry="12" fill="#2d6a4f" stroke="#52b788" stroke-width="1.2"/>' +
      '<rect x="24" y="16" width="7" height="7" rx="1.5" fill="#ffd166" transform="rotate(-14 24 16)"/>' +
      '<rect x="33" y="15" width="6" height="6" rx="1.2" fill="#4cc9f0" transform="rotate(12 33 15)"/>' +
      /* Santa */
      '<circle cx="52" cy="22" r="6" fill="#ffddd2"/>' +
      '<path d="M46 21 Q52 10 60 19 Z" fill="#ff3b5c"/>' +
      '<circle cx="61" cy="18" r="2.3" fill="#ffffff"/>' +
      '<path d="M46 24 Q52 33 58 24 Q55 28 52 28 Q49 28 46 24 Z" fill="#ffffff"/>' +
      '<path d="M44 36 Q52 26 60 36 Z" fill="#e63946"/>' +
      /* Sleigh Body & Gold Runners */
      '<path d="M16 32 Q20 48 42 48 L68 48 Q78 48 80 35 L72 34 Q68 40 58 40 L30 40 Q24 40 22 32 Z" fill="url(#wwSleighRed)" stroke="#ffd166" stroke-width="1.4"/>' +
      '<path d="M14 54 Q46 56 80 53 Q88 52 90 45" stroke="url(#wwGold)" stroke-width="2.6" stroke-linecap="round"/>' +
      '<line x1="30" y1="48" x2="28" y2="54" stroke="#ffd166" stroke-width="2"/>' +
      '<line x1="62" y1="48" x2="64" y2="53" stroke="#ffd166" stroke-width="2"/>' +
      /* Back Reindeer */
      '<g class="ww-deer-back" transform="translate(108, 18)">' +
        '<ellipse cx="18" cy="16" rx="11" ry="6" fill="#8d5524"/>' +
        '<path d="M26 14 L33 6 L37 9 L31 18 Z" fill="#8d5524"/>' +
        '<circle cx="35" cy="7" r="4" fill="#a06430"/>' +
        '<path d="M33 3 L31 -3 M34 3 L37 -2" stroke="#d4a373" stroke-width="1.3" stroke-linecap="round"/>' +
        '<path d="M11 20 L6 30 M16 21 L18 31 M24 20 L31 29" stroke="#6f3f18" stroke-width="2.2" stroke-linecap="round"/>' +
      '</g>' +
      /* Lead Reindeer (Rudolph!) */
      '<g class="ww-deer-front" transform="translate(152, 12)">' +
        '<ellipse cx="19" cy="17" rx="12" ry="6.5" fill="#a46434"/>' +
        '<path d="M27 15 L35 6 L39 9 L33 19 Z" fill="#a46434"/>' +
        '<circle cx="38" cy="7" r="4.3" fill="#b8733d"/>' +
        '<path d="M35 3 L33 -4 M37 3 L41 -3" stroke="#e9c46a" stroke-width="1.4" stroke-linecap="round"/>' +
        '<path d="M11 21 L5 32 M17 22 L19 33 M26 21 L34 30" stroke="#7c471e" stroke-width="2.3" stroke-linecap="round"/>' +
        '<circle cx="43" cy="7.5" r="2.8" fill="#ff2a4b" filter="url(#wwGlow)"/>' +
      '</g>' +
    '</svg>';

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
    if (xmasState.onLeave) window.removeEventListener('pointerleave', xmasState.onLeave);
    if (xmasState.onClick) window.removeEventListener('pointerdown', xmasState.onClick);
    [
      'ww-xmas-canvas',
      'ww-xmas-lights',
      'ww-xmas-santa',
      'ww-xmas-css',
      'ww-xmas-aurora',
      'ww-xmas-hero-frost',
      'ww-xmas-logo-hat'
    ].forEach(function(id) {
      var el = document.getElementById(id);
      if (el) el.remove();
    });
    xmasState = null;
  }

  function drawSnowCrystal(ctx, x, y, r, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.strokeStyle = 'rgba(235, 248, 255, 0.95)';
    ctx.lineWidth = Math.max(1, r * 0.22);
    ctx.lineCap = 'round';
    for (var k = 0; k < 3; k++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath();
      ctx.moveTo(-r, 0);
      ctx.lineTo(r, 0);
      ctx.stroke();
    }
    ctx.restore();
  }

  function makeFlake(w, h, startTop, isBlizzardExtra) {
    var depth = Math.random();
    return {
      x: Math.random() * w,
      y: startTop ? (-10 - Math.random() * 120) : (Math.random() * h),
      r: isBlizzardExtra ? (2.0 + depth * 4.6) : (1.8 + depth * 4.0),
      vy: isBlizzardExtra ? (2.4 + depth * 3.8) : (0.7 + depth * 1.45),
      vx: isBlizzardExtra ? (2.2 + Math.random() * 2.8) : ((Math.random() - 0.5) * 0.5),
      pushX: 0,
      pushY: 0,
      wobble: Math.random() * Math.PI * 2,
      wobbleSpeed: 0.016 + Math.random() * 0.028,
      rot: Math.random() * Math.PI,
      rotSpeed: (Math.random() - 0.5) * 0.04,
      alpha: 0.48 + depth * 0.5,
      crystal: depth > 0.62 && Math.random() < 0.52,
      extra: Boolean(isBlizzardExtra)
    };
  }

  function mountChristmasFX() {
    if (xmasState) return;
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', mountChristmasFX, { once: true });
      return;
    }

    var isIndex = Boolean(document.getElementById('heroCard'));
    var isWatch = Boolean(document.getElementById('playerFrame'));
    var isMobile = window.innerWidth < 768;

    var ROOF_BINS = 72;
    var roofHeights = new Float32Array(ROOF_BINS);
    // Start with a subtle natural dusting on the player roof so it looks cozy right away
    for (var rb = 0; rb < ROOF_BINS; rb++) {
      var edgeFade = Math.sin((rb / (ROOF_BINS - 1)) * Math.PI);
      roofHeights[rb] = edgeFade * (3.5 + Math.sin(rb * 0.45) * 1.2);
    }

    var state = {
      raf: 0,
      santaTimer: 0,
      blizzardTimer: 0,
      blizzard: false,
      blizzardAlpha: 0,
      mouseX: -9999,
      mouseY: -9999,
      prevMouseX: -9999,
      prevMouseY: -9999,
      mouseVX: 0,
      mouseVY: 0,
      mouseActive: false,
      flakes: [],
      sparks: [],
      rings: [],
      embers: [],
      roofHeights: roofHeights,
      roofIcicles: [],
      _actx: null
    };
    xmasState = state;

    for (var ic = 0; ic < 14; ic++) {
      state.roofIcicles.push({
        u: 0.04 + (ic / 13) * 0.92 + (Math.random() - 0.5) * 0.03,
        maxLen: 8 + Math.random() * 14,
        len: 4 + Math.random() * 5,
        w: 2.2 + Math.random() * 2.2
      });
    }

    // 1. Festive CSS
    var css = document.createElement('style');
    css.id = 'ww-xmas-css';
    css.textContent =
      '#ww-xmas-canvas{position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:9990;}' +
      '#ww-xmas-lights{position:fixed;top:0;left:0;right:0;height:28px;pointer-events:none;z-index:9991;display:flex;justify-content:space-around;align-items:flex-start;overflow:hidden;padding:0 8px;}' +
      '.ww-bulb-wrap{position:relative;display:flex;flex-direction:column;align-items:center;pointer-events:auto;cursor:pointer;padding:0 4px 6px;}' +
      '.ww-bulb-cap{width:6px;height:5px;background:#27272a;border-radius:2px 2px 0 0;}' +
      '.ww-bulb{width:10px;height:14px;border-radius:50% 50% 50% 50% / 40% 40% 60% 60%;transition:transform 0.18s ease,filter 0.18s ease;animation:wwBulbGlow 2.2s ease-in-out infinite alternate;}' +
      '.ww-bulb-wrap:hover .ww-bulb{transform:scale(1.5);filter:brightness(1.6);}' +
      '@keyframes wwBulbGlow{0%{opacity:0.65;filter:brightness(0.95);}100%{opacity:1;filter:brightness(1.4);}}' +
      '#ww-xmas-santa{position:fixed;top:54px;left:-220px;z-index:9992;cursor:pointer;user-select:none;filter:drop-shadow(0 0 14px rgba(255,215,90,0.75)) drop-shadow(0 0 26px rgba(255,59,92,0.4));transition:filter 0.2s ease;}' +
      '#ww-xmas-santa:hover{filter:drop-shadow(0 0 22px rgba(255,225,120,0.95)) drop-shadow(0 0 36px rgba(255,59,92,0.7));}' +
      '#ww-xmas-santa .ww-deer-front{animation:wwGallop 0.55s ease-in-out infinite alternate;transform-origin:170px 28px;}' +
      '#ww-xmas-santa .ww-deer-back{animation:wwGallop 0.55s ease-in-out 0.2s infinite alternate;transform-origin:125px 30px;}' +
      '@keyframes wwGallop{0%{transform:translate(152px,12px) rotate(-4deg);}100%{transform:translate(152px,8px) rotate(5deg);}}' +
      '#ww-xmas-santa .ww-deer-back{animation-name:wwGallopBack;}' +
      '@keyframes wwGallopBack{0%{transform:translate(108px,18px) rotate(-3deg);}100%{transform:translate(108px,14px) rotate(4deg);}}' +
      /* Index: Northern Lights Aurora */
      '#ww-xmas-aurora{position:fixed;top:0;left:0;right:0;height:420px;pointer-events:none;z-index:0;opacity:0.44;background:radial-gradient(ellipse 65% 50% at 20% 10%,rgba(46,230,118,0.28),transparent 70%),radial-gradient(ellipse 55% 45% at 78% 15%,rgba(255,59,92,0.25),transparent 70%),radial-gradient(ellipse 50% 40% at 50% 0%,rgba(92,225,255,0.22),transparent 65%);animation:wwAuroraShift 12s ease-in-out infinite alternate;}' +
      '@keyframes wwAuroraShift{0%{transform:translateX(-3%) scaleY(1);opacity:0.35;}100%{transform:translateX(3%) scaleY(1.12);opacity:0.54;}}' +
      '#ww-xmas-hero-frost{position:absolute;top:0;left:0;right:0;height:14px;pointer-events:none;z-index:20;background:linear-gradient(180deg,rgba(240,250,255,0.24) 0%,rgba(200,235,255,0.06) 65%,transparent 100%);border-top:2px solid rgba(255,255,255,0.35);border-radius:1.5rem 1.5rem 0 0;}' +
      '.group:hover{border-color:rgba(255,215,120,0.45) !important;}' +
      /* Watch: Cozy Fireside Theater Glow */
      '.ww-player-shell{box-shadow:0 0 48px -8px rgba(255,95,55,0.35),0 0 90px -20px rgba(255,59,92,0.28),0 24px 60px rgba(0,0,0,0.85) !important;border-color:rgba(255,140,90,0.35) !important;animation:wwFiresideGlow 4.5s ease-in-out infinite alternate;}' +
      '@keyframes wwFiresideGlow{0%{box-shadow:0 0 42px -8px rgba(255,95,55,0.28),0 0 80px -20px rgba(255,59,92,0.22),0 24px 60px rgba(0,0,0,0.85);}100%{box-shadow:0 0 58px -6px rgba(255,140,65,0.44),0 0 105px -16px rgba(255,59,92,0.34),0 24px 60px rgba(0,0,0,0.85);}}';
    document.head.appendChild(css);

    // 2. Snowfall + Roof + Embers Canvas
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

    var baseFlakeCount = isMobile ? 65 : 135;
    for (var i = 0; i < baseFlakeCount; i++) {
      state.flakes.push(makeFlake(canvas.width, canvas.height, false, false));
    }

    if (isWatch) {
      for (var em = 0; em < (isMobile ? 12 : 24); em++) {
        state.embers.push({
          x: Math.random() < 0.5 ? Math.random() * 240 : canvas.width - Math.random() * 240,
          y: canvas.height - Math.random() * 220,
          r: 1.2 + Math.random() * 2.2,
          vy: -(0.4 + Math.random() * 0.9),
          vx: (Math.random() - 0.5) * 0.4,
          life: Math.random()
        });
      }
    }

    function spawnBurst(x, y, count, colors) {
      var palette = colors || ['#FFD764', '#FF3B5C', '#3BFF85', '#FFFFFF', '#7CE8FF'];
      for (var k = 0; k < count; k++) {
        var ang = Math.random() * Math.PI * 2;
        var spd = 1.6 + Math.random() * 5.6;
        state.sparks.push({
          x: x,
          y: y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 1.5,
          r: 1.8 + Math.random() * 3.0,
          color: palette[k % palette.length],
          life: 1,
          decay: 0.015 + Math.random() * 0.018
        });
      }
    }

    function triggerSantaBlizzard(originX, originY) {
      playJingleBellsPhrase();
      spawnBurst(originX, originY, 55);
      state.rings.push({ x: originX, y: originY, r: 12, maxR: 180, life: 1 });
      state.blizzard = true;

      // Spawn a massive wave of extra blizzard snowflakes!
      var extraCount = isMobile ? 110 : 220;
      for (var n = 0; n < extraCount; n++) {
        if (state.flakes.length < baseFlakeCount + extraCount + 40) {
          state.flakes.push(makeFlake(canvas.width, canvas.height, true, true));
        }
      }

      clearTimeout(state.blizzardTimer);
      state.blizzardTimer = setTimeout(function() {
        if (xmasState) xmasState.blizzard = false;
      }, 7200);
    }

    state.onMove = function(e) {
      state.mouseActive = true;
      if (state.prevMouseX > -9000) {
        state.mouseVX = Math.max(-30, Math.min(30, e.clientX - state.prevMouseX));
        state.mouseVY = Math.max(-30, Math.min(30, e.clientY - state.prevMouseY));
      }
      state.prevMouseX = e.clientX;
      state.prevMouseY = e.clientY;
      state.mouseX = e.clientX;
      state.mouseY = e.clientY;

      var speed = Math.abs(state.mouseVX) + Math.abs(state.mouseVY);
      if (speed > 4 && Math.random() < 0.55) {
        state.sparks.push({
          x: e.clientX + (Math.random() - 0.5) * 14,
          y: e.clientY + (Math.random() - 0.5) * 14,
          vx: state.mouseVX * 0.14 + (Math.random() - 0.5) * 0.8,
          vy: state.mouseVY * 0.14 + (Math.random() - 0.5) * 0.8,
          r: 1.6 + Math.random() * 2.0,
          color: Math.random() < 0.35 ? '#FFD764' : '#D8F3FF',
          life: 0.85,
          decay: 0.032
        });
      }
    };
    state.onLeave = function() {
      state.mouseActive = false;
      state.mouseX = -9999;
      state.mouseY = -9999;
    };
    state.onClick = function(e) {
      spawnBurst(e.clientX, e.clientY, 18);
      state.rings.push({ x: e.clientX, y: e.clientY, r: 8, maxR: 110, life: 1 });
      for (var i = 0; i < state.flakes.length; i++) {
        var f = state.flakes[i];
        var dx = f.x - e.clientX;
        var dy = f.y - e.clientY;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d < 210 && d > 1) {
          var impulse = ((210 - d) / 210) * 12;
          f.pushX += (dx / d) * impulse;
          f.pushY += (dy / d) * impulse;
        }
      }
    };
    window.addEventListener('pointermove', state.onMove, { passive: true });
    window.addEventListener('pointerleave', state.onLeave, { passive: true });
    window.addEventListener('pointerdown', state.onClick, { passive: true });

    // 3. Interactive String of Twinkling Christmas Lights
    var lights = document.createElement('div');
    lights.id = 'ww-xmas-lights';
    var bulbColors = [
      { c: '#FF3B5C', glow: 'rgba(255,59,92,0.9)', note: 523.25 },
      { c: '#FFD764', glow: 'rgba(255,215,100,0.9)', note: 587.33 },
      { c: '#2EE676', glow: 'rgba(46,230,118,0.9)', note: 659.25 },
      { c: '#5CE1FF', glow: 'rgba(92,225,255,0.9)', note: 783.99 },
      { c: '#FF7AD9', glow: 'rgba(255,122,217,0.9)', note: 880.00 }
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
          spawnBurst(rect.left + rect.width / 2, rect.top + rect.height / 2, 16, [info.c, '#FFFFFF', '#FFD764']);
        };
        wrap.addEventListener('mouseenter', chimeIt);
        wrap.addEventListener('click', chimeIt);
        lights.appendChild(wrap);
      })(b);
    }
    document.body.appendChild(lights);

    // 4. Playful Santa Hat on header logo
    var logoBox = document.querySelector('header a[href="index.html"] > div');
    if (logoBox) {
      logoBox.style.position = 'relative';
      var hat = document.createElement('span');
      hat.id = 'ww-xmas-logo-hat';
      hat.textContent = '🎅';
      hat.style.cssText = 'position:absolute;top:-11px;left:-7px;font-size:15px;transform:rotate(-22deg);pointer-events:none;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.6));';
      logoBox.appendChild(hat);
    }

    // 5. INDEX-ONLY: Northern Lights Aurora + Hero Frost
    if (isIndex) {
      var aurora = document.createElement('div');
      aurora.id = 'ww-xmas-aurora';
      document.body.insertBefore(aurora, document.body.firstChild);

      var heroCard = document.getElementById('heroCard');
      if (heroCard) {
        var frost = document.createElement('div');
        frost.id = 'ww-xmas-hero-frost';
        heroCard.appendChild(frost);
      }
    }

    // 6. Custom Animated SVG Santa Sleigh (Click to unleash a massive Blizzard!)
    var santa = document.createElement('div');
    santa.id = 'ww-xmas-santa';
    santa.title = 'Click Santa to unleash a Blizzard!';
    santa.innerHTML = SANTA_SVG;
    var santaX = -220;
    var santaBaseY = 58;
    var santaActive = false;

    function launchSanta() {
      if (!xmasState || santaActive) return;
      santaActive = true;
      santaX = -220;
      santaBaseY = 52 + Math.random() * 72;
      santa.style.top = santaBaseY + 'px';
    }
    santa.addEventListener('click', function(e) {
      e.stopPropagation();
      var r = santa.getBoundingClientRect();
      triggerSantaBlizzard(r.left + r.width / 2, r.top + r.height / 2);
    });
    document.body.appendChild(santa);
    setTimeout(launchSanta, 2500);
    state.santaTimer = setInterval(launchSanta, 26000);

    // 7. Main Animation Loop
    function tick() {
      if (!xmasState) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      state.mouseVX *= 0.88;
      state.mouseVY *= 0.88;

      // Blizzard wintry vignette shimmer
      var targetBlizz = state.blizzard ? 1 : 0;
      state.blizzardAlpha += (targetBlizz - state.blizzardAlpha) * 0.04;
      if (state.blizzardAlpha > 0.01) {
        var vig = ctx.createRadialGradient(canvas.width / 2, canvas.height / 2, canvas.width * 0.28, canvas.width / 2, canvas.height / 2, canvas.width * 0.75);
        vig.addColorStop(0, 'rgba(200, 238, 255, 0)');
        vig.addColorStop(1, 'rgba(185, 232, 255, ' + (state.blizzardAlpha * 0.16).toFixed(3) + ')');
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      // Glowing frost aura around active cursor
      if (state.mouseActive && state.mouseX > -9000) {
        var grad = ctx.createRadialGradient(state.mouseX, state.mouseY, 4, state.mouseX, state.mouseY, 150);
        grad.addColorStop(0, 'rgba(210, 245, 255, 0.15)');
        grad.addColorStop(0.5, 'rgba(140, 220, 255, 0.05)');
        grad.addColorStop(1, 'rgba(140, 220, 255, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(state.mouseX, state.mouseY, 150, 0, Math.PI * 2);
        ctx.fill();
      }

      // Compute player shell rect on watch.html for the Snow Roof (hide if fullscreen)
      var shellRect = null;
      var inFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
      if (isWatch && !inFs) {
        var shellEl = document.querySelector('.ww-player-shell');
        if (shellEl) {
          var sr = shellEl.getBoundingClientRect();
          if (sr.width > 120 && sr.bottom > 0 && sr.top < canvas.height) {
            shellRect = sr;
          }
        }
      }

      var speedMul = state.blizzard ? 2.4 : 1.0;
      var windX = state.blizzard ? 3.8 : 0.25;

      // Update & draw snowflakes
      for (var i = state.flakes.length - 1; i >= 0; i--) {
        var f = state.flakes[i];
        f.wobble += f.wobbleSpeed * speedMul;
        f.rot += f.rotSpeed;

        // Cursor swirl + sweep physics (185px interactive radius)
        var dx = f.x - state.mouseX;
        var dy = f.y - state.mouseY;
        var distSq = dx * dx + dy * dy;
        if (distSq < 34225 && distSq > 1) {
          var dist = Math.sqrt(distSq);
          var falloff = (185 - dist) / 185;
          var nx = dx / dist;
          var ny = dy / dist;
          f.pushX += (nx * 1.25 - ny * 0.6) * falloff + state.mouseVX * falloff * 0.2;
          f.pushY += (ny * 1.25 + nx * 0.6) * falloff + state.mouseVY * falloff * 0.2;
        }

        f.pushX *= 0.92;
        f.pushY *= 0.92;

        f.x += f.vx + Math.sin(f.wobble) * 0.75 + windX + f.pushX;
        f.y += f.vy * speedMul + f.pushY;

        // Snow lands and builds up on top of the video player like a roof!
        if (shellRect && f.x >= shellRect.left + 14 && f.x <= shellRect.right - 14) {
          var u = (f.x - shellRect.left) / shellRect.width;
          var bin = Math.max(0, Math.min(ROOF_BINS - 1, Math.floor(u * ROOF_BINS)));
          var roofTopY = shellRect.top + 3 - state.roofHeights[bin];
          if (f.y >= roofTopY && f.y <= shellRect.top + 22 && f.vy > 0) {
            // Accumulate snow on the roof (with smooth neighbor spreading)
            var maxPile = state.blizzard ? 26 : 19;
            var add = (state.blizzard ? 0.55 : 0.28) * (f.r * 0.35);
            for (var nb = -2; nb <= 2; nb++) {
              var bi = bin + nb;
              if (bi >= 0 && bi < ROOF_BINS) {
                var wgt = nb === 0 ? 1 : (Math.abs(nb) === 1 ? 0.65 : 0.3);
                var edge = Math.sin((bi / (ROOF_BINS - 1)) * Math.PI);
                state.roofHeights[bi] = Math.min(maxPile * (0.35 + 0.65 * edge), state.roofHeights[bi] + add * wgt);
              }
            }
            // Recycle flake back to top (or remove extra blizzard flakes once blizzard ends)
            if (f.extra && !state.blizzard) {
              state.flakes.splice(i, 1);
              continue;
            }
            f.y = -12 - Math.random() * 40;
            f.x = Math.random() * canvas.width;
            f.pushX = 0;
            f.pushY = 0;
            continue;
          }
        }

        if (f.y > canvas.height + 16) {
          if (f.extra && !state.blizzard) {
            state.flakes.splice(i, 1);
            continue;
          }
          f.y = -14;
          f.x = Math.random() * canvas.width;
          f.pushX = 0;
          f.pushY = 0;
        }
        if (f.y < -60) f.y = canvas.height + 10;
        if (f.x > canvas.width + 16) f.x = -14;
        if (f.x < -16) f.x = canvas.width + 14;

        // Keep video interior crystal-clear so users can watch comfortably without fullscreening
        var alpha = f.alpha;
        if (shellRect && f.x > shellRect.left && f.x < shellRect.right && f.y > shellRect.top && f.y < shellRect.bottom) {
          alpha *= 0.14;
        }

        ctx.save();
        ctx.globalAlpha = alpha;
        if (f.crystal) {
          drawSnowCrystal(ctx, f.x, f.y, f.r * 1.25, f.rot);
        } else {
          ctx.fillStyle = '#ffffff';
          if (f.r > 4.2) {
            ctx.shadowColor = 'rgba(180, 235, 255, 0.75)';
            ctx.shadowBlur = 8;
          }
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Render the accumulated Snow Roof + Icicles on top of .ww-player-shell!
      if (shellRect) {
        // Cursor can brush/scoop snow right off the player roof!
        if (state.mouseActive && state.mouseX >= shellRect.left && state.mouseX <= shellRect.right && Math.abs(state.mouseY - shellRect.top) < 34) {
          var mu = (state.mouseX - shellRect.left) / shellRect.width;
          var mBin = Math.floor(mu * ROOF_BINS);
          for (var kb = -3; kb <= 3; kb++) {
            var idxB = mBin + kb;
            if (idxB >= 0 && idxB < ROOF_BINS && state.roofHeights[idxB] > 2.5) {
              var cut = (1 - Math.abs(kb) / 4) * 1.6;
              state.roofHeights[idxB] = Math.max(2, state.roofHeights[idxB] - cut);
              if (kb === 0 && Math.random() < 0.5) {
                spawnBurst(state.mouseX, shellRect.top - state.roofHeights[idxB], 3, ['#FFFFFF', '#D8F3FF']);
              }
            }
          }
        }

        // Gentle smoothing pass so the snowdrift looks natural and pillowy
        for (var sm = 1; sm < ROOF_BINS - 1; sm++) {
          state.roofHeights[sm] = state.roofHeights[sm] * 0.96 + (state.roofHeights[sm - 1] + state.roofHeights[sm + 1]) * 0.02;
        }

        var leftX = shellRect.left + 16;
        var rightX = shellRect.right - 16;
        var spanW = Math.max(10, rightX - leftX);
        var baseY = shellRect.top + 3;

        // Draw sparkling icicles hanging delicately along the top edge
        ctx.save();
        for (var icIdx = 0; icIdx < state.roofIcicles.length; icIdx++) {
          var icl = state.roofIcicles[icIdx];
          if (icl.len < icl.maxLen) icl.len += state.blizzard ? 0.04 : 0.008;
          var ix = leftX + icl.u * spanW;
          var ig = ctx.createLinearGradient(ix, baseY, ix, baseY + icl.len);
          ig.addColorStop(0, 'rgba(235, 248, 255, 0.85)');
          ig.addColorStop(1, 'rgba(160, 225, 255, 0.15)');
          ctx.fillStyle = ig;
          ctx.beginPath();
          ctx.moveTo(ix - icl.w, baseY);
          ctx.lineTo(ix + icl.w, baseY);
          ctx.lineTo(ix, baseY + icl.len);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();

        // Draw the pillowy snowdrift roof mound
        ctx.save();
        var snowGrad = ctx.createLinearGradient(0, baseY - 26, 0, baseY + 5);
        snowGrad.addColorStop(0, '#ffffff');
        snowGrad.addColorStop(0.7, '#e6f4ff');
        snowGrad.addColorStop(1, '#bddcf5');
        ctx.fillStyle = snowGrad;
        ctx.shadowColor = 'rgba(180, 230, 255, 0.55)';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.moveTo(leftX, baseY + 2);
        for (var bi2 = 0; bi2 < ROOF_BINS; bi2++) {
          var px = leftX + (bi2 / (ROOF_BINS - 1)) * spanW;
          var py = baseY - state.roofHeights[bi2];
          ctx.lineTo(px, py);
        }
        ctx.lineTo(rightX, baseY + 2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Watch-only rising cozy fireplace embers
      if (isWatch && state.embers.length) {
        for (var eIdx = 0; eIdx < state.embers.length; eIdx++) {
          var em = state.embers[eIdx];
          em.x += em.vx + Math.sin(em.y * 0.03) * 0.3;
          em.y += em.vy;
          em.life -= 0.006;
          if (em.life <= 0 || em.y < canvas.height - 320) {
            em.x = Math.random() < 0.5 ? Math.random() * 240 : canvas.width - Math.random() * 240;
            em.y = canvas.height + 6;
            em.life = 0.7 + Math.random() * 0.3;
          }
          ctx.save();
          ctx.globalAlpha = Math.max(0, em.life * 0.75);
          ctx.fillStyle = em.life > 0.5 ? '#FFB347' : '#FF4E3A';
          ctx.shadowColor = 'rgba(255, 110, 40, 0.8)';
          ctx.shadowBlur = 8;
          ctx.beginPath();
          ctx.arc(em.x, em.y, em.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // Click shockwave rings
      for (var ri = state.rings.length - 1; ri >= 0; ri--) {
        var rg = state.rings[ri];
        rg.r += 5.8;
        rg.life -= 0.042;
        if (rg.life <= 0) { state.rings.splice(ri, 1); continue; }
        ctx.save();
        ctx.globalAlpha = rg.life * 0.45;
        ctx.strokeStyle = '#D8F3FF';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Update Santa Sleigh flight + smooth pitch + golden stardust trail
      if (santaActive) {
        santaX += isMobile ? 2.1 : 2.8;
        var bob = Math.sin(santaX * 0.022) * 11;
        var tilt = Math.cos(santaX * 0.022) * 4.5;
        santa.style.left = santaX + 'px';
        santa.style.transform = 'translateY(' + bob.toFixed(1) + 'px) rotate(' + tilt.toFixed(1) + 'deg)';
        if (Math.random() < 0.7) {
          state.sparks.push({
            x: santaX + 18,
            y: santaBaseY + 34 + bob + (Math.random() - 0.5) * 10,
            vx: -0.9 - Math.random() * 1.2,
            vy: (Math.random() - 0.5) * 0.9,
            r: 1.6 + Math.random() * 2.2,
            color: Math.random() < 0.7 ? '#FFD764' : '#FFFFFF',
            life: 1,
            decay: 0.026
          });
        }
        if (santaX > canvas.width + 220) {
          santaActive = false;
          santa.style.left = '-240px';
        }
      }

      // Render sparkle bursts
      for (var j = state.sparks.length - 1; j >= 0; j--) {
        var p = state.sparks[j];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.06;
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
