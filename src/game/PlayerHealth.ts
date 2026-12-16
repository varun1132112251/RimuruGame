/**
 * Reusable player health & mana system designed to persist across all five levels.
 */
export class PlayerHealth {
  public maxHp: number;
  public hp: number;
  public maxMp: number;
  public mp: number;
  public level: number;
  private mpRegenRate = 4.5; // MP per second
  private invulnerableTimer = 0;

  constructor(maxHp = 120, maxMp = 60, level = 1) {
    this.maxHp = maxHp;
    this.hp = maxHp;
    this.maxMp = maxMp;
    this.mp = maxMp;
    this.level = level;
  }

  isDead(): boolean {
    return this.hp <= 0;
  }

  update(delta: number): void {
    if (this.invulnerableTimer > 0) {
      this.invulnerableTimer = Math.max(0, this.invulnerableTimer - delta);
    }
    if (!this.isDead() && this.mp < this.maxMp) {
      this.mp = Math.min(this.maxMp, this.mp + this.mpRegenRate * delta);
    }
  }

  takeDamage(amount: number): boolean {
    if (this.isDead() || this.invulnerableTimer > 0 || amount <= 0) {
      return false;
    }
    this.hp = Math.max(0, Math.round(this.hp - amount));
    this.invulnerableTimer = 0.45;
    return true;
  }

  heal(amount: number): void {
    if (this.isDead()) return;
    this.hp = Math.min(this.maxHp, Math.round(this.hp + amount));
  }

  hasMana(cost: number): boolean {
    return this.mp >= cost;
  }

  consumeMana(cost: number): boolean {
    if (this.mp < cost) return false;
    this.mp = Math.max(0, this.mp - cost);
    return true;
  }

  restoreFull(): void {
    this.hp = this.maxHp;
    this.mp = this.maxMp;
    this.invulnerableTimer = 0;
  }

  configureForLevel(level: number, maxHp: number, maxMp: number): void {
    this.level = level;
    this.maxHp = maxHp;
    this.maxMp = maxMp;
    this.mpRegenRate =
      level >= 5
        ? 10.4
        : level >= 4
          ? 8.8
          : level >= 3
            ? 7.5
            : level >= 2
              ? 6.2
              : 4.5;
    this.restoreFull();
  }
}
