// js/quantum.js
// Pure state-vector simulator for 1 to 3 qubits (docs/SPEC.md §4, physics in docs/research.md).
// No imports, no DOM. Randomness only through an injected rng (default Math.random).
//
// Conventions (research §0): qubit 0 is the most significant bit of a basis index,
// so the bit of qubit q in index k is (k >> (n - 1 - q)) & 1. Two-qubit ops list
// [control, target]; in a 4x4 matrix the FIRST listed qubit is the more significant bit.
//
// Choices made where the spec was silent:
//   - applyOp applies a custom macro only for ORACLE (the only placeholder gate).
//     A macro op that is itself ORACLE has no macro of its own and throws.
//   - runCircuit / runBranches throw if the start state width differs from circuit.numQubits.
//   - measureQubit, if rounding leaves the chosen outcome with zero probability,
//     returns the other outcome instead (never divides by zero).
//   - runBranches drops a branch when its absolute probability is below 1e-12.
//   - validateCircuit never throws; malformed input yields ok: false with messages.
//   - Functions never mutate their arguments and always return fresh arrays.

/** Tolerance used across the simulator. */
export const EPS = 1e-9;

const SQRT1_2 = Math.SQRT1_2;

// ───────────────────────── complex helpers ─────────────────────────

/**
 * Complex number as [re, im].
 * @param {number} re
 * @param {number} [im=0]
 * @returns {[number, number]}
 */
export function c(re, im = 0) { return [re, im]; }

/** @returns {[number, number]} a + b */
export function cAdd(a, b) { return [a[0] + b[0], a[1] + b[1]]; }

/** @returns {[number, number]} a - b */
export function cSub(a, b) { return [a[0] - b[0], a[1] - b[1]]; }

/** @returns {[number, number]} a * b */
export function cMul(a, b) { return [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]; }

/** @returns {[number, number]} conjugate of a */
export function cConj(a) { return [a[0], -a[1]]; }

/** @returns {number} |a|^2 = re^2 + im^2 */
export function cAbs2(a) { return a[0] * a[0] + a[1] * a[1]; }

/** @returns {[number, number]} a * s for a real scalar s */
export function cScale(a, s) { return [a[0] * s, a[1] * s]; }

/** @returns {[number, number]} r * e^(i theta) */
export function cPolar(r, theta) { return [r * Math.cos(theta), r * Math.sin(theta)]; }

/** @returns {number} atan2(im, re), in (-pi, pi] */
export function cArg(a) { return Math.atan2(a[1], a[0]); }

// ───────────────────────── states ─────────────────────────

const TOKEN_AMPS = {
  '0': [c(1), c(0)],
  '1': [c(0), c(1)],
  '+': [c(SQRT1_2), c(SQRT1_2)],
  '-': [c(SQRT1_2), c(-SQRT1_2)],
  '+i': [c(SQRT1_2), c(0, SQRT1_2)],
  '-i': [c(SQRT1_2), c(0, -SQRT1_2)],
};

/**
 * Number of qubits of a state vector.
 * @param {Array} state
 * @returns {number} 1, 2 or 3
 */
export function numQubitsOf(state) {
  switch (state.length) {
    case 2: return 1;
    case 4: return 2;
    case 8: return 3;
    default: throw new Error(`state length ${state.length} is not 2, 4 or 8`);
  }
}

function checkWidth(numQubits) {
  if (!Number.isInteger(numQubits) || numQubits < 1 || numQubits > 3) {
    throw new Error(`numQubits must be 1, 2 or 3 (got ${numQubits})`);
  }
}

/**
 * Computational basis state |index> on n qubits.
 * @param {number} numQubits 1..3
 * @param {number} index 0 .. 2^n - 1
 * @returns {Array<[number, number]>}
 */
export function basisState(numQubits, index) {
  checkWidth(numQubits);
  const size = 1 << numQubits;
  if (!Number.isInteger(index) || index < 0 || index >= size) {
    throw new Error(`basis index ${index} out of range for ${numQubits} qubit(s)`);
  }
  const out = Array.from({ length: size }, () => c(0));
  out[index] = c(1);
  return out;
}

/**
 * Product state from one token per qubit, qubit 0 first.
 * @param {string[]} tokens each '0' | '1' | '+' | '-' | '+i' | '-i'
 * @returns {Array<[number, number]>}
 */
export function productState(tokens) {
  if (!Array.isArray(tokens) || tokens.length < 1) throw new Error('productState needs at least one token');
  let state = [c(1)];
  for (const t of tokens) {
    const v = Object.prototype.hasOwnProperty.call(TOKEN_AMPS, t) ? TOKEN_AMPS[t] : null;
    if (!v) throw new Error(`unknown token ${JSON.stringify(t)}`);
    const next = [];
    for (const a of state) for (const b of v) next.push(cMul(a, b));
    state = next;
  }
  numQubitsOf(state);
  return state;
}

/**
 * Scale a state to unit norm. Returns a new array.
 * @param {Array<[number, number]>} state
 */
export function normalize(state) {
  let sum = 0;
  for (const a of state) sum += cAbs2(a);
  if (!(sum > 0)) throw new Error('cannot normalize the zero vector');
  const s = 1 / Math.sqrt(sum);
  return state.map((a) => cScale(a, s));
}

/** Deep copy of a state. */
export function cloneState(state) {
  return state.map((a) => [a[0], a[1]]);
}

/**
 * Bit of qubit `qubit` in basis index `index` for an n-qubit register.
 * @returns {0|1}
 */
export function bitOf(index, numQubits, qubit) {
  return ((index >> (numQubits - 1 - qubit)) & 1) === 1 ? 1 : 0;
}

/**
 * Ket label, e.g. ketLabel(1, 2) === '|01⟩'.
 * @returns {string}
 */
export function ketLabel(index, numQubits) {
  return '|' + index.toString(2).padStart(numQubits, '0') + '⟩';
}

// ───────────────────────── gates ─────────────────────────

/** Gate matrices, matrix[row][col]. For 4x4, the first listed qubit is the more significant bit. */
export const GATE_MATRICES = {
  X: [[c(0), c(1)], [c(1), c(0)]],
  Y: [[c(0), c(0, -1)], [c(0, 1), c(0)]],
  Z: [[c(1), c(0)], [c(0), c(-1)]],
  H: [[c(SQRT1_2), c(SQRT1_2)], [c(SQRT1_2), c(-SQRT1_2)]],
  S: [[c(1), c(0)], [c(0), c(0, 1)]],
  T: [[c(1), c(0)], [c(0), c(SQRT1_2, SQRT1_2)]],
  CNOT: [
    [c(1), c(0), c(0), c(0)],
    [c(0), c(1), c(0), c(0)],
    [c(0), c(0), c(0), c(1)],
    [c(0), c(0), c(1), c(0)],
  ],
  CZ: [
    [c(1), c(0), c(0), c(0)],
    [c(0), c(1), c(0), c(0)],
    [c(0), c(0), c(1), c(0)],
    [c(0), c(0), c(0), c(-1)],
  ],
  SWAP: [
    [c(1), c(0), c(0), c(0)],
    [c(0), c(0), c(1), c(0)],
    [c(0), c(1), c(0), c(0)],
    [c(0), c(0), c(0), c(1)],
  ],
};

/**
 * Apply a 2^k x 2^k matrix to the listed qubits. Returns a new state.
 * @param {Array<[number, number]>} state
 * @param {Array<Array<[number, number]>>} matrix
 * @param {number[]} qubits matrix order: qubits[0] is the most significant local bit
 */
export function applyMatrix(state, matrix, qubits) {
  const n = numQubitsOf(state);
  const k = qubits.length;
  if (matrix.length !== 1 << k) throw new Error(`matrix size ${matrix.length} does not fit ${k} qubit(s)`);
  const seen = new Set();
  for (const q of qubits) {
    if (!Number.isInteger(q) || q < 0 || q >= n) throw new Error(`qubit ${q} out of range for ${n} qubit(s)`);
    if (seen.has(q)) throw new Error(`qubit ${q} listed twice`);
    seen.add(q);
  }
  const N = state.length;
  const out = new Array(N);
  for (let i = 0; i < N; i++) {
    // local row of output index i
    let row = 0;
    for (let j = 0; j < k; j++) row |= bitOf(i, n, qubits[j]) << (k - 1 - j);
    let acc = c(0);
    for (let col = 0; col < 1 << k; col++) {
      // input index with the listed qubits set to the local column bits
      let idx = i;
      for (let j = 0; j < k; j++) {
        const pos = n - 1 - qubits[j];
        const bit = (col >> (k - 1 - j)) & 1;
        idx = (idx & ~(1 << pos)) | (bit << pos);
      }
      acc = cAdd(acc, cMul(matrix[row][col], state[idx]));
    }
    out[i] = acc;
  }
  return out;
}

/**
 * Apply one unitary op. Returns a new state.
 * ORACLE is applied from opts.custom.ORACLE (macro ops applied in array order).
 * Throws for MEASURE, for unknown gates and for ORACLE without a macro.
 * @param {Array<[number, number]>} state
 * @param {{gate: string, qubits: number[]}} op
 * @param {{custom?: Record<string, Array<{gate: string, qubits: number[]}>>}} [opts]
 */
export function applyOp(state, op, opts) {
  if (!op || typeof op.gate !== 'string') throw new Error('applyOp needs an op with a gate');
  if (op.gate === 'MEASURE') throw new Error('applyOp cannot apply MEASURE; use measureQubit or runCircuit');
  if (op.gate === 'ORACLE') {
    const macro = opts && opts.custom ? opts.custom.ORACLE : undefined;
    if (!Array.isArray(macro)) throw new Error('ORACLE needs a macro in opts.custom');
    let s = state;
    for (const m of macro) s = applyOp(s, m);
    return s;
  }
  if (!Object.prototype.hasOwnProperty.call(GATE_MATRICES, op.gate)) {
    throw new Error(`unknown gate ${JSON.stringify(op.gate)}`);
  }
  return applyMatrix(state, GATE_MATRICES[op.gate], op.qubits);
}

// ───────────────────────── measurement ─────────────────────────

/** Basis probabilities |a_k|^2. */
export function probabilities(state) {
  return state.map(cAbs2);
}

/**
 * Project qubit onto outcome and renormalise. Internal helper for measurement and branching.
 * @returns {{probability: number, state: Array<[number, number]>}}
 */
function projectQubit(state, qubit, outcome) {
  const n = numQubitsOf(state);
  if (!Number.isInteger(qubit) || qubit < 0 || qubit >= n) throw new Error(`qubit ${qubit} out of range`);
  const pos = n - 1 - qubit;
  let p = 0;
  const kept = state.map((a, i) => {
    if (((i >> pos) & 1) === outcome) {
      p += cAbs2(a);
      return [a[0], a[1]];
    }
    return c(0);
  });
  if (!(p > 0)) return { probability: 0, state: kept };
  const s = 1 / Math.sqrt(p);
  return { probability: p, state: kept.map((a) => cScale(a, s)) };
}

/**
 * Projective Z-basis measurement of one qubit.
 * outcome is 0 exactly when rng() < P(qubit = 0).
 * @param {Array<[number, number]>} state
 * @param {number} qubit
 * @param {() => number} [rng=Math.random]
 * @returns {{outcome: 0|1, probability: number, state: Array<[number, number]>}}
 */
export function measureQubit(state, qubit, rng = Math.random) {
  const p0 = projectQubit(state, qubit, 0).probability;
  const r = rng();
  let outcome = r < p0 ? 0 : 1;
  let proj = projectQubit(state, qubit, outcome);
  if (!(proj.probability > 0)) {
    outcome = outcome === 0 ? 1 : 0;
    proj = projectQubit(state, qubit, outcome);
  }
  return { outcome, probability: proj.probability, state: proj.state };
}

/** Index chosen by the cumulative rule: first k with r < p_0 + ... + p_k. */
function pickIndex(probs, r) {
  let cum = 0;
  let last = -1;
  for (let k = 0; k < probs.length; k++) {
    if (probs[k] > 0) last = k;
    cum += probs[k];
    if (r < cum) return k;
  }
  if (last < 0) throw new Error('distribution has no positive entry');
  return last;
}

/**
 * Measure every qubit at once in the computational basis.
 * @returns {{outcome: number, state: Array<[number, number]>}}
 */
export function measureAll(state, rng = Math.random) {
  const n = numQubitsOf(state);
  const outcome = pickIndex(probabilities(state), rng());
  return { outcome, state: basisState(n, outcome) };
}

/**
 * Draw `shots` outcomes from a distribution, one rng() call per shot.
 * @param {number[]} probs
 * @param {number} shots
 * @param {() => number} [rng=Math.random]
 * @returns {number[]} counts per index
 */
export function sampleCounts(probs, shots, rng = Math.random) {
  const counts = new Array(probs.length).fill(0);
  for (let s = 0; s < shots; s++) counts[pickIndex(probs, rng())] += 1;
  return counts;
}

// ───────────────────────── circuits ─────────────────────────

const GATE_IDS = ['X', 'Y', 'Z', 'H', 'S', 'T', 'CNOT', 'CZ', 'SWAP', 'MEASURE', 'ORACLE'];
const ONE_QUBIT = new Set(['X', 'Y', 'Z', 'H', 'S', 'T', 'MEASURE']);
const TWO_QUBIT = new Set(['CNOT', 'CZ', 'SWAP']);

/**
 * Span of an op: [min, max] of its qubits.
 * @returns {[number, number]}
 */
export function opSpan(op) {
  return [Math.min(...op.qubits), Math.max(...op.qubits)];
}

/**
 * Check a circuit against the rules of SPEC §3.5. Never throws.
 * @returns {{ok: boolean, errors: string[]}}
 */
export function validateCircuit(circuit) {
  const errors = [];
  if (!circuit || typeof circuit !== 'object') return { ok: false, errors: ['circuit is missing'] };
  const n = circuit.numQubits;
  if (![1, 2, 3].includes(n)) errors.push('numQubits must be 1, 2 or 3');
  const cols = circuit.columns;
  if (!Number.isInteger(cols) || cols < 1 || cols > 8) errors.push('columns must be an integer from 1 to 8');
  if (!Array.isArray(circuit.ops)) {
    errors.push('ops must be an array');
    return { ok: false, errors };
  }
  const valid = []; // {i, lo, hi, col}
  circuit.ops.forEach((op, i) => {
    const tag = `op ${i}`;
    if (!op || typeof op !== 'object') { errors.push(`${tag} is not an object`); return; }
    if (!GATE_IDS.includes(op.gate)) { errors.push(`${tag} has unknown gate ${JSON.stringify(op.gate)}`); return; }
    if (!Array.isArray(op.qubits) || op.qubits.some((q) => !Number.isInteger(q))) {
      errors.push(`${tag} needs an integer qubits array`);
      return;
    }
    const k = op.qubits.length;
    if (ONE_QUBIT.has(op.gate) && k !== 1) errors.push(`${tag} (${op.gate}) needs exactly 1 qubit`);
    else if (TWO_QUBIT.has(op.gate) && k !== 2) errors.push(`${tag} (${op.gate}) needs exactly 2 qubits`);
    else if (op.gate === 'ORACLE' && k < 1) errors.push(`${tag} (ORACLE) needs at least 1 qubit`);
    let ok = true;
    if (new Set(op.qubits).size !== k) { errors.push(`${tag} lists a qubit twice`); ok = false; }
    if (Number.isInteger(n) && op.qubits.some((q) => q < 0 || q >= n)) {
      errors.push(`${tag} uses a qubit outside 0..${n - 1}`);
      ok = false;
    }
    if (!Number.isInteger(op.col) || (Number.isInteger(cols) && (op.col < 0 || op.col >= cols))) {
      errors.push(`${tag} has column ${op.col} outside the grid`);
      ok = false;
    }
    if (ok && k > 0) {
      const [lo, hi] = opSpan(op);
      valid.push({ i, lo, hi, col: op.col });
    }
  });
  for (let a = 0; a < valid.length; a++) {
    for (let b = a + 1; b < valid.length; b++) {
      const x = valid[a];
      const y = valid[b];
      if (x.col === y.col && x.lo <= y.hi && y.lo <= x.hi) {
        errors.push(`op ${x.i} and op ${y.i} overlap in column ${x.col}`);
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

/** Ops in execution order (ascending col, ties by array order), restricted by upTo. */
function orderedOps(circuit, upTo) {
  const limit = upTo == null ? Infinity : upTo;
  return circuit.ops
    .map((op, idx) => ({ op, idx }))
    .filter((x) => x.op.col < limit)
    .sort((a, b) => (a.op.col - b.op.col) || (a.idx - b.idx))
    .map((x) => x.op);
}

function checkStartWidth(circuit, start) {
  const n = numQubitsOf(start);
  if (n !== circuit.numQubits) {
    throw new Error(`start state has ${n} qubit(s) but the circuit has ${circuit.numQubits}`);
  }
  return n;
}

/**
 * One run of a circuit. MEASURE ops sample with opts.rng and collapse the state.
 * @param {object} circuit
 * @param {Array<[number, number]>} start
 * @param {{rng?: () => number, custom?: Record<string, Array<{gate: string, qubits: number[]}>>, upTo?: number}} [opts]
 * @returns {{state: Array<[number, number]>, measurements: {col: number, qubit: number, outcome: 0|1}[]}}
 */
export function runCircuit(circuit, start, opts = {}) {
  checkStartWidth(circuit, start);
  const rng = opts.rng || Math.random;
  let state = cloneState(start);
  const measurements = [];
  for (const op of orderedOps(circuit, opts.upTo)) {
    if (op.gate === 'MEASURE') {
      const m = measureQubit(state, op.qubits[0], rng);
      state = m.state;
      measurements.push({ col: op.col, qubit: op.qubits[0], outcome: m.outcome });
    } else {
      state = applyOp(state, op, { custom: opts.custom });
    }
  }
  return { state, measurements };
}

/**
 * Exact branching over every MEASURE outcome. No randomness.
 * @returns {{probability: number, state: Array<[number, number]>, measurements: {col: number, qubit: number, outcome: 0|1}[]}[]}
 */
export function runBranches(circuit, start, opts = {}) {
  checkStartWidth(circuit, start);
  let branches = [{ probability: 1, state: cloneState(start), measurements: [] }];
  for (const op of orderedOps(circuit, opts.upTo)) {
    if (op.gate === 'MEASURE') {
      const q = op.qubits[0];
      const next = [];
      for (const b of branches) {
        for (const outcome of [0, 1]) {
          const proj = projectQubit(b.state, q, outcome);
          const p = b.probability * proj.probability;
          if (p < 1e-12) continue;
          next.push({
            probability: p,
            state: proj.state,
            measurements: [...b.measurements, { col: op.col, qubit: q, outcome }],
          });
        }
      }
      branches = next;
    } else {
      branches = branches.map((b) => ({
        probability: b.probability,
        state: applyOp(b.state, op, { custom: opts.custom }),
        measurements: b.measurements,
      }));
    }
  }
  return branches;
}

/**
 * Exact outcome distribution over the 2^n basis states, summed over branches.
 * @returns {number[]}
 */
export function outcomeDistribution(circuit, start, opts = {}) {
  const n = checkStartWidth(circuit, start);
  const dist = new Array(1 << n).fill(0);
  for (const b of runBranches(circuit, start, opts)) {
    const probs = probabilities(b.state);
    for (let k = 0; k < dist.length; k++) dist[k] += b.probability * probs[k];
  }
  return dist;
}

// ───────────────────────── comparison and geometry ─────────────────────────

/** <a|b> = sum conj(a_k) b_k. */
export function innerProduct(a, b) {
  if (a.length !== b.length) throw new Error('states have different lengths');
  let acc = c(0);
  for (let k = 0; k < a.length; k++) acc = cAdd(acc, cMul(cConj(a[k]), b[k]));
  return acc;
}

/** |<a|b>|^2. */
export function fidelity(a, b) {
  return cAbs2(innerProduct(a, b));
}

/** True when |1 - fidelity| <= tol. */
export function equalUpToGlobalPhase(a, b, tol = 1e-6) {
  return Math.abs(1 - fidelity(a, b)) <= tol;
}

/**
 * Bloch vector of a single-qubit pure state.
 * @returns {{x: number, y: number, z: number}}
 */
export function blochVector(state) {
  if (state.length !== 2) throw new Error('blochVector needs a 1-qubit state');
  const [alpha, beta] = state;
  const ab = cMul(cConj(alpha), beta);
  return { x: 2 * ab[0], y: 2 * ab[1], z: cAbs2(alpha) - cAbs2(beta) };
}

/**
 * Bloch vector of one qubit of a register (length < 1 when entangled).
 * @returns {{x: number, y: number, z: number}}
 */
export function reducedBloch(state, qubit) {
  const n = numQubitsOf(state);
  if (!Number.isInteger(qubit) || qubit < 0 || qubit >= n) throw new Error(`qubit ${qubit} out of range`);
  const pos = n - 1 - qubit;
  let p0 = 0;
  let p1 = 0;
  let r = c(0);
  for (let i = 0; i < state.length; i++) {
    if (((i >> pos) & 1) !== 0) continue;
    const j = i | (1 << pos);
    p0 += cAbs2(state[i]);
    p1 += cAbs2(state[j]);
    r = cAdd(r, cMul(state[i], cConj(state[j])));
  }
  return { x: 2 * r[0], y: -2 * r[1], z: p0 - p1 };
}

/**
 * <t|rho_q|t> for the reduced state of qubit q.
 * @param {Array<[number, number]>} state
 * @param {number} qubit
 * @param {Array<[number, number]>} target length-2 state
 * @returns {number}
 */
export function qubitFidelity(state, qubit, target) {
  if (target.length !== 2) throw new Error('qubitFidelity needs a 1-qubit target');
  const n = numQubitsOf(state);
  if (!Number.isInteger(qubit) || qubit < 0 || qubit >= n) throw new Error(`qubit ${qubit} out of range`);
  const pos = n - 1 - qubit;
  const t0 = cConj(target[0]);
  const t1 = cConj(target[1]);
  let acc = 0;
  for (let i = 0; i < state.length; i++) {
    if (((i >> pos) & 1) !== 0) continue;
    const j = i | (1 << pos);
    acc += cAbs2(cAdd(cMul(t0, state[i]), cMul(t1, state[j])));
  }
  return acc;
}

/**
 * Two-qubit product test: |c00·c11 − c01·c10| <= tol.
 * @returns {boolean}
 */
export function isProduct2(state, tol = 1e-9) {
  if (state.length !== 4) throw new Error('isProduct2 needs a 2-qubit state');
  const d = cSub(cMul(state[0], state[3]), cMul(state[1], state[2]));
  return Math.sqrt(cAbs2(d)) <= tol;
}
