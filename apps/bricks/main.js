(() => {
const { h, beep } = papertop;

// Bricks: keep the ball up with the paddle and clear the bricks. Each level adds a row and speed;
// from level 3 some bricks take two hits (they show hatched until the first).
const W = 360, H = 440, COLS = 8, GAP = 4, TOP = 54, BH = 16, PW = 64, PH = 11, R = 6, LIVES = 3;
const HUES = ['#F4B8D8', '#FFB997', '#FBE3C4', '#F7E08A', '#D7F5A8', '#BFE8D4', '#BFE0FF', '#D9CCFF'];
const HI_KEY = 'papertop:breakout-hi'; // the game's name before Bricks, kept so the best score stays

papertop.registerApp({
  launch(win) {
    const canvas = h('canvas', { class: 'bo-canvas' });
    const ctx = canvas.getContext('2d');
    const scoreEl = papertop.gameStat('Score'), levelEl = papertop.gameStat('Level'), bestEl = papertop.gameStat('Best'), livesEl = papertop.gameStat('Lives');
    livesEl.el.classList.add('bo-lives');
    const overlay = h('div', { class: 'bo-overlay' });
    win.body.classList.add('bo');
    win.body.append(h('div', { class: 'game-hud bo-hud' }, scoreEl.el, levelEl.el, bestEl.el, livesEl.el), h('div', { class: 'bo-stage' }, canvas, overlay));

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.scale(dpr, dpr);

    let bricks, paddle, ball, score, lives, level, state = 'ready', raf = 0, last = 0, keys = {};
    const hi = () => +(localStorage.getItem(HI_KEY) || 0);
    const css = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

    function build() {
      const rows = Math.min(8, 3 + level);
      const bw = (W - GAP * (COLS + 1)) / COLS;
      bricks = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < COLS; c++) {
        const tough = level >= 3 && (r + c + level) % 4 === 0;
        bricks.push({ x: GAP + c * (bw + GAP), y: TOP + r * (BH + GAP), w: bw, h: BH, hue: HUES[r % HUES.length], hits: tough ? 2 : 1, row: rows - r });
      }
    }
    function serve() {
      ball = { x: paddle.x, y: H - 40 - R, vx: 0, vy: 0, stuck: true };
    }
    function newGame() {
      score = 0; lives = LIVES; level = 1;
      paddle = { x: W / 2 };
      build(); serve(); hud();
    }
    const speed = () => 260 + level * 30;
    function launch() {
      if (!ball.stuck) return;
      const a = (Math.random() * 0.6 - 0.3);
      ball.vx = Math.sin(a) * speed(); ball.vy = -Math.cos(a) * speed(); ball.stuck = false;
    }
    function start() {
      if (state === 'over' || state === 'won') newGame();
      state = 'running'; overlay.hidden = true;
      last = performance.now();
      cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
    }
    function pause(msg = 'Paused. Press Space or click') {
      if (state !== 'running') return;
      state = 'paused'; cancelAnimationFrame(raf); show(msg);
    }
    function show(msg) { overlay.hidden = false; overlay.replaceChildren(papertop.gameMessage(msg)); }
    function hud() {
      scoreEl.set(score);
      levelEl.set(level);
      bestEl.set(Math.max(hi(), score));
      livesEl.set('●'.repeat(Math.max(0, lives)) + '○'.repeat(Math.max(0, LIVES - lives)));
    }

    function frame(now) {
      const dt = Math.min(1 / 30, (now - last) / 1000); last = now;
      const dir = (keys.ArrowRight || keys.d ? 1 : 0) - (keys.ArrowLeft || keys.a ? 1 : 0);
      if (dir) paddle.x += dir * 420 * dt;
      paddle.x = Math.max(PW / 2, Math.min(W - PW / 2, paddle.x));
      if (ball.stuck) { ball.x = paddle.x; }
      else {
        // Sub-steps of at most 3px so the ball can't pass through a brick in one frame.
        const dist = Math.hypot(ball.vx, ball.vy) * dt, n = Math.max(1, Math.ceil(dist / 3));
        for (let i = 0; i < n && state === 'running'; i++) step(dt / n);
      }
      draw();
      if (state === 'running') raf = requestAnimationFrame(frame);
    }
    function step(dt) {
      ball.x += ball.vx * dt; ball.y += ball.vy * dt;
      if (ball.x < R) { ball.x = R; ball.vx = Math.abs(ball.vx); }
      if (ball.x > W - R) { ball.x = W - R; ball.vx = -Math.abs(ball.vx); }
      if (ball.y < R) { ball.y = R; ball.vy = Math.abs(ball.vy); }
      // Paddle: where it hits sets the angle, up to 60° either side of straight up.
      const py = H - 40;
      if (ball.vy > 0 && ball.y + R >= py && ball.y + R <= py + PH + 4 && Math.abs(ball.x - paddle.x) <= PW / 2 + R) {
        const off = Math.max(-1, Math.min(1, (ball.x - paddle.x) / (PW / 2)));
        const a = off * Math.PI / 3, v = Math.hypot(ball.vx, ball.vy);
        ball.vx = Math.sin(a) * v; ball.vy = -Math.cos(a) * v; ball.y = py - R;
        beep(330, 0.03, 'square', 0.02);
      }
      if (ball.y > H + R) return lose();
      for (const b of bricks) {
        if (b.hits <= 0) continue;
        const nx = Math.max(b.x, Math.min(ball.x, b.x + b.w)), ny = Math.max(b.y, Math.min(ball.y, b.y + b.h));
        if ((ball.x - nx) ** 2 + (ball.y - ny) ** 2 > R * R) continue;
        // Bounce off the side it came through: the axis with less overlap.
        const ox = Math.min(ball.x + R - b.x, b.x + b.w - (ball.x - R)), oy = Math.min(ball.y + R - b.y, b.y + b.h - (ball.y - R));
        if (ox < oy) ball.vx = ball.x < b.x + b.w / 2 ? -Math.abs(ball.vx) : Math.abs(ball.vx);
        else ball.vy = ball.y < b.y + b.h / 2 ? -Math.abs(ball.vy) : Math.abs(ball.vy);
        b.hits--;
        if (!b.hits) { score += 10 * b.row; beep(500 + b.row * 60, 0.04, 'triangle', 0.03); }
        else beep(240, 0.04, 'square', 0.02);
        hud();
        if (bricks.every((x) => x.hits <= 0)) nextLevel();
        break;
      }
    }
    function lose() {
      lives--; hud();
      if (lives > 0) { beep(180, 0.2, 'sawtooth', 0.04); serve(); return; }
      state = 'over'; cancelAnimationFrame(raf);
      beep(110, 0.4, 'sawtooth', 0.05);
      if (score > hi()) try { localStorage.setItem(HI_KEY, score); } catch {}
      hud(); draw(); show(`Game over: ${score} points. Press Space to play again`);
    }
    function nextLevel() {
      level++; beep(880, 0.15, 'triangle', 0.05);
      build(); serve(); hud();
      state = 'paused'; cancelAnimationFrame(raf); draw();
      show(`Level ${level}. Press Space or click`);
    }

    function draw() {
      const ink = css('--tile-edge', '#1c1a17'), text = css('--text', '#1c1a17');
      ctx.fillStyle = css('--card', '#fbfaf6'); ctx.fillRect(0, 0, W, H);
      ctx.lineWidth = 1.5;
      for (const b of bricks) {
        if (b.hits <= 0) continue;
        ctx.fillStyle = b.hue; ctx.strokeStyle = ink;
        ctx.beginPath(); ctx.roundRect(b.x + 0.75, b.y + 0.75, b.w - 1.5, b.h - 1.5, 4); ctx.fill(); ctx.stroke();
        if (b.hits > 1) { // hatched: one more hit to go
          ctx.save(); ctx.clip(); ctx.lineWidth = 1; ctx.globalAlpha = 0.45;
          for (let x = b.x - b.h; x < b.x + b.w; x += 6) { ctx.beginPath(); ctx.moveTo(x, b.y + b.h); ctx.lineTo(x + b.h, b.y); ctx.stroke(); }
          ctx.restore();
        }
      }
      // paddle: accent fill, ink edge, a 2px hard shadow like the tiles
      const px = paddle.x - PW / 2, py = H - 40;
      ctx.fillStyle = ink; ctx.beginPath(); ctx.roundRect(px + 2, py + 2, PW, PH, 6); ctx.fill();
      ctx.fillStyle = css('--accent', '#FFA36B'); ctx.strokeStyle = ink;
      ctx.beginPath(); ctx.roundRect(px, py, PW, PH, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = text; ctx.beginPath(); ctx.arc(ball.x, ball.y, R, 0, Math.PI * 2); ctx.fill();
      // the floor, dashed: miss the ball and it falls through
      ctx.strokeStyle = text; ctx.globalAlpha = 0.35; ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, H - 12); ctx.lineTo(W, H - 12); ctx.stroke();
      ctx.setLineDash([]); ctx.globalAlpha = 1;
    }

    const toLocal = (e) => { const r = canvas.getBoundingClientRect(); return ((e.clientX - r.left) / r.width) * W; };
    canvas.addEventListener('pointermove', (e) => { if (state === 'running' || state === 'ready') { paddle.x = toLocal(e); if (state !== 'running') draw(); } });
    canvas.addEventListener('pointerdown', (e) => {
      paddle.x = toLocal(e);
      if (state !== 'running') start();
      launch();
    });
    win.el.tabIndex = -1;
    win.el.addEventListener('keydown', (e) => {
      if (e.key === ' ') {
        e.preventDefault();
        if (state === 'running') { if (ball.stuck) launch(); else pause(); } else { start(); launch(); }
        return;
      }
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (['ArrowLeft', 'ArrowRight', 'a', 'd'].includes(k)) { e.preventDefault(); keys[k] = true; if (state === 'ready') start(); }
    });
    win.el.addEventListener('keyup', (e) => { keys[e.key.length === 1 ? e.key.toLowerCase() : e.key] = false; });
    const obs = new MutationObserver(() => { if (!win.el.classList.contains('active')) { keys = {}; pause(); } });
    obs.observe(win.el, { attributes: true, attributeFilter: ['class'] });
    const themeObs = new MutationObserver(() => { if (state !== 'running') draw(); });
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    win.on('focus', () => win.el.focus());
    win.on('close', () => { cancelAnimationFrame(raf); obs.disconnect(); themeObs.disconnect(); });
    papertop.guardGame(win, { playing: () => state === 'running' || state === 'paused', pause: () => pause(), what: () => `your game (level ${level}, ${score} points)` });

    newGame(); draw();
    show('Click or press Space to start. Move with the mouse or ←/→');
    win.el.focus();
  },
});
})();