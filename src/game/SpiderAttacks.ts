import * as THREE from 'three';
import type { AudioManager } from './AudioManager';
import type { LevelBase } from './levels/LevelBase';
import { VfxParticlePool, VfxPointLightPool, type PooledParticle } from './VfxParticlePool';

interface SpiderProjectile {
  kind: 'web' | 'poison';
  group: THREE.Group;
  core: THREE.Mesh;
  outer: THREE.Mesh;
  band: THREE.Mesh | null;
  light: THREE.PointLight;
  velocity: THREE.Vector3;
  damage: number;
  age: number;
  maxAge: number;
  trailAccum: number;
}

interface ImpactBurstRing {
  group: THREE.Group;
  ring: THREE.Mesh;
  innerRing: THREE.Mesh;
  light: THREE.PointLight;
  age: number;
  maxAge: number;
  maxRadius: number;
}

type SpiderSpark = PooledParticle;

const _knockDir = new THREE.Vector3();
const _particleVelocity = new THREE.Vector3();

/**
 * Modular boss attack VFX & projectile manager for the Giant Spider (Level 3):
 * - Attack 1 (Venom Bite): Crimson-violet close-range impact ring & venom sparks
 * - Attack 2 (Web Projectile): White-purple spinning silk orb that deals damage & briefly slows Rimuru
 * - Attack 3 (Poison Spit): Glowing emerald venomous orb with visible green impact splash
 */
export class SpiderAttacks {
  private readonly root = new THREE.Group();

  private readonly webCoreGeo = new THREE.SphereGeometry(0.3, 12, 10);
  private readonly webShellGeo = new THREE.IcosahedronGeometry(0.52, 1);
  private readonly webBandGeo = new THREE.TorusGeometry(0.58, 0.055, 6, 16);

  private readonly poisonCoreGeo = new THREE.SphereGeometry(0.28, 12, 10);
  private readonly poisonOuterGeo = new THREE.IcosahedronGeometry(0.46, 1);

  private readonly sparkGeo = new THREE.SphereGeometry(0.11, 8, 6);
  private readonly ringGeo = new THREE.RingGeometry(0.65, 1.0, 32);
  private readonly warningGeo = new THREE.RingGeometry(0.82, 1.0, 32);

  private readonly projectiles: SpiderProjectile[] = [];
  private readonly shockwaves: ImpactBurstRing[] = [];
  private readonly sparks: SpiderSpark[] = [];
  private readonly particlePool = new VfxParticlePool(this.sparkGeo);
  private readonly lightPool = new VfxPointLightPool();
  private readonly warningRing: THREE.Mesh;

  constructor(scene: THREE.Scene) {
    this.ringGeo.rotateX(-Math.PI / 2);
    this.warningGeo.rotateX(-Math.PI / 2);

    const warnMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.warningRing = new THREE.Mesh(this.warningGeo, warnMat);
    this.warningRing.visible = false;
    this.root.add(this.warningRing);

    scene.add(this.root);
  }

  showTelegraphRing(
    center: THREE.Vector3,
    radius: number,
    progress: number,
    colorHex: number,
  ): void {
    this.warningRing.visible = true;
    this.warningRing.position.set(center.x, center.y + 0.09, center.z);
    this.warningRing.scale.setScalar(radius * (0.48 + progress * 0.52));
    const mat = this.warningRing.material as THREE.MeshBasicMaterial;
    mat.color.setHex(colorHex);
    mat.opacity = 0.24 + progress * 0.56;
  }

  hideTelegraphRing(): void {
    this.warningRing.visible = false;
  }

  /**
   * Attack 2: Launches a visible white-purple web projectile in 3D space toward Rimuru.
   */
  spawnWebProjectile(
    origin: THREE.Vector3,
    targetPos: THREE.Vector3,
    speed: number,
    damage: number,
    spreadAngleRad = 0,
  ): void {
    const dir = new THREE.Vector3()
      .subVectors(
        new THREE.Vector3(targetPos.x, targetPos.y + 0.6, targetPos.z),
        origin,
      )
      .normalize();

    if (spreadAngleRad !== 0) {
      dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), spreadAngleRad);
    }

    const group = new THREE.Group();
    group.position.copy(origin);

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfaf5ff,
      transparent: true,
      opacity: 0.96,
    });
    const core = new THREE.Mesh(this.webCoreGeo, coreMat);

    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      wireframe: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outer = new THREE.Mesh(this.webShellGeo, outerMat);

    const bandMat = new THREE.MeshBasicMaterial({
      color: 0xe9d5ff,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const band = new THREE.Mesh(this.webBandGeo, bandMat);

    const light = this.lightPool.acquire(group, 0xc084fc, 11, 12, 1.5);
    group.add(core, outer, band, light);
    this.root.add(group);

    this.projectiles.push({
      kind: 'web',
      group,
      core,
      outer,
      band,
      light,
      velocity: dir.multiplyScalar(speed),
      damage,
      age: 0,
      maxAge: 2.9,
      trailAccum: 0,
    });
  }

  /**
   * Attack 3: Launches a glowing green poisonous spit projectile toward Rimuru.
   */
  spawnPoisonSpit(
    origin: THREE.Vector3,
    targetPos: THREE.Vector3,
    speed: number,
    damage: number,
    spreadAngleRad = 0,
  ): void {
    const dir = new THREE.Vector3()
      .subVectors(
        new THREE.Vector3(targetPos.x, targetPos.y + 0.6, targetPos.z),
        origin,
      )
      .normalize();

    if (spreadAngleRad !== 0) {
      dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), spreadAngleRad);
    }

    const group = new THREE.Group();
    group.position.copy(origin);

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xd9f99d,
      transparent: true,
      opacity: 0.96,
    });
    const core = new THREE.Mesh(this.poisonCoreGeo, coreMat);

    const outerMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.84,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outer = new THREE.Mesh(this.poisonOuterGeo, outerMat);

    const light = this.lightPool.acquire(group, 0x22c55e, 11, 12, 1.5);
    group.add(core, outer, light);
    this.root.add(group);

    this.projectiles.push({
      kind: 'poison',
      group,
      core,
      outer,
      band: null,
      light,
      velocity: dir.multiplyScalar(speed),
      damage,
      age: 0,
      maxAge: 2.8,
      trailAccum: 0,
    });
  }

  /**
   * Attack 1 (Venom Bite) impact flash & expanding ground shockwave.
   */
  spawnBiteImpact(
    center: THREE.Vector3,
    maxRadius: number,
    primaryHex = 0xef4444,
    secondaryHex = 0xa855f7,
  ): void {
    const group = new THREE.Group();
    group.position.set(center.x, center.y + 0.14, center.z);

    const r1Mat = new THREE.MeshBasicMaterial({
      color: primaryHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.ringGeo, r1Mat);

    const r2Mat = new THREE.MeshBasicMaterial({
      color: secondaryHex,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const innerRing = new THREE.Mesh(this.ringGeo, r2Mat);
    const light = this.lightPool.acquire(group, primaryHex, 18, 16, 1.5);

    group.add(ring, innerRing, light);
    this.root.add(group);

    this.shockwaves.push({
      group,
      ring,
      innerRing,
      light,
      age: 0,
      maxAge: 0.55,
      maxRadius,
    });

    this.spawnSplash(center, 14, primaryHex, secondaryHex);
  }

  spawnSplash(
    pos: THREE.Vector3,
    count = 12,
    primaryHex = 0x4ade80,
    accentHex = 0xd9f99d,
  ): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 5.2;
      _particleVelocity.set(
          Math.cos(a) * spd,
          2.0 + Math.random() * 4.2,
          Math.sin(a) * spd,
        );
      this.sparks.push(this.particlePool.acquire(
        this.root, i % 3 === 0 ? accentHex : primaryHex, pos, _particleVelocity,
        0.8 + Math.random() * 0.95, 0.92, 0.4 + Math.random() * 0.26,
      ));
    }
  }

  update(
    delta: number,
    playerPos: THREE.Vector3,
    playerDead: boolean,
    level: LevelBase,
    audio: AudioManager,
    onPlayerDamaged: (
      damage: number,
      knockbackDir: THREE.Vector3,
      isPoison: boolean,
    ) => void,
    onPlayerSlowed?: (duration: number, speedFactor: number) => void,
  ): void {
    // 1. Update active Web & Poison projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += delta;
      p.group.position.addScaledVector(p.velocity, delta);
      p.outer.rotation.x += delta * 8.5;
      p.outer.rotation.y += delta * 10.5;
      if (p.band) {
        p.band.rotation.x += delta * 11.0;
        p.band.rotation.z -= delta * 8.0;
      }

      p.trailAccum += delta;
      if (p.trailAccum >= 0.032) {
        p.trailAccum = 0;
        if (p.kind === 'web') {
          this.spawnSplash(p.group.position, 1, 0xc084fc, 0xfaf5ff);
        } else {
          this.spawnSplash(p.group.position, 1, 0x22c55e, 0xd9f99d);
        }
      }

      let hit = false;

      // Player impact check
      if (!playerDead) {
        const dx = p.group.position.x - playerPos.x;
        const dy = p.group.position.y - (playerPos.y + 0.55);
        const dz = p.group.position.z - playerPos.z;
        const hitDist = p.kind === 'web' ? 1.32 : 1.25;
        if (dx * dx + dy * dy + dz * dz <= hitDist * hitDist) {
          _knockDir.copy(p.velocity).setY(0).normalize();
          if (p.kind === 'web') {
            onPlayerDamaged(p.damage, _knockDir.clone(), false);
            onPlayerSlowed?.(3.2, 0.52);
            audio.playWebImpact();
            this.spawnSplash(p.group.position, 16, 0xc084fc, 0xfaf5ff);
          } else {
            onPlayerDamaged(p.damage, _knockDir.clone(), true);
            audio.playPoisonImpact();
            this.spawnSplash(p.group.position, 16, 0x4ade80, 0xd9f99d);
          }
          hit = true;
        }
      }

      // Ground or stone pillar collider impact check
      if (!hit) {
        const gy = level.getGroundHeight(p.group.position.x, p.group.position.z);
        if (p.group.position.y <= gy + 0.22) {
          if (p.kind === 'web') {
            audio.playWebImpact();
            this.spawnSplash(p.group.position, 10, 0xc084fc, 0xfaf5ff);
          } else {
            audio.playPoisonImpact();
            this.spawnSplash(p.group.position, 10, 0x22c55e, 0xd9f99d);
          }
          hit = true;
        } else {
          const cols = level.getCircleColliders();
          for (let c = 0; c < cols.length; c++) {
            const col = cols[c];
            const dx = p.group.position.x - col.x;
            const dz = p.group.position.z - col.z;
            if (dx * dx + dz * dz < (col.radius + 0.36) * (col.radius + 0.36)) {
              if (p.kind === 'web') {
                audio.playWebImpact();
                this.spawnSplash(p.group.position, 10, 0xc084fc, 0xfaf5ff);
              } else {
                audio.playPoisonImpact();
                this.spawnSplash(p.group.position, 10, 0x22c55e, 0xd9f99d);
              }
              hit = true;
              break;
            }
          }
        }
      }

      if (hit || p.age >= p.maxAge) {
        this.disposeProjectile(p);
        this.projectiles.splice(i, 1);
      }
    }

    // 2. Update expanding shockwave rings
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += delta;
      const t = sw.age / sw.maxAge;
      if (t >= 1) {
        this.lightPool.release(sw.light);
        this.root.remove(sw.group);
        (sw.ring.material as THREE.Material).dispose();
        (sw.innerRing.material as THREE.Material).dispose();
        this.shockwaves.splice(i, 1);
      } else {
        const eased = 1 - Math.pow(1 - t, 2);
        sw.ring.scale.setScalar(0.45 + eased * sw.maxRadius);
        sw.innerRing.scale.setScalar(0.28 + eased * sw.maxRadius * 0.72);
        (sw.ring.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.9;
        (sw.innerRing.material as THREE.MeshBasicMaterial).opacity =
          (1 - t) * 0.78;
        sw.light.intensity = (1 - t) * 18;
      }
    }

    // 3. Update splash & trail sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.age += delta;
      const t = sp.age / sp.maxAge;
      if (t >= 1) {
        this.particlePool.release(sp);
        this.sparks.splice(i, 1);
      } else {
        sp.velocity.y -= 10.5 * delta;
        sp.mesh.position.addScaledVector(sp.velocity, delta);
        sp.mesh.scale.setScalar(Math.max(0.05, 1 - t));
        (sp.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.9;
      }
    }
  }

  private disposeProjectile(p: SpiderProjectile): void {
    this.lightPool.release(p.light);
    this.root.remove(p.group);
    (p.core.material as THREE.Material).dispose();
    (p.outer.material as THREE.Material).dispose();
    if (p.band) {
      (p.band.material as THREE.Material).dispose();
    }
  }

  clearAll(): void {
    this.hideTelegraphRing();

    this.projectiles.forEach((p) => this.disposeProjectile(p));
    this.projectiles.length = 0;

    this.shockwaves.forEach((sw) => {
      this.lightPool.release(sw.light);
      this.root.remove(sw.group);
      (sw.ring.material as THREE.Material).dispose();
      (sw.innerRing.material as THREE.Material).dispose();
    });
    this.shockwaves.length = 0;

    this.sparks.forEach((sp) => {
      this.particlePool.release(sp);
    });
    this.sparks.length = 0;
  }

  dispose(scene: THREE.Scene): void {
    this.clearAll();
    scene.remove(this.root);
    this.webCoreGeo.dispose();
    this.webShellGeo.dispose();
    this.webBandGeo.dispose();
    this.poisonCoreGeo.dispose();
    this.poisonOuterGeo.dispose();
    this.sparkGeo.dispose();
    this.particlePool.dispose();
    this.ringGeo.dispose();
    this.warningGeo.dispose();
    (this.warningRing.material as THREE.Material).dispose();
  }
}
