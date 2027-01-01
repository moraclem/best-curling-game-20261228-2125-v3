# POLISH THE LANE — every sweep lays a faster lane that lasts all 8 ends: 16 stones, 5 skips, sheet-memory physics

[![make.fun bounty](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/moraclem/best-curling-game-20261228-2125-v3/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/moraclem/best-curling-game-20261228-2125-v3/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)

A complete curling game for the browser, built around one idea: **the ice
remembers**. Every sweep polishes a lane into the sheet that stays for the
whole match — stones riding a polished lane carry further and curl less,
with the panel reading the lane in centimetres (`+31 cm carry, -10 cm
curl`). Hard takeouts tear rough scars into the ice that grab later stones
and make them curl harder. Build your lane early, ride it with hammer in
end 8 — or watch the rival skip ride the lane you laid.

## The game

- **Regulation shape:** 8 ends, 16 stones an end (8 per team), hammer and
  last-stone advantage, blank ends keep hammer, extra end if tied.
- **Free-guard zone:** the five-rock rule protects early guards — peel one
  too soon and your stone is removed and the guard restored.
- **Sheet-memory physics:** a 240 Hz deterministic simulation reads a
  persistent polish/scar map at every substep. Measured headless: the same
  draw delivery stops **+127 cm further** with **29 cm less curl** at the
  button after three hard-swept draws lay a lane; scarred ice stops it
  ~190 cm shorter.
- **Five rival skips:** a draw-happy rookie, a takeout hunter, a lane
  builder who sweeps a glass lane in for her hammer ends, a scar vandal
  who peels to tear up your lane, and an ice reader who exploits the
  polished ice better than you do. Each plans by simulating candidate
  deliveries through the real physics on the real remembered ice.
- **Called shots:** call draw, guard, takeout or freeze before you deliver
  and build a skip's-eye streak.
- Draws, guards, freezes, hit-and-rolls and peels are all worth playing;
  weight is named the way skips call it (guard weight … peel weight).

## Controls

- Mouse aims the broom, wheel (or ↑/↓) trims weight, ←/→ picks the turn
- `1`–`4` call the shot, `ENTER` or click the sheet to deliver
- Hold `SPACE` or mouse to sweep: more carry now, a polished lane later
- `F` fast-forward, `P` pause, `M` sheet-memory map, `R` back to ladder

## Layout

- `game/index.html` — the page; open it via any static server, no network
- `game/src/sheet-memory.js` — the persistent polish/scar ice map
- `game/src/physics.js` — fixed-step stone physics on remembered ice
- `game/src/rules.js` — ends, hammer, free-guard zone, scoring
- `game/src/skips.js` — the five skips and their shot search
- `game/src/render-sheet.js` / `render-hud.js` — sheet, HUD, screens
- `game/src/input.js`, `sound.js`, `main.js` — actions, audio, flow
- `tests/headless.test.mjs` — logic tests incl. a full AI-vs-AI match
- `main.ts` — copies `game/` + `screenshots/` to `/output`, writes dossier

Run the tests with `node tests/headless.test.mjs`.
