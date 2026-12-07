// js/quantum.test.mjs
// Node test for js/quantum.js, one check per id in docs/SPEC.md §4.2.
// Run:  node js/quantum.test.mjs   (exit 0 = all pass)

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  c, cPolar, basisState, productState, normalize, cloneState, bitOf, ketLabel,
  GATE_MATRICES, applyOp, applyMatrix, probabilities, measureQubit, measureAll, sampleCounts,
  validateCircuit, runCircuit, runBranches, outcomeDistribution,
  fidelity, blochVector, reducedBloch, qubitFidelity, isProduct2, cScale, cMul,
} from './quantum.js';

const R = 0.7071067811865476;
const TOL = 1e-9;
let failures = 0;
let groupFailed = false;

function fail(msg) { failures++; groupFailed = true; console.error('    FAIL: ' + msg); }
function check(cond, msg) { if (!cond) fail(msg); }
function near(a, b) { return Math.abs(a - b) <= TOL; }

/** Accepts Complex[] or real number[]; returns Complex[]. */
function cx(list) { return list.map((x) => (typeof x === 'number' ? c(x) : x)); }

function eqState(actual, expected, label) {
  const e = cx(expected);
  if (actual.length !== e.length) { fail(`${label}: length ${actual.length} vs ${e.length}`); return; }
  for (let k = 0; k < e.length; k++) {
    if (!near(actual[k][0], e[k][0]) || !near(actual[k][1], e[k][1])) {
      fail(`${label}: index ${k} is [${actual[k][0].toFixed(6)}, ${actual[k][1].toFixed(6)}], want [${e[k][0]}, ${e[k][1]}]`);
      return;
    }
  }
}

function eqNum(actual, expected, label) {
  if (!near(actual, expected)) fail(`${label}: ${actual} vs ${expected}`);
}

function eqVec(actual, expected, label) {
  if (actual.length !== expected.length) { fail(`${label}: length mismatch`); return; }
  expected.forEach((v, k) => eqNum(actual[k], v, `${label}[${k}]`));
}

function eqBloch(actual, expected, label) {
  eqNum(actual.x, expected[0], label + '.x');
  eqNum(actual.y, expected[1], label + '.y');
  eqNum(actual.z, expected[2], label + '.z');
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

const ket = (n, k) => basisState(n, k);
const P = productState;
const gate = (g, qubits) => ({ gate: g, qubits });
const apply = (state, ...ops) => ops.reduce((s, op) => applyOp(s, op), state);
const times_i = (state) => state.map((a) => cMul(c(0, 1), a));

// Single-qubit states named as in the spec
const S1 = {
  '0': P(['0']), '1': P(['1']), '+': P(['+']), '-': P(['-']), '+i': P(['+i']), '-i': P(['-i']),
};

// ───────────────────────── Ordering ─────────────────────────
group('Ordering (research §0, §4)', () => {
  eqState(apply(ket(1, 0), gate('H', [0])), [R, R], 'O1 H on |0>');
  eqState(apply(ket(2, 0), gate('H', [0])), [R, 0, R, 0], 'O1 H on qubit 0 of |00>');
  eqState(apply(ket(2, 0), gate('X', [1])), ket(2, 1), 'O2 X on qubit 1 of |00>');
  eqState(apply(ket(3, 0), gate('X', [0])), ket(3, 4), 'O3 X on qubit 0 of |000>');
  check(bitOf(2, 2, 0) === 1 && bitOf(2, 2, 1) === 0, 'O4 bitOf for index 2');
  check(ketLabel(5, 3) === '|101⟩', 'O4 ketLabel(5, 3)');
  eqState(P(['+', '1']), [0, R, 0, R], 'O5 productState(+,1)');
});

// ───────────────────────── Single-qubit gates ─────────────────────────
group('Single-qubit gates (research §3)', () => {
  eqState(apply(S1['0'], gate('X', [0])), S1['1'], 'G1 X|0>');
  eqState(apply(S1['1'], gate('X', [0])), S1['0'], 'G1 X|1>');
  eqState(apply(S1['0'], gate('Y', [0])), [[0, 0], [0, 1]], 'G2 Y|0>');
  eqState(apply(S1['1'], gate('Y', [0])), [[0, -1], [0, 0]], 'G2 Y|1>');
  eqState(apply(S1['1'], gate('Z', [0])), [0, -1], 'G3 Z|1>');
  eqState(apply(S1['1'], gate('S', [0])), [[0, 0], [0, 1]], 'G3 S|1>');
  eqState(apply(S1['1'], gate('T', [0])), [[0, 0], [R, R]], 'G3 T|1>');
  eqState(apply(S1['0'], gate('H', [0])), S1['+'], 'G4 H|0>');
  eqState(apply(S1['1'], gate('H', [0])), S1['-'], 'G4 H|1>');
  eqState(apply(S1['+'], gate('H', [0])), S1['0'], 'G4 H|+>');
  eqState(apply(S1['-'], gate('H', [0])), S1['1'], 'G4 H|->');
  eqState(apply(S1['+'], gate('S', [0])), S1['+i'], 'G5 S|+>');
  eqState(apply(S1['+'], gate('Z', [0])), S1['-'], 'G5 Z|+>');
  eqState(apply(S1['+'], gate('X', [0])), S1['+'], 'G5 X|+>');
  eqState(apply(S1['+'], gate('Y', [0])), [[0, -R], [0, R]], 'G5 Y|+>');
  for (const [name, s] of Object.entries(S1)) {
    eqState(apply(s, gate('X', [0]), gate('X', [0])), s, `G6 X.X|${name}>`);
    eqState(apply(s, gate('Y', [0]), gate('Y', [0])), s, `G6 Y.Y|${name}>`);
    eqState(apply(s, gate('Z', [0]), gate('Z', [0])), s, `G6 Z.Z|${name}>`);
    eqState(apply(s, gate('H', [0]), gate('H', [0])), s, `G6 H.H|${name}>`);
    eqState(apply(s, gate('S', [0]), gate('S', [0])), apply(s, gate('Z', [0])), `G7 S.S=Z|${name}>`);
    eqState(apply(s, gate('T', [0]), gate('T', [0])), apply(s, gate('S', [0])), `G7 T.T=S|${name}>`);
    eqState(apply(s, gate('H', [0]), gate('Z', [0]), gate('H', [0])), apply(s, gate('X', [0])), `G7 HZH=X|${name}>`);
    // G8: "Y then X" = X·Y = iZ
    eqState(apply(s, gate('Y', [0]), gate('X', [0])), times_i(apply(s, gate('Z', [0]))), `G8 XY=iZ|${name}>`);
  }
});

// ───────────────────────── Bloch vectors ─────────────────────────
group('Bloch vectors (research §2, §3)', () => {
  const V = {
    '0': [0, 0, 1], '1': [0, 0, -1], '+': [1, 0, 0], '-': [-1, 0, 0], '+i': [0, 1, 0], '-i': [0, -1, 0],
  };
  for (const [name, vec] of Object.entries(V)) {
    eqBloch(blochVector(S1[name]), vec, `B1 ${name}`);
  }
  const rules = {
    X: ([x, y, z]) => [x, -y, -z],
    Y: ([x, y, z]) => [-x, y, -z],
    Z: ([x, y, z]) => [-x, -y, z],
    H: ([x, y, z]) => [z, -y, x],
    S: ([x, y, z]) => [-y, x, z],
  };
  for (const [name, vec] of Object.entries(V)) {
    for (const [g, rule] of Object.entries(rules)) {
      eqBloch(blochVector(apply(S1[name], gate(g, [0]))), rule(vec), `B2 ${g} on ${name}`);
    }
  }
  eqBloch(blochVector(apply(S1['+'], gate('T', [0]))), [R, R, 0], 'B3 T|+>');
  const psi = normalize([c(0.6, 0.3), c(-0.2, 0.7)]);
  const phased = psi.map((a) => cMul(cPolar(1, 1.234), a));
  eqBloch(blochVector(phased), Object.values(blochVector(psi)), 'B4 global phase');
});

// ───────────────────────── Two- and three-qubit gates ─────────────────────────
group('Two- and three-qubit gates (research §4)', () => {
  const cnot01 = [0, 1, 3, 2]; // index map for CNOT [0,1]
  for (let k = 0; k < 4; k++) {
    eqState(apply(ket(2, k), gate('CNOT', [0, 1])), ket(2, cnot01[k]), `M1 CNOT[0,1] |${k}>`);
  }
  const cnot10 = [0, 3, 2, 1]; // index map for CNOT [1,0]
  for (let k = 0; k < 4; k++) {
    eqState(apply(ket(2, k), gate('CNOT', [1, 0])), ket(2, cnot10[k]), `M2 CNOT[1,0] |${k}>`);
  }
  eqState(apply(ket(2, 3), gate('CZ', [0, 1])), [0, 0, 0, -1], 'M3 CZ|11>');
  for (let k = 0; k < 3; k++) eqState(apply(ket(2, k), gate('CZ', [0, 1])), ket(2, k), `M3 CZ|${k}>`);
  eqState(apply(ket(2, 3), gate('CZ', [1, 0])), [0, 0, 0, -1], 'M3 CZ[1,0] |11>');
  const swapMap = [0, 2, 1, 3];
  for (let k = 0; k < 4; k++) eqState(apply(ket(2, k), gate('SWAP', [0, 1])), ket(2, swapMap[k]), `M4 SWAP |${k}>`);

  const psi = normalize(cx([[0.1, 0.2], [0.3, -0.4], [-0.5, 0.1], [0.2, 0.6]]));
  eqState(applyOp(psi, gate('CZ', [0, 1])),
    apply(psi, gate('H', [1]), gate('CNOT', [0, 1]), gate('H', [1])), 'M5 CZ = H.CNOT.H');
  eqState(apply(psi, gate('SWAP', [0, 1])),
    apply(psi, gate('CNOT', [0, 1]), gate('CNOT', [1, 0]), gate('CNOT', [0, 1])), 'M6 SWAP = 3 CNOTs');

  eqState(apply(ket(3, 4), gate('CNOT', [0, 2])), ket(3, 5), 'M7 CNOT[0,2] |100>');
  eqState(apply(ket(3, 1), gate('CNOT', [2, 0])), ket(3, 5), 'M7 CNOT[2,0] |001>');

  check(isProduct2(P(['+', '1'])) === true, 'M8 isProduct2(|+1>)');
  check(isProduct2(cx([[R, 0], [0, 0], [0, 0], [R, 0]])) === false, 'M8 isProduct2(Bell)');
});

// ───────────────────────── Bell states ─────────────────────────
group('Bell states (research §7)', () => {
  const bell = (prefix) => apply(ket(2, 0), ...prefix, gate('H', [0]), gate('CNOT', [0, 1]));
  eqState(bell([]), [R, 0, 0, R], 'E1 Phi+');
  eqState(bell([gate('X', [0])]), [R, 0, 0, -R], 'E2 Phi-');
  eqState(bell([gate('X', [1])]), [0, R, R, 0], 'E3 Psi+');
  eqState(bell([gate('X', [0]), gate('X', [1])]), [0, R, -R, 0], 'E4 Psi-');
  const e1 = bell([]);
  eqBloch(reducedBloch(e1, 0), [0, 0, 0], 'E5 Phi+ qubit 0');
  eqBloch(reducedBloch(e1, 1), [0, 0, 0], 'E5 Phi+ qubit 1');
  const prod = P(['+', '1']);
  eqBloch(reducedBloch(prod, 0), [1, 0, 0], 'E5 |+1> qubit 0');
  eqBloch(reducedBloch(prod, 1), [0, 0, -1], 'E5 |+1> qubit 1');
});

// ───────────────────────── Measurement ─────────────────────────
group('Measurement (research §6)', () => {
  const plus = S1['+'];
  const c1 = measureQubit(plus, 0, () => 0.25);
  check(c1.outcome === 0, 'C1 outcome 0');
  eqNum(c1.probability, 0.5, 'C1 probability');
  eqState(c1.state, S1['0'], 'C1 state');

  const c2 = measureQubit(plus, 0, () => 0.75);
  check(c2.outcome === 1, 'C2 outcome 1');
  eqState(c2.state, S1['1'], 'C2 state');

  const bellState = apply(ket(2, 0), gate('H', [0]), gate('CNOT', [0, 1]));
  const c3 = measureQubit(bellState, 0, () => 0.75);
  check(c3.outcome === 1, 'C3 outcome 1');
  eqState(c3.state, ket(2, 3), 'C3 state |11>');

  const a1 = measureAll(bellState, () => 0.25);
  check(a1.outcome === 0, 'C4 measureAll 0.25 -> 0');
  const a2 = measureAll(bellState, () => 0.75);
  check(a2.outcome === 3, 'C4 measureAll 0.75 -> 3');
  eqState(a2.state, ket(2, 3), 'C4 state |11>');

  for (const r of [0, 0.3, 0.9]) {
    const again = measureQubit(c1.state, 0, () => r);
    check(again.outcome === 0, `C5 repeat measurement with rng ${r}`);
    eqNum(again.probability, 1, `C5 repeat probability with rng ${r}`);
  }

  const counts = sampleCounts([0.5, 0, 0, 0.5], 4, sequence([0.1, 0.6, 0.49, 0.99]));
  check(JSON.stringify(counts) === '[2,0,0,2]', `C6 sampleCounts gave ${JSON.stringify(counts)}`);
  check(JSON.stringify(probabilities(c1.state)) === '[1,0]', 'probabilities helper');
});

/** rng that yields the given values in turn. */
function sequence(values) {
  let i = 0;
  return () => values[i++];
}

// ───────────────────────── Circuits and interference ─────────────────────────
group('Circuits and interference (research §5)', () => {
  const hh = { numQubits: 1, columns: 3, ops: [
    { gate: 'H', qubits: [0], col: 2 },
    { gate: 'H', qubits: [0], col: 0 },
  ] };
  const r1 = runCircuit(hh, ket(1, 0));
  eqVec(probabilities(r1.state), [1, 0], 'R1 H.H|0> probabilities');
  eqState(runCircuit(hh, ket(1, 0), { upTo: 1 }).state, S1['+'], 'R2 upTo 1 gives |+>');

  const order = { numQubits: 1, columns: 2, ops: [
    { gate: 'X', qubits: [0], col: 1 },
    { gate: 'H', qubits: [0], col: 0 },
  ] };
  eqState(runCircuit(order, ket(1, 1)).state, [-R, R], 'R3 column order beats array order');

  const meas = { numQubits: 1, columns: 3, ops: [
    { gate: 'H', qubits: [0], col: 0 },
    { gate: 'MEASURE', qubits: [0], col: 1 },
    { gate: 'H', qubits: [0], col: 2 },
  ] };
  eqVec(outcomeDistribution(meas, ket(1, 0)), [0.5, 0.5], 'R4 outcomeDistribution');
  const branches = runBranches(meas, ket(1, 0));
  check(branches.length === 2, 'R4 two branches');
  check(branches.every((b) => near(b.probability, 0.5)), 'R4 branch probabilities 0.5');

  const single = runCircuit(meas, ket(1, 0), { rng: () => 0.75 });
  check(single.measurements.length === 1 && single.measurements[0].outcome === 1, 'R5 one measurement, outcome 1');
  eqState(single.state, [R, -R], 'R5 final state |->');

  const bad3 = (ops) => ({ numQubits: 3, columns: 3, ops });
  check(!validateCircuit(bad3([
    { gate: 'CNOT', qubits: [0, 2], col: 0 },
    { gate: 'X', qubits: [1], col: 0 },
  ])).ok, 'R6 CNOT[0,2] overlapping X on wire 1');
  check(!validateCircuit({ numQubits: 1, columns: 2, ops: [{ gate: 'X', qubits: [0], col: 2 }] }).ok, 'R6 col >= columns');
  check(!validateCircuit(bad3([{ gate: 'CNOT', qubits: [1, 1], col: 0 }])).ok, 'R6 CNOT [1,1]');
  check(!validateCircuit(bad3([{ gate: 'X', qubits: [3], col: 0 }])).ok, 'R6 qubit index 3');
  check(validateCircuit(bad3([{ gate: 'ORACLE', qubits: [0, 1], col: 0 }])).ok, 'ORACLE is a valid op');
  check(!validateCircuit(bad3([{ gate: 'FOO', qubits: [0], col: 0 }])).ok, 'unknown gate id is an error');
  check(validateCircuit({ numQubits: 2, columns: 1, ops: [] }).ok, 'empty circuit is valid');

  throws(() => applyOp(ket(1, 0), { gate: 'MEASURE', qubits: [0] }), 'R7 applyOp MEASURE');
  throws(() => applyOp(ket(1, 0), { gate: 'ORACLE', qubits: [0] }), 'R7 applyOp ORACLE without macro');
});

// ───────────────────────── Deutsch ─────────────────────────
group('Deutsch algorithm (research §8.1)', () => {
  const circuit = { numQubits: 2, columns: 3, ops: [
    { gate: 'H', qubits: [0], col: 0 },
    { gate: 'H', qubits: [1], col: 0 },
    { gate: 'ORACLE', qubits: [0, 1], col: 1, label: 'f' },
    { gate: 'H', qubits: [0], col: 2 },
  ] };
  const run = (macro) => {
    const r = runCircuit(circuit, P(['0', '1']), { custom: { ORACLE: macro } });
    return qubitFidelity(r.state, 0, ket(1, 0));
  };
  eqNum(run([]), 1, 'D1 f = 0');
  eqNum(run([gate('X', [1])]), 1, 'D2 f = 1');
  eqNum(run([gate('CNOT', [0, 1])]), 0, 'D3 f = x');
  eqNum(run([gate('CNOT', [0, 1]), gate('X', [1])]), 0, 'D4 f = NOT x');
});

// ───────────────────────── Grover N = 4 ─────────────────────────
group('Grover search, N = 4 (research §8.2)', () => {
  // Oracle for marked index w: X on each qubit whose bit in w is 0, CZ, same X's.
  const oracleFor = (w) => {
    const xs = [];
    for (let q = 0; q < 2; q++) if (bitOf(w, 2, q) === 0) xs.push(gate('X', [q]));
    return [...xs, gate('CZ', [0, 1]), ...xs];
  };
  // Columns: 0 H,H | 1 oracle | 2 H,H | 3..5 middle diffusion ops | 6 H,H
  // The middle ops are given with their own col (0..2) and shifted by 3 here.
  const build = (middle) => ({ numQubits: 2, columns: 7, ops: [
    { gate: 'H', qubits: [0], col: 0 }, { gate: 'H', qubits: [1], col: 0 },
    { gate: 'ORACLE', qubits: [0, 1], col: 1, label: 'mark' },
    { gate: 'H', qubits: [0], col: 2 }, { gate: 'H', qubits: [1], col: 2 },
    ...middle.map((op) => ({ ...op, col: 3 + op.col })),
    { gate: 'H', qubits: [0], col: 6 }, { gate: 'H', qubits: [1], col: 6 },
  ] });
  const xxCzXx = [
    { gate: 'X', qubits: [0], col: 0 }, { gate: 'X', qubits: [1], col: 0 },
    { gate: 'CZ', qubits: [0, 1], col: 1 },
    { gate: 'X', qubits: [0], col: 2 }, { gate: 'X', qubits: [1], col: 2 },
  ];
  const zzCz = [
    { gate: 'Z', qubits: [0], col: 0 }, { gate: 'Z', qubits: [1], col: 0 },
    { gate: 'CZ', qubits: [0, 1], col: 1 },
  ];
  const probsFor = (w, middle) => {
    const r = runCircuit(build(middle), P(['0', '0']), { custom: { ORACLE: oracleFor(w) } });
    return probabilities(r.state);
  };
  for (let w = 0; w < 4; w++) {
    const want = [0, 0, 0, 0];
    want[w] = 1;
    eqVec(probsFor(w, xxCzXx), want, `V${w + 1} marked ${w}`);
  }
  for (let w = 0; w < 4; w++) {
    const want = [0, 0, 0, 0];
    want[w] = 1;
    eqVec(probsFor(w, zzCz), want, `V5 Z,Z;CZ marked ${w}`);
  }
});

// ───────────────────────── Teleportation ─────────────────────────
group('Teleportation (research §8.3)', () => {
  const psi = [c(0.6, 0), c(0, 0.8)];
  const start = [c(0.6), c(0), c(0), c(0), c(0, 0.8), c(0), c(0), c(0)];
  const prepared = apply(start, gate('H', [1]), gate('CNOT', [1, 2]), gate('CNOT', [0, 1]), gate('H', [0]));
  const forced = (bit) => () => (bit ? 0.999999 : 0);

  for (const [label, mC, mA] of [['P1', 0, 0], ['P2', 0, 1], ['P3', 1, 0], ['P4', 1, 1]]) {
    const m1 = measureQubit(prepared, 0, forced(mC));
    const m2 = measureQubit(m1.state, 1, forced(mA));
    check(m1.outcome === mC && m2.outcome === mA, `${label} forced outcomes`);
    eqNum(m1.probability * m2.probability, 0.25, `${label} joint probability`);
    let s = m2.state;
    if (mA === 1) s = applyOp(s, gate('X', [2]));
    if (mC === 1) s = applyOp(s, gate('Z', [2]));
    eqNum(qubitFidelity(s, 2, psi), 1, `${label} fidelity after correction`);
  }

  const coherent = apply(prepared, gate('CNOT', [1, 2]), gate('CZ', [0, 2]));
  eqNum(qubitFidelity(coherent, 2, psi), 1, 'P5 deferred correction');
});

// ───────────────────────── Extra helpers ─────────────────────────
group('Helpers and invariants', () => {
  eqNum(fidelity(S1['+'], S1['0']), 0.5, 'fidelity |+> vs |0>');
  const meas = measureAll(P(['+', '+']), () => 0.5);
  check(meas.outcome >= 0 && meas.outcome < 4, 'measureAll in range');
  eqNum(cScale([1, 1], 2)[0], 2, 'cScale');
  eqVec(GATE_MATRICES.X.flat().map((a) => a[0]), [0, 1, 1, 0], 'X matrix');
  eqState(applyMatrix(ket(1, 0), GATE_MATRICES.X, [0]), ket(1, 1), 'applyMatrix X');
  check(ketLabel(1, 2) === '|01⟩', 'ketLabel(1, 2)');
  throws(() => basisState(2, 4), 'basisState out of range');
  throws(() => normalize([c(0), c(0)]), 'normalize zero vector');
  throws(() => productState(['x']), 'productState unknown token');
  throws(() => applyOp(ket(1, 0), { gate: 'NOPE', qubits: [0] }), 'unknown gate in applyOp');
});

group('No mutation of arguments', () => {
  const start = normalize(cx([[0.3, 0.1], [0.5, -0.2], [0.1, 0.4], [0.7, 0]]));
  const frozenStart = JSON.stringify(start);
  const circuit = { numQubits: 2, columns: 3, ops: [
    { gate: 'H', qubits: [0], col: 0 },
    { gate: 'MEASURE', qubits: [1], col: 1 },
    { gate: 'CNOT', qubits: [0, 1], col: 2 },
  ] };
  const frozenCircuit = JSON.stringify(circuit);
  const s = applyOp(start, gate('CNOT', [0, 1]));
  check(JSON.stringify(start) === frozenStart, 'applyOp left its input untouched');
  check(s !== start, 'applyOp returns a new array');
  runCircuit(circuit, start, { rng: () => 0.3 });
  check(JSON.stringify(start) === frozenStart, 'runCircuit left its state untouched');
  check(JSON.stringify(circuit) === frozenCircuit, 'runCircuit left its circuit untouched');
  runBranches(circuit, start);
  check(JSON.stringify(start) === frozenStart && JSON.stringify(circuit) === frozenCircuit, 'runBranches left inputs untouched');
  const copy = cloneState(start);
  check(JSON.stringify(copy) === frozenStart && copy !== start, 'cloneState makes a deep copy');
});

group('Module shape', () => {
  const src = readFileSync(fileURLToPath(new URL('./quantum.js', import.meta.url)), 'utf8');
  check(!/^\s*import\s/m.test(src) && !/^\s*export\s+.*\bfrom\b/m.test(src), 'quantum.js has no imports');
  check(!/\bwindow\b|\bdocument\b/.test(src), 'quantum.js never mentions window or document');
});

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nAll quantum checks passed');
