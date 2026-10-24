(() => {
const { h, icon, beep, notify } = papertop;

// Hangman: guess the word a letter at a time before the figure is finished (six misses). The category
// is always shown; a hint (one a word) shows one more letter but costs a miss. Common words only.
const CATEGORIES = [
  ['Animals', 'alligator badger beaver buffalo butterfly camel cheetah chicken dolphin donkey eagle elephant falcon ferret flamingo giraffe gorilla hamster hedgehog hippo jaguar jellyfish kangaroo koala leopard lizard lobster monkey octopus ostrich otter panther parrot peacock pelican penguin pigeon rabbit raccoon reindeer rhino salmon scorpion seahorse shark sheep spider squirrel swan tiger tortoise turkey turtle walrus weasel whale wolf zebra'],
  ['Food and drink', 'almond apricot avocado bagel banana biscuit broccoli burrito butter cabbage carrot cereal cheese cherry chocolate cinnamon coconut coffee cookie crepe croissant cucumber cupcake dumpling garlic ginger grapefruit hamburger honey lasagna lemonade lettuce mango meatball muffin mushroom noodle omelette onion pancake papaya peanut pepper pickle pineapple popcorn potato pretzel pudding pumpkin raisin sandwich sausage spaghetti spinach strawberry sushi taco tomato waffle walnut yogurt'],
  ['Around the house', 'bathtub blanket bookcase bucket candle carpet ceiling chimney closet cupboard curtain cushion doorbell drawer faucet freezer hallway hammock kettle ladder lampshade mattress microwave mirror oven pillow radiator refrigerator saucepan scissors shelf shower sofa spatula staircase stool teapot toaster towel vacuum wardrobe window'],
  ['Nature', 'avalanche blizzard boulder canyon cactus cliff comet desert drought forest galaxy geyser glacier harbor hurricane island jungle lagoon lightning meadow meteor monsoon mountain oasis orchid pebble prairie rainbow river seashell snowflake sunflower sunrise swamp thunder tornado tulip valley volcano waterfall wildfire'],
  ['Jobs', 'architect astronaut baker barber butcher carpenter cashier chef dentist detective doctor electrician engineer farmer firefighter florist gardener journalist judge lawyer librarian lifeguard mechanic musician nurse painter pharmacist photographer pilot plumber poet professor sailor scientist sculptor soldier surgeon tailor teacher translator veterinarian waiter writer'],
  ['Sports and games', 'archery badminton baseball basketball bowling boxing checkers chess cricket croquet curling cycling darts dominoes fencing football golf gymnastics hockey hopscotch javelin juggling karate marathon puzzle rowing rugby sailing skating skiing snooker soccer surfing swimming tennis volleyball wrestling'],
  ['Music', 'accordion banjo bassoon cello chorus clarinet concert cymbal drummer flute guitar harmonica harp keyboard lullaby melody metronome orchestra piano rhythm saxophone serenade symphony tambourine trombone trumpet tuba ukulele violin whistle xylophone'],
  ['Clothing', 'apron bandana beanie blazer blouse bracelet cardigan necklace glove hoodie jacket jeans kimono leggings mitten overalls pajamas poncho raincoat sandal scarf shorts skirt slipper sneaker sombrero sweater tuxedo umbrella uniform waistcoat'],
  ['Travel and transport', 'airplane airport ambulance backpack bicycle caravan compass ferry helicopter highway hotel journey luggage monorail motorcycle passport rocket sailboat scooter station submarine subway suitcase taxi tractor trailer train tram tunnel voyage wagon yacht'],
  ['Science', 'atom bacteria battery chemistry crystal electron energy fossil friction gravity habitat laboratory magnet microscope molecule neutron nucleus oxygen particle photon planet protein radiation skeleton telescope theory vaccine velocity vitamin'],
  ['Feelings', 'amazed anxious bashful bored calm cheerful confident curious delighted eager embarrassed excited frightened furious grateful grumpy guilty happy hopeful jealous joyful lonely nervous proud relaxed relieved sleepy surprised thankful'],
].map(([name, words]) => ({ name, words: words.split(' ') }));
const MISSES = 6;
const HINTS = 1; // hints a word
const SCORE_KEY = 'papertop:hangman-score';
const KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

// The drawing: the gallows, then one part per miss (head, body, arms, legs), in ink.
const svg = (tag, attrs) => { const el = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el; };
const PARTS = [
  ['circle', { cx: 86, cy: 39, r: 10 }],
  ['line', { x1: 86, y1: 49, x2: 86, y2: 86 }],
  ['line', { x1: 86, y1: 58, x2: 71, y2: 73 }],
  ['line', { x1: 86, y1: 58, x2: 101, y2: 73 }],
  ['line', { x1: 86, y1: 86, x2: 74, y2: 109 }],
  ['line', { x1: 86, y1: 86, x2: 98, y2: 109 }],
];
function drawing() {
  const root = svg('svg', { viewBox: '0 0 130 140', class: 'hm-svg', 'aria-hidden': 'true' });
  const defs = svg('defs', {}), pat = svg('pattern', { id: 'hm-hatch', width: 5, height: 5, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
  pat.append(svg('line', { x1: 0, y1: 0, x2: 0, y2: 5, class: 'hm-hatch' }));
  defs.append(pat);
  root.append(defs,
    svg('rect', { x: 8, y: 128, width: 84, height: 8, fill: 'url(#hm-hatch)', class: 'hm-ground' }),
    svg('path', { d: 'M8 128 H92 M30 128 V10 H86 V29 M30 30 L50 10', class: 'hm-frame' }));
  const parts = PARTS.map(([tag, a]) => { const el = svg(tag, { ...a, class: 'hm-part', pathLength: 1 }); root.append(el); return el; });
  // The face: eyes that turn to crosses when the figure is finished.
  const face = svg('g', { class: 'hm-face' });
  face.append(svg('path', { d: 'M81.5 35.5 l3 3 M84.5 35.5 l-3 3 M87.5 35.5 l3 3 M90.5 35.5 l-3 3', class: 'hm-dead' }),
    svg('circle', { cx: 83, cy: 37, r: 1.1, class: 'hm-eye' }), svg('circle', { cx: 89, cy: 37, r: 1.1, class: 'hm-eye' }),
    svg('path', { d: 'M82.5 43 q3.5 2.5 7 0', class: 'hm-mouth' }), svg('path', { d: 'M82.5 45 q3.5 -2.5 7 0', class: 'hm-frown' }));
  root.append(face);
  return { root, parts };
}

papertop.registerApp({
  launch(win, args) {
    let pick = 'any', cat = null, word = '', guessed = '', hints = 0, over = null;
    const misses = () => [...guessed].filter((l) => !word.includes(l)).length + hints;
    const solved = () => [...word].every((l) => guessed.includes(l));
    const sv = papertop.gameSaves(win, {
      app: 'hangman', args,
      capture: () => ({ pick, cat, word, guessed, hints }),
      restore: (s) => {
        pick = s.pick || 'any'; catSel.value = pick; cat = s.cat; word = s.word; guessed = s.guessed; hints = s.hints || 0;
        over = null; settle(false); render(true);
      },
      summary: () => `${cat} · ${word.length} letters · ${misses()} of ${MISSES} misses`,
      inProgress: () => !over && (guessed.length > 0 || hints > 0),
    });

    const streakStat = papertop.gameStat('Streak'), missStat = papertop.gameStat('Misses');
    const hintBtn = h('button', { class: 'btn icon', title: 'Hint: show a letter (costs a miss; one a word)', 'aria-label': 'Hint: show a letter, costs a miss, one a word', onclick: hint }, icon('lightbulb'));
    const newBtn = h('button', { class: 'btn bd-new hm-new', onclick: async () => (await sv.discard()) && newGame() }, icon('plus'), h('span', {}, 'New word'));
    const { root: art, parts } = drawing();
    const artBox = h('div', { class: 'hm-art' }, art);
    const catEl = h('div', { class: 'hm-cat' }), wordEl = h('div', { class: 'hm-word', 'aria-live': 'polite' }), msgEl = h('div', { class: 'hm-msg' });
    const keyEls = {};
    const kb = h('div', { class: 'hm-kb', 'aria-label': 'Letters' }, KEYS.map((line) => h('div', { class: 'hm-kb-row' }, [...line].map((k) => {
      const el = h('button', { type: 'button', class: 'hm-key', tabindex: -1, 'aria-label': k.toUpperCase(), onclick: () => guess(k) }, k.toUpperCase());
      keyEls[k] = el;
      return el;
    }))));
    const catSel = h('select', { class: 'input te-size', 'aria-label': 'Category', onchange: async () => {
      if (!(await sv.discard())) { catSel.value = pick; return; }
      pick = catSel.value; newGame();
    } }, h('option', { value: 'any' }, 'Any category'), CATEGORIES.map((c) => h('option', { value: c.name }, c.name)));
    const tally = h('span', { class: 'muted hm-tally' });
    win.body.classList.add('hm');
    win.body.append(
      h('div', { class: 'game-hud hm-hud' }, streakStat.el, missStat.el, h('span', { class: 'game-gap' }), hintBtn, sv.button, newBtn),
      h('div', { class: 'hm-stage' }, artBox, h('div', { class: 'hm-info' }, catEl, wordEl, msgEl)),
      kb,
      h('div', { class: 'app-status' }, catSel, tally));

    const scores = () => { try { return { won: 0, lost: 0, streak: 0, best: 0, ...JSON.parse(localStorage.getItem(SCORE_KEY) || '{}') }; } catch { return { won: 0, lost: 0, streak: 0, best: 0 }; } };
    const showTally = () => { const s = scores(); streakStat.set(s.streak); tally.textContent = `Won ${s.won} · Lost ${s.lost} · Best streak ${s.best}`; };
    function record(won) {
      const s = scores();
      if (won) { s.won++; s.streak++; } else { s.lost++; s.streak = 0; }
      const better = won && s.streak > s.best && s.streak >= 3;
      s.best = Math.max(s.best, s.streak);
      try { localStorage.setItem(SCORE_KEY, JSON.stringify(s)); } catch {}
      showTally();
      if (better) notify('Hangman', `A new best streak: ${s.streak} words in a row.`, 'trophy');
    }

    function newGame() {
      const pool = pick === 'any' ? CATEGORIES : CATEGORIES.filter((c) => c.name === pick);
      const c = pool[Math.floor(Math.random() * pool.length)];
      let w;
      do w = c.words[Math.floor(Math.random() * c.words.length)]; while (w === word && c.words.length > 1);
      cat = c.name; word = w; guessed = ''; hints = 0; over = null;
      render(true); sv.fresh(); win.el.focus();
    }
    // Is it over? (`live`: this just happened, so it counts and makes a sound.)
    function settle(live) {
      if (solved()) over = 'won'; else if (misses() >= MISSES) over = 'lost'; else over = null;
      if (!over || !live) return;
      record(over === 'won');
      if (over === 'won') { beep(660, 0.1, 'triangle', 0.04); setTimeout(() => beep(990, 0.2, 'triangle', 0.04), 110); }
      else beep(140, 0.35, 'sawtooth', 0.04);
    }
    function guess(l) {
      if (over || guessed.includes(l)) return;
      guessed += l;
      const hit = word.includes(l);
      beep(hit ? 620 : 220, 0.05, hit ? 'triangle' : 'square', 0.025);
      settle(true);
      render();
      sv.touch();
    }
    function hint() {
      if (over) return;
      if (hints >= HINTS) { msgEl.textContent = 'One hint a word'; return; }
      if (misses() >= MISSES - 1) { msgEl.textContent = 'No hints on your last chance'; return; }
      const left = [...new Set(word)].filter((l) => !guessed.includes(l));
      const l = left[Math.floor(Math.random() * left.length)];
      hints++; guessed += l;
      beep(520, 0.05, 'triangle', 0.025);
      settle(true);
      render();
      sv.touch();
    }
    // `fresh`: a new word (parts drawn instantly, not animated).
    function render(fresh = false) {
      const m = misses();
      parts.forEach((p, i) => {
        const on = i < m;
        if (fresh) p.classList.add('still'); else p.classList.remove('still');
        p.classList.toggle('on', on);
      });
      artBox.classList.toggle('lost', over === 'lost');
      artBox.classList.toggle('won', over === 'won');
      catEl.replaceChildren(h('small', {}, 'Category'), h('strong', {}, cat));
      wordEl.replaceChildren(...[...word].map((l) => {
        const shown = guessed.includes(l) || over;
        return h('span', { class: 'hm-slot' + (shown ? ' shown' : '') + (over === 'lost' && !guessed.includes(l) ? ' missed' : '') }, shown ? l.toUpperCase() : '');
      }));
      wordEl.setAttribute('aria-label', [...word].map((l) => (guessed.includes(l) ? l.toUpperCase() : 'blank')).join(' '));
      for (const [k, el] of Object.entries(keyEls)) {
        el.dataset.s = guessed.includes(k) ? (word.includes(k) ? 'hit' : 'miss') : '';
        el.disabled = !!over || guessed.includes(k);
      }
      missStat.set(`${m}/${MISSES}`);
      hintBtn.disabled = !!over || hints >= HINTS;
      msgEl.replaceChildren();
      if (over) {
        msgEl.append(papertop.gameMessage(over === 'won' ? (m ? `Solved with ${m} miss${m === 1 ? '' : 'es'}` : 'Solved without a miss') : `The word was ${word.toUpperCase()}`),
          h('button', { class: 'btn primary', onclick: () => newGame() }, 'Next word'));
      } else msgEl.append(h('span', { class: 'muted' }, `${word.length} letters · ${MISSES - m} miss${MISSES - m === 1 ? '' : 'es'} left`));
      showTally();
    }
    win.el.tabIndex = -1;
    win.el.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input, select, textarea, .sheet-overlay')) return;
      if (/^[a-z]$/i.test(e.key)) { e.preventDefault(); guess(e.key.toLowerCase()); }
      else if (e.key === 'Enter' && over) { e.preventDefault(); newGame(); }
    });
    win.on('focus', () => { if (!win.el.contains(document.activeElement)) win.el.focus(); });
    newGame();
  },
});
})();