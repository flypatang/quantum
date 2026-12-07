# Quantum Computing Reference for the Educational Game

Scope: the minimum correct math for a beginner-facing game on qubits, gates, measurement, entanglement, and four small algorithms. All matrices and worked examples below were checked numerically with NumPy (scripts run outside the repo). Sources are listed at the end.

---

## 0. Conventions (read first)

- **Ket notation.** |v⟩ is a column vector. ⟨v| is its conjugate transpose.
- **Qubit ordering.** For an n-qubit register, **qubit 0 is the leftmost symbol and the most significant factor** of the tensor product. So |q0 q1⟩ = |q0⟩ ⊗ |q1⟩, and in a basis label `|ab⟩`, `a` belongs to qubit 0. Multi-qubit basis order is |00⟩, |01⟩, |10⟩, |11⟩ (binary counting).
- **Controlled gates.** The first-named qubit is the control. CNOT_{c→t}|c,t⟩ = |c, t⊕c⟩.
- **Circuit order vs matrix order.** A circuit applies gates left to right in time. The matrix is written right to left: a circuit "A then B" is the matrix B·A.
- **Global phase.** A factor e^{iφ} multiplying the whole state is unobservable. Relative phase between amplitudes is observable.
- **Units.** Amplitudes are complex numbers. Use 1/√2 ≈ 0.7071.

---

## 1. Qubit, amplitudes, Born rule, normalization

A single qubit state is

  |ψ⟩ = α|0⟩ + β|1⟩,  α, β ∈ ℂ

- α and β are **amplitudes**. They are not probabilities.
- **Normalization:** |α|² + |β|² = 1.
- **Born rule:** measuring in the computational (Z) basis gives
  - outcome 0 with probability |α|²
  - outcome 1 with probability |β|²
- Amplitudes can be negative or complex. Only |amplitude|² matters for a Z-basis measurement, so |−1/√2|² = 1/2 is the same as |1/√2|².
- Example: |−⟩ = (|0⟩ − |1⟩)/√2 has probabilities 1/2 and 1/2 in the Z basis, but it is a different state from |+⟩ (see the interference example in §5).

Multi-qubit states have 2ⁿ amplitudes; the normalization is the sum of all |amplitude|² = 1.

Beginner note: "a qubit is both 0 and 1 at once" is a simplification. See §9.

---

## 2. Bloch sphere

Any single-qubit pure state can be written (up to global phase) as

  |ψ⟩ = cos(θ/2)|0⟩ + e^{iφ} sin(θ/2)|1⟩,  θ ∈ [0, π], φ ∈ [0, 2π)

and drawn as the point **r = (x, y, z) = (sin θ cos φ, sin θ sin φ, cos θ)** on the unit sphere.

| State | Bloch vector (x, y, z) | θ, φ |
|---|---|---|
| \|0⟩ | (0, 0, +1) north pole | θ=0 |
| \|1⟩ | (0, 0, −1) south pole | θ=π |
| \|+⟩ = (\|0⟩+\|1⟩)/√2 | (+1, 0, 0) | θ=π/2, φ=0 |
| \|−⟩ = (\|0⟩−\|1⟩)/√2 | (−1, 0, 0) | θ=π/2, φ=π |
| \|+i⟩ = (\|0⟩+i\|1⟩)/√2 | (0, +1, 0) | θ=π/2, φ=π/2 |
| \|−i⟩ = (\|0⟩−i\|1⟩)/√2 | (0, −1, 0) | θ=π/2, φ=3π/2 |

Equivalent formula from amplitudes: x = 2 Re(α*β), y = 2 Im(α*β), z = |α|² − |β|².

**Global vs relative phase.**
- |ψ⟩ and e^{iγ}|ψ⟩ are the same physical state and the same point on the sphere (global phase is invisible).
- α|0⟩ + β|1⟩ and α|0⟩ − β|1⟩ differ in **relative** phase. They are different points on the sphere (e.g., |+⟩ vs |−⟩), and they behave differently under H and interference, even though both have z = 0 and equal Z-basis probabilities.

---

## 3. Single-qubit gates

Basis order (|0⟩, |1⟩) as columns.

| Gate | Matrix | Action on basis states |
|---|---|---|
| I | [[1, 0], [0, 1]] | identity |
| X (NOT) | [[0, 1], [1, 0]] | X\|0⟩ = \|1⟩, X\|1⟩ = \|0⟩ |
| Y | [[0, −i], [i, 0]] | Y\|0⟩ = i\|1⟩, Y\|1⟩ = −i\|0⟩ |
| Z (phase flip) | [[1, 0], [0, −1]] | Z\|0⟩ = \|0⟩, Z\|1⟩ = −\|1⟩ |
| H (Hadamard) | (1/√2)[[1, 1], [1, −1]] | H\|0⟩ = \|+⟩, H\|1⟩ = \|−⟩ |
| S (phase, √Z) | [[1, 0], [0, i]] | S\|0⟩ = \|0⟩, S\|1⟩ = i\|1⟩ |
| T (π/8, √S) | [[1, 0], [0, e^{iπ/4}]] | T\|1⟩ = e^{iπ/4}\|1⟩ |

Verified identities (all checked numerically):
- X² = Y² = Z² = H² = I (each gate is its own inverse).
- XY = iZ; S² = Z; T² = S; HZH = X.
- H|+⟩ = |0⟩ and H|−⟩ = |1⟩ (H undoes the preparation of ±).
- S|+⟩ = |+i⟩; Z|+⟩ = |−⟩; X|+⟩ = |+⟩; Y|+⟩ = −i|−⟩.

**Bloch-sphere action.** A gate U rotates r; the rotation is what the matrix does to the state. Verified for the six basis states, listing the resulting Bloch vectors:

| Gate | Rotation | Rule (x, y, z) → | Example |
|---|---|---|---|
| X | π about x-axis | (x, −y, −z) | \|0⟩ → \|1⟩ (north → south) |
| Y | π about y-axis | (−x, y, −z) | \|+⟩ → \|−⟩ |
| Z | π about z-axis | (−x, −y, z) | \|+⟩ → \|−⟩, \|+i⟩ → \|−i⟩ |
| H | π about (x+z)/√2 axis | (z, −y, x) | \|0⟩ → \|+⟩ (north → +x), \|+⟩ → \|0⟩ |
| S | π/2 about z-axis | (−y, x, z) | \|+⟩ → \|+i⟩ |
| T | π/4 about z-axis | rotate (x,y) by 45° | \|+⟩ → (0.707, 0.707, 0) |

Observed Bloch vectors (from the check script): H|0⟩ = (1,0,0), H|1⟩ = (−1,0,0), H|+i⟩ = (0,−1,0), T|+⟩ = (0.707, 0.707, 0). Pauli gates act as π rotations (up to global phase, e.g. Rx(π) = −iX).

Game-facing shortcut: **X flips north/south, Z flips east/west, and H swaps "north-pole" (0/1 axis) with "east" (+/− axis).** Keep this shape in the UI.

---

## 4. Two-qubit and multi-qubit gates

Basis order |00⟩, |01⟩, |10⟩, |11⟩ (qubit 0 first).

**CNOT** (control = qubit 0, target = qubit 1):

  CNOT = [[1,0,0,0],
          [0,1,0,0],
          [0,0,0,1],
          [0,0,1,0]]

  |00⟩→|00⟩, |01⟩→|01⟩, |10⟩→|11⟩, |11⟩→|10⟩.

**CZ** (controlled-Z; symmetric in the two qubits):

  CZ = diag(1, 1, 1, −1)

  Only |11⟩ picks up a minus sign. Verified: CZ = (I⊗H)·CNOT·(I⊗H).

**SWAP:**

  SWAP = [[1,0,0,0],
          [0,0,1,0],
          [0,1,0,0],
          [0,0,0,1]]

  Verified: SWAP = CNOT₁₂ · CNOT₂₁ · CNOT₁₂ (three CNOTs).

**Tensor product.** U⊗V acts as U on qubit 0 and V on qubit 1. Example: (H⊗I)|00⟩ = |+⟩|0⟩ = (|00⟩+|10⟩)/√2 (qubit 0 leftmost).

**Product vs entangled test (two qubits).** A state with amplitudes (c₀₀, c₀₁, c₁₀, c₁₁) is a product state iff c₀₀·c₁₁ = c₀₁·c₁₀. If not, it is entangled.

---

## 5. Interference: H then H = identity

  H·H = (1/2)[[1,1],[1,−1]]·[[1,1],[1,−1]] = (1/2)[[2,0],[0,2]] = I

Step by step:
- Start |0⟩. After H: (|0⟩+|1⟩)/√2 = |+⟩. Z-basis probabilities: 1/2, 1/2.
- Apply H again: H|+⟩ = (1/√2)(H|0⟩ + H|1⟩) = (1/√2)((|0⟩+|1⟩)/√2 + (|0⟩−|1⟩)/√2) = |0⟩. Measurement now gives 0 with probability 1.

The two paths into |1⟩ interfere destructively; the two paths into |0⟩ interfere constructively. Same recipe as Mach–Zehnder. This is the single most important demo for the game: a "random" intermediate state returns to a definite answer.

Contrast: |+⟩ and |−⟩ both give 50/50 in the Z basis, but H|−⟩ = |1⟩ (deterministic). Relative phase is what the second H reads.

---

## 6. Measurement and collapse

- Measuring a register in the computational basis yields basis label |k⟩ with probability |amplitude_k|².
- After the outcome k is observed, the state becomes |k⟩ (projection then renormalization). Repeated measurement gives the same result.
- For one qubit: measuring α|0⟩ + β|1⟩ gives 0 with prob |α|², and the post-measurement state is |0⟩.
- For a partial measurement of a multi-qubit state, the un-measured qubits are updated to the conditional state (this is what makes entanglement correlations appear).
- Measuring in another basis: measure in the X basis by applying H and then measuring in Z. This is the standard trick for any basis.
- A single run gives one bit; a quantum algorithm works by arranging amplitudes so the wanted outcome has large probability.

---

## 7. Entanglement, Bell states, and how to make them

The four Bell states (maximally entangled two-qubit states):

  |Φ⁺⟩ = (|00⟩ + |11⟩)/√2
  |Φ⁻⟩ = (|00⟩ − |11⟩)/√2
  |Ψ⁺⟩ = (|01⟩ + |10⟩)/√2
  |Ψ⁻⟩ = (|01⟩ − |10⟩)/√2

None of these is a product state (c₀₀c₁₁ = 1/2 ≠ 0 = c₀₁c₁₀ for Φ⁺, and similarly for others), so each is entangled.

**Circuits (verified; qubit 0 is the top wire, the control of CNOT):**

| Target | Input | Circuit | Result |
|---|---|---|---|
| \|Φ⁺⟩ | \|00⟩ | H on q0, then CNOT(q0→q1) | (\|00⟩+\|11⟩)/√2 |
| \|Φ⁻⟩ | \|00⟩ | X on q0, H on q0, CNOT(q0→q1) | (\|00⟩−\|11⟩)/√2 |
| \|Ψ⁺⟩ | \|00⟩ | X on q1, H on q0, CNOT(q0→q1) | (\|01⟩+\|10⟩)/√2 |
| \|Ψ⁻⟩ | \|00⟩ | X on q0, X on q1, H on q0, CNOT(q0→q1) | (\|01⟩−\|10⟩)/√2 |

Note on the Φ⁻ row: X on q0 gives |10⟩; then H on q0 and CNOT gives (|00⟩−|11⟩)/√2. Verified: CNOT·(H⊗I)·(X⊗I)|00⟩ = |Φ⁻⟩, and CNOT·(H⊗I)·(I⊗X)|00⟩ = |Ψ⁺⟩, and CNOT·(H⊗I)·(X⊗X)|00⟩ = |Ψ⁻⟩.

Worked check for Φ⁺: (H⊗I)|00⟩ = (|00⟩+|10⟩)/√2; CNOT maps |10⟩→|11⟩, so result = (|00⟩+|11⟩)/√2.

**Correlation.** Measuring both qubits of Φ⁺ in Z always gives 00 or 11, each with probability 1/2, and the two bits always agree.

---

## 8. Algorithms (exact circuits)

### 8.1 Deutsch's algorithm (1-qubit oracle, 2 qubits total)

Problem: given a black-box f: {0,1} → {0,1}, decide whether f is **constant** (f(0)=f(1)) or **balanced** (f(0)≠f(1)) with one query.

Oracle: U_f|x⟩|y⟩ = |x⟩|y ⊕ f(x)⟩ (⊕ is XOR).

Circuit:
1. Start |0⟩|1⟩ (qubit 0 = input, qubit 1 = ancilla).
2. H on both qubits: (|0⟩+|1⟩)(|0⟩−|1⟩)/2.
3. Apply U_f.
4. H on qubit 0.
5. Measure qubit 0. **0 → constant; 1 → balanced.**

Derivation: after step 3 the ancilla is a phase kick: the state is (|0⟩ + (−1)^{f(0)⊕f(1)}|1⟩)/√2 ⊗ (|0⟩−|1⟩)/√2 up to a global sign. Then H sends the (+) relative phase to |0⟩ and the (−) to |1⟩.

Verified for all four functions (after the final H, P(qubit 0 = 0)):
- f = (0,0) (always 0): P = 1 → constant
- f = (1,1) (always 1): P = 1 → constant
- f = (0,1) (identity): P = 0 → balanced
- f = (1,0) (NOT): P = 0 → balanced

One oracle query, deterministic answer.

### 8.2 Grover's search on 2 qubits (one iteration, certain)

Search space: 4 items |00⟩,|01⟩,|10⟩,|11⟩. One marked item ω.

Steps:
1. Initial state: H⊗H|00⟩ = (|00⟩+|01⟩+|10⟩+|11⟩)/2 = uniform superposition |s⟩.
2. **Oracle** U_ω: flips the sign of the marked item (diagonal, −1 on |ω⟩, +1 elsewhere).
3. **Diffusion** U_s = 2|s⟩⟨s| − I (reflection about the mean).

With N = 4 and one marked item, one Grover iteration gives success probability sin²(3θ) with sin θ = 1/√4 = 1/2, so θ = π/6 and sin²(π/2) = 1.

Exact circuits (verified numerically for each marked item):
- **Oracle for ω = |11⟩:** CZ.
- **Oracle for ω = |01⟩, |10⟩, |00⟩:** X on the qubits whose bit is 0 in ω, then CZ, then the same X's again. Example: ω = |00⟩ uses X⊗X · CZ · X⊗X.
- **Diffusion:** H⊗H · X⊗X · CZ · X⊗X · H⊗H. This equals −U_s (global phase −1, unobservable).

Full circuit (ω = |11⟩): H⊗H → CZ → H⊗H → X⊗X → CZ → X⊗X → H⊗H → measure.

Verified outcome probabilities after one iteration: for each marked item m ∈ {0,1,2,3}, the measured state is |m⟩ with probability 1 (printed as [1,0,0,0], [0,1,0,0], [0,0,1,0], [0,0,0,1] respectively).

Note: for N = 4 the amplitude after one iteration is exact. For larger N, √N iterations are needed (about π/4·√N).

### 8.3 Quantum teleportation (outline, 3 qubits)

Goal: move an unknown state |ψ⟩ = α|0⟩ + β|1⟩ from Alice to Bob using one shared Bell pair and two classical bits. No copy is made (no-cloning).

Wires: q0 = Alice's unknown qubit (message), q1 = Alice's half of the Bell pair, q2 = Bob's half.

1. **Entangle:** H on q1, CNOT(q1→q2). Now (q1,q2) is |Φ⁺⟩.
2. **Alice's Bell-basis measurement:** CNOT(q0→q1), then H on q0. Measure q0 → bit m_C, measure q1 → bit m_A.
3. **Send** the two classical bits to Bob (the only communication that is not instantaneous).
4. **Bob's correction:** apply X^{m_A} then Z^{m_C} to q2 (i.e., if m_A = 1 apply X; if m_C = 1 apply Z).

Verified: for all four outcomes (m_C, m_A) ∈ {0,1}², the outcome probability is 1/4 and, after the correction, Bob's qubit has fidelity 1.000000 with |ψ⟩.

Correction table (bits written m_C m_A, i.e. the q0 result first; this labeling is ours, and Wikipedia's table uses the opposite bit order):

| m_C m_A | Correction on Bob's qubit (q2) |
|---|---|
| 00 | none (I) |
| 01 | X |
| 10 | Z |
| 11 | Z then X (X^{m_A} then Z^{m_C}) |

Each outcome has probability 1/4. Before correction Bob holds a Pauli-transformed copy of |ψ⟩ (e.g. α|0⟩−β|1⟩ for m_C=1, m_A=0); the correction removes that Pauli error.

What the classical bits mean: they are "which of four Pauli corrections" Bob needs. Each outcome is equally likely, so Bob's state is always the same after correction, not on average.

Game note: teleportation does **not** transmit faster than light. Bob cannot learn anything until the bits arrive.

---

## 9. Common beginner misconceptions

| Misconception | Correct picture |
|---|---|
| "A qubit is both 0 and 1 at once." | A qubit has amplitudes on both basis states. A measurement always returns 0 or 1, and the state changes. "Both" is a shorthand for having nonzero amplitudes on both, not for holding two definite values. |
| "Quantum computers try all answers in parallel, so they are instantly fast." | Evaluating f on many inputs at once does not by itself give speedup: a single measurement returns one value. Speedup comes from **interference** that amplifies the wanted answer and cancels the rest (Wikipedia, "Quantum computing"). |
| "Amplitudes are probabilities." | Amplitudes can be negative or complex. Probabilities are |amplitude|². Signs matter for interference (H·H = I). |
| "Measurement just reveals a value that was already there." | Before measurement a qubit in |+⟩ has no definite Z value; measurement produces one at random. (Bell-inequality experiments show entangled correlations cannot be explained by pre-set local values; this is beyond the game's scope.) |
| "Entanglement lets you send messages faster than light." | Entangled outcomes are random individually; correlations are only visible after comparing classical data. Teleportation still needs 2 classical bits. |
| "Global phase matters." | e^{iγ}|ψ⟩ is the same state. Relative phase matters. |
| "A 0/1 Hadamard gives a random bit, so H is a coin flip." | H|0⟩ = |+⟩ is a superposition; H again returns |0⟩ deterministically. Randomness only appears at measurement. |
| "Quantum speedup applies to any problem." | Known advantages are for specific structure (e.g., Deutsch–Jozsa, Grover's √N quadratic speedup). Grover does not give exponential speedup for search. |
| "A quantum computer copies the answer." | No-cloning: an arbitrary unknown state cannot be copied (teleportation moves it). |

---

## 10. Quick reference for the game

- Basis labels: |0⟩ = north pole, |1⟩ = south pole, |+⟩ = +x, |−⟩ = −x, |+i⟩ = +y, |−i⟩ = −y.
- Gate → Bloch: X maps (x,y,z) → (x,−y,−z); Z maps → (−x,−y,z); H maps → (z,−y,x).
- Two-qubit ordering: leftmost symbol = qubit 0 = CNOT control.
- Bell pair: H then CNOT.
- Deutsch: H⊗H, U_f, H⊗I, measure qubit 0 (0 = constant, 1 = balanced).
- Grover N=4: H⊗H, oracle (CZ for |11⟩), diffusion (H⊗H X⊗X CZ X⊗X H⊗H), measure. Exactly one iteration.
- Teleportation: Bell pair; Alice CNOT then H; measure both; Bob X^{m_A} then Z^{m_C}.

---

## 11. Sources

- https://en.wikipedia.org/wiki/Bloch_sphere (Bloch coordinates, θ/φ parametrization, relative vs global phase, rotation operators)
- https://en.wikipedia.org/wiki/Quantum_logic_gate (X, Y, Z, H, S, T, CNOT, CZ, SWAP matrices; basis ordering |00⟩,|01⟩,|10⟩,|11⟩; control-first convention)
- https://en.wikipedia.org/wiki/Qubit (state form, normalization, Born rule, "both states simultaneously" caveat)
- https://en.wikipedia.org/wiki/Bell_state (four Bell states, H + CNOT preparation, measurement basis)
- https://en.wikipedia.org/wiki/Quantum_teleportation (protocol; CNOT then H on Alice's side; corrections)
- https://en.wikipedia.org/wiki/Deutsch%E2%80%93Jozsa_algorithm (oracle definition U_f|x⟩|y⟩=|x⟩|y⊕f(x)⟩; Deutsch circuit and interpretation)
- https://en.wikipedia.org/wiki/Grover%27s_algorithm (oracle, diffusion U_s = 2|s⟩⟨s|−I, success probability sin²((2k+1)θ))
- https://en.wikipedia.org/wiki/Quantum_superposition (measurement yields one definite outcome)
- https://en.wikipedia.org/wiki/Quantum_computing ("quantum parallelism" section: one measurement returns one value; interference provides the speedup)

Not reached: the Qiskit textbook URL (learn.qiskit.org) redirected to a GitHub directory listing, which was not useful. Circuit-level and numerical claims were verified by our own NumPy checks, not by those pages.

## 12. Verification performed

NumPy 2.5.5 checks (scratch scripts outside the repo) confirmed:
- All gates unitary; H²=I; XY=iZ; S²=Z; T²=S; HZH=X; CZ=(I⊗H)CNOT(I⊗H); SWAP=CNOT₁₂CNOT₂₁CNOT₁₂.
- Bloch images of the six basis states for X, Y, Z, H, S, T.
- Bell circuits for all four states.
- Deutsch outcomes for all four f.
- Grover N=4 one-iteration result = certain for all four marked items; diffusion circuit = −U_s.
- Teleportation fidelity 1.000000 for all four outcomes with corrections X^{m_A} then Z^{m_C}.
