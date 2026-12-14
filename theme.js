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
      '<path d="M74 34 Q118 42 162 28" stroke="#ffd166" stroke-width="1.3" stroke-dasharray="3 2" opacity="0.85"/>' +
      '<ellipse cx="32" cy="27" rx="11" ry="12" fill="#2d6a4f" stroke="#52b788" stroke-width="1.2"/>' +
      '<rect x="24" y="16" width="7" height="7" rx="1.5" fill="#ffd166" transform="rotate(-14 24 16)"/>' +
      '<rect x="33" y="15" width="6" height="6" rx="1.2" fill="#4cc9f0" transform="rotate(12 33 15)"/>' +
      '<circle cx="52" cy="22" r="6" fill="#ffddd2"/>' +
      '<path d="M46 21 Q52 10 60 19 Z" fill="#ff3b5c"/>' +
      '<circle cx="61" cy="18" r="2.3" fill="#ffffff"/>' +
      '<path d="M46 24 Q52 33 58 24 Q55 28 52 28 Q49 28 46 24 Z" fill="#ffffff"/>' +
      '<path d="M44 36 Q52 26 60 36 Z" fill="#e63946"/>' +
      '<path d="M16 32 Q20 48 42 48 L68 48 Q78 48 80 35 L72 34 Q68 40 58 40 L30 40 Q24 40 22 32 Z" fill="url(#wwSleighRed)" stroke="#ffd166" stroke-width="1.4"/>' +
      '<path d="M14 54 Q46 56 80 53 Q88 52 90 45" stroke="url(#wwGold)" stroke-width="2.6" stroke-linecap="round"/>' +
      '<line x1="30" y1="48" x2="28" y2="54" stroke="#ffd166" stroke-width="2"/>' +
      '<line x1="62" y1="48" x2="64" y2="53" stroke="#ffd166" stroke-width="2"/>' +
      '<g class="ww-deer-back" transform="translate(108, 18)">' +
        '<ellipse cx="18" cy="16" rx="11" ry="6" fill="#8d5524"/>' +
        '<path d="M26 14 L33 6 L37 9 L31 18 Z" fill="#8d5524"/>' +
        '<circle cx="35" cy="7" r="4" fill="#a06430"/>' +
        '<path d="M33 3 L31 -3 M34 3 L37 -2" stroke="#d4a373" stroke-width="1.3" stroke-linecap="round"/>' +
        '<path d="M11 20 L6 30 M16 21 L18 31 M24 20 L31 29" stroke="#6f3f18" stroke-width="2.2" stroke-linecap="round"/>' +
      '</g>' +
      '<g class="ww-deer-front" transform="translate(152, 12)">' +
        '<ellipse cx="19" cy="17" rx="12" ry="6.5" fill="#a46434"/>' +
        '<path d="M27 15 L35 6 L39 9 L33 19 Z" fill="#a46434"/>' +
        '<circle cx="38" cy="7" r="4.3" fill="#b8733d"/>' +
        '<path d="M35 3 L33 -4 M37 3 L41 -3" stroke="#e9c46a" stroke-width="1.4" stroke-linecap="round"/>' +
        '<path d="M11 21 L5 32 M17 22 L19 33 M26 21 L34 30" stroke="#7c471e" stroke-width="2.3" stroke-linecap="round"/>' +
        '<circle cx="43" cy="7.5" r="2.8" fill="#ff2a4b" filter="url(#wwGlow)"/>' +
      '</g>' +
    '</svg>';

  function getAudioCtx() {
    try {
      var s = JSON.parse(localStorage.getItem('ww_settings_v1') || '{}');
      if (s && s.soundCues === false) return null;
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx || !xmasState) return null;
      if (!xmasState._actx) xmasState._actx = new Ctx();
      if (xmasState._actx.state === 'suspended') xmasState._actx.resume().catch(function() {});
      return xmasState._actx;
    } catch (_) { return null; }
  }

  function playFestiveChime(freq, dur) {
    try {
      var ctx = getAudioCtx();
      if (!ctx) return;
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

  function playSnowBrushSound(intensity) {
    try {
      if (!xmasState) return;
      var nowMs = performance.now();
      if (nowMs - (xmasState._lastBrushSnd || 0) < 110) return;
      xmasState._lastBrushSnd = nowMs;
      var ctx = getAudioCtx();
      if (!ctx) return;
      var now = ctx.currentTime;
      var dur = 0.14;
      var sampleCount = Math.floor(ctx.sampleRate * dur);
      var buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      var ch = buf.getChannelData(0);
      // Pink-ish powdery snow noise with soft attack/release envelope
      var b0 = 0, b1 = 0, b2 = 0;
      for (var i = 0; i < sampleCount; i++) {
        var white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        var env = Math.sin((i / sampleCount) * Math.PI);
        ch[i] = (b0 + b1 + b2 + white * 0.12) * env;
      }
      var src = ctx.createBufferSource();
      src.buffer = buf;
      var filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(620 + Math.random() * 180, now);
      filter.frequency.exponentialRampToValueAtTime(1150, now + dur * 0.45);
      filter.frequency.exponentialRampToValueAtTime(480, now + dur);
      filter.Q.setValueAtTime(0.65, now);
      var gain = ctx.createGain();
      var vol = Math.min(0.16, 0.07 + (intensity || 0.5) * 0.08);
      gain.gain.setValueAtTime(vol, now);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);
    } catch (_) {}
  }

  function playIceBreakSound() {
    try {
      var ctx = getAudioCtx();
      if (!ctx) return;
      var now = ctx.currentTime;
      // Layer 1: Crisp 18ms glassy crack transient
      var crackLen = Math.floor(ctx.sampleRate * 0.022);
      var buf = ctx.createBuffer(1, crackLen, ctx.sampleRate);
      var ch = buf.getChannelData(0);
      for (var i = 0; i < crackLen; i++) {
        ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / crackLen, 2.2);
      }
      var nSrc = ctx.createBufferSource();
      nSrc.buffer = buf;
      var hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(3400, now);
      var nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.14, now);
      nSrc.connect(hp);
      hp.connect(nGain);
      nGain.connect(ctx.destination);
      nSrc.start(now);

      // Layer 2: Delicate high crystal shard tinkles
      var shards = [3150 + Math.random() * 350, 4450 + Math.random() * 450, 5650 + Math.random() * 550];
      shards.forEach(function(f, idx) {
        var t0 = now + idx * 0.028;
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, t0);
        gain.gain.setValueAtTime(0.05 / (idx + 1), t0);
        gain.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.14);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.15);
      });
    } catch (_) {}
  }

  function playFireStokeSound() {
    try {
      var ctx = getAudioCtx();
      if (!ctx) return;
      var now = ctx.currentTime;
      // Layer 1: Warm low-end flame whoosh
      var dur = 0.58;
      var len = Math.floor(ctx.sampleRate * dur);
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var ch = buf.getChannelData(0);
      var last = 0;
      for (var i = 0; i < len; i++) {
        var white = Math.random() * 2 - 1;
        last = (last + 0.04 * white) / 1.04;
        var env = Math.sin(Math.pow(i / len, 0.7) * Math.PI);
        ch[i] = last * 3.8 * env;
      }
      var src = ctx.createBufferSource();
      src.buffer = buf;
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(160, now);
      lp.frequency.exponentialRampToValueAtTime(460, now + 0.18);
      lp.frequency.exponentialRampToValueAtTime(140, now + dur);
      var gain = ctx.createGain();
      gain.gain.setValueAtTime(0.24, now);
      src.connect(lp);
      lp.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);

      // Layer 2: Scattered cozy wood crackle pops
      for (var p = 0; p < 6; p++) {
        var pt = now + 0.03 + Math.random() * 0.42;
        var pLen = Math.floor(ctx.sampleRate * 0.012);
        var pBuf = ctx.createBuffer(1, pLen, ctx.sampleRate);
        var pch = pBuf.getChannelData(0);
        for (var k = 0; k < pLen; k++) {
          pch[k] = (Math.random() * 2 - 1) * Math.pow(1 - k / pLen, 3);
        }
        var pSrc = ctx.createBufferSource();
        pSrc.buffer = pBuf;
        var bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1500 + Math.random() * 1900, pt);
        bp.Q.setValueAtTime(2.0, pt);
        var pGain = ctx.createGain();
        pGain.gain.setValueAtTime(0.08 + Math.random() * 0.07, pt);
        pSrc.connect(bp);
        bp.connect(pGain);
        pGain.connect(ctx.destination);
        pSrc.start(pt);
      }
    } catch (_) {}
  }

  var JINGLE_MELODY = [
    659.25, 659.25, 659.25,
    659.25, 659.25, 659.25,
    659.25, 783.99, 523.25, 587.33, 659.25,
    698.46, 698.46, 698.46, 698.46,
    698.46, 659.25, 659.25, 659.25,
    659.25, 587.33, 587.33, 659.25, 587.33, 783.99,
    659.25, 659.25, 659.25,
    659.25, 659.25, 659.25,
    659.25, 783.99, 523.25, 587.33, 659.25,
    698.46, 698.46, 698.46, 698.46,
    698.46, 659.25, 659.25, 659.25,
    783.99, 783.99, 698.46, 587.33, 523.25
  ];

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
    if (xmasState.onScroll) window.removeEventListener('scroll', xmasState.onScroll);
    if (xmasState.onMove) window.removeEventListener('pointermove', xmasState.onMove);
    if (xmasState.onTouchMove) window.removeEventListener('touchmove', xmasState.onTouchMove);
    if (xmasState.onUp) {
      window.removeEventListener('pointerup', xmasState.onUp);
      window.removeEventListener('pointercancel', xmasState.onUp);
      window.removeEventListener('touchend', xmasState.onUp);
      window.removeEventListener('touchcancel', xmasState.onUp);
    }
    if (xmasState.onLeave) window.removeEventListener('pointerleave', xmasState.onLeave);
    if (xmasState.onClick) window.removeEventListener('click', xmasState.onClick);
    [
      'ww-xmas-canvas',
      'ww-xmas-lights',
      'ww-xmas-santa',
      'ww-xmas-css',
      'ww-xmas-hero-frost',
      'ww-xmas-logo-hat',
      'ww-xmas-roof-hitbox',
      'ww-xmas-fireplace',
      'ww-xmas-ornaments'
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
      y: startTop ? (-10 - Math.random() * 140) : (Math.random() * h),
      r: isBlizzardExtra ? (2.0 + depth * 4.8) : (1.8 + depth * 4.0),
      vy: isBlizzardExtra ? (2.5 + depth * 4.0) : (0.7 + depth * 1.45),
      vx: isBlizzardExtra ? (2.4 + Math.random() * 3.0) : ((Math.random() - 0.5) * 0.5),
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
    var isMobile = window.innerWidth < 768 || ('ontouchstart' in window && navigator.maxTouchPoints > 0);

    var ROOF_BINS = isMobile ? 44 : 80;
    var roofHeights = new Float32Array(ROOF_BINS);
    for (var rb = 0; rb < ROOF_BINS; rb++) {
      var t = rb / (ROOF_BINS - 1);
      var softEnd = Math.min(1, Math.min(t * 14, (1 - t) * 14));
      roofHeights[rb] = softEnd * (7.5 + Math.sin(t * Math.PI * 3.5) * 2.5 + Math.cos(t * Math.PI * 7) * 1.2);
    }

    var state = {
      raf: 0,
      santaTimer: 0,
      blizzardTimer: 0,
      blizzard: false,
      blizzardAlpha: 0,
      jingleIdx: 0,
      frameTick: 0,
      cachedClipTop: 0,
      cachedShellRect: null,
      cachedFpRect: null,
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
      fallingIcicles: [],
      _lastBrushSnd: 0,
      _actx: null
    };
    xmasState = state;

    var icicleCount = isMobile ? 9 : 16;
    for (var ic = 0; ic < icicleCount; ic++) {
      var uPos = 0.03 + (ic / (icicleCount - 1)) * 0.94 + (Math.random() - 0.5) * 0.025;
      var maxL = (isMobile ? 18 : 22) + Math.random() * (isMobile ? 14 : 20);
      state.roofIcicles.push({
        u: Math.max(0.02, Math.min(0.98, uPos)),
        maxLen: maxL,
        len: maxL * (0.55 + Math.random() * 0.35),
        w: (isMobile ? 2.8 : 3.4) + Math.random() * 2.4,
        broken: false
      });
    }

    // 1. Festive CSS
    var css = document.createElement('style');
    css.id = 'ww-xmas-css';
    css.textContent =
      '#ww-xmas-canvas{position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:45;}' +
      '#ww-xmas-lights{position:fixed;top:0;left:0;right:0;height:30px;pointer-events:none;z-index:55;display:flex;justify-content:space-around;align-items:flex-start;overflow:hidden;padding:0 6px;}' +
      '.ww-bulb-wrap{position:relative;display:flex;flex-direction:column;align-items:center;pointer-events:auto;cursor:pointer;padding:0 6px 10px;}' +
      '.ww-bulb-cap{width:6px;height:5px;background:#27272a;border-radius:2px 2px 0 0;}' +
      '.ww-bulb{width:10px;height:14px;border-radius:50% 50% 50% 50% / 40% 40% 60% 60%;opacity:0.28;filter:saturate(0.45) brightness(0.65);box-shadow:none;transition:transform 0.18s ease,opacity 0.2s ease,filter 0.2s ease,box-shadow 0.25s ease;}' +
      '.ww-bulb.is-lit{opacity:1;filter:saturate(1.25) brightness(1.3);animation:wwBulbGlow 2.2s ease-in-out infinite alternate;}' +
      '.ww-bulb.is-flash{transform:scale(1.55);filter:brightness(1.85) !important;}' +
      '.ww-bulb-wrap:hover .ww-bulb{transform:scale(1.35);}' +
      '@keyframes wwBulbGlow{0%{opacity:0.82;filter:brightness(1.1);}100%{opacity:1;filter:brightness(1.45);}}' +
      '#ww-xmas-santa{position:fixed;top:64px;left:0;z-index:46;cursor:pointer;user-select:none;will-change:transform;transform:translate3d(-240px,0,0);' + (isMobile ? '' : 'filter:drop-shadow(0 0 12px rgba(255,215,90,0.7));') + '}' +
      (isMobile ? '' : '#ww-xmas-santa:hover{filter:drop-shadow(0 0 20px rgba(255,225,120,0.95));}') +
      '#ww-xmas-santa .ww-deer-front{animation:wwGallop 0.55s ease-in-out infinite alternate;transform-origin:170px 28px;}' +
      '#ww-xmas-santa .ww-deer-back{animation:wwGallopBack 0.55s ease-in-out 0.2s infinite alternate;transform-origin:125px 30px;}' +
      '@keyframes wwGallop{0%{transform:translate(152px,12px) rotate(-4deg);}100%{transform:translate(152px,8px) rotate(5deg);}}' +
      '@keyframes wwGallopBack{0%{transform:translate(108px,18px) rotate(-3deg);}100%{transform:translate(108px,14px) rotate(4deg);}}' +
      '#ww-xmas-hero-frost{position:absolute;top:0;left:0;right:0;height:14px;pointer-events:none;z-index:20;background:linear-gradient(180deg,rgba(240,250,255,0.24) 0%,rgba(200,235,255,0.06) 65%,transparent 100%);border-top:2px solid rgba(255,255,255,0.35);border-radius:1.5rem 1.5rem 0 0;}' +
      '.group:hover{border-color:rgba(255,215,120,0.45) !important;}' +
      (isMobile
        ? '.ww-player-shell{box-shadow:0 0 24px -6px rgba(255,95,55,0.28),0 14px 36px rgba(0,0,0,0.75) !important;border-color:rgba(255,140,90,0.38) !important;}'
        : '.ww-player-shell{box-shadow:0 0 48px -8px rgba(255,95,55,0.35),0 0 90px -20px rgba(255,59,92,0.28),0 24px 60px rgba(0,0,0,0.85) !important;border-color:rgba(255,140,90,0.35) !important;animation:wwFiresideGlow 4.5s ease-in-out infinite alternate;}@keyframes wwFiresideGlow{0%{box-shadow:0 0 42px -8px rgba(255,95,55,0.28),0 0 80px -20px rgba(255,59,92,0.22),0 24px 60px rgba(0,0,0,0.85);}100%{box-shadow:0 0 58px -6px rgba(255,140,65,0.44),0 0 105px -16px rgba(255,59,92,0.34),0 24px 60px rgba(0,0,0,0.85);}}') +
      '#ww-xmas-roof-hitbox{position:fixed;z-index:46;pointer-events:auto;touch-action:none;cursor:grab;background:transparent;}' +
      '#ww-xmas-fireplace{position:relative;max-width:460px;margin:28px auto 12px;padding:0 16px;text-align:center;user-select:none;cursor:pointer;z-index:20;}' +
      '#ww-xmas-fireplace.is-stoked svg{filter:brightness(1.32);}' +
      '#ww-xmas-fireplace.is-stoked .ww-flame,#ww-xmas-fireplace.is-stoked .ww-flame-2,#ww-xmas-fireplace.is-stoked .ww-flame-3{animation-duration:0.26s !important;}' +
      '#ww-xmas-fireplace .ww-flame{transform-origin:50% 100%;animation:wwFlameFlicker 0.65s ease-in-out infinite alternate;}' +
      '#ww-xmas-fireplace .ww-flame-2{transform-origin:50% 100%;animation:wwFlameFlicker 0.52s ease-in-out 0.15s infinite alternate;}' +
      '#ww-xmas-fireplace .ww-flame-3{transform-origin:50% 100%;animation:wwFlameFlicker 0.78s ease-in-out 0.3s infinite alternate;}' +
      '@keyframes wwFlameFlicker{0%{transform:scaleY(0.92) scaleX(1.03) skewX(-2deg);opacity:0.9;}100%{transform:scaleY(1.12) scaleX(0.95) skewX(2.5deg);opacity:1;}}' +
      /* Index: Interactive Hanging Christmas Baubles */
      '#ww-xmas-ornaments{position:absolute;top:0;right:20px;z-index:25;display:flex;align-items:flex-start;gap:14px;pointer-events:none;}' +
      '.ww-orn{pointer-events:auto;cursor:pointer;display:flex;flex-direction:column;align-items:center;transform-origin:top center;transition:filter 0.2s ease;}' +
      '.ww-orn:hover{filter:brightness(1.35);}' +
      '.ww-orn-str{width:1.5px;background:linear-gradient(180deg,rgba(255,215,100,0.8),rgba(255,215,100,0.35));}' +
      '.ww-orn-cap{width:8px;height:5px;background:linear-gradient(90deg,#ffd166,#b8860b);border-radius:2px 2px 0 0;}' +
      '.ww-orn-ball{border-radius:50%;position:relative;box-shadow:inset -4px -5px 10px rgba(0,0,0,0.45),inset 3px 3px 6px rgba(255,255,255,0.45),0 6px 18px rgba(0,0,0,0.45);}' +
      '@keyframes wwOrnSwing{0%{transform:rotate(0deg);}20%{transform:rotate(18deg);}42%{transform:rotate(-14deg);}62%{transform:rotate(9deg);}80%{transform:rotate(-4deg);}100%{transform:rotate(0deg);}}' +
      '.ww-orn.swinging{animation:wwOrnSwing 1.45s cubic-bezier(0.36,0.07,0.19,0.97);}';
    document.head.appendChild(css);

    // 2. Snowfall + Roof + Icicles + Embers Canvas
    var canvas = document.createElement('canvas');
    canvas.id = 'ww-xmas-canvas';
    document.body.appendChild(canvas);
    var ctx = canvas.getContext('2d');

    function refreshLayoutMetrics() {
      var hdrEl = document.querySelector('header');
      state.cachedClipTop = hdrEl ? Math.max(0, Math.ceil(hdrEl.getBoundingClientRect().bottom)) : 0;
      state.cachedShellRect = getShellRect();
      var fpEl = document.getElementById('ww-xmas-fireplace');
      state.cachedFpRect = fpEl ? fpEl.getBoundingClientRect() : null;
    }

    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      refreshLayoutMetrics();
    }
    resize();
    state.onResize = resize;
    state.onScroll = refreshLayoutMetrics;
    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('scroll', refreshLayoutMetrics, { passive: true });

    var baseFlakeCount = isMobile ? 36 : 125;
    for (var i = 0; i < baseFlakeCount; i++) {
      state.flakes.push(makeFlake(canvas.width, canvas.height, false, false));
    }

    if (isWatch) {
      // Interactive roof hitbox strip spanning both above AND slightly below the player's top snowline
      // so the iframe doesn't swallow mouse movement when brushing snow or snapping icicles!
      var roofHitbox = document.createElement('div');
      roofHitbox.id = 'ww-xmas-roof-hitbox';
      roofHitbox.title = 'Swipe to brush snow or snap icicles!';
      document.body.appendChild(roofHitbox);

      // Cozy Animated Fireplace at the bottom of the watch page (real source of rising embers!)
      var fp = document.createElement('div');
      fp.id = 'ww-xmas-fireplace';
      fp.title = 'Click to stoke the fire!';
      fp.innerHTML =
        '<div style="position:relative;display:inline-block;width:100%;max-width:380px;' + (isMobile ? '' : 'filter:drop-shadow(0 -8px 28px rgba(255,105,35,0.35));') + '">' +
          '<svg viewBox="0 0 360 155" width="100%" height="auto" fill="none" xmlns="http://www.w3.org/2000/svg">' +
            '<defs>' +
              '<radialGradient id="wwFireGlow" cx="50%" cy="75%" r="55%"><stop offset="0%" stop-color="#ffae34" stop-opacity="0.72"/><stop offset="55%" stop-color="#ff4d1a" stop-opacity="0.28"/><stop offset="100%" stop-color="#ff4d1a" stop-opacity="0"/></radialGradient>' +
              '<linearGradient id="wwMantel" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#5c3420"/><stop offset="100%" stop-color="#331a0e"/></linearGradient>' +
              '<linearGradient id="wwBrick" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#4a1f1b"/><stop offset="100%" stop-color="#27100e"/></linearGradient>' +
            '</defs>' +
            /* Ambient glow behind flames */
            '<ellipse cx="180" cy="112" rx="115" ry="62" fill="url(#wwFireGlow)"/>' +
            /* Brick Chimney & Sides */
            '<rect x="44" y="34" width="272" height="118" rx="8" fill="url(#wwBrick)" stroke="#692f29" stroke-width="1.5"/>' +
            /* Brick texture lines */
            '<path d="M44 58 H316 M44 82 H102 M258 82 H316 M44 106 H102 M258 106 H316 M44 130 H102 M258 130 H316" stroke="#220c0a" stroke-width="1.5" opacity="0.6"/>' +
            /* Wooden Mantelpiece + Snow Garland */
            '<rect x="26" y="20" width="308" height="18" rx="6" fill="url(#wwMantel)" stroke="#824d31" stroke-width="1.5"/>' +
            '<path d="M36 22 Q90 30 140 21 Q185 29 235 21 Q285 29 324 22" stroke="#2d6a4f" stroke-width="5" stroke-linecap="round"/>' +
            '<circle cx="92" cy="25" r="3" fill="#ff3b5c"/><circle cx="180" cy="25" r="3" fill="#ffd166"/><circle cx="268" cy="25" r="3" fill="#ff3b5c"/>' +
            /* Hanging Stockings */
            '<path d="M72 34 L72 52 Q72 58 65 59 Q60 59 61 54 Q62 50 67 49 L67 34 Z" fill="#e63946"/><rect x="65" y="32" width="9" height="4" rx="1.5" fill="#fff"/>' +
            '<path d="M288 34 L288 52 Q288 58 295 59 Q300 59 299 54 Q298 50 293 49 L293 34 Z" fill="#2d9d5e"/><rect x="286" y="32" width="9" height="4" rx="1.5" fill="#fff"/>' +
            /* Dark Firebox Opening */
            '<path d="M104 152 L104 78 Q104 58 124 58 L236 58 Q256 58 256 78 L256 152 Z" fill="#0d0605" stroke="#1e0d0b" stroke-width="2"/>' +
            '<ellipse cx="180" cy="126" rx="64" ry="34" fill="url(#wwFireGlow)"/>' +
            /* Glowing Firewood Logs */
            '<rect x="128" y="132" width="104" height="12" rx="6" fill="#4a2511" transform="rotate(-5 180 138)"/>' +
            '<rect x="132" y="134" width="96" height="11" rx="5.5" fill="#3a1b0c" transform="rotate(6 180 139)"/>' +
            '<ellipse cx="180" cy="140" rx="44" ry="6" fill="#ff6b1a" opacity="0.55"/>' +
            /* Animated Flickering Flames */
            '<path class="ww-flame" d="M180 74 C198 96 212 114 204 136 C198 145 162 145 156 136 C148 114 162 96 180 74 Z" fill="#ff5400"/>' +
            '<path class="ww-flame-2" d="M156 96 C168 110 174 124 168 138 C162 144 146 142 143 134 C139 122 146 108 156 96 Z" fill="#ff7b00"/>' +
            '<path class="ww-flame-3" d="M204 94 C216 108 220 122 214 136 C209 144 193 142 190 134 C187 122 194 108 204 94 Z" fill="#ff6d00"/>' +
            '<path class="ww-flame-2" d="M180 92 C192 108 197 122 192 136 C188 142 172 142 168 136 C163 122 168 108 180 92 Z" fill="#ffbe0b"/>' +
            '<path class="ww-flame" d="M180 108 C186 118 188 128 185 136 C182 139 178 139 175 136 C172 128 174 118 180 108 Z" fill="#fff3b0"/>' +
            /* Stone Hearth Base */
            '<rect x="30" y="146" width="300" height="9" rx="4" fill="#2c2a30" stroke="#44414a" stroke-width="1"/>' +
          '</svg>' +
        '</div>';
      var stokeTimer = 0;
      fp.addEventListener('click', function(e) {
        e.stopPropagation();
        playFireStokeSound();
        fp.classList.add('is-stoked');
        clearTimeout(stokeTimer);
        stokeTimer = setTimeout(function() { fp.classList.remove('is-stoked'); }, 1700);
        var r = fp.getBoundingClientRect();
        var cx = r.left + r.width * 0.5;
        var cy = r.top + r.height * 0.72;
        spawnBurst(cx, cy, 42, ['#FFF3B0', '#FFD764', '#FF9F1C', '#FF5400', '#FF3B5C']);
        state.rings.push({ x: cx, y: cy, r: 14, maxR: 170, life: 1, color: '#FFB347' });
        state.rings.push({ x: cx, y: cy, r: 6, maxR: 120, life: 0.9, color: '#FF5400' });
        var emCount = isMobile ? 28 : 68;
        for (var k = 0; k < emCount; k++) {
          state.embers.push({
            x: cx + (Math.random() - 0.5) * 120,
            y: cy + (Math.random() - 0.5) * 20,
            r: 1.4 + Math.random() * 3.0,
            vy: -(1.4 + Math.random() * 3.2),
            vx: (Math.random() - 0.5) * 2.4,
            life: 0.85 + Math.random() * 0.55,
            extra: true
          });
        }
      });
      var watchMain = document.querySelector('main') || document.body;
      watchMain.appendChild(fp);

      for (var em = 0; em < (isMobile ? 10 : 28); em++) {
        state.embers.push({
          x: canvas.width * 0.5 + (Math.random() - 0.5) * 110,
          y: canvas.height - Math.random() * 200,
          r: 1.2 + Math.random() * 2.3,
          vy: -(0.55 + Math.random() * 1.15),
          vx: (Math.random() - 0.5) * 0.55,
          life: Math.random()
        });
      }
    }

    function spawnBurst(x, y, count, colors) {
      var palette = colors || ['#FFD764', '#FF3B5C', '#3BFF85', '#FFFFFF', '#7CE8FF'];
      var n = isMobile ? Math.max(4, Math.ceil(count * 0.55)) : count;
      for (var k = 0; k < n; k++) {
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

    function breakIcicleAt(icl, ix, baseY, swipeVX) {
      if (icl.len < 8) return;
      playIceBreakSound();
      state.fallingIcicles.push({
        x: ix,
        y: baseY,
        w: icl.w,
        len: icl.len,
        vx: (swipeVX ? swipeVX * 0.18 : (Math.random() - 0.5) * 2.2),
        vy: 1.2 + Math.random() * 1.6,
        rot: 0,
        vrot: (Math.random() - 0.5) * 0.24,
        alpha: 1
      });
      spawnBurst(ix, baseY + icl.len * 0.4, 14, ['#FFFFFF', '#C8EEFF', '#8EE3FF']);
      icl.len = 2; // Slowly regrows from 2px!
    }

    function triggerSantaBlizzard(originX, originY) {
      playJingleBellsPhrase();
      spawnBurst(originX, originY, 55);
      state.rings.push({ x: originX, y: originY, r: 12, maxR: 190, life: 1 });
      state.blizzard = true;

      var extraCount = isMobile ? 70 : 240;
      for (var n = 0; n < extraCount; n++) {
        if (state.flakes.length < baseFlakeCount + extraCount + 40) {
          state.flakes.push(makeFlake(canvas.width, canvas.height, true, true));
        }
      }

      clearTimeout(state.blizzardTimer);
      state.blizzardTimer = setTimeout(function() {
        if (xmasState) xmasState.blizzard = false;
      }, 7500);
    }

    function getShellRect() {
      if (!isWatch) return null;
      if (document.fullscreenElement || document.webkitFullscreenElement) return null;
      var shellEl = document.querySelector('.ww-player-shell');
      if (!shellEl) return null;
      var sr = shellEl.getBoundingClientRect();
      if (sr.width > 120 && sr.bottom > 0 && sr.top < canvas.height) return sr;
      return null;
    }

    function handleSlidePos(cx, cy, isTouchSlide) {
      state.mouseActive = true;
      if (state.prevMouseX > -9000) {
        state.mouseVX = Math.max(-36, Math.min(36, cx - state.prevMouseX));
        state.mouseVY = Math.max(-36, Math.min(36, cy - state.prevMouseY));
      }
      state.prevMouseX = cx;
      state.prevMouseY = cy;
      state.mouseX = cx;
      state.mouseY = cy;

      var speed = Math.abs(state.mouseVX) + Math.abs(state.mouseVY);
      if (speed > 4 && Math.random() < (state.blizzard ? 0.65 : 0.4)) {
        state.sparks.push({
          x: cx + (Math.random() - 0.5) * 14,
          y: cy + (Math.random() - 0.5) * 14,
          vx: state.mouseVX * 0.16 + (Math.random() - 0.5) * 0.8,
          vy: state.mouseVY * 0.16 + (Math.random() - 0.5) * 0.8,
          r: 1.4 + Math.random() * 1.8,
          color: Math.random() < 0.35 ? '#FFD764' : '#D8F3FF',
          life: 0.8,
          decay: 0.035
        });
      }

      // Slide-to-interact on touch: glide across top bulbs or hanging ornaments to trigger them!
      if (isTouchSlide) {
        var hit = document.elementFromPoint(cx, cy);
        if (hit) {
          var bulbWrap = hit.closest ? hit.closest('.ww-bulb-wrap') : null;
          if (bulbWrap && bulbWrap !== state._lastSlideEl && typeof bulbWrap.__wwTrigger === 'function') {
            state._lastSlideEl = bulbWrap;
            bulbWrap.__wwTrigger();
          } else {
            var ornEl = hit.closest ? hit.closest('.ww-orn') : null;
            if (ornEl && ornEl !== state._lastSlideEl && typeof ornEl.__wwTrigger === 'function') {
              state._lastSlideEl = ornEl;
              ornEl.__wwTrigger();
            } else if (!bulbWrap && !ornEl) {
              state._lastSlideEl = null;
            }
          }
        }
      }

      // Fast swipe snaps icicles!
      if (isWatch && speed > 10) {
        var sr = state.cachedShellRect || getShellRect();
        if (sr && cy >= sr.top - 6 && cy <= sr.top + 46) {
          var leftX = sr.left + 4;
          var spanW = Math.max(10, sr.width - 8);
          for (var i = 0; i < state.roofIcicles.length; i++) {
            var icl = state.roofIcicles[i];
            var ix = leftX + icl.u * spanW;
            if (icl.len > 10 && Math.abs(cx - ix) < 16 && cy <= sr.top + icl.len + 10) {
              breakIcicleAt(icl, ix, sr.top + 3, state.mouseVX);
            }
          }
        }
      }
    }

    state.onMove = function(e) {
      if (e.pointerType === 'touch') return; // handled smoothly by passive touchmove
      handleSlidePos(e.clientX, e.clientY, false);
    };
    state.onTouchMove = function(e) {
      if (!e.touches || !e.touches.length) return;
      var t0 = e.touches[0];
      handleSlidePos(t0.clientX, t0.clientY, true);
    };
    state.onLeave = function() {
      state.mouseActive = false;
      state.mouseX = -9999;
      state.mouseY = -9999;
    };
    state.onClick = function(e) {
      // Check if clicking an icicle to snap it off!
      if (isWatch) {
        var sr = state.cachedShellRect || getShellRect();
        if (sr && e.clientY >= sr.top - 8 && e.clientY <= sr.top + 48) {
          var leftX = sr.left + 4;
          var spanW = Math.max(10, sr.width - 8);
          for (var icIdx = 0; icIdx < state.roofIcicles.length; icIdx++) {
            var icl = state.roofIcicles[icIdx];
            var ix = leftX + icl.u * spanW;
            if (icl.len > 8 && Math.abs(e.clientX - ix) < 18 && e.clientY <= sr.top + icl.len + 14) {
              breakIcicleAt(icl, ix, sr.top + 3, 0);
            }
          }
        }
      }

      // Smaller, subtler click-only sparkle pop
      spawnBurst(e.clientX, e.clientY, 8);
      state.rings.push({ x: e.clientX, y: e.clientY, r: 5, maxR: 48, life: 0.72 });
      var blastRad = state.blizzard ? 170 : 115;
      var blastPow = state.blizzard ? 11 : 6;
      for (var i = 0; i < state.flakes.length; i++) {
        var f = state.flakes[i];
        var dx = f.x - e.clientX;
        var dy = f.y - e.clientY;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d < blastRad && d > 1) {
          var impulse = ((blastRad - d) / blastRad) * blastPow;
          f.pushX += (dx / d) * impulse;
          f.pushY += (dy / d) * impulse;
        }
      }
    };
    state.onUp = function(e) {
      if (!e || e.type === 'touchend' || e.type === 'touchcancel' || e.pointerType === 'touch') {
        state.mouseActive = false;
        state.mouseX = -9999;
        state.mouseY = -9999;
        state.prevMouseX = -9999;
        state.prevMouseY = -9999;
        state._lastSlideEl = null;
      }
    };
    window.addEventListener('pointermove', state.onMove, { passive: true });
    window.addEventListener('touchmove', state.onTouchMove, { passive: true });
    window.addEventListener('pointerup', state.onUp, { passive: true });
    window.addEventListener('pointercancel', state.onUp, { passive: true });
    window.addEventListener('touchend', state.onUp, { passive: true });
    window.addEventListener('touchcancel', state.onUp, { passive: true });
    window.addEventListener('pointerleave', state.onLeave, { passive: true });
    window.addEventListener('click', state.onClick, { passive: true });

    // 3. Lightable Top Christmas Lights — every click lights a bulb & plays the next note of Jingle Bells!
    var lights = document.createElement('div');
    lights.id = 'ww-xmas-lights';
    var bulbColors = [
      { c: '#FF3B5C', glow: 'rgba(255,59,92,0.95)' },
      { c: '#FFD764', glow: 'rgba(255,215,100,0.95)' },
      { c: '#2EE676', glow: 'rgba(46,230,118,0.95)' },
      { c: '#5CE1FF', glow: 'rgba(92,225,255,0.95)' },
      { c: '#FF7AD9', glow: 'rgba(255,122,217,0.95)' }
    ];
    var bulbCount = isMobile ? 10 : 22;
    for (var b = 0; b < bulbCount; b++) {
      (function(idx) {
        var info = bulbColors[idx % bulbColors.length];
        var wrap = document.createElement('div');
        wrap.className = 'ww-bulb-wrap';
        wrap.title = 'Click to light up & play Jingle Bells!';
        var cap = document.createElement('div');
        cap.className = 'ww-bulb-cap';
        var bulb = document.createElement('div');
        bulb.className = 'ww-bulb';
        bulb.style.background = info.c;
        bulb.style.animationDelay = (idx * 0.17) + 's';
        wrap.appendChild(cap);
        wrap.appendChild(bulb);
        var triggerBulb = function(ev) {
          if (ev) ev.stopPropagation();
          bulb.classList.add('is-lit', 'is-flash');
          bulb.style.boxShadow = '0 0 14px ' + info.glow + ', 0 0 5px #fff';
          setTimeout(function() { bulb.classList.remove('is-flash'); }, 180);

          var note = JINGLE_MELODY[state.jingleIdx % JINGLE_MELODY.length];
          state.jingleIdx = (state.jingleIdx + 1) % JINGLE_MELODY.length;
          playFestiveChime(note, 0.34);

          var rect = bulb.getBoundingClientRect();
          spawnBurst(rect.left + rect.width / 2, rect.top + rect.height / 2, 10, [info.c, '#FFFFFF', '#FFD764']);
        };
        wrap.__wwTrigger = triggerBulb;
        wrap.addEventListener('click', triggerBulb);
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

    // 5. INDEX-ONLY: Hero Frost + Interactive Hanging Ornaments (Aurora removed)
    if (isIndex) {
      var heroCard = document.getElementById('heroCard');
      if (heroCard) {
        var frost = document.createElement('div');
        frost.id = 'ww-xmas-hero-frost';
        heroCard.appendChild(frost);

        var ornWrap = document.createElement('div');
        ornWrap.id = 'ww-xmas-ornaments';
        if (isMobile) { ornWrap.style.right = '12px'; ornWrap.style.gap = '9px'; }
        var ornList = [
          { len: isMobile ? 22 : 34, size: isMobile ? 18 : 22, bg: 'radial-gradient(circle at 32% 28%,#ff8fa3,#ff3b5c 55%,#8f1027)', glow: 'rgba(255,59,92,0.55)', note: 587.33 },
          { len: isMobile ? 38 : 56, size: isMobile ? 20 : 26, bg: 'radial-gradient(circle at 32% 28%,#fff3b0,#ffd166 55%,#b87d0b)', glow: 'rgba(255,209,102,0.65)', note: 783.99 },
          { len: isMobile ? 18 : 26, size: isMobile ? 16 : 20, bg: 'radial-gradient(circle at 32% 28%,#9ef7c2,#2ee676 55%,#12733b)', glow: 'rgba(46,230,118,0.55)', note: 659.25 },
          { len: isMobile ? 30 : 46, size: isMobile ? 18 : 22, bg: 'radial-gradient(circle at 32% 28%,#caf0f8,#4cc9f0 55%,#145c82)', glow: 'rgba(76,201,240,0.55)', note: 880.00 }
        ];
        ornList.forEach(function(o) {
          var item = document.createElement('div');
          item.className = 'ww-orn';
          item.title = 'Tap to swing & chime!';
          item.innerHTML =
            '<div class="ww-orn-str" style="height:' + o.len + 'px;"></div>' +
            '<div class="ww-orn-cap"></div>' +
            '<div class="ww-orn-ball" style="width:' + o.size + 'px;height:' + o.size + 'px;background:' + o.bg + ';box-shadow:inset -4px -5px 10px rgba(0,0,0,0.45),inset 3px 3px 6px rgba(255,255,255,0.45),0 0 14px ' + o.glow + ';"></div>';
          var swingIt = function(ev, burst) {
            if (ev) ev.stopPropagation();
            item.classList.remove('swinging');
            void item.offsetWidth;
            item.classList.add('swinging');
            playFestiveChime(o.note, 0.42);
            var br = item.lastElementChild.getBoundingClientRect();
            spawnBurst(br.left + br.width / 2, br.top + br.height / 2, burst ? 20 : 8, ['#FFFFFF', '#FFD764', o.glow.replace('0.55', '1').replace('0.65', '1')]);
          };
          item.__wwTrigger = function() { swingIt(null, false); };
          if (!isMobile) item.addEventListener('mouseenter', function(e) { swingIt(e, false); });
          item.addEventListener('click', function(e) { swingIt(e, true); });
          ornWrap.appendChild(item);
        });
        heroCard.appendChild(ornWrap);
      }
    }

    // 6. Custom Animated SVG Santa Sleigh (Click to unleash a massive Blizzard!)
    var santa = document.createElement('div');
    santa.id = 'ww-xmas-santa';
    santa.title = 'Click Santa to unleash a Blizzard!';
    santa.innerHTML = isMobile ? SANTA_SVG.replace('width="168" height="54"', 'width="126" height="40"') : SANTA_SVG;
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
      if (document.hidden) {
        state.raf = requestAnimationFrame(tick);
        return;
      }
      state.frameTick++;
      // Cap mobile canvas at ~30fps so scrolling, touch gestures, and video decoding stay silky smooth
      if (isMobile && (state.frameTick & 1) === 1) {
        state.raf = requestAnimationFrame(tick);
        return;
      }
      if ((state.frameTick % (isMobile ? 16 : 6)) === 0) {
        refreshLayoutMetrics();
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Clip canvas strictly below the sticky top header so snow never bleeds through its backdrop blur
      var clipTop = state.cachedClipTop || 0;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, clipTop, canvas.width, Math.max(0, canvas.height - clipTop));
      ctx.clip();

      state.mouseVX *= 0.88;
      state.mouseVY *= 0.88;

      // Blizzard wintry vignette shimmer
      var targetBlizz = state.blizzard ? 1 : 0;
      state.blizzardAlpha += (targetBlizz - state.blizzardAlpha) * 0.04;
      if (state.blizzardAlpha > 0.01) {
        var vig = ctx.createRadialGradient(canvas.width / 2, canvas.height / 2, canvas.width * 0.25, canvas.width / 2, canvas.height / 2, canvas.width * 0.75);
        vig.addColorStop(0, 'rgba(200, 238, 255, 0)');
        vig.addColorStop(1, 'rgba(185, 232, 255, ' + (state.blizzardAlpha * 0.18).toFixed(3) + ')');
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      // Glowing frost aura around active cursor (desktop only — avoids heavy per-frame radial gradient on mobile)
      if (!isMobile && state.mouseActive && state.mouseX > -9000) {
        var auraR = state.blizzard ? 230 : 150;
        var auraA = state.blizzard ? 0.22 : 0.14;
        var grad = ctx.createRadialGradient(state.mouseX, state.mouseY, 4, state.mouseX, state.mouseY, auraR);
        grad.addColorStop(0, 'rgba(215, 248, 255, ' + auraA + ')');
        grad.addColorStop(0.5, 'rgba(140, 220, 255, ' + (auraA * 0.35).toFixed(3) + ')');
        grad.addColorStop(1, 'rgba(140, 220, 255, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(state.mouseX, state.mouseY, auraR, 0, Math.PI * 2);
        ctx.fill();
      }

      var shellRect = state.cachedShellRect;
      var speedMul = state.blizzard ? 2.4 : 1.0;
      var windX = state.blizzard ? 3.8 : 0.25;

      // Cursor interaction gets MUCH stronger during Blizzard!
      var cursorRad = state.blizzard ? 290 : 185;
      var cursorRadSq = cursorRad * cursorRad;
      var pushMul = state.blizzard ? 2.25 : 1.0;

      // Update & draw snowflakes
      for (var i = state.flakes.length - 1; i >= 0; i--) {
        var f = state.flakes[i];
        f.wobble += f.wobbleSpeed * speedMul;
        f.rot += f.rotSpeed;

        var dx = f.x - state.mouseX;
        var dy = f.y - state.mouseY;
        var distSq = dx * dx + dy * dy;
        if (distSq < cursorRadSq && distSq > 1) {
          var dist = Math.sqrt(distSq);
          var falloff = (cursorRad - dist) / cursorRad;
          var nx = dx / dist;
          var ny = dy / dist;
          f.pushX += ((nx * 1.3 - ny * 0.75) * falloff * pushMul) + state.mouseVX * falloff * (state.blizzard ? 0.38 : 0.2);
          f.pushY += ((ny * 1.3 + nx * 0.75) * falloff * pushMul) + state.mouseVY * falloff * (state.blizzard ? 0.38 : 0.2);
        }

        f.pushX *= state.blizzard ? 0.94 : 0.92;
        f.pushY *= state.blizzard ? 0.94 : 0.92;

        f.x += f.vx + Math.sin(f.wobble) * 0.75 + windX + f.pushX;
        f.y += f.vy * speedMul + f.pushY;

        // Snow lands and builds up ALL THE WAY across the top of the video player!
        if (shellRect && f.x >= shellRect.left + 4 && f.x <= shellRect.right - 4) {
          var u = (f.x - (shellRect.left + 4)) / Math.max(10, shellRect.width - 8);
          var bin = Math.max(0, Math.min(ROOF_BINS - 1, Math.floor(u * ROOF_BINS)));
          var roofTopY = shellRect.top + 3 - state.roofHeights[bin];
          if (f.y >= roofTopY && f.y <= shellRect.top + 26 && f.vy > 0) {
            var maxPile = state.blizzard ? 42 : 30;
            var add = (state.blizzard ? 0.75 : 0.38) * (f.r * 0.38);
            for (var nb = -3; nb <= 3; nb++) {
              var bi = bin + nb;
              if (bi >= 0 && bi < ROOF_BINS) {
                var wgt = Math.max(0.15, 1 - Math.abs(nb) * 0.26);
                var tNorm = bi / (ROOF_BINS - 1);
                var softCap = Math.min(1, Math.min(tNorm * 16, (1 - tNorm) * 16));
                state.roofHeights[bi] = Math.min(maxPile * (0.25 + 0.75 * softCap), state.roofHeights[bi] + add * wgt);
              }
            }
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

        var alpha = f.alpha;
        if (shellRect && f.x > shellRect.left && f.x < shellRect.right && f.y > shellRect.top && f.y < shellRect.bottom) {
          alpha *= 0.14;
        }

        if (f.crystal && !isMobile) {
          ctx.globalAlpha = alpha;
          drawSnowCrystal(ctx, f.x, f.y, f.r * 1.25, f.rot);
        } else {
          ctx.globalAlpha = alpha;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      // Render the full-width 3D Snow Roof + Large Breakable Icicles on top of .ww-player-shell!
      var roofHitboxEl = document.getElementById('ww-xmas-roof-hitbox');
      if (shellRect) {
        var leftX = shellRect.left + 4;
        var rightX = shellRect.right - 4;
        var spanW = Math.max(10, rightX - leftX);
        var baseY = shellRect.top + 4;

        // Position transparent brush hitbox from 36px ABOVE the top border to 30px BELOW it
        // so brushing works effortlessly from both top AND bottom without the iframe stealing pointermove!
        if (roofHitboxEl) {
          roofHitboxEl.style.display = 'block';
          roofHitboxEl.style.left = leftX + 'px';
          roofHitboxEl.style.top = (shellRect.top - 36) + 'px';
          roofHitboxEl.style.width = spanW + 'px';
          roofHitboxEl.style.height = '66px';
        }

        // Brush snow off from above OR below + play snow-brush sound + fling snow clumps!
        if (state.mouseActive && state.mouseX >= leftX && state.mouseX <= rightX && state.mouseY >= (baseY - 46) && state.mouseY <= (baseY + 34)) {
          var mu = (state.mouseX - leftX) / spanW;
          var mBin = Math.floor(mu * ROOF_BINS);
          var brushedAmount = 0;
          for (var kb = -4; kb <= 4; kb++) {
            var idxB = mBin + kb;
            if (idxB >= 0 && idxB < ROOF_BINS && state.roofHeights[idxB] > 2.2) {
              var cut = (1 - Math.abs(kb) / 5) * 2.1;
              state.roofHeights[idxB] = Math.max(1.8, state.roofHeights[idxB] - cut);
              brushedAmount += cut;
            }
          }
          if (brushedAmount > 0.6) {
            playSnowBrushSound(Math.min(1, brushedAmount / 8));
            for (var sp = 0; sp < 4; sp++) {
              state.sparks.push({
                x: state.mouseX + (Math.random() - 0.5) * 22,
                y: baseY - (state.roofHeights[Math.max(0, Math.min(ROOF_BINS - 1, mBin))] || 4),
                vx: state.mouseVX * 0.25 + (Math.random() - 0.5) * 3.2,
                vy: -1.5 - Math.random() * 2.8,
                r: 2.2 + Math.random() * 2.6,
                color: sp % 2 === 0 ? '#FFFFFF' : '#D9F2FF',
                life: 0.95,
                decay: 0.025
              });
            }
          }
        }

        // Smooth diffusion for natural, pillowy snowdrifts
        for (var sm = 1; sm < ROOF_BINS - 1; sm++) {
          state.roofHeights[sm] = state.roofHeights[sm] * 0.95 + (state.roofHeights[sm - 1] + state.roofHeights[sm + 1]) * 0.025;
        }

        // Draw large, glossy crystal icicles hanging from the roof eaves (no per-icicle gradient alloc on mobile)
        ctx.fillStyle = 'rgba(205, 240, 255, 0.82)';
        for (var icIdx = 0; icIdx < state.roofIcicles.length; icIdx++) {
          var icl = state.roofIcicles[icIdx];
          if (icl.len < icl.maxLen) icl.len += state.blizzard ? 0.09 : 0.015;
          var ix = leftX + icl.u * spanW;
          if (!isMobile) {
            var ig = ctx.createLinearGradient(ix - icl.w, baseY, ix + icl.w, baseY + icl.len);
            ig.addColorStop(0, 'rgba(245, 252, 255, 0.94)');
            ig.addColorStop(0.55, 'rgba(180, 232, 255, 0.78)');
            ig.addColorStop(1, 'rgba(130, 210, 255, 0.28)');
            ctx.fillStyle = ig;
          }
          ctx.beginPath();
          ctx.moveTo(ix - icl.w, baseY - 1);
          ctx.lineTo(ix + icl.w, baseY - 1);
          ctx.lineTo(ix + icl.w * 0.18, baseY + icl.len * 0.65);
          ctx.lineTo(ix, baseY + icl.len);
          ctx.lineTo(ix - icl.w * 0.22, baseY + icl.len * 0.65);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(ix - icl.w * 0.45, baseY + 1);
          ctx.lineTo(ix - icl.w * 0.08, baseY + icl.len * 0.78);
          ctx.stroke();
        }

        // Draw smooth, pillowy 3D snowdrift roof spanning ALL THE WAY across the player
        ctx.save();
        var snowGrad = ctx.createLinearGradient(0, baseY - 40, 0, baseY + 8);
        snowGrad.addColorStop(0, '#ffffff');
        snowGrad.addColorStop(0.62, '#eef7ff');
        snowGrad.addColorStop(0.88, '#cde6fa');
        snowGrad.addColorStop(1, '#9fc7e8');
        ctx.fillStyle = snowGrad;
        if (!isMobile) {
          ctx.shadowColor = 'rgba(170, 225, 255, 0.55)';
          ctx.shadowBlur = 12;
        }

        ctx.beginPath();
        ctx.moveTo(leftX, baseY + 6);
        ctx.quadraticCurveTo(leftX, baseY - 2, leftX + 6, baseY - state.roofHeights[0]);
        for (var bi2 = 0; bi2 < ROOF_BINS - 1; bi2++) {
          var x1 = leftX + (bi2 / (ROOF_BINS - 1)) * spanW;
          var y1 = baseY - state.roofHeights[bi2];
          var x2 = leftX + ((bi2 + 1) / (ROOF_BINS - 1)) * spanW;
          var y2 = baseY - state.roofHeights[bi2 + 1];
          ctx.quadraticCurveTo(x1, y1, (x1 + x2) * 0.5, (y1 + y2) * 0.5);
        }
        ctx.lineTo(rightX - 6, baseY - state.roofHeights[ROOF_BINS - 1]);
        ctx.quadraticCurveTo(rightX, baseY - 2, rightX, baseY + 6);
        // Gentle scalloped snow-overhang lip along the bottom edge of the snowcap
        ctx.lineTo(rightX - 10, baseY + 4);
        ctx.lineTo(leftX + 10, baseY + 4);
        ctx.closePath();
        ctx.fill();

        // Crisp sunlit snow crest highlight along the top ridge
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (var bi3 = 0; bi3 < ROOF_BINS - 1; bi3++) {
          var rx1 = leftX + (bi3 / (ROOF_BINS - 1)) * spanW;
          var ry1 = baseY - state.roofHeights[bi3];
          var rx2 = leftX + ((bi3 + 1) / (ROOF_BINS - 1)) * spanW;
          var ry2 = baseY - state.roofHeights[bi3 + 1];
          if (bi3 === 0) ctx.moveTo(rx1, ry1);
          ctx.quadraticCurveTo(rx1, ry1, (rx1 + rx2) * 0.5, (ry1 + ry2) * 0.5);
        }
        ctx.stroke();
        ctx.restore();
      } else if (roofHitboxEl) {
        roofHitboxEl.style.display = 'none';
      }

      // Render tumbling broken icicles!
      for (var fi = state.fallingIcicles.length - 1; fi >= 0; fi--) {
        var fic = state.fallingIcicles[fi];
        fic.x += fic.vx;
        fic.y += fic.vy;
        fic.vy += 0.32;
        fic.rot += fic.vrot;
        fic.alpha -= 0.014;
        if (fic.alpha <= 0 || fic.y > canvas.height + 50) {
          state.fallingIcicles.splice(fi, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = Math.max(0, fic.alpha);
        ctx.translate(fic.x, fic.y);
        ctx.rotate(fic.rot);
        ctx.fillStyle = 'rgba(210, 242, 255, 0.92)';
        ctx.beginPath();
        ctx.moveTo(-fic.w, -fic.len * 0.4);
        ctx.lineTo(fic.w, -fic.len * 0.4);
        ctx.lineTo(0, fic.len * 0.6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Watch-only rising cozy embers spawned directly from the bottom fireplace!
      if (isWatch && state.embers.length) {
        var fpRect = state.cachedFpRect;
        var fpVisible = Boolean(fpRect && fpRect.width > 0 && fpRect.top < canvas.height + 60 && fpRect.bottom > -40);
        for (var eIdx = state.embers.length - 1; eIdx >= 0; eIdx--) {
          var em = state.embers[eIdx];
          em.x += em.vx + Math.sin(em.y * 0.035) * 0.45;
          em.y += em.vy;
          em.life -= 0.0065;
          if (em.life <= 0) {
            if (em.extra) {
              state.embers.splice(eIdx, 1);
              continue;
            }
            if (fpVisible) {
              em.x = fpRect.left + fpRect.width * 0.5 + (Math.random() - 0.5) * 90;
              em.y = fpRect.top + fpRect.height * 0.72 + (Math.random() - 0.5) * 14;
              em.vy = -(0.6 + Math.random() * 1.2);
              em.vx = (Math.random() - 0.5) * 0.55;
              em.life = 0.75 + Math.random() * 0.35;
            } else {
              em.life = 0.01;
              continue;
            }
          }
          if (!fpVisible && !em.extra) continue;
          ctx.save();
          ctx.globalAlpha = Math.max(0, em.life * 0.85);
          ctx.fillStyle = em.life > 0.5 ? '#FFB347' : '#FF4E3A';
          if (!isMobile) {
            ctx.shadowColor = 'rgba(255, 110, 40, 0.85)';
            ctx.shadowBlur = 9;
          }
          ctx.beginPath();
          ctx.arc(em.x, em.y, em.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // Click shockwave rings (capped cleanly to maxR)
      for (var ri = state.rings.length - 1; ri >= 0; ri--) {
        var rg = state.rings[ri];
        rg.r += 3.6;
        rg.life -= 0.055;
        if (rg.life <= 0 || rg.r >= rg.maxR) { state.rings.splice(ri, 1); continue; }
        ctx.save();
        ctx.globalAlpha = rg.life * 0.48;
        ctx.strokeStyle = rg.color || '#D8F3FF';
        ctx.lineWidth = rg.color ? 2.4 : 1.8;
        ctx.beginPath();
        ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Update Santa Sleigh flight using GPU-only translate3d (zero layout thrash!)
      if (santaActive) {
        santaX += isMobile ? 3.8 : 2.8;
        var bob = Math.sin(santaX * 0.022) * 11;
        var tilt = Math.cos(santaX * 0.022) * 4.5;
        santa.style.transform = 'translate3d(' + santaX.toFixed(1) + 'px,' + bob.toFixed(1) + 'px,0) rotate(' + tilt.toFixed(1) + 'deg)';
        if (Math.random() < (isMobile ? 0.35 : 0.7)) {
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
          santa.style.transform = 'translate3d(-240px,0,0)';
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

      ctx.restore();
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
