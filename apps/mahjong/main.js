(() => {
const { h, icon, beep, notify } = papertop;

// Mahjong solitaire: take matching pairs of free tiles until the layout is empty. A tile is free when
// nothing lies on it and its left or right side is open. Deals are made by taking a full layout apart
// in pairs of free tiles, so every deal can be cleared; Shuffle deals the tiles left the same way.
// ---- logic ----
// Positions are [x, y, z] in half-tile steps: a tile covers x..x+2 and y..y+2 on its layer.
function buildLayout(rows, extra = []) {
  const L = [];
  for (const [z, y, x0, x1] of rows) for (let x = x0; x <= x1; x++) L.push([x * 2, y * 2, z]);
  return L.concat(extra);
}
const LAYOUTS = {
  turtle: { name: 'Turtle', tiles: buildLayout([
    [0, 0, 1, 12], [0, 1, 3, 10], [0, 2, 2, 11], [0, 3, 1, 12], [0, 4, 1, 12], [0, 5, 2, 11], [0, 6, 3, 10], [0, 7, 1, 12],
    [1, 1, 4, 9], [1, 2, 4, 9], [1, 3, 4, 9], [1, 4, 4, 9], [1, 5, 4, 9], [1, 6, 4, 9],
    [2, 2, 5, 8], [2, 3, 5, 8], [2, 4, 5, 8], [2, 5, 5, 8],
    [3, 3, 6, 7], [3, 4, 6, 7],
  ], [[0, 7, 0], [26, 7, 0], [28, 7, 0], [13, 7, 4]]) },
  pyramid: { name: 'Pyramid', tiles: buildLayout([
    [0, 0, 0, 7], [0, 1, 0, 7], [0, 2, 0, 7], [0, 3, 0, 7], [0, 4, 0, 7], [0, 5, 0, 7],
    [1, 1, 1, 6], [1, 2, 1, 6], [1, 3, 1, 6], [1, 4, 1, 6],
    [2, 2, 2, 5], [2, 3, 2, 5],
  ], [[6, 5, 3], [8, 5, 3]]) },
  little: { name: 'Little', tiles: buildLayout([
    [0, 0, 0, 5], [0, 1, 0, 5], [0, 2, 0, 5], [0, 3, 0, 5],
    [1, 1, 1, 4], [1, 2, 1, 4],
  ], [[4, 3, 2], [6, 3, 2]]) },
};
// Faces: 0–8 dots, 9–17 bamboo, 18–26 characters (1–9 each), 27–30 winds (E S W N), 31–33 dragons
// (red, green, white), 34–37 flowers, 38–41 seasons. Any flower matches any flower, likewise seasons.
const cls = (f) => (f < 34 ? f : f < 38 ? 34 : 35);
const shuffle = (a, rnd = Math.random) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// For each tile: the tiles lying on it, and the tiles touching its left and right sides.
function neighbours(L) {
  return L.map(([x, y, z], i) => {
    const above = [], left = [], right = [];
    L.forEach(([x2, y2, z2], j) => {
      if (j === i || Math.abs(y2 - y) >= 2) return;
      if (z2 === z + 1 && Math.abs(x2 - x) < 2) above.push(j);
      else if (z2 === z && x2 === x - 2) left.push(j);
      else if (z2 === z && x2 === x + 2) right.push(j);
    });
    return { above, left, right };
  });
}
const isFree = (nb, i, gone) => !nb[i].above.some((j) => !gone[j]) && (nb[i].left.every((j) => gone[j]) || nb[i].right.every((j) => gone[j]));
// Take the tiles not yet gone apart in pairs of free tiles. Returns the pairs in removal order, or null.
function takeApart(nb, gone0, rnd, tries = 300) {
  const left = gone0.filter((g) => !g).length;
  for (let t = 0; t < tries; t++) {
    const gone = gone0.slice(), order = [];
    let ok = true;
    for (let k = 0; k < left / 2; k++) {
      const free = [];
      for (let i = 0; i < gone.length; i++) if (!gone[i] && isFree(nb, i, gone)) free.push(i);
      if (free.length < 2) { ok = false; break; }
      const a = free.splice(Math.floor(rnd() * free.length), 1)[0], b = free[Math.floor(rnd() * free.length)];
      gone[a] = gone[b] = true; order.push([a, b]);
    }
    if (ok) return order;
  }
  return null;
}
// All 72 pairs of the full set, shuffled.
function pairPool(rnd) {
  const pool = [];
  for (let k = 0; k < 34; k++) pool.push([k, k], [k, k]);
  const fl = shuffle([34, 35, 36, 37], rnd), se = shuffle([38, 39, 40, 41], rnd);
  pool.push([fl[0], fl[1]], [fl[2], fl[3]], [se[0], se[1]], [se[2], se[3]]);
  return shuffle(pool, rnd);
}
// A clearable deal for a layout: faces by position, and the order that clears it.
function deal(L, rnd = Math.random) {
  const nb = neighbours(L), order = takeApart(nb, L.map(() => false), rnd);
  const pairs = pairPool(rnd).slice(0, L.length / 2), faces = Array(L.length);
  order.forEach(([a, b], k) => { faces[a] = pairs[k][0]; faces[b] = pairs[k][1]; });
  return { faces, order };
}
// Deal the remaining tiles' faces again so the rest can still be cleared. Null if no order of these
// positions can be cleared at all (then the caller falls back to a plain shuffle).
function redeal(L, nb, faces, gone, rnd = Math.random) {
  const order = takeApart(nb, gone, rnd);
  if (!order) return null;
  const byClass = new Map();
  faces.forEach((f, i) => { if (!gone[i]) { const c = cls(f); byClass.set(c, [...(byClass.get(c) || []), f]); } });
  const pairs = [];
  for (const list of byClass.values()) { shuffle(list, rnd); for (let i = 0; i + 1 < list.length; i += 2) pairs.push([list[i], list[i + 1]]); }
  shuffle(pairs, rnd);
  const out = faces.slice();
  order.forEach(([a, b], k) => { out[a] = pairs[k][0]; out[b] = pairs[k][1]; });
  return { faces: out, order };
}
// A matching pair of free tiles, or null.
function findMove(nb, faces, gone) {
  const seen = new Map();
  for (let i = 0; i < faces.length; i++) {
    if (gone[i] || !isFree(nb, i, gone)) continue;
    const c = cls(faces[i]);
    if (seen.has(c)) return [seen.get(c), i];
    seen.set(c, i);
  }
  return null;
}
// ---- faces ----
const CJK = "'PingFang SC','Hiragino Sans GB','Hiragino Sans','Noto Sans CJK SC','Noto Sans SC','Source Han Sans SC','Microsoft YaHei',sans-serif";
const INK = '#1C1A17', BLUE = '#2F6FD0', GREEN = '#2E8F57', RED = '#D23F35';
const DOTS = {
  1: [[15, 20, 9.5]], 2: [[15, 11, 5.6], [15, 29, 5.6]], 3: [[8, 9, 5], [15, 20, 5], [22, 31, 5]],
  4: [[9, 11], [21, 11], [9, 29], [21, 29]].map((p) => [...p, 5]),
  5: [[9, 10], [21, 10], [15, 20], [9, 30], [21, 30]].map((p) => [...p, 4.6]),
  6: [[9, 9], [21, 9], [9, 20], [21, 20], [9, 31], [21, 31]].map((p) => [...p, 4.3]),
  7: [[7, 6.5], [15, 10.5], [23, 14.5], [9, 25], [21, 25], [9, 34], [21, 34]].map((p) => [...p, 3.7]),
  8: [7, 15.5, 24.5, 33].flatMap((y) => [[9, y, 3.8], [21, y, 3.8]]),
  9: [9, 20, 31].flatMap((y) => [[7.5, y, 3.7], [15, y, 3.7], [22.5, y, 3.7]]),
};
const dotColour = (n, i) => {
  if (n === 1) return RED;
  if (n === 7) return i < 3 ? GREEN : RED;
  if (n === 9) return [BLUE, RED, GREEN][Math.floor(i / 3)];
  if (n === 5) return i === 2 ? RED : i % 3 ? BLUE : GREEN;
  return [BLUE, GREEN, RED][i % 3];
};
const STICKS = {
  2: [[15, 11], [15, 29]], 3: [[15, 11], [9, 29], [21, 29]], 4: [[9, 11], [21, 11], [9, 29], [21, 29]],
  5: [[8, 11], [22, 11], [15, 20, 1], [8, 29], [22, 29]], 6: [11, 29].flatMap((y) => [[7.5, y], [15, y], [22.5, y]]),
  7: [[15, 7, 1], ...[20, 33].flatMap((y) => [[7.5, y], [15, y], [22.5, y]])], 8: [11, 29].flatMap((y) => [[6, y], [12, y], [18, y], [24, y]]),
  9: [8, 20, 32].flatMap((y) => [[7.5, y], [15, y, 1], [22.5, y]]),
};
const NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const WINDS = [['東', 'E'], ['南', 'S'], ['西', 'W'], ['北', 'N']];
const FLOWERS = ['flower', 'flower-lotus', 'flower-tulip', 'clover'], SEASONS = ['plant', 'sun', 'leaf', 'snowflake'];
const corner = (t) => `<text x="3.2" y="7.4" font-size="5.6" font-weight="700" fill="${INK}" opacity="0.55" font-family="system-ui,sans-serif">${t}</text>`;
function faceSvg(f) {
  let s = '';
  if (f < 9) {
    const n = f + 1;
    DOTS[n].forEach(([x, y, r], i) => {
      const c = dotColour(n, i);
      s += `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="${INK}" stroke-width="1"/><circle cx="${x}" cy="${y}" r="${(r * 0.46).toFixed(2)}" fill="#F7F1E3"/>`;
      if (n === 1) s += `<circle cx="${x}" cy="${y}" r="2" fill="${c}"/>`;
    });
  } else if (f < 18) {
    const n = f - 8;
    if (n === 1) {
      s += `<rect x="13.2" y="6" width="3.6" height="28" rx="1.8" fill="${GREEN}" stroke="${INK}" stroke-width="1"/><path d="M13.2 14h3.6M13.2 22h3.6" stroke="${INK}" stroke-width="0.8"/>`
        + `<ellipse cx="9" cy="13" rx="5" ry="2.2" transform="rotate(-30 9 13)" fill="${GREEN}" stroke="${INK}" stroke-width="0.9"/>`
        + `<ellipse cx="21" cy="21" rx="5" ry="2.2" transform="rotate(30 21 21)" fill="${GREEN}" stroke="${INK}" stroke-width="0.9"/>`
        + `<circle cx="15" cy="36" r="1.6" fill="${RED}"/>`;
    } else {
      const tall = n >= 7 ? 9.5 : 12.5, w = n === 8 ? 3.2 : 3.6;
      STICKS[n].forEach(([x, y, red]) => {
        s += `<rect x="${x - w / 2}" y="${y - tall / 2}" width="${w}" height="${tall}" rx="${w / 2}" fill="${red ? RED : GREEN}" stroke="${INK}" stroke-width="1"/>`
          + `<path d="M${x - w / 2} ${y}h${w}" stroke="${INK}" stroke-width="0.8"/>`;
      });
    }
  } else if (f < 27) {
    const n = f - 17;
    s += corner(n) + `<text x="15" y="18" text-anchor="middle" font-size="12.5" font-weight="700" fill="${INK}" font-family="${CJK}">${NUM[n - 1]}</text>`
      + `<text x="15" y="35" text-anchor="middle" font-size="13" font-weight="700" fill="${RED}" font-family="${CJK}">萬</text>`;
  } else if (f < 31) {
    const [ch, letter] = WINDS[f - 27];
    s += corner(letter) + `<text x="15" y="27.5" text-anchor="middle" font-size="18" font-weight="700" fill="${INK}" font-family="${CJK}">${ch}</text>`;
  } else if (f === 31) s += `<text x="15" y="28" text-anchor="middle" font-size="20" font-weight="800" fill="${RED}" font-family="${CJK}">中</text>`;
  else if (f === 32) s += `<text x="15" y="27.5" text-anchor="middle" font-size="18" font-weight="700" fill="${GREEN}" font-family="${CJK}">發</text>`;
  else if (f === 33) s += `<rect x="7" y="8.5" width="16" height="23" rx="2" fill="none" stroke="${BLUE}" stroke-width="2"/><rect x="10" y="11.5" width="10" height="17" rx="1" fill="none" stroke="${BLUE}" stroke-width="0.9"/>`;
  return `<svg viewBox="0 0 30 40" aria-hidden="true">${s}</svg>`;
}
const FACE_NAMES = (f) => f < 9 ? `${f + 1} of dots` : f < 18 ? `${f - 8} of bamboo` : f < 27 ? `${f - 17} of characters` : f < 31 ? `${['East', 'South', 'West', 'North'][f - 27]} wind`
  : f < 34 ? `${['Red', 'Green', 'White'][f - 31]} dragon` : f < 38 ? `Flower ${f - 33}` : `Season ${f - 37}`;
// ---- app ----
const SCORE_KEY = 'papertop:mahjong-score', DIM_KEY = 'papertop:mahjong-dim';
const ZOOMS = [1, 1.5, 2];
const svgCache = new Map();
function faceEl(f) {
  if (f >= 34) {
    const k = f < 38 ? f - 34 : f - 38;
    return h('span', { class: 'mj-face mj-icon ' + (f < 38 ? 'flower' : 'season') }, icon(f < 38 ? FLOWERS[k] : SEASONS[k]), h('b', {}, k + 1));
  }
  if (!svgCache.has(f)) svgCache.set(f, faceSvg(f));
  return h('span', { class: 'mj-face', html: svgCache.get(f) });
}
const time = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

papertop.registerApp({
  launch(win, args) {
    let layout = 'turtle', L, nb, faces, gone, undo, sel = null, hint = null, seconds = 0, shuffles = 0, over = false, started = false, timer = null, zoom = 0;
    let dim = (() => { try { return localStorage.getItem(DIM_KEY) !== '0'; } catch { return true; } })();
    const sv = papertop.gameSaves(win, {
      app: 'mahjong', args,
      capture: () => ({ layout, faces, gone: gone.map((g) => (g ? 1 : 0)).join(''), undo, seconds, shuffles }),
      restore: (s) => { layout = s.layout; layoutSel.value = layout; start(s); },
      summary: () => `${LAYOUTS[layout].name} · ${left() / 2} pairs left · ${time(seconds)}`,
      inProgress: () => !over && gone.some(Boolean),
    });
    const pairsStat = papertop.gameStat('Pairs'), clock = papertop.gameStat('Time');
    const hintBtn = h('button', { class: 'btn icon', title: 'Hint (H)', 'aria-label': 'Hint', onclick: () => showHint() }, icon('lightbulb'));
    const shuffleBtn = h('button', { class: 'btn icon', title: 'Shuffle the tiles left', 'aria-label': 'Shuffle', onclick: () => reshuffle() }, icon('shuffle'));
    const undoBtn = h('button', { class: 'btn icon', title: 'Undo (Ctrl+Z)', 'aria-label': 'Undo', onclick: () => takeBack() }, icon('arrow-counter-clockwise'));
    const newBtn = h('button', { class: 'btn mj-new', title: 'New game', onclick: async () => (await sv.discard()) && start() }, icon('plus'), h('span', {}, 'New game'));
    const board = h('div', { class: 'mj-board' });
    const cover = h('div', { class: 'mj-cover', hidden: true });
    const stage = h('div', { class: 'mj-stage' }, board);
    const layoutSel = h('select', { class: 'input te-size', 'aria-label': 'Layout', onchange: async () => {
      if (!(await sv.discard())) { layoutSel.value = layout; return; }
      layout = layoutSel.value; start();
    } }, Object.entries(LAYOUTS).map(([id, l]) => h('option', { value: id }, `${l.name} · ${l.tiles.length}`)));
    const zoomBtn = h('button', { class: 'btn icon', title: 'Zoom', 'aria-label': 'Zoom', onclick: () => { zoom = (zoom + 1) % ZOOMS.length; place(); } }, icon('magnifying-glass-plus'));
    const dimBtn = h('button', { class: 'btn icon' + (dim ? ' on' : ''), title: 'Shade blocked tiles', 'aria-label': 'Shade blocked tiles', 'aria-pressed': String(dim), onclick: () => {
      dim = !dim; dimBtn.classList.toggle('on', dim); dimBtn.setAttribute('aria-pressed', String(dim));
      try { localStorage.setItem(DIM_KEY, dim ? '1' : '0'); } catch {}
      paint();
    } }, icon('eye'));
    const bestEl = h('span', { class: 'muted mj-best' });
    win.body.classList.add('mj');
    win.body.append(
      h('div', { class: 'game-hud mj-hud' }, pairsStat.el, clock.el, h('span', { class: 'game-gap' }), hintBtn, shuffleBtn, undoBtn, sv.button, newBtn),
      h('div', { class: 'mj-wrap' }, stage, cover),
      h('div', { class: 'app-status' }, layoutSel, dimBtn, zoomBtn, bestEl));

    const scores = () => { try { return { best: {}, won: 0, ...JSON.parse(localStorage.getItem(SCORE_KEY) || '{}') }; } catch { return { best: {}, won: 0 }; } };
    const left = () => gone.filter((g) => !g).length;
    const showBest = () => { const b = scores().best[layout]; bestEl.textContent = b ? `Best: ${time(b)}` : 'No best yet'; };

    function start(saved = null) {
      L = LAYOUTS[layout].tiles; nb = neighbours(L);
      faces = saved ? saved.faces.slice() : deal(L).faces;
      gone = saved ? [...saved.gone].map((c) => c === '1') : L.map(() => false);
      undo = saved ? saved.undo || [] : []; seconds = saved?.seconds || 0; shuffles = saved?.shuffles || 0;
      sel = null; hint = null; over = false; started = !!saved && gone.some(Boolean);
      build(); place(); showBest(); hud(); message();
      sv.fresh();
    }
    // One element per position, drawn back to front: lower layers first, then left to right, top to bottom.
    let els = [];
    function build() {
      const order = L.map((p, i) => i).sort((a, b) => L[a][2] - L[b][2] || (L[a][0] + L[a][1]) - (L[b][0] + L[b][1]) || L[a][0] - L[b][0]);
      els = Array(L.length);
      board.replaceChildren(...order.map((i, k) => {
        const el = h('button', { class: 'mj-tile', type: 'button', 'aria-label': FACE_NAMES(faces[i]), style: { zIndex: k + 1 }, onclick: () => pick(i) }, faceEl(faces[i]));
        els[i] = el;
        return el;
      }));
      paint();
    }
    // Size the tiles to the stage (times the zoom), and put each where it lies.
    function place() {
      const maxX = Math.max(...L.map((p) => p[0])) + 2, maxY = Math.max(...L.map((p) => p[1])) + 2, maxZ = Math.max(...L.map((p) => p[2]));
      const depth = 0.12, aspect = 1.3;
      const aw = Math.max(100, stage.clientWidth - 16), ah = Math.max(100, stage.clientHeight - 16);
      const w = Math.floor(Math.min(aw / (maxX / 2 + (maxZ + 1) * depth), ah / (maxY / 2 * aspect + (maxZ + 1) * depth)) * ZOOMS[zoom]);
      const d = Math.max(2, Math.round(w * depth)), th = Math.round(w * aspect);
      board.style.width = `${Math.ceil(maxX / 2 * w + (maxZ + 1) * d)}px`;
      board.style.height = `${Math.ceil(maxY / 2 * th + (maxZ + 1) * d)}px`;
      board.style.setProperty('--w', `${w}px`); board.style.setProperty('--th', `${th}px`); board.style.setProperty('--d', `${d}px`);
      L.forEach(([x, y, z], i) => { els[i].style.left = `${x / 2 * w + (maxZ - z) * d}px`; els[i].style.top = `${y / 2 * th + (maxZ - z) * d}px`; });
      stage.classList.toggle('zoomed', zoom > 0);
      zoomBtn.replaceChildren(icon(zoom === ZOOMS.length - 1 ? 'magnifying-glass-minus' : 'magnifying-glass-plus'));
      zoomBtn.title = zoom === ZOOMS.length - 1 ? 'Fit the layout' : `Zoom to ${ZOOMS[zoom + 1] * 100}%`;
    }
    function paint() {
      L.forEach((p, i) => {
        const el = els[i];
        el.hidden = gone[i];
        el.classList.toggle('sel', sel === i);
        el.classList.toggle('hint', !!hint && hint.includes(i));
        el.classList.toggle('blocked', dim && !gone[i] && !isFree(nb, i, gone));
      });
      undoBtn.disabled = !undo.length || over;
      hintBtn.disabled = shuffleBtn.disabled = over;
    }
    function hud() {
      pairsStat.set(left() / 2);
      clock.set(time(seconds));
    }
    function tick() {
      if (over || !started || document.hidden || win.minimized) return;
      seconds++; hud();
    }
    timer = setInterval(tick, 1000);
    function pick(i) {
      if (over || gone[i]) return;
      if (!isFree(nb, i, gone)) {
        const el = els[i]; el.classList.remove('nope'); void el.offsetWidth; el.classList.add('nope');
        beep(180, 0.05, 'square', 0.02);
        return;
      }
      started = true;
      if (sel === i) { sel = null; paint(); return; }
      if (sel != null && cls(faces[sel]) === cls(faces[i])) {
        gone[sel] = gone[i] = true; undo.push([sel, i]); sel = null; hint = null;
        beep(660, 0.05, 'triangle', 0.03);
        paint(); hud(); sv.touch(); after();
        return;
      }
      sel = i; hint = null; beep(440, 0.03, 'triangle', 0.02);
      paint();
    }
    function after() {
      if (!left()) return win_();
      message();
    }
    function message(text) {
      const stuck = left() && !findMove(nb, faces, gone);
      if (!stuck && !text) { cover.hidden = true; return; }
      cover.hidden = false;
      cover.replaceChildren(h('div', { class: 'mj-card' }, papertop.gameMessage(text || 'No more moves'),
        h('div', { class: 'mj-card-row' },
          h('button', { class: 'btn primary', onclick: () => reshuffle() }, icon('shuffle'), ' Shuffle'),
          undo.length ? h('button', { class: 'btn', onclick: () => takeBack() }, 'Undo') : null,
          h('button', { class: 'btn', onclick: async () => (await sv.discard()) && start() }, 'New game'))));
    }
    function takeBack() {
      const last = undo.pop();
      if (!last) return;
      if (last.faces) faces = last.faces; else { gone[last[0]] = gone[last[1]] = false; }
      sel = null; hint = null;
      if (last.faces) els.forEach((el, i) => el.replaceChildren(faceEl(faces[i])));
      paint(); hud(); message(); sv.touch();
    }
    function reshuffle() {
      if (over || !left()) return;
      const next = redeal(L, nb, faces, gone)?.faces || (() => { // no clearable order exists: a plain shuffle of the faces
        const idx = gone.map((g, i) => (g ? -1 : i)).filter((i) => i >= 0), fs = shuffle(idx.map((i) => faces[i])), out = faces.slice();
        idx.forEach((i, k) => { out[i] = fs[k]; });
        return out;
      })();
      undo.push({ faces }); faces = next; shuffles++; sel = null; hint = null; started = true;
      L.forEach((p, i) => { els[i].replaceChildren(faceEl(faces[i])); els[i].setAttribute('aria-label', FACE_NAMES(faces[i])); });
      beep(520, 0.06, 'triangle', 0.02);
      paint(); message(); sv.touch();
    }
    function showHint() {
      if (over) return;
      hint = findMove(nb, faces, gone);
      sel = null;
      paint();
      if (!hint) message();
    }
    function win_() {
      over = true; sel = null; paint();
      const sc = scores(), prev = sc.best[layout], record = !prev || seconds < prev;
      sc.won++; if (record) sc.best[layout] = seconds;
      try { localStorage.setItem(SCORE_KEY, JSON.stringify(sc)); } catch {}
      showBest(); sv.touch();
      beep(880, 0.25, 'triangle', 0.04);
      cover.hidden = false;
      cover.replaceChildren(h('div', { class: 'mj-card' },
        papertop.gameMessage(`Cleared in ${time(seconds)}${record && prev ? ' · a new best' : ''}`),
        h('div', { class: 'mj-card-row' }, h('button', { class: 'btn primary', onclick: () => start() }, 'New game'))));
      notify('Mahjong', `${LAYOUTS[layout].name} cleared in ${time(seconds)}${record && prev ? ', a new best' : ''}.`, 'yin-yang');
    }
    win.el.tabIndex = -1;
    win.on('focus', () => { if (!win.el.contains(document.activeElement)) win.el.focus(); });
    win.el.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); takeBack(); }
      else if (!e.metaKey && !e.ctrlKey && e.key.toLowerCase() === 'h') showHint();
      else if (e.key === 'Escape' && sel != null) { sel = null; paint(); }
    });
    win.on('resize', place);
    win.on('close', () => clearInterval(timer));
    start();
  },
});
})();