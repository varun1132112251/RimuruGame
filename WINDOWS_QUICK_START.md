# Rimuru's Awakening — Windows Quick Start

## What is included

This project archive already contains the five levels in one React + TypeScript + Three.js project:

1. Cave Awakening — Fire Wolf
2. Poison Serpent's Den — Black Serpent
3. Spider's Lair — Giant Spider
4. Orc Lord's Domain — Orc Lord (Geld)
5. The Dragon's Trial — Veldora

The level manager imports all five level classes. Level 4 transitions to Level 5, and Level 5 is configured with all four abilities.

## One-time setup

1. Extract this entire ZIP to a normal folder, for example `C:\RimuruGame`.
2. Install Node.js LTS on the laptop if it is not already installed. Keep the default installer options so npm is included.
3. Connect to the internet for the first dependency installation.
4. Double-click `START_GAME.bat`.
5. Wait for dependency installation and Vite startup. The game should open at `http://localhost:3000`.
6. Keep the black terminal window open while playing.

After dependencies are installed, the game can run locally without a game-server account. Do not delete `node_modules` before the presentation.

## Preparing the judges build

1. Double-click `BUILD_FOR_JUDGES.bat`.
2. It runs `npm run lint` and `npm run build`.
3. If both pass, it starts the production preview at `http://localhost:4173`.
4. Keep the terminal window open while presenting.

If lint or build fails, do not ignore the error. Save the complete terminal output and fix it before the demo.

## Important

- This is a browser-based Windows game, not a native `.exe` installer. Play it in Chrome or Edge on the Windows laptop.
- The first `npm install` requires internet. Run it before arriving at the venue.
- The game itself is served from the laptop at localhost; no Google AI Studio account is needed to play after setup.
- Test on the exact laptop and browser you will use for judging.
- Test keyboard focus: click the game viewport once before using WASD, Space, Q, E, R, F, LMB and Esc.
- Press Esc to pause/release the pointer when supported.
- Keep the laptop plugged in and set Windows power mode to Best performance.
- Turn off notifications and close unnecessary applications before the demo.
- Keep a backup copy of this ZIP and the final `dist` folder on a USB drive.

## Suggested final demo rehearsal

1. Start a fresh run at Level 1.
2. Defeat the Fire Wolf and confirm Fire unlocks.
3. Continue through Levels 2, 3 and 4, confirming each reward ability.
4. Enter Level 5 and confirm Q, E, R and F are available.
5. Defeat Veldora and confirm the Ancient Door opens.
6. Confirm the final victory screen has no Next Level button.
7. Restart the game once and verify the opening menu still works.
