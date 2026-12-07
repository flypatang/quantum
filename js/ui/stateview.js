/**
 * js/ui/stateview.js (WP3)
 *
 * Live state display for Phase Loom: one Bloch sphere per qubit (reduced Bloch
 * vectors), one probability bar per basis state with a phase dial and amplitude
 * text, a one-line readout, amber target markers, measurement buttons that only
 * emit events, a collapsed mode and a tally. No imports. The shell does the physics.
 *
 * Choices made where SPEC §7 leaves room (none changes an exported name or event):
 * - Sphere labels are HTML spans placed over the SVG, not SVG text, so they stay
 *   at least 14 px on phones when a small sphere is scaled down. Each sphere is
 *   figure.sv-sphere > div.sv-sphere-box (svg + labels), then figcaption.
 * - Bars, arrows and dial hands are all driven by one requestAnimationFrame loop
 *   (no CSS transition on bar width), so the bars and arrows stay in step.
 * - The dial is shown when the state or a state-kind target has weight on that
 *   basis state, so a target-only tick still shows where the state is zero.
 * - A match is shown by a tick glyph as well as by the amber marker.
 * - Phase alignment for target ticks: t' = t * (<t|s> / |<t|s>|), as SPEC §7.4.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';
const VB = 200;            // viewBox edge (SVG units)
const C = 100;             // sphere centre
const R = 66;              // sphere radius
const LABEL_R = R + 14;    // label distance from centre
const AZ = (25 * Math.PI) / 180;
const EL = (20 * Math.PI) / 180;
const CA = Math.cos(AZ);
const SA = Math.sin(AZ);
const CE = Math.cos(EL);
const SE = Math.sin(EL);
const MINUS = '−';
const EPS_SHOW = 1e-6;     // readout term / negative-real threshold
const EPS_P = 1e-9;        // dial visibility threshold
const MATCH_P = 0.005;     // bar match tolerance
const MATCH_V = 0.02;      // Bloch match tolerance
const ARROW_MIN = 0.02;    // below this length: centre dot only
const DEFAULT_MS = 520;

const AXES = [
  { neg: [-1, 0, 0], pos: [1, 0, 0] },
  { neg: [0, -1, 0], pos: [0, 1, 0] },
  { neg: [0, 0, -1], pos: [0, 0, 1] },
];
const LABELS_BIG = [
  { at: [0, 0, 1], text: '|0⟩' },
  { at: [0, 0, -1], text: '|1⟩' },
  { at: [1, 0, 0], text: '|+⟩' },
  { at: [-1, 0, 0], text: '|' + MINUS + '⟩' },
  { at: [0, 1, 0], text: '|+i⟩' },
  { at: [0, -1, 0], text: '|' + MINUS + 'i⟩' },
];
const LABELS_SMALL = [
  { at: [0, 0, 1], text: '0' },
  { at: [0, 0, -1], text: '1' },
];

/* ---------- pure helpers ---------- */

function roundTo2(v) {
  const x = Math.round(v * 100) / 100;
  return x === 0 ? 0 : x;
}

/** Fixed orthographic projection of SPEC §7.4; returns screen-plane u, v and depth. */
function project(x, y, z) {
  const along = x * CA + y * SA;
  return {
    u: -x * SA + y * CA,
    v: z * CE - along * SE,
    depth: along * CE + z * SE,
  };
}

/** Screen point at radius r (SVG units) from the centre. */
function screenAt(p, r) {
  return { x: C + r * p.u, y: C - r * p.v };
}

/** Reduced Bloch vector of qubit q (SPEC §4.1), for a state of any length 2^n. */
function reducedBloch(state, q) {
  const n = Math.round(Math.log2(state.length));
  const bit = n - 1 - q;
  let p0 = 0;
  let p1 = 0;
  let rr = 0;
  let ri = 0;
  for (let i = 0; i < state.length; i++) {
    if ((i >> bit) & 1) continue;
    const j = i | (1 << bit);
    const ar = state[i][0];
    const ai = state[i][1];
    const br = state[j][0];
    const bi = state[j][1];
    p0 += ar * ar + ai * ai;
    p1 += br * br + bi * bi;
    // r = sum a_i * conj(a_j)
    rr += ar * br + ai * bi;
    ri += ai * br - ar * bi;
  }
  return [2 * rr, -2 * ri, p0 - p1];
}

function ketOf(k, n) {
  return '|' + k.toString(2).padStart(n, '0') + '⟩';
}

/** Amplitude text per SPEC §7.4: two decimals, U+2212 minus, '0' for zero. */
function ampText(re, im) {
  const r = roundTo2(re);
  const i = roundTo2(im);
  if (r === 0 && i === 0) return '0';
  if (i === 0) return (r < 0 ? MINUS : '') + Math.abs(r).toFixed(2);
  if (r === 0) return (i < 0 ? MINUS : '') + Math.abs(i).toFixed(2) + 'i';
  return (r < 0 ? MINUS : '') + Math.abs(r).toFixed(2) + (i < 0 ? MINUS : '+') + Math.abs(i).toFixed(2) + 'i';
}

function termText(re, im, ket, first) {
  const r = roundTo2(re);
  const i = roundTo2(im);
  if (i === 0) {
    const lead = r < 0 ? (first ? MINUS : ' ' + MINUS + ' ') : (first ? '' : ' + ');
    return lead + Math.abs(r).toFixed(2) + ket;
  }
  if (r === 0) {
    const lead = i < 0 ? (first ? MINUS : ' ' + MINUS + ' ') : (first ? '' : ' + ');
    return lead + Math.abs(i).toFixed(2) + 'i' + ket;
  }
  return (first ? '' : ' + ') + '(' + ampText(re, im) + ')' + ket;
}

/** One-line readout of the whole state (SPEC §7.4). */
function readoutText(st, n) {
  let out = '';
  let first = true;
  for (let k = 0; k < st.length; k++) {
    const re = st[k][0];
    const im = st[k][1];
    if (re * re + im * im < EPS_SHOW) continue;
    out += termText(re, im, ketOf(k, n), first);
    first = false;
  }
  return out || '0';
}

function sphereLabel(name, v) {
  const len = Math.hypot(v[0], v[1], v[2]);
  const f = (x) => roundTo2(x).toFixed(2);
  return (
    name + ': arrow at x ' + f(v[0]) + ', y ' + f(v[1]) + ', z ' + f(v[2]) +
    (len < ARROW_MIN ? ', no arrow of its own (entangled)' : '')
  );
}

/** Target rotated by the global phase that best aligns it with s (SPEC §7.4). */
function alignPhase(t, s) {
  let or = 0;
  let oi = 0;
  for (let k = 0; k < t.length; k++) {
    const tr = t[k][0];
    const ti = t[k][1];
    const sr = s[k][0];
    const si = s[k][1];
    // conj(t) * s
    or += tr * sr + ti * si;
    oi += tr * si - ti * sr;
  }
  const mag = Math.hypot(or, oi);
  if (mag < EPS_SHOW) return t;
  const gr = or / mag;
  const gi = oi / mag;
  return t.map(([a, b]) => [a * gr - b * gi, a * gi + b * gr]);
}

function cloneState(s) {
  return s.map((a) => [a[0], a[1]]);
}

/** Displayed-frame values for a state of n qubits: basis probabilities and one reduced Bloch vector per qubit. */
function frameOf(st, n) {
  return {
    probs: st.map((a) => a[0] * a[0] + a[1] * a[1]),
    vecs: Array.from({ length: n }, (_, q) => reducedBloch(st, q)),
  };
}

function dist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function checkState(s, len, who) {
  const ok =
    Array.isArray(s) &&
    s.length === len &&
    s.every((a) => Array.isArray(a) && a.length === 2 && Number.isFinite(a[0]) && Number.isFinite(a[1]));
  if (!ok) throw new Error(who + ': expected ' + len + ' amplitudes as [re, im] pairs');
}

function reducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/* ---------- DOM helpers ---------- */

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function svgEl(tag, attrs, cls) {
  const e = document.createElementNS(SVG_NS, tag);
  if (cls) e.setAttribute('class', cls);
  if (attrs) {
    for (const key of Object.keys(attrs)) e.setAttribute(key, String(attrs[key]));
  }
  return e;
}

/** Show or hide any element (HTML or SVG) without relying on the hidden attribute. */
function show(node, on) {
  node.style.display = on ? '' : 'none';
}

function setLine(line, x1, y1, x2, y2) {
  line.setAttribute('x1', x1.toFixed(2));
  line.setAttribute('y1', y1.toFixed(2));
  line.setAttribute('x2', x2.toFixed(2));
  line.setAttribute('y2', y2.toFixed(2));
}

/** Front and back halves of the equator (z = 0) as SVG path data. */
function equatorPaths() {
  const pts = [];
  const steps = 96;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * 2 * Math.PI;
    const p = project(Math.cos(t), Math.sin(t), 0);
    const s = screenAt(p, R);
    pts.push({ x: s.x, y: s.y, d: p.depth });
  }
  let front = '';
  let back = '';
  for (let i = 0; i < steps; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const seg = 'M' + a.x.toFixed(2) + ' ' + a.y.toFixed(2) + 'L' + b.x.toFixed(2) + ' ' + b.y.toFixed(2);
    if (a.d + b.d >= 0) front += seg;
    else back += seg;
  }
  return { front, back };
}

function buildSphere(q, big, name) {
  const fig = el('figure', 'sv-sphere');
  fig.dataset.qubit = String(q);
  const box = el('div', 'sv-sphere-box');
  const svg = svgEl('svg', {
    viewBox: '0 0 ' + VB + ' ' + VB,
    role: 'img',
    focusable: 'false',
    'aria-label': name + ': arrow',
  });
  svg.append(svgEl('circle', { cx: C, cy: C, r: R }, 'sv-outline'));
  const eq = equatorPaths();
  svg.append(svgEl('path', { d: eq.back, fill: 'none' }, 'sv-eq sv-eq--back'));
  for (const ax of AXES) {
    const a = screenAt(project(ax.neg[0], ax.neg[1], ax.neg[2]), R);
    const b = screenAt(project(ax.pos[0], ax.pos[1], ax.pos[2]), R);
    svg.append(svgEl('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y }, 'sv-axis'));
  }
  svg.append(svgEl('path', { d: eq.front, fill: 'none' }, 'sv-eq sv-eq--front'));
  const ring = svgEl('circle', { cx: C, cy: C, r: 7 }, 'sv-ring');
  const arrow = svgEl('g', {}, 'sv-arrow');
  const shaft = svgEl('line', { x1: C, y1: C, x2: C, y2: C }, 'sv-shaft');
  const head = svgEl('polygon', { points: '' }, 'sv-head');
  arrow.append(shaft, head);
  const tip = svgEl('circle', { cx: C, cy: C, r: 3.5 }, 'sv-tip');
  const centre = svgEl('circle', { cx: C, cy: C, r: 3 }, 'sv-centre');
  svg.append(ring, arrow, tip, centre);
  box.append(svg);
  for (const L of big ? LABELS_BIG : LABELS_SMALL) {
    const s = screenAt(project(L.at[0], L.at[1], L.at[2]), LABEL_R);
    const span = el('span', 'sv-sphere-label ket', L.text);
    span.style.left = ((s.x / VB) * 100).toFixed(2) + '%';
    span.style.top = ((s.y / VB) * 100).toFixed(2) + '%';
    box.append(span);
  }
  const cap = el('figcaption', 'sv-cap', name);
  show(cap, !big);
  fig.append(box, cap);
  return { fig, svg, ring, arrow, shaft, head, tip, centre };
}

function buildBar(k, n) {
  const bar = el('div', 'sv-bar');
  bar.setAttribute('role', 'listitem');
  bar.dataset.index = String(k);
  const label = el('span', 'sv-bar-label ket', ketOf(k, n));
  const track = el('span', 'sv-bar-track');
  const fill = el('span', 'sv-bar-fill');
  const marker = el('span', 'sv-bar-target');
  show(marker, false);
  track.append(fill, marker);
  const pct = el('span', 'sv-bar-pct', '0%');
  const dial = svgEl('svg', { viewBox: '-12 -12 24 24', focusable: 'false', 'aria-hidden': 'true' }, 'sv-dial');
  const ring = svgEl('circle', { cx: 0, cy: 0, r: 10 }, 'sv-dial-ring');
  const tick = svgEl('line', { x1: 0, y1: 0, x2: 0, y2: 0 }, 'sv-dial-tick');
  const hand = svgEl('line', { x1: 0, y1: 0, x2: 9, y2: 0 }, 'sv-dial-hand');
  const centre = svgEl('circle', { cx: 0, cy: 0, r: 1.6 }, 'sv-dial-centre');
  dial.append(ring, tick, hand, centre);
  const amp = el('span', 'sv-bar-amp ket', '0');
  bar.append(label, track, pct, dial, amp);
  return { bar, fill, marker, pct, amp, dial: { svg: dial, hand, tick } };
}

/* ---------- factory ---------- */

/**
 * Build a state view inside host. Empties host and adds class sv-root to it.
 * @param {HTMLElement} host
 * @param {{ numQubits: 1 | 2 | 3, wireLabels?: string[] }} options
 * @returns {{
 *   setState(state: Array<[number, number]>, opts?: { animate?: boolean }): void,
 *   setTarget(target: object | null): void,
 *   showMeasurement(m: { outcome: number, state: Array<[number, number]>, repeat?: boolean }): void,
 *   setCounts(counts: number[] | null): void,
 *   setNote(text: string | null): void,
 *   destroy(): void
 * }}
 */
export function createStateView(host, options) {
  const opts = options || {};
  const n = opts.numQubits;
  if (n !== 1 && n !== 2 && n !== 3) throw new Error('createStateView: numQubits must be 1, 2 or 3');
  const N = 1 << n;
  const wires = [];
  for (let q = 0; q < n; q++) wires.push((opts.wireLabels && opts.wireLabels[q]) || 'q' + q);

  host.textContent = '';
  host.classList.add('sv-root');
  host.dataset.qubits = String(n);
  host.dataset.collapsed = 'false';

  // Build the DOM.
  const spheresBox = el('div', 'sv-spheres');
  const spheres = wires.map((name, q) => buildSphere(q, n === 1, name));
  for (const s of spheres) spheresBox.append(s.fig);

  const barsBox = el('div', 'sv-bars');
  barsBox.setAttribute('role', 'list');
  barsBox.setAttribute('aria-label', 'Basis states: probability and phase');
  const bars = [];
  for (let k = 0; k < N; k++) {
    const b = buildBar(k, n);
    bars.push(b);
    barsBox.append(b.bar);
  }

  const readout = el('p', 'sv-readout ket');
  const note = el('p', 'sv-note');
  show(note, false);

  const controls = el('div', 'sv-controls');
  const btnMeasure = el('button', 'sv-measure', 'Measure');
  btnMeasure.type = 'button';
  const btnMany = el('button', 'sv-measure-many', 'Measure ×100');
  btnMany.type = 'button';
  const btnReprepare = el('button', 'sv-reprepare', 'Prepare again');
  btnReprepare.type = 'button';
  show(btnReprepare, false);
  controls.append(btnMeasure, btnMany, btnReprepare);

  const result = el('p', 'sv-result');
  result.setAttribute('aria-live', 'polite');

  const tally = el('div', 'sv-tally');
  show(tally, false);
  const tallyRows = el('div', 'sv-tally-rows');
  const tallyHead = el('div', 'sv-tally-head');
  const tallyTotal = el('span', 'sv-tally-total');
  const btnClear = el('button', 'sv-clear', 'Clear tally');
  btnClear.type = 'button';
  tallyHead.append(tallyTotal, btnClear);
  tally.append(tallyRows, tallyHead);

  host.append(spheresBox, barsBox, readout, note, controls, result, tally);

  // Internal state.
  let alive = true;
  let state = Array.from({ length: N }, (_, k) => [k === 0 ? 1 : 0, 0]);
  let collapsed = false;
  let target = null;
  let targetProbs = null;
  let phaseTicks = null;
  let ringVecs = spheres.map(() => null);
  let shownP = frameOf(state, n).probs;
  let shownV = frameOf(state, n).vecs;
  let anim = null;
  let flashTimer = 0;

  function emit(name, detail) {
    host.dispatchEvent(new CustomEvent(name, { bubbles: true, detail: detail }));
  }

  btnMeasure.addEventListener('click', () => emit('stateview:measure', { shots: 1 }));
  btnMany.addEventListener('click', () => emit('stateview:measure', { shots: 100 }));
  btnReprepare.addEventListener('click', () => emit('stateview:reprepare', {}));
  btnClear.addEventListener('click', () => emit('stateview:clearcounts', {}));

  function drawArrow(sp, v) {
    const len = Math.hypot(v[0], v[1], v[2]);
    const p = project(v[0], v[1], v[2]);
    const tipPt = screenAt(p, R);
    const sx = tipPt.x - C;
    const sy = tipPt.y - C;
    const sl = Math.hypot(sx, sy);
    sp.arrow.setAttribute('opacity', p.depth < 0 && len >= ARROW_MIN ? '0.45' : '1');
    if (len < ARROW_MIN) {
      show(sp.shaft, false);
      show(sp.head, false);
      show(sp.tip, false);
      return;
    }
    setLine(sp.shaft, C, C, tipPt.x, tipPt.y);
    show(sp.shaft, true);
    show(sp.tip, true);
    sp.tip.setAttribute('cx', tipPt.x.toFixed(2));
    sp.tip.setAttribute('cy', tipPt.y.toFixed(2));
    if (sl > 1e-6) {
      const ux = sx / sl;
      const uy = sy / sl;
      const bx = tipPt.x - ux * 9;
      const by = tipPt.y - uy * 9;
      const px = -uy * 5;
      const py = ux * 5;
      sp.head.setAttribute(
        'points',
        tipPt.x.toFixed(2) + ',' + tipPt.y.toFixed(2) + ' ' +
        (bx + px).toFixed(2) + ',' + (by + py).toFixed(2) + ' ' +
        (bx - px).toFixed(2) + ',' + (by - py).toFixed(2)
      );
      show(sp.head, true);
    } else {
      show(sp.head, false);
    }
  }

  /** Draw the displayed (possibly interpolated) probabilities and vectors. */
  function renderFrame() {
    for (let k = 0; k < N; k++) {
      bars[k].fill.style.width = (shownP[k] * 100).toFixed(2) + '%';
      bars[k].bar.classList.toggle(
        'sv-match',
        targetProbs !== null && Math.abs(shownP[k] - targetProbs[k]) <= MATCH_P
      );
    }
    for (let q = 0; q < n; q++) {
      const sp = spheres[q];
      drawArrow(sp, shownV[q]);
      const rv = ringVecs[q];
      sp.fig.classList.toggle('sv-match', rv !== null && dist(shownV[q], rv) <= MATCH_V);
    }
  }

  /** Dial hands and target ticks for the current state. */
  function layoutDials(st) {
    for (let k = 0; k < N; k++) {
      const d = bars[k].dial;
      const re = st[k][0];
      const im = st[k][1];
      const handOn = re * re + im * im >= EPS_P;
      const a = Math.atan2(im, re);
      if (handOn) setLine(d.hand, 0, 0, 9 * Math.cos(a), -9 * Math.sin(a));
      show(d.hand, handOn);
      const tickA = phaseTicks ? phaseTicks[k] : null;
      if (tickA !== null) setLine(d.tick, 7 * Math.cos(tickA), -7 * Math.sin(tickA), 11.5 * Math.cos(tickA), -11.5 * Math.sin(tickA));
      show(d.tick, tickA !== null);
      show(d.svg, handOn || tickA !== null);
    }
  }

  /** Text, amplitudes, negative marks and readout for a final (non-interpolated) state. */
  function updateText(st) {
    for (let k = 0; k < N; k++) {
      const re = st[k][0];
      const im = st[k][1];
      const p = re * re + im * im;
      bars[k].amp.textContent = ampText(re, im);
      bars[k].pct.textContent = Math.round(p * 100) + '%';
      bars[k].bar.classList.toggle('sv-bar--neg', Math.abs(im) < EPS_SHOW && re < -EPS_SHOW);
    }
    readout.textContent = readoutText(st, n);
    for (let q = 0; q < n; q++) {
      spheres[q].svg.setAttribute('aria-label', sphereLabel(wires[q], reducedBloch(st, q)));
    }
    layoutDials(st);
  }

  /** Target markers, goal rings and phase ticks, from the target and the current state. */
  function applyTarget() {
    targetProbs = null;
    phaseTicks = null;
    ringVecs = spheres.map(() => null);
    let goalQubit = -1;
    if (target) {
      if (target.kind === 'state') {
        targetProbs = target.state.map((a) => a[0] * a[0] + a[1] * a[1]);
        const aligned = alignPhase(target.state, state);
        phaseTicks = aligned.map((a) => (a[0] * a[0] + a[1] * a[1] > EPS_P ? Math.atan2(a[1], a[0]) : null));
        for (let q = 0; q < n; q++) ringVecs[q] = reducedBloch(target.state, q);
      } else if (target.kind === 'probs') {
        targetProbs = target.probs.slice();
      } else {
        goalQubit = target.qubit;
        ringVecs[target.qubit] = reducedBloch(target.state, 0);
      }
    }
    for (let k = 0; k < N; k++) {
      show(bars[k].marker, targetProbs !== null);
      if (targetProbs !== null) bars[k].marker.style.left = (targetProbs[k] * 100).toFixed(2) + '%';
    }
    for (let q = 0; q < n; q++) {
      const sp = spheres[q];
      const rv = ringVecs[q];
      show(sp.ring, rv !== null);
      if (rv !== null) {
        const pt = screenAt(project(rv[0], rv[1], rv[2]), R);
        sp.ring.setAttribute('cx', pt.x.toFixed(2));
        sp.ring.setAttribute('cy', pt.y.toFixed(2));
      }
      sp.fig.classList.toggle('sv-sphere--goal', goalQubit === q);
    }
    layoutDials(state);
    renderFrame();
  }

  function cancelSweep() {
    if (anim) {
      cancelAnimationFrame(anim.id);
      anim = null;
    }
  }

  function motionMs() {
    const raw = getComputedStyle(host).getPropertyValue('--t-slow').trim();
    const m = /^([\d.]+)(ms|s)$/.exec(raw);
    if (!m) return DEFAULT_MS;
    return m[2] === 's' ? parseFloat(m[1]) * 1000 : parseFloat(m[1]);
  }

  /** Move the displayed values to `to` over dur ms (linear), or snap when dur is 0. */
  function sweepTo(to, dur) {
    cancelSweep();
    if (dur <= 0 || typeof requestAnimationFrame !== 'function') {
      shownP = to.probs;
      shownV = to.vecs;
      renderFrame();
      return;
    }
    const from = { probs: shownP.slice(), vecs: shownV.map((v) => v.slice()) };
    const t0 = performance.now();
    anim = { id: 0 };
    const step = (now) => {
      if (!anim) return;
      const f = Math.min(1, Math.max(0, (now - t0) / dur));
      shownP = from.probs.map((p, k) => p + (to.probs[k] - p) * f);
      shownV = from.vecs.map((v, q) => v.map((c, j) => c + (to.vecs[q][j] - c) * f));
      renderFrame();
      if (f < 1) {
        anim.id = requestAnimationFrame(step);
      } else {
        anim = null;
      }
    };
    anim.id = requestAnimationFrame(step);
  }

  function leaveCollapsed() {
    collapsed = false;
    host.dataset.collapsed = 'false';
    result.textContent = '';
    btnMeasure.textContent = 'Measure';
    show(btnReprepare, false);
    clearTimeout(flashTimer);
    for (const b of bars) {
      b.bar.classList.remove('sv-measured', 'sv-flash');
    }
  }

  function renderTally(counts) {
    tallyRows.textContent = '';
    const total = counts.reduce((s, c) => s + c, 0);
    if (total === 0) {
      show(tally, false);
      tallyTotal.textContent = '';
      return;
    }
    const max = Math.max(...counts);
    for (let k = 0; k < N; k++) {
      const row = el('div', 'sv-tally-row');
      row.dataset.index = String(k);
      const label = el('span', 'sv-tally-label ket', ketOf(k, n));
      const track = el('span', 'sv-tally-track');
      const fill = el('span', 'sv-tally-fill');
      fill.style.width = ((counts[k] / max) * 100).toFixed(2) + '%';
      track.append(fill);
      const count = el('span', 'sv-tally-count', String(counts[k]));
      row.append(label, track, count);
      tallyRows.append(row);
    }
    tallyTotal.textContent = total + (total === 1 ? ' run' : ' runs');
    show(tally, true);
  }

  // First paint: |0...0>, no sweep.
  updateText(state);
  applyTarget();

  return {
    /**
     * Show this state; leaves collapsed mode. animate defaults to true (ignored under reduced motion).
     * @param {Array<[number, number]>} next
     * @param {{ animate?: boolean }} [o]
     */
    setState(next, o) {
      if (!alive) return;
      checkState(next, N, 'setState');
      const animate = !(o && o.animate === false);
      cancelSweep();
      clearTimeout(flashTimer);
      leaveCollapsed();
      state = cloneState(next);
      updateText(state);
      applyTarget();
      const to = frameOf(state, n);
      const dur = animate && !reducedMotion() ? motionMs() : 0;
      sweepTo(to, dur);
    },

    /**
     * Amber goal markers. null removes them.
     * @param {{ kind: 'state', state: Array<[number, number]> } | { kind: 'probs', probs: number[] } | { kind: 'qubit', qubit: number, state: Array<[number, number]> } | null} t
     */
    setTarget(t) {
      if (!alive) return;
      if (t == null) {
        target = null;
      } else if (t.kind === 'state') {
        checkState(t.state, N, 'setTarget');
        target = { kind: 'state', state: cloneState(t.state) };
      } else if (t.kind === 'probs') {
        if (!Array.isArray(t.probs) || t.probs.length !== N) throw new Error('setTarget: probs needs ' + N + ' entries');
        target = { kind: 'probs', probs: t.probs.slice() };
      } else if (t.kind === 'qubit') {
        if (!Number.isInteger(t.qubit) || t.qubit < 0 || t.qubit >= n) throw new Error('setTarget: qubit out of range');
        checkState(t.state, 2, 'setTarget');
        target = { kind: 'qubit', qubit: t.qubit, state: cloneState(t.state) };
      } else {
        throw new Error('setTarget: unknown kind ' + t.kind);
      }
      applyTarget();
    },

    /**
     * Collapsed mode: snap to a basis state, show the result line, reveal "Prepare again".
     * @param {{ outcome: number, state: Array<[number, number]>, repeat?: boolean }} m
     */
    showMeasurement(m) {
      if (!alive) return;
      if (!m || !Number.isInteger(m.outcome) || m.outcome < 0 || m.outcome >= N) {
        throw new Error('showMeasurement: outcome must be an index 0..' + (N - 1));
      }
      checkState(m.state, N, 'showMeasurement');
      cancelSweep();
      collapsed = true;
      host.dataset.collapsed = 'true';
      state = cloneState(m.state);
      updateText(state);
      applyTarget();
      const f = frameOf(state, n);
      shownP = f.probs;
      shownV = f.vecs;
      renderFrame();
      for (let k = 0; k < N; k++) bars[k].bar.classList.toggle('sv-measured', k === m.outcome);
      const bar = bars[m.outcome].bar;
      bar.classList.remove('sv-flash');
      void bar.offsetWidth; // restart the flash
      bar.classList.add('sv-flash');
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => bar.classList.remove('sv-flash'), 700);
      const ket = ketOf(m.outcome, n);
      btnMeasure.textContent = 'Measure again';
      show(btnReprepare, true);
      result.textContent = m.repeat
        ? 'Measured ' + ket + ' again. A collapsed state gives the same answer every time.'
        : 'Measured ' + ket + '. The state collapsed to ' + ket + '.';
    },

    /**
     * Tally of outcomes (length 2^n). null or all zeros hides it.
     * @param {number[] | null} counts
     */
    setCounts(counts) {
      if (!alive) return;
      if (counts == null) {
        show(tally, false);
        tallyRows.textContent = '';
        return;
      }
      if (!Array.isArray(counts) || counts.length !== N) throw new Error('setCounts: needs ' + N + ' entries');
      renderTally(counts.slice());
    },

    /**
     * One informational line above the controls. null hides it.
     * @param {string | null} text
     */
    setNote(text) {
      if (!alive) return;
      show(note, Boolean(text));
      note.textContent = text || '';
    },

    /** Remove everything this view built and cancel any running animation. */
    destroy() {
      alive = false;
      cancelSweep();
      clearTimeout(flashTimer);
      host.textContent = '';
      host.classList.remove('sv-root');
      delete host.dataset.qubits;
      delete host.dataset.collapsed;
    },
  };
}
