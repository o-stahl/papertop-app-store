(() => {
const { h, icon, beep, notify } = papertop;

// Reversi against the computer, on the board Chess and Checkers use. Place a disc so it closes one or
// more lines of the other side's discs; they turn over. A side with no move passes; when neither can
// move, the most discs wins. ReversiEngine() is used on the page for the rules and in a Web Worker
// (built from its source) for the search.
function ReversiEngine() {
  // 64 squares, r * 8 + c. 1: you, -1: the computer.
  const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  // The side that moves first has the discs on e4 and d5, as black does.
  function start(first) {
    const b = Array(64).fill(0);
    b[27] = b[36] = -first; b[28] = b[35] = first;
    return b;
  }
  // The discs placing `side` at i would turn over, nearest first along each line.
  function flips(b, i, side) {
    if (b[i]) return [];
    const out = [], r = i >> 3, c = i & 7;
    for (const [dr, dc] of DIRS) {
      let rr = r + dr, cc = c + dc;
      const line = [];
      while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && b[rr * 8 + cc] === -side) { line.push(rr * 8 + cc); rr += dr; cc += dc; }
      if (line.length && rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && b[rr * 8 + cc] === side) out.push(...line);
    }
    return out;
  }
  function moves(b, side) {
    const out = [];
    for (let i = 0; i < 64; i++) { if (b[i]) continue; const f = flips(b, i, side); if (f.length) out.push({ i, flips: f }); }
    return out;
  }
  function apply(b, m, side) {
    const n = b.slice();
    n[m.i] = side;
    for (const f of m.flips) n[f] = side;
    return n;
  }
  const count = (b, side) => b.reduce((n, v) => n + (v === side ? 1 : 0), 0);
  // Square values: corners are prized, the squares next to an empty corner give it away.
  const W = [
    100, -20, 10, 5, 5, 10, -20, 100,
    -20, -50, -2, -2, -2, -2, -50, -20,
    10, -2, 1, 1, 1, 1, -2, 10,
    5, -2, 1, 0, 0, 1, -2, 5,
    5, -2, 1, 0, 0, 1, -2, 5,
    10, -2, 1, 1, 1, 1, -2, 10,
    -20, -50, -2, -2, -2, -2, -50, -20,
    100, -20, 10, 5, 5, 10, -20, 100,
  ];
  const CORNERS = [[0, [1, 8, 9]], [7, [6, 15, 14]], [56, [57, 48, 49]], [63, [62, 55, 54]]];
  // Score for `side`: square values (next-to-corner squares count nothing once the corner is taken),
  // mobility, and the disc count once the board is nearly full.
  function evaluate(b, side) {
    let s = 0, empty = 0;
    for (let i = 0; i < 64; i++) { if (b[i]) s += b[i] * W[i]; else empty++; }
    for (const [corner, near] of CORNERS) if (b[corner]) for (const n of near) s -= b[n] * W[n];
    const mine = moves(b, 1).length, theirs = moves(b, -1).length;
    s += (mine - theirs) * (empty > 20 ? 9 : 5);
    if (empty <= 14) s += (count(b, 1) - count(b, -1)) * (15 - empty);
    return side * s;
  }
  // The computer's move: iterative deepening alpha-beta (negamax), exact to the end on a nearly full board.
  function think(b, side, opts = {}) {
    const t0 = Date.now(), limit = opts.time || 700, maxDepth = opts.depth || 4, noise = opts.noise || 0;
    let nodes = 0, stop = false;
    const roots = moves(b, side);
    if (!roots.length) return { move: null };
    if (roots.length === 1) return { move: roots[0], depth: 0 };
    const empties = b.filter((v) => !v).length;
    function search(bd, sd, depth, alpha, beta, passed) {
      if ((++nodes & 1023) === 0 && Date.now() - t0 > limit) stop = true;
      if (stop) return 0;
      const ms = moves(bd, sd);
      if (!ms.length) {
        if (passed) { const d = count(bd, sd) - count(bd, -sd); return d * 1000 + (d > 0 ? 50000 : d < 0 ? -50000 : 0); }
        return -search(bd, -sd, depth, -beta, -alpha, true);
      }
      if (depth <= 0) return evaluate(bd, sd);
      ms.sort((x, y) => W[y.i] - W[x.i]);
      let best = -Infinity;
      for (const m of ms) {
        const sc = -search(apply(bd, m, sd), -sd, depth - 1, -beta, -alpha, false);
        if (stop) return 0;
        if (sc > best) best = sc;
        if (sc > alpha) alpha = sc;
        if (alpha >= beta) break;
      }
      return best;
    }
    const jitter = roots.map(() => (noise ? Math.round((Math.random() * 2 - 1) * noise) : 0));
    let order = roots.map((_, i) => i).sort((x, y) => W[roots[y].i] - W[roots[x].i]), best = order[0], bestScore = 0, reached = 0;
    const deepest = opts.exact && empties <= opts.exact ? empties : maxDepth;
    for (let d = 1; d <= deepest; d++) {
      let top = -Infinity, topI = -1, topScore = 0;
      for (const i of order) {
        const floor = top === -Infinity ? -Infinity : top - jitter[i];
        const sc = -search(apply(b, roots[i], side), -side, d - 1, -Infinity, -floor, false);
        if (stop) break;
        if (sc + jitter[i] > top) { top = sc + jitter[i]; topI = i; topScore = sc; }
      }
      if (stop && d > 1) break;
      if (topI >= 0) { best = topI; bestScore = topScore; reached = d; order = [topI, ...order.filter((i) => i !== topI)]; }
      if (stop || Date.now() - t0 > limit * 0.45) break;
    }
    return { move: roots[best], score: bestScore, depth: reached, nodes, ms: Date.now() - t0 };
  }
  return { start, flips, moves, apply, count, evaluate, think };
}
// ---- end of engine

const E = ReversiEngine();
const LEVELS = { easy: { depth: 1, time: 200, noise: 70 }, normal: { depth: 5, time: 700, noise: 4 }, hard: { depth: 20, time: 1500, exact: 12 } };
const SCORE_KEY = 'papertop:reversi-score';

let worker = null, jobId = 0;
const jobs = new Map();
function think(b, side, opts) {
  return new Promise((resolve) => {
    const local = () => setTimeout(() => resolve(E.think(b, side, opts)), 30);
    try {
      if (!worker) {
        const src = `const E = (${ReversiEngine})();\nonmessage = (e) => postMessage({ id: e.data.id, r: E.think(e.data.b, e.data.side, e.data.opts) });`;
        worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
        worker.onmessage = (e) => { const done = jobs.get(e.data.id); jobs.delete(e.data.id); done?.(e.data.r); };
        worker.onerror = () => { const pending = [...jobs.values()]; jobs.clear(); worker = null; pending.forEach((f) => f(null)); };
      }
      const id = ++jobId;
      jobs.set(id, (r) => (r ? resolve(r) : local()));
      worker.postMessage({ id, b, side, opts });
    } catch { local(); }
  });
}

papertop.registerApp({
  launch(win, args) {
    const YOU = 1, CPU = -1;
    let level = 'normal', board, turn, first, youFirst = true, over = null, thinking = false, game = 0, note = '';
    let history = [], lastMove = null;
    const sv = papertop.gameSaves(win, {
      app: 'reversi', args,
      capture: () => ({ level, board: board.slice(), turn, first, youFirst }),
      restore: (s) => {
        level = s.level; levelSel.value = level;
        board = s.board.slice(); turn = s.turn; first = s.first; youFirst = s.youFirst;
        over = null; thinking = false; game++; history = []; lastMove = null; note = '';
        wrap.querySelector('.bd-over')?.remove();
        showTally();
        // The side to move may have no move in the saved position: it passes, or the game is over.
        if (E.moves(board, turn).length) { render(); if (turn === CPU) cpuTurn(); }
        else { turn = -turn; advance(); }
      },
      summary: () => `${level[0].toUpperCase() + level.slice(1)} · ${E.count(board, YOU)} v ${E.count(board, CPU)}`,
      inProgress: () => !over && board.filter(Boolean).length > 4,
    });

    const statusEl = h('strong', {}), subEl = h('small', {});
    const youStat = papertop.gameStat('You'), cpuStat = papertop.gameStat('Computer');
    const undoBtn = h('button', { class: 'btn icon', title: 'Take back', 'aria-label': 'Take back your last move', onclick: undo }, icon('arrow-counter-clockwise'));
    const newBtn = h('button', { class: 'btn bd-new', onclick: async () => (await sv.discard()) && newGame() }, icon('plus'), h('span', {}, 'New game'));
    const grid = h('div', { class: 'bd-board rv-board', role: 'grid', 'aria-label': 'Reversi board' });
    const wrap = h('div', { class: 'bd-wrap' }, grid, ...[[2, 2], [2, 6], [6, 2], [6, 6]].map(([r, c]) => h('i', { class: 'rv-star', style: { top: `${r * 12.5}%`, left: `${c * 12.5}%` } })));
    const tally = h('span', { class: 'muted' });
    const levelSel = h('select', { class: 'input te-size', 'aria-label': 'Level', onchange: () => { level = levelSel.value; } },
      Object.keys(LEVELS).map((l) => h('option', { value: l, selected: l === level }, l[0].toUpperCase() + l.slice(1))));
    youStat.el.classList.add('rv-stat', 'you'); cpuStat.el.classList.add('rv-stat', 'cpu');
    win.body.classList.add('rvs');
    win.body.append(
      h('div', { class: 'game-hud bd-hud' }, youStat.el, cpuStat.el, h('div', { class: 'bd-status' }, statusEl, subEl), h('span', { class: 'game-gap' }), undoBtn, sv.button, newBtn),
      h('div', { class: 'bd-stage' }, h('div', { class: 'bd-col' }, wrap)),
      h('div', { class: 'app-status' }, levelSel, tally));
    const cols = 'abcdefgh';
    const cells = Array.from({ length: 64 }, (_, i) => {
      const el = h('div', { class: 'bd-sq rv-sq', 'data-i': i, role: 'gridcell', 'aria-label': `${cols[i & 7]}${8 - (i >> 3)}` });
      grid.append(el);
      return el;
    });

    const scores = () => { try { return { won: 0, lost: 0, drawn: 0, ...JSON.parse(localStorage.getItem(SCORE_KEY) || '{}') }; } catch { return { won: 0, lost: 0, drawn: 0 }; } };
    const record = (k) => { const s = scores(); s[k]++; try { localStorage.setItem(SCORE_KEY, JSON.stringify(s)); } catch {} showTally(); };
    const showTally = () => { const s = scores(); tally.textContent = `Won ${s.won} · Lost ${s.lost} · Drawn ${s.drawn}`; };

    function newGame() {
      first = youFirst ? YOU : CPU;
      youFirst = !youFirst; // take turns going first
      board = E.start(first); turn = first;
      over = null; thinking = false; game++; history = []; lastMove = null; note = '';
      wrap.querySelector('.bd-over')?.remove();
      render(); showTally();
      sv.fresh();
      if (turn === CPU) cpuTurn();
    }
    const disc = (v) => h('div', { class: `bd-pc rv-disc ${v === YOU ? 'you' : 'cpu'}` });
    // Draw the board; `turned` (the discs just flipped, nearest first) animate over.
    function render(turned = []) {
      const targets = !over && !thinking && turn === YOU ? new Set(E.moves(board, YOU).map((m) => m.i)) : new Set();
      cells.forEach((el, i) => {
        const v = board[i];
        el.classList.toggle('can', targets.has(i));
        el.classList.toggle('last', lastMove === i);
        const code = v === YOU ? 'you' : v === CPU ? 'cpu' : '';
        if (el.dataset.pc !== code) {
          el.dataset.pc = code;
          el.querySelector('.bd-pc')?.remove();
          if (v) {
            const d = disc(v);
            const k = turned.indexOf(i);
            if (k >= 0) { d.classList.add('flip'); d.style.animationDelay = `${60 + k * 45}ms`; }
            else if (i === lastMove) d.classList.add('drop');
            el.prepend(d);
          }
        }
      });
      youStat.set(E.count(board, YOU)); cpuStat.set(E.count(board, CPU));
      const counts = `You ${E.count(board, YOU)} · Computer ${E.count(board, CPU)}`;
      if (over) { statusEl.textContent = over; subEl.textContent = counts; }
      else if (thinking) { statusEl.textContent = 'Computer is thinking…'; subEl.textContent = note || counts; }
      else if (turn === YOU) { statusEl.textContent = 'Your move'; subEl.textContent = note || counts; }
      else { statusEl.textContent = 'Computer’s move'; subEl.textContent = note; }
      subEl.classList.toggle('rv-count', subEl.textContent === counts);
      undoBtn.disabled = !history.length;
    }
    // After a move: whose turn it is next (a side with no move passes), or the end.
    function advance() {
      const next = -turn;
      note = '';
      if (E.moves(board, next).length) turn = next;
      else if (E.moves(board, turn).length) note = next === YOU ? 'You have no move, so you pass' : 'The computer has no move and passes';
      else { finish(); return; }
      render();
      if (note) beep(300, 0.08, 'triangle', 0.03);
      if (turn === CPU) cpuTurn();
    }
    function play(i, who) {
      const m = E.moves(board, who).find((x) => x.i === i);
      if (!m) return;
      if (who === YOU) history.push({ board: board.slice(), turn });
      board = E.apply(board, m, who);
      lastMove = i;
      // Nearest discs turn first.
      const turned = m.flips.slice().sort((a, b) => Math.max(Math.abs((a >> 3) - (i >> 3)), Math.abs((a & 7) - (i & 7))) - Math.max(Math.abs((b >> 3) - (i >> 3)), Math.abs((b & 7) - (i & 7))));
      render(turned);
      beep(who === YOU ? 520 : 400, 0.04, 'triangle', 0.03);
      sv.touch();
      advance();
    }
    function finish() {
      const y = E.count(board, YOU), c = E.count(board, CPU);
      const k = y > c ? 'won' : y < c ? 'lost' : 'drawn';
      over = k === 'won' ? `You win, ${y}–${c}` : k === 'lost' ? `The computer wins, ${c}–${y}` : `A draw, ${y}–${c}`;
      record(k);
      if (k === 'won') { beep(880, 0.3, 'triangle', 0.05); notify('Reversi', `You beat the computer ${y}–${c} on ${level}.`, 'trophy'); }
      else if (k === 'lost') beep(160, 0.3, 'sawtooth', 0.05);
      render();
      sv.touch();
      wrap.querySelector('.bd-over')?.remove();
      const card = h('div', { class: 'bd-over' }, papertop.gameMessage(over),
        h('div', { class: 'bd-over-row' },
          h('button', { class: 'btn', onclick: () => card.remove() }, 'See the board'),
          h('button', { class: 'btn primary', onclick: () => newGame() }, 'New game')));
      wrap.append(card);
    }
    function cpuTurn() {
      if (thinking || over) return;
      thinking = true; render();
      const mine = game;
      setTimeout(() => {
        if (mine !== game) return;
        think(board.slice(), CPU, LEVELS[level]).then((r) => {
          if (mine !== game) return;
          thinking = false;
          const i = r?.move?.i;
          if (i == null || !E.moves(board, CPU).some((m) => m.i === i)) { render(); return; }
          play(i, CPU);
        });
      }, 420);
    }
    function undo() {
      const last = history.pop();
      if (!last) return;
      game++; thinking = false; over = null; lastMove = null; note = '';
      board = last.board; turn = last.turn;
      wrap.querySelector('.bd-over')?.remove();
      render(); sv.touch();
    }
    grid.addEventListener('click', (e) => {
      const el = e.target.closest('.bd-sq');
      if (!el || over || thinking || turn !== YOU) return;
      play(+el.dataset.i, YOU);
    });
    win.on('close', () => { game++; });

    newGame();
  },
});
})();