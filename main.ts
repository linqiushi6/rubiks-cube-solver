// Rubik's Cube solver for make.fun (rubiks-cube-solver-01-run-20261206).
//
// Herbert Kociemba's two-phase algorithm, implemented from scratch in plain
// JavaScript (no dependencies, stdlib only). Coordinates, move tables and
// pruning tables are built at start-up by breadth-first search from the
// solved state; the search itself is a depth-first two-phase search in the
// cubejs structure: phase 1 is iterated over its own depth d1, and for each
// subgroup state reached at depth d1, phase 2 is iterated over its own depth
// d2. A second, deeper pass revisits the longest solutions at phase-1 depth
// 13, stopping at the first improvement.
//
// Deterministic: the search is bounded by node counts only. It never reads
// the clock, the environment (other than the input/output directories), or
// any file outside /bot, /input, /output, /tmp as a source of variation, so
// two runs produce byte-identical output.
//
// Usage (as the kit's starter does):
//   MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
// Input:  /input/<id>/cube.txt, a 54-letter facelet string (Kociemba order
//         U, R, F, D, L, B). Output: /output/<id>/solution.txt, moves
//         whitespace-separated (U/R/F/D/L/B, 2 for half, ' for counter).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Cube model: cubie representation + facelet parsing (Kociemba order U,R,F,D,L,B).
// Move definitions are the standard quarter-turn cubie permutations for this
// facelet order (the same geometry every Kociemba-style solver uses).

const FACES = 'URFDLB';
const MOVE_NAMES = ['U', 'U2', "U'", 'R', 'R2', "R'", 'F', 'F2', "F'", 'D', 'D2', "D'", 'L', 'L2', "L'", 'B', 'B2', "B'"];

// corners URF,UFL,ULB,UBR,DFR,DLF,DBL,DRB ; edges UR,UF,UL,UB,DR,DF,DL,DB,FR,FL,BL,BR
const f = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [f('U', 9), f('R', 1), f('F', 3)], [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)], [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)], [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)], [f('D', 9), f('R', 9), f('B', 7)],
];
const EDGE_FACELET = [
  [f('U', 6), f('R', 2)], [f('U', 8), f('F', 2)], [f('U', 4), f('L', 2)], [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)], [f('D', 2), f('F', 8)], [f('D', 4), f('L', 8)], [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)], [f('F', 4), f('L', 6)], [f('B', 6), f('L', 4)], [f('B', 4), f('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// Six basic quarter turns, U R F D L B: {cp, co, ep, eo}.
// new_cp[to] = old_cp[m.cp[to]]; new_co[to] = (old_co[m.cp[to]] + m.co[to]) % 3 (edges % 2).
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

function SOLVED() {
  return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}

function applyBasic(st, b) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let to = 0; to < 8; to++) { const from = b.cp[to]; cp[to] = st.cp[from]; co[to] = (st.co[from] + b.co[to]) % 3; }
  for (let to = 0; to < 12; to++) { const from = b.ep[to]; ep[to] = st.ep[from]; eo[to] = (st.eo[from] + b.eo[to]) % 2; }
  return { cp, co, ep, eo };
}

// move m = face*3 + power (0 quarter, 1 half, 2 counter-quarter)
function apply_move(st, m) {
  const b = BASIC[(m / 3) | 0];
  const times = (m % 3) + 1;
  let s = st;
  for (let k = 0; k < times; k++) s = applyBasic(s, b);
  return s;
}

function is_solved(st) {
  for (let i = 0; i < 8; i++) if (st.cp[i] !== i || st.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (st.ep[i] !== i || st.eo[i] !== 0) return false;
  return true;
}


function solve_state_from_facelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const st = SOLVED();
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    st.cp[i] = j; st.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    let ori = 0;
    while (ori < 2 && s[EDGE_FACELET[i][ori]] !== 'U' && s[EDGE_FACELET[i][ori]] !== 'D' &&
      s[EDGE_FACELET[i][ori]] !== 'F' && s[EDGE_FACELET[i][ori]] !== 'B') ori++;
    // orientation: an edge is oriented if its U/D (or F/B for slice) facelet is on U/D (or F/B)
    // Simpler: follow the kit's rule via first facelet check below.
    const a = s[EDGE_FACELET[i][0]], b = s[EDGE_FACELET[i][1]];
    const pair = EDGE_COLOR.findIndex((ec) => (ec[0] === a && ec[1] === b) || (ec[0] === b && ec[1] === a));
    if (pair < 0 || seenE.has(pair)) return null;
    seenE.add(pair);
    st.ep[i] = pair;
    // orientation: 0 if the facelet in position 0 belongs to the edge's "primary" face
    // Primary faces: U/D for UR,UF,UL,UB,DR,DF,DL,DB; F/B for FR,FL,BL,BR is handled by
    // checking whether the U/D/F/B letter sits on the U/D (or F/B) side.
    const prim = EDGE_COLOR[pair];
    st.eo[i] = (a === prim[0]) ? 0 : 1;
  }
  return st;
}


// Kociemba coordinates + move tables + pruning tables (two-phase).
// Written from the published algorithm: coordinates are twist (corner orientation),
// flip (edge orientation), slice (E-slice edge positions), corner permutation,
// UD-edge permutation and E-slice permutation.

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const C = (n, k) => { // binomial
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
};

// ---------- coordinate encode / decode ----------
function twistIdx(co) { let v = 0; for (let i = 0; i < 7; i++) v = v * 3 + co[i]; return v; }
function twistToCo(idx) {
  const co = new Array(8).fill(0);
  let s = 0;
  for (let i = 6; i >= 0; i--) { co[i] = idx % 3; s += co[i]; idx = (idx / 3) | 0; }
  co[7] = (3 - (s % 3)) % 3;
  return co;
}
function flipIdx(eo) { let v = 0; for (let i = 0; i < 11; i++) v = v * 2 + eo[i]; return v; }
function flipToEo(idx) {
  const eo = new Array(12).fill(0);
  let s = 0;
  for (let i = 10; i >= 0; i--) { eo[i] = idx % 2; s += eo[i]; idx = (idx / 2) | 0; }
  eo[11] = s % 2;
  return eo;
}
// positions of the 4 E-slice edges (8,9,10,11) among the 12 edge slots,
// colex rank: for the set {s0<s1<s2<s3}, idx = C(s0,1)+C(s1,2)+C(s2,3)+C(s3,4).
// Solved cube (E edges in slots 8..11) has idx 494.
function sliceIdx(ep) {
  let idx = 0, k = 0;
  for (let i = 0; i < 12; i++) {
    if (ep[i] >= 8) { idx += C(i, k + 1); k++; }
  }
  return idx;
}
const GOAL_SLICE = 494;
function sliceToEp(idx) {
  const ep = new Array(12).fill(-1);
  let prev = 12;
  for (let k = 4; k >= 1; k--) {
    let i = prev - 1;
    while (i >= 0 && C(i, k) > idx) i--;
    ep[i] = 8 + (4 - k);
    idx -= C(i, k);
    prev = i;
  }
  // fill remaining slots with non-slice edges in order (values don't matter for the coordinate)
  let v = 0;
  for (let i = 0; i < 12; i++) if (ep[i] === -1) ep[i] = v++;
  return ep;
}
// permutation index (Lehmer code) for an array of distinct values 0..n-1
function permIdx(p) {
  const n = p.length;
  let idx = 0;
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) c++;
    idx += c * FACT[n - 1 - i];
  }
  return idx;
}
function idxToPerm(idx, n) {
  const p = new Array(n);
  const used = new Array(n).fill(false);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    let c = (idx / f) | 0;
    idx -= c * f;
    let v = -1;
    for (let k = 0; k < n; k++) if (!used[k]) { if (c === 0) { v = k; break; } c--; }
    p[i] = v; used[v] = true;
  }
  return p;
}
// UD-edge permutation coordinate: permutation of the 8 UD edges (0..7) in slots 0..7
function edgeIdx(ep) { return permIdx(ep.slice(0, 8)); }
// E-slice permutation coordinate: permutation of the 4 E edges (8..11) in slots 8..11
function slicePermIdx(ep) { return permIdx(ep.slice(8).map((v) => v - 8)); }

function coordsOf(st) {
  return {
    twist: twistIdx(st.co),
    flip: flipIdx(st.eo),
    slice: sliceIdx(st.ep),
    corn: permIdx(st.cp),
    edge: edgeIdx(st.ep),
    slicePerm: slicePermIdx(st.ep),
  };
}

// ---------- move tables ----------
// PHASE2_MOVES: indices into the 18 moves allowed in phase 2 (U,D all powers; R,L,F,B half only)
const PHASE2_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 16, 7];
// (U,U2,U',D,D2,D',R2,L2,F2,B2) as move numbers
const PHASE2_MOVE_NUM = [0, 1, 2, 9, 10, 11, 4, 13, 16, 7];

function buildTwistMove() {
  const t = new Uint16Array(2187 * 18);
  for (let idx = 0; idx < 2187; idx++) {
    const co = twistToCo(idx);
    for (let m = 0; m < 18; m++) {
      const b = BASIC[(m / 3) | 0];
      const times = (m % 3) + 1;
      let c = co;
      for (let k = 0; k < times; k++) {
        const nc = new Array(8);
        for (let to = 0; to < 8; to++) nc[to] = (c[b.cp[to]] + b.co[to]) % 3;
        c = nc;
      }
      t[idx * 18 + m] = twistIdx(c);
    }
  }
  return t;
}
function buildFlipMove() {
  const t = new Uint16Array(2048 * 18);
  for (let idx = 0; idx < 2048; idx++) {
    const eo = flipToEo(idx);
    for (let m = 0; m < 18; m++) {
      const b = BASIC[(m / 3) | 0];
      const times = (m % 3) + 1;
      let e = eo;
      for (let k = 0; k < times; k++) {
        const ne = new Array(12);
        for (let to = 0; to < 12; to++) ne[to] = (e[b.ep[to]] + b.eo[to]) % 2;
        e = ne;
      }
      t[idx * 18 + m] = flipIdx(e);
    }
  }
  return t;
}
function buildSliceMove() {
  const t = new Uint16Array(495 * 18);
  for (let idx = 0; idx < 495; idx++) {
    const ep = sliceToEp(idx);
    for (let m = 0; m < 18; m++) {
      const b = BASIC[(m / 3) | 0];
      const times = (m % 3) + 1;
      let e = ep;
      for (let k = 0; k < times; k++) {
        const ne = new Array(12);
        for (let to = 0; to < 12; to++) ne[to] = e[b.ep[to]];
        e = ne;
      }
      t[idx * 18 + m] = sliceIdx(e);
    }
  }
  return t;
}
function buildCornMoveP2() {
  // corner permutation under the 10 phase-2 moves only (10-wide table)
  const t = new Uint16Array(40320 * 10);
  for (let idx = 0; idx < 40320; idx++) {
    const cp = idxToPerm(idx, 8);
    for (let j = 0; j < 10; j++) {
      const m = PHASE2_MOVE_NUM[j];
      const b = BASIC[(m / 3) | 0];
      const times = (m % 3) + 1;
      let c = cp;
      for (let k = 0; k < times; k++) {
        const nc = new Array(8);
        for (let to = 0; to < 8; to++) nc[to] = c[b.cp[to]];
        c = nc;
      }
      t[idx * 10 + j] = permIdx(c);
    }
  }
  return t;
}
function buildEdgeMove() {
  // only phase-2 moves are meaningful for the UD-edge coordinate
  const t = new Uint16Array(40320 * 10);
  for (let idx = 0; idx < 40320; idx++) {
    const ep8 = idxToPerm(idx, 8);
    const ep = [...ep8, 8, 9, 10, 11];
    for (let j = 0; j < 10; j++) {
      const m = PHASE2_MOVE_NUM[j];
      const b = BASIC[(m / 3) | 0];
      const times = (m % 3) + 1;
      let e = ep;
      for (let k = 0; k < times; k++) {
        const ne = new Array(12);
        for (let to = 0; to < 12; to++) ne[to] = e[b.ep[to]];
        e = ne;
      }
      t[idx * 10 + j] = permIdx(e.slice(0, 8));
    }
  }
  return t;
}
function buildSlicePermMove() {
  const t = new Uint8Array(24 * 10);
  for (let idx = 0; idx < 24; idx++) {
    const sp = idxToPerm(idx, 4).map((v) => v + 8);
    const ep = [0, 1, 2, 3, 4, 5, 6, 7, ...sp];
    for (let j = 0; j < 10; j++) {
      const m = PHASE2_MOVE_NUM[j];
      const b = BASIC[(m / 3) | 0];
      const times = (m % 3) + 1;
      let e = ep;
      for (let k = 0; k < times; k++) {
        const ne = new Array(12);
        for (let to = 0; to < 12; to++) ne[to] = e[b.ep[to]];
        e = ne;
      }
      t[idx * 10 + j] = permIdx(e.slice(8).map((v) => v - 8));
    }
  }
  return t;
}

// ---------- pruning tables (BFS from solved) ----------
function bfsPrune(n1, n2, moveTable, moves, stride, start) {
  // state = a*n2 + b; moveTable indexed [a*stride + m] -> a', second coord via moveTable2.
  // start is the solved state's coordinate (phase 1: slice of solved is 494, not 0).
  const N = n1 * n2;
  const prun = new Uint8Array(N).fill(255);
  const queue = new Int32Array(N);
  prun[start] = 0;
  queue[0] = start;
  let head = 0, tail = 1;
  while (head < tail) {
    const s = queue[head++];
    const d = prun[s];
    const a = (s / n2) | 0, b = s % n2;
    for (let j = 0; j < moves.length; j++) {
      const m = moves[j];
      const na = moveTable[0][a * stride + m];
      const nb = moveTable[1][b * stride + m];
      const ns = na * n2 + nb;
      if (prun[ns] === 255) { prun[ns] = d + 1; queue[tail++] = ns; }
    }
  }
  return prun;
}

function buildTables() {
  const twistMove = buildTwistMove();
  const flipMove = buildFlipMove();
  const sliceMove = buildSliceMove();
  const cornMoveP2 = buildCornMoveP2();
  const edgeMove = buildEdgeMove();
  const slicePermMove = buildSlicePermMove();
  // phase 1: (flip,slice) and (twist,slice), 18 moves; solved slice is GOAL_SLICE (494)
  const all18 = [...Array(18).keys()];
  const flipSlicePrun = bfsPrune(2048, 495, [flipMove, sliceMove], all18, 18, GOAL_SLICE);
  const twistSlicePrun = bfsPrune(2187, 495, [twistMove, sliceMove], all18, 18, GOAL_SLICE);
  // phase 2: (corn,slicePerm) and (edge,slicePerm), 10 phase-2 moves (10-wide tables); solved is (0,0)
  const p2 = [...Array(10).keys()];
  const cornSlicePrun = bfsPrune(40320, 24, [cornMoveP2, slicePermMove], p2, 10, 0);
  const edgeSlicePrun = bfsPrune(40320, 24, [edgeMove, slicePermMove], p2, 10, 0);
  return { twistMove, flipMove, sliceMove, cornMoveP2, edgeMove, slicePermMove, flipSlicePrun, twistSlicePrun, cornSlicePrun, edgeSlicePrun };
}

// Two-phase search (Kociemba), following the cubejs structure used by the kit's
// house baseline: phase 1 is iterated over its own depth d1 (never over the total
// depth), and for each G1 state reached at depth d1, phase 2 is iterated over its
// own depth d2. The search keeps the shortest solution found within a node budget.
// Deterministic: node counts only, never the wall clock.

const OPP = [3, 4, 5, 0, 1, 2]; // opposite face of U,R,F,D,L,B
const IN_MOVES2 = new Uint8Array(18);
for (const m of PHASE2_MOVE_NUM) IN_MOVES2[m] = 1;

function createSolver(T) {
  const twistMove = T.twistMove, flipMove = T.flipMove, sliceMove = T.sliceMove;
  const cornMove = T.cornMoveP2, edgeMove = T.edgeMove, spMove = T.slicePermMove;
  const fsPrun = T.flipSlicePrun, tsPrun = T.twistSlicePrun;
  const csPrun = T.cornSlicePrun, esPrun = T.edgeSlicePrun;

  let spent = 0;
  let nodeLimit = Infinity;
  let stop = false;
  let best = null;      // best move array found
  let bestLen = Infinity;
  let firstFlag = false;

  const dist1 = (flip, twist, slice) => {
    const a = fsPrun[flip * 495 + slice];
    const b = tsPrun[twist * 495 + slice];
    return a > b ? a : b;
  };
  const dist2 = (corn, edge, sp) => {
    const a = csPrun[corn * 24 + sp];
    const b = esPrun[edge * 24 + sp];
    return a > b ? a : b;
  };

  // phase-2 DFS to exactly `togo` moves. path[depth..] holds the moves.
  // Returns true and leaves the solution in path[0..depth+togo) when solved.
  function phase2(depth, togo, corn, edge, sp, last, path) {
    if (++spent > nodeLimit) { stop = true; return false; }
    if (togo === 0) return corn === 0 && edge === 0 && sp === 0;
    if (dist2(corn, edge, sp) > togo) return false;
    for (let j = 0; j < 10; j++) {
      const m = PHASE2_MOVE_NUM[j];
      const face = (m / 3) | 0;
      if (face === last) continue;
      if (OPP[face] === last && face > last) continue;
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, cornMove[corn * 10 + j], edgeMove[edge * 10 + j], spMove[sp * 10 + j], face, path)) return true;
      if (stop) return false;
    }
    return false;
  }

  // Run phase 2 from the G1 state reached by path[0..d1). Tries d2 from its lower
  // bound upward while the total stays below the best solution so far.
  function startPhase2(d1, startCube, path) {
    let st = startCube;
    for (let i = 0; i < d1; i++) st = apply_move(st, path[i]);
    const corn = permIdx(st.cp);
    const edge = edgeIdx(st.ep);
    const sp = slicePermIdx(st.ep);
    const last = d1 === 0 ? -1 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(corn, edge, sp);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, corn, edge, sp, last, path)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        if (firstFlag) stop = true;
        return;
      }
      if (stop) return;
    }
  }

  // phase-1 DFS to exactly `togo` more moves.
  function phase1(depth, togo, twist, flip, slice, last, startCube, path) {
    if (++spent > nodeLimit) { stop = true; return; }
    if (togo === 0) {
      // in G1? and last phase-1 move not itself a phase-2 move (that G1 state was
      // already reachable one step earlier, so phase 2 from there covers it).
      if (dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) {
        startPhase2(depth, startCube, path);
      }
      return;
    }
    if (dist1(flip, twist, slice) > togo) return;
    for (let m = 0; m < 18; m++) {
      const face = (m / 3) | 0;
      if (face === last) continue;
      if (OPP[face] === last && face > last) continue;
      path[depth] = m;
      phase1(depth + 1, togo - 1, twistMove[twist * 18 + m], flipMove[flip * 18 + m], sliceMove[slice * 18 + m], face, startCube, path);
      if (stop) return;
    }
  }

  // Solve one cube. Returns {moves, nodes} with the shortest solution found
  // within maxLen moves and nodeBudget nodes (moves null when none fits).
  // maxD1 caps the phase-1 depth: the phase-1 tree grows ~13x per level, so
  // depths beyond ~12 cost far more than the shorter phase-2 solutions they
  // could enable are worth. startD1 / initialBest let a later pass continue
  // from a deeper phase-1 depth without redoing the shallower ones.
  function solve(startCube, maxLen, nodeBudget, maxD1 = 12, startD1 = 0, initialBest = null, first = false) {
    spent = 0;
    nodeLimit = nodeBudget;
    stop = false;
    firstFlag = first;
    best = initialBest ? initialBest.slice() : null;
    bestLen = initialBest ? initialBest.length : maxLen + 1;
    const start = coordsOf(startCube);
    const path = new Int8Array(64);
    for (let d1 = startD1; d1 < bestLen && d1 <= maxD1 && !stop; d1++) {
      phase1(0, d1, start.twist, start.flip, start.slice, -1, startCube, path);
    }
    return { moves: best, nodes: Math.min(spent, nodeBudget) };
  }

  return { solve };
}

// ---------------------------------------------------------------- driver
const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const MAX_LEN = 22;
// Global node budget for the whole run: bounds total work (and therefore
// wall time) on any machine, since the search counts nodes, never the clock.
const GLOBAL_NODE_BUDGET = 320000000;
const PASS1_PER_CUBE = 45000000;
const PASS2_PER_CUBE = 100000000;

const T = buildTables();
const solver = createSolver(T);
const ids = readdirSync(I).sort();
const cubes = [];
for (const id of ids) {
  const text = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const st = solve_state_from_facelets(text);
  cubes.push({ id, st, best: null });
}
let spentTotal = 0;
const budgetLeft = () => GLOBAL_NODE_BUDGET - spentTotal;

// Pass 1: every cube, phase-1 depth up to 12 (the best it can prove there).
for (const c of cubes) {
  if (!c.st) continue;
  const b = Math.min(PASS1_PER_CUBE, Math.max(0, budgetLeft()));
  if (b <= 0) break;
  const r = solver.solve(c.st, MAX_LEN, b, 12, 0, null);
  spentTotal += r.nodes;
  c.best = r.moves;
}
// Pass 2: the longest solutions get one deeper phase-1 depth (13), stopping
// at the first improvement, while the global budget allows.
const worst = cubes.filter((c) => c.best && c.best.length >= 21).sort((a, b) => b.best.length - a.best.length);
for (const c of worst) {
  const b = Math.min(PASS2_PER_CUBE, Math.max(0, budgetLeft()));
  if (b <= 0) break;
  const r = solver.solve(c.st, MAX_LEN, b, 13, 13, c.best, true);
  spentTotal += r.nodes;
  if (r.moves && r.moves.length < c.best.length) c.best = r.moves;
}
for (const c of cubes) {
  mkdirSync(join(O, c.id), { recursive: true });
  writeFileSync(join(O, c.id, 'solution.txt'), (c.best ?? []).map((m) => MOVE_NAMES[m]).join(' ') + '\n');
}
