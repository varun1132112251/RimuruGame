import type { AbilityId, AbilityState, ActivePrimarySkill } from './types';

const STORAGE_KEY = 'rimuru_adventure_abilities_v2';

/** Persists boss-earned powers and limits their availability to the active level. */
export class PlayerAbilities {
  private abilities: Record<AbilityId, AbilityState>;
  private readonly acquiredAbilities = new Set<AbilityId>();
  private activePrimarySkill: ActivePrimarySkill = 'basic_attack';

  constructor() {
    this.abilities = this.createDefaultAbilities();
  }

  private createDefaultAbilities(): Record<AbilityId, AbilityState> {
    return {
      basic_attack: {
        id: 'basic_attack',
        name: 'Slime Strike',
        description: 'A swift close-range magicule lunge attack.',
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
        description: 'Launch blazing fireballs along your camera aim direction.',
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
        description:
          'Launch a venomous orb dealing initial impact damage plus poison damage over time.',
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
        description: 'Sticky magicule web snare acquired in Level 3.',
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
        description:
          'Activate a 4s protective magicule barrier reducing incoming damage by 65% (20 MP, 8s CD).',
        keybind: 'F',
        unlocked: false,
        unlockLevel: 4,
        manaCost: 20,
        cooldown: 8.0,
        cooldownRemaining: 0,
      },
    };
  }

  loadPersistedProgression(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<Record<AbilityId, boolean>>;
      if (parsed.fire_power === true) this.acquiredAbilities.add('fire_power');
      if (parsed.poison_power === true) this.acquiredAbilities.add('poison_power');
      if (parsed.web_shooter === true) this.acquiredAbilities.add('web_shooter');
      if (parsed.shield_skill === true) this.acquiredAbilities.add('shield_skill');
    } catch {
      // Ignore storage errors
    }
  }

  private saveProgression(): void {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          fire_power: this.acquiredAbilities.has('fire_power'),
          poison_power: this.acquiredAbilities.has('poison_power'),
          web_shooter: this.acquiredAbilities.has('web_shooter'),
          shield_skill: this.acquiredAbilities.has('shield_skill'),
        }),
      );
    } catch {
      // Ignore storage errors
    }
  }

  resetProgression(): void {
    this.acquiredAbilities.clear();
    this.saveProgression();
    this.configureForLevel1Start();
  }

  private configureForLevel(
    availablePowers: Exclude<AbilityId, 'basic_attack'>[],
  ): void {
    this.abilities = this.createDefaultAbilities();
    for (const id of availablePowers) {
      this.abilities[id].unlocked = this.acquiredAbilities.has(id);
    }
    this.activePrimarySkill = 'basic_attack';
    this.resetCooldownsOnly();
  }

  configureForLevel1Start(): void {
    this.configureForLevel([]);
  }

  configureForLevel2Start(): void {
    this.configureForLevel(['fire_power']);
  }

  configureForLevel3Start(): void {
    this.configureForLevel(['fire_power', 'poison_power']);
  }

  configureForLevel4Start(): void {
    this.configureForLevel(['fire_power', 'poison_power', 'web_shooter']);
  }

  configureForLevel5Start(): void {
    this.configureForLevel([
      'fire_power',
      'poison_power',
      'web_shooter',
      'shield_skill',
    ]);
  }

  resetCooldownsOnly(): void {
    (Object.keys(this.abilities) as AbilityId[]).forEach((id) => {
      this.abilities[id].cooldownRemaining = 0;
    });
  }

  update(delta: number): void {
    (Object.keys(this.abilities) as AbilityId[]).forEach((id) => {
      const ab = this.abilities[id];
      if (ab.cooldownRemaining > 0) {
        ab.cooldownRemaining = Math.max(0, ab.cooldownRemaining - delta);
      }
    });
  }

  unlock(id: AbilityId): void {
    const ab = this.abilities[id];
    if (!ab || id === 'basic_attack') return;
    this.acquiredAbilities.add(id);
    this.saveProgression();
  }

  isUnlocked(id: AbilityId): boolean {
    return Boolean(this.abilities[id]?.unlocked);
  }

  canUse(id: AbilityId, currentMp: number): boolean {
    const ab = this.abilities[id];
    if (!ab || !ab.unlocked) return false;
    if (ab.cooldownRemaining > 0) return false;
    if (currentMp < ab.manaCost) return false;
    return true;
  }

  triggerCooldown(id: AbilityId): void {
    const ab = this.abilities[id];
    if (!ab) return;
    ab.cooldownRemaining = ab.cooldown;
  }

  getAbility(id: AbilityId): AbilityState {
    return this.abilities[id];
  }

  getActivePrimarySkill(): ActivePrimarySkill {
    return this.activePrimarySkill;
  }

  setActivePrimarySkill(skill: ActivePrimarySkill): void {
    if (skill === 'fire_power' && !this.abilities.fire_power.unlocked) return;
    if (skill === 'poison_power' && !this.abilities.poison_power.unlocked) return;
    if (skill === 'web_shooter' && !this.abilities.web_shooter.unlocked) return;
    this.activePrimarySkill = skill;
  }

  getSnapshot(): Record<AbilityId, AbilityState> {
    return {
      basic_attack: { ...this.abilities.basic_attack },
      fire_power: { ...this.abilities.fire_power },
      poison_power: { ...this.abilities.poison_power },
      web_shooter: { ...this.abilities.web_shooter },
      shield_skill: { ...this.abilities.shield_skill },
    };
  }
}
