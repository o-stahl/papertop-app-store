(() => {
const { h, icon, beep, notify } = papertop;

// Nonogram: fill the cells so each row and column shows runs of the lengths in its clue. Puzzles are
// random pictures kept only when line-by-line logic solves them completely, so each has exactly one
// solution and never needs a guess.
// ---- logic ----
// Clues of a line: the lengths of its runs of filled cells ([] for an empty line).
function clues(line) {
  const out = []; let run = 0;
  for (const v of line) { if (v === 1) run++; else if (run) { out.push(run); run = 0; } }
  if (run) out.push(run);
  return out;
}
// One line of the line solver. `line` holds -1 (unknown), 1 (filled) or 0 (empty). Returns the line with
// every cell that all placements of the clues agree on filled in, or null if no placement fits.
function solveLine(cl, line) {
  const n = line.length, k = cl.length;
  // fit[i][j]: cells i.. can hold clues j.. (block j may start at i or later)
  const fit = Array.from({ length: n + 2 }, () => new Int8Array(k + 1));
  for (let i = n + 1; i >= 0; i--) {
    for (let j = k; j >= 0; j--) {
      if (i >= n) { fit[i][j] = j === k ? 1 : 0; continue; }
      let ok = 0;
      if (j === k) { ok = line[i] !== 1 && fit[i + 1][j] ? 1 : 0; fit[i][j] = ok; continue; }
      if (line[i] !== 1 && fit[i + 1][j]) ok = 1;
      const L = cl[j];
      if (!ok && i + L <= n) {
        let clear = true;
        for (let t = i; t < i + L; t++) if (line[t] === 0) { clear = false; break; }
        if (clear && (i + L === n || line[i + L] !== 1) && fit[Math.min(n + 1, i + L + 1)][j + 1]) ok = 1;
      }
      fit[i][j] = ok;
    }
  }
  if (!fit[0][0]) return null;
  const canFill = new Uint8Array(n), canEmpty = new Uint8Array(n);
  const seen = Array.from({ length: n + 2 }, () => new Uint8Array(k + 1));
  const stack = [[0, 0]]; seen[0][0] = 1;
  while (stack.length) {
    const [i, j] = stack.pop();
    if (i >= n) continue;
    if (j === k) { for (let t = i; t < n; t++) canEmpty[t] = 1; continue; }
    if (line[i] !== 1 && fit[i + 1][j]) { canEmpty[i] = 1; if (!seen[i + 1][j]) { seen[i + 1][j] = 1; stack.push([i + 1, j]); } }
    const L = cl[j];
    if (i + L <= n) {
      let clear = true;
      for (let t = i; t < i + L; t++) if (line[t] === 0) { clear = false; break; }
      const next = Math.min(n + 1, i + L + 1);
      if (clear && (i + L === n || line[i + L] !== 1) && fit[next][j + 1]) {
        for (let t = i; t < i + L; t++) canFill[t] = 1;
        if (i + L < n) canEmpty[i + L] = 1;
        if (!seen[next][j + 1]) { seen[next][j + 1] = 1; stack.push([next, j + 1]); }
      }
    }
  }
  const out = line.slice();
  for (let t = 0; t < n; t++) {
    if (!canFill[t] && !canEmpty[t]) return null;
    out[t] = canFill[t] && canEmpty[t] ? -1 : canFill[t] ? 1 : 0;
  }
  return out;
}
// Solve the whole puzzle line by line. Returns the grid (row-major, -1 where undecided) or null on a
// contradiction. A grid with no -1 left is the one solution, found without guessing.
function lineSolve(n, rowClues, colClues) {
  const g = new Array(n * n).fill(-1);
  let changed = true, rounds = 0;
  const dirtyR = new Array(n).fill(true), dirtyC = new Array(n).fill(true);
  while (changed && rounds++ < 200) {
    changed = false;
    for (let r = 0; r < n; r++) {
      if (!dirtyR[r]) continue; dirtyR[r] = false;
      const line = g.slice(r * n, r * n + n), out = solveLine(rowClues[r], line);
      if (!out) return null;
      for (let c = 0; c < n; c++) if (out[c] !== line[c]) { g[r * n + c] = out[c]; dirtyC[c] = true; changed = true; }
    }
    for (let c = 0; c < n; c++) {
      if (!dirtyC[c]) continue; dirtyC[c] = false;
      const line = Array.from({ length: n }, (_, r) => g[r * n + c]), out = solveLine(colClues[c], line);
      if (!out) return null;
      for (let r = 0; r < n; r++) if (out[r] !== line[r]) { g[r * n + c] = out[r]; dirtyR[r] = true; changed = true; }
    }
  }
  return g;
}
const rowsOf = (n, g) => Array.from({ length: n }, (_, r) => g.slice(r * n, r * n + n));
const colsOf = (n, g) => Array.from({ length: n }, (_, c) => Array.from({ length: n }, (_, r) => g[r * n + c]));
// A random picture: noise, often mirrored, smoothed into shapes on bigger boards.
function picture(n, rnd) {
  const density = n <= 5 ? 0.58 : 0.55;
  let g = Array.from({ length: n * n }, () => (rnd() < density ? 1 : 0));
  if (n > 5 && rnd() < 0.6) for (let r = 0; r < n; r++) for (let c = 0; c < n / 2; c++) g[r * n + (n - 1 - c)] = g[r * n + c];
  if (n > 5) {
    const next = g.slice();
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      let s = 0, t = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const y = r + dr, x = c + dc; if (y < 0 || x < 0 || y >= n || x >= n) continue; t++; s += g[y * n + x]; }
      next[r * n + c] = s * 2 > t ? 1 : s * 2 === t ? g[r * n + c] : 0;
    }
    g = next;
  }
  return g;
}
// A puzzle with exactly one solution that line logic reaches without guessing.
function makePuzzle(n, rnd = Math.random) {
  for (let t = 0; t < 400; t++) {
    const g = picture(n, rnd);
    const filled = g.reduce((a, b) => a + b, 0);
    if (filled < n * n * 0.3 || filled > n * n * 0.8) continue;
    const rc = rowsOf(n, g).map(clues), cc = colsOf(n, g).map(clues);
    const s = lineSolve(n, rc, cc);
    if (s && !s.includes(-1)) return { n, solution: g, rowClues: rc, colClues: cc, tries: t + 1 };
  }
  return null;
}
// ---- app ----
const SCORE_KEY = 'papertop:nonogram-score', CHECK_KEY = 'papertop:nonogram-check';
const SIZES = [5, 10, 15];
const time = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

papertop.registerApp({
  launch(win, args) {
    let size = 10, puzzle, cells, seconds = 0, mistakes = 0, started = false, over = false, undo = [], mode = 1, stroke = null;
    let check = (() => { try { return localStorage.getItem(CHECK_KEY) === '1'; } catch { return false; } })();
    const sv = papertop.gameSaves(win, {
      app: 'nonogram', args,
      capture: () => ({ size, solution: puzzle.solution.join(''), cells: cells.join(''), seconds, mistakes }),
      restore: (s) => { size = s.size; sizeSel.value = String(size); start(s); },
      summary: () => `${size} × ${size} · ${Math.round(100 * cells.filter((v, i) => v === 1 && puzzle.solution[i]).length / Math.max(1, puzzle.solution.filter(Boolean).length))}% filled · ${time(seconds)}`,
      inProgress: () => !over && cells.some(Boolean),
    });
    const clock = papertop.gameStat('Time'), missStat = papertop.gameStat('Mistakes');
    const undoBtn = h('button', { class: 'btn icon', title: 'Undo (Ctrl+Z)', 'aria-label': 'Undo', onclick: () => takeBack() }, icon('arrow-counter-clockwise'));
    const newBtn = h('button', { class: 'btn nono-new', title: 'New puzzle', onclick: async () => (await sv.discard()) && start() }, icon('plus'), h('span', {}, 'New puzzle'));
    const grid = h('div', { class: 'nono-grid' });
    const cover = h('div', { class: 'nono-cover', hidden: true });
    const stage = h('div', { class: 'nono-stage' }, h('div', { class: 'nono-frame' }, grid, cover));
    const modeBtns = [[1, 'square', 'Fill'], [2, 'x', 'Mark']].map(([m, ic, label]) =>
      h('button', { type: 'button', class: 'btn nono-mode', 'data-m': m, 'aria-pressed': 'false', title: m === 1 ? 'Fill cells (right-click marks)' : 'Mark cells as empty', onclick: () => setMode(m) }, icon(ic), h('span', {}, label)));
    const sizeSel = h('select', { class: 'input te-size', 'aria-label': 'Size', onchange: async () => {
      if (!(await sv.discard())) { sizeSel.value = String(size); return; }
      size = +sizeSel.value; start();
    } }, SIZES.map((n) => h('option', { value: n, selected: n === size }, `${n} × ${n}`)));
    const checkBox = h('input', { type: 'checkbox', checked: check, onchange: () => { check = checkBox.checked; try { localStorage.setItem(CHECK_KEY, check ? '1' : '0'); } catch {} hud(); } });
    const bestEl = h('span', { class: 'muted nono-best' });
    win.body.classList.add('nono');
    win.body.append(
      h('div', { class: 'game-hud nono-hud' }, clock.el, missStat.el, h('span', { class: 'game-gap' }), undoBtn, sv.button, newBtn),
      stage,
      h('div', { class: 'nono-tools' }, h('div', { class: 'nono-modes', role: 'group', 'aria-label': 'Tool' }, modeBtns)),
      h('div', { class: 'app-status' }, sizeSel, h('label', { class: 'nono-check' }, checkBox, ' Show mistakes'), bestEl));

    const scores = () => { try { return { best: {}, solved: 0, ...JSON.parse(localStorage.getItem(SCORE_KEY) || '{}') }; } catch { return { best: {}, solved: 0 }; } };
    const showBest = () => { const b = scores().best[size]; bestEl.textContent = b ? `Best: ${time(b)}` : 'No best yet'; };
    function setMode(m) { mode = m; modeBtns.forEach((b) => { const on = +b.dataset.m === m; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); }

    let cellEls = [], rowClueEls = [], colClueEls = [];
    function start(saved = null) {
      if (saved) {
        const sol = [...saved.solution].map(Number), n = saved.size;
        puzzle = { n, solution: sol, rowClues: rowsOf(n, sol).map(clues), colClues: colsOf(n, sol).map(clues) };
        cells = [...saved.cells].map(Number); seconds = saved.seconds || 0; mistakes = saved.mistakes || 0;
      } else {
        puzzle = makePuzzle(size);
        cells = new Array(size * size).fill(0); seconds = 0; mistakes = 0;
      }
      started = !!saved && cells.some(Boolean); over = false; undo = []; stroke = null;
      build(); layout(); paint(); hud(); showBest();
      cover.hidden = true;
      sv.fresh();
    }
    function build() {
      const n = puzzle.n;
      grid.style.setProperty('--n', n);
      rowClueEls = puzzle.rowClues.map((cl, r) => h('div', { class: 'nono-rc', 'data-r': r }, (cl.length ? cl : [0]).map((v) => h('span', {}, v))));
      colClueEls = puzzle.colClues.map((cl, c) => h('div', { class: 'nono-cc', 'data-c': c }, (cl.length ? cl : [0]).map((v) => h('span', {}, v))));
      cellEls = cells.map((v, i) => {
        const r = Math.floor(i / n), c = i % n;
        return h('div', { class: 'nono-cell' + (c % 5 === 4 && c < n - 1 ? ' e5' : '') + (r % 5 === 4 && r < n - 1 ? ' s5' : ''), 'data-i': i, style: { '--k': r + c } });
      });
      const kids = [h('div', { class: 'nono-corner' })];
      kids.push(...colClueEls);
      for (let r = 0; r < n; r++) kids.push(rowClueEls[r], ...cellEls.slice(r * n, r * n + n));
      grid.replaceChildren(...kids);
      grid.classList.remove('solved');
    }
    // Cell size from the room the stage has, after the clue columns and rows take theirs.
    function layout() {
      if (!puzzle) return;
      const n = puzzle.n, maxR = Math.max(1, ...puzzle.rowClues.map((c) => c.length)), maxC = Math.max(1, ...puzzle.colClues.map((c) => c.length));
      // clientWidth includes the stage's side padding; take it off, and the frame's padding and border.
      const cs = getComputedStyle(stage), padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight), padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
      const W = Math.max(120, stage.clientWidth - padX - 10), H = Math.max(120, stage.clientHeight - padY - 10);
      let c = 28, fs = 13, cw = 0, ch = 0;
      for (let k = 0; k < 3; k++) {
        fs = Math.max(8.5, Math.min(15, c * 0.55));
        cw = maxR * fs * (n > 9 ? 1.2 : 0.95) + 8; ch = maxC * fs * 1.12 + 6;
        c = Math.max(12, Math.min(44, Math.floor(Math.min((W - cw) / n, (H - ch) / n))));
      }
      grid.style.setProperty('--c', `${c}px`); grid.style.setProperty('--fs', `${fs}px`);
      grid.style.setProperty('--cw', `${Math.ceil(cw)}px`); grid.style.setProperty('--ch', `${Math.ceil(ch)}px`);
    }
    function paint() {
      const n = puzzle.n;
      cells.forEach((v, i) => { cellEls[i].dataset.v = v; });
      for (let r = 0; r < n; r++) rowClueEls[r].classList.toggle('done', same(clues(cells.slice(r * n, r * n + n)), puzzle.rowClues[r]));
      for (let c = 0; c < n; c++) colClueEls[c].classList.toggle('done', same(clues(Array.from({ length: n }, (_, r) => cells[r * n + c])), puzzle.colClues[c]));
      undoBtn.disabled = !undo.length || over;
    }
    function hud() {
      clock.set(time(seconds));
      missStat.set(mistakes);
      missStat.el.hidden = !check && !mistakes;
    }
    const timer = setInterval(() => {
      if (over || !started || document.hidden || win.minimized) return;
      seconds++; hud();
    }, 1000);

    // Strokes: press a cell and drag along its row or column; every cell passed that was in the same
    // state as the first becomes the new state. Right-click (or the Mark tool) marks cells empty.
    const cellAt = (x, y) => {
      const el = document.elementFromPoint(x, y)?.closest?.('.nono-cell');
      return el && grid.contains(el) ? +el.dataset.i : -1;
    };
    grid.addEventListener('contextmenu', (e) => { if (e.target.closest('.nono-cell')) e.preventDefault(); });
    grid.addEventListener('pointerdown', (e) => {
      const el = e.target.closest('.nono-cell');
      if (!el || over || (e.button !== 0 && e.button !== 2)) return;
      e.preventDefault();
      try { grid.setPointerCapture(e.pointerId); } catch {}
      const i = +el.dataset.i, tool = e.button === 2 ? 2 : mode, from = cells[i];
      stroke = { id: e.pointerId, start: i, from, to: from === tool ? 0 : tool, axis: null, changed: new Map() };
      started = true;
      extend(i);
    });
    grid.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' && !stroke) hover(cellAt(e.clientX, e.clientY));
      if (!stroke || e.pointerId !== stroke.id) return;
      const i = cellAt(e.clientX, e.clientY);
      if (i >= 0) extend(i);
    });
    const end = (e) => {
      if (!stroke || e.pointerId !== stroke.id) return;
      const changes = [...stroke.changed].map(([i, prev]) => [i, prev, cells[i]]).filter(([, a, b]) => a !== b);
      stroke = null;
      if (changes.length) { undo.push(changes); sv.touch(); }
      paint();
      if (isSolved()) finish();
    };
    grid.addEventListener('pointerup', end);
    grid.addEventListener('pointercancel', end);
    grid.addEventListener('pointerleave', () => hover(-1));
    function extend(i) {
      const n = puzzle.n, s = stroke, r0 = Math.floor(s.start / n), c0 = s.start % n, r = Math.floor(i / n), c = i % n;
      if (!s.axis && i !== s.start) s.axis = r === r0 ? 'row' : c === c0 ? 'col' : Math.abs(c - c0) >= Math.abs(r - r0) ? 'row' : 'col';
      const span = new Set([s.start]);
      if (s.axis === 'row') for (let x = Math.min(c, c0); x <= Math.max(c, c0); x++) span.add(r0 * n + x);
      if (s.axis === 'col') for (let y = Math.min(r, r0); y <= Math.max(r, r0); y++) span.add(y * n + c0);
      for (const [j, prev] of s.changed) if (!span.has(j)) { cells[j] = prev; s.changed.delete(j); cellEls[j].dataset.v = prev; }
      let sound = false;
      for (const j of span) {
        if (s.changed.has(j) || cells[j] !== s.from) continue;
        s.changed.set(j, cells[j]);
        if (s.to === 1 && check && !puzzle.solution[j]) {
          cells[j] = 2; mistakes++; hud();
          const el = cellEls[j]; el.classList.remove('wrong'); void el.offsetWidth; el.classList.add('wrong');
          beep(160, 0.08, 'square', 0.03);
        } else { cells[j] = s.to; sound = true; }
        cellEls[j].dataset.v = cells[j];
      }
      if (sound) beep(s.to === 1 ? 600 : s.to === 2 ? 420 : 300, 0.02, 'triangle', 0.015);
      paint();
    }
    let hot = [];
    function hover(i) {
      hot.forEach((el) => el.classList.remove('hot')); hot = [];
      if (i < 0 || !puzzle) return;
      const n = puzzle.n;
      hot = [rowClueEls[Math.floor(i / n)], colClueEls[i % n]];
      hot.forEach((el) => el.classList.add('hot'));
    }
    function takeBack() {
      const last = undo.pop();
      if (!last || over) return;
      for (const [i, prev] of last) cells[i] = prev;
      paint(); sv.touch();
    }
    const isSolved = () => cells.every((v, i) => (v === 1) === (puzzle.solution[i] === 1));
    function finish() {
      over = true; hover(-1);
      cells = cells.map((v) => (v === 1 ? 1 : 0)); paint();
      grid.classList.add('solved');
      const sc = scores(), prev = sc.best[size], record = !prev || seconds < prev;
      sc.solved++; if (record) sc.best[size] = seconds;
      try { localStorage.setItem(SCORE_KEY, JSON.stringify(sc)); } catch {}
      showBest(); sv.touch();
      beep(880, 0.25, 'triangle', 0.04);
      setTimeout(() => {
        if (!over) return;
        cover.hidden = false;
        cover.replaceChildren(h('div', { class: 'nono-card' },
          papertop.gameMessage(`Solved in ${time(seconds)}${mistakes ? ` · ${mistakes} mistake${mistakes === 1 ? '' : 's'}` : ''}${record && prev ? ' · a new best' : ''}`),
          h('div', { class: 'nono-card-row' },
            h('button', { class: 'btn', onclick: () => { cover.hidden = true; } }, 'See the picture'),
            h('button', { class: 'btn primary', onclick: () => start() }, 'New puzzle'))));
      }, 900);
      notify('Nonogram', `${size} × ${size} solved in ${time(seconds)}${record && prev ? ', a new best' : ''}.`, 'grid-four');
    }
    win.el.tabIndex = -1;
    win.on('focus', () => { if (!win.el.contains(document.activeElement)) win.el.focus(); });
    win.el.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); takeBack(); }
      else if (!e.metaKey && !e.ctrlKey && e.key.toLowerCase() === 'x') setMode(mode === 1 ? 2 : 1);
    });
    win.on('resize', layout);
    win.on('close', () => clearInterval(timer));
    setMode(1);
    start();
  },
});
})();