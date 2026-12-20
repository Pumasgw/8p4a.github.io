// background music: "it's like i'm not even here" by mthu, on a quiet loop.
// it has no controls. a picked preview stops it, and it comes back after.
(function () {
  'use strict';

  // full track: replace this URL with the full audio file when ken sends it
  var SRC = 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/6b/8d/bc/6b8dbcf9-7131-30ff-37dd-83a67da1aa88/mzaf_6492926290033364035.plus.aac.p.m4a';

  var audio = new Audio(SRC);
  audio.loop = true;
  audio.preload = 'auto';
  audio.volume = 0.3;

  var started = false;   // the browser let the sound start once
  var holding = false;   // a picked preview is playing now
  var resumeTimer = null;

  function start() {
    if (holding) return;
    clearTimeout(resumeTimer);
    var attempt = audio.play();
    if (attempt && typeof attempt.catch === 'function') {
      attempt.catch(function () {});
    }
  }

  function hold() {
    holding = true;
    clearTimeout(resumeTimer);
    if (!audio.paused) audio.pause();
  }

  function release() {
    holding = false;
    if (!started) return;
    clearTimeout(resumeTimer);
    // small wait, so a new pick can hold it again without a blip
    resumeTimer = setTimeout(start, 500);
  }

  // does a song row or the mini player show a playing preview right now?
  function previewPlaying() {
    if (document.querySelector('.play-button.playing')) return true;
    var toggle = document.getElementById('preview-toggle');
    return !!toggle && toggle.getAttribute('aria-label') === 'Pause preview';
  }

  // react to previews starting/stopping without polling the page
  function sync() {
    if (previewPlaying()) hold();
    else if (holding) release();
  }

  // browsers need one tap on the page before sound can start
  function enter() {
    started = true;
    start();
  }

  if (document.body.classList.contains('entered')) enter();
  // a tap on any part of the page starts the loop, also after a blocked try
  ['pointerdown', 'touchstart', 'keydown'].forEach(function (type) {
    window.addEventListener(type, enter, { passive: true });
  });

  // the mini player announces its own start/stop
  window.addEventListener('ken:previewstart', hold);
  window.addEventListener('ken:previewstop', release);

  // song rows change a class/aria label when they play; watch those instead of a timer
  if (typeof MutationObserver !== 'undefined') {
    var observer = new MutationObserver(sync);
    if (document.body) {
      observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class', 'aria-label'] });
    }
  }

  // if loop ever fails to repeat, start again when the track ends
  audio.addEventListener('ended', function () { if (!holding) start(); });

  window.kenAmbient = { hold: hold, release: release, audio: audio };
})();
