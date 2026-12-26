<img src="public/favicon.svg" alt="Kaptile icon" width="48" />

# Kaptile

Kaptile is a daily sticky-tile puzzle game. Collect everything, shape your cluster, don't get stuck.

Move toward a connected tile to slide the eyes onto it. Move toward empty space to shift the whole cluster. Only the eyes collect edge-adjacent + tiles, and they stay on their tile after a pickup. Each slide or shift costs one move. Collect all tiles and fit the cluster into the dashed outline. Swipe on the board or use the arrow keys or WASD. Z undoes a move and R restarts.

The first three puzzles teach the rules. Open **Help** to replay them. Easy and Hard change together at midnight in Asia/Manila. A check marks completion, a star marks a shortest solution, and completing both extends your streak. Switching tabs in the game preserves both boards until reload or midnight.

## Local development

Use Node.js 22.12+ and npm.

```sh
npm ci
npm run dev
```

Run `npm run check`, `npm test` and `npm run build` before release. Cloudflare Pages can serve the static `dist` directory. Gameplay needs no network after loading.

## Daily content

The production bundle uses [a precomputed pool](src/lib/pool.json). The two arrays each contain 730 maps with BFS optimal counts. The schedule uses 2026-12-27 in Manila as day zero. Earlier dates use the [previous pool](src/lib/legacy.json) to preserve saved scores. The calendar day offset modulo 730 selects the same index in both lists. The schedule repeats after 730 days, including for players who skip a day. The client relies on its device clock.

Use [the calibration sample](docs/calibration.md) for representative playtests, [the evaluation guide](docs/difficulty.md) for metric definitions and [the full report](docs/difficulty.csv) for individual scores. In development, open `/?sample=hard-574` to test that puzzle without reading or writing player progress. Production ignores preview parameters.

Run `npm run calibrate` to reproduce the candidate percentiles in the evaluator. Run `npm run generate` to replace the pool and reports during development. Generation is separate from the build. Keep published assignments stable when changing weights or extending the calendar. Freeze the old pool and introduce any replacement at a new calendar boundary so old bests still refer to their original puzzles.

## Saves

The browser stores tutorial progress and each date’s best moves per difficulty under `kaptile.v3`. Streaks are derived from these records. Yesterday’s streak remains active until today ends. Older saves stay untouched. The new rules and puzzle pool start with a fresh tutorial, scores and streak. If storage is unavailable the game keeps results in memory for the session.

Jersey 15 is bundled locally under the SIL Open Font License. See [the license](public/OFL.txt).
