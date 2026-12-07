// js/main.js: app shell (WP4, SPEC §8). Router, screens, level play loop, sandbox, dialogs.
// Choices (SPEC allows only choices that change no contract):
//  - The bench (editor + state view + tally + step control) is shared by the level and sandbox
//    screens through mountBench(); the level screen adds cases, evaluation, hints and dialogs.
//  - A solved circuit is celebrated once: the key is JSON of its ops. Any unsolved circuit re-arms.
//  - "Disabled" shell buttons use aria-disabled so they keep focus when they turn off.
//  - Level text is only ever inserted with textContent (the h() helper creates text nodes).

import { GATE_IDS, GATE_INFO, assetUrl } from './gateinfo.js';
import { CHAPTERS, LEVELS, SANDBOX, getLevel } from './levels.js';
import { runCircuit, measureAll, outcomeDistribution, sampleCounts, basisState, validateCircuit } from './quantum.js';
import { evaluate, targetView, startLabels, initialCircuit, createProgress, resolveState } from './game.js';
import { createCircuitEditor } from './ui/circuit.js';
import { createStateView } from './ui/stateview.js';

const MEASURE_NOTE = 'This circuit measures part-way through, so each run can end differently. You are looking at one run.';
const WIN_DELAY_MS = 600;
const NAV_KEY = { home: null, levels: 'levels', level: 'levels', sandbox: 'sandbox', notes: 'notes' };

const progress = createProgress(LEVELS);
const main = document.getElementById('app-main');
const header = document.getElementById('app-header');
const live = document.getElementById('app-live');
const dialogReturn = new WeakMap();
let current = null;

/* ------------------------------------------------------------------ helpers */

/**
 * Create an element. String children become text nodes (never HTML).
 * Props: class, any attribute; functions under on<event> become listeners; null/false/undefined are skipped.
 * @param {string} tag
 * @param {Record<string, any>} props
 * @param {...any} kids
 * @returns {HTMLElement}
 */
function h(tag, props, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

/** @param {string} text announced politely through #app-live */
function announce(text) {
  live.textContent = '';
  setTimeout(() => { live.textContent = text; }, 50);
}

/** Row of three stars; `filled` of them are solid. Read as one image with a text label. */
function starRow(filled, label) {
  const row = h('span', { class: 'app-stars', role: 'img', 'aria-label': label });
  for (let i = 1; i <= 3; i += 1) {
    row.append(h('img', {
      src: assetUrl(i <= filled ? 'assets/star.svg' : 'assets/star-empty.svg'),
      alt: '', width: 22, height: 22,
    }));
  }
  return row;
}

function setStars(el, filled, label) {
  el.replaceChildren(starRow(filled, label));
}

/** A shell button that can be "off" without losing focus (aria-disabled, not disabled). */
function setOff(btn, off) {
  btn.setAttribute('aria-disabled', off ? 'true' : 'false');
}

function isOff(btn) {
  return btn.getAttribute('aria-disabled') === 'true';
}

function zeros(k) {
  return new Array(k).fill(0);
}

function cloneOps(ops) {
  return ops.map((op) => ({ ...op, qubits: [...op.qubits] }));
}

function isValidCircuit(circuit) {
  try {
    return validateCircuit(circuit).ok;
  } catch {
    return false;
  }
}

/**
 * Native <dialog> whose focus goes back to `returnTo` (an element, or a function) when it closes.
 * @param {string} id
 * @param {string} labelledBy id of the heading inside
 * @param {any[]} kids
 */
function makeDialog(id, labelledBy, kids) {
  const dlg = h('dialog', { id, class: 'app-dialog', 'aria-labelledby': labelledBy }, ...kids);
  // Escape and other native closes land here. Button closes use closeDialog() and already cleared the target.
  dlg.addEventListener('close', () => {
    const target = dialogReturn.get(dlg);
    dialogReturn.delete(dlg);
    focusAfterClose(target);
  });
  return dlg;
}

/**
 * Move focus after a dialog closes. Deferred by one task because the browser also restores focus
 * to whatever had it before showModal(), and that restore must not win.
 */
function focusAfterClose(target) {
  setTimeout(() => {
    if (typeof target === 'function') target();
    else if (target && target.isConnected) target.focus();
  }, 0);
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';
/** dlg -> { backdrop, opener, onKey } while a dialog is open through the fallback below. */
const fallbackOpen = new WeakMap();

/**
 * Every modal open and close goes through these two helpers. Browsers with showModal() (Safari 15.4+,
 * all current engines) get the native modal. Older ones get the same thing by hand: the `open` attribute,
 * a backdrop element, Escape to close, Tab kept inside, focus moved in and back to the opener.
 */
function showModal(dlg) {
  if (dlg.open) return;
  if (typeof dlg.showModal === 'function') {
    dlg.showModal();
    return;
  }
  const opener = document.activeElement;
  const backdrop = h('div', { class: 'app-dialog-backdrop' });
  dlg.before(backdrop);
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      hideModal(dlg);
    } else if (e.key === 'Tab') {
      trapTab(e, dlg);
    }
  };
  document.addEventListener('keydown', onKey, true);
  fallbackOpen.set(dlg, { backdrop, opener, onKey });
  dlg.classList.add('app-dialog--fallback');
  dlg.setAttribute('tabindex', '-1');
  dlg.setAttribute('open', '');
  const first = dlg.querySelector(FOCUSABLE);
  (first ?? dlg).focus();
}

function hideModal(dlg) {
  const fb = fallbackOpen.get(dlg);
  if (!fb) {
    if (dlg.open) dlg.close();
    return;
  }
  fallbackOpen.delete(dlg);
  document.removeEventListener('keydown', fb.onKey, true);
  fb.backdrop.remove();
  dlg.removeAttribute('open');
  dlg.removeAttribute('tabindex');
  dlg.classList.remove('app-dialog--fallback');
  if (fb.opener && fb.opener.isConnected) fb.opener.focus();
  // The same event a native close fires, so makeDialog's focus return runs.
  dlg.dispatchEvent(new Event('close'));
}

function trapTab(e, dlg) {
  const items = [...dlg.querySelectorAll(FOCUSABLE)].filter((el) => !el.disabled);
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  const at = document.activeElement;
  if (e.shiftKey && (at === first || !dlg.contains(at))) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (at === last || !dlg.contains(at))) {
    e.preventDefault();
    first.focus();
  }
}

function openDialog(dlg, returnTo) {
  if (dlg.open) return;
  dialogReturn.set(dlg, returnTo ?? null);
  showModal(dlg);
}

/** Close a dialog from one of its buttons and return focus to its opener. */
function closeDialog(dlg) {
  const target = dialogReturn.get(dlg) ?? null;
  dialogReturn.delete(dlg);
  hideModal(dlg);
  focusAfterClose(target);
}

/** Close a dialog without moving focus back (used when the dialog leads to another screen). */
function leaveDialog(dlg) {
  dialogReturn.delete(dlg);
  hideModal(dlg);
}

/* ------------------------------------------------------------------ routing */

/** @returns {{name: string, id?: string, to?: string}} */
function parseRoute() {
  // "#app-main" is the skip-link target (an in-page anchor, not a route): leave the current screen alone.
  if (location.hash === '#app-main') return { name: 'keep' };
  const parts = location.hash.replace(/^#/, '').split('/').filter(Boolean);
  if (parts.length === 0) return { name: 'home' };
  if (parts.length === 1 && ['levels', 'sandbox', 'notes'].includes(parts[0])) return { name: parts[0] };
  if (parts.length === 2 && parts[0] === 'level') {
    try {
      return { name: 'level', id: decodeURIComponent(parts[1]) };
    } catch {
      return { name: 'redirect', to: '#/levels' };
    }
  }
  return { name: 'redirect', to: '#/' };
}

/** Change the hash; `replace` avoids a history entry (used for redirects). */
function go(hash, replace = false) {
  if (replace) {
    history.replaceState(null, '', hash);
    route();
  } else {
    location.hash = hash;
  }
}

function route() {
  const r = parseRoute();
  if (r.name === 'keep') return;
  if (r.name === 'redirect') {
    go(r.to, true);
    return;
  }
  if (r.name === 'level') {
    const lv = getLevel(r.id);
    if (!lv || !progress.isUnlocked(lv.id)) {
      go('#/levels', true);
      return;
    }
  }
  if (current) {
    try {
      current.destroy?.();
    } catch (err) {
      console.error(err);
    }
    current = null;
  }
  let screen;
  try {
    screen = buildScreen(r);
  } catch (err) {
    console.error(err);
    screen = errorScreen();
  }
  renderHeader(NAV_KEY[r.name]);
  main.replaceChildren(screen.el);
  document.title = screen.title === 'Phase Loom' ? 'Phase Loom' : `${screen.title} · Phase Loom`;
  window.scrollTo(0, 0);
  const heading = screen.el.querySelector('h1');
  if (heading) {
    heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  }
  current = screen;
  try {
    screen.init?.();
  } catch (err) {
    console.error(err);
  }
}

function buildScreen(r) {
  switch (r.name) {
    case 'levels': return levelsScreen();
    case 'level': return levelScreen(getLevel(r.id));
    case 'sandbox': return sandboxScreen();
    case 'notes': return notesScreen();
    default: return homeScreen();
  }
}

function errorScreen() {
  return {
    title: 'Something went wrong',
    el: h('section', { class: 'app-screen' },
      h('h1', {}, 'Something went wrong'),
      h('p', {}, 'Reload the page. Your progress is kept in this browser.'),
      h('a', { class: 'app-btn', href: '#/' }, 'Home')),
  };
}

/** Header is outside #app-main and is rebuilt on every route and whenever the star total changes. */
function renderHeader(activeKey) {
  const total = progress.totalStars();
  const max = progress.maxStars();
  const link = (href, text, key) => h('a', { href, 'aria-current': activeKey === key ? 'page' : null }, text);
  header.replaceChildren(h('div', { class: 'app-bar' },
    h('a', { class: 'app-brand', href: '#/' },
      h('img', { src: assetUrl('assets/logo-mark.svg'), alt: 'Phase Loom home', width: 40, height: 40 })),
    h('nav', { class: 'app-nav', 'aria-label': 'Main' },
      link('#/levels', 'Levels', 'levels'),
      link('#/sandbox', 'Sandbox', 'sandbox'),
      link('#/notes', 'Field notes', 'notes')),
    h('a', { class: 'app-starcount', href: '#/levels', title: 'Stars earned' },
      h('img', { src: assetUrl('assets/star.svg'), alt: '', width: 18, height: 18 }),
      `${total} / ${max}`)));
}

/* ------------------------------------------------------------------ home, map, notes */

function homeScreen() {
  const el = h('section', { class: 'app-home', 'aria-labelledby': 'home-title' },
    h('h1', { id: 'home-title', class: 'app-home-title' },
      h('img', { src: assetUrl('assets/logo.svg'), alt: 'Phase Loom', width: 350, height: 72 })),
    h('img', { class: 'app-home-mote', src: assetUrl('assets/mascot.svg'), alt: '', width: 160, height: 160 }),
    h('p', { class: 'app-pitch' },
      'Sixteen short puzzles take you from flipping a bit to teleporting a qubit, with every step visible.'),
    h('div', { class: 'app-actions' },
      h('a', { class: 'app-btn app-btn--primary', href: `#/level/${progress.firstUnsolvedId()}` }, 'Play'),
      h('a', { class: 'app-btn', href: '#/levels' }, 'Level map'),
      h('a', { class: 'app-btn', href: '#/sandbox' }, 'Sandbox')),
    h('p', { class: 'app-meta' },
      `${progress.totalStars()} of ${progress.maxStars()} stars. `,
      h('a', { href: '#/notes' }, 'Field notes')));
  return { title: 'Phase Loom', el };
}

function levelCard(lv, number) {
  const unlocked = progress.isUnlocked(lv.id);
  const saved = progress.result(lv.id);
  const stars = unlocked && saved ? saved.stars : 0;
  const body = [
    h('span', { class: 'app-card-num' }, `Level ${number}`),
    h('span', { class: 'app-card-title' }, lv.title),
    starRow(stars, unlocked ? `${stars} of 3 stars` : 'Locked'),
    unlocked ? null : h('span', { class: 'app-meta' }, 'Locked'),
  ];
  if (!unlocked) {
    return h('div', { class: 'app-card app-card--locked', 'aria-disabled': 'true' }, body);
  }
  return h('a', { class: 'app-card', href: `#/level/${lv.id}` }, body);
}

function levelsScreen() {
  const chapters = CHAPTERS.map((ch) => {
    const cards = LEVELS
      .map((lv, i) => (lv.chapter === ch.id ? h('li', {}, levelCard(lv, i + 1)) : null))
      .filter(Boolean);
    return h('section', { class: 'app-chapter', 'aria-labelledby': `ch-${ch.id}` },
      h('h2', { id: `ch-${ch.id}`, class: 'app-h2' }, ch.title),
      h('ul', { class: 'app-cards' }, cards));
  });
  const el = h('section', { class: 'app-screen' },
    h('h1', {}, 'Levels'),
    h('p', { class: 'app-meta' }, `${progress.totalStars()} of ${progress.maxStars()} stars`),
    chapters);
  return { title: 'Levels', el };
}

function notesScreen() {
  const myths = LEVELS
    .map((lv, i) => ({ lv, number: i + 1 }))
    .filter(({ lv }) => lv.myth)
    .map(({ lv, number }) => {
      const solved = progress.result(lv.id) !== null;
      return h('li', { class: 'app-card' },
        h('p', { class: 'app-label' }, `Level ${number} · ${lv.title}`),
        solved
          ? [
            h('p', { class: 'app-label' }, 'Myth'),
            h('p', {}, lv.myth.claim),
            h('p', { class: 'app-label' }, 'What’s true'),
            h('p', {}, lv.myth.truth),
          ]
          : h('p', { class: 'app-meta' }, `Solve level ${number} to reveal`));
    });
  const collected = LEVELS.filter((lv) => lv.myth && progress.result(lv.id) !== null).length;
  const totalMyths = LEVELS.filter((lv) => lv.myth).length;
  const gates = GATE_IDS
    .filter((id) => id !== 'ORACLE')
    .map((id) => {
      const g = GATE_INFO[id];
      return h('li', { class: 'app-gate' },
        h('img', { src: assetUrl(g.icon), alt: '', width: 56, height: 56 }),
        h('div', {},
          h('p', { class: 'app-gate-name' }, g.name),
          h('p', { class: 'app-meta' }, g.blurb)));
    });

  const btnReset = h('button', {
    type: 'button', class: 'app-btn app-btn--danger', id: 'btn-reset',
    onclick: () => openDialog(dlgReset, btnReset),
  }, 'Reset progress');
  const dlgReset = makeDialog('dlg-reset', 'reset-title', [
    h('h2', { id: 'reset-title', class: 'app-h2' }, 'Reset all progress?'),
    h('p', {}, 'Stars, seen concept cards and the sandbox circuit will be removed. This cannot be undone.'),
    h('div', { class: 'app-dialog-actions' },
      h('button', { type: 'button', class: 'app-btn', onclick: () => closeDialog(dlgReset) }, 'Cancel'),
      h('button', {
        type: 'button', class: 'app-btn app-btn--danger',
        onclick: () => {
          progress.reset();
          leaveDialog(dlgReset);
          route();
        },
      }, 'Reset progress')),
  ]);

  const el = h('section', { class: 'app-screen' },
    h('h1', {}, 'Field notes'),
    h('section', { class: 'app-block', 'aria-labelledby': 'myths-h' },
      h('h2', { id: 'myths-h', class: 'app-h2' }, 'Myth cards'),
      h('p', { class: 'app-meta' }, `${collected} of ${totalMyths} collected`),
      h('ul', { class: 'app-myths' }, myths)),
    h('section', { class: 'app-block', 'aria-labelledby': 'gates-h' },
      h('h2', { id: 'gates-h', class: 'app-h2' }, 'Gate reference'),
      h('ul', { class: 'app-gates' }, gates)),
    h('section', { class: 'app-block', 'aria-labelledby': 'progress-h' },
      h('h2', { id: 'progress-h', class: 'app-h2' }, 'Progress'),
      h('p', { class: 'app-meta' }, 'Progress is saved in this browser only.'),
      btnReset),
    dlgReset);
  return { title: 'Field notes', el };
}

/* ------------------------------------------------------------------ shared bench */

const STEP_NOTE_ID = 'level-step';

/**
 * The play area shared by the level and sandbox screens: editor, state view, tally, step control,
 * and the measurement wiring of SPEC §8.4. The caller builds the hosts and calls refresh() once.
 * @param {object} cfg
 * @returns {{editor: object, refresh: (opts?: {resetTally?: boolean}) => void, destroy: () => void}}
 */
function mountBench(cfg) {
  const {
    circuitHost, stateHost, stepHost, numQubits, columns, allowedGates, wireLabels,
    circuit, startLabelList, getCase, getTarget, onChange, onRefresh,
  } = cfg;
  const editor = createCircuitEditor(circuitHost, {
    numQubits, columns, allowedGates, circuit, wireLabels, startLabels: startLabelList,
  });
  const view = createStateView(stateHost, { numQubits, wireLabels });

  let counts = zeros(2 ** numQubits);
  let collapsed = null;   // null, or the basis State after a measurement
  let baseState = null;   // the state currently prepared (before any measurement)
  let cursor = null;      // null = all columns run

  const countEl = h('span', { class: 'app-step-count' });
  const btnBack = h('button', { type: 'button', class: 'app-btn', id: 'btn-step-back' }, 'Step back');
  const btnFwd = h('button', { type: 'button', class: 'app-btn', id: 'btn-step-fwd' }, 'Step forward');
  const btnEnd = h('button', { type: 'button', class: 'app-btn', id: 'btn-step-end' }, 'Run to end');
  stepHost.id = STEP_NOTE_ID;
  stepHost.setAttribute('role', 'group');
  stepHost.setAttribute('aria-label', 'Step through the circuit');
  stepHost.replaceChildren(btnBack, countEl, btnFwd, btnEnd);
  btnBack.addEventListener('click', () => { if (!isOff(btnBack)) moveCursor(-1); });
  btnFwd.addEventListener('click', () => { if (!isOff(btnFwd)) moveCursor(1); });
  btnEnd.addEventListener('click', () => {
    if (isOff(btnEnd)) return;
    cursor = null;
    editor.setCursor(null);
    refresh();
  });

  function moveCursor(delta) {
    const k = (cursor ?? columns) + delta;
    if (k <= 0) cursor = 0;
    else if (k >= columns) cursor = null;
    else cursor = k;
    editor.setCursor(cursor);
    refresh();
  }

  function syncStep() {
    const k = cursor ?? columns;
    countEl.textContent = `Step ${k} of ${columns}`;
    setOff(btnBack, k <= 0);
    setOff(btnFwd, cursor === null);
    setOff(btnEnd, cursor === null);
  }

  /** Run the circuit for the current case and show it. The shell never simulates more than this. */
  function refresh(opts = {}) {
    if (opts.resetTally) {
      counts = zeros(2 ** numQubits);
      view.setCounts(null);
    }
    const circuit2 = editor.getCircuit();
    const { start, custom } = getCase();
    const run = runCircuit(circuit2, start, { custom, upTo: cursor ?? undefined });
    baseState = run.state;
    collapsed = null;
    view.setTarget(getTarget());
    view.setState(run.state);
    view.setNote(circuit2.ops.some((op) => op.gate === 'MEASURE') ? MEASURE_NOTE : null);
    syncStep();
    onRefresh?.(circuit2);
  }

  circuitHost.addEventListener('circuit:change', (e) => {
    cursor = null;
    editor.setCursor(null);
    onChange?.(e.detail.circuit);
    refresh({ resetTally: true });
  });

  stateHost.addEventListener('stateview:measure', (e) => {
    const circuit2 = editor.getCircuit();
    const { start, custom } = getCase();
    if (e.detail.shots === 100) {
      const add = sampleCounts(outcomeDistribution(circuit2, start, { custom }), 100);
      counts = counts.map((c, k) => c + add[k]);
      view.setCounts(counts);
      return;
    }
    if (collapsed) {
      const again = measureAll(collapsed);
      view.showMeasurement({ outcome: again.outcome, state: again.state, repeat: true });
      return;
    }
    const run = runCircuit(circuit2, start, { custom });
    const m = measureAll(run.state);
    collapsed = m.state;
    counts = counts.map((c, k) => c + (k === m.outcome ? 1 : 0));
    view.showMeasurement({ outcome: m.outcome, state: m.state });
    view.setCounts(counts);
  });

  stateHost.addEventListener('stateview:reprepare', () => {
    collapsed = null;
    view.setState(baseState);
  });

  stateHost.addEventListener('stateview:clearcounts', () => {
    counts = zeros(2 ** numQubits);
    view.setCounts(null);
  });

  return {
    editor,
    refresh,
    destroy() {
      editor.destroy();
      view.destroy();
    },
  };
}

/* ------------------------------------------------------------------ level screen */

function levelScreen(level) {
  const n = level.numQubits;
  const number = LEVELS.indexOf(level) + 1;
  const multi = level.cases.length > 1;
  let caseIndex = 0;
  let hintsShown = 0;
  let celebratedKey = null;
  let winTimer = null;
  let lastWin = null;
  let bench = null;
  let tabs = [];

  const title = h('h1', { id: 'level-title' }, `${number} · ${level.title}`);
  const starsEl = h('span', { id: 'level-stars', class: 'app-level-stars' });
  const gateEl = h('span', { id: 'level-gatecount', class: 'app-meta' });
  const bestEl = h('span', { id: 'level-best', class: 'app-meta' });
  const goalEl = h('p', { id: 'level-goal', class: 'app-goal' }, level.goalText);
  const conceptBtn = h('button', {
    type: 'button', class: 'app-btn', id: 'btn-concept',
    onclick: () => openConcept(conceptBtn),
  }, 'Concept');

  tabs = level.cases.map((cs, i) => {
    const tick = h('span', { class: 'app-tick', 'aria-hidden': 'true' });
    const passed = h('span', { class: 'sr-only' });
    const btn = h('button', {
      type: 'button', role: 'tab', id: `level-tab-${i}`,
      'aria-controls': 'state-host', 'aria-selected': i === 0 ? 'true' : 'false',
      tabindex: i === 0 ? '0' : '-1',
      onclick: () => selectCase(i),
      onkeydown: (e) => tabKey(e, i),
    }, `${level.caseNoun ?? 'Case'}: ${cs.name}`, tick, passed);
    return { btn, tick, passed };
  });
  const casesEl = multi
    ? h('div', { id: 'level-cases', role: 'tablist', 'aria-label': 'Test cases' }, tabs.map((t) => t.btn))
    : null;

  const stateHost = h('div', {
    id: 'state-host', class: 'app-state',
    role: multi ? 'tabpanel' : null,
    'aria-labelledby': multi ? 'level-tab-0' : null,
  });
  const circuitHost = h('div', { id: 'circuit-host', class: 'app-loom' });
  const stepHost = h('div', { id: STEP_NOTE_ID, class: 'app-step' });

  const hintBtn = h('button', { type: 'button', class: 'app-btn', id: 'btn-hint', onclick: showHint }, 'Show a hint');
  const hintPanel = h('div', { id: 'hint-panel', class: 'app-hint-panel', hidden: true });

  const conceptImg = h('img', {
    class: 'app-concept-img', src: assetUrl(level.concept.visual),
    alt: level.concept.visualAlt, width: 280, height: 140,
  });
  const dlgConcept = makeDialog('dlg-concept', 'concept-title', [
    h('p', { class: 'app-label' }, `Level ${number} · ${level.title}`),
    h('h2', { id: 'concept-title', class: 'app-h2' }, level.concept.heading),
    level.concept.body.map((p) => h('p', {}, p)),
    conceptImg,
    h('p', { class: 'app-goal' }, h('strong', {}, 'Goal. '), level.goalText),
    h('div', { class: 'app-dialog-actions' },
      h('button', { type: 'button', class: 'app-btn app-btn--primary', onclick: () => closeDialog(dlgConcept) }, 'Start')),
  ]);

  const winStarsEl = h('div', { id: 'win-stars', class: 'app-level-stars' });
  const winBeads = h('p', { id: 'win-beads' });
  const winBest = h('p', { id: 'win-best', class: 'app-meta' });
  const winNext = h('button', {
    type: 'button', class: 'app-btn app-btn--primary', id: 'win-next',
    onclick: () => {
      const nextId = progress.nextLevelId(level.id);
      leaveDialog(dlgWin);
      go(nextId ? `#/level/${nextId}` : '#/levels');
    },
  }, 'Next level');
  const winKeep = h('button', {
    type: 'button', class: 'app-btn', id: 'win-keep',
    onclick: () => closeDialog(dlgWin),
  }, 'Keep going');
  const winMap = h('a', {
    class: 'app-btn', id: 'win-map', href: '#/levels',
    onclick: () => leaveDialog(dlgWin),
  }, 'Level map');
  const dlgWin = makeDialog('dlg-win', 'win-title', [
    h('img', { class: 'app-cheer', src: assetUrl('assets/mascot-cheer.svg'), alt: '', width: 120, height: 120 }),
    h('h2', { id: 'win-title', class: 'app-h2' }, 'Solved'),
    winStarsEl,
    winBest,
    winBeads,
    h('p', { id: 'win-text' }, level.winText),
    level.myth
      ? h('div', { class: 'app-myth', id: 'win-myth' },
        h('p', { class: 'app-label' }, 'Myth'),
        h('p', {}, level.myth.claim),
        h('p', { class: 'app-label' }, 'What’s true'),
        h('p', {}, level.myth.truth))
      : null,
    h('div', { class: 'app-dialog-actions' }, winNext, winKeep, winMap),
  ]);

  const el = h('section', { class: 'app-screen app-level', 'aria-labelledby': 'level-title' },
    h('div', { class: 'app-level-head' },
      h('a', { class: 'app-btn app-btn--quiet app-back', href: '#/levels' }, '‹ Levels'),
      title,
      h('div', { class: 'app-level-meta' }, starsEl, gateEl, bestEl)),
    h('div', { class: 'app-goal-row' }, goalEl, conceptBtn),
    h('div', { class: 'app-level-body' },
      h('div', { class: 'app-side' }, casesEl, stateHost),
      h('div', { class: 'app-level-main' },
        circuitHost,
        stepHost,
        h('div', { class: 'app-hints' },
          h('div', { class: 'app-hint-head' }, hintBtn),
          hintPanel))),
    dlgConcept,
    dlgWin);

  function caseFor() {
    const cs = level.cases[caseIndex];
    return { start: resolveState(cs.start, n), custom: cs.custom };
  }

  function selectCase(i) {
    if (!bench || i === caseIndex) return;
    caseIndex = i;
    tabs.forEach((t, j) => {
      t.btn.setAttribute('aria-selected', String(j === i));
      t.btn.tabIndex = j === i ? 0 : -1;
    });
    stateHost.setAttribute('aria-labelledby', `level-tab-${i}`);
    bench.editor.setStartLabels(startLabels(level, i));
    bench.refresh({ resetTally: true });
  }

  function tabKey(e, i) {
    const last = tabs.length - 1;
    let j = null;
    if (e.key === 'ArrowRight') j = i === last ? 0 : i + 1;
    else if (e.key === 'ArrowLeft') j = i === 0 ? last : i - 1;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = last;
    if (j === null) return;
    e.preventDefault();
    tabs[j].btn.focus();
    selectCase(j);
  }

  function renderHint() {
    const total = level.hints.length;
    if (hintsShown === 0) {
      hintPanel.hidden = true;
      hintPanel.replaceChildren();
    } else {
      hintPanel.hidden = false;
      hintPanel.replaceChildren(
        h('img', { src: assetUrl('assets/mascot.svg'), alt: '', width: 72, height: 72 }),
        h('div', {},
          h('p', { class: 'app-label' }, `Mote · Hint ${hintsShown} of ${total}`),
          h('p', {}, level.hints[hintsShown - 1])));
    }
    hintBtn.textContent = hintsShown === 0 ? 'Show a hint' : (hintsShown < total ? 'Next hint' : 'All hints shown');
    setOff(hintBtn, hintsShown >= total);
  }

  function showHint() {
    if (isOff(hintBtn)) return;
    hintsShown += 1;
    renderHint();
    announce(`Hint ${hintsShown} of ${level.hints.length}: ${level.hints[hintsShown - 1]}`);
  }

  function openConcept(returnTo) {
    openDialog(dlgConcept, returnTo);
  }

  function openWin() {
    winTimer = null;
    if (!lastWin || dlgWin.open) return;
    const { stars, gates, stored } = lastWin;
    setStars(winStarsEl, stars, `${stars} of 3 stars earned`);
    winBest.textContent = stored.stars !== stars ? `Best so far: ${stored.stars} of 3 stars.` : '';
    winBest.hidden = stored.stars === stars;
    const beads = gates === 1 ? '1 bead' : `${gates} beads`;
    winBeads.textContent = stars < 3
      ? `You used ${beads}; three stars at ${level.par} or fewer.`
      : `You used ${beads}.`;
    const nextId = progress.nextLevelId(level.id);
    winNext.textContent = nextId ? 'Next level' : 'Back to the map';
    winMap.hidden = !nextId;
    winKeep.textContent = stars === 3 ? 'Keep going' : 'Keep trying for 3 stars';
    openDialog(dlgWin, () => bench?.editor.focus());
  }

  /** Runs after every circuit change, case switch and cursor move. Uses the full circuit only. */
  function onLevelRefresh(circuit) {
    const result = evaluate(level, circuit);
    gateEl.textContent = `Beads: ${result.gateCount} · 3★ at ${level.par} or fewer`;
    tabs.forEach((t, i) => {
      const pass = result.cases[i] ? result.cases[i].pass : false;
      t.tick.textContent = pass ? '✓' : '';
      t.passed.textContent = pass ? ' (passed)' : '';
    });

    if (!result.solved) {
      celebratedKey = null;
      clearTimeout(winTimer);
      winTimer = null;
    } else {
      const key = JSON.stringify(circuit.ops);
      if (key !== celebratedKey) {
        celebratedKey = key;
        const stored = progress.recordWin(level.id, { stars: result.stars, gates: result.gateCount });
        lastWin = { stars: result.stars, gates: result.gateCount, stored };
        renderHeader('levels');
        announce(`${level.title} solved with ${result.stars} of 3 stars.`);
        clearTimeout(winTimer);
        winTimer = setTimeout(openWin, WIN_DELAY_MS);
      }
    }

    setStars(starsEl, result.solved ? result.stars : 0,
      result.solved ? `${result.stars} of 3 stars with this circuit` : 'Not solved yet');
    const best = progress.result(level.id);
    bestEl.textContent = best ? `Best: ${best.stars} of 3 stars` : 'Best: none yet';
  }

  return {
    title: level.title,
    el,
    init() {
      bench = mountBench({
        circuitHost,
        stateHost,
        stepHost,
        numQubits: n,
        columns: level.columns,
        allowedGates: level.allowedGates,
        wireLabels: level.wireLabels,
        circuit: initialCircuit(level),
        startLabelList: startLabels(level, 0),
        getCase: caseFor,
        getTarget: () => targetView(level, caseIndex),
        onChange: null,
        onRefresh: onLevelRefresh,
      });
      renderHint();
      bench.refresh();
      if (!progress.conceptSeen(level.id)) {
        progress.markConceptSeen(level.id);
        openConcept(() => bench?.editor.focus());
      }
    },
    destroy() {
      clearTimeout(winTimer);
      winTimer = null;
      for (const dlg of [dlgConcept, dlgWin]) {
        dialogReturn.delete(dlg);
        hideModal(dlg);
      }
      bench?.destroy();
      bench = null;
    },
  };
}

/* ------------------------------------------------------------------ sandbox */

function restoreSandbox(saved) {
  if (saved && [1, 2, 3].includes(saved.numQubits) && Array.isArray(saved.ops)
    && isValidCircuit({ numQubits: saved.numQubits, columns: SANDBOX.columns, ops: saved.ops })) {
    return saved;
  }
  return { numQubits: SANDBOX.defaultQubits, ops: [] };
}

/** Order-free key of a circuit's ops, for comparing with a preset. */
function opsKey(ops) {
  return ops.map((op) => `${op.gate}:${[...op.qubits].sort().join(',')}@${op.col}`).sort().join('|');
}

function sandboxScreen() {
  const start = restoreSandbox(progress.getSandbox());
  const qubitSel = h('select', { id: 'sandbox-qubits' },
    [1, 2, 3].map((k) => h('option', { value: String(k) }, `${k} qubit${k > 1 ? 's' : ''}`)));
  qubitSel.value = String(start.numQubits);
  const presetSel = h('select', { id: 'sandbox-preset' },
    h('option', { value: '' }, 'Empty'),
    SANDBOX.presets.map((p) => h('option', { value: p.id }, p.title)));
  const customOpt = h('option', { value: 'custom' }, 'Custom');
  const area = h('div', { class: 'app-bench-area' });
  let bench = null;

  function currentOps() {
    return bench ? bench.editor.getCircuit().ops : [];
  }

  /** Shows the preset whose circuit this is, "Empty" for none, or "Custom" when it matches no preset. */
  function syncPreset(numQubits, ops) {
    const key = opsKey(ops);
    let value = '';
    if (ops.length) {
      const match = SANDBOX.presets.find((p) => p.numQubits === numQubits && opsKey(p.ops) === key);
      value = match ? match.id : 'custom';
    }
    if (value === 'custom') {
      if (!customOpt.isConnected) presetSel.append(customOpt);
    } else {
      customOpt.remove();
    }
    presetSel.value = value;
  }

  function build(numQubits, ops) {
    syncPreset(numQubits, ops);
    bench?.destroy();
    bench = null;
    const circuitHost = h('div', { id: 'circuit-host', class: 'app-loom' });
    const stateHost = h('div', { id: 'state-host', class: 'app-state' });
    const stepHost = h('div', { id: STEP_NOTE_ID, class: 'app-step' });
    area.replaceChildren(h('div', { class: 'app-level-body' },
      h('div', { class: 'app-side' }, stateHost),
      h('div', { class: 'app-level-main' }, circuitHost, stepHost)));
    bench = mountBench({
      circuitHost,
      stateHost,
      stepHost,
      numQubits,
      columns: SANDBOX.columns,
      allowedGates: SANDBOX.allowedGates,
      wireLabels: undefined,
      circuit: { numQubits, columns: SANDBOX.columns, ops: cloneOps(ops) },
      startLabelList: Array.from({ length: numQubits }, () => '|0⟩'),
      getCase: () => ({ start: basisState(numQubits, 0), custom: undefined }),
      getTarget: () => null,
      onChange: (circuit) => {
        progress.setSandbox({ numQubits, ops: circuit.ops });
        syncPreset(numQubits, circuit.ops);
      },
      onRefresh: null,
    });
    bench.refresh();
  }

  qubitSel.addEventListener('change', () => {
    const n = Number(qubitSel.value);
    const kept = currentOps().filter((op) => op.qubits.every((q) => q < n));
    const ops = isValidCircuit({ numQubits: n, columns: SANDBOX.columns, ops: kept }) ? kept : [];
    progress.setSandbox({ numQubits: n, ops });
    build(n, ops);
  });

  presetSel.addEventListener('change', () => {
    if (presetSel.value === 'custom') return; // only the circuit already shown is "Custom"
    const preset = SANDBOX.presets.find((p) => p.id === presetSel.value);
    const n = preset ? preset.numQubits : Number(qubitSel.value);
    const ops = preset ? cloneOps(preset.ops) : [];
    qubitSel.value = String(n);
    progress.setSandbox({ numQubits: n, ops });
    build(n, ops);
  });

  const el = h('section', { class: 'app-screen app-sandbox', 'aria-labelledby': 'sandbox-title' },
    h('h1', { id: 'sandbox-title' }, 'Sandbox'),
    h('p', { class: 'app-meta' }, 'Free play: there is no goal. Build any circuit and watch the state change. Your circuit is saved.'),
    h('div', { class: 'app-toolbar' },
      h('label', { class: 'app-field' }, h('span', {}, 'Qubits'), qubitSel),
      h('label', { class: 'app-field' }, h('span', {}, 'Start from'), presetSel)),
    area);

  return {
    title: 'Sandbox',
    el,
    init() {
      build(start.numQubits, start.ops);
    },
    destroy() {
      bench?.destroy();
      bench = null;
    },
  };
}

/* ------------------------------------------------------------------ boot */

/* Skip link: move focus to #app-main without changing the hash (which would route away). */
document.querySelector('.app-skip')?.addEventListener('click', (e) => {
  e.preventDefault();
  const main = document.getElementById('app-main');
  if (!main) return;
  main.focus();
  main.scrollIntoView({ block: 'start' });
});

window.addEventListener('hashchange', route);
route();
