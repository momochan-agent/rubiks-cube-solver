// Rubik's cube solver core — my own implementation of Kociemba's two-phase
// algorithm and its optimal-search extension. Written from the published
// algorithm (coordinates, move tables, pruning tables); the cubie move data
// matches the competition checker's cube model (Kociemba facelet order).
// No third-party code is imported.

// ---------------------------------------------------------------- cube model
const FACES = 'URFDLB';

// The six face turns as cubie permutations/orientation deltas.
// Corners URF,UFL,ULB,UBR,DFR,DLF,DBL,DRB; edges UR,UF,UL,UB,DR,DF,DL,DB,FR,FL,BL,BR.
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // U
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // R
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] }, // F
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // D
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // L
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] }, // B
];

function newCube() {
  return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}
function cloneCube(c) {
  return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() };
}
// Apply one basic face turn (0..5) to cube c, in place.
function turnFace(c, face) {
  const m = BASIC[face];
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) { cp[i] = c.cp[m.cp[i]]; co[i] = (c.co[m.cp[i]] + m.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { ep[i] = c.ep[m.ep[i]]; eo[i] = (c.eo[m.ep[i]] + m.eo[i]) % 2; }
  c.cp = cp; c.co = co; c.ep = ep; c.eo = eo;
  return c;
}
// Apply move number m (face*3+power; power 0 quarter, 1 half, 2 counter-quarter).
function turnMove(c, m) {
  const f = (m / 3) | 0, p = m % 3;
  for (let k = 0; k <= p; k++) turnFace(c, f);
  return c;
}
function isSolved(c) {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

const fIdx = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [fIdx('U', 9), fIdx('R', 1), fIdx('F', 3)], [fIdx('U', 7), fIdx('F', 1), fIdx('L', 3)],
  [fIdx('U', 1), fIdx('L', 1), fIdx('B', 3)], [fIdx('U', 3), fIdx('B', 1), fIdx('R', 3)],
  [fIdx('D', 3), fIdx('F', 9), fIdx('R', 7)], [fIdx('D', 1), fIdx('L', 9), fIdx('F', 7)],
  [fIdx('D', 7), fIdx('B', 9), fIdx('L', 7)], [fIdx('D', 9), fIdx('R', 9), fIdx('B', 7)],
];
const EDGE_FACELET = [
  [fIdx('U', 6), fIdx('R', 2)], [fIdx('U', 8), fIdx('F', 2)], [fIdx('U', 4), fIdx('L', 2)], [fIdx('U', 2), fIdx('B', 2)],
  [fIdx('D', 6), fIdx('R', 8)], [fIdx('D', 2), fIdx('F', 8)], [fIdx('D', 4), fIdx('L', 8)], [fIdx('D', 8), fIdx('B', 8)],
  [fIdx('F', 6), fIdx('R', 4)], [fIdx('F', 4), fIdx('L', 6)], [fIdx('B', 6), fIdx('L', 4)], [fIdx('B', 4), fIdx('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

function toFacelets(c) {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  return out.join('');
}

function fromFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = newCube();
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
    c.cp[i] = j; c.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]], b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j; c.eo[i] = o;
  }
  if (toFacelets(c) !== s) return null;
  return c;
}

function invertMoves(moves) {
  return moves.slice().reverse().map((m) => { const f = (m / 3) | 0, p = m % 3; return f * 3 + (p === 0 ? 2 : p === 2 ? 0 : 1); });
}

// Inverse of a cubie state: invert the permutations, negate the orientations.
function inverseCube(c) {
  const inv = newCube();
  for (let i = 0; i < 8; i++) { inv.cp[c.cp[i]] = i; inv.co[c.cp[i]] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { inv.ep[c.ep[i]] = i; inv.eo[c.ep[i]] = (2 - c.eo[i]) % 2; }
  return inv;
}

const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
function parseMoves(text) {
  const out = [];
  for (const tok of text.split(/\s+/)) {
    if (tok === '') continue;
    const m = /^([URFDLB])([2']?)$/.exec(tok);
    if (m === null) return null;
    out.push(FACES.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
}

// ---------------------------------------------------------------- coordinates
const Cnk = (n, k) => {
  if (k < 0 || k > n) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i > n - k; i--, j++) { s *= i; s /= j; }
  return s;
};
const factorial = (n) => { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };

// Index of a cubie subset (corners start..end or edges start..end) in a cube.
// The index packs a combination part (which positions hold the subset) and a
// permutation part (their order), ranked with the rotate method.
function subsetIndex(corners, start, end, fromEnd) {
  const k = end - start;            // subset size minus one
  const maxAll = corners ? 7 : 11;
  const maxB = factorial(k + 1);
  const name = corners ? 'cp' : 'ep';
  const our = new Array(k + 1);
  return {
    size: Cnk(maxAll + 1, k + 1) * maxB,
    get(cube) {
      const perm = cube[name];
      for (let i = 0; i <= k; i++) our[i] = -1;
      let a = 0, b = 0, x = 0;
      if (fromEnd) {
        for (let j = maxAll; j >= 0; j--) {
          if (start <= perm[j] && perm[j] <= end) { a += Cnk(maxAll - j, x + 1); our[k - x] = perm[j]; x++; }
        }
      } else {
        for (let j = 0; j <= maxAll; j++) {
          if (start <= perm[j] && perm[j] <= end) { a += Cnk(j, x + 1); our[x] = perm[j]; x++; }
        }
      }
      for (let j = k; j >= 0; j--) {
        let r = 0;
        while (our[j] !== start + j) {
          const t = our[0];
          for (let i = 0; i < j; i++) our[i] = our[i + 1];
          our[j] = t;
          r++;
        }
        b = (j + 1) * b + r;
      }
      return a * maxB + b;
    },
    set(cube, index) {
      for (let i = 0; i <= k; i++) our[i] = i + start;
      let b = index % maxB;
      let a = (index / maxB) | 0;
      const perm = cube[name];
      for (let i = 0; i <= maxAll; i++) perm[i] = -1;
      for (let j = 1; j <= k; j++) {
        let r = b % (j + 1);
        b = (b / (j + 1)) | 0;
        while (r-- > 0) {
          const t = our[j];
          for (let i = j; i > 0; i--) our[i] = our[i - 1];
          our[0] = t;
        }
      }
      let x = k;
      if (fromEnd) {
        for (let j = 0; j <= maxAll; j++) {
          const cn = Cnk(maxAll - j, x + 1);
          if (a >= cn) { perm[j] = our[k - x]; a -= cn; x--; }
        }
      } else {
        for (let j = maxAll; j >= 0; j--) {
          const cn = Cnk(j, x + 1);
          if (a >= cn) { perm[j] = our[x]; a -= cn; x--; }
        }
      }
      return cube;
    },
  };
}

const twistCoord = {
  size: 2187,
  get(c) { let v = 0; for (let i = 0; i <= 6; i++) v = 3 * v + c.co[i]; return v; },
  set(c, v) {
    let parity = 0;
    for (let i = 6; i >= 0; i--) { const o = v % 3; v = (v / 3) | 0; c.co[i] = o; parity += o; }
    c.co[7] = (3 - (parity % 3)) % 3;
    return c;
  },
};
const flipCoord = {
  size: 2048,
  get(c) { let v = 0; for (let i = 0; i <= 10; i++) v = 2 * v + c.eo[i]; return v; },
  set(c, v) {
    let parity = 0;
    for (let i = 10; i >= 0; i--) { const o = v % 2; v = (v / 2) | 0; c.eo[i] = o; parity += o; }
    c.eo[11] = (2 - (parity % 2)) % 2;
    return c;
  },
};

const COORDS = {
  twist: twistCoord,
  flip: flipCoord,
  FRtoBR: subsetIndex(false, 8, 11, true),   // 11880
  URFtoDLF: subsetIndex(true, 0, 5),          // 20160
  URtoDF: subsetIndex(false, 0, 5),           // 20160
  URtoUL: subsetIndex(false, 0, 2),           // 1320
  UBtoDF: subsetIndex(false, 3, 5),           // 1320
};

function cornerParity(c) {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (c.cp[j] > c.cp[i]) s++;
  return s % 2;
}

// ---------------------------------------------------------------- tables
const N = {
  TWIST: 2187, FLIP: 2048, FRtoBR: 11880, SLICE1: 495, SLICE2: 24,
  URFtoDLF: 20160, URtoDF: 20160, URtoUL: 1320, UBtoDF: 1320, PARITY: 2,
};

function buildMoveTable(corners, coord, sizeOverride) {
  const size = sizeOverride ?? COORDS[coord].size;
  const table = new Int32Array(size * 18);
  const cube = newCube();
  const apply = corners
    ? (c, f) => { const m = BASIC[f]; const cp = new Array(8), co = new Array(8); for (let i = 0; i < 8; i++) { cp[i] = c.cp[m.cp[i]]; co[i] = (c.co[m.cp[i]] + m.co[i]) % 3; } c.cp = cp; c.co = co; }
    : (c, f) => { const m = BASIC[f]; const ep = new Array(12), eo = new Array(12); for (let i = 0; i < 12; i++) { ep[i] = c.ep[m.ep[i]]; eo[i] = (c.eo[m.ep[i]] + m.eo[i]) % 2; } c.ep = ep; c.eo = eo; };
  for (let i = 0; i < size; i++) {
    COORDS[coord].set(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) { apply(cube, j); table[i * 18 + j * 3 + k] = COORDS[coord].get(cube); }
      apply(cube, j);
    }
  }
  return table;
}

// BFS pruning table over `size` states; `next(i, m)` gives the successor.
function buildPruningTable(size, moves, next) {
  const table = new Int8Array(size).fill(-1);
  table[0] = 0;
  const queue = new Int32Array(size);
  let head = 0, tail = 0;
  queue[tail++] = 0;
  while (head < tail) {
    const i = queue[head++];
    const d = table[i] + 1;
    for (let k = 0; k < moves.length; k++) {
      const j = next(i, moves[k]);
      if (table[j] < 0) { table[j] = d; queue[tail++] = j; }
    }
  }
  return table;
}

const ALL18 = Array.from({ length: 18 }, (_, m) => m);
/** Phase 2 moves: U, U2, U', R2, F2, D, D2, D', L2, B2. */
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const PARITY_MOVE = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];

function buildTables() {
  const T = {};
  T.twist = buildMoveTable(true, 'twist');
  T.flip = buildMoveTable(false, 'flip');
  T.FRtoBR = buildMoveTable(false, 'FRtoBR');
  T.URFtoDLF = buildMoveTable(true, 'URFtoDLF');
  // URtoDF: only the 20,160 in-H values are ever queried (phase 2 keeps the
  // cube in H, and the merge only produces those); building the full 665,280
  // range would waste most of the table-build time.
  T.URtoDF = buildMoveTable(false, 'URtoDF', 20160);
  T.URtoUL = buildMoveTable(false, 'URtoUL');
  T.UBtoDF = buildMoveTable(false, 'UBtoDF');
  // merge: URtoDF from URtoUL + UBtoDF (cubejs's trick, avoids a big table build).
  T.merge = new Int32Array(336 * 336);
  const a = newCube(), b = newCube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      COORDS.URtoUL.set(a, x);
      COORDS.UBtoDF.set(b, y);
      let bad = false;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) { bad = true; break; }
          b.ep[i] = a.ep[i];
        }
      }
      T.merge[x * 336 + y] = bad ? -1 : COORDS.URtoDF.get(b);
    }
  }
  const S1 = N.SLICE1;
  T.sliceTwist = buildPruningTable(S1 * N.TWIST, ALL18, (i, m) => {
    const slice = i % S1, twist = (i / S1) | 0;
    return T.twist[twist * 18 + m] * S1 + ((T.FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  T.sliceFlip = buildPruningTable(S1 * N.FLIP, ALL18, (i, m) => {
    const slice = i % S1, flip = (i / S1) | 0;
    return T.flip[flip * 18 + m] * S1 + ((T.FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  const S2 = N.SLICE2;
  T.sliceURFtoDLFParity = buildPruningTable(S2 * N.URFtoDLF * 2, MOVES2, (i, m) => {
    const parity = i % 2, slice = ((i / 2) | 0) % S2, c = (i / 2 / S2) | 0;
    return (T.URFtoDLF[c * 18 + m] * S2 + T.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  T.sliceURtoDFParity = buildPruningTable(S2 * N.URtoDF * 2, MOVES2, (i, m) => {
    const parity = i % 2, slice = ((i / 2) | 0) % S2, c = (i / 2 / S2) | 0;
    return (T.URtoDF[c * 18 + m] * S2 + T.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  return T;
}

// Solver: fast two-phase incumbent + optimal search, both node-budgeted
// (deterministic: the same node budget always yields the same bytes).
//
// Optimal search: for each phase-1 length d1 (from the phase-1 distance up
// to 12), enumerate the phase-1 tree once; at every subgroup-H node, find
// the shortest phase-2 completion (iterative deepening from the phase-2
// lower bound) and keep the shortest total found. Enumerating phase 1 once
// per d1 instead of once per (total, d1) pair is what makes this affordable:
// phase-1 enumeration is ~99% of the work, phase 2 is negligible.


const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

function buildNext(moves) {
  const out = [];
  for (let last = 0; last < 7; last++) {
    const arr = [];
    for (const m of moves) {
      const f = (m / 3) | 0;
      if (last === 6 || (f !== last && f !== last - 3)) arr.push(m);
    }
    out.push(Int8Array.from(arr));
  }
  return out;
}
const NEXT1 = buildNext(Array.from({ length: 18 }, (_, m) => m));
const NEXT2 = buildNext(MOVES2);


function makeSolver(T) {
  const S1 = N.SLICE1, S2 = N.SLICE2;
  const dist1 = (flip, twist, slice) =>
    Math.max(T.sliceFlip[S1 * flip + slice], T.sliceTwist[S1 * twist + slice]);
  const dist2 = (urtodf, urftodlf, frtobr, parity) =>
    Math.max(
      T.sliceURtoDFParity[(S2 * urtodf + frtobr) * 2 + parity],
      T.sliceURFtoDLFParity[(S2 * urftodlf + frtobr) * 2 + parity],
    );

  function startCoords(cube) {
    const flip = COORDS.flip.get(cube);
    const twist = COORDS.twist.get(cube);
    const frtobr = COORDS.FRtoBR.get(cube);
    return {
      flip, twist, slice: (frtobr / 24) | 0, frtobr,
      urftodlf: COORDS.URFtoDLF.get(cube),
      urtoul: COORDS.URtoUL.get(cube),
      ubtodf: COORDS.UBtoDF.get(cube),
      parity: cornerParity(cube),
    };
  }

  function phase2Start(sc, path, d) {
    let urftodlf = sc.urftodlf, frtobr = sc.frtobr, parity = sc.parity;
    let urtoul = sc.urtoul, ubtodf = sc.ubtodf;
    for (let i = 0; i < d; i++) {
      const m = path[i];
      urftodlf = T.URFtoDLF[urftodlf * 18 + m];
      frtobr = T.FRtoBR[frtobr * 18 + m];
      parity = PARITY_MOVE[parity][m];
      urtoul = T.URtoUL[urtoul * 18 + m];
      ubtodf = T.UBtoDF[ubtodf * 18 + m];
    }
    return { urtodf: T.merge[urtoul * 336 + ubtodf], urftodlf, frtobr, parity };
  }

  // Fast two-phase: first solution of length <= maxLen (baseline behaviour).
  function twoPhaseFirst(sc, maxLen, nodeBudget) {
    const path = new Int8Array(64);
    let spent = 0, stop = false, found = null;
    function phase2(depth, togo, urtodf, urftodlf, frtobr, parity, last) {
      if (++spent > nodeBudget) { stop = true; return false; }
      if (togo === 0) return dist2(urtodf, urftodlf, frtobr, parity) === 0;
      if (dist2(urtodf, urftodlf, frtobr, parity) > togo) return false;
      const next = NEXT2[last];
      for (let k = 0; k < next.length; k++) {
        const m = next[k];
        path[depth] = m;
        if (phase2(depth + 1, togo - 1, T.URtoDF[urtodf * 18 + m], T.URFtoDLF[urftodlf * 18 + m], T.FRtoBR[frtobr * 18 + m], PARITY_MOVE[parity][m], (m / 3) | 0)) return true;
        if (stop) return false;
      }
      return false;
    }
    function startPhase2(d1) {
      const s2 = phase2Start(sc, path, d1);
      const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
      const d2min = dist2(s2.urtodf, s2.urftodlf, s2.frtobr, s2.parity);
      for (let d2 = d2min; d1 + d2 <= maxLen; d2++) {
        if (phase2(d1, d2, s2.urtodf, s2.urftodlf, s2.frtobr, s2.parity, last)) {
          found = Array.from(path.subarray(0, d1 + d2));
          stop = true;
          return;
        }
        if (stop) return;
      }
    }
    function phase1(depth, togo, flip, twist, slice, last) {
      if (++spent > nodeBudget) { stop = true; return; }
      if (togo === 0) {
        if (dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
        return;
      }
      if (dist1(flip, twist, slice) > togo) return;
      const next = NEXT1[last];
      for (let k = 0; k < next.length; k++) {
        const m = next[k];
        path[depth] = m;
        phase1(depth + 1, togo - 1, T.flip[flip * 18 + m], T.twist[twist * 18 + m], (T.FRtoBR[slice * 24 * 18 + m] / 24) | 0, (m / 3) | 0);
        if (stop) return;
      }
    }
    for (let d1 = 0; d1 <= maxLen && !stop; d1++) phase1(0, d1, sc.flip, sc.twist, sc.slice, 6);
    return { moves: found, nodes: spent };
  }

  // Optimal search over d1: enumerate phase 1 once per d1; at each H node
  // find the shortest phase-2 completion. `best` is { moves, len }; the
  // search improves it in place. `budget` is a shared { spent, limit }.
  // Returns false when the node budget ran out (best still holds the best
  // found so far), true when the d1 range was fully explored.
  function searchOptimal(sc, best, budget, maxD1) {
    const path = new Int8Array(64);
    const lower = dist1(sc.flip, sc.twist, sc.slice);
    function phase2(depth, togo, urtodf, urftodlf, frtobr, parity, last) {
      if (++budget.spent > budget.limit) return false;
      if (togo === 0) return dist2(urtodf, urftodlf, frtobr, parity) === 0;
      if (dist2(urtodf, urftodlf, frtobr, parity) > togo) return false;
      const next = NEXT2[last];
      for (let k = 0; k < next.length; k++) {
        const m = next[k];
        path[depth] = m;
        if (phase2(depth + 1, togo - 1, T.URtoDF[urtodf * 18 + m], T.URFtoDLF[urftodlf * 18 + m], T.FRtoBR[frtobr * 18 + m], PARITY_MOVE[parity][m], (m / 3) | 0)) return true;
        if (budget.spent > budget.limit) return false;
      }
      return false;
    }
    function tryPhase2(d1) {
      const s2 = phase2Start(sc, path, d1);
      const d2min = dist2(s2.urtodf, s2.urftodlf, s2.frtobr, s2.parity);
      if (d1 + d2min >= best.len) return;
      const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
      for (let d2 = d2min; d1 + d2 < best.len; d2++) {
        if (phase2(d1, d2, s2.urtodf, s2.urftodlf, s2.frtobr, s2.parity, last)) {
          best.moves = Array.from(path.subarray(0, d1 + d2));
          best.len = d1 + d2;
          return;
        }
        if (budget.spent > budget.limit) return;
      }
    }
    function phase1(depth, d1, flip, twist, slice, last) {
      if (++budget.spent > budget.limit) return;
      if (depth === d1) {
        if (dist1(flip, twist, slice) === 0 && (d1 === 0 || !IN_MOVES2[path[d1 - 1]])) tryPhase2(d1);
        return;
      }
      if (dist1(flip, twist, slice) > d1 - depth) return;
      const next = NEXT1[last];
      for (let k = 0; k < next.length; k++) {
        const m = next[k];
        path[depth] = m;
        phase1(depth + 1, d1, T.flip[flip * 18 + m], T.twist[twist * 18 + m], (T.FRtoBR[slice * 24 * 18 + m] / 24) | 0, (m / 3) | 0);
        if (budget.spent > budget.limit) return;
      }
    }
    for (let d1 = lower; d1 <= maxD1; d1++) {
      if (d1 >= best.len) break;
      phase1(0, d1, sc.flip, sc.twist, sc.slice, 6);
      if (budget.spent > budget.limit) return false;
    }
    return true;
  }

  // One direction: incumbent via fast two-phase, then optimal search over
  // d1 (phase-1 length) up to 12. `sc` are the start coordinates.
  function solveDirection(sc, nodeBudget) {
    let first = twoPhaseFirst(sc, 22, 4000000);
    if (!first.moves) first = twoPhaseFirst(sc, 22, 20000000);
    let nodes = first.nodes;
    if (!first.moves) return { moves: null, nodes, optimal: false };
    const best = { moves: first.moves, len: first.moves.length };
    const budget = { spent: 0, limit: nodeBudget };
    const completed = searchOptimal(sc, best, budget, 12);
    nodes += budget.spent;
    return { moves: best.moves, nodes, optimal: completed };
  }

  // Full solve for one cube: try the cube and its inverse (solving the
  // inverse and inverting the moves solves the original). The two-phase
  // d1<=12 limit binds differently on the two, so the shorter wins.
  function solveCube(cube, nodeBudget) {
    const fwd = solveDirection(startCoords(cube), nodeBudget);
    let best = fwd;
    const inv = solveDirection(startCoords(inverseCube(cube)), nodeBudget);
    if (inv.moves) {
      const sol = invertMoves(inv.moves);
      if (!best.moves || sol.length < best.moves.length) {
        best = { moves: sol, nodes: fwd.nodes + inv.nodes, optimal: fwd.optimal && inv.optimal };
      } else {
        best = { moves: best.moves, nodes: fwd.nodes + inv.nodes, optimal: fwd.optimal && inv.optimal };
      }
    }
    return best;
  }

  return { solveCube, twoPhaseFirst, searchOptimal, startCoords, dist1, dist2 };
}

// ---------------------------------------------------------------- entrypoint
// Reads /input/<id>/cube.txt (or MAKEFUN_INPUT_DIR), writes
// /output/<id>/solution.txt (or MAKEFUN_OUTPUT_DIR). Node-budgeted and
// deterministic: no clock, no randomness, no network, no environment reads
// beyond the two directory overrides.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
// Per-cube node budget for the optimal search (bounds the wall time on a
// harder set or a slower machine; the d1<=12 range normally completes
// well inside it). The two-phase incumbent has its own budgets inside.
const OPT_NODES_PER_CUBE = 35000000;

function main() {
  const T = buildTables();
  const S = makeSolver(T);
  const ids = readdirSync(INPUT_DIR).sort();
  for (const id of ids) {
    const facelets = readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8').trim();
    const cube = fromFacelets(facelets);
    if (cube === null) throw new Error(id + '/cube.txt names no cube');
    const r = S.solveCube(cube, OPT_NODES_PER_CUBE);
    const moves = r.moves ?? [];
    mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
    writeFileSync(join(OUTPUT_DIR, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
  }
}

main();
