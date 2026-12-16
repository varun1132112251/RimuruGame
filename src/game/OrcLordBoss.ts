import * as THREE from 'three';
import type { ProceduralTextureSet } from './AssetLoader';
import type { AudioManager } from './AudioManager';
import type { BossEntity, BossUpdateCallbacks } from './BossBase';
import { EnemyHealth } from './EnemyHealth';
import type { LevelBase } from './levels/LevelBase';
import { OrcAttacks } from './OrcAttacks';
import type { EnemyAIState } from './types';

type OrcAttackKind =
  | 'NONE'
  | 'HEAVY_MELEE_STRIKE'
  | 'GROUND_SLAM'
  | 'CHARGING_ATTACK'
  | 'HEAVY_AXE_ATTACK';

const _toPlayer = new THREE.Vector3();
const _knockDir = new THREE.Vector3();
const _impactPos = new THREE.Vector3();
const _hitCenter = new THREE.Vector3();

/**
 * LEVEL 4 BOSS: Orc Lord (Geld)
 * Towering (~4.9m) multi-part armored Orc warlord with muscular dark-olive skin,
 * sculpted head, prominent ivory tusks, glowing crimson-amber eyes, heavy dark iron
 * battle armor, ragged fur shoulder mantle, spiked war belt, and massive forged Battle Axe.
 * Implements BossEntity with 4 telegraphed attacks, smooth procedural animations,
 * Phase 2 escalation, Poison DoT, and Web Shooter slow support.
 */
export class OrcLordBoss implements BossEntity {
  public readonly name = 'Orc Lord (Geld)';
  public readonly level = 4;
  public readonly health: EnemyHealth;
  public readonly root = new THREE.Group();
  public readonly radius = 2.1;
  public readonly hitRadius = 2.65;
  public aiState: EnemyAIState = 'IDLE';

  private readonly scene: THREE.Scene;
  private readonly attacks: OrcAttacks;
  private readonly bodyGroup = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly leftShoulderPivot = new THREE.Group();
  private readonly rightShoulderPivot = new THREE.Group();
  private readonly leftForearmPivot = new THREE.Group();
  private readonly rightForearmPivot = new THREE.Group();
  private readonly axeGroup = new THREE.Group();
  private readonly leftLegPivot = new THREE.Group();
  private readonly rightLegPivot = new THREE.Group();

  private readonly skinMat: THREE.MeshStandardMaterial;
  private readonly armorMat: THREE.MeshStandardMaterial;
  private readonly furMat: THREE.MeshStandardMaterial;
  private readonly eyeMat: THREE.MeshBasicMaterial;
  private readonly axeRuneMat: THREE.MeshBasicMaterial;
  private readonly bossAuraLight: THREE.PointLight;
  private readonly contactShadow: THREE.Mesh;

  private readonly disposables: Array<
    THREE.BufferGeometry | THREE.Material | THREE.Texture
  > = [];

  private facingYaw = 0;
  private animTime = 0;
  private phase = 1;
  private phase2Announced = false;
  private detectedPlayer = false;
  private footstepPhaseAccum = 0;

  private currentAttack: OrcAttackKind = 'NONE';
  private attackTimer = 0;
  private attackHitApplied = false;
  private attackCooldown = 1.1;
  private attackCycleIndex = 0;

  private chargeDir = new THREE.Vector3(0, 0, 1);
  private chargeDustTimer = 0;
  private slamTargetPos = new THREE.Vector3();

  private damageFlashTimer = 0;
  private deathTimer = 0;
  private deathCallbackFired = false;

  // Status effects from Rimuru's Poison Power (E) & Web Shooter (R)
  private poisonRemaining = 0;
  private poisonDps = 0;
  private poisonTickAccum = 0;
  private slowRemaining = 0;
  private slowFactor = 1.0;

  constructor(
    scene: THREE.Scene,
    textures: ProceduralTextureSet,
    maxHp = 2400,
  ) {
    this.scene = scene;
    this.health = new EnemyHealth(maxHp);
    this.attacks = new OrcAttacks(scene);

    const skinTex = this.createOrcSkinTexture();
    const armorTex = this.createDarkArmorTexture();
    this.disposables.push(skinTex, armorTex);

    this.skinMat = new THREE.MeshStandardMaterial({
      map: skinTex,
      bumpMap: textures.rockBump,
      bumpScale: 0.2,
      color: 0x657052,
      roughness: 0.9,
      metalness: 0.01,
    });
    this.armorMat = new THREE.MeshStandardMaterial({
      map: armorTex,
      bumpMap: textures.rockBump,
      bumpScale: 0.14,
      color: 0x37332d,
      roughness: 0.68,
      metalness: 0.58,
    });
    this.furMat = new THREE.MeshStandardMaterial({
      color: 0x35271c,
      roughness: 0.99,
      metalness: 0.04,
    });
    this.eyeMat = new THREE.MeshBasicMaterial({
      color: 0xff3b1f,
    });
    this.axeRuneMat = new THREE.MeshBasicMaterial({
      color: 0xff8c1a,
    });
    this.disposables.push(
      this.skinMat,
      this.armorMat,
      this.furMat,
      this.eyeMat,
      this.axeRuneMat,
    );

    this.buildOrcLordMesh();

    // Grounded contact shadow beneath the Orc Lord
    const shadowGeo = new THREE.PlaneGeometry(5.6, 5.6);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.disposables.push(shadowGeo, shadowMat);
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.position.y = 0.05;
    this.root.add(this.contactShadow);

    // Warm ominous warlord rim light
    this.bossAuraLight = new THREE.PointLight(0xff8a3d, 2.5, 7, 1.8);
    this.bossAuraLight.position.set(0, 3.2, 0.8);
    this.root.add(this.bossAuraLight);

    this.root.add(this.bodyGroup);
    this.scene.add(this.root);
  }

  private createOrcSkinTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#4c5c39';
    ctx.fillRect(0, 0, 512, 512);

    let seed = 4099;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Muscular mottled dark olive skin & battle scars
    for (let i = 0; i < 720; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const r = 3 + rand() * 18;
      const shade = Math.floor(60 + rand() * 35);
      ctx.fillStyle = `rgba(${shade}, ${shade + 18}, ${shade - 18}, 0.25)`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle battle scars
    ctx.strokeStyle = 'rgba(130, 96, 86, 0.45)';
    ctx.lineWidth = 3.5;
    for (let i = 0; i < 24; i++) {
      const x = rand() * 440 + 36;
      const y = rand() * 440 + 36;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rand() - 0.5) * 44, y + (rand() - 0.5) * 34);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  private createDarkArmorTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#252a34';
    ctx.fillRect(0, 0, 256, 256);

    let seed = 7331;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Hammered dark-iron plates and scratches
    for (let i = 0; i < 180; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const w = 10 + rand() * 28;
      const h = 8 + rand() * 20;
      const v = Math.floor(28 + rand() * 32);
      ctx.fillStyle = `rgba(${v}, ${v + 4}, ${v + 12}, 0.45)`;
      ctx.fillRect(x, y, w, h);
    }

    // Iron rivets & trim bands
    ctx.strokeStyle = '#6c5a3e';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 240, 240);
    ctx.fillStyle = '#8b7355';
    for (let x = 24; x <= 232; x += 32) {
      ctx.beginPath();
      ctx.arc(x, 22, 4, 0, Math.PI * 2);
      ctx.arc(x, 234, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  private buildOrcLordMesh(): void {
    const bronzeTrimMat = new THREE.MeshStandardMaterial({
      color: 0x8b6a3e,
      roughness: 0.38,
      metalness: 0.78,
    });
    const crimsonClothMat = new THREE.MeshStandardMaterial({
      color: 0x6b1118,
      roughness: 0.85,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });
    const ivoryMat = new THREE.MeshStandardMaterial({
      color: 0xf4ecd8,
      roughness: 0.32,
      metalness: 0.06,
    });
    const woodHaftMat = new THREE.MeshStandardMaterial({
      color: 0x3b2618,
      roughness: 0.88,
      metalness: 0.08,
    });
    const bladeSteelMat = new THREE.MeshStandardMaterial({
      color: 0x9aa4b4,
      roughness: 0.24,
      metalness: 0.9,
    });
    this.disposables.push(
      bronzeTrimMat,
      crimsonClothMat,
      ivoryMat,
      woodHaftMat,
      bladeSteelMat,
    );

    // 1. Articulated Muscular Armored Legs (hip pivot at y = 1.65)
    const thighGeo = new THREE.CapsuleGeometry(0.43, 0.5, 4, 10);
    const kneeGeo = new THREE.SphereGeometry(0.38, 12, 10);
    const greaveGeo = new THREE.CapsuleGeometry(0.38, 0.52, 4, 10);
    const bootGeo = new THREE.SphereGeometry(0.55, 12, 10);
    bootGeo.scale(0.83, 0.54, 1.2);
    this.disposables.push(thighGeo, kneeGeo, greaveGeo, bootGeo);

    const buildLeg = (pivot: THREE.Group, xOffset: number) => {
      pivot.position.set(xOffset, 1.65, 0);
      const thigh = new THREE.Mesh(thighGeo, this.skinMat);
      thigh.position.y = -0.45;
      thigh.castShadow = true;

      const knee = new THREE.Mesh(kneeGeo, this.armorMat);
      knee.position.set(0, -0.92, 0.22);
      knee.scale.set(1.0, 1.15, 0.85);

      const greave = new THREE.Mesh(greaveGeo, this.armorMat);
      greave.position.y = -1.2;
      greave.castShadow = true;

      const boot = new THREE.Mesh(bootGeo, this.armorMat);
      boot.position.set(0, -1.48, 0.3);
      boot.castShadow = true;

      pivot.add(thigh, knee, greave, boot);
      this.bodyGroup.add(pivot);
    };
    buildLeg(this.leftLegPivot, -0.64);
    buildLeg(this.rightLegPivot, 0.64);

    // 2. Massive Broad Torso & Heavy Iron Battle Armor (starts at waist y = 1.65)
    this.torsoGroup.position.set(0, 1.65, 0);
    this.bodyGroup.add(this.torsoGroup);

    // Pelvis, heavy spiked war belt, iron buckle & crimson battle loincloth/tassets
    const waistGeo = new THREE.CylinderGeometry(1.05, 0.98, 0.72, 12);
    const beltGeo = new THREE.CylinderGeometry(1.16, 1.16, 0.42, 12);
    const buckleGeo = new THREE.BoxGeometry(0.68, 0.56, 0.34);
    const loinclothGeo = new THREE.BoxGeometry(0.88, 1.25, 0.16);
    const tassetGeo = new THREE.BoxGeometry(0.66, 0.88, 0.56);
    this.disposables.push(waistGeo, beltGeo, buckleGeo, loinclothGeo, tassetGeo);

    const waist = new THREE.Mesh(waistGeo, this.skinMat);
    waist.position.y = 0.28;
    const belt = new THREE.Mesh(beltGeo, bronzeTrimMat);
    belt.position.y = 0.36;
    const buckle = new THREE.Mesh(buckleGeo, this.armorMat);
    buckle.position.set(0, 0.36, 1.06);

    const frontCloth = new THREE.Mesh(loinclothGeo, crimsonClothMat);
    frontCloth.position.set(0, -0.35, 0.95);
    frontCloth.rotation.x = -0.1;
    const backCloth = new THREE.Mesh(loinclothGeo, crimsonClothMat);
    backCloth.position.set(0, -0.35, -0.95);
    backCloth.rotation.x = 0.1;

    this.torsoGroup.add(waist, belt, buckle, frontCloth, backCloth);

    for (const side of [-1, 1]) {
      const tasset = new THREE.Mesh(tassetGeo, this.armorMat);
      tasset.position.set(side * 1.08, -0.15, 0.12);
      tasset.rotation.z = side * 0.18;
      this.torsoGroup.add(tasset);
    }

    // Broad upper chest + forged breastplate + muscular back hump
    const chestGeo = new THREE.SphereGeometry(1, 24, 18);
    chestGeo.scale(1.72, 1.22, 1.04);
    const breastplateGeo = new THREE.SphereGeometry(1, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.72);
    breastplateGeo.scale(1.66, 0.98, 1.12);
    const backHumpGeo = new THREE.SphereGeometry(1, 16, 12);
    backHumpGeo.scale(1.75, 1.1, 1.12);
    const pecGeo = new THREE.SphereGeometry(0.72, 16, 12);
    pecGeo.scale(1.18, 0.66, 0.43);
    this.disposables.push(chestGeo, breastplateGeo, backHumpGeo, pecGeo);

    const chest = new THREE.Mesh(chestGeo, this.skinMat);
    chest.position.y = 1.42;
    chest.castShadow = true;

    const plate = new THREE.Mesh(breastplateGeo, this.armorMat);
    plate.position.set(0, 1.48, 0.08);
    plate.castShadow = true;

    // Crossed bronze chest harness straps
    const strapGeo = new THREE.BoxGeometry(2.6, 0.24, 0.16);
    this.disposables.push(strapGeo);
    const strapA = new THREE.Mesh(strapGeo, bronzeTrimMat);
    strapA.position.set(0, 1.5, 1.22);
    strapA.rotation.z = 0.48;
    const strapB = new THREE.Mesh(strapGeo, bronzeTrimMat);
    strapB.position.set(0, 1.5, 1.22);
    strapB.rotation.z = -0.48;

    const backHump = new THREE.Mesh(backHumpGeo, this.skinMat);
    backHump.position.set(0, 2.05, -0.45);
    for (const side of [-1, 1]) {
      const pec = new THREE.Mesh(pecGeo, this.skinMat);
      pec.position.set(side * 0.74, 1.38, 0.78);
      pec.scale.x = 0.88;
      pec.castShadow = true;
      this.torsoGroup.add(pec);
    }
    this.torsoGroup.add(chest, plate, strapA, strapB, backHump);

    // 3. Layered Ragged Fur Shoulder Mantle draped over upper chest & shoulders
    const furTuftGeo = new THREE.DodecahedronGeometry(0.68, 1);
    this.disposables.push(furTuftGeo);
    const furOffsets: Array<[number, number, number, number, number, number]> = [
      [-1.35, 2.28, -0.1, 1.25, 0.72, 1.25],
      [1.35, 2.28, -0.1, 1.25, 0.72, 1.25],
      [-0.75, 2.38, -0.35, 1.15, 0.65, 1.15],
      [0.75, 2.38, -0.35, 1.15, 0.65, 1.15],
      [0, 2.42, -0.58, 1.45, 0.72, 1.15],
      [-1.0, 2.15, 0.42, 0.9, 0.55, 0.85],
      [1.0, 2.15, 0.42, 0.9, 0.55, 0.85],
    ];
    for (const [fx, fy, fz, sx, sy, sz] of furOffsets) {
      const tuft = new THREE.Mesh(furTuftGeo, this.furMat);
      tuft.position.set(fx, fy, fz);
      tuft.scale.set(sx, sy, sz);
      tuft.castShadow = true;
      this.torsoGroup.add(tuft);
    }

    // 4. Sculpted Orc Lord Head (jaw, brow ridge, ivory tusks, glowing red eyes, horned helm)
    this.headGroup.position.set(0, 2.52, 0.42);
    this.torsoGroup.add(this.headGroup);

    const neckGeo = new THREE.CapsuleGeometry(0.58, 0.5, 4, 12);
    const craniumGeo = new THREE.SphereGeometry(0.76, 20, 16);
    craniumGeo.scale(1.12, 1.08, 0.98);
    const jawGeo = new THREE.SphereGeometry(0.55, 16, 12);
    jawGeo.scale(0.98, 0.62, 0.78);
    const browGeo = new THREE.SphereGeometry(0.55, 16, 10);
    browGeo.scale(1.12, 0.35, 0.66);
    const snoutGeo = new THREE.SphereGeometry(0.34, 14, 10);
    snoutGeo.scale(1.16, 0.76, 0.96);
    const mouthGeo = new THREE.SphereGeometry(0.36, 14, 10);
    mouthGeo.scale(0.92, 0.35, 0.2);
    const nostrilGeo = new THREE.SphereGeometry(0.055, 8, 6);
    const tuskGeo = new THREE.ConeGeometry(0.11, 0.56, 8);
    const eyeGeo = new THREE.SphereGeometry(0.095, 10, 8);
    const earGeo = new THREE.ConeGeometry(0.14, 0.42, 6);
    const helmBandGeo = new THREE.TorusGeometry(0.62, 0.1, 8, 18);
    helmBandGeo.rotateX(Math.PI / 2);
    const hornGeo = new THREE.ConeGeometry(0.14, 0.75, 8);
    this.disposables.push(
      neckGeo,
      craniumGeo,
      jawGeo,
      browGeo,
      snoutGeo,
      mouthGeo,
      nostrilGeo,
      tuskGeo,
      eyeGeo,
      earGeo,
      helmBandGeo,
      hornGeo,
    );

    const neck = new THREE.Mesh(neckGeo, this.skinMat);
    neck.position.set(0, -0.12, -0.15);
    const cranium = new THREE.Mesh(craniumGeo, this.skinMat);
    cranium.position.set(0, 0.36, 0);
    cranium.castShadow = true;

    const jaw = new THREE.Mesh(jawGeo, this.skinMat);
    jaw.position.set(0, -0.02, 0.27);

    const brow = new THREE.Mesh(browGeo, this.skinMat);
    brow.position.set(0, 0.5, 0.57);
    brow.rotation.x = 0.16;

    const snout = new THREE.Mesh(snoutGeo, this.skinMat);
    snout.position.set(0, 0.22, 0.68);
    const mouth = new THREE.Mesh(mouthGeo, this.armorMat);
    mouth.position.set(0, 0.035, 0.77);
    const nostrils: THREE.Mesh[] = [];
    for (const side of [-1, 1]) {
      const nostril = new THREE.Mesh(nostrilGeo, this.armorMat);
      nostril.position.set(side * 0.15, 0.25, 0.96);
      nostrils.push(nostril);
    }

    // Prominent curved upward tusks from lower jaw
    for (const side of [-1, 1]) {
      const tusk = new THREE.Mesh(tuskGeo, ivoryMat);
      tusk.position.set(side * 0.34, 0.15, 0.76);
      tusk.rotation.set(0.34, 0, -side * 0.24);
      this.headGroup.add(tusk);

      // Glowing crimson-amber eyes deep under brow ridge
      const eye = new THREE.Mesh(eyeGeo, this.eyeMat);
      eye.position.set(side * 0.27, 0.38, 0.69);
      eye.scale.set(1.25, 0.72, 0.8);
      this.headGroup.add(eye);

      // Pointed orc ears
      const ear = new THREE.Mesh(earGeo, this.skinMat);
      ear.position.set(side * 0.78, 0.34, -0.02);
      ear.rotation.z = -side * 1.15;
      this.headGroup.add(ear);

      // Warlord iron helm horns
      const horn = new THREE.Mesh(hornGeo, ivoryMat);
      horn.position.set(side * 0.62, 0.86, 0.08);
      horn.rotation.set(0.28, 0, -side * 0.62);
      this.headGroup.add(horn);
    }

    const helmBand = new THREE.Mesh(helmBandGeo, this.armorMat);
    helmBand.position.set(0, 0.64, 0.02);

    this.headGroup.add(neck, cranium, jaw, brow, snout, mouth, ...nostrils, helmBand);

    // 5. Thick Articulated Muscular Arms + Spiked Pauldrons + Massive Battle Axe
    const pauldronGeo = new THREE.SphereGeometry(0.76, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const spikeGeo = new THREE.ConeGeometry(0.12, 0.56, 6);
    const upperArmGeo = new THREE.CapsuleGeometry(0.43, 0.62, 4, 10);
    const forearmGeo = new THREE.CapsuleGeometry(0.39, 0.5, 4, 10);
    const fistGeo = new THREE.SphereGeometry(0.42, 12, 10);
    fistGeo.scale(0.95, 0.82, 1.06);
    this.disposables.push(pauldronGeo, spikeGeo, upperArmGeo, forearmGeo, fistGeo);

    const buildArm = (
      shoulderPivot: THREE.Group,
      forearmPivot: THREE.Group,
      side: number,
    ) => {
      shoulderPivot.position.set(side * 1.72, 2.08, 0.04);
      this.torsoGroup.add(shoulderPivot);

      const pauldron = new THREE.Mesh(pauldronGeo, this.armorMat);
      pauldron.position.set(side * 0.08, 0.14, 0);
      pauldron.rotation.z = -side * 0.36;
      pauldron.castShadow = true;

      const sp1 = new THREE.Mesh(spikeGeo, bronzeTrimMat);
      sp1.position.set(side * 0.45, 0.52, 0);
      sp1.rotation.z = -side * 0.62;
      const sp2 = new THREE.Mesh(spikeGeo, bronzeTrimMat);
      sp2.position.set(side * 0.22, 0.62, 0.25);
      sp2.rotation.set(0.35, 0, -side * 0.32);

      const upperArm = new THREE.Mesh(upperArmGeo, this.skinMat);
      upperArm.position.set(side * 0.14, -0.58, 0);
      upperArm.castShadow = true;

      forearmPivot.position.set(side * 0.16, -1.16, 0.06);
      const gauntlet = new THREE.Mesh(forearmGeo, this.armorMat);
      gauntlet.position.set(0, -0.46, 0.18);
      gauntlet.rotation.x = -0.35;
      gauntlet.castShadow = true;

      const fist = new THREE.Mesh(fistGeo, this.skinMat);
      fist.position.set(0, -0.96, 0.38);

      forearmPivot.add(gauntlet, fist);
      shoulderPivot.add(pauldron, sp1, sp2, upperArm, forearmPivot);
    };

    buildArm(this.leftShoulderPivot, this.leftForearmPivot, -1);
    buildArm(this.rightShoulderPivot, this.rightForearmPivot, 1);

    // 6. Massive Forged Two-Handed Orc Battle Axe held in Right Gauntlet
    this.axeGroup.position.set(0, -0.98, 0.46);
    this.axeGroup.rotation.set(Math.PI * 0.46, 0, 0);
    this.rightForearmPivot.add(this.axeGroup);

    const haftGeo = new THREE.CylinderGeometry(0.11, 0.13, 4.6, 10);
    const collarGeo = new THREE.CylinderGeometry(0.24, 0.22, 0.68, 8);
    const pommelGeo = new THREE.ConeGeometry(0.18, 0.52, 6);
    const bladeMainGeo = new THREE.BoxGeometry(0.14, 1.72, 1.15);
    const bladeEdgeGeo = new THREE.BoxGeometry(0.06, 1.82, 0.26);
    const runeCoreGeo = new THREE.OctahedronGeometry(0.22, 0);
    this.disposables.push(
      haftGeo,
      collarGeo,
      pommelGeo,
      bladeMainGeo,
      bladeEdgeGeo,
      runeCoreGeo,
    );

    const haft = new THREE.Mesh(haftGeo, woodHaftMat);
    haft.position.y = 0.85;
    haft.castShadow = true;

    const pommel = new THREE.Mesh(pommelGeo, this.armorMat);
    pommel.rotation.x = Math.PI;
    pommel.position.y = -1.65;

    const headCollar = new THREE.Mesh(collarGeo, bronzeTrimMat);
    headCollar.position.y = 2.62;

    const topSpike = new THREE.Mesh(pommelGeo, bladeSteelMat);
    topSpike.position.y = 3.38;

    // Double-bearded massive forged steel axe blades + glowing molten rune edge
    for (const bSide of [-1, 1]) {
      const blade = new THREE.Mesh(bladeMainGeo, this.armorMat);
      blade.position.set(0, 2.62, bSide * 0.66);
      blade.scale.set(1, bSide === 1 ? 1.08 : 0.86, 1);
      blade.castShadow = true;

      const edge = new THREE.Mesh(bladeEdgeGeo, bladeSteelMat);
      edge.position.set(0, 2.62, bSide * 1.24);
      edge.scale.set(1, bSide === 1 ? 1.14 : 0.9, 1);

      const runeStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.95, 0.12),
        this.axeRuneMat,
      );
      this.disposables.push(runeStrip.geometry);
      runeStrip.position.set(0, 2.62, bSide * 0.92);

      this.axeGroup.add(blade, edge, runeStrip);
    }

    const runeCore = new THREE.Mesh(runeCoreGeo, this.axeRuneMat);
    runeCore.position.set(0, 2.62, 0);

    this.axeGroup.add(haft, pommel, headCollar, topSpike, runeCore);
  }

  getPhase(): number {
    return this.phase;
  }

  isPoisoned(): boolean {
    return this.poisonRemaining > 0 && !this.health.isDead();
  }

  isSlowed(): boolean {
    return this.slowRemaining > 0 && !this.health.isDead();
  }

  isHealthBarVisible(): boolean {
    return !this.health.isDead();
  }

  spawnAt(pos: THREE.Vector3): void {
    this.root.position.copy(pos);
    this.facingYaw = 0; // Face +Z toward Rimuru approaching from the fortress entrance
    this.bodyGroup.rotation.set(0, this.facingYaw, 0);
    this.bodyGroup.position.set(0, 0, 0);
    this.bodyGroup.scale.set(1, 1, 1);

    this.health.reset();
    this.aiState = 'IDLE';
    this.phase = 1;
    this.phase2Announced = false;
    this.detectedPlayer = false;
    this.currentAttack = 'NONE';
    this.attackTimer = 0;
    this.attackHitApplied = false;
    this.attackCooldown = 1.0;
    this.attackCycleIndex = 0;
    this.damageFlashTimer = 0;
    this.deathTimer = 0;
    this.deathCallbackFired = false;
    this.poisonRemaining = 0;
    this.poisonDps = 0;
    this.poisonTickAccum = 0;
    this.slowRemaining = 0;
    this.slowFactor = 1.0;
    this.eyeMat.color.setHex(0xff3b1f);
    this.axeRuneMat.color.setHex(0xff8c1a);
    this.bossAuraLight.color.setHex(0xff6b2b);
    this.bossAuraLight.intensity = 2.5;
    this.attacks.clearAll();
  }

  stopCombat(): void {
    if (!this.health.isDead()) {
      this.aiState = 'IDLE';
    }
    this.currentAttack = 'NONE';
    this.attackTimer = 0;
    this.attacks.clearAll();
  }

  getHitCenter(out = _hitCenter): THREE.Vector3 {
    return out.set(
      this.root.position.x,
      this.root.position.y + 2.5,
      this.root.position.z,
    );
  }

  getHealthBarWorldPos(out: THREE.Vector3): THREE.Vector3 {
    return out.set(
      this.root.position.x,
      this.root.position.y + 5.6,
      this.root.position.z,
    );
  }

  receiveDamage(
    amount: number,
    _attackerPos: THREE.Vector3,
    audio: AudioManager,
  ): number {
    if (this.health.isDead()) return 0;
    const dealt = this.health.takeDamage(amount);
    if (dealt <= 0) return 0;

    this.detectedPlayer = true;
    this.damageFlashTimer = 0.2;
    audio.playEnemyDamage();

    if (this.health.isDead()) {
      this.aiState = 'DEATH';
      this.currentAttack = 'NONE';
      this.attackTimer = 0;
      this.poisonRemaining = 0;
      this.slowRemaining = 0;
      this.deathTimer = 0;
      this.deathCallbackFired = false;
      this.attacks.clearAll();
      audio.playOrcRoar();
    } else if (this.currentAttack === 'NONE') {
      this.aiState = 'DAMAGE';
    }

    return dealt;
  }

  applyPoison(dps: number, duration: number): void {
    if (this.health.isDead()) return;
    this.poisonDps = Math.max(this.poisonDps, dps);
    this.poisonRemaining = Math.max(this.poisonRemaining, duration);
  }

  applySlow(duration: number, speedFactor = 0.48): void {
    if (this.health.isDead()) return;
    this.slowRemaining = Math.max(this.slowRemaining, duration);
    this.slowFactor = Math.min(this.slowFactor, Math.max(0.4, speedFactor));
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
    this.attacks.update(delta);

    const speedMod = this.slowRemaining > 0 ? this.slowFactor : 1.0;
    this.animTime += delta * speedMod;

    if (this.damageFlashTimer > 0) {
      this.damageFlashTimer = Math.max(0, this.damageFlashTimer - delta);
    }
    if (this.slowRemaining > 0) {
      this.slowRemaining = Math.max(0, this.slowRemaining - delta);
      if (this.slowRemaining <= 0) {
        this.slowFactor = 1.0;
      }
    }

    // Death animation & guaranteed single completion trigger
    if (this.health.isDead()) {
      this.aiState = 'DEATH';
      this.deathTimer += delta;
      this.updateDeathAnimation();
      if (this.deathTimer >= 2.05 && !this.deathCallbackFired) {
        this.deathCallbackFired = true;
        callbacks.onDeathCompleted();
      }
      return;
    }

    // Poison Damage-over-Time ticks from Rimuru's Poison Power (E)
    if (this.poisonRemaining > 0) {
      this.poisonRemaining = Math.max(0, this.poisonRemaining - delta);
      this.poisonTickAccum += delta;
      if (this.poisonTickAccum >= 0.75) {
        this.poisonTickAccum = 0;
        const tickDmg = Math.max(1, Math.round(this.poisonDps * 0.75));
        const dealt = this.health.takeDamage(tickDmg);
        if (dealt > 0) {
          audio.playPoisonTick();
          callbacks.onPoisonTickDealt(dealt, this.getHitCenter(_hitCenter));
          if (this.health.isDead()) {
            this.aiState = 'DEATH';
            this.currentAttack = 'NONE';
            this.poisonRemaining = 0;
            this.attacks.clearAll();
            audio.playOrcRoar();
            return;
          }
        }
      }
    }

    // Phase 2 warlord rage transition at <= 45% HP
    if (!this.phase2Announced && this.health.hp / this.health.maxHp <= 0.45) {
      this.phase = 2;
      this.phase2Announced = true;
      this.bossAuraLight.color.setHex(0xef4444);
      this.bossAuraLight.intensity = 4.5;
      this.axeRuneMat.color.setHex(0xff3b1f);
      audio.playOrcRoar();
      callbacks.onPhaseChange?.(2);
      callbacks.onCameraShake?.(0.32);
    }

    this.updateEmissiveTint();

    if (!aiActive || playerDead) {
      this.currentAttack = 'NONE';
      this.attacks.hideTelegraphRing();
      this.attacks.hideChargeLane();
      this.aiState = 'IDLE';
      this.applyIdlePose();
      return;
    }

    _toPlayer.subVectors(playerPos, this.root.position);
    const horizontalDist = Math.hypot(_toPlayer.x, _toPlayer.z);

    // Detect Rimuru once crossing onto the fortress bridge / arena approach
    if (!this.detectedPlayer && horizontalDist < 34.0) {
      this.detectedPlayer = true;
      audio.playOrcRoar();
    }

    if (!this.detectedPlayer) {
      this.aiState = 'IDLE';
      this.applyIdlePose();
      return;
    }

    if (this.attackCooldown > 0) {
      this.attackCooldown = Math.max(0, this.attackCooldown - delta);
    }

    // Execute active telegraphed attack state
    if (this.currentAttack !== 'NONE') {
      this.aiState = 'ATTACK';
      this.updateActiveAttack(delta, playerPos, level, audio, callbacks, speedMod);
      return;
    }

    // Rotate smoothly toward Rimuru
    const desiredYaw = Math.atan2(_toPlayer.x, _toPlayer.z);
    this.rotateToward(desiredYaw, delta * 5.2 * speedMod);

    // Choose and trigger one of the 4 telegraphed attacks when cooldown is ready
    if (this.attackCooldown <= 0 && horizontalDist <= 18.5) {
      const nextAtk = this.selectNextAttack(horizontalDist);
      if (nextAtk !== 'NONE') {
        this.startAttack(nextAtk, playerPos, audio);
        return;
      }
    }

    // Otherwise march/chase Rimuru with heavy stomping steps
    const desiredRange = 4.6;
    if (horizontalDist > desiredRange) {
      this.aiState = 'CHASE';
      const moveSpeed = (this.phase === 2 ? 6.4 : 5.2) * speedMod;
      const nx = _toPlayer.x / (horizontalDist || 1);
      const nz = _toPlayer.z / (horizontalDist || 1);
      this.root.position.x += nx * moveSpeed * delta;
      this.root.position.z += nz * moveSpeed * delta;
      level.resolveActorCollision(this.root.position, this.radius);
      this.root.position.y = level.getGroundHeight(
        this.root.position.x,
        this.root.position.z,
      );
      this.applyWalkPose(delta * speedMod, audio);
    } else {
      this.aiState = this.damageFlashTimer > 0 ? 'DAMAGE' : 'IDLE';
      this.applyIdlePose();
    }
  }

  private selectNextAttack(dist: number): OrcAttackKind {
    // Cycle cleanly through all 4 signature attacks respecting range & readability
    if (dist > 8.2 && dist <= 18.0) {
      return 'CHARGING_ATTACK';
    }
    const closePattern: OrcAttackKind[] = [
      'HEAVY_MELEE_STRIKE',
      'GROUND_SLAM',
      'HEAVY_AXE_ATTACK',
      'CHARGING_ATTACK',
    ];
    const picked = closePattern[this.attackCycleIndex % closePattern.length];
    this.attackCycleIndex++;
    if (picked === 'CHARGING_ATTACK' && dist < 5.0) {
      return 'GROUND_SLAM';
    }
    return picked;
  }

  private startAttack(
    kind: OrcAttackKind,
    playerPos: THREE.Vector3,
    audio: AudioManager,
  ): void {
    this.currentAttack = kind;
    this.attackTimer = 0;
    this.attackHitApplied = false;
    this.aiState = 'ATTACK';

    const aimYaw = Math.atan2(
      playerPos.x - this.root.position.x,
      playerPos.z - this.root.position.z,
    );
    this.facingYaw = aimYaw;
    this.bodyGroup.rotation.y = this.facingYaw;

    if (kind === 'CHARGING_ATTACK') {
      this.chargeDir
        .set(Math.sin(aimYaw), 0, Math.cos(aimYaw))
        .normalize();
      this.chargeDustTimer = 0;
      audio.playOrcCharge();
    } else if (kind === 'GROUND_SLAM') {
      this.slamTargetPos.copy(this.root.position);
      audio.playOrcRoar();
    } else if (kind === 'HEAVY_AXE_ATTACK') {
      this.slamTargetPos
        .copy(this.root.position)
        .add(new THREE.Vector3(Math.sin(aimYaw) * 3.1, 0, Math.cos(aimYaw) * 3.1));
      audio.playOrcRoar();
    }
  }

  private updateActiveAttack(
    delta: number,
    playerPos: THREE.Vector3,
    level: LevelBase,
    audio: AudioManager,
    callbacks: BossUpdateCallbacks,
    speedMod: number,
  ): void {
    const p2Mult = this.phase === 2 ? 1.16 : 1.0;
    this.attackTimer += delta * (this.phase === 2 ? 1.12 : 1.0) * speedMod;
    const t = this.attackTimer;

    switch (this.currentAttack) {
      case 'HEAVY_MELEE_STRIKE': {
        // 0..0.48s windup -> 0.48..0.68s horizontal axe cleave -> 0.68..1.05s recovery
        if (t < 0.48) {
          const w = t / 0.48;
          this.torsoGroup.rotation.y = -w * 0.72;
          this.torsoGroup.rotation.x = -w * 0.12;
          this.rightShoulderPivot.rotation.set(-0.95 * w, 0, -0.75 * w);
          this.rightForearmPivot.rotation.set(-0.35 * w, 0, 0);
          this.leftShoulderPivot.rotation.set(-0.3 * w, 0, 0.35 * w);
        } else if (t < 0.68) {
          const s = (t - 0.48) / 0.2;
          this.torsoGroup.rotation.y = THREE.MathUtils.lerp(-0.72, 0.86, s);
          this.torsoGroup.rotation.x = THREE.MathUtils.lerp(-0.12, 0.22, s);
          this.rightShoulderPivot.rotation.set(
            THREE.MathUtils.lerp(-0.95, -1.35, s),
            THREE.MathUtils.lerp(0, 1.15, s),
            THREE.MathUtils.lerp(-0.75, 0.45, s),
          );
          if (!this.attackHitApplied && s >= 0.32) {
            this.attackHitApplied = true;
            audio.playOrcAxeSwing();
            this.attacks.spawnAxeCleaveArc(
              this.root.position,
              this.facingYaw,
              1.3,
              false,
            );
            this.checkFrontArcHit(
              playerPos,
              6.5,
              -0.15,
              Math.round(34 * p2Mult),
              callbacks,
            );
          }
        } else if (t < 1.05) {
          const r = (t - 0.68) / 0.37;
          this.torsoGroup.rotation.y = THREE.MathUtils.lerp(0.86, 0, r);
          this.torsoGroup.rotation.x = THREE.MathUtils.lerp(0.22, 0, r);
          this.rightShoulderPivot.rotation.set(
            THREE.MathUtils.lerp(-1.35, -0.2, r),
            THREE.MathUtils.lerp(1.15, 0, r),
            THREE.MathUtils.lerp(0.45, 0, r),
          );
        } else {
          this.finishAttack(this.phase === 2 ? 1.2 : 1.6);
        }
        break;
      }

      case 'GROUND_SLAM': {
        // 0..0.72s raise axe high + floor telegraph -> 0.72..0.92s slam + shockwave -> 0.92..1.4s recovery
        const slamRadius = 6.8;
        if (t < 0.72) {
          const w = t / 0.72;
          this.attacks.showTelegraphRing(
            this.root.position,
            slamRadius,
            w,
            this.phase === 2 ? 0xef4444 : 0xff7a1a,
          );
          this.torsoGroup.rotation.x = -w * 0.38;
          this.torsoGroup.rotation.y = 0;
          this.rightShoulderPivot.rotation.set(-w * 2.55, 0, -0.15 * w);
          this.leftShoulderPivot.rotation.set(-w * 2.15, 0, 0.25 * w);
          this.bodyGroup.position.y = Math.sin(w * Math.PI * 0.5) * 0.45;
        } else if (t < 0.94) {
          const s = (t - 0.72) / 0.22;
          this.attacks.hideTelegraphRing();
          this.torsoGroup.rotation.x = THREE.MathUtils.lerp(-0.38, 0.55, s);
          this.rightShoulderPivot.rotation.set(
            THREE.MathUtils.lerp(-2.55, -0.42, s),
            0,
            0,
          );
          this.leftShoulderPivot.rotation.set(
            THREE.MathUtils.lerp(-2.15, -0.35, s),
            0,
            0.2,
          );
          this.bodyGroup.position.y = THREE.MathUtils.lerp(0.45, 0, s);

          if (!this.attackHitApplied && s >= 0.45) {
            this.attackHitApplied = true;
            audio.playOrcGroundSlam();
            callbacks.onCameraShake?.(0.38);
            this.attacks.spawnGroundSlamShockwave(
              this.root.position,
              slamRadius,
              this.phase === 2,
            );
            const dist = Math.hypot(
              playerPos.x - this.root.position.x,
              playerPos.z - this.root.position.z,
            );
            const groundY = level.getGroundHeight(playerPos.x, playerPos.z);
            const playerJumpHeight = playerPos.y - groundY;
            // Dodgeable by moving outside shockwave ring OR jumping high over the wave
            if (dist <= slamRadius && playerJumpHeight < 1.35) {
              _knockDir
                .subVectors(playerPos, this.root.position)
                .setY(0)
                .normalize();
              if (_knockDir.lengthSq() < 0.01) _knockDir.set(0, 0, 1);
              callbacks.onPlayerDamaged(Math.round(42 * p2Mult), _knockDir);
            }
          }
        } else if (t < 1.42) {
          const r = (t - 0.94) / 0.48;
          this.torsoGroup.rotation.x = THREE.MathUtils.lerp(0.55, 0, r);
          this.rightShoulderPivot.rotation.x = THREE.MathUtils.lerp(-0.42, -0.2, r);
          this.leftShoulderPivot.rotation.x = THREE.MathUtils.lerp(-0.35, -0.1, r);
          this.bodyGroup.position.y = 0;
        } else {
          this.finishAttack(this.phase === 2 ? 1.6 : 2.15);
        }
        break;
      }

      case 'CHARGING_ATTACK': {
        // 0..0.62s crouched roar + directional charge lane telegraph -> 0.62..1.24s bull-rush -> 1.24..1.65s brake
        if (t < 0.62) {
          const w = t / 0.62;
          // Track player slightly during early prep, lock aim in final 0.2s so player can sidestep
          if (w < 0.68) {
            const aimYaw = Math.atan2(
              playerPos.x - this.root.position.x,
              playerPos.z - this.root.position.z,
            );
            this.rotateToward(aimYaw, delta * 6.0);
            this.chargeDir
              .set(Math.sin(this.facingYaw), 0, Math.cos(this.facingYaw))
              .normalize();
          }
          this.attacks.showChargeLane(this.root.position, this.facingYaw, w);
          this.torsoGroup.rotation.x = w * 0.42;
          this.bodyGroup.position.y = -w * 0.24;
          this.rightShoulderPivot.rotation.set(-0.5 * w, 0, -0.55 * w);
          this.leftShoulderPivot.rotation.set(-0.8 * w, 0, 0.35 * w);
        } else if (t < 1.24) {
          this.attacks.hideChargeLane();
          const rushSpeed = (this.phase === 2 ? 19.2 : 16.8) * speedMod;
          this.root.position.x += this.chargeDir.x * rushSpeed * delta;
          this.root.position.z += this.chargeDir.z * rushSpeed * delta;
          level.resolveActorCollision(this.root.position, this.radius);
          this.root.position.y = level.getGroundHeight(
            this.root.position.x,
            this.root.position.z,
          );

          this.torsoGroup.rotation.x = 0.46;
          this.bodyGroup.position.y = Math.abs(Math.sin(t * 20)) * 0.2;
          this.leftLegPivot.rotation.x = Math.sin(t * 20) * 0.85;
          this.rightLegPivot.rotation.x = -Math.sin(t * 20) * 0.85;

          this.chargeDustTimer -= delta;
          if (this.chargeDustTimer <= 0) {
            this.chargeDustTimer = 0.085;
            this.attacks.spawnChargeDust(this.root.position);
            audio.playOrcFootstep();
          }

          if (!this.attackHitApplied) {
            const dist = Math.hypot(
              playerPos.x - this.root.position.x,
              playerPos.z - this.root.position.z,
            );
            if (dist <= this.radius + 1.55) {
              this.attackHitApplied = true;
              audio.playOrcAxeSwing();
              callbacks.onCameraShake?.(0.32);
              _knockDir.copy(this.chargeDir).multiplyScalar(1.35);
              callbacks.onPlayerDamaged(Math.round(38 * p2Mult), _knockDir);
            }
          }
        } else if (t < 1.65) {
          const r = (t - 1.24) / 0.41;
          this.torsoGroup.rotation.x = THREE.MathUtils.lerp(0.46, 0, r);
          this.bodyGroup.position.y = 0;
          this.leftLegPivot.rotation.x = THREE.MathUtils.lerp(
            this.leftLegPivot.rotation.x,
            0,
            r,
          );
          this.rightLegPivot.rotation.x = THREE.MathUtils.lerp(
            this.rightLegPivot.rotation.x,
            0,
            r,
          );
        } else {
          this.finishAttack(this.phase === 2 ? 1.7 : 2.2);
        }
        break;
      }

      case 'HEAVY_AXE_ATTACK': {
        // Slower, high-damage execution overhead chop with clear crimson telegraph circle ahead
        const chopRadius = 4.9;
        if (t < 0.78) {
          const w = t / 0.78;
          if (w < 0.55) {
            const aimYaw = Math.atan2(
              playerPos.x - this.root.position.x,
              playerPos.z - this.root.position.z,
            );
            this.rotateToward(aimYaw, delta * 4.2);
          }
          _impactPos
            .copy(this.root.position)
            .add(
              new THREE.Vector3(
                Math.sin(this.facingYaw) * 3.1,
                0,
                Math.cos(this.facingYaw) * 3.1,
              ),
            );
          this.slamTargetPos.copy(_impactPos);
          this.attacks.showTelegraphRing(_impactPos, chopRadius, w, 0xef4444);

          this.torsoGroup.rotation.x = -w * 0.42;
          this.torsoGroup.rotation.y = -w * 0.32;
          this.rightShoulderPivot.rotation.set(-w * 2.7, 0, -0.3 * w);
          this.leftShoulderPivot.rotation.set(-w * 1.4, 0, 0.3 * w);
        } else if (t < 1.0) {
          const s = (t - 0.78) / 0.22;
          this.attacks.hideTelegraphRing();
          this.torsoGroup.rotation.x = THREE.MathUtils.lerp(-0.42, 0.58, s);
          this.torsoGroup.rotation.y = THREE.MathUtils.lerp(-0.32, 0.28, s);
          this.rightShoulderPivot.rotation.set(
            THREE.MathUtils.lerp(-2.7, -0.25, s),
            0,
            0,
          );

          if (!this.attackHitApplied && s >= 0.42) {
            this.attackHitApplied = true;
            audio.playOrcAxeSwing();
            audio.playOrcGroundSlam();
            callbacks.onCameraShake?.(0.3);
            this.attacks.spawnAxeCleaveArc(
              this.root.position,
              this.facingYaw,
              1.65,
              true,
            );
            this.attacks.spawnGroundSlamShockwave(
              this.slamTargetPos,
              chopRadius * 0.88,
              true,
            );

            const distToChop = Math.hypot(
              playerPos.x - this.slamTargetPos.x,
              playerPos.z - this.slamTargetPos.z,
            );
            if (distToChop <= chopRadius) {
              _knockDir
                .subVectors(playerPos, this.root.position)
                .setY(0)
                .normalize();
              if (_knockDir.lengthSq() < 0.01) _knockDir.set(0, 0, 1);
              callbacks.onPlayerDamaged(Math.round(48 * p2Mult), _knockDir);
            }
          }
        } else if (t < 1.52) {
          const r = (t - 1.0) / 0.52;
          this.torsoGroup.rotation.x = THREE.MathUtils.lerp(0.58, 0, r);
          this.torsoGroup.rotation.y = THREE.MathUtils.lerp(0.28, 0, r);
          this.rightShoulderPivot.rotation.x = THREE.MathUtils.lerp(-0.25, -0.2, r);
        } else {
          this.finishAttack(this.phase === 2 ? 1.5 : 2.0);
        }
        break;
      }

      default:
        this.finishAttack(1.2);
    }
  }

  private checkFrontArcHit(
    playerPos: THREE.Vector3,
    range: number,
    minDot: number,
    damage: number,
    callbacks: BossUpdateCallbacks,
  ): void {
    const dx = playerPos.x - this.root.position.x;
    const dz = playerPos.z - this.root.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > range) return;

    const fx = Math.sin(this.facingYaw);
    const fz = Math.cos(this.facingYaw);
    const dot = dist > 0.01 ? (dx * fx + dz * fz) / dist : 1;
    if (dot >= minDot || dist < 3.0) {
      _knockDir.set(dx, 0, dz).normalize();
      if (_knockDir.lengthSq() < 0.01) _knockDir.set(fx, 0, fz);
      callbacks.onPlayerDamaged(damage, _knockDir);
    }
  }

  private finishAttack(cooldownSec: number): void {
    this.currentAttack = 'NONE';
    this.attackTimer = 0;
    this.attackHitApplied = false;
    this.attackCooldown = cooldownSec;
    this.attacks.hideTelegraphRing();
    this.attacks.hideChargeLane();
    this.torsoGroup.rotation.set(0, 0, 0);
    this.bodyGroup.position.y = 0;
    this.aiState = 'IDLE';
  }

  private rotateToward(targetYaw: number, step: number): void {
    let diff = targetYaw - this.facingYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.facingYaw += diff * Math.min(1, step);
    this.bodyGroup.rotation.y = this.facingYaw;
  }

  private applyIdlePose(): void {
    const t = this.animTime;
    const breath = Math.sin(t * 2.2);
    this.torsoGroup.position.y = 1.65 + breath * 0.06;
    this.torsoGroup.rotation.set(breath * 0.03, Math.sin(t * 0.9) * 0.05, 0);
    this.headGroup.rotation.set(Math.sin(t * 1.4) * 0.05, Math.sin(t * 0.8) * 0.08, 0);
    this.leftLegPivot.rotation.x = 0;
    this.rightLegPivot.rotation.x = 0;
    this.leftShoulderPivot.rotation.set(-0.12 + breath * 0.04, 0, 0.14);
    this.rightShoulderPivot.rotation.set(-0.24 - breath * 0.05, 0, -0.14);
    this.leftForearmPivot.rotation.set(-0.25, 0, 0);
    this.rightForearmPivot.rotation.set(-0.32, 0, 0);
    this.bodyGroup.position.y = 0;
  }

  private applyWalkPose(scaledDelta: number, audio: AudioManager): void {
    const strideFreq = this.phase === 2 ? 5.6 : 4.6;
    this.footstepPhaseAccum += scaledDelta * strideFreq;
    if (this.footstepPhaseAccum >= Math.PI) {
      this.footstepPhaseAccum -= Math.PI;
      audio.playOrcFootstep();
    }

    const s = Math.sin(this.animTime * strideFreq);
    const c = Math.cos(this.animTime * strideFreq);
    this.leftLegPivot.rotation.x = s * 0.56;
    this.rightLegPivot.rotation.x = -s * 0.56;
    this.bodyGroup.position.y = Math.abs(c) * 0.18;
    this.torsoGroup.rotation.set(0.14, -s * 0.12, c * 0.05);
    this.headGroup.rotation.set(-0.08, s * 0.08, 0);
    this.leftShoulderPivot.rotation.set(-s * 0.48 - 0.15, 0, 0.18);
    this.rightShoulderPivot.rotation.set(s * 0.35 - 0.38, 0, -0.16);
    this.rightForearmPivot.rotation.set(-0.36, 0, 0);
  }

  private updateEmissiveTint(): void {
    if (this.damageFlashTimer > 0) {
      this.skinMat.emissive.setHex(0xef4444);
      this.skinMat.emissiveIntensity = 0.22;
      this.armorMat.emissive.setHex(0xf97316);
      this.armorMat.emissiveIntensity = 0.16;
      return;
    }
    if (this.poisonRemaining > 0) {
      const pulse = 0.32 + Math.sin(this.animTime * 7) * 0.12;
      this.skinMat.emissive.setHex(0x22c55e);
      this.skinMat.emissiveIntensity = pulse * 0.24;
      this.armorMat.emissive.setHex(0x16a34a);
      this.armorMat.emissiveIntensity = pulse * 0.16;
      return;
    }
    if (this.slowRemaining > 0) {
      this.skinMat.emissive.setHex(0xa855f7);
      this.skinMat.emissiveIntensity = 0.12;
      this.armorMat.emissive.setHex(0xc084fc);
      this.armorMat.emissiveIntensity = 0.1;
      return;
    }
    if (this.phase === 2) {
      this.skinMat.emissive.setHex(0x7f1d1d);
      this.skinMat.emissiveIntensity = 0.08 + Math.sin(this.animTime * 6) * 0.025;
      this.armorMat.emissive.setHex(0x9a3412);
      this.armorMat.emissiveIntensity = 0.07;
    } else {
      this.skinMat.emissive.setHex(0x000000);
      this.skinMat.emissiveIntensity = 0;
      this.armorMat.emissive.setHex(0x000000);
      this.armorMat.emissiveIntensity = 0;
    }
  }

  private updateDeathAnimation(): void {
    // Stage 1 (0..0.7s): Drop heavy to knees; Stage 2 (0.7..1.8s): Topple forward onto arena stone
    const p1 = THREE.MathUtils.clamp(this.deathTimer / 0.7, 0, 1);
    const p2 = THREE.MathUtils.clamp((this.deathTimer - 0.7) / 1.15, 0, 1);

    this.bodyGroup.position.y = -p1 * 0.72 - p2 * 0.25;
    this.bodyGroup.rotation.x = p2 * (Math.PI * 0.44);
    this.torsoGroup.rotation.set(p1 * 0.3, 0, p2 * 0.18);
    this.leftShoulderPivot.rotation.set(-0.2 + p2 * 0.85, 0, 0.45 * p2);
    this.rightShoulderPivot.rotation.set(-0.25 + p2 * 0.95, 0, -0.55 * p2);
    this.headGroup.rotation.x = p1 * 0.42;

    const fade = Math.max(0, 1 - this.deathTimer / 1.6);
    this.bossAuraLight.intensity = 2.5 * fade;
    this.skinMat.emissive.setHex(0x38bdf8);
    this.skinMat.emissiveIntensity = Math.sin(p2 * Math.PI) * 0.12;
    if (fade < 0.25) {
      this.eyeMat.color.setHex(0x334155);
    }
  }

  dispose(): void {
    this.attacks.dispose(this.scene);
    this.scene.remove(this.root);
    this.disposables.forEach((d) => d.dispose());
    this.disposables.length = 0;
  }
}
