(() => {
const { h, icon, esc, menuAt, contextMenu } = papertop;

// Whiteboard: diagrams and mind maps on an endless sheet of graph paper. Shapes (boxes, ellipses,
// diamonds, pills, parallelograms, cylinders, sticky notes, free text) carry a centred text label;
// connectors join them port to port (the sides and, for boxes, the corners) and re-route as shapes
// move: elbow (the default), straight or curved, with arrowheads and an optional label. A board is a
// .board file (JSON { "papertop-board": 2, items, view }); version 1 arrows load as straight connectors.
// The File menu, saving and the unsaved-changes guard come from papertop.office.document, like Write.
// Items are drawn as SVG in world coordinates; the view (pan and zoom) is a transform on top.
const MIME = 'application/x-papertop-board';
const VERSION = 2;
const GRID = 32, SNAP = 16, ZMIN = 0.1, ZMAX = 4, STUB = 20;
const INK = '#1C1A17';
const FILLS = [['None', null], ['Yellow', '#FFE27A'], ['Peach', '#FFD2B8'], ['Pink', '#F4B8D8'], ['Lilac', '#D9CCFF'], ['Blue', '#BFE0FF'], ['Mint', '#C4F1D8'], ['Apricot', '#FFA36B'], ['Paper', '#FBF9F5']];
const LINES = [['Ink', 'ink'], ['Orange', '#E0621C'], ['Red', '#D6453D'], ['Blue', '#2F6FD0'], ['Green', '#2E9E5B'], ['Purple', '#7A5AE0']];
// The shape tool's kinds: [type, icon, name, key]
const KINDS = [['rect', 'square', 'Rectangle', 'r'], ['round', 'rectangle', 'Rounded rectangle', ''], ['ellipse', 'circle', 'Ellipse', 'o'], ['diamond', 'diamond', 'Diamond (decision)', 'd'],
  ['pill', 'pill', 'Pill (start or end)', ''], ['data', 'parallelogram', 'Parallelogram (input or output)', ''], ['db', 'cylinder', 'Cylinder (database)', '']];
const KIND = new Set(KINDS.map((k) => k[0]));
const TOOLS = [['select', 'cursor', 'Select (V)', 'v'], ['hand', 'hand', 'Pan (H or hold Space)', 'h'], ['note', 'note-blank', 'Sticky note (N)', 'n'], ['text', 'text-t', 'Text (T)', 't'],
  ['shape', 'square', 'Shapes (R, O, D)', ''], ['line', 'flow-arrow', 'Connector (C)', 'c'], ['pen', 'scribble', 'Pen (P)', 'p']];
const KEYS = { v: 'select', h: 'hand', n: 'note', t: 'text', r: 'rect', o: 'ellipse', d: 'diamond', c: 'line', a: 'line', p: 'pen' };
const SIZES = { note: [160, 160], rect: [160, 80], round: [160, 80], ellipse: [144, 96], diamond: [160, 112], pill: [160, 64], data: [176, 80], db: [128, 112], text: [224, 32] };
const SHAPES = new Set([...KIND, 'note', 'text']); // what holds a label, resizes, and takes connectors
const BOXY = new Set(['rect', 'round', 'note']); // these also have corner ports
const ROUTES = [['elbow', 'Elbow', 'arrow-bend-down-right'], ['straight', 'Straight', 'line-segment'], ['curve', 'Curved', 'bezier-curve']];
const HEADS = [['end', 'At the end'], ['start', 'At the start'], ['both', 'At both ends'], ['none', 'None']];
const FONT = 'Manrope, system-ui, -apple-system, Segoe UI, sans-serif';
let clipboard = null; // shared by every whiteboard window
let seq = 0;
const uid = () => Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 5);
const clone = (x) => JSON.parse(JSON.stringify(x));
const snapTo = (v, on) => (on ? Math.round(v / SNAP) * SNAP : v);
const r1 = (v) => Math.round(v * 10) / 10;

/* ---------- text ---------- */
let measure = null;
function textWidth(s, size) {
  if (measure === null) { try { measure = document.createElement('canvas').getContext('2d') || false; } catch { measure = false; } }
  if (!measure) return s.length * size * 0.56;
  measure.font = `600 ${size}px ${FONT}`;
  return measure.measureText(s).width;
}
// Lines of `text` that fit `width` at `size` (long words break across lines).
function wrap(text, width, size) {
  const out = [];
  for (const para of String(text || '').split('\n')) {
    let line = '';
    for (const word of para.split(/ +/)) {
      const test = line ? `${line} ${word}` : word;
      if (textWidth(test, size) <= width || !line) line = test;
      else { out.push(line); line = word; }
      while (textWidth(line, size) > width && line.length > 1) {
        let cut = line.length - 1;
        while (cut > 1 && textWidth(line.slice(0, cut), size) > width) cut--;
        out.push(line.slice(0, cut)); line = line.slice(cut);
      }
    }
    out.push(line);
  }
  return out;
}
const lineH = (size) => Math.round(size * 1.3);
const fontSize = (it) => it.size || (it.type === 'note' ? 17 : it.type === 'text' ? 18 : it.type === 'line' ? 14 : 16);
const skewOf = (it) => Math.min(it.w * 0.18, 24);
const capOf = (it) => Math.min(14, it.h * 0.15);
// The box a shape's label wraps and centres in.
function textBox(it) {
  const { x, y, w, h: hh } = it;
  let b;
  if (it.type === 'text') b = { x: x + 4, y: y + 4, w: w - 8, h: hh - 8 };
  else if (it.type === 'ellipse') b = { x: x + w * 0.15 + 4, y: y + hh * 0.15 + 2, w: w * 0.7 - 8, h: hh * 0.7 - 4 };
  else if (it.type === 'diamond') b = { x: x + w * 0.25 + 2, y: y + hh * 0.25, w: w * 0.5 - 4, h: hh * 0.5 };
  else if (it.type === 'pill') { const r = Math.min(hh, w) / 2; b = { x: x + r * 0.6 + 6, y: y + 6, w: w - r * 1.2 - 12, h: hh - 12 }; }
  else if (it.type === 'data') { const s = skewOf(it); b = { x: x + s * 0.6 + 10, y: y + 8, w: w - s * 1.2 - 20, h: hh - 16 }; }
  else if (it.type === 'db') { const c = capOf(it); b = { x: x + 10, y: y + c * 2 + 4, w: w - 20, h: hh - c * 3 - 8 }; }
  else b = { x: x + 12, y: y + 10, w: w - 24, h: hh - 20 };
  return { x: b.x, y: b.y, w: Math.max(12, b.w), h: Math.max(8, b.h) };
}
// How tall a shape needs to be for its label (at its current width).
function needed(it) {
  const lines = wrap(it.text, textBox(it).w, fontSize(it)).length, th = lines * lineH(fontSize(it));
  if (it.type === 'text') return th + 8;
  let hh = it.h;
  for (let i = 0; i < 400 && textBox({ ...it, h: hh }).h < th; i++) hh += 4;
  return hh;
}

/* ---------- geometry ---------- */
const center = (it) => ({ x: it.x + it.w / 2, y: it.y + it.h / 2 });
const intersects = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inflate = (b, d) => ({ x: b.x - d, y: b.y - d, w: b.w + 2 * d, h: b.h + 2 * d });
const DIRS = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0], ne: [1, -1], nw: [-1, -1], se: [1, 1], sw: [-1, 1] };
const OPPOSITE = { n: 's', s: 'n', e: 'w', w: 'e', ne: 'sw', sw: 'ne', nw: 'se', se: 'nw' };
const portsOf = (it) => (BOXY.has(it.type) ? ['n', 'e', 's', 'w', 'nw', 'ne', 'se', 'sw'] : ['n', 'e', 's', 'w']);
function portPoint(it, port) {
  const { x, y, w, h: hh } = it, cx = x + w / 2, cy = y + hh / 2;
  const at = { n: [cx, y], s: [cx, y + hh], e: [x + w, cy], w: [x, cy], nw: [x, y], ne: [x + w, y], sw: [x, y + hh], se: [x + w, y + hh] }[port];
  if (!at) return { x: cx, y: cy };
  let [px, py] = at;
  if (port.length === 2) { // corners sit on the rounded corner, not the empty square past it
    const r = it.type === 'round' ? Math.min(14, hh / 3) : it.type === 'note' ? 6 : 2, k = r * 0.29;
    px += port.includes('w') ? k : -k; py += port.includes('n') ? k : -k;
  }
  if (it.type === 'data' && (port === 'e' || port === 'w')) px += (port === 'e' ? -1 : 1) * skewOf(it) / 2;
  return { x: px, y: py };
}
// The side facing `to`, for a connector end left to choose ('auto').
function autoPort(it, to) {
  const c = center(it), dx = to.x - c.x, dy = to.y - c.y;
  return Math.abs(dx) / Math.max(1, it.w) > Math.abs(dy) / Math.max(1, it.h) ? (dx > 0 ? 'e' : 'w') : (dy > 0 ? 's' : 'n');
}
// The way a connector leaves a port: straight out of a side; out of a corner along the axis nearer the other end.
function portDir(port, p, to) {
  if (port.length === 1) return DIRS[port];
  const [sx, sy] = DIRS[port], dx = to.x - p.x, dy = to.y - p.y;
  return Math.abs(dx) >= Math.abs(dy) ? [sx, 0] : [0, sy];
}
// Where a line from the shape's centre toward `to` leaves the shape.
function edgePoint(s, to) {
  const c = center(s), dx = to.x - c.x, dy = to.y - c.y, hw = s.w / 2, hh = s.h / 2;
  if (!dx && !dy) return c;
  const t = s.type === 'ellipse' ? 1 / Math.hypot(dx / hw, dy / hh)
    : s.type === 'diamond' ? 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh)
      : Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
  return { x: c.x + dx * t, y: c.y + dy * t };
}
const shapeOf = (e, items) => (e && e.id ? items.find((x) => x.id === e.id && SHAPES.has(x.type)) : null);
// A connector's two ends: { x, y, d (the way out, or null), s (its shape) }.
function endsOf(line, items) {
  const sa = shapeOf(line.from, items), sb = shapeOf(line.to, items);
  const ca = sa ? center(sa) : line.from, cb = sb ? center(sb) : line.to;
  const route = line.route || 'elbow';
  const end = (s, e, toward) => {
    if (!s) return { x: e.x, y: e.y, d: null, s: null };
    let port = e.port || 'auto';
    if (port === 'auto' && route === 'straight') {
      const p = edgePoint(s, toward), c = center(s), l = Math.hypot(p.x - c.x, p.y - c.y) || 1;
      return { x: p.x, y: p.y, d: [(p.x - c.x) / l, (p.y - c.y) / l], s };
    }
    if (port === 'auto') port = autoPort(s, toward);
    const p = portPoint(s, port);
    return { x: p.x, y: p.y, d: portDir(port, p, toward), s, port };
  };
  return [end(sa, line.from, cb), end(sb, line.to, ca)];
}
// Does an axis-aligned segment cross the inside of a box?
function crosses(a, b, r) {
  if (a.y === b.y) return a.y > r.y && a.y < r.y + r.h && Math.max(a.x, b.x) > r.x && Math.min(a.x, b.x) < r.x + r.w;
  if (a.x === b.x) return a.x > r.x && a.x < r.x + r.w && Math.max(a.y, b.y) > r.y && Math.min(a.y, b.y) < r.y + r.h;
  return false;
}
// Drop repeated points and the middle of straight runs.
function tidy(pts) {
  const out = [];
  for (const p of pts) {
    const q = { x: r1(p.x), y: r1(p.y) };
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - q.x) < 0.05 && Math.abs(last.y - q.y) < 0.05) continue;
    out.push(q);
  }
  for (let i = out.length - 2; i >= 1; i--) {
    const a = out[i - 1], b = out[i], c = out[i + 1];
    if ((a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y)) out.splice(i, 1);
  }
  return out;
}
// An elbow route: out of each port a short stub, then the orthogonal path between the stubs that is
// shortest, bends least, and doesn't cross either shape or double back into it.
function elbow(A, B) {
  // ports facing each other across a narrow gap share it, so the stubs don't overlap
  let stub = STUB;
  const ahead = (P, Q) => (P.d ? P.d[0] * (Q.x - P.x) + P.d[1] * (Q.y - P.y) : Infinity);
  const ga = ahead(A, B), gb = ahead(B, A);
  if (ga > 0 && gb > 0) stub = Math.max(2, Math.min(STUB, ga / 2, gb / 2));
  const S = A.d ? { x: A.x + A.d[0] * stub, y: A.y + A.d[1] * stub } : { x: A.x, y: A.y };
  const E = B.d ? { x: B.x + B.d[0] * stub, y: B.y + B.d[1] * stub } : { x: B.x, y: B.y };
  const boxes = [A.s, B.s].filter(Boolean).map((s) => inflate(s, stub - 2));
  const xs = new Set([(S.x + E.x) / 2]), ys = new Set([(S.y + E.y) / 2]);
  for (const b of boxes) { xs.add(b.x - 2); xs.add(b.x + b.w + 2); ys.add(b.y - 2); ys.add(b.y + b.h + 2); }
  const cands = [[S, { x: E.x, y: S.y }, E], [S, { x: S.x, y: E.y }, E]];
  for (const x of xs) cands.push([S, { x, y: S.y }, { x, y: E.y }, E]);
  for (const y of ys) cands.push([S, { x: S.x, y }, { x: E.x, y }, E]);
  let best = null, bestScore = Infinity;
  for (const c of cands) {
    const pts = tidy(c);
    let len = 0, hits = 0, back = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      len += Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
      for (const r of boxes) if (crosses(a, b, r)) hits++;
    }
    const dirOf = (a, b) => [Math.sign(b.x - a.x), Math.sign(b.y - a.y)];
    if (pts.length > 1 && A.d) { const [dx, dy] = dirOf(pts[0], pts[1]); if (dx * A.d[0] + dy * A.d[1] < 0) back++; }
    if (pts.length > 1 && B.d) { const [dx, dy] = dirOf(pts[pts.length - 2], pts[pts.length - 1]); if (dx * B.d[0] + dy * B.d[1] > 0) back++; }
    const score = len + (pts.length - 2) * 24 + hits * 5000 + back * 2000;
    if (score < bestScore) { bestScore = score; best = pts; }
  }
  return tidy([A, ...best, B]);
}
// A connector's path: { pts, curve: [c1, c2] | null }.
function routeOf(line, items) {
  const [A, B] = endsOf(line, items);
  const route = line.route || 'elbow';
  if (route === 'straight') return { pts: [A, B], curve: null, A, B };
  if (route === 'curve') {
    const k = Math.max(30, Math.hypot(B.x - A.x, B.y - A.y) * 0.4);
    const c1 = A.d ? { x: A.x + A.d[0] * k, y: A.y + A.d[1] * k } : { x: A.x, y: A.y };
    const c2 = B.d ? { x: B.x + B.d[0] * k, y: B.y + B.d[1] * k } : { x: B.x, y: B.y };
    return { pts: [A, B], curve: [c1, c2], A, B };
  }
  return { pts: elbow(A, B), curve: null, A, B };
}
const bez = (a, c1, c2, b, t) => {
  const u = 1 - t;
  return { x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x, y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y };
};
// The point half way along a connector (where its label goes).
function midOf(r) {
  if (r.curve) return bez(r.pts[0], r.curve[0], r.curve[1], r.pts[1], 0.5);
  const segs = [];
  let total = 0;
  for (let i = 1; i < r.pts.length; i++) { const l = Math.hypot(r.pts[i].x - r.pts[i - 1].x, r.pts[i].y - r.pts[i - 1].y); segs.push(l); total += l; }
  let left = total / 2;
  for (let i = 0; i < segs.length; i++) {
    if (left <= segs[i] || i === segs.length - 1) { const a = r.pts[i], b = r.pts[i + 1], t = segs[i] ? Math.min(1, left / segs[i]) : 0; return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; }
    left -= segs[i];
  }
  return r.pts[0];
}
// The SVG path of a route, elbows with a small rounding.
function pathOf(r) {
  const p = r.pts;
  if (r.curve) return `M${r1(p[0].x)} ${r1(p[0].y)}C${r1(r.curve[0].x)} ${r1(r.curve[0].y)} ${r1(r.curve[1].x)} ${r1(r.curve[1].y)} ${r1(p[1].x)} ${r1(p[1].y)}`;
  let d = `M${r1(p[0].x)} ${r1(p[0].y)}`;
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1], b = p[i], c = p[i + 1];
    const la = Math.hypot(b.x - a.x, b.y - a.y), lc = Math.hypot(c.x - b.x, c.y - b.y), rad = Math.min(8, la / 2, lc / 2);
    const s = { x: b.x - (b.x - a.x) / (la || 1) * rad, y: b.y - (b.y - a.y) / (la || 1) * rad };
    const e = { x: b.x + (c.x - b.x) / (lc || 1) * rad, y: b.y + (c.y - b.y) / (lc || 1) * rad };
    d += `L${r1(s.x)} ${r1(s.y)}Q${r1(b.x)} ${r1(b.y)} ${r1(e.x)} ${r1(e.y)}`;
  }
  const last = p[p.length - 1];
  return d + `L${r1(last.x)} ${r1(last.y)}`;
}
function bbox(it, items) {
  if (it.type === 'pen') {
    const xs = it.pts.map((p) => p[0]), ys = it.pts.map((p) => p[1]);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(1, Math.max(...xs) - x), h: Math.max(1, Math.max(...ys) - y) };
  }
  if (it.type === 'line') {
    const r = routeOf(it, items), pts = [...r.pts, ...(r.curve ? [bez(r.pts[0], r.curve[0], r.curve[1], r.pts[1], 0.25), midOf(r), bez(r.pts[0], r.curve[0], r.curve[1], r.pts[1], 0.75)] : [])];
    const x = Math.min(...pts.map((p) => p.x)), y = Math.min(...pts.map((p) => p.y));
    return { x, y, w: Math.max(1, Math.max(...pts.map((p) => p.x)) - x), h: Math.max(1, Math.max(...pts.map((p) => p.y)) - y) };
  }
  return { x: it.x, y: it.y, w: it.w, h: it.h };
}
// Ramer–Douglas–Peucker: fewer points for a pen line, same shape.
function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  let far = 0, at = 0;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((b[0] - a[0]) * (a[1] - pts[i][1]) - (a[0] - pts[i][0]) * (b[1] - a[1])) / L;
    if (d > far) { far = d; at = i; }
  }
  return far > eps ? [...simplify(pts.slice(0, at + 1), eps).slice(0, -1), ...simplify(pts.slice(at), eps)] : [a, b];
}
function penPath(pts) {
  if (pts.length === 1) return `M${r1(pts[0][0])} ${r1(pts[0][1])}l0.01 0`;
  let d = `M${r1(pts[0][0])} ${r1(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
    d += `Q${r1(pts[i][0])} ${r1(pts[i][1])} ${r1(mx)} ${r1(my)}`;
  }
  const last = pts[pts.length - 1];
  return d + `L${r1(last[0])} ${r1(last[1])}`;
}
function head(from, to, size) {
  const a = Math.atan2(to.y - from.y, to.x - from.x), s = 0.45;
  const p = (ang) => `${r1(to.x - size * Math.cos(ang))},${r1(to.y - size * Math.sin(ang))}`;
  return `${r1(to.x)},${r1(to.y)} ${p(a - s)} ${p(a + s)}`;
}
// Version 1 boards: arrows become straight connectors (ends on a shape pick their side), and the
// rectangle, which was drawn rounded, becomes the rounded rectangle.
function migrate(d) {
  const v = +(d['papertop-board'] ?? d['osos-board']) || 1; // osos-board: saved before the name Papertop
  return (d.items || []).filter((it) => it && it.id && it.type).map((it) => {
    if (it.type === 'arrow') {
      const end = (q) => (q && q.id ? { id: q.id, port: 'auto' } : { x: +q?.x || 0, y: +q?.y || 0 });
      const l = { id: it.id, type: 'line', from: end(it.a), to: end(it.b), route: 'straight', heads: it.heads || 'end' };
      if (it.stroke) l.stroke = it.stroke;
      if (it.dash) l.dash = true;
      return l;
    }
    if (v < 2 && it.type === 'rect') return { ...it, type: 'round' };
    return it;
  });
}

/* ---------- drawing ---------- */
// The SVG for the items. `pal` resolves colours: on screen they follow the theme (CSS variables);
// in an export they're fixed, in the light look.
const SCREEN = { ink: 'var(--line)', edge: 'var(--tile-edge)', text: 'var(--text)', paper: 'var(--surface)' };
const EXPORT = { ink: INK, edge: INK, text: INK, paper: '#FBF9F5' };
function labelLines(it) { return wrap(it.label, 160, fontSize(it)); }
function itemsSVG(items, pal, { skipText = null, hit = false } = {}) {
  const line = (c) => (!c || c === 'ink' ? pal.ink : c);
  const textSVG = (it, color) => {
    if (!it.text || it.id === skipText) return '';
    const size = fontSize(it), lh = lineH(size), b = textBox(it), lines = wrap(it.text, b.w, size);
    const left = it.type === 'text';
    const x = left ? b.x : b.x + b.w / 2;
    const top = left ? b.y : b.y + (b.h - lines.length * lh) / 2;
    return `<text x="${r1(x)}" y="${r1(top)}" font-size="${size}" font-weight="600" text-anchor="${left ? 'start' : 'middle'}" style="fill:${color}">${
      lines.map((l, i) => `<tspan x="${r1(x)}" dy="${i ? lh : Math.round(size * 0.95 + (lh - size) / 2)}">${esc(l) || ' '}</tspan>`).join('')}</text>`;
  };
  const dash = (it) => (it.dash ? ' stroke-dasharray="7 6"' : '');
  return items.map((it) => {
    const g = (inner) => `<g${hit ? ` data-id="${it.id}"` : ''}>${inner}</g>`;
    const all = hit ? ' pointer-events="all"' : '';
    if (it.type === 'note') return g(`<rect x="${r1(it.x + 3)}" y="${r1(it.y + 3)}" width="${r1(it.w)}" height="${r1(it.h)}" rx="6" style="fill:${pal.edge}"/>`
      + `<rect x="${r1(it.x)}" y="${r1(it.y)}" width="${r1(it.w)}" height="${r1(it.h)}" rx="6" stroke-width="1.5" style="fill:${it.fill || '#FFE27A'};stroke:${pal.edge}"/>` + textSVG(it, INK));
    if (it.type === 'text') return g(`<rect x="${r1(it.x)}" y="${r1(it.y)}" width="${r1(it.w)}" height="${r1(it.h)}" fill="none" stroke="none"${all}/>` + textSVG(it, it.stroke && it.stroke !== 'ink' ? it.stroke : pal.text));
    if (KIND.has(it.type)) {
      const fill = it.fill || 'none', stroke = line(it.stroke), textColor = it.fill ? INK : (it.stroke && it.stroke !== 'ink' ? it.stroke : pal.text);
      const st = `stroke-width="2" stroke-linejoin="round"${dash(it)}${all} style="fill:${fill};stroke:${stroke}"`;
      const { x, y, w, h: hh } = it, cx = x + w / 2, cy = y + hh / 2;
      let body = '';
      if (it.type === 'rect') body = `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(hh)}" rx="2" ${st}/>`;
      else if (it.type === 'round') body = `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(hh)}" rx="${r1(Math.min(14, hh / 3))}" ${st}/>`;
      else if (it.type === 'pill') body = `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(hh)}" rx="${r1(Math.min(w, hh) / 2)}" ${st}/>`;
      else if (it.type === 'ellipse') body = `<ellipse cx="${r1(cx)}" cy="${r1(cy)}" rx="${r1(w / 2)}" ry="${r1(hh / 2)}" ${st}/>`;
      else if (it.type === 'diamond') body = `<polygon points="${r1(cx)},${r1(y)} ${r1(x + w)},${r1(cy)} ${r1(cx)},${r1(y + hh)} ${r1(x)},${r1(cy)}" ${st}/>`;
      else if (it.type === 'data') { const s = skewOf(it); body = `<polygon points="${r1(x + s)},${r1(y)} ${r1(x + w)},${r1(y)} ${r1(x + w - s)},${r1(y + hh)} ${r1(x)},${r1(y + hh)}" ${st}/>`; }
      else if (it.type === 'db') {
        const c = capOf(it), rx = r1(w / 2);
        body = `<path d="M${r1(x)} ${r1(y + c)}V${r1(y + hh - c)}A${rx} ${r1(c)} 0 0 0 ${r1(x + w)} ${r1(y + hh - c)}V${r1(y + c)}" ${st}/>`
          + `<ellipse cx="${r1(cx)}" cy="${r1(y + c)}" rx="${rx}" ry="${r1(c)}" ${st}/>`;
      }
      return g(body + textSVG(it, textColor));
    }
    if (it.type === 'line') {
      const r = routeOf(it, items), c = line(it.stroke), d = pathOf(r), p = r.pts;
      const hitPath = hit ? `<path d="${d}" stroke-width="14" stroke="transparent" fill="none" pointer-events="stroke"/>` : '';
      const heads = it.heads || 'end';
      const endFrom = r.curve ? (Math.hypot(r.curve[1].x - p[1].x, r.curve[1].y - p[1].y) > 1 ? r.curve[1] : p[0]) : p[p.length - 2];
      const startFrom = r.curve ? (Math.hypot(r.curve[0].x - p[0].x, r.curve[0].y - p[0].y) > 1 ? r.curve[0] : p[p.length - 1]) : p[1];
      const tip = (from, to) => `<polygon points="${head(from, to, 12)}" stroke-width="1.5" stroke-linejoin="round" style="fill:${c};stroke:${c}"/>`;
      const tips = (heads === 'end' || heads === 'both' ? tip(endFrom, p[p.length - 1]) : '') + (heads === 'start' || heads === 'both' ? tip(startFrom, p[0]) : '');
      let label = '';
      if (it.label && it.id !== skipText) {
        const m = midOf(r), size = fontSize(it), lh = lineH(size), lines = labelLines(it);
        const w = Math.max(...lines.map((l) => textWidth(l, size))) + 12, hh = lines.length * lh + 6;
        label = `<rect x="${r1(m.x - w / 2)}" y="${r1(m.y - hh / 2)}" width="${r1(w)}" height="${r1(hh)}" rx="4" style="fill:${pal.paper}"${all}/>`
          + `<text x="${r1(m.x)}" y="${r1(m.y - hh / 2 + 3)}" font-size="${size}" font-weight="600" text-anchor="middle" style="fill:${c === pal.ink ? pal.text : c}">${
            lines.map((l, i) => `<tspan x="${r1(m.x)}" dy="${i ? lh : Math.round(size * 0.95 + (lh - size) / 2)}">${esc(l) || ' '}</tspan>`).join('')}</text>`;
      }
      return g(`${hitPath}<path d="${d}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"${dash(it)} fill="none" style="stroke:${c}"/>${tips}${label}`);
    }
    if (it.type === 'pen') {
      const d = penPath(it.pts), c = line(it.stroke);
      const hitPath = hit ? `<path d="${d}" stroke-width="${Math.max(14, (it.width || 3) + 10)}" stroke="transparent" fill="none" stroke-linecap="round" pointer-events="stroke"/>` : '';
      return g(`${hitPath}<path d="${d}" stroke-width="${it.width || 3}" stroke-linecap="round" stroke-linejoin="round" fill="none" style="stroke:${c}"/>`);
    }
    return '';
  }).join('');
}
// A standalone SVG of the whole board (for export and printing): light paper, fixed colours.
function boardSVG(items, grid = true) {
  const boxes = items.map((it) => bbox(it, items));
  const x0 = Math.min(...boxes.map((b) => b.x)) - 40, y0 = Math.min(...boxes.map((b) => b.y)) - 40;
  const w = Math.max(...boxes.map((b) => b.x + b.w)) + 40 - x0, hh = Math.max(...boxes.map((b) => b.y + b.h)) + 40 - y0;
  const gx = ((x0 % GRID) + GRID) % GRID, gy = ((y0 % GRID) + GRID) % GRID;
  const pattern = grid ? `<defs><pattern id="g" width="${GRID}" height="${GRID}" patternUnits="userSpaceOnUse" x="${r1(-gx)}" y="${r1(-gy)}"><path d="M${GRID} 0H0V${GRID}" fill="none" stroke="#1C1A17" stroke-opacity="0.08" stroke-width="1"/></pattern></defs>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(w)}" height="${Math.ceil(hh)}" viewBox="${r1(x0)} ${r1(y0)} ${Math.ceil(w)} ${Math.ceil(hh)}" font-family="${FONT}">`
    + `${pattern}<rect x="${r1(x0)}" y="${r1(y0)}" width="${Math.ceil(w)}" height="${Math.ceil(hh)}" fill="#FBF9F5"/>${grid ? `<rect x="${r1(x0)}" y="${r1(y0)}" width="${Math.ceil(w)}" height="${Math.ceil(hh)}" fill="url(#g)"/>` : ''}`
    + itemsSVG(items, EXPORT) + '</svg>';
}
function boardPNG(items) {
  const svg = boardSVG(items);
  const m = svg.match(/width="(\d+)" height="(\d+)"/), w = +m[1], hh = +m[2];
  const scale = Math.min(2, 8000 / Math.max(w, hh));
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = Math.round(w * scale); c.height = Math.round(hh * scale);
      const ctx = c.getContext('2d');
      ctx.scale(scale, scale); ctx.drawImage(img, 0, 0, w, hh);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('The picture couldn’t be made.'))), 'image/png');
    };
    img.onerror = () => reject(new Error('The picture couldn’t be made.'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}

papertop.registerApp({
  launch(win, args) {
    let items = [], view = { x: 0, y: 0, z: 1 }, tool = 'select', sel = new Set(), drag = null, editing = null, hover = null;
    let snap = true, stroke = 'ink', dashed = false, spaceDown = false, pasteN = 0, lastKind = 'rect';
    const lineStyle = { route: 'elbow', heads: 'end' }; // what new connectors get
    const fills = { note: '#FFE27A', shape: null }; // what new notes and new shapes are filled with
    const history = { stack: ['[]'], at: 0 };
    const pointers = new Map();

    /* ---------- the stage ---------- */
    const world = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    const ui = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'wb-svg');
    ui.setAttribute('class', 'wb-ui');
    world.setAttribute('class', 'wb-world');
    const layer = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    world.append(layer, ui);
    svg.append(world);
    const hint = h('div', { class: 'wb-hint' }, h('strong', {}, 'An empty board'),
      h('span', {}, 'Pick a shape below and click to place it, then type. Drag from a shape’s dots to connect it; Tab adds a connected shape. Drag with two fingers, the wheel or Space to move around.'));
    const toolBtns = TOOLS.map(([id, ic, label]) => h('button', { type: 'button', class: 'wb-tool', 'data-tool': id, title: label, 'aria-label': label, 'aria-pressed': 'false',
      onclick: (e) => (id === 'shape' ? menuAt(e.currentTarget, kindItems()) : setTool(id)) }, icon(ic)));
    const shapeBtn = toolBtns.find((b) => b.dataset.tool === 'shape');
    const palette = h('div', { class: 'wb-tools', role: 'toolbar', 'aria-label': 'Tools' }, toolBtns);
    const stage = h('div', { class: 'wb-stage', tabindex: 0 }, svg, hint, palette);
    const kindItems = () => [{ header: 'Shapes' }, ...KINDS.map(([id, ic, name, k]) => ({ label: k ? `${name} (${k.toUpperCase()})` : name, icon: ic, checked: tool === id, action: () => setTool(id) }))];

    /* ---------- the toolbar ---------- */
    const later = (n, el) => { el.dataset.overflow = n; return el; };
    const tb = (ic, title, fn) => h('button', { type: 'button', class: 'btn icon', title, 'aria-label': title, onclick: fn }, icon(ic));
    const fillBtn = h('button', { type: 'button', class: 'btn icon wb-swatch-btn', title: 'Fill', 'aria-label': 'Fill', onclick: () => menuAt(fillBtn, fillItems()) }, icon('paint-bucket'), h('i', { class: 'wb-swatch' }));
    const lineBtn = h('button', { type: 'button', class: 'btn icon wb-swatch-btn', title: 'Line and connector', 'aria-label': 'Line and connector', onclick: () => menuAt(lineBtn, lineItems()) }, icon('pen-nib'), h('i', { class: 'wb-swatch' }));
    const undoBtn = later(1, tb('arrow-counter-clockwise', 'Undo (Ctrl+Z)', () => undo()));
    const redoBtn = later(1, tb('arrow-clockwise', 'Redo (Ctrl+Shift+Z)', () => redo()));
    const childBtn = later(3, tb('tree-structure', 'Add a connected shape (Tab)', () => { const it = one(); if (it) addChild(it); }));
    const dupBtn = later(2, tb('copy', 'Duplicate (Ctrl+D)', () => duplicate()));
    const orderBtn = later(2, tb('stack', 'Arrange', () => menuAt(orderBtn, orderItems())));
    const delBtn = later(1, tb('trash', 'Delete (Del)', () => remove()));
    const zoomLabel = h('span', { class: 'wb-zoom-label' }, '100%');
    const zoomBtn = h('button', { type: 'button', class: 'btn wb-zoom', title: 'Zoom', 'aria-label': 'Zoom', 'data-keep': '', onclick: () => menuAt(zoomBtn, [
      { label: 'Zoom in', icon: 'magnifying-glass-plus', action: () => zoomBy(1.25) },
      { label: 'Zoom out', icon: 'magnifying-glass-minus', action: () => zoomBy(0.8) },
      { label: 'Actual size (100%)', icon: 'frame-corners', action: () => zoomTo(1) },
      { label: 'Zoom to fit', icon: 'arrows-out', action: fitView },
      '-',
      { label: 'Snap to grid', checked: snap, action: () => { snap = !snap; } },
    ]) }, zoomLabel);

    const doc = papertop.office.document(win, {
      app: 'whiteboard', label: 'Board', ext: 'board', mime: MIME, dir: '/home/Documents', untitled: 'Untitled board',
      blank() { load({ items: [] }); },
      read(text) {
        const d = JSON.parse(text);
        if (!d || !Array.isArray(d.items)) throw new Error('This isn’t a whiteboard file.');
        if (+(d['papertop-board'] ?? d['osos-board']) > VERSION) throw new Error('This board was made by a newer version of Whiteboard.');
        load(d);
      },
      write: () => JSON.stringify({ 'papertop-board': VERSION, items, view: { x: Math.round(view.x), y: Math.round(view.y), z: +view.z.toFixed(3) } }),
      exports: [
        { label: 'PNG image', ext: 'png', mime: 'image/png', make: () => { if (!items.length) throw new Error('The board is empty.'); return boardPNG(items); } },
        { label: 'SVG image', ext: 'svg', mime: 'image/svg+xml', make: () => { if (!items.length) throw new Error('The board is empty.'); return boardSVG(items); } },
      ],
      print: () => ({ html: items.length ? boardSVG(items, false) : '', css: '@page { margin: 12mm; } body { margin: 0; } svg { width: 100%; height: auto; }' }),
    });
    win.body.classList.add('wb');
    win.body.append(h('div', { class: 'app-toolbar' }, doc.button, h('span', { class: 'tb-sep' }), fillBtn, lineBtn, h('span', { class: 'tb-sep' }), undoBtn, redoBtn, childBtn, dupBtn, orderBtn, delBtn, h('span', { style: { flex: 1 } }), zoomBtn), stage);

    function load(d) {
      items = migrate(d);
      view = d.view && isFinite(d.view.z) ? { x: +d.view.x || 0, y: +d.view.y || 0, z: Math.min(ZMAX, Math.max(ZMIN, +d.view.z || 1)) } : null;
      sel = new Set(); editing = null; drag = null; hover = null;
      history.stack = [JSON.stringify(items)]; history.at = 0;
      if (!view) { view = { x: 0, y: 0, z: 1 }; requestAnimationFrame(() => (items.length ? fitView() : centerOrigin())); }
      render();
    }
    const centerOrigin = () => { view.x = Math.round(stage.clientWidth / 2); view.y = Math.round(stage.clientHeight / 2 - 40); render(); };

    /* ---------- history ---------- */
    function commit() {
      const now = JSON.stringify(items);
      if (now === history.stack[history.at]) { render(); return; }
      history.stack = history.stack.slice(0, history.at + 1);
      history.stack.push(now);
      if (history.stack.length > 120) history.stack.shift();
      history.at = history.stack.length - 1;
      doc.changed();
      render();
    }
    function restore(at) {
      history.at = at;
      items = JSON.parse(history.stack[at]);
      sel = new Set([...sel].filter((id) => items.some((x) => x.id === id)));
      doc.changed(); render();
    }
    const undo = () => { if (editing) endEdit(); if (history.at > 0) restore(history.at - 1); };
    const redo = () => { if (history.at < history.stack.length - 1) restore(history.at + 1); };

    /* ---------- render ---------- */
    let queued = 0;
    const soon = () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; render(); }); };
    const byId = (id) => items.find((x) => x.id === id);
    const one = () => (sel.size === 1 ? byId([...sel][0]) : null);
    const isShape = (it) => !!it && SHAPES.has(it.type);
    function render() {
      cancelAnimationFrame(queued); queued = 0;
      world.setAttribute('transform', `translate(${r1(view.x)} ${r1(view.y)}) scale(${view.z})`);
      layer.innerHTML = itemsSVG(items, SCREEN, { skipText: editing, hit: true });
      ui.innerHTML = uiSVG();
      // graph paper: squares scale with the zoom, and move with the view
      const g = GRID * view.z;
      stage.style.backgroundSize = `${g}px ${g}px`;
      stage.style.backgroundPosition = `${r1(view.x)}px ${r1(view.y)}px`;
      stage.classList.toggle('coarse', g < 10);
      zoomLabel.textContent = Math.round(view.z * 100) + '%';
      hint.hidden = items.length > 0 || !!drag;
      toolBtns.forEach((b) => {
        const on = b.dataset.tool === tool || (b === shapeBtn && KIND.has(tool));
        b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on));
      });
      const kind = KINDS.find((k) => k[0] === (KIND.has(tool) ? tool : lastKind));
      shapeBtn.replaceChildren(icon(kind[1]), h('i', { class: 'wb-more', 'aria-hidden': 'true' }));
      stage.dataset.tool = spaceDown ? 'hand' : KIND.has(tool) ? 'shape' : tool;
      const any = sel.size > 0;
      delBtn.disabled = !any; dupBtn.disabled = !any; orderBtn.disabled = !any; childBtn.disabled = !isShape(one());
      undoBtn.disabled = history.at === 0; redoBtn.disabled = history.at >= history.stack.length - 1;
      const cur = current();
      fillBtn.querySelector('.wb-swatch').style.background = cur.fill || 'transparent';
      fillBtn.querySelector('.wb-swatch').classList.toggle('none', !cur.fill);
      lineBtn.querySelector('.wb-swatch').style.background = cur.stroke === 'ink' ? 'var(--line)' : cur.stroke;
      if (editing) placeEditor();
    }
    const coarse = () => papertop.touch?.() || false;
    // A shape's ports: small circles on its sides (and corners), each with a bigger invisible hit area.
    function portsSVG(it, hot) {
      const z = view.z, r = 4.5 / z, hitR = (coarse() ? 16 : 10) / z;
      return portsOf(it).map((port) => {
        const p = portPoint(it, port), on = hot === port;
        return `<circle class="wb-port-hit" data-port="${it.id}|${port}" cx="${r1(p.x)}" cy="${r1(p.y)}" r="${r1(hitR)}"/>`
          + `<circle class="wb-port${on ? ' hot' : ''}" cx="${r1(p.x)}" cy="${r1(p.y)}" r="${r1(on ? r * 1.4 : r)}" stroke-width="${1.5 / z}"/>`;
      }).join('');
    }
    // The four quick-add arrows around a selected shape.
    function quickSVG(it) {
      const z = view.z, d = 30 / z, r = 10 / z, c = center(it);
      const at = { n: [c.x, it.y - d], s: [c.x, it.y + it.h + d], e: [it.x + it.w + d, c.y], w: [it.x - d, c.y] };
      return Object.entries(at).map(([dir, [x, y]]) => {
        const [dx, dy] = DIRS[dir], k = 4.5 / z;
        const tip = `${r1(x + dx * k)},${r1(y + dy * k)} ${r1(x - dx * k * 0.6 - dy * k)},${r1(y - dy * k * 0.6 - dx * k)} ${r1(x - dx * k * 0.6 + dy * k)},${r1(y - dy * k * 0.6 + dx * k)}`;
        return `<g class="wb-quick" data-quick="${dir}"><circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}" stroke-width="${1.5 / z}"/><polygon points="${tip}"/></g>`;
      }).join('');
    }
    // The selection frame, handles, ports, and whatever is being dragged out.
    function uiSVG() {
      const z = view.z, sw = 1.5 / z, hs = 10 / z;
      let out = '';
      for (const id of sel) {
        const it = byId(id); if (!it || it.type === 'line') continue;
        const b = bbox(it, items), p = 5 / z;
        out += `<rect class="wb-sel" x="${r1(b.x - p)}" y="${r1(b.y - p)}" width="${r1(b.w + 2 * p)}" height="${r1(b.h + 2 * p)}" rx="${4 / z}" stroke-width="${sw}" stroke-dasharray="${5 / z} ${4 / z}"/>`;
      }
      const it = one(), busy = drag && drag.kind !== 'pan' && drag.kind !== 'pinch';
      const linking = drag?.kind === 'connect' || drag?.kind === 'end';
      if (linking) {
        const t = drag.target && byId(drag.target);
        if (t) {
          out += `<rect class="wb-target" x="${r1(t.x - 6 / z)}" y="${r1(t.y - 6 / z)}" width="${r1(t.w + 12 / z)}" height="${r1(t.h + 12 / z)}" rx="${8 / z}" stroke-width="${2 / z}" stroke-dasharray="${6 / z} ${4 / z}"/>`;
          out += portsSVG(t, drag.port);
        }
      } else if (!busy && !editing && (tool === 'select' || tool === 'line')) {
        const hv = hover && byId(hover);
        if (isShape(hv) && hv !== it) out += portsSVG(hv);
      }
      if (it && !busy && !editing) {
        if (it.type === 'line') {
          const r = routeOf(it, items), a = r.pts[0], b = r.pts[r.pts.length - 1];
          out += `<path class="wb-line-sel" d="${pathOf(r)}" stroke-width="${6 / z}"/>`;
          [['from', a], ['to', b]].forEach(([k, e]) => { out += `<circle class="wb-handle end" data-handle="${k}" cx="${r1(e.x)}" cy="${r1(e.y)}" r="${hs * 0.6}" stroke-width="${sw}"/>`; });
        } else {
          const b = bbox(it, items), p = 5 / z;
          [['nw', b.x - p, b.y - p], ['ne', b.x + b.w + p, b.y - p], ['sw', b.x - p, b.y + b.h + p], ['se', b.x + b.w + p, b.y + b.h + p]].forEach(([k, x, y]) => {
            out += `<rect class="wb-handle" data-handle="${k}" x="${r1(x - hs / 2)}" y="${r1(y - hs / 2)}" width="${r1(hs)}" height="${r1(hs)}" rx="${2 / z}" stroke-width="${sw}"/>`;
          });
          if (isShape(it) && tool === 'select') out += portsSVG(it) + quickSVG(it);
        }
      }
      if (drag?.kind === 'marquee') {
        const r = rectOf(drag.p0, drag.p1);
        out += `<rect class="wb-marquee" x="${r1(r.x)}" y="${r1(r.y)}" width="${r1(r.w)}" height="${r1(r.h)}" stroke-width="${sw}" stroke-dasharray="${5 / z} ${4 / z}"/>`;
      }
      return out;
    }
    const rectOf = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });

    /* ---------- tools, colours, arranging ---------- */
    function setTool(t) {
      if (editing) endEdit();
      tool = t;
      if (KIND.has(t)) lastKind = t;
      if (t !== 'select') sel.clear();
      render();
      stage.focus({ preventScroll: true });
    }
    // The colours shown: the selection's, or those new items will get.
    function current() {
      const it = sel.size ? byId([...sel][0]) : null;
      return { fill: it ? (it.type === 'note' ? it.fill : KIND.has(it.type) ? it.fill ?? null : undefined) : tool === 'note' ? fills.note : fills.shape, stroke: it?.stroke || stroke, dash: it ? !!it.dash : dashed };
    }
    function apply(fn) {
      const list = [...sel].map(byId).filter(Boolean);
      if (!list.length) return false;
      list.forEach(fn); commit(); return true;
    }
    const selLines = () => [...sel].map(byId).filter((x) => x?.type === 'line');
    const fillItems = () => {
      const cur = current();
      return [{ header: 'Fill' }, ...FILLS.map(([name, c]) => ({ label: name, swatch: c || 'transparent', checked: cur.fill === c,
        action: () => { if (!apply((it) => { if (it.type === 'note') it.fill = c || '#FBF9F5'; else if (KIND.has(it.type)) it.fill = c; })) { fills.shape = c; if (c) fills.note = c; } render(); } }))];
    };
    const routeItems = () => {
      const lines = selLines(), now = lines.length ? (lines[0].route || 'elbow') : lineStyle.route;
      return [{ header: 'Connector' }, ...ROUTES.map(([v, l, ic]) => ({ label: l, icon: ic, checked: now === v,
        action: () => { if (!lines.length) { lineStyle.route = v; return; } lines.forEach((x) => { x.route = v; }); commit(); } }))];
    };
    const headItems = () => {
      const lines = selLines(), now = lines.length ? (lines[0].heads || 'end') : lineStyle.heads;
      return [{ header: 'Arrowheads' }, ...HEADS.map(([v, l]) => ({ label: l, checked: now === v,
        action: () => { if (!lines.length) { lineStyle.heads = v; return; } lines.forEach((x) => { x.heads = v; }); commit(); } }))];
    };
    const lineItems = () => {
      const cur = current();
      const shapes = [...sel].map(byId).filter(isShape);
      return [{ header: 'Line and text colour' }, ...LINES.map(([name, c]) => ({ label: name, swatch: c === 'ink' ? 'var(--line)' : c, checked: cur.stroke === c,
        action: () => { if (!apply((it) => { if (it.type !== 'note') it.stroke = c; })) stroke = c; render(); } })),
      '-', { label: 'Dashed', icon: 'line-segment', checked: cur.dash, action: () => { if (!apply((it) => { it.dash = !cur.dash || undefined; })) dashed = !dashed; render(); } },
      ...(!sel.size || selLines().length ? ['-', ...routeItems(), '-', ...headItems()] : []),
      ...(shapes.length ? ['-', { header: 'Text size' },
        ...[[13, 'Small'], [0, 'Normal'], [24, 'Large'], [36, 'Huge']].map(([v, l]) => ({ label: l, checked: (shapes[0].size || 0) === v,
          action: () => apply((it) => { if (SHAPES.has(it.type)) { it.size = v || undefined; fitText(it); } }) }))] : []),
      ];
    };
    const orderItems = () => [
      { label: 'Bring to front', icon: 'arrow-line-up', action: () => reorder('front') },
      { label: 'Bring forward', icon: 'caret-up', action: () => reorder('up') },
      { label: 'Send backward', icon: 'caret-down', action: () => reorder('down') },
      { label: 'Send to back', icon: 'arrow-line-down', action: () => reorder('back') },
    ];
    function reorder(how) {
      if (!sel.size) return;
      const picked = items.filter((x) => sel.has(x.id)), rest = items.filter((x) => !sel.has(x.id));
      if (how === 'front') items = [...rest, ...picked];
      else if (how === 'back') items = [...picked, ...rest];
      else {
        const arr = items.slice(), up = how === 'up';
        const idx = arr.map((x, i) => (sel.has(x.id) ? i : -1)).filter((i) => i >= 0);
        for (const i of up ? idx.reverse() : idx) {
          const j = up ? i + 1 : i - 1;
          if (j < 0 || j >= arr.length || sel.has(arr[j].id)) continue;
          [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        items = arr;
      }
      commit();
    }
    // Shapes grow to fit their label.
    function fitText(it) {
      if (!SHAPES.has(it.type)) return;
      const need = needed(it);
      if (it.type === 'text') it.h = need;
      else if (need > it.h) it.h = snap ? Math.ceil(need / SNAP) * SNAP : need;
    }
    // Ends attached to shapes that are going stay where they were drawn.
    function loosen(gone) {
      for (const l of items.filter((x) => x.type === 'line' && !gone.has(x.id))) {
        const [a, b] = endsOf(l, items);
        if (l.from.id && gone.has(l.from.id)) l.from = { x: r1(a.x), y: r1(a.y) };
        if (l.to.id && gone.has(l.to.id)) l.to = { x: r1(b.x), y: r1(b.y) };
      }
    }
    function remove() {
      if (!sel.size) return;
      loosen(sel);
      items = items.filter((x) => !sel.has(x.id));
      sel.clear(); commit();
    }
    // Copies of the given items, moved by (dx, dy). Connectors between copied shapes join the copies;
    // an end whose shape isn't copied is left loose where it was.
    function copies(list, dx, dy, all = items) {
      const map = new Map(list.map((it) => [it.id, uid()]));
      return list.map((it) => {
        const c = clone(it); c.id = map.get(it.id);
        if (c.type === 'pen') c.pts = c.pts.map(([x, y]) => [x + dx, y + dy]);
        else if (c.type === 'line') {
          const [a, b] = endsOf(it, all);
          for (const [k, e] of [['from', a], ['to', b]]) {
            if (c[k].id && map.has(c[k].id)) c[k] = { id: map.get(c[k].id), port: c[k].port || 'auto' };
            else c[k] = { x: r1(e.x + dx), y: r1(e.y + dy) };
          }
        } else { c.x += dx; c.y += dy; }
        return c;
      });
    }
    function duplicate() {
      if (!sel.size) return;
      const made = copies(items.filter((x) => sel.has(x.id)), SNAP * 2, SNAP * 2);
      items.push(...made); sel = new Set(made.map((x) => x.id)); commit();
    }
    function copy(cut) {
      if (!sel.size) return;
      const list = items.filter((x) => sel.has(x.id)), ids = new Set(list.map((x) => x.id));
      // a connector copied without its shape keeps that end where it is
      clipboard = list.map((it) => {
        const c = clone(it);
        if (c.type === 'line') {
          const [a, b] = endsOf(it, items);
          if (c.from.id && !ids.has(c.from.id)) c.from = { x: r1(a.x), y: r1(a.y) };
          if (c.to.id && !ids.has(c.to.id)) c.to = { x: r1(b.x), y: r1(b.y) };
        }
        return c;
      });
      pasteN = 0;
      if (cut) remove();
    }
    function paste(at) {
      if (!clipboard?.length) return;
      let dx, dy;
      if (at) { const b = unionBox(clipboard); dx = at.x - b.x; dy = at.y - b.y; }
      else { pasteN++; dx = dy = SNAP * 2 * pasteN; }
      const made = copies(clipboard, snapTo(dx, snap), snapTo(dy, snap), clipboard);
      items.push(...made); sel = new Set(made.map((x) => x.id)); setTool('select'); commit();
    }
    const unionBox = (list) => {
      const bs = list.map((it) => bbox(it, list));
      const x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y));
      return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y };
    };

    /* ---------- connected shapes (mind-map style) ---------- */
    const overlaps = (r, not) => items.some((x) => x.id !== not && SHAPES.has(x.type) && intersects(inflate(x, 12), r));
    // A new shape like `src` (its kind, size and colours), without its text.
    function likeOf(src, x, y) {
      const type = src.type === 'text' ? 'round' : src.type;
      const [w, hh] = src.type === 'text' ? SIZES.round : [src.w, SIZES[type]?.[1] || src.h];
      const it = { id: uid(), type, x: snapTo(x, snap), y: snapTo(y, snap), w, h: Math.max(hh, Math.min(src.h, hh * 1.5)), text: '' };
      if (src.fill !== undefined) it.fill = src.fill;
      if (src.stroke) it.stroke = src.stroke;
      if (src.dash) it.dash = true;
      if (src.size) it.size = src.size;
      return it;
    }
    // Move `it` along (dx, dy) steps until it doesn't overlap another shape.
    function clear(it, dx, dy) {
      for (let i = 0; i < 40 && overlaps(it, it.id); i++) { it.x += dx; it.y += dy; }
    }
    // A connector from a's port to b's, in the style new connectors get (or `like`'s).
    function connect(a, pa, b, pb, like = null) {
      const l = { id: uid(), type: 'line', from: { id: a.id, port: pa }, to: { id: b.id, port: pb }, route: like?.route || lineStyle.route, heads: like?.heads || lineStyle.heads };
      const s = like ? like.stroke : stroke;
      if (s && s !== 'ink') l.stroke = s;
      if (like ? like.dash : dashed) l.dash = true;
      return l;
    }
    // A connected copy of `src` in a direction (the quick-add arrows).
    function addToward(src, dir) {
      const [dx, dy] = DIRS[dir], gap = 64;
      const it = likeOf(src, 0, 0);
      it.x = snapTo(dx > 0 ? src.x + src.w + gap : dx < 0 ? src.x - gap - it.w : src.x + (src.w - it.w) / 2, snap);
      it.y = snapTo(dy > 0 ? src.y + src.h + gap : dy < 0 ? src.y - gap - it.h : src.y + (src.h - it.h) / 2, snap);
      clear(it, dy ? SNAP * 2 + it.w / 2 : 0, dx ? SNAP * 2 + it.h / 2 : 0);
      items.push(it, connect(src, dir, it, OPPOSITE[dir]));
      startEdit(it);
      return it;
    }
    // Tab: a child to the right, below the children it already has.
    function addChild(parent) {
      if (!isShape(parent)) return null;
      const kids = items.filter((l) => l.type === 'line' && l.from.id === parent.id).map((l) => byId(l.to.id)).filter((k) => isShape(k) && k.x > parent.x + parent.w / 2);
      const it = likeOf(parent, 0, 0);
      it.x = snapTo(parent.x + parent.w + 80, snap);
      it.y = kids.length ? snapTo(Math.max(...kids.map((k) => k.y + k.h)) + 24, snap) : snapTo(parent.y + (parent.h - it.h) / 2, snap);
      clear(it, 0, SNAP * 2);
      items.push(it, connect(parent, 'e', it, 'w'));
      startEdit(it);
      return it;
    }
    // Enter: a sibling below, joined to the same parent the same way. False when it has no parent.
    function addSibling(it) {
      const link = items.find((l) => l.type === 'line' && l.to.id === it.id && isShape(byId(l.from.id)));
      if (!link) return false;
      const parent = byId(link.from.id), sib = likeOf(it, it.x, it.y + it.h + 24);
      sib.w = it.w; sib.h = it.h; sib.x = it.x;
      clear(sib, 0, SNAP * 2);
      items.push(sib, connect(parent, link.from.port || 'auto', sib, link.to.port || 'auto', link));
      startEdit(sib);
      return true;
    }

    /* ---------- view ---------- */
    const screenOf = (e) => { const r = stage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const worldOf = (s) => ({ x: (s.x - view.x) / view.z, y: (s.y - view.y) / view.z });
    function zoomAt(z, s) {
      z = Math.min(ZMAX, Math.max(ZMIN, z));
      view.x = s.x - (s.x - view.x) * (z / view.z);
      view.y = s.y - (s.y - view.y) * (z / view.z);
      view.z = z;
      soon();
    }
    const mid = () => ({ x: stage.clientWidth / 2, y: stage.clientHeight / 2 });
    const zoomBy = (f) => { zoomAt(view.z * f, mid()); render(); };
    const zoomTo = (z) => { zoomAt(z, mid()); render(); };
    function fitView() {
      if (!items.length) return zoomTo(1);
      const b = unionBox(items), W = stage.clientWidth, H = stage.clientHeight - 60; // the tool palette sits at the bottom
      if (!W || !H) return;
      const z = Math.min(ZMAX, Math.max(ZMIN, Math.min((W - 80) / b.w, (H - 60) / b.h, 1.5)));
      view.z = z; view.x = W / 2 - (b.x + b.w / 2) * z; view.y = H / 2 - (b.y + b.h / 2) * z + 10;
      render();
    }

    /* ---------- pointer ---------- */
    const hitId = (e) => e.target.closest?.('[data-id]')?.getAttribute('data-id') || null;
    // The shape under (or within `margin` of) a world point, topmost first.
    const shapeAt = (p, not, margin = 0) => [...items].reverse().find((x) => SHAPES.has(x.type) && x.id !== not
      && p.x >= x.x - margin && p.x <= x.x + x.w + margin && p.y >= x.y - margin && p.y <= x.y + x.h + margin);
    // Where a connector end dragged to `p` attaches: a port (when near one), the shape itself, or nowhere.
    function snapEnd(p, not) {
      const s = shapeAt(p, not, 10 / view.z);
      if (!s) return { target: null, port: null, end: { x: r1(p.x), y: r1(p.y) } };
      let best = null, bd = (coarse() ? 26 : 18) / view.z;
      for (const port of portsOf(s)) { const q = portPoint(s, port), d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = port; } }
      return { target: s.id, port: best, end: { id: s.id, port: best || 'auto' } };
    }
    function pinchStart() {
      const [a, b] = [...pointers.values()];
      // two fingers down: whatever the first one started is undone, and the view follows the pair
      if (drag && drag.kind !== 'pan' && drag.kind !== 'pinch') { items = JSON.parse(history.stack[history.at]); if (drag.creating) sel.clear(); }
      drag = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, m0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, v0: { ...view } };
    }
    // Start dragging out a new connector from a shape's port (or from a free point).
    function startConnect(from, p) {
      const l = { id: uid(), type: 'line', from, to: { x: p.x, y: p.y }, route: lineStyle.route, heads: lineStyle.heads };
      if (stroke !== 'ink') l.stroke = stroke;
      if (dashed) l.dash = true;
      items.push(l);
      drag = { kind: 'connect', id: l.id, creating: true, moved: false, s0: null, target: null, port: null };
      return l;
    }
    function down(e) {
      if (e.target.closest('.wb-tools, .wb-edit')) return;
      if (editing) endEdit();
      stage.focus({ preventScroll: true });
      const s = screenOf(e);
      pointers.set(e.pointerId, s);
      try { stage.setPointerCapture(e.pointerId); } catch {}
      if (pointers.size === 2) { pinchStart(); render(); return; }
      if (pointers.size > 2) return;
      const p = worldOf(s), id = hitId(e), handle = e.target.getAttribute?.('data-handle');
      const portAt = e.target.closest?.('[data-port]')?.getAttribute('data-port');
      const quick = e.target.closest?.('[data-quick]')?.getAttribute('data-quick');
      if (e.button === 1 || tool === 'hand' || spaceDown || (e.button === 0 && e.pointerType === 'touch' && tool === 'select' && !id && !handle && !portAt && !quick)) {
        drag = { kind: 'pan', s0: s, v0: { ...view } }; stage.classList.add('panning'); return;
      }
      if (e.button !== 0) return;
      if (quick && one()) { drag = { kind: 'quick', id: one().id, dir: quick, s0: s }; return; }
      if (portAt && (tool === 'select' || tool === 'line')) {
        const [sid, port] = portAt.split('|');
        startConnect({ id: sid, port }, p); drag.s0 = s; render(); return;
      }
      if (tool === 'select') {
        if (handle) {
          const it = one();
          drag = handle === 'from' || handle === 'to' ? { kind: 'end', id: it.id, which: handle, orig: clone(it) } : { kind: 'resize', id: it.id, corner: handle, b0: bbox(it, items), orig: clone(it), p0: p };
          return;
        }
        if (id) {
          if (e.shiftKey) { sel.has(id) ? sel.delete(id) : sel.add(id); render(); if (!sel.has(id)) return; }
          else if (!sel.has(id)) { sel = new Set([id]); }
          drag = { kind: 'move', p0: p, orig: new Map(items.filter((x) => sel.has(x.id)).map((x) => [x.id, clone(x)])), lead: id, moved: false };
          render(); return;
        }
        // just outside a shape's edge: a connector from it
        const near = shapeAt(p, null, 8 / view.z);
        if (near) { const t = snapEnd(p); startConnect({ id: near.id, port: t.target === near.id && t.port ? t.port : 'auto' }, p); drag.s0 = s; render(); return; }
        drag = { kind: 'marquee', p0: p, p1: p, keep: e.shiftKey ? new Set(sel) : new Set() };
        if (!e.shiftKey) sel.clear();
        render(); return;
      }
      if (tool === 'pen') {
        const it = { id: uid(), type: 'pen', pts: [[p.x, p.y]], stroke, width: 3 };
        items.push(it); drag = { kind: 'pen', id: it.id, creating: true }; render(); return;
      }
      if (tool === 'line') {
        const t = snapEnd(p);
        startConnect(t.target ? { id: t.target, port: t.port || 'auto' } : { x: snapTo(p.x, snap), y: snapTo(p.y, snap) }, p);
        drag.s0 = s; render(); return;
      }
      // notes, text and shapes: a click makes one of the usual size, a drag draws it
      const [w, hh] = SIZES[tool];
      const it = { id: uid(), type: tool, x: snapTo(p.x, snap), y: snapTo(p.y, snap), w, h: hh, text: '' };
      if (tool === 'note') it.fill = fills.note;
      else if (tool !== 'text') { it.fill = fills.shape; if (stroke !== 'ink') it.stroke = stroke; if (dashed) it.dash = true; }
      else if (stroke !== 'ink') it.stroke = stroke;
      items.push(it); sel = new Set([it.id]);
      drag = { kind: 'create', id: it.id, p0: { x: it.x, y: it.y }, creating: true, moved: false };
      render();
    }
    function move(e) {
      if (!pointers.has(e.pointerId)) {
        if (!drag && e.pointerType === 'mouse' && (tool === 'select' || tool === 'line')) {
          const id = hitId(e), onPort = e.target.closest?.('[data-port]')?.getAttribute('data-port')?.split('|')[0];
          stage.dataset.hover = onPort ? 'port' : id ? 'item' : '';
          const p = worldOf(screenOf(e));
          const hv = onPort || (id && isShape(byId(id)) ? id : shapeAt(p, null, 14 / view.z)?.id) || null;
          if (hv !== hover) { hover = hv; soon(); }
        }
        return;
      }
      const s = screenOf(e);
      pointers.set(e.pointerId, s);
      if (!drag) return;
      if (drag.kind === 'pinch') {
        if (pointers.size < 2) return;
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const z = Math.min(ZMAX, Math.max(ZMIN, drag.v0.z * d / drag.d0));
        // the point under the fingers' middle stays under it
        const wx = (drag.m0.x - drag.v0.x) / drag.v0.z, wy = (drag.m0.y - drag.v0.y) / drag.v0.z;
        view = { x: m.x - wx * z, y: m.y - wy * z, z };
        soon(); return;
      }
      if (drag.kind === 'pan') { view.x = drag.v0.x + s.x - drag.s0.x; view.y = drag.v0.y + s.y - drag.s0.y; soon(); return; }
      const p = worldOf(s);
      if (drag.kind === 'quick') {
        if (Math.hypot(s.x - drag.s0.x, s.y - drag.s0.y) < 6) return;
        const src = byId(drag.id), s0 = drag.s0;
        startConnect({ id: src.id, port: drag.dir }, p); drag.s0 = s0;
      }
      if (drag.kind === 'marquee') {
        drag.p1 = p;
        const r = rectOf(drag.p0, p);
        sel = new Set([...drag.keep, ...items.filter((it) => intersects(bbox(it, items), r)).map((it) => it.id)]);
        soon(); return;
      }
      if (drag.kind === 'move') {
        let dx = p.x - drag.p0.x, dy = p.y - drag.p0.y;
        if (!drag.moved && Math.hypot(dx, dy) * view.z < 3) return;
        drag.moved = true;
        const lead = drag.orig.get(drag.lead);
        if (snap && lead && lead.type !== 'pen' && lead.type !== 'line') { dx = snapTo(lead.x + dx, true) - lead.x; dy = snapTo(lead.y + dy, true) - lead.y; }
        for (const [id, o] of drag.orig) {
          const it = byId(id); if (!it) continue;
          if (o.type === 'pen') it.pts = o.pts.map(([x, y]) => [x + dx, y + dy]);
          else if (o.type === 'line') { for (const k of ['from', 'to']) if (!o[k].id) it[k] = { x: r1(o[k].x + dx), y: r1(o[k].y + dy) }; } // attached ends go with their shapes
          else { it.x = o.x + dx; it.y = o.y + dy; }
        }
        soon(); return;
      }
      if (drag.kind === 'resize') {
        const it = byId(drag.id), b = drag.b0, c = drag.corner;
        let x0 = b.x, y0 = b.y, x1 = b.x + b.w, y1 = b.y + b.h;
        const px = snapTo(p.x, snap && it.type !== 'pen'), py = snapTo(p.y, snap && it.type !== 'pen');
        if (c.includes('w')) x0 = Math.min(px, x1 - 16); else x1 = Math.max(px, x0 + 16);
        if (c.includes('n')) y0 = Math.min(py, y1 - 16); else y1 = Math.max(py, y0 + 16);
        if (e.shiftKey && it.type !== 'text') { // keep the proportions
          const k = Math.max((x1 - x0) / b.w, (y1 - y0) / b.h);
          if (c.includes('w')) x0 = x1 - b.w * k; else x1 = x0 + b.w * k;
          if (c.includes('n')) y0 = y1 - b.h * k; else y1 = y0 + b.h * k;
        }
        if (it.type === 'pen') {
          const sx = (x1 - x0) / b.w, sy = (y1 - y0) / b.h;
          it.pts = drag.orig.pts.map(([x, y]) => [x0 + (x - b.x) * sx, y0 + (y - b.y) * sy]);
        } else {
          it.x = x0; it.y = y0; it.w = x1 - x0; it.h = y1 - y0;
          if (it.type === 'text') { it.h = needed(it); if (c.includes('n')) it.y = y1 - it.h; }
        }
        soon(); return;
      }
      if (drag.kind === 'connect' || drag.kind === 'end') {
        const it = byId(drag.id), which = drag.kind === 'connect' ? 'to' : drag.which, other = it[which === 'to' ? 'from' : 'to'];
        if (drag.s0 && !drag.moved && Math.hypot(s.x - drag.s0.x, s.y - drag.s0.y) < 6) return;
        drag.moved = true;
        const t = snapEnd(p, other.id);
        drag.target = t.target; drag.port = t.port;
        it[which] = t.target ? t.end : { x: r1(snapTo(p.x, snap && drag.kind === 'end')), y: r1(snapTo(p.y, snap && drag.kind === 'end')) };
        soon(); return;
      }
      if (drag.kind === 'pen') {
        const it = byId(drag.id), last = it.pts[it.pts.length - 1];
        if (Math.hypot(p.x - last[0], p.y - last[1]) * view.z >= 2) it.pts.push([p.x, p.y]);
        soon(); return;
      }
      if (drag.kind === 'create') {
        const it = byId(drag.id);
        const q = { x: snapTo(p.x, snap), y: snapTo(p.y, snap) };
        if (!drag.moved && Math.hypot(p.x - drag.p0.x, p.y - drag.p0.y) * view.z < 6) return;
        drag.moved = true;
        const r = rectOf(drag.p0, q);
        it.x = r.x; it.y = r.y; it.w = Math.max(24, r.w); it.h = it.type === 'text' ? needed({ ...it, w: Math.max(24, r.w) }) : Math.max(24, r.h);
        soon();
      }
    }
    // A connector dropped on empty paper: offer a shape there, joined to it.
    function offerShape(l, e) {
      const [a] = endsOf(l, items), end = { x: l.to.x, y: l.to.y };
      const src = shapeOf(l.from, items);
      const add = (type) => {
        const [w, hh] = SIZES[type], dx = end.x - a.x, dy = end.y - a.y;
        const entry = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'w' : 'e') : (dy >= 0 ? 'n' : 's');
        const it = { id: uid(), type, w, h: hh, text: '' };
        it.x = snapTo(entry === 'w' ? end.x : entry === 'e' ? end.x - w : end.x - w / 2, snap);
        it.y = snapTo(entry === 'n' ? end.y : entry === 's' ? end.y - hh : end.y - hh / 2, snap);
        if (type === 'note') it.fill = fills.note;
        else if (src && KIND.has(src.type) && type === src.type) { if (src.fill !== undefined) it.fill = src.fill; if (src.stroke) it.stroke = src.stroke; }
        else it.fill = fills.shape;
        items.push(it);
        l.to = { id: it.id, port: entry };
        startEdit(it);
      };
      const kinds = src && KIND.has(src.type) ? [KINDS.find((k) => k[0] === src.type), ...KINDS.filter((k) => k[0] !== src.type)] : KINDS;
      contextMenu(e.clientX, e.clientY, [{ header: 'Add a connected shape' },
        ...kinds.map(([id, ic, name]) => ({ label: name, icon: ic, action: () => add(id) })),
        { label: 'Sticky note', icon: 'note-blank', action: () => add('note') },
        '-', { label: 'Leave the end loose', icon: 'x', action: () => {} }]);
    }
    function up(e) {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      if (!drag) return;
      if (drag.kind === 'pinch') { if (!pointers.size) drag = null; render(); return; }
      const d = drag; drag = null;
      stage.classList.remove('panning');
      if (d.kind === 'pan' || d.kind === 'marquee') { render(); return; }
      if (d.kind === 'quick') { const src = byId(d.id); if (src) { addToward(src, d.dir); } return; }
      if (d.kind === 'move' && !d.moved) { render(); return; }
      if (d.kind === 'pen') {
        const it = byId(d.id);
        it.pts = simplify(it.pts, 0.9 / view.z).map(([x, y]) => [r1(x), r1(y)]);
        commit(); return;
      }
      if (d.kind === 'connect') {
        const it = byId(d.id);
        const [a, b] = endsOf(it, items);
        if (!d.moved || Math.hypot(a.x - b.x, a.y - b.y) * view.z < 12 || (it.to.id && it.to.id === it.from.id)) { items = items.filter((x) => x !== it); render(); return; } // a click, not a connector
        if (tool !== 'line') tool = 'select';
        sel = new Set([it.id]);
        commit();
        if (!it.to.id) offerShape(it, e);
        return;
      }
      if (d.kind === 'end' && !d.moved) { render(); return; }
      if (d.kind === 'create') {
        const it = byId(d.id);
        tool = 'select';
        startEdit(it); // a new shape goes straight to its label (and into the history when that's done)
        return;
      }
      if (d.kind === 'resize') fitText(byId(d.id));
      commit();
    }
    stage.addEventListener('pointerdown', down);
    stage.addEventListener('pointermove', move);
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointerleave', () => { if (hover && !drag) { hover = null; soon(); } });
    stage.addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId); if (drag && drag.kind !== 'pinch' && drag.kind !== 'pan') { items = JSON.parse(history.stack[history.at]); } drag = null; render(); });
    stage.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) zoomAt(view.z * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.01)), screenOf(e)); // trackpad pinch arrives as ctrl+wheel
      else { const k = e.deltaMode ? 16 : 1; view.x -= (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * k; view.y -= (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * k; soon(); }
    }, { passive: false });
    stage.addEventListener('dblclick', (e) => {
      if (e.target.closest('.wb-tools, .wb-edit, [data-quick], [data-port], [data-handle]')) return;
      const id = hitId(e), it = id && byId(id);
      if (it && (SHAPES.has(it.type) || it.type === 'line')) { sel = new Set([id]); startEdit(it); return; }
      if (!it && tool === 'select') {
        const p = worldOf(screenOf(e));
        const t = { id: uid(), type: 'text', x: snapTo(p.x, snap), y: snapTo(p.y - 14, snap), w: SIZES.text[0], h: SIZES.text[1], text: '' };
        if (stroke !== 'ink') t.stroke = stroke;
        items.push(t); startEdit(t);
      }
    });
    stage.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (e.target.closest('.wb-tools, .wb-edit') || (tool !== 'select' && tool !== 'hand' && tool !== 'line')) return;
      if (drag && (drag.kind === 'move' || drag.kind === 'quick' || drag.kind === 'connect') && !drag.moved) { // a touch-and-hold: the menu, not a drag
        if (drag.kind === 'connect') items = items.filter((x) => x.id !== drag.id);
        drag = null;
      }
      const id = hitId(e), p = worldOf(screenOf(e));
      if (id) {
        if (!sel.has(id)) sel = new Set([id]);
        render();
        const it = byId(id);
        const single = sel.size === 1;
        contextMenu(e.clientX, e.clientY, [
          single && SHAPES.has(it.type) ? { label: 'Edit text', icon: 'textbox', action: () => startEdit(it) } : null,
          single && it.type === 'line' ? { label: it.label ? 'Edit label' : 'Add a label', icon: 'textbox', action: () => startEdit(it) } : null,
          single && isShape(it) ? { label: 'Add a connected shape (Tab)', icon: 'tree-structure', action: () => addChild(it) } : null,
          single && isShape(it) && items.some((l) => l.type === 'line' && l.to.id === it.id && isShape(byId(l.from.id))) ? { label: 'Add a sibling (Enter)', icon: 'rows-plus-bottom', action: () => addSibling(it) } : null,
          ...(selLines().length ? ['-', ...routeItems().slice(1), '-', ...headItems()] : []),
          '-',
          { label: 'Cut', icon: 'scissors', action: () => copy(true) },
          { label: 'Copy', icon: 'copy-simple', action: () => copy(false) },
          { label: 'Duplicate', icon: 'copy', action: duplicate },
          '-', ...orderItems(), '-',
          { label: 'Fill…', icon: 'paint-bucket', action: () => contextMenu(e.clientX, e.clientY, fillItems()) },
          { label: 'Line…', icon: 'pen-nib', action: () => contextMenu(e.clientX, e.clientY, lineItems()) },
          '-', { label: 'Delete', icon: 'trash', action: remove },
        ].filter(Boolean));
      } else {
        const at = { x: snapTo(p.x, snap), y: snapTo(p.y, snap) };
        const add = (type) => {
          const [w, hh] = SIZES[type];
          const it = { id: uid(), type, x: at.x, y: at.y, w, h: hh, text: '' };
          if (type === 'note') it.fill = fills.note;
          else if (KIND.has(type)) it.fill = fills.shape;
          items.push(it); startEdit(it);
        };
        contextMenu(e.clientX, e.clientY, [
          { label: 'Paste here', icon: 'clipboard-text', disabled: !clipboard?.length, action: () => paste(at) },
          '-',
          { label: 'Sticky note here', icon: 'note-blank', action: () => add('note') },
          { label: 'Box here', icon: 'rectangle', action: () => add('round') },
          { label: 'Text here', icon: 'text-t', action: () => add('text') },
          '-',
          { label: 'Select all', icon: 'selection-all', disabled: !items.length, action: () => { sel = new Set(items.map((x) => x.id)); setTool('select'); } },
          { label: 'Zoom to fit', icon: 'arrows-out', action: fitView },
        ]);
      }
    });

    /* ---------- writing on items ---------- */
    const editor = h('textarea', { class: 'wb-edit', spellcheck: 'true', 'aria-label': 'Text' });
    // Edit a shape's text (or a connector's label). `typed` starts it over with that character.
    function startEdit(it, typed) {
      if (!it) return;
      tool = 'select'; editing = it.id; sel = new Set([it.id]); hover = null;
      const text = (it.type === 'line' ? it.label : it.text) || '';
      editor.value = typed != null ? typed : text;
      editor.classList.toggle('label', it.type === 'line');
      stage.append(editor);
      render();
      editor.focus();
      editor.setSelectionRange(editor.value.length, editor.value.length);
    }
    function placeEditor() {
      const it = byId(editing); if (!it) return endEdit();
      const z = view.z, size = fontSize(it), lh = lineH(size);
      if (it.type === 'line') {
        const m = midOf(routeOf(it, items)), lines = Math.max(1, wrap(editor.value, 160, size).length), w = 172, hh = lines * lh + 6;
        Object.assign(editor.style, {
          left: `${r1(view.x + (m.x - w / 2) * z)}px`, top: `${r1(view.y + (m.y - hh / 2) * z)}px`, width: `${r1(w * z)}px`, height: `${r1(hh * z)}px`,
          padding: `${r1(3 * z)}px ${r1(6 * z)}px 0`, fontSize: `${r1(size * z)}px`, lineHeight: `${r1(lh * z)}px`, textAlign: 'center', color: it.stroke && it.stroke !== 'ink' ? it.stroke : 'var(--text)',
        });
        return;
      }
      const b = textBox(it), lines = Math.max(1, wrap(editor.value, b.w, size).length), th = lines * lh;
      const left = it.type === 'text';
      const top = left ? 0 : Math.max(0, (b.h - th) / 2);
      Object.assign(editor.style, {
        left: `${r1(view.x + b.x * z)}px`, top: `${r1(view.y + b.y * z)}px`, width: `${r1(b.w * z)}px`, height: `${r1(Math.max(b.h, th + top) * z)}px`,
        padding: `${r1(top * z)}px 0 0`, fontSize: `${r1(size * z)}px`, lineHeight: `${r1(lh * z)}px`,
        textAlign: left ? 'left' : 'center',
        color: it.type === 'note' || it.fill ? INK : (it.stroke && it.stroke !== 'ink' ? it.stroke : 'var(--text)'),
      });
    }
    function endEdit() {
      const it = byId(editing);
      editing = null;
      editor.remove();
      if (it) {
        const value = editor.value.replace(/\s+$/, '');
        if (it.type === 'line') { if (value.trim()) it.label = value; else delete it.label; }
        else {
          it.text = value;
          if (it.type === 'text' && !it.text.trim()) { loosen(new Set([it.id])); items = items.filter((x) => x !== it); sel.clear(); }
          else fitText(it);
        }
      }
      commit();
      stage.focus({ preventScroll: true });
    }
    editor.addEventListener('input', () => { placeEditor(); });
    editor.addEventListener('blur', () => { if (editing) endEdit(); });
    editor.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); endEdit(); return; }
      if (e.key === 'Tab') { // done here, and on to a connected child
        e.preventDefault();
        const it = byId(editing);
        endEdit();
        if (isShape(it) && !e.shiftKey && byId(it.id)) addChild(byId(it.id));
      }
    });
    editor.addEventListener('pointerdown', (e) => e.stopPropagation());

    /* ---------- keys ---------- */
    stage.addEventListener('keydown', (e) => {
      if (e.target !== stage) return;
      const k = e.key, mod = e.ctrlKey || e.metaKey;
      if (k === ' ' && !spaceDown) { spaceDown = true; render(); e.preventDefault(); return; }
      if (mod) {
        const l = k.toLowerCase();
        if (l === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
        else if (l === 'y') { e.preventDefault(); redo(); }
        else if (l === 'd') { e.preventDefault(); duplicate(); }
        else if (l === 'a') { e.preventDefault(); sel = new Set(items.map((x) => x.id)); tool = 'select'; render(); }
        else if (l === 'c') { e.preventDefault(); copy(false); }
        else if (l === 'x') { e.preventDefault(); copy(true); }
        else if (l === 'v') { e.preventDefault(); paste(); }
        else if (k === ']') { e.preventDefault(); reorder('front'); }
        else if (k === '[') { e.preventDefault(); reorder('back'); }
        else if (k === '0') { e.preventDefault(); zoomTo(1); }
        else if (k === '=' || k === '+') { e.preventDefault(); zoomBy(1.25); }
        else if (k === '-') { e.preventDefault(); zoomBy(0.8); }
        return;
      }
      const it = one();
      if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); remove(); return; }
      if (k === 'Escape') { if (sel.size) { sel.clear(); render(); } else setTool('select'); return; }
      if (k === 'Tab' && isShape(it)) { e.preventDefault(); addChild(it); return; }
      if (k === 'Enter' && it) {
        e.preventDefault();
        if (isShape(it) && !e.shiftKey && addSibling(it)) return;
        if (isShape(it) || it.type === 'line') startEdit(it);
        return;
      }
      if (k === 'F2' && it && (isShape(it) || it.type === 'line')) { e.preventDefault(); startEdit(it); return; }
      const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
      if (arrows && sel.size) {
        e.preventDefault();
        const step = e.shiftKey ? SNAP : 1, [dx, dy] = [arrows[0] * step, arrows[1] * step];
        for (const x of items.filter((y) => sel.has(y.id))) {
          if (x.type === 'pen') x.pts = x.pts.map(([px, py]) => [px + dx, py + dy]);
          else if (x.type === 'line') { for (const q of ['from', 'to']) if (!x[q].id) x[q] = { x: x[q].x + dx, y: x[q].y + dy }; }
          else { x.x += dx; x.y += dy; }
        }
        commit(); return;
      }
      if (k === ']') { reorder('up'); return; }
      if (k === '[') { reorder('down'); return; }
      if (k === '!' || (e.shiftKey && k === '1')) { fitView(); return; }
      if (k === '+' || k === '=') { zoomBy(1.25); return; }
      if (k === '-') { zoomBy(0.8); return; }
      // With one shape selected, typing writes on it; otherwise letters pick tools. (A connector's label
      // takes Enter, F2 or a double-click, so V or R straight after drawing one still picks a tool.)
      if (isShape(it) && k.length === 1 && !e.altKey && k !== ' ') { e.preventDefault(); startEdit(it, k); return; }
      const t = !e.altKey && KEYS[k.toLowerCase()];
      if (t) setTool(t);
    });
    stage.addEventListener('keyup', (e) => { if (e.key === ' ') { spaceDown = false; render(); } });
    stage.addEventListener('blur', () => { if (spaceDown) { spaceDown = false; render(); } });

    win.on('resize', () => { if (editing) placeEditor(); });
    doc.start(args);
  },
});
})();