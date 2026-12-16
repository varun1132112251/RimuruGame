import * as THREE from 'three';
import { VfxPointLightPool } from './VfxParticlePool';

interface ShockwaveRing {
  group: THREE.Group;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  pillar: THREE.Mesh;
  light: THREE.PointLight;
  sparks: Array<{
    mesh: THREE.Mesh;
    velocity: THREE.Vector3;
    age: number;
    maxAge: number;
  }>;
  maxRadius: number;
  age: number;
  maxAge: number;
}

interface CleaveArcVFX {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  baseScale: number;
}

interface DustPuff {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  age: number;
  maxAge: number;
}

/**
 * Modular combat telegraph & visual-effect system for Orc Lord (Geld):
 * - Circular AoE telegraph rings (Ground Slam & Heavy Axe Execution)
 * - Directional floor charge lane telegraph (Charging Attack)
 * - Expanding Ground Slam shockwaves with rock debris & fiery sparks
 * - Sweeping fiery-iron Axe Cleave arcs & Charge dust bursts
 */
export class OrcAttacks {
  private readonly scene: THREE.Scene;
  private readonly vfxRoot = new THREE.Group();
  private readonly lightPool = new VfxPointLightPool();

  private readonly ringGeo: THREE.RingGeometry;
  private readonly innerRingGeo: THREE.RingGeometry;
  private readonly pillarGeo: THREE.CylinderGeometry;
  private readonly sparkGeo: THREE.DodecahedronGeometry;
  private readonly cleaveGeo: THREE.RingGeometry;
  private readonly dustGeo: THREE.SphereGeometry;

  private readonly telegraphRing: THREE.Mesh;
  private readonly telegraphRingMat: THREE.MeshBasicMaterial;
  private readonly chargeLane: THREE.Mesh;
  private readonly chargeLaneMat: THREE.MeshBasicMaterial;

  private readonly shockwaves: ShockwaveRing[] = [];
  private readonly cleaveArcs: CleaveArcVFX[] = [];
  private readonly dustPuffs: DustPuff[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.scene.add(this.vfxRoot);

    this.ringGeo = new THREE.RingGeometry(0.78, 1.0, 36);
    this.ringGeo.rotateX(-Math.PI / 2);

    this.innerRingGeo = new THREE.RingGeometry(0.45, 0.72, 32);
    this.innerRingGeo.rotateX(-Math.PI / 2);

    this.pillarGeo = new THREE.CylinderGeometry(0.65, 1.45, 4.5, 14, 1, true);
    this.sparkGeo = new THREE.DodecahedronGeometry(0.16, 0);

    this.cleaveGeo = new THREE.RingGeometry(
      1.4,
      3.8,
      24,
      1,
      -Math.PI * 0.48,
      Math.PI * 0.96,
    );
    this.cleaveGeo.rotateX(-Math.PI / 2);

    this.dustGeo = new THREE.SphereGeometry(0.32, 8, 6);

    // Circular ground AoE warning telegraph
    const teleGeo = new THREE.RingGeometry(0.84, 1.0, 40);
    teleGeo.rotateX(-Math.PI / 2);
    this.telegraphRingMat = new THREE.MeshBasicMaterial({
      color: 0xff5a1f,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.telegraphRing = new THREE.Mesh(teleGeo, this.telegraphRingMat);
    this.telegraphRing.visible = false;
    this.vfxRoot.add(this.telegraphRing);

    // Forward directional lane warning for Charging Attack
    const laneGeo = new THREE.PlaneGeometry(3.4, 12.0);
    laneGeo.rotateX(-Math.PI / 2);
    laneGeo.translate(0, 0, 6.0);
    this.chargeLaneMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.chargeLane = new THREE.Mesh(laneGeo, this.chargeLaneMat);
    this.chargeLane.visible = false;
    this.vfxRoot.add(this.chargeLane);
  }

  showTelegraphRing(
    pos: THREE.Vector3,
    radius: number,
    progress: number,
    colorHex = 0xff5a1f,
  ): void {
    this.telegraphRing.visible = true;
    this.telegraphRing.position.set(pos.x, pos.y + 0.08, pos.z);
    const scale = radius * (0.45 + 0.55 * THREE.MathUtils.clamp(progress, 0, 1));
    this.telegraphRing.scale.setScalar(scale);
    this.telegraphRingMat.color.setHex(colorHex);
    this.telegraphRingMat.opacity = 0.35 + progress * 0.55;
  }

  hideTelegraphRing(): void {
    this.telegraphRing.visible = false;
  }

  showChargeLane(origin: THREE.Vector3, yaw: number, progress: number): void {
    this.chargeLane.visible = true;
    this.chargeLane.position.set(origin.x, origin.y + 0.09, origin.z);
    this.chargeLane.rotation.y = yaw;
    this.chargeLaneMat.opacity = 0.2 + progress * 0.42;
  }

  hideChargeLane(): void {
    this.chargeLane.visible = false;
  }

  spawnGroundSlamShockwave(
    origin: THREE.Vector3,
    maxRadius: number,
    isPhase2: boolean,
  ): void {
    const group = new THREE.Group();
    group.position.set(origin.x, origin.y + 0.09, origin.z);

    const outerMat = new THREE.MeshBasicMaterial({
      color: isPhase2 ? 0xef4444 : 0xff7b1a,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(this.ringGeo, outerMat);

    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const innerRing = new THREE.Mesh(this.innerRingGeo, innerMat);

    const pillarMat = new THREE.MeshBasicMaterial({
      color: isPhase2 ? 0xf97316 : 0xfbbf24,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pillar = new THREE.Mesh(this.pillarGeo, pillarMat);
    pillar.position.y = 2.0;

    const light = this.lightPool.acquire(
      group, isPhase2 ? 0xef4444 : 0xff7a1a, 34, 22, 1.4,
    );
    light.position.y = 1.4;

    group.add(outerRing, innerRing, pillar);

    // Rock debris & fiery spark burst radiating from the slam
    const sparks: ShockwaveRing['sparks'] = [];
    for (let i = 0; i < 22; i++) {
      const isRock = i % 3 === 0;
      const sMat = new THREE.MeshBasicMaterial({
        color: isRock ? 0x94a3b8 : i % 2 === 0 ? 0xff7a1a : 0xfef08a,
        transparent: true,
        opacity: 0.95,
        blending: isRock ? THREE.NormalBlending : THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, sMat);
      mesh.scale.setScalar(isRock ? 1.2 + Math.random() * 0.9 : 0.8 + Math.random() * 0.8);
      group.add(mesh);

      const angle = (i / 22) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
      const spd = 4.5 + Math.random() * 7.5;
      sparks.push({
        mesh,
        velocity: new THREE.Vector3(
          Math.cos(angle) * spd,
          4.2 + Math.random() * 5.8,
          Math.sin(angle) * spd,
        ),
        age: 0,
        maxAge: 0.55 + Math.random() * 0.35,
      });
    }

    this.vfxRoot.add(group);
    this.shockwaves.push({
      group,
      outerRing,
      innerRing,
      pillar,
      light,
      sparks,
      maxRadius,
      age: 0,
      maxAge: 0.78,
    });
  }

  spawnAxeCleaveArc(
    origin: THREE.Vector3,
    yaw: number,
    scale = 1.25,
    isHeavy = false,
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color: isHeavy ? 0xef4444 : 0xf97316,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.cleaveGeo, mat);
    mesh.position.set(origin.x, origin.y + 1.45, origin.z);
    mesh.rotation.y = yaw - Math.PI / 2;
    if (isHeavy) {
      mesh.rotation.z = 0.25;
    }
    this.vfxRoot.add(mesh);
    this.cleaveArcs.push({
      mesh,
      age: 0,
      maxAge: isHeavy ? 0.38 : 0.3,
      baseScale: scale,
    });
  }

  spawnChargeDust(pos: THREE.Vector3): void {
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i === 0 ? 0xfb923c : 0x64748b,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.dustGeo, mat);
      mesh.position.set(
        pos.x + (Math.random() - 0.5) * 1.4,
        pos.y + 0.35 + Math.random() * 0.3,
        pos.z + (Math.random() - 0.5) * 1.4,
      );
      mesh.scale.setScalar(0.8 + Math.random() * 0.6);
      this.vfxRoot.add(mesh);
      this.dustPuffs.push({
        mesh,
        velocity: new THREE.Vector3(
          (Math.random() - 0.5) * 2.2,
          1.4 + Math.random() * 1.8,
          (Math.random() - 0.5) * 2.2,
        ),
        age: 0,
        maxAge: 0.42 + Math.random() * 0.2,
      });
    }
  }

  update(delta: number): void {
    // 1. Update expanding Ground Slam shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += delta;
      const t = sw.age / sw.maxAge;
      if (t >= 1) {
        this.disposeShockwave(sw);
        this.shockwaves.splice(i, 1);
      } else {
        const ease = 1 - Math.pow(1 - t, 2.2);
        sw.outerRing.scale.setScalar(0.8 + ease * sw.maxRadius);
        (sw.outerRing.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.92;

        sw.innerRing.scale.setScalar(0.5 + ease * sw.maxRadius * 0.85);
        (sw.innerRing.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.82;

        sw.pillar.scale.set(1 + t * 1.6, Math.max(0.1, 1 - t * 0.8), 1 + t * 1.6);
        (sw.pillar.material as THREE.MeshBasicMaterial).opacity =
          Math.max(0, 1 - t * 1.4) * 0.62;
        sw.light.intensity = (1 - t) * 34;

        for (const sp of sw.sparks) {
          sp.age += delta;
          sp.velocity.y -= 16.5 * delta;
          sp.mesh.position.addScaledVector(sp.velocity, delta);
          if (sp.mesh.position.y < 0.08) {
            sp.mesh.position.y = 0.08;
            sp.velocity.y *= -0.28;
            sp.velocity.x *= 0.7;
            sp.velocity.z *= 0.7;
          }
          const st = Math.min(1, sp.age / sp.maxAge);
          sp.mesh.rotation.x += delta * 6;
          sp.mesh.rotation.y += delta * 5;
          (sp.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - st;
        }
      }
    }

    // 2. Update Axe Cleave arcs
    for (let i = this.cleaveArcs.length - 1; i >= 0; i--) {
      const c = this.cleaveArcs[i];
      c.age += delta;
      const t = c.age / c.maxAge;
      if (t >= 1) {
        this.vfxRoot.remove(c.mesh);
        (c.mesh.material as THREE.Material).dispose();
        this.cleaveArcs.splice(i, 1);
      } else {
        c.mesh.scale.setScalar(c.baseScale * (0.85 + t * 0.65));
        (c.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.9;
      }
    }

    // 3. Update Charge dust puffs
    for (let i = this.dustPuffs.length - 1; i >= 0; i--) {
      const d = this.dustPuffs[i];
      d.age += delta;
      const t = d.age / d.maxAge;
      if (t >= 1) {
        this.vfxRoot.remove(d.mesh);
        (d.mesh.material as THREE.Material).dispose();
        this.dustPuffs.splice(i, 1);
      } else {
        d.mesh.position.addScaledVector(d.velocity, delta);
        d.mesh.scale.setScalar(1 + t * 1.4);
        (d.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.55;
      }
    }
  }

  private disposeShockwave(sw: ShockwaveRing): void {
    this.lightPool.release(sw.light);
    this.vfxRoot.remove(sw.group);
    (sw.outerRing.material as THREE.Material).dispose();
    (sw.innerRing.material as THREE.Material).dispose();
    (sw.pillar.material as THREE.Material).dispose();
    sw.sparks.forEach((sp) => (sp.mesh.material as THREE.Material).dispose());
  }

  clearAll(): void {
    this.hideTelegraphRing();
    this.hideChargeLane();
    this.shockwaves.forEach((sw) => this.disposeShockwave(sw));
    this.shockwaves.length = 0;
    this.cleaveArcs.forEach((c) => {
      this.vfxRoot.remove(c.mesh);
      (c.mesh.material as THREE.Material).dispose();
    });
    this.cleaveArcs.length = 0;
    this.dustPuffs.forEach((d) => {
      this.vfxRoot.remove(d.mesh);
      (d.mesh.material as THREE.Material).dispose();
    });
    this.dustPuffs.length = 0;
  }

  dispose(scene: THREE.Scene): void {
    this.clearAll();
    scene.remove(this.vfxRoot);
    this.ringGeo.dispose();
    this.innerRingGeo.dispose();
    this.pillarGeo.dispose();
    this.sparkGeo.dispose();
    this.cleaveGeo.dispose();
    this.dustGeo.dispose();
    this.telegraphRing.geometry.dispose();
    this.telegraphRingMat.dispose();
    this.chargeLane.geometry.dispose();
    this.chargeLaneMat.dispose();
  }
}
