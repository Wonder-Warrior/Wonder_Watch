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
    if (xmasState.flurryTimer) clearTimeout(xmasState.flurryTimer);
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
      'ww-xmas-countdown',
      'ww-xmas-hero-frost',
      'ww-xmas-logo-hat',
      'ww-xmas-watch-trim'
    ].forEach(function(id) {
      var el = document.getElementById(id);
      if (el) el.remove();
    });
    xmasState = null;
  }

  function getDaysUntilChristmas() {
    var now = new Date();
    var yr = now.getFullYear();
    var xmas = new Date(yr, 11, 25);
    if (now.getMonth() === 11 && now.getDate() === 25) return 0;
    if (now > xmas) xmas = new Date(yr + 1, 11, 25);
    return Math.ceil((xmas - now) / (1000 * 60 * 60 * 24));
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

  function mountChristmasFX() {
    if (xmasState) return;
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', mountChristmasFX, { once: true });
      return;
    }

    var isIndex = Boolean(document.getElementById('heroCard'));
    var isWatch = Boolean(document.getElementById('playerFrame'));
    var isMobile = window.innerWidth < 768;

    var state = {
      raf: 0,
      santaTimer: 0,
      flurryTimer: 0,
      flurry: false,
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
      _actx: null
    };
    xmasState = state;

    // 1. Festive CSS (including page-specific index & watch flourishes)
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
      '#ww-xmas-santa{position:fixed;top:58px;left:-200px;z-index:9992;cursor:pointer;user-select:none;font-size:22px;filter:drop-shadow(0 0 14px rgba(255,215,90,0.8));transition:transform 0.2s ease;display:flex;align-items:center;gap:4px;white-space:nowrap;}' +
      '#ww-xmas-santa:hover{transform:scale(1.2);}' +
      /* Index: Northern Lights Aurora */
      '#ww-xmas-aurora{position:fixed;top:0;left:0;right:0;height:420px;pointer-events:none;z-index:0;opacity:0.42;background:radial-gradient(ellipse 65% 50% at 20% 10%,rgba(46,230,118,0.28),transparent 70%),radial-gradient(ellipse 55% 45% at 78% 15%,rgba(255,59,92,0.25),transparent 70%),radial-gradient(ellipse 50% 40% at 50% 0%,rgba(92,225,255,0.20),transparent 65%);animation:wwAuroraShift 12s ease-in-out infinite alternate;}' +
      '@keyframes wwAuroraShift{0%{transform:translateX(-3%) scaleY(1);opacity:0.35;}100%{transform:translateX(3%) scaleY(1.12);opacity:0.52;}}' +
      /* Index: Hero frosted snowcap + icicles */
      '#ww-xmas-hero-frost{position:absolute;top:0;left:0;right:0;height:14px;pointer-events:none;z-index:20;background:linear-gradient(180deg,rgba(240,250,255,0.24) 0%,rgba(200,235,255,0.06) 65%,transparent 100%);border-top:2px solid rgba(255,255,255,0.35);border-radius:1.5rem 1.5rem 0 0;}' +
      '#ww-xmas-countdown{position:absolute;top:16px;right:16px;z-index:25;padding:6px 12px;border-radius:9999px;background:rgba(10,23,17,0.82);border:1px solid rgba(255,215,100,0.42);backdrop-filter:blur(12px);color:#ffe7a0;font-family:"Outfit",sans-serif;font-size:11px;font-weight:800;letter-spacing:0.04em;cursor:pointer;display:inline-flex;align-items:center;gap:6px;box-shadow:0 8px 24px rgba(0,0,0,0.45),0 0 16px rgba(255,59,92,0.22);transition:transform 0.2s ease,border-color 0.2s ease;}' +
      '#ww-xmas-countdown:hover{transform:scale(1.06);border-color:rgba(255,215,100,0.85);}' +
      /* Index: Frosty anime card hover */
      '.group:hover{border-color:rgba(255,215,120,0.45) !important;}' +
      /* Watch: Cozy Fireside Theater Glow around player */
      '.ww-player-shell{box-shadow:0 0 48px -8px rgba(255,95,55,0.35),0 0 90px -20px rgba(255,59,92,0.28),0 24px 60px rgba(0,0,0,0.85) !important;border-color:rgba(255,140,90,0.35) !important;animation:wwFiresideGlow 4.5s ease-in-out infinite alternate;}' +
      '@keyframes wwFiresideGlow{0%{box-shadow:0 0 42px -8px rgba(255,95,55,0.28),0 0 80px -20px rgba(255,59,92,0.22),0 24px 60px rgba(0,0,0,0.85);}100%{box-shadow:0 0 58px -6px rgba(255,140,65,0.44),0 0 105px -16px rgba(255,59,92,0.34),0 24px 60px rgba(0,0,0,0.85);}}' +
      '#ww-xmas-watch-trim{position:absolute;top:0;left:0;right:0;height:12px;pointer-events:none;z-index:15;background:linear-gradient(180deg,rgba(255,245,235,0.18),transparent);border-top:1.5px solid rgba(255,215,130,0.32);border-radius:1.5rem 1.5rem 0 0;}';
    document.head.appendChild(css);

    // 2. Prominent Interactive Snowfall + Cursor Wake Canvas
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

    // Denser, bolder snowflakes with springy cursor-push velocities (pushX/pushY)
    var flakeCount = isMobile ? 65 : 135;
    for (var i = 0; i < flakeCount; i++) {
      var depth = Math.random(); // 0 = far, 1 = close foreground
      state.flakes.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        r: 1.8 + depth * 4.0,
        vy: 0.65 + depth * 1.45,
        vx: (Math.random() - 0.5) * 0.5,
        pushX: 0,
        pushY: 0,
        wobble: Math.random() * Math.PI * 2,
        wobbleSpeed: 0.014 + Math.random() * 0.025,
        rot: Math.random() * Math.PI,
        rotSpeed: (Math.random() - 0.5) * 0.03,
        alpha: 0.45 + depth * 0.52,
        crystal: depth > 0.65 && Math.random() < 0.55
      });
    }

    // Watch-only cozy rising fireplace embers in bottom corners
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
        var spd = 1.6 + Math.random() * 5.2;
        state.sparks.push({
          x: x,
          y: y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 1.4,
          r: 1.8 + Math.random() * 3.0,
          color: palette[k % palette.length],
          life: 1,
          decay: 0.016 + Math.random() * 0.018
        });
      }
    }

    state.onMove = function(e) {
      state.mouseActive = true;
      if (state.prevMouseX > -9000) {
        state.mouseVX = Math.max(-28, Math.min(28, e.clientX - state.prevMouseX));
        state.mouseVY = Math.max(-28, Math.min(28, e.clientY - state.prevMouseY));
      }
      state.prevMouseX = e.clientX;
      state.prevMouseY = e.clientY;
      state.mouseX = e.clientX;
      state.mouseY = e.clientY;

      // Subtle frosty stardust trail behind fast cursor movement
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
      // Push nearby snowflakes outward on click!
      for (var i = 0; i < state.flakes.length; i++) {
        var f = state.flakes[i];
        var dx = f.x - e.clientX;
        var dy = f.y - e.clientY;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d < 200 && d > 1) {
          var impulse = ((200 - d) / 200) * 11;
          f.pushX += (dx / d) * impulse;
          f.pushY += (dy / d) * impulse;
        }
      }
    };
    window.addEventListener('pointermove', state.onMove, { passive: true });
    window.addEventListener('pointerleave', state.onLeave, { passive: true });
    window.addEventListener('pointerdown', state.onClick, { passive: true });

    // 3. Interactive String of Twinkling Christmas Lights (hover/click to chime!)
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

    // 4. Playful Santa Hat perched on the header WonderWatch logo icon
    var logoBox = document.querySelector('header a[href="index.html"] > div');
    if (logoBox) {
      logoBox.style.position = 'relative';
      var hat = document.createElement('span');
      hat.id = 'ww-xmas-logo-hat';
      hat.textContent = '🎅';
      hat.style.cssText = 'position:absolute;top:-11px;left:-7px;font-size:15px;transform:rotate(-22deg);pointer-events:none;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.6));';
      logoBox.appendChild(hat);
    }

    // 5. INDEX-ONLY Unique Features: Aurora Borealis + Hero Frost + Interactive Countdown Pill
    if (isIndex) {
      var aurora = document.createElement('div');
      aurora.id = 'ww-xmas-aurora';
      document.body.insertBefore(aurora, document.body.firstChild);

      var heroCard = document.getElementById('heroCard');
      if (heroCard) {
        var frost = document.createElement('div');
        frost.id = 'ww-xmas-hero-frost';
        heroCard.appendChild(frost);

        var days = getDaysUntilChristmas();
        var pill = document.createElement('button');
        pill.id = 'ww-xmas-countdown';
        pill.type = 'button';
        pill.title = 'Click for a Christmas Snow Flurry!';
        pill.innerHTML = '<span>🎄</span><span>' + (days === 0 ? 'Merry Christmas!' : (days + (days === 1 ? ' Day' : ' Days') + ' to Christmas')) + '</span>';
        pill.addEventListener('click', function(e) {
          e.stopPropagation();
          playJingleBellsPhrase();
          var r = pill.getBoundingClientRect();
          spawnBurst(r.left + r.width / 2, r.top + r.height / 2, 42);
          state.flurry = true;
          clearTimeout(state.flurryTimer);
          state.flurryTimer = setTimeout(function() { if (xmasState) xmasState.flurry = false; }, 4500);
        });
        heroCard.appendChild(pill);
      }
    }

    // 6. WATCH-ONLY Unique Feature: Frosted Player Top Trim (fireside glow via CSS + embers on canvas)
    if (isWatch) {
      var shell = document.querySelector('.ww-player-shell');
      if (shell) {
        var trim = document.createElement('div');
        trim.id = 'ww-xmas-watch-trim';
        shell.appendChild(trim);
      }
    }

    // 7. Interactive Flying Santa Sleigh Easter Egg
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
      spawnBurst(r.left + r.width / 2, r.top + r.height / 2, 44);
    });
    document.body.appendChild(santa);
    setTimeout(launchSanta, 3500);
    state.santaTimer = setInterval(launchSanta, 38000);

    // 8. Main Animation Loop
    function tick() {
      if (!xmasState) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Decay cursor velocity smoothly
      state.mouseVX *= 0.88;
      state.mouseVY *= 0.88;

      // Subtle glowing frost aura around active cursor
      if (state.mouseActive && state.mouseX > -9000) {
        var grad = ctx.createRadialGradient(state.mouseX, state.mouseY, 4, state.mouseX, state.mouseY, 145);
        grad.addColorStop(0, 'rgba(210, 245, 255, 0.14)');
        grad.addColorStop(0.5, 'rgba(140, 220, 255, 0.05)');
        grad.addColorStop(1, 'rgba(140, 220, 255, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(state.mouseX, state.mouseY, 145, 0, Math.PI * 2);
        ctx.fill();
      }

      // On watch.html, compute player bounding box so snow dims gently over the video
      var playerRect = null;
      if (isWatch) {
        var pf = document.getElementById('playerFrame');
        if (pf) playerRect = pf.getBoundingClientRect();
      }

      var speedMul = state.flurry ? 2.6 : 1.0;
      var windX = state.flurry ? 2.4 : 0.25;

      for (var i = 0; i < state.flakes.length; i++) {
        var f = state.flakes[i];
        f.wobble += f.wobbleSpeed * speedMul;
        f.rot += f.rotSpeed;

        // Prominent cursor swirl + sweep physics (180px interactive radius!)
        var dx = f.x - state.mouseX;
        var dy = f.y - state.mouseY;
        var distSq = dx * dx + dy * dy;
        if (distSq < 32400 && distSq > 1) { // 180px radius
          var dist = Math.sqrt(distSq);
          var falloff = (180 - dist) / 180;
          // Radial push + tangential vortex swirl + cursor velocity sweep
          var nx = dx / dist;
          var ny = dy / dist;
          f.pushX += (nx * 1.15 - ny * 0.55) * falloff + state.mouseVX * falloff * 0.18;
          f.pushY += (ny * 1.15 + nx * 0.55) * falloff + state.mouseVY * falloff * 0.18;
        }

        // Smooth air drag on pushed flakes so they glide gracefully
        f.pushX *= 0.92;
        f.pushY *= 0.92;

        f.x += f.vx + Math.sin(f.wobble) * 0.7 + windX + f.pushX;
        f.y += f.vy * speedMul + f.pushY;

        if (f.y > canvas.height + 14) { f.y = -14; f.x = Math.random() * canvas.width; f.pushX = 0; f.pushY = 0; }
        if (f.y < -40) { f.y = canvas.height + 10; }
        if (f.x > canvas.width + 14) f.x = -14;
        if (f.x < -14) f.x = canvas.width + 14;

        var alpha = f.alpha;
        if (playerRect && f.x > playerRect.left && f.x < playerRect.right && f.y > playerRect.top && f.y < playerRect.bottom) {
          alpha *= 0.22; // Keep subtitles & video crisp while watching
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
        rg.r += 5.5;
        rg.life -= 0.045;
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

      // Update Santa sleigh flight + gold stardust trail
      if (santaActive) {
        santaX += isMobile ? 2.4 : 3.2;
        var bob = Math.sin(santaX * 0.03) * 8;
        santa.style.left = santaX + 'px';
        santa.style.transform = 'translateY(' + bob.toFixed(1) + 'px)';
        if (Math.random() < 0.5) {
          state.sparks.push({
            x: santaX + 12,
            y: parseFloat(santa.style.top || '60') + 14 + bob,
            vx: -0.6 - Math.random(),
            vy: (Math.random() - 0.5) * 0.8,
            r: 1.5 + Math.random() * 1.8,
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
