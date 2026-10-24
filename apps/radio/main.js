(() => {
const { h, icon } = papertop;

// Radio: internet radio from the radio-browser.info directory (a community-run, open API that
// browsers can call directly). Only stations that stream over https and aren't HLS are listed:
// an http stream is blocked on an https page, and <audio> can't play HLS in most browsers.
// Favourites and recently played stations are kept in localStorage.
const FAV_KEY = 'papertop:radio-favourites';
const RECENT_KEY = 'papertop:radio-recent';
const VOLUME_KEY = 'papertop:radio-volume';
const FALLBACK = ['de1.api.radio-browser.info', 'de2.api.radio-browser.info', 'fi1.api.radio-browser.info', 'nl1.api.radio-browser.info', 'at1.api.radio-browser.info'];
const PAGE = 60;

const shuffle = (a) => { const x = a.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

/* ---------- the directory ---------- */
let servers = null;
async function getServers() {
  if (servers) return servers;
  let names = [];
  try {
    const r = await fetch('https://all.api.radio-browser.info/json/servers');
    if (r.ok) names = (await r.json()).map((s) => s.name).filter((n) => /^[a-z0-9.-]+$/i.test(n));
  } catch { /* use the known ones */ }
  // The listed servers first (in random order, to spread the load), then the known ones as spares.
  servers = [...new Set([...shuffle(names), ...shuffle(FALLBACK)])];
  return servers;
}
// A GET against one server, trying the next on failure (a failing server moves to the back).
async function api(path, params = {}) {
  const list = await getServers();
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();
  let last;
  for (let n = 0; n < list.length; n++) {
    const host = list[0];
    try {
      const r = await fetch(`https://${host}/json/${path}${qs ? '?' + qs : ''}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) { last = e; list.push(list.shift()); }
  }
  throw new Error('The station directory can’t be reached' + (last ? ` (${last.message})` : '') + '.');
}
const streamOf = (s) => s.url_resolved || s.url || '';
const playable = (s) => /^https:\/\//i.test(streamOf(s)) && !s.hls && !/\.m3u8(\?|$)/i.test(streamOf(s)) && s.lastcheckok !== 0;
// The fields worth keeping (for favourites and recents).
const slim = (s) => ({ stationuuid: s.stationuuid, name: (s.name || '').trim() || 'Unnamed station', url_resolved: streamOf(s), favicon: s.favicon || '', tags: s.tags || '', countrycode: s.countrycode || '', country: s.country || '', codec: s.codec || '', bitrate: s.bitrate || 0, homepage: s.homepage || '' });
function stations(list) {
  const seen = new Set(), out = [];
  for (const s of list || []) {
    if (!playable(s)) continue;
    const key = (s.name || '').trim().toLowerCase() + '|' + streamOf(s);
    if (seen.has(key)) continue;
    seen.add(key); out.push(slim(s));
  }
  return out;
}
const tagsOf = (s) => (s.tags || '').split(',').map((t) => t.trim()).filter(Boolean);
const metaLine = (s) => [tagsOf(s).slice(0, 3).join(', '), s.countrycode, s.codec && `${s.codec}${s.bitrate ? ' ' + s.bitrate + 'k' : ''}`].filter(Boolean).join(' · ');
const hue = (s) => { let x = 0; for (const c of s) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x % 360; };
function logo(s, cls = '') {
  const fallback = () => h('span', { class: `rd-logo rd-nologo ${cls}`, style: { '--h': hue(s.name || '') } }, icon('broadcast'));
  if (!/^https:\/\//i.test(s.favicon || '')) return fallback();
  const img = h('img', { class: `rd-logo ${cls}`, src: s.favicon, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', draggable: 'false' });
  img.addEventListener('error', () => img.replaceWith(fallback()), { once: true });
  return img;
}

papertop.registerApp({
  launch(win) {
    let tab = 'popular', query = '', by = 'name', results = [], offset = 0, more = false, busy = false, error = null, token = 0, closed = false;
    let browse = null; // { tags, countries } once loaded
    let current = null, state = 'idle'; // idle | connecting | playing | buffering | error
    let favourites = load(FAV_KEY, []), recent = load(RECENT_KEY, []);
    let volume = load(VOLUME_KEY, 0.8), lastVol = volume || 0.8, connectTimer = 0;
    const audio = new Audio();
    audio.preload = 'none';
    audio.volume = volume;
    if (favourites.length) tab = 'favourites';

    /* ---------- layout ---------- */
    const search = h('input', { class: 'input rd-search', type: 'search', placeholder: 'Search stations', 'aria-label': 'Search stations', 'data-shrink': '' });
    const bySel = h('select', { class: 'input rd-by', 'aria-label': 'Search by' }, [['name', 'Name'], ['tag', 'Genre'], ['country', 'Country']].map(([v, l]) => h('option', { value: v }, l)));
    const tabs = h('div', { class: 'seg rd-tabs', role: 'tablist' });
    const content = h('div', { class: 'rd-content' });
    const barLogo = h('span', { class: 'rd-bar-logo' });
    const barName = h('strong', { class: 'rd-bar-name' }), barMeta = h('span', { class: 'muted rd-bar-meta' });
    const onair = h('span', { class: 'rd-onair', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
    const favBtn = h('button', { class: 'btn icon rd-fav', type: 'button', onclick: () => current && toggleFav(current) });
    const playBtn = h('button', { class: 'btn icon rd-play', type: 'button', onclick: () => (state === 'idle' || state === 'error' ? current && tune(current) : stop()) });
    const muteBtn = h('button', { class: 'btn icon rd-mute', type: 'button', title: 'Mute', 'aria-label': 'Mute', onclick: () => setVolume(volume > 0 ? 0 : lastVol) });
    const vol = h('input', { class: 'rd-vol', type: 'range', min: 0, max: 100, 'aria-label': 'Volume', oninput: () => setVolume(vol.value / 100) });
    const bar = h('footer', { class: 'rd-bar' },
      barLogo, h('div', { class: 'rd-bar-text' }, h('div', { class: 'rd-bar-top' }, barName, onair), barMeta),
      favBtn, playBtn, h('div', { class: 'rd-volbox' }, muteBtn, vol));
    win.body.classList.add('rd');
    win.body.append(h('div', { class: 'app-toolbar rd-toolbar' }, search, bySel), h('div', { class: 'rd-tabbar' }, tabs), content, bar);

    let debounce = 0;
    search.addEventListener('input', () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => { query = search.value.trim(); if (query) { tab = 'search'; refresh(); } else if (tab === 'search') { tab = 'popular'; refresh(); } }, 450);
    });
    search.addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(debounce); query = search.value.trim(); if (query) { tab = 'search'; refresh(); } } });
    bySel.addEventListener('change', () => { by = bySel.value; if (query) { tab = 'search'; refresh(); } });

    function renderTabs() {
      const list = [['favourites', 'Favourites'], ['popular', 'Popular'], ['trending', 'Trending'], ['browse', 'Browse']];
      tabs.replaceChildren(...list.map(([id, label]) => h('button', { type: 'button', role: 'tab', class: tab === id ? 'active' : '', 'aria-selected': String(tab === id),
        onclick: () => { tab = id; if (id !== 'search') { query = ''; search.value = ''; } refresh(); } }, label)));
    }

    /* ---------- lists ---------- */
    async function refresh(append = false) {
      renderTabs();
      error = null;
      if (!append) { offset = 0; results = []; more = false; content.scrollTop = 0; }
      if (tab === 'favourites') return render();
      if (tab === 'browse' && browse) return render();
      const mine = ++token;
      busy = true; render();
      try {
        if (tab === 'browse') {
          const [tags, countries] = await Promise.all([
            api('tags', { order: 'stationcount', reverse: 'true', hidebroken: 'true', limit: 48 }),
            api('countries', { order: 'stationcount', reverse: 'true', hidebroken: 'true' }),
          ]);
          if (mine !== token || closed) return;
          browse = { tags: tags.filter((t) => t.name && t.name.length < 24), countries: countries.filter((c) => c.name && c.iso_3166_1).slice(0, 80) };
        } else {
          const params = { hidebroken: 'true', is_https: 'true', limit: PAGE * 2, offset, order: tab === 'trending' ? 'clicktrend' : tab === 'popular' ? 'votes' : 'clickcount', reverse: 'true' };
          if (tab === 'search') {
            if (by === 'tag') params.tag = query.toLowerCase();
            else if (by === 'country') { if (/^[a-z]{2}$/i.test(query)) params.countrycode = query.toUpperCase(); else params.country = query; }
            else params.name = query;
          }
          const got = await api('stations/search', params);
          if (mine !== token || closed) return;
          offset += params.limit;
          more = got.length >= params.limit;
          const seen = new Set(results.map((s) => s.stationuuid));
          results = [...results, ...stations(got).filter((s) => !seen.has(s.stationuuid))];
        }
      } catch (e) { if (mine === token) error = e.message; }
      if (mine !== token || closed) return;
      busy = false; render();
    }
    function render() {
      const scroll = content.scrollTop;
      if (tab === 'favourites') {
        const recents = recent.filter((r) => !favourites.some((f) => f.stationuuid === r.stationuuid));
        content.replaceChildren(
          favourites.length ? list(favourites) : h('div', { class: 'rd-empty' }, papertop.glyph('star'), h('p', {}, h('strong', {}, 'No favourites yet')),
            h('p', { class: 'muted' }, 'Tap the star on a station to keep it here.'), h('button', { class: 'btn', type: 'button', onclick: () => { tab = 'popular'; refresh(); } }, 'Find stations')),
          recents.length ? h('div', { class: 'rd-section' }, h('h3', {}, 'Recently played'), list(recents)) : '');
        content.scrollTop = scroll;
        return;
      }
      if (error) {
        content.replaceChildren(h('div', { class: 'rd-empty' }, papertop.glyph('cloud-slash'), h('p', {}, h('strong', {}, 'Can’t load stations')), h('p', { class: 'muted' }, error),
          h('button', { class: 'btn', type: 'button', onclick: () => { servers = null; refresh(); } }, icon('arrow-clockwise'), ' Try again')));
        return;
      }
      if (tab === 'browse' && browse) {
        content.replaceChildren(
          h('div', { class: 'rd-section' }, h('h3', {}, 'Genres'), h('div', { class: 'rd-chips' }, browse.tags.map((t) => h('button', { class: 'rd-chip', type: 'button', onclick: () => pick('tag', t.name) }, t.name, h('span', {}, t.stationcount.toLocaleString()))))),
          h('div', { class: 'rd-section' }, h('h3', {}, 'Countries'), h('div', { class: 'rd-countries' }, browse.countries.map((c) => h('button', { class: 'rd-country', type: 'button', onclick: () => pick('country', c.iso_3166_1) },
            h('span', { class: 'rd-cc' }, c.iso_3166_1), h('span', { class: 'rd-cname' }, c.name), h('span', { class: 'muted' }, c.stationcount.toLocaleString()))))));
        content.scrollTop = scroll;
        return;
      }
      if (busy && !results.length) { content.replaceChildren(h('div', { class: 'rd-empty muted' }, h('div', { class: 'rd-spinner' }), h('p', {}, 'Tuning in to the directory…'))); return; }
      if (!results.length) {
        content.replaceChildren(h('div', { class: 'rd-empty' }, papertop.glyph('radio'), h('p', {}, h('strong', {}, query ? `No stations for “${query}”` : 'No stations')),
          h('p', { class: 'muted' }, 'Only stations that stream over https are listed. Try another name, a genre (jazz, news) or a country code (FI, JP).')));
        return;
      }
      content.replaceChildren(
        tab === 'search' ? h('p', { class: 'rd-count muted' }, `${results.length} station${results.length === 1 ? '' : 's'} · ${{ name: 'name', tag: 'genre', country: 'country' }[by]} “${query}”`) : '',
        list(results),
        more ? h('div', { class: 'rd-more' }, h('button', { class: 'btn', type: 'button', disabled: busy, onclick: () => refresh(true) }, busy ? 'Loading…' : 'Load more')) : '');
      content.scrollTop = scroll;
    }
    function pick(kind, value) {
      by = kind; bySel.value = kind;
      query = value; search.value = value;
      tab = 'search'; refresh();
    }
    function list(items) {
      return h('div', { class: 'rd-list' }, items.map((s) => {
        const on = current?.stationuuid === s.stationuuid;
        const fav = isFav(s);
        const row = h('div', { class: 'rd-row' + (on ? ' current' : ''), role: 'button', tabindex: 0, 'data-id': s.stationuuid },
          logo(s, 'rd-row-logo'),
          h('div', { class: 'rd-row-text' }, h('strong', {}, s.name), h('span', { class: 'muted' }, metaLine(s) || 'Radio')),
          h('button', { class: 'btn icon rd-star' + (fav ? ' on' : ''), type: 'button', title: fav ? 'Remove from favourites' : 'Add to favourites', 'aria-label': fav ? 'Remove from favourites' : 'Add to favourites', 'aria-pressed': String(fav),
            onclick: (e) => { e.stopPropagation(); toggleFav(s); } }, icon('star')),
          h('span', { class: 'rd-row-state', 'aria-hidden': 'true' }, on && (state === 'connecting' || state === 'buffering') ? h('span', { class: 'rd-spinner small' }) : icon(on && state !== 'error' && state !== 'idle' ? 'stop' : 'play')));
        const act = () => (on && state !== 'idle' && state !== 'error' ? stop() : tune(s));
        row.addEventListener('click', act);
        row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } });
        row.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          papertop.contextMenu(e.clientX, e.clientY, [
            { label: on && state !== 'idle' ? 'Stop' : 'Play', icon: on && state !== 'idle' ? 'stop' : 'play', action: act },
            { label: isFav(s) ? 'Remove from Favourites' : 'Add to Favourites', icon: 'star', action: () => toggleFav(s) },
            ...(s.homepage && /^https?:\/\//.test(s.homepage) ? [{ label: 'Open Station Website', icon: 'globe', action: () => window.open(s.homepage, '_blank', 'noopener') }] : []),
            ...(tagsOf(s)[0] ? ['-', ...tagsOf(s).slice(0, 3).map((t) => ({ label: `More ${t}`, icon: 'tag', action: () => pick('tag', t) }))] : []),
          ]);
        });
        return row;
      }));
    }
    const isFav = (s) => favourites.some((f) => f.stationuuid === s.stationuuid);
    function toggleFav(s) {
      favourites = isFav(s) ? favourites.filter((f) => f.stationuuid !== s.stationuuid) : [...favourites, slim(s)];
      save(FAV_KEY, favourites);
      render(); sync();
    }

    /* ---------- playing ---------- */
    function tune(s) {
      current = slim(s);
      recent = [current, ...recent.filter((r) => r.stationuuid !== current.stationuuid)].slice(0, 12);
      save(RECENT_KEY, recent);
      setState('connecting');
      audio.src = current.url_resolved;
      clearTimeout(connectTimer);
      connectTimer = setTimeout(() => { if (state === 'connecting') fail('The station didn’t answer.'); }, 20000);
      audio.play().catch((e) => { if (e.name === 'NotAllowedError') setState('idle'); else if (e.name !== 'AbortError') fail(e.name === 'NotSupportedError' ? 'This stream’s format can’t be played here.' : e.message); });
      // radio-browser counts plays through this call (it also returns the stream URL, unused here).
      getServers().then((l) => fetch(`https://${l[0]}/json/url/${encodeURIComponent(current.stationuuid)}`).catch(() => {})).catch(() => {});
      mediaSession();
    }
    function stop() {
      clearTimeout(connectTimer);
      audio.pause(); audio.removeAttribute('src'); audio.load();
      setState('idle');
    }
    function fail(message) {
      clearTimeout(connectTimer);
      audio.pause(); audio.removeAttribute('src'); audio.load();
      setState('error', message);
    }
    let lastError = '';
    function setState(s, message = '') {
      state = s; lastError = message;
      sync(); render();
      if ('mediaSession' in navigator) try { navigator.mediaSession.playbackState = s === 'playing' || s === 'buffering' || s === 'connecting' ? 'playing' : current ? 'paused' : 'none'; } catch {}
    }
    audio.addEventListener('playing', () => { clearTimeout(connectTimer); if (state !== 'idle') setState('playing'); });
    audio.addEventListener('waiting', () => { if (state === 'playing') setState('buffering'); });
    audio.addEventListener('error', () => { if (audio.getAttribute('src') && state !== 'idle') fail('This station can’t be played right now.'); });
    audio.addEventListener('pause', () => { if (state === 'playing' || state === 'buffering') { audio.removeAttribute('src'); audio.load(); setState('idle'); } });
    function setVolume(v) {
      volume = Math.max(0, Math.min(1, v));
      if (volume > 0) lastVol = volume;
      audio.volume = volume;
      save(VOLUME_KEY, volume);
      sync();
    }
    function sync() {
      bar.classList.toggle('idle', !current);
      bar.dataset.state = state;
      barLogo.replaceChildren(current ? logo(current, 'rd-bar-img') : h('span', { class: 'rd-logo rd-nologo rd-bar-img', style: { '--h': 30 } }, icon('radio')));
      barName.textContent = current ? current.name : 'Nothing playing';
      barMeta.textContent = !current ? 'Pick a station to listen'
        : state === 'connecting' ? 'Connecting…' : state === 'buffering' ? 'Buffering…' : state === 'error' ? lastError || 'Couldn’t play this station' : metaLine(current) || 'Live';
      barMeta.classList.toggle('rd-error', state === 'error');
      onair.hidden = state !== 'playing';
      const fav = current && isFav(current);
      favBtn.hidden = !current;
      favBtn.classList.toggle('on', !!fav);
      favBtn.replaceChildren(icon('star'));
      favBtn.title = fav ? 'Remove from favourites' : 'Add to favourites'; favBtn.setAttribute('aria-label', favBtn.title);
      const live = state !== 'idle' && state !== 'error';
      playBtn.replaceChildren(icon(live ? 'stop' : 'play'));
      playBtn.title = live ? 'Stop' : 'Play'; playBtn.setAttribute('aria-label', playBtn.title);
      playBtn.disabled = !current;
      vol.value = Math.round(volume * 100); vol.style.setProperty('--p', Math.round(volume * 100) + '%');
      muteBtn.replaceChildren(icon(volume === 0 ? 'speaker-x' : volume < 0.5 ? 'speaker-low' : 'speaker-high'));
      win.setTitle(current && live ? `${current.name} · Radio` : 'Radio');
    }
    function mediaSession() {
      if (!('mediaSession' in navigator) || !current) return;
      try {
        navigator.mediaSession.metadata = new MediaMetadata({ title: current.name, artist: tagsOf(current).slice(0, 2).join(', ') || current.country || 'Radio', album: 'Radio',
          artwork: /^https:\/\//.test(current.favicon) ? [{ src: current.favicon }] : [] });
        const set = (a, fn) => { try { navigator.mediaSession.setActionHandler(a, fn); } catch {} };
        set('play', () => current && tune(current)); set('pause', () => stop()); set('stop', () => stop());
      } catch {}
    }

    win.el.addEventListener('keydown', (e) => {
      if (e.target.closest('input, textarea, select, button, [role="button"]')) return;
      if (e.key === ' ' && current) { e.preventDefault(); state === 'idle' || state === 'error' ? tune(current) : stop(); }
    });
    win.on('close', () => {
      closed = true; token++;
      clearTimeout(connectTimer); clearTimeout(debounce);
      audio.pause(); audio.removeAttribute('src'); audio.load();
      if ('mediaSession' in navigator) {
        try { navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = 'none'; } catch {}
        for (const a of ['play', 'pause', 'stop']) try { navigator.mediaSession.setActionHandler(a, null); } catch {}
      }
    });
    sync();
    refresh();
  },
});
})();