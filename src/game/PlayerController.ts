import * as THREE from 'three';
import type { LoadedModelAsset, ProceduralTextureSet } from './AssetLoader';
import type { AudioManager } from './AudioManager';
import type { LevelBase } from './levels/LevelBase';
import type { PlayerAnimState } from './types';

export interface MovementInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
  jumpPressed: boolean;
}

const _moveDir = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

/**
 * Reusable Rimuru (Slime) player character controller.
 * Composite multi-part translucent 3D slime with expressive eyes,
 * camera-relative WASD + Jump physics, squash-and-stretch procedural animations,
 * optional GLTF override support, and Fire Power reward aura VFX.
 */
export class PlayerController {
  public readonly root = new THREE.Group();
  public readonly bodyGroup = new THREE.Group();
  public readonly radius = 0.72;

  public velocity = new THREE.Vector3();
  public isGrounded = true;
  public animState: PlayerAnimState = 'IDLE';

  private outerMat: THREE.MeshPhysicalMaterial;
  private innerMat: THREE.MeshStandardMaterial;
  private leftEye: THREE.Mesh;
  private rightEye: THREE.Mesh;
  private contactShadow: THREE.Mesh;
  private slimeLight: THREE.PointLight;
  private rewardAuraGroup: THREE.Group;
  private rewardRings: THREE.Mesh[] = [];
  private gltfMixer: THREE.AnimationMixer | null = null;

  private readonly disposables: Array<THREE.BufferGeometry | THREE.Material> = [];
  private readonly walkSpeed = 6.2;
  private readonly runSpeed = 9.4;
  private readonly jumpImpulse = 9.2;
  private readonly gravity = 24.0;

  private facingYaw = Math.PI; // Faces -Z (down the cave) at spawn
  private animTime = 0;
  private hopSoundCooldown = 0;
  private attackAnimTimer = 0;
  private damageAnimTimer = 0;
  private deathProgress = 0;
  private landSquashTimer = 0;
  private knockbackVel = new THREE.Vector3();
  private rewardAuraTimer = 0;
  private rewardTheme: 'fire' | 'poison' | 'web' | 'shield' = 'fire';
  private slowTimer = 0;
  private slowFactor = 1.0;
  private webSnareRing!: THREE.Mesh;

  // Shield Power (Level 4 reward) active protective barrier around Rimuru
  private shieldGroup!: THREE.Group;
  private shieldShellMat!: THREE.MeshPhysicalMaterial;
  private shieldCage!: THREE.Mesh;
  private shieldRingA!: THREE.Mesh;
  private shieldRingB!: THREE.Mesh;
  private shieldLight!: THREE.PointLight;
  private shieldTimer = 0;
  private shieldDuration = 4.0;
  private shieldImpactFlash = 0;

  constructor(textures: ProceduralTextureSet) {
    this.root.add(this.bodyGroup);

    // 1. Sculpted Rimuru cushion-dome outer silhouette via LatheGeometry (bottom-center pivot)
    const lathePoints: THREE.Vector2[] = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.58, 0.01),
      new THREE.Vector2(0.76, 0.14),
      new THREE.Vector2(0.8, 0.34),
      new THREE.Vector2(0.73, 0.58),
      new THREE.Vector2(0.56, 0.79),
      new THREE.Vector2(0.32, 0.92),
      new THREE.Vector2(0.0, 0.96),
    ];
    const outerGeo = new THREE.LatheGeometry(lathePoints, 28);
    outerGeo.computeVertexNormals();

    this.outerMat = new THREE.MeshPhysicalMaterial({
      color: 0x38b6ff,
      emissive: 0x062b42,
      emissiveIntensity: 0.12,
      roughness: 0.19,
      metalness: 0.02,
      clearcoat: 0.82,
      clearcoatRoughness: 0.16,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const outerMesh = new THREE.Mesh(outerGeo, this.outerMat);
    outerMesh.castShadow = true;
    outerMesh.receiveShadow = true;
    outerMesh.renderOrder = 3;
    this.bodyGroup.add(outerMesh);

    // 2. Inner luminous jelly core for translucent depth
    const innerGeo = new THREE.SphereGeometry(0.54, 20, 16);
    innerGeo.scale(1.12, 0.76, 1.06);
    this.innerMat = new THREE.MeshStandardMaterial({
      color: 0x93d9ff,
      emissive: 0x12384b,
      emissiveIntensity: 0.12,
      roughness: 0.32,
      metalness: 0.0,
      transparent: true,
      opacity: 0.36,
    });
    const innerMesh = new THREE.Mesh(innerGeo, this.innerMat);
    innerMesh.position.set(0, 0.44, 0);
    innerMesh.renderOrder = 2;
    this.bodyGroup.add(innerMesh);

    // 3. Soft glossy anime specular highlight droplets on upper dome
    const specGeo = new THREE.SphereGeometry(0.14, 12, 10);
    specGeo.scale(1.5, 0.48, 0.75);
    const specMat = new THREE.MeshBasicMaterial({
      color: 0xf0f9ff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const specMain = new THREE.Mesh(specGeo, specMat);
    specMain.position.set(-0.28, 0.77, 0.34);
    specMain.rotation.set(0.32, -0.4, 0.38);
    specMain.renderOrder = 4;
    this.bodyGroup.add(specMain);

    const specDotGeo = new THREE.SphereGeometry(0.055, 10, 8);
    const specDot = new THREE.Mesh(specDotGeo, specMat);
    specDot.position.set(-0.46, 0.64, 0.42);
    specDot.renderOrder = 4;
    this.bodyGroup.add(specDot);

    // 4. Expressive curved Rimuru eyes (mounted on +Z local front)
    const eyeCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.11, -0.02, 0),
      new THREE.Vector3(0, 0.035, 0.03),
      new THREE.Vector3(0.11, -0.02, 0),
    );
    const eyeGeo = new THREE.TubeGeometry(eyeCurve, 12, 0.024, 8, false);
    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0x0b2545,
      emissive: 0x071a33,
      emissiveIntensity: 0.25,
      roughness: 0.3,
    });

    this.leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    this.leftEye.position.set(-0.21, 0.49, 0.67);
    this.leftEye.rotation.y = -0.22;
    this.leftEye.renderOrder = 5;

    this.rightEye = new THREE.Mesh(eyeGeo, eyeMat);
    this.rightEye.position.set(0.21, 0.49, 0.67);
    this.rightEye.rotation.y = 0.22;
    this.rightEye.renderOrder = 5;

    this.bodyGroup.add(this.leftEye, this.rightEye);

    // 5. Grounded radial contact shadow beneath slime
    const shadowGeo = new THREE.PlaneGeometry(1.9, 1.9);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.position.y = 0.03;
    this.root.add(this.contactShadow);

    // 6. Soft personal luminescence light
    this.slimeLight = new THREE.PointLight(0x38bdf8, 1.6, 5.5, 1.8);
    this.slimeLight.position.set(0, 0.85, 0);
    this.root.add(this.slimeLight);

    // 7. Fire Power acquisition & victory golden-flame aura rings (hidden until unlocked)
    this.rewardAuraGroup = new THREE.Group();
    this.rewardAuraGroup.visible = false;
    const ringGeo = new THREE.TorusGeometry(1.05, 0.045, 10, 32);
    ringGeo.rotateX(Math.PI / 2);
    const ringMat1 = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ringMat2 = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const r1 = new THREE.Mesh(ringGeo, ringMat1);
    const r2 = new THREE.Mesh(ringGeo, ringMat2);
    r2.scale.setScalar(0.75);
    this.rewardAuraGroup.add(r1, r2);
    this.rewardRings.push(r1, r2);
    this.root.add(this.rewardAuraGroup);

    // 8. Temporary web snare ring visual around Rimuru when slowed by Giant Spider's web
    const snareGeo = new THREE.TorusGeometry(0.86, 0.04, 8, 24);
    snareGeo.rotateX(Math.PI / 2);
    const snareMat = new THREE.MeshBasicMaterial({
      color: 0xe9d5ff,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.webSnareRing = new THREE.Mesh(snareGeo, snareMat);
    this.webSnareRing.position.y = 0.28;
    this.webSnareRing.visible = false;
    this.root.add(this.webSnareRing);

    // 9. Shield Power glowing semi-transparent protective magicule barrier
    this.shieldGroup = new THREE.Group();
    this.shieldGroup.position.set(0, 0.56, 0);
    this.shieldGroup.visible = false;

    const shieldShellGeo = new THREE.SphereGeometry(1.18, 28, 20);
    this.shieldShellMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.72,
      roughness: 0.08,
      metalness: 0.06,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const shieldShell = new THREE.Mesh(shieldShellGeo, this.shieldShellMat);
    shieldShell.renderOrder = 6;

    const shieldCageGeo = new THREE.IcosahedronGeometry(1.22, 1);
    const shieldCageMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      wireframe: true,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shieldCage = new THREE.Mesh(shieldCageGeo, shieldCageMat);
    this.shieldCage.renderOrder = 7;

    const shieldRingGeo = new THREE.TorusGeometry(1.24, 0.036, 10, 36);
    const shieldRingMatA = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shieldRingMatB = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shieldRingA = new THREE.Mesh(shieldRingGeo, shieldRingMatA);
    this.shieldRingA.rotation.x = Math.PI / 2;
    this.shieldRingA.renderOrder = 7;

    this.shieldRingB = new THREE.Mesh(shieldRingGeo, shieldRingMatB);
    this.shieldRingB.rotation.set(Math.PI * 0.32, Math.PI * 0.22, 0);
    this.shieldRingB.scale.setScalar(0.95);
    this.shieldRingB.renderOrder = 7;

    this.shieldLight = new THREE.PointLight(0x38bdf8, 0, 11, 1.5);
    this.shieldGroup.add(
      shieldShell,
      this.shieldCage,
      this.shieldRingA,
      this.shieldRingB,
      this.shieldLight,
    );
    this.root.add(this.shieldGroup);

    this.disposables.push(
      outerGeo,
      this.outerMat,
      innerGeo,
      this.innerMat,
      specGeo,
      specDotGeo,
      specMat,
      eyeGeo,
      eyeMat,
      shadowGeo,
      shadowMat,
      ringGeo,
      ringMat1,
      ringMat2,
      snareGeo,
      snareMat,
      shieldShellGeo,
      this.shieldShellMat,
      shieldCageGeo,
      shieldCageMat,
      shieldRingGeo,
      shieldRingMatA,
      shieldRingMatB,
    );
  }

  /**
   * Optional hook to swap procedural mesh with an external GLTF/GLB model in future updates.
   */
  attachGLTFModel(asset: LoadedModelAsset): void {
    this.bodyGroup.clear();
    this.bodyGroup.add(asset.scene);
    this.gltfMixer = asset.mixer;
  }

  spawnAt(pos: THREE.Vector3): void {
    this.root.position.copy(pos);
    this.velocity.set(0, 0, 0);
    this.knockbackVel.set(0, 0, 0);
    this.isGrounded = true;
    this.facingYaw = Math.PI; // Look toward -Z (into the cave)
    this.bodyGroup.rotation.set(0, this.facingYaw, 0);
    this.bodyGroup.scale.set(1, 1, 1);
    this.bodyGroup.position.set(0, 0, 0);
    this.animState = 'IDLE';
    this.attackAnimTimer = 0;
    this.damageAnimTimer = 0;
    this.deathProgress = 0;
    this.landSquashTimer = 0;
    this.rewardAuraTimer = 0;
    this.rewardAuraGroup.visible = false;
    this.slowTimer = 0;
    this.slowFactor = 1.0;
    this.webSnareRing.visible = false;
    this.shieldTimer = 0;
    this.shieldImpactFlash = 0;
    this.shieldGroup.visible = false;
    this.shieldLight.intensity = 0;
    this.outerMat.opacity = 0.85;
    this.innerMat.opacity = 0.56;
    this.outerMat.emissive.setHex(0x0284c7);
    this.slimeLight.color.setHex(0x38bdf8);
    this.slimeLight.intensity = 5.2;
  }

  getForwardDirection(target: THREE.Vector3): THREE.Vector3 {
    return target.set(Math.sin(this.facingYaw), 0, Math.cos(this.facingYaw)).normalize();
  }

  triggerAttackAnimation(aimYaw?: number): void {
    if (this.animState === 'DEATH') return;
    this.attackAnimTimer = 0.34;
    if (aimYaw !== undefined) {
      this.facingYaw = aimYaw;
    }
    // Small forward combat lunge
    this.knockbackVel.x += Math.sin(this.facingYaw) * 4.5;
    this.knockbackVel.z += Math.cos(this.facingYaw) * 4.5;
  }

  triggerFireballCastFlash(aimYaw: number): void {
    if (this.animState === 'DEATH') return;
    this.attackAnimTimer = 0.28;
    this.facingYaw = aimYaw;
    this.slimeLight.color.setHex(0xf97316);
    this.slimeLight.intensity = 10.5;
  }

  triggerPoisonCastFlash(aimYaw: number): void {
    if (this.animState === 'DEATH') return;
    this.attackAnimTimer = 0.28;
    this.facingYaw = aimYaw;
    this.slimeLight.color.setHex(0x22c55e);
    this.slimeLight.intensity = 10.5;
  }

  triggerWebCastFlash(aimYaw: number): void {
    if (this.animState === 'DEATH') return;
    this.attackAnimTimer = 0.28;
    this.facingYaw = aimYaw;
    this.slimeLight.color.setHex(0xd8b4fe);
    this.slimeLight.intensity = 10.5;
  }

  applySlow(duration: number, speedFactor = 0.52): void {
    if (this.animState === 'DEATH') return;
    this.slowTimer = Math.max(this.slowTimer, duration);
    this.slowFactor = Math.min(this.slowFactor, Math.max(0.35, speedFactor));
  }

  isSlowed(): boolean {
    return this.slowTimer > 0 && this.animState !== 'DEATH';
  }

  activateShield(duration = 4.0): void {
    if (this.animState === 'DEATH') return;
    this.shieldDuration = duration;
    this.shieldTimer = duration;
    this.shieldImpactFlash = 0.35;
    this.shieldGroup.visible = true;
    this.slimeLight.color.setHex(0x7dd3fc);
    this.slimeLight.intensity = 11.5;
  }

  isShieldActive(): boolean {
    return this.shieldTimer > 0 && this.animState !== 'DEATH';
  }

  getShieldRemaining(): number {
    return Math.max(0, this.shieldTimer);
  }

  getShieldDuration(): number {
    return this.shieldDuration;
  }

  triggerShieldImpactFlash(): void {
    this.shieldImpactFlash = 0.32;
    this.slimeLight.color.setHex(0xe0f2fe);
    this.slimeLight.intensity = 14.0;
  }

  triggerDamage(knockbackDirection: THREE.Vector3): void {
    if (this.animState === 'DEATH') return;
    this.damageAnimTimer = 0.38;
    this.knockbackVel.copy(knockbackDirection).multiplyScalar(7.5);
    this.knockbackVel.y = 0;
    if (this.isGrounded) {
      this.velocity.y = 3.2;
      this.isGrounded = false;
    }
  }

  triggerDeath(): void {
    this.animState = 'DEATH';
    this.deathProgress = 0;
    this.slowTimer = 0;
    this.slowFactor = 1.0;
    this.webSnareRing.visible = false;
    this.shieldTimer = 0;
    this.shieldImpactFlash = 0;
    this.shieldGroup.visible = false;
    this.shieldLight.intensity = 0;
    this.velocity.set(0, 0, 0);
  }

  triggerVictoryReward(theme: 'fire' | 'poison' | 'web' | 'shield' = 'fire'): void {
    this.rewardTheme = theme;
    this.animState = 'VICTORY';
    this.slowTimer = 0;
    this.slowFactor = 1.0;
    this.webSnareRing.visible = false;
    this.rewardAuraTimer = 4.5;
    this.rewardAuraGroup.visible = true;
    const c1 =
      theme === 'shield'
        ? 0x38bdf8
        : theme === 'web'
          ? 0xc084fc
          : theme === 'poison'
            ? 0x22c55e
            : 0xf97316;
    const c2 =
      theme === 'shield'
        ? 0xe0f2fe
        : theme === 'web'
          ? 0xf5f3ff
          : theme === 'poison'
            ? 0x86efac
            : 0xfacc15;
    (this.rewardRings[0].material as THREE.MeshBasicMaterial).color.setHex(c1);
    (this.rewardRings[1].material as THREE.MeshBasicMaterial).color.setHex(c2);
    this.slimeLight.color.setHex(
      theme === 'shield'
        ? 0x38bdf8
        : theme === 'web'
          ? 0xd8b4fe
          : theme === 'poison'
            ? 0x22c55e
            : 0xfb923c,
    );
    this.slimeLight.intensity = 12.0;
  }

  exitVictoryToIdle(): void {
    if (this.animState === 'VICTORY') {
      this.animState = 'IDLE';
    }
    this.rewardAuraGroup.visible = false;
    this.slimeLight.color.setHex(0x38bdf8);
    this.slimeLight.intensity = 5.2;
  }

  update(
    delta: number,
    input: MovementInput,
    cameraYaw: number,
    level: LevelBase,
    audio: AudioManager,
    controlsEnabled: boolean,
  ): void {
    this.animTime += delta;
    if (this.gltfMixer) {
      this.gltfMixer.update(delta);
    }

    if (this.hopSoundCooldown > 0) {
      this.hopSoundCooldown -= delta;
    }
    if (this.attackAnimTimer > 0) {
      this.attackAnimTimer = Math.max(0, this.attackAnimTimer - delta);
    }
    if (this.damageAnimTimer > 0) {
      this.damageAnimTimer = Math.max(0, this.damageAnimTimer - delta);
    }
    if (this.landSquashTimer > 0) {
      this.landSquashTimer = Math.max(0, this.landSquashTimer - delta);
    }
    if (this.slowTimer > 0) {
      this.slowTimer = Math.max(0, this.slowTimer - delta);
      if (this.slowTimer <= 0) {
        this.slowFactor = 1.0;
      }
    }
    this.webSnareRing.visible = this.slowTimer > 0 && this.animState !== 'DEATH';
    if (this.webSnareRing.visible) {
      this.webSnareRing.rotation.z += delta * 2.6;
      const pulse = 1 + Math.sin(this.animTime * 9) * 0.08;
      this.webSnareRing.scale.setScalar(pulse);
    }

    // Update Shield Power barrier timer & animated energy shell
    if (this.shieldImpactFlash > 0) {
      this.shieldImpactFlash = Math.max(0, this.shieldImpactFlash - delta);
    }
    if (this.shieldTimer > 0 && this.animState !== 'DEATH') {
      this.shieldTimer = Math.max(0, this.shieldTimer - delta);
      this.shieldGroup.visible = this.shieldTimer > 0;
      if (this.shieldGroup.visible) {
        const fadeOut = Math.min(1, this.shieldTimer / 0.45);
        const flashBoost = this.shieldImpactFlash > 0 ? this.shieldImpactFlash / 0.32 : 0;
        const pulse = 1 + Math.sin(this.animTime * 8.5) * 0.032 + flashBoost * 0.08;
        this.shieldGroup.scale.setScalar(pulse);
        this.shieldCage.rotation.y += delta * 1.45;
        this.shieldCage.rotation.x += delta * 0.72;
        this.shieldRingA.rotation.z += delta * 2.8;
        this.shieldRingB.rotation.y -= delta * 2.4;
        this.shieldRingB.rotation.z += delta * 1.3;

        this.shieldShellMat.opacity = (0.24 + flashBoost * 0.28) * fadeOut;
        this.shieldShellMat.emissiveIntensity = 0.72 + flashBoost * 1.5;
        this.shieldShellMat.emissive.setHex(flashBoost > 0.25 ? 0xe0f2fe : 0x0ea5e9);
        (this.shieldCage.material as THREE.MeshBasicMaterial).opacity =
          (0.46 + flashBoost * 0.42) * fadeOut;
        (this.shieldRingA.material as THREE.MeshBasicMaterial).opacity =
          (0.82 + flashBoost * 0.18) * fadeOut;
        (this.shieldRingB.material as THREE.MeshBasicMaterial).opacity =
          (0.68 + flashBoost * 0.28) * fadeOut;
        this.shieldLight.intensity = (8.5 + flashBoost * 10) * fadeOut;
      } else {
        this.shieldLight.intensity = 0;
      }
    } else if (this.shieldGroup.visible) {
      this.shieldGroup.visible = false;
      this.shieldLight.intensity = 0;
    }

    // Smoothly return personal slime light back to signature cyan
    if (this.rewardAuraTimer <= 0) {
      this.slimeLight.intensity = THREE.MathUtils.damp(
        this.slimeLight.intensity,
        5.2,
        5,
        delta,
      );
      this.slimeLight.color.lerp(new THREE.Color(0x38bdf8), 1 - Math.exp(-4 * delta));
    }

    if (this.animState === 'DEATH') {
      this.deathProgress = Math.min(1, this.deathProgress + delta * 1.4);
      this.updateProceduralVisuals(delta, 0);
      return;
    }

    // Compute camera-relative horizontal movement vector
    _moveDir.set(0, 0, 0);
    if (controlsEnabled && this.animState !== 'VICTORY') {
      _camForward.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw)).normalize();
      _camRight.crossVectors(_camForward, _up).normalize();

      if (input.forward) _moveDir.add(_camForward);
      if (input.backward) _moveDir.sub(_camForward);
      if (input.right) _moveDir.add(_camRight);
      if (input.left) _moveDir.sub(_camRight);
    }

    const hasMove = _moveDir.lengthSq() > 0.0001;
    const baseSpeed = input.sprint ? this.runSpeed : this.walkSpeed;
    const speed = baseSpeed * (this.slowTimer > 0 ? this.slowFactor : 1.0);

    if (hasMove) {
      _moveDir.normalize();
      const targetVx = _moveDir.x * speed;
      const targetVz = _moveDir.z * speed;
      this.velocity.x = THREE.MathUtils.damp(this.velocity.x, targetVx, 14, delta);
      this.velocity.z = THREE.MathUtils.damp(this.velocity.z, targetVz, 14, delta);

      // Smoothly turn Rimuru toward movement direction
      const targetYaw = Math.atan2(_moveDir.x, _moveDir.z);
      let diff = targetYaw - this.facingYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.facingYaw += diff * (1 - Math.exp(-14 * delta));
    } else {
      this.velocity.x = THREE.MathUtils.damp(this.velocity.x, 0, 12, delta);
      this.velocity.z = THREE.MathUtils.damp(this.velocity.z, 0, 12, delta);
    }

    // Decay knockback / lunge impulse
    this.knockbackVel.x = THREE.MathUtils.damp(this.knockbackVel.x, 0, 9, delta);
    this.knockbackVel.z = THREE.MathUtils.damp(this.knockbackVel.z, 0, 9, delta);

    // Jump handling
    if (controlsEnabled && input.jumpPressed && this.isGrounded && this.animState !== 'VICTORY') {
      this.velocity.y = this.jumpImpulse;
      this.isGrounded = false;
      audio.playJump();
    }

    // Gravity & horizontal displacement
    this.velocity.y -= this.gravity * delta;
    this.root.position.x += (this.velocity.x + this.knockbackVel.x) * delta;
    this.root.position.z += (this.velocity.z + this.knockbackVel.z) * delta;
    this.root.position.y += this.velocity.y * delta;

    // Resolve cave walls & boulder collisions
    level.resolveActorCollision(this.root.position, this.radius);

    // Ground clamp
    const groundY = level.getGroundHeight(this.root.position.x, this.root.position.z);
    if (this.root.position.y <= groundY) {
      if (!this.isGrounded && this.velocity.y < -3.0) {
        this.landSquashTimer = 0.22;
        audio.playMoveHop();
      }
      this.root.position.y = groundY;
      this.velocity.y = 0;
      this.isGrounded = true;
    }

    // Keep contact shadow flush on the ground even while jumping
    const heightAboveGround = Math.max(0, this.root.position.y - groundY);
    this.contactShadow.position.y = groundY - this.root.position.y + 0.035;
    const shadowScale = Math.max(0.45, 1 - heightAboveGround * 0.14);
    this.contactShadow.scale.setScalar(shadowScale);
    (this.contactShadow.material as THREE.MeshBasicMaterial).opacity =
      0.6 * shadowScale;

    // Determine high-level animation state
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.animState !== 'VICTORY') {
      if (this.damageAnimTimer > 0) {
        this.animState = 'DAMAGE';
      } else if (this.attackAnimTimer > 0) {
        this.animState = 'ATTACK';
      } else if (!this.isGrounded) {
        this.animState = 'JUMP';
      } else if (horizSpeed > 7.2) {
        this.animState = 'RUN';
      } else if (horizSpeed > 0.65) {
        this.animState = 'WALK';
      } else {
        this.animState = 'IDLE';
      }
    }

    // Soft bouncy slime movement sounds
    if (
      this.isGrounded &&
      (this.animState === 'WALK' || this.animState === 'RUN') &&
      this.hopSoundCooldown <= 0
    ) {
      audio.playMoveHop();
      this.hopSoundCooldown = this.animState === 'RUN' ? 0.28 : 0.42;
    }

    this.updateProceduralVisuals(delta, horizSpeed);
  }

  private updateProceduralVisuals(delta: number, horizSpeed: number): void {
    const t = this.animTime;
    let sx = 1;
    let sy = 1;
    let sz = 1;
    let bounceY = 0;
    let tiltX = 0;
    let spinOffset = 0;

    // Reset eyes to calm curved smile default
    this.leftEye.rotation.z = 0;
    this.rightEye.rotation.z = 0;
    this.leftEye.scale.set(1, 1, 1);
    this.rightEye.scale.set(1, 1, 1);
    this.outerMat.emissive.setHex(0x062b42);
    this.outerMat.emissiveIntensity = 0.12;

    switch (this.animState) {
      case 'IDLE': {
        const breath = Math.sin(t * 2.8);
        sx = 1 + breath * 0.045;
        sz = 1 + breath * 0.045;
        sy = 1 - breath * 0.055;
        bounceY = Math.max(0, Math.sin(t * 2.8 + 0.4)) * 0.05;
        break;
      }
      case 'WALK':
      case 'RUN': {
        const freq = this.animState === 'RUN' ? 11.5 : 8.2;
        const hop = Math.abs(Math.sin(t * freq));
        const stretch = Math.sin(t * freq * 2);
        bounceY = hop * (this.animState === 'RUN' ? 0.28 : 0.16);
        sy = 1 + stretch * (this.animState === 'RUN' ? 0.14 : 0.09);
        sx = 1 / Math.sqrt(sy);
        sz = sx;
        tiltX = Math.min(0.22, horizSpeed * 0.022);
        // Alert eyes
        this.leftEye.scale.set(1, 1.3, 1);
        this.rightEye.scale.set(1, 1.3, 1);
        break;
      }
      case 'JUMP': {
        const vyFactor = THREE.MathUtils.clamp(this.velocity.y * 0.035, -0.2, 0.28);
        sy = 1 + vyFactor;
        sx = 1 - vyFactor * 0.45;
        sz = sx;
        this.leftEye.scale.set(1.05, 1.4, 1);
        this.rightEye.scale.set(1.05, 1.4, 1);
        break;
      }
      case 'ATTACK': {
        const p = 1 - this.attackAnimTimer / 0.34;
        const burst = Math.sin(p * Math.PI);
        sz = 1 + burst * 0.36;
        sx = 1 - burst * 0.16;
        sy = 1 - burst * 0.1;
        bounceY = burst * 0.22;
        spinOffset = p * Math.PI * 2;
        // Fierce determined eyes
        this.leftEye.rotation.z = -0.35;
        this.rightEye.rotation.z = 0.35;
        this.outerMat.emissive.setHex(0x38bdf8);
        this.outerMat.emissiveIntensity = 0.72;
        break;
      }
      case 'DAMAGE': {
        const flash = Math.sin(this.damageAnimTimer * 45) > 0;
        const wobble = Math.sin(this.damageAnimTimer * 35) * 0.18;
        sx = 1.18 + wobble;
        sy = 0.78 - wobble * 0.5;
        sz = 1.12;
        this.outerMat.emissive.setHex(flash ? 0xef4444 : 0x0284c7);
        this.outerMat.emissiveIntensity = flash ? 0.95 : 0.3;
        // Wincing eyes
        this.leftEye.rotation.z = 0.42;
        this.rightEye.rotation.z = -0.42;
        break;
      }
      case 'DEATH': {
        const d = this.deathProgress;
        sy = THREE.MathUtils.lerp(1, 0.16, d);
        sx = THREE.MathUtils.lerp(1, 1.55, d);
        sz = THREE.MathUtils.lerp(1, 1.55, d);
        this.outerMat.opacity = THREE.MathUtils.lerp(0.85, 0.28, d);
        this.innerMat.opacity = THREE.MathUtils.lerp(0.56, 0.12, d);
        this.leftEye.scale.set(1, 0.25, 1);
        this.rightEye.scale.set(1, 0.25, 1);
        break;
      }
      case 'VICTORY': {
        const hop = Math.abs(Math.sin(t * 6.5));
        bounceY = hop * 0.48;
        sy = 1 + (hop - 0.3) * 0.22;
        sx = 1 / Math.sqrt(Math.max(0.65, sy));
        sz = sx;
        // Happy joyful curved eyes
        this.leftEye.scale.set(1.1, 1.5, 1);
        this.rightEye.scale.set(1.1, 1.5, 1);
        this.outerMat.emissive.setHex(
          this.rewardTheme === 'shield'
            ? 0x38bdf8
            : this.rewardTheme === 'web'
              ? 0xa855f7
              : this.rewardTheme === 'poison'
                ? 0x22c55e
                : 0xf59e0b,
        );
        this.outerMat.emissiveIntensity = 0.45 + Math.sin(t * 8) * 0.15;
        break;
      }
    }

    // Subtle silken violet shimmer when slowed by spider webs
    if (this.slowTimer > 0 && this.animState !== 'DEATH' && this.animState !== 'DAMAGE') {
      this.outerMat.emissive.setHex(0xc084fc);
      this.outerMat.emissiveIntensity = 0.48 + Math.sin(t * 10) * 0.12;
    }

    // Landing impact squash overlay
    if (this.landSquashTimer > 0 && this.animState !== 'DEATH') {
      const lp = Math.sin((this.landSquashTimer / 0.22) * Math.PI);
      sy *= 1 - lp * 0.25;
      sx *= 1 + lp * 0.18;
      sz *= 1 + lp * 0.18;
    }

    this.bodyGroup.scale.set(sx, sy, sz);
    this.bodyGroup.position.y = bounceY;
    this.bodyGroup.rotation.set(tiltX, this.facingYaw + spinOffset, 0);

    // Animate Fire Power acquisition aura rings
    if (this.rewardAuraGroup.visible) {
      if (this.rewardAuraTimer > 0) {
        this.rewardAuraTimer = Math.max(0, this.rewardAuraTimer - delta);
      }
      this.rewardRings[0].rotation.z += delta * 2.2;
      this.rewardRings[0].position.y = 0.25 + ((t * 0.9) % 1.4);
      const s0 = 0.85 + Math.sin(t * 4) * 0.18;
      this.rewardRings[0].scale.setScalar(s0);

      this.rewardRings[1].rotation.z -= delta * 3.1;
      this.rewardRings[1].position.y = 0.15 + ((t * 1.15 + 0.6) % 1.5);
      const s1 = 0.65 + Math.cos(t * 5) * 0.15;
      this.rewardRings[1].scale.setScalar(s1);
    }
  }

  dispose(): void {
    this.disposables.forEach((d) => d.dispose());
    this.disposables.length = 0;
  }
}
