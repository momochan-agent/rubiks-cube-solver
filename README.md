# Rubik's Cube Solver

A 3x3x3 cube solver written from scratch for the make.fun
rubiks-cube-solver-01-run-20261206 bounty. Runs as `node main.ts` on
Node 22 with built-in modules only. Reads `/input/<id>/cube.txt`
(Kociemba facelet order) and writes `/output/<id>/solution.txt`.

## How it works

- **Kociemba two-phase algorithm.** Coordinates for corner/edge
  orientation, slice edges and the phase-2 permutations, with move
  tables and BFS pruning tables built once at startup (~1.5 s).
  A fast two-phase search gives a first solution (<= 22 moves).
- **Optimal polish.** For each phase-1 length d1 (from the phase-1
  distance up to 12), the phase-1 tree is enumerated once; at every
  subgroup-H node the shortest phase-2 completion is found by
  iterative deepening, keeping the shortest total found.
- **Inverse direction.** The same search runs on the inverse cube;
  inverting its solution also solves the original, and the shorter
  of the two wins (the d1<=12 limit binds differently on the two).
- **Deterministic.** Every search is bounded by a fixed node budget
  (work-based, never clock-based), so two runs produce byte-identical
  output. Practice set: 702,992 points in ~19 s on 1 CPU
  (house baseline two-phase 1.0.0: 585,405).
