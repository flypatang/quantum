// js/levels.js
// All level content for Phase Loom. Data only: no DOM, no imports. Safe to import from node.
// Schema: docs/SPEC.md §3.6. Conventions: docs/research.md §0
//   - qubit 0 is the top thread and the LEFT digit of a ket label (most significant bit)
//   - two-qubit ops list [control, target]
//   - ops run in ascending `col`
//
// Every level carries a machine-checked reference solution in `solution`
// (js/levels.test.mjs runs it through js/game.js). The same solution is written
// in the comment above each level in the form  gate(qubits)@col.
// "Minimum" = fewest player gates that solve every case, found by exhaustive
// search over the level's grid and allowed gates (see docs/SPEC.md §9).

const R = Math.SQRT1_2; // 1/√2

export const CHAPTERS = [
  { id: 'one', title: 'One thread' },
  { id: 'phase', title: 'Hidden turns' },
  { id: 'interference', title: 'Interference' },
  { id: 'two', title: 'Two threads' },
  { id: 'algorithms', title: 'Small algorithms' },
  { id: 'bonus', title: 'Bonus' },
];

export const LEVELS = [
  // ───────────────────────────── 1 ─────────────────────────────
  // Reference solution: X(0)@0            Minimum: 1 gate.
  {
    id: 'flip',
    chapter: 'one',
    title: 'The Flip',
    numQubits: 1,
    columns: 3,
    allowedGates: ['X'],
    fixed: [],
    cases: [
      { name: 'Start |0⟩', start: { product: ['0'] }, goal: { type: 'state', target: { product: ['1'] } } },
    ],
    par: 1,
    twoStar: 2,
    goalText: 'Turn |0⟩ into |1⟩.',
    concept: {
      heading: 'A qubit and its first gate',
      body: [
        'A qubit is the quantum cousin of a bit. Its two basic states are written |0⟩ and |1⟩. On the sphere, |0⟩ is the north pole and |1⟩ is the south pole, and the arrow shows where your qubit is right now.',
        'A gate is an operation that moves the arrow. The X gate is the quantum NOT: it swings the arrow half a turn, north to south or south to north.',
        'Place gates on the thread; they run left to right. Then press Measure to read the qubit.',
      ],
      visual: 'assets/concepts/01-flip.svg',
      visualAlt: 'A sphere with an arrow at the north pole labelled 0 swinging to the south pole labelled 1 under an X gate.',
    },
    hints: [
      'Select the X bead, then choose a slot on the thread. Dragging works too.',
      'One X is enough. A second X would swing the arrow straight back.',
    ],
    winText: 'X swung the arrow from north to south. Measure as often as you like: this qubit reads 1 every time.',
    myth: {
      claim: 'A qubit is just a smaller, faster bit.',
      truth: 'At the poles it does behave like a bit: definitely 0 or definitely 1. What makes it a qubit is everywhere else on the sphere, and the fact that gates can steer the arrow there. The next levels leave the poles.',
    },
    solution: [{ gate: 'X', qubits: [0], col: 0 }],
  },

  // ───────────────────────────── 2 ─────────────────────────────
  // Reference solution: H(0)@0            Minimum: 1 gate.
  {
    id: 'halfway',
    chapter: 'one',
    title: 'Halfway',
    numQubits: 1,
    columns: 3,
    allowedGates: ['X', 'H'],
    fixed: [],
    cases: [
      { name: 'Start |0⟩', start: { product: ['0'] }, goal: { type: 'state', target: { product: ['+'] } } },
    ],
    par: 1,
    twoStar: 2,
    goalText: 'Turn |0⟩ into |+⟩, the equal superposition of |0⟩ and |1⟩.',
    concept: {
      heading: 'Superposition',
      body: [
        'A qubit state is a pair of numbers called amplitudes, one for |0⟩ and one for |1⟩. The H gate takes |0⟩ to the state |+⟩, where both amplitudes are 1/√2. The arrow points at the equator.',
        'When you measure, you get 0 or 1, never anything in between. The chance of each answer is its amplitude squared: here ½ and ½.',
        'Measuring also changes the state. The arrow snaps to the pole you read, and measuring again repeats the same answer. Try it after you solve the level.',
      ],
      visual: 'assets/concepts/02-halfway.svg',
      visualAlt: 'An H gate moves the arrow from the north pole to the equator; two bars of equal height show a one-half chance each for 0 and 1.',
    },
    hints: [
      'X can only reach the poles. You need the gate that goes to the equator.',
      'Place one H. Then press Measure ×100 and look at the tally.',
    ],
    winText: 'The qubit is now in |+⟩. Each measurement gives 0 or 1 with equal chance, and then the superposition is gone until you prepare it again.',
    myth: {
      claim: 'A qubit in superposition is both 0 and 1 at once.',
      truth: 'It has an amplitude on |0⟩ and an amplitude on |1⟩. That is not the same as holding two values: a measurement always returns a single 0 or 1, and the state changes when you look. "Both at once" is shorthand for "nonzero amplitude on both".',
    },
    solution: [{ gate: 'H', qubits: [0], col: 0 }],
  },

  // ───────────────────────────── 3 ─────────────────────────────
  // Reference solution: Z(0)@0            Minimum: 1 gate.
  {
    id: 'hidden-sign',
    chapter: 'phase',
    title: 'The Hidden Sign',
    numQubits: 1,
    columns: 3,
    allowedGates: ['X', 'Z', 'H'],
    fixed: [],
    cases: [
      { name: 'Start |+⟩', start: { product: ['+'] }, goal: { type: 'state', target: { product: ['-'] } } },
    ],
    par: 1,
    twoStar: 2,
    goalText: 'Turn |+⟩ into |−⟩ = (|0⟩ − |1⟩)/√2.',
    concept: {
      heading: 'Amplitudes have signs',
      body: [
        'Amplitudes are not probabilities. They can be negative. |+⟩ has amplitudes (1/√2, 1/√2); |−⟩ has (1/√2, −1/√2).',
        'Squaring removes the sign, so both states give 50/50 when measured. They are still different states: they sit on opposite sides of the equator, and later gates treat them differently.',
        'The Z gate leaves |0⟩ alone and puts a minus sign on |1⟩. The sign between the two amplitudes is called the relative phase.',
      ],
      visual: 'assets/concepts/03-hidden-sign.svg',
      visualAlt: 'Two pairs of bars with identical heights. In the second pair the bar for 1 carries a minus sign.',
    },
    hints: [
      'Watch the bars: the heights must stay the same. Only the sign on |1⟩ changes.',
      'X swaps the two amplitudes. For |+⟩ they are equal, so X does nothing here.',
      'Z flips the sign of the |1⟩ amplitude.',
    ],
    winText: 'Same bar heights, same 50/50 odds, different state. The arrow moved from one side of the equator to the other.',
    myth: {
      claim: 'Amplitudes are just probabilities.',
      truth: 'Probabilities are amplitudes squared. Amplitudes themselves can be negative (or complex), and the sign matters: |+⟩ and |−⟩ have the same odds but behave differently as soon as another gate acts on them.',
    },
    solution: [{ gate: 'Z', qubits: [0], col: 0 }],
  },

  // ───────────────────────────── 4 ─────────────────────────────
  // Reference solution: H(0)@0, S(0)@1, Z(0)@2      Minimum: 3 gates.
  // (H,Z,S also works; H,S,S,S works with 4 gates.)
  {
    id: 'quarter-turns',
    chapter: 'phase',
    title: 'Quarter Turns',
    numQubits: 1,
    columns: 5,
    allowedGates: ['H', 'S', 'Z'],
    fixed: [],
    cases: [
      { name: 'Start |0⟩', start: { product: ['0'] }, goal: { type: 'state', target: { product: ['-i'] } } },
    ],
    par: 3,
    twoStar: 4,
    goalText: 'Turn |0⟩ into |−i⟩ = (|0⟩ − i|1⟩)/√2.',
    concept: {
      heading: 'S: a quarter turn around the equator',
      body: [
        'Amplitudes can also be complex numbers. The S gate multiplies the |1⟩ amplitude by i, which turns the arrow a quarter of the way around the equator: |+⟩ → |+i⟩ → |−⟩ → |−i⟩ → |+⟩.',
        'Two S gates make one Z (a half turn). The phase dial under each bar shows the direction of that amplitude.',
        'Phase gates do nothing visible at the poles. Go to the equator first.',
      ],
      visual: 'assets/concepts/04-quarter-turns.svg',
      visualAlt: 'The equator seen from above with four marked points, plus, plus i, minus, minus i, and quarter-turn arrows labelled S between them.',
    },
    hints: [
      'Start with H to reach the equator at |+⟩.',
      '|−i⟩ is three quarter turns from |+⟩. That is one quarter turn plus one half turn.',
      'H, then S, then Z.',
    ],
    winText: 'Three gates, three different moves: H to the equator, S a quarter turn, Z a half turn.',
    myth: null,
    solution: [
      { gate: 'H', qubits: [0], col: 0 },
      { gate: 'S', qubits: [0], col: 1 },
      { gate: 'Z', qubits: [0], col: 2 },
    ],
  },

  // ───────────────────────────── 5 ─────────────────────────────
  // Reference solution: S(0)@0, T(0)@1              Minimum: 2 gates.
  // (T,T,T works with 3 gates.)
  {
    id: 'eighth-turns',
    chapter: 'phase',
    title: 'Eighth Turns',
    numQubits: 1,
    columns: 5,
    allowedGates: ['T', 'S', 'Z'],
    fixed: [],
    cases: [
      {
        name: 'Start |+⟩',
        start: { product: ['+'] },
        // (|0⟩ + e^{i·3π/4}|1⟩)/√2 : three eighth-turns past |+⟩
        goal: { type: 'state', target: { amps: [[R, 0], [-0.5, 0.5]] } },
      },
    ],
    par: 2,
    twoStar: 3,
    goalText: 'Turn the arrow three eighths of the way around the equator, starting from |+⟩.',
    concept: {
      heading: 'T: an eighth of a turn',
      body: [
        'The T gate is half of an S: it turns the arrow one eighth of the way around the equator. T, T makes S. S, S makes Z.',
        'These small turns do not change the measurement odds either. They matter because they set up what later gates will do.',
      ],
      visual: 'assets/concepts/05-eighth-turns.svg',
      visualAlt: 'The equator seen from above divided into eight steps. One step is labelled T, two steps S, four steps Z.',
    },
    hints: [
      'Three T gates get you there. Can you do it with fewer beads?',
      'Three eighths is a quarter plus an eighth.',
      'S, then T (in either order).',
    ],
    winText: 'T·T = S and S·S = Z. Phase gates on the same qubit simply add up their turns, so their order does not matter.',
    myth: null,
    solution: [
      { gate: 'S', qubits: [0], col: 0 },
      { gate: 'T', qubits: [0], col: 1 },
    ],
  },

  // ───────────────────────────── 6 ─────────────────────────────
  // Fixed: H(0)@0.  Reference solution: H(0)@1      Minimum: 1 gate.
  {
    id: 'there-and-back',
    chapter: 'interference',
    title: 'There and Back',
    numQubits: 1,
    columns: 3,
    allowedGates: ['H', 'X', 'Z'],
    fixed: [{ gate: 'H', qubits: [0], col: 0 }],
    cases: [
      { name: 'Start |0⟩', start: { product: ['0'] }, goal: { type: 'state', target: { product: ['0'] } } },
    ],
    par: 1,
    twoStar: 2,
    goalText: 'An H is locked on the thread. Without removing it, make the result a certain 0 again.',
    concept: {
      heading: 'Interference',
      body: [
        'After one H the qubit is in |+⟩ and a measurement would be a 50/50 toss. A second H splits each part again: the |0⟩ part into |0⟩ + |1⟩, the |1⟩ part into |0⟩ − |1⟩.',
        'Now add up what arrives. The two contributions to |1⟩ have opposite signs and cancel. The two contributions to |0⟩ have the same sign and add. The result is |0⟩, with certainty.',
        'Amplitudes cancelling and reinforcing is called interference. It is the engine of every quantum algorithm.',
      ],
      visual: 'assets/concepts/06-there-and-back.svg',
      visualAlt: 'A path from 0 splits in two at the first H and recombines at the second H. The paths into 0 add; the paths into 1 cancel.',
    },
    hints: [
      'X and Z cannot bring the arrow back to the north pole from |+⟩.',
      'H is its own undo.',
    ],
    winText: 'A state that looked random came back to a certain answer. No information was lost in between: it was stored in the amplitudes.',
    myth: {
      claim: 'H is a coin flip.',
      truth: 'Flip a coin twice and it is still random. Apply H twice and you get |0⟩ back every single time. H makes a superposition, which is a definite state; randomness only enters when you measure.',
    },
    solution: [{ gate: 'H', qubits: [0], col: 1 }],
  },

  // ───────────────────────────── 7 ─────────────────────────────
  // Fixed: H(0)@0, H(0)@5.  Reference solution: Z(0)@1    Minimum: 1 gate.
  // (S,S works with 2 gates; T,T,T,T with 4.)
  {
    id: 'phase-steers',
    chapter: 'interference',
    title: 'Phase Steers',
    numQubits: 1,
    columns: 6,
    allowedGates: ['Z', 'S', 'T'],
    fixed: [
      { gate: 'H', qubits: [0], col: 0 },
      { gate: 'H', qubits: [0], col: 5 },
    ],
    cases: [
      { name: 'Start |0⟩', start: { product: ['0'] }, goal: { type: 'state', target: { product: ['1'] } } },
    ],
    par: 1,
    twoStar: 2,
    goalText: 'Two H gates are locked in place. Using only phase gates between them, make the result a certain 1.',
    concept: {
      heading: 'Phase decides the outcome',
      body: [
        'The last H turns |+⟩ into |0⟩ and |−⟩ into |1⟩. In other words, it converts the hidden sign into an answer you can read.',
        'So a phase gate in the middle, which changes no odds at the moment it acts, decides which answer comes out at the end. H, Z, H in a row does exactly what X does.',
      ],
      visual: 'assets/concepts/07-phase-steers.svg',
      visualAlt: 'Three gates in a row, H then Z then H, shown equal to a single X gate.',
    },
    hints: [
      'After the first H the state is |+⟩. Which state does the last H turn into |1⟩?',
      'You need |−⟩ in the middle: a half turn around the equator.',
      'One Z does it. Two S gates also work, but cost an extra bead.',
    ],
    winText: 'You never touched the odds in the middle, yet you changed the final answer from a certain 0 to a certain 1. That is what phase is for.',
    myth: {
      claim: 'Phase can be ignored because it does not change the odds.',
      truth: 'A relative phase does not change the odds at that moment. It changes how amplitudes combine in later gates, and therefore the odds at the end. (Only a global phase, one factor on the whole state, can be ignored.)',
    },
    solution: [{ gate: 'Z', qubits: [0], col: 1 }],
  },

  // ───────────────────────────── 8 ─────────────────────────────
  // Fixed: H(0)@0, H(0)@2.  Reference solution: MEASURE(0)@1   Minimum: 1 gate.
  {
    id: 'the-peek',
    chapter: 'interference',
    title: 'The Peek',
    numQubits: 1,
    columns: 3,
    allowedGates: ['MEASURE', 'X', 'Z'],
    fixed: [
      { gate: 'H', qubits: [0], col: 0 },
      { gate: 'H', qubits: [0], col: 2 },
    ],
    cases: [
      { name: 'Start |0⟩', start: { product: ['0'] }, goal: { type: 'probs', target: [0.5, 0.5] } },
    ],
    par: 1,
    twoStar: 1,
    goalText: 'H, then H gives a certain 0. Put one bead between them so the final result becomes a 50/50 toss.',
    concept: {
      heading: 'Looking changes things',
      body: [
        'A Measure bead reads the qubit in the middle of the circuit. Reading is not passive: the state collapses to the answer that was read, |0⟩ or |1⟩, and the sign relationship between the two parts is gone.',
        'Without that relationship there is nothing left to interfere. The second H now acts on a plain |0⟩ or |1⟩ and produces a fresh 50/50 superposition.',
        'This level asks for odds, not one exact state. Use Measure ×100 to see the tally.',
      ],
      visual: 'assets/concepts/08-the-peek.svg',
      visualAlt: 'H, a measuring dial, then H. The output bars are equal: one half for 0 and one half for 1.',
    },
    hints: [
      'X in the middle leaves |+⟩ unchanged. Z turns it into |−⟩, which gives a certain 1. Neither is a toss.',
      'What happens if you look at the qubit between the two H gates?',
    ],
    winText: 'Each run now collapses in the middle, so the final state differs from run to run. Press Measure a few times: the peek destroyed the interference.',
    myth: {
      claim: 'Measurement just reveals a value that was already there.',
      truth: 'If the qubit had secretly been 0 or 1 in the middle, the final result would be 50/50 whether you looked or not. Without the peek it is always 0. Before it is measured, |+⟩ has no definite 0-or-1 value; the measurement produces one.',
    },
    solution: [{ gate: 'MEASURE', qubits: [0], col: 1 }],
  },

  // ───────────────────────────── 9 ─────────────────────────────
  // Reference solution: H(0)@0, X(1)@0             Minimum: 2 gates.
  {
    id: 'two-threads',
    chapter: 'two',
    title: 'Two Threads',
    numQubits: 2,
    columns: 3,
    allowedGates: ['X', 'H'],
    fixed: [],
    cases: [
      {
        name: 'Start |00⟩',
        start: { product: ['0', '0'] },
        goal: { type: 'state', target: { product: ['+', '1'] } }, // (|01⟩ + |11⟩)/√2
      },
    ],
    par: 2,
    twoStar: 3,
    goalText: 'Make (|01⟩ + |11⟩)/√2: the top qubit in |+⟩, the bottom qubit in |1⟩.',
    concept: {
      heading: 'Two qubits, four amplitudes',
      body: [
        'Two qubits have four basic states: |00⟩, |01⟩, |10⟩ and |11⟩, each with its own amplitude. The left digit always belongs to the top thread (q0), the right digit to the bottom thread (q1).',
        'A gate on one thread leaves the other alone. The bars show all four amplitudes; the small spheres show each qubit by itself.',
      ],
      visual: 'assets/concepts/09-two-threads.svg',
      visualAlt: 'Two threads labelled q0 and q1 and four bars labelled 00, 01, 10 and 11. The left digit is tied to q0, the right digit to q1.',
    },
    hints: [
      'Handle the threads one at a time. Which thread should end up in |1⟩?',
      'In |01⟩ and |11⟩ the right digit is 1, so the bottom thread needs an X.',
      'H on the top thread, X on the bottom thread. They can share a column.',
    ],
    winText: 'Each qubit has a state of its own here, so the small spheres show full-length arrows. That will not stay true for long.',
    myth: {
      claim: 'n qubits store 2ⁿ values that you can read out.',
      truth: 'The state has 2ⁿ amplitudes, but a measurement returns only n bits, and one run gives one outcome. Amplitudes are raw material for interference, not a memory you can read.',
    },
    solution: [
      { gate: 'H', qubits: [0], col: 0 },
      { gate: 'X', qubits: [1], col: 0 },
    ],
  },

  // ───────────────────────────── 10 ─────────────────────────────
  // Reference solution: CNOT(control 1, target 0)@0    Minimum: 1 gate.
  {
    id: 'if-then',
    chapter: 'two',
    title: 'If–Then',
    numQubits: 2,
    columns: 3,
    allowedGates: ['CNOT', 'X'],
    fixed: [],
    caseNoun: 'Input',
    cases: [
      { name: '|00⟩', start: { product: ['0', '0'] }, goal: { type: 'state', target: { product: ['0', '0'] } } },
      { name: '|01⟩', start: { product: ['0', '1'] }, goal: { type: 'state', target: { product: ['1', '1'] } } },
      { name: '|10⟩', start: { product: ['1', '0'] }, goal: { type: 'state', target: { product: ['1', '0'] } } },
      { name: '|11⟩', start: { product: ['1', '1'] }, goal: { type: 'state', target: { product: ['0', '1'] } } },
    ],
    par: 1,
    twoStar: 2,
    goalText: 'Flip the top qubit exactly when the bottom qubit is 1. One circuit must be right for all four inputs.',
    concept: {
      heading: 'CNOT: a gate with a condition',
      body: [
        'CNOT acts on two qubits. The control (the dot) is only consulted; the target (⊕) is flipped when the control is 1. In symbols, |c, t⟩ becomes |c, t XOR c⟩.',
        'The thread you place the CNOT on becomes the control.',
        'This level has four test inputs. Use the tabs above the state view to see how your circuit treats each one.',
      ],
      visual: 'assets/concepts/10-if-then.svg',
      visualAlt: 'A CNOT symbol, a dot joined to a circled plus, beside a table: 00 stays 00, 01 stays 01, 10 becomes 11, 11 becomes 10.',
    },
    hints: [
      'A plain X flips the top qubit for every input. It has to depend on the bottom qubit.',
      'The qubit that decides is the control. Here the bottom thread decides.',
      'Place the CNOT on the bottom thread, so the dot sits on q1 and the ⊕ on q0.',
    ],
    winText: 'One gate, four correct answers. CNOT is the basic way for one qubit to influence another.',
    myth: {
      claim: 'CNOT copies a qubit.',
      truth: 'With the target in |0⟩, CNOT copies a 0 or a 1. It does not copy a superposition: a |+⟩ control produces an entangled pair, not two separate |+⟩ qubits. No circuit can clone an unknown quantum state.',
    },
    solution: [{ gate: 'CNOT', qubits: [1, 0], col: 0 }],
  },

  // ───────────────────────────── 11 ─────────────────────────────
  // Reference solution: H(0)@0, CNOT(0,1)@1          Minimum: 2 gates.
  {
    id: 'tied-together',
    chapter: 'two',
    title: 'Tied Together',
    numQubits: 2,
    columns: 4,
    allowedGates: ['H', 'X', 'CNOT'],
    fixed: [],
    cases: [
      {
        name: 'Start |00⟩',
        start: { product: ['0', '0'] },
        goal: { type: 'state', target: { amps: [[R, 0], [0, 0], [0, 0], [R, 0]] } }, // |Φ+⟩
      },
    ],
    par: 2,
    twoStar: 3,
    goalText: 'Make the Bell state (|00⟩ + |11⟩)/√2.',
    concept: {
      heading: 'Entanglement',
      body: [
        'Put the control of a CNOT in superposition and something new happens. The result (|00⟩ + |11⟩)/√2 cannot be described as "top qubit in this state, bottom qubit in that state". The pair has a state; the parts do not. That is entanglement.',
        'Measure and you get 00 or 11, each half the time. Each bit alone is random, but the two always agree.',
        'Watch the small spheres: when the qubits are entangled, each arrow shrinks to nothing.',
      ],
      visual: 'assets/concepts/11-tied-together.svg',
      visualAlt: 'H on the top thread followed by a CNOT. The output bars for 00 and 11 are equal and the bars for 01 and 10 are empty.',
    },
    hints: [
      'You need a superposition first, then a way to make the second qubit follow the first.',
      'H on the top thread gives (|00⟩ + |10⟩)/√2. Now turn |10⟩ into |11⟩ without touching |00⟩.',
      'H on q0, then a CNOT placed on q0 (control on top).',
    ],
    winText: 'A Bell pair. Press Measure a few times: the two bits are random, and always equal.',
    myth: {
      claim: 'Entanglement lets you send messages faster than light.',
      truth: 'Each side sees a random bit, whatever the other side does. The matching pattern only shows up when the two results are compared, and comparing needs ordinary communication. No message can be sent this way.',
    },
    solution: [
      { gate: 'H', qubits: [0], col: 0 },
      { gate: 'CNOT', qubits: [0, 1], col: 1 },
    ],
  },

  // ───────────────────────────── 12 ─────────────────────────────
  // Reference solution: H(0)@0, CNOT(0,1)@1, Y(1)@2   Minimum: 3 gates.
  // (Gives i·|Ψ−⟩; the factor i is a global phase.)
  // 4-gate route from research.md §7: X(0)@0, X(1)@0, H(0)@1, CNOT(0,1)@2.
  {
    id: 'opposites',
    chapter: 'two',
    title: 'Opposites',
    numQubits: 2,
    columns: 5,
    allowedGates: ['H', 'CNOT', 'X', 'Y', 'Z'],
    fixed: [],
    cases: [
      {
        name: 'Start |00⟩',
        start: { product: ['0', '0'] },
        goal: { type: 'state', target: { amps: [[0, 0], [R, 0], [-R, 0], [0, 0]] } }, // |Ψ−⟩
      },
    ],
    par: 3,
    twoStar: 4,
    goalText: 'Make the Bell state (|01⟩ − |10⟩)/√2: the two bits always disagree, with a minus sign between the two options.',
    concept: {
      heading: 'The Bell family',
      body: [
        'There are four Bell states. All of them are perfectly entangled 50/50 pairs. They differ in whether the bits agree (00, 11) or disagree (01, 10), and in the sign between the two options.',
        'From (|00⟩ + |11⟩)/√2, an X on one qubit switches agree to disagree, and a Z on one qubit switches the sign.',
        'The Y gate does both at once. It also multiplies the whole state by i, but a factor on the whole state (a global phase) cannot be observed, so the game ignores it.',
      ],
      visual: 'assets/concepts/12-opposites.svg',
      visualAlt: 'Four small bar charts, one per Bell state: bars on 00 and 11 with a plus or a minus, and bars on 01 and 10 with a plus or a minus.',
    },
    hints: [
      'Start with the Bell pair from the previous level: H, then CNOT.',
      'Now you need the bits to disagree and the sign to flip. X does one, Z does the other: four beads in total.',
      'For three stars, one gate does both jobs: Y on either qubit.',
    ],
    winText: 'This state gives opposite bits every time. If you used Y, the dials show every amplitude turned by the same amount: a global phase, which makes no observable difference.',
    myth: {
      claim: 'Every phase factor changes the state.',
      truth: 'Multiplying the whole state by one factor (−1, i, any phase) changes nothing you could ever measure. Only relative phase, the phase of one amplitude compared with another, is physical.',
    },
    solution: [
      { gate: 'H', qubits: [0], col: 0 },
      { gate: 'CNOT', qubits: [0, 1], col: 1 },
      { gate: 'Y', qubits: [1], col: 2 },
    ],
  },

  // ───────────────────────────── 13 ─────────────────────────────
  // Fixed: ORACLE(0,1)@2 (U_f |x,y⟩ = |x, y⊕f(x)⟩).
  // Reference solution: H(0)@1, H(1)@1, H(0)@3        Minimum: 3 gates.
  {
    id: 'one-question',
    chapter: 'algorithms',
    title: 'One Question',
    numQubits: 2,
    columns: 5,
    allowedGates: ['H', 'X', 'Z'],
    wireLabels: ['x', 'y'],
    fixed: [{ gate: 'ORACLE', qubits: [0, 1], col: 2, label: 'f' }],
    caseNoun: 'Box',
    cases: [
      {
        name: 'f = 0 (constant)',
        start: { product: ['0', '1'] },
        goal: { type: 'qubit', qubit: 0, target: { product: ['0'] } },
        custom: { ORACLE: [] },
      },
      {
        name: 'f = 1 (constant)',
        start: { product: ['0', '1'] },
        goal: { type: 'qubit', qubit: 0, target: { product: ['0'] } },
        custom: { ORACLE: [{ gate: 'X', qubits: [1] }] },
      },
      {
        name: 'f = x (balanced)',
        start: { product: ['0', '1'] },
        goal: { type: 'qubit', qubit: 0, target: { product: ['1'] } },
        custom: { ORACLE: [{ gate: 'CNOT', qubits: [0, 1] }] },
      },
      {
        name: 'f = NOT x (balanced)',
        start: { product: ['0', '1'] },
        goal: { type: 'qubit', qubit: 0, target: { product: ['1'] } },
        custom: { ORACLE: [{ gate: 'CNOT', qubits: [0, 1] }, { gate: 'X', qubits: [1] }] },
      },
    ],
    par: 3,
    twoStar: 4,
    goalText: 'Build one circuit around the box so the top qubit reads 0 for both constant boxes and 1 for both balanced boxes.',
    concept: {
      heading: "Deutsch's algorithm",
      body: [
        'A sealed box computes a one-bit function f. It is either constant (same output for input 0 and input 1) or balanced (different outputs). The box takes |x, y⟩ to |x, y XOR f(x)⟩. With ordinary bits you would have to ask it twice.',
        'One quantum question is enough. Put the input x in superposition and the helper y in |−⟩. The box then writes f as a sign on the input qubit: the two halves of x keep the same sign if f is constant and get opposite signs if f is balanced.',
        'A final H turns "same sign" into 0 and "opposite sign" into 1. The helper starts in |1⟩ for you.',
      ],
      visual: 'assets/concepts/13-one-question.svg',
      visualAlt: 'Two threads pass through a box labelled f. H gates sit before the box on both threads and after the box on the top thread, which ends in a measuring dial.',
    },
    hints: [
      'Both qubits need an H before the box. H turns the helper from |1⟩ into |−⟩.',
      'After the box the answer is a hidden sign on the top qubit. Which gate turns |+⟩ and |−⟩ into 0 and 1?',
      'H on both threads in the column before the box, H on the top thread after it.',
    ],
    winText: 'One use of the box, and the answer is certain for all four boxes. You did not learn f(0) or f(1), only whether they are equal. That is all the question asked.',
    myth: {
      claim: 'A quantum computer tries every input at once and reads all the answers.',
      truth: 'The box did act on a superposition of both inputs, but one measurement returns one bit. You cannot read out both f(0) and f(1). Interference let you extract a single fact about f as a whole.',
    },
    solution: [
      { gate: 'H', qubits: [0], col: 1 },
      { gate: 'H', qubits: [1], col: 1 },
      { gate: 'H', qubits: [0], col: 3 },
    ],
  },

  // ───────────────────────────── 14 ─────────────────────────────
  // Fixed: H(0)@0, H(1)@0.
  // Reference solution: Z(1)@1, CZ(0,1)@2             Minimum: 2 gates.
  // (X(0)@1, CZ(0,1)@2, X(0)@3 works with 3 gates: research.md §8.2 oracle recipe.)
  {
    id: 'mark-the-needle',
    chapter: 'algorithms',
    title: 'Mark the Needle',
    numQubits: 2,
    columns: 4,
    allowedGates: ['X', 'Z', 'CZ'],
    fixed: [
      { gate: 'H', qubits: [0], col: 0 },
      { gate: 'H', qubits: [1], col: 0 },
    ],
    cases: [
      {
        name: 'Start |00⟩',
        start: { product: ['0', '0'] },
        goal: { type: 'state', target: { amps: [[0.5, 0], [-0.5, 0], [0.5, 0], [0.5, 0]] } },
      },
    ],
    par: 2,
    twoStar: 3,
    goalText: 'All four items start with equal amplitude. Flip the sign of |01⟩ and nothing else.',
    concept: {
      heading: 'Marking an item',
      body: [
        "Grover's search looks for one special item among many. It starts with every item at the same amplitude: here four items, each at ½.",
        'A marking circuit (an oracle) flips the sign of the item being searched for. The odds do not change at all, so a measurement cannot see the mark yet.',
        'CZ flips the sign of |11⟩ only. X or Z gates next to it can move the mark to a different item.',
      ],
      visual: 'assets/concepts/14-mark-the-needle.svg',
      visualAlt: 'Four equal bars; the bar for 01 points downward, showing a negative amplitude.',
    },
    hints: [
      'CZ alone marks |11⟩. You want |01⟩: the item where the top qubit is 0.',
      'Sandwich: X on the top thread, then CZ, then X on the top thread again. Three beads.',
      'For three stars: Z on the bottom thread flips both |01⟩ and |11⟩. A CZ then flips |11⟩ back.',
    ],
    winText: 'The needle is marked, and a measurement still shows four equal odds. The next level turns that invisible sign into a certain answer.',
    myth: {
      claim: 'The oracle already knows the answer, so the search is fake.',
      truth: 'An oracle is a checker. It recognises a correct item when it is shown one, the way a lock recognises its key, but it cannot tell you which item that is. Searching means finding the item the checker accepts, with as few checks as possible.',
    },
    solution: [
      { gate: 'Z', qubits: [1], col: 1 },
      { gate: 'CZ', qubits: [0, 1], col: 2 },
    ],
  },

  // ───────────────────────────── 15 ─────────────────────────────
  // Fixed: H(0)@0, H(1)@0, ORACLE(0,1)@1, H(0)@2, H(1)@2, H(0)@6, H(1)@6.
  // Reference solution: Z(0)@3, Z(1)@3, CZ(0,1)@4     Minimum: 3 gates.
  // (X,X @3, CZ @4, X,X @5 works with 5 gates: research.md §8.2 diffusion.)
  {
    id: 'amplify',
    chapter: 'algorithms',
    title: 'Amplify',
    numQubits: 2,
    columns: 7,
    allowedGates: ['X', 'Z', 'CZ'],
    fixed: [
      { gate: 'H', qubits: [0], col: 0 },
      { gate: 'H', qubits: [1], col: 0 },
      { gate: 'ORACLE', qubits: [0, 1], col: 1, label: 'mark' },
      { gate: 'H', qubits: [0], col: 2 },
      { gate: 'H', qubits: [1], col: 2 },
      { gate: 'H', qubits: [0], col: 6 },
      { gate: 'H', qubits: [1], col: 6 },
    ],
    caseNoun: 'Needle',
    cases: [
      {
        name: 'at |00⟩',
        start: { product: ['0', '0'] },
        goal: { type: 'probs', target: [1, 0, 0, 0] },
        custom: {
          ORACLE: [
            { gate: 'X', qubits: [0] }, { gate: 'X', qubits: [1] },
            { gate: 'CZ', qubits: [0, 1] },
            { gate: 'X', qubits: [0] }, { gate: 'X', qubits: [1] },
          ],
        },
      },
      {
        name: 'at |01⟩',
        start: { product: ['0', '0'] },
        goal: { type: 'probs', target: [0, 1, 0, 0] },
        custom: { ORACLE: [{ gate: 'X', qubits: [0] }, { gate: 'CZ', qubits: [0, 1] }, { gate: 'X', qubits: [0] }] },
      },
      {
        name: 'at |10⟩',
        start: { product: ['0', '0'] },
        goal: { type: 'probs', target: [0, 0, 1, 0] },
        custom: { ORACLE: [{ gate: 'X', qubits: [1] }, { gate: 'CZ', qubits: [0, 1] }, { gate: 'X', qubits: [1] }] },
      },
      {
        name: 'at |11⟩',
        start: { product: ['0', '0'] },
        goal: { type: 'probs', target: [0, 0, 0, 1] },
        custom: { ORACLE: [{ gate: 'CZ', qubits: [0, 1] }] },
      },
    ],
    par: 3,
    twoStar: 5,
    goalText: 'Finish the circuit so that a measurement finds the marked item with certainty, wherever the needle is hidden.',
    concept: {
      heading: "Grover's search",
      body: [
        'After the marking box, the needle has amplitude −½ and the other three items +½. The next step, called diffusion, reflects every amplitude about the average. The needle jumps to 1 and the others fall to 0.',
        'Diffusion is built as: H on both qubits, flip the sign of every item except |00⟩, H on both qubits. The H gates are locked in place. You build the middle.',
        'With four items, one round is exactly enough. Step through the columns to watch the amplitudes move.',
      ],
      visual: 'assets/concepts/15-amplify.svg',
      visualAlt: 'Three small bar charts in a row: four equal bars, then one bar pointing down, then a single tall bar.',
    },
    hints: [
      'The middle section must flip the sign of |01⟩, |10⟩ and |11⟩ and leave |00⟩ alone. Flipping only |00⟩ is just as good: the two differ by a global phase.',
      'X on both threads, CZ, X on both threads flips only |00⟩. That works with five beads.',
      'Three beads: Z on both threads flips |01⟩ and |10⟩. CZ flips |11⟩.',
    ],
    winText: 'One look at the marking box, and the needle comes out with certainty. Checking four items one by one takes more than two looks on average, and three in the worst case.',
    myth: {
      claim: 'Quantum computers make every problem exponentially faster.',
      truth: "Grover's speed-up is quadratic: about √N checks instead of N. Helpful, not magic. Larger advantages are known only for problems with special structure, and the speed-up always comes from interference, not from reading many answers at once.",
    },
    solution: [
      { gate: 'Z', qubits: [0], col: 3 },
      { gate: 'Z', qubits: [1], col: 3 },
      { gate: 'CZ', qubits: [0, 1], col: 4 },
    ],
  },

  // ───────────────────────────── 16 (bonus) ─────────────────────────────
  // Wires: q0 = message, q1 = Alice's half of the pair, q2 = Bob's half.
  // Fixed: H(1)@0, CNOT(1,2)@1, CNOT(0,1)@2, H(0)@3   (research.md §8.3 steps 1–2).
  // Reference solution: CNOT(1,2)@4, CZ(0,2)@5        Minimum: 2 gates.
  // (Bob's correction X^{m_A} then Z^{m_C}, written as controlled gates.)
  {
    id: 'hand-off',
    chapter: 'bonus',
    title: 'The Hand-Off',
    numQubits: 3,
    columns: 6,
    allowedGates: ['CNOT', 'CZ', 'X', 'Z'],
    wireLabels: ['msg', 'A', 'B'],
    fixed: [
      { gate: 'H', qubits: [1], col: 0 },
      { gate: 'CNOT', qubits: [1, 2], col: 1 },
      { gate: 'CNOT', qubits: [0, 1], col: 2 },
      { gate: 'H', qubits: [0], col: 3 },
    ],
    caseNoun: 'Message',
    cases: [
      {
        name: '|1⟩',
        start: { product: ['1', '0', '0'] },
        goal: { type: 'qubit', qubit: 2, target: { product: ['1'] } },
      },
      {
        name: '|−⟩',
        start: { product: ['-', '0', '0'] },
        goal: { type: 'qubit', qubit: 2, target: { product: ['-'] } },
      },
      {
        name: '0.6|0⟩ + 0.8i|1⟩',
        start: { amps: [[0.6, 0], [0, 0], [0, 0], [0, 0], [0, 0.8], [0, 0], [0, 0], [0, 0]] },
        startLabels: ['ψ', '|0⟩', '|0⟩'],
        goal: { type: 'qubit', qubit: 2, target: { amps: [[0.6, 0], [0, 0.8]] } },
      },
    ],
    par: 2,
    twoStar: 3,
    goalText: "Add Bob's two corrections so that the bottom qubit ends up in the message state, whatever the message is.",
    concept: {
      heading: 'Teleportation',
      body: [
        'Alice holds a qubit in a state she does not know (top thread). She and Bob share a Bell pair (middle and bottom threads). The locked gates make the pair, then link the message to Alice’s half with a CNOT and an H.',
        'After that, Bob’s qubit holds the message, but disturbed in one of four ways: untouched, X-flipped, Z-flipped, or both. Which one depends on Alice’s two qubits.',
        'In a lab, Alice measures her qubits and sends Bob the two bits by ordinary means. Here you wire the same rule as controlled gates, with Alice’s qubits as controls and Bob’s as the target. Place a two-qubit gate on the control thread, then pick its target.',
      ],
      visual: 'assets/concepts/16-hand-off.svg',
      visualAlt: 'Three threads labelled message, Alice and Bob. A Bell pair links Alice and Bob; two classical bits travel from Alice to Bob, who applies X and Z corrections.',
    },
    hints: [
      'One of Alice’s qubits tells Bob "apply X". The other tells him "apply Z".',
      'The middle thread (A) decides the X: that is a CNOT with its control on A and its target on B.',
      'Then a CZ between the top thread (msg) and B.',
    ],
    winText: 'Bob’s qubit is now in the message state for every message, and the top qubit no longer is. The state moved; it was not copied.',
    myth: {
      claim: 'Teleportation sends things instantly, or makes a copy.',
      truth: 'Bob cannot recover the message until Alice’s two ordinary bits arrive, and those travel no faster than light. Alice’s original is destroyed in the process, so there is never a second copy. Only the state moves, not the particle.',
    },
    solution: [
      { gate: 'CNOT', qubits: [1, 2], col: 4 },
      { gate: 'CZ', qubits: [0, 2], col: 5 },
    ],
  },
];

/** Look up a level by id. Returns undefined when there is no such level. */
export function getLevel(id) {
  return LEVELS.find((l) => l.id === id);
}

/** Free-play configuration (docs/SPEC.md §3.7). */
export const SANDBOX = {
  minQubits: 1,
  maxQubits: 3,
  defaultQubits: 2,
  columns: 8,
  allowedGates: ['X', 'Y', 'Z', 'H', 'S', 'T', 'CNOT', 'CZ', 'SWAP', 'MEASURE'],
  presets: [
    {
      id: 'bell',
      title: 'Bell pair',
      numQubits: 2,
      ops: [
        { gate: 'H', qubits: [0], col: 0 },
        { gate: 'CNOT', qubits: [0, 1], col: 1 },
      ],
    },
    {
      id: 'ghz',
      title: 'Three-way tie (GHZ)',
      numQubits: 3,
      ops: [
        { gate: 'H', qubits: [0], col: 0 },
        { gate: 'CNOT', qubits: [0, 1], col: 1 },
        { gate: 'CNOT', qubits: [1, 2], col: 2 },
      ],
    },
    {
      id: 'peek',
      title: 'H, peek, H',
      numQubits: 1,
      ops: [
        { gate: 'H', qubits: [0], col: 0 },
        { gate: 'MEASURE', qubits: [0], col: 1 },
        { gate: 'H', qubits: [0], col: 2 },
      ],
    },
    {
      id: 'grover11',
      title: 'Grover search for |11⟩',
      numQubits: 2,
      ops: [
        { gate: 'H', qubits: [0], col: 0 }, { gate: 'H', qubits: [1], col: 0 },
        { gate: 'CZ', qubits: [0, 1], col: 1 },
        { gate: 'H', qubits: [0], col: 2 }, { gate: 'H', qubits: [1], col: 2 },
        { gate: 'Z', qubits: [0], col: 3 }, { gate: 'Z', qubits: [1], col: 3 },
        { gate: 'CZ', qubits: [0, 1], col: 4 },
        { gate: 'H', qubits: [0], col: 5 }, { gate: 'H', qubits: [1], col: 5 },
      ],
    },
  ],
};
