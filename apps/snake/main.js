(() => {
const { h, beep } = papertop;

const N = 20, CELL = 18, HI_KEY = 'papertop:snake-hi';
const DIRS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] };

papertop.registerApp({
  launch(win) {
    const canvas = h('canvas', { width: N * CELL, height: N * CELL, class: 'snake-canvas' });
    const ctx = canvas.getContext('2d');
    const score = papertop.gameStat('Score'), hi = papertop.gameStat('Best');
    const overlay = h('div', { class: 'snake-overlay' });
    const pad = h('div', { class: 'snake-pad' }, [['ArrowUp', '▲'], ['ArrowLeft', '◀'], ['ArrowDown', '▼'], ['ArrowRight', '▶']].map(([k, l]) =>
      h('button', { class: 'btn', 'data-k': k, onpointerdown: (e) => { e.preventDefault(); turn(k); } }, l)));
    win.body.classList.add('snake');
    win.body.append(h('div', { class: 'game-hud snake-hud' }, score.el, hi.el), h('div', { class: 'snake-stage' }, canvas, overlay), pad);

    let snake, dir, queue, food, points, loop, state = 'ready';
    const high = () => +(localStorage.getItem(HI_KEY) || 0);
    const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#f97316';

    function reset() {
      snake = [[10, 10], [9, 10], [8, 10]]; dir = [1, 0]; queue = []; points = 0;
      placeFood(); draw(); hud();
    }
    function placeFood() {
      do food = [Math.floor(Math.random() * N), Math.floor(Math.random() * N)];
      while (snake.some(([x, y]) => x === food[0] && y === food[1]));
    }
    function start() {
      if (state === 'over') reset();
      state = 'running'; overlay.hidden = true;
      clearInterval(loop);
      loop = setInterval(tick, Math.max(55, 130 - points * 2));
    }
    function pause(msg = 'Paused — press Space') {
      if (state !== 'running') return;
      state = 'paused'; clearInterval(loop); show(msg);
    }
    function show(msg) { overlay.hidden = false; overlay.replaceChildren(papertop.gameMessage(msg)); }
    function turn(k) {
      const d = DIRS[k];
      if (!d) return;
      if (state !== 'running') start();
      const last = queue.length ? queue[queue.length - 1] : dir;
      if (d[0] === -last[0] && d[1] === -last[1]) return;
      if (queue.length < 3) queue.push(d);
    }
    function tick() {
      if (queue.length) dir = queue.shift();
      const head = [(snake[0][0] + dir[0] + N) % N, (snake[0][1] + dir[1] + N) % N];
      if (snake.slice(0, -1).some(([x, y]) => x === head[0] && y === head[1])) return gameOver();
      snake.unshift(head);
      if (head[0] === food[0] && head[1] === food[1]) {
        points++; beep(660 + points * 10, 0.05, 'square', 0.03); placeFood();
        clearInterval(loop); loop = setInterval(tick, Math.max(55, 130 - points * 2));
      } else snake.pop();
      draw(); hud();
    }
    function gameOver() {
      state = 'over'; clearInterval(loop); beep(140, 0.35, 'sawtooth', 0.05);
      if (points > high()) try { localStorage.setItem(HI_KEY, points); } catch {}
      hud(); show(`Game over — ${points} points. Press Space`);
    }
    // Graph paper, a snake in the app's green with ink outlines (the head orange, with eyes), apricot food.
    function draw() {
      const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
      const dark = document.documentElement.dataset.theme === 'dark';
      const ink = dark ? '#0B0A09' : '#1C1A17', S = N * CELL;
      ctx.fillStyle = css('--card') || '#FBF9F5'; ctx.fillRect(0, 0, S, S);
      ctx.strokeStyle = css('--hatch-soft') || 'rgba(28,26,23,.12)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 1; i < N; i++) { ctx.moveTo(i * CELL + 0.5, 0); ctx.lineTo(i * CELL + 0.5, S); ctx.moveTo(0, i * CELL + 0.5); ctx.lineTo(S, i * CELL + 0.5); }
      ctx.stroke();
      ctx.lineWidth = 1.5; ctx.strokeStyle = ink;
      ctx.fillStyle = '#FFB997';
      ctx.beginPath(); ctx.arc(food[0] * CELL + CELL / 2, food[1] * CELL + CELL / 2, CELL / 2.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(food[0] * CELL + CELL / 2, food[1] * CELL + 3); ctx.lineTo(food[0] * CELL + CELL / 2 + 3, food[1] * CELL + 1); ctx.stroke();
      for (let i = snake.length - 1; i >= 0; i--) {
        const [x, y] = snake[i];
        ctx.fillStyle = i === 0 ? accent() : dark ? '#9BDB5A' : '#D7F5A8';
        ctx.beginPath(); ctx.roundRect(x * CELL + 1.5, y * CELL + 1.5, CELL - 3, CELL - 3, 5); ctx.fill(); ctx.stroke();
      }
      const [hx, hy] = snake[0];
      ctx.fillStyle = ink;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(hx * CELL + CELL / 2 + dir[0] * 3 + dir[1] * s * 3.5, hy * CELL + CELL / 2 + dir[1] * 3 + dir[0] * s * 3.5, 1.7, 0, Math.PI * 2); ctx.fill(); }
    }
    function hud() { score.set(points); hi.set(Math.max(high(), points)); }
    const offTheme = papertop.onSettings(() => draw());
    win.on('close', offTheme);

    win.el.tabIndex = -1;
    win.el.addEventListener('keydown', (e) => {
      if (e.key === ' ') { e.preventDefault(); state === 'running' ? pause() : start(); return; }
      const k = DIRS[e.key] ? e.key : e.key.toLowerCase();
      if (DIRS[k]) { e.preventDefault(); turn(k); }
    });
    let touch;
    canvas.addEventListener('pointerdown', (e) => { touch = [e.clientX, e.clientY]; if (state !== 'running') start(); });
    canvas.addEventListener('pointerup', (e) => {
      if (!touch) return;
      const dx = e.clientX - touch[0], dy = e.clientY - touch[1];
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 20) turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : (dy > 0 ? 'ArrowDown' : 'ArrowUp'));
      touch = null;
    });
    // Pause when the window loses focus or is minimized
    const obs = new MutationObserver(() => { if (!win.el.classList.contains('active')) pause(); });
    obs.observe(win.el, { attributes: true, attributeFilter: ['class'] });
    win.on('focus', () => win.el.focus());
    win.on('close', () => { clearInterval(loop); obs.disconnect(); });
    papertop.guardGame(win, { playing: () => state === 'running' || state === 'paused', pause: () => pause(), what: () => `your score of ${points}` });

    reset(); show('Press Space or an arrow key to start');
    win.el.focus();
  },
});
})();