(() => {
const { h, beep } = papertop;

// Blocks: falling pieces; fill a row to clear it. Pieces come in shuffled bags of all seven.
// ←/→ move, ↑ or X rotate (Z the other way), ↓ soft drop, Space hard drop, C hold, P pause.
// The board is 12, 14 or 16 wide (chosen between games, remembered) and 20 tall; each width keeps its
// own best score, since a wider board is a different game.
const WIDTHS = [12, 14, 16], ROWS = 20, CELL = 22, WIDTH_KEY = 'papertop:blocks-width';
const hiKey = (cols) => `papertop:blocks-hi-${cols}`;
const SHAPES = {
  I: [[0, 1], [1, 1], [2, 1], [3, 1]], O: [[1, 0], [2, 0], [1, 1], [2, 1]], T: [[1, 0], [0, 1], [1, 1], [2, 1]],
  S: [[1, 0], [2, 0], [0, 1], [1, 1]], Z: [[0, 0], [1, 0], [1, 1], [2, 1]], J: [[0, 0], [0, 1], [1, 1], [2, 1]], L: [[2, 0], [0, 1], [1, 1], [2, 1]],
};
const SIZE = { I: 4, O: 4 }; // rotation box; the rest turn in a 3×3
const HUES = { I: '#BFE0FF', O: '#F7E08A', T: '#D9CCFF', S: '#D7F5A8', Z: '#F4B8D8', J: '#C8D4FF', L: '#FFB997' };
const LINE_POINTS = [0, 100, 300, 500, 800];

papertop.registerApp({
  launch(win) {
    const saved = +(localStorage.getItem(WIDTH_KEY) || 0);
    let COLS = WIDTHS.includes(saved) ? saved : WIDTHS[0], W = 0;
    const H = ROWS * CELL, dpr = Math.min(2, window.devicePixelRatio || 1);
    const canvas = h('canvas', { class: 'blk-canvas' });
    const ctx = canvas.getContext('2d');
    const stage = h('div', { class: 'blk-stage' });
    // The canvas's pixels and the stage's shape follow the width (CSS keeps the shape within the window).
    function size() {
      W = COLS * CELL;
      canvas.width = W * dpr; canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      stage.style.setProperty('--blk-ratio', `${COLS} / ${ROWS}`);
      stage.style.setProperty('--blk-tall', String(ROWS / COLS));
    }
    size();
    const widthPick = h('select', { class: 'blk-width', 'aria-label': 'Board width', onchange: () => {
      COLS = +widthPick.value;
      try { localStorage.setItem(WIDTH_KEY, COLS); } catch {}
      size(); newGame(); state = 'ready'; draw(); hud();
      show('Press Space to start. ←/→ move · ↑ rotate · ↓ drop · C hold');
      win.el.focus();
    } }, WIDTHS.map((n) => h('option', { value: n, selected: n === COLS }, `${n} wide`)));
    const mini = (label) => { const c = h('canvas', { class: 'blk-mini', width: 4 * 16 * dpr, height: 3 * 16 * dpr }); c.getContext('2d').scale(dpr, dpr); return [h('div', { class: 'blk-box' }, h('small', {}, label), c), c]; };
    const [nextBox, nextCanvas] = mini('Next'), [holdBox, holdCanvas] = mini('Hold (C)');
    const scoreEl = h('strong', {}), linesEl = h('strong', {}), levelEl = h('strong', {}), hiEl = h('strong', {});
    const overlay = h('div', { class: 'blk-overlay' });
    const pad = h('div', { class: 'blk-pad' }, [['left', '◀'], ['rotate', '⟳'], ['right', '▶'], ['drop', '⤓']].map(([a, l]) =>
      h('button', { class: 'btn', onpointerdown: (e) => { e.preventDefault(); act(a); } }, l)));
    win.body.classList.add('blk');
    win.body.append(h('div', { class: 'blk-main' },
      (stage.append(canvas, overlay), stage),
      h('div', { class: 'blk-side' }, nextBox, holdBox, widthPick,
        h('div', { class: 'blk-stats' }, h('small', {}, 'Score'), scoreEl, h('small', {}, 'Lines'), linesEl, h('small', {}, 'Level'), levelEl, h('small', {}, 'Best'), hiEl))), pad);

    let board, piece, bag, next, hold, held, score, lines, level, state = 'ready', raf = 0, last = 0, fall = 0, lock = 0;
    const hi = () => +(localStorage.getItem(hiKey(COLS)) || 0);
    const css = (n, f) => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || f;

    const take = () => { if (!bag.length) bag = shuffle(Object.keys(SHAPES)); return bag.pop(); };
    const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const cellsOf = (p) => p.cells.map(([x, y]) => [p.x + x, p.y + y]);
    const fits = (p) => cellsOf(p).every(([x, y]) => x >= 0 && x < COLS && y < ROWS && (y < 0 || !board[y][x]));
    function spawn(type) {
      piece = { type, cells: SHAPES[type].map((c) => [...c]), x: Math.floor((COLS - (SIZE[type] || 3)) / 2), y: type === 'I' ? -1 : 0 };
      if (!fits(piece)) gameOver();
    }
    function newGame() {
      board = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
      bag = []; next = take(); hold = null; held = false; score = 0; lines = 0; level = 1; fall = 0; lock = 0;
      spawn(take()); hud();
    }
    const interval = () => Math.max(60, 800 * Math.pow(0.82, level - 1));
    function rotate(dir) {
      const n = SIZE[piece.type] || 3;
      if (piece.type === 'O') return;
      const turned = { ...piece, cells: piece.cells.map(([x, y]) => (dir > 0 ? [n - 1 - y, x] : [y, n - 1 - x])) };
      // Wall kicks: try in place, then a step either side, then up.
      for (const [dx, dy] of [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, -1]]) {
        const t = { ...turned, x: turned.x + dx, y: turned.y + dy };
        if (fits(t)) { piece = t; lock = 0; beep(560, 0.02, 'triangle', 0.015); return; }
      }
    }
    function shift(dx, dy) {
      const t = { ...piece, x: piece.x + dx, y: piece.y + dy };
      if (!fits(t)) return false;
      piece = t; if (!dy) lock = 0;
      return true;
    }
    function settle() {
      for (const [x, y] of cellsOf(piece)) { if (y < 0) return gameOver(); board[y][x] = piece.type; }
      const full = board.map((row, y) => (row.every(Boolean) ? y : -1)).filter((y) => y >= 0);
      if (full.length) {
        board = board.filter((_, y) => !full.includes(y));
        while (board.length < ROWS) board.unshift(Array(COLS).fill(null));
        lines += full.length; score += LINE_POINTS[full.length] * level;
        level = 1 + Math.floor(lines / 10);
        beep(full.length === 4 ? 990 : 660 + full.length * 60, 0.09, 'triangle', 0.04);
      } else beep(200, 0.03, 'square', 0.02);
      held = false; spawn(next); next = take(); hud();
    }
    function hardDrop() { let d = 0; while (shift(0, 1)) d++; score += d * 2; settle(); }
    function holdPiece() {
      if (held) return;
      const cur = piece.type;
      if (hold) spawn(hold); else { spawn(next); next = take(); }
      hold = cur; held = true; hud();
    }
    function act(a) {
      if (state === 'ready' || state === 'over') return start();
      if (state !== 'running') return;
      if (a === 'left') shift(-1, 0); else if (a === 'right') shift(1, 0);
      else if (a === 'rotate') rotate(1); else if (a === 'ccw') rotate(-1);
      else if (a === 'down') { if (shift(0, 1)) score++; fall = 0; }
      else if (a === 'drop') hardDrop(); else if (a === 'hold') holdPiece();
      draw();
    }
    function start() {
      if (state === 'over' || state === 'ready') newGame();
      state = 'running'; overlay.hidden = true; last = performance.now(); widthPick.disabled = true;
      cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
    }
    function pause() { if (state !== 'running') return; state = 'paused'; cancelAnimationFrame(raf); show('Paused. Press P or Space'); }
    function resume() { if (state !== 'paused') return; state = 'running'; overlay.hidden = true; last = performance.now(); raf = requestAnimationFrame(frame); }
    function show(msg) { overlay.hidden = false; overlay.replaceChildren(papertop.gameMessage(msg)); }
    function gameOver() {
      state = 'over'; cancelAnimationFrame(raf); beep(120, 0.4, 'sawtooth', 0.05); widthPick.disabled = false;
      if (score > hi()) try { localStorage.setItem(hiKey(COLS), score); } catch {}
      hud(); show(`Game over: ${score} points. Press Space to play again`);
    }
    function frame(now) {
      const dt = now - last; last = now;
      fall += dt;
      if (fall >= interval()) {
        fall = 0;
        if (!shift(0, 1)) { lock += interval(); if (lock >= 450) { lock = 0; settle(); } }
      }
      draw();
      if (state === 'running') raf = requestAnimationFrame(frame);
    }
    function hud() {
      scoreEl.textContent = score; linesEl.textContent = lines; levelEl.textContent = level; hiEl.textContent = Math.max(hi(), score);
      drawMini(nextCanvas, next); drawMini(holdCanvas, hold);
    }
    function block(c, x, y, s, hue, ink) {
      c.fillStyle = hue; c.strokeStyle = ink; c.lineWidth = 1.5;
      c.beginPath(); c.roundRect(x + 1, y + 1, s - 2, s - 2, 4); c.fill(); c.stroke();
    }
    function drawMini(cv, type) {
      const c = cv.getContext('2d'), ink = css('--tile-edge', '#1c1a17');
      c.clearRect(0, 0, 64, 48);
      if (!type) return;
      const cells = SHAPES[type], xs = cells.map((p) => p[0]), ys = cells.map((p) => p[1]);
      const w = Math.max(...xs) - Math.min(...xs) + 1, hgt = Math.max(...ys) - Math.min(...ys) + 1;
      const ox = (64 - w * 14) / 2 - Math.min(...xs) * 14, oy = (48 - hgt * 14) / 2 - Math.min(...ys) * 14;
      cells.forEach(([x, y]) => block(c, ox + x * 14, oy + y * 14, 14, HUES[type], ink));
    }
    function draw() {
      const ink = css('--tile-edge', '#1c1a17');
      ctx.fillStyle = css('--card', '#fbfaf6'); ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = css('--dash', 'rgba(28,26,23,.3)'); ctx.lineWidth = 1; ctx.setLineDash([2, 4]);
      for (let x = 1; x < COLS; x++) { ctx.beginPath(); ctx.moveTo(x * CELL, 0); ctx.lineTo(x * CELL, H); ctx.stroke(); }
      ctx.setLineDash([]);
      board.forEach((row, y) => row.forEach((t, x) => { if (t) block(ctx, x * CELL, y * CELL, CELL, HUES[t], ink); }));
      if (!piece || state === 'over') return;
      // ghost: where a hard drop would land, dashed
      let g = piece; while (fits({ ...g, y: g.y + 1 })) g = { ...g, y: g.y + 1 };
      ctx.setLineDash([3, 3]); ctx.strokeStyle = ink; ctx.lineWidth = 1.5;
      cellsOf(g).forEach(([x, y]) => { if (y >= 0) { ctx.beginPath(); ctx.roundRect(x * CELL + 2, y * CELL + 2, CELL - 4, CELL - 4, 4); ctx.stroke(); } });
      ctx.setLineDash([]);
      cellsOf(piece).forEach(([x, y]) => { if (y >= 0) block(ctx, x * CELL, y * CELL, CELL, HUES[piece.type], ink); });
    }

    const KEYMAP = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'rotate', x: 'rotate', z: 'ccw', ArrowDown: 'down', c: 'hold' };
    win.el.tabIndex = -1;
    win.el.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target === widthPick) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (k === 'p' || k === 'Escape') { e.preventDefault(); return state === 'paused' ? resume() : pause(); }
      if (k === ' ') { e.preventDefault(); if (state === 'paused') return resume(); return act('drop'); }
      if (KEYMAP[k]) { e.preventDefault(); act(KEYMAP[k]); }
    });
    let touch;
    canvas.addEventListener('pointerdown', (e) => { touch = [e.clientX, e.clientY, performance.now()]; });
    canvas.addEventListener('pointerup', (e) => {
      if (!touch) return;
      const dx = e.clientX - touch[0], dy = e.clientY - touch[1];
      touch = null;
      if (state === 'paused') return resume();
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 16) return act('rotate');
      if (Math.abs(dx) > Math.abs(dy)) for (let i = 0; i < Math.min(5, Math.round(Math.abs(dx) / 24) || 1); i++) act(dx > 0 ? 'right' : 'left');
      else if (dy > 0) act('drop');
    });
    const obs = new MutationObserver(() => { if (!win.el.classList.contains('active')) pause(); });
    obs.observe(win.el, { attributes: true, attributeFilter: ['class'] });
    win.on('focus', () => win.el.focus());
    win.on('close', () => { cancelAnimationFrame(raf); obs.disconnect(); });
    papertop.guardGame(win, { playing: () => state === 'running' || state === 'paused', pause, what: () => `your game (${score} points, ${lines} lines)` });

    newGame(); draw(); state = 'ready';
    show('Press Space to start. ←/→ move · ↑ rotate · ↓ drop · C hold');
    win.el.focus();
  },
});
})();