export type GameScreenState =
  | 'MAIN_MENU'
  | 'PLAYING'
  | 'PAUSED'
  | 'ABILITY_UNLOCK'
  | 'FINAL_DOOR_SEQUENCE'
  | 'LEVEL_COMPLETED'
  | 'GAME_OVER'
  | 'LEVEL_TRANSITION';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type AbilityId =
  | 'basic_attack'
  | 'fire_power'
  | 'poison_power'
  | 'web_shooter'
  | 'shield_skill';

export type ActivePrimarySkill =
  | 'basic_attack'
  | 'fire_power'
  | 'poison_power'
  | 'web_shooter';

export interface AbilityState {
  id: AbilityId;
  name: string;
  description: string;
  keybind: string;
  unlocked: boolean; // Available for use in the active level.
  unlockLevel: number;
  manaCost: number;
  cooldown: number;
  cooldownRemaining: number;
}

export type PlayerAnimState =
  | 'IDLE'
  | 'WALK'
  | 'RUN'
  | 'JUMP'
  | 'ATTACK'
  | 'DAMAGE'
  | 'DEATH'
  | 'VICTORY';

export type EnemyAIState =
  | 'IDLE'
  | 'PATROL'
  | 'INTRO'
  | 'DETECTION'
  | 'CHASE'
  | 'ATTACK'
  | 'DAMAGE'
  | 'DEATH';

export interface FloatingDamageNumber {
  id: number;
  value: number;
  x: number; // screen px
  y: number; // screen px
  isPlayerTarget: boolean;
  damageType: 'melee' | 'fire' | 'poison' | 'web' | 'shield';
  age: number;
}

export interface ProjectedEnemyHUD {
  visible: boolean;
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  phase: number;
  phaseLabel?: string;
  isPoisoned: boolean;
  isSlowed: boolean;
  state: EnemyAIState;
  screenX: number;
  screenY: number;
  distance: number;
}

export interface GameSettings {
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
  graphicsQuality: GraphicsQuality;
}

export interface LevelDescriptor {
  id: number;
  name: string;
  shortTitle: string;
  subtitle: string;
  objective: string;
  bossName: string;
  implemented: boolean;
  rewardAbility?: AbilityId;
  playerLevel: number;
  playerMaxHp: number;
  playerMaxMp: number;
}

export interface UISnapshot {
  screen: GameScreenState;
  levelId: number;
  levelTitle: string;
  levelShortTitle: string;
  bossName: string;
  objectiveText: string;
  objectiveCompleted: boolean;
  unlockedAbilityThisLevel: AbilityId | null;
  playerName: string;
  playerLevel: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  playerSlowed: boolean;
  shieldActive: boolean;
  shieldRemaining: number;
  shieldDuration: number;
  activeSkill: ActivePrimarySkill;
  abilities: Record<AbilityId, AbilityState>;
  enemyHud: ProjectedEnemyHUD | null;
  damageNumbers: FloatingDamageNumber[];
  pointerLocked: boolean;
  canFreeRoamTest: boolean;
  settings: GameSettings;
  statusBanner: string | null;
  doorSequenceText: string | null;
  nextLevelDescriptor: LevelDescriptor | null;
  highestUnlockedLevel: number;
  completedLevels: number[];
  webglError: string | null;
}
