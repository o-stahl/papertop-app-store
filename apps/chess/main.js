(() => {
const { h, icon, beep, notify } = papertop;

// Chess against the computer. ChessEngine() holds the rules and the search; the page uses it for
// legal moves and results, and a Web Worker built from the same function's source runs the search,
// so the window doesn't freeze while the computer thinks.
function ChessEngine() {
  // A 10 × 12 board (a border of OFF squares stops pieces running off it). Square = 21 + file + 10 * row,
  // row 0 being rank 8. Pieces are 1–6 (pawn, knight, bishop, rook, queen, king): White positive, Black negative.
  const OFF = 7, P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
  const KNIGHT = [-21, -19, -12, -8, 8, 12, 19, 21], DIAG = [-11, -9, 9, 11], LINE = [-10, -1, 1, 10], ROYAL = [...DIAG, ...LINE];
  const VALUE = [0, 100, 320, 330, 500, 900, 0], PHASE = [0, 0, 1, 1, 2, 4, 0], MATE = 30000;
  const SQUARES = [];
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) SQUARES.push(21 + f + 10 * r);
  const fileOf = (s) => (s - 21) % 10, rowOf = (s) => ((s - 21) / 10) | 0;
  const name = (s) => 'abcdefgh'[fileOf(s)] + (8 - rowOf(s));
  const square = (n) => 21 + (n.charCodeAt(0) - 97) + 10 * (8 - +n[1]);
  // Castling rights: 1 White short, 2 White long, 4 Black short, 8 Black long. A move from or to one of
  // these squares (king or rook home) clears the rights that need it.
  const CMASK = new Array(120).fill(15);
  CMASK[95] = 12; CMASK[98] = 14; CMASK[91] = 13; CMASK[25] = 3; CMASK[28] = 11; CMASK[21] = 7;
  // A move is one number: from | to << 7 | promotion << 14 | flags << 17 (1 capture, 2 en passant, 4 castle, 8 double step).
  const mv = (from, to, promo, fl) => from | (to << 7) | (promo << 14) | (fl << 17);
  const mFrom = (m) => m & 127, mTo = (m) => (m >> 7) & 127, mPromo = (m) => (m >> 14) & 7, mFlags = (m) => m >> 17;

  // Piece-square tables from White's side, rank 8 first.
  const PST = [null, [
    0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0,
  ], [
    -50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50,
  ], [
    -20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20,
  ], [
    0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0,
  ], [
    -20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20,
  ]];
  const KING_MID = [
    -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20,
  ];
  const KING_END = [
    -50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30,
    -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50,
  ];

  function fromFEN(fen) {
    const [placement, side, castling, ep, half, full] = fen.trim().split(/\s+/);
    const b = new Int8Array(120).fill(OFF);
    for (const s of SQUARES) b[s] = 0;
    const pos = { b, w: side !== 'b', castle: 0, ep: 0, half: +half || 0, full: +full || 1, kings: [0, 0] };
    placement.split('/').forEach((row, r) => {
      let f = 0;
      for (const ch of row) {
        if (ch >= '1' && ch <= '8') { f += +ch; continue; }
        const t = 'pnbrqk'.indexOf(ch.toLowerCase()) + 1, s = 21 + f + 10 * r, white = ch !== ch.toLowerCase();
        b[s] = white ? t : -t;
        if (t === K) pos.kings[white ? 0 : 1] = s;
        f++;
      }
    });
    for (const ch of castling || '') pos.castle |= { K: 1, Q: 2, k: 4, q: 8 }[ch] || 0;
    if (ep && ep !== '-') pos.ep = square(ep);
    return pos;
  }
  function toFEN(pos) {
    const rows = [];
    for (let r = 0; r < 8; r++) {
      let row = '', gap = 0;
      for (let f = 0; f < 8; f++) {
        const p = pos.b[21 + f + 10 * r];
        if (!p) { gap++; continue; }
        if (gap) { row += gap; gap = 0; }
        const c = ' pnbrqk'[Math.abs(p)];
        row += p > 0 ? c.toUpperCase() : c;
      }
      rows.push(row + (gap || ''));
    }
    const c = ['K', 'Q', 'k', 'q'].filter((_, i) => pos.castle & (1 << i)).join('') || '-';
    return `${rows.join('/')} ${pos.w ? 'w' : 'b'} ${c} ${pos.ep ? name(pos.ep) : '-'} ${pos.half} ${pos.full}`;
  }
  const clone = (pos) => ({ ...pos, b: pos.b.slice(), kings: pos.kings.slice() });

  function attacked(pos, s, byWhite) {
    const b = pos.b, sg = byWhite ? 1 : -1;
    if (byWhite ? b[s + 9] === P || b[s + 11] === P : b[s - 9] === -P || b[s - 11] === -P) return true;
    for (const d of KNIGHT) if (b[s + d] === N * sg) return true;
    for (const d of ROYAL) if (b[s + d] === K * sg) return true;
    for (const d of DIAG) { let t = s + d; while (b[t] === 0) t += d; if (b[t] === B * sg || b[t] === Q * sg) return true; }
    for (const d of LINE) { let t = s + d; while (b[t] === 0) t += d; if (b[t] === R * sg || b[t] === Q * sg) return true; }
    return false;
  }
  const inCheck = (pos, white = pos.w) => attacked(pos, pos.kings[white ? 0 : 1], !white);

  // Pseudo-legal moves (the king may be left in check). `caps` keeps captures and queen promotions only.
  function gen(pos, caps) {
    const { b, w } = pos, sg = w ? 1 : -1, out = [];
    for (const s of SQUARES) {
      const p = b[s] * sg;
      if (p <= 0) continue;
      if (p === P) {
        const dir = w ? -10 : 10, last = w ? 0 : 7, t = s + dir;
        if (b[t] === 0) {
          if (rowOf(t) === last) { out.push(mv(s, t, Q, 0)); if (!caps) out.push(mv(s, t, R, 0), mv(s, t, B, 0), mv(s, t, N, 0)); }
          else if (!caps) {
            out.push(mv(s, t, 0, 0));
            if (rowOf(s) === (w ? 6 : 1) && b[t + dir] === 0) out.push(mv(s, t + dir, 0, 8));
          }
        }
        for (const t2 of [t - 1, t + 1]) {
          const q = b[t2];
          if (q !== OFF && q * sg < 0) {
            if (rowOf(t2) === last) { out.push(mv(s, t2, Q, 1)); if (!caps) out.push(mv(s, t2, R, 1), mv(s, t2, B, 1), mv(s, t2, N, 1)); }
            else out.push(mv(s, t2, 0, 1));
          } else if (pos.ep && t2 === pos.ep) out.push(mv(s, t2, 0, 3));
        }
      } else if (p === N || p === K) {
        for (const d of p === N ? KNIGHT : ROYAL) {
          const t = s + d, q = b[t];
          if (q === OFF) continue;
          if (q === 0) { if (!caps) out.push(mv(s, t, 0, 0)); } else if (q * sg < 0) out.push(mv(s, t, 0, 1));
        }
        if (p === K && !caps) {
          if (w && s === 95) {
            if ((pos.castle & 1) && !b[96] && !b[97] && b[98] === R && !attacked(pos, 95, false) && !attacked(pos, 96, false) && !attacked(pos, 97, false)) out.push(mv(95, 97, 0, 4));
            if ((pos.castle & 2) && !b[94] && !b[93] && !b[92] && b[91] === R && !attacked(pos, 95, false) && !attacked(pos, 94, false) && !attacked(pos, 93, false)) out.push(mv(95, 93, 0, 4));
          } else if (!w && s === 25) {
            if ((pos.castle & 4) && !b[26] && !b[27] && b[28] === -R && !attacked(pos, 25, true) && !attacked(pos, 26, true) && !attacked(pos, 27, true)) out.push(mv(25, 27, 0, 4));
            if ((pos.castle & 8) && !b[24] && !b[23] && !b[22] && b[21] === -R && !attacked(pos, 25, true) && !attacked(pos, 24, true) && !attacked(pos, 23, true)) out.push(mv(25, 23, 0, 4));
          }
        }
      } else {
        for (const d of p === B ? DIAG : p === R ? LINE : ROYAL) {
          for (let t = s + d; ; t += d) {
            const q = b[t];
            if (q === OFF) break;
            if (q === 0) { if (!caps) out.push(mv(s, t, 0, 0)); continue; }
            if (q * sg < 0) out.push(mv(s, t, 0, 1));
            break;
          }
        }
      }
    }
    return out;
  }
  const ROOK_JUMP = { 97: [98, 96], 93: [91, 94], 27: [28, 26], 23: [21, 24] };
  function make(pos, m) {
    const b = pos.b, from = mFrom(m), to = mTo(m), promo = mPromo(m), fl = mFlags(m), p = b[from];
    const u = { m, cap: b[to], castle: pos.castle, ep: pos.ep, half: pos.half };
    if (fl & 2) { const cs = to + (pos.w ? 10 : -10); u.cap = b[cs]; b[cs] = 0; }
    b[to] = promo ? (p > 0 ? promo : -promo) : p;
    b[from] = 0;
    if (fl & 4) { const [a, c] = ROOK_JUMP[to]; b[c] = b[a]; b[a] = 0; }
    pos.half = u.cap || p === P || p === -P ? 0 : pos.half + 1;
    pos.ep = fl & 8 ? (from + to) >> 1 : 0;
    pos.castle &= CMASK[from] & CMASK[to];
    if (p === K) pos.kings[0] = to; else if (p === -K) pos.kings[1] = to;
    if (!pos.w) pos.full++;
    pos.w = !pos.w;
    return u;
  }
  function unmake(pos, u) {
    const b = pos.b, m = u.m, from = mFrom(m), to = mTo(m), fl = mFlags(m);
    pos.w = !pos.w;
    if (!pos.w) pos.full--;
    const p = mPromo(m) ? (pos.w ? P : -P) : b[to];
    b[from] = p;
    if (fl & 2) { b[to] = 0; b[to + (pos.w ? 10 : -10)] = u.cap; } else b[to] = u.cap;
    if (fl & 4) { const [a, c] = ROOK_JUMP[to]; b[a] = b[c]; b[c] = 0; }
    if (p === K) pos.kings[0] = from; else if (p === -K) pos.kings[1] = from;
    pos.castle = u.castle; pos.ep = u.ep; pos.half = u.half;
  }
  function legal(pos) {
    const out = [];
    for (const m of gen(pos, false)) { const u = make(pos, m); if (!inCheck(pos, !pos.w)) out.push(m); unmake(pos, u); }
    return out;
  }
  function perft(pos, depth) {
    if (!depth) return 1;
    let n = 0;
    for (const m of gen(pos, false)) {
      const u = make(pos, m);
      if (!inCheck(pos, !pos.w)) n += depth === 1 ? 1 : perft(pos, depth - 1);
      unmake(pos, u);
    }
    return n;
  }

  // Zobrist keys from a fixed seed, so the page and the worker agree. Two 32-bit halves.
  let seed = 0x2545F491;
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return (t ^ (t >>> 14)) >>> 0; };
  const Z1 = new Uint32Array(13 * 120), Z2 = new Uint32Array(13 * 120);
  for (let i = 0; i < Z1.length; i++) { Z1[i] = rnd(); Z2[i] = rnd(); }
  function hash(pos) {
    let a = 0, c = 0;
    for (const s of SQUARES) { const p = pos.b[s]; if (p) { const i = (p + 6) * 120 + s; a ^= Z1[i]; c ^= Z2[i]; } }
    // The piece-0 block is free: it holds castling rights, the en-passant file and the side to move.
    a ^= Z1[720 + pos.castle]; c ^= Z2[720 + pos.castle];
    if (pos.ep) { a ^= Z1[740 + fileOf(pos.ep)]; c ^= Z2[740 + fileOf(pos.ep)]; }
    if (!pos.w) { a ^= Z1[760]; c ^= Z2[760]; }
    return [a >>> 0, c >>> 0];
  }
  const key = (pos) => hash(pos).join('.');

  function insufficient(pos) {
    const minors = [];
    for (const s of SQUARES) {
      const t = Math.abs(pos.b[s]);
      if (t === P || t === R || t === Q) return false;
      if (t === N || t === B) minors.push([t, (fileOf(s) + rowOf(s)) & 1]);
    }
    if (minors.length <= 1) return true;
    return minors.every(([t, c]) => t === B && c === minors[0][1]); // bishops all on one colour
  }
  // Where the game stands: { over: null | 'checkmate' | 'stalemate' | 'fifty' | 'repetition' | 'material', winner, check }.
  // `keys` are the game's positions so far (key()), the current one included.
  function status(pos, keys = []) {
    const check = inCheck(pos);
    if (!legal(pos).length) return check ? { over: 'checkmate', winner: pos.w ? 'b' : 'w', check } : { over: 'stalemate', check };
    if (pos.half >= 100) return { over: 'fifty', check };
    const k = key(pos);
    if (keys.filter((x) => x === k).length >= 3) return { over: 'repetition', check };
    if (insufficient(pos)) return { over: 'material', check };
    return { over: null, check };
  }

  const uci = (m) => name(mFrom(m)) + name(mTo(m)) + (mPromo(m) ? 'nbrq'[mPromo(m) - 2] : '');
  const parse = (pos, text) => legal(pos).find((m) => uci(m) === text) || 0;
  function san(pos, m) {
    const b = pos.b, from = mFrom(m), to = mTo(m), promo = mPromo(m), fl = mFlags(m), t = Math.abs(b[from]);
    let s;
    if (fl & 4) s = fileOf(to) === 6 ? 'O-O' : 'O-O-O';
    else if (t === P) s = (fl & 1 ? 'abcdefgh'[fileOf(from)] + 'x' : '') + name(to) + (promo ? '=' + 'NBRQ'[promo - 2] : '');
    else {
      const others = legal(pos).filter((o) => o !== m && mTo(o) === to && Math.abs(b[mFrom(o)]) === t);
      let dis = '';
      if (others.length) {
        const sameFile = others.some((o) => fileOf(mFrom(o)) === fileOf(from)), sameRow = others.some((o) => rowOf(mFrom(o)) === rowOf(from));
        dis = !sameFile ? 'abcdefgh'[fileOf(from)] : !sameRow ? String(8 - rowOf(from)) : name(from);
      }
      s = 'NBRQK'[t - 2] + dis + (fl & 1 ? 'x' : '') + name(to);
    }
    const u = make(pos, m), check = inCheck(pos), mate = check && !legal(pos).length;
    unmake(pos, u);
    return s + (mate ? '#' : check ? '+' : '');
  }

  // Score for the side to move, in centipawns: material, piece-square tables (the king's blended from
  // middlegame to endgame as pieces come off), the bishop pair, and in won endgames a push of the
  // losing king to the edge with the winning king close by, so the win gets finished.
  function evaluate(pos) {
    const b = pos.b;
    let mg = 0, eg = 0, phase = 0, wb = 0, bb = 0, wm = 0, bm = 0;
    for (let i = 0; i < 64; i++) {
      const p = b[SQUARES[i]];
      if (!p) continue;
      const t = p > 0 ? p : -p, idx = p > 0 ? i : (7 - (i >> 3)) * 8 + (i & 7), sg = p > 0 ? 1 : -1;
      if (t === K) { mg += sg * KING_MID[idx]; eg += sg * KING_END[idx]; continue; }
      const v = VALUE[t] + PST[t][idx];
      mg += sg * v; eg += sg * v;
      phase += PHASE[t];
      if (p > 0) wm += VALUE[t]; else bm += VALUE[t];
      if (t === B) { if (p > 0) wb++; else bb++; }
    }
    if (wb >= 2) { mg += 30; eg += 40; }
    if (bb >= 2) { mg -= 30; eg -= 40; }
    phase = Math.min(phase, 24);
    let score = (mg * phase + eg * (24 - phase)) / 24;
    const lead = wm - bm;
    if (phase <= 6 && Math.abs(lead) >= 300) {
      const win = lead > 0 ? 0 : 1, wk = pos.kings[win], lk = pos.kings[1 - win];
      const edge = Math.max(3 - fileOf(lk), fileOf(lk) - 4) + Math.max(3 - rowOf(lk), rowOf(lk) - 4);
      const near = 14 - Math.abs(fileOf(wk) - fileOf(lk)) - Math.abs(rowOf(wk) - rowOf(lk));
      score += (win === 0 ? 1 : -1) * (10 * edge + 4 * near);
    }
    return (pos.w ? score : -score) | 0;
  }

  // The computer's move: iterative deepening alpha-beta with a transposition table, captures searched
  // to quiet positions, checks extended. opts: { depth, time (ms), noise (± centipawns added to each
  // first move's score, for the easier levels and some variety) }. `hist` holds the game's earlier
  // position keys: going back to one counts as a draw.
  function think(fen, hist = [], opts = {}) {
    const pos = fromFEN(fen), start = Date.now(), limit = opts.time || 1000, maxDepth = opts.depth || 4, noise = opts.noise || 0;
    const seen = new Set(hist), path = [], tt = new Map(), killers = [];
    let nodes = 0, stop = false;
    const roots = legal(pos);
    if (!roots.length) return { move: null };
    const victim = (m) => (mFlags(m) & 2 ? P : Math.abs(pos.b[mTo(m)]));
    function order(moves, first, killer) {
      const scored = moves.map((m) => {
        let s = 0;
        if (m === first) s = 1e6;
        else if (mFlags(m) & 1) s = 1e5 + victim(m) * 10 - Math.abs(pos.b[mFrom(m)]);
        else if (mPromo(m)) s = 9e4 + mPromo(m);
        else if (killer && killer.includes(m)) s = 5e4;
        return [s, m];
      });
      scored.sort((a, c) => c[0] - a[0]);
      for (let i = 0; i < moves.length; i++) moves[i] = scored[i][1];
      return moves;
    }
    const tick = () => { if ((++nodes & 1023) === 0 && Date.now() - start > limit) stop = true; return stop; };
    function quiesce(alpha, beta) {
      if (tick()) return 0;
      const stand = evaluate(pos);
      if (stand >= beta) return stand;
      if (stand > alpha) alpha = stand;
      for (const m of order(gen(pos, true), 0, null)) {
        const u = make(pos, m);
        if (inCheck(pos, !pos.w)) { unmake(pos, u); continue; }
        const sc = -quiesce(-beta, -alpha);
        unmake(pos, u);
        if (stop) return 0;
        if (sc >= beta) return sc;
        if (sc > alpha) alpha = sc;
      }
      return alpha;
    }
    function search(depth, alpha, beta, ply) {
      if (tick()) return 0;
      const [k1, k2] = hash(pos), k = k1 + '.' + k2;
      if (pos.half >= 100 || seen.has(k) || path.includes(k)) return 0;
      const check = inCheck(pos);
      if (check) depth++;
      if (depth <= 0) return quiesce(alpha, beta);
      const e = tt.get(k1);
      let first = 0;
      if (e && e.k2 === k2) {
        first = e.move;
        if (e.depth >= depth && (e.flag === 0 || (e.flag === 1 && e.score >= beta) || (e.flag === 2 && e.score <= alpha))) return e.score;
      }
      const a0 = alpha;
      let best = -Infinity, bestMove = 0, count = 0;
      path.push(k);
      for (const m of order(gen(pos, false), first, killers[ply])) {
        const u = make(pos, m);
        if (inCheck(pos, !pos.w)) { unmake(pos, u); continue; }
        count++;
        const sc = -search(depth - 1, -beta, -alpha, ply + 1);
        unmake(pos, u);
        if (stop) break;
        if (sc > best) { best = sc; bestMove = m; }
        if (sc > alpha) alpha = sc;
        if (alpha >= beta) {
          if (!(mFlags(m) & 1)) killers[ply] = [m, (killers[ply] || [])[0]];
          break;
        }
      }
      path.pop();
      if (stop) return 0;
      if (!count) return check ? -MATE + ply : 0;
      if (tt.size > 400000) tt.clear();
      tt.set(k1, { k2, depth, score: best, flag: best <= a0 ? 2 : best >= beta ? 1 : 0, move: bestMove });
      return best;
    }
    const jitter = new Map(roots.map((m) => [m, noise ? Math.round((Math.random() * 2 - 1) * noise) : 0]));
    let list = order(roots.slice(), 0, null), best = list[0], bestScore = 0, reached = 0;
    path.push(key(pos));
    for (let d = 1; d <= maxDepth; d++) {
      let top = -Infinity, topMove = 0, topScore = 0;
      for (const m of list) {
        // A move can only win if its score plus the most noise it could get beats the best so far.
        const floor = top === -Infinity ? -Infinity : top - jitter.get(m);
        const u = make(pos, m);
        const sc = -search(d - 1, -Infinity, -floor, 1);
        unmake(pos, u);
        if (stop) break;
        const eff = sc + jitter.get(m);
        if (eff > top) { top = eff; topMove = m; topScore = sc; }
      }
      if (stop && d > 1) break;
      if (topMove) { best = topMove; bestScore = topScore; reached = d; list = [topMove, ...list.filter((m) => m !== topMove)]; }
      if (stop || Math.abs(bestScore) > MATE - 200 || Date.now() - start > limit * 0.45) break;
    }
    return { move: uci(best), score: bestScore, depth: reached, nodes, ms: Date.now() - start };
  }

  return { fromFEN, toFEN, clone, legal, make, unmake, perft, status, key, uci, parse, san, think, inCheck, evaluate, name, square, mFrom, mTo, mPromo, mFlags };
}
// ---- end of engine

const E = ChessEngine();
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const LEVELS = { easy: { depth: 2, time: 400, noise: 110 }, normal: { depth: 5, time: 1500, noise: 15 }, hard: { depth: 40, time: 2600, noise: 0 } };
const SCORE_KEY = 'papertop:chess-score';

// The search runs in one worker shared by every Chess window (made on first use). If a worker
// can't be made, it runs on the page after a short pause.
let worker = null, jobId = 0;
const jobs = new Map();
function think(fen, hist, opts) {
  return new Promise((resolve) => {
    const local = () => setTimeout(() => resolve(E.think(fen, hist, opts)), 30);
    try {
      if (!worker) {
        const src = `const E = (${ChessEngine})();\nonmessage = (e) => postMessage({ id: e.data.id, r: E.think(e.data.fen, e.data.hist, e.data.opts) });`;
        worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
        worker.onmessage = (e) => { const done = jobs.get(e.data.id); jobs.delete(e.data.id); done?.(e.data.r); };
        worker.onerror = () => { const pending = [...jobs.values()]; jobs.clear(); worker = null; pending.forEach((f) => f(null)); };
      }
      const id = ++jobId;
      jobs.set(id, (r) => (r ? resolve(r) : local()));
      worker.postMessage({ id, fen, hist, opts });
    } catch { local(); }
  });
}

// Pieces, drawn for the drafted look: White paper with ink lines, Black ink with light detail lines.
// Drawn on a 45 × 45 grid; the colours come from CSS (.pc-w / .pc-b), so Black keeps a visible edge in dark mode.
const BASE = '<rect x="10.5" y="34" width="24" height="5.5" rx="2"/>';
const SHAPES = {
  p: { body: '<path d="M15.5 34.5C16 28.5 19.5 25 22.5 23.5C25.5 25 29 28.5 29.5 34.5Z"/><rect x="17.5" y="20" width="10" height="3.5" rx="1.5"/><circle cx="22.5" cy="14.5" r="5.5"/>' + BASE, detail: '' },
  r: { body: '<path d="M14.5 34.5L16 18H29L30.5 34.5Z"/><path d="M12.5 18V9.5H17V12.5H20.5V9.5H24.5V12.5H28V9.5H32.5V18Z"/>' + BASE, detail: '<path d="M16.5 21.5H28.5M15.8 30.5H29.2"/>' },
  n: { body: '<path d="M14.5 34.5L15.5 29C16.5 26 19.5 24 20.5 21.5L14 24.5C11.5 25.5 9.5 24 9.5 22C9.5 20.5 10 19.5 11 18.5L17.5 11.5L18.5 6.5L21.5 10C26.5 10 31 14.5 31.5 22C32 27 31 31 31.5 34.5Z"/>' + BASE, detail: '<circle cx="17.3" cy="15.3" r="1" fill="currentColor"/><path d="M24 12.5C28 15 29.5 20 29.5 27"/>' },
  b: { body: '<path d="M14.5 34.5C15 29.5 18 27.5 19.5 26.5H25.5C27 27.5 30 29.5 30.5 34.5Z"/><rect x="16.5" y="23" width="12" height="3.5" rx="1.5"/><path d="M22.5 8C17 12.5 15.5 16.5 16.5 20C17 22.5 19 23.5 22.5 23.5C26 23.5 28 22.5 28.5 20C29.5 16.5 28 12.5 22.5 8Z"/><circle cx="22.5" cy="6" r="2.5"/>' + BASE, detail: '<path d="M20 18L25.5 12.5"/>' },
  q: { body: '<path d="M13 34.5L15.5 22.5H29.5L32 34.5Z"/><path d="M11 14L15.5 23H29.5L34 14L28 19L22.5 10.5L17 19Z"/><circle cx="11" cy="12.5" r="2.3"/><circle cx="22.5" cy="9" r="2.3"/><circle cx="34" cy="12.5" r="2.3"/>' + BASE, detail: '<path d="M15 27H30"/>' },
  k: { body: '<path d="M13 34.5L15.5 22.5H29.5L32 34.5Z"/><path d="M13.5 22.5C11 17.5 14 13.5 18 14C20 14.3 21.6 15.8 22.5 17.5C23.4 15.8 25 14.3 27 14C31 13.5 34 17.5 31.5 22.5Z"/><path d="M22.5 5V12.5M19 8.5H26" fill="none"/>' + BASE, detail: '<path d="M15 27H30M22.5 17.5V22"/>' },
};
const pieceCache = {};
function pieceSvg(code) { // 'P' White pawn … 'k' Black king
  if (!pieceCache[code]) {
    const s = SHAPES[code.toLowerCase()], side = code === code.toUpperCase() ? 'pc-w' : 'pc-b';
    pieceCache[code] = `<svg class="${side}" viewBox="0 0 45 45" aria-hidden="true"><g class="pc-body">${s.body}</g><g class="pc-detail">${s.detail}</g></svg>`;
  }
  return pieceCache[code];
}
const codeOf = (p) => { const c = ' pnbrqk'[Math.abs(p)]; return p > 0 ? c.toUpperCase() : c; };
const FULL_SET = { 1: 8, 2: 2, 3: 2, 4: 2, 5: 1 };
const RESULT_TEXT = { stalemate: 'Stalemate', fifty: 'Draw by the fifty-move rule', repetition: 'Draw by repetition', material: 'Draw: neither side can mate' };

papertop.registerApp({
  launch(win, args) {
    let level = 'normal', side = 'alternate', youWhite = true, nextWhite = true;
    let startFen = START, moves = [], sans = [], keys = [], pos, result = null, thinking = false, game = 0;
    let sel = null, targets = [], drag = null, promoOpen = false;
    const sv = papertop.gameSaves(win, {
      app: 'chess', args,
      capture: () => ({ level, side, youWhite, start: startFen, moves: moves.slice() }),
      restore: (s) => {
        level = s.level; levelSel.value = level; side = s.side || 'alternate'; sideSel.value = side;
        youWhite = s.youWhite; nextWhite = !youWhite; startFen = s.start || START;
        game++; thinking = false; result = null; sel = null; targets = [];
        wrap.querySelector('.bd-over')?.remove();
        replay(s.moves); layout(); afterMove(null);
      },
      summary: () => `${level[0].toUpperCase() + level.slice(1)} · ${youWhite ? 'White' : 'Black'} · move ${pos.full}`,
      inProgress: () => !result && moves.length > 0,
    });

    const statusEl = h('strong', {}), subEl = h('small', {});
    const undoBtn = h('button', { class: 'btn icon', title: 'Take back', 'aria-label': 'Take back your last move', onclick: undo }, icon('arrow-counter-clockwise'));
    const newBtn = h('button', { class: 'btn bd-new', onclick: async () => (await sv.discard()) && newGame() }, icon('plus'), h('span', {}, 'New game'));
    const board = h('div', { class: 'bd-board chs-board', role: 'grid', 'aria-label': 'Chess board' });
    const topTaken = h('div', { class: 'chs-taken' }), bottomTaken = h('div', { class: 'chs-taken' });
    const wrap = h('div', { class: 'bd-wrap' }, board);
    const list = h('ol', { class: 'chs-moves' });
    const tally = h('span', { class: 'muted' });
    const levelSel = h('select', { class: 'input te-size', 'aria-label': 'Level', onchange: () => { level = levelSel.value; } },
      Object.keys(LEVELS).map((l) => h('option', { value: l, selected: l === level }, l[0].toUpperCase() + l.slice(1))));
    const sideSel = h('select', { class: 'input te-size', 'aria-label': 'Your side', onchange: async () => {
      side = sideSel.value;
      if (side !== 'alternate') nextWhite = side === 'white';
      if ((side === 'white') !== youWhite && side !== 'alternate' && (await sv.discard())) newGame();
    } },
      [['alternate', 'Take turns'], ['white', 'Play White'], ['black', 'Play Black']].map(([v, t]) => h('option', { value: v }, t)));
    win.body.classList.add('chs');
    win.body.append(
      h('div', { class: 'game-hud bd-hud' }, h('div', { class: 'bd-status' }, statusEl, subEl), h('span', { class: 'game-gap' }), undoBtn, sv.button, newBtn),
      h('div', { class: 'bd-stage' },
        h('div', { class: 'bd-col chs-col' }, topTaken, wrap, bottomTaken),
        h('div', { class: 'bd-side' }, h('small', {}, 'Moves'), list)),
      h('div', { class: 'app-status' }, levelSel, sideSel, tally));

    const cells = new Map(); // square → element
    for (let i = 0; i < 64; i++) {
      const el = h('div', { class: 'bd-sq', role: 'gridcell' });
      board.append(el);
    }
    // Lay the squares out for the side you play: your pieces at the bottom.
    function layout() {
      cells.clear();
      [...board.children].forEach((el, i) => {
        const r = youWhite ? i >> 3 : 7 - (i >> 3), f = youWhite ? i & 7 : 7 - (i & 7), s = 21 + f + 10 * r;
        el.dataset.sq = s;
        el.className = 'bd-sq ' + ((r + f) & 1 ? 'dark' : 'light');
        el.setAttribute('aria-label', E.name(s));
        cells.set(s, el);
      });
    }
    const place = (s) => { const i = [...board.children].indexOf(cells.get(s)); return [i & 7, i >> 3]; };

    const scores = () => { try { return { won: 0, lost: 0, drawn: 0, ...JSON.parse(localStorage.getItem(SCORE_KEY) || '{}') }; } catch { return { won: 0, lost: 0, drawn: 0 }; } };
    const record = (k) => { const s = scores(); s[k]++; try { localStorage.setItem(SCORE_KEY, JSON.stringify(s)); } catch {} showTally(); };
    const showTally = () => { const s = scores(); tally.textContent = `Won ${s.won} · Lost ${s.lost} · Drawn ${s.drawn}`; };
    const yourTurn = () => !result && !thinking && !promoOpen && pos.w === youWhite;

    function replay(list) {
      pos = E.fromFEN(startFen); moves = []; sans = []; keys = [E.key(pos)];
      for (const u of list) { const m = E.parse(pos, u); if (!m) break; sans.push(E.san(pos, m)); E.make(pos, m); moves.push(u); keys.push(E.key(pos)); }
    }
    function newGame() {
      game++; thinking = false; result = null; sel = null; targets = [];
      youWhite = side === 'alternate' ? nextWhite : side === 'white';
      nextWhite = !youWhite;
      startFen = START; replay([]);
      wrap.querySelector('.bd-over')?.remove();
      layout(); render(); showTally();
      sv.fresh();
      if (pos.w !== youWhite) cpuTurn();
    }

    function render(anim) {
      const st = E.status(pos, keys);
      const last = moves.length ? [E.square(moves.at(-1).slice(0, 2)), E.square(moves.at(-1).slice(2, 4))] : [];
      const kingSq = st.check ? pos.kings[pos.w ? 0 : 1] : 0;
      for (const [s, el] of cells) {
        const p = pos.b[s];
        el.classList.toggle('last', last.includes(s));
        el.classList.toggle('check', s === kingSq);
        el.classList.toggle('sel', s === sel);
        el.classList.toggle('can', targets.includes(s));
        el.classList.toggle('take', !!p && targets.includes(s));
        const code = p ? codeOf(p) : '';
        if (el.dataset.pc !== code) {
          el.dataset.pc = code;
          el.querySelector('.bd-pc')?.remove();
          if (code) el.prepend(h('div', { class: 'bd-pc', html: pieceSvg(code) }));
        }
        el.querySelector('.bd-pc')?.classList.remove('lifted');
        const [col, row] = place(s);
        el.querySelector('.bd-coord')?.remove();
        if (row === 7 || col === 0) el.append(h('span', { class: 'bd-coord' }, h('i', {}, col === 0 ? String(8 - (((s - 21) / 10) | 0)) : ''), h('b', {}, row === 7 ? 'abcdefgh'[(s - 21) % 10] : '')));
      }
      if (anim) slide(anim.from, anim.to);
      const lastSan = sans.at(-1) ? label(sans.length - 1) : '';
      if (result) { statusEl.textContent = result.text; subEl.textContent = lastSan && `Last move ${lastSan}`; }
      else if (thinking) { statusEl.textContent = 'Computer is thinking…'; subEl.textContent = lastSan && `You played ${lastSan}`; }
      else if (pos.w === youWhite) { statusEl.textContent = st.check ? 'Check! Your move' : 'Your move'; subEl.textContent = lastSan ? `Computer played ${lastSan}` : `You play ${youWhite ? 'White' : 'Black'}`; }
      else { statusEl.textContent = 'Computer’s move'; subEl.textContent = lastSan; }
      undoBtn.disabled = !moves.some((_, i) => mine(i)) || !!promoOpen;
      renderTaken(); renderList();
    }
    // Was ply i (0-based) yours? label(i): "12. Nf3" for White's move, "12… Nf6" for Black's.
    const startsWhite = () => startFen.split(' ')[1] !== 'b';
    const label = (i) => { const k = i + (startsWhite() ? 0 : 1); return `${(k >> 1) + 1}${k & 1 ? '…' : '.'} ${sans[i]}`; };
    const mine = (i) => ((i % 2 === 0) === startsWhite()) === youWhite;
    function slide(from, to) {
      const pc = cells.get(to)?.querySelector('.bd-pc');
      if (!pc) return;
      const [c0, r0] = place(from), [c1, r1] = place(to);
      pc.style.transition = 'none';
      pc.style.transform = `translate(${(c0 - c1) * 100 / 0.88}%, ${(r0 - r1) * 100 / 0.88}%)`;
      pc.style.zIndex = 3;
      void pc.offsetWidth;
      pc.style.transition = '';
      pc.style.transform = '';
      setTimeout(() => { pc.style.zIndex = ''; }, 220);
    }
    function renderTaken() {
      const counts = { 1: { ...FULL_SET }, [-1]: { ...FULL_SET } };
      let white = 0, black = 0;
      for (const s of cells.keys()) { const p = pos.b[s]; if (p && Math.abs(p) < 6) { counts[Math.sign(p)][Math.abs(p)]--; } }
      const row = (sg) => { // pieces of colour sg that are gone
        const out = [];
        for (const t of [5, 4, 3, 2, 1]) for (let i = 0; i < Math.max(0, counts[sg][t]); i++) out.push(h('span', { class: 'chs-mini', html: pieceSvg(codeOf(sg * t)) }));
        return out;
      };
      const VAL = [0, 1, 3, 3, 5, 9];
      for (const s of cells.keys()) { const p = pos.b[s]; if (p > 0) white += VAL[p] || 0; else if (p < 0) black += VAL[-p] || 0; }
      const yourLead = youWhite ? white - black : black - white;
      const you = youWhite ? 1 : -1;
      topTaken.replaceChildren(...row(you), yourLead < 0 ? h('small', {}, `+${-yourLead}`) : '');     // the computer's captures: your pieces
      bottomTaken.replaceChildren(...row(-you), yourLead > 0 ? h('small', {}, `+${yourLead}`) : '');
    }
    function renderList() {
      const offset = startsWhite() ? 0 : 1, rows = [];
      for (let i = 0; i < sans.length + offset; i += 2) {
        const a = i - offset, b = a + 1;
        rows.push(h('li', {}, h('span', { class: a === sans.length - 1 ? 'now' : '' }, a >= 0 ? sans[a] : '…'), h('span', { class: b === sans.length - 1 ? 'now' : '' }, sans[b] || '')));
      }
      list.replaceChildren(...rows);
      list.scrollTop = list.scrollHeight;
    }

    function apply(m, anim = true) {
      const from = E.mFrom(m), to = E.mTo(m), capture = E.mFlags(m) & 1;
      sans.push(E.san(pos, m)); E.make(pos, m); moves.push(E.uci(m)); keys.push(E.key(pos));
      sel = null; targets = [];
      beep(capture ? 330 : 520, 0.04, 'triangle', 0.03);
      afterMove(anim ? { from, to } : null);
    }
    function afterMove(anim) {
      const st = E.status(pos, keys);
      if (st.over) {
        const youWon = st.over === 'checkmate' && (st.winner === 'w') === youWhite;
        result = { text: st.over === 'checkmate' ? (youWon ? 'Checkmate. You win!' : 'Checkmate. The computer wins') : RESULT_TEXT[st.over] };
        record(st.over === 'checkmate' ? (youWon ? 'won' : 'lost') : 'drawn');
        if (youWon) { beep(880, 0.3, 'triangle', 0.05); notify('Chess', `You beat the computer on ${level}.`, 'trophy'); }
        else if (st.over === 'checkmate') beep(160, 0.3, 'sawtooth', 0.05);
        render(anim);
        showOver();
      } else render(anim);
      sv.touch();
      if (!result && pos.w !== youWhite) cpuTurn();
    }
    function showOver() {
      wrap.querySelector('.bd-over')?.remove();
      const over = h('div', { class: 'bd-over' }, papertop.gameMessage(result.text),
        h('div', { class: 'bd-over-row' },
          h('button', { class: 'btn', onclick: () => over.remove() }, 'See the board'),
          h('button', { class: 'btn primary', onclick: () => newGame() }, 'New game')));
      wrap.append(over);
    }
    function cpuTurn() {
      if (thinking) return;
      thinking = true; render();
      const mine = game;
      const opts = LEVELS[level];
      setTimeout(() => {
        if (mine !== game) return;
        think(E.toFEN(pos), keys.slice(0, -1), opts).then((r) => {
          if (mine !== game) return; // a new game, a take-back or a loaded save replaced this position
          thinking = false;
          const m = r && r.move && E.parse(pos, r.move);
          if (m) apply(m); else render();
        });
      }, 250);
    }
    function undo() {
      if (!moves.some((_, i) => mine(i))) return;
      game++; thinking = false; result = null; sel = null; targets = [];
      wrap.querySelector('.bd-over')?.remove();
      const kept = moves.slice();
      // Take back to just before your last move.
      let i = kept.length - 1;
      while (i >= 0 && !mine(i)) i--;
      replay(kept.slice(0, i));
      render(); sv.touch();
      if (pos.w !== youWhite) cpuTurn();
    }

    // Selecting and moving: tap a piece then a square, or drag it.
    function select(s) {
      sel = s;
      targets = s ? E.legal(pos).filter((m) => E.mFrom(m) === s).map(E.mTo) : [];
      render();
    }
    const isMine = (s) => { const p = pos.b[s]; return p && (p > 0) === youWhite; };
    function tryMove(from, to, dragged) {
      const options = E.legal(pos).filter((m) => E.mFrom(m) === from && E.mTo(m) === to);
      if (!options.length) return false;
      if (options.length > 1) { choosePromotion(options, dragged); return true; }
      apply(options[0], !dragged);
      return true;
    }
    function choosePromotion(options, dragged) {
      promoOpen = true;
      const white = youWhite;
      const pick = h('div', { class: 'bd-promo' }, h('div', { class: 'bd-promo-card' },
        h('small', {}, 'Promote to'),
        h('div', { class: 'bd-promo-row' }, [5, 4, 3, 2].map((t) => h('button', { class: 'bd-promo-btn', 'aria-label': ['', '', 'Knight', 'Bishop', 'Rook', 'Queen'][t], html: pieceSvg(codeOf(white ? t : -t)),
          onclick: () => { pick.remove(); promoOpen = false; apply(options.find((m) => E.mPromo(m) === t), !dragged); } }))),
        h('button', { class: 'btn', onclick: () => { pick.remove(); promoOpen = false; select(null); } }, 'Cancel')));
      wrap.append(pick);
      render();
    }
    const squareAt = (x, y) => document.elementFromPoint(x, y)?.closest('.chs-board .bd-sq');
    board.addEventListener('pointerdown', (e) => {
      const el = e.target.closest('.bd-sq');
      if (!el || e.button > 0 || !yourTurn()) return;
      e.preventDefault();
      const s = +el.dataset.sq;
      if (sel && targets.includes(s)) { tryMove(sel, s, false); return; }
      if (!isMine(s)) { select(null); return; }
      const wasSel = sel === s;
      select(s);
      drag = { s, x: e.clientX, y: e.clientY, wasSel, ghost: null };
      board.setPointerCapture(e.pointerId);
    });
    board.addEventListener('pointermove', (e) => {
      if (!drag) return;
      if (!drag.ghost) {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
        const pc = cells.get(drag.s).querySelector('.bd-pc'), size = cells.get(drag.s).getBoundingClientRect().width;
        drag.ghost = h('div', { class: 'bd-ghost', html: pc.innerHTML, style: { width: size + 'px', height: size + 'px' } });
        document.body.append(drag.ghost);
        pc.classList.add('lifted');
      }
      drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px';
      for (const el of cells.values()) el.classList.toggle('over', false);
      const over = squareAt(e.clientX, e.clientY);
      if (over && targets.includes(+over.dataset.sq)) over.classList.add('over');
    });
    const endDrag = (e, cancel) => {
      if (!drag) return;
      const d = drag;
      drag = null;
      for (const el of cells.values()) el.classList.remove('over');
      if (d.ghost) {
        d.ghost.remove();
        const over = !cancel && squareAt(e.clientX, e.clientY);
        if (!(over && targets.includes(+over.dataset.sq) && tryMove(d.s, +over.dataset.sq, true))) render();
      } else if (d.wasSel) select(null);
    };
    board.addEventListener('pointerup', (e) => endDrag(e, false));
    board.addEventListener('pointercancel', (e) => endDrag(e, true));
    win.on('close', () => { game++; drag?.ghost?.remove(); });

    layout();
    newGame();
  },
});
})();