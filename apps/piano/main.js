(() => {
const { fs } = papertop;
const basename = (p) => String(p).split('/').pop();
const { h, icon, audio, notify, confirm } = papertop;

/* ---------- Piano: a small multitrack DAW ----------
   Tracks (instrument, colour, volume, mute/solo) each hold notes { p: midi, s: start, l: length, v }
   in 16th-note steps. The selected track is edited in the piano roll (FL-style: click to place,
   drag to move, drag the right edge to resize, right-click or right-drag to delete, double-click
   deletes too) with the other tracks as ghost notes. Recording overdubs what you play into the
   selected track, looping if loop is on. Playback uses a look-ahead scheduler on the Web Audio clock.
   Files: .tune = { version: 2, bpm, bars, tracks: [{ name, inst, color, vol, mute, solo, notes }] };
   version-1 files ({ wave, notes: [[midi, atMs, durMs]] }) open as one track. */
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const KEYMAP = 'awsedftgyhujkolp;'.split(''); // two rows like a DAW keyboard
const freq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
const noteName = (p) => NAMES[p % 12] + Math.floor(p / 12 - 1);
const LOW = 24, HIGH = 96, ROW = 12; // piano roll: C1..C7, 12 px per semitone
const PALETTE = [['#BFE0FF', '#7FA8FF'], ['#FFD9A8', '#FFB560'], ['#C4F1D8', '#5FD49C'], ['#F3D2F7', '#D98BE6'], ['#FFE27A', '#FFD35C'], ['#FFC9C0', '#FF8A84'], ['#C9D2FF', '#8C9CFF'], ['#B8F0E6', '#53D6D6']];
const SNAPS = [['1/32', 0.5], ['1/16', 1], ['1/8', 2], ['1/4', 4], ['1 bar', 16]];
const PRESETS = { // oscillators [type, detune cents, frequency multiple], filter cutoff, envelope
  keys: { name: 'Keys', osc: [['triangle'], ['sine', 0, 2]], gain: 0.16, a: 0.005, d: 0.3, s: 0.5, r: 0.25 },
  lead: { name: 'Lead', osc: [['square', -7], ['square', 7]], cutoff: 2600, gain: 0.07, a: 0.01, d: 0.2, s: 0.75, r: 0.15 },
  bass: { name: 'Bass', osc: [['sawtooth'], ['square', 0, 0.5]], cutoff: 650, q: 4, gain: 0.15, a: 0.005, d: 0.18, s: 0.6, r: 0.1 },
  pad: { name: 'Pad', osc: [['sine'], ['triangle', 9], ['triangle', -9]], gain: 0.07, a: 0.35, d: 0.6, s: 0.85, r: 0.9 },
  pluck: { name: 'Pluck', osc: [['triangle'], ['square', 0, 2]], cutoff: 3200, gain: 0.14, a: 0.002, d: 0.12, s: 0, r: 0.1 },
  drums: { name: 'Drums' },
};
const DRUMS = { 0: 'Kick', 1: 'Kick 2', 2: 'Snare', 3: 'Clap', 4: 'Rim', 5: 'Tom low', 6: 'Hat', 7: 'Tom mid', 8: 'Hat', 9: 'Tom high', 10: 'Open hat', 11: 'Crash' };

let noiseBuffer = null;
function noise(ctx) {
  if (noiseBuffer) return noiseBuffer;
  noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuffer.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuffer;
}
// A drum hit by pitch class: synthesized from sine sweeps and filtered noise.
function drum(ctx, midi, t, out, vel) {
  const env = (node, peak, dec) => { const g = ctx.createGain(); g.gain.setValueAtTime(peak * vel, t); g.gain.exponentialRampToValueAtTime(0.001, t + dec); node.connect(g).connect(out); };
  const hiss = (dur, type, f) => { const s = ctx.createBufferSource(); s.buffer = noise(ctx); const flt = ctx.createBiquadFilter(); flt.type = type; flt.frequency.value = f; s.connect(flt); s.start(t); s.stop(t + dur); return flt; };
  const tone = (f0, f1, dec, type = 'sine') => { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dec); o.start(t); o.stop(t + dec + 0.05); return o; };
  switch (midi % 12) {
    case 0: env(tone(160, 42, 0.38), 0.9, 0.38); break;
    case 1: env(tone(120, 38, 0.5), 0.9, 0.5); break;
    case 2: env(hiss(0.2, 'highpass', 1400), 0.4, 0.18); env(tone(230, 160, 0.1, 'triangle'), 0.3, 0.1); break;
    case 3: for (const dt of [0, 0.012, 0.024]) { const s = ctx.createBufferSource(); s.buffer = noise(ctx); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1300; s.connect(f); const g = ctx.createGain(); g.gain.setValueAtTime(0.5 * vel, t + dt); g.gain.exponentialRampToValueAtTime(0.001, t + dt + (dt === 0.024 ? 0.18 : 0.02)); f.connect(g).connect(out); s.start(t + dt); s.stop(t + dt + 0.2); } break;
    case 4: env(tone(1700, 1500, 0.03, 'square'), 0.12, 0.04); break;
    case 5: env(tone(140, 90, 0.3), 0.7, 0.3); break;
    case 7: env(tone(190, 125, 0.28), 0.7, 0.28); break;
    case 9: env(tone(260, 170, 0.25), 0.7, 0.25); break;
    case 6: case 8: env(hiss(0.06, 'highpass', 7500), 0.22, 0.05); break;
    case 10: env(hiss(0.4, 'highpass', 6500), 0.2, 0.35); break;
    case 11: env(hiss(1.2, 'highpass', 4500), 0.18, 1.1); break;
  }
}
// Starts a note at `when` and returns { stop(t) }. Drums are one-shots.
function voice(ctx, inst, midi, when, out, vel = 0.9) {
  if (inst === 'drums') { drum(ctx, midi, when, out, vel); return { stop() {} }; }
  const P = PRESETS[inst] || PRESETS.keys;
  const g = ctx.createGain();
  g.connect(out);
  let dest = g;
  if (P.cutoff) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = P.cutoff; f.Q.value = P.q || 0.7; f.connect(g); dest = f; }
  const oscs = P.osc.map(([type, det = 0, mult = 1]) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq(midi) * mult; o.detune.value = det; o.connect(dest); o.start(when); return o; });
  const peak = P.gain * vel;
  g.gain.setValueAtTime(0, when);
  g.gain.linearRampToValueAtTime(peak, when + P.a);
  g.gain.setTargetAtTime(peak * P.s, when + P.a, P.d);
  return {
    stop(t) {
      t = Math.max(t, when + P.a);
      g.gain.cancelScheduledValues(t);
      g.gain.setTargetAtTime(0, t, P.r / 3);
      oscs.forEach((o) => o.stop(t + P.r + 0.1));
    },
  };
}

let nextId = 1;
const track = (name, inst, color, notes = []) => ({ id: nextId++, name, inst, color, vol: 0.8, mute: false, solo: false, notes });
function starterProject() {
  const beat = [];
  for (let bar = 0; bar < 2; bar++) {
    const o = bar * 16;
    [0, 4, 8, 12].forEach((s) => beat.push({ p: 36, s: o + s, l: 1, v: 0.95 }));
    [4, 12].forEach((s) => beat.push({ p: 38, s: o + s, l: 1, v: 0.9 }));
    for (let s = 0; s < 16; s += 2) beat.push({ p: 42, s: o + s, l: 1, v: s % 4 ? 0.6 : 0.8 });
  }
  return { version: 2, bpm: 110, bars: 2, tracks: [track('Drums', 'drums', 1, beat), track('Keys', 'keys', 0)] };
}
function fromFile(data) {
  if (data && data.version === 2 && Array.isArray(data.tracks)) {
    return { version: 2, bpm: data.bpm || 110, bars: data.bars || 2, tracks: data.tracks.map((t, i) => ({ ...track(t.name || `Track ${i + 1}`, PRESETS[t.inst] ? t.inst : 'keys', t.color ?? i % PALETTE.length), vol: t.vol ?? 0.8, mute: !!t.mute, solo: !!t.solo, notes: (t.notes || []).map((n) => ({ p: n.p, s: n.s, l: n.l, v: n.v ?? 0.9 })) })) };
  }
  // version 1: one take in milliseconds; read at 120 BPM (a 16th = 125 ms)
  const inst = { square: 'lead', sawtooth: 'bass', sine: 'pad' }[data?.wave] || 'keys';
  const notes = (data?.notes || []).map(([p, at, dur]) => ({ p, s: Math.round(at / 125 * 4) / 4, l: Math.max(0.5, Math.round((dur || 250) / 125 * 4) / 4), v: 0.9 }));
  const end = notes.reduce((m, n) => Math.max(m, n.s + n.l), 16);
  return { version: 2, bpm: 120, bars: Math.min(16, Math.ceil(end / 16)), tracks: [track('Take', inst, 0, notes)] };
}

papertop.registerApp({
  launch(win, args) {
    let proj = starterProject();
    let path = null, dirty = false; // the song's file: the one it was opened with, or saved to
    let sel = 1; // selected track index
    let snap = 1, quantize = true, loop = true, metronome = true, stepW = 18, lastLen = 2, octave = 4, showKeys = true;
    let startStep = 0, selNote = null, undo = [];
    const L = () => proj.bars * 16;
    const cur = () => proj.tracks[sel];
    const stepDur = () => 60 / proj.bpm / 4;

    /* ---------- audio graph: master, and a gain per track (volume, mute, solo) ---------- */
    const ctx = audio();
    const master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    const gains = new Map();
    const trackOut = (t) => { if (!gains.has(t.id)) { const g = ctx.createGain(); g.connect(master); gains.set(t.id, g); } return gains.get(t.id); };
    function applyMix() {
      const solo = proj.tracks.some((t) => t.solo);
      for (const t of proj.tracks) trackOut(t).gain.setTargetAtTime(t.mute || (solo && !t.solo) ? 0 : t.vol, ctx.currentTime, 0.02);
    }

    /* ---------- UI skeleton ---------- */
    const tb = (ic, title, onclick, cls = '') => h('button', { class: 'btn icon daw-tb ' + cls, title, 'aria-label': title, onclick }, icon(ic));
    const playBtn = tb('play', 'Play (Space)', () => (play ? stopTransport() : startTransport()));
    const recBtn = tb('record', 'Record into the selected track', () => (play?.record ? stopTransport() : startTransport({ record: true })), 'daw-rec');
    const loopBtn = tb('repeat', 'Loop', () => { loop = !loop; syncToolbar(); });
    const metroBtn = tb('metronome', 'Metronome (and a one-bar count-in when recording)', () => { metronome = !metronome; syncToolbar(); });
    const quantBtn = tb('magnet', 'Quantize recording to the snap', () => { quantize = !quantize; syncToolbar(); });
    const keysBtn = tb('piano-keys', 'Show the keyboard', () => { showKeys = !showKeys; kbd.hidden = !showKeys; syncToolbar(); });
    const bpmIn = h('input', { class: 'input daw-num', type: 'number', min: 40, max: 240, value: proj.bpm, title: 'Tempo (BPM)', 'aria-label': 'Tempo in BPM', onchange: () => { setBpm(+bpmIn.value); } });
    const barsSel = h('select', { class: 'input daw-sel', title: 'Pattern length', 'aria-label': 'Pattern length', onchange: () => { edit(() => { proj.bars = +barsSel.value; }); } }, [1, 2, 4, 8, 16].map((b) => h('option', { value: b }, `${b} bar${b > 1 ? 's' : ''}`)));
    const snapSel = h('select', { class: 'input daw-sel', title: 'Snap', 'aria-label': 'Snap', onchange: () => { snap = +snapSel.value; } }, SNAPS.map(([n, v]) => h('option', { value: v, selected: v === snap }, n)));
    const posEl = h('span', { class: 'daw-pos', title: 'Position (bar.beat)' });
    // What leaves the bar first when the window is narrow (papertop.fitBar): zoom, then the snap settings, then the rest.
    const later = (n, ...els) => { els.forEach((el) => { el.dataset.overflow = n; }); return els; };
    win.body.classList.add('daw');
    win.body.append(h('div', { class: 'app-toolbar wrap daw-toolbar' },
      playBtn, recBtn, loopBtn, metroBtn, h('span', { class: 'tb-sep' }),
      bpmIn, h('span', { class: 'muted daw-unit' }, 'BPM'), ...later(2, barsSel, snapSel, quantBtn),
      ...later(3, tb('magnifying-glass-minus', 'Zoom out (down to fitting the window)', () => { stepW = Math.max(8, stepW - 4); renderRoll(); }),
        tb('magnifying-glass-plus', 'Zoom in', () => { stepW = Math.min(40, stepW + 4); renderRoll(); })),
      posEl, h('span', { class: 'daw-spacer' }), ...later(1, keysBtn),
      tb('file-plus', 'New project', async () => { if (dirty && !(await confirm(win, 'Discard unsaved changes?', 'Discard'))) return; stopTransport(); proj = starterProject(); sel = 1; path = null; undo = []; setDirty(false); win.setTitle('Piano'); renderAll(); }),
      h('span', { 'data-keep': '', class: 'daw-save' }, tb('floppy-disk', 'Save (Ctrl+S)', () => save()))));

    const trackList = h('div', { class: 'daw-tracks' });
    const rollScroll = h('div', { class: 'daw-roll', tabIndex: -1 });
    const kbd = h('div', { class: 'piano-keys daw-kbd' });
    win.body.append(trackList, rollScroll, kbd);

    /* ---------- editing helpers ---------- */
    const snapshot = () => { undo.push(JSON.stringify(proj)); if (undo.length > 60) undo.shift(); };
    function setDirty(d) { dirty = d; win.setDirty(d); }
    function edit(fn) { snapshot(); fn(); setDirty(true); renderAll(); }
    function undoLast() {
      if (!undo.length) return;
      const prev = JSON.parse(undo.pop());
      proj = { ...prev, tracks: prev.tracks.map((t) => ({ ...t })) };
      sel = Math.min(sel, proj.tracks.length - 1); selNote = null;
      setDirty(true); applyMix(); renderAll();
    }
    function setBpm(v) {
      const bpm = Math.max(40, Math.min(240, Math.round(v) || 110));
      if (play) { const a = absNow(); proj.bpm = bpm; play.t0 = ctx.currentTime; play.abs0 = a; play.sched = a; } else proj.bpm = bpm;
      bpmIn.value = bpm; setDirty(true);
    }
    const colorOf = (t) => PALETTE[t.color % PALETTE.length];

    /* ---------- tracks ---------- */
    function renderTracks() {
      trackList.replaceChildren(...proj.tracks.map((t, i) => {
        const [cl, cd] = colorOf(t);
        const lane = h('div', { class: 'daw-lane', onclick: () => select(i) });
        const hi = t.notes.reduce((m, n) => Math.max(m, n.p), 0), lo = t.notes.reduce((m, n) => Math.min(m, n.p), 127);
        const span = Math.max(1, hi - lo);
        for (const n of t.notes) lane.append(h('i', { style: { left: `${(n.s / L()) * 100}%`, width: `${Math.max(0.6, (n.l / L()) * 100)}%`, top: `${t.notes.length > 1 ? 8 + ((hi - n.p) / span) * 70 : 45}%` } }));
        lane.append(h('b', { class: 'daw-lane-head' }));
        return h('div', { class: 'daw-track' + (i === sel ? ' active' : '') + (t.mute ? ' muted' : ''), style: { '--trk-l': cl, '--trk-d': cd } },
          h('div', { class: 'daw-track-head', onclick: (e) => { if (!e.target.closest('input, select, button')) select(i); } },
            h('div', { class: 'daw-row' },
              h('button', { class: 'daw-swatch', title: 'Change colour', 'aria-label': 'Change colour', onclick: () => edit(() => { t.color = (t.color + 1) % PALETTE.length; }) }),
              h('input', { class: 'daw-name', value: t.name, 'aria-label': 'Track name', maxlength: 20, onfocus: () => select(i, true), onchange: (e) => edit(() => { t.name = e.target.value.trim() || t.name; }) }),
              h('button', { class: 'daw-ms' + (t.mute ? ' on' : ''), title: 'Mute', onclick: () => { t.mute = !t.mute; applyMix(); setDirty(true); renderTracks(); } }, 'M'),
              h('button', { class: 'daw-ms' + (t.solo ? ' on' : ''), title: 'Solo', onclick: () => { t.solo = !t.solo; applyMix(); setDirty(true); renderTracks(); } }, 'S'),
              h('button', { class: 'daw-del', title: 'Delete track', 'aria-label': 'Delete track', disabled: proj.tracks.length < 2, onclick: async () => {
                if (t.notes.length && !(await confirm(win, `Delete “${t.name}” and its ${t.notes.length} notes?`, 'Delete'))) return;
                edit(() => { proj.tracks.splice(i, 1); sel = Math.max(0, Math.min(sel, proj.tracks.length - 1)); });
              } }, icon('x'))),
            h('div', { class: 'daw-row' },
              h('select', { class: 'daw-inst', 'aria-label': 'Instrument', onchange: (e) => edit(() => { t.inst = e.target.value; }) }, Object.entries(PRESETS).map(([id, p]) => h('option', { value: id, selected: id === t.inst }, p.name))),
              h('input', { class: 'daw-vol', type: 'range', min: 0, max: 1, step: 0.01, value: t.vol, title: 'Volume', 'aria-label': 'Volume', oninput: (e) => { t.vol = +e.target.value; applyMix(); setDirty(true); } }))),
          lane);
      }), h('button', { class: 'daw-add', onclick: () => edit(() => {
        proj.tracks.push(track(`Track ${proj.tracks.length + 1}`, 'keys', proj.tracks.length % PALETTE.length));
        sel = proj.tracks.length - 1; applyMix();
      }) }, icon('plus'), 'Track'));
    }
    function select(i, keepFocus) {
      if (sel === i) return;
      sel = i; selNote = null;
      renderTracks(); renderRoll();
      if (!keepFocus) win.el.focus();
    }

    /* ---------- piano roll ---------- */
    let grid, notesLayer, playhead, startMark;
    function renderRoll() {
      // The pattern always spans at least the visible width; zooming in goes wider and scrolls.
      const fit = Math.floor((rollScroll.clientWidth - 56) / L());
      if (fit > stepW) stepW = Math.min(40, fit);
      const t = cur(), [cl, cd] = colorOf(t), W = L() * stepW, H = (HIGH - LOW + 1) * ROW;
      const keysCol = h('div', { class: 'roll-keys' });
      const rows = h('div', { class: 'roll-rows' });
      for (let p = HIGH; p >= LOW; p--) {
        const black = NAMES[p % 12].includes('#');
        const label = t.inst === 'drums' ? DRUMS[p % 12] + (p % 12 === 0 ? ' ' + Math.floor(p / 12 - 1) : '') : p % 12 === 0 ? noteName(p) : '';
        keysCol.append(h('div', { class: 'roll-key' + (black ? ' black' : '') + (p % 12 === 0 ? ' c' : ''), onpointerdown: (e) => { e.preventDefault(); audition(p); } }, label));
        rows.append(h('div', { class: 'roll-row' + (black ? ' black' : '') + (p % 12 === 0 ? ' c' : '') }));
      }
      const ruler = h('div', { class: 'roll-ruler', title: 'Click to set where playback starts', onpointerdown: (e) => {
        const r = ruler.getBoundingClientRect();
        startStep = Math.max(0, Math.min(L() - 1, Math.floor((e.clientX - r.left) / stepW / 4) * 4));
        placeStart(); if (!play) placePlayhead(startStep);
      } });
      for (let b = 0; b < proj.bars; b++) ruler.append(h('span', { style: { left: b * 16 * stepW + 'px', width: 16 * stepW + 'px' } }, String(b + 1)));
      startMark = h('i', { class: 'roll-start' });
      ruler.append(startMark);
      notesLayer = h('div', { class: 'roll-notes' });
      playhead = h('div', { class: 'roll-playhead' });
      grid = h('div', { class: 'roll-grid', style: { width: W + 'px', height: H + 'px', '--step': stepW + 'px', '--beat': 4 * stepW + 'px', '--bar': 16 * stepW + 'px', '--trk-l': cl, '--trk-d': cd } }, rows, notesLayer, playhead);
      const inner = h('div', { class: 'roll-inner', style: { gridTemplateColumns: `52px ${W}px`, gridTemplateRows: `20px ${H}px` } }, h('div', { class: 'roll-corner' }, t.name), ruler, keysCol, grid);
      const keepX = rollScroll.scrollLeft, keepY = rollScroll.scrollTop, first = !rollScroll.firstChild;
      rollScroll.replaceChildren(inner);
      bindGrid();
      renderNotes(); placeStart(); placePlayhead(play ? posNow() : startStep);
      if (first) {
        const ps = t.notes.map((n) => n.p);
        const mid = ps.length ? (Math.max(...ps) + Math.min(...ps)) / 2 : 62;
        rollScroll.scrollTop = (HIGH - mid) * ROW - rollScroll.clientHeight / 2;
      } else { rollScroll.scrollLeft = keepX; rollScroll.scrollTop = keepY; }
    }
    function renderNotes() {
      const t = cur();
      const ghost = proj.tracks.filter((o) => o !== t).flatMap((o) => o.notes.map((n) => h('div', { class: 'roll-ghost', style: { left: n.s * stepW + 'px', top: (HIGH - n.p) * ROW + 'px', width: n.l * stepW + 'px' } })));
      const own = t.notes.map((n, i) => h('div', { class: 'roll-note' + (n === selNote ? ' selected' : ''), 'data-i': i, style: { left: n.s * stepW + 'px', top: (HIGH - n.p) * ROW + 'px', width: Math.max(4, n.l * stepW) + 'px', opacity: 0.55 + n.v * 0.45 } },
        n.l * stepW > 34 ? h('span', {}, t.inst === 'drums' ? DRUMS[n.p % 12] : noteName(n.p)) : null));
      notesLayer.replaceChildren(...ghost, ...own);
    }
    const placeStart = () => { if (startMark) startMark.style.left = startStep * stepW + 'px'; };
    const placePlayhead = (pos) => {
      if (playhead) playhead.style.left = pos * stepW + 'px';
      trackList.querySelectorAll('.daw-lane-head').forEach((b) => { b.style.left = (pos / L()) * 100 + '%'; });
      const bar = Math.floor(pos / 16) + 1, beat = Math.floor((pos % 16) / 4) + 1;
      posEl.textContent = `${bar}.${beat}`;
    };
    function bindGrid() {
      let drag = null;
      const at = (e) => { const r = grid.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top; return { x, y, s: x / stepW, p: Math.max(LOW, Math.min(HIGH, HIGH - Math.floor(y / ROW))) }; };
      const eraseAt = (e) => {
        const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('.roll-note');
        if (!el || !grid.contains(el)) return;
        const n = cur().notes[+el.dataset.i];
        cur().notes = cur().notes.filter((x) => x !== n); if (selNote === n) selNote = null;
        drag.changed = true; renderNotes();
      };
      grid.addEventListener('contextmenu', (e) => e.preventDefault());
      grid.addEventListener('pointerdown', (e) => {
        e.preventDefault(); win.el.focus();
        const pt = at(e);
        try { grid.setPointerCapture(e.pointerId); } catch {}
        snapshot();
        if (e.button === 2) { drag = { mode: 'erase', changed: false }; eraseAt(e); return; }
        const el = e.target.closest('.roll-note');
        let n;
        if (el) {
          n = cur().notes[+el.dataset.i];
          drag = { mode: pt.x > (n.s + n.l) * stepW - 7 ? 'resize' : 'move', n, off: pt.s - n.s, changed: false };
        } else {
          n = { p: pt.p, s: Math.min(L() - snap, Math.floor(pt.s / snap) * snap), l: Math.min(lastLen, L()), v: 0.9 };
          cur().notes.push(n);
          drag = { mode: 'move', n, off: pt.s - n.s, changed: true };
        }
        selNote = n; audition(n.p); renderNotes();
      });
      grid.addEventListener('pointermove', (e) => {
        if (!drag) return;
        if (drag.mode === 'erase') return eraseAt(e);
        const pt = at(e), n = drag.n;
        if (drag.mode === 'move') {
          const s = Math.max(0, Math.min(L() - n.l, Math.round((pt.s - drag.off) / snap) * snap));
          if (s !== n.s || pt.p !== n.p) { if (pt.p !== n.p) audition(pt.p); n.s = s; n.p = pt.p; drag.changed = true; renderNotes(); }
        } else {
          const l = Math.max(snap, Math.min(L() - n.s, Math.round((pt.s - n.s) / snap) * snap));
          if (l !== n.l) { n.l = l; drag.changed = true; renderNotes(); }
        }
      });
      const end = () => {
        if (!drag) return;
        if (drag.n && drag.mode !== 'erase') lastLen = drag.n.l;
        if (drag.changed) { setDirty(true); renderTracks(); } else undo.pop();
        drag = null;
      };
      grid.addEventListener('pointerup', end);
      grid.addEventListener('pointercancel', end);
      grid.addEventListener('dblclick', (e) => {
        const el = e.target.closest('.roll-note');
        if (!el) return;
        const n = cur().notes[+el.dataset.i];
        edit(() => { cur().notes = cur().notes.filter((x) => x !== n); selNote = null; });
      });
    }

    /* ---------- live playing (keyboard + roll keys) and recording ---------- */
    const live = new Map();
    function noteOn(midi) {
      if (live.has(midi)) return;
      if (ctx.state === 'suspended') ctx.resume();
      live.set(midi, voice(ctx, cur().inst, midi, ctx.currentTime, trackOut(cur())));
      kbd.querySelector(`[data-midi="${midi}"]`)?.classList.add('down');
      if (play?.record) { const a = absNow(); if (a >= 0) play.held.set(midi, a); }
    }
    function noteOff(midi) {
      const v = live.get(midi);
      if (!v) return;
      v.stop(ctx.currentTime);
      live.delete(midi);
      kbd.querySelector(`[data-midi="${midi}"]`)?.classList.remove('down');
      if (play?.record && play.held.has(midi)) commitHeld(midi, absNow());
    }
    function commitHeld(midi, aEnd) {
      const a0 = play.held.get(midi);
      play.held.delete(midi);
      const q = (x) => (quantize ? Math.round(x / snap) * snap : Math.round(x * 4) / 4);
      let s = q(((a0 % L()) + L()) % L());
      if (s >= L()) s = 0;
      const l = Math.max(quantize ? snap : 0.25, Math.min(L() - s, q(aEnd - a0)));
      cur().notes.push({ p: midi, s, l, v: 0.9 });
      play.recorded++;
      setDirty(true); renderNotes(); renderTracks();
    }
    function audition(p) {
      if (ctx.state === 'suspended') ctx.resume();
      voice(ctx, cur().inst, p, ctx.currentTime, trackOut(cur())).stop(ctx.currentTime + 0.18);
    }
    function buildKeyboard() {
      kbd.replaceChildren();
      const base = 12 * (octave + 1);
      kbd.append(h('div', { class: 'daw-oct' },
        h('button', { class: 'btn icon', title: 'Octave down', onclick: () => { octave = Math.max(1, octave - 1); buildKeyboard(); } }, '−'),
        h('span', { class: 'muted' }, 'C' + octave),
        h('button', { class: 'btn icon', title: 'Octave up', onclick: () => { octave = Math.min(6, octave + 1); buildKeyboard(); } }, '+')));
      for (let i = 0; i < 17; i++) {
        const midi = base + i, name = NAMES[midi % 12], black = name.includes('#');
        const key = h('div', { class: 'piano-key' + (black ? ' black' : ''), 'data-midi': midi },
          h('span', {}, KEYMAP[i]?.toUpperCase() || ''), !black ? h('small', {}, name + Math.floor(midi / 12 - 1)) : null);
        key.addEventListener('pointerdown', (e) => { e.preventDefault(); key.setPointerCapture(e.pointerId); noteOn(midi); });
        key.addEventListener('pointerup', () => noteOff(midi));
        key.addEventListener('pointercancel', () => noteOff(midi));
        kbd.append(key);
      }
    }

    /* ---------- transport: look-ahead scheduling on the audio clock ----------
       Positions are "absolute steps" from the play start; the pattern step is that modulo the
       length when looping. Every 25 ms the notes in the next ~120 ms are scheduled. */
    let play = null;
    const absNow = () => play.abs0 + (ctx.currentTime - play.t0) / stepDur();
    const posNow = () => { const a = Math.max(0, absNow()); return loop ? a % L() : Math.min(a, L()); };
    const timeAt = (a) => play.t0 + (a - play.abs0) * stepDur();
    function startTransport({ record = false } = {}) {
      stopTransport();
      if (ctx.state === 'suspended') ctx.resume();
      const countIn = record && metronome ? 16 : 0;
      if (record) snapshot();
      play = { t0: ctx.currentTime + 0.08, abs0: startStep - countIn, sched: startStep - countIn, record, held: new Map(), recorded: 0, voices: [] };
      // (the end is found here as well as in frame(), which doesn't run while the window is minimized)
      play.timer = setInterval(() => (!loop && absNow() >= L() ? stopTransport() : schedule()), 25);
      schedule();
      play.raf = requestAnimationFrame(frame);
      syncToolbar();
    }
    function stopTransport() {
      if (!play) return;
      const p = play;
      if (p.record) { for (const midi of [...p.held.keys()]) commitHeld(midi, absNow()); if (!p.recorded) undo.pop(); else notify('Piano', `Recorded ${p.recorded} note${p.recorded === 1 ? '' : 's'} into ${cur().name}.`, 'record'); }
      clearInterval(p.timer); cancelAnimationFrame(p.raf);
      p.voices.forEach((v) => v.stop(ctx.currentTime));
      play = null;
      placePlayhead(startStep); syncToolbar();
    }
    function click(t, accent) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = accent ? 1760 : 1175;
      g.gain.setValueAtTime(accent ? 0.18 : 0.1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      o.connect(g).connect(master); o.start(t); o.stop(t + 0.06);
    }
    function schedule() {
      if (!play) return;
      const len = L(), sd = stepDur();
      const a0 = play.sched;
      let a1 = absNow() + 0.12 / sd;
      if (!loop) a1 = Math.min(a1, len);
      if (a1 <= a0) return;
      if (metronome) for (let b = Math.ceil(a0 / 4) * 4; b < a1; b += 4) click(timeAt(b), ((b % 16) + 16) % 16 === 0);
      const lo = Math.max(a0, 0);
      if (a1 > lo) {
        const solo = proj.tracks.some((t) => t.solo);
        for (let k = Math.floor(lo / len); k * len < a1; k++) {
          if (!loop && k > 0) break;
          for (const t of proj.tracks) {
            if (t.mute || (solo && !t.solo)) continue;
            for (const n of t.notes) {
              const A = n.s + k * len;
              if (A < lo || A >= a1) continue;
              const when = timeAt(A);
              const v = voice(ctx, t.inst, n.p, when, trackOut(t), n.v);
              v.stop(when + n.l * sd);
              if (t.inst !== 'drums') { play.voices.push(v); if (play.voices.length > 256) play.voices.splice(0, 128); }
            }
          }
        }
      }
      play.sched = a1;
    }
    // The playhead, every frame while it can be seen: minimized, the song plays on and the playhead waits
    // (the window's focus on restoring starts it again).
    function frame() {
      if (!play) return;
      if (win.minimized) { play.raf = 0; return; }
      const a = absNow();
      if (!loop && a >= L()) return stopTransport();
      placePlayhead(a < 0 ? startStep : posNow());
      posEl.classList.toggle('count', a < 0);
      if (a < 0) posEl.textContent = `count ${Math.floor(-a / 4) + 1}`;
      play.raf = requestAnimationFrame(frame);
    }
    function syncToolbar() {
      playBtn.replaceChildren(icon(play ? 'stop' : 'play'));
      playBtn.title = play ? 'Stop (Space)' : 'Play (Space)';
      recBtn.classList.toggle('on', !!play?.record);
      loopBtn.classList.toggle('on', loop);
      metroBtn.classList.toggle('on', metronome);
      quantBtn.classList.toggle('on', quantize);
      keysBtn.classList.toggle('on', showKeys);
      barsSel.value = proj.bars; bpmIn.value = proj.bpm; snapSel.value = snap;
    }

    /* ---------- files ---------- */
    // A new song is saved where you pick in the Save dialog (Music to start with); after that, to the same file.
    async function save() {
      const data = JSON.stringify({ version: 2, bpm: proj.bpm, bars: proj.bars, tracks: proj.tracks.map(({ name, inst, color, vol, mute, solo, notes }) => ({ name, inst, color, vol, mute, solo, notes })) });
      try {
        if (path) await fs.write(path, data);
        else {
          const r = await papertop.files.save({ title: 'Save song', dir: '~/Music', name: 'Song.tune', content: data, types: [{ label: 'Song (.tune)', ext: ['tune'] }] });
          if (!r) return;
          path = r.path;
        }
        setDirty(false);
        win.setTitle('Piano — ' + basename(path)); notify('Saved', path.replace(/^\/home\//, '~/'), 'music-notes');
      } catch (e) { notify('Save failed', e.message); }
    }
    // A song file as the SDK gives it with the window's args: { path, name, content }.
    function load(file) {
      try {
        proj = fromFile(JSON.parse(file.content));
        path = file.path; sel = proj.tracks.length > 1 ? 1 : 0; undo = []; selNote = null;
        setDirty(false); win.setTitle('Piano — ' + basename(file.path));
      } catch (e) { notify('Piano', 'Could not read the song: ' + e.message); path = null; }
    }

    /* ---------- keys ---------- */
    const down = (e) => {
      if (e.target.closest('input, select, textarea')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); return save(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); return undoLast(); }
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (e.key === ' ') { e.preventDefault(); return play ? stopTransport() : startTransport(); }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selNote) { e.preventDefault(); const n = selNote; return edit(() => { cur().notes = cur().notes.filter((x) => x !== n); selNote = null; }); }
      const i = KEYMAP.indexOf(e.key.toLowerCase());
      if (i >= 0) { e.preventDefault(); noteOn(12 * (octave + 1) + i); }
    };
    const up = (e) => { const i = KEYMAP.indexOf(e.key.toLowerCase()); if (i >= 0) noteOff(12 * (octave + 1) + i); };
    win.el.tabIndex = -1;
    win.el.addEventListener('keydown', down);
    win.el.addEventListener('keyup', up);
    win.on('focus', () => { if (!win.el.contains(document.activeElement)) win.el.focus(); if (play && !play.raf) play.raf = requestAnimationFrame(frame); });
    win.on('beforeclose', () => {
      if (!dirty) return true;
      confirm(win, `Discard unsaved changes${path ? ` to “${basename(path)}”` : ''}?`, 'Discard').then((ok) => ok && win.close(true));
      return false;
    });
    let fitT;
    win.on('resize', () => { clearTimeout(fitT); fitT = setTimeout(() => { stepW = 8; renderRoll(); }, 120); });
    win.on('close', () => { stopTransport(); [...live.keys()].forEach(noteOff); master.disconnect(); });
    win.on('args', async (a) => {
      if (!a.file || a.file.path === path) return;
      if (dirty && !(await confirm(win, 'Discard unsaved changes?', 'Discard'))) return;
      stopTransport(); load(a.file); applyMix(); renderAll();
    });

    function renderAll() { renderTracks(); renderRoll(); syncToolbar(); }
    if (args.file) load(args.file);
    applyMix();
    buildKeyboard();
    renderAll();
    win.el.focus();
  },
});
})();