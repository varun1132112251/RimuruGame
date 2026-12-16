/**
 * Reusable enemy health component with hit reaction and death tracking.
 */
export class EnemyHealth {
  public readonly maxHp: number;
  public hp: number;

  constructor(maxHp = 150) {
    this.maxHp = maxHp;
    this.hp = maxHp;
  }

  isDead(): boolean {
    return this.hp <= 0;
  }

  takeDamage(amount: number): number {
    if (this.isDead() || amount <= 0) return 0;
    const dealt = Math.min(this.hp, Math.round(amount));
    this.hp = Math.max(0, this.hp - dealt);
    return dealt;
  }

  reset(): void {
    this.hp = this.maxHp;
  }
}
