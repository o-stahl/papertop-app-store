(() => {
const { h, beep, notify } = papertop;

// Four in a Row against the computer: drop discs, first to line up four (any direction) wins.
// The computer looks ahead with minimax and alpha-beta pruning; the level sets how far.
const C = 7, R = 6, YOU = 1, CPU = 2;
const LEVELS = { easy: 2, normal: 4, hard: 7 };
const SCORE_KEY = 'papertop:fourrow-score';
const LINES = [];
for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
  const cells = [0, 1, 2, 3].map((k) => [r + dr * k, c + dc * k]);
  if (cells.every(([y, x]) => y >= 0 && y < R && x >= 0 && x < C)) LINES.push(cells.map(([y, x]) => y * C + x));
}
const ORDER = [3, 2, 4, 1, 5, 0, 6]; // centre columns first: better moves are tried early, so more is pruned

const dropRow = (b, c) => { for (let r = R - 1; r >= 0; r--) if (!b[r * C + c]) return r; return -1; };
const winner = (b) => { for (const l of LINES) { const v = b[l[0]]; if (v && l.every((i) => b[i] === v)) return { who: v, line: l }; } return null; };
function evaluate(b) {
  let s = 0;
  for (const l of LINES) {
    let mine = 0, theirs = 0;
    for (const i of l) { if (b[i] === CPU) mine++; else if (b[i] === YOU) theirs++; }
    if (mine && theirs) continue;
    s += [0, 1, 4, 16, 0][mine] - [0, 1, 5, 20, 0][theirs];
  }
  for (let r = 0; r < R; r++) s += (b[r * C + 3] === CPU ? 3 : b[r * C + 3] === YOU ? -3 : 0);
  return s;
}
function minimax(b, depth, alpha, beta, maximizing) {
  const w = winner(b);
  if (w) return w.who === CPU ? 100000 + depth : -100000 - depth;
  if (!depth || b.every(Boolean)) return evaluate(b);
  let best = maximizing ? -Infinity : Infinity;
  for (const c of ORDER) {
    const r = dropRow(b, c);
    if (r < 0) continue;
    b[r * C + c] = maximizing ? CPU : YOU;
    const v = minimax(b, depth - 1, alpha, beta, !maximizing);
    b[r * C + c] = 0;
    if (maximizing) { best = Math.max(best, v); alpha = Math.max(alpha, v); } else { best = Math.min(best, v); beta = Math.min(beta, v); }
    if (beta <= alpha) break;
  }
  return best;
}
function bestMove(b, depth) {
  let best = -Infinity, moves = [];
  for (const c of ORDER) {
    const r = dropRow(b, c);
    if (r < 0) continue;
    b[r * C + c] = CPU;
    const v = minimax(b, depth - 1, -Infinity, Infinity, false);
    b[r * C + c] = 0;
    if (v > best) { best = v; moves = [c]; } else if (v === best) moves.push(c);
  }
  return moves[Math.floor(Math.random() * moves.length)];
}

papertop.registerApp({
  launch(win, args) {
    let level = 'normal', board, turn, over, youFirst = true, thinking = false, game = 0; // game: which board a pending computer move belongs to
    const sv = papertop.gameSaves(win, {
      app: 'fourrow', args,
      capture: () => ({ level, board: board.join(''), turn, youFirst }),
      restore: (s) => {
        level = s.level; levelSel.value = level;
        board = [...s.board].map(Number); turn = s.turn; youFirst = s.youFirst; over = false; thinking = false; game++;
        render(); showTally();
        if (turn === CPU) cpuTurn();
      },
      summary: () => `${level[0].toUpperCase() + level.slice(1)} · ${board.filter(Boolean).length} discs`,
      inProgress: () => !over && board.some(Boolean),
    });
    const grid = h('div', { class: 'c4-grid' });
    const status = h('strong', { class: 'c4-status' });
    const tally = h('span', { class: 'muted' });
    const levelSel = h('select', { class: 'input te-size', 'aria-label': 'Level', onchange: () => { level = levelSel.value; } },
      Object.keys(LEVELS).map((l) => h('option', { value: l, selected: l === level }, l[0].toUpperCase() + l.slice(1))));
    win.body.classList.add('c4');
    win.body.append(
      h('div', { class: 'c4-hud' }, status, h('span', { class: 'c4-tools' }, sv.button, h('button', { class: 'btn', onclick: async () => (await sv.discard()) && newGame() }, 'New game'))),
      h('div', { class: 'c4-stage' }, grid),
      h('div', { class: 'app-status' }, levelSel, tally));
    const slots = Array.from({ length: R * C }, (_, i) => {
      const el = h('button', { class: 'c4-slot', 'data-c': i % C, 'aria-label': `Column ${i % C + 1}`, onclick: () => play(i % C) });
      grid.append(el);
      return el;
    });
    grid.addEventListener('pointerover', (e) => { const s = e.target.closest('.c4-slot'); grid.dataset.hover = s ? s.dataset.c : ''; });
    grid.addEventListener('pointerleave', () => { grid.dataset.hover = ''; });

    const scores = () => { try { return { you: 0, cpu: 0, draw: 0, ...JSON.parse(localStorage.getItem(SCORE_KEY) || '{}') }; } catch { return { you: 0, cpu: 0, draw: 0 }; } };
    const record = (k) => { const s = scores(); s[k]++; try { localStorage.setItem(SCORE_KEY, JSON.stringify(s)); } catch {} showTally(); };
    const showTally = () => {
      const s = scores();
      tally.replaceChildren(h('i', { class: 'c4-key you' }), `You ${s.you} · `, h('i', { class: 'c4-key cpu' }), `Computer ${s.cpu} · Draws ${s.draw}`);
    };

    function newGame() {
      board = Array(R * C).fill(0); over = false; thinking = false; game++;
      turn = youFirst ? YOU : CPU;
      youFirst = !youFirst; // take turns going first
      render(); showTally();
      sv.fresh();
      if (turn === CPU) cpuTurn();
    }
    function render(line = []) {
      slots.forEach((el, i) => {
        el.dataset.v = board[i] || '';
        el.classList.toggle('win', line.includes(i));
      });
      grid.classList.toggle('locked', over || turn !== YOU);
      status.textContent = over ? status.textContent : thinking ? 'Computer is thinking…' : turn === YOU ? 'Your turn' : 'Computer’s turn';
    }
    function place(c, who) {
      const r = dropRow(board, c);
      if (r < 0) return false;
      board[r * C + c] = who;
      const el = slots[r * C + c];
      el.style.setProperty('--fall', r + 1);
      el.classList.remove('drop'); void el.offsetWidth; el.classList.add('drop');
      beep(who === YOU ? 520 : 400, 0.04, 'triangle', 0.03);
      const w = winner(board);
      if (w) {
        over = true;
        status.textContent = w.who === YOU ? 'You win!' : 'The computer wins';
        record(w.who === YOU ? 'you' : 'cpu');
        render(w.line);
        beep(w.who === YOU ? 880 : 160, 0.3, w.who === YOU ? 'triangle' : 'sawtooth', 0.05);
        if (w.who === YOU) notify('Four in a Row', `You beat the computer on ${level}.`, 'trophy');
        sv.touch();
        return true;
      }
      if (board.every(Boolean)) { over = true; status.textContent = 'A draw'; record('draw'); render(); sv.touch(); return true; }
      turn = who === YOU ? CPU : YOU;
      render(); sv.touch();
      return true;
    }
    function play(c) {
      if (over || thinking || turn !== YOU) return;
      if (place(c, YOU) && !over) cpuTurn();
    }
    function cpuTurn() {
      thinking = true; render();
      const mine = game;
      // Give the disc time to land (and the page to paint) before the search runs.
      setTimeout(() => {
        if (mine !== game) return; // a new game or a loaded save replaced this board
        const c = bestMove([...board], LEVELS[level]);
        thinking = false;
        if (!over) place(c, CPU);
      }, 380);
    }
    win.el.tabIndex = -1;
    win.el.addEventListener('keydown', (e) => {
      const n = +e.key;
      if (n >= 1 && n <= 7 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); play(n - 1); }
    });
    win.on('focus', () => win.el.focus());
    newGame();
  },
});
})();