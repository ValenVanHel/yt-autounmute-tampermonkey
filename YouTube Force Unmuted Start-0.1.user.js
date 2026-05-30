// ==UserScript==
// @name         YouTube Force Unmuted Start
// @namespace    https://tampermonkey.net/
// @version      0.2
// @description  Versucht YouTube-Starts stummgeschaltet zu verhindern und Videos automatisch zu entmuten.
// @author       ValenVanHel
// @match        https://www.youtube.com/*
// @match        https://m.youtube.com/*
// @match        https://youtu.be/*
// @exclude      https://www.youtube.com/live_chat*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const BOOL_KEYS_TO_FORCE_FALSE = new Set([
    'startMuted',
    'enableMutedAutoplay',
    'autoplayMuted',
    'muted',
    'isMuted',
    'defaultMuted'
  ]);

  function patchDeep(obj, seen = new WeakSet()) {
    if (!obj || typeof obj !== 'object') return obj;
    if (seen.has(obj)) return obj;
    seen.add(obj);

    for (const key of Object.keys(obj)) {
      const val = obj[key];

      if (BOOL_KEYS_TO_FORCE_FALSE.has(key) && typeof val === 'boolean') {
        try { obj[key] = false; } catch {}
      }

      if (val && typeof val === 'object') {
        patchDeep(val, seen);
      }
    }

    return obj;
  }

  function patchYtcfg() {
    const ytcfg = window.ytcfg;
    if (!ytcfg) return;

    // Bereits vorhandene Daten patchen
    try {
      if (typeof ytcfg.d === 'function') {
        patchDeep(ytcfg.d());
      } else if (ytcfg.data_) {
        patchDeep(ytcfg.data_);
      }
    } catch {}

    // ytcfg.set hooken
    if (!ytcfg.__forceUnmuteHooked && typeof ytcfg.set === 'function') {
      const originalSet = ytcfg.set.bind(ytcfg);

      ytcfg.set = function (...args) {
        try {
          if (args.length === 1 && args[0] && typeof args[0] === 'object') {
            patchDeep(args[0]);
          } else if (args.length >= 2) {
            const key = args[0];
            const value = args[1];

            if (BOOL_KEYS_TO_FORCE_FALSE.has(key) && typeof value === 'boolean') {
              args[1] = false;
            } else if (value && typeof value === 'object') {
              patchDeep(value);
            }
          }
        } catch {}

        return originalSet(...args);
      };

      ytcfg.__forceUnmuteHooked = true;
    }
  }

  function unmuteDomVideo(tryPlay = false) {
    const video = document.querySelector('video');
    if (!video) return;

    try { video.defaultMuted = false; } catch {}
    try { video.muted = false; } catch {}
    try { video.removeAttribute('muted'); } catch {}

    if (tryPlay) {
      try {
        const p = video.play?.();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {});
        }
      } catch {}
    }
  }

  function unmutePlayerApi() {
    const player =
      document.getElementById('movie_player') ||
      document.querySelector('#movie_player');

    if (!player) return;

    try {
      if (typeof player.isMuted === 'function' && player.isMuted()) {
        if (typeof player.unMute === 'function') {
          player.unMute();
        }
      }
    } catch {}

    try {
      if (typeof player.setMuted === 'function') {
        player.setMuted(false);
      }
    } catch {}
  }

  function applyAll(tryPlay = false) {
    patchYtcfg();
    unmutePlayerApi();
    unmuteDomVideo(tryPlay);
  }

  let rafScheduled = false;
  function scheduleApply(tryPlay = false) {
    if (rafScheduled) return;
    rafScheduled = true;
    requestAnimationFrame(() => {
      rafScheduled = false;
      applyAll(tryPlay);
    });
  }

  // Früh und wiederholt patchen, weil YouTube viel nachlädt
  const earlyInterval = setInterval(() => {
    applyAll(false);
  }, 300);

  window.addEventListener('load', () => {
    applyAll(false);
    setTimeout(() => clearInterval(earlyInterval), 15000);
  }, { once: true });

  document.addEventListener('yt-navigate-start', () => scheduleApply(false), true);
  document.addEventListener('yt-navigate-finish', () => scheduleApply(false), true);
  document.addEventListener('spfdone', () => scheduleApply(false), true);

  // DOM-Änderungen beobachten
  const mo = new MutationObserver(() => scheduleApply(false));
  mo.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['src', 'muted']
  });

  // Nach erster echter Interaktion nochmal aggressiver nachziehen
  const firstGesture = () => {
    applyAll(true);
    window.removeEventListener('pointerdown', firstGesture, true);
    window.removeEventListener('keydown', firstGesture, true);
  };

  window.addEventListener('pointerdown', firstGesture, true);
  window.addEventListener('keydown', firstGesture, true);

  // Sofortiger erster Versuch
  applyAll(false);
})();