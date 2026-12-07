// js/game.js
// Pure game rules on top of js/quantum.js (docs/SPEC.md §5). No DOM, no levels import:
// level objects are passed in. Storage is passed in (or taken from globalThis when omitted).
//
// Choices made where the spec was silent:
//   - resolveState for a product start requires one token per qubit (throws otherwise).
//   - A circuit whose numQubits differs from the level's scores 0 on every case (invalid).
//   - evaluateCase scores from the exact branches (runBranches), not from sampling.
//   - recordWin always saves, even when the stored result is kept (SPEC: "Saves.").
//   - totalStars sums over the levels passed to createProgress only.
//   - Saved data is validated loosely on load; bad entries are dropped, never thrown on.
//   - reset() clears memory and removes the key; a failing removeItem is ignored.

import {
  productState, normalize, validateCircuit, runBranches, probabilities, fidelity, qubitFidelity,
} from './quantum.js';

export const STORAGE_KEY = 'phaseloom.v1';
export const TOLERANCE = 1e-6;

const TOKEN_LABELS = {
  '0': '|0⟩',
  '1': '|1⟩',
  '+': '|+⟩',
  '-': '|−⟩',
  '+i': '|+i⟩',
  '-i': '|−i⟩',
};

/** Deep copy of a plain op (no `locked` key unless given). */
function copyOp(op) {
  const out = { gate: op.gate, qubits: op.qubits.slice(), col: op.col };
  if (op.label !== undefined) out.label = op.label;
  return out;
}

/**
 * Turn a StateSpec into a normalised State of the given width.
 * @param {{product: string[]} | {amps: Array<[number, number]>}} spec
 * @param {number} numQubits
 * @returns {Array<[number, number]>}
 */
export function resolveState(spec, numQubits) {
  const size = 2 ** numQubits;
  if (spec && Array.isArray(spec.product)) {
    if (spec.product.length !== numQubits) {
      throw new Error(`product start has ${spec.product.length} token(s) for ${numQubits} qubit(s)`);
    }
    return productState(spec.product);
  }
  if (spec && Array.isArray(spec.amps)) {
    if (spec.amps.length !== size) {
      throw new Error(`amplitude list has length ${spec.amps.length}, expected ${size}`);
    }
    return normalize(spec.amps.map((a) => [a[0], a[1]]));
  }
  throw new Error('state spec must have product or amps');
}

/**
 * One label per wire for the left end of the loom.
 * @param {object} level
 * @param {number} caseIndex
 * @returns {string[]}
 */
export function startLabels(level, caseIndex) {
  const cs = level.cases[caseIndex];
  if (!cs) throw new Error(`no case ${caseIndex}`);
  if (Array.isArray(cs.startLabels)) return cs.startLabels.slice();
  if (cs.start && Array.isArray(cs.start.product)) {
    return cs.start.product.map((t) => {
      if (!Object.prototype.hasOwnProperty.call(TOKEN_LABELS, t)) throw new Error(`unknown token ${t}`);
      return TOKEN_LABELS[t];
    });
  }
  return Array.from({ length: level.numQubits }, () => 'ψ');
}

/**
 * Circuit the player starts from: fixed ops, all locked.
 * @param {object} level
 * @returns {{numQubits: number, columns: number, ops: object[]}}
 */
export function initialCircuit(level) {
  return {
    numQubits: level.numQubits,
    columns: level.columns,
    ops: level.fixed.map((op) => ({ ...copyOp(op), locked: true })),
  };
}

/**
 * Reference solution as a full circuit (player ops not locked).
 * @param {object} level
 */
export function solutionCircuit(level) {
  const base = initialCircuit(level);
  return {
    ...base,
    ops: [...base.ops, ...level.solution.map(copyOp)],
  };
}

/**
 * Player gate count: ops not marked locked.
 * @param {{ops: object[]}} circuit
 * @returns {number}
 */
export function countGates(circuit) {
  return circuit.ops.filter((op) => op.locked !== true).length;
}

/**
 * Stars for a gate count against the level's par and twoStar.
 * @returns {1|2|3}
 */
export function starsFor(level, gateCount) {
  if (gateCount <= level.par) return 3;
  if (gateCount <= level.twoStar) return 2;
  return 1;
}

/**
 * What the state view should show as the goal of one case.
 * @returns {{kind: 'state', state: any} | {kind: 'probs', probs: number[]} | {kind: 'qubit', qubit: number, state: any}}
 */
export function targetView(level, caseIndex) {
  const goal = level.cases[caseIndex].goal;
  if (goal.type === 'state') {
    return { kind: 'state', state: resolveState(goal.target, level.numQubits) };
  }
  if (goal.type === 'probs') {
    return { kind: 'probs', probs: goal.target.slice() };
  }
  if (goal.type === 'qubit') {
    return { kind: 'qubit', qubit: goal.qubit, state: resolveState(goal.target, 1) };
  }
  throw new Error(`unknown goal type ${goal.type}`);
}

/**
 * Score one case of a level against a circuit. Never throws on an invalid circuit.
 * @returns {{pass: boolean, score: number, distribution: number[]}}
 */
export function evaluateCase(level, caseIndex, circuit) {
  const cs = level.cases[caseIndex];
  const n = level.numQubits;
  const zeros = new Array(2 ** n).fill(0);
  if (!circuit || circuit.numQubits !== n || !validateCircuit(circuit).ok) {
    return { pass: false, score: 0, distribution: zeros };
  }
  const start = resolveState(cs.start, n);
  const branches = runBranches(circuit, start, { custom: cs.custom });
  const distribution = zeros.slice();
  for (const b of branches) {
    const probs = probabilities(b.state);
    for (let k = 0; k < distribution.length; k++) distribution[k] += b.probability * probs[k];
  }

  const goal = cs.goal;
  let score = 0;
  if (goal.type === 'state') {
    const target = resolveState(goal.target, n);
    for (const b of branches) score += b.probability * fidelity(target, b.state);
  } else if (goal.type === 'probs') {
    let worst = 0;
    for (let k = 0; k < distribution.length; k++) {
      worst = Math.max(worst, Math.abs(distribution[k] - goal.target[k]));
    }
    score = 1 - worst;
  } else if (goal.type === 'qubit') {
    const target = resolveState(goal.target, 1);
    for (const b of branches) score += b.probability * qubitFidelity(b.state, goal.qubit, target);
  } else {
    throw new Error(`unknown goal type ${goal.type}`);
  }
  return { pass: score >= 1 - TOLERANCE, score, distribution };
}

/**
 * Evaluate every case. stars is 0 unless every case passes.
 * @returns {{solved: boolean, cases: {pass: boolean, score: number, distribution: number[]}[], gateCount: number, stars: 0|1|2|3}}
 */
export function evaluate(level, circuit) {
  const cases = level.cases.map((_, i) => evaluateCase(level, i, circuit));
  const solved = cases.every((r) => r.pass);
  const gateCount = countGates(circuit);
  return {
    solved,
    cases,
    gateCount,
    stars: solved ? starsFor(level, gateCount) : 0,
  };
}

// ───────────────────────── progress ─────────────────────────

function freshData() {
  return { version: 1, levels: {}, conceptsSeen: [], sandbox: null };
}

/** Accept stored data only if it has the expected shape; drop bad level entries. */
function sanitize(raw) {
  if (!raw || typeof raw !== 'object' || raw.version !== 1) return freshData();
  const data = freshData();
  if (raw.levels && typeof raw.levels === 'object' && !Array.isArray(raw.levels)) {
    for (const [id, r] of Object.entries(raw.levels)) {
      if (r && [1, 2, 3].includes(r.stars) && Number.isFinite(r.gates) && r.gates >= 0) {
        data.levels[id] = { stars: r.stars, gates: r.gates };
      }
    }
  }
  if (Array.isArray(raw.conceptsSeen)) {
    data.conceptsSeen = raw.conceptsSeen.filter((x) => typeof x === 'string');
  }
  if (raw.sandbox && typeof raw.sandbox === 'object' && Number.isInteger(raw.sandbox.numQubits)
      && Array.isArray(raw.sandbox.ops)) {
    data.sandbox = { numQubits: raw.sandbox.numQubits, ops: JSON.parse(JSON.stringify(raw.sandbox.ops)) };
  }
  return data;
}

function defaultStorage() {
  try {
    return globalThis.localStorage || null;
  } catch (e) {
    return null; // some browsers throw on access (private mode)
  }
}

/**
 * Progress over a list of levels, persisted under STORAGE_KEY. Never throws on storage failure.
 * @param {{id: string}[]} levels play order
 * @param {Storage | null} [storage] defaults to globalThis.localStorage when omitted
 */
export function createProgress(levels, storage) {
  const store = storage === undefined ? defaultStorage() : storage;
  const ids = levels.map((l) => l.id);
  let data = freshData();

  try {
    if (store) data = sanitize(JSON.parse(store.getItem(STORAGE_KEY)));
  } catch (e) {
    data = freshData(); // missing, unparseable or unreadable: start empty in memory
  }

  function save() {
    try {
      if (store) store.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      // storage refused the write: keep working from memory
    }
  }

  const indexOf = (id) => ids.indexOf(id);

  return {
    result(levelId) {
      const r = data.levels[levelId];
      return r ? { stars: r.stars, gates: r.gates } : null;
    },

    recordWin(levelId, r) {
      const old = data.levels[levelId];
      const better = !old || r.stars > old.stars || (r.stars === old.stars && r.gates < old.gates);
      if (better) data.levels[levelId] = { stars: r.stars, gates: r.gates };
      save();
      const now = data.levels[levelId];
      return { stars: now.stars, gates: now.gates, improved: better };
    },

    isUnlocked(levelId) {
      const i = indexOf(levelId);
      if (i < 0) return false;
      if (i === 0) return true;
      return data.levels[ids[i - 1]] !== undefined;
    },

    nextLevelId(levelId) {
      const i = indexOf(levelId);
      if (i < 0 || i >= ids.length - 1) return null;
      return ids[i + 1];
    },

    firstUnsolvedId() {
      if (ids.length === 0) return null;
      const found = ids.find((id) => data.levels[id] === undefined);
      return found !== undefined ? found : ids[ids.length - 1];
    },

    totalStars() {
      return ids.reduce((sum, id) => sum + (data.levels[id] ? data.levels[id].stars : 0), 0);
    },

    maxStars() {
      return ids.length * 3;
    },

    conceptSeen(levelId) {
      return data.conceptsSeen.includes(levelId);
    },

    markConceptSeen(levelId) {
      if (!data.conceptsSeen.includes(levelId)) data.conceptsSeen.push(levelId);
      save();
    },

    getSandbox() {
      return data.sandbox ? JSON.parse(JSON.stringify(data.sandbox)) : null;
    },

    setSandbox(s) {
      data.sandbox = s ? JSON.parse(JSON.stringify({ numQubits: s.numQubits, ops: s.ops })) : null;
      save();
    },

    reset() {
      data = freshData();
      try {
        if (store) store.removeItem(STORAGE_KEY);
      } catch (e) {
        // ignore: memory is already cleared
      }
    },
  };
}
