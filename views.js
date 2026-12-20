// extras layered on top of script.js: the three stream views,
// the custom status line in the activity card, and the intro memory.
// script.js loads first, so its helpers are already on the page.
(function () {
  // ── intro overlay: a recent visitor skips it ──────────────
  var ENTER_KEY = 'ken:entered';
  var ENTER_WINDOW_MS = 30 * 60 * 1000;
  var overlay = document.getElementById('enter-overlay');

  function enteredRecently() {
    try {
      var saved = Number(localStorage.getItem(ENTER_KEY));
      return saved > 0 && Date.now() - saved < ENTER_WINDOW_MS;
    } catch (error) {
      return false;
    }
  }

  function saveEntered() {
    try {
      localStorage.setItem(ENTER_KEY, String(Date.now()));
    } catch (error) {
      // storage can be blocked; the overlay just shows next time
    }
  }

  if (overlay && enteredRecently()) {
    document.body.classList.add('entered');
    overlay.remove();
  }

  ['pointerdown', 'keydown'].forEach(function (type) {
    window.addEventListener(type, saveEntered, { passive: true });
  });

  // ── custom status: the small text under the discord name ──
  var idleTitleEl = document.getElementById('idle-title');
  var idleSubEl = document.getElementById('idle-sub');

  function renderCustomStatus(status) {
    if (!idleTitleEl) return;
    idleTitleEl.textContent = '';
    var emoji = status.emoji;
    if (emoji && emoji.id) {
      var image = document.createElement('img');
      image.className = 'custom-status-emoji';
      image.src = 'https://cdn.discordapp.com/emojis/' + emoji.id
        + (emoji.animated ? '.gif' : '.png') + '?size=44';
      image.alt = emoji.name || '';
      image.width = 16;
      image.height = 16;
      idleTitleEl.appendChild(image);
    } else if (emoji && emoji.name) {
      idleTitleEl.appendChild(document.createTextNode(emoji.name + ' '));
    }
    var text = (status.state || '').trim();
    if (text) idleTitleEl.appendChild(document.createTextNode(text));
  }

  // show the custom status when nothing is live
  var baseRenderActivity = renderActivity;
  window.renderActivity = function (data) {
    baseRenderActivity(data);
    if (data.listening_to_spotify && data.spotify) return;
    var activities = data.activities || [];
    if (activities.some(function (activity) { return activity.type !== 4; })) return;
    var custom = activities.find(function (activity) { return activity.type === 4; });
    if (!custom) return;

    if (spotifyBody) spotifyBody.hidden = true;
    if (gameBody) gameBody.hidden = true;
    if (idleBox) idleBox.hidden = false;
    renderCustomStatus(custom);
    if (idleSubEl) {
      idleSubEl.textContent = lastPlayed
        ? 'last played · ' + lastPlayed.name
        : (STATUS_LABELS[data.discord_status] || '');
    }
    setActivityNote(lastPlayed ? 'not live' : '');
  };

  // ── stream views: recent / top / artists ─────────────────
  var artistsContainer = document.getElementById('artists-container');
  var artistsStatus = document.getElementById('artists-status');
  var searchInput = document.getElementById('song-search-input');
  var clearBtn = document.getElementById('clear-search-btn');
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.view-tab'));
  var lists = {
    recent: document.getElementById('recent-songs-container'),
    top: document.getElementById('top-songs-container'),
    artists: artistsContainer,
  };
  var view = 'recent';

  function showView(name) {
    if (!lists[name] || name === view) return;
    var outgoing = lists[view];
    var incoming = lists[name];
    view = name;

    tabs.forEach(function (tab) {
      var active = tab.dataset.view === name;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-pressed', String(active));
    });

    stopPreview();
    outgoing.style.opacity = '0';
    setTimeout(function () {
      outgoing.style.display = 'none';
      incoming.style.display = 'block';
      incoming.style.opacity = '0';
      requestAnimationFrame(function () { incoming.style.opacity = '1'; });
      window.applyFilter();
    }, 150);
  }

  // the search box follows the list on screen
  window.applyFilter = function () {
    var list = lists[view];
    if (!list) return;
    var query = (searchInput ? searchInput.value : '').trim().toLowerCase();
    var items = list.querySelectorAll('.song-item');
    var visible = 0;

    items.forEach(function (item) {
      var haystack = (item.dataset.search || item.textContent).toLowerCase();
      var match = query === '' || haystack.indexOf(query) !== -1;
      item.hidden = !match;
      if (match) visible += 1;
    });

    var empty = list.querySelector('.empty-state');
    if (empty) empty.hidden = visible !== 0 || items.length === 0;
    if (clearBtn) clearBtn.classList.toggle('visible', query.length > 0);
  };

  function buildArtistRow(item) {
    var artist = item.artist || {};
    var row = document.createElement('div');
    row.className = 'song-item artist-item';
    row.dataset.search = (artist.name || '').toLowerCase();

    var wrapper = document.createElement('div');
    wrapper.className = 'song-album-art-wrapper';
    if (artist.image) {
      var image = document.createElement('img');
      image.className = 'song-album-art';
      image.src = thumbUrl(artist.image);
      image.width = 56;
      image.height = 56;
      image.loading = 'lazy';
      image.decoding = 'async';
      image.draggable = false;
      image.alt = (artist.name || 'Artist') + ' picture';
      wrapper.appendChild(image);
    } else {
      var placeholder = document.createElement('span');
      placeholder.className = 'song-art-placeholder';
      placeholder.setAttribute('aria-hidden', 'true');
      wrapper.appendChild(placeholder);
    }
    row.appendChild(wrapper);

    var details = document.createElement('div');
    details.className = 'song-details';
    var title = document.createElement('div');
    title.className = 'song-title';
    title.textContent = artist.name || '';
    details.appendChild(title);

    var genres = Array.isArray(artist.genres) ? artist.genres.slice(0, 2).join(', ') : '';
    var place = Number.isFinite(item.position) ? '#' + item.position : '';
    var sub = document.createElement('div');
    sub.className = 'song-artist-container';
    var subText = document.createElement('span');
    subText.className = 'song-artist-name';
    subText.textContent = [place, genres].filter(Boolean).join(' · ');
    sub.appendChild(subText);
    details.appendChild(sub);
    row.appendChild(details);

    var metaBox = document.createElement('div');
    metaBox.className = 'song-meta';
    var link = document.createElement('a');
    link.className = 'song-links';
    link.href = STATS_INVITE;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.setAttribute('aria-label', 'Open ' + (artist.name || 'artist') + ' on stats.fm');
    link.innerHTML = BAR_ICON;

    var meta = Number.isFinite(item.streams)
      ? formatCount(item.streams) + ' plays'
      : (Number.isFinite(artist.followers) ? formatCount(artist.followers) + ' followers' : '');
    if (meta) {
      var stamp = document.createElement('span');
      stamp.className = 'song-timestamp';
      stamp.textContent = meta;
      link.appendChild(stamp);
    }
    metaBox.appendChild(link);
    row.appendChild(metaBox);
    return row;
  }

  var ARTISTS_CACHE_KEY = 'ken:cache:artists';
  var artistsLoading = false;

  function saveArtists(items) {
    writeCache(ARTISTS_CACHE_KEY, { savedAt: Date.now(), items: items });
  }

  function renderSavedArtists() {
    var cached = readCache(ARTISTS_CACHE_KEY);
    if (!cached || !cached.items || !cached.items.length) return false;
    renderList(artistsContainer, artistsStatus, cached.items.map(buildArtistRow), 'no top artists yet');
    if (artistsStatus) {
      artistsStatus.hidden = false;
      artistsStatus.textContent = 'couldn’t reload — saved ' + timeAgo(new Date(cached.savedAt).toISOString());
    }
    window.applyFilter();
    return true;
  }

  async function loadArtists() {
    if (!artistsContainer || artistsLoading) return;
    artistsLoading = true;
    try {
      var feeds = await Promise.all(STATS_ACCOUNTS.map(function (account) {
        return statsGet(account.userId, '/streams/recent?limit=1')
          .then(function (payload) { return { account: account, items: payload.items || [] }; })
          .catch(function () { return null; });
      }));
      feeds = feeds.filter(Boolean);
      if (!feeds.length) throw new Error('stats.fm unavailable');

      var newest = feeds[0];
      feeds.forEach(function (feed) {
        if (newestStreamTime(feed.items) > newestStreamTime(newest.items)) newest = feed;
      });

      var payload = await statsGet(newest.account.userId, '/top/artists?range=lifetime&limit=20');
      var items = (payload.items || []).slice(0, ROW_LIMIT);
      if (!items.length) throw new Error('no artists');

      renderList(artistsContainer, artistsStatus, items.map(buildArtistRow), 'no top artists yet');
      saveArtists(items);
      window.applyFilter();
    } catch (error) {
      if (!renderSavedArtists() && artistsStatus) {
        artistsStatus.hidden = false;
        artistsStatus.textContent = 'couldn’t load top artists';
      }
    } finally {
      artistsLoading = false;
    }
  }

  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () { showView(tab.dataset.view); });
  });

  // script.js bound its own filter to the search box, so add the view-aware one
  if (searchInput) {
    searchInput.addEventListener('input', function () { window.applyFilter(); });
  }

  var refreshBtn = document.getElementById('refresh-songs-btn');
  if (refreshBtn) refreshBtn.addEventListener('click', loadArtists);

  loadArtists();
})();
