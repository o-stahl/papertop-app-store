(() => {
const { h, icon, esc, loadScript, menuAt } = papertop;

// Reads English Wikipedia live: nothing is stored locally except your recent searches and articles.
// Wikipedia's APIs allow browser requests (origin=*):
//   - suggestions as you type: generator=prefixsearch with each page's description and thumbnail
//   - search: list=search (total hits, a spelling suggestion, 20 at a time with "Load more")
//   - articles: the rendered page HTML and its sections (action=parse), sanitized with DOMPurify
//   - the home page's daily picks: the REST feed /feed/featured/{yyyy}/{mm}/{dd}
// Links to other articles open here (with Back and Forward), footnotes scroll within the article, and
// everything else (other sites, files, help pages) opens in a new tab.
const SITE = 'https://en.wikipedia.org';
const API = SITE + '/w/api.php';
const REST = SITE + '/api/rest_v1';
const q = (params, signal) => fetch(`${API}?${new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', ...params })}`, { signal })
  .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
const plain = (htmlText) => new DOMParser().parseFromString(htmlText, 'text/html').body.textContent || '';
const pageUrl = (title) => `${SITE}/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
const PAGE = 20; // search results per request
// Page chrome that means nothing outside Wikipedia (navigation boxes, maintenance notices, edit links).
const STRIP = '.mw-editsection, .navbox, .vertical-navbox, .navbox-styles, .metadata, .ambox, .noprint, .sistersitebox, .mw-empty-elt, .taxobox-edit-taxonomy, .mw-jump-link, style, link';
// Namespaces that aren't articles: their links go to Wikipedia itself.
const OTHER_NS = /^(File|Image|Template|Template talk|Help|Special|Category|Wikipedia|Portal|Talk|User|User talk|MediaWiki|Module|Draft|Media):/i;

// Recent searches and articles, newest first. Kept in localStorage (in its App Data folder).
const RECENT_KEY = 'papertop:wiki-recent', RECENT_MAX = 12;
const loadRecent = () => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch { return []; } };
function remember(kind, value) {
  const list = loadRecent().filter((r) => !(r.kind === kind && r.value.toLowerCase() === value.toLowerCase()));
  list.unshift({ kind, value, t: Date.now() });
  localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX)));
}

// Search snippets come as HTML with <span class="searchmatch">; only the text and the matches are kept.
const snippet = (html) => [...new DOMParser().parseFromString(html, 'text/html').body.childNodes]
  .map((n) => (n.classList?.contains('searchmatch') ? h('mark', {}, n.textContent) : n.textContent));
// Feed text (In the news) links articles as "./Title"; rebuilt as text plus /wiki/ links, nothing else kept.
function richText(html) {
  const out = [];
  const walk = (node) => node.childNodes.forEach((n) => {
    if (n.nodeType === 3) out.push(n.textContent);
    else if (n.nodeName === 'A' && /^\.\//.test(n.getAttribute('href') || '')) out.push(h('a', { href: '/wiki/' + n.getAttribute('href').slice(2) }, n.textContent));
    else walk(n);
  });
  walk(new DOMParser().parseFromString(html, 'text/html').body);
  return out;
}
// The day's picks, fetched once per day per session (yesterday's when today's isn't out yet).
const feeds = new Map();
function featured() {
  const day = (d) => `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
  const today = new Date(), key = day(today);
  if (!feeds.has(key)) {
    const get = (k) => fetch(`${REST}/feed/featured/${k}`).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    feeds.set(key, get(key).catch(() => get(day(new Date(today - 864e5)))).catch((e) => { feeds.delete(key); throw e; }));
  }
  return feeds.get(key);
}
const fmtDate = (iso) => new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });

let nextId = 1;
papertop.registerApp({
  launch(win, args = {}) {
    const history = [], forward = [];
    let current = null; // { kind: 'home' | 'search' | 'article', value, title, sections, node, scroll }
    const sugId = 'wk-sug-' + nextId++;
    const input = h('input', { class: 'input wk-search', type: 'search', placeholder: 'Search Wikipedia', 'aria-label': 'Search Wikipedia', autocomplete: 'off', spellcheck: 'false',
      role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': sugId });
    const sug = h('div', { class: 'wk-suggest', id: sugId, role: 'listbox', 'aria-label': 'Suggestions', hidden: true });
    const btn = (name, title, onclick) => h('button', { type: 'button', class: 'btn icon', title, 'aria-label': title, onclick }, icon(name));
    const back = btn('caret-left', 'Back (Alt+←)', () => step(history, forward));
    const fwd = btn('caret-right', 'Forward (Alt+→)', () => step(forward, history));
    const homeBtn = btn('house', 'Wiki home', () => go({ kind: 'home' }));
    const contents = btn('list-bullets', 'Contents', () => menuAt(contents, (current?.sections || []).map((s) => ({
      label: ' '.repeat(Math.max(0, s.toclevel - 1)) + plain(s.line), action: () => scrollToId(s.anchor) }))));
    contents.setAttribute('aria-haspopup', 'menu');
    const external = btn('arrow-square-out', 'Open on Wikipedia', () => current?.url && window.open(current.url, '_blank', 'noopener'));
    const view = h('div', { class: 'wk-view' });
    win.body.classList.add('wiki');
    win.body.append(
      h('form', { class: 'app-toolbar wk-bar', onsubmit: (e) => { e.preventDefault(); const t = input.value.trim(); if (t) go({ kind: 'search', value: t }); } },
        back, fwd, homeBtn, h('div', { class: 'wk-field' }, input, sug),
        h('button', { class: 'btn', type: 'button', title: 'A random article', onclick: random }, 'Random'), contents, external),
      view);

    /* ---------- navigation ---------- */
    // Leaving a page keeps what it showed and where it was scrolled, so Back and Forward return to it
    // instantly. Only finished pages are kept (not a half-loaded one).
    function leave() { if (current) { current.scroll = view.scrollTop; current.node = current.done ? view.firstElementChild : null; } }
    function go(page, record = true) {
      closeSuggest();
      if (record && current) { leave(); history.push(current); forward.length = 0; }
      current = page;
      sync();
      if (page.kind === 'search') { input.value = page.value; remember('search', page.value); }
      else input.value = '';
      if (page.node) { view.replaceChildren(page.node); view.scrollTop = page.scroll || 0; win.setTitle(page.title || 'Wiki'); if (page.kind === 'home') home(); return; }
      if (page.kind === 'search') search(page);
      else if (page.kind === 'article') article(page);
      else home();
    }
    function step(from, to) { if (!from.length) return; leave(); to.push(current); current = null; go(from.pop(), false); }
    function sync() {
      back.disabled = !history.length; fwd.disabled = !forward.length;
      external.disabled = current?.kind !== 'article' || !current.url;
      contents.disabled = !(current?.kind === 'article' && current.sections?.length);
      homeBtn.disabled = current?.kind === 'home';
    }
    const show = (page, node) => { if (page !== current) return false; view.replaceChildren(node); view.scrollTop = 0; return true; };
    const busy = (page, text) => show(page, h('div', { class: 'wk-page' }, h('p', { class: 'muted wk-status' }, text)));
    const fail = (page, e, retry) => show(page, h('div', { class: 'wk-page wk-empty' }, papertop.glyph('wifi-slash'), h('h2', {}, 'Couldn’t reach Wikipedia'),
      h('p', { class: 'muted' }, e.message), h('button', { class: 'btn', type: 'button', onclick: retry }, 'Try again')));

    /* ---------- home ---------- */
    async function home() {
      const page = current;
      page.title = 'Wiki'; page.done = true;
      win.setTitle('Wiki');
      const feedBox = h('div', { class: 'wk-feed' }, h('p', { class: 'muted wk-status' }, 'Loading today’s picks from Wikipedia…'));
      const recent = loadRecent();
      const recentBox = recent.length ? h('section', { class: 'wk-card wk-recent' },
        h('header', { class: 'wk-card-head' }, h('h3', {}, 'Recent'), h('button', { class: 'btn wk-clear', type: 'button', onclick: () => { localStorage.removeItem(RECENT_KEY); home(); } }, 'Clear')),
        h('div', { class: 'wk-chips' }, recent.map((r) => h('button', { type: 'button', class: 'wk-chip', title: r.kind === 'search' ? `Search for “${r.value}”` : r.value,
          onclick: () => go({ kind: r.kind, value: r.value }) }, icon(r.kind === 'search' ? 'magnifying-glass' : 'article'), h('span', {}, r.value))))) : null;
      if (!show(page, h('div', { class: 'wk-page wk-home' },
        h('header', { class: 'wk-hero' },
          h('div', { class: 'wk-nameplate' }, h('span', { class: 'wk-wordmark' }, 'Wikipedia'), h('span', { class: 'wk-tagline' }, 'The Free Encyclopedia')),
          h('p', { class: 'muted' }, 'Wiki reads English Wikipedia live: more than six million articles, written and kept up by volunteers. Search above, follow links, or start with today’s picks.')),
        recentBox, feedBox,
        h('footer', { class: 'wk-foot muted' }, 'Articles and pictures from ', h('a', { href: SITE }, 'Wikipedia'), ' and Wikimedia Commons, under CC BY-SA 4.0 and the licences shown with each picture. ',
          h('a', { href: 'https://donate.wikimedia.org' }, 'Support Wikipedia'), '.')))) return;
      try {
        const f = await featured();
        if (page !== current) return;
        const cards = [];
        if (f.tfa) cards.push(h('section', { class: 'wk-card wk-tfa' },
          h('header', { class: 'wk-card-head' }, h('h3', {}, 'Today’s featured article')),
          h('div', { class: 'wk-tfa-body' },
            f.tfa.thumbnail ? h('img', { class: 'wk-tfa-img', src: f.tfa.thumbnail.source, alt: '', loading: 'lazy' }) : null,
            h('div', {}, h('a', { class: 'wk-tfa-title', href: '/wiki/' + f.tfa.titles.canonical }, f.tfa.titles.normalized),
              f.tfa.description ? h('p', { class: 'muted wk-desc' }, f.tfa.description) : null,
              h('p', { class: 'wk-extract' }, f.tfa.extract)))));
        const read = (f.mostread?.articles || []).filter((a) => !OTHER_NS.test(a.titles.normalized) && a.titles.normalized !== 'Main Page').slice(0, 8);
        if (read.length) cards.push(h('section', { class: 'wk-card' },
          h('header', { class: 'wk-card-head' }, h('h3', {}, 'Most read yesterday')),
          h('ol', { class: 'wk-ranked' }, read.map((a) => h('li', {},
            h('a', { href: '/wiki/' + a.titles.canonical }, a.titles.normalized),
            h('span', { class: 'muted wk-views' }, `${a.views.toLocaleString()} views`),
            a.description ? h('small', { class: 'muted' }, a.description) : null)))));
        if (f.news?.length) cards.push(h('section', { class: 'wk-card' },
          h('header', { class: 'wk-card-head' }, h('h3', {}, 'In the news')),
          h('ul', { class: 'wk-list' }, f.news.slice(0, 4).map((n) => h('li', {}, richText(n.story))))));
        if (f.onthisday?.length) cards.push(h('section', { class: 'wk-card' },
          h('header', { class: 'wk-card-head' }, h('h3', {}, `On this day · ${new Date().toLocaleDateString([], { day: 'numeric', month: 'long' })}`)),
          h('ul', { class: 'wk-list wk-years' }, f.onthisday.slice(0, 5).map((e) => h('li', {}, h('b', {}, String(e.year)),
            h('span', {}, e.text, ' ', e.pages?.[0] ? h('a', { href: '/wiki/' + e.pages[0].titles.canonical }, '›') : null))))));
        if (f.image?.thumbnail) cards.push(h('section', { class: 'wk-card wk-potd' },
          h('header', { class: 'wk-card-head' }, h('h3', {}, 'Picture of the day')),
          h('a', { href: f.image.file_page, class: 'wk-potd-link' }, h('img', { src: f.image.thumbnail.source, alt: plain(f.image.description?.text || ''), loading: 'lazy' })),
          f.image.description?.text ? h('p', { class: 'muted wk-caption' }, plain(f.image.description.text)) : null,
          f.image.artist?.text ? h('p', { class: 'muted wk-credit-line' }, 'By ', plain(f.image.artist.text)) : null));
        feedBox.replaceChildren(...cards);
      } catch {
        if (page === current) feedBox.replaceChildren(h('p', { class: 'muted wk-status' }, 'Couldn’t load today’s picks from Wikipedia. Search still works when you’re online.'));
      }
    }

    /* ---------- search ---------- */
    async function search(page) {
      const text = page.value;
      busy(page, 'Searching…');
      let offset = 0, total = 0, shown = 0;
      const list = h('ol', { class: 'wk-results', start: 1 });
      const count = h('p', { class: 'wk-count' });
      const more = h('button', { class: 'btn wk-more', type: 'button', onclick: () => load() }, 'Load more');
      const node = h('div', { class: 'wk-page' }, count, list, more);
      async function load() {
        more.disabled = true; more.textContent = 'Loading…';
        try {
          const json = await q({ action: 'query', list: 'search', srsearch: text, srlimit: String(PAGE), sroffset: String(offset), srinfo: 'totalhits|suggestion', srprop: 'snippet|wordcount|timestamp' });
          if (page !== current && offset === 0) return;
          const hits = json.query?.search || [], info = json.query?.searchinfo || {};
          total = info.totalhits ?? total;
          if (offset === 0) {
            page.title = `Wiki · ${text}`; win.setTitle(page.title);
            if (!show(page, node)) return;
            if (info.suggestion) node.prepend(h('p', { class: 'wk-didyou' }, 'Did you mean ', h('button', { type: 'button', class: 'wk-inline', onclick: () => go({ kind: 'search', value: info.suggestion }) }, info.suggestion), '?'));
          }
          list.append(...hits.map((r) => h('li', {}, h('button', { type: 'button', class: 'wk-hit', onclick: () => go({ kind: 'article', value: r.title }) },
            h('strong', {}, r.title), h('span', { class: 'wk-snippet' }, snippet(r.snippet), '…'),
            h('small', { class: 'muted' }, `${r.wordcount.toLocaleString()} words · edited ${fmtDate(r.timestamp)}`)))));
          shown += hits.length;
          offset = json.continue?.sroffset ?? 0;
          count.textContent = !total ? `No articles match “${text}”.` : shown >= total ? `${total.toLocaleString()} result${total === 1 ? '' : 's'} for “${text}”` : `Showing ${shown.toLocaleString()} of ${total.toLocaleString()} results for “${text}”`;
          more.hidden = !offset; more.disabled = false; more.textContent = `Load ${Math.min(PAGE, total - shown).toLocaleString()} more`;
          page.done = true;
        } catch (e) {
          if (offset === 0) fail(page, e, () => search(page));
          else { more.disabled = false; more.textContent = 'Couldn’t load more. Try again'; }
        }
      }
      load();
    }

    /* ---------- articles ---------- */
    // `value` is the title, optionally with #section.
    async function article(page) {
      const [title, section] = page.value.split('#');
      busy(page, 'Loading…');
      try {
        const [json] = await Promise.all([
          q({ action: 'parse', page: title, prop: 'text|sections', redirects: '1', disableeditsection: '1', disabletoc: '1' }),
          loadScript('https://cdn.jsdelivr.net/npm/dompurify@3.4.16/dist/purify.min.js').catch(() => null),
        ]);
        if (page !== current) return;
        if (json.error) return show(page, h('div', { class: 'wk-page wk-empty' }, papertop.glyph('question'), h('h2', {}, json.error.code === 'missingtitle' ? `No article called “${title}”` : 'Couldn’t open that article'),
          h('p', { class: 'muted' }, json.error.code === 'missingtitle' ? '' : json.error.info), h('button', { class: 'btn', type: 'button', onclick: () => go({ kind: 'search', value: title }) }, `Search for “${title}”`)));
        const { title: found, text, sections } = json.parse;
        page.url = pageUrl(found); page.sections = sections || []; page.title = `Wiki · ${found}`;
        remember('article', found);
        // Addresses starting // (images, sounds, videos on upload.wikimedia.org) get https: before the HTML is
        // parsed: a sound or video starts loading as soon as it's parsed, and // would take the page's scheme.
        const fixed = text.replace(/(=")\/\//g, '$1https://').replace(/(,\s*)\/\/(?=[a-z0-9.-]+\.[a-z]{2,}\/)/gi, '$1https://');
        const safe = window.DOMPurify ? window.DOMPurify.sanitize(fixed, { FORBID_TAGS: ['style', 'link'] }) : `<p>${esc(plain(fixed))}</p>`;
        const body = h('div', { class: 'wk-body', html: safe });
        body.querySelectorAll(STRIP).forEach((el) => el.remove());
        // Image addresses are protocol-relative (//upload.wikimedia.org/…).
        body.querySelectorAll('img').forEach((img) => {
          if (img.getAttribute('src')?.startsWith('//')) img.src = 'https:' + img.getAttribute('src');
          if (img.srcset) img.srcset = img.srcset.replace(/(^|,\s*)\/\//g, '$1https://');
          img.loading = 'lazy';
        });
        if (!show(page, h('div', { class: 'wk-page' }, h('article', { class: 'wk-article' },
          h('h1', {}, found), body,
          h('p', { class: 'muted wk-credit' }, 'From ', h('a', { href: page.url }, 'Wikipedia'), ', the free encyclopedia. Text under CC BY-SA 4.0.'))))) return;
        page.done = true;
        win.setTitle(page.title); sync();
        if (section) scrollToId(section);
      } catch (e) { fail(page, e, () => article(page)); }
    }
    function scrollToId(id) {
      const target = [...view.querySelectorAll('[id]')].find((el) => el.id === id || el.id === decodeURIComponent(id));
      target?.scrollIntoView({ block: 'start' });
    }
    async function random() {
      try {
        const json = await q({ action: 'query', list: 'random', rnnamespace: '0', rnlimit: '1' });
        const t = json.query?.random?.[0]?.title;
        if (t) go({ kind: 'article', value: t });
      } catch { papertop.notify('Wiki', 'Couldn’t reach Wikipedia.', 'warning'); }
    }
    // Links anywhere in the view.
    view.addEventListener('click', (e) => {
      const a = e.target.closest('a[href]');
      if (!a) return;
      e.preventDefault();
      const href = a.getAttribute('href');
      if (a.classList.contains('new')) return; // an article that doesn't exist yet
      if (href.startsWith('#')) return scrollToId(href.slice(1));
      if (href.startsWith('/wiki/')) {
        const [path, hash] = href.slice(6).split('#');
        const title = decodeURIComponent(path).replace(/_/g, ' ');
        if (!OTHER_NS.test(title)) {
          if (current?.kind === 'article' && current.value.split('#')[0] === title && hash) return scrollToId(hash);
          return go({ kind: 'article', value: title + (hash ? '#' + hash : '') });
        }
      }
      // anything else: on Wikipedia or another site, in a new tab
      const url = href.startsWith('//') ? 'https:' + href : href.startsWith('/') ? SITE + href : href;
      if (/^https?:/i.test(url)) window.open(url, '_blank', 'noopener');
    });

    /* ---------- suggestions as you type ---------- */
    // Matching article titles (with their short description and picture), then "Search for …". With an
    // empty box, the recent searches and articles. Arrow keys move, Enter opens, Esc closes.
    let items = [], active = -1, timer = 0, ctl = null;
    function closeSuggest() { sug.hidden = true; items = []; active = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); ctl?.abort(); clearTimeout(timer); }
    function showSuggest(list, heading) {
      items = list; active = -1;
      if (!list.length) return closeSuggest();
      sug.replaceChildren(heading ? h('div', { class: 'wk-sug-head' }, heading) : '', ...list.map((it, i) => h('button', { type: 'button', class: 'wk-sug' + (it.all ? ' all' : ''), id: `${sugId}-${i}`, role: 'option', tabindex: -1,
        onpointerdown: (e) => e.preventDefault(), onclick: () => choose(it) },
        it.thumb ? h('img', { src: it.thumb, alt: '', class: 'wk-sug-img' }) : h('span', { class: 'wk-sug-icon' }, icon(it.all ? 'magnifying-glass' : it.recent ? (it.kind === 'search' ? 'clock-counter-clockwise' : 'article') : 'article')),
        h('span', { class: 'wk-sug-text' }, h('strong', {}, it.all ? `Search for “${it.value}”` : it.value), it.desc ? h('small', {}, it.desc) : null))));
      sug.hidden = false;
      input.setAttribute('aria-expanded', 'true');
    }
    function highlight(i) {
      active = (i + 1 + items.length + 1) % (items.length + 1) - 1; // -1..length-1, wrapping; -1 is the text box itself
      sug.querySelectorAll('.wk-sug').forEach((el, k) => el.classList.toggle('active', k === active));
      if (active >= 0) { input.setAttribute('aria-activedescendant', `${sugId}-${active}`); sug.children[active + (sug.firstElementChild?.classList.contains('wk-sug-head') ? 1 : 0)]?.scrollIntoView({ block: 'nearest' }); }
      else input.removeAttribute('aria-activedescendant');
    }
    function choose(it) { closeSuggest(); go({ kind: it.kind === 'search' ? 'search' : 'article', value: it.value }); }
    async function suggest() {
      const text = input.value.trim();
      ctl?.abort();
      if (!text) return showSuggest(loadRecent().slice(0, 6).map((r) => ({ kind: r.kind, value: r.value, recent: true })), 'Recent');
      ctl = new AbortController();
      try {
        const json = await q({ action: 'query', generator: 'prefixsearch', gpssearch: text, gpslimit: '7', prop: 'description|pageimages', piprop: 'thumbnail', pithumbsize: '64', pilimit: '7', redirects: '1' }, ctl.signal);
        if (input.value.trim() !== text || document.activeElement !== input) return;
        const pages = (json.query?.pages || []).sort((a, b) => a.index - b.index);
        showSuggest([...pages.map((p) => ({ kind: 'article', value: p.title, desc: p.description, thumb: p.thumbnail?.source })), { kind: 'search', value: text, all: true }]);
      } catch (e) { if (e.name !== 'AbortError') closeSuggest(); }
    }
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(suggest, 150); });
    input.addEventListener('focus', () => { if (!input.value.trim()) suggest(); });
    input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) closeSuggest(); }, 100));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (sug.hidden) { suggest(); return; }
        e.preventDefault(); highlight(active + (e.key === 'ArrowDown' ? 1 : -1));
      } else if (e.key === 'Enter' && !sug.hidden && active >= 0) { e.preventDefault(); choose(items[active]); }
      else if (e.key === 'Escape' && !sug.hidden) { e.stopPropagation(); closeSuggest(); }
    });

    /* ---------- keys ---------- */
    win.el.addEventListener('keydown', (e) => {
      const typing = e.target.closest('input, textarea, select, [contenteditable]');
      if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); step(history, forward); }
      else if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); step(forward, history); }
      else if (e.key === '/' && !typing) { e.preventDefault(); input.focus(); input.select(); }
    });
    win.on('args', (a) => a.article ? go({ kind: 'article', value: a.article }) : a.search && go({ kind: 'search', value: a.search }));

    go(args.article ? { kind: 'article', value: args.article } : args.search ? { kind: 'search', value: args.search } : { kind: 'home' }, false);
  },
});
})();