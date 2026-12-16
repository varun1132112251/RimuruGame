import * as THREE from 'three';
import type { ProceduralTextureSet } from './AssetLoader';
import { Level1CaveAwakening } from './levels/Level1CaveAwakening';
import { Level2PoisonSerpentsDen } from './levels/Level2PoisonSerpentsDen';
import { Level3SpidersLair } from './levels/Level3SpidersLair';
import { Level4OrcLordsDomain } from './levels/Level4OrcLordsDomain';
import { Level5DragonsTrial } from './levels/Level5DragonsTrial';
import type { LevelBase } from './levels/LevelBase';
import type { LevelDescriptor } from './types';

const PROGRESSION_STORAGE_KEY = 'rimuru_adventure_progression_v1';
const MAX_LEVEL_ID = 5;

/**
 * Modular LevelManager architected for the complete 5-level fantasy adventure (Levels 1–5).
 */
export class LevelManager {
  public readonly levels: LevelDescriptor[] = [
    {
      id: 1,
      name: 'LEVEL 1: CAVE AWAKENING',
      shortTitle: 'Cave Awakening',
      subtitle: 'Underground Crystal Cavern',
      objective: 'Defeat the Fire Wolf.',
      bossName: 'Fire Wolf',
      implemented: true,
      rewardAbility: 'fire_power',
      playerLevel: 1,
      playerMaxHp: 120,
      playerMaxMp: 60,
    },
    {
      id: 2,
      name: "LEVEL 2: POISON SERPENT'S DEN",
      shortTitle: "Poison Serpent's Den",
      subtitle: 'Ancient Underground Crystal Cavern',
      objective: 'Defeat the Black Serpent.',
      bossName: 'Black Serpent',
      implemented: true,
      rewardAbility: 'poison_power',
      playerLevel: 2,
      playerMaxHp: 150,
      playerMaxMp: 80,
    },
    {
      id: 3,
      name: "LEVEL 3: SPIDER'S LAIR",
      shortTitle: "Spider's Lair",
      subtitle: 'The Ancient Web Cavern',
      objective: 'Defeat the Giant Spider.',
      bossName: 'Giant Spider',
      implemented: true,
      rewardAbility: 'web_shooter',
      playerLevel: 3,
      playerMaxHp: 180,
      playerMaxMp: 100,
    },
    {
      id: 4,
      name: "LEVEL 4: ORC LORD'S DOMAIN",
      shortTitle: "Orc Lord's Domain",
      subtitle: 'The Ancient Orc Fortress',
      objective: 'Defeat the Orc Lord (Geld).',
      bossName: 'Orc Lord (Geld)',
      implemented: true,
      rewardAbility: 'shield_skill',
      playerLevel: 4,
      playerMaxHp: 220,
      playerMaxMp: 120,
    },
    {
      id: 5,
      name: "LEVEL 5: THE DRAGON'S TRIAL",
      shortTitle: "The Dragon's Trial",
      subtitle: 'Sanctum of the Final Door',
      objective: 'Defeat Veldora (Thunder Dragon) and open the Ancient Door.',
      bossName: 'Veldora (Thunder Dragon)',
      implemented: true,
      playerLevel: 5,
      playerMaxHp: 280,
      playerMaxMp: 150,
    },
  ];

  private activeLevel: LevelBase | null = null;
  private completedLevels = new Set<number>();
  private highestUnlockedLevel = 1;

  constructor() {
    this.loadProgression();
  }

  getDescriptor(levelId: number): LevelDescriptor | null {
    return this.levels.find((l) => l.id === levelId) ?? null;
  }

  getActiveLevel(): LevelBase | null {
    return this.activeLevel;
  }

  markCompleted(levelId: number): void {
    if (!this.isUnlocked(levelId)) return;
    this.completedLevels.add(levelId);
    if (levelId === this.highestUnlockedLevel && levelId < MAX_LEVEL_ID) {
      this.highestUnlockedLevel = levelId + 1;
    }
    this.saveProgression();
  }

  resetProgression(): void {
    this.completedLevels.clear();
    this.highestUnlockedLevel = 1;
    this.saveProgression();
  }

  isCompleted(levelId: number): boolean {
    return this.completedLevels.has(levelId);
  }

  isUnlocked(levelId: number): boolean {
    return Number.isInteger(levelId) && levelId >= 1 && levelId <= this.highestUnlockedLevel;
  }

  getHighestUnlockedLevel(): number {
    return this.highestUnlockedLevel;
  }

  getCompletedLevels(): number[] {
    return [...this.completedLevels].sort((a, b) => a - b);
  }

  private loadProgression(): void {
    try {
      const raw = localStorage.getItem(PROGRESSION_STORAGE_KEY);
      if (!raw) return;

      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;

      const data = parsed as { highestUnlockedLevel?: unknown; completedLevels?: unknown };
      const savedHighest =
        typeof data.highestUnlockedLevel === 'number' &&
        Number.isInteger(data.highestUnlockedLevel)
          ? Math.min(MAX_LEVEL_ID, Math.max(1, data.highestUnlockedLevel))
          : 1;
      const savedCompleted = Array.isArray(data.completedLevels)
        ? new Set(
            data.completedLevels.filter(
              (id): id is number =>
                typeof id === 'number' &&
                Number.isInteger(id) &&
                id >= 1 &&
                id <= MAX_LEVEL_ID,
            ),
          )
        : new Set<number>();

      for (let id = 1; id <= savedHighest; id += 1) {
        if (!savedCompleted.has(id)) break;
        this.completedLevels.add(id);
      }
      this.highestUnlockedLevel = Math.min(MAX_LEVEL_ID, this.completedLevels.size + 1);
    } catch {
      // Start with Level 1 when saved progression cannot be read.
    }
  }

  private saveProgression(): void {
    try {
      localStorage.setItem(
        PROGRESSION_STORAGE_KEY,
        JSON.stringify({
          highestUnlockedLevel: this.highestUnlockedLevel,
          completedLevels: this.getCompletedLevels(),
        }),
      );
    } catch {
      // Keep progression available for the current session when storage is unavailable.
    }
  }

  loadLevel(
    levelId: number,
    scene: THREE.Scene,
    textures: ProceduralTextureSet,
    isSoftwareGl: boolean,
  ): LevelBase | null {
    if (!this.isUnlocked(levelId)) return null;

    if (this.activeLevel) {
      this.activeLevel.dispose(scene);
      this.activeLevel = null;
    }

    if (levelId === 1) {
      const level1 = new Level1CaveAwakening(textures);
      level1.build(scene, isSoftwareGl);
      this.activeLevel = level1;
      return level1;
    }

    if (levelId === 2) {
      const level2 = new Level2PoisonSerpentsDen(textures);
      level2.build(scene, isSoftwareGl);
      this.activeLevel = level2;
      return level2;
    }

    if (levelId === 3) {
      const level3 = new Level3SpidersLair(textures);
      level3.build(scene, isSoftwareGl);
      this.activeLevel = level3;
      return level3;
    }

    if (levelId === 4) {
      const level4 = new Level4OrcLordsDomain(textures);
      level4.build(scene, isSoftwareGl);
      this.activeLevel = level4;
      return level4;
    }

    if (levelId === 5) {
      const level5 = new Level5DragonsTrial(textures);
      level5.build(scene, isSoftwareGl);
      this.activeLevel = level5;
      return level5;
    }

    return null;
  }

  dispose(scene: THREE.Scene): void {
    if (this.activeLevel) {
      this.activeLevel.dispose(scene);
      this.activeLevel = null;
    }
  }
}
