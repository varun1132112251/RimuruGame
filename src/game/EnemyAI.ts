import * as THREE from 'three';
import type { LoadedModelAsset, ProceduralTextureSet } from './AssetLoader';
import type { AudioManager } from './AudioManager';
import type { BossEntity, BossUpdateCallbacks } from './BossBase';
import { EnemyHealth } from './EnemyHealth';
import type { LevelBase } from './levels/LevelBase';
import type { EnemyAIState } from './types';

interface LegRig {
  pivot: THREE.Group;
  phaseOffset: number;
}

const _toPlayer = new THREE.Vector3();
const _toTarget = new THREE.Vector3();
const _knockDir = new THREE.Vector3();
const _hitCenterScratch = new THREE.Vector3();

/**
 * Level 1 Boss Enemy – Fire Wolf.
 * Multi-part articulated 3D wolf with dark fur, spiky mane ruff, glowing crimson eyes,
 * articulated jaw & legs, ambient fire ember particles, and a complete 7-state AI FSM:
 * IDLE -> PATROL -> DETECTION -> CHASE -> ATTACK -> DAMAGE -> DEATH.
 */
export class EnemyAI implements BossEntity {
  public readonly name = 'Fire Wolf';
  public readonly level = 1;
  public readonly health: EnemyHealth;
  public readonly root = new THREE.Group();
  public readonly bodyRoot = new THREE.Group();
  public readonly radius = 1.05;
  public readonly hitRadius = 1.35;

  public aiState: EnemyAIState = 'IDLE';

  private readonly disposables: Array<THREE.BufferGeometry | THREE.Material> = [];
  private readonly legs: LegRig[] = [];
  private headGroup!: THREE.Group;
  private lowerJawGroup!: THREE.Group;
  private tailGroup!: THREE.Group;
  private furMat!: THREE.MeshStandardMaterial;
  private maneMat!: THREE.MeshStandardMaterial;
  private eyeMat!: THREE.MeshStandardMaterial;
  private fireLight!: THREE.PointLight;
  private emberPoints!: THREE.Points;
  private emberPhases!: Float32Array;
  private contactShadow!: THREE.Mesh;
  private gltfMixer: THREE.AnimationMixer | null = null;

  // AI parameters
  private readonly detectionRange = 16.5;
  private readonly leashRange = 28.0;
  private readonly attackRange = 2.85;
  private readonly biteConnectRange = 3.2;
  private readonly patrolSpeed = 2.6;
  private readonly chaseSpeed = 5.6;
  private readonly biteDamage = 22;
  private readonly attackCooldownDuration = 1.95;

  private homePosition = new THREE.Vector3();
  private patrolTarget = new THREE.Vector3();
  private facingYaw = 0; // Faces +Z toward player spawn initially
  private stateTimer = 0;
  private attackCooldown = 0;
  private attackPhaseTimer = 0;
  private biteDealtThisSwing = false;
  private damageFlashTimer = 0;
  private deathProgress = 0;
  private deathNotified = false;
  private animTime = 0;
  private knockbackVel = new THREE.Vector3();
  private combatDisabled = false;
  private poisonTimer = 0;
  private poisonDps = 0;
  private poisonTickAccum = 0;
  private slowTimer = 0;
  private slowFactor = 1.0;

  constructor(textures: ProceduralTextureSet, maxHp = 150) {
    this.health = new EnemyHealth(maxHp);
    this.root.add(this.bodyRoot);
    this.buildWolfMesh(textures);
  }

  private buildWolfMesh(textures: ProceduralTextureSet): void {
    // Materials with calibrated roughness contrast
    this.furMat = new THREE.MeshStandardMaterial({
      color: 0x292a30,
      bumpMap: textures.rockBump,
      bumpScale: 0.075,
      roughness: 0.94,
      metalness: 0.015,
    });

    this.maneMat = new THREE.MeshStandardMaterial({
      color: 0x76574a,
      emissive: 0x4b1f0d,
      emissiveIntensity: 0.12,
      bumpMap: textures.rockBump,
      bumpScale: 0.045,
      roughness: 0.88,
      metalness: 0.01,
      flatShading: true,
    });

    this.eyeMat = new THREE.MeshStandardMaterial({
      color: 0xff2222,
      emissive: 0x941b08,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });

    const fangMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.3,
    });

    const emberTipMat = new THREE.MeshBasicMaterial({
      color: 0xff6b1a,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // 1. Primary Torso (ribcage + hindquarters, bottom-centered via leg clearance at y = 1.05)
    const chestGeo = new THREE.SphereGeometry(1, 24, 16);
    chestGeo.scale(0.58, 0.48, 0.88);
    const chest = new THREE.Mesh(chestGeo, this.furMat);
    chest.position.set(0, 1.08, 0.28);
    chest.castShadow = true;
    chest.receiveShadow = true;
    this.bodyRoot.add(chest);

    const hipGeo = new THREE.SphereGeometry(1, 20, 14);
    hipGeo.scale(0.48, 0.42, 0.68);
    const hip = new THREE.Mesh(hipGeo, this.furMat);
    hip.position.set(0, 1.02, -0.58);
    hip.castShadow = true;
    hip.receiveShadow = true;
    this.bodyRoot.add(hip);

    // 2. Spiky Mane / Neck Ruff (echoes reference wolf crest!)
    const spikeGeo = new THREE.ConeGeometry(0.24, 0.62, 5);
    const tuftGeo = new THREE.ConeGeometry(0.16, 0.42, 4);
    const maneGroup = new THREE.Group();
    maneGroup.position.set(0, 1.26, 0.76);
    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * Math.PI * 2;
      const spike = new THREE.Mesh(spikeGeo, this.maneMat);
      spike.position.set(
        Math.cos(angle) * 0.44,
        Math.sin(angle) * 0.34 + 0.08,
        (i % 2 === 0 ? -0.08 : 0.08),
      );
      spike.rotation.set(
        -0.45 + Math.sin(angle) * 0.4,
        0,
        -angle + Math.PI / 2,
      );
      spike.scale.set(0.85, 0.9 + (i % 3) * 0.18, 0.85);
      spike.castShadow = true;
      maneGroup.add(spike);
    }
    // Layered swept-back guard hairs break up the single-piece neck ruff.
    for (let i = 0; i < 7; i++) {
      const tuft = new THREE.Mesh(tuftGeo, this.maneMat);
      tuft.position.set((i - 3) * 0.15, 0.12 + Math.sin(i * 0.8) * 0.08, -0.16 - i * 0.14);
      tuft.rotation.set(-0.42, 0, (i - 3) * 0.08);
      tuft.scale.set(0.78, 1.05 + (i % 3) * 0.12, 0.78);
      tuft.castShadow = true;
      maneGroup.add(tuft);
    }
    this.bodyRoot.add(maneGroup);

    // 3. Sculpted Articulated Head + Snout + Pointed Ears + Glowing Red Eyes + Moving Jaw
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 1.38, 1.05);

    const skullGeo = new THREE.SphereGeometry(1, 20, 14);
    skullGeo.scale(0.38, 0.31, 0.43);
    const skull = new THREE.Mesh(skullGeo, this.furMat);
    skull.position.set(0, 0.06, 0.18);
    skull.castShadow = true;
    this.headGroup.add(skull);

    // Cheek fur tufts
    const leftTuft = new THREE.Mesh(tuftGeo, this.maneMat);
    leftTuft.position.set(-0.36, -0.02, 0.08);
    leftTuft.rotation.set(-0.2, 0, 1.15);
    const rightTuft = new THREE.Mesh(tuftGeo, this.maneMat);
    rightTuft.position.set(0.36, -0.02, 0.08);
    rightTuft.rotation.set(-0.2, 0, -1.15);
    this.headGroup.add(leftTuft, rightTuft);

    // Upper snout & dark nose
    const snoutGeo = new THREE.SphereGeometry(1, 16, 12);
    snoutGeo.scale(0.24, 0.16, 0.36);
    const snout = new THREE.Mesh(snoutGeo, this.furMat);
    snout.position.set(0, 0.0, 0.72);
    snout.castShadow = true;
    this.headGroup.add(snout);

    const noseGeo = new THREE.BoxGeometry(0.18, 0.12, 0.12);
    const noseMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35 });
    const nose = new THREE.Mesh(noseGeo, noseMat);
    nose.position.set(0, 0.06, 1.0);
    this.headGroup.add(nose);

    // Upper fangs
    const fangGeo = new THREE.ConeGeometry(0.04, 0.14, 4);
    fangGeo.rotateX(Math.PI);
    const fangL = new THREE.Mesh(fangGeo, fangMat);
    fangL.position.set(-0.14, -0.17, 0.88);
    const fangR = new THREE.Mesh(fangGeo, fangMat);
    fangR.position.set(0.14, -0.17, 0.88);
    this.headGroup.add(fangL, fangR);

    // Articulated lower jaw (opens wide during Bite Attack & Detection growl)
    this.lowerJawGroup = new THREE.Group();
    this.lowerJawGroup.position.set(0, -0.14, 0.36);
    const jawGeo = new THREE.BoxGeometry(0.34, 0.14, 0.52);
    const jaw = new THREE.Mesh(jawGeo, this.furMat);
    jaw.position.set(0, -0.03, 0.28);
    this.lowerJawGroup.add(jaw);
    this.headGroup.add(this.lowerJawGroup);

    // Pointed wolf ears
    const earGeo = new THREE.ConeGeometry(0.15, 0.44, 4);
    const earL = new THREE.Mesh(earGeo, this.furMat);
    earL.position.set(-0.24, 0.48, 0.06);
    earL.rotation.set(0.18, 0, 0.22);
    const earR = new THREE.Mesh(earGeo, this.furMat);
    earR.position.set(0.24, 0.48, 0.06);
    earR.rotation.set(0.18, 0, -0.22);
    this.headGroup.add(earL, earR);

    // Glowing Crimson Red Eyes (angled aggressively)
    const eyeGeo = new THREE.BoxGeometry(0.15, 0.075, 0.08);
    const eyeL = new THREE.Mesh(eyeGeo, this.eyeMat);
    eyeL.position.set(-0.21, 0.14, 0.53);
    eyeL.rotation.z = -0.22;
    const eyeR = new THREE.Mesh(eyeGeo, this.eyeMat);
    eyeR.position.set(0.21, 0.14, 0.53);
    eyeR.rotation.z = 0.22;
    this.headGroup.add(eyeL, eyeR);

    this.bodyRoot.add(this.headGroup);

    // 4. Four Articulated Legs + Paws (bottom of paws sits exactly at y = 0)
    const upperLegGeo = new THREE.BoxGeometry(0.24, 0.56, 0.28);
    const pawGeo = new THREE.BoxGeometry(0.26, 0.42, 0.34);
    const pawMat = new THREE.MeshStandardMaterial({
      color: 0x161720,
      roughness: 0.78,
    });

    const legSpecs: Array<{ x: number; z: number; phase: number }> = [
      { x: -0.36, z: 0.62, phase: 0 }, // Front-Left
      { x: 0.36, z: 0.62, phase: Math.PI }, // Front-Right
      { x: -0.34, z: -0.78, phase: Math.PI }, // Back-Left
      { x: 0.34, z: -0.78, phase: 0 }, // Back-Right
    ];

    legSpecs.forEach((spec) => {
      const pivot = new THREE.Group();
      pivot.position.set(spec.x, 0.92, spec.z);

      const upper = new THREE.Mesh(upperLegGeo, this.furMat);
      upper.position.set(0, -0.28, 0);
      upper.castShadow = true;
      pivot.add(upper);

      const paw = new THREE.Mesh(pawGeo, pawMat);
      paw.position.set(0, -0.71, 0.04);
      paw.castShadow = true;
      pivot.add(paw);

      this.bodyRoot.add(pivot);
      this.legs.push({ pivot, phaseOffset: spec.phase });
    });

    // 5. Bushy Wolf Tail with Fiery Ember Tip
    this.tailGroup = new THREE.Group();
    this.tailGroup.position.set(0, 1.18, -1.12);
    const tailBaseGeo = new THREE.ConeGeometry(0.22, 1.05, 6);
    tailBaseGeo.rotateX(-Math.PI * 0.62);
    const tailBase = new THREE.Mesh(tailBaseGeo, this.furMat);
    tailBase.position.set(0, 0.08, -0.42);
    tailBase.castShadow = true;
    this.tailGroup.add(tailBase);

    const tailFlameGeo = new THREE.OctahedronGeometry(0.24, 0);
    const tailFlame = new THREE.Mesh(tailFlameGeo, emberTipMat);
    tailFlame.position.set(0, 0.24, -0.88);
    this.tailGroup.add(tailFlame);
    this.bodyRoot.add(this.tailGroup);

    // 6. Fiery Body Aura PointLight
    this.fireLight = new THREE.PointLight(0xff6a24, 3.5, 8.0, 1.8);
    this.fireLight.position.set(0, 1.55, 0.35);
    this.bodyRoot.add(this.fireLight);

    // 7. Subtle Rising Fire Ember Particles Around Wolf Body
    const emberCount = 34;
    const emberPos = new Float32Array(emberCount * 3);
    this.emberPhases = new Float32Array(emberCount);
    for (let i = 0; i < emberCount; i++) {
      this.emberPhases[i] = Math.random();
      emberPos[i * 3] = (Math.random() - 0.5) * 1.4;
      emberPos[i * 3 + 1] = 0.5 + Math.random() * 1.4;
      emberPos[i * 3 + 2] = (Math.random() - 0.5) * 2.1;
    }
    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
    const emberMat = new THREE.PointsMaterial({
      color: 0xff7b1c,
      map: textures.particleGlow,
      size: 0.42,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.emberPoints = new THREE.Points(emberGeo, emberMat);
    this.emberPoints.frustumCulled = false;
    this.bodyRoot.add(this.emberPoints);

    // 8. Grounded Contact Shadow
    const shadowGeo = new THREE.PlaneGeometry(2.8, 3.4);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    });
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.position.y = 0.035;
    this.root.add(this.contactShadow);

    this.disposables.push(
      this.furMat,
      this.maneMat,
      this.eyeMat,
      fangMat,
      emberTipMat,
      chestGeo,
      hipGeo,
      spikeGeo,
      skullGeo,
      tuftGeo,
      snoutGeo,
      noseGeo,
      noseMat,
      fangGeo,
      jawGeo,
      earGeo,
      eyeGeo,
      upperLegGeo,
      pawGeo,
      pawMat,
      tailBaseGeo,
      tailFlameGeo,
      emberGeo,
      emberMat,
      shadowGeo,
      shadowMat,
    );
  }

  attachGLTFModel(asset: LoadedModelAsset): void {
    this.bodyRoot.clear();
    this.bodyRoot.add(asset.scene);
    this.gltfMixer = asset.mixer;
  }

  spawnAt(pos: THREE.Vector3): void {
    this.homePosition.copy(pos);
    this.patrolTarget.copy(pos);
    this.root.position.copy(pos);
    this.health.reset();
    this.aiState = 'IDLE';
    this.facingYaw = 0; // Facing +Z toward incoming player
    this.bodyRoot.rotation.set(0, this.facingYaw, 0);
    this.bodyRoot.position.set(0, 0, 0);
    this.stateTimer = 1.6;
    this.attackCooldown = 0.6;
    this.attackPhaseTimer = 0;
    this.biteDealtThisSwing = false;
    this.damageFlashTimer = 0;
    this.deathProgress = 0;
    this.deathNotified = false;
    this.knockbackVel.set(0, 0, 0);
    this.combatDisabled = false;
    this.poisonTimer = 0;
    this.poisonTickAccum = 0;
    this.slowTimer = 0;
    this.slowFactor = 1.0;
    this.root.visible = true;
    this.fireLight.intensity = 3.5;
    this.emberPoints.visible = true;
    this.furMat.emissive.setHex(0x000000);
    this.furMat.emissiveIntensity = 0;
    this.eyeMat.emissiveIntensity = 0.9;
    this.lowerJawGroup.rotation.x = 0;
  }

  getPhase(): number {
    return 1;
  }

  isPoisoned(): boolean {
    return this.poisonTimer > 0 && !this.health.isDead();
  }

  isSlowed(): boolean {
    return this.slowTimer > 0 && !this.health.isDead();
  }

  isHealthBarVisible(): boolean {
    return !this.health.isDead();
  }

  applyPoison(dps: number, duration: number): void {
    if (this.health.isDead() || this.combatDisabled) return;
    this.poisonDps = Math.max(this.poisonDps, dps);
    this.poisonTimer = Math.max(this.poisonTimer, duration);
  }

  applySlow(duration: number, speedFactor: number): void {
    if (this.health.isDead() || this.combatDisabled) return;
    this.slowTimer = Math.max(this.slowTimer, duration);
    this.slowFactor = Math.min(this.slowFactor, Math.max(0.35, speedFactor));
  }

  stopCombat(): void {
    this.combatDisabled = true;
    this.poisonTimer = 0;
    this.slowTimer = 0;
    this.slowFactor = 1.0;
  }

  getHitCenter(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(
      this.root.position.x,
      this.root.position.y + 1.15,
      this.root.position.z,
    );
  }

  getHealthBarWorldPos(out: THREE.Vector3): THREE.Vector3 {
    return out.set(
      this.root.position.x,
      this.root.position.y + 2.45,
      this.root.position.z,
    );
  }

  receiveDamage(
    amount: number,
    attackerPos: THREE.Vector3,
    audio: AudioManager,
  ): number {
    if (this.health.isDead() || this.combatDisabled) return 0;

    const dealt = this.health.takeDamage(amount);
    if (dealt <= 0) return 0;

    audio.playEnemyDamage();
    this.damageFlashTimer = 0.24;

    // Knockback away from attacker
    _knockDir.subVectors(this.root.position, attackerPos);
    _knockDir.y = 0;
    if (_knockDir.lengthSq() > 0.001) {
      _knockDir.normalize();
      this.knockbackVel.copy(_knockDir).multiplyScalar(5.5);
    }

    if (this.health.isDead()) {
      this.aiState = 'DEATH';
      this.deathProgress = 0;
      this.attackPhaseTimer = 0;
      audio.playWolfGrowl();
    } else {
      // Transition to DAMAGE stagger state briefly, then resume chasing
      if (this.aiState !== 'ATTACK') {
        this.aiState = 'DAMAGE';
        this.stateTimer = 0.26;
      }
    }

    return dealt;
  }

  private pickNextPatrolPoint(level: LevelBase): void {
    const angle = Math.random() * Math.PI * 2;
    const dist = 3.0 + Math.random() * 4.5;
    this.patrolTarget.set(
      this.homePosition.x + Math.cos(angle) * dist,
      this.homePosition.y,
      this.homePosition.z + Math.sin(angle) * dist,
    );
    level.resolveActorCollision(this.patrolTarget, this.radius + 0.5);
  }

  private turnToward(targetYaw: number, speed: number, delta: number): void {
    let diff = targetYaw - this.facingYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.facingYaw += diff * (1 - Math.exp(-speed * delta));
  }

  update(
    delta: number,
    playerPos: THREE.Vector3,
    playerDead: boolean,
    level: LevelBase,
    audio: AudioManager,
    aiActive: boolean,
    callbacks: BossUpdateCallbacks,
  ): void {
    this.animTime += delta;
    if (this.gltfMixer) {
      this.gltfMixer.update(delta);
    }

    if (this.attackCooldown > 0) {
      this.attackCooldown = Math.max(0, this.attackCooldown - delta);
    }
    if (this.damageFlashTimer > 0) {
      this.damageFlashTimer = Math.max(0, this.damageFlashTimer - delta);
    }
    if (this.slowTimer > 0) {
      this.slowTimer = Math.max(0, this.slowTimer - delta);
      if (this.slowTimer <= 0) this.slowFactor = 1.0;
    }

    // Process Poison Damage over Time if afflicted by Poison Power
    if (this.poisonTimer > 0 && !this.health.isDead() && !this.combatDisabled) {
      this.poisonTimer = Math.max(0, this.poisonTimer - delta);
      this.poisonTickAccum += delta;
      if (this.poisonTickAccum >= 0.75) {
        this.poisonTickAccum -= 0.75;
        const tickDmg = Math.max(1, Math.round(this.poisonDps * 0.75));
        const dealt = this.health.takeDamage(tickDmg);
        if (dealt > 0) {
          audio.playPoisonTick();
          callbacks.onPoisonTickDealt(dealt, this.getHitCenter(_hitCenterScratch));
          if (this.health.isDead()) {
            this.aiState = 'DEATH';
            this.deathProgress = 0;
            this.attackPhaseTimer = 0;
            audio.playWolfGrowl();
          }
        }
      }
    }

    // Apply knockback decay
    if (this.knockbackVel.lengthSq() > 0.001) {
      this.root.position.x += this.knockbackVel.x * delta;
      this.root.position.z += this.knockbackVel.z * delta;
      this.knockbackVel.multiplyScalar(Math.exp(-10 * delta));
      level.resolveActorCollision(this.root.position, this.radius);
    }

    // Handle DEATH state first (always animates to completion)
    if (this.aiState === 'DEATH') {
      this.deathProgress = Math.min(1, this.deathProgress + delta * 0.85);
      this.animateWolfVisuals(delta, 0);
      if (this.deathProgress >= 0.98 && !this.deathNotified) {
        this.deathNotified = true;
        callbacks.onDeathCompleted();
      }
      return;
    }

    // Keep grounded properly on cave floor
    const groundY = level.getGroundHeight(this.root.position.x, this.root.position.z);
    this.root.position.y = groundY;

    if (!aiActive || this.combatDisabled) {
      this.animateWolfVisuals(delta, 0);
      return;
    }

    _toPlayer.subVectors(playerPos, this.root.position);
    _toPlayer.y = 0;
    const distToPlayer = _toPlayer.length();
    const yawToPlayer = Math.atan2(_toPlayer.x, _toPlayer.z);
    let moveSpeed = 0;

    switch (this.aiState) {
      case 'IDLE': {
        this.stateTimer -= delta;
        if (!playerDead && distToPlayer <= this.detectionRange) {
          this.aiState = 'DETECTION';
          this.stateTimer = 0.65;
          audio.playWolfGrowl();
        } else if (this.stateTimer <= 0) {
          this.pickNextPatrolPoint(level);
          this.aiState = 'PATROL';
          this.stateTimer = 5.0;
        }
        break;
      }

      case 'PATROL': {
        this.stateTimer -= delta;
        if (!playerDead && distToPlayer <= this.detectionRange) {
          this.aiState = 'DETECTION';
          this.stateTimer = 0.65;
          audio.playWolfGrowl();
          break;
        }

        _toTarget.subVectors(this.patrolTarget, this.root.position);
        _toTarget.y = 0;
        const distToPatrol = _toTarget.length();
        if (distToPatrol < 0.7 || this.stateTimer <= 0) {
          this.aiState = 'IDLE';
          this.stateTimer = 1.8 + Math.random() * 1.4;
        } else {
          const targetYaw = Math.atan2(_toTarget.x, _toTarget.z);
          this.turnToward(targetYaw, 6, delta);
          _toTarget.normalize();
          this.root.position.x += _toTarget.x * this.patrolSpeed * delta;
          this.root.position.z += _toTarget.z * this.patrolSpeed * delta;
          level.resolveActorCollision(this.root.position, this.radius);
          moveSpeed = this.patrolSpeed;
        }
        break;
      }

      case 'DETECTION': {
        this.turnToward(yawToPlayer, 10, delta);
        this.stateTimer -= delta;
        if (playerDead) {
          this.aiState = 'IDLE';
          this.stateTimer = 2.0;
        } else if (this.stateTimer <= 0) {
          this.aiState = 'CHASE';
        }
        break;
      }

      case 'CHASE': {
        if (playerDead || distToPlayer > this.leashRange) {
          this.aiState = 'PATROL';
          this.patrolTarget.copy(this.homePosition);
          this.stateTimer = 4.0;
          break;
        }

        this.turnToward(yawToPlayer, 10, delta);

        if (distToPlayer <= this.attackRange) {
          if (this.attackCooldown <= 0) {
            this.aiState = 'ATTACK';
            this.attackPhaseTimer = 0;
            this.biteDealtThisSwing = false;
            audio.playWolfGrowl();
          } else {
            // Circle/stalk slightly while waiting for bite cooldown (never instant continuous attacks)
            const strafeAngle = yawToPlayer + Math.PI * 0.5;
            this.root.position.x += Math.sin(strafeAngle) * 1.3 * delta;
            this.root.position.z += Math.cos(strafeAngle) * 1.3 * delta;
            level.resolveActorCollision(this.root.position, this.radius);
            moveSpeed = 1.6;
          }
        } else {
          const dirX = _toPlayer.x / Math.max(0.001, distToPlayer);
          const dirZ = _toPlayer.z / Math.max(0.001, distToPlayer);
          const effSpeed = this.chaseSpeed * (this.slowTimer > 0 ? this.slowFactor : 1.0);
          this.root.position.x += dirX * effSpeed * delta;
          this.root.position.z += dirZ * effSpeed * delta;
          level.resolveActorCollision(this.root.position, this.radius);
          moveSpeed = effSpeed;
        }
        break;
      }

      case 'ATTACK': {
        this.attackPhaseTimer += delta;
        // Phase 1 (0..0.38s): Telegraphed windup crouch + wide jaw
        if (this.attackPhaseTimer < 0.38) {
          this.turnToward(yawToPlayer, 8, delta);
        }
        // Phase 2 (0.38..0.62s): Lunge & Bite snap
        else if (this.attackPhaseTimer < 0.62) {
          const lungeSpeed = 7.2;
          this.root.position.x += Math.sin(this.facingYaw) * lungeSpeed * delta;
          this.root.position.z += Math.cos(this.facingYaw) * lungeSpeed * delta;
          level.resolveActorCollision(this.root.position, this.radius);
          moveSpeed = lungeSpeed;

          if (!this.biteDealtThisSwing && this.attackPhaseTimer >= 0.44) {
            this.biteDealtThisSwing = true;
            audio.playWolfBite();
            const currentDist = this.root.position.distanceTo(playerPos);
            if (!playerDead && currentDist <= this.biteConnectRange) {
              _knockDir.subVectors(playerPos, this.root.position).setY(0).normalize();
              callbacks.onPlayerDamaged(this.biteDamage, _knockDir.clone(), false);
            }
          }
        }
        // Phase 3 (0.62..1.02s): Recovery before returning to CHASE
        else if (this.attackPhaseTimer >= 1.02) {
          this.attackCooldown = this.attackCooldownDuration;
          this.aiState = playerDead ? 'IDLE' : 'CHASE';
          this.stateTimer = 1.5;
        }
        break;
      }

      case 'DAMAGE': {
        this.stateTimer -= delta;
        if (this.stateTimer <= 0) {
          this.aiState = playerDead ? 'IDLE' : 'CHASE';
        }
        break;
      }
    }

    // Re-clamp ground height after movement
    this.root.position.y = level.getGroundHeight(this.root.position.x, this.root.position.z);
    this.animateWolfVisuals(delta, moveSpeed);
  }

  private animateWolfVisuals(delta: number, moveSpeed: number): void {
    const t = this.animTime;

    // Damage hit flash (or subtle green tint while poisoned)
    if (this.damageFlashTimer > 0) {
      const flash = Math.sin(this.damageFlashTimer * 55) > 0;
      this.furMat.emissive.setHex(flash ? 0xff4500 : 0x000000);
      this.furMat.emissiveIntensity = flash ? 0.9 : 0;
    } else if (this.poisonTimer > 0) {
      this.furMat.emissive.setHex(0x16a34a);
      this.furMat.emissiveIntensity = 0.28 + Math.sin(t * 7) * 0.12;
    } else {
      this.furMat.emissive.setHex(0x000000);
      this.furMat.emissiveIntensity = 0;
    }

    // Death collapse animation
    if (this.aiState === 'DEATH') {
      const d = this.deathProgress;
      const eased = 1 - Math.pow(1 - d, 3);
      this.bodyRoot.rotation.set(0, this.facingYaw, eased * (Math.PI * 0.48));
      this.bodyRoot.position.y = -eased * 0.48;
      this.headGroup.rotation.x = eased * 0.35;
      this.lowerJawGroup.rotation.x = eased * 0.28;
      this.fireLight.intensity = THREE.MathUtils.lerp(9.5, 0, eased);
      this.eyeMat.emissiveIntensity = THREE.MathUtils.lerp(2.6, 0, eased);

      // Rising dissipating death embers
      const posAttr = this.emberPoints.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < posAttr.count; i++) {
        arr[i * 3 + 1] += delta * 2.4;
      }
      posAttr.needsUpdate = true;
      (this.emberPoints.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - d);
      return;
    }

    // Base yaw & breathing
    let bodyY = Math.sin(t * 3.1) * 0.03;
    let bodyPitch = 0;
    let jawOpen = 0.06 + Math.sin(t * 2.5) * 0.03;
    let headPitch = 0;
    let fireIntensity = 3.2 + Math.sin(t * 14) * 0.55;

    if (this.aiState === 'DETECTION') {
      bodyPitch = -0.14;
      headPitch = -0.18;
      jawOpen = 0.45;
      fireIntensity = 5.2;
    } else if (this.aiState === 'ATTACK') {
      if (this.attackPhaseTimer < 0.38) {
        // Telegraphed crouch back
        const w = this.attackPhaseTimer / 0.38;
        bodyY = -w * 0.22;
        bodyPitch = -w * 0.24;
        jawOpen = 0.15 + w * 0.55;
        fireIntensity = 5.8 + w * 1.2;
      } else if (this.attackPhaseTimer < 0.62) {
        // Forward snap lunge
        const s = (this.attackPhaseTimer - 0.38) / 0.24;
        bodyY = Math.sin(s * Math.PI) * 0.32;
        bodyPitch = 0.26;
        jawOpen = Math.max(0.05, 0.7 - s * 0.65);
        fireIntensity = 6.2;
      }
    } else if (this.aiState === 'DAMAGE') {
      bodyPitch = -0.22;
      headPitch = -0.25;
      jawOpen = 0.35;
    }

    // Leg gallop / walk articulation
    const strideFreq = moveSpeed > 4.0 ? 12.5 : moveSpeed > 0.3 ? 6.8 : 0;
    const strideAmp = moveSpeed > 4.0 ? 0.62 : moveSpeed > 0.3 ? 0.34 : 0;
    if (strideAmp > 0) {
      bodyY += Math.abs(Math.sin(t * strideFreq)) * (moveSpeed > 4.0 ? 0.14 : 0.05);
    }

    for (let i = 0; i < this.legs.length; i++) {
      const leg = this.legs[i];
      const targetRot =
        strideAmp > 0 ? Math.sin(t * strideFreq + leg.phaseOffset) * strideAmp : 0;
      leg.pivot.rotation.x = THREE.MathUtils.damp(leg.pivot.rotation.x, targetRot, 14, delta);
    }

    this.bodyRoot.position.y = bodyY;
    this.bodyRoot.rotation.set(bodyPitch, this.facingYaw, 0);
    this.headGroup.rotation.x = THREE.MathUtils.damp(this.headGroup.rotation.x, headPitch, 12, delta);
    this.lowerJawGroup.rotation.x = THREE.MathUtils.damp(this.lowerJawGroup.rotation.x, jawOpen, 18, delta);
    this.tailGroup.rotation.y = Math.sin(t * (moveSpeed > 4 ? 9 : 4.2)) * 0.34;
    this.fireLight.intensity = fireIntensity;

    // Animate flickering ambient embers rising around Fire Wolf's torso
    const posAttr = this.emberPoints.geometry.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < posAttr.count; i++) {
      const cycle = (t * 0.95 + this.emberPhases[i]) % 1;
      const angle = i * 2.399 + t * 1.4;
      const r = 0.55 + Math.sin(cycle * Math.PI) * 0.45;
      arr[i * 3] = Math.cos(angle) * r;
      arr[i * 3 + 1] = 0.45 + cycle * 1.65;
      arr[i * 3 + 2] = Math.sin(angle) * r * 1.25;
    }
    posAttr.needsUpdate = true;
  }

  dispose(): void {
    this.disposables.forEach((d) => d.dispose());
    this.disposables.length = 0;
  }
}
