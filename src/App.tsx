import { useEffect, useRef, useState } from 'react';
import { UIManager } from './components/UIManager';
import { GameManager } from './game/GameManager';
import type { UISnapshot } from './game/types';

const INITIAL_SNAPSHOT: UISnapshot = {
  screen: 'MAIN_MENU',
  levelId: 1,
  levelTitle: 'LEVEL 1: CAVE AWAKENING',
  levelShortTitle: 'Cave Awakening',
  bossName: 'Fire Wolf',
  objectiveText: 'Defeat the Fire Wolf.',
  objectiveCompleted: false,
  unlockedAbilityThisLevel: null,
  playerName: 'Rimuru (Slime)',
  playerLevel: 1,
  hp: 120,
  maxHp: 120,
  mp: 60,
  maxMp: 60,
  playerSlowed: false,
  shieldActive: false,
  shieldRemaining: 0,
  shieldDuration: 4.0,
  activeSkill: 'basic_attack',
  abilities: {
    basic_attack: {
      id: 'basic_attack',
      name: 'Slime Strike',
      description: 'Close-range magicule lunge attack.',
      keybind: 'LMB',
      unlocked: true,
      unlockLevel: 1,
      manaCost: 0,
      cooldown: 0.52,
      cooldownRemaining: 0,
    },
    fire_power: {
      id: 'fire_power',
      name: 'Fire Power',
      description: 'Launch blazing fireballs.',
      keybind: 'Q',
      unlocked: false,
      unlockLevel: 1,
      manaCost: 15,
      cooldown: 1.1,
      cooldownRemaining: 0,
    },
    poison_power: {
      id: 'poison_power',
      name: 'Poison Power',
      description: 'Launch venomous orbs with Poison damage over time.',
      keybind: 'E',
      unlocked: false,
      unlockLevel: 2,
      manaCost: 18,
      cooldown: 1.75,
      cooldownRemaining: 0,
    },
    web_shooter: {
      id: 'web_shooter',
      name: 'Web Shooter',
      description: 'Unlocks in Level 3.',
      keybind: 'R',
      unlocked: false,
      unlockLevel: 3,
      manaCost: 16,
      cooldown: 3.0,
      cooldownRemaining: 0,
    },
    shield_skill: {
      id: 'shield_skill',
      name: 'Shield Power',
      description: 'Unlocks in Level 4.',
      keybind: 'F',
      unlocked: false,
      unlockLevel: 4,
      manaCost: 20,
      cooldown: 8.0,
      cooldownRemaining: 0,
    },
  },
  enemyHud: null,
  damageNumbers: [],
  pointerLocked: false,
  canFreeRoamTest: false,
  settings: {
    musicVolume: 0.55,
    sfxVolume: 0.75,
    graphicsQuality: 'high',
  },
  statusBanner: null,
  doorSequenceText: null,
  nextLevelDescriptor: null,
  highestUnlockedLevel: 1,
  completedLevels: [],
  webglError: null,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const managerRef = useRef<GameManager | null>(null);
  const [snapshot, setSnapshot] = useState<UISnapshot>(INITIAL_SNAPSHOT);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const manager = new GameManager(mount, (nextSnapshot) => {
      setSnapshot(nextSnapshot);
    });
    managerRef.current = manager;

    return () => {
      manager.dispose();
      managerRef.current = null;
    };
  }, []);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#060c18]">
      {/* Dedicated isolated WebGL canvas mount outside React HUD updates */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 w-full h-full"
        aria-label="Rimuru 3D Fantasy Adventure Game Viewport"
      />
      <UIManager snapshot={snapshot} managerRef={managerRef} />
    </main>
  );
}
