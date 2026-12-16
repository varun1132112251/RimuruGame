import * as THREE from 'three';
import type { AudioManager } from './AudioManager';
import type { EnemyHealth } from './EnemyHealth';
import type { LevelBase } from './levels/LevelBase';
import type { EnemyAIState } from './types';

export interface BossUpdateCallbacks {
  onPlayerDamaged: (
    damage: number,
    knockbackDir: THREE.Vector3,
    isPoison?: boolean,
  ) => void;
  onPlayerSlowed?: (duration: number, speedFactor: number) => void;
  onPoisonTickDealt: (damage: number, worldPos: THREE.Vector3) => void;
  onPhaseChange?: (phase: number) => void;
  onCameraShake?: (amount: number) => void;
  onStormDarkening?: (amount: number) => void;
  onDeathCompleted: () => void;
}

/**
 * Unified boss entity interface shared across all 5 levels.
 * Fire Wolf (L1), Black Serpent (L2), Giant Spider (L3), Orc Lord (L4), and Thunder Dragon (L5).
 */
export interface BossEntity {
  readonly name: string;
  readonly level: number;
  readonly health: EnemyHealth;
  readonly root: THREE.Group;
  readonly radius: number;
  readonly hitRadius: number;
  aiState: EnemyAIState;

  getPhase(): number;
  getPhaseLabel?(): string;
  isPoisoned(): boolean;
  isSlowed?(): boolean;
  isHealthBarVisible(): boolean;
  spawnAt(pos: THREE.Vector3): void;
  stopCombat(): void;
  getHitCenter(out?: THREE.Vector3): THREE.Vector3;
  getHealthBarWorldPos(out: THREE.Vector3): THREE.Vector3;
  receiveDamage(
    amount: number,
    attackerPos: THREE.Vector3,
    audio: AudioManager,
  ): number;
  applyPoison(dps: number, duration: number): void;
  applySlow?(duration: number, speedFactor: number): void;
  update(
    delta: number,
    playerPos: THREE.Vector3,
    playerDead: boolean,
    level: LevelBase,
    audio: AudioManager,
    aiActive: boolean,
    callbacks: BossUpdateCallbacks,
  ): void;
  dispose(): void;
}
