import * as THREE from 'three';
import type { ProceduralTextureSet } from './AssetLoader';
import type { AudioManager } from './AudioManager';
import type { LevelBase } from './levels/LevelBase';
import { VfxParticlePool, type PooledParticle } from './VfxParticlePool';
import { VfxPointLightPool } from './VfxParticlePool';

interface PoisonSpitProjectile {
  group: THREE.Group;
  core: THREE.Mesh;
  outer: THREE.Mesh;
  light: THREE.PointLight;
  velocity: THREE.Vector3;
  damage: number;
  age: number;
  maxAge: number;
  trailAccum: number;
}

interface ActivePoisonCloud {
  group: THREE.Group;
  ring: THREE.Mesh;
  mist: THREE.Points;
  baseOffsets: Float32Array;
  radius: number;
  age: number;
  duration: number;
  damagePerTick: number;
  tickCooldown: number;
}

interface ShockwaveBurst {
  group: THREE.Group;
  ring: THREE.Mesh;
  innerRing: THREE.Mesh;
  light: THREE.PointLight;
  age: number;
  maxAge: number;
  maxRadius: number;
}

type AcidSpark = PooledParticle;

const _knockDir = new THREE.Vector3();
const _particleVelocity = new THREE.Vector3();

/**
 * Modular boss attack VFX & hazard controller for the Black Serpent:
 * - Attack 1: Poison Spit projectiles & corrosive splashes
 * - Attack 2: Serpent Strike impact flashes
 * - Attack 3: Lingering Poison Cloud area hazards
 * - Attack 4: Body Slam ground warning telegraph & shockwave rings
 */
export class SerpentAttacks {
  private readonly root = new THREE.Group();
  private readonly textures: ProceduralTextureSet;

  private readonly spitCoreGeo = new THREE.SphereGeometry(0.28, 12, 10);
  private readonly spitOuterGeo = new THREE.IcosahedronGeometry(0.46, 1);
  private readonly sparkGeo = new THREE.SphereGeometry(0.11, 8, 6);
  private readonly ringGeo = new THREE.RingGeometry(0.65, 1.0, 32);
  private readonly warningGeo = new THREE.RingGeometry(0.82, 1.0, 32);

  private readonly spits: PoisonSpitProjectile[] = [];
  private readonly clouds: ActivePoisonCloud[] = [];
  private readonly shockwaves: ShockwaveBurst[] = [];
  private readonly sparks: AcidSpark[] = [];
  private readonly particlePool = new VfxParticlePool(this.sparkGeo);
  private readonly lightPool = new VfxPointLightPool();

  private warningRing: THREE.Mesh;

  constructor(scene: THREE.Scene, textures: ProceduralTextureSet) {
    this.textures = textures;
    this.ringGeo.rotateX(-Math.PI / 2);
    this.warningGeo.rotateX(-Math.PI / 2);

    const warnMat = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.warningRing = new THREE.Mesh(this.warningGeo, warnMat);
    this.warningRing.visible = false;
    this.root.add(this.warningRing);

    scene.add(this.root);
  }

  /**
   * Displays a pulsing floor telegraph ring during Body Slam or Poison Cloud preparation.
   */
  showTelegraphRing(
    center: THREE.Vector3,
    radius: number,
    progress: number,
    colorHex: number,
  ): void {
    this.warningRing.visible = true;
    this.warningRing.position.set(center.x, center.y + 0.09, center.z);
    this.warningRing.scale.setScalar(radius * (0.45 + progress * 0.55));
    const mat = this.warningRing.material as THREE.MeshBasicMaterial;
    mat.color.setHex(colorHex);
    mat.opacity = 0.25 + progress * 0.55;
  }

  hideTelegraphRing(): void {
    this.warningRing.visible = false;
  }

  /**
   * Attack 1: Launches a green venomous projectile from the serpent's mouth toward Rimuru.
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
    const core = new THREE.Mesh(this.spitCoreGeo, coreMat);

    const outerMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outer = new THREE.Mesh(this.spitOuterGeo, outerMat);

    const light = this.lightPool.acquire(group, 0x22c55e, 10, 10, 1.6);
    group.add(core, outer, light);
    this.root.add(group);

    this.spits.push({
      group,
      core,
      outer,
      light,
      velocity: dir.multiplyScalar(speed),
      damage,
      age: 0,
      maxAge: 2.8,
      trailAccum: 0,
    });
  }

  /**
   * Attack 3: Releases a lingering green poisonous cloud around the specified arena point.
   */
  spawnPoisonCloud(
    center: THREE.Vector3,
    radius: number,
    duration: number,
    damagePerTick: number,
  ): void {
    const group = new THREE.Group();
    group.position.set(center.x, center.y + 0.08, center.z);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.ringGeo, ringMat);
    ring.scale.setScalar(radius);

    const count = 48;
    const positions = new Float32Array(count * 3);
    const baseOffsets = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * radius * 0.92;
      const x = Math.cos(a) * r;
      const y = 0.25 + Math.random() * 1.9;
      const z = Math.sin(a) * r;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      baseOffsets[i * 3] = x;
      baseOffsets[i * 3 + 1] = y;
      baseOffsets[i * 3 + 2] = z;
    }

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0x4ade80,
      map: this.textures.particleGlow,
      size: 2.3,
      transparent: true,
      opacity: 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mist = new THREE.Points(pGeo, pMat);
    mist.frustumCulled = false;

    group.add(ring, mist);
    this.root.add(group);

    this.clouds.push({
      group,
      ring,
      mist,
      baseOffsets,
      radius,
      age: 0,
      duration,
      damagePerTick,
      tickCooldown: 0.25,
    });
  }

  /**
   * Attack 4 (and Attack 2 strike impact): Expanding ground shockwave ring & toxic sparks.
   */
  spawnSlamShockwave(
    center: THREE.Vector3,
    maxRadius: number,
    primaryHex = 0xa855f7,
    secondaryHex = 0x22c55e,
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
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const innerRing = new THREE.Mesh(this.ringGeo, r2Mat);
    const light = this.lightPool.acquire(group, secondaryHex, 20, 18, 1.5);

    group.add(ring, innerRing, light);
    this.root.add(group);

    this.shockwaves.push({
      group,
      ring,
      innerRing,
      light,
      age: 0,
      maxAge: 0.65,
      maxRadius,
    });

    this.spawnAcidSplash(center, 16, secondaryHex);
  }

  spawnAcidSplash(pos: THREE.Vector3, count = 12, colorHex = 0x4ade80): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.6 + Math.random() * 5.2;
      _particleVelocity.set(
          Math.cos(a) * spd,
          2.2 + Math.random() * 4.2,
          Math.sin(a) * spd,
        );
      this.sparks.push(this.particlePool.acquire(
        this.root, i % 3 === 0 ? 0xd9f99d : colorHex, pos, _particleVelocity,
        0.8 + Math.random() * 0.9, 0.92, 0.42 + Math.random() * 0.25,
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
  ): void {
    // 1. Update Poison Spit projectiles
    for (let i = this.spits.length - 1; i >= 0; i--) {
      const s = this.spits[i];
      s.age += delta;
      s.group.position.addScaledVector(s.velocity, delta);
      s.outer.rotation.x += delta * 8;
      s.outer.rotation.y += delta * 10;

      s.trailAccum += delta;
      if (s.trailAccum >= 0.032) {
        s.trailAccum = 0;
        this.spawnAcidSplash(s.group.position, 1, 0x22c55e);
      }

      let hit = false;
      // Player collision check
      if (!playerDead) {
        const dx = s.group.position.x - playerPos.x;
        const dy = s.group.position.y - (playerPos.y + 0.55);
        const dz = s.group.position.z - playerPos.z;
        if (dx * dx + dy * dy + dz * dz <= 1.25 * 1.25) {
          _knockDir.copy(s.velocity).setY(0).normalize();
          onPlayerDamaged(s.damage, _knockDir.clone(), true);
          audio.playPoisonImpact();
          this.spawnAcidSplash(s.group.position, 14, 0x4ade80);
          hit = true;
        }
      }

      // Ground or pillar collision check
      if (!hit) {
        const gy = level.getGroundHeight(s.group.position.x, s.group.position.z);
        if (s.group.position.y <= gy + 0.2) {
          audio.playPoisonImpact();
          this.spawnAcidSplash(s.group.position, 10, 0x22c55e);
          hit = true;
        } else {
          const cols = level.getCircleColliders();
          for (let c = 0; c < cols.length; c++) {
            const col = cols[c];
            const dx = s.group.position.x - col.x;
            const dz = s.group.position.z - col.z;
            if (dx * dx + dz * dz < (col.radius + 0.35) * (col.radius + 0.35)) {
              audio.playPoisonImpact();
              this.spawnAcidSplash(s.group.position, 10, 0x22c55e);
              hit = true;
              break;
            }
          }
        }
      }

      if (hit || s.age >= s.maxAge) {
        this.lightPool.release(s.light);
        this.root.remove(s.group);
        (s.core.material as THREE.Material).dispose();
        (s.outer.material as THREE.Material).dispose();
        this.spits.splice(i, 1);
      }
    }

    // 2. Update lingering Poison Clouds
    for (let i = this.clouds.length - 1; i >= 0; i--) {
      const c = this.clouds[i];
      c.age += delta;
      if (c.age >= c.duration) {
        this.root.remove(c.group);
        (c.ring.material as THREE.Material).dispose();
        c.mist.geometry.dispose();
        (c.mist.material as THREE.Material).dispose();
        this.clouds.splice(i, 1);
        continue;
      }

      const fade =
        c.age < 0.4
          ? c.age / 0.4
          : c.age > c.duration - 0.8
            ? (c.duration - c.age) / 0.8
            : 1;
      (c.ring.material as THREE.MeshBasicMaterial).opacity = 0.45 * fade;
      (c.mist.material as THREE.PointsMaterial).opacity = 0.46 * fade;

      // Animate billowing poison mist
      const posAttr = c.mist.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let p = 0; p < posAttr.count; p++) {
        const p3 = p * 3;
        arr[p3] = c.baseOffsets[p3] + Math.sin(c.age * 1.7 + p) * 0.55;
        arr[p3 + 1] =
          c.baseOffsets[p3 + 1] + Math.sin(c.age * 2.2 + p * 0.7) * 0.35;
        arr[p3 + 2] = c.baseOffsets[p3 + 2] + Math.cos(c.age * 1.5 + p) * 0.55;
      }
      posAttr.needsUpdate = true;

      // Periodic poison damage if Rimuru stays inside cloud
      c.tickCooldown -= delta;
      if (!playerDead && c.tickCooldown <= 0 && fade > 0.35) {
        const dx = playerPos.x - c.group.position.x;
        const dz = playerPos.z - c.group.position.z;
        if (dx * dx + dz * dz <= c.radius * c.radius) {
          c.tickCooldown = 0.78;
          _knockDir.set(dx, 0, dz);
          if (_knockDir.lengthSq() > 0.001) _knockDir.normalize();
          else _knockDir.set(0, 0, 1);
          onPlayerDamaged(c.damagePerTick, _knockDir.multiplyScalar(0.35), true);
        }
      }
    }

    // 3. Update Body Slam shockwaves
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
        sw.ring.scale.setScalar(0.5 + eased * sw.maxRadius);
        sw.innerRing.scale.setScalar(0.3 + eased * sw.maxRadius * 0.72);
        (sw.ring.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.9;
        (sw.innerRing.material as THREE.MeshBasicMaterial).opacity =
          (1 - t) * 0.78;
        sw.light.intensity = (1 - t) * 20;
      }
    }

    // 4. Update acid splashes & sparks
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

  clearAll(): void {
    this.hideTelegraphRing();

    this.spits.forEach((s) => {
      this.lightPool.release(s.light);
      this.root.remove(s.group);
      (s.core.material as THREE.Material).dispose();
      (s.outer.material as THREE.Material).dispose();
    });
    this.spits.length = 0;

    this.clouds.forEach((c) => {
      this.root.remove(c.group);
      (c.ring.material as THREE.Material).dispose();
      c.mist.geometry.dispose();
      (c.mist.material as THREE.Material).dispose();
    });
    this.clouds.length = 0;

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
    this.spitCoreGeo.dispose();
    this.spitOuterGeo.dispose();
    this.sparkGeo.dispose();
    this.particlePool.dispose();
    this.ringGeo.dispose();
    this.warningGeo.dispose();
    (this.warningRing.material as THREE.Material).dispose();
  }
}
