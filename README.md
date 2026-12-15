<p align="center">
  <img src="media/banner.jpg" alt="APEX RUSH: eight farm animals racing karts on Clover Isle" width="100%">
</p>

<h1 align="center">APEX RUSH</h1>

<p align="center">
  <b>A low-poly kart racer where a chicken can beat you on the last corner.</b><br>
  Three.js · plain JavaScript · one 214 KB file · runs from a double click, offline
</p>

---

I wanted to find out how far a browser game can go with **zero assets**. No model files, no textures, no
fonts, no sound files, no CDN. Every tree, haystack, cow and kart in APEX RUSH is generated in code
when the page loads, and the whole game ships as a single `index.html` that you can email to a friend.

Somewhere along the way the racers became farm animals. That was the best decision of the project.

## Meet the grid

<p align="center"><img src="media/lobby.jpg" alt="Lobby with eight driver cards" width="100%"></p>

| # | Driver | Known for | On nitro |
|---|---|---|---|
| 1 | **Cow Bertha** | The Holstein Hurricane | sprays milk, tongue in the wind |
| 2 | **Pig Pablo** | Baron of the Mud | leaves a trail of hearts |
| 3 | **Sheep Wanda** | Fluffy, not slow | throws mud from the exhaust |
| 4 | **Chicken Randy** | Head always level (like a real hen) | loses feathers |
| 5 | **Goat Gus** | Eats steering wheels | spits chewed tin cans |
| 6 | **Duck Dexter** | Rain specialist (he says) | blows bubbles |
| 7 | **Llama Lorenzo** | Offended since 2019 | spits at whoever is behind |
| 8 | **Donkey Dante** | Stubborn on the inside line | sheds hay |

All eight drive exactly the same, so you pick for looks and jokes, not stats. Their ears, tongues, wool
and necks react to braking, corners and nitro, and the profile pictures in the lobby are rendered live
by the game itself.

<p align="center"><img src="media/drivers.jpg" alt="All eight drivers on nitro" width="100%"></p>

## The race

<p align="center">
  <img src="media/pack.jpg" alt="Eight karts fighting for position" width="49%">
  <img src="media/race.jpg" alt="Race HUD with speedometer and minimap" width="49%">
</p>

- **Clover Isle**: a 1.8 km dirt circuit around a farm, with a pond, a windmill, cows that wander onto
  the road and haybales that do not move for anybody.
- **Up to seven rivals**, each with their own pace, nerve and attention span. They pick lanes around
  cows and other karts, hunt pumpkins and gates, draft and bump. You choose 2, 4, 6 or 8 racers and
  1, 3 or 5 laps.
- **Drift and nitro**: hold drift through a corner, release for a boost, collect nitro from gates and
  from riding in someone's slipstream.
- **Show events**: a storm can roll in mid-race, with rain, lightning and a rainbow when it clears.
- **A proper HUD**: position, lap clock, best lap, speedometer, live minimap, nitro tank.

<p align="center"><img src="media/results.jpg" alt="Results screen" width="70%"></p>

## Play it

**The quick way:** build once, then double-click `dist/index.html`. It works from `file://` with no server.

```bash
npm run setup   # installs dependencies (use this instead of npm install)
npm run build   # -> dist/index.html, a single self-contained file
npm run dev     # dev server with hot reload
```

| Key | Action |
|---|---|
| W / ↑ | throttle |
| S / ↓ | brake, reverse |
| A D / ← → | steer |
| Space or Shift | drift (hold), boost (release) |
| E | nitro |
| C | camera · Q look back |
| R (hold) | back on the track |
| Esc | pause |

A gamepad works too. Tip: press the throttle in the last half second before GO for a launch boost.

## Under the hood

Things I am quietly proud of:

- **Deterministic simulation.** Physics runs at a fixed 120 Hz with a seeded RNG, and the renderer only
  reads snapshots between steps. Same inputs, same race, every time. That also makes the game ready for
  a server-authoritative multiplayer mode later.
- **Custom arcade physics**, no physics engine. Grip, drift, suspension and kart contact are about
  600 lines of tuned code, frozen after playtests and guarded by tests.
- **Procedural everything.** Karts, animals and the island are built from code with vertex colours and
  flat shading. Each animal head fits in 4k triangles near the camera and 600 far away; the loose parts
  move in the vertex shader, so the CPU does no animation work for them.
- **One GPU particle system** for milk, mud, feathers, bubbles and sparks: 2,000 particles, one draw call.
- **A performance budget checked at every phase gate**: at most 170 draw calls and 750k triangles with
  eight karts on screen, plus a resolution governor that keeps the frame rate up on integrated graphics.
- **Strict layers.** `core → sim → game → render | ui | audio`. The simulation never touches Three.js or
  the DOM, and a script fails the build if someone tries.

Stack: Three.js (the only runtime dependency), Vite with a single-file plugin, plain ES modules with JSDoc
types checked by `tsc`, Vitest, ESLint, Prettier. The UI is DOM and CSS on top of the canvas.

```bash
npm run check   # lint, types, 150 tests, import layers, track validation, build, size budget
npm run perf    # build, size budget and browser smoke test
```

## Roadmap

**Done:** engine and physics, race rules, the island, rivals, animal drivers, particles and weather,
lobby, HUD and results.
**Next:** sound (procedural WebAudio), items, tyre strategy, more easter eggs, and cinematic intros.

## Project layout

```
src/core     clock, input, maths, RNG
src/sim      track compiler, kart physics, race director, rivals (no DOM, no Three.js)
src/game     app shell
src/render   scene, island, karts, animals, particles, weather
src/ui       lobby, HUD, minimap, results
data/        tuning.json, track spec, drivers
```

---

<p align="center"><sub>Made for fun. No animals were harmed; Randy insists he let the llama win.</sub></p>
