// mini player: a 30-second preview of the song ken is listening to.
// when nothing is live, it picks one of his recent plays.
(function () {
  'use strict';

  var card = document.getElementById('preview-card');
  if (!card) return;

  var toggleBtn = document.getElementById('preview-toggle');
  var artEl = document.getElementById('preview-art');
  var labelEl = document.getElementById('preview-label');
  var titleEl = document.getElementById('preview-title');
  var timeEl = document.getElementById('preview-time');
  var fillEl = document.getElementById('preview-fill');
  var shareBtn = document.getElementById('share-song-btn');
  var shareNote = document.getElementById('share-note');

  var PLAY_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5l12 7-12 7V5Z" /></svg>';
  var PAUSE_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="7" y="5" width="3.5" height="14" rx="1" /><rect x="13.5" y="5" width="3.5" height="14" rx="1" /></svg>';

  var audio = new Audio();
  audio.preload = 'none';
  audio.volume = 0.65;

  var pool = [];          // recent plays from stats.fm, with preview links
  var current = null;     // the song in the player now
  var liveSong = null;    // the live spotify song, when one plays
  var liveKey = '';
  var pickStep = 0;
  var userPaused = false;
  var entered = document.body.classList.contains('entered');

  function keyOf(name, artist) {
    return (name + '|' + artist).toLowerCase().replace(/[^a-z0-9|]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function spotifyLink(track) {
    var ids = track && track.externalIds && track.externalIds.spotify;
    var id = ids && ids[0];
    return id ? 'https://open.spotify.com/track/' + id : '';
  }

  function setPlaying(on) {
    if (toggleBtn) {
      toggleBtn.innerHTML = on ? PAUSE_ICON : PLAY_ICON;
      toggleBtn.setAttribute('aria-label', on ? 'Pause preview' : 'Play preview');
    }
  }

  function paint() {
    var total = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 30;
    var now = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
    if (fillEl) fillEl.style.width = Math.min(100, (now / total) * 100) + '%';
    if (timeEl) timeEl.textContent = audio.paused && !now ? '' : formatTime(now) + ' / ' + formatTime(total);
  }

  function start() {
    if (!current || !current.preview) return;
    var attempt = audio.play();
    if (attempt && typeof attempt.catch === 'function') {
      attempt.catch(function () {
        setPlaying(false);
        if (labelEl) labelEl.textContent = 'preview · tap play';
      });
    }
  }

  function show(song) {
    current = song;
    card.hidden = false;
    if (shareBtn) shareBtn.hidden = false;

    if (titleEl) titleEl.textContent = song.name + (song.artist ? ' — ' + song.artist : '');
    if (labelEl) {
      labelEl.textContent = song.live ? 'preview · live' : 'preview · from recent plays';
    }
    if (artEl) {
      if (song.art) {
        artEl.src = song.art;
        artEl.hidden = false;
      } else {
        artEl.removeAttribute('src');
        artEl.hidden = true;
      }
    }

    audio.pause();
    if (song.preview) {
      audio.src = song.preview;
      audio.currentTime = 0;
    } else {
      audio.removeAttribute('src');
    }
    setPlaying(false);
    paint();

    if (!song.preview) {
      if (labelEl) labelEl.textContent = 'preview · not found';
      return;
    }
    // a recent song waits for a pick; only a live song starts by itself
    if (song.live && entered && !userPaused) start();
  }

  function pickFromPool() {
    if (!pool.length) return null;
    pickStep = (pickStep + 1) % pool.length;
    return pool[pickStep];
  }

  function chooseSong() {
    if (liveSong) return;
    var song = pickFromPool();
    if (song) show(song);
  }

  // ── preview lookup for a live song that is not in the recent list ──
  var itunesCount = 0;

  function itunesPreview(name, artist, done) {
    if (!name) {
      done('');
      return;
    }
    var cbName = '__kenPreview' + (++itunesCount);
    var script = document.createElement('script');
    var timer = setTimeout(function () { finish(''); }, 6000);
    var finished = false;

    function finish(url) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      delete window[cbName];
      if (script.parentNode) script.parentNode.removeChild(script);
      done(url || '');
    }

    window[cbName] = function (data) {
      var result = data && data.results && data.results[0];
      finish(result && result.previewUrl ? result.previewUrl : '');
    };
    script.src = 'https://itunes.apple.com/search?term=' + encodeURIComponent(name + ' ' + artist)
      + '&media=music&entity=song&limit=1&callback=' + cbName;
    script.onerror = function () { finish(''); };
    document.head.appendChild(script);
  }

  // ── the live song, from the presence card ─────────────────
  function handleLive(spotify) {
    if (!spotify) {
      if (!liveSong) return;
      liveSong = null;
      liveKey = '';
      chooseSong();
      return;
    }

    var key = keyOf(spotify.song || '', spotify.artist || '');
    if (key === liveKey) {
      if (current && current.live && spotify.track_id) {
        current.link = 'https://open.spotify.com/track/' + spotify.track_id;
      }
      return;
    }

    liveKey = key;
    var song = {
      name: spotify.song || '',
      artist: spotify.artist || '',
      art: spotify.album_art_url || '',
      preview: '',
      link: spotify.track_id ? 'https://open.spotify.com/track/' + spotify.track_id : '',
      live: true,
      key: key,
    };

    var match = pool.filter(function (item) { return item.key === key; })[0];
    if (match) {
      song.preview = match.preview || '';
      song.art = song.art || match.art;
      song.link = song.link || match.link;
    }
    liveSong = song;
    show(song);

    if (!song.preview) {
      itunesPreview(song.name, song.artist, function (url) {
        if (!url || !liveSong || liveSong.key !== song.key) return;
        song.preview = url;
        if (!current || current.key !== song.key) show(song);
        else {
          audio.src = url;
          audio.currentTime = 0;
          if (labelEl) labelEl.textContent = 'preview · live';
          setPlaying(false);
          paint();
          if (entered && !userPaused) start();
        }
      });
    }
  }

  var baseRenderActivity = window.renderActivity;
  if (typeof baseRenderActivity === 'function') {
    window.renderActivity = function (data) {
      baseRenderActivity(data);
      handleLive(data && data.listening_to_spotify && data.spotify ? data.spotify : null);
    };
  }

  // ── recent plays, so an idle page still has a song ────────
  function loadPool() {
    Promise.all(STATS_ACCOUNTS.map(function (account) {
      return statsGet(account.userId, '/streams/recent?limit=50')
        .then(function (payload) { return payload.items || []; })
        .catch(function () { return []; });
    })).then(function (feeds) {
      var items = [];
      feeds.forEach(function (list) { items = items.concat(list); });
      pool = items.map(function (item) {
        var track = item.track || {};
        var artist = trackArtists(track);
        return {
          name: track.name || '',
          artist: artist,
          art: thumbUrl((track.albums && track.albums[0] && track.albums[0].image) || null),
          preview: track.spotifyPreview || track.appleMusicPreview || '',
          link: spotifyLink(track),
          key: keyOf(track.name || '', artist),
        };
      }).filter(function (song) { return song.name && song.preview; });

      if (liveSong && !liveSong.preview) {
        var match = pool.filter(function (item) { return item.key === liveSong.key; })[0];
        if (match) {
          liveSong.preview = match.preview;
          if (!current || current.key === liveSong.key) show(liveSong);
        }
      }
      // wait a moment so a live song can land before an idle pick starts
      if (!liveSong && !current) setTimeout(function () { if (!liveSong && !current) chooseSong(); }, 2500);
    }).catch(function () {
      // no pool: the player stays hidden
    });
  }

  // ── play / pause ──────────────────────────────────────────
  if (toggleBtn) {
    toggleBtn.addEventListener('click', function () {
      if (!current || !current.preview) return;
      if (audio.paused) {
        userPaused = false;
        start();
      } else {
        userPaused = true;
        audio.pause();
      }
    });
  }

  audio.addEventListener('timeupdate', paint);
  audio.addEventListener('loadedmetadata', paint);
  audio.addEventListener('play', function () { setPlaying(true); window.dispatchEvent(new Event('ken:previewstart')); });
  audio.addEventListener('pause', function () { setPlaying(false); paint(); window.dispatchEvent(new Event('ken:previewstop')); });
  audio.addEventListener('ended', function () { setPlaying(false); paint(); window.dispatchEvent(new Event('ken:previewstop')); });
  audio.addEventListener('error', function () {
    if (labelEl) labelEl.textContent = 'preview · not available';
    setPlaying(false);
  });

  // browsers need one tap on the page before sound can start
  function afterEnter() {
    entered = true;
    if (current && current.live && current.preview && !userPaused && audio.paused) start();
  }
  if (!entered) {
    ['pointerdown', 'touchstart', 'keydown'].forEach(function (type) {
      window.addEventListener(type, afterEnter, { passive: true });
    });
  }

  // ── share the song ───────────────────────────────────────
  var noteTimer = null;
  function showNote(text) {
    if (!shareNote) return;
    shareNote.textContent = text;
    shareNote.hidden = false;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(function () { shareNote.hidden = true; }, 1500);
  }

  if (shareBtn) {
    shareBtn.addEventListener('click', function () {
      if (!current) return;
      var link = current.link || (location.origin + location.pathname);
      var text = current.name + (current.artist ? ' — ' + current.artist : '') + '\n' + link;
      if (!navigator.clipboard || !navigator.clipboard.writeText) {
        showNote('copy failed');
        return;
      }
      navigator.clipboard.writeText(text).then(function () {
        showNote('copied');
      }, function () {
        showNote('copy failed');
      });
    });
  }

  loadPool();
  setInterval(loadPool, 120000);
})();
