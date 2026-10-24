(() => {
const { h, icon, fs, esc, prompt, confirm, notify, menuAt, contextMenu } = papertop;
const basename = (p) => String(p).split('/').pop();

// Flashcards: decks of two-sided cards, studied with spaced repetition. A deck is a .deck file (JSON)
// in ~/Documents/Flashcards (any .deck file opens too). Each card carries its own schedule, and every
// answer goes into the deck's log, which the streak and the stats are counted from.
// It runs sandboxed, so files go through the SDK, which answers later: the decks it shows are kept in
// `decks` (path → the file's text), read again when files change, and written back as they change.
const DIR = '/home/Documents/Flashcards';
const MIME = 'application/x-papertop-flashcards';
const MIN = 60e3, DAY = 86400e3;
const STEPS = [1, 10];   // learning steps for new cards, in minutes
const RELEARN = [10];    // and for a review card that was forgotten
const AHEAD = 20 * MIN;  // with nothing else left, learning cards due this soon are shown early
const LOG_MAX = 5000;
const GRADES = [[1, 'Again'], [2, 'Hard'], [3, 'Good'], [4, 'Easy']];

/* ---------- scheduling (SM-2, with learning steps) ---------- */
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const inDays = (now, days) => { const d = new Date(startOfDay(now)); d.setDate(d.getDate() + days); return d.getTime(); };
const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const isLearning = (c) => c.state === 'learn' || c.state === 'relearn';
function graduate(n, days, now) { n.state = 'review'; n.step = 0; n.ivl = days; n.due = inDays(now, days); return n; }
// The card after answering it with grade 1–4 (Again, Hard, Good, Easy) at time `now`.
function schedule(c, grade, now) {
  const n = { ...c, reps: (c.reps || 0) + 1, last: now, lapses: c.lapses || 0, ease: c.ease || 2.5 };
  if (c.state === 'review') {
    const ivl = c.ivl || 1;
    if (grade === 1) { n.lapses++; n.ease = Math.max(1.3, n.ease - 0.2); n.ivl = Math.max(1, Math.round(ivl * 0.5)); n.state = 'relearn'; n.step = 0; n.due = now + RELEARN[0] * MIN; return n; }
    if (grade === 2) { n.ease = Math.max(1.3, n.ease - 0.15); return graduate(n, Math.max(ivl + 1, Math.round(ivl * 1.2)), now); }
    if (grade === 3) return graduate(n, Math.max(ivl + 1, Math.round(ivl * n.ease)), now);
    n.ease += 0.15;
    return graduate(n, Math.max(ivl + 2, Math.round(ivl * n.ease * 1.3)), now);
  }
  // new, learning or relearning
  const re = c.state === 'relearn', steps = re ? RELEARN : STEPS, step = c.state === 'new' ? 0 : Math.min(c.step || 0, steps.length - 1);
  n.state = re ? 'relearn' : 'learn';
  if (grade === 1) { n.step = 0; n.due = now + steps[0] * MIN; return n; }
  if (grade === 2) { n.step = step; n.due = now + Math.round(((steps[step] + (steps[step + 1] ?? steps[step] * 1.5)) / 2) * MIN); return n; }
  if (grade === 3) {
    if (step + 1 < steps.length) { n.step = step + 1; n.due = now + steps[step + 1] * MIN; return n; }
    return graduate(n, re ? Math.max(1, c.ivl || 1) : 1, now);
  }
  return graduate(n, re ? Math.max(1, c.ivl || 1) + 1 : 4, now);
}
// How long until the card comes back, for the answer buttons: "<1m", "10m", "1d", "4d", "2.1mo", "1.3y".
function after(n, now) {
  if (n.state === 'review') {
    const d = n.ivl;
    return d < 30 ? `${d}d` : d < 365 ? `${+(d / 30.4).toFixed(1)}mo` : `${+(d / 365).toFixed(1)}y`;
  }
  const m = Math.round((n.due - now) / MIN);
  return m < 1 ? '<1m' : m < 60 ? `${m}m` : `${+(m / 60).toFixed(1)}h`;
}
// Cards in a deck by what they are today.
function counts(deck, now) {
  const today = startOfDay(now);
  const introduced = (deck.log || []).filter((e) => e[0] >= today && e[3] === 'new').length;
  const fresh = deck.cards.filter((c) => c.state === 'new').length;
  return {
    new: Math.max(0, Math.min(fresh, (deck.newPerDay ?? 20) - introduced)),
    learn: deck.cards.filter((c) => isLearning(c) && c.due < inDays(now, 1)).length,
    due: deck.cards.filter((c) => c.state === 'review' && c.due <= now).length,
  };
}
// The next card to study, or null. Learning cards that are due come first, then reviews, then new
// cards (up to the deck's daily limit); with nothing else left, learning cards due within 20 minutes.
function nextCard(deck, now) {
  const c = counts(deck, now);
  const by = (a, b) => a.due - b.due;
  const learnNow = deck.cards.filter((x) => isLearning(x) && x.due <= now).sort(by);
  if (learnNow.length) return learnNow[0];
  const reviews = deck.cards.filter((x) => x.state === 'review' && x.due <= now).sort(by);
  if (reviews.length) return reviews[0];
  if (c.new) return deck.cards.find((x) => x.state === 'new');
  const soon = deck.cards.filter((x) => isLearning(x) && x.due <= now + AHEAD).sort(by);
  return soon[0] || null;
}
// When the next learning card later today is due (for "come back in 8 min"), or null.
const nextLater = (deck, now) => deck.cards.filter((x) => isLearning(x) && x.due < inDays(now, 1)).map((x) => x.due).sort((a, b) => a - b)[0] ?? null;

/* ---------- text ---------- */
// A little Markdown: **bold**, *italic* or _italic_, `code`, and line breaks.
const md = (s) => esc(s || '')
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
  .replace(/(^|\W)_([^_\s][^_]*)_(?=\W|$)/g, '$1<em>$2</em>')
  .replace(/\n/g, '<br>');
const plain = (s) => (s || '').replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim();

// CSV or TSV (tab, semicolon or comma, whichever the first line has most of), with quoted fields.
function parseCSV(text) {
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1); // a byte-order mark
  const first = text.split('\n')[0];
  const delim = ['\t', ';', ','].map((d) => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"' && cell === '') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
const csvCell = (s) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
const toCSV = (deck) => deck.cards.map((c) => [c.front, c.back].map(csvCell).join(',')).join('\n') + '\n';
function cardsFromRows(rows) {
  if (rows.length && /^(front|question|term|word)$/i.test(rows[0][0]?.trim())) rows = rows.slice(1);
  return rows.filter((r) => (r[0] || '').trim()).map((r) => newCard(r[0].trim(), (r[1] || '').trim()));
}

/* ---------- decks ---------- */
let idSeq = 0;
const newCard = (front, back) => ({ id: Date.now().toString(36) + (idSeq++).toString(36) + Math.random().toString(36).slice(2, 5), front, back, state: 'new', due: 0, ivl: 0, ease: 2.5, reps: 0, lapses: 0, step: 0, added: Date.now() });
const newDeck = (name, cards = []) => ({ 'papertop-flashcards': 1, name, newPerDay: 20, cards, log: [] });
const decks = new Map();
function readDeck(path) {
  try {
    const d = JSON.parse(decks.get(path));
    if (!d || !Array.isArray(d.cards)) return null;
    d.name ||= basename(path).replace(/\.deck$/i, '');
    d.log ||= [];
    return d;
  } catch { return null; }
}
function writeDeck(path, deck) {
  if (deck.log.length > LOG_MAX) deck.log = deck.log.slice(-LOG_MAX);
  const text = JSON.stringify(deck);
  decks.set(path, text);
  return fs.write(path, text, MIME).catch((e) => notify('Couldn’t save the deck', e.message, 'warning'));
}
// The decks in the folder (and `extra` ones opened from elsewhere), read into `decks`.
async function readDecks(extra) {
  const paths = [];
  try { for (const e of await fs.list(DIR)) if (e.type === 'file' && /\.deck$/i.test(e.name)) paths.push(DIR + '/' + e.name); } catch {}
  for (const p of extra) if (!paths.includes(p)) paths.push(p);
  const texts = await Promise.all(paths.map((p) => fs.read(p).catch(() => null)));
  decks.clear();
  paths.forEach((p, i) => { if (texts[i] != null) decks.set(p, texts[i]); });
}
const SAMPLE = [['France', 'Paris'], ['Japan', 'Tokyo'], ['Canada', 'Ottawa'], ['Australia', 'Canberra'], ['Brazil', 'Brasília'], ['Egypt', 'Cairo'],
  ['Finland', 'Helsinki'], ['Kenya', 'Nairobi'], ['Mexico', 'Mexico City'], ['New Zealand', 'Wellington'], ['Norway', 'Oslo'], ['Peru', 'Lima'],
  ['Philippines', 'Manila'], ['South Korea', 'Seoul'], ['Spain', 'Madrid'], ['Turkey', 'Ankara'], ['Vietnam', 'Hanoi'], ['Morocco', 'Rabat'],
  ['Argentina', 'Buenos Aires'], ['Canada’s largest city?', '**Toronto**: the capital is Ottawa'], ['Iceland', 'Reykjavík'], ['Chile', 'Santiago'],
  ['Thailand', 'Bangkok'], ['Portugal', 'Lisbon']];
async function ensureDir() {
  if (await fs.exists(DIR)) return;
  try { await fs.mkdir(DIR); } catch { return; }
  await writeDeck(DIR + '/World capitals.deck', newDeck('World capitals', SAMPLE.map(([f, b]) => newCard(f.endsWith('?') ? f : `Capital of **${f}**`, b))));
}
// Days in a row with at least one answer, ending today (or yesterday, if nothing yet today).
function streakOf(days, now) {
  let d = startOfDay(now), n = 0;
  if (!days.has(dayKey(d))) d = inDays(d, -1);
  while (days.has(dayKey(d))) { n++; d = inDays(d, -1); }
  return n;
}

// The study card's width grows with the window; its text shrinks for long answers.
const textSize = (s) => { const n = plain(s).length; return n < 24 ? 'xl' : n < 80 ? 'l' : n < 240 ? 'm' : 's'; };

papertop.registerApp({
  launch(win, args) {
    let view = 'decks', path = null, deck = null, flipped = false, card = null, undo = null, editing = null, filter = '', waitTimer = 0;
    const extra = new Set(); // decks opened from outside the folder, listed while the window is open
    const main = h('div', { class: 'fc-main' });
    const status = h('div', { class: 'app-status fc-status' });
    win.body.classList.add('fc');
    win.body.append(main, status);

    const deckPaths = () => [...decks.keys()];
    const allDecks = () => deckPaths().map((p) => ({ path: p, deck: readDeck(p) }));
    const save = () => { if (path && deck) writeDeck(path, deck); };
    const answeredDays = (decks) => new Set(decks.flatMap(({ deck: d }) => (d?.log || []).map((e) => dayKey(e[0]))));
    function footer() {
      const decks = allDecks(), now = Date.now(), today = startOfDay(now);
      const streak = streakOf(answeredDays(decks), now);
      const todayN = decks.reduce((n, { deck: d }) => n + (d?.log || []).filter((e) => e[0] >= today).length, 0);
      status.replaceChildren(h('span', { class: 'fc-streak' + (streak ? ' on' : '') }, icon('flame'), streak ? `${streak}-day streak` : 'No streak yet'),
        h('span', { class: 'muted' }, `${todayN} answered today`));
    }
    function go(v) { clearTimeout(waitTimer); view = v; flipped = false; render(); main.scrollTop = 0; }
    function render() {
      win.setTitle(view === 'decks' || !deck ? 'Flashcards' : deck.name);
      ({ decks: decksView, study: studyView, edit: editView, stats: statsView })[view]();
      footer();
    }
    const bar = (...kids) => h('div', { class: 'app-toolbar fc-bar' }, ...kids);
    const back = () => h('button', { class: 'btn icon', title: 'All decks', 'aria-label': 'All decks', 'data-keep': '', onclick: () => go('decks') }, icon('caret-left'));
    const fit = (el) => { requestAnimationFrame(() => el.querySelectorAll('.app-toolbar').forEach((b) => papertop.fitBar(b))); return el; };
    function open(p, to) {
      const d = readDeck(p);
      if (!d) return notify('Couldn’t open that deck', basename(p), 'warning');
      path = p; deck = d; undo = null; editing = null; filter = '';
      if (!p.startsWith(DIR + '/')) extra.add(p);
      go(to);
    }

    /* ---------- the deck list ---------- */
    function deckMenu(p, d) {
      return [
        { label: 'Study', icon: 'play', action: () => open(p, 'study') },
        { label: 'Edit cards', icon: 'pencil-simple', action: () => open(p, 'edit') },
        '-',
        { label: 'Rename…', icon: 'textbox', action: () => renameDeck(p, d) },
        { label: 'Export as CSV…', icon: 'file-csv', action: () => exportCSV(p, d) },
        { label: 'Reset progress…', icon: 'arrow-counter-clockwise', action: () => resetDeck(p, d) },
        { label: 'Show in Files', icon: 'folder-open', action: () => papertop.files.reveal(p) },
        '-',
        { label: 'Move Deck to Trash', icon: 'trash', action: () => deleteDeck(p) },
      ];
    }
    function decksView() {
      const now = Date.now();
      const decks = allDecks();
      const rows = decks.map(({ path: p, deck: d }) => {
        if (!d) return h('div', { class: 'fc-deck broken' }, h('div', { class: 'fc-deck-info' }, h('strong', {}, basename(p)), h('span', { class: 'muted' }, 'This file isn’t a deck.')));
        const c = counts(d, now), total = c.new + c.learn + c.due;
        const more = h('button', { class: 'btn icon', title: 'More', 'aria-label': `More for ${d.name}`, 'aria-haspopup': 'menu', onclick: () => menuAt(more, deckMenu(p, d)) }, icon('dots-three'));
        return h('div', { class: 'fc-deck', oncontextmenu: (e) => { e.preventDefault(); contextMenu(e.clientX, e.clientY, deckMenu(p, d)); } },
          h('button', { class: 'fc-deck-info', onclick: () => open(p, 'study') },
            h('strong', {}, d.name),
            h('span', { class: 'muted' }, `${d.cards.length} card${d.cards.length === 1 ? '' : 's'}`)),
          h('span', { class: 'fc-counts', title: 'New · Learning · Due' },
            h('b', { class: 'n-new' + (c.new ? '' : ' zero') }, c.new), h('b', { class: 'n-learn' + (c.learn ? '' : ' zero') }, c.learn), h('b', { class: 'n-due' + (c.due ? '' : ' zero') }, c.due)),
          h('span', { class: 'fc-deck-tools' },
            h('button', { class: 'btn icon', title: 'Edit cards', 'aria-label': `Edit ${d.name}`, onclick: () => open(p, 'edit') }, icon('pencil-simple')),
            more,
            h('button', { class: 'btn' + (total ? ' primary' : ''), onclick: () => open(p, 'study') }, 'Study')));
      });
      main.replaceChildren(fit(h('div', { class: 'fc-page' },
        bar(h('strong', { class: 'fc-title' }, 'Decks'), h('span', { class: 'fc-legend' }, h('i', { class: 'n-new' }), 'new', h('i', { class: 'n-learn' }), 'learning', h('i', { class: 'n-due' }), 'due'),
          h('span', { style: { flex: 1 } }),
          h('button', { class: 'btn icon', title: 'Stats', 'aria-label': 'Stats', onclick: () => go('stats') }, icon('chart-bar')),
          h('button', { class: 'btn icon', title: 'Import CSV…', 'aria-label': 'Import CSV', onclick: () => importCSV(null) }, icon('upload-simple')),
          h('button', { class: 'btn', 'data-keep': '', onclick: newDeckAsk }, icon('plus'), ' New deck')),
        rows.length ? h('div', { class: 'fc-decks' }, rows)
          : h('div', { class: 'fc-empty' }, icon('cards-three'), h('p', {}, 'No decks yet.'), h('button', { class: 'btn primary', onclick: newDeckAsk }, 'New deck')))));
    }
    async function newDeckAsk() {
      const name = (await prompt(win, 'Name the new deck:', 'New deck'))?.trim();
      if (!name) return;
      const p = await fs.uniqueName(DIR, name.replace(/[\/\\:]/g, '-') + '.deck');
      await writeDeck(p, newDeck(name));
      open(p, 'edit');
    }
    async function renameDeck(p, d) {
      const name = (await prompt(win, 'Rename the deck:', d.name))?.trim();
      if (!name || name === d.name) return;
      d.name = name; await writeDeck(p, d);
      // The file follows the name when it can.
      const target = p.slice(0, p.lastIndexOf('/')) + '/' + name.replace(/[\/\\:]/g, '-') + '.deck';
      let now = p;
      if (target !== p && !(await fs.exists(target))) {
        try { await fs.move(p, target); now = target; decks.set(target, decks.get(p)); decks.delete(p); if (extra.delete(p)) extra.add(target); } catch {}
      }
      if (path === p) { path = now; deck = d; }
      render();
    }
    async function resetDeck(p, d) {
      if (!(await confirm(win, `Reset progress in “${d.name}”? Every card becomes new again; the cards themselves stay.`, 'Reset'))) return;
      d.cards = d.cards.map((c) => ({ ...newCard(c.front, c.back), id: c.id, added: c.added }));
      writeDeck(p, d);
      if (path === p) deck = d;
      render();
    }
    // To the Trash, with Undo.
    async function deleteDeck(p) {
      if (!(await fs.trash(p))) return;
      extra.delete(p); decks.delete(p);
      if (path === p) { path = null; deck = null; }
      go('decks');
    }
    async function exportCSV(p, d) {
      const r = await papertop.files.save({ title: 'Export as CSV', dir: '~/Documents', name: `${d.name.replace(/[\/\\:]/g, '-')}.csv`, types: [{ label: 'CSV', ext: ['csv'] }], content: toCSV(d), mime: 'text/csv' });
      if (r) notify('Exported', r.path.replace('/home/', '~/'), 'export');
    }
    // Import a CSV/TSV (front, back per row): into `into` (a deck path), or as a new deck.
    async function importCSV(into) {
      const r = await papertop.files.open({ title: 'Import cards', dir: '~/Documents', types: [{ label: 'CSV or TSV', ext: ['csv', 'tsv', 'txt'] }] });
      if (!r) return;
      try {
        const text = String(r.content ?? '');
        // (A file the file system keeps as a data: URL.)
        const decoded = /^data:[^,]*;base64,/.test(text) ? new TextDecoder().decode(Uint8Array.from(atob(text.slice(text.indexOf(',') + 1)), (c) => c.charCodeAt(0))) : text;
        const cards = cardsFromRows(parseCSV(decoded));
        if (!cards.length) return notify('No cards in that file', 'Each row needs a front and a back, separated by a comma or a tab.', 'warning');
        if (into) {
          deck.cards.push(...cards); save();
          notify('Cards imported', `${cards.length} added to ${deck.name}`, 'cards-three');
          render();
        } else {
          const name = r.name.replace(/\.[^.]+$/, '');
          const p = await fs.uniqueName(DIR, name + '.deck');
          await writeDeck(p, newDeck(name, cards));
          notify('Deck imported', `${name} · ${cards.length} cards`, 'cards-three');
          open(p, 'edit');
        }
      } catch (e) { notify('Couldn’t import that file', e.message, 'warning'); }
    }

    /* ---------- studying ---------- */
    function studyView() {
      clearTimeout(waitTimer);
      const now = Date.now();
      card = nextCard(deck, now);
      const c = counts(deck, now);
      const kind = !card ? '' : card.state === 'new' ? 'new' : isLearning(card) ? 'learn' : 'due';
      const head = bar(back(), h('strong', { class: 'fc-title' }, deck.name),
        h('span', { class: 'fc-counts', title: 'New · Learning · Due' },
          h('b', { class: 'n-new' + (kind === 'new' ? ' cur' : '') + (c.new ? '' : ' zero') }, c.new),
          h('b', { class: 'n-learn' + (kind === 'learn' ? ' cur' : '') + (c.learn ? '' : ' zero') }, c.learn),
          h('b', { class: 'n-due' + (kind === 'due' ? ' cur' : '') + (c.due ? '' : ' zero') }, c.due)),
        h('span', { style: { flex: 1 } }),
        h('button', { class: 'btn icon', title: 'Undo last answer (Z)', 'aria-label': 'Undo last answer', disabled: !undo, onclick: undoAnswer }, icon('arrow-counter-clockwise')),
        h('button', { class: 'btn icon', title: 'Edit this card (E)', 'aria-label': 'Edit this card', disabled: !card, onclick: () => card && editCard(card) }, icon('pencil-simple')),
        h('button', { class: 'btn', onclick: () => go('edit') }, 'Cards'));
      if (!card) {
        const later = nextLater(deck, now);
        if (later) waitTimer = setTimeout(() => view === 'study' && render(), Math.min(later - now - AHEAD + 1000, 2 ** 31 - 1));
        const tomorrow = deck.cards.filter((x) => x.state === 'review' && x.due < inDays(now, 2)).length;
        const msg = !deck.cards.length ? 'This deck has no cards yet.'
          : later ? `Done for now. The next card is back in ${Math.max(1, Math.round((later - now) / MIN))} min.`
            : `All done for today.${tomorrow ? ` ${tomorrow} card${tomorrow === 1 ? '' : 's'} due tomorrow.` : ''}`;
        main.replaceChildren(fit(h('div', { class: 'fc-page' }, head,
          h('div', { class: 'fc-done' }, icon(deck.cards.length ? 'check-circle' : 'cards-three'), h('p', {}, msg),
            h('div', { class: 'fc-done-row' },
              h('button', { class: 'btn', onclick: () => go('decks') }, 'All decks'),
              h('button', { class: 'btn' + (deck.cards.length ? '' : ' primary'), onclick: () => go('edit') }, deck.cards.length ? 'Edit cards' : 'Add cards'))))));
        return;
      }
      const face = (cls, s, extra_) => h('div', { class: `fc-face ${cls}` }, extra_, h('div', { class: `fc-text t-${textSize(s)}`, html: md(s) || '<span class="muted">(empty)</span>' }));
      const cardEl = h('div', { class: 'fc-card' + (flipped ? ' flipped' : ''), role: 'button', tabindex: 0, 'aria-label': flipped ? 'Answer' : 'Question: tap to show the answer', onclick: () => !flipped && flip() },
        h('div', { class: 'fc-inner' },
          face('front', card.front, h('span', { class: 'fc-tag' }, kind === 'new' ? 'New' : kind === 'learn' ? 'Learning' : 'Review')),
          face('back', card.back, h('div', { class: 'fc-recap', html: md(card.front) }))));
      const controls = flipped
        ? h('div', { class: 'fc-grades' }, GRADES.map(([g, label]) => h('button', { class: `btn fc-grade g${g}`, onclick: () => answer(g) },
          h('strong', {}, label), h('small', {}, after(schedule(card, g, now), now)), h('kbd', {}, g))))
        : h('div', { class: 'fc-grades' }, h('button', { class: 'btn primary fc-show', onclick: flip }, 'Show answer', h('kbd', {}, 'Space')));
      main.replaceChildren(fit(h('div', { class: 'fc-page fc-study' }, head, h('div', { class: 'fc-stage' }, cardEl), controls)));
    }
    function flip() {
      if (!card || flipped) return;
      flipped = true;
      const el = main.querySelector('.fc-card');
      el?.classList.add('flipped');
      // swap the controls without rebuilding the card, so the flip animates
      const now = Date.now();
      main.querySelector('.fc-grades')?.replaceWith(h('div', { class: 'fc-grades' }, GRADES.map(([g, label]) => h('button', { class: `btn fc-grade g${g}`, onclick: () => answer(g) },
        h('strong', {}, label), h('small', {}, after(schedule(card, g, now), now)), h('kbd', {}, g)))));
      el?.setAttribute('aria-label', 'Answer');
    }
    function answer(g) {
      if (!card || !flipped) return;
      const now = Date.now(), i = deck.cards.findIndex((x) => x.id === card.id);
      if (i < 0) return;
      undo = { prev: deck.cards[i], log: deck.log.length };
      deck.cards[i] = schedule(card, g, now);
      deck.log.push([now, card.id, g, card.state]);
      save();
      flipped = false;
      render();
    }
    function undoAnswer() {
      if (!undo) return;
      const i = deck.cards.findIndex((x) => x.id === undo.prev.id);
      if (i >= 0) deck.cards[i] = undo.prev;
      deck.log.length = Math.min(deck.log.length, undo.log);
      undo = null; save(); flipped = false;
      go('study');
    }
    // A sheet with the card's two sides.
    function editCard(c) {
      const front = h('textarea', { class: 'input fc-field', rows: 3, 'aria-label': 'Front' }), backF = h('textarea', { class: 'input fc-field', rows: 3, 'aria-label': 'Back' });
      front.value = c.front; backF.value = c.back;
      const done = () => overlay.remove();
      const overlay = h('div', { class: 'sheet-overlay' }, h('form', { class: 'sheet fc-sheet', onsubmit: (e) => {
        e.preventDefault();
        const x = deck.cards.find((y) => y.id === c.id);
        if (x) { x.front = front.value.trim(); x.back = backF.value.trim(); save(); }
        done(); render();
      } },
        h('p', {}, h('strong', {}, 'Edit card')),
        h('label', { class: 'fc-label' }, 'Front', front), h('label', { class: 'fc-label' }, 'Back', backF),
        h('div', { class: 'sheet-actions' }, h('button', { type: 'button', class: 'btn', onclick: done }, 'Cancel'), h('button', { type: 'submit', class: 'btn primary' }, 'Save'))));
      overlay.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') done(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) overlay.querySelector('form').requestSubmit(); });
      win.el.append(overlay);
      front.focus();
    }

    /* ---------- editing a deck ---------- */
    function editView() {
      const now = Date.now();
      const front = h('textarea', { class: 'input fc-field', rows: 2, placeholder: 'Front: the question', 'aria-label': 'Front' });
      const backF = h('textarea', { class: 'input fc-field', rows: 2, placeholder: 'Back: the answer', 'aria-label': 'Back' });
      const cur = editing && deck.cards.find((c) => c.id === editing);
      if (cur) { front.value = cur.front; backF.value = cur.back; }
      const submit = () => {
        const f = front.value.trim(), b = backF.value.trim();
        if (!f) return front.focus();
        if (cur) { cur.front = f; cur.back = b; editing = null; }
        else deck.cards.push(newCard(f, b));
        save(); render();
        main.querySelector('.fc-form textarea')?.focus();
      };
      const keys = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); } if (e.key === 'Escape' && cur) { editing = null; render(); } };
      front.addEventListener('keydown', keys); backF.addEventListener('keydown', keys);
      const form = h('div', { class: 'fc-form' + (cur ? ' editing' : '') },
        h('div', { class: 'fc-form-fields' }, front, backF),
        h('div', { class: 'fc-form-row' },
          h('span', { class: 'muted fc-hint' }, '**bold**, *italic*, `code` · Ctrl+Enter to ', cur ? 'save' : 'add'),
          cur && h('button', { class: 'btn', onclick: async () => { if (await confirm(win, 'Delete this card?', 'Delete')) { deck.cards = deck.cards.filter((c) => c.id !== cur.id); editing = null; save(); render(); } } }, icon('trash'), ' Delete'),
          cur && h('button', { class: 'btn', onclick: () => { editing = null; render(); } }, 'Cancel'),
          h('button', { class: 'btn primary', onclick: submit }, cur ? 'Save card' : 'Add card')));
      const search = h('input', { class: 'input fc-search', type: 'search', placeholder: 'Search cards', 'aria-label': 'Search cards', value: filter,
        oninput: () => { filter = search.value; renderList(); } });
      const list = h('div', { class: 'fc-cards' });
      const when = (c) => c.state === 'new' ? ['New', 'n-new'] : isLearning(c) ? ['Learning', 'n-learn']
        : c.due <= now ? ['Due', 'n-due'] : [`In ${after({ state: 'review', ivl: Math.max(1, Math.round((c.due - startOfDay(now)) / DAY)) }, now)}`, ''];
      function renderList() {
        const q = filter.trim().toLowerCase();
        const shown = deck.cards.filter((c) => !q || (c.front + ' ' + c.back).toLowerCase().includes(q));
        list.replaceChildren(...(shown.length ? shown.map((c) => {
          const [label, cls] = when(c);
          return h('button', { class: 'fc-row' + (c.id === editing ? ' active' : ''), onclick: () => { editing = c.id; render(); main.querySelector('.fc-form textarea')?.focus(); } },
            h('span', { class: 'fc-row-front' }, plain(c.front) || '(empty)'), h('span', { class: 'fc-row-back muted' }, plain(c.back)),
            h('span', { class: 'fc-state ' + cls }, label));
        }) : [h('p', { class: 'muted fc-none' }, q ? 'No cards match.' : 'No cards yet: add the first one above.')]));
      }
      renderList();
      const more = h('button', { class: 'btn icon', title: 'More', 'aria-label': 'More', 'aria-haspopup': 'menu', onclick: () => menuAt(more, [
        { label: 'Import CSV into this deck…', icon: 'upload-simple', action: () => importCSV(path) },
        ...deckMenu(path, deck).slice(3),
      ]) }, icon('dots-three'));
      main.replaceChildren(fit(h('div', { class: 'fc-page' },
        bar(back(), h('strong', { class: 'fc-title' }, deck.name), h('span', { class: 'muted fc-sub' }, `${deck.cards.length} cards`), h('span', { style: { flex: 1 } }),
          search, more, h('button', { class: 'btn primary', 'data-keep': '', onclick: () => go('study') }, 'Study')),
        form, list)));
    }

    /* ---------- stats ---------- */
    function statsView() {
      const now = Date.now(), decks = allDecks().filter((x) => x.deck);
      const log = decks.flatMap(({ deck: d }) => d.log);
      const days = answeredDays(decks);
      const perDay = [...Array(30)].map((_, i) => { const d0 = inDays(now, i - 29), d1 = inDays(now, i - 28); return { t: d0, n: log.filter((e) => e[0] >= d0 && e[0] < d1).length }; });
      const peak = Math.max(1, ...perDay.map((d) => d.n));
      const recent = log.filter((e) => e[0] >= inDays(now, -29) && e[3] === 'review');
      const kept = recent.length ? Math.round(100 * recent.filter((e) => e[2] > 1).length / recent.length) : null;
      const cards = decks.flatMap(({ deck: d }) => d.cards);
      const groups = [['New', cards.filter((c) => c.state === 'new').length, 'n-new'], ['Learning', cards.filter(isLearning).length, 'n-learn'],
        ['Young', cards.filter((c) => c.state === 'review' && c.ivl < 21).length, 'n-young'], ['Mature', cards.filter((c) => c.state === 'review' && c.ivl >= 21).length, 'n-due']];
      const stat = (label, value) => h('div', { class: 'game-stat fc-stat' }, h('small', {}, label), h('strong', {}, value));
      main.replaceChildren(fit(h('div', { class: 'fc-page' },
        bar(back(), h('strong', { class: 'fc-title' }, 'Stats')),
        h('div', { class: 'fc-stats' },
          h('div', { class: 'fc-stat-row' }, stat('Streak', `${streakOf(days, now)} d`), stat('Today', perDay[29].n), stat('30 days', perDay.reduce((n, d) => n + d.n, 0)), stat('Remembered', kept == null ? '–' : `${kept}%`)),
          h('h3', {}, 'Answers, last 30 days'),
          h('div', { class: 'fc-chart', role: 'img', 'aria-label': `Answers per day for the last 30 days, at most ${peak}` },
            perDay.map((d) => h('span', { class: 'fc-col' + (d.n ? '' : ' empty'), style: { '--v': d.n / peak }, title: `${new Date(d.t).toLocaleDateString([], { day: 'numeric', month: 'short' })}: ${d.n}` }))),
          h('div', { class: 'fc-axis muted' }, h('span', {}, '30 days ago'), h('span', {}, 'Today')),
          h('h3', {}, `Cards · ${cards.length}`),
          h('div', { class: 'fc-split' }, groups.map(([l, n, cls]) => n ? h('span', { class: cls, style: { flex: n }, title: `${l}: ${n}` }) : null)),
          h('div', { class: 'fc-split-legend' }, groups.map(([l, n, cls]) => h('span', {}, h('i', { class: cls }), `${l} ${n}`)))))));
    }

    /* ---------- keys, files ---------- */
    win.el.tabIndex = -1;
    win.el.addEventListener('keydown', (e) => {
      if (view !== 'study' || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input, textarea, .sheet-overlay')) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flipped ? answer(3) : flip(); }
      else if (flipped && /^[1-4]$/.test(e.key)) { e.preventDefault(); answer(+e.key); }
      else if (e.key === 'z' || e.key === 'Z') { e.preventDefault(); undoAnswer(); }
      else if ((e.key === 'e' || e.key === 'E') && card) { e.preventDefault(); editCard(card); }
      else if (e.key === 'Escape') { e.preventDefault(); go('decks'); }
    });
    win.on('focus', () => { if (!win.el.contains(document.activeElement)) win.el.focus(); });
    // A deck it was opened with comes with the args (the SDK's `file`: { path, content }).
    const openFile = (f) => { decks.set(f.path, String(f.content)); extra.add(f.path); open(f.path, 'study'); };
    let queued = 0, closed = false;
    const off = fs.onChange(() => {
      if (view !== 'decks' && view !== 'stats') return;
      cancelAnimationFrame(queued);
      queued = requestAnimationFrame(async () => { await readDecks(extra); if (!closed && (view === 'decks' || view === 'stats')) render(); });
    });
    win.on('close', () => { closed = true; off(); clearTimeout(waitTimer); });
    win.on('args', (a) => a.file && openFile(a.file));
    main.append(h('div', { class: 'fc-empty' }, icon('cards-three'), h('p', { class: 'muted' }, 'Opening your decks…')));
    ensureDir().then(() => readDecks(extra)).then(() => { if (args.file) openFile(args.file); else render(); });
  },
});
})();