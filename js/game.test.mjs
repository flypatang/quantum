// js/game.test.mjs
// Node test for js/game.js, following docs/SPEC.md §5.2. Run:  node js/game.test.mjs
// Uses the real level data (js/levels.js) because it is test code, not game code.

import {
  STORAGE_KEY, resolveState, startLabels, initialCircuit, solutionCircuit, countGates,
  starsFor, targetView, evaluate, evaluateCase, createProgress,
} from './game.js';
import { LEVELS, getLevel } from './levels.js';
import { cMul } from './quantum.js';

const R = Math.SQRT1_2;
let failures = 0;
let groupFailed = false;

function fail(msg) { failures++; groupFailed = true; console.error('    FAIL: ' + msg); }
function check(cond, msg) { if (!cond) fail(msg); }
function near(a, b, tol = 1e-9) { return Math.abs(a - b) <= tol; }

function eqAmps(actual, expected, label) {
  if (actual.length !== expected.length) { fail(`${label}: length ${actual.length} vs ${expected.length}`); return; }
  for (let k = 0; k < expected.length; k++) {
    const e = typeof expected[k] === 'number' ? [expected[k], 0] : expected[k];
    if (!near(actual[k][0], e[0]) || !near(actual[k][1], e[1])) {
      fail(`${label}: index ${k} is [${actual[k][0]}, ${actual[k][1]}], want [${e[0]}, ${e[1]}]`);
      return;
    }
  }
}

function eqJSON(actual, expected, label) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) fail(`${label}: ${a} vs ${e}`);
}

function throws(fn, label) {
  try { fn(); fail(`${label}: expected an error`); } catch (e) { /* expected */ }
}

function group(name, fn) {
  groupFailed = false;
  console.log(name);
  try { fn(); } catch (e) { fail('threw: ' + (e && e.stack ? e.stack : e)); }
  if (!groupFailed) console.log('    ok');
}

/** Fake Storage backed by a Map. */
function fakeStorage() {
  const m = new Map();
  return {
    map: m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}

const level = (id) => {
  const l = getLevel(id);
  if (!l) throw new Error(`no level ${id}`);
  return l;
};

// ───────────────────────── 1. resolveState ─────────────────────────
group('resolveState', () => {
  eqAmps(resolveState({ product: ['0'] }, 1), [1, 0], 'token 0');
  eqAmps(resolveState({ product: ['1'] }, 1), [0, 1], 'token 1');
  eqAmps(resolveState({ product: ['+'] }, 1), [R, R], 'token +');
  eqAmps(resolveState({ product: ['-'] }, 1), [R, -R], 'token -');
  eqAmps(resolveState({ product: ['+i'] }, 1), [[R, 0], [0, R]], 'token +i');
  eqAmps(resolveState({ product: ['-i'] }, 1), [[R, 0], [0, -R]], 'token -i');
  eqAmps(resolveState({ product: ['+', '1'] }, 2), [0, R, 0, R], 'two tokens, qubit 0 first');

  const amps = [[3, 0], [0, 4]];
  const got = resolveState({ amps }, 1);
  eqAmps(got, [[0.6, 0], [0, 0.8]], 'amps normalised');
  eqJSON(amps, [[3, 0], [0, 4]], 'amps input not mutated');
  throws(() => resolveState({ product: ['0'] }, 2), 'wrong product length');
  throws(() => resolveState({ amps: [[1, 0], [0, 0], [0, 0]] }, 1), 'wrong amps length');
  throws(() => resolveState({ amps: [[1, 0], [0, 0], [0, 0], [0, 0]] }, 1), 'amps longer than 2^n');
});

// ───────────────────────── 2. startLabels ─────────────────────────
group('startLabels', () => {
  eqJSON(startLabels(level('flip'), 0), ['|0⟩'], 'flip');
  eqJSON(startLabels(level('hidden-sign'), 0), ['|+⟩'], 'hidden-sign');
  eqJSON(startLabels(level('hand-off'), 2), ['ψ', '|0⟩', '|0⟩'], 'hand-off case 3');
  eqJSON(startLabels(level('hand-off'), 0), ['|1⟩', '|0⟩', '|0⟩'], 'hand-off case 1');
  const minus = { cases: [{ start: { product: ['-'] } }], numQubits: 1 };
  eqJSON(startLabels(minus, 0), ['|−⟩'], 'minus token uses U+2212');
  const minusI = { cases: [{ start: { product: ['-i'] } }], numQubits: 1 };
  eqJSON(startLabels(minusI, 0), ['|−i⟩'], 'minus-i token label');
  const amp = { numQubits: 2, cases: [{ start: { amps: [[1, 0], [0, 0], [0, 0], [0, 0]] } }] };
  eqJSON(startLabels(amp, 0), ['ψ', 'ψ'], 'amps start falls back to psi');
});

// ───────────────────────── 3. initialCircuit ─────────────────────────
group('initialCircuit', () => {
  const lv = level('the-peek');
  const before = JSON.stringify(lv.fixed);
  const init = initialCircuit(lv);
  check(init.ops.length === lv.fixed.length && init.ops.length > 0, 'has the fixed ops');
  check(init.ops.every((o) => o.locked === true), 'every op is locked');
  check(init.numQubits === lv.numQubits && init.columns === lv.columns, 'grid copied');
  init.ops[0].qubits.push(9);
  init.ops[0].col = 99;
  eqJSON(JSON.stringify(lv.fixed), before, 'level.fixed not aliased');
  check(countGates(initialCircuit(lv)) === 0, 'locked ops are not player gates');
  const hand = initialCircuit(level('one-question'));
  check(hand.ops.some((o) => o.label === 'f'), 'ORACLE label kept');
});

// ───────────────────────── 4. starsFor ─────────────────────────
group('starsFor', () => {
  const lv = level('flip'); // par 1, twoStar 2
  check(starsFor(lv, lv.par) === 3, 'at par: 3 stars');
  check(starsFor(lv, lv.par + 1) === 2, 'par + 1: 2 stars');
  check(starsFor(lv, lv.twoStar) === 2, 'at twoStar: 2 stars');
  check(starsFor(lv, lv.twoStar + 1) === 1, 'twoStar + 1: 1 star');
  for (const l of LEVELS) {
    check(starsFor(l, l.par) === 3, `${l.id}: par gives 3`);
    check(starsFor(l, l.twoStar + 1) === 1, `${l.id}: over twoStar gives 1`);
  }
});

// ───────────────────────── 5. evaluate ─────────────────────────
group('evaluate: empty, reference and simple circuits', () => {
  for (const l of LEVELS) {
    const r = evaluate(l, initialCircuit(l));
    check(!r.solved && r.stars === 0, `${l.id}: initial circuit does not solve`);
    const s = evaluate(l, solutionCircuit(l));
    check(s.solved, `${l.id}: solution solves`);
    check(s.stars === 3 && s.gateCount === l.par, `${l.id}: solution gives 3 stars at par`);
  }
  const flip = level('flip');
  const three = {
    numQubits: 1, columns: 3,
    ops: [0, 1, 2].map((col) => ({ gate: 'X', qubits: [0], col })),
  };
  const r = evaluate(flip, three);
  check(r.solved && r.stars === 1 && r.gateCount === 3, 'flip with X,X,X solves with 1 star');
});

// ───────────────────────── 6. goal types ─────────────────────────
group('goal types', () => {
  // state goal passes for a target times a global phase
  const opp = level('opposites');
  check(evaluate(opp, solutionCircuit(opp)).solved, 'opposites reference solves');
  const phased = {
    ...opp,
    cases: opp.cases.map((cs) => ({
      ...cs,
      goal: {
        ...cs.goal,
        target: { amps: cs.goal.target.amps.map((a) => {
          const v = cMul([0, 1], a); // multiply target by i
          return v;
        }) },
      },
    })),
  };
  check(evaluate(phased, solutionCircuit(opp)).solved, 'state goal ignores global phase (target times i)');
  const wrong = { ...opp, cases: opp.cases.map((cs) => ({ ...cs, goal: { ...cs.goal, target: { product: ['0', '0'] } } })) };
  check(!evaluate(wrong, solutionCircuit(opp)).solved, 'state goal fails for a different state');

  // probs goal on the-peek
  const peek = level('the-peek');
  const pr = evaluate(peek, solutionCircuit(peek));
  check(pr.solved, 'the-peek reference solves');
  check(pr.cases[0].distribution.length === 2
    && near(pr.cases[0].distribution[0], 0.5) && near(pr.cases[0].distribution[1], 0.5),
  'the-peek distribution is [0.5, 0.5]');

  // qubit goal on one-question fails if the last H is removed
  const oq = level('one-question');
  const full = solutionCircuit(oq);
  check(evaluate(oq, full).solved, 'one-question reference solves');
  const lastH = full.ops
    .filter((o) => o.locked !== true && o.gate === 'H')
    .sort((a, b) => b.col - a.col)[0];
  check(lastH !== undefined, 'one-question solution has an H');
  const cut = { ...full, ops: full.ops.filter((o) => o !== lastH) };
  check(!evaluate(oq, cut).solved, 'one-question fails without its last H');
  check(evaluateCase(oq, 0, full).score > 1 - 1e-6, 'qubit goal score is 1 for the reference');

  // targetView shapes
  eqJSON(targetView(peek, 0).kind, 'probs', 'targetView probs kind');
  eqJSON(targetView(oq, 0).qubit, 0, 'targetView qubit index');
  eqJSON(targetView(opp, 0).kind, 'state', 'targetView state kind');
});

// ───────────────────────── 7. invalid circuit ─────────────────────────
group('invalid circuit', () => {
  const flip = level('flip');
  const bad = {
    numQubits: 1, columns: 3,
    ops: [
      { gate: 'X', qubits: [0], col: 0 },
      { gate: 'X', qubits: [0], col: 0 },
    ],
  };
  let r;
  try { r = evaluate(flip, bad); } catch (e) { fail('invalid circuit threw: ' + e.message); r = null; }
  if (r) {
    check(r.solved === false && r.stars === 0, 'two ops on one slot: not solved');
    check(r.cases.every((c0) => c0.score === 0), 'invalid circuit scores 0');
  }
});

// ───────────────────────── 8. progress ─────────────────────────
group('progress: unlock order, best result, first unsolved, stars', () => {
  const levels = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const st = fakeStorage();
  const p = createProgress(levels, st);
  check(p.isUnlocked('a') === true, 'first level unlocked');
  check(p.isUnlocked('b') === false, 'second locked at start');
  check(p.firstUnsolvedId() === 'a', 'first unsolved is a');
  check(p.maxStars() === 9 && p.totalStars() === 0, 'maxStars 9, totalStars 0');

  const rec = p.recordWin('a', { stars: 2, gates: 2 });
  check(rec.improved === true && rec.stars === 2 && rec.gates === 2, 'first win stored');
  check(p.isUnlocked('b') === true, 'b unlocked after a has a result');
  check(p.nextLevelId('a') === 'b' && p.nextLevelId('c') === null, 'nextLevelId');
  check(p.firstUnsolvedId() === 'b', 'first unsolved moves on');

  p.recordWin('a', { stars: 3, gates: 5 });
  const kept = p.result('a');
  check(kept.stars === 3 && kept.gates === 5, '3 stars / 5 gates replaces 2 stars / 2 gates');
  const worse = p.recordWin('a', { stars: 2, gates: 1 });
  check(worse.improved === false && p.result('a').stars === 3, 'fewer stars does not replace');
  const same = p.recordWin('a', { stars: 3, gates: 3 });
  check(same.improved === true && p.result('a').gates === 3, '3 stars / 3 gates replaces 3 stars / 5 gates');
  check(p.result('b') === null && p.result('zzz') === null, 'unknown and unsolved results are null');

  p.recordWin('b', { stars: 1, gates: 9 });
  p.recordWin('c', { stars: 3, gates: 4 });
  check(p.totalStars() === 3 + 1 + 3, 'totalStars sums best stars');
  check(p.firstUnsolvedId() === 'c', 'first unsolved is c once every level has a result');
  p.recordWin('c', { stars: 1, gates: 1 });
  check(p.firstUnsolvedId() === 'c', 'all solved returns last id');

  check(p.conceptSeen('a') === false, 'concept unseen');
  p.markConceptSeen('a');
  p.markConceptSeen('a');
  check(p.conceptSeen('a') === true, 'concept seen');
  check(JSON.parse(st.map.get(STORAGE_KEY)).conceptsSeen.length === 1, 'concept saved once');

  check(p.getSandbox() === null, 'sandbox starts null');
  const ops = [{ gate: 'H', qubits: [0], col: 0 }];
  p.setSandbox({ numQubits: 2, ops });
  const back = p.getSandbox();
  eqJSON(back, { numQubits: 2, ops: [{ gate: 'H', qubits: [0], col: 0 }] }, 'sandbox round-trip');
  const reloaded = createProgress(levels, st);
  eqJSON(reloaded.getSandbox(), { numQubits: 2, ops: [{ gate: 'H', qubits: [0], col: 0 }] }, 'sandbox survives reload');
  check(reloaded.result('a').stars === 3 && reloaded.totalStars() === 7, 'results survive reload');
  check(JSON.parse(st.map.get(STORAGE_KEY)).version === 1, 'saved with version 1');

  p.reset();
  check(!st.map.has(STORAGE_KEY), 'reset removes the key');
  check(p.result('a') === null && p.totalStars() === 0 && p.getSandbox() === null, 'reset clears memory');
  check(p.conceptSeen('a') === false, 'reset clears concepts');
});

group('progress: corrupt stored data', () => {
  const levels = [{ id: 'a' }, { id: 'b' }];
  const bad = ['{not json', 'null', '[]', JSON.stringify({ version: 2, levels: {} }), '"text"'];
  for (const text of bad) {
    const st = fakeStorage();
    st.map.set(STORAGE_KEY, text);
    let p = null;
    try { p = createProgress(levels, st); } catch (e) { fail(`threw on ${text}`); continue; }
    check(p.result('a') === null && p.totalStars() === 0, `corrupt ${text} starts empty`);
    p.recordWin('a', { stars: 2, gates: 3 });
    check(p.result('a').stars === 2, `works after corrupt ${text}`);
  }
  const st = fakeStorage();
  st.map.set(STORAGE_KEY, JSON.stringify({ version: 1, levels: { a: { stars: 9, gates: 1 }, b: { stars: 2, gates: 4 } }, conceptsSeen: 'x', sandbox: 5 }));
  const p = createProgress(levels, st);
  check(p.result('a') === null, 'invalid level entry dropped');
  check(p.result('b').stars === 2, 'valid level entry kept');
  check(p.conceptSeen('x') === false && p.getSandbox() === null, 'bad shapes ignored');
});

group('progress: failing storage never throws', () => {
  const levels = [{ id: 'a' }, { id: 'b' }];
  const throwing = {
    getItem() { throw new Error('SecurityError'); },
    setItem() { throw new Error('QuotaExceededError'); },
    removeItem() { throw new Error('SecurityError'); },
  };
  let p = null;
  try { p = createProgress(levels, throwing); } catch (e) { fail('constructor threw on throwing storage'); }
  if (p) {
    try {
      const r = p.recordWin('a', { stars: 3, gates: 2 });
      check(r.stars === 3 && r.improved === true, 'works in memory when setItem throws');
      p.markConceptSeen('a');
      p.setSandbox({ numQubits: 1, ops: [] });
      check(p.conceptSeen('a') && p.getSandbox() !== null, 'memory updates continue');
      check(p.isUnlocked('b') === true, 'unlock works in memory');
      p.reset();
      check(p.result('a') === null, 'reset works with throwing storage');
    } catch (e) { fail('threw on throwing storage: ' + e.message); }
  }

  const readOnlyGetThrows = {
    getItem() { throw new Error('boom'); },
    setItem() {},
    removeItem() {},
  };
  let q = null;
  try { q = createProgress(levels, readOnlyGetThrows); } catch (e) { fail('getItem throw escaped'); }
  if (q) check(q.totalStars() === 0, 'getItem throw yields empty progress');
});

group('progress: storage null', () => {
  const p = createProgress(LEVELS, null);
  p.recordWin(LEVELS[0].id, { stars: 1, gates: 1 });
  check(p.result(LEVELS[0].id).stars === 1, 'works with storage null');
  p.setSandbox({ numQubits: 2, ops: [] });
  check(p.getSandbox().numQubits === 2, 'sandbox with storage null');
  p.reset();
  check(p.totalStars() === 0, 'reset with storage null');
});

group('progress: real levels and maxStars', () => {
  const p = createProgress(LEVELS, null);
  check(p.maxStars() === LEVELS.length * 3, 'maxStars is levels × 3');
  check(p.firstUnsolvedId() === LEVELS[0].id, 'first unsolved is level 1');
  check(p.isUnlocked(LEVELS[1].id) === false, 'level 2 locked at start');
  check(p.nextLevelId(LEVELS[LEVELS.length - 1].id) === null, 'no next after last');
  check(p.isUnlocked('no-such-level') === false, 'unknown level is locked');
});

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nAll game checks passed');
