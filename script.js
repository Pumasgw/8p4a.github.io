// ── ken's local time + utc offset (profile meta row) ─────────
// shown to every visitor, so it is ken's zone, not the visitor's
const KEN_TIME_ZONE = 'Europe/Moscow';

const timeText = document.getElementById('time-text');
const timeDiff = document.getElementById('time-diff-display');

const timeFormatter = new Intl.DateTimeFormat([], {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: KEN_TIME_ZONE,
});

const zonePartsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: KEN_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function offsetLabel(now = new Date()) {
  // read the zone's wall clock, then compare it with UTC for the same moment
  const parts = Object.fromEntries(zonePartsFormatter.formatToParts(now).map((part) => [part.type, part.value]));
  const wallClock = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  const offset = Math.round((wallClock - Math.floor(now.getTime() / 1000) * 1000) / 60000);
  const sign = offset >= 0 ? '+' : '-';
  const abs = Math.abs(offset);
  const hours = Math.floor(abs / 60);
  const minutes = abs % 60;
  return `UTC${sign}${hours}${minutes ? `:${String(minutes).padStart(2, '0')}` : ''}`;
}

function tickClock() {
  const now = new Date();
  if (timeText) timeText.textContent = timeFormatter.format(now);
  if (timeDiff) timeDiff.textContent = offsetLabel(now);
}

// small timers the page doesn't need to run while the tab is hidden
tickClock();
const backgroundTimers = [];

function startTimer(fn, ms) {
  const timer = { fn, ms, id: setInterval(fn, ms) };
  backgroundTimers.push(timer);
  return timer;
}

document.addEventListener('visibilitychange', () => {
  backgroundTimers.forEach((timer) => {
    clearInterval(timer.id);
    if (document.hidden) return;
    timer.fn();
    timer.id = setInterval(timer.fn, timer.ms);
  });
  if (!document.hidden) {
    // css animations can stall in a hidden tab, so put the bars back on the clock
    renderSpotify(true);
    refreshPresence();
  }
});

startTimer(tickClock, 1000);

// ── live discord presence ───────────────────────────────────
const DISCORD_ID = '946692155093680168';
const LANYARD_ENDPOINT = `https://api.lanyard.rest/v1/users/${DISCORD_ID}`;

const STATUS_COLORS = {
  online: '#23a55a',
  idle: '#f0b232',
  dnd: '#f23f43',
  offline: '#80848e',
};

const STATUS_LABELS = {
  online: 'Online',
  idle: 'Idle',
  dnd: 'Do Not Disturb',
  offline: 'Offline',
};

const STATUS_KEYS = ['online', 'idle', 'dnd', 'offline'];

const avatarEl = document.getElementById('avatar');
const decorationEl = document.getElementById('avatar-decoration');
const displayNameEl = document.getElementById('display-name-inner');
const atUsernameEl = document.getElementById('at-username');
const statusIcon = document.getElementById('status-icon');
const activityTitle = document.getElementById('activity-title');
const spotifyBody = document.getElementById('spotify-body');
const idleBox = document.getElementById('activity-idle');
const albumArt = document.getElementById('album-art');
const songName = document.getElementById('song-name');
const artistName = document.getElementById('artist-name');
const albumName = document.getElementById('album-name');
const progressContainer = document.getElementById('spotify-progress-container');
const elapsedEl = document.getElementById('time-elapsed');
const remainingEl = document.getElementById('time-remaining');
const fill = document.getElementById('progress-fill');

let currentSpotify = null;
// last presence payload that loaded fine, so stats.fm can re-render the card
let lastPresence = null;
let presenceFailed = false;
// newest stream from stats.fm, shown in the activity card when nothing is live
let lastPlayed = null;

function formatTime(seconds) {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

// each bar runs one css animation for the whole song instead of a fresh transition
// every second; a negative delay starts it at the elapsed part
function driveProgressBar(el, start, end, force = false) {
  if (!el || !start || !end || end <= start) return;
  const key = `${start}|${end}`;
  // hidden elements (tab switch, search filter) drop their animation; restart it when they return
  if (!force && el.dataset.progressKey === key && el.getAnimations().length) return;
  el.dataset.progressKey = key;
  const total = (end - start) / 1000;
  const elapsed = Math.min(total, Math.max(0, (Date.now() - start) / 1000));
  el.style.animation = 'none';
  void el.offsetWidth;
  el.style.animation = `progress-fill-run ${total}s linear ${-elapsed}s 1 both`;
}

function renderSpotify(force = false) {
  renderGameElapsed();
  if (!currentSpotify) return;
  const start = Number(currentSpotify.timestamps?.start) || 0;
  const end = Number(currentSpotify.timestamps?.end) || 0;
  const total = Math.max(1, Math.round((end - start) / 1000));
  const elapsed = Math.min(total, Math.max(0, Math.round((Date.now() - start) / 1000)));

  if (elapsedEl) elapsedEl.textContent = formatTime(elapsed);
  if (remainingEl) remainingEl.textContent = formatTime(total - elapsed);
  driveProgressBar(fill, start, end, force);
  driveProgressBar(document.querySelector('.now-playing .now-playing-progress-fill'), start, end, force);
}

startTimer(renderSpotify, 1000);

function avatarUrl(user) {
  if (!user?.avatar) return null;
  const ext = user.avatar.startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=256`;
}

function renderProfile(data) {
  const user = data.discord_user;
  if (!user) return;

  const avatar = avatarUrl(user);
  if (avatar && avatarEl) avatarEl.src = avatar;

  const decoration = user.avatar_decoration_data?.asset;
  if (decorationEl) {
    if (decoration) {
      decorationEl.src = `https://cdn.discordapp.com/avatar-decoration-presets/${decoration}.png?size=240`;
      decorationEl.hidden = false;
    } else {
      decorationEl.hidden = true;
    }
  }

  const name = user.global_name || user.display_name || user.username;
  if (displayNameEl) displayNameEl.textContent = name;
  if (atUsernameEl) atUsernameEl.textContent = `@${user.username}`;

  const status = STATUS_COLORS[data.discord_status] ? data.discord_status : 'offline';
  if (statusIcon) {
    STATUS_KEYS.forEach((key) => statusIcon.classList.toggle(`is-${key}`, key === status));
    statusIcon.style.setProperty('--status-color', STATUS_COLORS[status]);
    statusIcon.dataset.status = status;
    statusIcon.title = STATUS_LABELS[status];
    statusIcon.setAttribute('aria-label', STATUS_LABELS[status]);
  }

}

const gameBody = document.getElementById('game-body');
const gameArt = document.getElementById('game-art');
const gameNameEl = document.getElementById('game-name');
const gameDetailsEl = document.getElementById('game-details');
const gameStateEl = document.getElementById('game-state');
const activityNote = document.getElementById('activity-note');

let currentGame = null;
let lastLiveSongKey = null;
let listCatchUpTimer = null;

// when the live song changes, refresh the streams list soon so it does not lag behind
function noteLiveSong(spotify) {
  if (!spotify) {
    lastLiveSongKey = null;
    return;
  }
  const key = [spotify.song, spotify.artist, spotify.timestamps?.start].join('|');
  if (key === lastLiveSongKey) return;
  const hadSong = lastLiveSongKey !== null;
  lastLiveSongKey = key;
  if (!hadSong) return;
  clearTimeout(listCatchUpTimer);
  listCatchUpTimer = setTimeout(() => {
    if (!document.hidden) loadStats(true);
  }, 6000);
}

// a small line in the card header that says when the card is not live
function setActivityNote(text) {
  if (!activityNote) return;
  activityNote.textContent = text || '';
  activityNote.hidden = !text;
}

// discord serves app art itself, or through its image proxy for outside links
function gameArtUrl(activity) {
  const asset = activity.assets?.large_image || activity.assets?.small_image;
  if (!asset) return null;
  if (asset.startsWith('mp:external/')) {
    return `https://media.discordapp.net/${asset.slice('mp:external/'.length)}`;
  }
  if (!activity.application_id) return null;
  return `https://cdn.discordapp.com/app-assets/${activity.application_id}/${asset}.png`;
}

function formatElapsed(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  if (hours) return `${hours}h ${mins}m`;
  if (mins) return `${mins}m`;
  return `${total}s`;
}

function renderGameElapsed() {
  if (!currentGame || !gameStateEl) return;
  const start = Number(currentGame.timestamps?.start) || 0;
  const elapsed = start ? (Date.now() - start) / 1000 : 0;
  const parts = [currentGame.state, elapsed ? `for ${formatElapsed(elapsed)}` : ''].filter(Boolean);
  gameStateEl.textContent = parts.join(' · ');
  gameStateEl.hidden = parts.length === 0;
}

// a game or other non-music activity, in the same shape as the spotify body
function renderGame(activity) {
  currentGame = activity;
  if (gameNameEl) gameNameEl.textContent = activity.name || 'Activity';
  if (gameDetailsEl) {
    gameDetailsEl.textContent = activity.details || '';
    gameDetailsEl.hidden = !activity.details;
  }
  if (gameArt) {
    const art = gameArtUrl(activity);
    if (art) {
      gameArt.src = art;
      gameArt.hidden = false;
    } else {
      gameArt.hidden = true;
    }
  }
  renderGameElapsed();
  if (activityTitle) activityTitle.textContent = 'Activity';
  if (spotifyBody) spotifyBody.hidden = true;
  if (gameBody) gameBody.hidden = false;
  if (idleBox) idleBox.hidden = true;
  setActivityNote('');
}

function renderActivity(data) {
  const spotify = data.listening_to_spotify ? data.spotify : null;

  if (spotify) {
    currentSpotify = spotify;
    currentGame = null;
    noteLiveSong(spotify);
    setActivityNote('');
    if (gameBody) gameBody.hidden = true;
    if (activityTitle) activityTitle.textContent = 'Listening to Spotify';
    if (songName) songName.textContent = spotify.song || '';
    if (artistName) artistName.textContent = spotify.artist || '';
    if (albumName) albumName.textContent = spotify.album || '';
    if (albumArt && spotify.album_art_url) {
      albumArt.src = spotify.album_art_url;
      albumArt.hidden = false;
    }
    if (progressContainer) progressContainer.hidden = false;
    if (spotifyBody) spotifyBody.hidden = false;
    if (idleBox) idleBox.hidden = true;
    syncNowPlayingRow();
    renderSpotify();
    return;
  }

  currentSpotify = null;
  noteLiveSong(null);
  syncNowPlayingRow();
  if (activityTitle) activityTitle.textContent = 'Activity';
  if (spotifyBody) spotifyBody.hidden = true;

  const other = (data.activities || []).find((activity) => activity.type !== 4);
  const idleTitle = document.getElementById('idle-title');
  const idleSub = document.getElementById('idle-sub');
  if (other) {
    renderGame(other);
    return;
  }

  currentGame = null;
  if (gameBody) gameBody.hidden = true;

  // nothing live: fall back to the newest stream from stats.fm
  if (renderLastPlayed()) {
    setActivityNote('not live');
    return;
  }

  setActivityNote('');
  if (idleBox) idleBox.hidden = false;
  const status = data.discord_status || 'offline';
  if (idleTitle) {
    idleTitle.textContent = status === 'offline'
      ? 'Not online right now'
      : 'Nothing going on right now';
  }
  if (idleSub) idleSub.textContent = STATUS_LABELS[status] || '';
}

// the newest stream from stats.fm (spotify or apple music), in the shape the card needs
function lastStreamFromItems(items) {
  const item = items?.[0];
  if (!item) return null;
  const track = item.track || {};
  return {
    name: track.name || '',
    artist: trackArtists(track),
    album: track.albums?.[0]?.name || '',
    art: thumbUrl(track.albums?.[0]?.image || null),
    service: item.service || '',
    endTime: item.endTime || '',
  };
}

function renderLastPlayed() {
  if (!lastPlayed || !spotifyBody) return false;
  const service = SERVICE_LABELS[lastPlayed.service];
  const ago = lastPlayed.endTime ? timeAgo(lastPlayed.endTime) : '';
  if (activityTitle) activityTitle.textContent = service ? `Last played on ${service}` : 'Last played';
  if (songName) songName.textContent = lastPlayed.name;
  if (artistName) artistName.textContent = lastPlayed.artist;
  if (albumName) albumName.textContent = [lastPlayed.album, ago].filter(Boolean).join(' · ');
  if (albumArt) {
    if (lastPlayed.art) {
      albumArt.src = lastPlayed.art;
      albumArt.hidden = false;
    } else {
      albumArt.hidden = true;
    }
  }
  if (progressContainer) progressContainer.hidden = true;
  if (spotifyBody) spotifyBody.hidden = false;
  if (idleBox) idleBox.hidden = true;
  return true;
}

// keep the last good data on this device so outages don't blank the page
const PRESENCE_CACHE_KEY = 'ken:cache:presence';
const STATS_CACHE_KEY = 'ken:cache:stats';

function readCache(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeCache(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage can be full or blocked; the live data still shows
  }
}

function renderCachedPresence() {
  presenceFailed = true;
  const cached = readCache(PRESENCE_CACHE_KEY);
  if (!cached?.data) return;
  // presence is unknown now, so show the saved card as offline and say how old it is
  const offline = {
    ...cached.data,
    discord_status: 'offline',
    listening_to_spotify: false,
    spotify: null,
    activities: [],
  };
  renderProfile(offline);
  currentSpotify = null;
  currentGame = null;
  noteLiveSong(null);
  syncNowPlayingRow();
  if (activityTitle) activityTitle.textContent = 'Activity';
  if (spotifyBody) spotifyBody.hidden = true;
  if (gameBody) gameBody.hidden = true;
  if (idleBox) idleBox.hidden = false;
  setActivityNote(cached.savedAt ? `not live · last checked ${timeAgo(new Date(cached.savedAt).toISOString())}` : 'not live');
  const idleTitle = document.getElementById('idle-title');
  const idleSub = document.getElementById('idle-sub');
  if (idleTitle) idleTitle.textContent = 'Couldn’t reach Discord right now';
  if (idleSub) idleSub.textContent = cached.savedAt ? `last updated ${timeAgo(new Date(cached.savedAt).toISOString())}` : '';
}

let presenceTimer = null;
// a short discord session can come and go between checks, so look often while visible
const PRESENCE_VISIBLE_MS = 5000;
const PRESENCE_HIDDEN_MS = 15000;
// one bad answer should not stop the checks for a whole minute
const PRESENCE_RETRY_MS = 10000;
// with the live socket open, a slower check is only a safety net
const PRESENCE_BACKUP_MS = 30000;

async function refreshPresence() {
  // don't poll lanyard while the page isn't on screen; catch up on return
  if (document.hidden) {
    clearTimeout(presenceTimer);
    presenceTimer = setTimeout(refreshPresence, PRESENCE_HIDDEN_MS);
    return;
  }

  let ok = false;
  try {
    const response = await fetch(LANYARD_ENDPOINT, { cache: 'no-store' });
    if (response.ok) {
      const payload = await response.json();
      if (payload?.success && payload.data) {
        applyPresence(payload.data);
        ok = true;
      }
    }
  } catch (error) {
    // keep whatever the page already shows
  }

  if (!ok) renderCachedPresence();

  clearTimeout(presenceTimer);
  // retry soon after a miss; with the socket open the slower backup check is enough
  const next = ok ? (socketReady ? PRESENCE_BACKUP_MS : PRESENCE_VISIBLE_MS) : PRESENCE_RETRY_MS;
  presenceTimer = setTimeout(refreshPresence, next);
}

// one place for fresh presence, whether it came from the socket or a fetch
function applyPresence(data) {
  writeCache(PRESENCE_CACHE_KEY, { savedAt: Date.now(), data });
  lastPresence = data;
  presenceFailed = false;
  renderProfile(data);
  renderActivity(data);
}

// ── live socket: a new song shows at once, not after the next check ──
let presenceSocket = null;
let heartbeatId = null;
let socketReady = false;
let socketRetryMs = 2000;

// the socket may send one presence or a map of them; take the one we need
function pickPresence(payload) {
  if (!payload) return null;
  if (payload.discord_user) return payload;
  return Object.values(payload).find((entry) => entry && entry.discord_user) || null;
}

function connectPresenceSocket() {
  if (!('WebSocket' in window)) return;
  let socket;
  try {
    socket = new WebSocket('wss://api.lanyard.rest/socket');
  } catch (error) {
    return;
  }
  presenceSocket = socket;

  socket.addEventListener('open', () => {
    socketReady = true;
    socketRetryMs = 2000;
  });

  socket.addEventListener('message', (event) => {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch (error) {
      return;
    }
    if (message.op === 1) {
      const interval = Number(message.d?.heartbeat_interval) || 30000;
      socket.send(JSON.stringify({ op: 2, d: { subscribe_to_ids: [DISCORD_ID] } }));
      clearInterval(heartbeatId);
      heartbeatId = setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ op: 3 }));
      }, interval);
      return;
    }
    if (message.op !== 0) return;
    const presence = pickPresence(message.d);
    if (presence) applyPresence(presence);
  });

  socket.addEventListener('close', () => {
    socketReady = false;
    clearInterval(heartbeatId);
    heartbeatId = null;
    presenceSocket = null;
    // retry soon at first, then slower; polling keeps the card fresh meanwhile
    setTimeout(connectPresenceSocket, socketRetryMs);
    socketRetryMs = Math.min(socketRetryMs * 2, 30000);
  });

  socket.addEventListener('error', () => socket.close());
}

refreshPresence();
connectPresenceSocket();

// ── stats.fm (live listening stats) ─────────────────────────
// one stats.fm account per service: Spotify-linked, then Apple Music-linked
const STATS_ACCOUNTS = [
  { userId: '31eu5imzgnhe3kteoy2iftfxq2ay', service: 'spotify' },
  { userId: '8p4a', service: 'apple' },
];
const SERVICE_LABELS = { spotify: 'Spotify', apple: 'Apple Music' };
const STATS_INVITE = 'https://stats.fm/invite/31eu5imzgnhe3kteoy2iftfxq2ay';
const STATS_API = 'https://api.stats.fm/api/v1/users';
const ROW_LIMIT = 20;

const recentContainer = document.getElementById('recent-songs-container');
const topContainer = document.getElementById('top-songs-container');
const recentStatus = document.getElementById('recent-status');
const topStatus = document.getElementById('top-status');

const PLAY_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M8 5l12 7-12 7V5Z" /></svg>';
const PAUSE_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><rect x="7" y="5" width="3.5" height="14" rx="1" /><rect x="13.5" y="5" width="3.5" height="14" rx="1" /></svg>';
const BAR_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><rect x="3" y="12" width="4" height="9" rx="1" /><rect x="10" y="6" width="4" height="15" rx="1" /><rect x="17" y="9" width="4" height="12" rx="1" /></svg>';

const previewAudio = new Audio();
previewAudio.preload = 'none';
let playingButton = null;

function stopPreview() {
  previewAudio.pause();
  previewAudio.removeAttribute('src');
  if (playingButton) {
    playingButton.innerHTML = PLAY_ICON;
    playingButton.classList.remove('playing');
    playingButton = null;
  }
}

function togglePreview(button, url) {
  if (!url) return;
  if (playingButton === button) {
    stopPreview();
    return;
  }
  stopPreview();
  previewAudio.src = url;
  playingButton = button;
  button.innerHTML = PAUSE_ICON;
  button.classList.add('playing');
  try {
    const playback = previewAudio.play();
    if (playback && typeof playback.catch === 'function') playback.catch(() => stopPreview());
  } catch (error) {
    stopPreview();
  }
}

previewAudio.addEventListener('ended', stopPreview);
previewAudio.addEventListener('error', stopPreview);

async function statsGet(userId, path) {
  const response = await fetch(`${STATS_API}/${userId}${path}`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`stats.fm ${response.status}`);
  return response.json();
}

function trackArtists(track) {
  return (track.artists || []).map((artist) => artist.name).filter(Boolean).join(', ');
}

function trackArt(track) {
  return track.albums?.[0]?.image || null;
}

// rows render at 56px, so ask apple for a thumbnail instead of a 768px cover
function thumbUrl(url) {
  return url ? url.replace(/(\/\d+x\d+)bb\.(jpg|jpeg|png|webp)$/i, '/120x120bb.$2') : null;
}

function timeAgo(iso) {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return '';
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

function formatCount(value) {
  return Number(value).toLocaleString('en-US');
}

function buildSongRow(options) {
  const { track, meta, preview, service, endTime } = options;
  const artists = trackArtists(track);
  const art = trackArt(track);

  const row = document.createElement('div');
  row.className = 'song-item';
  if (endTime) row.dataset.endTime = endTime;
  row.dataset.search = [track.name, artists, track.albums?.[0]?.name].filter(Boolean).join(' ').toLowerCase();

  const artWrapper = document.createElement('div');
  artWrapper.className = 'song-album-art-wrapper';

  if (art) {
    const image = document.createElement('img');
    image.className = 'song-album-art';
    image.src = thumbUrl(art);
    image.width = 56;
    image.height = 56;
    image.loading = 'lazy';
    image.decoding = 'async';
    image.draggable = false;
    image.alt = `${track.albums?.[0]?.name || track.name} cover`;
    artWrapper.appendChild(image);
  } else {
    const placeholder = document.createElement('span');
    placeholder.className = 'song-art-placeholder';
    placeholder.setAttribute('aria-hidden', 'true');
    placeholder.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V6l11-2v12" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></svg>';
    artWrapper.appendChild(placeholder);
  }

  const play = document.createElement('button');
  play.className = 'play-button';
  play.setAttribute('aria-label', `Play ${track.name}`);
  play.innerHTML = PLAY_ICON;
  if (preview) {
    play.addEventListener('click', () => togglePreview(play, preview));
  } else {
    play.hidden = true;
  }
  artWrapper.appendChild(play);
  row.appendChild(artWrapper);

  const details = document.createElement('div');
  details.className = 'song-details';

  const title = document.createElement('div');
  title.className = 'song-title';
  title.textContent = track.name || '';
  details.appendChild(title);

  const artistLine = document.createElement('div');
  artistLine.className = 'song-artist-container';
  const artistSpan = document.createElement('span');
  artistSpan.className = 'song-artist-name';
  artistSpan.textContent = artists;
  artistLine.appendChild(artistSpan);
  details.appendChild(artistLine);

  row.appendChild(details);

  const metaBox = document.createElement('div');
  metaBox.className = 'song-meta';
  const link = document.createElement('a');
  link.className = 'song-links';
  link.href = STATS_INVITE;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.setAttribute('aria-label', `Open ${track.name} on stats.fm`);
  link.innerHTML = BAR_ICON;
  if (service) {
    const dot = document.createElement('span');
    dot.className = `song-service is-${service}`;
    dot.title = SERVICE_LABELS[service] || service;
    dot.setAttribute('role', 'img');
    dot.setAttribute('aria-label', SERVICE_LABELS[service] || service);
    link.appendChild(dot);
  }
  const stamp = document.createElement('span');
  stamp.className = 'song-timestamp';
  stamp.textContent = meta;
  link.appendChild(stamp);
  metaBox.appendChild(link);
  row.appendChild(metaBox);

  return row;
}

// ── now playing row (top of recent streams) ─────────────────
let nowPlayingKey = null;

function buildNowPlayingRow(spotify) {
  const track = {
    name: spotify.song || '',
    artists: [{ name: spotify.artist || '' }],
    albums: [{ name: spotify.album || '', image: spotify.album_art_url || null }],
  };

  const row = buildSongRow({ track, meta: 'now playing', service: 'spotify' });
  row.classList.add('now-playing');

  // no preview audio for a live stream, so drop the dead play overlay
  row.querySelector('.play-button')?.remove();

  const progress = document.createElement('div');
  progress.className = 'now-playing-progress';
  progress.innerHTML = '<div class="now-playing-progress-fill"></div>';
  row.appendChild(progress);

  return row;
}

function syncNowPlayingRow() {
  if (!recentContainer) return;
  const existing = recentContainer.querySelector('.song-item.now-playing');

  if (!currentSpotify) {
    existing?.remove();
    nowPlayingKey = null;
    return;
  }

  const key = [currentSpotify.song, currentSpotify.artist, currentSpotify.album, currentSpotify.album_art_url].join('|');
  if (existing && key === nowPlayingKey) return;

  existing?.remove();
  nowPlayingKey = key;
  recentContainer.insertBefore(buildNowPlayingRow(currentSpotify), recentContainer.firstChild);
  if (recentStatus) recentStatus.hidden = true;
  applyFilter();
}

function renderList(container, statusEl, rows, emptyMessage) {
  if (!container) return;
  // a background refresh shouldn't yank the scroll position out from under you
  const scrollTop = container.scrollTop;
  container.querySelectorAll('.song-item').forEach((item) => item.remove());
  const empty = container.querySelector('.empty-state');
  rows.forEach((row) => container.insertBefore(row, empty));
  container.scrollTop = scrollTop;

  if (statusEl) {
    statusEl.textContent = rows.length ? '' : emptyMessage;
    statusEl.hidden = rows.length > 0;
  }
  if (empty) empty.hidden = true;
}

function newestFirst(items) {
  return [...items].sort((a, b) => {
    const aTime = new Date(a.endTime).getTime() || 0;
    const bTime = new Date(b.endTime).getTime() || 0;
    return bTime - aTime;
  });
}

async function fetchRecentStreams(account) {
  try {
    const payload = await statsGet(account.userId, `/streams/recent?limit=20&t=${Date.now()}`);
    return { account, items: payload.items || [] };
  } catch {
    // one service being down shouldn't take the whole list with it
    return null;
  }
}

function newestStreamTime(items) {
  return items.reduce((newest, item) => Math.max(newest, new Date(item.endTime).getTime() || 0), 0);
}

// the live track is also logged to stats.fm while it plays, so drop the echo
function isLiveDuplicate(item) {
  if (!currentSpotify) return false;
  const playedAt = new Date(item.endTime).getTime();
  if (!Number.isFinite(playedAt) || Date.now() - playedAt > 10 * 60 * 1000) return false;
  const song = (item.track?.name || '').toLowerCase();
  const artist = trackArtists(item.track).toLowerCase();
  return song === (currentSpotify.song || '').toLowerCase()
    && artist === (currentSpotify.artist || '').toLowerCase();
}

let statsFailures = 0;
let statsFromCache = false;
let lastRecentSignature = null;
let lastTopSignature = null;

// only the fields a row needs, so the saved list stays small
function cacheTrack(track) {
  return {
    name: track?.name || '',
    artists: (track?.artists || []).map((artist) => ({ name: artist?.name || '' })),
    albums: [{ name: track?.albums?.[0]?.name || '', image: track?.albums?.[0]?.image || null }],
    spotifyPreview: track?.spotifyPreview || null,
    appleMusicPreview: track?.appleMusicPreview || null,
  };
}

function saveStatsCache(service, recentItems, topItems) {
  writeCache(STATS_CACHE_KEY, {
    savedAt: Date.now(),
    service,
    recent: recentItems.map((item) => ({
      endTime: item.endTime,
      service: item.service,
      track: cacheTrack(item.track),
    })),
    top: topItems.map((item) => ({
      position: item.position,
      streams: item.streams,
      track: cacheTrack(item.track),
    })),
  });
}

function renderCachedStats() {
  const cached = readCache(STATS_CACHE_KEY);
  if (!cached || !recentContainer) return false;
  // rebuild once; later failures only refresh the note above the same saved list
  if (statsFromCache) return true;

  const recentRows = (cached.recent || []).map((item) => buildSongRow({
    track: item.track,
    meta: timeAgo(item.endTime),
    service: item.service,
    endTime: item.endTime,
    preview: item.track?.spotifyPreview || item.track?.appleMusicPreview,
  }));
  const topRows = (cached.top || []).map((item) => buildSongRow({
    track: item.track,
    meta: Number.isFinite(item.streams) ? `${formatCount(item.streams)} plays` : `#${item.position}`,
    service: cached.service,
    preview: item.track?.spotifyPreview || item.track?.appleMusicPreview,
  }));
  if (!recentRows.length && !topRows.length) return false;

  stopPreview();
  renderList(recentContainer, recentStatus, recentRows, 'no recent streams yet');
  renderList(topContainer, topStatus, topRows, 'no top tracks yet');
  lastPlayed = lastStreamFromItems(cached.recent || []);
  lastRecentSignature = null;
  lastTopSignature = null;
  statsFromCache = true;
  return true;
}

function refreshRowTimestamps(container) {
  container.querySelectorAll('.song-item[data-end-time]').forEach((row) => {
    const stamp = row.querySelector('.song-timestamp');
    if (stamp) stamp.textContent = timeAgo(row.dataset.endTime);
  });
}

function clearStatus(el) {
  if (!el) return;
  el.textContent = '';
  el.hidden = true;
}

async function loadStats(silent = false) {
  if (!silent) {
    if (recentStatus) {
      recentStatus.hidden = false;
      recentStatus.textContent = "loading ken's music…";
    }
    if (topStatus) {
      topStatus.hidden = false;
      topStatus.textContent = 'loading your top tracks…';
    }
  }

  try {
    const feeds = (await Promise.all(STATS_ACCOUNTS.map(fetchRecentStreams))).filter(Boolean);
    if (!feeds.length) throw new Error('stats.fm unavailable');

    // the Top tab follows whichever service streamed most recently
    const activeFeed = feeds.reduce((newest, feed) => (
      newestStreamTime(feed.items) > newestStreamTime(newest.items) ? feed : newest
    ));
    const topPayload = await statsGet(activeFeed.account.userId, '/top/tracks?range=lifetime&limit=20');

    if (silent) stopPreview();
    statsFailures = 0;

    // stats.fm ignores the limit query param, so cap the rows here
    const merged = feeds.flatMap((feed) => feed.items.map((item) => ({ ...item, service: feed.account.service })));
    const recentItems = newestFirst(merged.filter((item) => !isLiveDuplicate(item))).slice(0, ROW_LIMIT);
    const recentSignature = [currentSpotify?.song || '', currentSpotify?.artist || '']
      .concat(recentItems.map((item) => `${item.endTime}|${item.track?.id || item.track?.name}`))
      .join('~');

    // only rebuild the rows when something actually changed (and always on first load)
    const recentRowsExist = !!recentContainer?.querySelector('.song-item:not(.now-playing)');
    if (recentSignature !== lastRecentSignature || !recentRowsExist) {
      const recentRows = recentItems.map((item) => buildSongRow({
        track: item.track,
        meta: timeAgo(item.endTime),
        service: item.service,
        endTime: item.endTime,
        preview: item.track?.spotifyPreview || item.track?.appleMusicPreview,
      }));
      renderList(recentContainer, recentStatus, recentRows, 'no recent streams yet');
      lastRecentSignature = recentSignature;
    } else {
      refreshRowTimestamps(recentContainer);
      clearStatus(recentStatus);
    }

    const topItems = (topPayload.items || []).slice(0, ROW_LIMIT);
    statsFromCache = false;
    saveStatsCache(activeFeed.account.service, recentItems, topItems);
    const topSignature = [activeFeed.account.service]
      .concat(topItems.map((item) => `${item.position}|${item.streams}|${item.track?.id}`))
      .join('~');
    if (topSignature !== lastTopSignature || !topContainer?.querySelector('.song-item')) {
      const topRows = topItems.map((item) => buildSongRow({
        track: item.track,
        meta: Number.isFinite(item.streams) ? `${formatCount(item.streams)} plays` : `#${item.position}`,
        service: activeFeed.account.service,
        preview: item.track?.spotifyPreview || item.track?.appleMusicPreview,
      }));
      renderList(topContainer, topStatus, topRows, 'no top tracks yet');
      lastTopSignature = topSignature;
    } else {
      clearStatus(topStatus);
    }

    lastPlayed = lastStreamFromItems(recentItems);
    if (lastPresence && !presenceFailed) renderActivity(lastPresence);
    syncNowPlayingRow();
    applyFilter();
  } catch (error) {
    statsFailures += 1;
    // one silent miss keeps the live list up; a real outage falls back to saved songs
    if (silent && statsFailures < 2 && !statsFromCache) return;

    if (renderCachedStats()) {
      const cached = readCache(STATS_CACHE_KEY);
      const note = `couldn’t reach stats.fm — showing songs saved ${timeAgo(new Date(cached.savedAt).toISOString())}`;
      if (recentStatus) {
        recentStatus.hidden = false;
        recentStatus.textContent = note;
      }
      if (topStatus) {
        topStatus.hidden = false;
        topStatus.textContent = note;
      }
      return;
    }

    if (silent) {
      // nothing saved to show, so stop pretending the old list is current
      if (recentStatus) {
        recentStatus.hidden = false;
        recentStatus.textContent = 'couldn’t refresh — retrying';
      }
      return;
    }
    const failed = 'couldn’t reach stats.fm — try refreshing';
    if (recentStatus) {
      recentStatus.hidden = false;
      recentStatus.textContent = failed;
    }
    if (topStatus) {
      topStatus.hidden = false;
      topStatus.textContent = failed;
    }
  }
}

// ── stream tabs: Recent / Top ──────────────────────────────
const toggle = document.getElementById('stream-type-toggle');
const recentList = recentContainer;
const topList = topContainer;
let showingTop = false;

if (toggle) {
  toggle.addEventListener('click', () => {
    showingTop = !showingTop;
    toggle.textContent = showingTop ? 'Top' : 'Recent';
    toggle.setAttribute('aria-pressed', String(showingTop));

    const incoming = showingTop ? topList : recentList;
    const outgoing = showingTop ? recentList : topList;
    if (!incoming || !outgoing) return;

    stopPreview();
    outgoing.style.opacity = '0';
    setTimeout(() => {
      outgoing.style.display = 'none';
      incoming.style.display = 'block';
      incoming.style.opacity = '0';
      renderSpotify(true);
      requestAnimationFrame(() => { incoming.style.opacity = '1'; });
      applyFilter();
    }, 150);
  });
}

// ── search ─────────────────────────────────────────────────
const searchInput = document.getElementById('song-search-input');
const clearBtn = document.getElementById('clear-search-btn');

function applyFilter() {
  const query = (searchInput?.value || '').trim().toLowerCase();
  const list = showingTop ? topList : recentList;
  if (!list) return;

  const items = list.querySelectorAll('.song-item');
  let visible = 0;

  items.forEach((item) => {
    const haystack = (item.dataset.search || item.textContent).toLowerCase();
    const match = query === '' || haystack.includes(query);
    item.hidden = !match;
    if (match) visible += 1;
  });

  const empty = list.querySelector('.empty-state');
  if (empty) empty.hidden = visible !== 0 || items.length === 0;

  if (clearBtn) clearBtn.classList.toggle('visible', query.length > 0);
}

if (searchInput) {
  searchInput.addEventListener('input', applyFilter);
}

if (clearBtn) {
  clearBtn.addEventListener('click', () => {
    if (!searchInput) return;
    searchInput.value = '';
    searchInput.focus();
    applyFilter();
  });
}

// ── refresh button ─────────────────────────────────────────
const refreshBtn = document.getElementById('refresh-songs-btn');

if (refreshBtn) {
  refreshBtn.addEventListener('click', () => {
    refreshBtn.classList.add('spinning');
    setTimeout(() => refreshBtn.classList.remove('spinning'), 700);
    stopPreview();
    loadStats();
    refreshBtn.blur();
  });
}

loadStats();

// keep the streams list fresh so a new song shows up without a manual refresh
setInterval(() => {
  if (document.hidden) return;
  loadStats(true);
}, 45000);

// ── badge gifs + visitor counter ───────────────────────────
// hide a badge whose gif file is missing instead of showing a broken image
document.querySelectorAll('.badge-gif').forEach((img) => {
  const hideBroken = () => { img.hidden = true; };
  if (img.complete && img.naturalWidth === 0) hideBroken();
  img.addEventListener('error', hideBroken);
});

const COUNTER_KEY = 'ken:counter';
const counterValue = document.getElementById('visitor-count');
const counterUp = document.getElementById('visitor-count-up');


function readCounter() {
  try {
    const stored = Math.floor(Number(localStorage.getItem(COUNTER_KEY)));
    return Number.isFinite(stored) && stored >= 0 ? stored : 0;
  } catch {
    return 0;
  }
}

let count = readCounter();

function renderCounter() {
  if (counterValue) counterValue.textContent = formatCount(count);
}

function stepCounter(delta) {
  const next = Math.max(0, count + delta);
  if (next === count) return;
  count = next;
  renderCounter();
  // remember the number for the next visit on this device
  try {
    localStorage.setItem(COUNTER_KEY, String(count));
  } catch {
    // storage can be blocked; the counter still works for this visit
  }
}

if (counterUp) counterUp.addEventListener('click', () => stepCounter(1));

renderCounter();

// ── intro overlay: press anywhere to enter ─────────────────
const enterOverlay = document.getElementById('enter-overlay');

if (enterOverlay) {
  let entered = false;

  const enterSite = () => {
    if (entered) return;
    entered = true;
    document.body.classList.add('entered');
    enterOverlay.classList.add('is-hidden');
    setTimeout(() => enterOverlay.remove(), 700);
  };

  ['pointerdown', 'touchstart', 'keydown'].forEach((type) => {
    window.addEventListener(type, enterSite, { passive: true });
  });
}
