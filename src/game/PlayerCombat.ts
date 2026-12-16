import * as THREE from 'three';
import type { ProceduralTextureSet } from './AssetLoader';
import type { AudioManager } from './AudioManager';
import type { BossEntity } from './BossBase';
import type { LevelBase } from './levels/LevelBase';
import type { PlayerAbilities } from './PlayerAbilities';
import type { PlayerController } from './PlayerController';
import type { PlayerHealth } from './PlayerHealth';
import { VfxParticlePool, VfxPointLightPool, type PooledParticle } from './VfxParticlePool';

interface ActiveSlashVFX {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
}

type TrailSpark = PooledParticle;

type ProjectileElement = 'fire' | 'poison' | 'web';

interface ActiveProjectile {
  element: ProjectileElement;
  group: THREE.Group;
  core: THREE.Mesh;
  outer: THREE.Mesh;
  webRing?: THREE.Mesh;
  light: THREE.PointLight;
  velocity: THREE.Vector3;
  damage: number;
  traveled: number;
  maxRange: number;
  trailAccum: number;
  age: number;
}

interface ActiveExplosion {
  group: THREE.Group;
  ring: THREE.Mesh;
  sphere: THREE.Mesh;
  light: THREE.PointLight;
  sparks: TrailSpark[];
  age: number;
  maxAge: number;
}

interface AbsorptionOrb {
  mesh: THREE.Mesh;
  startPos: THREE.Vector3;
  ctrlOffset: THREE.Vector3;
  age: number;
  duration: number;
  delay: number;
}

const _aimDir = new THREE.Vector3();
const _toEnemy = new THREE.Vector3();
const _playerForward = new THREE.Vector3();
const _spawnPos = new THREE.Vector3();
const _orbPos = new THREE.Vector3();
const _bossHitCenter = new THREE.Vector3();
const _muzzleOffset = new THREE.Vector3(0, 0.88, 0);

/**
 * Shared combat system across all 5 levels:
 * - Basic Attack (Slime Strike)
 * - Fire Power (Fireball projectile + flame trail + explosion)
 * - Poison Power (Venom orb + acid trail + initial damage + Poison DoT)
 * - Boss defeat energy absorption stream into Rimuru
 */
export class PlayerCombat {
  private readonly scene: THREE.Scene;
  private readonly textures: ProceduralTextureSet;
  private readonly vfxRoot = new THREE.Group();

  private readonly slashGeo: THREE.RingGeometry;
  private readonly orbCoreGeo: THREE.SphereGeometry;
  private readonly orbOuterGeo: THREE.IcosahedronGeometry;
  private readonly webBandGeo: THREE.TorusGeometry;
  private readonly sparkGeo: THREE.SphereGeometry;
  private readonly explosionRingGeo: THREE.RingGeometry;
  private readonly explosionSphereGeo: THREE.SphereGeometry;

  private readonly activeSlashes: ActiveSlashVFX[] = [];
  private readonly activeProjectiles: ActiveProjectile[] = [];
  private readonly activeTrails: TrailSpark[] = [];
  private readonly particlePool: VfxParticlePool;
  private readonly lightPool = new VfxPointLightPool();
  private readonly activeExplosions: ActiveExplosion[] = [];
  private readonly absorptionOrbs: AbsorptionOrb[] = [];

  private readonly basicAttackRange = 4.0;
  private readonly fireballSpeed = 24.5;
  private readonly fireballMaxRange = 44.0;
  private readonly poisonSpeed = 21.5;
  private readonly poisonMaxRange = 42.0;
  private readonly webSpeed = 26.0;
  private readonly webMaxRange = 44.0;

  constructor(scene: THREE.Scene, textures: ProceduralTextureSet) {
    this.scene = scene;
    this.textures = textures;
    this.scene.add(this.vfxRoot);

    this.slashGeo = new THREE.RingGeometry(
      0.65,
      1.48,
      22,
      1,
      -Math.PI * 0.45,
      Math.PI * 0.9,
    );
    this.slashGeo.rotateX(-Math.PI / 2);
    this.orbCoreGeo = new THREE.SphereGeometry(0.28, 14, 12);
    this.orbOuterGeo = new THREE.IcosahedronGeometry(0.46, 1);
    this.webBandGeo = new THREE.TorusGeometry(0.56, 0.055, 8, 22);
    this.sparkGeo = new THREE.SphereGeometry(0.11, 8, 6);
    this.particlePool = new VfxParticlePool(this.sparkGeo);
    this.explosionRingGeo = new THREE.RingGeometry(0.25, 0.95, 24);
    this.explosionRingGeo.rotateX(-Math.PI / 2);
    this.explosionSphereGeo = new THREE.SphereGeometry(0.65, 14, 12);
  }

  /**
   * Spawns glowing energy orbs streaming from a defeated boss into Rimuru
   * (golden-orange for Fire Power in L1, emerald-green for Poison Power in L2,
   *  purple-white silken energy for Web Shooter in L3).
   */
  spawnEnergyAbsorptionStream(
    origin: THREE.Vector3,
    theme: 'fire' | 'poison' | 'web' | 'shield',
  ): void {
    const count = 26;
    for (let i = 0; i < count; i++) {
      const color =
        theme === 'shield'
          ? i % 3 === 0
            ? 0xf0f9ff
            : i % 2 === 0
              ? 0x7dd3fc
              : 0x0ea5e9
          : theme === 'web'
            ? i % 3 === 0
              ? 0xf5f3ff
              : i % 2 === 0
                ? 0xc084fc
                : 0xa855f7
            : theme === 'poison'
              ? i % 3 === 0
                ? 0x86efac
                : 0x22c55e
              : i % 3 === 0
                ? 0xfef08a
                : 0xf97316;
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.scale.setScalar(1.3 + Math.random() * 1.1);
      mesh.position.copy(origin);
      mesh.visible = false;
      this.vfxRoot.add(mesh);

      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spread = 2.0 + Math.random() * 3.2;
      this.absorptionOrbs.push({
        mesh,
        startPos: origin
          .clone()
          .add(
            new THREE.Vector3(
              (Math.random() - 0.5) * 1.8,
              0.6 + Math.random() * 1.4,
              (Math.random() - 0.5) * 1.8,
            ),
          ),
        ctrlOffset: new THREE.Vector3(
          Math.cos(angle) * spread,
          2.2 + Math.random() * 2.6,
          Math.sin(angle) * spread,
        ),
        age: 0,
        duration: 0.95 + Math.random() * 0.45,
        delay: i * 0.045,
      });
    }
  }

  /**
   * Performs Rimuru's close-range basic attack with strict distance & facing hit detection.
   * Damage scales cleanly with Rimuru's level (Lv.1 = 26, Lv.2 = 42).
   */
  performBasicAttack(
    player: PlayerController,
    abilities: PlayerAbilities,
    playerHealth: PlayerHealth,
    boss: BossEntity | null,
    cameraYaw: number,
    audio: AudioManager,
    onEnemyHit: (
      damage: number,
      worldPos: THREE.Vector3,
      damageType: 'melee' | 'fire' | 'poison' | 'web',
    ) => void,
  ): boolean {
    if (playerHealth.isDead()) return false;
    if (!abilities.canUse('basic_attack', playerHealth.mp)) return false;

    abilities.triggerCooldown('basic_attack');

    const meleeDamage =
      playerHealth.level >= 5
        ? 92
        : playerHealth.level >= 4
          ? 74
          : playerHealth.level >= 3
            ? 58
            : playerHealth.level >= 2
              ? 42
              : 26;
    const effectiveRange =
      this.basicAttackRange + (boss ? Math.max(0, boss.hitRadius - 1.35) : 0);

    let aimYaw = Math.PI + cameraYaw;
    if (boss && !boss.health.isDead()) {
      const distToBoss = boss.root.position.distanceTo(player.root.position);
      if (distToBoss <= effectiveRange + 1.5) {
        aimYaw = Math.atan2(
          boss.root.position.x - player.root.position.x,
          boss.root.position.z - player.root.position.z,
        );
      }
    }

    player.triggerAttackAnimation(aimYaw);
    audio.playPlayerAttack();

    const slashMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const slashMesh = new THREE.Mesh(this.slashGeo, slashMat);
    slashMesh.position.set(
      player.root.position.x,
      player.root.position.y + 0.58,
      player.root.position.z,
    );
    slashMesh.rotation.y = aimYaw - Math.PI / 2;
    this.vfxRoot.add(slashMesh);
    this.activeSlashes.push({ mesh: slashMesh, age: 0, maxAge: 0.28 });

    if (boss && !boss.health.isDead()) {
      _toEnemy.subVectors(boss.root.position, player.root.position);
      _toEnemy.y = 0;
      const dist = _toEnemy.length();
      if (dist <= effectiveRange) {
        player.getForwardDirection(_playerForward);
        const dot = dist > 0.001 ? _playerForward.dot(_toEnemy.normalize()) : 1;
        if (dot > -0.2 || dist < boss.hitRadius + 1.1) {
          const dealt = boss.receiveDamage(
            meleeDamage,
            player.root.position,
            audio,
          );
          if (dealt > 0) {
            onEnemyHit(dealt, boss.getHitCenter(_bossHitCenter), 'melee');
          }
        }
      }
    }

    return true;
  }

  /**
   * Launches a blazing 3D fireball traveling in the camera aim direction (Q or LMB when selected).
   */
  launchFireball(
    player: PlayerController,
    abilities: PlayerAbilities,
    playerHealth: PlayerHealth,
    cameraAimDir: THREE.Vector3,
    audio: AudioManager,
  ): 'launched' | 'locked' | 'no_mana' | 'cooldown' {
    if (playerHealth.isDead()) return 'cooldown';
    const fb = abilities.getAbility('fire_power');
    if (!fb.unlocked) return 'locked';
    if (fb.cooldownRemaining > 0) return 'cooldown';
    if (!playerHealth.hasMana(fb.manaCost)) return 'no_mana';

    playerHealth.consumeMana(fb.manaCost);
    abilities.triggerCooldown('fire_power');

    const damage =
      playerHealth.level >= 5
        ? 190
        : playerHealth.level >= 4
          ? 155
          : playerHealth.level >= 3
            ? 125
            : playerHealth.level >= 2
              ? 92
              : 48;
    this.spawnElementalProjectile(
      'fire',
      player,
      cameraAimDir,
      this.fireballSpeed,
      this.fireballMaxRange,
      damage,
      audio,
    );
    return 'launched';
  }

  /**
   * Launches a venomous emerald-green Poison Orb (E or LMB when selected)
   * dealing initial impact damage plus Poison Damage-over-Time on affected bosses.
   */
  launchPoisonOrb(
    player: PlayerController,
    abilities: PlayerAbilities,
    playerHealth: PlayerHealth,
    cameraAimDir: THREE.Vector3,
    audio: AudioManager,
  ): 'launched' | 'locked' | 'no_mana' | 'cooldown' {
    if (playerHealth.isDead()) return 'cooldown';
    const ps = abilities.getAbility('poison_power');
    if (!ps.unlocked) return 'locked';
    if (ps.cooldownRemaining > 0) return 'cooldown';
    if (!playerHealth.hasMana(ps.manaCost)) return 'no_mana';

    playerHealth.consumeMana(ps.manaCost);
    abilities.triggerCooldown('poison_power');

    const initialDamage =
      playerHealth.level >= 5
        ? 160
        : playerHealth.level >= 4
          ? 130
          : playerHealth.level >= 3
            ? 105
            : playerHealth.level >= 2
              ? 78
              : 54;
    this.spawnElementalProjectile(
      'poison',
      player,
      cameraAimDir,
      this.poisonSpeed,
      this.poisonMaxRange,
      initialDamage,
      audio,
    );
    return 'launched';
  }

  /**
   * Launches a white-purple silken Web Shot (R or LMB when selected)
   * dealing impact damage and briefly slowing the boss.
   */
  launchWebShot(
    player: PlayerController,
    abilities: PlayerAbilities,
    playerHealth: PlayerHealth,
    cameraAimDir: THREE.Vector3,
    audio: AudioManager,
  ): 'launched' | 'locked' | 'no_mana' | 'cooldown' {
    if (playerHealth.isDead()) return 'cooldown';
    const ws = abilities.getAbility('web_shooter');
    if (!ws.unlocked) return 'locked';
    if (ws.cooldownRemaining > 0) return 'cooldown';
    if (!playerHealth.hasMana(ws.manaCost)) return 'no_mana';

    playerHealth.consumeMana(ws.manaCost);
    abilities.triggerCooldown('web_shooter');

    const damage =
      playerHealth.level >= 5
        ? 172
        : playerHealth.level >= 4
          ? 140
          : playerHealth.level >= 3
            ? 115
            : playerHealth.level >= 2
              ? 84
              : 62;
    this.spawnElementalProjectile(
      'web',
      player,
      cameraAimDir,
      this.webSpeed,
      this.webMaxRange,
      damage,
      audio,
    );
    return 'launched';
  }

  private spawnElementalProjectile(
    element: ProjectileElement,
    player: PlayerController,
    cameraAimDir: THREE.Vector3,
    speed: number,
    maxRange: number,
    damage: number,
    audio: AudioManager,
  ): void {
    _aimDir.copy(cameraAimDir).normalize();
    if (_aimDir.y < -0.35) {
      _aimDir.y = -0.35;
      _aimDir.normalize();
    }

    const aimYaw = Math.atan2(_aimDir.x, _aimDir.z);
    if (element === 'fire') {
      player.triggerFireballCastFlash(aimYaw);
      audio.playFireballLaunch();
    } else if (element === 'poison') {
      player.triggerPoisonCastFlash(aimYaw);
      audio.playPoisonSpit();
    } else {
      player.triggerWebCastFlash(aimYaw);
      audio.playWebShoot();
    }

    _spawnPos
      .copy(player.root.position)
      .add(_muzzleOffset)
      .addScaledVector(_aimDir, 1.05);

    const group = new THREE.Group();
    group.position.copy(_spawnPos);

    const coreColor =
      element === 'fire' ? 0xfef08a : element === 'poison' ? 0xd9f99d : 0xffffff;
    const outerColor =
      element === 'fire' ? 0xf97316 : element === 'poison' ? 0x22c55e : 0xc084fc;
    const lightColor =
      element === 'fire' ? 0xff6b1a : element === 'poison' ? 0x22c55e : 0xd8b4fe;

    const coreMat = new THREE.MeshBasicMaterial({
      color: coreColor,
      transparent: true,
      opacity: 0.98,
    });
    const core = new THREE.Mesh(this.orbCoreGeo, coreMat);

    const outerMat = new THREE.MeshBasicMaterial({
      color: outerColor,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      wireframe: element === 'web',
    });
    const outer = new THREE.Mesh(this.orbOuterGeo, outerMat);

    let webRing: THREE.Mesh | undefined;
    if (element === 'web') {
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xf5f3ff,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      webRing = new THREE.Mesh(this.webBandGeo, ringMat);
      group.add(webRing);
    }

    const light = this.lightPool.acquire(group, lightColor, 14, 14, 1.6);

    group.add(core, outer);
    this.vfxRoot.add(group);

    this.activeProjectiles.push({
      element,
      group,
      core,
      outer,
      webRing,
      light,
      velocity: _aimDir.clone().multiplyScalar(speed),
      damage,
      traveled: 0,
      maxRange,
      trailAccum: 0,
      age: 0,
    });
  }

  private spawnTrailParticle(pos: THREE.Vector3, element: ProjectileElement): void {
    const color =
      element === 'fire'
        ? Math.random() > 0.4
          ? 0xf97316
          : 0xfacc15
        : element === 'poison'
          ? Math.random() > 0.4
            ? 0x22c55e
            : 0xa3e635
          : Math.random() > 0.45
            ? 0xf5f3ff
            : 0xc084fc;

    const position = _spawnPos.set(
      pos.x + (Math.random() - 0.5) * 0.28,
      pos.y + (Math.random() - 0.5) * 0.28,
      pos.z + (Math.random() - 0.5) * 0.28,
    );
    const velocity = _aimDir.set(
        (Math.random() - 0.5) * 1.4,
        0.9 + Math.random() * 1.3,
        (Math.random() - 0.5) * 1.4,
      );
    this.activeTrails.push(this.particlePool.acquire(
      this.vfxRoot, color, position, velocity, 0.75 + Math.random() * 0.7,
      0.85, 0.32 + Math.random() * 0.2,
    ));
  }

  private spawnExplosion(
    pos: THREE.Vector3,
    element: ProjectileElement,
    audio: AudioManager,
  ): void {
    if (element === 'fire') {
      audio.playFireballImpact();
    } else if (element === 'poison') {
      audio.playPoisonImpact();
    } else {
      audio.playWebImpact();
    }

    const group = new THREE.Group();
    group.position.copy(pos);

    const ringColor =
      element === 'fire' ? 0xfb923c : element === 'poison' ? 0x4ade80 : 0xe9d5ff;
    const sphereColor =
      element === 'fire' ? 0xfef08a : element === 'poison' ? 0xbef264 : 0xc084fc;
    const lightColor =
      element === 'fire' ? 0xff7b00 : element === 'poison' ? 0x22c55e : 0xa855f7;

    const ringMat = new THREE.MeshBasicMaterial({
      color: ringColor,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.explosionRingGeo, ringMat);

    const sphereMat = new THREE.MeshBasicMaterial({
      color: sphereColor,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      wireframe: element === 'web',
    });
    const sphere = new THREE.Mesh(this.explosionSphereGeo, sphereMat);

    const light = this.lightPool.acquire(group, lightColor, 26, 18, 1.5);
    group.add(ring, sphere);

    const sparks: TrailSpark[] = [];
    for (let i = 0; i < 18; i++) {
      const sColor =
        element === 'fire'
          ? i % 3 === 0
            ? 0xfef08a
            : i % 2 === 0
              ? 0xf97316
              : 0xef4444
          : element === 'poison'
            ? i % 3 === 0
              ? 0xd9f99d
              : i % 2 === 0
                ? 0x22c55e
                : 0x15803d
            : i % 3 === 0
              ? 0xffffff
              : i % 2 === 0
                ? 0xd8b4fe
                : 0x9333ea;
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.25) * Math.PI;
      const speed = 3.5 + Math.random() * 6.5;
      const velocity = _aimDir.set(
          Math.cos(theta) * Math.cos(phi) * speed,
          Math.abs(Math.sin(phi)) * speed + 1.2,
          Math.sin(theta) * Math.cos(phi) * speed,
        );
      sparks.push(this.particlePool.acquire(
        group, sColor, _orbPos.set(0, 0, 0), velocity,
        0.8 + Math.random() * 0.9, 0.95, 0.45 + Math.random() * 0.25,
      ));
    }

    this.vfxRoot.add(group);
    this.activeExplosions.push({
      group,
      ring,
      sphere,
      light,
      sparks,
      age: 0,
      maxAge: 0.62,
    });
  }

  update(
    delta: number,
    level: LevelBase,
    boss: BossEntity | null,
    playerPos: THREE.Vector3,
    audio: AudioManager,
    onEnemyHit: (
      damage: number,
      worldPos: THREE.Vector3,
      damageType: 'melee' | 'fire' | 'poison' | 'web',
    ) => void,
    onProjectileExplode: () => void,
  ): void {
    const colliders = level.getCircleColliders();
    // 1. Update melee slash arcs
    for (let i = this.activeSlashes.length - 1; i >= 0; i--) {
      const s = this.activeSlashes[i];
      s.age += delta;
      const t = s.age / s.maxAge;
      if (t >= 1) {
        this.vfxRoot.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        this.activeSlashes.splice(i, 1);
      } else {
        const sc = 0.75 + t * 1.45;
        s.mesh.scale.setScalar(sc);
        (s.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
      }
    }

    // 2. Update active Fireball, Poison & Web projectiles
    for (let i = this.activeProjectiles.length - 1; i >= 0; i--) {
      const proj = this.activeProjectiles[i];
      proj.age += delta;
      const stepDist = proj.velocity.length() * delta;
      proj.group.position.addScaledVector(proj.velocity, delta);
      proj.traveled += stepDist;

      proj.outer.rotation.x += delta * 9.0;
      proj.outer.rotation.y += delta * 11.5;
      if (proj.webRing) {
        proj.webRing.rotation.x += delta * 12.0;
        proj.webRing.rotation.z -= delta * 9.5;
      }
      const pulse = 1 + Math.sin(proj.age * 38) * 0.14;
      proj.outer.scale.setScalar(pulse);
      proj.light.intensity = 13 + Math.sin(proj.age * 45) * 3.5;

      proj.trailAccum += delta;
      if (proj.trailAccum >= 0.022) {
        proj.trailAccum = 0;
        this.spawnTrailParticle(proj.group.position, proj.element);
      }

      let impacted = false;

      if (boss && !boss.health.isDead()) {
        const hitCenter = boss.getHitCenter(_bossHitCenter);
        if (proj.group.position.distanceTo(hitCenter) <= boss.hitRadius + 0.65) {
          const dealt = boss.receiveDamage(proj.damage, playerPos, audio);
          if (dealt > 0) {
            onEnemyHit(dealt, hitCenter, proj.element);
          }
          if (proj.element === 'poison') {
            const dotPerSec = boss.level >= 5 ? 34 : boss.level >= 4 ? 26 : 20;
            boss.applyPoison(dotPerSec, 5.0);
          } else if (proj.element === 'web') {
            boss.applySlow?.(3.5, 0.45);
          }
          impacted = true;
        }
      }

      // Ground, cave walls & pillar/rock collider check
      if (!impacted) {
        const groundY = level.getGroundHeight(
          proj.group.position.x,
          proj.group.position.z,
        );
        if (proj.group.position.y <= groundY + 0.25) {
          impacted = true;
        } else if (
          Math.abs(proj.group.position.x) > 23.5 ||
          proj.group.position.z < -42 ||
          proj.group.position.z > 30 ||
          proj.group.position.y > 19.0
        ) {
          impacted = true;
        } else {
          for (let c = 0; c < colliders.length; c++) {
            const col = colliders[c];
            const dx = proj.group.position.x - col.x;
            const dz = proj.group.position.z - col.z;
            if (
              dx * dx + dz * dz < (col.radius + 0.35) * (col.radius + 0.35) &&
              proj.group.position.y < 5.5
            ) {
              impacted = true;
              break;
            }
          }
        }
      }

      if (impacted || proj.traveled >= proj.maxRange) {
        if (impacted) {
          this.spawnExplosion(proj.group.position, proj.element, audio);
          onProjectileExplode();
        }
        this.disposeProjectile(proj);
        this.activeProjectiles.splice(i, 1);
      }
    }

    // 3. Update trail sparks
    for (let i = this.activeTrails.length - 1; i >= 0; i--) {
      const tr = this.activeTrails[i];
      tr.age += delta;
      const t = tr.age / tr.maxAge;
      if (t >= 1) {
        this.particlePool.release(tr);
        this.activeTrails.splice(i, 1);
      } else {
        tr.mesh.position.addScaledVector(tr.velocity, delta);
        tr.mesh.scale.setScalar(Math.max(0.05, (1 - t) * 0.95));
        (tr.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
      }
    }

    // 4. Update explosions
    for (let i = this.activeExplosions.length - 1; i >= 0; i--) {
      const ex = this.activeExplosions[i];
      ex.age += delta;
      const t = ex.age / ex.maxAge;
      if (t >= 1) {
        this.disposeExplosion(ex);
        this.activeExplosions.splice(i, 1);
      } else {
        const ringSc = 0.6 + t * 3.6;
        ex.ring.scale.setScalar(ringSc);
        (ex.ring.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;

        const sphSc = 0.7 + Math.sin(t * Math.PI) * 1.9;
        ex.sphere.scale.setScalar(sphSc);
        (ex.sphere.material as THREE.MeshBasicMaterial).opacity =
          Math.max(0, 1 - t * 1.35) * 0.85;
        ex.light.intensity = (1 - t) * 26;

        for (let s = 0; s < ex.sparks.length; s++) {
          const sp = ex.sparks[s];
          sp.age += delta;
          sp.velocity.y -= 9.5 * delta;
          sp.mesh.position.addScaledVector(sp.velocity, delta);
          const st = Math.min(1, sp.age / sp.maxAge);
          sp.mesh.scale.setScalar(Math.max(0.05, 1 - st));
          (sp.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - st;
        }
      }
    }

    // 5. Update boss-to-Rimuru energy absorption stream orbs
    for (let i = this.absorptionOrbs.length - 1; i >= 0; i--) {
      const orb = this.absorptionOrbs[i];
      orb.age += delta;
      if (orb.age < orb.delay) continue;
      orb.mesh.visible = true;
      const t = (orb.age - orb.delay) / orb.duration;
      if (t >= 1) {
        this.vfxRoot.remove(orb.mesh);
        (orb.mesh.material as THREE.Material).dispose();
        this.absorptionOrbs.splice(i, 1);
      } else {
        // Quadratic Bezier curve sweeping gracefully into Rimuru's core
        const inv = 1 - t;
        const targetX = playerPos.x;
        const targetY = playerPos.y + 0.6;
        const targetZ = playerPos.z;
        const midX = (orb.startPos.x + targetX) * 0.5 + orb.ctrlOffset.x;
        const midY = (orb.startPos.y + targetY) * 0.5 + orb.ctrlOffset.y;
        const midZ = (orb.startPos.z + targetZ) * 0.5 + orb.ctrlOffset.z;

        _orbPos.set(
          inv * inv * orb.startPos.x + 2 * inv * t * midX + t * t * targetX,
          inv * inv * orb.startPos.y + 2 * inv * t * midY + t * t * targetY,
          inv * inv * orb.startPos.z + 2 * inv * t * midZ + t * t * targetZ,
        );
        orb.mesh.position.copy(_orbPos);
        orb.mesh.scale.setScalar(1.4 * (1 - t * 0.55));
      }
    }
  }

  private disposeProjectile(proj: ActiveProjectile): void {
    this.lightPool.release(proj.light);
    this.vfxRoot.remove(proj.group);
    (proj.core.material as THREE.Material).dispose();
    (proj.outer.material as THREE.Material).dispose();
    if (proj.webRing) {
      (proj.webRing.material as THREE.Material).dispose();
    }
  }

  private disposeExplosion(ex: ActiveExplosion): void {
    this.lightPool.release(ex.light);
    this.vfxRoot.remove(ex.group);
    (ex.ring.material as THREE.Material).dispose();
    (ex.sphere.material as THREE.Material).dispose();
    ex.sparks.forEach((sp) => this.particlePool.release(sp));
  }

  clearAll(): void {
    this.activeSlashes.forEach((s) => {
      this.vfxRoot.remove(s.mesh);
      (s.mesh.material as THREE.Material).dispose();
    });
    this.activeSlashes.length = 0;

    this.activeProjectiles.forEach((p) => this.disposeProjectile(p));
    this.activeProjectiles.length = 0;

    this.activeTrails.forEach((tr) => {
      this.particlePool.release(tr);
    });
    this.activeTrails.length = 0;

    this.activeExplosions.forEach((ex) => this.disposeExplosion(ex));
    this.activeExplosions.length = 0;

    this.absorptionOrbs.forEach((orb) => {
      this.vfxRoot.remove(orb.mesh);
      (orb.mesh.material as THREE.Material).dispose();
    });
    this.absorptionOrbs.length = 0;
  }

  dispose(): void {
    this.clearAll();
    this.scene.remove(this.vfxRoot);
    this.slashGeo.dispose();
    this.orbCoreGeo.dispose();
    this.orbOuterGeo.dispose();
    this.webBandGeo.dispose();
    this.sparkGeo.dispose();
    this.particlePool.dispose();
    this.explosionRingGeo.dispose();
    this.explosionSphereGeo.dispose();
    void this.textures;
  }
}
