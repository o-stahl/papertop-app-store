(() => {
const { h, icon, beep, notify } = papertop;

// Backgammon against the computer. You move your 15 checkers from 24 round to your home board (1–6)
// and bear them off; the computer comes the other way. A lone checker can be hit and sent to the bar,
// and has to come back in before anything else moves. Every die that can be played must be (the
// larger one when only one of two can); doubles play four times. No doubling cube.
function BackgammonEngine() {
  // A position: { p: 26 numbers (points 1–24 hold +n of yours or −n of the computer's), bar: [yours, computer's], off: [yours, computer's] }.
  // You (side 1) move from 24 down to 1 and bear off below 1; the computer (side −1) moves from 1 up to 24 and bears off above 24.
  const K = (side) => (side === 1 ? 0 : 1);
  const BAR = (side) => (side === 1 ? 25 : 0); // a side's bar, as a place on its own path
  const OFF = (side) => (side === 1 ? 0 : 25);
  function start() {
    const p = Array(26).fill(0);
    p[24] = 2; p[13] = 5; p[8] = 3; p[6] = 5;
    p[1] = -2; p[12] = -5; p[17] = -3; p[19] = -5;
    return { p, bar: [0, 0], off: [0, 0] };
  }
  const clone = (s) => ({ p: s.p.slice(), bar: s.bar.slice(), off: s.off.slice() });
  const key = (s) => s.p.join(',') + '|' + s.bar.join(',') + '|' + s.off.join(',');
  const inHome = (side, i) => (side === 1 ? i >= 1 && i <= 6 : i >= 19 && i <= 24);
  function allHome(s, side) {
    if (s.bar[K(side)]) return false;
    for (let i = 1; i <= 24; i++) if (s.p[i] * side > 0 && !inHome(side, i)) return false;
    return true;
  }
  // Where a checker from `from` (a point, or the side's bar) lands with die d: a point, OFF(side), or −1 if it can't.
  function dest(s, side, from, d) {
    const k = K(side);
    if (from === BAR(side)) { if (!s.bar[k]) return -1; }
    else if (s.bar[k] || !(from >= 1 && from <= 24) || s.p[from] * side <= 0) return -1;
    const to = from - side * d;
    if (to >= 1 && to <= 24) return s.p[to] * side >= -1 ? to : -1;
    if (!allHome(s, side)) return -1;
    if (to === OFF(side)) return to;
    // A higher number than needed bears off only the farthest checker.
    if (side === 1) { for (let i = from + 1; i <= 6; i++) if (s.p[i] > 0) return -1; }
    else { for (let i = 19; i < from; i++) if (s.p[i] < 0) return -1; }
    return OFF(side);
  }
  function step(s, side, from, d) {
    const to = dest(s, side, from, d), n = clone(s), k = K(side);
    if (from === BAR(side)) n.bar[k]--; else n.p[from] -= side;
    if (to === OFF(side)) n.off[k]++;
    else {
      if (n.p[to] === -side) { n.p[to] = 0; n.bar[1 - k]++; } // a hit: the lone checker goes to the bar
      n.p[to] += side;
    }
    return n;
  }
  const sources = (s, side) => {
    if (s.bar[K(side)]) return [BAR(side)];
    const out = [];
    for (let i = 1; i <= 24; i++) if (s.p[i] * side > 0) out.push(i);
    return out;
  };
  const without = (dice, d) => { const i = dice.indexOf(d), r = dice.slice(); r.splice(i, 1); return r; };
  // The most dice that can be played from here.
  let memo = new Map();
  function most(s, side, dice) {
    if (!dice.length) return 0;
    const mk = key(s) + side + ':' + dice.slice().sort().join('');
    const hit = memo.get(mk);
    if (hit != null) return hit;
    let m = 0;
    outer: for (const d of new Set(dice)) {
      for (const f of sources(s, side)) {
        if (dest(s, side, f, d) < 0) continue;
        m = Math.max(m, 1 + most(step(s, side, f, d), side, without(dice, d)));
        if (m === dice.length) break outer;
      }
    }
    if (memo.size > 200000) memo = new Map();
    memo.set(mk, m);
    return m;
  }
  // The steps that can be taken now: each must still allow the most dice to be used, and when only one
  // of two different dice can be used, it has to be the larger if that one can be.
  function legal(s, side, dice) {
    const need = most(s, side, dice);
    if (!need) return [];
    let out = [];
    for (const d of new Set(dice)) for (const f of sources(s, side)) {
      const to = dest(s, side, f, d);
      if (to < 0) continue;
      if (1 + most(step(s, side, f, d), side, without(dice, d)) === need) out.push({ from: f, to, d });
    }
    if (dice.length === 2 && dice[0] !== dice[1] && need === 1) {
      const hi = Math.max(...dice);
      if (out.some((x) => x.d === hi)) out = out.filter((x) => x.d === hi);
    }
    return out;
  }
  // Every different position a whole turn can end in, with the steps that get there.
  function turns(s, side, dice) {
    const out = new Map(), seen = new Set();
    (function go(st, rest, steps) {
      const sk = key(st) + ':' + rest.join('');
      if (seen.has(sk)) return;
      seen.add(sk);
      const ls = legal(st, side, rest);
      if (!ls.length) { const k = key(st); if (!out.has(k)) out.set(k, { steps, state: st }); return; }
      for (const x of ls) go(step(st, side, x.from, x.d), without(rest, x.d), [...steps, x]);
    })(s, dice, []);
    return [...out.values()];
  }
  const pips = (s, side) => {
    let n = s.bar[K(side)] * 25;
    for (let i = 1; i <= 24; i++) if (s.p[i] * side > 0) n += s.p[i] * side * (side === 1 ? i : 25 - i);
    return n;
  };
  // The result once a side has borne off all 15: 1 point, 2 for a gammon (the loser has none off),
  // 3 for a backgammon (none off and still a checker on the bar or in the winner's home board).
  function result(s) {
    for (const side of [1, -1]) {
      if (s.off[K(side)] < 15) continue;
      const lose = -side;
      let pts = 1;
      if (!s.off[K(lose)]) {
        pts = 2;
        if (s.bar[K(lose)]) pts = 3;
        else for (let i = 1; i <= 24; i++) if (s.p[i] * lose > 0 && inHome(side, i)) pts = 3;
      }
      return { winner: side, points: pts };
    }
    return null;
  }

  // ---- evaluation, from `side`'s point of view. Each side's checkers are counted in its own terms:
  // j = how far a checker still has to go (1–24, 25 on the bar).
  const SHOTS = [0, 11, 12, 14, 15, 15, 17, 6, 6, 5, 3, 2, 3, 0, 0, 1, 1, 0, 1, 0, 1, 0, 0, 0, 1]; // rolls of 36 that hit at each distance
  function view(s, side) {
    const mine = Array(26).fill(0), theirs = Array(26).fill(0);
    for (let i = 1; i <= 24; i++) {
      const v = s.p[i] * side, j = side === 1 ? i : 25 - i;
      if (v > 0) mine[j] = v; else if (v < 0) theirs[j] = -v;
    }
    mine[25] = s.bar[K(side)]; theirs[0] = s.bar[K(-side)]; // they enter at our 1–6, from our 0
    return { mine, theirs };
  }
  const HOME = [0, 3, 4, 6, 9, 11, 9]; // a made point in the home board (the 5 point most)
  // What one side's structure is worth (not counting the race): made points, primes, anchors, blots
  // the other side could hit, stacks, and the other side on the bar.
  function shape({ mine, theirs }) {
    let s = 0, homeMade = 0, run = 0, longest = 0;
    let rear = 25; // their rearmost checker, in our terms
    for (let j = 0; j <= 24; j++) if (theirs[j]) { rear = j; break; }
    for (let j = 1; j <= 24; j++) {
      const n = mine[j];
      if (n >= 2) {
        if (j <= 6) { s += HOME[j]; homeMade++; }
        else if (j === 7) s += 8;
        else if (j <= 12) s += 2;
        else if (j >= 18) s += j === 20 || j === 21 ? 6 : 4; // an anchor in their home board
        if (j > rear) { run++; longest = Math.max(longest, run); } else run = 0;
        if (n > 3) s -= (n - 3) * 1.5;
      } else {
        run = 0;
        if (n === 1) {
          // Shots at this blot from their checkers behind it (in our terms, below it).
          let ways = 0;
          for (let k = 0; k < j; k++) if (theirs[k] && j - k <= 24) ways += SHOTS[j - k];
          ways = Math.min(ways, 30);
          if (ways) s -= (ways / 36) * (25 - j + 12);
        }
      }
    }
    if (longest >= 3) s += (longest - 2) * (longest - 2) * 5;
    if (theirs[0]) s += theirs[0] * (4 + homeMade * 3);
    return s;
  }
  function evaluate(s, side) {
    const r = result(s);
    if (r) return (r.winner === side ? 1 : -1) * (1000 + r.points * 200);
    const a = view(s, side), b = view(s, -side);
    const myPips = pips(s, side), theirPips = pips(s, -side);
    // No contact (every checker has passed the other side's): a race, and only the pips count.
    let myBack = 0, theirFront = 26;
    for (let j = 25; j >= 1; j--) if (a.mine[j]) { myBack = j; break; }
    for (let j = 0; j <= 24; j++) if (a.theirs[j]) { theirFront = j; break; }
    const race = theirFront > myBack;
    if (race) return (theirPips - myPips) * 1.2 + (s.off[K(side)] - s.off[K(-side)]) * 2;
    return (theirPips - myPips) * 0.8 + shape(a) - shape(b);
  }
  // The computer's turn: every way to play the roll, judged by the position it leaves. Hard also looks
  // at the other side's best reply to each of the 21 rolls for the most promising few.
  const ROLLS = [];
  for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) ROLLS.push({ dice: a === b ? [a, a, a, a] : [a, b], w: a === b ? 1 : 2 });
  function think(s, side, dice, opts = {}) {
    memo = new Map();
    const all = turns(s, side, dice);
    if (!all.length || !all[0].steps.length) return { steps: [] };
    const noise = opts.noise || 0;
    let scored = all.map((t) => ({ t, v: evaluate(t.state, side) + (noise ? (Math.random() * 2 - 1) * noise : 0) }));
    scored.sort((x, y) => y.v - x.v);
    if (opts.look && scored.length > 1) {
      const few = scored.slice(0, opts.look);
      for (const c of few) {
        if (result(c.t.state)) { c.v = 1e6; continue; }
        let total = 0;
        for (const r of ROLLS) {
          const replies = turns(c.t.state, -side, r.dice);
          let best = -Infinity;
          for (const rep of replies) best = Math.max(best, evaluate(rep.state, -side));
          if (best === -Infinity) best = evaluate(c.t.state, -side);
          total -= best * r.w;
        }
        c.v = total / 36;
      }
      few.sort((x, y) => y.v - x.v);
      scored = few;
    }
    return { steps: scored[0].t.steps, value: scored[0].v, options: all.length };
  }
  return { start, clone, key, dest, step, legal, turns, most, pips, result, evaluate, think, allHome, BAR, OFF, K };
}
// ---- end of engine

const E = BackgammonEngine();
const LEVELS = { easy: { noise: 30 }, normal: { noise: 10 }, hard: { look: 6 } };
const SCORE_KEY = 'papertop:backgammon-score';
const YOU = 1, CPU = -1;
const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
const die = () => 1 + Math.floor(Math.random() * 6);
const roll = () => { const a = die(), b = die(); return a === b ? [a, a, a, a] : [a, b]; };
const diceText = (d) => (d.length ? `${d[0]}–${d.length > 2 ? d[0] : d[1]}` : '');
// Where a point sits on the board: your home board bottom right, the computer's top right.
function place(i) {
  if (i >= 13) return { row: 1, col: i <= 18 ? i - 12 : i - 18 + 7 };
  return { row: 3, col: i >= 7 ? 13 - i : 7 - i + 7 };
}

papertop.registerApp({
  launch(win, args) {
    let level = 'normal', state, phase = 'opening', dice = [], rest = [], turnStart = null, taken = [], sel = null, over = null, game = 0;
    let open = null; // the opening roll: [yours, the computer's]
    let cpuDice = [], last = []; // the computer's roll and the points its last move touched
    let drag = null;
    const sv = papertop.gameSaves(win, {
      app: 'backgammon', args,
      capture: () => ({ level, state: E.clone(turnStart && ['move', 'done', 'stuck'].includes(phase) ? turnStart : state), phase: ['move', 'done', 'stuck'].includes(phase) ? 'move' : phase, dice: dice.slice(), last }),
      restore: (s) => {
        level = s.level; levelSel.value = level;
        state = E.clone(s.state); over = null; game++; sel = null; open = null; cpuDice = []; last = s.last || [];
        wrap.querySelector('.bd-over')?.remove();
        if (s.phase === 'move' && s.dice.length) yourTurn(s.dice);
        else if (s.phase === 'cpu') { phase = 'cpu'; dice = []; render(); cpuTurn(); }
        else { phase = s.phase === 'opening' ? 'opening' : 'roll'; dice = []; render(); }
      },
      summary: () => `${level[0].toUpperCase() + level.slice(1)} · pips ${E.pips(state, YOU)} v ${E.pips(state, CPU)}`,
      inProgress: () => !over && phase !== 'opening',
    });

    const youStat = papertop.gameStat('Your pips'), cpuStat = papertop.gameStat('Computer');
    youStat.el.classList.add('bg-stat', 'you'); cpuStat.el.classList.add('bg-stat', 'cpu');
    const newBtn = h('button', { class: 'btn bd-new bg-new', onclick: async () => (await sv.discard()) && newGame() }, icon('plus'), h('span', {}, 'New game'));
    const board = h('div', { class: 'bg-board', role: 'grid', 'aria-label': 'Backgammon board' });
    const wrap = h('div', { class: 'bg-wrap bd-wrap' }, board);
    const undoBtn = h('button', { class: 'btn icon', title: 'Undo the last checker you moved', 'aria-label': 'Undo', onclick: undo }, icon('arrow-u-up-left'));
    const statusEl = h('span', { class: 'bg-status', 'aria-live': 'polite' });
    const goBtn = h('button', { class: 'btn primary bg-go', onclick: () => go() });
    const tally = h('span', { class: 'muted' });
    const levelSel = h('select', { class: 'input te-size', 'aria-label': 'Level', onchange: () => { level = levelSel.value; } },
      Object.keys(LEVELS).map((l) => h('option', { value: l, selected: l === level }, l[0].toUpperCase() + l.slice(1))));
    win.body.classList.add('bgm');
    win.body.append(
      h('div', { class: 'game-hud bg-hud' }, youStat.el, cpuStat.el, h('span', { class: 'game-gap' }), sv.button, newBtn),
      h('div', { class: 'bg-stage' }, wrap),
      h('div', { class: 'bg-actions' }, undoBtn, statusEl, goBtn),
      h('div', { class: 'app-status' }, levelSel, tally));

    // The board: 24 points, the bar (yours on top, where you come in; the computer's below), the trays
    // for checkers borne off (yours bottom right), and a strip across the middle for the dice.
    const tri = (top) => {
      const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      s.setAttribute('viewBox', '0 0 100 100'); s.setAttribute('preserveAspectRatio', 'none'); s.setAttribute('class', 'bg-tri');
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      p.setAttribute('points', top ? '2,0 98,0 50,94' : '2,100 98,100 50,6');
      s.append(p);
      return s;
    };
    const points = [];
    for (let i = 1; i <= 24; i++) {
      const { row, col } = place(i);
      const el = h('div', { class: `bg-pt ${row === 1 ? 'top' : 'bottom'} ${i % 2 ? 'odd' : 'even'}`, 'data-i': i, role: 'gridcell', style: { gridRow: row, gridColumn: col } }, tri(row === 1), h('div', { class: 'bg-stack' }));
      board.append(el);
      points[i] = el;
    }
    const barYou = h('div', { class: 'bg-bar top', 'data-i': E.BAR(YOU), style: { gridRow: 1, gridColumn: 7 } }, h('div', { class: 'bg-stack' }));
    const barCpu = h('div', { class: 'bg-bar bottom', style: { gridRow: 3, gridColumn: 7 } }, h('div', { class: 'bg-stack' }));
    const barMid = h('div', { class: 'bg-bar mid', style: { gridRow: 2, gridColumn: 7 } });
    const trayCpu = h('div', { class: 'bg-tray top', style: { gridRow: 1, gridColumn: 14 } });
    const trayYou = h('div', { class: 'bg-tray bottom', 'data-i': E.OFF(YOU), style: { gridRow: 3, gridColumn: 14 } });
    const diceCpu = h('div', { class: 'bg-dice cpu', style: { gridRow: 2, gridColumn: '1 / 7' } });
    const diceYou = h('div', { class: 'bg-dice you', style: { gridRow: 2, gridColumn: '8 / 14' }, onclick: () => { if (phase === 'roll' || phase === 'opening') go(); } });
    board.append(barYou, barCpu, barMid, trayCpu, trayYou, diceCpu, diceYou, h('div', { class: 'bg-tray mid', style: { gridRow: 2, gridColumn: 14 } }));

    const scores = () => { try { return { won: 0, lost: 0, points: 0, ...JSON.parse(localStorage.getItem(SCORE_KEY) || '{}') }; } catch { return { won: 0, lost: 0, points: 0 }; } };
    const showTally = () => { const s = scores(); tally.textContent = `Won ${s.won} · Lost ${s.lost} · Points ${s.points > 0 ? '+' : ''}${s.points}`; };

    function newGame() {
      state = E.start(); phase = 'opening'; dice = []; rest = []; turnStart = null; taken = []; sel = null; over = null; open = null; cpuDice = []; last = [];
      game++;
      wrap.querySelector('.bd-over')?.remove();
      render(); showTally();
      sv.fresh();
    }
    // The main button: roll to start, roll, done, or pass.
    function go() {
      if (over) return;
      if (phase === 'opening') {
        open = [die(), die()];
        beep(440, 0.05, 'triangle', 0.03);
        if (open[0] === open[1]) { render(true); return; }
        // The higher die starts, playing both numbers.
        const [mineD, theirs] = open, g = game;
        if (mineD > theirs) { render(true); setTimeout(() => { if (g === game) { open = null; yourTurn([mineD, theirs]); } }, 800); }
        else { phase = 'cpu'; render(true); setTimeout(() => { if (g === game) { open = null; cpuTurn([theirs, mineD]); } }, 900); }
        sv.touch();
        return;
      }
      if (phase === 'roll') { yourTurn(roll(), true); return; }
      if (phase === 'done' || phase === 'stuck') { endTurn(); }
    }
    function yourTurn(d, rolled = false) {
      dice = d; rest = d.slice(); turnStart = E.clone(state); taken = []; sel = null; cpuDice = [];
      phase = E.legal(state, YOU, rest).length ? 'move' : 'stuck';
      if (rolled) beep(440, 0.05, 'triangle', 0.03);
      render(rolled);
    }
    const moveYou = (chain) => { for (const c of chain) { if (phase !== 'move') break; stepYou(c.from, c.d); } };
    function stepYou(from, d) {
      const to = E.dest(state, YOU, from, d);
      if (to < 0) return;
      const hit = to >= 1 && to <= 24 && state.p[to] === -1;
      state = E.step(state, YOU, from, d);
      rest.splice(rest.indexOf(d), 1);
      taken.push({ from, d });
      sel = null;
      beep(hit ? 300 : 560, 0.04, 'triangle', 0.03);
      if (E.result(state)) { finish(); return; }
      if (!E.legal(state, YOU, rest).length) phase = 'done';
      render();
      sv.touch();
    }
    function undo() {
      if (!taken.length || !['move', 'done'].includes(phase)) return;
      taken.pop();
      state = E.clone(turnStart); rest = dice.slice();
      for (const t of taken) { state = E.step(state, YOU, t.from, t.d); rest.splice(rest.indexOf(t.d), 1); }
      phase = 'move'; sel = null;
      render(); sv.touch();
    }
    function endTurn() {
      turnStart = null; taken = []; dice = []; rest = []; sel = null;
      phase = 'cpu'; render();
      cpuTurn();
      sv.touch();
    }
    function cpuTurn(given) {
      const mine = game;
      phase = 'cpu'; last = [];
      const d = given || roll();
      cpuDice = d; render(true);
      beep(440, 0.05, 'triangle', 0.03);
      setTimeout(() => {
        if (mine !== game) return;
        const { steps } = E.think(state, CPU, d, LEVELS[level]);
        if (!steps.length) {
          statusEl.textContent = `The computer can’t move with ${diceText(d)}`;
          setTimeout(() => { if (mine === game) { phase = 'roll'; render(); } }, 1100);
          return;
        }
        let k = 0, left = d.slice();
        const next = () => {
          if (mine !== game) return;
          if (k >= steps.length) {
            if (E.result(state)) { finish(); return; }
            phase = 'roll'; cpuDice = d; render(); sv.touch();
            return;
          }
          const s = steps[k++], to = E.dest(state, CPU, s.from, s.d);
          const hit = to >= 1 && to <= 24 && state.p[to] === 1;
          state = E.step(state, CPU, s.from, s.d);
          left.splice(left.indexOf(s.d), 1);
          last.push(s.from, to);
          render(false, left);
          beep(hit ? 300 : 400, 0.04, 'triangle', 0.03);
          if (E.result(state)) { finish(); return; }
          setTimeout(next, 430);
        };
        setTimeout(next, 250);
      }, 650);
    }
    function finish() {
      const r = E.result(state);
      const won = r.winner === YOU, kind = ['', 'a single game', 'a gammon', 'a backgammon'][r.points];
      over = won ? `You win ${kind}${r.points > 1 ? ` (${r.points} points)` : ''}` : `The computer wins ${kind}${r.points > 1 ? ` (${r.points} points)` : ''}`;
      phase = 'over'; sel = null;
      const s = scores();
      if (won) s.won++; else s.lost++;
      s.points += won ? r.points : -r.points;
      try { localStorage.setItem(SCORE_KEY, JSON.stringify(s)); } catch {}
      showTally();
      if (won) { beep(880, 0.3, 'triangle', 0.05); notify('Backgammon', `You beat the computer on ${level}: ${kind}.`, 'trophy'); }
      else beep(160, 0.3, 'sawtooth', 0.05);
      render();
      sv.touch();
      wrap.querySelector('.bd-over')?.remove();
      const card = h('div', { class: 'bd-over' }, papertop.gameMessage(over),
        h('div', { class: 'bd-over-row' },
          h('button', { class: 'btn', onclick: () => card.remove() }, 'See the board'),
          h('button', { class: 'btn primary', onclick: () => newGame() }, 'New game')));
      wrap.append(card);
    }

    // Your possible steps now: from where, to where, with which die.
    const steps = () => (phase === 'move' ? E.legal(state, YOU, rest) : []);
    // Where the checker at `from` can get to, one die or several in a row: place → the steps, fewest
    // first (and the smaller die first when two reach the same place).
    function targetsOf(from) {
      const m = new Map();
      if (phase !== 'move') return m;
      (function go(st, left, pos, chain) {
        for (const s of E.legal(st, YOU, left)) {
          if (s.from !== pos) continue;
          const c = [...chain, { from: s.from, d: s.d }], prev = m.get(s.to);
          if (!prev || c.length < prev.length || (c.length === prev.length && c[0].d < prev[0].d)) m.set(s.to, c);
          if (s.to !== E.OFF(YOU)) { const r = left.slice(); r.splice(r.indexOf(s.d), 1); go(E.step(st, YOU, s.from, s.d), r, s.to, c); }
        }
      })(state, rest, from, []);
      return m;
    }
    const checker = (side, label) => h('div', { class: `bg-ck ${side === YOU ? 'you' : 'cpu'}` }, label ? h('b', {}, label) : null);
    function fill(stack, side, n, top) {
      const show = Math.min(n, 5);
      stack.replaceChildren(...Array.from({ length: show }, (_, k) => checker(side, n > 5 && k === show - 1 ? String(n) : '')));
      stack.classList.toggle('top', top);
    }
    const dieEl = (v, used, cls = '') => h('div', { class: `bg-die${used ? ' used' : ''}${cls}`, 'aria-label': `Die: ${v}${used ? ', used' : ''}` },
      Array.from({ length: 9 }, (_, k) => h('i', { class: PIPS[v].includes(k + 1) ? 'on' : '' })));
    // `rolled`: the dice just came up, so they tumble. `cpuLeft`: the computer's dice still to use.
    function render(rolled = false, cpuLeft = null) {
      const st = steps(), from = new Set(st.map((s) => s.from)), targets = sel != null ? targetsOf(sel) : new Map();
      for (let i = 1; i <= 24; i++) {
        const el = points[i], v = state.p[i];
        fill(el.querySelector('.bg-stack'), v > 0 ? YOU : CPU, Math.abs(v), i >= 13);
        el.classList.toggle('movable', from.has(i) && sel == null);
        el.classList.toggle('sel', sel === i);
        el.classList.toggle('target', targets.has(i));
        el.classList.toggle('last', last.includes(i));
        el.setAttribute('aria-label', `Point ${i}${v ? `: ${Math.abs(v)} ${v > 0 ? 'yours' : 'the computer’s'}` : ''}`);
      }
      fill(barYou.querySelector('.bg-stack'), YOU, state.bar[0], true);
      fill(barCpu.querySelector('.bg-stack'), CPU, state.bar[1], false);
      barYou.classList.toggle('movable', from.has(E.BAR(YOU)) && sel == null);
      barYou.classList.toggle('sel', sel === E.BAR(YOU));
      barYou.setAttribute('aria-label', `The bar: ${state.bar[0]} of yours`);
      const tray = (el, n, side) => { el.replaceChildren(...Array.from({ length: n }, () => h('i', { class: side === YOU ? 'you' : 'cpu' })), ...(n ? [h('b', {}, String(n))] : [])); };
      tray(trayCpu, state.off[1], CPU); tray(trayYou, state.off[0], YOU);
      trayYou.classList.toggle('target', targets.has(E.OFF(YOU)));
      trayYou.setAttribute('aria-label', `Borne off: ${state.off[0]} of yours`);
      // Dice: yours on the right, the computer's on the left (both for the opening roll).
      diceYou.replaceChildren(); diceCpu.replaceChildren();
      const tumble = rolled ? ' roll' : '';
      if (open) { diceYou.append(dieEl(open[0], false, tumble)); diceCpu.append(dieEl(open[1], false, tumble)); }
      else if (dice.length) {
        const left = rest.slice();
        diceYou.append(...dice.map((v) => { const k = left.indexOf(v); if (k >= 0) left.splice(k, 1); return dieEl(v, k < 0, tumble); }));
      } else if (phase === 'roll') diceYou.append(h('span', { class: 'bg-hint' }, 'Tap to roll'));
      if (!open && cpuDice.length && (phase === 'cpu' || phase === 'roll')) {
        const left = (cpuLeft || (phase === 'cpu' ? cpuDice : [])).slice();
        diceCpu.append(...cpuDice.map((v) => { const k = left.indexOf(v); if (k >= 0) left.splice(k, 1); return dieEl(v, k < 0, phase === 'cpu' && rolled ? ' roll' : ''); }));
      }
      diceYou.classList.toggle('rollable', phase === 'roll' || phase === 'opening');
      // Pips, the button and the status line.
      youStat.set(E.pips(state, YOU)); cpuStat.set(E.pips(state, CPU));
      undoBtn.disabled = !taken.length || !['move', 'done'].includes(phase);
      goBtn.hidden = phase === 'cpu' || phase === 'over' || (phase === 'move');
      goBtn.textContent = phase === 'opening' ? (open && open[0] === open[1] ? 'Roll again' : 'Roll to start') : phase === 'roll' ? 'Roll' : phase === 'stuck' ? 'Pass' : 'Done';
      if (phase === 'opening' && open && open[0] !== open[1]) goBtn.hidden = true;
      let text = '';
      if (over) text = over;
      else if (phase === 'opening') text = !open ? 'Roll to see who starts' : open[0] === open[1] ? `Both rolled ${open[0]}: roll again` : open[0] > open[1] ? `You rolled ${open[0]}, the computer ${open[1]}: you start` : `The computer rolled ${open[1]}, you ${open[0]}: it starts`;
      else if (phase === 'roll') text = cpuDice.length ? `The computer played ${diceText(cpuDice)}. Your roll` : 'Your roll';
      else if (phase === 'move') text = state.bar[0] ? 'Enter from the bar' : sel != null ? 'Now where it goes' : `Move ${diceText(dice)}: tap a checker`;
      else if (phase === 'done') text = 'All played. Done, or Undo to change';
      else if (phase === 'stuck') text = `No move with ${diceText(dice)}`;
      else if (phase === 'cpu') text = `The computer rolled ${diceText(cpuDice)}`;
      statusEl.textContent = text;
    }

    // Moving: tap a checker, then where it goes (tap it again to move it by the larger die); or drag it.
    const spotOf = (el) => {
      const p = el?.closest?.('.bg-pt, .bg-bar.top, .bg-tray.bottom');
      return p && board.contains(p) && p.dataset.i != null ? +p.dataset.i : null;
    };
    function tap(i) {
      if (phase !== 'move' || i == null) return;
      if (sel != null && targetsOf(sel).has(i)) { moveYou(targetsOf(sel).get(i)); return; }
      if (sel === i) { // tapped again: the larger die that moves it
        const best = steps().filter((s) => s.from === i).sort((a, b) => b.d - a.d)[0];
        if (best) stepYou(i, best.d);
        return;
      }
      sel = steps().some((s) => s.from === i) ? i : null;
      render();
    }
    board.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || phase !== 'move') return;
      const i = spotOf(e.target);
      if (i == null) return;
      e.preventDefault();
      if (!steps().some((s) => s.from === i)) { tap(i); return; }
      drag = { i, x: e.clientX, y: e.clientY, ghost: null };
      board.setPointerCapture(e.pointerId);
    });
    board.addEventListener('pointermove', (e) => {
      if (!drag) return;
      if (!drag.ghost) {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
        const src = drag.i === E.BAR(YOU) ? barYou : points[drag.i];
        const ck = src.querySelector('.bg-stack').lastElementChild; // the outermost checker, the one that moves
        const size = ck ? ck.getBoundingClientRect().width : 24;
        sel = drag.i; render();
        drag.ghost = h('div', { class: 'bg-ghost', style: { width: size + 'px', height: size + 'px' } }, checker(YOU));
        document.body.append(drag.ghost);
      }
      drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px';
      const over = spotOf(document.elementFromPoint(e.clientX, e.clientY)), t = targetsOf(drag.i);
      for (let i = 1; i <= 24; i++) points[i].classList.toggle('over', over === i && t.has(i));
      trayYou.classList.toggle('over', over === E.OFF(YOU) && t.has(E.OFF(YOU)));
    });
    const endDrag = (e, cancel) => {
      if (!drag) return;
      const d = drag;
      drag = null;
      board.querySelectorAll('.over').forEach((el) => el.classList.remove('over'));
      if (!d.ghost) { tap(d.i); return; }
      d.ghost.remove();
      const over = !cancel && spotOf(document.elementFromPoint(e.clientX, e.clientY)), t = targetsOf(d.i);
      if (over != null && t.has(over)) moveYou(t.get(over));
      else { sel = null; render(); }
    };
    board.addEventListener('pointerup', (e) => endDrag(e, false));
    board.addEventListener('pointercancel', (e) => endDrag(e, true));
    win.el.tabIndex = -1;
    win.el.addEventListener('keydown', (e) => {
      if (e.target.closest('input, select, textarea, .sheet-overlay')) return;
      if ((e.key === ' ' || e.key === 'Enter') && !goBtn.hidden && e.target === win.el) { e.preventDefault(); go(); }
      else if ((e.key === 'Backspace' || (e.key === 'z' && (e.metaKey || e.ctrlKey))) && !undoBtn.disabled) { e.preventDefault(); undo(); }
      else if (e.key === 'Escape' && sel != null) { sel = null; render(); }
    });
    win.on('focus', () => { if (!win.el.contains(document.activeElement)) win.el.focus(); });
    win.on('close', () => { game++; drag?.ghost?.remove(); });

    newGame();
  },
});
})();