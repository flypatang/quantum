# Phase Loom

A browser puzzle game that teaches quantum computing. Qubits are threads, gates are beads:
place beads on the loom to weave a start state into a target state, and watch the state
spheres and probability bars change as you go.

16 levels run from a single bit flip through superposition, phase, interference, entanglement
and Bell states to Deutsch's algorithm, two-qubit Grover search and a teleportation bonus,
plus a free sandbox. Plays on desktop, phone and tablet (tap, drag or keyboard).

## Run

No build step and no dependencies. Serve the folder with any static server:

    python3 -m http.server 8000

then open http://localhost:8000.

## Tests

    node js/quantum.test.mjs
    node js/game.test.mjs
    node js/levels.test.mjs

## Docs

- `docs/research.md`: physics reference and conventions
- `docs/DESIGN.md`: game design
- `docs/SPEC.md`: module contracts
- `dev/`: standalone demos of the circuit editor and state view
