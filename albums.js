// the fourth streams view: top albums from stats.fm.
// views.js owns recent/top/artists, so this file takes over while albums show.
(function () {
  var container = document.getElementById('albums-container');
  var statusEl = document.getElementById('albums-status');
  var searchInput = document.getElementById('song-search-input');
  var clearBtn = document.getElementById('clear-search-btn');
  var group = document.querySelector('.view-tabs');
  if (!container) return;

  var tabs = Array.prototype.slice.call(document.querySelectorAll('.view-tab'));
  var lists = {
    recent: document.getElementById('recent-songs-container'),
    top: document.getElementById('top-songs-container'),
    artists: document.getElementById('artists-container'),
  };
  var CACHE_KEY = 'ken:cache:albums';
  var loading = false;
  var loaded = false;
  // the filter from views.js, for the other three lists
  var baseFilter = window.applyFilter;

  function showing() {
    return container.style.display !== 'none';
  }

  function setActive(name) {
    tabs.forEach(function (tab) {
      var on = tab.dataset.view === name;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-pressed', String(on));
    });
  }

  function showAlbums() {
    if (showing()) return;
    stopPreview();
    Object.keys(lists).forEach(function (name) {
      var list = lists[name];
      if (!list) return;
      list.style.display = 'none';
      list.style.opacity = '0';
    });
    container.style.display = 'block';
    container.style.opacity = '0';
    requestAnimationFrame(function () { container.style.opacity = '1'; });
    setActive('albums');
    window.applyFilter();
    loadAlbums(false);
  }

  function buildAlbumRow(item) {
    var album = item.album || {};
    var artists = (album.artists || []).map(function (artist) {
      return typeof artist === 'string' ? artist : artist && artist.name;
    }).filter(Boolean).join(', ');

    var row = document.createElement('div');
    row.className = 'song-item album-item';
    row.dataset.search = [album.name, artists].filter(Boolean).join(' ').toLowerCase();

    var wrapper = document.createElement('div');
    wrapper.className = 'song-album-art-wrapper';
    if (album.image) {
      var image = document.createElement('img');
      image.className = 'song-album-art';
      image.src = thumbUrl(album.image);
      image.width = 56;
      image.height = 56;
      image.loading = 'lazy';
      image.decoding = 'async';
      image.draggable = false;
      image.alt = (album.name || 'Album') + ' cover';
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
    title.textContent = album.name || '';
    details.appendChild(title);

    var sub = document.createElement('div');
    sub.className = 'song-artist-container';
    var subText = document.createElement('span');
    subText.className = 'song-artist-name';
    subText.textContent = artists;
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
    link.setAttribute('aria-label', 'Open ' + (album.name || 'album') + ' on stats.fm');
    link.innerHTML = BAR_ICON;
    if (Number.isFinite(item.streams)) {
      var stamp = document.createElement('span');
      stamp.className = 'song-timestamp';
      stamp.textContent = formatCount(item.streams) + ' plays';
      link.appendChild(stamp);
    }
    metaBox.appendChild(link);
    row.appendChild(metaBox);
    return row;
  }

  function keepAlbum(item) {
    var album = item.album || {};
    return {
      position: item.position,
      streams: item.streams,
      album: {
        name: album.name || '',
        image: album.image || null,
        artists: (album.artists || []).map(function (artist) {
          return { name: typeof artist === 'string' ? artist : artist && artist.name };
        }),
      },
    };
  }

  function renderSavedAlbums() {
    var cached = readCache(CACHE_KEY);
    if (!cached || !cached.items || !cached.items.length) return false;
    renderList(container, statusEl, cached.items.map(buildAlbumRow), 'no top albums yet');
    if (statusEl) {
      statusEl.hidden = false;
      statusEl.textContent = 'couldn’t reload — saved ' + timeAgo(new Date(cached.savedAt).toISOString());
    }
    window.applyFilter();
    return true;
  }

  async function loadAlbums(force) {
    if (loading) return;
    if (loaded && !force) return;
    loading = true;
    if (statusEl) {
      statusEl.hidden = false;
      statusEl.textContent = 'loading top albums…';
    }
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

      var payload = await statsGet(newest.account.userId, '/top/albums?range=lifetime&limit=20');
      var items = (payload.items || []).slice(0, ROW_LIMIT);
      if (!items.length) throw new Error('no albums');

      renderList(container, statusEl, items.map(buildAlbumRow), 'no top albums yet');
      writeCache(CACHE_KEY, { savedAt: Date.now(), items: items.map(keepAlbum) });
      loaded = true;
      window.applyFilter();
    } catch (error) {
      if (!renderSavedAlbums() && statusEl) {
        statusEl.hidden = false;
        statusEl.textContent = 'couldn’t load top albums';
      }
    } finally {
      loading = false;
    }
  }

  // views.js handles the other tabs; when albums is up, it can skip its own switch
  if (group) {
    group.addEventListener('click', function (event) {
      var tab = event.target.closest('.view-tab');
      if (!tab) return;
      var name = tab.dataset.view;

      if (name === 'albums') {
        showAlbums();
        return;
      }
      if (!showing()) return;

      container.style.display = 'none';
      container.style.opacity = '0';
      var target = lists[name];
      if (target) {
        target.style.display = 'block';
        target.style.opacity = '1';
      }
      setActive(name);
      window.applyFilter();
    });
  }

  // the search box follows the albums list too
  window.applyFilter = function () {
    if (!showing()) {
      baseFilter();
      return;
    }
    var query = (searchInput ? searchInput.value : '').trim().toLowerCase();
    var items = container.querySelectorAll('.song-item');
    var visible = 0;

    items.forEach(function (item) {
      var haystack = (item.dataset.search || item.textContent).toLowerCase();
      var match = query === '' || haystack.indexOf(query) !== -1;
      item.hidden = !match;
      if (match) visible += 1;
    });

    var empty = container.querySelector('.empty-state');
    if (empty) empty.hidden = visible !== 0 || items.length === 0;
    if (clearBtn) clearBtn.classList.toggle('visible', query.length > 0);
  };

  var refreshBtn = document.getElementById('refresh-songs-btn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', function () {
      if (showing()) loadAlbums(true);
    });
  }
})();
