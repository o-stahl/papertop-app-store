(() => {
const { h, beep, notify } = papertop;

// Memory: turn two cards at a time; a matching pair stays face up. Fewest turns wins.
const LEVELS = { small: [4, 4], large: [6, 6] };
const FACES = ['sun', 'moon', 'cloud', 'star', 'heart', 'leaf', 'fish', 'cat', 'dog', 'bird', 'flower', 'tree', 'anchor', 'bell',
  'bicycle', 'cactus', 'coffee', 'crown', 'diamond', 'ghost', 'key', 'lightning', 'music-note', 'planet', 'rocket', 'umbrella', 'pizza', 'ice-cream', 'butterfly', 'snowflake'];
// Each face has its own hue, from the same pastel family as the app tiles.
const HUES = ['#FFD2B8', '#D9CCFF', '#BFE0FF', '#D7F5A8', '#F4B8D8', '#FBE3C4', '#BFE8D4', '#F7E08A', '#FFB997', '#C8D4FF'];
const BEST_KEY = 'papertop:memory-best';

papertop.registerApp({
  launch(win, args) {
    let level = 'small', cards, open, turns, pairs, locked, seconds, timer;
    const sv = papertop.gameSaves(win, {
      app: 'memory', args,
      capture: () => ({ level, faces: cards.map((c) => c.f), found: cards.map((c) => (c.done ? 1 : 0)).join(''), turns, pairs, seconds }),
      restore: (s) => {
        level = s.level; levelSel.value = level;
        reset(true, s);
      },
      summary: () => `${level === 'small' ? '4 × 4' : '6 × 6'} · ${pairs} of ${cards.length / 2} pairs · ${turns} turn${turns === 1 ? '' : 's'}`,
      inProgress: () => turns > 0 && pairs < cards.length / 2,
    });
    const grid = h('div', { class: 'mem-grid' });
    const turnsEl = papertop.gameStat('Turns'), clock = papertop.gameStat('Time');
    const time = () => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    const levelSel = h('select', { class: 'input te-size', 'aria-label': 'Board size', onchange: async () => { if (!(await sv.discard())) { levelSel.value = level; return; } level = levelSel.value; reset(true); } },
      h('option', { value: 'small' }, '4 × 4'), h('option', { value: 'large' }, '6 × 6'));
    const bestEl = h('span', { class: 'muted mem-best' });
    win.body.classList.add('mem');
    win.body.append(
      h('div', { class: 'game-hud mem-hud' }, turnsEl.el, clock.el, h('span', { class: 'game-gap' }), sv.button, h('button', { class: 'btn', onclick: async () => (await sv.discard()) && reset() }, 'New game')),
      h('div', { class: 'mem-stage' }, grid),
      h('div', { class: 'app-status' }, levelSel, bestEl));

    const best = () => { try { return JSON.parse(localStorage.getItem(BEST_KEY) || '{}'); } catch { return {}; } };
    const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

    // A new board, or (from a save) the saved one with its found pairs face up.
    function reset(resize = false, saved = null) {
      const [rows, cols] = LEVELS[level];
      clearInterval(timer); timer = null;
      open = []; turns = saved?.turns || 0; pairs = saved?.pairs || 0; locked = false; seconds = saved?.seconds || 0;
      const faces = shuffle([...FACES]).slice(0, (rows * cols) / 2);
      cards = saved ? saved.faces.map((f, i) => ({ f, done: saved.found[i] === '1' })) : shuffle([...faces, ...faces].map((f) => ({ f })));
      grid.style.setProperty('--cols', cols);
      grid.replaceChildren(...cards.map((card, i) => {
        card.el = h('button', { class: 'mem-card', 'aria-label': 'Hidden card', style: { '--hue': HUES[FACES.indexOf(card.f) % HUES.length] }, onclick: () => flip(card) },
          h('span', { class: 'mem-inner' }, h('span', { class: 'mem-back' }), h('span', { class: 'mem-face' }, papertop.glyph(card.f))));
        card.i = i;
        if (card.done) { card.el.classList.add('up', 'done'); card.el.setAttribute('aria-label', card.f.replace(/-/g, ' ')); }
        return card.el;
      }));
      if (saved && turns) timer = setInterval(() => { seconds++; hud(); }, 1000);
      if (resize && !win.maximized) win.resize(cols === 6 ? 520 : 400, cols === 6 ? 640 : 520);
      const b = best()[level];
      bestEl.textContent = b ? `Best: ${b} turns` : 'No best yet';
      hud();
      sv.fresh();
    }
    function hud() {
      turnsEl.set(turns);
      clock.set(time());
    }
    function flip(card) {
      if (locked || card.done || open.includes(card)) return;
      if (!timer) timer = setInterval(() => { seconds++; hud(); }, 1000);
      card.el.classList.add('up'); card.el.setAttribute('aria-label', card.f.replace(/-/g, ' '));
      open.push(card);
      beep(520, 0.03, 'triangle', 0.02);
      if (open.length < 2) return;
      turns++; hud(); sv.touch();
      const [a, b] = open;
      if (a.f === b.f) {
        a.done = b.done = true; open = []; pairs++;
        setTimeout(() => { a.el.classList.add('done'); b.el.classList.add('done'); beep(760, 0.08, 'triangle', 0.03); }, 250);
        if (pairs === cards.length / 2) finish();
        sv.touch();
        return;
      }
      locked = true;
      setTimeout(() => {
        [a, b].forEach((c) => { c.el.classList.remove('up'); c.el.setAttribute('aria-label', 'Hidden card'); });
        open = []; locked = false;
      }, 850);
    }
    function finish() {
      clearInterval(timer); timer = null;
      const b = best();
      const record = !b[level] || turns < b[level];
      if (record) { b[level] = turns; try { localStorage.setItem(BEST_KEY, JSON.stringify(b)); } catch {} }
      bestEl.textContent = `Best: ${b[level]} turns`;
      setTimeout(() => notify(record ? 'New best!' : 'All pairs found', `${turns} turns in ${time()}`, 'cards'), 400);
    }
    win.on('close', () => clearInterval(timer));
    reset();
  },
});
})();