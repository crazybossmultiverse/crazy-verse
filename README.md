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

## Install as a Chrome extension

1. Download the repository as a ZIP and extract it.
2. Open Chrome and go to `chrome://extensions`.
3. Enable **Developer mode**.
4. Click **Load unpacked** and select the extracted `chrome-extension` folder.
5. Click the **Crazy Verse: Open World** extension icon to open the game.

## Controls

- WASD or arrow keys: drive
- Space: brake
- R: reset the player vehicle
- Area selector: switch between the 50 areas

## Test

```bash
node --test world.test.mjs
```
