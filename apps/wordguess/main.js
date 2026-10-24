(() => {
const { h, icon, beep, notify } = papertop;

// Guesswork: find the five-letter word in six guesses. Each guess is marked letter by letter: in the
// right place, in the word but elsewhere, or not in the word. One word a day (the same for everyone on
// that date) plus as many practice words as you like. Guesses are checked against papertop.words; answers
// come from the common words below.
const ANSWERS = (
  'about above actor acute adapt admit adopt adult after again agent agree ahead alarm album alert alike alive allow ' +
  'alone along alter amber among angel anger angle angry apple apply apron arena argue arise armor array arrow aside ' +
  'asset atlas audio avoid awake award aware awful bacon badge baker basic basin batch beach beard beast begin being ' +
  'belly bench berry birth black blade blame blank blast blaze blend bless blind blink block blond blood bloom blown ' +
  'board boast bonus boost booth bored bound brain brand brave bread break breed brick bride brief bring brisk broad ' +
  'broke brook broom brown brush buddy build built bunch burst buyer cabin cable camel canal candy canoe cargo carry ' +
  'catch cause cedar chain chair chalk charm chart chase cheap check cheek cheer chess chest chief child chill chips ' +
  'choir chord chose civic civil claim clamp clash class clean clear clerk click cliff climb clock close cloth cloud ' +
  'clown coach coast cocoa colon color comic coral couch cough could count court cover crack craft crane crash crate ' +
  'crawl crazy cream creek crest crisp cross crowd crown crumb crush crust curve cycle daily dairy daisy dance dated ' +
  'dealt death debut decay delay delta dense depth diary digit diner dirty ditch dizzy dodge doing donor doubt dough ' +
  'dozen draft drain drama drank drawn dream dress dried drift drill drink drive drove dusty dwarf eager eagle early ' +
  'earth easel eaten eight elbow elder elect email empty enemy enjoy enter entry equal error essay event every exact ' +
  'exist extra fable faint fairy faith false fancy feast fence ferry fetch fever fiber field fifth fifty fight final ' +
  'first flame flash fleet flesh float flock flood floor flour fluid flute focus foggy force forge forth forty forum ' +
  'found frame fresh front frost froze fruit fudge fully funny gauge ghost giant given glass gleam globe glory glove ' +
  'going goose grace grade grain grand grant grape graph grasp grass grave gravy great greed green greet grief grill ' +
  'grind groan group grove grown guard guess guest guide habit happy harsh haste hatch haunt heart heavy hedge hello ' +
  'hobby honey honor horse hotel house human humor hurry ideal image index inner input irony issue ivory jelly jewel ' +
  'joint jolly judge juice jumbo kayak knife knock known label labor large laser later laugh layer learn lease least ' +
  'leave legal lemon level light lilac limit linen liver llama lobby local lodge logic loose lorry loser lower loyal ' +
  'lucky lunar lunch lyric magic major maker mango manor maple march marry marsh match maybe mayor meant medal media ' +
  'melon mercy merit merry metal meter might minor minus mixed model moist money month moose moral motor motto mount ' +
  'mouse mouth movie muddy music naive nerve never newer night ninja noble noise north notch novel nurse nylon oasis ' +
  'ocean offer often olive onion opera orbit order organ other otter ought ounce outer owner oxide paint panda panel ' +
  'panic paper party pasta paste patch pause peace peach pearl pedal penny perch phase phone photo piano piece pilot ' +
  'pinch pitch pixel pizza place plain plane plant plate plaza plead pluck plumb plume point polar porch pouch pound ' +
  'power press price pride prime print prior prize probe proof proud prove pulse punch pupil puppy purse quack queen ' +
  'query quest quick quiet quilt quite quota quote radar radio rainy raise rally ranch range rapid ratio raven reach ' +
  'react ready realm rebel refer relax relay reply rider ridge rifle right rigid rival river roast robin robot rocky ' +
  'rodeo rough round route royal rugby ruler rural rusty sadly saint salad sandy sauce scale scarf scene scent scoop ' +
  'scope score scout scrap sense serve seven shade shake shall shape share shark sharp sheep sheet shelf shell shift ' +
  'shine shiny shirt shock shore short shout sight silly since skate skill skirt skull slate sleep slice slide slope ' +
  'smart smell smile smoke snack snake sneak solar solid solve sorry sound south space spare spark speak spear speed ' +
  'spell spend spice spicy spike spine spoke spoon sport spray squad stack staff stage stain stair stake stamp stand ' +
  'stare start state steam steel steep stick still sting stock stone stool storm story stove straw strip stuck study ' +
  'stuff style sugar suite sunny super surge swamp swear sweat sweep sweet swift swing sword syrup table taste teach ' +
  'teeth tempo thank theme there thick thief thing think third thorn those three threw throw thumb tiger tight timer ' +
  'tired title toast today token tooth topic torch total touch tough tower toxic trace track trade trail train trait ' +
  'treat trend trial tribe trick tried troop truck truly trunk trust truth tulip tutor twice twist ultra uncle under ' +
  'union unite unity until upper upset urban usage usual valid value valve vapor vault video vigor viola visit vital ' +
  'vivid vocal voice wagon waist waste watch water weary weave wedge weigh weird whale wheat wheel where which while ' +
  'whole whose widen width witch woman world worry worse worst worth would wound woven wrist write wrong wrote yacht ' +
  'yeast yield young youth zebra '
).trim().split(' ');
const ROWS = 6, LEN = 5;
const DAILY_KEY = 'papertop:wordguess-daily', SCORE_KEY = 'papertop:wordguess-score';
const EPOCH = Date.UTC(2026, 0, 1) / 864e5; // puzzle 1 is 1 January 2026
const dayNumber = (d = new Date()) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5 - EPOCH + 1;
// The daily order: the answers shuffled once with a fixed seed, so every copy of Papertop agrees.
const ORDER = (() => {
  let s = 0x9e3779b9;
  const rnd = () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const o = ANSWERS.map((_, i) => i);
  for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
  return o;
})();
const dailyAnswer = (n) => ANSWERS[ORDER[((n - 1) % ORDER.length + ORDER.length) % ORDER.length]];

// Marks for a guess: 2 right place, 1 elsewhere in the word, 0 not in it (repeated letters count only as often as the answer has them).
function mark(guess, answer) {
  const m = Array(LEN).fill(0), left = {};
  for (let i = 0; i < LEN; i++) { if (guess[i] === answer[i]) m[i] = 2; else left[answer[i]] = (left[answer[i]] || 0) + 1; }
  for (let i = 0; i < LEN; i++) if (!m[i] && left[guess[i]]) { m[i] = 1; left[guess[i]]--; }
  return m;
}
// Hard mode: what the earlier guesses revealed has to be used. Returns what's missing, or ''.
function hardProblem(guess, guesses, answer) {
  const nth = ['1st', '2nd', '3rd', '4th', '5th'];
  for (const g of guesses) {
    const m = mark(g, answer);
    for (let i = 0; i < LEN; i++) if (m[i] === 2 && guess[i] !== g[i]) return `The ${nth[i]} letter must be ${g[i].toUpperCase()}`;
    const need = {};
    for (let i = 0; i < LEN; i++) if (m[i]) need[g[i]] = (need[g[i]] || 0) + 1;
    for (const [l, n] of Object.entries(need)) if (guess.split(l).length - 1 < n) return `The guess must contain ${l.toUpperCase()}${n > 1 ? ` ${n} times` : ''}`;
  }
  return '';
}
const KEYS = ['qwertyuiop', 'asdfghjkl', '+zxcvbnm-'];

papertop.registerApp({
  launch(win, args) {
    let dict = null, loadError = '', mode = 'daily', day = dayNumber(), answer = '', guesses = [], cur = '', over = null, hard = false, busy = false, hold = false; // hold: the result card waits for the win to show
    // A word from a shared link, played as practice: { title, day?, beat? } (papertop.share).
    let linked = null;
    const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
    const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
    const stats = () => {
      const s = read(SCORE_KEY, {});
      return {
        daily: { played: 0, won: 0, streak: 0, best: 0, lastWin: 0, dist: [0, 0, 0, 0, 0, 0], ...s.daily },
        practice: { played: 0, won: 0, dist: [0, 0, 0, 0, 0, 0], ...s.practice },
      };
    };
    // A streak survives only while yesterday's (or today's) word was solved.
    const streakNow = (s) => (s.daily.lastWin >= dayNumber() - 1 ? s.daily.streak : 0);

    const sv = papertop.gameSaves(win, {
      app: 'wordguess', args,
      capture: () => ({ mode, day, answer, guesses: guesses.slice(), hard }),
      restore: (s) => {
        hard = !!s.hard; hardBox.checked = hard;
        if (s.mode === 'daily' && s.day === dayNumber()) { startDaily(); guesses = s.guesses.slice(0, ROWS); saveDaily(); settle(); }
        else { mode = 'practice'; modeSel.value = mode; answer = s.answer; guesses = s.guesses.slice(0, ROWS); cur = ''; over = null; settle(); }
        render(); sv.fresh();
      },
      summary: () => `${mode === 'daily' ? `Daily #${day}` : 'Practice'} · ${guesses.length} of ${ROWS} guesses`,
      inProgress: () => mode === 'practice' && !over && guesses.length > 0,
    });

    const streakStat = papertop.gameStat('Streak'), wonStat = papertop.gameStat('Won');
    const statsBtn = h('button', { class: 'btn icon', title: 'Statistics', 'aria-label': 'Statistics', onclick: () => showStats() }, icon('chart-bar'));
    const newBtn = h('button', { class: 'btn bd-new wg-new', onclick: () => practice() }, icon('plus'), h('span', {}, 'New word'));
    const titleEl = h('strong', { class: 'wg-title' }), toast = h('div', { class: 'wg-toast', role: 'status', 'aria-live': 'polite' });
    const board = h('div', { class: 'wg-board', role: 'grid', 'aria-label': 'Guesses' });
    const cover = h('div', { class: 'wg-cover', hidden: true });
    const tiles = Array.from({ length: ROWS }, (_, r) => {
      const row = h('div', { class: 'wg-row', role: 'row' });
      board.append(row);
      return Array.from({ length: LEN }, (_, c) => { const t = h('div', { class: 'wg-tile', role: 'gridcell', style: { '--k': c } }); row.append(t); return t; });
    });
    const rows = [...board.children];
    const keyEls = {};
    const kb = h('div', { class: 'wg-kb', 'aria-label': 'Keyboard' }, KEYS.map((line) => h('div', { class: 'wg-kb-row' }, [...line].map((k) => {
      const special = k === '+' ? 'Enter' : k === '-' ? 'Delete' : '';
      const el = h('button', { type: 'button', class: 'wg-key' + (special ? ' wide' : ''), 'data-k': k, 'aria-label': special || k.toUpperCase(), tabindex: -1,
        onclick: () => press(k === '+' ? 'Enter' : k === '-' ? 'Backspace' : k) }, special === 'Delete' ? icon('backspace') : special || k.toUpperCase());
      keyEls[k] = el;
      return el;
    }))));
    const modeSel = h('select', { class: 'input te-size', 'aria-label': 'Mode', onchange: () => (modeSel.value === 'daily' ? daily() : practice()) },
      h('option', { value: 'daily' }, 'Daily'), h('option', { value: 'practice' }, 'Practice'));
    const hardBox = h('input', { type: 'checkbox', onchange: () => {
      if (guesses.length && !over) { hardBox.checked = hard; say('Hard mode can be changed before the first guess'); return; }
      hard = hardBox.checked;
    } });
    const tally = h('span', { class: 'muted wg-tally' });
    const pill = papertop.challengePill();
    pill.hidden = true;
    win.body.classList.add('wg');
    win.body.append(
      h('div', { class: 'game-hud wg-hud' }, streakStat.el, wonStat.el, h('span', { class: 'game-gap' }), statsBtn, sv.button, newBtn),
      h('div', { class: 'wg-stage' }, h('div', { class: 'wg-head' }, titleEl), h('div', { class: 'wg-wrap' }, board, cover, toast)),
      kb,
      h('div', { class: 'app-status' }, modeSel, h('label', { class: 'wg-hard' }, hardBox, 'Hard'), pill, tally));

    let toastTimer = 0;
    function say(text, ms = 1600) {
      toast.textContent = text; toast.classList.add('on');
      clearTimeout(toastTimer);
      if (ms) toastTimer = setTimeout(() => toast.classList.remove('on'), ms);
    }
    const saveDaily = () => write(DAILY_KEY, { day, guesses, hard });
    function startDaily() {
      linked = null; pill.hidden = true;
      mode = 'daily'; modeSel.value = mode; day = dayNumber(); answer = dailyAnswer(day); cur = ''; over = null;
      const saved = read(DAILY_KEY, null);
      guesses = saved && saved.day === day ? saved.guesses.slice(0, ROWS) : [];
      if (saved && saved.day === day && saved.guesses.length) { hard = !!saved.hard; hardBox.checked = hard; }
    }
    async function daily() {
      if (!(await sv.discard())) { modeSel.value = mode; return; }
      startDaily(); settle(); render(); sv.fresh();
    }
    async function practice() {
      if (!(await sv.discard())) { modeSel.value = mode; return; }
      mode = 'practice'; modeSel.value = mode; linked = null; pill.hidden = true;
      let a;
      do a = ANSWERS[Math.floor(Math.random() * ANSWERS.length)]; while (a === answer && ANSWERS.length > 1);
      answer = a; guesses = []; cur = ''; over = null;
      render(); sv.fresh(); win.el.focus();
    }
    // Is the game over after the guesses so far?
    function settle() {
      over = guesses.includes(answer) ? 'won' : guesses.length >= ROWS ? 'lost' : null;
    }
    function record() {
      const s = stats(), n = guesses.length;
      if (mode === 'daily') {
        const d = s.daily;
        if (d.lastPlayed === day) return; // counted already (a reopened daily)
        d.played++; d.lastPlayed = day;
        if (over === 'won') { d.won++; d.dist[n - 1]++; d.streak = d.lastWin === day - 1 ? d.streak + 1 : 1; d.best = Math.max(d.best, d.streak); d.lastWin = day; }
        else d.streak = 0;
      } else {
        s.practice.played++;
        if (over === 'won') { s.practice.won++; s.practice.dist[n - 1]++; }
      }
      write(SCORE_KEY, s);
      if (over === 'won' && mode === 'daily') notify('Guesswork', `Daily #${day} solved in ${n}. Streak: ${s.daily.streak}.`, 'trophy');
    }
    // Keys: letters, Enter, Backspace.
    function press(k) {
      if (over || busy) return;
      if (k === 'Enter') return submit();
      if (k === 'Backspace') { if (cur) { cur = cur.slice(0, -1); render(); } return; }
      if (/^[a-z]$/i.test(k) && cur.length < LEN) {
        cur += k.toLowerCase();
        render();
        const t = tiles[guesses.length][cur.length - 1];
        t.classList.remove('pop'); void t.offsetWidth; t.classList.add('pop');
      }
    }
    function shake(text) {
      say(text);
      const row = rows[guesses.length];
      row.classList.remove('shake'); void row.offsetWidth; row.classList.add('shake');
      beep(180, 0.08, 'sawtooth', 0.02);
    }
    function submit() {
      if (!dict) return shake(loadError ? 'The word list didn’t load' : 'The word list is still loading');
      if (cur.length < LEN) return shake('Not enough letters');
      if (!dict.has(cur)) return shake('Not in the word list');
      if (hard) { const p = hardProblem(cur, guesses, answer); if (p) return shake(p); }
      guesses.push(cur); cur = '';
      settle();
      if (mode === 'daily') saveDaily();
      sv.touch();
      // Reveal the row, then the result.
      busy = true;
      render(guesses.length - 1);
      const wait = LEN * 260 + 260;
      setTimeout(() => {
        busy = false;
        render();
        if (!over) return;
        record();
        hold = true;
        if (over === 'won') {
          beep(660, 0.1, 'triangle', 0.04); setTimeout(() => beep(880, 0.2, 'triangle', 0.04), 110);
          rows[guesses.length - 1].classList.add('won');
          say(['Genius', 'Magnificent', 'Impressive', 'Splendid', 'Great', 'Phew'][guesses.length - 1], 1400);
        } else beep(160, 0.3, 'sawtooth', 0.04);
        setTimeout(() => { hold = false; render(); }, over === 'won' ? 1300 : 400);
        sv.touch();
      }, wait);
    }
    function keyStates() {
      const st = {};
      for (const g of guesses) mark(g, answer).forEach((m, i) => { st[g[i]] = Math.max(st[g[i]] ?? -1, m); });
      return st;
    }
    const until = () => {
      const now = new Date(), next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      const m = Math.max(1, Math.round((next - now) / 60000));
      return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
    };
    // A shared link's word ({ day } for a daily, { w } for a practice word, and beat: their guesses):
    // today's daily is just the daily; an earlier day's or a practice word is played as practice.
    function startLinked(ch) {
      const n = +ch.day, w = +ch.w, beat = +ch.beat || 0;
      if (n === dayNumber()) { startDaily(); settle(); }
      else if ((n >= 1 && n < dayNumber()) || (ANSWERS[w] && !ch.day)) {
        mode = 'practice'; modeSel.value = mode;
        answer = n ? dailyAnswer(n) : ANSWERS[w]; guesses = []; cur = ''; over = null;
        linked = { title: n ? `Daily #${n}` : 'A shared word', day: n || null };
      } else { startDaily(); settle(); }
      if (linked) linked.beat = beat;
      pill.hidden = !beat; pill.lastChild.textContent = beat ? (ch.by ? `${ch.by} solved it in ${beat}` : `Solved in ${beat} by the link`) : '';
      render(); sv.fresh();
    }
    function shareText() {
      const sym = ['□', '▨', '■'];
      const head = `${mode === 'daily' ? `Guesswork #${day}` : linked?.day ? `Guesswork #${linked.day}` : 'Guesswork practice'} ${over === 'won' ? guesses.length : 'X'}/${ROWS}${hard ? '*' : ''}`;
      return [head, ...guesses.map((g) => mark(g, answer).map((m) => sym[m]).join(''))].join('\n');
    }
    // The guesses as coloured squares, for the share card (no letters: it doesn't give the word away).
    function gridArt() {
      const fill = ['#E9E4DA', '#FFD23F', '#9BDB5A'];
      const sq = guesses.map((g, r) => mark(g, answer).map((m, c) => `<rect x="${c * 46 + 6}" y="${r * 46 + 6}" width="40" height="40" rx="7" fill="${fill[m]}" stroke="#1C1A17" stroke-width="2"/>`).join('')).join('');
      const empty = Array.from({ length: (ROWS - guesses.length) * LEN }, (_, i) => { const r = guesses.length + Math.floor(i / LEN), c = i % LEN; return `<rect x="${c * 46 + 6}" y="${r * 46 + 6}" width="40" height="40" rx="7" fill="none" stroke="#1C1A17" stroke-opacity=".25" stroke-width="2" stroke-dasharray="4 3"/>`; }).join('');
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 242 288" width="242" height="288"><rect width="242" height="288" fill="#E0F2D0"/>${sq}${empty}</svg>`;
    }
    function share() {
      const n = guesses.length, solved = over === 'won', label = solved ? `${n}/${ROWS}` : `X/${ROWS}`;
      const which = mode === 'daily' ? `#${day}` : linked?.day ? `#${linked.day}` : '';
      const ch = mode === 'daily' ? { day } : linked?.day ? { day: linked.day } : { w: ANSWERS.indexOf(answer) };
      papertop.share(win, {
        app: 'wordguess', title: solved ? `Guesswork ${which}: solved in ${n}`.replace('  ', ' ') : `Guesswork ${which}: not this time`.replace('  ', ' '),
        lines: [['Guesses', label], ...(mode === 'daily' ? [['Streak', streakNow(stats())]] : []), ...(hard ? [['Mode', 'Hard']] : [])],
        text: `${shareText()}\n`, art: gridArt(), challenge: { ...ch, beat: solved ? n : '' },
      });
    }
    // `reveal`: the row just guessed, which turns over tile by tile.
    function render(reveal = -1) {
      titleEl.textContent = mode === 'daily' ? `Daily #${day}` : linked ? `${linked.title}, from a link` : 'Practice';
      for (let r = 0; r < ROWS; r++) {
        const g = r < guesses.length ? guesses[r] : r === guesses.length ? cur : '';
        const m = r < guesses.length ? mark(g, answer) : null;
        tiles[r].forEach((t, c) => {
          const ch = g[c] || '';
          if (t.textContent !== ch.toUpperCase()) t.textContent = ch.toUpperCase();
          const state = m ? 's' + m[c] : ch ? 'tbd' : '';
          if (t.dataset.s !== state) {
            t.dataset.s = state;
            t.classList.toggle('reveal', r === reveal);
          }
          t.setAttribute('aria-label', ch ? `${ch.toUpperCase()}${m ? ', ' + ['not in the word', 'in the word, elsewhere', 'right place'][m[c]] : ''}` : 'empty');
        });
        rows[r].classList.toggle('now', r === guesses.length && !over);
      }
      if (reveal < 0) rows.forEach((row) => row.querySelectorAll('.reveal').forEach((t) => t.classList.remove('reveal')));
      // The keyboard shows what each letter is known to be (after the reveal).
      const st = keyStates(), pending = reveal >= 0 ? new Set(guesses[reveal]) : new Set();
      for (const [k, el] of Object.entries(keyEls)) {
        if (k === '+' || k === '-') continue;
        el.dataset.s = st[k] != null && !pending.has(k) ? 's' + st[k] : '';
      }
      kb.classList.toggle('idle', !!over || !dict);
      // Stats boxes and tally.
      const s = stats();
      streakStat.set(streakNow(s));
      const d = mode === 'daily' ? s.daily : s.practice;
      wonStat.set(d.played ? Math.round((d.won / d.played) * 100) + '%' : '–');
      tally.textContent = mode === 'daily' ? `Played ${s.daily.played} · Best streak ${s.daily.best}` : `Practice: ${s.practice.won} of ${s.practice.played} solved`;
      // The board's cover: loading, or the result.
      cover.replaceChildren(); cover.hidden = true;
      if (!dict) {
        cover.hidden = false;
        cover.append(h('div', { class: 'wg-msg' }, papertop.gameMessage(loadError || 'Loading the word list…'), loadError && h('button', { class: 'btn', onclick: loadWords }, 'Try again')));
      } else if (over && reveal < 0 && !busy && !hold && !board.dataset.seen) {
        cover.hidden = false;
        const text = over === 'won' ? `Solved in ${guesses.length} of ${ROWS}` : `The word was ${answer.toUpperCase()}`;
        cover.append(h('div', { class: 'wg-msg' }, papertop.gameMessage(text),
          mode === 'daily' ? h('small', { class: 'muted' }, `A new daily word in ${until()}`) : null,
          h('div', { class: 'wg-msg-row' },
            h('button', { class: 'btn', onclick: () => { board.dataset.seen = '1'; render(); } }, 'See the board'),
            h('button', { class: 'btn', onclick: share }, icon('copy'), ' Share'),
            h('button', { class: 'btn primary', onclick: () => practice() }, mode === 'daily' ? 'Practice' : 'New word'))));
      }
      if (!over) delete board.dataset.seen;
    }
    function showStats() {
      win.el.querySelector('.wg-sheet')?.remove();
      const s = stats(), d = s.daily, max = Math.max(1, ...d.dist);
      const done = () => overlay.remove();
      const bars = d.dist.map((n, i) => h('div', { class: 'wg-bar' + (mode === 'daily' && over === 'won' && guesses.length === i + 1 ? ' now' : '') },
        h('span', {}, i + 1), h('i', { style: { width: `${Math.max(8, (n / max) * 100)}%` } }, n)));
      const overlay = h('div', { class: 'sheet-overlay wg-sheet' }, h('div', { class: 'sheet' },
        h('p', {}, h('strong', {}, 'Daily statistics')),
        h('div', { class: 'wg-nums' }, [[d.played, 'Played'], [d.played ? Math.round((d.won / d.played) * 100) + '%' : '–', 'Won'], [streakNow(s), 'Streak'], [d.best, 'Best streak']]
          .map(([v, l]) => h('div', {}, h('strong', {}, v), h('small', {}, l)))),
        h('small', { class: 'wg-sub' }, 'Guesses to solve'),
        h('div', { class: 'wg-dist' }, bars),
        h('p', { class: 'muted wg-prac' }, `Practice: ${s.practice.won} of ${s.practice.played} solved`),
        h('div', { class: 'sheet-actions' },
          over && h('button', { class: 'btn', onclick: share }, icon('copy'), ' Share'),
          h('button', { class: 'btn primary', onclick: done }, 'Done'))));
      overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(); } });
      win.el.append(overlay);
      overlay.querySelector('.btn.primary').focus();
    }
    function loadWords() {
      loadError = ''; render();
      papertop.words.load().then((d) => { dict = d; render(); }, (err) => { loadError = err.message; render(); });
    }
    win.el.tabIndex = -1;
    win.el.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input, select, textarea, .sheet-overlay')) return;
      if (e.key === 'Enter' || e.key === 'Backspace' || /^[a-z]$/i.test(e.key)) { e.preventDefault(); press(e.key); }
    });
    win.on('focus', () => { if (!win.el.contains(document.activeElement)) win.el.focus(); });
    win.on('close', () => clearTimeout(toastTimer));

    if (args.challenge) startLinked(args.challenge); else { startDaily(); settle(); render(); sv.fresh(); }
    loadWords();
    win.el.focus();
  },
});
})();