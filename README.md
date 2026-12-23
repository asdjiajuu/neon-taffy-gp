# Neon Taffy GP — Midnight Kart Circuit

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/asdjiajuu/neon-taffy-gp/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/asdjiajuu/neon-taffy-gp/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

Entered in the make.fun bounty
[best-kart-racer-game-20261222-1600](https://make.fun/bounty/best-kart-racer-game-20261222-1600).

## The game

A midnight kart race on the Moonmallow Circuit, a neon loop of magenta
kerbs and cyan edges under candy pylons. The page opens on the grid and
the countdown starts by itself — no menu, no loading, no assets: every
kart, peel and spark is drawn in code, and every sound (engine, drift,
pickups, fanfare) is synthesised with WebAudio.

You start last of six. Three laps against five rivals with their own
racing lines and temperaments; first across the line wins.

- **Steer** with ← →, A/D, touch buttons, or hold the mouse. The kart
  auto-accelerates; ↓ brakes.
- **Drift**: hold **SPACE** (or SHIFT) while steering through a corner.
  Charge builds blue, then pink — release to fire the stored boost.
- **Items**: drive through a glowing **?** box, then press **E**.
  A 🍬 Turbo Taffy boosts you, a 🍌 Slip Peel waits behind you for the
  next kart, and a 🔮 Seeker Orb homes in on the kart ahead and spins
  it exactly once. Deals get stronger the further back you are.
- **Boost pads** on the racing line fling you forward; the glitter-grass
  off track drags you down, and the neon barrier scrapes rather than stops.
- **Shortcut**: a narrow golden taffy bridge cuts the big right sweeper.
  The rivals never take it. Miss the line and you pay in grass.
- Live position, standings, minimap, lap counter, race clock and best
  lap are always on screen; position changes announce themselves.
- **R** restarts, **P** pauses, **M** mutes. `?seed=` deals a different
  race; `?shot=start|play|boost|end` stages the screenshot tableaux.

## Running it

Open `game/index.html` in any modern browser, or serve the folder:

```sh
python3 -m http.server --directory game 8000
```

`main.ts` (Node 22, standard library only) copies `game/` and
`screenshots/` into `$MAKEFUN_OUTPUT_DIR` (default `/output`) and writes
the make.fun `dossier.json` using the vendored library in `vendor/`.
It is deterministic: two runs produce byte-identical output.

## License

MIT — see [LICENSE](LICENSE).
