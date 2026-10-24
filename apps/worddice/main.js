(() => {
const { h, icon, beep, notify } = papertop;

// Word Dice: shake a grid of letter dice and find as many words as you can before the time runs out.
// A word is a chain of touching dice (diagonals count), each die used once; Qu is one die and counts
// as two letters. Words are checked against the shared word list (papertop.words).
// Drag across the dice, tap them one after another (tap the last one again to enter), or type.
// Papertop's own dice: faces dealt in proportion to how often each letter appears in 3- to 8-letter words
// of the word list (one face each for J, K, Q, X and Z), vowels and consonants spread across the dice.
// Over 1,500 random boards, a 4 × 4 board holds about 150 words and a 5 × 5 one about 260.
const SIZES = {
  4: { label: '4 × 4', min: 3, secs: 180, enough: 30, dice: ['ABGOST', 'ABILPR', 'ADGRSU', 'ADHINR', 'ADLORY', 'AGNSUV', 'AMNQSU', 'AMOSTX',
    'CEEIJL', 'CEINSW', 'CEINSY', 'DEELOP', 'EFILRT', 'EHMOST', 'EIPRSZ', 'EKNORT'] },
  5: { label: '5 × 5', min: 4, secs: 180, enough: 60, dice: ['ABDILS', 'ACJSTU', 'ACMNOR', 'ADEHOR', 'ADFINS', 'ADINPS', 'AERTUW', 'AGHORT',
    'AGIPST', 'AGNPSU', 'AHORSW', 'AQRSTU', 'BCEINS', 'BEILNR', 'CEEMNO', 'CELOSV', 'DEIKST', 'DEOSTY', 'EEHILM', 'EEILTY', 'EFLNOR',
    'EGLRUY', 'EGORSX', 'EILPRS', 'EIMNSZ'] },
};
const SCORE_KEY = 'papertop:worddice-score';
const points = (word) => word.length >= 8 ? 11 : [0, 0, 0, 1, 1, 2, 3, 5][word.length];
const face = (letter) => letter === 'Q' ? 'QU' : letter;

// Each die's neighbours, diagonals included.
const neighbours = (n) => Array.from({ length: n * n }, (_, i) => {
  const r = Math.floor(i / n), c = i % n, out = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const y = r + dr, x = c + dc;
    if ((dr || dc) && y >= 0 && y < n && x >= 0 && x < n) out.push(y * n + x);
  }
  return out;
});
const touching = (n, a, b) => Math.abs(Math.floor(a / n) - Math.floor(b / n)) <= 1 && Math.abs(a % n - b % n) <= 1 && a !== b;

function shake(n) {
  const dice = [...SIZES[n].dice];
  for (let i = dice.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [dice[i], dice[j]] = [dice[j], dice[i]]; }
  return dice.map((d) => face(d[Math.floor(Math.random() * 6)]));
}
// Every word on the board, longest first.
function solve(faces, n, dict, min) {
  const adj = neighbours(n), used = new Uint8Array(n * n), out = new Set();
  const walk = (i, word) => {
    word += faces[i].toLowerCase();
    if (!dict.prefix(word)) return;
    if (word.length >= min && dict.has(word)) out.add(word);
    used[i] = 1;
    for (const j of adj[i]) if (!used[j]) walk(j, word);
    used[i] = 0;
  };
  for (let i = 0; i < n * n; i++) walk(i, '');
  return [...out].sort((a, b) => b.length - a.length || a.localeCompare(b));
}
// A chain of dice spelling `typed` (lowercase), or null. The last die may be only partly typed (Q for Qu).
function findPath(faces, n, typed) {
  if (!typed) return [];
  const adj = neighbours(n), used = new Uint8Array(n * n);
  const walk = (i, pos, path) => {
    const f = faces[i].toLowerCase(), rest = typed.slice(pos);
    let next;
    if (rest.startsWith(f)) next = pos + f.length;
    else if (rest.length < f.length && f.startsWith(rest)) next = typed.length;
    else return null;
    path.push(i);
    if (next === typed.length) return path;
    used[i] = 1;
    for (const j of adj[i]) if (!used[j]) { const p = walk(j, next, path); if (p) return p; }
    used[i] = 0;
    path.pop();
    return null;
  };
  for (let i = 0; i < n * n; i++) { const p = walk(i, 0, []); if (p) return p; used.fill(0); }
  return null;
}

papertop.registerApp({
  launch(win, args) {
    let dict = null, size = 4, faces = null, found = [], left = 0, over = false, paused = false, all = [];
    let path = [], typed = '', drag = null, timer, flashTimer, fresh = false, loadError = '';
    const cfg = () => SIZES[size];
    const score = () => found.reduce((s, w) => s + points(w), 0);
    const time = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    const sv = papertop.gameSaves(win, {
      app: 'worddice', args,
      capture: () => ({ size, faces, found, left, over }),
      restore: (s) => {
        size = s.size; faces = s.faces; found = s.found; left = s.left; over = s.over; paused = false;
        sizeSel.value = size; path = []; typed = '';
        all = dict ? solve(faces, size, dict, cfg().min) : [];
        build(); render(); showBest();
      },
      summary: () => `${cfg().label} · ${score()} points · ${time(left)} left`,
      inProgress: () => !!faces && !over && (found.length > 0 || left < cfg().secs),
    });

    const scoreStat = papertop.gameStat('Score'), wordsStat = papertop.gameStat('Words'), timeStat = papertop.gameStat('Time');
    const pauseBtn = h('button', { class: 'btn icon', title: 'Pause', 'aria-label': 'Pause', onclick: () => setPaused(!paused) }, icon('pause'));
    const shakeBtn = h('button', { class: 'btn', onclick: async () => (await sv.discard()) && newGame() }, 'Shake');
    const inner = h('div', { class: 'wd-inner' });
    const trail = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    trail.setAttribute('class', 'wd-trail'); trail.setAttribute('preserveAspectRatio', 'none'); trail.setAttribute('aria-hidden', 'true');
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    trail.append(line);
    const cover = h('div', { class: 'wd-cover' });
    const board = h('div', { class: 'wd-board' }, inner, cover);
    const wordEl = h('span', { class: 'wd-word' });
    const bar = h('div', { class: 'wd-bar' }, wordEl,
      h('button', { class: 'btn icon', title: 'Clear (Esc)', 'aria-label': 'Clear', onclick: () => clear() }, icon('x')),
      h('button', { class: 'btn icon wd-enter', title: 'Enter', 'aria-label': 'Enter the word', onclick: () => submit() }, icon('check')));
    const listHead = h('div', { class: 'wd-list-head' });
    const list = h('div', { class: 'wd-list' });
    const sizeSel = h('select', { class: 'input te-size', 'aria-label': 'Board size', onchange: async () => {
      if (!(await sv.discard())) { sizeSel.value = size; return; }
      size = +sizeSel.value; newGame();
    } }, Object.entries(SIZES).map(([k, v]) => h('option', { value: k }, v.label)));
    const bestEl = h('span', { class: 'muted wd-best' });
    win.body.classList.add('wd');
    win.body.append(
      h('div', { class: 'game-hud wd-hud' }, scoreStat.el, wordsStat.el, timeStat.el, h('span', { class: 'game-gap' }), pauseBtn, sv.button, shakeBtn),
      h('div', { class: 'wd-main' },
        h('div', { class: 'wd-left' }, h('div', { class: 'wd-stage' }, board), bar),
        h('div', { class: 'wd-side' }, listHead, list)),
      h('div', { class: 'app-status' }, sizeSel, bestEl));
    let dieEls = [];

    const scores = () => { try { return { best: {}, games: 0, ...JSON.parse(localStorage.getItem(SCORE_KEY) || '{}') }; } catch { return { best: {}, games: 0 }; } };
    const showBest = () => { const b = scores().best[size]; bestEl.textContent = b ? `Best: ${b} points` : 'No best score yet'; };

    function build() {
      inner.style.setProperty('--n', size);
      trail.setAttribute('viewBox', `0 0 ${size} ${size}`);
      dieEls = (faces || Array(size * size).fill('')).map((f, i) => h('div', { class: 'wd-die', 'data-i': i, 'data-long': f.length > 1 ? '' : null }, h('span', {}, f === 'QU' ? 'Qu' : f)));
      inner.replaceChildren(trail, ...dieEls);
    }
    function newGame() {
      if (!dict) return;
      let best = null;
      // Shake again when a board has too few words to be fun (keep the richest of a few tries).
      for (let t = 0; t < 12; t++) {
        const f = shake(size), w = solve(f, size, dict, cfg().min);
        if (!best || w.length > best.all.length) best = { f, all: w };
        if (w.length >= cfg().enough) break;
      }
      faces = best.f; all = best.all; found = []; left = cfg().secs; over = false; paused = false; path = []; typed = '';
      build(); render(); showBest();
      sv.fresh();
      win.el.focus();
    }
    function setPaused(p) {
      if (!faces || over || !dict) return;
      paused = p; drag = null;
      render();
      if (!paused) win.el.focus();
    }
    // The clock runs while the window is active and the game isn't paused.
    timer = setInterval(() => {
      if (!faces || !dict || over || paused || !win.el.classList.contains('active') || document.hidden) return;
      left = Math.max(0, left - 1);
      if (left <= 10 && left > 0) beep(660, 0.03, 'square', 0.015);
      if (left === 0) finish(); else { timeStat.set(time(left)); timeStat.el.classList.toggle('wd-urgent', left <= 10); }
      sv.touch();
    }, 1000);

    function finish() {
      over = true; path = []; typed = '';
      const s = scores(), pts = score(), record = pts > 0 && pts > (s.best[size] || 0);
      s.games++;
      if (record) s.best[size] = pts;
      try { localStorage.setItem(SCORE_KEY, JSON.stringify(s)); } catch {}
      beep(record ? 880 : 330, 0.3, 'triangle', 0.05);
      if (record) notify('Word Dice', `New best on ${cfg().label}: ${pts} points.`, 'trophy');
      render(); showBest();
      sv.touch();
    }

    function render() {
      const playing = !!faces && !!dict && !over && !paused;
      const wordFromPath = typed || path.map((i) => faces[i]).join('').toLowerCase();
      scoreStat.set(score()); wordsStat.set(found.length); timeStat.set(time(left));
      timeStat.el.classList.toggle('wd-urgent', playing && left <= 10);
      pauseBtn.replaceChildren(icon(paused ? 'play' : 'pause'));
      pauseBtn.title = paused ? 'Resume' : 'Pause'; pauseBtn.setAttribute('aria-label', pauseBtn.title);
      pauseBtn.disabled = !faces || over || !dict;
      shakeBtn.disabled = !dict;
      board.classList.toggle('hidden', paused || !faces);
      dieEls.forEach((el, i) => { el.classList.toggle('on', path.includes(i)); el.classList.toggle('last', path[path.length - 1] === i); });
      line.setAttribute('points', path.map((i) => `${i % size + 0.5},${Math.floor(i / size) + 0.5}`).join(' '));
      if (!flashTimer) {
        wordEl.className = 'wd-word' + (typed && !path.length ? ' off' : '') + (wordFromPath ? '' : ' empty');
        wordEl.textContent = wordFromPath ? wordFromPath.toUpperCase() : over ? 'Time’s up' : 'Drag across the dice, tap them, or type';
      }
      bar.classList.toggle('idle', !playing);
      // Board messages: loading, paused, time's up.
      cover.replaceChildren();
      cover.hidden = true;
      if (!dict) {
        cover.hidden = false;
        cover.append(loadError
          ? h('div', { class: 'wd-msg' }, papertop.gameMessage(loadError), h('button', { class: 'btn', onclick: loadWords }, 'Try again'))
          : h('div', { class: 'wd-msg' }, papertop.gameMessage('Loading the word list…')));
      } else if (paused) {
        cover.hidden = false;
        cover.append(h('div', { class: 'wd-msg' }, papertop.gameMessage('Paused'), h('button', { class: 'btn primary', onclick: () => setPaused(false) }, 'Resume')));
      } else if (over) {
        cover.hidden = false;
        cover.append(h('div', { class: 'wd-msg' }, papertop.gameMessage(`Time’s up · ${score()} points · ${found.length} of ${all.length} words`),
          h('button', { class: 'btn primary', onclick: newGame }, 'Shake again')));
      }
      // The words: found ones newest first while playing; every word on the board once time's up.
      if (over) {
        listHead.textContent = `All ${all.length} words · you found ${found.length}`;
        list.replaceChildren(...all.map((w) => chip(w, found.includes(w) ? '' : ' missed')));
      } else {
        listHead.textContent = found.length ? `Found · ${found.length}` : 'Found';
        list.replaceChildren(...[...found].reverse().map((w, k) => chip(w, k === 0 && fresh ? ' new' : '')));
      }
      fresh = false;
    }
    const chip = (w, cls) => h('span', { class: 'wd-chip' + cls }, w.toUpperCase(), h('small', {}, String(points(w))));

    function flash(text, kind) {
      clearTimeout(flashTimer);
      wordEl.className = `wd-word flash ${kind}`;
      wordEl.textContent = text;
      flashTimer = setTimeout(() => { flashTimer = null; render(); }, 900);
    }
    function clear() { path = []; typed = ''; render(); }
    function submit() {
      if (!faces || !dict || over || paused) return;
      const word = typed || path.map((i) => faces[i]).join('').toLowerCase();
      if (!word) return;
      const onBoard = !typed || path.length;
      path = []; typed = '';
      if (!onBoard) { beep(180, 0.08, 'sawtooth', 0.03); flash('Not on the board', 'bad'); }
      else if (word.length < cfg().min) { beep(180, 0.08, 'sawtooth', 0.03); flash(`At least ${cfg().min} letters`, 'bad'); }
      else if (found.includes(word)) { beep(300, 0.06, 'triangle', 0.03); flash(`${word.toUpperCase()} · already found`, 'dup'); }
      else if (!dict.has(word)) { beep(180, 0.08, 'sawtooth', 0.03); flash(`${word.toUpperCase()} · not a word`, 'bad'); }
      else {
        found.push(word); fresh = true;
        beep(520 + word.length * 60, 0.08, 'triangle', 0.04);
        render();
        flash(`${word.toUpperCase()} +${points(word)}`, 'good');
        sv.touch();
        return;
      }
      render();
    }

    // Pointer: press a die to start, drag through touching dice (back over the previous one to undo),
    // release to enter. A press without a drag taps: it adds a touching die, cuts the word back to a die
    // already in it, enters the word on its last die, or starts over from anywhere else.
    const dieAt = (x, y, reach) => {
      for (const el of dieEls) {
        const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        if (Math.abs(x - cx) <= r.width * reach && Math.abs(y - cy) <= r.height * reach && Math.hypot(x - cx, y - cy) <= r.width * reach * 1.15) return +el.dataset.i;
      }
      return -1;
    };
    inner.addEventListener('pointerdown', (e) => {
      if (!faces || !dict || over || paused || e.button > 0) return;
      const d = dieAt(e.clientX, e.clientY, 0.62);
      if (d < 0) return;
      e.preventDefault();
      inner.setPointerCapture(e.pointerId);
      typed = '';
      const at = path.indexOf(d);
      drag = { id: e.pointerId, moved: false, enterOnTap: at >= 0 && at === path.length - 1 };
      if (at >= 0) path = path.slice(0, at + 1);
      else if (path.length && touching(size, path[path.length - 1], d)) path.push(d);
      else path = [d];
      beep(440 + path.length * 30, 0.02, 'triangle', 0.015);
      render();
      win.el.focus();
    });
    inner.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = dieAt(e.clientX, e.clientY, 0.36);
      if (d < 0 || d === path[path.length - 1]) return;
      if (d === path[path.length - 2]) path.pop();
      else if (!path.includes(d) && touching(size, path[path.length - 1], d)) path.push(d);
      else return;
      drag.moved = true;
      beep(440 + path.length * 30, 0.02, 'triangle', 0.015);
      render();
    });
    const up = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const { moved, enterOnTap } = drag;
      drag = null;
      if (moved || enterOnTap) submit();
    };
    inner.addEventListener('pointerup', up);
    inner.addEventListener('pointercancel', (e) => { if (drag && e.pointerId === drag.id) drag = null; });

    win.el.tabIndex = -1;
    win.el.addEventListener('keydown', (e) => {
      if (e.target.closest('select, input, .sheet-overlay') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!faces || !dict || over) return;
      if (paused) { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setPaused(false); } return; }
      if (/^[a-z]$/i.test(e.key)) {
        e.preventDefault();
        typed += e.key.toLowerCase();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        typed = typed ? typed.slice(0, -1) : '';
        if (!typed) path = path.slice(0, -1);
      } else if (e.key === 'Enter') { e.preventDefault(); return submit(); }
      else if (e.key === 'Escape') { e.preventDefault(); return clear(); }
      else return;
      if (typed) path = findPath(faces, size, typed) || [];
      render();
    });
    win.on('focus', () => win.el.focus());
    win.on('close', () => { clearInterval(timer); clearTimeout(flashTimer); });

    function loadWords() {
      loadError = ''; render();
      papertop.words.load().then((d) => {
        dict = d;
        if (faces) { all = solve(faces, size, dict, cfg().min); render(); } // a save was opened while the list loaded
        else newGame();
      }, (err) => { loadError = err.message; render(); });
    }
    build(); render(); showBest();
    loadWords();
    win.el.focus();
  },
});
})();