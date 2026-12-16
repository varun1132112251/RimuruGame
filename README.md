# RIMURU

### A 3D fantasy action-adventure game built with React and Three.js

RIMURU is a browser-based 3D action game in which the player explores a sequence of fantasy environments, fights enemies and bosses, and progresses through five themed levels.

> **Project status:** Student team game project. Features and controls described below should be considered subject to the current implementation.

## Game overview

The game combines a real-time 3D world with a separate 2D interface. Three.js is responsible for rendering the 3D scene and game objects, while React is used to build and manage the surrounding user interface.

The project is organized around five level modules:

1. **Level 1 – Cave Awakening**
2. **Level 2**
3. **Level 3**
4. **Level 4**
5. **Level 5 – Dragon's Trial**

The level modules and their associated enemy/boss encounters are implemented in `src/game/levels/`. Consult the source code for the exact encounter sequence and current gameplay behaviour.

## Core systems

The source tree separates major gameplay responsibilities into dedicated modules, including:

- **Game and level management** – game state, level flow, and progression.
- **Player systems** – player movement, health, combat, and abilities.
- **Enemy systems** – enemy AI and health handling.
- **Boss systems** – shared boss functionality and individual boss logic.
- **Camera control** – in-game camera behaviour.
- **Asset loading** – loading supported external assets and creating/loading game resources.
- **Audio** – centralized audio management.
- **UI** – menus, HUD elements, status indicators, and game-state screens.

These are implementation modules, not a claim that every planned feature is already fully polished. Run the game and verify each mechanic before presenting it as complete.

## Technology stack

| Technology | Purpose |
| --- | --- |
| React | User interface and UI state |
| TypeScript | Application and game logic |
| Three.js | Real-time 3D rendering |
| Vite | Development server and production build |
| Tailwind CSS | UI styling |
| Lucide React | Interface icons |

**Important architecture distinction:** React does not render the 3D world. Three.js renders the 3D scene; React manages the 2D interface around it.

## Project structure

```text
RimuruGame/
├── public/                  # Static public assets
├── src/
│   ├── components/
│   │   └── UIManager.tsx    # Game interface
│   ├── game/
│   │   ├── levels/          # Five level implementations
│   │   ├── AssetLoader.ts   # Asset/resource loading
│   │   ├── AudioManager.ts  # Audio management
│   │   ├── CameraController.ts
│   │   ├── EnemyAI.ts
│   │   ├── EnemyHealth.ts
│   │   ├── GameManager.ts
│   │   ├── LevelManager.ts
│   │   ├── PlayerAbilities.ts
│   │   ├── PlayerCombat.ts
│   │   ├── PlayerController.ts
│   │   └── PlayerHealth.ts
│   └── App.tsx              # Application entry component
├── package.json
├── vite.config.ts
├── tsconfig.json
├── START_GAME.bat
├── BUILD_FOR_JUDGES.bat
└── WINDOWS_QUICK_START.md
```

The environment and other scene elements may be constructed procedurally in Three.js. The presence of an asset loader does not mean the game requires GLB environment files.

## Requirements

- Node.js (use a current LTS release)
- npm
- A modern desktop browser with WebGL support

## Run the project locally

1. Clone the repository:

   ```bash
   git clone https://github.com/varun1132112251/RimuruGame.git
   cd RimuruGame
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Start the Vite development server:

   ```bash
   npm run dev
   ```

4. Open the local address printed in the terminal. The current Vite script uses port **3000**.

## Windows launch and build scripts

The repository includes helper scripts:

- `START_GAME.bat` – use this to launch the project on Windows.
- `BUILD_FOR_JUDGES.bat` – use this to create the judge/demo build.

Read `WINDOWS_QUICK_START.md` before using the scripts. If a script fails, run the equivalent npm command in a terminal so you can see the actual error.

## Production build

Create an optimized production build:

```bash
npm run build
```

Vite writes the production output to the `dist/` directory.

To preview the production build locally:

```bash
npm run preview
```

Run the TypeScript check with:

```bash
npm run lint
```

## Controls

Use the control instructions displayed by the game or documented in the current source code. Confirm the final key bindings on the target Windows machine before a presentation; do not rely on outdated screenshots or notes.

## Development team

RIMURU is developed as a team project. Add the contributors' names and their actual responsibilities here before publishing the repository publicly.

## Before presenting or submitting

- Test all five levels from start to finish.
- Verify player movement, attacks, abilities, enemy behaviour, health, and level transitions.
- Check that audio plays correctly and that volume is appropriate.
- Test the Windows launch/build scripts on a clean machine.
- Run `npm run build` and resolve build errors.
- Ensure no private API keys, credentials, or local environment files are committed.
- Describe only features that are implemented and working in the submitted build.

## Future improvements

Possible next steps include additional gameplay balancing, improved enemy behaviours, accessibility options, graphics/performance settings, and expanded sound and visual effects.

## License

This project is released under an **All Rights Reserved** notice. No permission is granted to copy, modify, distribute, publish, sublicense, or create derivative works from this repository's original contents without prior written permission from the relevant rights holder(s).

See the [`LICENSE`](LICENSE) file for the full notice. Third-party libraries and assets remain subject to their own licenses and terms.
