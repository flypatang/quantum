# Phase Loom: Technical Specification

This document is the contract between coders who work **in parallel and do not talk to each other**. If your module follows this document exactly, it will fit the others the first time. If something here is ambiguous, choose the reading that changes no exported name, no data shape, no DOM class and no event; then note your choice in a comment at the top of your file.

Read first: `docs/research.md` (physics, binding), `docs/DESIGN.md` (what the game is). Files already written by the design lead and **not to be edited** by coders: `js/levels.js`, `js/gateinfo.js`, `js/levels.test.mjs`, `css/tokens.css`, everything in `assets/`, everything in `docs/`.

---

## 0. Ground rules

1. Pure static site. No build step, no npm packages, no CDN, no web fonts, no network requests other than same-origin static files. It must work when the repository root is served by any static file server (for example `python3 -m http.server`).
2. JavaScript is ES2020 modules. Every import is relative and ends in `.js`. No top-level `await`. No globals except the ones named here.
3. Modules marked **pure** below must not touch `window`, `document` or `localStorage` at import time or ever (so they run under `node`). `game.js` receives its storage object as an argument.
4. Navigation is by URL hash only. No History API paths.
5. Never build HTML from level text with `innerHTML`. Level strings are plain text: use `textContent`.
6. Conventions from `research.md` §0 are binding:
   - **Qubit 0 is the top wire, the leftmost digit of a ket label, and the most significant bit of a basis index.** For `n` qubits, the bit of qubit `q` in basis index `k` is `(k >> (n - 1 - q)) & 1`.
   - **Two-qubit ops list `[control, target]`.**
   - A circuit runs left to right: ascending column.
   - Global phase is never a reason to call two states different.
7. Style: 2-space indent, semicolons, single quotes, `const`/`let`, JSDoc on every export.
8. Each coder creates only the files assigned to them in §1.

## 1. File map and ownership

| Path | Owner | Kind |
|---|---|---|
| `index.html` | WP4 | page |
| `css/tokens.css` | lead (done) | design tokens + base rules |
| `css/style.css` | WP4 | shell styles, prefix `app-` |
| `css/circuit.css` | WP2 | editor styles, every selector under `.ce-root` |
| `css/stateview.css` | WP3 | state view styles, every selector under `.sv-root` |
| `js/gateinfo.js` | lead (done) | pure data: `GATE_IDS`, `GATE_INFO`, `assetUrl` |
| `js/levels.js` | lead (done) | pure data: `CHAPTERS`, `LEVELS`, `getLevel`, `SANDBOX` |
| `js/levels.test.mjs` | lead (done) | node test of level content |
| `js/quantum.js` | WP1 | **pure** simulator |
| `js/quantum.test.mjs` | WP1 | node test |
| `js/game.js` | WP1 | **pure** rules: goals, stars, progress |
| `js/game.test.mjs` | WP1 | node test |
| `js/ui/circuit.js` | WP2 | circuit editor component |
| `dev/circuit-demo.html` | WP2 | standalone demo page |
| `js/ui/stateview.js` | WP3 | state view component |
| `dev/stateview-demo.html` | WP3 | standalone demo page |
| `js/main.js` | WP4 | app shell: router, screens, level flow |
| `assets/**` | lead (done) | SVGs, see §10 |

## 2. Dependency graph

```
gateinfo.js   levels.js        (data, no imports)
quantum.js                     (no imports)
game.js        ── imports ──▶  quantum.js
ui/circuit.js  ── imports ──▶  gateinfo.js            (nothing else)
ui/stateview.js                (no imports; may import assetUrl from gateinfo.js)
main.js        ── imports ──▶  everything above
```

`ui/circuit.js` and `ui/stateview.js` must **not** import `quantum.js`, `game.js`, `levels.js` or each other. They receive plain data and emit events. This is what lets them be built and demoed alone.

---

## 3. Shared data shapes

Written as TypeScript-style types for precision. The code is plain JavaScript.

### 3.1 Complex numbers

```ts
type Complex = [number, number];      // [real, imaginary]
```

Always a two-element array. Never an object, never a bare number.

### 3.2 State vectors

```ts
type State = Complex[];               // length 2^n, n = 1, 2 or 3
```

- Index `k` holds the amplitude of basis state `|k in binary, n digits⟩`. For two qubits: index 0 = |00⟩, 1 = |01⟩, 2 = |10⟩, 3 = |11⟩.
- Qubit 0 is the leftmost digit: `(H on qubit 0)|00⟩` has non-zero amplitudes at indices 0 and 2.
- States are normalised (sum of |amplitude|² = 1 within 1e-9). Functions return new arrays and never mutate their arguments.

### 3.3 Gate ids

```ts
type GateId = 'X' | 'Y' | 'Z' | 'H' | 'S' | 'T' | 'CNOT' | 'CZ' | 'SWAP' | 'MEASURE' | 'ORACLE';
```

Exactly these strings, upper case. Matrices are in `research.md` §3 and §4.

- `MEASURE` is a one-qubit, non-unitary op: a projective Z-basis measurement in the middle of the circuit.
- `ORACLE` is a placeholder. It only ever appears as a locked op. Its action is a **macro** supplied by the level case (§3.6 `Case.custom`).

### 3.4 Gate metadata (`js/gateinfo.js`, already written)

```ts
const GATE_IDS: GateId[];             // default palette order
const GATE_INFO: Record<GateId, {
  id: GateId;
  label: string;        // short text on the tile: 'X', 'CNOT', 'M', '?'
  name: string;         // accessible name: 'X gate (NOT)'
  arity: 0 | 1 | 2;     // 0 only for ORACLE (covers op.qubits)
  family: 'flip' | 'phase' | 'mix' | 'link' | 'read' | 'box';   // colour = CSS var --c-<family>
  key: string | null;   // keyboard shortcut letter, lower case
  icon: string;         // site-root-relative path, e.g. 'assets/gates/x.svg'
  blurb: string;        // one-line plain-text description
}>;
function assetUrl(path: string): string;   // root-relative path -> absolute URL; use for every asset
```

Shortcut keys: `x y z h s t` for those gates, `c` CNOT, `v` CZ, `w` SWAP, `m` Measure.

### 3.5 Ops and circuits

```ts
type Op = {
  gate: GateId;
  qubits: number[];     // 1-qubit gates and MEASURE: [q]
                        // CNOT: [control, target];  CZ, SWAP: [a, b] (order kept as placed, physically symmetric)
                        // ORACLE: every wire it covers, ascending, e.g. [0, 1]
  col: number;          // 0-based column
  locked?: boolean;     // true = placed by the level; cannot be moved/removed; not counted as a player gate
  label?: string;       // display text for ORACLE boxes ('f', 'mark'); ignored otherwise
};

type MacroOp = { gate: GateId; qubits: number[] };   // an Op without col; used inside ORACLE macros; never MEASURE or ORACLE

type Circuit = {
  numQubits: 1 | 2 | 3;
  columns: number;      // grid width, 1..8
  ops: Op[];            // any order; execution order is ascending col
};
```

**Span and validity.** The span of an op is every wire from `min(qubits)` to `max(qubits)` inclusive. A circuit is valid when, within each column, no two spans share a wire, every qubit index is in `0..numQubits-1`, qubits within an op are distinct, `0 <= col < columns`, and the qubit count matches the gate (1 for one-qubit gates and MEASURE, 2 for CNOT/CZ/SWAP, at least 1 for ORACLE). Ops in the same column act on disjoint wires, so their relative order does not matter.

**Player gate count** = number of ops whose `locked` is not `true`.

### 3.6 Levels (`js/levels.js`, already written)

```ts
type StateSpec =
  | { product: Token[] }            // one token per qubit, qubit 0 first
  | { amps: Complex[] };            // full amplitude list, length 2^n (normalised on load)
type Token = '0' | '1' | '+' | '-' | '+i' | '-i';
  // |0⟩, |1⟩, (|0⟩+|1⟩)/√2, (|0⟩−|1⟩)/√2, (|0⟩+i|1⟩)/√2, (|0⟩−i|1⟩)/√2

type Goal =
  | { type: 'state'; target: StateSpec }                    // final state equals target up to global phase
  | { type: 'probs'; target: number[] }                     // measurement distribution over all 2^n outcomes
  | { type: 'qubit'; qubit: number; target: StateSpec };    // one qubit, taken alone, is in this 1-qubit state

type Case = {
  name: string;                         // tab label
  start: StateSpec;
  goal: Goal;
  custom?: { ORACLE: MacroOp[] };       // present iff the level has an ORACLE op; applied in array order
  startLabels?: string[];               // wire start labels when `start` is given as amps
};

type Level = {
  id: string;                           // slug, unique, used in the URL and in storage
  chapter: string;                      // a CHAPTERS[].id
  title: string;
  numQubits: 1 | 2 | 3;
  columns: number;
  allowedGates: GateId[];               // palette, in this order
  wireLabels?: string[];                // default ['q0', 'q1', ...]
  fixed: Op[];                          // locked ops (written without `locked`; game.initialCircuit adds it)
  caseNoun?: string;                    // 'Input' | 'Box' | 'Needle' | 'Message'; present when cases.length > 1
  cases: Case[];                        // the circuit must pass every case
  par: number;                          // gates for 3 stars (= proven minimum)
  twoStar: number;                      // gates for 2 stars (>= par)
  goalText: string;
  concept: { heading: string; body: string[]; visual: string; visualAlt: string };  // visual = root-relative SVG path
  hints: string[];                      // shown one at a time, in order
  winText: string;
  myth: { claim: string; truth: string } | null;
  solution: Op[];                       // reference solution: player ops only
};

const CHAPTERS: { id: string; title: string }[];
const LEVELS: Level[];                  // play order; level number = index + 1
function getLevel(id: string): Level | undefined;
```

### 3.7 Sandbox (`SANDBOX` in `js/levels.js`)

```ts
const SANDBOX: {
  minQubits: 1; maxQubits: 3; defaultQubits: 2; columns: 8;
  allowedGates: GateId[];
  presets: { id: string; title: string; numQubits: number; ops: Op[] }[];
};
```

The sandbox start state is always |0…0⟩.

### 3.8 Design tokens (`css/tokens.css`, already written)

Loaded first. Provides every colour, font stack, radius, spacing step, the slot size `--slot`, the minimum control size `--tap`, motion timings, base element rules, the global `:focus-visible` style, and the utility classes `.sr-only` and `.ket`. Other stylesheets must use these variables and must not hard-code colours or fonts. Gate colour for family `f` is `var(--c-f)`. Meaningful colours: `--state` (teal) for the current state, `--target` (amber) for the goal, `--negative` (coral), `--success` (green).

### 3.9 Target view (passed from `game.js` through `main.js` to the state view)

```ts
type TargetView =
  | { kind: 'state'; state: State }
  | { kind: 'probs'; probs: number[] }
  | { kind: 'qubit'; qubit: number; state: State /* length 2 */ };
```

### 3.10 Saved progress

One `localStorage` key, `'phaseloom.v1'`, holding JSON:

```ts
type Saved = {
  version: 1;
  levels: Record<string /* level id */, { stars: 1 | 2 | 3; gates: number }>;
  conceptsSeen: string[];                                   // level ids
  sandbox: { numQubits: number; ops: Op[] } | null;
};
```

Only `game.js` reads or writes this key.

---

## 4. Module: `js/quantum.js` (WP1, pure)

State-vector simulator for 1 to 3 qubits. No imports. No randomness except through an `rng` argument (a function returning a number in [0, 1), default `Math.random`).

### 4.1 Exports

```ts
// constants
const EPS = 1e-9;

// complex helpers
function c(re: number, im?: number): Complex;                 // im defaults to 0
function cAdd(a: Complex, b: Complex): Complex;
function cSub(a: Complex, b: Complex): Complex;
function cMul(a: Complex, b: Complex): Complex;
function cConj(a: Complex): Complex;
function cAbs2(a: Complex): number;                           // re² + im²
function cScale(a: Complex, s: number): Complex;
function cPolar(r: number, theta: number): Complex;           // r·e^{iθ}
function cArg(a: Complex): number;                            // atan2(im, re), in (−π, π]

// states
function numQubitsOf(state: State): number;                   // log2(length); throws if length is not 2, 4 or 8
function basisState(numQubits: number, index: number): State;
function productState(tokens: Token[]): State;                // qubit 0 first; throws on an unknown token
function normalize(state: State): State;                      // throws on the zero vector
function cloneState(state: State): State;
function bitOf(index: number, numQubits: number, qubit: number): 0 | 1;
function ketLabel(index: number, numQubits: number): string;  // ketLabel(1, 2) === '|01⟩'  ('|' + binary + U+27E9)

// gates
const GATE_MATRICES: Record<'X'|'Y'|'Z'|'H'|'S'|'T'|'CNOT'|'CZ'|'SWAP', Complex[][]>;
      // matrix[row][col]; 2×2 or 4×4; for 4×4 the FIRST listed qubit is the more significant bit
function applyMatrix(state: State, matrix: Complex[][], qubits: number[]): State;
function applyOp(state: State, op: { gate: GateId; qubits: number[] },
                 opts?: { custom?: Record<string, MacroOp[]> }): State;
      // unitary ops only. If opts.custom has op.gate, apply that macro's ops in order (op.qubits is ignored).
      // Throws Error for MEASURE, for an unknown gate, and for ORACLE without a macro.

// measurement
function probabilities(state: State): number[];               // |amplitude|² per basis index
function measureQubit(state: State, qubit: number, rng?: () => number):
      { outcome: 0 | 1; probability: number; state: State };
      // outcome is 0 exactly when rng() < P(qubit = 0). `probability` is that of the outcome obtained.
      // Returned state is projected and renormalised.
function measureAll(state: State, rng?: () => number): { outcome: number; state: State };
      // r = rng(); outcome = the first index k with r < p_0 + … + p_k (last non-zero index if rounding leaves none).
      // Returned state is basisState(n, outcome).
function sampleCounts(probs: number[], shots: number, rng?: () => number): number[];
      // one rng() call per shot, same cumulative rule as measureAll; result[k] = how often k was drawn

// circuits
function validateCircuit(circuit: Circuit): { ok: boolean; errors: string[] };   // rules of §3.5; a gate id outside §3.3 is an error (ORACLE is valid)
function opSpan(op: { qubits: number[] }): [number, number];  // [min, max]
function runCircuit(circuit: Circuit, start: State,
                    opts?: { rng?: () => number; custom?: Record<string, MacroOp[]>; upTo?: number }):
      { state: State; measurements: { col: number; qubit: number; outcome: 0 | 1 }[] };
      // One run. Ops execute in ascending col (ties: array order). With `upTo = k` only ops with col < k run.
      // A MEASURE op calls measureQubit with opts.rng and continues from the collapsed state.
function runBranches(circuit: Circuit, start: State,
                     opts?: { custom?: Record<string, MacroOp[]>; upTo?: number }):
      { probability: number; state: State; measurements: { col: number; qubit: number; outcome: 0 | 1 }[] }[];
      // Exact, no randomness: every MEASURE op splits each branch into outcome 0 and outcome 1.
      // Branches whose total probability is below 1e-12 are dropped. Without MEASURE ops: one branch, probability 1.
function outcomeDistribution(circuit: Circuit, start: State,
                             opts?: { custom?: Record<string, MacroOp[]>; upTo?: number }): number[];
      // sum over branches of probability × probabilities(branch.state)

// comparison and geometry
function innerProduct(a: State, b: State): Complex;           // ⟨a|b⟩ = Σ conj(a_k)·b_k
function fidelity(a: State, b: State): number;                // |⟨a|b⟩|²
function equalUpToGlobalPhase(a: State, b: State, tol?: number): boolean;   // |1 − fidelity| <= tol (default 1e-6)
function blochVector(state: State): { x: number; y: number; z: number };    // 1-qubit state only; throws otherwise
function reducedBloch(state: State, qubit: number): { x: number; y: number; z: number };
function qubitFidelity(state: State, qubit: number, target: State /* length 2 */): number;
function isProduct2(state: State, tol?: number): boolean;     // 2-qubit only: |c00·c11 − c01·c10| <= tol (default 1e-9)
```

Formulas:

- `blochVector`: with amplitudes (α, β): `x = 2·Re(conj(α)·β)`, `y = 2·Im(conj(α)·β)`, `z = |α|² − |β|²`.
- `reducedBloch(state, q)`: pair every index `i` whose bit `q` is 0 with `j = i` with bit `q` set. Let `p0 = Σ|a_i|²`, `p1 = Σ|a_j|²`, `r = Σ a_i·conj(a_j)`. Then `x = 2·Re(r)`, `y = −2·Im(r)`, `z = p0 − p1`. For a 1-qubit state this equals `blochVector`. The length is below 1 when the qubit is entangled (0 for a Bell pair).
- `qubitFidelity(state, q, t)`: with the same pairing, `Σ |conj(t_0)·a_i + conj(t_1)·a_j|²`. This is ⟨t|ρ_q|t⟩. With `t = |1⟩` it is the probability that qubit `q` reads 1.

### 4.2 Required numeric tests (`js/quantum.test.mjs`)

Run with `node js/quantum.test.mjs`. No test framework: print one line per group, exit code 1 on any failure. Compare numbers with tolerance 1e-9. `R` means 1/√2 = 0.7071067811865476. "State `[a, b, …]`" lists real amplitudes unless a complex is written out. All values come from `research.md` and were re-checked by the design lead.

**Ordering (research §0, §4)**

| Id | Check |
|---|---|
| O1 | H on qubit 0 of |00⟩ → `[R, 0, R, 0]` |
| O2 | X on qubit 1 of |00⟩ → basis index 1 (|01⟩) |
| O3 | X on qubit 0 of |000⟩ → basis index 4 (|100⟩) |
| O4 | `bitOf(2, 2, 0) === 1`, `bitOf(2, 2, 1) === 0`, `ketLabel(5, 3) === '|101⟩'` |
| O5 | `productState(['+', '1'])` → `[0, R, 0, R]` |

**Single-qubit gates (research §3)**

| Id | Check |
|---|---|
| G1 | X|0⟩ = |1⟩, X|1⟩ = |0⟩ |
| G2 | Y|0⟩ = `[0, i]` i.e. `[[0,0],[0,1]]`; Y|1⟩ = `[[0,−1],[0,0]]` |
| G3 | Z|1⟩ = `[0, −1]`; S|1⟩ = `[[0,0],[0,1]]`; T|1⟩ = `[[0,0],[R,R]]` |
| G4 | H|0⟩ = |+⟩, H|1⟩ = |−⟩, H|+⟩ = |0⟩, H|−⟩ = |1⟩ |
| G5 | S|+⟩ = |+i⟩; Z|+⟩ = |−⟩; X|+⟩ = |+⟩; Y|+⟩ = `[[0,−R],[0,R]]` (= −i|−⟩) |
| G6 | For each of the six states 0, 1, +, −, +i, −i: X·X, Y·Y, Z·Z, H·H each return the state exactly |
| G7 | For each of the six states: S,S equals Z; T,T equals S; H,Z,H equals X (exact amplitudes) |
| G8 | For each of the six states: circuit "Y then X" equals i × (Z applied) (XY = iZ) |

**Bloch vectors (research §2, §3)**

| Id | Check |
|---|---|
| B1 | `blochVector` of 0, 1, +, −, +i, −i = (0,0,1), (0,0,−1), (1,0,0), (−1,0,0), (0,1,0), (0,−1,0) |
| B2 | For each of the six states with vector (x,y,z): after X → (x,−y,−z); Y → (−x,y,−z); Z → (−x,−y,z); H → (z,−y,x); S → (−y,x,z) |
| B3 | T|+⟩ has Bloch vector (R, R, 0) |
| B4 | `blochVector` of a state multiplied by the global phase e^{i·1.234} is unchanged |

**Two- and three-qubit gates (research §4)**

| Id | Check |
|---|---|
| M1 | CNOT qubits [0,1]: |00⟩→|00⟩, |01⟩→|01⟩, |10⟩→|11⟩, |11⟩→|10⟩ |
| M2 | CNOT qubits [1,0]: |00⟩→|00⟩, |01⟩→|11⟩, |10⟩→|10⟩, |11⟩→|01⟩ |
| M3 | CZ on |11⟩ → `[0,0,0,−1]`; other basis states unchanged; same result with qubits [1,0] |
| M4 | SWAP: |01⟩↔|10⟩; |00⟩, |11⟩ unchanged |
| M5 | On the normalised state from `[[0.1,0.2],[0.3,−0.4],[−0.5,0.1],[0.2,0.6]]`: CZ equals "H on 1, CNOT [0,1], H on 1" |
| M6 | On the same state: SWAP equals CNOT [0,1], CNOT [1,0], CNOT [0,1] |
| M7 | Three qubits: CNOT [0,2] on |100⟩ → |101⟩; CNOT [2,0] on |001⟩ → |101⟩ |
| M8 | `isProduct2` is true for `productState(['+','1'])` and false for (|00⟩+|11⟩)/√2 |

**Bell states (research §7)**, all from |00⟩, ending with H on 0 then CNOT [0,1]

| Id | Prefix | Result |
|---|---|---|
| E1 | none | `[R, 0, 0, R]` |
| E2 | X on 0 | `[R, 0, 0, −R]` |
| E3 | X on 1 | `[0, R, R, 0]` |
| E4 | X on 0, X on 1 | `[0, R, −R, 0]` |
| E5 | `reducedBloch` of E1, either qubit = (0,0,0); of `productState(['+','1'])`: qubit 0 = (1,0,0), qubit 1 = (0,0,−1) |

**Measurement (research §6)**

| Id | Check |
|---|---|
| C1 | `measureQubit(|+⟩, 0, () => 0.25)` → outcome 0, probability 0.5, state |0⟩ |
| C2 | `measureQubit(|+⟩, 0, () => 0.75)` → outcome 1, state |1⟩ |
| C3 | `measureQubit(E1, 0, () => 0.75)` → outcome 1, state |11⟩ (the unmeasured qubit follows) |
| C4 | `measureAll(E1, () => 0.25)` → outcome 0; `measureAll(E1, () => 0.75)` → outcome 3, state |11⟩ |
| C5 | Measuring the state returned by C1 again with any rng gives outcome 0 with probability 1 |
| C6 | `sampleCounts([0.5,0,0,0.5], 4, rng yielding 0.1, 0.6, 0.49, 0.99)` → `[2,0,0,2]` |

**Circuits and interference (research §5)**

| Id | Check |
|---|---|
| R1 | Circuit ops listed as `[H@col2, H@col0]` on |0⟩ → |0⟩ (probabilities `[1, 0]`) |
| R2 | Same circuit with `upTo: 1` → |+⟩ |
| R3 | Ops listed as `[X@col1, H@col0]` on |1⟩ → `[−R, R]` (column order beats array order) |
| R4 | H@0, MEASURE@1, H@2 on |0⟩: `outcomeDistribution` = `[0.5, 0.5]`; `runBranches` has 2 branches of probability 0.5 |
| R5 | Same circuit, `runCircuit` with `rng: () => 0.75` → one measurement with outcome 1, final state |−⟩ = `[R, −R]` |
| R6 | `validateCircuit` rejects: CNOT [0,2] and X on wire 1 in the same column of a 3-qubit circuit; an op with `col >= columns`; CNOT with qubits [1,1]; a qubit index 3 |
| R7 | `applyOp` throws for MEASURE and for ORACLE without a macro |

**Deutsch (research §8.1)**: start `productState(['0','1'])`; circuit H on 0 and H on 1 @col0, ORACLE [0,1] @col1, H on 0 @col2; value checked = `qubitFidelity(final, 0, |0⟩)`

| Id | ORACLE macro | Expected |
|---|---|---|
| D1 | `[]` (f = 0) | 1 |
| D2 | `[X on 1]` (f = 1) | 1 |
| D3 | `[CNOT [0,1]]` (f = x) | 0 |
| D4 | `[CNOT [0,1], X on 1]` (f = NOT x) | 0 |

**Grover, N = 4 (research §8.2)**: from |00⟩: H,H; oracle; H,H; X,X; CZ; X,X; H,H. Oracle for marked index ω = X on each qubit whose bit in ω is 0, CZ, the same X's.

| Id | Check |
|---|---|
| V1–V4 | For ω = 0, 1, 2, 3 the final probabilities are 1 at index ω and 0 elsewhere |
| V5 | Replacing "X,X; CZ; X,X" by "Z,Z; CZ" gives the same four results |

**Teleportation (research §8.3)**: three qubits; message ψ = 0.6|0⟩ + 0.8i|1⟩ on qubit 0, others |0⟩ (amplitudes: index 0 = `[0.6,0]`, index 4 = `[0,0.8]`). Apply H on 1, CNOT [1,2], CNOT [0,1], H on 0.

| Id | Check |
|---|---|
| P1–P4 | For each forced outcome pair: `measureQubit` on qubit 0 (bit m_C), then on qubit 1 (bit m_A); the product of the two returned probabilities is 0.25; then apply X on 2 if m_A = 1 and Z on 2 if m_C = 1; `qubitFidelity(result, 2, ψ)` = 1 |
| P5 | Without measuring: after additionally applying CNOT [1,2] then CZ [0,2], `qubitFidelity(state, 2, ψ)` = 1 |

### 4.3 Acceptance

- `node js/quantum.test.mjs` exits 0 and covers every id above.
- No argument is mutated (test: deep-compare an input state before and after `applyOp` and `runCircuit`).
- The file has no imports and no reference to `window` or `document`.

---

## 5. Module: `js/game.js` (WP1, pure)

Game rules on top of the simulator. Imports `./quantum.js` only. Level objects are passed in; this module must not import `levels.js` (its tests may).

### 5.1 Exports

```ts
const STORAGE_KEY = 'phaseloom.v1';
const TOLERANCE = 1e-6;

function resolveState(spec: StateSpec, numQubits: number): State;
      // product -> productState(tokens); amps -> normalize(copy). Throws if the length is not 2^numQubits.
function startLabels(level: Level, caseIndex: number): string[];
      // one label per wire for the left end of the loom:
      //   case.startLabels if present; else, for a product start, the token as a ket:
      //   '0'->'|0⟩', '1'->'|1⟩', '+'->'|+⟩', '-'->'|−⟩', '+i'->'|+i⟩', '-i'->'|−i⟩'  (minus is U+2212, bracket is U+27E9);
      //   else 'ψ' on every wire.
function initialCircuit(level: Level): Circuit;
      // { numQubits, columns, ops: level.fixed deep-copied with locked: true }
function solutionCircuit(level: Level): Circuit;
      // initialCircuit plus deep copies of level.solution (not locked)
function countGates(circuit: Circuit): number;                // ops with locked !== true
function starsFor(level: Level, gateCount: number): 1 | 2 | 3;
      // 3 if gateCount <= level.par; else 2 if gateCount <= level.twoStar; else 1
function targetView(level: Level, caseIndex: number): TargetView;
      // state goal -> { kind: 'state', state }; probs goal -> { kind: 'probs', probs: copy };
      // qubit goal -> { kind: 'qubit', qubit, state }
function evaluateCase(level: Level, caseIndex: number, circuit: Circuit):
      { pass: boolean; score: number; distribution: number[] };
function evaluate(level: Level, circuit: Circuit):
      { solved: boolean; cases: { pass: boolean; score: number; distribution: number[] }[];
        gateCount: number; stars: 0 | 1 | 2 | 3 };
      // solved = every case passes; stars = solved ? starsFor(level, gateCount) : 0

function createProgress(levels: Level[], storage?: Storage | null): Progress;
```

**Scoring a case.** Let `start = resolveState(case.start, n)` and `branches = runBranches(circuit, start, { custom: case.custom })`. `distribution` is the exact outcome distribution over the 2ⁿ basis states (probability-weighted sum over branches). Then:

| Goal type | `score` |
|---|---|
| `state` | Σ over branches of `probability × fidelity(target, branch.state)` |
| `probs` | `1 − max_k |distribution[k] − target[k]|` |
| `qubit` | Σ over branches of `probability × qubitFidelity(branch.state, goal.qubit, target)` |

`pass = score >= 1 − TOLERANCE`. A circuit that is not valid (`validateCircuit`) scores 0 on every case and does not throw.

**Progress.** `storage` is anything with `getItem`, `setItem`, `removeItem` (default `globalThis.localStorage` if it exists, else `null`). With `null`, or if any storage call throws, or if the stored JSON is missing, unparseable or has `version !== 1`, the object works from an in-memory copy and never throws.

```ts
type Progress = {
  result(levelId: string): { stars: 1 | 2 | 3; gates: number } | null;
  recordWin(levelId: string, r: { stars: 1 | 2 | 3; gates: number }):
        { stars: 1 | 2 | 3; gates: number; improved: boolean };
        // keeps the better of old and new: more stars wins; equal stars, fewer gates wins. Saves. Returns what is now stored.
  isUnlocked(levelId: string): boolean;        // first level: true; otherwise true iff the previous level in `levels` has a result
  nextLevelId(levelId: string): string | null; // next in `levels` order, null after the last
  firstUnsolvedId(): string;                   // first level without a result; the last level's id if all are solved
  totalStars(): number;
  maxStars(): number;                          // levels.length × 3
  conceptSeen(levelId: string): boolean;
  markConceptSeen(levelId: string): void;      // saves
  getSandbox(): { numQubits: number; ops: Op[] } | null;
  setSandbox(s: { numQubits: number; ops: Op[] } | null): void;   // saves
  reset(): void;                               // clears everything and removes the key
};
```

### 5.2 Tests (`js/game.test.mjs`)

`node js/game.test.mjs`, same conventions as §4.2. Must cover:

1. `resolveState` for each token, for `amps` (normalisation), and the wrong-length error.
2. `startLabels`: `['|0⟩']` for level `flip`; `['|+⟩']` for `hidden-sign`; `['ψ', '|0⟩', '|0⟩']` for the third case of `hand-off`.
3. `initialCircuit` marks every op locked and does not alias `level.fixed`.
4. `starsFor` at `par`, `par + 1`, `twoStar`, `twoStar + 1`.
5. `evaluate`: the empty/initial circuit fails every level; `solutionCircuit(level)` solves every level with 3 stars; for `flip` the circuit X@0, X@1, X@2 solves it with 1 star (3 beads, `twoStar` is 2).
6. Goal types: `state` passes for a target times a global phase (`opposites` reference solution yields i·target); `probs` on `the-peek` is `[0.5, 0.5]`; `qubit` on `one-question` fails if the last H is removed.
7. An invalid circuit (two ops on one slot) gives `solved: false` without throwing.
8. Progress with a fake storage object: unlock order, best-result rule (3★/5 gates is kept over 2★/2 gates; 3★/3 gates replaces 3★/5 gates), `firstUnsolvedId`, `totalStars`, concept flags, sandbox round-trip, `reset`, survival of corrupt JSON, survival of a storage whose `setItem` throws, and `storage = null`.

### 5.3 Acceptance

- `node js/game.test.mjs` exits 0.
- **`node js/levels.test.mjs` exits 0** (written by the lead; it exercises `evaluate`, `initialCircuit`, `solutionCircuit`, `countGates`, `starsFor`, `resolveState`, `validateCircuit` on all 16 levels and proves each par by exhaustive search).

---

## 6. Module: `js/ui/circuit.js` + `css/circuit.css` (WP2)

The loom: a bead palette and a grid of slots (wires × columns). It knows nothing about quantum states or levels. Imports `../gateinfo.js` only.

### 6.1 Export

```ts
function createCircuitEditor(host: HTMLElement, options: {
  numQubits: 1 | 2 | 3;
  columns: number;
  allowedGates: GateId[];            // palette content and order
  circuit?: Circuit;                 // initial content, may contain locked ops (default: empty)
  wireLabels?: string[];             // default ['q0', 'q1', 'q2']
  startLabels?: string[];            // text at the left end of each wire, e.g. ['|0⟩', '|1⟩'] (default: none)
}): CircuitEditor;

type CircuitEditor = {
  getCircuit(): Circuit;                       // deep copy; `columns` and `numQubits` as given in options
  setCircuit(circuit: Circuit, opts?: { silent?: boolean }): void;
        // replaces all ops (locked ones included), clears undo history, disarms; emits change unless silent
  reset(): void;                               // removes every non-locked op; emits change (reason 'reset'); undoable
  undo(): void;                                // reverts the last mutation; emits change (reason 'undo'); no-op if nothing to undo
  canUndo(): boolean;
  setStartLabels(labels: string[] | null): void;
  setCursor(k: number | null): void;
        // k = number of columns that have "run" (0..columns): draw a playhead on the boundary after column k−1
        // and mark columns >= k as pending (class ce-col--pending). null = no playhead.
  focus(): void;                               // moves focus to the first palette button
  destroy(): void;                             // removes all DOM and listeners it created (including on document/window)
};
```

`createCircuitEditor` empties `host`, adds the class `ce-root` to it, and builds everything inside. It must not style or touch anything outside `host`, except a drag ghost element appended to `document.body` during a drag and document-level pointer listeners during a drag.

### 6.2 Events

Dispatched on `host`, `bubbles: true`.

| Event | `detail` | When |
|---|---|---|
| `circuit:change` | `{ circuit: Circuit, gateCount: number, reason: 'place' \| 'replace' \| 'move' \| 'remove' \| 'reset' \| 'undo' \| 'set' }` | after every change to the ops. `circuit` is a deep copy; `gateCount` = non-locked ops |

The editor consumes no events from outside; it is driven only through its methods.

### 6.3 DOM contract

```
host.ce-root
├─ div.ce-palette  role="toolbar" aria-label="Beads"
│    ├─ button.ce-gate  data-gate="H"  aria-pressed="false|true"  title=GATE_INFO.name     (one per allowed gate)
│    │     └─ img (src = assetUrl(GATE_INFO[id].icon), alt="")  +  span.sr-only (GATE_INFO.name)
│    └─ button.ce-tool  data-tool="erase"  aria-pressed            ("Erase")
├─ div.ce-actions
│    ├─ button.ce-undo   ("Undo", disabled when canUndo() is false)
│    └─ button.ce-reset  ("Clear", disabled when there is no non-locked op)
├─ div.ce-board                       (overflow-x: auto; the only part that may scroll sideways)
│    └─ div.ce-grid  role="group" aria-label="Circuit"
│         ├─ div.ce-wire  data-qubit="0"                         (one per qubit, top to bottom)
│         │    ├─ span.ce-wire-label          ('q0' or wireLabels[q])
│         │    ├─ span.ce-wire-start.ket      (startLabels[q], may be empty)
│         │    ├─ button.ce-slot  data-col="0" data-qubit="0"    (one per column)
│         │    └─ span.ce-wire-end            (decorative measure glyph: assets/gates/measure.svg, aria-hidden)
│         └─ (connectors, oracle boxes, playhead: any elements/SVG, all aria-hidden, class prefix ce-)
├─ p.ce-status                        (visible one-line prompt, e.g. "H selected. Choose a slot.")
└─ div.ce-live.sr-only  aria-live="polite"   (announcements, e.g. "H placed on q0, column 2")
```

State classes: `ce-gate--armed`, `ce-slot--filled`, `ce-slot--locked`, `ce-slot--candidate` (possible partner), `ce-slot--drop` (drag hover), `ce-col--pending`. Every slot has `data-col` and `data-qubit`; a filled slot also has `data-gate` (the op's gate id) and `data-role` (`single`, `control`, `target`, `end` for CZ/SWAP ends, `through` for a wire crossed by a connector, `box` for ORACLE).

Accessible name of each slot (`aria-label`), built from wire label, 1-based column and content:

- `q0, column 1, empty`
- `q0, column 1, H gate (Hadamard)` and `…, locked` appended for locked ops
- `q1, column 2, CNOT control, target on q0` / `q0, column 2, CNOT target, control on q1`
- `q0, column 3, mystery box f, locked`

### 6.4 Drawing

- A slot is a `--slot`-sized rounded square on a horizontal wire line. Wires run through the slot centres.
- One-qubit beads and MEASURE: the tile image from `GATE_INFO[id].icon`, filling the slot.
- CNOT: filled dot on the control wire, circled plus on the target wire, vertical line between, in `--c-link`. CZ: dot on both. SWAP: × on both. The line crosses any wire in between; those slots get `data-role="through"` and are not available.
- ORACLE: one rounded box in `--c-box` covering all its wires in that column, with `op.label` (or `?`) centred in `--ink`.
- Locked ops: dashed `--border` outline around the bead, slightly reduced saturation is allowed, cursor `not-allowed`.
- Playhead: a vertical `--target` coloured line; pending columns at 45% opacity.
- Must fit a 320 px wide viewport: palette wraps; the board scrolls horizontally inside `.ce-board` when `columns × --slot` plus labels exceeds the width. Slot size comes only from `--slot`.

### 6.5 Behaviour

Terms: *armed* = a palette gate or the erase tool is selected. A cell `(col, q)` is *occupied* if any op's span covers it. Acting on any cell of a multi-qubit op acts on the whole op.

**Arming.** Activating a palette button arms it (`aria-pressed="true"`, class `ce-gate--armed`); activating it again, or pressing Escape, disarms. Only one thing is armed at a time. The gate stays armed after a placement.

**Activating a slot** (click, tap, Enter or Space):

| Armed | Slot | Result |
|---|---|---|
| 1-qubit gate | empty | place `{gate, qubits:[q], col}` → `place` |
| 1-qubit gate | holds a non-locked op | remove that op, place the new one → `replace` |
| 2-qubit gate | empty | start partner selection (below) |
| 2-qubit gate | holds a non-locked op | remove it first, then as for empty; one `replace` event at the end |
| erase tool | non-locked op | remove → `remove` |
| nothing | non-locked op | remove → `remove` |
| anything | locked op | nothing changes; status line says the bead is locked |
| nothing / erase | empty | nothing |

**Partner selection for 2-qubit gates.** The activated wire `q` is `qubits[0]` (the control for CNOT). A wire `w ≠ q` is eligible if every cell from `min(q, w)` to `max(q, w)` in that column is unoccupied (after any replacement).

- No eligible wire: nothing is placed; status line explains ("No free thread for the other end in this column").
- Exactly one eligible wire (always the case with two qubits): place `{gate, qubits:[q, w], col}` immediately.
- Two eligible wires (three-qubit circuits): mark those slots `ce-slot--candidate`, move focus to the nearer one, status line "Choose the other thread". Activating a candidate completes the placement; Escape or activating anything else cancels with no change.

**Drag (Pointer Events, not HTML5 drag-and-drop, so it works on touch).** A pointer that goes down on a palette gate or on a non-locked placed bead and moves more than 6 px starts a drag: a ghost image (`.ce-ghost`, appended to `document.body`, `pointer-events: none`) follows the pointer; the slot under the drop point (use `document.elementFromPoint`) gets `ce-slot--drop`. The drop point is the ghost's centre: the pointer position for a mouse or pen, and 56 px above the finger for touch, where the ghost is drawn above the finger so it stays visible. A pointer released without moving 6 px is an ordinary activation. A click that follows a moved drag is not an activation (on touch such a click may not come at all, so the suppression expires after 800 ms and is cancelled by the next press).

- Palette gate dropped on a slot: same as arming that gate and activating the slot (the palette's armed state is left as it was).
- Placed 1-qubit bead dropped on another slot: move it there (`move`); if the destination holds a non-locked op, that op is replaced. Dropped on a locked op or its own slot: no change.
- Placed 2-qubit bead dropped on a slot in another column: move the whole op to that column on the same wires if those cells are free there (`move`); otherwise no change.
- Placed bead dropped outside `.ce-board`: remove it (`remove`).
- Draggable elements set `touch-action: none`. Through cells (the empty-looking wire a connector crosses) are not draggable and do not set it; a tap on one still removes the crossing op. Other interactive controls set `touch-action: manipulation`. Pointer capture or document-level `pointermove`/`pointerup`/`pointercancel` listeners are both acceptable; remove them when the drag ends.

**Keyboard.**

- Palette: a roving-tabindex group. Left/Right arrows move between buttons, Home/End jump, Enter/Space arms or disarms.
- Grid: a roving-tabindex group over the slots. Arrow keys move by one slot (clamped at the edges), Home/End go to the first/last column of the wire. Enter/Space activates. Delete or Backspace removes a non-locked op under focus.
- While focus is anywhere inside `host`: a gate's shortcut letter (`GATE_INFO[id].key`) arms it if it is in `allowedGates`; `e` arms the erase tool; Escape disarms or cancels partner selection; Ctrl+Z / Cmd+Z undoes.
- Tab order: palette → Undo → Clear → grid.

**Undo.** Every `place`, `replace`, `move`, `remove` and `reset` pushes the previous op list on a history stack. `undo()` restores it. `setCircuit` clears the stack.

**Announcements.** After each change write a short sentence to `.ce-live` and `.ce-status` (examples: "H placed on q0, column 2", "CNOT placed: control q1, target q0, column 1", "Removed Z from q0, column 3", "Cleared").

### 6.6 Demo page and acceptance

`dev/circuit-demo.html` links `../css/tokens.css` and `../css/circuit.css`, creates three editors (1 qubit × 3 columns with gates X, H, MEASURE and one locked H at column 0; 2 qubits × 5 columns with a locked ORACLE labelled `f` at column 2 and gates H, X, Z, CNOT; 3 qubits × 6 columns with CNOT, CZ, SWAP, X, Z and a locked CNOT [1,2] at column 1), and prints each `circuit:change` detail as JSON below the editor. It also has a "cursor" number input wired to `setCursor`.

Checklist:

1. Mouse: arm then click places; clicking a bead with nothing armed removes it; locked beads cannot be changed.
2. Keyboard only: every action above can be done without a pointer; focus is always visible; Tab order as stated.
3. Touch (browser device emulation): dragging from palette to slot works and the page does not scroll during the drag.
4. Two qubits: CNOT placed on q1 produces `qubits: [1, 0]`. Three qubits: partner selection offers only eligible wires; CNOT [0,2] marks wire 1 as `through` and blocks it.
5. The emitted circuit is always valid by §3.5, `gateCount` excludes locked ops, and `getCircuit()` returns a copy (mutating it does not change the editor).
6. Undo steps back through a sequence of five mixed edits exactly; `reset()` keeps locked ops.
7. At 320 px width nothing overflows the page; only `.ce-board` scrolls.
8. `destroy()` leaves `host` empty and leaves no listeners on `document` (verify with a drag after destroy: no errors).

---

## 7. Module: `js/ui/stateview.js` + `css/stateview.css` (WP3)

Shows a quantum state: state sphere(s), amplitude bars with phase dials, a text readout, measurement controls and a tally. It does no physics beyond reading amplitudes: `main.js` tells it what to show. No imports (it may import `assetUrl` from `../gateinfo.js`).

### 7.1 Export

```ts
function createStateView(host: HTMLElement, options: {
  numQubits: 1 | 2 | 3;
  wireLabels?: string[];             // default ['q0', 'q1', 'q2']; used as captions of the per-qubit spheres
}): StateView;

type StateView = {
  setState(state: State, opts?: { animate?: boolean }): void;
        // show this state; leaves "collapsed" mode. animate defaults to true (ignored under prefers-reduced-motion)
  setTarget(target: TargetView | null): void;       // amber goal markers; null removes them
  showMeasurement(m: { outcome: number; state: State; repeat?: boolean }): void;
        // enter "collapsed" mode: snap to m.state (a basis state), show the result line, reveal "Prepare again"
  setCounts(counts: number[] | null): void;         // tally of outcomes (length 2^n); null or all zeros hides the tally
  setNote(text: string | null): void;               // one informational line above the controls; null hides it
  destroy(): void;
};
```

`createStateView` empties `host`, adds class `sv-root`, builds everything inside, and touches nothing outside.

### 7.2 Events

Dispatched on `host`, `bubbles: true`. The view never changes its own state in response to its buttons; it only asks.

| Event | `detail` | When |
|---|---|---|
| `stateview:measure` | `{ shots: 1 \| 100 }` | "Measure" (1) or "Measure ×100" (100) activated |
| `stateview:reprepare` | `{}` | "Prepare again" activated |
| `stateview:clearcounts` | `{}` | "Clear tally" activated |

### 7.3 DOM contract

```
host.sv-root   data-qubits="1|2|3"   data-collapsed="false|true"
├─ div.sv-spheres
│    └─ figure.sv-sphere  data-qubit="0"        (one per qubit; with 1 qubit it is large, otherwise small)
│         ├─ svg  role="img"  aria-label="q0: arrow at x 0.00, y 0.00, z 1.00"   (updated on every change)
│         └─ figcaption                          (wire label; hidden when numQubits is 1)
├─ div.sv-bars  role="list"
│    └─ div.sv-bar  role="listitem"  data-index="0"                  (one per basis state, in index order)
│         ├─ span.sv-bar-label.ket       ('|00⟩')
│         ├─ span.sv-bar-track > span.sv-bar-fill  +  span.sv-bar-target (amber marker, hidden without target)
│         ├─ span.sv-bar-pct             ('50%')
│         ├─ svg.sv-dial  aria-hidden    (phase dial; hidden when the amplitude is ~0)
│         └─ span.sv-bar-amp.ket         ('−0.71', '0.50+0.50i')
├─ p.sv-readout.ket                      (whole state as text: '0.71|00⟩ + 0.71|11⟩')
├─ p.sv-note                             (hidden unless setNote(text))
├─ div.sv-controls
│    ├─ button.sv-measure                ("Measure"; in collapsed mode: "Measure again")
│    ├─ button.sv-measure-many           ("Measure ×100")
│    └─ button.sv-reprepare              ("Prepare again"; hidden unless collapsed)
├─ p.sv-result  aria-live="polite"       (e.g. "Measured |01⟩. The state collapsed to |01⟩.")
└─ div.sv-tally                          (hidden without counts)
     ├─ div.sv-tally-row  data-index     (label, proportional bar, count)  × 2^n
     ├─ span.sv-tally-total              ('100 runs')
     └─ button.sv-clear                  ("Clear tally")
```

### 7.4 What to draw

Let `a_k` be the amplitudes, `p_k = |a_k|²`, `φ_k = atan2(im, re)`.

**Bars.** Fill length is proportional to `p_k` (full track = probability 1). `sv-bar-pct` shows `p_k` as a whole-number percentage. The fill is `--state`; when the amplitude is within 1e-6 of a negative real number the fill is `--negative` and the amplitude text starts with `−` (U+2212). With 8 bars (three qubits) use a compact layout so all eight fit without scrolling on a 320 px wide screen.

**Phase dial.** A small circle with a hand from the centre pointing at angle `φ_k`: 0 points right, positive angles go counter-clockwise (so `i` points up, `−1` points left). Hidden when `p_k < 1e-9`. Dials show the raw phase; do not remove a global phase.

**Amplitude text.** Two decimals. Real: `0.71`, `−0.71`. Imaginary: `0.71i`, `−0.71i`. Both: `0.50+0.50i`, `−0.50−0.50i`. Zero: `0`.

**Readout.** Terms with `p_k >= 1e-6`, in index order, joined with ` + ` or ` − `; complex coefficients in parentheses: `0.71|0⟩ − 0.71|1⟩`, `0.71|0⟩ + 0.71i|1⟩`, `(0.50+0.50i)|0⟩ + 0.71|1⟩`.

**State sphere.** An SVG orthographic drawing of the Bloch sphere. One sphere per qubit, showing that qubit's **reduced** Bloch vector, computed as in §4.1 `reducedBloch` (copy the formula; do not import the simulator). For a one-qubit state this is the ordinary Bloch vector. For an entangled qubit the arrow is shorter than the radius; at length below 0.02 draw only a centre dot and add `, no arrow of its own (entangled)` to the aria-label.

Projection (fixed, so the picture matches `research.md` §10: |0⟩ up, |1⟩ down). With azimuth φ = 25° and elevation e = 20°, a point (x, y, z) on the unit sphere maps to

```
u     = −x·sin φ + y·cos φ                          (screen right)
v     =  z·cos e − (x·cos φ + y·sin φ)·sin e        (screen up)
depth = (x·cos φ + y·sin φ)·cos e + z·sin e         (toward the viewer when positive)
screen = (cx + R·u, cy − R·v)
```

So +z is straight up, +x comes toward the viewer and slightly down-left, +y goes right. Draw: the outline circle; the equator (projected circle z = 0), front half solid, back half dashed; three faint axes; six labels placed just outside the sphere at ±z (`|0⟩`, `|1⟩`), ±x (`|+⟩`, `|−⟩`), ±y (`|+i⟩`, `|−i⟩`) on the large sphere (the small spheres label only `0` and `1`); the state arrow from the centre to the projected vector in `--state` with an arrowhead, drawn at reduced opacity when `depth < 0`; a small dot at the tip.

**Target markers** (`setTarget`), always in `--target` (amber):

| Target kind | Bars | Spheres |
|---|---|---|
| `state` | `sv-bar-target` marker at the target probability on each bar; an amber tick on each dial at the target phase, after rotating the target by the global phase that best aligns it with the current state (multiply by `⟨target|state⟩ / |⟨target|state⟩|` when that overlap is above 1e-6) | hollow amber ring at the target's (reduced) Bloch vector on each sphere |
| `probs` | marker at the target probability on each bar; no dial ticks | none |
| `qubit` | none | hollow amber ring at the target vector on that qubit's sphere, and that sphere gets class `sv-sphere--goal` (amber outline) |

When the current value matches the marker (probability within 0.005; Bloch vector within 0.02), add class `sv-match` to that bar or sphere and show a small tick glyph, so that a match is not signalled by colour alone.

**Animation.** On `setState` with `animate`, bars transition with CSS (`--t-med`), and each arrow moves from its previous vector to the new one over `--t-slow` by linear interpolation of the 3-vector (so it visibly sweeps). `showMeasurement` snaps (no sweep) and plays a brief flash on the measured bar. Under `prefers-reduced-motion: reduce` everything is instant.

**Collapsed mode.** `showMeasurement({ outcome, state, repeat })` sets `data-collapsed="true"`, renders `state`, writes to `.sv-result`: `Measured |01⟩. The state collapsed to |01⟩.`, or with `repeat: true`: `Measured |01⟩ again. A collapsed state gives the same answer every time.`; shows "Prepare again"; relabels the first button "Measure again". `setState` leaves collapsed mode and clears `.sv-result`.

**Tally.** `setCounts(counts)` shows one row per outcome with a bar proportional to `count / max(counts)`, the count, and the total as "N runs".

### 7.5 Demo page and acceptance

`dev/stateview-demo.html` links `../css/tokens.css` and `../css/stateview.css` and shows buttons that feed hard-coded states (no simulator needed): one qubit |0⟩, |1⟩, |+⟩, |−⟩, |+i⟩, |−i⟩, `[[0.7071,0],[−0.5,0.5]]`; two qubits |00⟩, (|00⟩+|11⟩)/√2, (|01⟩−|10⟩)/√2, `[0.5,−0.5,0.5,0.5]`, `productState(['+','1'])` = `[0,0.7071,0,0.7071]`; three qubits (|000⟩+|111⟩)/√2. Further buttons call `setTarget` with each kind, `showMeasurement`, `setCounts`, `setNote`; the three events are logged on the page.

Checklist:

1. Sphere positions: |0⟩ arrow straight up, |1⟩ straight down, |+⟩ toward the lower left front, |−⟩ opposite and dimmed, |+i⟩ right, |−i⟩ left. Reported vectors in the aria-label match `research.md` §2 (for example |+i⟩ → x 0.00, y 1.00, z 0.00).
2. |+⟩ and |−⟩ show identical bar lengths; |−⟩ has a coral bar, a `−` in the text and a dial pointing left on |1⟩.
3. Bell state: both small spheres show a centre dot, no arrow. `[0, 0.7071, 0, 0.7071]`: q0 arrow at +x, q1 arrow down.
4. Target `state` equal to the shown state times `i` produces matching markers everywhere (global phase ignored).
5. `showMeasurement` then `setState` enters and leaves collapsed mode with the texts above; buttons emit exactly the events of §7.2 and change nothing by themselves.
6. Everything is reachable and operable by keyboard; `.sv-result` is announced by a screen reader.
7. 320 px width with three qubits: no horizontal page scroll, eight bars visible.
8. `destroy()` leaves `host` empty and cancels any running animation frame.

---

## 8. Module: `index.html` + `js/main.js` + `css/style.css` (WP4)

The shell: screens, routing, the level play loop, the sandbox, dialogs, and all wiring between the other modules. Imports everything.

### 8.1 `index.html`

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Phase Loom</title>
  <meta name="description" content="A puzzle game that teaches quantum computing one gate at a time.">
  <link rel="icon" href="assets/logo-mark.svg" type="image/svg+xml">
  <link rel="stylesheet" href="css/tokens.css">
  <link rel="stylesheet" href="css/style.css">
  <link rel="stylesheet" href="css/circuit.css">
  <link rel="stylesheet" href="css/stateview.css">
</head>
<body>
  <a class="app-skip" href="#app-main">Skip to content</a>
  <header id="app-header"></header>
  <main id="app-main" tabindex="-1"></main>
  <div id="app-live" class="sr-only" aria-live="polite"></div>
  <noscript>Phase Loom needs JavaScript.</noscript>
  <script type="module" src="js/main.js"></script>
</body>
</html>
```

All paths are relative (no leading `/`) so the site works from any sub-path.

### 8.2 Routes

| Hash | Screen | Notes |
|---|---|---|
| `#/` or empty | Home | |
| `#/levels` | Level map | |
| `#/level/<id>` | Level | unknown id or locked level → redirect to `#/levels` |
| `#/sandbox` | Sandbox | |
| `#/notes` | Field notes | |
| anything else | redirect to `#/` | |

On every route change: destroy the previous screen's editor and state view, render the new screen into `#app-main`, set `document.title` (`<screen or level title> · Phase Loom`), move focus to the screen's `<h1>` (give it `tabindex="-1"`), scroll to top.

### 8.3 DOM ids owned by the shell

`#app-header`, `#app-main`, `#app-live`; on the level and sandbox screens: `#level-title`, `#level-goal`, `#level-stars`, `#level-gatecount`, `#level-cases` (a `role="tablist"`), `#state-host`, `#circuit-host`, `#level-step` (step control group), `#btn-concept`, `#btn-hint`, `#hint-panel`, `#dlg-concept`, `#dlg-win`. Sandbox extras: `#sandbox-qubits` (select), `#sandbox-preset` (select). All shell classes start with `app-`. The shell must not style `.ce-*` or `.sv-*` elements; it only sizes and places `#circuit-host` and `#state-host` (both are plain block containers at least 288 px wide).

### 8.4 Screens

Content and layout follow `DESIGN.md` §5. Requirements beyond that:

**Header.** Logo mark linking to `#/`, the current star total (`progress.totalStars()` / `progress.maxStars()`), links to Levels, Sandbox, Notes.

**Home.** `assets/logo.svg`, `assets/mascot.svg`, pitch line, buttons Play (→ `#/level/` + `progress.firstUnsolvedId()`), Level map, Sandbox.

**Level map.** Grouped by `CHAPTERS` order. Each level is a link (unlocked) or a disabled card (locked) showing number, title and three stars (`assets/star.svg` / `assets/star-empty.svg`) with a text alternative ("2 of 3 stars", "Locked").

**Field notes.** Myth cards for levels whose `myth` is not null: solved levels show claim and truth; others show "Solve level N to reveal". Gate reference from `GATE_INFO` (skip ORACLE). A "Reset progress" button that asks for confirmation, then calls `progress.reset()` and re-renders.

**Level screen.** State kept by the shell: `level`, `caseIndex` (0), `cursor` (null), `counts` (zeros), `collapsed` (null or a State), `baseState` (the state currently prepared), `hintsShown` (0), `wonThisVisit` (false).

Set-up:

```js
const editor = createCircuitEditor(circuitHost, {
  numQubits: level.numQubits, columns: level.columns, allowedGates: level.allowedGates,
  circuit: initialCircuit(level), wireLabels: level.wireLabels, startLabels: startLabels(level, 0),
});
const view = createStateView(stateHost, { numQubits: level.numQubits, wireLabels: level.wireLabels });
```

`refresh()` runs after `circuit:change`, after a case switch and after a cursor change:

1. `circuit = editor.getCircuit()`, `cs = level.cases[caseIndex]`, `start = resolveState(cs.start, n)`.
2. `run = runCircuit(circuit, start, { custom: cs.custom, upTo: cursor ?? undefined })`; `baseState = run.state`; `collapsed = null`; `view.setState(baseState)`; `view.setTarget(targetView(level, caseIndex))`.
3. If the circuit contains a MEASURE op: `view.setNote('This circuit measures part-way through, so each run can end differently. You are looking at one run.')`, else `view.setNote(null)`.
4. On `circuit:change` and on case switch (not on cursor change): reset `counts` and call `view.setCounts(null)`.
5. `result = evaluate(level, circuit)` (always the full circuit, whatever the cursor). Update `#level-gatecount` ("Beads: 2 · 3★ at 2 or fewer"), the pass tick on every case tab, and the live stars preview.
6. If `result.solved` and this exact solved state has not been celebrated yet: `progress.recordWin(level.id, { stars: result.stars, gates: result.gateCount })`, announce in `#app-live`, and open the win dialog after about 600 ms (so the player sees the state arrive). Re-arm the celebration whenever the circuit changes to an unsolved one.

Case tabs (`#level-cases`): rendered only when `level.cases.length > 1`; labelled `level.caseNoun + ': ' + case.name`; standard tab keyboard pattern (arrows move, the active tab has `aria-selected="true"`). Switching sets `caseIndex`, calls `editor.setStartLabels(startLabels(level, caseIndex))` and `refresh()`.

Measure events from the state view:

- `stateview:measure`, `shots: 1`, not collapsed: one fresh run of the whole circuit: `run = runCircuit(circuit, start, { custom })` (ignore the cursor), `m = measureAll(run.state)`; `collapsed = m.state`; `counts[m.outcome]++`; `view.showMeasurement({ outcome: m.outcome, state: m.state })`; `view.setCounts(counts)`.
- `shots: 1`, already collapsed: `m = measureAll(collapsed)` (necessarily the same outcome); `view.showMeasurement({ outcome: m.outcome, state: m.state, repeat: true })`; the tally is not changed.
- `shots: 100`: `add = sampleCounts(outcomeDistribution(circuit, start, { custom }), 100)`; add to `counts`; `view.setCounts(counts)`. Does not collapse.
- `stateview:reprepare`: `collapsed = null`; `view.setState(baseState)`.
- `stateview:clearcounts`: zero `counts`; `view.setCounts(null)`.

Step control (`#level-step`): buttons "Step back", "Step forward", "Run to end" and a text "Step k of N" where N = `level.columns`. `cursor` moves in `0..N`; "Run to end" sets `cursor = null`. Each change calls `editor.setCursor(cursor)` and `refresh()`. Editing the circuit resets `cursor` to null.

Hints: `#btn-hint` reveals the next hint into `#hint-panel` (Mote image, "Hint 2 of 3", the text); when all are shown the button is disabled. Announce new hints via `#app-live`.

Dialogs (`#dlg-concept`, `#dlg-win`) are native `<dialog>` elements. Every open and close goes through the `showModal` / `hideModal` helpers in `main.js`: they call `showModal()` where it exists and otherwise toggle the `open` attribute with a backdrop element, Escape to close, Tab kept inside, and focus moved in and restored.

Concept dialog: level number and title, `concept.heading`, each `concept.body` string as a `<p>`, `<img src=assetUrl(concept.visual) alt=concept.visualAlt>`, the goal text, a "Start" button. Opens automatically on entering a level when `!progress.conceptSeen(id)`, then `markConceptSeen`. `#btn-concept` reopens it.

Win dialog (`#dlg-win`): `assets/mascot-cheer.svg`, "Solved", the stars earned now (and "best: n" if different), "You used k beads" (singular "1 bead") plus "; three stars at par or fewer" when below 3 stars, `level.winText`, the myth card when `level.myth` exists ("Myth" + claim, "What's true" + truth), buttons: "Next level" (→ `progress.nextLevelId`; replaced by "Back to the map" after the last level), "Keep going" (closes), "Level map". Closing a dialog returns focus to the element that opened it or, for the automatic win dialog, to the first palette button (`editor.focus()`).

Other controls: a back link to `#/levels`.

**Sandbox.** Same layout without goal, cases, hints or dialogs. `#sandbox-qubits` (1 to 3) and `#sandbox-preset` (from `SANDBOX.presets`, plus "Empty"). The preset select always shows the circuit on screen: the matching preset when the circuit equals one (also after a reload), "Empty" when there are no beads, and "Custom" when it matches none (choosing "Custom" changes nothing). Changing either rebuilds the editor and view. Start state `basisState(n, 0)`, start labels all `|0⟩`, no target. After every `circuit:change` call `progress.setSandbox({ numQubits, ops })`; on entry restore from `progress.getSandbox()` (fall back to an empty `SANDBOX.defaultQubits` circuit if the saved one fails `validateCircuit`). Measure, tally and step control behave as on the level screen.

### 8.5 `css/style.css`

Layout and shell components only, using `tokens.css` variables. Requirements: the level screen is two columns from 860 px upward (loom left, state view right; case tabs above the state view). Below 860 px it is one column in the order header, goal, loom, step control, hints, then case tabs and state view, so editing and the probability bars are close together; the goal line stays above the loom. The sandbox follows the same order. No horizontal page scroll down to 320 px; all buttons at least `--tap` high; primary buttons `--teal` background with `--ink` text; dialogs centred, `--surface` background, `--r-lg` radius, max-width 34rem, scroll inside if taller than the viewport; `.app-skip` visible on focus.

### 8.6 Acceptance

1. Served from the repository root and from a sub-directory, every route renders, with no console errors and no failed requests.
2. A new player can: open Home → Play → read the concept card → solve level 1 with keyboard only → see the win dialog with 3 stars → reach level 2. Reloading keeps the stars.
3. Deep link to a locked level redirects to the map. Corrupting or deleting the `phaseloom.v1` key never breaks the page.
4. Multi-case levels (10, 13, 15, 16): tabs switch the start labels, the target and the displayed state; ticks appear per case; the win dialog opens only when all pass.
5. Level 8: placing Measure between the H beads solves it; the note about differing runs appears; Measure ×100 gives roughly 50/50.
6. Measure → collapsed view → "Measure again" repeats the outcome without changing the tally → "Prepare again" restores.
7. Step control dims pending columns in the loom and shows intermediate states; the win check is unaffected by the cursor.
8. Sandbox: qubit count and presets work; the circuit survives a reload.
9. Keyboard-only run-through of every screen; focus is never lost or invisible; dialogs trap focus and restore it.
10. 320 px, 768 px and 1280 px widths are usable.

---

## 9. Level content verification

`js/levels.js` is complete. `js/levels.test.mjs` (run `node js/levels.test.mjs` once WP1 is merged) checks for all 16 levels: schema; the locked beads alone do not solve it; the reference solution solves every case with exactly `par` beads; and, by exhaustive search over every legal arrangement of fewer than `par` allowed beads on the level's grid, that nothing cheaper exists. The lead ran this test against a throw-away implementation of §4 and §5; the result:

| # | Id | Reference solution (`gate(qubits)@col`) | Par | 2★ | Cases |
|---|---|---|---|---|---|
| 1 | flip | X(0)@0 | 1 | 2 | 1 |
| 2 | halfway | H(0)@0 | 1 | 2 | 1 |
| 3 | hidden-sign | Z(0)@0 | 1 | 2 | 1 |
| 4 | quarter-turns | H(0)@0, S(0)@1, Z(0)@2 | 3 | 4 | 1 |
| 5 | eighth-turns | S(0)@0, T(0)@1 | 2 | 3 | 1 |
| 6 | there-and-back | [locked H@0] H(0)@1 | 1 | 2 | 1 |
| 7 | phase-steers | [locked H@0, H@5] Z(0)@1 | 1 | 2 | 1 |
| 8 | the-peek | [locked H@0, H@2] MEASURE(0)@1 | 1 | 1 | 1 |
| 9 | two-threads | H(0)@0, X(1)@0 | 2 | 3 | 1 |
| 10 | if-then | CNOT(1,0)@0 | 1 | 2 | 4 |
| 11 | tied-together | H(0)@0, CNOT(0,1)@1 | 2 | 3 | 1 |
| 12 | opposites | H(0)@0, CNOT(0,1)@1, Y(1)@2 | 3 | 4 | 1 |
| 13 | one-question | H(0)@1, H(1)@1, [locked ORACLE@2] H(0)@3 | 3 | 4 | 4 |
| 14 | mark-the-needle | [locked H,H@0] Z(1)@1, CZ(0,1)@2 | 2 | 3 | 1 |
| 15 | amplify | [locked H,H@0, ORACLE@1, H,H@2, H,H@6] Z(0)@3, Z(1)@3, CZ(0,1)@4 | 3 | 5 | 4 |
| 16 | hand-off | [locked H(1)@0, CNOT(1,2)@1, CNOT(0,1)@2, H(0)@3] CNOT(1,2)@4, CZ(0,2)@5 | 2 | 3 | 3 |

## 10. Assets

All SVG, hand-authored, palette-consistent, 63 kB in total. Reference them only through `assetUrl()` (JavaScript) or relative URLs from `css/` (`../assets/…`).

| Path | ViewBox | Purpose |
|---|---|---|
| `assets/logo.svg` | 350×72 | wordmark |
| `assets/logo-mark.svg` | 64×64 | favicon, header mark |
| `assets/mascot.svg` | 160×160 | Mote, neutral (home, hints) |
| `assets/mascot-cheer.svg` | 160×160 | Mote, cheering (win dialog) |
| `assets/star.svg`, `assets/star-empty.svg` | 24×24 | stars |
| `assets/bg-pattern.svg` | 160×160 | tiled page background (already wired in `tokens.css`) |
| `assets/gates/x.svg`, `y.svg`, `z.svg`, `h.svg`, `s.svg`, `t.svg` | 48×48 | one-qubit bead tiles |
| `assets/gates/cnot.svg`, `cz.svg`, `swap.svg` | 48×48 | two-qubit bead tiles (palette) |
| `assets/gates/measure.svg` | 48×48 | Measure bead; also the glyph at the end of each wire |
| `assets/gates/oracle.svg` | 48×48 | mystery box (gate reference only; on the loom the box is drawn by the editor) |
| `assets/concepts/01-flip.svg` … `16-hand-off.svg` | 280×140 | concept card pictures; paths are in each level's `concept.visual` |

## 11. Integration checklist (for whoever merges)

1. `node js/quantum.test.mjs && node js/game.test.mjs && node js/levels.test.mjs` all exit 0.
2. `grep -rn "http" index.html css js` shows no external URL (the SVG namespace inside `assets/` does not count).
3. Open `dev/circuit-demo.html` and `dev/stateview-demo.html` through a static server; run both checklists.
4. Play levels 1, 8, 10, 13, 15 and 16 with their reference solutions from §9; each must open the win dialog with three stars.
5. Names to grep for mismatches: event names (`circuit:change`, `stateview:measure`, `stateview:reprepare`, `stateview:clearcounts`), factory names (`createCircuitEditor`, `createStateView`), storage key (`phaseloom.v1`).

---

## 12. Work packages

Four packages, no ordering between them: all four start at once and none waits for another. Each coder gets this document, `docs/DESIGN.md`, `docs/research.md`, and the files the lead has already written. Each brief below is self-contained.

### WP1: Simulator and rules (`js/quantum.js`, `js/quantum.test.mjs`, `js/game.js`, `js/game.test.mjs`)

Build the two pure, DOM-free modules that hold all the physics and all the game rules. `js/quantum.js` is a state-vector simulator for 1 to 3 qubits with exactly the exports listed in SPEC §4.1: complex helpers on `[re, im]` pairs, state constructors, the nine gate matrices from `docs/research.md`, `applyMatrix`/`applyOp` (including ORACLE macros), projective measurement driven by an injectable `rng`, `runCircuit` (one run, column order, optional `upTo`), `runBranches`/`outcomeDistribution` (exact branching at MEASURE ops), fidelity and Bloch-vector helpers, and `validateCircuit`. Qubit 0 is the most significant bit and two-qubit ops are `[control, target]`; get this wrong and every level breaks. Write `js/quantum.test.mjs` as a plain node script covering every numbered case in SPEC §4.2. Then build `js/game.js` per SPEC §5: state resolution, start labels, initial and solution circuits, gate counting, stars, the three goal types scored through `runBranches`, target views, and a `createProgress(levels, storage)` object that persists to the key `phaseloom.v1` and never throws on broken storage; test it in `js/game.test.mjs` per §5.2. You are done when `node js/quantum.test.mjs`, `node js/game.test.mjs` and the lead's `node js/levels.test.mjs` all exit 0. Do not edit `js/levels.js`, `js/gateinfo.js` or `js/levels.test.mjs`; if a level test fails, the bug is in your code.

### WP2: Circuit editor (`js/ui/circuit.js`, `css/circuit.css`, `dev/circuit-demo.html`)

Build the loom: a self-contained DOM component, `createCircuitEditor(host, options)`, exactly as specified in SPEC §6. It renders a palette of bead buttons and a wires × columns grid of slot buttons, lets the player place, replace, move and remove beads by select-then-click, by pointer drag (Pointer Events, so it works on touch) and entirely by keyboard (roving tabindex, arrow keys, Enter/Space, Delete, letter shortcuts, Escape, Ctrl+Z), handles two-qubit beads (first wire chosen is `qubits[0]`, the CNOT control; partner selection on three wires; wires between the ends are blocked), draws locked beads and ORACLE boxes that cannot be changed, supports undo, clear, a step playhead via `setCursor`, and start labels. It emits one event, `circuit:change`, with a deep-copied `Circuit`, the non-locked gate count and a reason. It imports only `js/gateinfo.js` (for `GATE_INFO` and `assetUrl`) and must not import the simulator, the levels or the state view; it knows nothing about quantum states. Style it in `css/circuit.css` with every selector under `.ce-root`, using only the variables from `css/tokens.css` (slot size is `--slot`), and make it usable at 320 px width with only the board scrolling sideways. Ship `dev/circuit-demo.html` with the three demo editors described in §6.6 and work through that section's eight-point checklist. The data shapes `Op` and `Circuit` (SPEC §3.5), the DOM classes and data attributes (§6.3) and the event detail (§6.2) are the integration contract: do not rename or reshape them.

### WP3: State view (`js/ui/stateview.js`, `css/stateview.css`, `dev/stateview-demo.html`)

Build the live state display: a self-contained DOM component, `createStateView(host, options)`, exactly as specified in SPEC §7. Given a state vector (an array of `[re, im]` pairs, qubit 0 = most significant bit) it draws one SVG state sphere per qubit using the fixed orthographic projection in §7.4 (|0⟩ up, |1⟩ down, +x toward the viewer) with each qubit's reduced Bloch vector (formula in §4.1; the arrow shrinks to a dot when the qubit is entangled), one probability bar per basis state with a percentage, a phase dial and the amplitude as text, and a one-line text readout of the whole state. It shows amber target markers for the three `TargetView` kinds (ignoring global phase), animates arrows and bars between states (instant under reduced motion), and has a collapsed mode for measurement results plus a tally of counts. Its three buttons only emit events (`stateview:measure` with `shots` 1 or 100, `stateview:reprepare`, `stateview:clearcounts`); the shell does the physics and calls `setState`, `setTarget`, `showMeasurement`, `setCounts`, `setNote`. The module has no imports from the simulator, levels or editor (it may import `assetUrl` from `js/gateinfo.js`). Style it in `css/stateview.css` with every selector under `.sv-root`, using only `css/tokens.css` variables: teal means current state, amber means target, coral means negative amplitude, and none of these may be signalled by colour alone. Three qubits (eight bars, three small spheres) must fit a 320 px wide screen. Ship `dev/stateview-demo.html` with the hard-coded states listed in §7.5 and work through that section's eight-point checklist.

### WP4: App shell (`index.html`, `js/main.js`, `css/style.css`)

Build the application around the other modules: `index.html` exactly as in SPEC §8.1, a hash router with the five routes of §8.2, and the screens described in `docs/DESIGN.md` §5 and SPEC §8.4: Home, Level map (chapters, stars, locked levels), the Level screen, Sandbox and Field notes. The level screen is the core: it creates the circuit editor and the state view through their factories, listens for `circuit:change` and the three `stateview:*` events, and on each change runs the simulator (`runCircuit`, `measureAll`, `outcomeDistribution`, `sampleCounts` from `js/quantum.js`) and the rules (`evaluate`, `targetView`, `startLabels`, `initialCircuit`, `createProgress` from `js/game.js`) exactly as laid out step by step in §8.4, including case tabs for multi-case levels, the step control, hints spoken by Mote, the concept dialog that opens on first entry, and the win dialog with stars, closing text and the myth card. All level text comes from `js/levels.js` and is inserted with `textContent`; all asset URLs go through `assetUrl()`. The other three packages are being written at the same time, so code against the signatures in SPEC §4.1, §5.1, §6.1–6.2 and §7.1–7.2 and nothing else: do not reach into `.ce-*` or `.sv-*` DOM, and do not re-implement physics or scoring in the shell. `css/style.css` owns layout only (prefix `app-`, variables from `css/tokens.css`): two columns from 860 px, one column below, usable at 320 px, native `<dialog>` elements, visible focus, a skip link. You cannot run the full game until the other packages land; until then, verify routing, the map, Field notes and dialogs on their own, and leave the §8.6 checklist for integration.

### After the four packages: integration pass (one agent, short)

Not parallel: it starts when WP1 to WP4 are merged. Run the checklist in §11, play the six levels named there with their reference solutions, fix mismatches at module boundaries (the contract in this document wins over any implementation), and run the §8.6 acceptance list at 320, 768 and 1280 px.
