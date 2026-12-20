// WonderWatch — Precision Matte Low-Latency Audio Cues Engine
// Zero-queue Web Audio synthesis with interactive latencyHint and tactile, purpose-matched acoustic cues.
(function () {
  var LS_SETTINGS = 'ww_settings_v1';
  var audioCtx = null;
  var noiseBuffer = null;
  var lastCueTime = 0;
  var lastCuePriority = 0;
  var lastTypeTime = 0;

  function readAudioSettings() {
    try {
      var raw = JSON.parse(localStorage.getItem(LS_SETTINGS) || '{}');
      return {
        soundCues: raw.soundCues !== false,
        typingSounds: raw.typingSounds !== false
      };
    } catch (_) {
      return { soundCues: true, typingSounds: true };
    }
  }

  function ensureContext() {
    if (!audioCtx) {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      try {
        audioCtx = new Ctx({ latencyHint: 'interactive' });
      } catch (_) {
        audioCtx = new Ctx();
      }
      buildNoiseBuffer(audioCtx);
    }
    return audioCtx;
  }

  function buildNoiseBuffer(ctx) {
    try {
      var sr = ctx.sampleRate || 44100;
      var len = Math.max(64, Math.floor(sr * 0.025));
      var buf = ctx.createBuffer(1, len, sr);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) {
        // Pre-shaped exponential impulse decay for crisp, dry mechanical transients
        var env = Math.exp(-i / (sr * 0.0038));
        data[i] = (Math.random() * 2 - 1) * env;
      }
      noiseBuffer = buf;
    } catch (_) {
      noiseBuffer = null;
    }
  }

  // Continuously keep AudioContext awake before click/keydown handlers fire (never once-only)
  function warmAudioContext() {
    try {
      var s = readAudioSettings();
      if (!s.soundCues && !s.typingSounds) return;
      var ctx = ensureContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(function () {});
      }
    } catch (_) {}
  }

  ['pointerdown', 'touchstart', 'keydown'].forEach(function (evt) {
    window.addEventListener(evt, warmAudioContext, { capture: true, passive: true });
  });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(function () {});
    }
  });

  // --- Low-level acoustic building blocks (filtered, pop-free envelopes) ---
  function playTick(ctx, at, freq, q, peakGain, dur) {
    if (!noiseBuffer) return;
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    var filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, at);
    filter.Q.setValueAtTime(q, at);

    var gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(peakGain, at + 0.0015);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(at);
    src.stop(at + dur + 0.004);
  }

  function playTone(ctx, at, wave, fStart, fEnd, cutoff, peakGain, attack, dur) {
    var osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(fStart, at);
    if (fEnd && fEnd !== fStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, fEnd), at + dur);
    }

    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(cutoff, at);

    var gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(peakGain, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(ctx.destination);
    osc.start(at);
    osc.stop(at + dur + 0.005);
  }

  function renderCue(ctx, type) {
    var now = ctx.currentTime;

    if (type === 'type') {
      // Quiet lubricated mechanical keyswitch tap
      var fVar = 1550 + Math.random() * 320;
      playTick(ctx, now, fVar, 2.4, 0.018, 0.011);
      playTone(ctx, now, 'sine', 185, 95, 650, 0.014, 0.0015, 0.014);
      return;
    }

    if (type === 'fav') {
      // Clean matte two-step positive confirmation (A4 -> D5)
      playTone(ctx, now, 'sine', 440, 440, 1500, 0.028, 0.003, 0.028);
      playTone(ctx, now + 0.028, 'sine', 587.33, 587.33, 1650, 0.034, 0.003, 0.052);
      return;
    }

    if (type === 'unfav') {
      // Soft damped downward settle for remove / disable / off
      playTone(ctx, now, 'sine', 310, 205, 850, 0.030, 0.003, 0.044);
      return;
    }

    if (type === 'watch') {
      // Grounded cinema transport engage (warm sine fifth, zero sawtooth harshness)
      playTick(ctx, now, 1300, 1.4, 0.014, 0.014);
      playTone(ctx, now, 'sine', 220, 224, 900, 0.038, 0.005, 0.072);
      playTone(ctx, now + 0.008, 'sine', 330, 332, 1050, 0.022, 0.005, 0.068);
      return;
    }

    if (type === 'open') {
      // Tactile focus-lock for selecting a card, episode, or modal
      playTick(ctx, now, 1700, 1.6, 0.015, 0.012);
      playTone(ctx, now, 'sine', 250, 345, 1050, 0.032, 0.003, 0.042);
      return;
    }

    if (type === 'download') {
      // Crisp grounded two-tone confirm (G4 -> C5)
      playTone(ctx, now, 'sine', 392, 392, 1350, 0.028, 0.003, 0.026);
      playTone(ctx, now + 0.030, 'sine', 523.25, 523.25, 1500, 0.034, 0.003, 0.056);
      return;
    }

    if (type === 'logo') {
      // Restrained two-tone studio mark (A4 -> E5, 85ms total)
      playTone(ctx, now, 'sine', 440, 440, 1500, 0.026, 0.003, 0.026);
      playTone(ctx, now + 0.026, 'sine', 659.25, 659.25, 1650, 0.030, 0.003, 0.060);
      return;
    }

    if (type === 'nav') {
      // Subtle spatial detent for tabs, navigation links, and episode steps
      playTick(ctx, now, 2000, 2.0, 0.012, 0.010);
      playTone(ctx, now, 'triangle', 310, 385, 1050, 0.024, 0.002, 0.028);
      return;
    }

    // Default 'click': ultra-short dry matte mechanical micro-switch
    playTick(ctx, now, 2250, 1.8, 0.024, 0.012);
    playTone(ctx, now, 'sine', 285, 145, 780, 0.028, 0.0015, 0.018);
  }

  function playSoundCue(type, opts) {
    var cueType = type || 'click';
    var isPassive = Boolean(opts && opts.passive);
    var s = readAudioSettings();
    if (cueType === 'type' ? !s.typingSounds : !s.soundCues) return;

    var nowMs = performance.now();
    if (cueType === 'type') {
      if (nowMs - lastTypeTime < 22) return;
      lastTypeTime = nowMs;
    } else {
      var priority = isPassive ? 1 : 2;
      var elapsed = nowMs - lastCueTime;
      // Prevent global click fallback from doubling on top of explicit semantic cues
      if (elapsed < 75 && priority <= lastCuePriority) return;
      if (elapsed < 35) return;
      lastCueTime = nowMs;
      lastCuePriority = priority;
    }

    try {
      var ctx = ensureContext();
      if (!ctx) return;

      if (ctx.state === 'running') {
        renderCue(ctx, cueType);
        return;
      }

      // Never queue audio onto a suspended context (prevents delayed bursts when OS audio wakes up).
      // Only play if resume completes instantaneously (<= 45ms); otherwise drop stale cue silently.
      if (ctx.state === 'suspended') {
        var reqAt = performance.now();
        ctx.resume().then(function () {
          if (ctx.state === 'running' && (performance.now() - reqAt) <= 45) {
            renderCue(ctx, cueType);
          }
        }).catch(function () {});
      }
    } catch (_) {}
  }

  // Unified global fallback cue listener (skips text inputs so clicking a search bar doesn't fire a button click)
  document.addEventListener('click', function (e) {
    var target = e.target && e.target.closest
      ? e.target.closest('button, a, [role="button"], [role="switch"], .cursor-pointer, select')
      : null;
    if (!target) return;
    if (target.disabled || target.getAttribute('aria-disabled') === 'true') return;
    var tag = target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    playSoundCue(tag === 'A' ? 'nav' : 'click', { passive: true });
  });

  window.playSoundCue = playSoundCue;
  window.WWSound = { play: playSoundCue, warm: warmAudioContext };
})();
