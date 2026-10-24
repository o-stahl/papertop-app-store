(() => {
const { h, icon, beep, notify } = papertop;

// Sudoku: every row, column and 3×3 box holds 1–9 once. Puzzles are generated here and always have
// exactly one solution. Clashing digits are marked; notes mode pencils small candidates in a cell.
const LEVELS = { easy: 38, medium: 46, hard: 53 }; // cells emptied
const BEST_KEY = 'papertop:sudoku-best';
const box = (i) => Math.floor(Math.floor(i / 9) / 3) * 3 + Math.floor((i % 9) / 3);
const PEERS = Array.from({ length: 81 }, (_, i) => {
  const s = new Set();
  for (let j = 0; j < 81; j++) if (j !== i && (Math.floor(j / 9) === Math.floor(i / 9) || j % 9 === i % 9 || box(j) === box(i))) s.add(j);
  return [...s];
});

// Candidates for cell i as a bitmask (bit d set = digit d allowed).
function candidates(g, i) {
  let used = 0;
  for (const p of PEERS[i]) used |= 1 << g[p];
  return 0b1111111110 & ~used;
}
const digitsOf = (mask) => { const out = []; for (let d = 1; d <= 9; d++) if (mask & (1 << d)) out.push(d); return out; };
// Puzzles come from a seed, so a shared link (papertop.share) makes the same puzzle again.
let rnd = Math.random;
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// Fills g in place (random order); true when solved.
function fill(g) {
  let best = -1, bestMask = 0, bestN = 10;
  for (let i = 0; i < 81; i++) if (!g[i]) {
    const m = candidates(g, i), n = digitsOf(m).length;
    if (n < bestN) { best = i; bestMask = m; bestN = n; if (!n) return false; }
  }
  if (best < 0) return true;
  for (const d of shuffle(digitsOf(bestMask))) { g[best] = d; if (fill(g)) return true; }
  g[best] = 0;
  return false;
}
// Number of solutions, counting no further than `limit`.
function count(g, limit = 2) {
  let best = -1, bestMask = 0, bestN = 10;
  for (let i = 0; i < 81; i++) if (!g[i]) {
    const m = candidates(g, i), n = digitsOf(m).length;
    if (n < bestN) { best = i; bestMask = m; bestN = n; if (!n) return 0; }
  }
  if (best < 0) return 1;
  let total = 0;
  for (const d of digitsOf(bestMask)) { g[best] = d; total += count(g, limit - total); if (total >= limit) break; }
  g[best] = 0;
  return total;
}
function generate(holes, seed) {
  rnd = papertop.seeded(seed);
  const solution = Array(81).fill(0);
  fill(solution);
  const puzzle = [...solution];
  let removed = 0;
  for (const i of shuffle([...Array(81).keys()])) {
    if (removed >= holes) break;
    const keep = puzzle[i];
    puzzle[i] = 0;
    if (count([...puzzle]) === 1) removed++; else puzzle[i] = keep;
  }
  rnd = Math.random;
  return { puzzle, solution };
}

papertop.registerApp({
  launch(win, args) {
    // seed: this puzzle's; challenge: { beat } while playing one from a shared link.
    let level = 'easy', puzzle, solution, values, notes, selected = -1, notesMode = false, history, seconds, timer, done, seed, challenge = null;
    const sv = papertop.gameSaves(win, {
      app: 'sudoku', args,
      capture: () => ({ level, puzzle, solution, values, notes: notes.map((s) => [...s]), seconds, selected, seed, challenge }),
      restore: (s) => {
        ({ level, puzzle, solution, values, seconds, selected } = s);
        seed = s.seed || null; challenge = s.challenge || null;
        notes = s.notes.map((a) => new Set(a));
        levelSel.value = level; history = []; done = false;
        startClock(); showBest(); render();
      },
      summary: () => `${level[0].toUpperCase() + level.slice(1)} · ${time(seconds)} · ${values.filter(Boolean).length} of 81`,
      inProgress: () => !done && !!puzzle,
    });
    const grid = h('div', { class: 'sdk-grid', role: 'grid', 'aria-label': 'Sudoku board' });
    const clock = papertop.gameStat('Time');
    const notesBtn = h('button', { class: 'btn', 'aria-pressed': 'false', title: 'Notes (N)', onclick: () => setNotes(!notesMode) }, icon('pencil-simple'), ' Notes');
    const pad = h('div', { class: 'sdk-pad' },
      ...Array.from({ length: 9 }, (_, i) => h('button', { class: 'btn', 'data-d': i + 1, onclick: () => enter(i + 1) }, String(i + 1))));
    const levelSel = h('select', { class: 'input te-size', 'aria-label': 'Difficulty', onchange: async () => { if (!(await sv.discard())) { levelSel.value = level; return; } level = levelSel.value; newGame(); } },
      Object.keys(LEVELS).map((l) => h('option', { value: l }, l[0].toUpperCase() + l.slice(1))));
    const bestEl = h('span', { class: 'muted sdk-best' });
    const pill = papertop.challengePill('');
    const shareBtn = h('button', { class: 'btn', hidden: true, title: 'Share this puzzle and your time', onclick: () => shareResult() }, icon('share-network'), ' Share');
    win.body.classList.add('sdk');
    win.body.append(
      h('div', { class: 'sdk-hud' }, clock.el,
        h('div', { class: 'sdk-tools' },
          h('button', { class: 'btn icon', title: 'Undo (Ctrl+Z)', 'aria-label': 'Undo', onclick: undo }, icon('arrow-counter-clockwise')),
          h('button', { class: 'btn icon', title: 'Erase (Backspace)', 'aria-label': 'Erase', onclick: () => enter(0) }, icon('eraser')),
          notesBtn, shareBtn, sv.button,
          h('button', { class: 'btn', onclick: async () => (await sv.discard()) && newGame() }, 'New'))),
      h('div', { class: 'sdk-stage' }, grid),
      pad,
      h('div', { class: 'app-status' }, levelSel, pill, bestEl));

    const cells = Array.from({ length: 81 }, (_, i) => {
      const el = h('button', { class: 'sdk-cell', role: 'gridcell', 'data-r': Math.floor(i / 9), 'data-c': i % 9, onclick: () => select(i) });
      grid.append(el);
      return el;
    });
    const best = () => { try { return JSON.parse(localStorage.getItem(BEST_KEY) || '{}'); } catch { return {}; } };
    const time = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

    // A new puzzle; from a shared link, that link's puzzle ({ level, seed, beat }).
    function newGame(ch) {
      if (ch && LEVELS[ch.level]) { level = ch.level; levelSel.value = level; }
      seed = ch?.seed || papertop.newSeed();
      challenge = ch && +ch.beat > 0 ? { beat: +ch.beat, by: ch.by || '' } : null;
      ({ puzzle, solution } = generate(LEVELS[level], seed));
      values = [...puzzle]; notes = Array.from({ length: 81 }, () => new Set());
      history = []; selected = puzzle.indexOf(0); done = false; seconds = 0;
      startClock(); showBest(); render();
      sv.fresh();
    }
    function startClock() {
      clearInterval(timer); timer = setInterval(() => { if (!done && win.el.classList.contains('active')) { seconds++; clock.set(time(seconds)); } }, 1000);
      clock.set(time(seconds));
    }
    function showBest() {
      const b = best()[level]; bestEl.textContent = b ? `Best: ${time(b)}` : 'No best time yet';
      pill.hidden = !challenge; pill.lastChild.textContent = challenge ? papertop.beatText(challenge.by, time(challenge.beat)) : '';
      shareBtn.hidden = !done;
    }
    function setNotes(on) { notesMode = on; notesBtn.classList.toggle('on', on); notesBtn.setAttribute('aria-pressed', String(on)); }
    function select(i) { selected = i; render(); }
    function clashes(i) { return values[i] && PEERS[i].some((p) => values[p] === values[i]); }
    function enter(d) {
      if (done || selected < 0 || puzzle[selected]) return;
      const i = selected;
      history.push({ i, v: values[i], n: new Set(notes[i]) });
      if (notesMode && d) {
        if (values[i]) return history.pop();
        notes[i].has(d) ? notes[i].delete(d) : notes[i].add(d);
      } else {
        values[i] = values[i] === d ? 0 : d;
        notes[i].clear();
        // A placed digit clears that note from the cells it sees.
        if (values[i]) for (const p of PEERS[i]) notes[p].delete(values[i]);
        beep(clashes(i) ? 200 : 520 + d * 20, 0.03, 'triangle', 0.02);
      }
      render();
      if (values.every((v, j) => v === solution[j])) finish();
      sv.touch();
    }
    function undo() {
      const last = history.pop();
      if (!last || done) return;
      values[last.i] = last.v; notes[last.i] = last.n; selected = last.i;
      render(); sv.touch();
    }
    function finish() {
      done = true; clearInterval(timer);
      const b = best();
      const record = !b[level] || seconds < b[level];
      if (record) { b[level] = seconds; try { localStorage.setItem(BEST_KEY, JSON.stringify(b)); } catch {} }
      bestEl.textContent = `Best: ${time(b[level])}`;
      grid.classList.add('solved');
      shareBtn.hidden = false;
      beep(880, 0.2, 'triangle', 0.05);
      const vs = challenge ? ` Against ${papertop.challengeWho(challenge.by)} ${time(challenge.beat)}: ${papertop.challengeVerdict(seconds, challenge.beat)}.` : '';
      notify(record ? 'New best time!' : 'Solved', `${level[0].toUpperCase() + level.slice(1)} in ${time(seconds)}.${vs}`, 'grid-nine', { actions: [{ label: 'Share', action: () => shareResult() }] });
    }
    // The solved grid for the share card: givens in ink, your digits in green.
    function gridArt() {
      const cellsSvg = values.map((v, i) => {
        const x = (i % 9) * 30 + 15, y = Math.floor(i / 9) * 30 + 21;
        return v ? `<text x="${x}" y="${y}" text-anchor="middle" font-family="Manrope, sans-serif" font-size="17" font-weight="${puzzle[i] ? 800 : 600}" fill="${puzzle[i] ? '#1C1A17' : '#2F8F5B'}">${v}</text>` : '';
      }).join('');
      const lines = Array.from({ length: 10 }, (_, k) => `<path d="M${k * 30} 0V270M0 ${k * 30}H270" stroke="#1C1A17" stroke-width="${k % 3 ? 0.8 : 2.4}"/>`).join('');
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-12 -12 294 294" width="294" height="294"><rect x="-12" y="-12" width="294" height="294" fill="#F2EEE6"/><rect width="270" height="270" fill="#FBF9F5"/>${cellsSvg}${lines}</svg>`;
    }
    function shareResult() {
      const L = level[0].toUpperCase() + level.slice(1);
      papertop.share(win, {
        app: 'sudoku', title: `Solved a ${level} Sudoku in ${time(seconds)}`,
        lines: [['Time', time(seconds)], ['Level', L]],
        text: `I solved this ${level} Sudoku in ${time(seconds)} on Papertop. Same puzzle, your turn:`,
        art: gridArt(), challenge: { level, seed, beat: seconds },
      });
    }
    function render() {
      grid.classList.toggle('solved', done);
      const sv = selected >= 0 ? values[selected] : 0;
      const counts = Array(10).fill(0);
      values.forEach((v) => counts[v]++);
      cells.forEach((el, i) => {
        el.className = 'sdk-cell' + (puzzle[i] ? ' given' : '') + (i === selected ? ' sel' : '')
          + (selected >= 0 && PEERS[selected].includes(i) ? ' peer' : '') + (sv && values[i] === sv ? ' same' : '') + (clashes(i) && !puzzle[i] ? ' clash' : '');
        if (values[i]) el.textContent = values[i];
        else if (notes[i].size) el.replaceChildren(h('span', { class: 'sdk-notes' }, Array.from({ length: 9 }, (_, k) => h('i', {}, notes[i].has(k + 1) ? String(k + 1) : ''))));
        else el.textContent = '';
        el.setAttribute('aria-label', `Row ${Math.floor(i / 9) + 1}, column ${i % 9 + 1}: ${values[i] || 'empty'}`);
      });
      // A digit placed nine times is finished; its pad button dims.
      pad.querySelectorAll('[data-d]').forEach((b) => b.classList.toggle('used', counts[+b.dataset.d] >= 9));
    }

    win.el.tabIndex = -1;
    win.el.addEventListener('keydown', (e) => {
      if (e.target.closest('select, input')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); return undo(); }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[1-9]$/.test(e.key)) { e.preventDefault(); return enter(+e.key); }
      if (['Backspace', 'Delete', '0'].includes(e.key)) { e.preventDefault(); return enter(0); }
      if (e.key.toLowerCase() === 'n') { e.preventDefault(); return setNotes(!notesMode); }
      const mv = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (mv) {
        e.preventDefault();
        const s = selected < 0 ? 0 : selected;
        const r = Math.floor(s / 9), c = s % 9;
        select(mv === -9 ? ((r + 8) % 9) * 9 + c : mv === 9 ? ((r + 1) % 9) * 9 + c : mv === -1 ? r * 9 + (c + 8) % 9 : r * 9 + (c + 1) % 9);
      }
    });
    win.on('focus', () => win.el.focus());
    win.on('close', () => clearInterval(timer));
    newGame(args.challenge);
    win.el.focus();
  },
});
})();