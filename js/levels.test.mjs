// js/levels.test.mjs
// Content check for js/levels.js. Run:  node js/levels.test.mjs
// Needs js/quantum.js and js/game.js (docs/SPEC.md §4, §5). Exits non-zero on any failure.
//
// For every level it checks:
//   1. the object matches the schema in SPEC §3.6
//   2. the locked gates alone do NOT solve it
//   3. the reference solution solves every case, uses only allowed gates,
//      fits the grid, and uses exactly `par` gates
//   4. exhaustive search: no arrangement of fewer than `par` allowed gates solves it

import { LEVELS, CHAPTERS, SANDBOX, getLevel } from './levels.js';
import { GATE_INFO } from './gateinfo.js';
import { validateCircuit } from './quantum.js';
import { evaluate, initialCircuit, solutionCircuit, countGates, starsFor, resolveState } from './game.js';

let failures = 0;
function check(cond, msg) {
  if (!cond) { failures++; console.error('  FAIL: ' + msg); }
}

function span(op) { return [Math.min(...op.qubits), Math.max(...op.qubits)]; }

/** All single ops the player could legally place on an empty spot of this level. */
function candidateOps(level) {
  const blocked = new Set();
  for (const op of level.fixed) {
    const [lo, hi] = span(op);
    for (let q = lo; q <= hi; q++) blocked.add(op.col + ':' + q);
  }
  const free = (col, lo, hi) => {
    for (let q = lo; q <= hi; q++) if (blocked.has(col + ':' + q)) return false;
    return true;
  };
  const out = [];
  for (let col = 0; col < level.columns; col++) {
    for (const gate of level.allowedGates) {
      const arity = GATE_INFO[gate].arity;
      if (arity === 1) {
        for (let q = 0; q < level.numQubits; q++) if (free(col, q, q)) out.push({ gate, qubits: [q], col });
      } else {
        for (let a = 0; a < level.numQubits; a++) for (let b = 0; b < level.numQubits; b++) {
          if (a === b) continue;
          if (gate !== 'CNOT' && a > b) continue; // CZ, SWAP are symmetric
          if (free(col, Math.min(a, b), Math.max(a, b))) out.push({ gate, qubits: [a, b], col });
        }
      }
    }
  }
  return out;
}

function overlaps(a, b) {
  if (a.col !== b.col) return false;
  const [al, ah] = span(a), [bl, bh] = span(b);
  return al <= bh && bl <= ah;
}

/** Fewest player gates that solve the level, searching up to maxGates; null if none found. */
function minimumGates(level, maxGates) {
  const cands = candidateOps(level);
  const base = initialCircuit(level);
  let tested = 0;
  for (let k = 0; k <= maxGates; k++) {
    let found = false;
    const chosen = [];
    const rec = (from) => {
      if (found) return;
      if (chosen.length === k) {
        tested++;
        const circuit = { ...base, ops: [...base.ops, ...chosen] };
        if (evaluate(level, circuit).solved) found = true;
        return;
      }
      for (let i = from; i < cands.length; i++) {
        if (chosen.some((o) => overlaps(o, cands[i]))) continue;
        chosen.push(cands[i]);
        rec(i + 1);
        chosen.pop();
        if (found) return;
      }
    };
    rec(0);
    if (found) return { min: k, tested };
  }
  return { min: null, tested };
}

const ids = new Set();
const chapterIds = new Set(CHAPTERS.map((c) => c.id));
console.log(`Checking ${LEVELS.length} levels`);

LEVELS.forEach((level, i) => {
  console.log(`${String(i + 1).padStart(2)}. ${level.id}`);
  // 1. schema
  check(typeof level.id === 'string' && /^[a-z0-9-]+$/.test(level.id), 'id is a slug');
  check(!ids.has(level.id), 'id is unique'); ids.add(level.id);
  check(getLevel(level.id) === level, 'getLevel finds it');
  check(chapterIds.has(level.chapter), 'chapter exists');
  check([1, 2, 3].includes(level.numQubits), 'numQubits in 1..3');
  check(Number.isInteger(level.columns) && level.columns >= 1 && level.columns <= 8, 'columns in 1..8');
  check(Array.isArray(level.allowedGates) && level.allowedGates.length > 0, 'allowedGates non-empty');
  for (const g of level.allowedGates) {
    check(GATE_INFO[g] && g !== 'ORACLE', `allowed gate ${g} is a placeable gate`);
    check(GATE_INFO[g] && GATE_INFO[g].arity <= level.numQubits, `allowed gate ${g} fits ${level.numQubits} qubit(s)`);
  }
  check(Number.isInteger(level.par) && level.par >= 1, 'par >= 1');
  check(Number.isInteger(level.twoStar) && level.twoStar >= level.par, 'twoStar >= par');
  for (const key of ['title', 'goalText', 'winText']) check(typeof level[key] === 'string' && level[key].length > 0, `${key} is text`);
  check(level.concept && typeof level.concept.heading === 'string' && Array.isArray(level.concept.body) && level.concept.body.length >= 1, 'concept has heading and body');
  check(level.concept && /^assets\/concepts\/.+\.svg$/.test(level.concept.visual) && level.concept.visualAlt, 'concept has visual and alt text');
  check(Array.isArray(level.hints) && level.hints.length >= 2, 'at least two hints');
  check(level.myth === null || (level.myth.claim && level.myth.truth), 'myth is null or {claim, truth}');
  check(!level.wireLabels || level.wireLabels.length === level.numQubits, 'wireLabels length');
  check(Array.isArray(level.cases) && level.cases.length >= 1, 'has cases');
  check(level.cases.length === 1 || typeof level.caseNoun === 'string', 'multi-case level has caseNoun');
  const usesOracle = level.fixed.some((o) => o.gate === 'ORACLE');
  level.cases.forEach((cs, ci) => {
    check(typeof cs.name === 'string' && cs.name, `case ${ci} has a name`);
    try { resolveState(cs.start, level.numQubits); } catch (e) { check(false, `case ${ci} start: ${e.message}`); }
    const g = cs.goal;
    if (g.type === 'state') { try { resolveState(g.target, level.numQubits); } catch (e) { check(false, `case ${ci} goal: ${e.message}`); } }
    else if (g.type === 'probs') {
      check(g.target.length === 1 << level.numQubits, `case ${ci} probs length`);
      check(Math.abs(g.target.reduce((a, b) => a + b, 0) - 1) < 1e-9, `case ${ci} probs sum to 1`);
    } else if (g.type === 'qubit') {
      check(g.qubit >= 0 && g.qubit < level.numQubits, `case ${ci} goal qubit in range`);
      try { resolveState(g.target, 1); } catch (e) { check(false, `case ${ci} goal: ${e.message}`); }
    } else check(false, `case ${ci} goal type ${g.type}`);
    check(!usesOracle || (cs.custom && Array.isArray(cs.custom.ORACLE)), `case ${ci} defines ORACLE`);
  });

  // 2. locked gates alone
  const base = initialCircuit(level);
  check(validateCircuit(base).ok, 'fixed ops form a valid circuit');
  check(base.ops.every((o) => o.locked === true), 'initialCircuit marks fixed ops locked');
  check(!evaluate(level, base).solved, 'not already solved before the player acts');

  // 3. reference solution
  const sol = solutionCircuit(level);
  const v = validateCircuit(sol);
  check(v.ok, 'solution is a valid circuit: ' + v.errors.join('; '));
  check(level.solution.every((o) => level.allowedGates.includes(o.gate)), 'solution uses allowed gates only');
  const res = evaluate(level, sol);
  check(res.solved, 'reference solution solves every case: scores ' + res.cases.map((c) => c.score.toFixed(6)).join(', '));
  check(countGates(sol) === level.solution.length && res.gateCount === level.par, `solution uses par gates (${res.gateCount} vs par ${level.par})`);
  check(res.stars === 3 && starsFor(level, level.par) === 3, 'reference solution earns 3 stars');
  check(starsFor(level, level.twoStar + 1) === 1, 'over twoStar earns 1 star');

  // 4. minimality
  const { min, tested } = minimumGates(level, level.par);
  check(min === level.par, `minimum gate count is par (found ${min}, par ${level.par})`);
  console.log(`      par ${level.par}, two-star ${level.twoStar}, ${level.cases.length} case(s), minimum ${min} (${tested} circuits searched)`);
});

// Sandbox presets
for (const p of SANDBOX.presets) {
  const v = validateCircuit({ numQubits: p.numQubits, columns: SANDBOX.columns, ops: p.ops });
  check(v.ok, `sandbox preset ${p.id} is valid: ${v.errors.join('; ')}`);
  check(p.ops.every((o) => SANDBOX.allowedGates.includes(o.gate)), `sandbox preset ${p.id} uses sandbox gates`);
}

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log('\nAll level checks passed');
