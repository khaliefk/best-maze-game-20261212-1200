# EMBERMAP — The Maze That Burns Behind You

[![make.fun](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/c/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/khaliefk/best-maze-game-20261212-1200/rank.svg)](https://make.fun/c/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/khaliefk/best-maze-game-20261212-1200/reward.svg)](https://make.fun/c/best-maze-game-20261212-1200)

A maze game where the way back is on fire. Five seeded mazes, each larger
and meaner: every cell you leave smoulders, ignites, and burns shut behind
you, so backtracking is a decision with a price. A great bell rings on a
timer and flips the turnstile gates while fog creeps back over your map,
so old routes lie. Brass keys open locked gates on the true path, ember
bombs blow cracked walls into shortcuts, chalk marks your way, lantern oil
widens your light, and the rich shrines hiding in dead ends wake violet
wisps that hunt you and steal hearts and seconds. Fireflies are score.
The emerald exit is always marked — on the compass, and as a beacon on the
map that fills in as you walk. Every run is timed, every step counted,
and clearing all five mazes earns a grade.

## How to play

- Move: WASD or arrow keys. Sprint: Shift (stamina drains, then recovers).
  Click any cell and your lantern-bearer pathfinds there; keys take over.
- Bomb: SPACE beside a cracked wall. Chalk mark: C. Pause: P or Esc.
  Restart level: R. Sound: M.
- On the title screen, 1 / 2 / 3 pick EMBER / FLAME / INFERNO difficulty,
  then Enter or click START.
- Locked gates need a brass key — walk into the gate to spend one. Keys
  wait in far corners and dead ends; one spare hides past the gates.
- Dead-end shrines pay score and a gift, then wake a wisp. Fire costs
  seconds, wisps cost hearts and seconds, the clock costs everything.

## Run it locally

```
node serve.ts
```

Then open http://localhost:8080 in a desktop browser. The game is plain
static files under `game/` with no build step, no assets and no network
requests; any static file server works. Source is split one job per file
under `game/src/` (config, random, maze, world, input, audio, render,
shots, main), and all sound is synthesized with WebAudio.

## Hand in

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

That copies `game/` and `screenshots/` into `out/` and writes
`out/dossier.json` with the vendored make.fun library. Screenshots are
staged scenes of the real game (`?shot=cover|title|deep|end&seed=1`,
listed in `shots.json`).
