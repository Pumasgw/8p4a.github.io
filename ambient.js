// background music: "it's like i'm not even here" by mthu, on a quiet loop.
// it has no controls. a picked preview stops it, and it comes back after.
(function () {
  'use strict';

  var SRC = 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/6b/8d/bc/6b8dbcf9-7131-30ff-37dd-83a67da1aa88/mzaf_6492926290033364035.plus.aac.p.m4a';

  var audio = new Audio(SRC);
  audio.loop = true;
  audio.preload = 'auto';
  audio.volume = 0.3;

  var resumeTimer = null;

  // a button gets .playing while its preview runs: in a song row, or in the player
  function previewPlaying() {
    return !!document.querySelector('.play-button.playing, .preview-toggle.playing');
  }

  function play() {
    if (previewPlaying()) return;
    var attempt = audio.play();
    if (attempt && typeof attempt.catch === 'function') attempt.catch(function () {});
  }

  // hold the loop while a preview runs, bring it back a moment after it stops
  function sync() {
    clearTimeout(resumeTimer);
    resumeTimer = null;
    if (previewPlaying()) {
      audio.pause();
      return;
    }
    resumeTimer = setTimeout(play, 500);
  }

  // browsers need one tap on the page before sound can start
  if (document.body.classList.contains('entered')) play();
  ['pointerdown', 'touchstart', 'keydown'].forEach(function (type) {
    window.addEventListener(type, play, { passive: true });
  });

  // the .playing class comes and goes on those buttons, so watch it
  new MutationObserver(sync).observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ['class'],
  });
})();
