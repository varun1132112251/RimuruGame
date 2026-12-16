import * as THREE from 'three';
import type { AudioManager } from './AudioManager';
import type { LevelBase } from './levels/LevelBase';
import { VfxParticlePool, VfxPointLightPool, type PooledParticle } from './VfxParticlePool';

interface PendingThunderStrike {
  group: THREE.Group;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  targetPos: THREE.Vector3;
  radius: number;
  delay: number;
  age: number;
  damage: number;
}

interface ActiveLightningBolt {
  group: THREE.Group;
  column: THREE.Mesh;
  ring: THREE.Mesh;
  arcLines: THREE.Line[];
  light: THREE.PointLight;
  age: number;
  maxAge: number;
  maxRadius: number;
}

interface LightningProjectile {
  group: THREE.Group;
  core: THREE.Mesh;
  halo: THREE.Mesh;
  ring: THREE.Mesh;
  light: THREE.PointLight;
  velocity: THREE.Vector3;
  speed: number;
  damage: number;
  age: number;
  maxAge: number;
  trackingTime: number;
  trailAccum: number;
}

type ElectricSpark = PooledParticle;

interface WingShockwave {
  group: THREE.Group;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  dome?: THREE.Mesh;
  light: THREE.PointLight;
  sparks: ElectricSpark[];
  maxRadius: number;
  age: number;
  maxAge: number;
}

const _tmpDir = new THREE.Vector3();
const _tmpKnock = new THREE.Vector3();
const _beamStart = new THREE.Vector3();
const _beamEnd = new THREE.Vector3();
const _closestPt = new THREE.Vector3();
const _segVec = new THREE.Vector3();
const _toPt = new THREE.Vector3();
const _particleVelocity = new THREE.Vector3();

/**
 * Modular Lightning & Storm Attack VFX + Projectile system for Veldora (Thunder Dragon).
 * Implements visual telegraphs, projectiles, beams, sky bolts, shockwaves, and fair
 * collision checks for all 5 Thunder Dragon attacks:
 *  1. Lightning Breath (beam + jagged crackling arcs)
 *  2. Thunder Strike (ground warning circle -> vertical sky bolt + AoE blast)
 *  3. Lightning Projectiles (homing electric spheres with limited tracking)
 *  4. Wing Slam (ground radial telegraph + electric shockwave)
 *  5. Storm Apocalypse (multi-strike storm + final colossal electric dome)
 */
export class DragonAttacks {
  private readonly scene: THREE.Scene;
  private readonly vfxRoot = new THREE.Group();
  private readonly particlePool: VfxParticlePool;
  private readonly lightPool = new VfxPointLightPool();

  // Shared reusable geometries (disposed cleanly on teardown)
  private readonly ringGeo: THREE.RingGeometry;
  private readonly innerRingGeo: THREE.RingGeometry;
  private readonly boltColumnGeo: THREE.CylinderGeometry;
  private readonly projCoreGeo: THREE.SphereGeometry;
  private readonly projHaloGeo: THREE.IcosahedronGeometry;
  private readonly projRingGeo: THREE.TorusGeometry;
  private readonly sparkGeo: THREE.OctahedronGeometry;
  private readonly domeGeo: THREE.SphereGeometry;

  // Persistent reusable telegraph & beam visuals
  private readonly wingTelegraph: THREE.Mesh;
  private readonly wingTelegraphMat: THREE.MeshBasicMaterial;
  private readonly breathLane: THREE.Mesh;
  private readonly breathLaneMat: THREE.MeshBasicMaterial;
  private readonly breathGroup: THREE.Group;
  private readonly breathCore: THREE.Mesh;
  private readonly breathOuter: THREE.Mesh;
  private readonly breathArcs: THREE.Line[] = [];
  private readonly breathLight: THREE.PointLight;

  // Active dynamic attack instances
  private readonly pendingStrikes: PendingThunderStrike[] = [];
  private readonly activeBolts: ActiveLightningBolt[] = [];
  private readonly projectiles: LightningProjectile[] = [];
  private readonly shockwaves: WingShockwave[] = [];
  private readonly sparks: ElectricSpark[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.scene.add(this.vfxRoot);

    this.ringGeo = new THREE.RingGeometry(0.82, 1.0, 36);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.innerRingGeo = new THREE.RingGeometry(0.05, 0.96, 32);
    this.innerRingGeo.rotateX(-Math.PI / 2);

    this.boltColumnGeo = new THREE.CylinderGeometry(0.42, 0.85, 24.0, 12, 1, true);
    this.boltColumnGeo.translate(0, 12.0, 0);

    this.projCoreGeo = new THREE.SphereGeometry(0.36, 12, 10);
    this.projHaloGeo = new THREE.IcosahedronGeometry(0.62, 1);
    this.projRingGeo = new THREE.TorusGeometry(0.76, 0.06, 8, 20);
    this.sparkGeo = new THREE.OctahedronGeometry(0.16, 0);
    this.particlePool = new VfxParticlePool(this.sparkGeo);
    this.domeGeo = new THREE.SphereGeometry(1.0, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.55);

    // 1. Wing Slam / Storm Apocalypse ground telegraph ring
    this.wingTelegraphMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.wingTelegraph = new THREE.Mesh(this.ringGeo, this.wingTelegraphMat);
    this.wingTelegraph.visible = false;
    this.vfxRoot.add(this.wingTelegraph);

    // 2. Lightning Breath ground telegraph lane
    const laneGeo = new THREE.PlaneGeometry(3.2, 24.0);
    laneGeo.rotateX(-Math.PI / 2);
    laneGeo.translate(0, 0, 12.0);
    this.breathLaneMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.breathLane = new THREE.Mesh(laneGeo, this.breathLaneMat);
    this.breathLane.visible = false;
    this.vfxRoot.add(this.breathLane);

    // 3. Lightning Breath 3D Beam Group (extends along +Z from origin, length = 1 scaled dynamically)
    this.breathGroup = new THREE.Group();
    this.breathGroup.visible = false;

    const beamCoreGeo = new THREE.CylinderGeometry(0.36, 0.52, 1.0, 12, 1, true);
    beamCoreGeo.rotateX(Math.PI / 2);
    beamCoreGeo.translate(0, 0, 0.5);
    const beamCoreMat = new THREE.MeshBasicMaterial({
      color: 0xf0f9ff,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.breathCore = new THREE.Mesh(beamCoreGeo, beamCoreMat);

    const beamOuterGeo = new THREE.CylinderGeometry(0.88, 1.25, 1.0, 12, 1, true);
    beamOuterGeo.rotateX(Math.PI / 2);
    beamOuterGeo.translate(0, 0, 0.5);
    const beamOuterMat = new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.breathOuter = new THREE.Mesh(beamOuterGeo, beamOuterMat);

    this.breathLight = new THREE.PointLight(0x38bdf8, 36, 26, 1.4);
    this.breathLight.position.set(0, 0.4, 8.0);
    this.breathGroup.add(this.breathCore, this.breathOuter, this.breathLight);

    // 3 crackling jagged lightning filament arcs wrapping around the breath beam
    for (let a = 0; a < 3; a++) {
      const arcGeo = new THREE.BufferGeometry();
      const pts = new Float32Array(14 * 3);
      arcGeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      const arcMat = new THREE.LineBasicMaterial({
        color: a === 0 ? 0xffffff : a === 1 ? 0x38bdf8 : 0xa855f7,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
      });
      const line = new THREE.Line(arcGeo, arcMat);
      this.breathGroup.add(line);
      this.breathArcs.push(line);
    }

    this.vfxRoot.add(this.breathGroup);
  }

  // --- Telegraph Helpers ---

  showRadialTelegraph(
    pos: THREE.Vector3,
    radius: number,
    progress: number,
    colorHex = 0x38bdf8,
  ): void {
    this.wingTelegraph.visible = true;
    this.wingTelegraph.position.set(pos.x, pos.y + 0.09, pos.z);
    const sc = radius * (0.42 + 0.58 * THREE.MathUtils.clamp(progress, 0, 1));
    this.wingTelegraph.scale.setScalar(sc);
    this.wingTelegraphMat.color.setHex(colorHex);
    this.wingTelegraphMat.opacity = 0.32 + progress * 0.58;
  }

  hideRadialTelegraph(): void {
    this.wingTelegraph.visible = false;
  }

  showBreathTelegraph(origin: THREE.Vector3, yaw: number, progress: number): void {
    this.breathLane.visible = true;
    this.breathLane.position.set(origin.x, origin.y + 0.1, origin.z);
    this.breathLane.rotation.y = yaw;
    this.breathLaneMat.opacity = 0.2 + progress * 0.48;
  }

  hideBreathTelegraph(): void {
    this.breathLane.visible = false;
  }

  // --- Attack 1: Lightning Breath Beam ---

  updateLightningBreathBeam(
    mouthWorldPos: THREE.Vector3,
    yaw: number,
    length: number,
    intensity: number,
  ): void {
    this.breathGroup.visible = true;
    this.breathGroup.position.copy(mouthWorldPos);

    // Angle beam gently downward toward Rimuru's arena height
    const pitchDown = Math.atan2(mouthWorldPos.y - 1.15, Math.max(4, length * 0.62));
    this.breathGroup.rotation.set(pitchDown, yaw, 0, 'YXZ');

    const pulse = 0.85 + Math.random() * 0.35;
    this.breathCore.scale.set(pulse, pulse, length);
    this.breathOuter.scale.set(pulse * 1.15, pulse * 1.15, length);
    this.breathLight.intensity = 34 * intensity * pulse;

    // Re-jitter the 3 crackling lightning arcs along the beam length
    for (let a = 0; a < this.breathArcs.length; a++) {
      const attr = this.breathArcs[a].geometry.getAttribute(
        'position',
      ) as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        const frac = i / (attr.count - 1);
        const jitter = i === 0 || i === attr.count - 1 ? 0 : 0.75 + frac * 0.75;
        attr.setXYZ(
          i,
          (Math.random() - 0.5) * jitter * 2.0,
          (Math.random() - 0.5) * jitter * 1.8,
          frac * length,
        );
      }
      attr.needsUpdate = true;
    }
  }

  hideLightningBreathBeam(): void {
    this.breathGroup.visible = false;
  }

  /**
   * Checks directional horizontal distance from Rimuru to the active Lightning Breath line segment.
   */
  isPlayerHitByBeam(
    origin: THREE.Vector3,
    yaw: number,
    length: number,
    playerPos: THREE.Vector3,
    halfWidth = 1.95,
  ): boolean {
    _beamStart.set(origin.x, 0, origin.z);
    _beamEnd.set(
      origin.x + Math.sin(yaw) * length,
      0,
      origin.z + Math.cos(yaw) * length,
    );
    _segVec.subVectors(_beamEnd, _beamStart);
    const segLenSq = _segVec.lengthSq() || 1;
    _toPt.set(playerPos.x - _beamStart.x, 0, playerPos.z - _beamStart.z);
    const t = THREE.MathUtils.clamp(_toPt.dot(_segVec) / segLenSq, 0, 1);
    _closestPt.copy(_beamStart).addScaledVector(_segVec, t);
    const dist = Math.hypot(playerPos.x - _closestPt.x, playerPos.z - _closestPt.z);
    return dist <= halfWidth;
  }

  // --- Attack 2 & 5: Thunder Strike (Telegraphed Sky Lightning) ---

  spawnThunderStrike(
    targetPos: THREE.Vector3,
    radius: number,
    delay: number,
    damage: number,
    colorHex = 0x38bdf8,
  ): void {
    const group = new THREE.Group();
    group.position.set(targetPos.x, targetPos.y + 0.09, targetPos.z);

    const outerMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(this.ringGeo, outerMat);
    outerRing.scale.setScalar(radius);

    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const innerRing = new THREE.Mesh(this.innerRingGeo, innerMat);
    innerRing.scale.setScalar(0.15);

    group.add(outerRing, innerRing);
    this.vfxRoot.add(group);

    this.pendingStrikes.push({
      group,
      outerRing,
      innerRing,
      targetPos: targetPos.clone(),
      radius,
      delay,
      age: 0,
      damage,
    });
  }

  private detonateThunderStrike(
    strike: PendingThunderStrike,
    playerPos: THREE.Vector3,
    audio: AudioManager,
    onPlayerDamaged: (damage: number, knockbackDir: THREE.Vector3) => void,
    onCameraShake?: (amount: number) => void,
  ): void {
    audio.playThunderStrike();
    onCameraShake?.(0.24);

    // Visual vertical lightning bolt column + jagged sky arcs + ground shock ring
    const group = new THREE.Group();
    group.position.set(strike.targetPos.x, strike.targetPos.y + 0.08, strike.targetPos.z);

    const colMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const column = new THREE.Mesh(this.boltColumnGeo, colMat);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.ringGeo, ringMat);

    const light = this.lightPool.acquire(group, 0x7dd3fc, 48, 24, 1.4);
    light.position.y = 2.6;
    group.add(column, ring);

    const arcLines: THREE.Line[] = [];
    for (let a = 0; a < 3; a++) {
      const geo = new THREE.BufferGeometry();
      const segs = 12;
      const pts = new Float32Array(segs * 3);
      for (let s = 0; s < segs; s++) {
        const y = (s / (segs - 1)) * 22.0;
        const spread = s === 0 ? 0 : 0.9 + a * 0.45;
        pts[s * 3] = (Math.random() - 0.5) * spread * 2;
        pts[s * 3 + 1] = y;
        pts[s * 3 + 2] = (Math.random() - 0.5) * spread * 2;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      const mat = new THREE.LineBasicMaterial({
        color: a === 0 ? 0xffffff : 0x38bdf8,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
      });
      const line = new THREE.Line(geo, mat);
      group.add(line);
      arcLines.push(line);
    }

    this.vfxRoot.add(group);
    this.activeBolts.push({
      group,
      column,
      ring,
      arcLines,
      light,
      age: 0,
      maxAge: 0.46,
      maxRadius: strike.radius * 1.15,
    });

    this.spawnElectricSparks(strike.targetPos, 14, 0x7dd3fc);

    // Fair AoE hit detection (Rimuru can dodge by leaving the marked circle before impact)
    const dist = Math.hypot(
      playerPos.x - strike.targetPos.x,
      playerPos.z - strike.targetPos.z,
    );
    if (dist <= strike.radius) {
      _tmpKnock
        .set(playerPos.x - strike.targetPos.x, 0, playerPos.z - strike.targetPos.z)
        .normalize();
      if (_tmpKnock.lengthSq() < 0.01) _tmpKnock.set(0, 0, 1);
      onPlayerDamaged(strike.damage, _tmpKnock);
    }
  }

  // --- Attack 3: Lightning Projectiles ---

  spawnLightningProjectile(
    origin: THREE.Vector3,
    targetPos: THREE.Vector3,
    speed: number,
    damage: number,
    spreadYaw = 0,
  ): void {
    const group = new THREE.Group();
    group.position.copy(origin);

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.98,
    });
    const core = new THREE.Mesh(this.projCoreGeo, coreMat);

    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      wireframe: true,
    });
    const halo = new THREE.Mesh(this.projHaloGeo, haloMat);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.projRingGeo, ringMat);

    const light = this.lightPool.acquire(group, 0x38bdf8, 16, 14, 1.5);
    group.add(core, halo, ring);
    this.vfxRoot.add(group);

    _tmpDir
      .set(targetPos.x - origin.x, targetPos.y + 0.85 - origin.y, targetPos.z - origin.z)
      .normalize();
    if (spreadYaw !== 0) {
      const cos = Math.cos(spreadYaw);
      const sin = Math.sin(spreadYaw);
      const rx = _tmpDir.x * cos - _tmpDir.z * sin;
      const rz = _tmpDir.x * sin + _tmpDir.z * cos;
      _tmpDir.x = rx;
      _tmpDir.z = rz;
      _tmpDir.normalize();
    }

    this.projectiles.push({
      group,
      core,
      halo,
      ring,
      light,
      velocity: _tmpDir.clone().multiplyScalar(speed),
      speed,
      damage,
      age: 0,
      maxAge: 3.4,
      trackingTime: 1.05, // Fair limited tracking window so Rimuru can dodge
      trailAccum: 0,
    });
  }

  // --- Attack 4 & 5: Wing Slam & Storm Apocalypse Shockwaves ---

  spawnWingSlamShockwave(
    origin: THREE.Vector3,
    maxRadius: number,
    isUltimate = false,
  ): void {
    const group = new THREE.Group();
    group.position.set(origin.x, origin.y + 0.1, origin.z);

    const outerMat = new THREE.MeshBasicMaterial({
      color: isUltimate ? 0xc084fc : 0x38bdf8,
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(this.ringGeo, outerMat);

    const innerMat = new THREE.MeshBasicMaterial({
      color: isUltimate ? 0x38bdf8 : 0xe0f2fe,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const innerRing = new THREE.Mesh(this.ringGeo, innerMat);

    let dome: THREE.Mesh | undefined;
    if (isUltimate) {
      const domeMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.58,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      dome = new THREE.Mesh(this.domeGeo, domeMat);
      group.add(dome);
    }

    const light = this.lightPool.acquire(
      group, isUltimate ? 0xa855f7 : 0x38bdf8,
      isUltimate ? 72 : 42, isUltimate ? 40 : 28, 1.35,
    );
    light.position.y = 2.4;
    group.add(outerRing, innerRing);

    const sparkCount = isUltimate ? 34 : 20;
    const sparks: ElectricSpark[] = [];
    for (let i = 0; i < sparkCount; i++) {
      const angle = (i / sparkCount) * Math.PI * 2 + Math.random() * 0.25;
      const spd = (isUltimate ? 8.5 : 5.5) + Math.random() * 7.5;
      _particleVelocity.set(
          Math.cos(angle) * spd,
          4.5 + Math.random() * (isUltimate ? 8.5 : 5.5),
          Math.sin(angle) * spd,
        );
      sparks.push(this.particlePool.acquire(
        group, i % 3 === 0 ? 0xffffff : i % 2 === 0 ? 0x38bdf8 : 0xc084fc,
        _beamStart.set(0, 0, 0), _particleVelocity, 1.0 + Math.random() * 1.1,
        0.95, 0.58 + Math.random() * 0.35,
      ));
    }

    this.vfxRoot.add(group);
    this.shockwaves.push({
      group,
      outerRing,
      innerRing,
      dome,
      light,
      sparks,
      maxRadius,
      age: 0,
      maxAge: isUltimate ? 1.15 : 0.78,
    });
  }

  spawnElectricSparks(pos: THREE.Vector3, count: number, colorHex = 0x38bdf8): void {
    for (let i = 0; i < count; i++) {
      const position = _beamStart.set(
        pos.x + (Math.random() - 0.5) * 0.8,
        pos.y + 0.4 + Math.random() * 0.8,
        pos.z + (Math.random() - 0.5) * 0.8,
      );
      const a = Math.random() * Math.PI * 2;
      const spd = 2.6 + Math.random() * 5.8;
      _particleVelocity.set(
          Math.cos(a) * spd,
          2.8 + Math.random() * 4.8,
          Math.sin(a) * spd,
        );
      this.sparks.push(this.particlePool.acquire(
        this.vfxRoot, i % 3 === 0 ? 0xffffff : colorHex, position,
        _particleVelocity, 0.75 + Math.random() * 0.85, 0.95,
        0.35 + Math.random() * 0.25,
      ));
    }
  }

  update(
    delta: number,
    playerPos: THREE.Vector3,
    playerDead: boolean,
    level: LevelBase,
    audio: AudioManager,
    onPlayerDamaged: (damage: number, knockbackDir: THREE.Vector3) => void,
    onCameraShake?: (amount: number) => void,
  ): void {
    // 1. Update pending Thunder Strike telegraphs -> trigger lightning bolts
    for (let i = this.pendingStrikes.length - 1; i >= 0; i--) {
      const st = this.pendingStrikes[i];
      st.age += delta;
      const frac = Math.min(1, st.age / st.delay);
      st.innerRing.scale.setScalar(0.15 + frac * st.radius * 0.95);
      (st.innerRing.material as THREE.MeshBasicMaterial).opacity = 0.16 + frac * 0.55;
      (st.outerRing.material as THREE.MeshBasicMaterial).opacity =
        0.55 + Math.sin(st.age * 24) * 0.35;

      if (st.age >= st.delay) {
        if (!playerDead) {
          this.detonateThunderStrike(st, playerPos, audio, onPlayerDamaged, onCameraShake);
        }
        this.disposePendingStrike(st);
        this.pendingStrikes.splice(i, 1);
      }
    }

    // 2. Update active Thunder Strike bolts
    for (let i = this.activeBolts.length - 1; i >= 0; i--) {
      const b = this.activeBolts[i];
      b.age += delta;
      const t = b.age / b.maxAge;
      if (t >= 1) {
        this.disposeActiveBolt(b);
        this.activeBolts.splice(i, 1);
      } else {
        const colFade = Math.max(0, 1 - t * 1.45);
        (b.column.material as THREE.MeshBasicMaterial).opacity = colFade;
        b.column.scale.set(1 + t * 0.5, 1, 1 + t * 0.5);

        b.ring.scale.setScalar(0.8 + t * b.maxRadius);
        (b.ring.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.92;
        b.light.intensity = (1 - t) * 48;

        for (const line of b.arcLines) {
          (line.material as THREE.LineBasicMaterial).opacity = colFade;
        }
      }
    }

    // 3. Update Lightning Projectiles with fair limited target tracking
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += delta;

      if (!playerDead && p.age < p.trackingTime) {
        const distToPlayer = p.group.position.distanceTo(playerPos);
        if (distToPlayer > 5.5) {
          _tmpDir
            .set(
              playerPos.x - p.group.position.x,
              playerPos.y + 0.85 - p.group.position.y,
              playerPos.z - p.group.position.z,
            )
            .normalize();
          const currentDir = p.velocity.clone().normalize();
          currentDir.lerp(_tmpDir, Math.min(1, delta * 2.4)).normalize();
          p.velocity.copy(currentDir).multiplyScalar(p.speed);
        }
      }

      p.group.position.addScaledVector(p.velocity, delta);
      p.halo.rotation.x += delta * 10;
      p.halo.rotation.y += delta * 12;
      p.ring.rotation.x += delta * 14;
      p.ring.rotation.z -= delta * 11;

      p.trailAccum += delta;
      if (p.trailAccum >= 0.045) {
        p.trailAccum = 0;
        this.spawnElectricSparks(p.group.position, 1, 0x38bdf8);
      }

      let hit = false;
      if (!playerDead) {
        const dx = playerPos.x - p.group.position.x;
        const dy = playerPos.y + 0.8 - p.group.position.y;
        const dz = playerPos.z - p.group.position.z;
        if (dx * dx + dy * dy + dz * dz <= 1.55 * 1.55) {
          hit = true;
          audio.playLightningBolt();
          this.spawnElectricSparks(p.group.position, 10, 0x7dd3fc);
          _tmpKnock.copy(p.velocity).setY(0).normalize();
          if (_tmpKnock.lengthSq() < 0.01) _tmpKnock.set(0, 0, 1);
          onPlayerDamaged(p.damage, _tmpKnock);
        }
      }

      const groundY = level.getGroundHeight(p.group.position.x, p.group.position.z);
      if (
        hit ||
        p.age >= p.maxAge ||
        p.group.position.y <= groundY + 0.15 ||
        Math.abs(p.group.position.x) > 26 ||
        p.group.position.z < -36 ||
        p.group.position.z > 32
      ) {
        if (!hit && p.group.position.y <= groundY + 0.15) {
          this.spawnElectricSparks(p.group.position, 6, 0x38bdf8);
        }
        this.disposeProjectile(p);
        this.projectiles.splice(i, 1);
      }
    }

    // 4. Update Wing Slam / Storm Apocalypse shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += delta;
      const t = sw.age / sw.maxAge;
      if (t >= 1) {
        this.disposeShockwave(sw);
        this.shockwaves.splice(i, 1);
      } else {
        const ease = 1 - Math.pow(1 - t, 2.2);
        sw.outerRing.scale.setScalar(1.2 + ease * sw.maxRadius);
        (sw.outerRing.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.94;

        sw.innerRing.scale.setScalar(0.8 + ease * sw.maxRadius * 0.78);
        (sw.innerRing.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.82;

        if (sw.dome) {
          sw.dome.scale.setScalar(1.5 + ease * sw.maxRadius * 0.92);
          (sw.dome.material as THREE.MeshBasicMaterial).opacity =
            Math.max(0, 1 - t * 1.15) * 0.56;
        }
        sw.light.intensity = (1 - t) * (sw.dome ? 72 : 42);

        for (const sp of sw.sparks) {
          sp.age += delta;
          sp.velocity.y -= 14.5 * delta;
          sp.mesh.position.addScaledVector(sp.velocity, delta);
          if (sp.mesh.position.y < 0.1) {
            sp.mesh.position.y = 0.1;
            sp.velocity.y *= -0.3;
          }
          const st = Math.min(1, sp.age / sp.maxAge);
          sp.mesh.rotation.x += delta * 7;
          sp.mesh.rotation.y += delta * 6;
          (sp.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - st;
        }
      }
    }

    // 5. Update loose electric sparks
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
        (sp.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - t;
      }
    }
  }

  private disposePendingStrike(st: PendingThunderStrike): void {
    this.vfxRoot.remove(st.group);
    (st.outerRing.material as THREE.Material).dispose();
    (st.innerRing.material as THREE.Material).dispose();
  }

  private disposeActiveBolt(b: ActiveLightningBolt): void {
    this.lightPool.release(b.light);
    this.vfxRoot.remove(b.group);
    (b.column.material as THREE.Material).dispose();
    (b.ring.material as THREE.Material).dispose();
    b.arcLines.forEach((l) => {
      l.geometry.dispose();
      (l.material as THREE.Material).dispose();
    });
  }

  private disposeProjectile(p: LightningProjectile): void {
    this.lightPool.release(p.light);
    this.vfxRoot.remove(p.group);
    (p.core.material as THREE.Material).dispose();
    (p.halo.material as THREE.Material).dispose();
    (p.ring.material as THREE.Material).dispose();
  }

  private disposeShockwave(sw: WingShockwave): void {
    this.lightPool.release(sw.light);
    this.vfxRoot.remove(sw.group);
    (sw.outerRing.material as THREE.Material).dispose();
    (sw.innerRing.material as THREE.Material).dispose();
    if (sw.dome) (sw.dome.material as THREE.Material).dispose();
    sw.sparks.forEach((sp) => this.particlePool.release(sp));
  }

  clearAll(): void {
    this.hideRadialTelegraph();
    this.hideBreathTelegraph();
    this.hideLightningBreathBeam();

    this.pendingStrikes.forEach((s) => this.disposePendingStrike(s));
    this.pendingStrikes.length = 0;

    this.activeBolts.forEach((b) => this.disposeActiveBolt(b));
    this.activeBolts.length = 0;

    this.projectiles.forEach((p) => this.disposeProjectile(p));
    this.projectiles.length = 0;

    this.shockwaves.forEach((sw) => this.disposeShockwave(sw));
    this.shockwaves.length = 0;

    this.sparks.forEach((sp) => {
      this.particlePool.release(sp);
    });
    this.sparks.length = 0;
  }

  dispose(scene: THREE.Scene): void {
    this.clearAll();
    scene.remove(this.vfxRoot);
    this.ringGeo.dispose();
    this.innerRingGeo.dispose();
    this.boltColumnGeo.dispose();
    this.projCoreGeo.dispose();
    this.projHaloGeo.dispose();
    this.projRingGeo.dispose();
    this.sparkGeo.dispose();
    this.particlePool.dispose();
    this.domeGeo.dispose();
    this.wingTelegraphMat.dispose();
    this.breathLane.geometry.dispose();
    this.breathLaneMat.dispose();
    this.breathCore.geometry.dispose();
    (this.breathCore.material as THREE.Material).dispose();
    this.breathOuter.geometry.dispose();
    (this.breathOuter.material as THREE.Material).dispose();
    this.breathArcs.forEach((l) => {
      l.geometry.dispose();
      (l.material as THREE.Material).dispose();
    });
  }
}
