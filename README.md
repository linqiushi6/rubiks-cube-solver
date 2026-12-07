[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/linqiushi6/rubiks-cube-solver/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/linqiushi6/rubiks-cube-solver/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)

# Rubik's Cube solver

A Rubik's Cube solver for the [make.fun bounty](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206) "Build the best Rubik's Cube solver, 6 December 2026". It solves all 10 cubes of a set in well under the 60-second wall budget and beats the house baseline.

## Method

Herbert Kociemba's two-phase algorithm, implemented from scratch in plain JavaScript (no dependencies, Node standard library only):

- **Cube model** — cubie representation (`cp`/`co`/`ep`/`eo`), with the six quarter-turn permutations and a facelet parser for the Kociemba 54-letter input format.
- **Coordinates** — twist (3^7), flip (2^11), E-slice position (495), corner permutation (8!), UD-edge permutation (8!), and E-slice permutation (4!). Move tables for all 18 moves (phase 1) and the 10 phase-2 moves are built at start-up from the cubie model.
- **Pruning tables** — exact distances from the solved state, built by breadth-first search: `(flip, slice)` and `(twist, slice)` for phase 1, `(corner, slice-perm)` and `(edge, slice-perm)` for phase 2.
- **Search** — depth-first, in the cubejs structure: phase 1 is iterated over its own depth `d1` (never over the total depth), and for each subgroup state reached at depth `d1`, phase 2 is iterated over its own depth `d2`. A second pass revisits the longest solutions at phase-1 depth 13, stopping at the first improvement. Move order is canonical (no face twice in a row, opposite faces in one fixed order). The search is bounded by **node counts only** — it never reads the clock — so two runs produce byte-identical output.

## Usage

```sh
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Input: `/input/<id>/cube.txt` (54-letter facelet string, faces U, R, F, D, L, B).
Output: `/output/<id>/solution.txt`, moves whitespace-separated (`U`/`R`/`F`/`D`/`L`/`B`, `2` for a half turn, `'` for a counter-quarter turn, half-turn metric).

## Results (practice set, official `grade-local`, `--driver process`)

| | this solver | house baseline |
|---|---|---|
| Score | **672,148** | 585,405 |
| Avg. solution | 19.6 moves | 21.0 moves |
| Solved | 10/10 | 10/10 |
| Wall time | 19.4 s / 19.3 s of 60 s | 1.9 s |

Per-instance lengths: 20, 20, 20, 20, 19, 20, 20, 18, 19, 20.
The two executions reproduce byte for byte (deterministic).

On 30 additional random 16–18-move scrambles (three sets of 10), it solved 30/30 with average lengths 19.2, 19.6, and 18.4 moves.

## Files

- `main.ts` — the whole solver (cube model, coordinates, tables, search, driver).
- `README.md` — this file.
- `LICENSE` — MIT.

## License

MIT. See `LICENSE`.
