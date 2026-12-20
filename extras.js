// small extras: the tab title, row links, tag copy, tab in the address,
// the last-7-days chart, and the habits line under About Me.
(function () {
  var SITE_TITLE = 'ken ;3';

  // ── the browser tab shows the live song ───────────────────
  var baseRenderActivity = window.renderActivity;
  window.renderActivity = function (data) {
    baseRenderActivity(data);
    var song = data && data.listening_to_spotify && data.spotify ? data.spotify.song : '';
    document.title = song ? '▶ ' + song + ' · ' + SITE_TITLE : SITE_TITLE;
  };

  // ── a click anywhere on a row opens its stats.fm link ─────
  var listWrapper = document.getElementById('songs-list-wrapper');
  if (listWrapper) {
    listWrapper.addEventListener('click', function (event) {
      if (event.target.closest('a, button')) return;
      var row = event.target.closest('.song-item');
      var link = row && row.querySelector('.song-links');
      if (!link || !link.href) return;
      window.open(link.href, '_blank', 'noopener');
    });
  }

  // ── the tag copies, the pill opens discord ────────────────
  var atUsername = document.getElementById('at-username');
  if (atUsername) {
    var note = document.createElement('span');
    note.className = 'copy-note';
    note.setAttribute('role', 'status');
    note.hidden = true;
    atUsername.parentNode.insertBefore(note, atUsername.nextSibling);

    var noteTimer = null;
    var showNote = function (text) {
      note.textContent = text;
      note.hidden = false;
      clearTimeout(noteTimer);
      noteTimer = setTimeout(function () { note.hidden = true; }, 1500);
    };

    atUsername.addEventListener('click', function (event) {
      event.preventDefault();
      var tag = (atUsername.textContent || '').replace(/^@/, '').trim();
      if (!navigator.clipboard || !navigator.clipboard.writeText) {
        showNote('copy failed');
        return;
      }
      navigator.clipboard.writeText(tag).then(function () {
        showNote('copied');
      }, function () {
        showNote('copy failed');
      });
    });
  }

  // ── the streams view lives in the address ─────────────────
  var viewTabs = Array.prototype.slice.call(document.querySelectorAll('.view-tab'));
  var tabFor = function (name) {
    return viewTabs.filter(function (tab) { return tab.dataset.view === name; })[0] || null;
  };

  var applyHash = function () {
    var tab = tabFor(location.hash.replace('#', ''));
    if (tab) tab.click();
  };

  viewTabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      var name = tab.dataset.view;
      var clean = location.pathname + location.search;
      try {
        history.replaceState(null, '', name === 'recent' ? clean : '#' + name);
      } catch (error) {
        // some browsers block this; the view still switches
      }
    });
  });

  window.addEventListener('hashchange', applyHash);

  // ── last 7 days + listening habits ────────────────────────
  var TZ = 'Europe/Moscow';
  var dayKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  });
  var dayLabel = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, weekday: 'short', day: 'numeric',
  });
  var hourOfDay = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, hour: '2-digit', hourCycle: 'h23',
  });

  var chart = document.getElementById('week-chart');
  var bars = document.getElementById('week-bars');
  var habits = document.getElementById('about-habits');

  var renderWeek = function (items) {
    if (!chart || !bars) return;
    var counts = {};
    var total = 0;
    items.forEach(function (item) {
      var when = new Date(item.endTime);
      if (!Number.isFinite(when.getTime())) return;
      var key = dayKey.format(when);
      counts[key] = (counts[key] || 0) + 1;
      total += 1;
    });
    if (!total) return;

    var days = [];
    for (var back = 6; back >= 0; back -= 1) {
      var when = new Date(Date.now() - back * 86400000);
      days.push({ key: dayKey.format(when), label: dayLabel.format(when) });
    }

    var most = days.reduce(function (top, day) { return Math.max(top, counts[day.key] || 0); }, 0) || 1;
    bars.textContent = '';
    days.forEach(function (day) {
      var plays = counts[day.key] || 0;
      var bar = document.createElement('span');
      bar.className = 'week-bar' + (plays ? '' : ' is-empty');
      bar.style.height = Math.max(2, Math.round((plays / most) * 26)) + 'px';
      bar.title = day.label + ' · ' + plays + (plays === 1 ? ' play' : ' plays');
      if (day.key === days[days.length - 1].key) bar.classList.add('is-today');
      bars.appendChild(bar);
    });
    chart.hidden = false;
  };

  var renderHabits = function (items, genre) {
    if (!habits || !items.length) return;
    // night, morning, afternoon, evening
    var buckets = [0, 0, 0, 0];
    items.forEach(function (item) {
      var when = new Date(item.endTime);
      if (!Number.isFinite(when.getTime())) return;
      var hour = Number(hourOfDay.format(when));
      if (hour >= 23 || hour < 5) buckets[0] += 1;
      else if (hour < 12) buckets[1] += 1;
      else if (hour < 18) buckets[2] += 1;
      else buckets[3] += 1;
    });

    var best = 0;
    buckets.forEach(function (count, index) { if (count > buckets[best]) best = index; });
    if (!buckets[best]) return;

    var labels = ['at night', 'in the morning', 'in the afternoon', 'in the evening'];
    var text = 'mostly ' + labels[best];
    if (genre) text += ' · ' + genre;
    habits.textContent = text;
    habits.hidden = false;
  };

  var loadExtras = async function () {
    try {
      var feeds = await Promise.all(STATS_ACCOUNTS.map(function (account) {
        return statsGet(account.userId, '/streams/recent?limit=50')
          .then(function (payload) { return { account: account, items: payload.items || [] }; })
          .catch(function () { return null; });
      }));
      feeds = feeds.filter(Boolean);
      if (!feeds.length) return;

      var merged = [];
      feeds.forEach(function (feed) { merged = merged.concat(feed.items); });
      renderWeek(merged);

      var newest = feeds[0];
      feeds.forEach(function (feed) {
        if (newestStreamTime(feed.items) > newestStreamTime(newest.items)) newest = feed;
      });

      var genre = '';
      try {
        var top = await statsGet(newest.account.userId, '/top/artists?range=lifetime&limit=1');
        var artist = top.items && top.items[0] && top.items[0].artist;
        genre = artist && artist.genres && artist.genres[0] ? artist.genres[0] : '';
      } catch (error) {
        // the line still reads fine without a genre
      }
      renderHabits(merged, genre);
    } catch (error) {
      // keep the page as it is
    }
  };

  loadExtras();
  applyHash();
})();
