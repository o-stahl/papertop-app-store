(() => {
const { h, icon, beep, notify } = papertop;

// Salpakan, the Game of the Generals: the Filipino board game by Sofronio H. Pasola Jr. (1970).
// Two armies of 21 pieces with hidden ranks on a 9 × 8 board. A piece moves one square forward, back
// or sideways; moving onto an enemy piece is a challenge, which the arbiter (this code) settles by
// rank without telling either side what the pieces were. Capture the enemy flag, or bring your own
// flag to the far row, to win. You play the bottom rows against the computer.
const W = 9, H = 8, YOU = 0, CPU = 1;
const TYPES = [
  { k: 'g5', name: 'General of the Army', short: 'Gen', rank: 13, n: 1, mark: ['star', 5], value: 20 },
  { k: 'g4', name: 'General', short: 'Gen', rank: 12, n: 1, mark: ['star', 4], value: 16 },
  { k: 'g3', name: 'Lieutenant General', short: 'Gen', rank: 11, n: 1, mark: ['star', 3], value: 13 },
  { k: 'g2', name: 'Major General', short: 'Gen', rank: 10, n: 1, mark: ['star', 2], value: 11 },
  { k: 'g1', name: 'Brigadier General', short: 'Gen', rank: 9, n: 1, mark: ['star', 1], value: 9.5 },
  { k: 'col', name: 'Colonel', short: 'Col', rank: 8, n: 1, mark: ['sun', 3], value: 8 },
  { k: 'ltc', name: 'Lieutenant Colonel', short: 'Lt Col', rank: 7, n: 1, mark: ['sun', 2], value: 7 },
  { k: 'maj', name: 'Major', short: 'Maj', rank: 6, n: 1, mark: ['sun', 1], value: 6 },
  { k: 'cpt', name: 'Captain', short: 'Capt', rank: 5, n: 1, mark: ['tri', 3], value: 5 },
  { k: 'lt1', name: 'First Lieutenant', short: '1st Lt', rank: 4, n: 1, mark: ['tri', 2], value: 4 },
  { k: 'lt2', name: 'Second Lieutenant', short: '2nd Lt', rank: 3, n: 1, mark: ['tri', 1], value: 3.5 },
  { k: 'sgt', name: 'Sergeant', short: 'Sgt', rank: 2, n: 1, mark: ['chevron', 1], value: 3 },
  { k: 'pvt', name: 'Private', short: 'Pvt', rank: 1, n: 6, mark: ['bar', 1], value: 2 },
  { k: 'spy', name: 'Spy', short: 'Spy', rank: 14, n: 2, mark: ['eye', 2], value: 11 },
  { k: 'flag', name: 'Flag', short: 'Flag', rank: 0, n: 1, mark: ['flag', 1], value: 1000 },
];
const T = Object.fromEntries(TYPES.map((t) => [t.k, t]));
const ALL = TYPES.map((t) => t.k);
const FAR = [0, H - 1]; // the row each side's flag is heading for (the other side's back row)
const HOME = [[H - 3, H - 2, H - 1], [0, 1, 2]];
const row = (i) => Math.floor(i / W), col = (i) => i % W;
const inHome = (side, i) => HOME[side].includes(row(i));

// A challenge: 'a' the attacker wins, 'd' the defender wins, 'both' both are eliminated.
function resolve(a, d) {
  if (d === 'flag') return 'a'; // anything takes the flag, and a flag attacking the other flag wins
  if (a === 'flag') return 'd';
  if (a === d) return 'both';
  if (a === 'spy') return d === 'pvt' ? 'd' : 'a';
  if (d === 'spy') return a === 'pvt' ? 'a' : 'd';
  return T[a].rank > T[d].rank ? 'a' : 'd';
}
function neighbours(i) {
  const r = row(i), c = col(i), out = [];
  if (r > 0) out.push(i - W);
  if (r < H - 1) out.push(i + W);
  if (c > 0) out.push(i - 1);
  if (c < W - 1) out.push(i + 1);
  return out;
}
function legalMoves(board, side) {
  const out = [];
  board.forEach((p, i) => {
    if (!p || p.s !== side) return;
    for (const j of neighbours(i)) if (!board[j] || board[j].s !== side) out.push({ from: i, to: j });
  });
  return out;
}
function shuffle(list, rnd) {
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}
// A sensible opening arrangement for one side: Map of square → piece type. The flag goes on the back
// row (sometimes the middle), two strong pieces or a spy beside it, three privates in the front row.
function arrange(side, rnd = Math.random) {
  const at = (k, c) => (side === YOU ? H - 1 - k : k) * W + c; // k: 0 back row, 1 middle, 2 front
  const free = new Set();
  for (let k = 0; k < 3; k++) for (let c = 0; c < W; c++) free.add(at(k, c));
  const out = new Map();
  const put = (t, i) => { out.set(i, t); free.delete(i); };
  const pool = TYPES.flatMap((t) => Array(t.n).fill(t.k)).filter((k) => k !== 'flag');
  const take = (k) => pool.splice(pool.indexOf(k), 1)[0];
  const flag = at(rnd() < 0.8 ? 0 : 1, 1 + Math.floor(rnd() * (W - 2)));
  put('flag', flag);
  const guards = neighbours(flag).filter((i) => free.has(i));
  for (const k of shuffle(['g5', 'g4', 'g3', 'spy'], rnd).slice(0, 2)) {
    if (!guards.length) break;
    put(take(k), guards.splice(Math.floor(rnd() * guards.length), 1)[0]);
  }
  const front = [...free].filter((i) => row(i) === row(at(2, 0)));
  for (let n = 0; n < 3; n++) put(take('pvt'), front.splice(Math.floor(rnd() * front.length), 1)[0]);
  const rest = shuffle([...free], rnd);
  pool.forEach((k, n) => put(k, rest[n]));
  return out;
}
// Plays a move (already known to be legal) on the state and returns what happened:
// { from, to, side, a, aId, kind: 'move' | 'a' | 'd' | 'both', d?, dId?, winner?, reason? }.
// st = { board, turn, pending, winner, reason, ply }; `pending` is the side whose flag reached the far
// row next to an enemy piece: it wins if it survives the reply.
function applyMove(st, from, to) {
  const b = st.board, a = b[from], d = b[to];
  const ev = { from, to, side: a.s, a: a.t, aId: a.id, kind: 'move' };
  a.moved = true;
  b[from] = null;
  if (!d) b[to] = a;
  else {
    Object.assign(ev, { d: d.t, dId: d.id, kind: resolve(a.t, d.t) });
    if (ev.kind === 'a') b[to] = a;
    else if (ev.kind === 'both') b[to] = null;
  }
  st.ply++;
  const foe = 1 - a.s;
  const end = (winner, reason) => { st.winner = ev.winner = winner; st.reason = ev.reason = reason; return ev; };
  const hasFlag = (s) => b.some((p) => p && p.s === s && p.t === 'flag');
  if (!hasFlag(foe)) return end(a.s, 'flag');
  if (!hasFlag(a.s)) return end(foe, 'flag');
  if (st.pending === foe) return end(foe, 'home');
  if (a.t === 'flag' && b[to] === a && row(to) === FAR[a.s]) {
    if (!neighbours(to).some((j) => b[j] && b[j].s === foe)) return end(a.s, 'home');
    st.pending = a.s;
  }
  st.turn = foe;
  if (!legalMoves(b, foe).length) return end(a.s, 'stuck');
  return ev;
}
// The board as `side` sees it: the other side's pieces without their ranks.
const observe = (board, side) => board.map((p) => p && (p.s === side ? { ...p } : { s: p.s, id: p.id, moved: p.moved }));

// The computer's picture of your army. poss: piece id → the ranks it can still be, narrowed by each
// challenge; gone: rank → how many are known to be off the board.
const newBelief = () => ({ poss: {}, gone: {} });
function learn(bel, ev, me) {
  if (ev.side === me) (bel.back ||= {})[ev.aId] = ev.from;
  if (ev.kind === 'move') return;
  const mine = ev.side === me;
  const foeId = mine ? ev.dId : ev.aId, myType = mine ? ev.a : ev.d;
  const fits = (t) => (mine ? resolve(myType, t) : resolve(t, myType)) === ev.kind;
  const poss = (bel.poss[foeId] || ALL).filter(fits);
  const foeGone = ev.kind === 'both' || ev.kind === (mine ? 'a' : 'd');
  if (foeGone) {
    delete bel.poss[foeId];
    if (poss.length === 1) bel.gone[poss[0]] = (bel.gone[poss[0]] || 0) + 1;
  } else bel.poss[foeId] = poss.length ? poss : ALL;
}
// How likely each rank is for an enemy piece: [[rank, probability]]. Easy forgets what it learned.
// Hard suspects a moved piece deep in its half (`deep`) of being a flag on the run.
function odds(bel, p, level, deep = false) {
  const poss = level === 'easy' ? ALL : bel.poss[p.id] || ALL;
  const flagBias = level === 'hard' && deep ? 3 : p.moved ? 0.35 : 1;
  const w = poss.map((t) => [t, Math.max(0.05, T[t].n - (bel.gone[t] || 0)) * (t === 'flag' ? flagBias : 1)]);
  const sum = w.reduce((s, [, x]) => s + x, 0);
  return w.map(([t, x]) => [t, x / sum]);
}
// The computer's move for `me` on an observed board (enemy ranks hidden), or null when it has none.
function aiMove(board, me, bel, level = 'normal', rnd = Math.random) {
  const foe = 1 - me, moves = legalMoves(board, me);
  if (!moves.length) return null;
  if (level === 'easy' && rnd() < 0.2) return moves[Math.floor(rnd() * moves.length)];
  const noise = { easy: 4, normal: 2.5, hard: 0.3 }[level] ?? 2.5;
  const cache = new Map();
  const at = new Map(board.map((p, i) => [p, i]));
  const deep = (p) => p.moved && Math.abs(row(at.get(p)) - FAR[1 - me]) <= 2;
  const D = (p) => { if (!cache.has(p.id)) cache.set(p.id, odds(bel, p, level, deep(p))); return cache.get(p.id); };
  const val = (t) => T[t].value;
  const myFlag = board.findIndex((p) => p && p.s === me && p.t === 'flag');
  const ahead = me === CPU ? 1 : -1;
  const foes = [];
  board.forEach((p, i) => { if (p && p.s === foe) foes.push(i); });
  // What a piece of rank t standing on square i expects to lose to the enemy pieces next to it.
  const danger = (t, i) => {
    let r = 0;
    for (const j of neighbours(i)) {
      const q = board[j];
      if (!q || q.s !== foe) continue;
      let e = 0;
      for (const [ft, pr] of D(q)) {
        const k = resolve(ft, t);
        e += pr * (k === 'a' ? val(t) : k === 'both' ? val(t) - Math.min(val(ft), 20) : -Math.min(val(ft), 20) * 0.3);
      }
      r += Math.max(0, e);
    }
    return r;
  };
  // No enemy on or beside the flag's path from square i straight to the far row.
  const clear = (i) => {
    for (let r = row(i); r !== FAR[me] + ahead; r += ahead) for (let c = col(i) - 1; c <= col(i) + 1; c++) {
      const q = c >= 0 && c < W && board[r * W + c];
      if (q && q.s === foe) return false;
    }
    return true;
  };
  let best = null, bestScore = -Infinity;
  for (const m of moves) {
    const p = board[m.from], q = board[m.to];
    let s = 0, survive = 1;
    if (q) {
      let win = 0;
      for (const [ft, pr] of D(q)) {
        const k = resolve(p.t, ft);
        if (k === 'a') { win += pr; s += pr * (ft === 'flag' ? 5000 : val(ft)); }
        else if (k === 'd') s -= pr * val(p.t);
        else s += pr * (val(ft) - val(p.t));
      }
      survive = win;
      const pFlag = D(q).find(([ft]) => ft === 'flag')?.[1] || 0;
      const fromHome = Math.abs(row(m.to) - FAR[foe]); // an enemy near my back row may be its flag
      if (fromHome === 0) s += pFlag * 3000; else if (fromHome === 1) s += pFlag * 500;
      else if (level === 'hard' && fromHome <= 3) s += pFlag * 150; // hard also hunts flag runs early
      if (myFlag >= 0 && neighbours(myFlag).includes(m.to)) s += 40; // a threat to my flag
      if (p.t === 'pvt') s += 0.8; // privates are for finding out
    } else if (p.t === 'flag') {
      if (row(m.to) === FAR[me]) s += neighbours(m.to).some((j) => board[j] && board[j].s === foe) ? 30 : 100000;
      else if (level === 'hard' && (row(m.to) - row(m.from)) * ahead > 0 && clear(m.to)) s += 6; // a run for the far row
      else s -= 2;
    } else {
      s += (row(m.to) - row(m.from)) * ahead * (p.t === 'spy' ? 0.15 : T[p.t].rank >= 9 ? 0.3 : 0.5);
      if (myFlag >= 0 && neighbours(myFlag).includes(m.from)) s -= 0.5; // leaving the flag's side
      // Close in on the enemy (strong pieces more keenly), so the game doesn't stall.
      const near = (i) => Math.min(99, ...foes.map((j) => Math.abs(row(i) - row(j)) + Math.abs(col(i) - col(j))));
      s += (near(m.from) - near(m.to)) * (p.t === 'spy' || T[p.t].rank >= 6 ? 0.8 : 0.35);
      if (bel.back?.[p.id] === m.to) s -= 1.5; // don't just undo the last move
    }
    if (survive > 0) s -= 0.7 * survive * danger(p.t, m.to);
    s += 0.7 * danger(p.t, m.from);
    s += (rnd() * 2 - 1) * noise;
    if (s > bestScore) { bestScore = s; best = m; }
  }
  return best;
}

// Insignia: rows of stars (generals), suns (colonels, major), triangles (captain, lieutenants),
// chevrons (sergeant), a bar (private), eyes (spy), a flag. Each shape fills a 12 × 12 cell.
const SHAPES = {
  star: '<path d="M6 .8l1.5 3.4 3.7.3-2.8 2.4.9 3.6L6 8.6 2.7 10.5l.9-3.6L.8 4.5l3.7-.3z"/>',
  sun: '<circle cx="6" cy="6" r="2.5"/><path d="M6 .7v1.8M6 9.5v1.8M.7 6h1.8M9.5 6h1.8M2.3 2.3l1.3 1.3M8.4 8.4l1.3 1.3M2.3 9.7l1.3-1.3M8.4 3.6l1.3-1.3" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>',
  tri: '<path d="M6 1.4l4.9 8.8H1.1z"/>',
  chevron: '<path d="M1.5 4.6 6 1.6l4.5 3M1.5 7.8 6 4.8l4.5 3M1.5 11 6 8l4.5 3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>',
  bar: '<rect x="1.5" y="4.8" width="9" height="2.4" rx="1.2"/>',
  eye: '<path d="M.8 6C2.3 3.3 4 2.4 6 2.4s3.7.9 5.2 3.6C9.7 8.7 8 9.6 6 9.6S2.3 8.7.8 6z" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="6" cy="6" r="1.8"/>',
  flag: '<path d="M2.6 1v10.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M3.2 1.4h7.3L8.4 4l2.1 2.6H3.2z"/>',
};
function insignia(k) {
  const [shape, n] = T[k].mark;
  const rows = n <= 3 ? [n] : [Math.ceil(n / 2), Math.floor(n / 2)];
  const wide = rows[0];
  const body = rows.map((m, r) => Array.from({ length: m }, (_, c) => `<g transform="translate(${(wide - m) * 6 + c * 12} ${r * 12})">${SHAPES[shape]}</g>`).join('')).join('');
  return h('span', { class: 'sp-mark', style: { '--rows': rows.length }, html: `<svg viewBox="0 0 ${wide * 12} ${rows.length * 12}" aria-hidden="true">${body}</svg>` });
}
const BEATS = {
  g5: 'Beats every other rank. Loses to a Spy.',
  spy: 'Beats every officer. Loses to a Private.',
  pvt: 'Beats a Spy and the Flag. Loses to every officer.',
  flag: 'Loses to anything. Capture theirs to win.',
};
const beats = (k) => BEATS[k] || 'Beats every lower rank. Loses to higher ranks and a Spy.';
const LEVELS = ['easy', 'normal', 'hard'];
const SCORE_KEY = 'papertop:salpakan-score';
const cap = (s) => s[0].toUpperCase() + s.slice(1);

papertop.registerApp({
  launch(win, args) {
    let level = 'normal', st, bel, phase, sel = -1, youFirst = true, game = 0, last = null, thinking = false;
    const count = (side) => st.board.filter((p) => p && p.s === side).length;
    const sv = papertop.gameSaves(win, {
      app: 'salpakan', args,
      capture: () => ({ level, st, bel, phase, youFirst, last: last && { from: last.from, to: last.to } }),
      restore: (s) => {
        level = s.level; levelSel.value = level;
        ({ st, bel, phase, youFirst, last } = s);
        sel = -1; thinking = false; game++;
        overlay.hidden = true;
        render();
        if (phase === 'play' && st.turn === CPU) { say('The computer is thinking…'); cpuTurn(); } else say(phase === 'setup' ? SETUP : 'Your move.');
      },
      summary: () => `${cap(level)} · ${phase === 'play' ? `move ${st.ply + 1}` : 'setting up'} · ${count(YOU)} v ${count(CPU)}`,
      inProgress: () => phase === 'play',
    });
    const SETUP = 'Arrange your army in the three bottom rows: tap two squares to swap them, or drag. Then Start.';

    const yours = papertop.gameStat('Yours'), theirs = papertop.gameStat('Theirs');
    const statusEl = h('p', { class: 'sp-status', 'aria-live': 'polite' });
    const board = h('div', { class: 'sp-board', role: 'grid', 'aria-label': 'Salpakan board' });
    const tip = h('div', { class: 'sp-tip', hidden: true });
    const overlay = h('div', { class: 'sp-over', hidden: true });
    const wrap = h('div', { class: 'sp-wrap' }, board, tip, overlay);
    const setupBar = h('div', { class: 'sp-setup' },
      h('button', { class: 'btn', onclick: () => { deal(YOU); sel = -1; render(); beep(500, 0.04, 'triangle', 0.02); } }, icon('shuffle'), ' Shuffle'),
      h('button', { class: 'btn primary', onclick: start }, 'Start'));
    const levelSel = h('select', { class: 'input te-size', 'aria-label': 'Level', onchange: () => { level = levelSel.value; } },
      LEVELS.map((l) => h('option', { value: l, selected: l === level }, cap(l))));
    const tally = h('span', { class: 'muted' });
    win.body.classList.add('sp');
    win.body.append(
      h('div', { class: 'game-hud sp-hud' }, yours.el, theirs.el, h('span', { class: 'game-gap' }),
        h('button', { class: 'btn icon', title: 'How to play', 'aria-label': 'How to play', onclick: help }, icon('question')),
        sv.button,
        h('button', { class: 'btn', onclick: async () => (await sv.discard()) && newGame() }, 'New game')),
      statusEl,
      h('div', { class: 'sp-stage' }, wrap),
      setupBar,
      h('div', { class: 'app-status' }, levelSel, tally));
    const cells = Array.from({ length: W * H }, (_, i) => {
      const el = h('div', { class: 'sp-cell', role: 'gridcell' });
      board.append(el);
      return el;
    });

    const scores = () => { try { return { you: 0, cpu: 0, ...JSON.parse(localStorage.getItem(SCORE_KEY) || '{}') }; } catch { return { you: 0, cpu: 0 }; } };
    const record = (k) => { const s = scores(); s[k]++; try { localStorage.setItem(SCORE_KEY, JSON.stringify(s)); } catch {} showTally(); };
    const showTally = () => { const s = scores(); tally.textContent = `You ${s.you} · Computer ${s.cpu}`; };
    const say = (text) => { statusEl.textContent = text; };

    function deal(side) {
      for (let i = 0; i < W * H; i++) if (st.board[i]?.s === side) st.board[i] = null;
      let n = 0;
      for (const [i, t] of arrange(side)) st.board[i] = { s: side, t, id: side * 100 + n++, moved: false };
    }
    function newGame() {
      game++; thinking = false; sel = -1; last = null;
      st = { board: Array(W * H).fill(null), turn: YOU, pending: null, winner: null, reason: '', ply: 0 };
      bel = newBelief();
      deal(CPU); deal(YOU);
      phase = 'setup';
      overlay.hidden = true;
      render(); say(SETUP); showTally();
      sv.fresh();
    }
    function start() {
      phase = 'play'; sel = -1;
      st.turn = youFirst ? YOU : CPU;
      youFirst = !youFirst; // take turns going first
      render(); sv.fresh();
      if (st.turn === CPU) { say('The computer moves first.'); cpuTurn(); }
      else say('Your move: one square forward, back or sideways. Moving onto an enemy piece challenges it.');
    }

    const canPick = (i) => st.board[i]?.s === YOU && (phase === 'setup' || (phase === 'play' && st.turn === YOU && !thinking));
    const canGo = (from, to) => neighbours(from).includes(to) && st.board[to]?.s !== YOU;
    function tap(i) {
      if (phase === 'over') return;
      if (sel < 0 || i === sel || (phase === 'play' && st.board[i]?.s === YOU)) {
        sel = sel === i || !canPick(i) ? -1 : i;
        return render();
      }
      drop(sel, i);
    }
    function drop(from, to) {
      sel = -1;
      if (phase === 'setup') { if (inHome(YOU, to) && to !== from) swap(from, to); return render(); }
      if (phase === 'play' && st.turn === YOU && !thinking && canGo(from, to)) play(from, to); else render();
    }
    function swap(a, b) { [st.board[a], st.board[b]] = [st.board[b], st.board[a]]; beep(600, 0.03, 'triangle', 0.02); }
    function play(from, to) {
      const ev = applyMove(st, from, to);
      learn(bel, ev, CPU);
      after(ev);
      if (st.winner == null) cpuTurn();
    }
    function cpuTurn() {
      thinking = true; render();
      const mine = game;
      setTimeout(() => {
        if (mine !== game || phase !== 'play') return;
        const m = aiMove(observe(st.board, CPU), CPU, bel, level);
        thinking = false;
        if (!m) return render(); // a side left without moves has already lost
        const ev = applyMove(st, m.from, m.to);
        learn(bel, ev, CPU);
        after(ev);
      }, 550);
    }
    function after(ev) {
      last = ev;
      render(ev);
      say(describe(ev));
      if (ev.kind === 'move') beep(ev.side === YOU ? 520 : 420, 0.04, 'triangle', 0.03);
      else beep(ev.kind === 'both' ? 300 : (ev.kind === 'a') === (ev.side === YOU) ? 700 : 220, 0.12, 'square', 0.03);
      if (st.winner != null) finish();
      sv.touch();
    }
    function describe(ev) {
      if (ev.winner != null) return ending();
      const mine = ev.side === YOU, nm = (t) => T[t].name;
      let text;
      if (ev.kind === 'move') text = mine ? '' : 'Your move.';
      else if (ev.kind === 'both') text = mine ? `Your ${nm(ev.a)} met its equal: both pieces were eliminated.` : `A piece challenged your ${nm(ev.d)}: both pieces were eliminated.`;
      else if (mine) text = ev.kind === 'a' ? `Your ${nm(ev.a)} beat a piece.` : `Your ${nm(ev.a)} was eliminated.`;
      else text = ev.kind === 'a' ? `A piece beat your ${nm(ev.d)}.` : `Your ${nm(ev.d)} beat a challenger.`;
      if (st.pending === YOU) text += ' Your flag reached the far row: it wins if it survives their next move.';
      if (mine && !text) text = 'The computer is thinking…';
      return text.trim();
    }
    function ending() {
      const won = st.winner === YOU;
      return {
        flag: won ? 'You captured their flag!' : 'They captured your flag.',
        home: won ? 'Your flag made it across!' : 'Their flag made it to your back row.',
        stuck: won ? 'They have no moves left. You win!' : 'You have no moves left.',
      }[st.reason];
    }
    function finish() {
      phase = 'over'; sel = -1;
      const won = st.winner === YOU;
      record(won ? 'you' : 'cpu');
      if (won) notify('Salpakan', `You beat the computer on ${level}. ${ending()}`, 'trophy');
      beep(won ? 880 : 160, 0.3, won ? 'triangle' : 'sawtooth', 0.05);
      overlay.replaceChildren(
        papertop.gameMessage(ending()),
        h('div', { class: 'sp-over-row' },
          h('button', { class: 'btn', onclick: () => { overlay.hidden = true; } }, 'See the board'),
          h('button', { class: 'btn primary', onclick: newGame }, 'New game')));
      overlay.hidden = false;
      render();
    }

    function pieceEl(p) {
      if (p.s === CPU && phase !== 'over') return h('span', { class: 'sp-piece cpu', 'aria-label': 'Enemy piece' });
      const t = T[p.t];
      return h('span', { class: `sp-piece ${p.s === YOU ? 'you' : 'cpu shown'}`, title: t.name, 'aria-label': t.name }, insignia(p.t), h('b', {}, t.short));
    }
    function render(ev) {
      const targets = sel >= 0 && phase === 'play' ? neighbours(sel).filter((j) => st.board[j]?.s !== YOU) : [];
      board.classList.toggle('setup', phase === 'setup');
      board.classList.toggle('locked', phase === 'over' || (phase === 'play' && (st.turn !== YOU || thinking)));
      cells.forEach((el, i) => {
        const p = st.board[i];
        el.className = 'sp-cell' + (inHome(YOU, i) ? ' home' : '') + (i === sel ? ' sel' : '')
          + (targets.includes(i) ? (p ? ' target foe' : ' target') : '')
          + (last && phase !== 'setup' && i === last.from ? ' from' : '');
        el.dataset.r = row(i); el.dataset.c = col(i);
        el.replaceChildren(...(p ? [pieceEl(p)] : []));
      });
      if (ev) {
        const moved = ev.kind === 'move' || ev.kind === 'a';
        const piece = cells[ev.to].firstChild;
        if (moved && piece) { piece.style.setProperty('--dx', col(ev.from) - col(ev.to)); piece.style.setProperty('--dy', row(ev.from) - row(ev.to)); piece.classList.add('slide'); }
        if (ev.kind !== 'move') cells[ev.to].classList.add('clash');
      }
      yours.set(count(YOU)); theirs.set(count(CPU));
      setupBar.hidden = phase !== 'setup';
    }

    // Tap a piece, then a square; or drag it. Right-click or long-press one of yours for its rank.
    let drag = null, suppress = false;
    const cellAt = (el) => { const c = el?.closest?.('.sp-cell'); return c ? cells.indexOf(c) : -1; };
    board.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const i = cellAt(e.target);
      if (i >= 0 && canPick(i)) drag = { i, x: e.clientX, y: e.clientY, id: e.pointerId, ghost: null };
    });
    board.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.ghost) {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
        sel = drag.i; render();
        const src = cells[drag.i].firstChild, r = src.getBoundingClientRect();
        drag.ghost = src.cloneNode(true);
        drag.ghost.classList.add('sp-ghost');
        Object.assign(drag.ghost.style, { width: `${r.width}px`, height: `${r.height}px` });
        document.body.append(drag.ghost);
        src.classList.add('lifted');
        board.setPointerCapture(e.pointerId);
      }
      drag.ghost.style.left = `${e.clientX}px`; drag.ghost.style.top = `${e.clientY}px`;
    });
    board.addEventListener('pointerup', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag; drag = null;
      if (!d.ghost) return;
      d.ghost.remove();
      suppress = true; setTimeout(() => { suppress = false; }, 0);
      const to = cellAt(document.elementFromPoint(e.clientX, e.clientY));
      if (to >= 0 && to !== d.i) drop(d.i, to); else { sel = -1; render(); }
    });
    board.addEventListener('pointercancel', () => { drag?.ghost?.remove(); drag = null; sel = -1; render(); });
    board.addEventListener('click', (e) => { if (!suppress) { const i = cellAt(e.target); if (i >= 0) tap(i); } });
    let tipTimer;
    board.addEventListener('contextmenu', (e) => {
      const i = cellAt(e.target);
      if (i < 0) return;
      e.preventDefault();
      const p = st.board[i];
      if (!p || (p.s === CPU && phase !== 'over')) return;
      const c = cells[i];
      tip.textContent = T[p.t].name;
      tip.classList.toggle('below', row(i) === 0);
      tip.style.left = `${c.offsetLeft + c.offsetWidth / 2}px`;
      tip.style.top = `${row(i) === 0 ? c.offsetTop + c.offsetHeight : c.offsetTop}px`;
      tip.hidden = false;
      clearTimeout(tipTimer); tipTimer = setTimeout(() => { tip.hidden = true; }, 1800);
    });

    function help() {
      if (win.el.querySelector('.sp-help-sheet')) return;
      const close = () => sheet.remove();
      const sheet = h('div', { class: 'sheet-overlay sp-help-sheet' }, h('div', { class: 'sheet sp-help' },
        h('p', {}, h('strong', {}, 'How to play Salpakan')),
        h('p', {}, 'Salpakan, the Game of the Generals, was invented in the Philippines in 1970. Each army has 21 pieces whose ranks the other side can’t see.'),
        h('p', {}, 'On your turn, move one piece one square forward, back or sideways. Moving onto an enemy piece challenges it: the arbiter compares the two ranks and removes the loser, without saying what either piece was. Equal ranks are both removed.'),
        h('p', {}, 'Win by capturing the enemy flag, or by getting your own flag to the far row. If your flag lands next to an enemy piece there, it has to survive their next move. The computer’s flag can win the same way.'),
        h('ul', { class: 'sp-legend' }, TYPES.map((t) => h('li', {},
          h('span', { class: 'sp-piece you' }, insignia(t.k), h('b', {}, t.short)),
          h('span', {}, h('strong', {}, t.name), t.n > 1 ? ` × ${t.n}` : '', h('br'), h('small', { class: 'muted' }, beats(t.k)))))),
        h('div', { class: 'sheet-actions' }, h('button', { class: 'btn primary', onclick: close }, 'Got it'))));
      sheet.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
      sheet.addEventListener('pointerdown', (e) => { if (e.target === sheet) close(); });
      win.el.append(sheet);
      sheet.querySelector('.btn.primary').focus();
    }

    win.on('close', () => { drag?.ghost?.remove(); clearTimeout(tipTimer); });
    newGame();
  },
});
})();