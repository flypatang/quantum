// js/ui/circuit.js
// The loom: circuit editor (SPEC §6). Imports only ../gateinfo.js. Knows nothing about states, levels or the simulator.
//
// Choices where the spec left room (none change a name, shape, class or event):
// - The board (grid) is rebuilt after every change; palette, Undo and Clear persist. Focus is restored by position.
// - One keydown listener on host handles Escape, Ctrl+Z, letter shortcuts; slot and palette keys are handled in their helpers.
// - A "through" cell is occupied by the crossing op, so acting on it acts on that op (SPEC §6.5), and it blocks partner choice.
// - Connectors, the ORACLE box and the playhead are placed in CSS from custom properties (--col, --r0, --r1, --k) so the slot size stays in CSS only.
// - The drag ghost is appended to document.body with classes "ce-root ce-ghost" so its CSS stays under the .ce-root prefix.
// - Drags start on pointerdown and capture the pointer on the source element; the click that follows a real drag is suppressed.
// - No change event fires on creation; setCircuit emits reason 'set' unless silent.

import { GATE_INFO, assetUrl } from '../gateinfo.js';

const DRAG_PX = 6;
// A touch ghost is drawn this far above the finger so the finger does not hide it. Hit-testing uses the ghost centre.
const TOUCH_LIFT_PX = 56;
// A click after a moved drag is swallowed only this long (a trailing click on touch may not come at all).
const SUPPRESS_MS = 800;
const IDLE_TEXT = 'Pick a bead, then tap a slot. Or drag a bead onto the loom.';

/**
 * Builds the loom inside `host` (SPEC §6.1). Empties `host`, adds class `ce-root`.
 * @param {HTMLElement} host
 * @param {{numQubits: 1|2|3, columns: number, allowedGates: string[], circuit?: {ops: object[]}, wireLabels?: string[], startLabels?: string[]}} options
 * @returns {{getCircuit: () => object, setCircuit: (c: object, o?: {silent?: boolean}) => void, reset: () => void, undo: () => void, canUndo: () => boolean, setStartLabels: (l: string[] | null) => void, setCursor: (k: number | null) => void, focus: () => void, destroy: () => void}}
 */
export function createCircuitEditor(host, options) {
  const numQubits = options.numQubits;
  const columns = options.columns;
  const allowed = options.allowedGates.filter((id) => GATE_INFO[id] && GATE_INFO[id].arity > 0);
  const wireLabels = options.wireLabels ? options.wireLabels.slice() : ['q0', 'q1', 'q2'];
  let startLabels = options.startLabels ? options.startLabels.slice() : null;
  const ac = new AbortController();
  const sig = { signal: ac.signal };
  let dead = false;

  const st = {
    ops: (options.circuit && options.circuit.ops ? options.circuit.ops : []).map(cloneOp),
    history: [],
    armed: null, // gate id | 'erase' | null
    partner: null, // { gate, col, q, candidates, replaced }
    pos: { col: 0, q: 0 }, // roving focus position in the grid
    palIdx: 0, // roving index in the palette
    cursor: null,
    suppressClick: false,
    suppressUntil: 0,
    gesture: null,
  };

  // ---- DOM skeleton -------------------------------------------------------
  host.replaceChildren();
  host.classList.add('ce-root');

  const palette = el('div', 'ce-palette');
  palette.setAttribute('role', 'toolbar');
  palette.setAttribute('aria-label', 'Beads');
  const gateButtons = allowed.map((id) => {
    const info = GATE_INFO[id];
    const b = el('button', 'ce-gate');
    b.type = 'button';
    b.dataset.gate = id;
    b.setAttribute('aria-pressed', 'false');
    b.title = info.name;
    b.style.setProperty('--bead', `var(--c-${info.family})`);
    const img = tile(info.icon);
    const name = el('span', 'sr-only');
    name.textContent = info.name;
    b.append(img, name);
    return b;
  });
  const eraseButton = el('button', 'ce-tool');
  eraseButton.type = 'button';
  eraseButton.dataset.tool = 'erase';
  eraseButton.setAttribute('aria-pressed', 'false');
  eraseButton.title = 'Erase (E)';
  eraseButton.textContent = 'Erase';
  palette.append(...gateButtons, eraseButton);
  const paletteButtons = [...gateButtons, eraseButton];

  const actions = el('div', 'ce-actions');
  const undoButton = el('button', 'ce-undo');
  undoButton.type = 'button';
  undoButton.textContent = 'Undo';
  undoButton.title = 'Undo (Ctrl+Z)';
  const resetButton = el('button', 'ce-reset');
  resetButton.type = 'button';
  resetButton.textContent = 'Clear';
  actions.append(undoButton, resetButton);

  const board = el('div', 'ce-board');
  const grid = el('div', 'ce-grid');
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', 'Circuit');
  board.append(grid);

  const status = el('p', 'ce-status');
  const live = el('div', 'ce-live sr-only');
  live.setAttribute('aria-live', 'polite');
  host.append(palette, actions, board, status, live);

  let playhead = null;

  // ---- model helpers ------------------------------------------------------
  function wireName(q) {
    return wireLabels[q] || 'q' + q;
  }

  function opName(gate) {
    return gate === 'MEASURE' ? 'Measure' : GATE_INFO[gate].label;
  }

  function spanText(op) {
    if (op.qubits.length === 1) return wireName(op.qubits[0]);
    return `${wireName(op.qubits[0])} and ${wireName(op.qubits[1])}`;
  }

  function lockedText(op) {
    const what = op.gate === 'ORACLE' ? `Mystery box ${op.label || '?'}` : opName(op.gate);
    return `${what} on ${spanText(op)} is locked and cannot be changed.`;
  }

  function placedText(gate, qs, col) {
    const n = col + 1;
    if (qs.length === 1) return `${opName(gate)} placed on ${wireName(qs[0])}, column ${n}.`;
    if (gate === 'CNOT') return `CNOT placed: control ${wireName(qs[0])}, target ${wireName(qs[1])}, column ${n}.`;
    return `${opName(gate)} placed on ${wireName(qs[0])} and ${wireName(qs[1])}, column ${n}.`;
  }

  function roleOf(op, q) {
    if (op.gate === 'ORACLE') return 'box';
    if (op.qubits.length === 1) return 'single';
    if (!op.qubits.includes(q)) return 'through';
    if (op.gate === 'CNOT') return q === op.qubits[0] ? 'control' : 'target';
    return 'end';
  }

  /** map[col][q] = { op, role } or null. Spans are min..max of each op's qubits. */
  function buildMap() {
    const map = Array.from({ length: columns }, () => new Array(numQubits).fill(null));
    for (const op of st.ops) {
      if (!(op.col >= 0 && op.col < columns) || !op.qubits.length) continue;
      const lo = Math.min(...op.qubits);
      const hi = Math.max(...op.qubits);
      for (let q = lo; q <= hi && q < numQubits; q++) map[op.col][q] = { op, role: roleOf(op, q) };
    }
    return map;
  }

  function freeRange(map, col, lo, hi, ignore) {
    for (let q = lo; q <= hi; q++) {
      const c = map[col][q];
      if (c && c.op !== ignore) return false;
    }
    return true;
  }

  function placeOp(gate, qubits, col) {
    st.ops.push({ gate, qubits: qubits.slice(), col });
  }

  function removeOp(op) {
    const i = st.ops.indexOf(op);
    if (i >= 0) st.ops.splice(i, 1);
  }

  function pendingFor(col) {
    return st.cursor !== null && col >= st.cursor;
  }

  // ---- output -------------------------------------------------------------
  function say(msg) {
    status.textContent = msg;
    live.textContent = msg;
  }

  function emit(reason) {
    if (dead) return;
    const detail = {
      circuit: getCircuit(),
      gateCount: st.ops.filter((o) => o.locked !== true).length,
      reason,
    };
    host.dispatchEvent(new CustomEvent('circuit:change', { bubbles: true, detail }));
  }

  /**
   * Applies a mutation as one undoable step. Emits and re-renders only when the ops changed.
   * @param {string} reason
   * @param {() => void} mutate
   * @param {string} message
   */
  function commit(reason, mutate, message) {
    const before = st.ops.map(cloneOp);
    mutate();
    if (JSON.stringify(before) === JSON.stringify(st.ops)) {
      say('Nothing changed.');
      return false;
    }
    st.history.push(before);
    st.partner = null;
    render();
    say(message);
    emit(reason);
    return true;
  }

  // ---- rendering ----------------------------------------------------------
  function render() {
    const hadFocus = grid.contains(document.activeElement);
    const map = buildMap();
    grid.replaceChildren();
    grid.classList.toggle('ce-grid--starts', !!startLabels);

    for (let q = 0; q < numQubits; q++) {
      const row = el('div', 'ce-wire');
      row.dataset.qubit = String(q);
      const label = el('span', 'ce-wire-label');
      label.textContent = wireName(q);
      const start = el('span', 'ce-wire-start ket');
      start.textContent = startLabels && startLabels[q] ? startLabels[q] : '';
      row.append(label, start);
      for (let col = 0; col < columns; col++) row.append(makeSlot(col, q, map[col][q]));
      const end = el('span', 'ce-wire-end');
      end.setAttribute('aria-hidden', 'true');
      end.append(tile(GATE_INFO.MEASURE.icon));
      row.append(end);
      grid.append(row);
    }

    for (const op of st.ops) {
      if (!(op.col >= 0 && op.col < columns) || !op.qubits.length) continue;
      const lo = Math.min(...op.qubits);
      const hi = Math.max(...op.qubits);
      if (op.gate === 'ORACLE') {
        const box = el('div', 'ce-box');
        box.setAttribute('aria-hidden', 'true');
        box.textContent = op.label || '?';
        setVars(box, op.col, lo, hi);
        grid.append(box);
      } else if (op.qubits.length === 2) {
        const link = el('div', 'ce-link');
        link.setAttribute('aria-hidden', 'true');
        setVars(link, op.col, lo, hi);
        grid.append(link);
      }
    }

    playhead = el('div', 'ce-playhead');
    playhead.setAttribute('aria-hidden', 'true');
    playhead.hidden = st.cursor === null;
    if (st.cursor !== null) playhead.style.setProperty('--k', String(st.cursor));
    grid.append(playhead);

    if (hadFocus) focusSlot(st.pos.col, st.pos.q);
    syncActions();
  }

  function setVars(node, col, lo, hi) {
    node.dataset.col = String(col);
    node.style.setProperty('--col', String(col));
    node.style.setProperty('--r0', String(lo));
    node.style.setProperty('--r1', String(hi));
    node.classList.toggle('ce-col--pending', pendingFor(col));
  }

  function makeSlot(col, q, cell) {
    const b = el('button', 'ce-slot');
    b.type = 'button';
    b.dataset.col = String(col);
    b.dataset.qubit = String(q);
    b.tabIndex = col === st.pos.col && q === st.pos.q ? 0 : -1;
    const colNo = col + 1;
    const where = `${wireName(q)}, column ${colNo}`;

    if (!cell) {
      b.setAttribute('aria-label', `${where}, empty`);
    } else {
      const op = cell.op;
      const role = cell.role;
      const info = GATE_INFO[op.gate];
      b.classList.add('ce-slot--filled');
      b.dataset.gate = op.gate;
      b.dataset.role = role;
      b.style.setProperty('--bead', `var(--c-${info.family})`);
      let name;
      if (role === 'single') {
        b.append(tile(info.icon));
        name = info.name;
      } else if (role === 'control') {
        b.append(glyph('dot'));
        name = `${info.label} control, target on ${wireName(op.qubits[1])}`;
      } else if (role === 'target') {
        b.append(glyph('plus'));
        name = `${info.label} target, control on ${wireName(op.qubits[0])}`;
      } else if (role === 'end') {
        b.append(glyph(op.gate === 'SWAP' ? 'cross' : 'dot'));
        const other = op.qubits.find((x) => x !== q);
        name = `${info.label} end, other end on ${wireName(other)}`;
      } else if (role === 'through') {
        name = `${info.label} crosses here, not available`;
      } else {
        name = `mystery box ${op.label || '?'}`;
      }
      if (op.locked) {
        b.classList.add('ce-slot--locked');
        name += ', locked';
      }
      // Through cells belong to the crossing op: tap to remove, but they are not drag handles (SPEC §6.5)
    if (!op.locked && role !== 'box' && role !== 'through') b.classList.add('ce-draggable');
      b.setAttribute('aria-label', `${where}, ${name}`);
    }

    if (st.partner && col === st.partner.col && st.partner.candidates.includes(q)) {
      b.classList.add('ce-slot--candidate');
    }
    if (pendingFor(col)) b.classList.add('ce-col--pending');
    return b;
  }

  function syncActions() {
    undoButton.disabled = st.history.length === 0;
    resetButton.disabled = !st.ops.some((o) => !o.locked);
  }

  function syncPalette() {
    paletteButtons.forEach((b, i) => {
      const on = b.dataset.tool ? st.armed === 'erase' : st.armed === b.dataset.gate;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.classList.toggle('ce-gate--armed', on);
      b.tabIndex = i === st.palIdx ? 0 : -1;
    });
  }

  function setPos(col, q) {
    st.pos = { col, q };
    grid.querySelectorAll('.ce-slot').forEach((s) => {
      s.tabIndex = +s.dataset.col === col && +s.dataset.qubit === q ? 0 : -1;
    });
  }

  function slotEl(col, q) {
    return grid.querySelector(`.ce-slot[data-col="${col}"][data-qubit="${q}"]`);
  }

  function focusSlot(col, q) {
    setPos(col, q);
    const s = slotEl(col, q);
    if (s) s.focus();
  }

  // ---- actions ------------------------------------------------------------
  function arm(tool) {
    st.armed = tool;
    if (st.partner) {
      st.partner = null;
      render();
    }
    syncPalette();
    if (!tool) say('Deselected.');
    else if (tool === 'erase') say('Erase selected. Tap a bead to remove it.');
    else say(`${GATE_INFO[tool].name} selected. Tap a slot.`);
  }

  function cancelPartner() {
    if (!st.partner) return false;
    st.partner = null;
    render();
    say('Cancelled. Nothing changed.');
    return true;
  }

  /** Completes a two-qubit placement once both ends are known (single event). */
  function finishTwo(gate, q, w, col, replaced) {
    if (replaced && replaced.gate === gate && replaced.qubits[0] === q && replaced.qubits[1] === w) {
      say('Nothing changed.');
      return;
    }
    const msg = placedText(gate, [q, w], col) + (replaced ? ` Replaced ${opName(replaced.gate)}.` : '');
    commit(replaced ? 'replace' : 'place', () => {
      if (replaced) removeOp(replaced);
      placeOp(gate, [q, w], col);
    }, msg);
  }

  /**
   * The table in SPEC §6.5 for one cell. tool: gate id, 'erase', or null (nothing armed).
   * Does not consult partner selection; callers handle that.
   */
  function applyTool(col, q, tool) {
    const map = buildMap();
    const cell = map[col][q];
    if (cell && cell.op.locked) {
      say(lockedText(cell.op));
      return;
    }
    if (tool === null || tool === 'erase') {
      if (!cell) {
        say(tool ? 'Nothing to erase here.' : 'Pick a bead first, then tap a slot.');
        return;
      }
      const op = cell.op;
      commit('remove', () => removeOp(op), `Removed ${opName(op.gate)} from ${spanText(op)}, column ${col + 1}.`);
      return;
    }
    const info = GATE_INFO[tool];
    const replaced = cell ? cell.op : null;
    if (info.arity === 1) {
      if (replaced && replaced.gate === tool) {
        say(`${opName(tool)} is already on ${wireName(q)}, column ${col + 1}.`);
        return;
      }
      const msg = replaced
        ? `${opName(tool)} replaces ${opName(replaced.gate)} on ${wireName(q)}, column ${col + 1}.`
        : placedText(tool, [q], col);
      commit(replaced ? 'replace' : 'place', () => {
        if (replaced) removeOp(replaced);
        placeOp(tool, [q], col);
      }, msg);
      return;
    }
    // two-qubit: the tapped wire is qubits[0]
    const candidates = [];
    for (let w = 0; w < numQubits; w++) {
      if (w !== q && freeRange(map, col, Math.min(q, w), Math.max(q, w), replaced)) candidates.push(w);
    }
    if (candidates.length === 0) {
      say('No free thread for the other end in this column.');
      return;
    }
    if (candidates.length === 1) {
      finishTwo(tool, q, candidates[0], col, replaced);
      return;
    }
    st.partner = { gate: tool, col, q, candidates, replaced };
    const nearer = candidates.reduce((best, w) => (Math.abs(w - q) < Math.abs(best - q) ? w : best), candidates[0]);
    render();
    focusSlot(col, nearer);
    say('Choose the other thread.');
  }

  /** A slot was activated by click, tap or Enter/Space (SPEC §6.5 partner rules first). */
  function activate(col, q) {
    setPos(col, q);
    if (st.partner) {
      const p = st.partner;
      if (col === p.col && p.candidates.includes(q)) {
        st.partner = null;
        finishTwo(p.gate, p.q, q, col, p.replaced);
        return;
      }
      cancelPartner();
      return;
    }
    applyTool(col, q, st.armed);
  }

  function dropGate(col, q, gate) {
    st.partner = null;
    applyTool(col, q, gate);
  }

  function moveBead(op, col, q) {
    if (op.locked) return;
    const map = buildMap();
    if (op.qubits.length === 1) {
      if (col === op.col && q === op.qubits[0]) {
        say('Nothing changed.');
        return;
      }
      const dest = map[col][q];
      if (dest && dest.op.locked) {
        say(lockedText(dest.op));
        return;
      }
      const victim = dest && dest.op !== op ? dest.op : null;
      commit('move', () => {
        if (victim) removeOp(victim);
        op.col = col;
        op.qubits = [q];
      }, `${opName(op.gate)} moved to ${wireName(q)}, column ${col + 1}.`);
      return;
    }
    if (col === op.col) {
      say('Nothing changed.');
      return;
    }
    const lo = Math.min(...op.qubits);
    const hi = Math.max(...op.qubits);
    if (!freeRange(map, col, lo, hi, op)) {
      say('No room for that bead in that column.');
      return;
    }
    commit('move', () => {
      op.col = col;
    }, `${opName(op.gate)} moved to column ${col + 1}.`);
  }

  function removeBead(op) {
    if (op.locked) return;
    commit('remove', () => removeOp(op), `Removed ${opName(op.gate)} from ${spanText(op)}, column ${op.col + 1}.`);
  }

  function undo() {
    if (!st.history.length) {
      say('Nothing to undo.');
      return;
    }
    st.ops = st.history.pop();
    st.partner = null;
    render();
    say('Undone.');
    emit('undo');
  }

  function clearAll() {
    if (!st.ops.some((o) => !o.locked)) return;
    commit('reset', () => {
      st.ops = st.ops.filter((o) => o.locked);
    }, 'Cleared.');
  }

  // ---- pointer: palette and board -----------------------------------------
  function tile(icon) {
    const img = el('img', 'ce-tile');
    img.src = assetUrl(icon);
    img.alt = '';
    img.draggable = false;
    return img;
  }

  function glyph(kind) {
    const s = el('span', 'ce-glyph ce-glyph--' + kind);
    s.setAttribute('aria-hidden', 'true');
    return s;
  }

  function slotAt(x, y) {
    const n = document.elementFromPoint(x, y);
    const s = n && n.closest ? n.closest('.ce-slot') : null;
    return s && grid.contains(s) ? s : null;
  }

  function insideBoard(x, y) {
    const r = board.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }

  function setDrop(target) {
    const prev = grid.querySelector('.ce-slot--drop');
    if (prev && prev !== target) prev.classList.remove('ce-slot--drop');
    if (target) target.classList.add('ce-slot--drop');
  }

  function makeGhost(src) {
    const g = el('div', 'ce-root ce-ghost');
    g.setAttribute('aria-hidden', 'true');
    const info = GATE_INFO[src.kind === 'palette' ? src.gate : src.op.gate];
    g.style.setProperty('--bead', `var(--c-${info.family})`);
    if (info.arity === 1) g.append(tile(info.icon));
    else {
      const s = el('span', 'ce-ghost-label');
      s.textContent = info.label;
      g.append(s);
    }
    return g;
  }

  function beginGesture(e, target, src) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const g = { id: e.pointerId, x: e.clientX, y: e.clientY, el: target, src, moved: false, ghost: null, ac: new AbortController() };
    const o = { signal: g.ac.signal };
    target.addEventListener('pointermove', (ev) => onMove(ev, g), o);
    target.addEventListener('pointerup', (ev) => onUp(ev, g), o);
    target.addEventListener('pointercancel', () => endGesture(g), o);
    st.gesture = g;
  }

  function endGesture(g) {
    g.ac.abort();
    if (st.gesture === g) st.gesture = null;
    if (g.ghost) g.ghost.remove();
    g.ghost = null;
    setDrop(null);
  }

  function onMove(ev, g) {
    if (ev.pointerId !== g.id) return;
    if (!g.moved) {
      if (Math.hypot(ev.clientX - g.x, ev.clientY - g.y) <= DRAG_PX) return;
      g.moved = true;
      try {
        g.el.setPointerCapture(g.id);
      } catch (_) {
        // capture is an aid; the gesture still works without it
      }
      g.ghost = makeGhost(g.src);
      document.body.appendChild(g.ghost);
    }
    const at = dropPoint(ev);
    const w = g.ghost.offsetWidth / 2;
    const h = g.ghost.offsetHeight / 2;
    g.ghost.style.transform = `translate(${at.x - w}px, ${at.y - h}px)`;
    setDrop(slotAt(at.x, at.y));
  }

  /** Where the bead is: the ghost centre (touch: lifted above the finger), so hit-testing matches what is drawn. */
  function dropPoint(ev) {
    return { x: ev.clientX, y: ev.clientY - (ev.pointerType === 'touch' ? TOUCH_LIFT_PX : 0) };
  }

  function onUp(ev, g) {
    if (ev.pointerId !== g.id) return;
    const moved = g.moved;
    const at = dropPoint(ev);
    const hit = moved ? slotAt(at.x, at.y) : null;
    const inside = insideBoard(at.x, at.y);
    endGesture(g);
    if (!moved) return; // an ordinary click follows
    // The click that may trail a moved drag (mouse always, touch sometimes) must not act as a tap.
    st.suppressClick = true;
    st.suppressUntil = performance.now() + SUPPRESS_MS;
    const cell = hit ? { col: +hit.dataset.col, q: +hit.dataset.qubit } : null;
    if (g.src.kind === 'palette') {
      if (cell) dropGate(cell.col, cell.q, g.src.gate);
      return;
    }
    if (cell) moveBead(g.src.op, cell.col, cell.q);
    else if (!inside) removeBead(g.src.op);
  }

  /** True once for a click that trails a moved drag; a new press or the time limit cancels it. */
  function consumeSuppress() {
    const hit = st.suppressClick && performance.now() <= st.suppressUntil;
    st.suppressClick = false;
    return hit;
  }

  // A new press always ends any pending suppression, so a tap after a drag works.
  host.addEventListener('pointerdown', () => { st.suppressClick = false; }, { capture: true, ...sig });

  palette.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.ce-gate');
    if (b) beginGesture(e, b, { kind: 'palette', gate: b.dataset.gate });
  }, sig);

  grid.addEventListener('pointerdown', (e) => {
    const s = e.target.closest('.ce-slot');
    if (!s || !s.classList.contains('ce-draggable')) return;
    const cell = buildMap()[+s.dataset.col][+s.dataset.qubit];
    if (cell && !cell.op.locked) beginGesture(e, s, { kind: 'bead', op: cell.op });
  }, sig);

  palette.addEventListener('click', (e) => {
    if (consumeSuppress()) return;
    const b = e.target.closest('button');
    if (!b || !palette.contains(b)) return;
    if (b.dataset.tool === 'erase') arm(st.armed === 'erase' ? null : 'erase');
    else if (b.dataset.gate) arm(st.armed === b.dataset.gate ? null : b.dataset.gate);
  }, sig);

  grid.addEventListener('click', (e) => {
    if (consumeSuppress()) return;
    const s = e.target.closest('.ce-slot');
    if (s) activate(+s.dataset.col, +s.dataset.qubit);
  }, sig);

  undoButton.addEventListener('click', () => undo(), sig);
  resetButton.addEventListener('click', () => clearAll(), sig);

  palette.addEventListener('focusin', (e) => {
    const i = paletteButtons.indexOf(e.target);
    if (i >= 0) {
      st.palIdx = i;
      syncPalette();
    }
  }, sig);

  grid.addEventListener('focusin', (e) => {
    const s = e.target.closest ? e.target.closest('.ce-slot') : null;
    if (s) setPos(+s.dataset.col, +s.dataset.qubit);
  }, sig);

  // ---- keyboard -----------------------------------------------------------
  function paletteKey(e) {
    const n = paletteButtons.length;
    let i = st.palIdx;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') i = Math.min(n - 1, i + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') i = Math.max(0, i - 1);
    else if (e.key === 'Home') i = 0;
    else if (e.key === 'End') i = n - 1;
    else return false;
    e.preventDefault();
    st.palIdx = i;
    syncPalette();
    paletteButtons[i].focus();
    return true;
  }

  function gridKey(e, slot) {
    let col = +slot.dataset.col;
    let q = +slot.dataset.qubit;
    switch (e.key) {
      case 'ArrowLeft': col = Math.max(0, col - 1); break;
      case 'ArrowRight': col = Math.min(columns - 1, col + 1); break;
      case 'ArrowUp': q = Math.max(0, q - 1); break;
      case 'ArrowDown': q = Math.min(numQubits - 1, q + 1); break;
      case 'Home': col = 0; break;
      case 'End': col = columns - 1; break;
      case 'Delete':
      case 'Backspace':
        e.preventDefault();
        cancelPartner();
        applyTool(col, q, 'erase');
        return true;
      default:
        return false;
    }
    e.preventDefault();
    focusSlot(col, q);
    return true;
  }

  function onKey(e) {
    const t = e.target;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      undo();
      return;
    }
    if (e.key === 'Escape') {
      if (cancelPartner()) e.preventDefault();
      else if (st.armed) {
        e.preventDefault();
        arm(null);
      }
      return;
    }
    if (mod || e.altKey) return;
    if (palette.contains(t) && t.tagName === 'BUTTON' && paletteKey(e)) return;
    if (grid.contains(t) && t.classList.contains('ce-slot') && gridKey(e, t)) return;
    if (e.key.length === 1) {
      const k = e.key.toLowerCase();
      if (k === 'e') {
        arm(st.armed === 'erase' ? null : 'erase');
        return;
      }
      const id = allowed.find((g) => GATE_INFO[g].key === k);
      if (id) arm(st.armed === id ? null : id);
    }
  }

  host.addEventListener('keydown', onKey, sig);

  // ---- initial paint ------------------------------------------------------
  render();
  syncPalette();
  say(IDLE_TEXT);

  // ---- public API ---------------------------------------------------------
  function getCircuit() {
    return { numQubits, columns, ops: st.ops.map(cloneOp) };
  }

  return {
    getCircuit,

    setCircuit(circuit, opts) {
      st.ops = (circuit && circuit.ops ? circuit.ops : []).map(cloneOp);
      st.history = [];
      st.armed = null;
      st.partner = null;
      render();
      syncPalette();
      say(IDLE_TEXT);
      if (!opts || !opts.silent) emit('set');
    },

    reset() {
      clearAll();
    },

    undo() {
      undo();
    },

    canUndo() {
      return st.history.length > 0;
    },

    setStartLabels(labels) {
      startLabels = labels ? labels.slice() : null;
      grid.classList.toggle('ce-grid--starts', !!startLabels);
      grid.querySelectorAll('.ce-wire').forEach((w) => {
        const q = +w.dataset.qubit;
        w.querySelector('.ce-wire-start').textContent = startLabels && startLabels[q] ? startLabels[q] : '';
      });
    },

    setCursor(k) {
      st.cursor = k === null || k === undefined ? null : Math.max(0, Math.min(columns, Math.floor(k)));
      if (playhead) {
        playhead.hidden = st.cursor === null;
        if (st.cursor !== null) playhead.style.setProperty('--k', String(st.cursor));
      }
      grid.querySelectorAll('[data-col]').forEach((n) => {
        n.classList.toggle('ce-col--pending', pendingFor(+n.dataset.col));
      });
    },

    focus() {
      const b = paletteButtons[st.palIdx] || paletteButtons[0];
      if (b) b.focus();
    },

    destroy() {
      dead = true;
      ac.abort();
      if (st.gesture) endGesture(st.gesture);
      setDrop(null);
      host.replaceChildren();
      host.classList.remove('ce-root');
    },
  };
}

// ---- module helpers (no DOM at import time) ------------------------------

function el(tag, cls) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  return n;
}

/** Deep copy of one op; keeps only the SPEC §3.5 keys that are present. */
function cloneOp(op) {
  const out = { gate: op.gate, qubits: op.qubits.slice(), col: op.col };
  if (op.locked !== undefined) out.locked = op.locked;
  if (op.label !== undefined) out.label = op.label;
  return out;
}
