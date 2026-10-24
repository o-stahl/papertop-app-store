(() => {
const { h, icon, beep } = papertop;

/* ---------- Knockout: an 8-bit style boxing career ----------
   You see the ring from behind your boxer. The opponent winds up before every punch (the tell): a
   glove pulled back, a white flash on the glove for a real punch, and an eye glint for the big ones
   (uppercut, haymaker), which can't be blocked. Dodge (←/→) any punch; block (↓) the others. Hit him
   while he winds up, or right after a punch you dodged, and you earn a star (up to 3): Space spends
   them all on a star uppercut, which can't be blocked. Each opponent guards differently (head, body,
   everything) and has openings to learn. Your hearts are your stamina: a blocked punch costs one, a
   hit costs three, a clean dodge gives one back; at none you're winded and can only defend for a
   moment. Knocked down, mash the punch keys to get up before ten. Three knockdowns in a round is a
   technical knockout; after three rounds the judges decide on points.
   The fight is a plain state object: createFight(), act() for inputs and step() for time. Drawing
   reads it. The career (the next opponent and your record) is saved by hand, with the Saves menu. */
const W = 256, H = 240;          // the low-resolution screen, scaled up without smoothing
const ROUND_TIME = 60;           // seconds per round
const ROUNDS = 3;
const MAX_HEARTS = 10;
const DODGE = 0.42;              // a dodge lasts this long; punches that land in it miss
const PUNCH = 0.2;

// Opponents in career order. speed scales tells and pauses; power scales their damage; guard is what
// they cover while waiting ('none', 'high', 'low', 'all', or 'switch' between high and low);
// guardAfter is how many of your punches in a row before they cover up and counter.
const OPPONENTS = [
  { name: 'Pip Tambor', from: 'Hay Market', hp: 70, speed: 0.8, power: 0.8, guard: 'none', guardAfter: 5, counter: 0.1, idle: [0.9, 1.7],
    attacks: ['jab', 'jab', 'hook'], skin: '#F2C79B', hair: '#7A4B2A', trunks: '#5FB3E8', glove: '#E8453C',
    taunt: 'I trained on a hay bale. It never hit back!', tip: 'Watch the glove pull back, then dodge.' },
  { name: 'Rocco Brava', from: 'Port Salina', hp: 90, speed: 0.9, power: 0.95, guard: 'high', guardAfter: 4, counter: 0.3, idle: [0.8, 1.4],
    attacks: ['jab', 'hook', 'jab', 'uppercut'], skin: '#D9A06E', hair: '#1C1A17', trunks: '#E8453C', glove: '#F2D24B',
    taunt: 'Nobody touches this face.', tip: 'He covers his face: go to the body.' },
  { name: 'Mina Quick', from: 'Ferro City', hp: 85, speed: 1.35, power: 0.9, guard: 'low', guardAfter: 3, counter: 0.4, idle: [0.4, 0.9],
    attacks: ['flurry', 'jab', 'hook', 'flurry'], skin: '#F5D2B8', hair: '#C2413B', trunks: '#9B6BE8', glove: '#4BB86B',
    taunt: 'Blink and you miss me. Blink twice and you’re down.', tip: 'Short tells and three-jab flurries. Her body is covered.' },
  { name: 'Big Otso', from: 'the North Woods', hp: 140, speed: 0.75, power: 1.15, guard: 'low', guardAfter: 6, counter: 0.2, idle: [1.0, 1.8],
    attacks: ['haymaker', 'jab', 'haymaker', 'hook'], skin: '#C98A5B', hair: '#3B2A1E', trunks: '#3C7A4E', glove: '#8C4B2E',
    taunt: 'Otso hungry. Otso hit.', tip: 'The haymaker can’t be blocked. Dodge it and punish.' },
  { name: 'Duke Marlow', from: 'Stonebridge', hp: 135, speed: 1.2, power: 1.1, guard: 'all', guardAfter: 3, counter: 0.6, idle: [0.55, 1.1],
    attacks: ['feint', 'hook', 'jab', 'feint', 'uppercut', 'hook'], skin: '#EDC3A0', hair: '#B8B2A7', trunks: '#1C1A17', glove: '#E8E4DA',
    taunt: 'A gentleman never shows his hand.', tip: 'He covers everything. A wind-up with no flash is a feint. After a hook, his body is open.' },
  { name: 'The Iron Countess', from: 'Castle Vey', hp: 170, speed: 1.45, power: 1.3, guard: 'switch', guardAfter: 3, counter: 0.6, idle: [0.35, 0.85],
    attacks: ['jab', 'flurry', 'hook', 'feint', 'uppercut', 'haymaker'], skin: '#E9C2A6', hair: '#6B2C5F', trunks: '#B8860B', glove: '#5B3FA8',
    taunt: 'Kneel, and I may let you keep your teeth.', tip: 'She switches her guard between head and body. The champion.' },
];
// Punches. tell: the wind-up (s, before speed); block: whether blocking stops it; recover: how long
// they stay open after it. A feint winds up and then doesn't throw.
const ATTACKS = {
  jab: { tell: 0.55, dmg: 7, block: true, recover: 0.45 },
  jab2: { tell: 0.3, dmg: 6, block: true, recover: 0.2 },
  hook: { tell: 0.75, dmg: 11, block: true, recover: 0.8 },
  uppercut: { tell: 0.95, dmg: 16, block: false, recover: 1.0, big: true },
  haymaker: { tell: 1.3, dmg: 24, block: false, recover: 1.4, big: true },
  counter: { tell: 0.28, dmg: 8, block: true, recover: 0.5 },
  feint: { tell: 0.55, dmg: 0, block: true, recover: 0, feint: true },
};
// Harder each time the title is defended: faster and tougher.
const profile = (i, tier) => {
  const p = OPPONENTS[i];
  return { ...p, speed: p.speed * (1 + 0.12 * tier), hp: Math.round(p.hp * 1.3 * (1 + 0.15 * tier)), power: p.power * (1 + 0.08 * tier) };
};

/* ---------- the fight ---------- */
function createFight(opIndex, tier = 0, rng = Math.random) {
  const prof = profile(opIndex, tier);
  const f = {
    op: opIndex, tier, rng, prof, time: 0, round: 1, clock: ROUND_TIME, phase: 'fight', over: null, events: [],
    you: { hp: 100, max: 100, hearts: MAX_HEARTS, stars: 0, st: 'idle', t: 0, side: 0, block: false, punch: null, lastDodge: -9,
      downs: 0, roundDowns: 0, count: 0, countT: 0, getUp: 0, need: 0, pts: 0 },
    foe: { hp: prof.hp, max: prof.hp, st: 'idle', t: 0, due: 0, atk: null, seq: 0, queue: [], hits: 0, lastHit: -9, gs: 'high', dodged: false, open: false,
      downs: 0, roundDowns: 0, count: 0, countT: 0, getUpAt: 0, pts: 0, flash: 0 },
  };
  toIdle(f);
  return f;
}
const say = (f, k, extra) => f.events.push({ k, ...extra });
// Waiting, with the next punch due after `wait` (or their usual pause). Being hit doesn't put that
// back: a flurry can't keep them from throwing.
function toIdle(f, wait) {
  const F = f.foe, P = f.prof;
  F.st = 'idle'; F.atk = null; F.open = false;
  F.due = f.time + (wait ?? (P.idle[0] + f.rng() * (P.idle[1] - P.idle[0])) / P.speed);
  if (P.guard === 'switch') F.gs = F.gs === 'high' ? 'low' : 'high';
}
function startAttack(f, name) {
  const F = f.foe, P = f.prof;
  if (!name) {
    name = P.attacks[F.seq++ % P.attacks.length];
    if (f.rng() < 0.2) name = P.attacks[Math.floor(f.rng() * P.attacks.length)];
  }
  if (name === 'flurry') { F.queue = ['jab2', 'jab2']; name = 'jab'; } // a readable jab, then two quick ones: block through them
  const a = ATTACKS[name];
  F.atk = { ...a, name, side: f.rng() < 0.5 ? -1 : 1 };
  F.st = 'tell'; F.t = a.tell / P.speed; F.dodged = false;
  if (a.big) say(f, 'tell-big');
}
// The punch arrives: dodged, blocked, or it lands.
function strike(f) {
  const F = f.foe, Y = f.you, a = F.atk;
  F.st = 'strike'; F.t = 0.14;
  if (Y.st === 'down') return;
  if (Y.st === 'dodge' && Y.t > 0.04) {
    F.dodged = true; Y.lastDodge = f.time; Y.hearts = Math.min(MAX_HEARTS, Y.hearts + 1);
    F.t += 0.1;
    return say(f, 'dodge');
  }
  if (Y.block && a.block && (Y.st === 'idle' || Y.st === 'winded')) return say(f, 'blocked-you');
  const blocking = Y.block, dmg = Math.round(a.dmg * f.prof.power);
  Y.hp -= dmg; F.pts += dmg;
  Y.hearts = Math.max(0, Y.hearts - 3);
  Y.st = 'hurt'; Y.t = 0.35; Y.block = false;
  say(f, 'hurt', { through: blocking && !a.block });
  if (Y.hp <= 0) youDown(f);
}
function foeDown(f) {
  const F = f.foe, Y = f.you;
  F.hp = 0; F.st = 'down'; F.atk = null; F.queue = []; F.downs++; F.roundDowns++; F.count = 0; F.countT = 0;
  Y.pts += 10;
  if (F.roundDowns >= 3) { f.over = { win: true, how: 'TKO' }; return say(f, 'ko'); }
  // Later knockdowns keep them down longer; ten means a knockout.
  F.getUpAt = Math.min(10, 3 + F.downs * 2 + Math.floor(f.rng() * 3) - Math.min(2, f.tier));
  say(f, 'down');
}
function youDown(f) {
  const F = f.foe, Y = f.you;
  Y.hp = 0; Y.st = 'down'; Y.downs++; Y.roundDowns++; Y.count = 0; Y.countT = 0; Y.getUp = 0; Y.need = 8 + 6 * Y.downs; Y.block = false;
  F.pts += 10; F.st = 'idle'; F.atk = null; F.queue = []; F.due = Infinity;
  if (Y.roundDowns >= 3) { f.over = { win: false, how: 'TKO' }; return say(f, 'ko-you'); }
  say(f, 'down-you');
}
// One of your punches (or the star uppercut) meets whatever the opponent is doing.
function land(f, high, star) {
  const F = f.foe, Y = f.you, P = f.prof;
  if (F.st === 'down' || f.over) return;
  let mult = 1, earn = false;
  if (!star) {
    if (F.st === 'tell' && F.atk.feint) { // bait: covered, and he counters
      Y.hearts = Math.max(0, Y.hearts - 1); say(f, 'blocked');
      return startAttack(f, 'counter');
    }
    if (F.st === 'guard') { Y.hearts = Math.max(0, Y.hearts - 1); return say(f, 'blocked'); }
    if (F.st === 'idle') {
      const g = P.guard === 'switch' ? F.gs : P.guard;
      if (g === 'all' || (g === 'high' && high) || (g === 'low' && !high)) {
        Y.hearts = Math.max(0, Y.hearts - 1); say(f, 'blocked');
        if (f.rng() < P.counter) startAttack(f, 'counter');
        return;
      }
    }
    if (F.st === 'tell' && !F.atk.big) { mult = 1.4; earn = true; } // a big wind-up can't be interrupted
    else if (F.st === 'recover') {
      mult = 1.25;
      if (F.open && !high) mult = 1.6; // after a hook, a body shot hurts
      if (F.dodged && f.time - Y.lastDodge < 1.4) { earn = true; F.dodged = false; }
    } else if (F.st === 'dizzy') mult = 1.5;
  }
  const was = F.st, dmg = star ? 6 + 9 * star : Math.round((high ? 4 : 3) * mult);
  F.hp -= dmg; Y.pts += dmg; F.flash = 0.15;
  F.hits = f.time - F.lastHit < 0.9 ? F.hits + 1 : 1; F.lastHit = f.time;
  if (earn && Y.stars < 3) { Y.stars++; say(f, 'star'); }
  say(f, star ? 'uppercut' : 'hit', { high });
  if (F.hp <= 0) return foeDown(f);
  if (star) { F.atk = null; F.queue = []; F.st = 'dizzy'; F.t = 1.1; return; }
  if (was === 'tell' && F.atk.big) return; // it still comes
  // Too many in a row: they cover up at once (then counter), so a flurry can't keep them stunned.
  if (F.hits >= P.guardAfter) { F.atk = null; F.queue = []; F.st = 'guard'; F.t = 0.9 / P.speed; F.hits = 0; return say(f, 'guard'); }
  // With a punch due, they shrug it off and throw; a hit doesn't make a stagger last longer.
  if (was === 'idle' && f.time >= F.due) return startAttack(f);
  if (was === 'hurt') return;
  F.atk = null; F.queue = [];
  F.st = 'hurt'; F.t = earn ? 0.4 : 0.22;
  if (earn) F.due = Math.min(F.due, f.time + 0.6); // interrupted, they come straight back
}
// Inputs: 'L', 'R' (body), 'LH', 'RH' (head), 'star', 'dodgeL', 'dodgeR', 'blockOn', 'blockOff'.
function act(f, a) {
  const Y = f.you;
  if (f.phase !== 'fight' || f.over) return;
  if (Y.st === 'down') {
    if (a === 'L' || a === 'R' || a === 'LH' || a === 'RH' || a === 'star') { Y.getUp++; say(f, 'mash'); }
    return;
  }
  if (a === 'blockOn') { Y.block = true; return; }
  if (a === 'blockOff') { Y.block = false; return; }
  if (Y.st !== 'idle' && Y.st !== 'winded') return;
  if (a === 'dodgeL' || a === 'dodgeR') { Y.st = 'dodge'; Y.t = DODGE; Y.side = a === 'dodgeL' ? -1 : 1; Y.block = false; return; }
  if (Y.st === 'winded' || Y.block) return;
  if (a === 'star') {
    if (!Y.stars) return;
    const n = Y.stars; Y.stars = 0; Y.st = 'star'; Y.t = 0.45; Y.punch = { hand: 'R', high: true };
    return land(f, true, n);
  }
  const high = a === 'LH' || a === 'RH';
  Y.st = 'punch'; Y.t = PUNCH; Y.punch = { hand: a[0], high };
  land(f, high, 0);
}
function step(f, dt) {
  if (f.phase !== 'fight' || f.over) return;
  f.time += dt;
  const Y = f.you, F = f.foe, P = f.prof;
  F.flash = Math.max(0, F.flash - dt);
  // you
  if (Y.st === 'down') {
    Y.countT += dt;
    if (Y.getUp >= Y.need) {
      Y.st = 'idle'; Y.hp = Math.round(Math.max(0.2, 0.6 - 0.12 * Y.downs) * Y.max); Y.hearts = MAX_HEARTS;
      toIdle(f, 1.2); say(f, 'up-you');
    } else if (Y.countT >= 1.1) {
      Y.countT = 0; Y.count++; say(f, 'count', { n: Y.count });
      if (Y.count >= 10) { f.over = { win: false, how: 'KO' }; say(f, 'ko-you'); }
    }
    return;
  }
  if (Y.st !== 'idle') {
    Y.t -= dt;
    if (Y.t <= 0) {
      if (Y.st === 'winded') Y.hearts = 4;
      Y.st = 'idle'; Y.punch = null;
    }
  }
  if (Y.st === 'idle' && Y.hearts <= 0) { Y.st = 'winded'; Y.t = 2.4; say(f, 'winded'); }
  // the opponent
  if (F.st === 'down') {
    F.countT += dt;
    if (F.countT >= 1) {
      F.countT = 0; F.count++; say(f, 'count', { n: F.count });
      if (F.count >= 10) { f.over = { win: true, how: 'KO' }; say(f, 'ko'); }
      else if (F.count >= F.getUpAt) {
        F.hp = Math.round(Math.max(0.15, 0.55 - 0.12 * F.downs) * F.max);
        toIdle(f, 1.0); say(f, 'up');
      }
    }
    return;
  }
  if (F.st === 'idle') { if (f.time >= F.due) startAttack(f); }
  else if ((F.t -= dt) <= 0) {
    if (F.st === 'tell') { if (F.atk.feint) toIdle(f, 0.3 / P.speed); else strike(f); }
    else if (F.st === 'strike') { F.st = 'recover'; F.t = F.atk.recover / P.speed + (F.dodged ? 0.25 : 0); F.open = F.atk.name === 'hook'; }
    else if (F.st === 'recover') { if (F.queue.length) startAttack(f, F.queue.shift()); else toIdle(f); }
    else if (F.st === 'hurt') { F.st = 'idle'; F.due = Math.max(F.due, f.time + 0.15); }
    else if (F.st === 'guard') startAttack(f, 'counter');
    else if (F.st === 'dizzy') toIdle(f, 0.3);
  }
  // the round clock
  f.clock -= dt;
  if (f.clock <= 0) {
    f.clock = 0;
    if (f.round >= ROUNDS) {
      f.over = { win: Y.pts > F.pts, how: 'decision', you: Math.round(Y.pts), them: Math.round(F.pts) };
      say(f, 'bell');
    } else { f.phase = 'break'; say(f, 'bell'); }
  }
}
// Between rounds: some health back, fresh hearts.
function nextRound(f) {
  const Y = f.you, F = f.foe;
  f.round++; f.clock = ROUND_TIME; f.phase = 'fight';
  Y.hp = Math.round(Y.hp + (Y.max - Y.hp) * 0.3); Y.hearts = MAX_HEARTS; Y.st = 'idle'; Y.block = false; Y.roundDowns = 0;
  F.hp = Math.round(F.hp + (F.max - F.hp) * 0.2); F.roundDowns = 0; F.hits = 0; F.queue = [];
  toIdle(f, 1.2);
}

/* ---------- drawing ---------- */
const INK = '#14110E';
function crowd(rng) {
  const out = [], hues = ['#F4B8D8', '#BFE0FF', '#F7E08A', '#D7F5A8', '#FFB997', '#D9CCFF', '#E4E0D6'];
  for (let i = 0; i < 150; i++) out.push({ x: rng() * W, y: 26 + rng() * 44, c: hues[i % hues.length], p: rng() * 6 });
  return out;
}
function rect(ctx, x, y, w, hh, fill) { ctx.fillStyle = fill; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(hh)); }
function disc(ctx, x, y, r, fill, stroke) {
  ctx.beginPath(); ctx.arc(Math.round(x), Math.round(y), r, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
}
function glove(ctx, x, y, s, color, flash) {
  disc(ctx, x, y, 8 * s, flash ? '#FFFFFF' : color, INK);
  rect(ctx, x - 5 * s, y + 5 * s, 10 * s, 4 * s, '#F2F2F2'); // cuff
}
function drawArena(ctx, dots, time) {
  rect(ctx, 0, 0, W, H, '#1B1830');
  for (const d of dots) rect(ctx, d.x, d.y + Math.round(Math.sin(time * 3 + d.p)), 2, 2, d.c);
  // lights
  for (let i = 0; i < 5; i++) rect(ctx, 20 + i * 52, 22, 10, 3, '#FFF3B0');
  // ring floor, a trapezoid in perspective
  ctx.fillStyle = '#6E9FD6';
  ctx.beginPath(); ctx.moveTo(34, 104); ctx.lineTo(222, 104); ctx.lineTo(W, 200); ctx.lineTo(0, 200); ctx.closePath(); ctx.fill();
  rect(ctx, 0, 200, W, 40, '#557FB0');
  ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) { const y = 104 + i * 24; ctx.beginPath(); ctx.moveTo(34 - i * 11, y); ctx.lineTo(222 + i * 11, y); ctx.stroke(); }
  // posts and back ropes
  rect(ctx, 30, 70, 5, 36, '#D8D8D8'); rect(ctx, 221, 70, 5, 36, '#D8D8D8');
  ['#E8453C', '#F2F2F2', '#3C6BE8'].forEach((c, i) => rect(ctx, 32, 74 + i * 9, 192, 2, c));
}
function drawReferee(ctx, count) {
  const x = 30, y = 120;
  rect(ctx, x - 7, y, 14, 22, '#F2F2F2'); rect(ctx, x - 2, y, 4, 22, INK); // striped shirt
  rect(ctx, x - 6, y + 22, 5, 16, INK); rect(ctx, x + 1, y + 22, 5, 16, INK);
  disc(ctx, x, y - 6, 6, '#E0B48A', INK);
  rect(ctx, x + 7, y - 14 + (count % 2) * 6, 3, 14, '#E0B48A'); // counting arm
}
// The opponent, posed for what they're doing.
function drawFoe(ctx, f, time) {
  const F = f.foe, P = f.prof, a = F.atk;
  let x = 128 + Math.sin(time * 2 * P.speed) * 3, y = 0, tilt = 0;
  let gl = { x: x - 20, y: 102, s: 1 }, gr = { x: x + 20, y: 102, s: 1 }, flash = false, glint = false, face = 'eyes';
  const guard = F.st === 'idle' ? (P.guard === 'switch' ? F.gs : P.guard) : F.st === 'guard' ? 'all' : null;
  if (F.st === 'down') return drawFoeDown(ctx, f);
  if (guard === 'high') { gl = { x: x - 8, y: 82, s: 1 }; gr = { x: x + 8, y: 84, s: 1 }; }
  else if (guard === 'low') { gl = { x: x - 11, y: 128, s: 1 }; gr = { x: x + 11, y: 128, s: 1 }; }
  else if (guard === 'all') { gl = { x: x - 7, y: 82, s: 1 }; gr = { x: x + 9, y: 126, s: 1 }; }
  if (F.st === 'tell') {
    const side = a.side, g = side < 0 ? gl : gr;
    const blink = Math.floor(time / 0.08) % 2 === 0;
    if (a.big) { y = 5; g.x = x + side * 28; g.y = 150; g.s = 1.15; flash = !a.feint && blink; glint = true; }
    else if (a.name === 'hook' || a.feint) { g.x = x + side * 36; g.y = 74; g.s = 1.1; flash = !a.feint && blink; }
    else { g.x = x + side * 14; g.y = 92; flash = blink; }
    if (side < 0) gl = g; else gr = g;
    tilt = side * 2;
  } else if (F.st === 'strike') {
    const side = a.side, g = { x: 128 + side * 10, y: a.big ? 120 : 140, s: 2.2 };
    if (side < 0) gl = g; else gr = g;
    y = -3;
  } else if (F.st === 'recover') { gl = { x: x - 24, y: 136, s: 1 }; gr = { x: x + 24, y: 136, s: 1 }; y = 2; face = F.open ? 'x' : 'eyes'; }
  else if (F.st === 'hurt' || F.st === 'dizzy') {
    x += Math.sin(time * 40) * 2; y = -4; tilt = F.st === 'dizzy' ? Math.sin(time * 6) * 4 : 3;
    gl = { x: x - 30, y: 110, s: 1 }; gr = { x: x + 30, y: 110, s: 1 }; face = 'x';
  }
  const hx = x + tilt, hy = 70 + y;
  // legs and trunks
  rect(ctx, x - 14, 140 + y, 11, 38, P.skin); rect(ctx, x + 3, 140 + y, 11, 38, P.skin);
  rect(ctx, x - 17, 128 + y, 34, 18, P.trunks); rect(ctx, x - 17, 128 + y, 34, 3, '#F2F2F2');
  // torso and arms
  ctx.fillStyle = F.flash > 0 ? '#FFFFFF' : P.skin;
  ctx.beginPath(); ctx.moveTo(x - 22, 90 + y); ctx.lineTo(x + 22, 90 + y); ctx.lineTo(x + 16, 130 + y); ctx.lineTo(x - 16, 130 + y); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke();
  ctx.strokeStyle = P.skin; ctx.lineWidth = 5;
  for (const [sx, g] of [[-1, gl], [1, gr]]) { ctx.beginPath(); ctx.moveTo(x + sx * 20, 94 + y); ctx.lineTo(g.x, g.y); ctx.stroke(); }
  // head
  disc(ctx, hx, hy, 12, F.flash > 0 ? '#FFFFFF' : P.skin, INK);
  rect(ctx, hx - 12, hy - 12, 24, 6, P.hair);
  if (face === 'x') {
    ctx.strokeStyle = INK; ctx.lineWidth = 1;
    for (const ex of [-5, 5]) { ctx.beginPath(); ctx.moveTo(hx + ex - 2, hy - 2); ctx.lineTo(hx + ex + 2, hy + 2); ctx.moveTo(hx + ex + 2, hy - 2); ctx.lineTo(hx + ex - 2, hy + 2); ctx.stroke(); }
  } else {
    rect(ctx, hx - 6, hy - 2, 3, 3, INK); rect(ctx, hx + 3, hy - 2, 3, 3, INK);
    if (glint && Math.floor(time / 0.1) % 2 === 0) { rect(ctx, hx - 7, hy - 4, 2, 2, '#FFFFFF'); rect(ctx, hx + 5, hy - 4, 2, 2, '#FFFFFF'); }
  }
  rect(ctx, hx - 3, hy + 5, 6, 1, INK);
  if (F.st === 'dizzy') for (let i = 0; i < 3; i++) { const t = time * 5 + i * 2.1; rect(ctx, hx + Math.cos(t) * 14 - 1, hy - 16 + Math.sin(t) * 3, 3, 3, '#F7E08A'); }
  // gloves last, in front
  glove(ctx, gl.x, gl.y, gl.s, P.glove, flash && a?.side < 0);
  glove(ctx, gr.x, gr.y, gr.s, P.glove, flash && a?.side > 0);
}
function drawFoeDown(ctx, f) {
  const P = f.prof, x = 128, y = 170;
  rect(ctx, x - 30, y - 6, 60, 12, P.skin);
  rect(ctx, x + 10, y - 7, 20, 14, P.trunks);
  disc(ctx, x - 36, y, 10, P.skin, INK);
  rect(ctx, x - 44, y - 10, 6, 20, P.hair);
  glove(ctx, x - 20, y + 10, 0.9, P.glove); glove(ctx, x + 2, y + 12, 0.9, P.glove);
}
// You, from behind: see-through so the opponent stays in view.
function drawYou(ctx, f, time) {
  const Y = f.you;
  let x = 128, y = 0;
  if (Y.st === 'dodge') { const p = Math.sin(Math.min(1, (DODGE - Y.t) / DODGE) * Math.PI); x += Y.side * 46 * p; y = 6 * p; }
  if (Y.st === 'hurt') { x += Math.sin(time * 50) * 3; y = 4; }
  if (Y.st === 'down') y = 60;
  if (Y.st === 'winded') y = 4 + Math.sin(time * 4) * 2;
  ctx.globalAlpha = 0.62;
  ctx.fillStyle = '#2D2A40';
  ctx.beginPath(); ctx.moveTo(x - 50, 240); ctx.lineTo(x - 38, 204 + y); ctx.lineTo(x + 38, 204 + y); ctx.lineTo(x + 50, 240); ctx.closePath(); ctx.fill();
  disc(ctx, x, 190 + y, 15, '#3A2A1E');
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#F2F2F2'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x - 50, 240); ctx.lineTo(x - 38, 204 + y); ctx.lineTo(x + 38, 204 + y); ctx.lineTo(x + 50, 240); ctx.stroke();
  disc(ctx, x, 190 + y, 15, null, '#F2F2F2');
  let gl = { x: x - 40, y: 200 + y, s: 1.3 }, gr = { x: x + 40, y: 200 + y, s: 1.3 };
  if (Y.block) { gl = { x: x - 12, y: 178 + y, s: 1.4 }; gr = { x: x + 12, y: 178 + y, s: 1.4 }; }
  if ((Y.st === 'punch' || Y.st === 'star') && Y.punch) {
    const p = Math.sin(Math.min(1, (Y.st === 'star' ? 0.45 - Y.t : PUNCH - Y.t) / (Y.st === 'star' ? 0.45 : PUNCH)) * Math.PI);
    const tx = 128 + (Y.punch.hand === 'L' ? -8 : 8), ty = Y.st === 'star' ? 76 : Y.punch.high ? 84 : 124;
    const g = Y.punch.hand === 'L' ? gl : gr;
    g.x += (tx - g.x) * p; g.y += (ty - g.y) * p; g.s = 1.3 - 0.5 * p;
    if (Y.st === 'star') for (let i = 0; i < 4; i++) rect(ctx, g.x - 2 + Math.sin(time * 30 + i) * 8, g.y + 10 + i * 6, 3, 3, '#F7E08A');
  }
  glove(ctx, gl.x, gl.y, gl.s, '#3CB371'); glove(ctx, gr.x, gr.y, gr.s, '#3CB371');
}
function bar(ctx, x, y, w, frac, color) {
  rect(ctx, x, y, w, 6, INK); rect(ctx, x + 1, y + 1, Math.max(0, (w - 2) * frac), 4, color);
}
function drawHud(ctx, f) {
  const Y = f.you, F = f.foe;
  rect(ctx, 0, 0, W, 21, '#0E0C18');
  ctx.font = 'bold 7px monospace'; ctx.textBaseline = 'top';
  ctx.fillStyle = '#F2F2F2'; ctx.fillText('YOU', 4, 2); ctx.fillText(f.prof.name.toUpperCase().slice(0, 16), 156, 2);
  bar(ctx, 4, 11, 92, Y.hp / Y.max, Y.hp / Y.max < 0.3 ? '#E8453C' : '#4BB86B');
  bar(ctx, 160, 11, 92, F.hp / F.max, F.hp / F.max < 0.3 ? '#E8453C' : '#F2D24B');
  ctx.textAlign = 'center';
  const s = Math.ceil(f.clock), clock = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  ctx.fillStyle = '#F7E08A'; ctx.fillText(`R${f.round} ${clock}`, 128, 2);
  ctx.fillStyle = '#FF8FA3'; ctx.fillText(`♥${Y.hearts}`, 116, 12);
  ctx.fillStyle = '#F7E08A'; ctx.fillText('★'.repeat(Y.stars) || '·', 140, 12);
  ctx.textAlign = 'left';
}
function drawCount(ctx, n, who) {
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = 'bold 36px monospace'; ctx.fillStyle = INK; ctx.fillText(String(n), 130, 62);
  ctx.fillStyle = '#FFFFFF'; ctx.fillText(String(n), 128, 60);
  if (who) { ctx.font = 'bold 8px monospace'; ctx.fillStyle = '#F7E08A'; ctx.fillText(who, 128, 86); }
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
}
function draw(ctx, f, dots, time, note) {
  ctx.imageSmoothingEnabled = false;
  drawArena(ctx, dots, time);
  if (!f) return;
  const Y = f.you, F = f.foe;
  if (F.st === 'down') drawReferee(ctx, F.count);
  else if (Y.st === 'down') drawReferee(ctx, Y.count);
  drawFoe(ctx, f, time);
  drawYou(ctx, f, time);
  drawHud(ctx, f);
  if (F.st === 'down' && F.count > 0) drawCount(ctx, F.count, 'STAY DOWN!');
  if (Y.st === 'down') drawCount(ctx, Y.count || '', `MASH PUNCH TO GET UP ${Math.min(Y.getUp, Y.need)}/${Y.need}`);
  if (Y.st === 'winded') { ctx.font = 'bold 8px monospace'; ctx.fillStyle = '#FF8FA3'; ctx.textAlign = 'center'; ctx.fillText('WINDED: DODGE OR BLOCK', 128, 30); ctx.textAlign = 'left'; }
  if (note && note.until > time) {
    ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center';
    ctx.fillStyle = INK; ctx.fillText(note.text, 129, 31); ctx.fillStyle = note.color || '#FFFFFF'; ctx.fillText(note.text, 128, 30);
    ctx.textAlign = 'left';
  }
}

/* ---------- the app ---------- */
const freshCareer = () => ({ next: 0, wins: 0, losses: 0, kos: 0, tier: 0, belts: 0, started: false });
const recordText = (c) => `${c.wins}-${c.losses}${c.kos ? ` (${c.kos} KO)` : ''}`;

papertop.registerApp({
  launch(win, args) {
    let career = freshCareer(), fight = null, ui = 'menu', raf = 0, last = 0, clockTime = 0, note = null, resultShown = false, keys = {};
    // Closing mid-fight pauses it and asks first (registered before the Saves menu's own question about the career).
    papertop.guardGame(win, { playing: () => ui === 'fight' || ui === 'paused' || ui === 'break', pause: () => pause(), what: () => `this fight (${fight?.prof.name || ''})` });
    const canvas = h('canvas', { class: 'kn-canvas', width: W, height: H, 'aria-label': 'Boxing ring' });
    const ctx = canvas.getContext('2d');
    const dots = crowd(Math.random);
    const recordEl = papertop.gameStat('Record'), nextEl = papertop.gameStat('Bout'), roundEl = papertop.gameStat('Round');
    const pauseBtn = h('button', { class: 'btn icon', type: 'button', title: 'Pause (P)', 'aria-label': 'Pause', onclick: () => (ui === 'fight' ? pause() : ui === 'paused' ? resume() : null) }, icon('pause'));
    const sv = papertop.gameSaves(win, {
      app: 'boxing', args, version: 1,
      capture: () => ({ ...career }),
      restore: (s) => { career = { ...freshCareer(), ...s }; endFight(); showMenu(); hud(); },
      summary: () => `Next: ${profile(career.next, career.tier).name} · ${recordText(career)}${career.belts ? ` · ${career.belts} title${career.belts > 1 ? 's' : ''}` : ''}`,
      inProgress: () => career.started,
    });
    const overlay = h('div', { class: 'kn-overlay' });
    // The touch pad: dodge and block on the left, punches and the star on the right.
    const pad = h('div', { class: 'kn-pad' },
      h('div', { class: 'kn-cluster' },
        h('button', { class: 'kn-key', 'data-act': 'dodgeL', 'aria-label': 'Dodge left' }, '◀'),
        h('button', { class: 'kn-key', 'data-hold': 'block', 'aria-label': 'Block' }, '▼'),
        h('button', { class: 'kn-key', 'data-act': 'dodgeR', 'aria-label': 'Dodge right' }, '▶')),
      h('div', { class: 'kn-cluster kn-punches' },
        h('button', { class: 'kn-key', 'data-act': 'LH', 'aria-label': 'Left to the head' }, 'L', h('small', {}, 'head')),
        h('button', { class: 'kn-key', 'data-act': 'RH', 'aria-label': 'Right to the head' }, 'R', h('small', {}, 'head')),
        h('button', { class: 'kn-key kn-star', 'data-act': 'star', 'aria-label': 'Star uppercut' }, '★'),
        h('button', { class: 'kn-key', 'data-act': 'L', 'aria-label': 'Left to the body' }, 'L', h('small', {}, 'body')),
        h('button', { class: 'kn-key', 'data-act': 'R', 'aria-label': 'Right to the body' }, 'R', h('small', {}, 'body'))));
    win.body.classList.add('kn');
    win.body.append(h('div', { class: 'game-hud kn-hud' }, recordEl.el, nextEl.el, roundEl.el, pauseBtn, sv.button), h('div', { class: 'kn-stage' }, canvas, overlay), pad);

    function hud() {
      recordEl.set(recordText(career));
      nextEl.set(`${career.next + 1}/${OPPONENTS.length}`);
      roundEl.set(fight ? `${fight.round}/${ROUNDS}` : '–');
    }
    function card(...children) { overlay.hidden = false; overlay.replaceChildren(h('div', { class: 'kn-card' }, ...children)); overlay.querySelector('.btn.primary')?.focus({ preventScroll: true }); }
    const button = (label, fn, primary) => h('button', { class: 'btn' + (primary ? ' primary' : ''), type: 'button', onclick: fn }, label);
    function showMenu() {
      ui = 'menu';
      const P = profile(career.next, career.tier);
      card(
        h('small', { class: 'kn-kicker' }, career.tier ? `Title defense ${career.tier} · bout ${career.next + 1} of ${OPPONENTS.length}` : `Bout ${career.next + 1} of ${OPPONENTS.length}`),
        h('strong', { class: 'kn-name' }, P.name),
        h('span', { class: 'muted' }, `from ${P.from}`),
        h('p', { class: 'kn-taunt' }, `“${P.taunt}”`),
        h('p', { class: 'muted kn-tip' }, P.tip),
        h('div', { class: 'kn-btns' }, button('Fight!', startFight, true), button('New career…', newCareer)),
        h('p', { class: 'muted kn-help' }, 'Keys: ←/→ dodge · ↓ block · Z/X punch (hold ↑ for the head) · Space star uppercut · P pause'));
      draw(ctx, null, dots, clockTime);
      hud();
    }
    async function newCareer() {
      if (!(await sv.discard())) return;
      career = freshCareer(); sv.fresh(); endFight(); showMenu();
    }
    function startFight() {
      fight = createFight(career.next, career.tier);
      resultShown = false; note = { text: 'ROUND 1  FIGHT!', until: clockTime + 1.6, color: '#F7E08A' };
      overlay.hidden = true; ui = 'fight';
      beep(880, 0.2, 'square', 0.04);
      run(); hud();
    }
    function endFight() { fight = null; cancelAnimationFrame(raf); raf = 0; }
    function run() { cancelAnimationFrame(raf); last = performance.now(); raf = requestAnimationFrame(frame); }
    function pause() {
      if (ui !== 'fight') return;
      ui = 'paused'; cancelAnimationFrame(raf); raf = 0; keys = {}; if (fight) fight.you.block = false;
      card(papertop.gameMessage('Paused'), h('div', { class: 'kn-btns' }, button('Resume', resume, true)));
    }
    function resume() { if (ui !== 'paused') return; overlay.hidden = true; ui = 'fight'; run(); }

    // Sounds and on-screen words for what happened this frame.
    function react(e) {
      const show = (text, color, secs = 0.8) => { note = { text, color, until: clockTime + secs }; };
      switch (e.k) {
        case 'hit': beep(e.high ? 520 : 380, 0.05, 'square', 0.03); break;
        case 'blocked': beep(160, 0.05, 'square', 0.025); break;
        case 'blocked-you': beep(200, 0.05, 'triangle', 0.03); break;
        case 'hurt': beep(120, 0.12, 'sawtooth', 0.05); if (e.through) show('CAN’T BLOCK THAT ONE!', '#FF8FA3'); break;
        case 'dodge': beep(700, 0.03, 'sine', 0.02); break;
        case 'star': beep(1200, 0.08, 'triangle', 0.04); show('STAR!', '#F7E08A', 0.6); break;
        case 'uppercut': beep(200, 0.25, 'square', 0.05); setTimeout(() => beep(900, 0.15, 'triangle', 0.04), 90); break;
        case 'tell-big': beep(90, 0.3, 'sine', 0.03); break;
        case 'guard': show('COVERING UP', '#BFE0FF', 0.6); break;
        case 'winded': beep(140, 0.3, 'triangle', 0.03); break;
        case 'down': beep(90, 0.5, 'sawtooth', 0.06); show('DOWN!', '#F7E08A', 1.2); break;
        case 'down-you': beep(70, 0.6, 'sawtooth', 0.06); break;
        case 'count': beep(440, 0.06, 'square', 0.03); break;
        case 'up': case 'up-you': beep(600, 0.1, 'triangle', 0.03); show('BACK UP!', '#FFFFFF'); break;
        case 'mash': beep(300 + Math.random() * 200, 0.02, 'square', 0.015); break;
        case 'bell': case 'ko': case 'ko-you': beep(1320, 0.4, 'triangle', 0.05); setTimeout(() => beep(1320, 0.4, 'triangle', 0.05), 450); break;
      }
    }
    function frame(now) {
      const dt = Math.min(1 / 30, (now - last) / 1000); last = now; clockTime += dt;
      if (ui === 'fight' && fight) {
        step(fight, dt);
        for (const e of fight.events.splice(0)) react(e);
        roundEl.set(`${fight.round}/${ROUNDS}`);
        if (fight.phase === 'break' && !fight.over) return between();
        if (fight.over && !resultShown) { resultShown = true; setTimeout(result, 1400); }
      }
      draw(ctx, fight, dots, clockTime, note);
      if (ui === 'fight') raf = requestAnimationFrame(frame);
    }
    function between() {
      ui = 'break'; cancelAnimationFrame(raf); raf = 0; keys = {}; fight.you.block = false;
      draw(ctx, fight, dots, clockTime);
      card(papertop.gameMessage(`End of round ${fight.round}`),
        h('p', { class: 'muted' }, `Points so far: you ${Math.round(fight.you.pts)}, ${fight.prof.name} ${Math.round(fight.foe.pts)}`),
        h('div', { class: 'kn-btns' }, button(`Round ${fight.round + 1}`, () => {
          nextRound(fight); note = { text: `ROUND ${fight.round}  FIGHT!`, until: clockTime + 1.4, color: '#F7E08A' };
          overlay.hidden = true; ui = 'fight'; run(); hud();
        }, true)));
    }
    // The fight is over: the record, the next bout, and the title after the last one.
    function result() {
      if (!fight) return;
      const o = fight.over, P = fight.prof;
      cancelAnimationFrame(raf); raf = 0; ui = 'result';
      career.started = true;
      let title = '', line = '';
      if (o.win) {
        career.wins++; if (o.how !== 'decision') career.kos++;
        title = o.how === 'decision' ? 'You win on points!' : `You win by ${o.how}!`;
        if (career.next === OPPONENTS.length - 1) {
          career.belts++; career.tier++; career.next = 0;
          line = career.belts > 1 ? `Title defended! Belt number ${career.belts}. The circuit starts again, tougher.` : 'You are the champion! Defend the belt: the circuit starts again, tougher.';
        } else { career.next++; line = `Next up: ${profile(career.next, career.tier).name}.`; }
      } else {
        career.losses++;
        title = o.how === 'decision' ? 'The judges gave it to them.' : `Lost by ${o.how}.`;
        line = `Try ${P.name} again: ${P.tip}`;
      }
      const pts = o.how === 'decision' ? h('p', { class: 'muted' }, `Points: you ${o.you}, ${P.name} ${o.them}`) : null;
      sv.touch(); hud();
      card(papertop.gameMessage(title), pts, h('p', {}, line), h('div', { class: 'kn-btns' }, button('Continue', () => { endFight(); showMenu(); }, true)));
    }

    // Keys: dodge and block on the arrows, Z/X for punches (↑ held for the head), Space for the star.
    function press(a) { if (ui === 'fight' && fight) act(fight, a); }
    win.el.tabIndex = -1;
    win.el.addEventListener('keydown', (e) => {
      if (e.target.closest?.('input, textarea, select')) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (k === 'p') { e.preventDefault(); return ui === 'fight' ? pause() : resume(); }
      if (ui !== 'fight') {
        if ((k === ' ' || k === 'Enter') && !e.target.closest?.('button')) { e.preventDefault(); overlay.querySelector('.btn.primary')?.click(); }
        return;
      }
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Enter', 'z', 'x'].includes(k)) e.preventDefault();
      if (e.repeat) return;
      keys[k] = true;
      if (k === 'ArrowLeft') press('dodgeL');
      else if (k === 'ArrowRight') press('dodgeR');
      else if (k === 'ArrowDown') press('blockOn');
      else if (k === 'z') press(keys.ArrowUp ? 'LH' : 'L');
      else if (k === 'x') press(keys.ArrowUp ? 'RH' : 'R');
      else if (k === ' ' || k === 'Enter') press('star');
    });
    win.el.addEventListener('keyup', (e) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      keys[k] = false;
      if (k === 'ArrowDown') press('blockOff');
    });
    // The pad: each button acts on press (several fingers at once); block holds until let go.
    pad.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('.kn-key');
      if (!b) return;
      e.preventDefault();
      try { b.setPointerCapture(e.pointerId); } catch {}
      b.classList.add('down');
      if (b.dataset.hold) press('blockOn'); else press(b.dataset.act);
    });
    const release = (e) => {
      const b = e.target.closest?.('.kn-key');
      if (!b) return;
      b.classList.remove('down');
      if (b.dataset.hold) press('blockOff');
    };
    pad.addEventListener('pointerup', release);
    pad.addEventListener('pointercancel', release);
    pad.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', () => { if (ui === 'paused') resume(); });

    // Away from the window (another one in front), the fight pauses.
    const obs = new MutationObserver(() => { if (!win.el.classList.contains('active')) pause(); });
    // Leaving full screen moves everything: the fight waits.
    win.on('immersive', (on) => { if (!on) pause(); });
    obs.observe(win.el, { attributes: true, attributeFilter: ['class'] });
    const themeObs = new MutationObserver(() => { if (ui !== 'fight') draw(ctx, fight, dots, clockTime); });
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    win.on('focus', () => win.el.focus());
    win.on('close', () => { cancelAnimationFrame(raf); obs.disconnect(); themeObs.disconnect(); });

    sv.fresh();
    showMenu();
    win.el.focus();
  },
});
})();