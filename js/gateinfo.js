// js/gateinfo.js
// Shared, data-only description of every gate id used in Phase Loom.
// Authored by the design lead; coders must not change ids or shapes (see docs/SPEC.md §3.4).
// No DOM access: safe to import from node tests.

/** Every gate id that can appear in an Op. Order = default palette order. */
export const GATE_IDS = ['X', 'Y', 'Z', 'H', 'S', 'T', 'CNOT', 'CZ', 'SWAP', 'MEASURE', 'ORACLE'];

/**
 * family -> CSS custom property (defined in css/tokens.css) used for the tile colour.
 *   flip   X, Y          --c-flip   (coral)
 *   phase  Z, S, T       --c-phase  (violet)
 *   mix    H             --c-mix    (sky)
 *   link   CNOT, CZ, SWAP --c-link  (pink)
 *   read   MEASURE       --c-read   (amber)
 *   box    ORACLE        --c-box    (slate)
 */
export const GATE_INFO = {
  X: {
    id: 'X', label: 'X', name: 'X gate (NOT)', arity: 1, family: 'flip', key: 'x',
    icon: 'assets/gates/x.svg',
    blurb: 'Flips |0⟩ and |1⟩. On the sphere: half a turn about the x axis (north and south swap).',
  },
  Y: {
    id: 'Y', label: 'Y', name: 'Y gate', arity: 1, family: 'flip', key: 'y',
    icon: 'assets/gates/y.svg',
    blurb: 'Flips |0⟩ and |1⟩ and flips the sign between them: X and Z in one step. Half a turn about the y axis.',
  },
  Z: {
    id: 'Z', label: 'Z', name: 'Z gate (phase flip)', arity: 1, family: 'phase', key: 'z',
    icon: 'assets/gates/z.svg',
    blurb: 'Leaves |0⟩ alone and puts a minus sign on |1⟩. Half a turn about the z axis (|+⟩ and |−⟩ swap).',
  },
  H: {
    id: 'H', label: 'H', name: 'H gate (Hadamard)', arity: 1, family: 'mix', key: 'h',
    icon: 'assets/gates/h.svg',
    blurb: 'Turns |0⟩ into |+⟩ and |1⟩ into |−⟩, and back again. Swaps the 0/1 axis with the +/− axis.',
  },
  S: {
    id: 'S', label: 'S', name: 'S gate (quarter turn)', arity: 1, family: 'phase', key: 's',
    icon: 'assets/gates/s.svg',
    blurb: 'Multiplies the |1⟩ amplitude by i: a quarter turn about the z axis. Two S gates make a Z.',
  },
  T: {
    id: 'T', label: 'T', name: 'T gate (eighth turn)', arity: 1, family: 'phase', key: 't',
    icon: 'assets/gates/t.svg',
    blurb: 'An eighth of a turn about the z axis. Two T gates make an S.',
  },
  CNOT: {
    id: 'CNOT', label: 'CNOT', name: 'CNOT gate (controlled NOT)', arity: 2, family: 'link', key: 'c',
    icon: 'assets/gates/cnot.svg',
    blurb: 'Flips the target (⊕) when the control (dot) is 1. qubits = [control, target].',
  },
  CZ: {
    id: 'CZ', label: 'CZ', name: 'CZ gate (controlled Z)', arity: 2, family: 'link', key: 'v',
    icon: 'assets/gates/cz.svg',
    blurb: 'Puts a minus sign on the states where both qubits are 1. Symmetric: either qubit can be called the control.',
  },
  SWAP: {
    id: 'SWAP', label: 'SWAP', name: 'SWAP gate', arity: 2, family: 'link', key: 'w',
    icon: 'assets/gates/swap.svg',
    blurb: 'Exchanges the states of two qubits.',
  },
  MEASURE: {
    id: 'MEASURE', label: 'M', name: 'Measure', arity: 1, family: 'read', key: 'm',
    icon: 'assets/gates/measure.svg',
    blurb: 'Reads the qubit as 0 or 1. The state collapses to the answer that was read.',
  },
  ORACLE: {
    // Never offered in a palette. Appears only as a locked Op whose `qubits`
    // lists every wire it covers; its action is supplied per case (Case.custom.ORACLE).
    id: 'ORACLE', label: '?', name: 'Mystery box', arity: 0, family: 'box', key: null,
    icon: 'assets/gates/oracle.svg',
    blurb: 'A fixed box whose inner workings change from case to case.',
  },
};

/** Site-root-relative asset path -> absolute URL (works from any page depth and in node). */
export function assetUrl(path) {
  return new URL('../' + path, import.meta.url).href;
}
