# Crazy Verse: Open World Prototype

A dependency-free browser open-world driving prototype built with Canvas 2D.

## Features

- 50 deterministic areas with distinct names, palettes, roads, buildings, and parks
- 20,000 AI cars per area using typed arrays and viewport culling
- Arcade driving with acceleration, steering, braking, reverse, world bounds, and building collisions
- Delivery missions with timers, distance targets, and scoring
- Area selector, minimap, keyboard controls, and touch controls

This is a top-down prototype, not a GTA VI-scale or photorealistic game.

## Run

From the repository root:

```bash
python3 -m http.server 8000
```

Open `http://localhost:8000` in a browser.

## Standalone / Chromebook

Download `play.html` and open it directly in Chrome. It contains all CSS and JavaScript inline, so no server, Terminal, or module loading is required.

## 3D open world

Serve the repository with `python3 -m http.server 8000` and open `/openworld.html`, or open `openworld.html` directly and choose both GLB files in the pickers.

- 15 city maps from `15_large_city_maps_one_world.glb`
- 100 selectable player cars from `100_cars.glb`
- 20 AI cars
- Quests including “Stop the robbery”
- No speed cap

Controls: WASD or arrow keys to drive, Space to brake, and E to interact.

This is a real 3D WebGL2 prototype, not photorealistic. It does not include building collisions.

## Single-file game

Download `game.html` and open it directly in Chrome. It contains the game code, cars, and maps embedded, so no other files or server are required.

## Controls

- WASD or arrow keys: drive
- Space: brake
- R: reset the player vehicle
- Area selector: switch between the 50 areas

## Test

```bash
node --test world.test.mjs glb.test.mjs maps.test.mjs
```
