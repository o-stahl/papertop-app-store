(() => {
const { h, icon, beep, notify } = papertop;

// Checkers (English draughts) against the computer, on the Chess board. Men move diagonally forward,
// kings either way; taking is compulsory and a jump continues while it can, except that a man
// reaching the far row is crowned and stops there. No moves left loses. CheckersEngine() is used on
// the page for the rules and in a Web Worker (built from its source) for the search.
function CheckersEngine() {
  // 64 squares, r * 8 + c with row 0 at the top. 1 / 2: your man / king (moving up); -1 / -2: the computer's.
  const DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const on = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
  function start() {
    const b = Array(64).fill(0);
    for (let i = 0; i < 64; i++) if (((i >> 3) + (i & 7)) & 1) { if (i >> 3 < 3) b[i] = -1; else if (i >> 3 > 4) b[i] = 1; }
    return b;
  }
  const dirsFor = (p) => (Math.abs(p) === 2 ? DIRS : DIRS.filter(([dr]) => dr === (p > 0 ? -1 : 1)));
  // Every way a piece standing (lifted) at i can go on jumping; complete sequences go in `out`.
  function jumps(b, i, p, path, taken, out) {
    const r = i >> 3, c = i & 7;
    let any = false;
    for (const [dr, dc] of dirsFor(p)) {
      const lr = r + 2 * dr, lc = c + 2 * dc;
      if (!on(lr, lc)) continue;
      const m = (r + dr) * 8 + c + dc, l = lr * 8 + lc;
      if (b[m] * p >= 0 || taken.includes(m) || b[l]) continue;
      any = true;
      const np = [...path, l], nt = [...taken, m];
      const crowned = Math.abs(p) === 1 && lr === (p > 0 ? 0 : 7);
      if (crowned || !jumps(b, l, p, np, nt, out)) out.push({ path: np, caps: nt });
    }
    return any;
  }
  // Legal moves for side 1 (you) or -1: { path: [from, …, to], caps: [taken squares] }. Jumps only, if there are any.
  function moves(b, side) {
    const caps = [], steps = [];
    for (let i = 0; i < 64; i++) {
      const p = b[i];
      if (p * side <= 0) continue;
      b[i] = 0; // lifted, so a king's jumps can pass back over its own square
      jumps(b, i, p, [i], [], caps);
      b[i] = p;
      if (caps.length) continue;
      const r = i >> 3, c = i & 7;
      for (const [dr, dc] of dirsFor(p)) if (on(r + dr, c + dc) && !b[(r + dr) * 8 + c + dc]) steps.push({ path: [i, (r + dr) * 8 + c + dc], caps: [] });
    }
    return caps.length ? caps : steps;
  }
  function apply(b, m) {
    const n = b.slice(), from = m.path[0], to = m.path.at(-1);
    let p = n[from];
    n[from] = 0;
    for (const c of m.caps) n[c] = 0;
    if (Math.abs(p) === 1 && (to >> 3) === (p > 0 ? 0 : 7)) p *= 2;
    n[to] = p;
    return n;
  }
  const same = (a, c) => a.path.length === c.path.length && a.path.every((s, i) => s === c.path[i]) && a.caps.every((s, i) => s === c.caps[i]);

  // Score for `side`: men 100 plus how far they've come, kings 165, the back row kept, the centre held.
  function evaluate(b, side) {
    let s = 0, mine = 0, theirs = 0;
    for (let i = 0; i < 64; i++) {
      const p = b[i];
      if (!p) continue;
      const r = i >> 3, c = i & 7, sg = p > 0 ? 1 : -1;
      let v;
      if (Math.abs(p) === 2) v = 165 + (c > 1 && c < 6 && r > 1 && r < 6 ? 6 : 0);
      else {
        const ahead = p > 0 ? 7 - r : r;
        v = 100 + ahead * 4 + (ahead === 0 ? 8 : 0) + (c > 1 && c < 6 && r > 2 && r < 5 ? 5 : 0);
      }
      s += sg * v;
      if (sg === side) mine++; else theirs++;
    }
    // Ahead on pieces: trading down helps, so fewer pieces overall scores a little higher.
    const lead = side * s;
    if (lead > 150 && mine > theirs) s += side * (24 - mine - theirs) * 3;
    return side * s;
  }
  // The computer's move: iterative deepening alpha-beta; forced captures are followed past the depth limit.
  function think(b, side, opts = {}) {
    const start = Date.now(), limit = opts.time || 800, maxDepth = opts.depth || 6, noise = opts.noise || 0;
    let nodes = 0, stop = false;
    const roots = moves(b, side);
    if (!roots.length) return { move: null };
    if (roots.length === 1) return { move: roots[0], depth: 0, nodes: 0, ms: 0 };
    function search(bd, sd, depth, alpha, beta, ply) {
      if ((++nodes & 511) === 0 && Date.now() - start > limit) stop = true;
      if (stop) return 0;
      const ms = moves(bd, sd);
      if (!ms.length) return -10000 + ply;
      if (depth <= 0 && (!ms[0].caps.length || ply > 40)) return evaluate(bd, sd);
      ms.sort((a, c) => c.caps.length - a.caps.length);
      let best = -Infinity;
      for (const m of ms) {
        const sc = -search(apply(bd, m), -sd, depth - 1, -beta, -alpha, ply + 1);
        if (stop) return 0;
        if (sc > best) best = sc;
        if (sc > alpha) alpha = sc;
        if (alpha >= beta) break;
      }
      return best;
    }
    const jitter = roots.map(() => (noise ? Math.round((Math.random() * 2 - 1) * noise) : 0));
    let order = roots.map((_, i) => i), best = 0, bestScore = 0, reached = 0;
    for (let d = 1; d <= maxDepth; d++) {
      let top = -Infinity, topI = -1, topScore = 0;
      for (const i of order) {
        const floor = top === -Infinity ? -Infinity : top - jitter[i];
        const sc = -search(apply(b, roots[i]), -side, d - 1, -Infinity, -floor, 1);
        if (stop) break;
        if (sc + jitter[i] > top) { top = sc + jitter[i]; topI = i; topScore = sc; }
      }
      if (stop && d > 1) break;
      if (topI >= 0) { best = topI; bestScore = topScore; reached = d; order = [topI, ...order.filter((i) => i !== topI)]; }
      if (stop || Math.abs(bestScore) > 9000 || Date.now() - start > limit * 0.45) break;
    }
    return { move: roots[best], score: bestScore, depth: reached, nodes, ms: Date.now() - start };
  }
  return { start, moves, apply, same, evaluate, think };
}
// ---- end of engine

const E = CheckersEngine();
const LEVELS = { easy: { depth: 2, time: 300, noise: 60 }, normal: { depth: 6, time: 800, noise: 10 }, hard: { depth: 30, time: 1800, noise: 0 } };
const SCORE_KEY = 'papertop:checkers-score';
const QUIET_LIMIT = 80; // plies without a capture or a man moving: a draw (40 moves each)

let worker = null, jobId = 0;
const jobs = new Map();
function think(b, side, opts) {
  return new Promise((resolve) => {
    const local = () => setTimeout(() => resolve(E.think(b, side, opts)), 30);
    try {
      if (!worker) {
        const src = `const E = (${CheckersEngine})();\nonmessage = (e) => postMessage({ id: e.data.id, r: E.think(e.data.b, e.data.side, e.data.opts) });`;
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
    let level = 'normal', board, turn, youFirst = true, quiet = 0, over = null, thinking = false, game = 0;
    let history = []; // states before each of your moves, for Take back
    let sel = null, partial = null, shown = null, drag = null, lastMove = null;
    const sv = papertop.gameSaves(win, {
      app: 'checkers', args,
      capture: () => ({ level, board: board.slice(), turn, youFirst, quiet }),
      restore: (s) => {
        level = s.level; levelSel.value = level;
        board = s.board.slice(); turn = s.turn; youFirst = s.youFirst; quiet = s.quiet || 0;
        over = null; thinking = false; game++; history = []; sel = null; partial = null; shown = null; lastMove = null;
        wrap.querySelector('.bd-over')?.remove();
        render(); showTally(); checkEnd();
        if (!over && turn === CPU) cpuTurn();
      },
      summary: () => `${level[0].toUpperCase() + level.slice(1)} · ${count(YOU)} v ${count(CPU)}`,
      inProgress: () => !over && (history.length > 0 || String(board) !== String(E.start())),
    });
    const count = (side) => board.filter((p) => p * side > 0).length;

    const statusEl = h('strong', {}), subEl = h('small', {});
    const youStat = papertop.gameStat('You'), cpuStat = papertop.gameStat('Computer');
    const undoBtn = h('button', { class: 'btn icon', title: 'Take back', 'aria-label': 'Take back your last move', onclick: undo }, icon('arrow-counter-clockwise'));
    const newBtn = h('button', { class: 'btn bd-new', onclick: async () => (await sv.discard()) && newGame() }, icon('plus'), h('span', {}, 'New game'));
    const grid = h('div', { class: 'bd-board ckr-board', role: 'grid', 'aria-label': 'Checkers board' });
    const wrap = h('div', { class: 'bd-wrap' }, grid);
    const tally = h('span', { class: 'muted' });
    const levelSel = h('select', { class: 'input te-size', 'aria-label': 'Level', onchange: () => { level = levelSel.value; } },
      Object.keys(LEVELS).map((l) => h('option', { value: l, selected: l === level }, l[0].toUpperCase() + l.slice(1))));
    youStat.el.classList.add('ckr-stat', 'you'); cpuStat.el.classList.add('ckr-stat', 'cpu');
    win.body.classList.add('ckr');
    win.body.append(
      h('div', { class: 'game-hud bd-hud' }, youStat.el, cpuStat.el, h('div', { class: 'bd-status' }, statusEl, subEl), h('span', { class: 'game-gap' }), undoBtn, sv.button, newBtn),
      h('div', { class: 'bd-stage' }, h('div', { class: 'bd-col' }, wrap)),
      h('div', { class: 'app-status' }, levelSel, tally));
    const cells = Array.from({ length: 64 }, (_, i) => {
      const el = h('div', { class: 'bd-sq ' + (((i >> 3) + (i & 7)) & 1 ? 'dark' : 'light'), 'data-i': i, role: 'gridcell' });
      grid.append(el);
      return el;
    });

    const scores = () => { try { return { won: 0, lost: 0, drawn: 0, ...JSON.parse(localStorage.getItem(SCORE_KEY) || '{}') }; } catch { return { won: 0, lost: 0, drawn: 0 }; } };
    const record = (k) => { const s = scores(); s[k]++; try { localStorage.setItem(SCORE_KEY, JSON.stringify(s)); } catch {} showTally(); };
    const showTally = () => { const s = scores(); tally.textContent = `Won ${s.won} · Lost ${s.lost} · Drawn ${s.drawn}`; };

    function newGame() {
      board = E.start(); quiet = 0; over = null; thinking = false; game++; history = []; sel = null; partial = null; shown = null; lastMove = null;
      turn = youFirst ? YOU : CPU;
      youFirst = !youFirst;
      wrap.querySelector('.bd-over')?.remove();
      render(); showTally();
      sv.fresh();
      if (turn === CPU) cpuTurn();
    }
    const legal = () => E.moves(board, YOU);
    // With a jump under way (`partial`: the squares so far), the moves that continue it.
    const matching = () => legal().filter((m) => !partial || partial.every((s, i) => m.path[i] === s));
    function targetsOf(s) {
      if (partial) { const at = partial.length; return matching().map((m) => m.path[at]).filter((x) => x != null); }
      return legal().filter((m) => m.path[0] === s).map((m) => m.path[1]);
    }
    function render() {
      const view = shown || board;
      const targets = sel != null ? targetsOf(sel) : [];
      const movable = !over && !thinking && turn === YOU && sel == null ? new Set(legal().map((m) => m.path[0])) : new Set();
      const taking = !over && turn === YOU && legal()[0]?.caps.length;
      cells.forEach((el, i) => {
        const p = view[i];
        el.classList.toggle('sel', i === sel);
        el.classList.toggle('can', targets.includes(i));
        el.classList.toggle('last', !!lastMove && lastMove.includes(i));
        el.classList.toggle('must', !!taking && movable.has(i));
        const code = p ? `${p > 0 ? 'you' : 'cpu'}${Math.abs(p) === 2 ? ' king' : ''}` : '';
        if (el.dataset.pc !== code) {
          el.dataset.pc = code;
          el.querySelector('.bd-pc')?.remove();
          if (p) el.prepend(h('div', { class: `bd-pc ckr-pc ${code}` }, Math.abs(p) === 2 ? h('span', { class: 'ckr-crown' }, icon('crown-simple')) : null));
        }
        el.querySelector('.bd-pc')?.classList.remove('lifted');
      });
      youStat.set(count(YOU)); cpuStat.set(count(CPU));
      if (over) { statusEl.textContent = over; subEl.textContent = `You ${count(YOU)} · Computer ${count(CPU)}`; }
      else if (thinking) { statusEl.textContent = 'Computer is thinking…'; subEl.textContent = `You ${count(YOU)} · Computer ${count(CPU)}`; }
      else if (turn === YOU) { statusEl.textContent = partial ? 'Keep jumping' : 'Your move'; subEl.textContent = taking ? 'You have to take' : `You ${count(YOU)} · Computer ${count(CPU)}`; }
      else { statusEl.textContent = 'Computer’s move'; subEl.textContent = ''; }
      subEl.classList.toggle('ckr-count', subEl.textContent.startsWith('You ')); // the piece counts, shown only when the score boxes are hidden
      undoBtn.disabled = !history.length;
    }
    function slide(from, to) {
      const pc = cells[to].querySelector('.bd-pc');
      if (!pc) return;
      pc.style.transition = 'none';
      pc.style.transform = `translate(${((from & 7) - (to & 7)) * 100 / 0.76}%, ${((from >> 3) - (to >> 3)) * 100 / 0.76}%)`;
      pc.style.zIndex = 3;
      void pc.offsetWidth;
      pc.style.transition = '';
      pc.style.transform = '';
      setTimeout(() => { pc.style.zIndex = ''; }, 260);
    }
    function play(m, who, anim = true) {
      if (who === YOU) history.push({ board: board.slice(), turn, quiet });
      const man = Math.abs(board[m.path[0]]) === 1;
      board = E.apply(board, m);
      quiet = m.caps.length || man ? 0 : quiet + 1;
      lastMove = [m.path[0], m.path.at(-1)];
      turn = -who; sel = null; partial = null; shown = null;
      render();
      if (anim) slide(m.path.at(-2), m.path.at(-1));
      beep(m.caps.length ? 330 : who === YOU ? 520 : 400, 0.04, 'triangle', 0.03);
      checkEnd();
      sv.touch();
      if (!over && turn === CPU) cpuTurn();
    }
    function checkEnd() {
      let text = null, k = null;
      if (!E.moves(board, turn).length) { const youLose = turn === YOU; text = youLose ? 'The computer wins' : 'You win!'; k = youLose ? 'lost' : 'won'; }
      else if (quiet >= QUIET_LIMIT) { text = 'A draw: 40 moves without progress'; k = 'drawn'; }
      if (!text) return;
      over = text;
      record(k);
      if (k === 'won') { beep(880, 0.3, 'triangle', 0.05); notify('Checkers', `You beat the computer on ${level}.`, 'trophy'); }
      else if (k === 'lost') beep(160, 0.3, 'sawtooth', 0.05);
      render();
      wrap.querySelector('.bd-over')?.remove();
      const card = h('div', { class: 'bd-over' }, papertop.gameMessage(text),
        h('div', { class: 'bd-over-row' },
          h('button', { class: 'btn', onclick: () => card.remove() }, 'See the board'),
          h('button', { class: 'btn primary', onclick: () => newGame() }, 'New game')));
      wrap.append(card);
    }
    function cpuTurn() {
      if (thinking) return;
      thinking = true; render();
      const mine = game;
      setTimeout(() => {
        if (mine !== game) return;
        think(board.slice(), CPU, LEVELS[level]).then((r) => {
          if (mine !== game) return;
          thinking = false;
          const m = r?.move && E.moves(board, CPU).find((x) => E.same(x, r.move));
          if (!m) { render(); return; }
          // Show a multi-jump one hop at a time.
          if (m.path.length > 2) {
            let step = 1;
            const hop = () => {
              if (mine !== game) return;
              if (step >= m.path.length - 1) { play(m, CPU); return; }
              const part = { path: m.path.slice(0, step + 1), caps: m.caps.slice(0, step) };
              shown = E.apply(board, part); shown[m.path[step]] = board[m.path[0]]; // no crowning mid-way
              lastMove = [m.path[0], m.path[step]];
              render(); slide(m.path[step - 1], m.path[step]); beep(330, 0.04, 'triangle', 0.03);
              step++;
              setTimeout(hop, 260);
            };
            hop();
          } else play(m, CPU);
        });
      }, 300);
    }
    function undo() {
      const last = history.pop();
      if (!last) return;
      game++; thinking = false; over = null; sel = null; partial = null; shown = null; lastMove = null;
      board = last.board; turn = last.turn; quiet = last.quiet;
      wrap.querySelector('.bd-over')?.remove();
      render(); sv.touch();
    }

    // Moving: tap a piece and then where it goes (one hop at a time for a multi-jump), or drag it.
    const yourTurn = () => !over && !thinking && turn === YOU;
    function select(i) { sel = i; render(); }
    // Take the hop from `sel` to `to`: finishes the move, or waits for the next hop.
    function hop(to, dragged) {
      const from = sel, path = [...(partial || [from]), to];
      const options = legal().filter((m) => path.every((s, i) => m.path[i] === s));
      if (!options.length) return false;
      const done = options.find((m) => m.path.length === path.length);
      if (done) { play(done, YOU, !dragged); return true; }
      partial = path;
      const caps = options[0].caps.slice(0, path.length - 1);
      shown = E.apply(board, { path, caps }); shown[to] = board[path[0]];
      sel = to;
      render();
      if (!dragged) slide(from, to);
      beep(330, 0.04, 'triangle', 0.03);
      return true;
    }
    const squareAt = (x, y) => document.elementFromPoint(x, y)?.closest('.ckr-board .bd-sq');
    grid.addEventListener('pointerdown', (e) => {
      const el = e.target.closest('.bd-sq');
      if (!el || e.button > 0 || !yourTurn()) return;
      e.preventDefault();
      const i = +el.dataset.i;
      if (sel != null && targetsOf(sel).includes(i)) { hop(i, false); return; }
      if (partial) return; // mid-jump: only the jumping piece can move
      if (!legal().some((m) => m.path[0] === i)) { select(null); return; }
      const wasSel = sel === i;
      select(i);
      drag = { i, x: e.clientX, y: e.clientY, wasSel, ghost: null };
      grid.setPointerCapture(e.pointerId);
    });
    grid.addEventListener('pointermove', (e) => {
      if (!drag) return;
      if (!drag.ghost) {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
        const pc = cells[drag.i].querySelector('.bd-pc'), size = pc.getBoundingClientRect().width;
        drag.ghost = h('div', { class: 'bd-ghost ckr-ghost', style: { width: size + 'px', height: size + 'px' } }, pc.cloneNode(true));
        document.body.append(drag.ghost);
        pc.classList.add('lifted');
      }
      drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px';
      const over = squareAt(e.clientX, e.clientY), t = sel != null ? targetsOf(sel) : [];
      cells.forEach((el, i) => el.classList.toggle('over', !!over && +over.dataset.i === i && t.includes(i)));
    });
    const endDrag = (e, cancel) => {
      if (!drag) return;
      const d = drag;
      drag = null;
      cells.forEach((el) => el.classList.remove('over'));
      if (d.ghost) {
        d.ghost.remove();
        const over = !cancel && squareAt(e.clientX, e.clientY);
        if (!(over && sel != null && targetsOf(sel).includes(+over.dataset.i) && hop(+over.dataset.i, true))) render();
      } else if (d.wasSel) select(null);
    };
    grid.addEventListener('pointerup', (e) => endDrag(e, false));
    grid.addEventListener('pointercancel', (e) => endDrag(e, true));
    win.on('close', () => { game++; drag?.ghost?.remove(); });

    newGame();
  },
});
})();