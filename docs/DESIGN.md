# Phase Loom: Game Design

Working title was "Qubit Quest". The game is now called **Phase Loom: a quantum puzzle workshop**.

Reference physics lives in `docs/research.md` and is binding. The technical contract lives in `docs/SPEC.md`.

---

## 1. Concept

Phase Loom is a browser puzzle game that teaches the first ideas of quantum computing by letting the player build small circuits and watch the state change.

The picture: a loom. Each qubit is a **thread** running left to right. Gates are **beads** the player places on the threads. A live **state view** next to the loom shows what the threads currently hold. The player's job in every level is to turn a given start state into a target state (or a target set of measurement odds) with as few beads as possible.

The loom metaphor is only a skin. The game uses the real words (qubit, gate, amplitude, phase, measure, entangle) and the real symbols (|0⟩, H, CNOT), so that what the player learns transfers directly to a textbook or to a real circuit tool.

One sentence pitch: *sixteen short puzzles that take you from flipping a bit to teleporting a qubit, with every step visible.*

### Learning goals

By the end, a player with no physics background should be able to:

1. Read a one-qubit state as a point on a sphere and as two amplitudes.
2. Say what X, Z, H, S, T and CNOT do, in words and on the picture.
3. Explain why |+⟩ and |−⟩ have the same odds but are different states.
4. Explain interference using H·H = I, and say why measuring in the middle spoils it.
5. Build a Bell pair and describe what "entangled" means operationally.
6. Follow Deutsch's algorithm, two-qubit Grover search and teleportation gate by gate.
7. Reject the nine misconceptions listed in `research.md` §9.

## 2. Audience

Curious teenagers and adults. No algebra beyond "square a number" is assumed. Complex numbers appear only as a dial direction. Sessions are short: a level takes one to five minutes.

## 3. Tone and voice

- Calm, precise, friendly. Short sentences. No hype, no "spooky", no "magic".
- Say the true thing in plain words first; give the symbol second.
- Never state a simplification as if it were the whole truth. Where the game simplifies, it says so (for example, teleportation is wired with controlled gates, and the concept card says what a lab does instead).
- The guide character speaks the hints. It nudges, it does not lecture, and the last hint always gives the full recipe so no player is stuck.

### The guide: Mote

Mote is a small round creature that is, itself, a little state sphere: a teal ball with a dotted equator and an amber arrow for an antenna. In its normal pose the arrow tilts; when the player wins, Mote raises its arms and the arrow points straight up. Mote appears on the home screen, beside hints, and in the win dialog. Assets: `assets/mascot.svg`, `assets/mascot-cheer.svg`.

## 4. Visual style

A night workshop: deep indigo surfaces, luminous thread colours, rounded shapes. Everything is flat vector, no photos, no external fonts.

### 4.1 Palette

All values are defined once in `css/tokens.css`. Contrast ratios were computed against the three surface colours; the lowest value is listed.

| Token | Hex | Role | Lowest contrast |
|---|---|---|---|
| `--bg` | `#0e1124` | page background | n/a |
| `--surface` | `#181c3a` | panels, cards | n/a |
| `--surface-2` | `#232850` | slots, raised controls | n/a |
| `--border` | `#6570c4` | outlines of interactive things | 3.1 : 1 (non-text) |
| `--border-soft` | `#353b72` | decorative dividers only | decorative |
| `--text` | `#f1f2ff` | body text | 12.7 : 1 |
| `--text-dim` | `#b9bde6` | secondary text | 7.7 : 1 |
| `--teal` | `#3ddbc4` | **the current state**: arrow, bars, primary buttons | 8.1 : 1 |
| `--amber` | `#ffc857` | **the target**, stars, measurement | 9.2 : 1 |
| `--coral` | `#ff8576` | negative amplitude; X and Y beads | 5.9 : 1 |
| `--violet` | `#b49cff` | Z, S, T beads | 6.1 : 1 |
| `--sky` | `#6ccbff` | H bead | 7.8 : 1 |
| `--pink` | `#ff94d2` | CNOT, CZ, SWAP beads and links | 7.0 : 1 |
| `--green` | `#7fe392` | success | 8.9 : 1 |
| `--slate` | `#c3c8e6` | mystery box | 8.5 : 1 |
| `--ink` | `#0e1124` | text on coloured beads and buttons | 7.9 : 1 on every accent |

Two colours carry fixed meaning everywhere: **teal is "where you are", amber is "where you need to be"**. Colour is never the only signal: negative amplitudes also get a minus sign and a dial, solved cases get a tick, locked beads get a dashed outline and the word "locked" in their accessible name.

### 4.2 Typography

System font stacks only (`--font-ui`, `--font-math`, `--font-mono` in `tokens.css`). Body 17 px, minimum 13 px. Kets and amplitudes use the math stack through the `.ket` class. Headings are heavy weight (800), sentence case.

### 4.3 Shape and motion

- Radii 8 / 12 / 18 px. Beads are rounded squares; slots are the same shape, empty.
- Minimum touch target 44 px; circuit slots are 52 px (44 px on narrow phones).
- Motion explains state changes and nothing else: the state arrow sweeps to its new position (about 0.5 s), bars grow and shrink, a measurement snaps. With `prefers-reduced-motion`, all transitions are effectively instant.

### 4.4 Asset list

| Path | Size | Use |
|---|---|---|
| `assets/logo.svg` | 350×72 | wordmark, home screen and header |
| `assets/logo-mark.svg` | 64×64 | favicon, compact header |
| `assets/mascot.svg`, `assets/mascot-cheer.svg` | 160×160 | Mote, neutral and cheering |
| `assets/gates/{x,y,z,h,s,t,cnot,cz,swap,measure,oracle}.svg` | 48×48 | bead tiles |
| `assets/star.svg`, `assets/star-empty.svg` | 24×24 | stars |
| `assets/bg-pattern.svg` | 160×160 tile | page background |
| `assets/concepts/01-flip.svg` … `16-hand-off.svg` | 280×140 | concept card visuals, one per level |

The concept visuals draw real amplitudes as signed bars (down = negative) because that reads best in a static picture. The live state view uses bar height for probability plus a phase dial, because live states can be complex.

## 5. Screens and flows

Navigation is hash-based. There are five screens and two dialogs.

```
#/            Home
#/levels      Level map
#/level/<id>  Play a level   (dialogs: concept card, win)
#/sandbox     Free play
#/notes       Field notes (collected myth cards + gate reference)
```

### 5.1 Home

Logo, Mote, one line of pitch, and three buttons: **Play** (continues at the first unsolved level), **Level map**, **Sandbox**. A small star total ("17 / 48 stars") and a link to Field notes.

### 5.2 Level map

Levels grouped by chapter: One thread, Hidden turns, Interference, Two threads, Small algorithms, Bonus. Each level is a card with its number, title, and three star slots. Unsolved-and-locked cards are dimmed and say "Locked"; a level unlocks when the one before it is solved. The bonus level unlocks after level 15.

### 5.3 Level screen

Desktop (two columns):

```
┌──────────────────────────────────────────────────────────────────────┐
│ ‹ Levels   3 · The Hidden Sign                     ★ ☆ ☆   Beads 0/1 │
│ Goal: Turn |+⟩ into |−⟩ = (|0⟩ − |1⟩)/√2.                [Concept]   │
├───────────────────────────────────────┬──────────────────────────────┤
│ Beads:  [X] [Z] [H]   [Erase]         │  (tabs: one per test case)   │
│ [Undo] [Clear]                        │        state sphere          │
│                                       │   |0⟩ ▇▇▇ 50%  ◴             │
│ q0 |+⟩ ──[ ]──[ ]──[ ]── ◔            │   |1⟩ ▇▇▇ 50%  ◴  ← target   │
│                                       │   0.71|0⟩ + 0.71|1⟩          │
│ Step: [◀] 3/3 [▶] [End]               │  [Measure] [Measure ×100]    │
├───────────────────────────────────────┤  tally: 0 ▇▇▇ 48  1 ▇▇▇ 52   │
│ (Mote) Hint 1 of 3 …        [Hint]    │                              │
└───────────────────────────────────────┴──────────────────────────────┘
```

Mobile (one column, top to bottom): header, goal, state view, bead palette, loom (scrolls sideways inside its own box if the level is wide), step control, hints. The state view comes before the loom so that a change is visible without scrolling after placing a bead near the top.

Flow:

1. **Concept card** opens automatically the first time a level is entered: heading, two or three short paragraphs, one small picture, a "Start" button. It can be reopened with the Concept button.
2. The player places beads. After every change the state view updates and the level is checked.
3. **Measure** runs the circuit once and reads all qubits: the arrow and bars snap to the outcome, a line says what was read, and the tally grows. **Measure again** on a collapsed state repeats the same answer (and says so). **Prepare again** restores the un-measured state. **Measure ×100** fills the tally without the snap.
4. **Step** control moves a playhead through the columns so the player can see the state after each one.
5. When every test case passes, the **win dialog** opens: Mote cheering, stars earned, the level's closing line, and, where the level has one, a **myth card** ("Myth: … / What's true: …") that is added to Field notes. Buttons: Next level, Keep trying for 3 stars, Level map.

### 5.4 Sandbox

Same loom and state view with no goal: choose 1 to 3 qubits, all ten beads (including Measure), eight columns, a few presets (Bell pair, GHZ, "H, peek, H", Grover for |11⟩). The circuit is saved automatically.

### 5.5 Field notes

Two lists: the myth cards collected so far (locked ones show only "Solve level N to reveal"), and a gate reference built from `GATE_INFO` (tile, name, one-line description).

## 6. Interaction rules

**Placing beads.** Two equivalent ways, both always available:

- *Select then place:* activate a bead in the palette (click, tap, Enter/Space, or its letter key), then activate a slot. The bead stays selected so several can be placed in a row. Escape deselects.
- *Drag:* drag a bead from the palette onto a slot, or drag a placed bead to another slot. Dragging a placed bead off the loom removes it.

**Removing.** Activate a placed bead with nothing selected, press Delete on it, use the Erase tool, Undo, or Clear.

**Two-qubit beads.** The thread the bead is placed on is the first qubit: for CNOT, the control. With two threads the other thread is the partner automatically. With three threads the game asks for the partner by highlighting the possible slots in that column.

**Locked beads.** Some levels come with beads already in place (dashed outline). They cannot be moved or removed and do not count toward the bead total.

**Columns.** Beads in the same column act at the same step. A two-qubit bead blocks every thread between its two ends in that column.

**Test cases.** Some levels must work for several inputs or several hidden boxes. Tabs above the state view switch between cases; each tab shows a tick once that case passes. The level is solved when all tabs are ticked.

## 7. Scoring and progression

- Solving a level earns **1 to 3 stars**, decided only by the number of beads the player placed (locked beads are free):
  - 3 stars: at most `par` beads. `par` is the proven minimum for that level.
  - 2 stars: at most `twoStar` beads.
  - 1 star: any solution.
- The best result per level is kept (more stars wins; equal stars, fewer beads wins). Replaying never lowers it.
- Hints are free and unlimited. There is no timer, no lives, no penalty for measuring or stepping.
- Progress (stars, seen concept cards, sandbox circuit) is stored in `localStorage` under one key. A "Reset progress" control sits on the Field notes screen behind a confirmation.
- Total: 16 levels, 48 stars.

## 8. Curriculum

| # | Id | Title | Qubits | Idea | Beads allowed | Par |
|---|---|---|---|---|---|---|
| 1 | `flip` | The Flip | 1 | qubit, X as NOT | X | 1 |
| 2 | `halfway` | Halfway | 1 | superposition, Born rule, collapse | X H | 1 |
| 3 | `hidden-sign` | The Hidden Sign | 1 | relative phase, Z | X Z H | 1 |
| 4 | `quarter-turns` | Quarter Turns | 1 | S, complex amplitudes | H S Z | 3 |
| 5 | `eighth-turns` | Eighth Turns | 1 | T, T² = S, S² = Z | T S Z | 2 |
| 6 | `there-and-back` | There and Back | 1 | interference, H·H = I | H X Z | 1 |
| 7 | `phase-steers` | Phase Steers | 1 | HZH = X: phase decides the outcome | Z S T | 1 |
| 8 | `the-peek` | The Peek | 1 | measurement destroys interference | Measure X Z | 1 |
| 9 | `two-threads` | Two Threads | 2 | four amplitudes, qubit ordering | X H | 2 |
| 10 | `if-then` | If–Then | 2 | CNOT, control and target | CNOT X | 1 |
| 11 | `tied-together` | Tied Together | 2 | Bell pair, entanglement | H X CNOT | 2 |
| 12 | `opposites` | Opposites | 2 | Bell family, Y, global phase | H CNOT X Y Z | 3 |
| 13 | `one-question` | One Question | 2 | Deutsch's algorithm | H X Z | 3 |
| 14 | `mark-the-needle` | Mark the Needle | 2 | phase oracle, CZ | X Z CZ | 2 |
| 15 | `amplify` | Amplify | 2 | Grover diffusion, N = 4 | X Z CZ | 3 |
| 16 | `hand-off` | The Hand-Off (bonus) | 3 | teleportation corrections | CNOT CZ X Z | 2 |

Full text, cases, hints and reference solutions are in `js/levels.js`. Every reference solution and every par value is machine-checked by `js/levels.test.mjs`.

## 9. Misconceptions addressed

Each myth from `research.md` §9 appears as a myth card on the level where the player has just seen the evidence against it.

| Misconception (research.md §9) | Level |
|---|---|
| A qubit is both 0 and 1 at once | 2 Halfway |
| Amplitudes are probabilities | 3 The Hidden Sign |
| H is a coin flip | 6 There and Back |
| Measurement just reveals a value that was already there | 8 The Peek |
| A quantum computer copies the answer (no-cloning) | 10 If–Then, 16 The Hand-Off |
| Entanglement sends messages faster than light | 11 Tied Together, 16 The Hand-Off |
| Global phase matters | 12 Opposites (and 7 Phase Steers for the relative-phase side) |
| Quantum computers try all answers in parallel | 13 One Question |
| Quantum speed-up applies to any problem | 15 Amplify |

Three further cards are the game's own and are consistent with the reference: "a qubit is just a faster bit" (1), "n qubits store 2ⁿ readable values" (9), "the oracle already knows the answer" (14).

## 10. Accessibility

- Everything works with the keyboard alone: palette and loom are roving-tabindex groups driven by arrow keys; Enter/Space places; Delete removes; letter keys select beads; Escape cancels.
- One visible focus style everywhere (3 px white ring with a dark halo).
- Text contrast is at least 7 : 1; interactive outlines at least 3 : 1.
- State changes are announced through polite live regions: bead placed, measurement result, case solved.
- The state is always also available as text (for example "0.71|0⟩ − 0.71|1⟩"), so the sphere and bars are not the only route to the information.
- Dialogs are native `<dialog>` elements with focus returned to the opener.
- Layout works from 320 px wide; no horizontal page scroll (only the loom box scrolls if a level is wider than the screen).
- `prefers-reduced-motion` removes sweeps and transitions.

## 11. Out of scope

Sound, accounts, level editor, more than three qubits, noise and mixed states (except the shrinking per-qubit arrows that show entanglement), classically controlled gates (teleportation uses the equivalent controlled-gate form and says so), light theme.
