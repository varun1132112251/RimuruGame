import * as THREE from 'three';
import type { ProceduralTextureSet } from './AssetLoader';
import type { AudioManager } from './AudioManager';
import type { BossEntity, BossUpdateCallbacks } from './BossBase';
import { DragonAttacks } from './DragonAttacks';
import { EnemyHealth } from './EnemyHealth';
import type { LevelBase } from './levels/LevelBase';
import type { EnemyAIState } from './types';

type DragonAttackKind =
  | 'NONE'
  | 'LIGHTNING_BREATH'
  | 'THUNDER_STRIKE'
  | 'LIGHTNING_PROJECTILES'
  | 'WING_SLAM'
  | 'STORM_APOCALYPSE';

const _toPlayer = new THREE.Vector3();
const _mouthWorld = new THREE.Vector3();
const _knockDir = new THREE.Vector3();
const _hitCenter = new THREE.Vector3();
const _strikePos = new THREE.Vector3();

/**
 * LEVEL 5 FINAL BOSS: Veldora (Thunder Dragon)
 * Colossal dark-blue & deep-purple procedural 3D Dragon (~15m wingspan, 3600 HP)
 * with metallic scales, glowing cyan lightning markings, glowing crimson eyes,
 * curved horns, articulated 4 legs, enormous jointed wings, serpentine neck & jaw,
 * 5-segment sweeping tail, orbiting lightning particles, 3 distinct boss phases,
 * and 5 telegraphed lightning/storm attacks.
 */
export class ThunderDragonBoss implements BossEntity {
  public readonly name = 'Veldora (Thunder Dragon)';
  public readonly level = 5;
  public readonly health: EnemyHealth;
  public readonly root = new THREE.Group();
  public readonly radius = 3.2;
  public readonly hitRadius = 3.95;
  public aiState: EnemyAIState = 'IDLE';

  private readonly scene: THREE.Scene;
  private readonly attacks: DragonAttacks;

  // Articulated procedural dragon skeleton
  private readonly bodyGroup = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly neckBase = new THREE.Group();
  private readonly neckMid = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly jawPivot = new THREE.Group();
  private readonly leftWingPivot = new THREE.Group();
  private readonly rightWingPivot = new THREE.Group();
  private readonly leftWingOuter = new THREE.Group();
  private readonly rightWingOuter = new THREE.Group();
  private readonly legPivots: THREE.Group[] = [];
  private readonly tailSegments: THREE.Group[] = [];

  private readonly mouthChargeOrb: THREE.Mesh;
  private readonly mouthChargeMat: THREE.MeshBasicMaterial;
  private readonly auraPoints: THREE.Points;
  private readonly auraPointsMat: THREE.PointsMaterial;
  private readonly bossAuraLight: THREE.PointLight;
  private readonly contactShadow: THREE.Mesh;

  // Key shared materials for dynamic emissive, phase, and hit-flash feedback
  private readonly scaleMat: THREE.MeshStandardMaterial;
  private readonly bellyMat: THREE.MeshStandardMaterial;
  private readonly wingMembraneMat: THREE.MeshStandardMaterial;
  private readonly lightningMarkMat: THREE.MeshBasicMaterial;
  private readonly eyeMat: THREE.MeshBasicMaterial;

  private readonly disposables: Array<
    THREE.BufferGeometry | THREE.Material | THREE.Texture
  > = [];

  // Runtime state
  private facingYaw = 0;
  private animTime = 0;
  private phase = 1;
  private phase2Triggered = false;
  private phase3Triggered = false;
  private phaseTransitionTimer = 0;
  private detectedPlayer = false;
  private detectionTimer = 0;

  private currentAttack: DragonAttackKind = 'NONE';
  private attackTimer = 0;
  private attackStepCount = 0;
  private attackCooldown = 1.35;
  private attackCycleIndex = 0;
  private breathYaw = 0;
  private breathHitTimer = 0;
  private ultimateCooldown = 0;
  private stormDarknessActive = false;

  private damageFlashTimer = 0;
  private staggerRecoil = 0;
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
    maxHp = 3600,
  ) {
    this.scene = scene;
    this.health = new EnemyHealth(maxHp);
    this.attacks = new DragonAttacks(scene);

    const scaleTex = this.createDragonScaleTexture();
    const wingTex = this.createDragonWingTexture();
    this.disposables.push(scaleTex, wingTex);

    this.scaleMat = new THREE.MeshStandardMaterial({
      map: scaleTex,
      bumpMap: textures.rockBump,
      bumpScale: 0.24,
      color: 0x252b3b,
      roughness: 0.62,
      metalness: 0.28,
    });
    this.bellyMat = new THREE.MeshStandardMaterial({
      color: 0x403844,
      roughness: 0.84,
      metalness: 0.12,
    });
    this.wingMembraneMat = new THREE.MeshStandardMaterial({
      map: wingTex,
      color: 0x27232e,
      emissive: 0x080d18,
      emissiveIntensity: 0.08,
      roughness: 0.82,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
    this.lightningMarkMat = new THREE.MeshBasicMaterial({
      color: 0x526b88,
    });
    this.eyeMat = new THREE.MeshBasicMaterial({
      color: 0xc33b39,
    });
    this.disposables.push(
      this.scaleMat,
      this.bellyMat,
      this.wingMembraneMat,
      this.lightningMarkMat,
      this.eyeMat,
    );

    // Mouth charge orb (scales up brightly during Lightning Breath / Projectiles)
    const chargeGeo = new THREE.SphereGeometry(0.55, 14, 12);
    this.mouthChargeMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(chargeGeo, this.mouthChargeMat);
    this.mouthChargeOrb = new THREE.Mesh(chargeGeo, this.mouthChargeMat);
    this.mouthChargeOrb.visible = false;

    this.buildDragonGeometry();

    // Grounded contact shadow beneath the colossal dragon
    const shadowGeo = new THREE.PlaneGeometry(11.5, 12.5);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.disposables.push(shadowGeo, shadowMat);
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.position.y = 0.05;
    this.root.add(this.contactShadow);

    // Orbiting cyan-violet lightning aura motes surrounding Veldora
    const auraCount = 96;
    const auraPos = new Float32Array(auraCount * 3);
    for (let i = 0; i < auraCount; i++) {
      const a = (i / auraCount) * Math.PI * 2;
      const r = 2.6 + (i % 7) * 0.55;
      auraPos[i * 3] = Math.cos(a) * r;
      auraPos[i * 3 + 1] = 1.2 + (i % 9) * 0.65;
      auraPos[i * 3 + 2] = Math.sin(a) * r;
    }
    const auraGeo = new THREE.BufferGeometry();
    auraGeo.setAttribute('position', new THREE.BufferAttribute(auraPos, 3));
    this.auraPointsMat = new THREE.PointsMaterial({
      map: textures.particleGlow,
      color: 0x647a98,
      size: 0.3,
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(auraGeo, this.auraPointsMat);
    this.auraPoints = new THREE.Points(auraGeo, this.auraPointsMat);
    this.root.add(this.auraPoints);

    // Dynamic electric dragon aura light
    this.bossAuraLight = new THREE.PointLight(0x536f9a, 3.8, 11, 1.8);
    this.bossAuraLight.position.set(0, 4.6, 1.2);
    this.root.add(this.bossAuraLight);

    this.root.add(this.bodyGroup);
    this.scene.add(this.root);
  }

  private createDragonScaleTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    // Deep metallic indigo-purple base
    const grad = ctx.createLinearGradient(0, 0, 512, 512);
    grad.addColorStop(0, '#171b25');
    grad.addColorStop(0.5, '#25212c');
    grad.addColorStop(1, '#11151d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Overlapping metallic dragon scale pattern
    for (let row = 0; row < 28; row++) {
      const y = row * 19;
      const offsetX = row % 2 === 0 ? 0 : 13;
      for (let col = -1; col < 22; col++) {
        const x = col * 24 + offsetX;
        ctx.fillStyle = (row + col) % 3 === 0 ? '#302c39' : '#1c2733';
        ctx.beginPath();
        ctx.arc(x, y, 13, 0, Math.PI, false);
        ctx.fill();
        ctx.strokeStyle = '#556478';
        ctx.globalAlpha = 0.32;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    // Crackling glowing cyan lightning veins etched across the dragon's hide
    ctx.strokeStyle = '#536c85';
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.3;
    for (let v = 0; v < 5; v++) {
      let lx = 24 + v * 96;
      let ly = 0;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      for (let step = 0; step < 8; step++) {
        lx += (step % 2 === 0 ? 1 : -1) * 14;
        ly += 34;
        ctx.lineTo(lx, ly);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  private createDragonWingTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createLinearGradient(0, 0, 256, 256);
    grad.addColorStop(0, '#171820');
    grad.addColorStop(0.55, '#29252c');
    grad.addColorStop(1, '#151a20');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // Subtle storm-blue veins follow the membrane between its structural ribs.
    ctx.strokeStyle = '#536b82';
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.42;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(12, 20 + i * 38);
      ctx.quadraticCurveTo(128, 12 + i * 44, 246, 36 + i * 34);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildDragonGeometry(): void {
    const hornMat = new THREE.MeshStandardMaterial({
      color: 0x706859,
      roughness: 0.7,
      metalness: 0.18,
    });
    const clawMat = new THREE.MeshStandardMaterial({
      color: 0x887c66,
      roughness: 0.62,
      metalness: 0.16,
    });
    const darkArmorMat = new THREE.MeshStandardMaterial({
      color: 0x1d2027,
      roughness: 0.58,
      metalness: 0.34,
    });
    this.disposables.push(hornMat, clawMat, darkArmorMat);

    // 1. Massive Muscular Dragon Torso (centered at y = 2.95)
    this.torsoGroup.position.set(0, 2.95, 0);
    this.bodyGroup.add(this.torsoGroup);

    const bodyProfile = [
      new THREE.Vector2(0.35, -3.7), new THREE.Vector2(0.95, -3.35),
      new THREE.Vector2(1.35, -2.55), new THREE.Vector2(1.55, -1.55),
      new THREE.Vector2(1.8, -0.55), new THREE.Vector2(2.05, 0.45),
      new THREE.Vector2(2.2, 1.3), new THREE.Vector2(1.95, 2.05),
      new THREE.Vector2(1.3, 2.62), new THREE.Vector2(0.35, 2.85),
    ];
    const bodyCoreGeo = new THREE.LatheGeometry(bodyProfile, 20);
    bodyCoreGeo.rotateX(Math.PI / 2);
    const bodyCore = new THREE.Mesh(bodyCoreGeo, this.scaleMat);
    bodyCore.position.set(0, 0.05, 0);
    bodyCore.castShadow = true;
    bodyCore.receiveShadow = true;

    // Armored ribbed underbelly plates + glowing cyan core rune lines
    const bellyPlateGeo = new THREE.SphereGeometry(1, 14, 10);
    bellyPlateGeo.scale(1, 0.16, 0.43);
    const chestRuneGeo = new THREE.BoxGeometry(0.18, 0.24, 1.9);
    const spineFinGeo = new THREE.ConeGeometry(0.28, 1.18, 5);
    this.disposables.push(
      bodyCoreGeo,
      bellyPlateGeo,
      chestRuneGeo,
      spineFinGeo,
    );

    for (let i = 0; i < 6; i++) {
      const bp = new THREE.Mesh(bellyPlateGeo, this.bellyMat);
      bp.position.set(0, -1.3 + i * 0.1, 1.85 - i * 0.78);
      bp.scale.set(1.02 - i * 0.075, 1, 1.05);
      bp.castShadow = true;
      this.torsoGroup.add(bp);
    }

    // Glowing cyan lightning markings along flanks & chest
    for (const side of [-1, 1]) {
      const flankMark = new THREE.Mesh(chestRuneGeo, this.lightningMarkMat);
      flankMark.position.set(side * 2.15, 0.35, 0.75);
      flankMark.rotation.z = side * 0.32;
      flankMark.scale.set(1, 1, 1.6);
      this.torsoGroup.add(flankMark);

      const hipMark = new THREE.Mesh(chestRuneGeo, this.lightningMarkMat);
      hipMark.position.set(side * 1.68, 0.15, -2.0);
      hipMark.rotation.z = side * 0.25;
      this.torsoGroup.add(hipMark);
    }

    // Glowing cyan & obsidian dorsal spine ridge running down the back
    for (let i = 0; i < 7; i++) {
      const fin = new THREE.Mesh(
        spineFinGeo,
        i % 2 === 0 ? this.lightningMarkMat : darkArmorMat,
      );
      fin.position.set(0, 1.85 - i * 0.12, 1.7 - i * 0.78);
      fin.rotation.x = -0.38;
      fin.scale.set(1, 0.9 + (i === 1 || i === 2 ? 0.35 : 0), 1.35);
      this.torsoGroup.add(fin);
    }

    this.torsoGroup.add(bodyCore);

    // 2. Four Powerful Muscular Dragon Legs with Curved Claws
    const upperLegGeo = new THREE.CapsuleGeometry(0.62, 0.72, 4, 10);
    const lowerLegGeo = new THREE.CapsuleGeometry(0.44, 0.72, 4, 10);
    const pawGeo = new THREE.SphereGeometry(0.68, 12, 10);
    pawGeo.scale(0.92, 0.42, 1.12);
    const clawGeo = new THREE.ConeGeometry(0.14, 0.72, 6);
    this.disposables.push(upperLegGeo, lowerLegGeo, pawGeo, clawGeo);

    const legConfigs: Array<{ x: number; y: number; z: number; isFront: boolean }> = [
      { x: -2.05, y: 2.55, z: 1.55, isFront: true },
      { x: 2.05, y: 2.55, z: 1.55, isFront: true },
      { x: -1.95, y: 2.45, z: -2.45, isFront: false },
      { x: 1.95, y: 2.45, z: -2.45, isFront: false },
    ];

    for (const cfg of legConfigs) {
      const pivot = new THREE.Group();
      pivot.position.set(cfg.x, cfg.y, cfg.z);

      const thigh = new THREE.Mesh(upperLegGeo, this.scaleMat);
      thigh.position.set(0, -0.78, cfg.isFront ? 0.18 : -0.18);
      thigh.rotation.x = cfg.isFront ? 0.24 : -0.32;
      thigh.castShadow = true;

      const shin = new THREE.Mesh(lowerLegGeo, this.scaleMat);
      shin.position.set(0, -1.78, cfg.isFront ? 0.12 : -0.08);
      shin.rotation.x = cfg.isFront ? -0.16 : 0.22;
      shin.castShadow = true;

      const legRune = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 1.2, 0.14),
        this.lightningMarkMat,
      );
      this.disposables.push(legRune.geometry);
      legRune.position.set(Math.sign(cfg.x) * 0.48, -1.0, 0.22);

      const paw = new THREE.Mesh(pawGeo, darkArmorMat);
      paw.position.set(0, -2.35, 0.32);
      paw.castShadow = true;

      // 3 sharp dragon claws per foot
      for (const cx of [-0.36, 0, 0.36]) {
        const claw = new THREE.Mesh(clawGeo, clawMat);
        claw.position.set(cx, -2.4, 1.15);
        claw.rotation.x = Math.PI * 0.42;
        pivot.add(claw);
      }

      pivot.add(thigh, shin, legRune, paw);
      this.bodyGroup.add(pivot);
      this.legPivots.push(pivot);
    }

    // 3. Two Enormous Multi-Jointed Dragon Wings (~15.4m total wingspan!)
    const armBoneGeo = new THREE.CylinderGeometry(0.24, 0.32, 3.8, 8);
    armBoneGeo.rotateZ(Math.PI / 2);
    const outerBoneGeo = new THREE.CylinderGeometry(0.15, 0.24, 4.6, 8);
    outerBoneGeo.rotateZ(Math.PI / 2);
    const fingerBoneGeo = new THREE.CylinderGeometry(0.08, 0.13, 4.4, 6);
    const wingClawGeo = new THREE.ConeGeometry(0.16, 0.78, 6);

    // Sculpted scalloped inner & outer wing membrane shapes via ShapeGeometry
    const innerShape = new THREE.Shape();
    innerShape.moveTo(0, 0);
    innerShape.lineTo(3.8, 0.65);
    innerShape.lineTo(3.4, -2.8);
    innerShape.quadraticCurveTo(2.0, -2.1, 0.4, -3.1);
    innerShape.closePath();
    const innerMemGeo = new THREE.ShapeGeometry(innerShape);

    const outerShape = new THREE.Shape();
    outerShape.moveTo(0, 0.55);
    outerShape.lineTo(4.6, 1.45);
    outerShape.lineTo(5.1, -1.8);
    outerShape.quadraticCurveTo(3.5, -1.4, 2.5, -3.4);
    outerShape.quadraticCurveTo(1.2, -2.3, 0, -2.9);
    outerShape.closePath();
    const outerMemGeo = new THREE.ShapeGeometry(outerShape);

    this.disposables.push(
      armBoneGeo,
      outerBoneGeo,
      fingerBoneGeo,
      wingClawGeo,
      innerMemGeo,
      outerMemGeo,
    );

    const buildWing = (
      pivot: THREE.Group,
      outerPivot: THREE.Group,
      side: -1 | 1,
    ) => {
      pivot.position.set(side * 1.75, 1.42, 0.95);
      this.torsoGroup.add(pivot);

      const mirror = new THREE.Group();
      mirror.scale.x = side;
      pivot.add(mirror);

      const armBone = new THREE.Mesh(armBoneGeo, darkArmorMat);
      armBone.position.set(1.9, 0.32, 0);
      armBone.rotation.z = 0.18;
      armBone.castShadow = true;

      const innerMem = new THREE.Mesh(innerMemGeo, this.wingMembraneMat);
      innerMem.position.set(0, 0, -0.05);

      const wingSpur = new THREE.Mesh(wingClawGeo, hornMat);
      wingSpur.position.set(3.8, 0.85, 0.25);
      wingSpur.rotation.set(0.3, 0, -0.4);

      const innerLightRib = new THREE.Mesh(
        new THREE.BoxGeometry(3.6, 0.11, 0.14),
        this.lightningMarkMat,
      );
      this.disposables.push(innerLightRib.geometry);
      innerLightRib.position.set(1.9, 0.15, 0.1);
      innerLightRib.rotation.z = 0.16;

      outerPivot.position.set(3.75, 0.58, 0);
      const outerBone = new THREE.Mesh(outerBoneGeo, darkArmorMat);
      outerBone.position.set(2.3, 0.45, 0);
      outerBone.rotation.z = 0.2;
      outerBone.castShadow = true;

      const outerMem = new THREE.Mesh(outerMemGeo, this.wingMembraneMat);
      outerMem.position.set(0, -0.55, -0.05);

      // Wing finger ribs fanning through the outer membrane
      const fingerAngles = [-0.62, -0.98, -1.36];
      for (const fa of fingerAngles) {
        const rib = new THREE.Mesh(fingerBoneGeo, darkArmorMat);
        rib.position.set(2.2, -0.8, 0.04);
        rib.rotation.z = fa;
        outerPivot.add(rib);
      }

      const outerLightRib = new THREE.Mesh(
        new THREE.BoxGeometry(4.4, 0.1, 0.12),
        this.lightningMarkMat,
      );
      this.disposables.push(outerLightRib.geometry);
      outerLightRib.position.set(2.2, 0.35, 0.1);
      outerLightRib.rotation.z = 0.18;

      outerPivot.add(outerBone, outerMem, outerLightRib);
      mirror.add(armBone, innerMem, wingSpur, innerLightRib, outerPivot);
    };

    buildWing(this.leftWingPivot, this.leftWingOuter, -1);
    buildWing(this.rightWingPivot, this.rightWingOuter, 1);

    // 4. Long Articulated Serpentine Neck + Fierce Horned Dragon Head & Jaw
    this.neckBase.position.set(0, 1.05, 2.55);
    this.torsoGroup.add(this.neckBase);

    const neckSegGeo = new THREE.CapsuleGeometry(0.92, 1.2, 4, 12);
    const neckUpperGeo = new THREE.CapsuleGeometry(0.72, 1.2, 4, 12);
    const neckRuneGeo = new THREE.BoxGeometry(0.15, 1.7, 0.15);
    this.disposables.push(neckSegGeo, neckUpperGeo, neckRuneGeo);

    const lowerNeck = new THREE.Mesh(neckSegGeo, this.scaleMat);
    lowerNeck.position.set(0, 0.92, 0.55);
    lowerNeck.rotation.x = 0.48;
    lowerNeck.castShadow = true;

    const lowerNeckSpine = new THREE.Mesh(spineFinGeo, this.lightningMarkMat);
    lowerNeckSpine.position.set(0, 1.25, -0.25);
    lowerNeckSpine.rotation.x = -0.6;
    this.neckBase.add(lowerNeck, lowerNeckSpine);

    this.neckMid.position.set(0, 1.82, 1.08);
    this.neckBase.add(this.neckMid);

    const upperNeck = new THREE.Mesh(neckUpperGeo, this.scaleMat);
    upperNeck.position.set(0, 0.85, 0.38);
    upperNeck.rotation.x = 0.32;
    upperNeck.castShadow = true;

    for (const side of [-1, 1]) {
      const nRune = new THREE.Mesh(neckRuneGeo, this.lightningMarkMat);
      nRune.position.set(side * 0.76, 0.85, 0.42);
      nRune.rotation.x = 0.32;
      this.neckMid.add(nRune);
    }
    this.neckMid.add(upperNeck);

    // Sculpted Dragon Head
    this.headGroup.position.set(0, 1.85, 0.72);
    this.neckMid.add(this.headGroup);

    const craniumGeo = new THREE.SphereGeometry(0.88, 18, 14);
    craniumGeo.scale(1.02, 0.82, 1.18);
    const snoutGeo = new THREE.SphereGeometry(0.72, 16, 12);
    snoutGeo.scale(0.88, 0.58, 1.42);
    const jawGeo = new THREE.SphereGeometry(0.64, 16, 12);
    jawGeo.scale(0.92, 0.38, 1.36);
    const mainHornGeo = new THREE.ConeGeometry(0.24, 2.35, 8);
    const sideHornGeo = new THREE.ConeGeometry(0.15, 1.25, 7);
    const fangGeo = new THREE.ConeGeometry(0.08, 0.38, 6);
    const eyeGeo = new THREE.SphereGeometry(0.15, 10, 8);
    const nostrilGeo = new THREE.SphereGeometry(0.09, 8, 6);
    this.disposables.push(
      craniumGeo,
      snoutGeo,
      jawGeo,
      mainHornGeo,
      sideHornGeo,
      fangGeo,
      eyeGeo,
      nostrilGeo,
    );

    const cranium = new THREE.Mesh(craniumGeo, this.scaleMat);
    cranium.position.set(0, 0.18, 0.15);
    cranium.castShadow = true;

    const snout = new THREE.Mesh(snoutGeo, this.scaleMat);
    snout.position.set(0, 0.0, 1.58);
    snout.castShadow = true;

    // Swept metallic dragon horns, glowing red eyes & lightning brow crests
    for (const side of [-1, 1]) {
      const mainHorn = new THREE.Mesh(mainHornGeo, hornMat);
      mainHorn.position.set(side * 0.68, 1.05, -0.78);
      mainHorn.rotation.set(-0.98, 0, -side * 0.28);
      mainHorn.castShadow = true;

      const sideHorn = new THREE.Mesh(sideHornGeo, darkArmorMat);
      sideHorn.position.set(side * 0.85, 0.35, -0.45);
      sideHorn.rotation.set(-0.75, 0, -side * 0.72);

      const eye = new THREE.Mesh(eyeGeo, this.eyeMat);
      eye.position.set(side * 0.66, 0.35, 0.78);
      eye.scale.set(0.9, 0.75, 1.25);

      const nostril = new THREE.Mesh(nostrilGeo, darkArmorMat);
      nostril.position.set(side * 0.3, 0.18, 2.53);

      const browCrest = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.16, 0.46, 3, 8),
        this.lightningMarkMat,
      );
      this.disposables.push(browCrest.geometry);
      browCrest.position.set(side * 0.57, 0.53, 0.82);

      // Upper sharp fangs
      const fangA = new THREE.Mesh(fangGeo, clawMat);
      fangA.rotation.x = Math.PI;
      fangA.position.set(side * 0.38, -0.35, 2.25);
      const fangB = new THREE.Mesh(fangGeo, clawMat);
      fangB.rotation.x = Math.PI;
      fangB.position.set(side * 0.42, -0.32, 1.65);

      this.headGroup.add(mainHorn, sideHorn, eye, nostril, browCrest, fangA, fangB);
    }

    // Articulated Hinged Lower Jaw with teeth
    this.jawPivot.position.set(0, -0.22, 0.65);
    const lowerJaw = new THREE.Mesh(jawGeo, this.bellyMat);
    lowerJaw.position.set(0, -0.18, 0.85);
    for (const side of [-1, 1]) {
      const lowFang = new THREE.Mesh(fangGeo, clawMat);
      lowFang.position.set(side * 0.32, 0.14, 1.45);
      this.jawPivot.add(lowFang);
    }
    this.jawPivot.add(lowerJaw);

    // Electric charge core nestled inside Veldora's jaws
    this.mouthChargeOrb.position.set(0, -0.1, 2.32);
    this.headGroup.add(cranium, snout, this.jawPivot, this.mouthChargeOrb);

    // 5. Long Articulated 5-Segment Sweeping Tail with Lightning Blade Tip
    let parentTail: THREE.Object3D = this.torsoGroup;
    const segLengths = [1.8, 1.75, 1.65, 1.5, 1.4];
    const segRadii = [1.05, 0.84, 0.64, 0.46, 0.3];

    for (let i = 0; i < segLengths.length; i++) {
      const segPivot = new THREE.Group();
      if (i === 0) {
        segPivot.position.set(0, -0.15, -3.5);
      } else {
        segPivot.position.set(0, 0, -segLengths[i - 1]);
      }

      const geo = new THREE.CylinderGeometry(
        segRadii[i],
        segRadii[i] * 0.76,
        segLengths[i] * 1.08,
        12,
      );
      geo.rotateX(Math.PI / 2);
      this.disposables.push(geo);

      const segMesh = new THREE.Mesh(geo, this.scaleMat);
      segMesh.position.z = -segLengths[i] * 0.5;
      segMesh.castShadow = true;
      segPivot.add(segMesh);

      const dorsalSpike = new THREE.Mesh(
        spineFinGeo,
        i % 2 === 0 ? this.lightningMarkMat : darkArmorMat,
      );
      dorsalSpike.position.set(0, segRadii[i] * 0.85, -segLengths[i] * 0.45);
      dorsalSpike.scale.setScalar(0.82 - i * 0.1);
      dorsalSpike.rotation.x = -0.5;
      segPivot.add(dorsalSpike);

      if (i === segLengths.length - 1) {
        // Glowing electric dragon tail-tip spear fin
        const tipGeo = new THREE.OctahedronGeometry(0.62, 0);
        tipGeo.scale(0.55, 0.25, 2.1);
        this.disposables.push(tipGeo);
        const tip = new THREE.Mesh(tipGeo, this.lightningMarkMat);
        tip.position.set(0, 0, -segLengths[i] - 0.55);
        segPivot.add(tip);
      }

      parentTail.add(segPivot);
      this.tailSegments.push(segPivot);
      parentTail = segPivot;
    }
  }

  getPhase(): number {
    return this.phase;
  }

  getPhaseLabel(): string {
    if (this.phase >= 3) return 'Phase 3 · Storm Apocalypse';
    if (this.phase === 2) return 'Phase 2 · Enraged Dragon';
    return 'Phase 1 · Awakened Dragon';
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
    this.facingYaw = 0; // Face +Z toward Rimuru entering the Dragon Sanctum
    this.bodyGroup.rotation.set(0, this.facingYaw, 0);
    this.bodyGroup.position.set(0, 0, 0);
    this.bodyGroup.scale.set(1, 1, 1);

    this.health.reset();
    this.aiState = 'IDLE';
    this.phase = 1;
    this.phase2Triggered = false;
    this.phase3Triggered = false;
    this.phaseTransitionTimer = 0;
    this.detectedPlayer = false;
    this.detectionTimer = 0;
    this.currentAttack = 'NONE';
    this.attackTimer = 0;
    this.attackStepCount = 0;
    this.attackCooldown = 1.3;
    this.attackCycleIndex = 0;
    this.ultimateCooldown = 0;
    this.stormDarknessActive = false;
    this.damageFlashTimer = 0;
    this.staggerRecoil = 0;
    this.deathTimer = 0;
    this.deathCallbackFired = false;
    this.poisonRemaining = 0;
    this.poisonDps = 0;
    this.poisonTickAccum = 0;
    this.slowRemaining = 0;
    this.slowFactor = 1.0;

    this.eyeMat.color.setHex(0xff1e27);
    this.lightningMarkMat.color.setHex(0x526b88);
    this.bossAuraLight.color.setHex(0x536f9a);
    this.bossAuraLight.intensity = 3.8;
    this.auraPoints.visible = true;
    this.auraPointsMat.opacity = 0.32;
    this.auraPointsMat.color.setHex(0x647a98);
    this.mouthChargeOrb.visible = false;
    this.attacks.clearAll();
  }

  stopCombat(): void {
    if (!this.health.isDead()) {
      this.aiState = 'IDLE';
    }
    this.currentAttack = 'NONE';
    this.attackTimer = 0;
    this.mouthChargeOrb.visible = false;
    this.attacks.clearAll();
  }

  getHitCenter(out = _hitCenter): THREE.Vector3 {
    return out.set(
      this.root.position.x,
      this.root.position.y + 3.4,
      this.root.position.z,
    );
  }

  getHealthBarWorldPos(out: THREE.Vector3): THREE.Vector3 {
    return out.set(
      this.root.position.x,
      this.root.position.y + 8.2,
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

    if (!this.detectedPlayer) {
      this.detectedPlayer = true;
      this.detectionTimer = 0;
    }
    this.damageFlashTimer = 0.18;
    this.staggerRecoil = 1.0;
    audio.playEnemyDamage();

    if (this.health.isDead()) {
      this.beginDeath(audio);
    } else if (this.currentAttack === 'NONE' && this.phaseTransitionTimer <= 0) {
      this.aiState = 'DAMAGE';
    }

    return dealt;
  }

  applyPoison(dps: number, duration: number): void {
    if (this.health.isDead()) return;
    this.poisonDps = Math.max(this.poisonDps, dps);
    this.poisonRemaining = Math.max(this.poisonRemaining, duration);
  }

  applySlow(duration: number, speedFactor = 0.5): void {
    if (this.health.isDead()) return;
    this.slowRemaining = Math.max(this.slowRemaining, duration);
    this.slowFactor = Math.min(this.slowFactor, Math.max(0.45, speedFactor));
  }

  private beginDeath(audio: AudioManager): void {
    this.aiState = 'DEATH';
    this.currentAttack = 'NONE';
    this.attackTimer = 0;
    this.phaseTransitionTimer = 0;
    this.poisonRemaining = 0;
    this.slowRemaining = 0;
    this.deathTimer = 0;
    this.deathCallbackFired = false;
    this.mouthChargeOrb.visible = false;
    this.attacks.clearAll();
    this.attacks.spawnElectricSparks(this.getHitCenter(), 28, 0x7dd3fc);
    audio.playDragonRoar();
    audio.playStormApocalypse();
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
    // Always tick active lightning VFX/projectiles (or clear if dead)
    this.attacks.update(
      delta,
      playerPos,
      playerDead || this.health.isDead(),
      level,
      audio,
      (dmg, knock) => callbacks.onPlayerDamaged(dmg, knock),
      callbacks.onCameraShake,
    );

    const speedMod = this.slowRemaining > 0 ? this.slowFactor : 1.0;
    this.animTime += delta * speedMod;

    if (this.damageFlashTimer > 0) {
      this.damageFlashTimer = Math.max(0, this.damageFlashTimer - delta);
    }
    if (this.staggerRecoil > 0) {
      this.staggerRecoil = Math.max(0, this.staggerRecoil - delta * 4.5);
    }
    if (this.slowRemaining > 0) {
      this.slowRemaining = Math.max(0, this.slowRemaining - delta);
      if (this.slowRemaining <= 0) this.slowFactor = 1.0;
    }
    if (this.ultimateCooldown > 0) {
      this.ultimateCooldown = Math.max(0, this.ultimateCooldown - delta);
    }

    // 1. Death animation & permanent inactivation
    if (this.health.isDead()) {
      if (this.stormDarknessActive) {
        this.stormDarknessActive = false;
        callbacks.onStormDarkening?.(0);
      }
      this.aiState = 'DEATH';
      this.deathTimer += delta;
      this.updateDeathAnimation();
      if (this.deathTimer >= 2.45 && !this.deathCallbackFired) {
        this.deathCallbackFired = true;
        callbacks.onDeathCompleted();
      }
      return;
    }

    // 2. Poison DoT ticks from Rimuru's Poison Power (E)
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
            this.beginDeath(audio);
            return;
          }
        }
      }
    }

    // 3. Boss Phase Transitions: Phase 2 (<= 65% HP) & Phase 3 (<= 30% HP)
    const hpRatio = this.health.hp / this.health.maxHp;
    if (!this.phase2Triggered && hpRatio <= 0.65) {
      this.phase = 2;
      this.phase2Triggered = true;
      this.startPhaseTransition(2, audio, callbacks);
    } else if (!this.phase3Triggered && hpRatio <= 0.3) {
      this.phase = 3;
      this.phase3Triggered = true;
      this.startPhaseTransition(3, audio, callbacks);
    }

    this.updateAuraParticles(delta);
    this.updateEmissiveTint();

    if (!aiActive || playerDead) {
      if (this.stormDarknessActive) {
        this.stormDarknessActive = false;
        callbacks.onStormDarkening?.(0);
      }
      this.currentAttack = 'NONE';
      this.mouthChargeOrb.visible = false;
      this.attacks.hideRadialTelegraph();
      this.attacks.hideBreathTelegraph();
      this.attacks.hideLightningBreathBeam();
      this.aiState = 'IDLE';
      this.applyIdlePose();
      return;
    }

    _toPlayer.subVectors(playerPos, this.root.position);
    const horizontalDist = Math.hypot(_toPlayer.x, _toPlayer.z);

    // 4. Detection animation (raises head, spreads wings, roars when Rimuru enters sanctum)
    if (!this.detectedPlayer && horizontalDist < 36.0) {
      this.detectedPlayer = true;
      this.detectionTimer = 1.45;
      this.aiState = 'DETECTION';
      audio.playDragonRoar();
      callbacks.onCameraShake?.(0.28);
    }

    if (!this.detectedPlayer) {
      this.aiState = 'IDLE';
      this.applyIdlePose();
      return;
    }

    if (this.detectionTimer > 0) {
      this.detectionTimer = Math.max(0, this.detectionTimer - delta);
      this.aiState = 'DETECTION';
      const desiredYaw = Math.atan2(_toPlayer.x, _toPlayer.z);
      this.rotateToward(desiredYaw, delta * 3.5);
      this.applyRoarSpreadPose(1 - this.detectionTimer / 1.45);
      return;
    }

    // 5. Phase transition roar animation
    if (this.phaseTransitionTimer > 0) {
      this.phaseTransitionTimer = Math.max(0, this.phaseTransitionTimer - delta);
      this.aiState = 'DETECTION';
      const progress = 1 - this.phaseTransitionTimer / 1.35;
      this.applyRoarSpreadPose(progress);
      return;
    }

    if (this.attackCooldown > 0) {
      this.attackCooldown = Math.max(0, this.attackCooldown - delta);
    }

    // 6. Active telegraphed Dragon Attack execution
    if (this.currentAttack !== 'NONE') {
      this.aiState = 'ATTACK';
      this.updateActiveAttack(delta, playerPos, level, audio, callbacks, speedMod);
      return;
    }

    // Smoothly turn to face Rimuru
    const desiredYaw = Math.atan2(_toPlayer.x, _toPlayer.z);
    this.rotateToward(desiredYaw, delta * (this.phase >= 2 ? 4.4 : 3.4) * speedMod);

    // 7. Trigger next phase-appropriate attack when cooldown is ready
    if (this.attackCooldown <= 0 && horizontalDist <= 28.0) {
      const nextAtk = this.selectNextAttack(horizontalDist);
      if (nextAtk !== 'NONE') {
        this.startAttack(nextAtk, playerPos, audio, callbacks);
        return;
      }
    }

    // 8. Repositioning / prowling movement toward optimal dragon combat range
    const preferredRange = this.phase >= 2 ? 10.5 : 13.0;
    if (horizontalDist > preferredRange) {
      this.aiState = 'CHASE';
      const moveSpeed =
        (this.phase === 3 ? 6.2 : this.phase === 2 ? 5.2 : 4.2) * speedMod;
      const nx = _toPlayer.x / (horizontalDist || 1);
      const nz = _toPlayer.z / (horizontalDist || 1);
      this.root.position.x += nx * moveSpeed * delta;
      this.root.position.z += nz * moveSpeed * delta;
      level.resolveActorCollision(this.root.position, this.radius);
      this.root.position.y = level.getGroundHeight(
        this.root.position.x,
        this.root.position.z,
      );
      this.applyWalkPose();
    } else {
      this.aiState = this.damageFlashTimer > 0 ? 'DAMAGE' : 'IDLE';
      this.applyIdlePose();
    }
  }

  private startPhaseTransition(
    nextPhase: number,
    audio: AudioManager,
    callbacks: BossUpdateCallbacks,
  ): void {
    this.currentAttack = 'NONE';
    this.attackTimer = 0;
    this.mouthChargeOrb.visible = false;
    this.attacks.hideRadialTelegraph();
    this.attacks.hideBreathTelegraph();
    this.attacks.hideLightningBreathBeam();
    if (this.stormDarknessActive) {
      this.stormDarknessActive = false;
      callbacks.onStormDarkening?.(0);
    }

    this.phaseTransitionTimer = 1.35;
    this.attackCooldown = 0.6;
    this.attacks.spawnElectricSparks(this.getHitCenter(), 24, nextPhase === 3 ? 0xc084fc : 0x38bdf8);

    if (nextPhase === 2) {
      this.lightningMarkMat.color.setHex(0x6d87a5);
      this.bossAuraLight.color.setHex(0x536f9a);
      this.bossAuraLight.intensity = 5.2;
      this.auraPointsMat.color.setHex(0x7dd3fc);
      this.wingMembraneMat.emissive.setHex(0x1d4ed8);
      this.wingMembraneMat.emissiveIntensity = 0.18;
    } else {
      this.lightningMarkMat.color.setHex(0x877090);
      this.bossAuraLight.color.setHex(0xa855f7);
      this.bossAuraLight.intensity = 6.2;
      this.auraPointsMat.color.setHex(0xc084fc);
      this.wingMembraneMat.emissive.setHex(0x581c87);
      this.wingMembraneMat.emissiveIntensity = 0.22;
      this.ultimateCooldown = 1.2; // Ready to unveil Storm Apocalypse quickly in Phase 3
    }

    audio.playDragonRoar();
    audio.playThunderStrike();
    callbacks.onCameraShake?.(nextPhase === 3 ? 0.42 : 0.34);
    callbacks.onPhaseChange?.(nextPhase);
  }

  private selectNextAttack(dist: number): DragonAttackKind {
    // Phase 3 Ultimate: Storm Apocalypse on cooldown
    if (this.phase >= 3 && this.ultimateCooldown <= 0) {
      return 'STORM_APOCALYPSE';
    }

    // Phase 2 & 3: Close-range Wing Slam punish when Rimuru closes in
    if (this.phase >= 2 && dist <= 9.2 && this.attackCycleIndex % 2 === 1) {
      this.attackCycleIndex++;
      return 'WING_SLAM';
    }

    const pool: DragonAttackKind[] =
      this.phase === 1
        ? ['LIGHTNING_BREATH', 'LIGHTNING_PROJECTILES', 'THUNDER_STRIKE']
        : this.phase === 2
          ? ['LIGHTNING_BREATH', 'WING_SLAM', 'THUNDER_STRIKE', 'LIGHTNING_PROJECTILES']
          : [
              'THUNDER_STRIKE',
              'LIGHTNING_BREATH',
              'WING_SLAM',
              'LIGHTNING_PROJECTILES',
            ];

    const picked = pool[this.attackCycleIndex % pool.length];
    this.attackCycleIndex++;
    if (picked === 'WING_SLAM' && dist > 12.5) {
      return 'THUNDER_STRIKE';
    }
    return picked;
  }

  private startAttack(
    kind: DragonAttackKind,
    playerPos: THREE.Vector3,
    audio: AudioManager,
    callbacks: BossUpdateCallbacks,
  ): void {
    this.currentAttack = kind;
    this.attackTimer = 0;
    this.attackStepCount = 0;
    this.breathHitTimer = 0;
    this.aiState = 'ATTACK';

    const aimYaw = Math.atan2(
      playerPos.x - this.root.position.x,
      playerPos.z - this.root.position.z,
    );
    this.facingYaw = aimYaw;
    this.bodyGroup.rotation.y = this.facingYaw;
    this.breathYaw = aimYaw;

    if (kind === 'LIGHTNING_BREATH') {
      audio.playLightningCharge();
    } else if (kind === 'THUNDER_STRIKE') {
      audio.playDragonRoar();
    } else if (kind === 'LIGHTNING_PROJECTILES') {
      audio.playLightningCharge();
    } else if (kind === 'WING_SLAM') {
      audio.playDragonRoar();
    } else if (kind === 'STORM_APOCALYPSE') {
      this.ultimateCooldown = 14.5;
      this.stormDarknessActive = true;
      callbacks.onStormDarkening?.(1.0);
      callbacks.onCameraShake?.(0.32);
      audio.playDragonRoar();
      audio.playLightningCharge();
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
    const phaseRate = this.phase === 3 ? 1.18 : this.phase === 2 ? 1.09 : 1.0;
    const dmgScale = this.phase === 3 ? 1.22 : this.phase === 2 ? 1.1 : 1.0;
    this.attackTimer += delta * phaseRate * speedMod;
    const t = this.attackTimer;

    switch (this.currentAttack) {
      // ATTACK 1 — LIGHTNING BREATH
      case 'LIGHTNING_BREATH': {
        const beamLength = 24.0;
        if (t < 0.88) {
          const w = t / 0.88;
          // Track player during early charge, lock direction in final 0.28s for fair dodging
          if (w < 0.68) {
            const aimYaw = Math.atan2(
              playerPos.x - this.root.position.x,
              playerPos.z - this.root.position.z,
            );
            this.rotateToward(aimYaw, delta * 3.8);
            this.breathYaw = this.facingYaw;
          }
          this.attacks.showBreathTelegraph(this.root.position, this.breathYaw, w);
          this.mouthChargeOrb.visible = true;
          this.mouthChargeOrb.scale.setScalar(0.45 + w * 1.35);
          this.neckBase.rotation.x = -0.35 * w;
          this.neckMid.rotation.x = -0.25 * w;
          this.jawPivot.rotation.x = 0.62 * w;
          this.leftWingPivot.rotation.z = 0.35 * w;
          this.rightWingPivot.rotation.z = -0.35 * w;
        } else if (t < 1.95) {
          const s = (t - 0.88) / 1.07;
          this.attacks.hideBreathTelegraph();
          if (this.attackStepCount === 0) {
            this.attackStepCount = 1;
            audio.playLightningBreath();
            callbacks.onCameraShake?.(0.24);
          }

          // Slow sweeping arc during Phase 2+, locked straight beam in Phase 1
          const sweepAmp = this.phase >= 2 ? 0.24 : 0.08;
          const activeYaw = this.breathYaw + Math.sin(s * Math.PI * 2) * sweepAmp;
          this.bodyGroup.rotation.y = activeYaw;

          this.neckBase.rotation.x = 0.16;
          this.neckMid.rotation.x = 0.12;
          this.jawPivot.rotation.x = 0.72;
          this.mouthChargeOrb.visible = true;
          this.mouthChargeOrb.scale.setScalar(1.3 + Math.sin(t * 42) * 0.25);

          this.mouthChargeOrb.getWorldPosition(_mouthWorld);
          this.attacks.updateLightningBreathBeam(_mouthWorld, activeYaw, beamLength, 1.0);

          this.breathHitTimer -= delta;
          if (this.breathHitTimer <= 0) {
            if (
              this.attacks.isPlayerHitByBeam(
                this.root.position,
                activeYaw,
                beamLength,
                playerPos,
                2.05,
              )
            ) {
              this.breathHitTimer = 0.42;
              _knockDir.set(Math.sin(activeYaw), 0, Math.cos(activeYaw)).normalize();
              callbacks.onPlayerDamaged(Math.round(30 * dmgScale), _knockDir);
            }
          }
        } else if (t < 2.38) {
          this.attacks.hideLightningBreathBeam();
          this.mouthChargeOrb.visible = false;
          const r = (t - 1.95) / 0.43;
          this.jawPivot.rotation.x = THREE.MathUtils.lerp(0.72, 0.08, r);
          this.neckBase.rotation.x = THREE.MathUtils.lerp(0.16, 0, r);
          this.neckMid.rotation.x = THREE.MathUtils.lerp(0.12, 0, r);
        } else {
          this.finishAttack(this.phase === 3 ? 1.35 : this.phase === 2 ? 1.75 : 2.25);
        }
        break;
      }

      // ATTACK 2 — THUNDER STRIKE (Marked sky bolts)
      case 'THUNDER_STRIKE': {
        const strikeCount = this.phase === 3 ? 4 : this.phase === 2 ? 3 : 2;
        if (t < 1.35) {
          const w = Math.min(1, t / 0.55);
          this.neckBase.rotation.x = -0.42 * w;
          this.headGroup.rotation.x = -0.35 * w;
          this.jawPivot.rotation.x = 0.55 * w;
          this.leftWingPivot.rotation.z = 0.58 * w;
          this.rightWingPivot.rotation.z = -0.58 * w;

          // Schedule marked sky lightning strikes at staggered intervals
          const nextThreshold = 0.25 + this.attackStepCount * 0.28;
          if (this.attackStepCount < strikeCount && t >= nextThreshold) {
            const idx = this.attackStepCount++;
            if (idx === 0) {
              _strikePos.set(playerPos.x, level.getGroundHeight(playerPos.x, playerPos.z), playerPos.z);
            } else {
              const angle = (idx / strikeCount) * Math.PI * 2 + this.animTime;
              const offR = 3.6 + (idx % 2) * 2.2;
              const tx = THREE.MathUtils.clamp(playerPos.x + Math.cos(angle) * offR, -14.5, 14.5);
              const tz = THREE.MathUtils.clamp(playerPos.z + Math.sin(angle) * offR, -26.5, 2.5);
              _strikePos.set(tx, level.getGroundHeight(tx, tz), tz);
            }
            this.attacks.spawnThunderStrike(
              _strikePos,
              3.45,
              1.05, // Generous 1.05s warning circle before impact
              Math.round(36 * dmgScale),
              this.phase === 3 ? 0xc084fc : 0x38bdf8,
            );
          }
        } else {
          this.finishAttack(this.phase === 3 ? 1.25 : this.phase === 2 ? 1.7 : 2.15);
        }
        break;
      }

      // ATTACK 3 — LIGHTNING PROJECTILES
      case 'LIGHTNING_PROJECTILES': {
        const volleyCount = this.phase === 3 ? 5 : this.phase === 2 ? 4 : 3;
        if (t < 0.42) {
          const w = t / 0.42;
          this.mouthChargeOrb.visible = true;
          this.mouthChargeOrb.scale.setScalar(0.35 + w * 0.9);
          this.jawPivot.rotation.x = 0.52 * w;
          this.neckBase.rotation.x = -0.18 * w;
        } else if (t < 0.42 + volleyCount * 0.22 + 0.3) {
          const aimYaw = Math.atan2(
            playerPos.x - this.root.position.x,
            playerPos.z - this.root.position.z,
          );
          this.rotateToward(aimYaw, delta * 5.2);

          const fireThreshold = 0.42 + this.attackStepCount * 0.22;
          if (this.attackStepCount < volleyCount && t >= fireThreshold) {
            const idx = this.attackStepCount++;
            this.mouthChargeOrb.getWorldPosition(_mouthWorld);
            const spread = (idx - (volleyCount - 1) * 0.5) * 0.14;
            const speed = this.phase === 3 ? 21.5 : this.phase === 2 ? 19.5 : 17.5;
            this.attacks.spawnLightningProjectile(
              _mouthWorld,
              playerPos,
              speed,
              Math.round(28 * dmgScale),
              spread,
            );
            audio.playLightningBolt();
          }
          this.mouthChargeOrb.visible = this.attackStepCount < volleyCount;
          this.jawPivot.rotation.x = 0.52 + Math.sin(t * 28) * 0.14;
        } else {
          this.mouthChargeOrb.visible = false;
          this.finishAttack(this.phase === 3 ? 1.2 : this.phase === 2 ? 1.65 : 2.1);
        }
        break;
      }

      // ATTACK 4 — WING SLAM (Phase 2 & 3 radial shockwave)
      case 'WING_SLAM': {
        const slamRadius = 10.6;
        if (t < 0.92) {
          const w = t / 0.92;
          this.attacks.showRadialTelegraph(
            this.root.position,
            slamRadius,
            w,
            this.phase === 3 ? 0xc084fc : 0x38bdf8,
          );
          // Rear up and draw enormous wings wide overhead
          this.bodyGroup.position.y = Math.sin(w * Math.PI * 0.5) * 1.15;
          this.torsoGroup.rotation.x = -0.34 * w;
          this.leftWingPivot.rotation.set(0.18 * w, 0.2 * w, 0.92 * w);
          this.rightWingPivot.rotation.set(0.18 * w, -0.2 * w, -0.92 * w);
          this.leftWingOuter.rotation.z = 0.35 * w;
          this.rightWingOuter.rotation.z = -0.35 * w;
          this.jawPivot.rotation.x = 0.65 * w;
        } else if (t < 1.24) {
          const s = (t - 0.92) / 0.32;
          this.attacks.hideRadialTelegraph();
          this.bodyGroup.position.y = THREE.MathUtils.lerp(1.15, 0, s);
          this.torsoGroup.rotation.x = THREE.MathUtils.lerp(-0.34, 0.24, s);
          this.leftWingPivot.rotation.set(0.1, -0.22 * s, THREE.MathUtils.lerp(0.92, -0.42, s));
          this.rightWingPivot.rotation.set(0.1, 0.22 * s, THREE.MathUtils.lerp(-0.92, 0.42, s));

          if (this.attackStepCount === 0 && s >= 0.42) {
            this.attackStepCount = 1;
            audio.playWingSlam();
            callbacks.onCameraShake?.(0.38);
            this.attacks.spawnWingSlamShockwave(this.root.position, slamRadius, false);

            const dist = Math.hypot(
              playerPos.x - this.root.position.x,
              playerPos.z - this.root.position.z,
            );
            const groundY = level.getGroundHeight(playerPos.x, playerPos.z);
            const jumpHeight = playerPos.y - groundY;
            if (dist <= slamRadius && jumpHeight < 1.55) {
              _knockDir
                .subVectors(playerPos, this.root.position)
                .setY(0)
                .normalize();
              if (_knockDir.lengthSq() < 0.01) _knockDir.set(0, 0, 1);
              _knockDir.multiplyScalar(1.4);
              callbacks.onPlayerDamaged(Math.round(44 * dmgScale), _knockDir);
            }
          }
        } else if (t < 1.72) {
          const r = (t - 1.24) / 0.48;
          this.torsoGroup.rotation.x = THREE.MathUtils.lerp(0.24, 0, r);
          this.leftWingPivot.rotation.z = THREE.MathUtils.lerp(-0.42, 0.15, r);
          this.rightWingPivot.rotation.z = THREE.MathUtils.lerp(0.42, -0.15, r);
          this.bodyGroup.position.y = 0;
        } else {
          this.finishAttack(this.phase === 3 ? 1.45 : 1.95);
        }
        break;
      }

      // ATTACK 5 — ULTIMATE: STORM APOCALYPSE (Phase 3 signature ultimate)
      case 'STORM_APOCALYPSE': {
        const blastRadius = 13.4;
        if (t < 2.35) {
          const w = Math.min(1, t / 2.35);
          // Rear majestically while gathering storm lightning & darkening sanctum
          this.bodyGroup.position.y = 1.45 + Math.sin(t * 7.0) * 0.24;
          this.torsoGroup.rotation.x = -0.45 * Math.min(1, t / 0.65);
          this.neckBase.rotation.x = -0.35;
          this.jawPivot.rotation.x = 0.72;
          this.leftWingPivot.rotation.set(0.25, 0.25, 0.96 + Math.sin(t * 10) * 0.14);
          this.rightWingPivot.rotation.set(0.25, -0.25, -0.96 - Math.sin(t * 10) * 0.14);
          this.mouthChargeOrb.visible = true;
          this.mouthChargeOrb.scale.setScalar(1.25 + Math.sin(t * 32) * 0.35);

          // Show expanding outer crimson-violet telegraph for the final Storm Explosion
          if (t > 1.15) {
            const finalProg = (t - 1.15) / 1.2;
            this.attacks.showRadialTelegraph(
              this.root.position,
              blastRadius,
              finalProg,
              0xe879f9,
            );
          }

          // Summon 6 marked lightning strikes raining across the arena in waves
          const strikeInterval = 0.32;
          const nextStrikeT = 0.35 + this.attackStepCount * strikeInterval;
          if (this.attackStepCount < 6 && t >= nextStrikeT) {
            const idx = this.attackStepCount++;
            this.attacks.spawnElectricSparks(this.getHitCenter(), 8, 0xc084fc);
            if (idx % 2 === 0) {
              _strikePos.set(
                playerPos.x + (Math.random() - 0.5) * 2.2,
                level.getGroundHeight(playerPos.x, playerPos.z),
                playerPos.z + (Math.random() - 0.5) * 2.2,
              );
            } else {
              const a = (idx / 6) * Math.PI * 2 + this.animTime;
              const r = 7.5 + (idx % 3) * 2.6;
              const sx = THREE.MathUtils.clamp(Math.cos(a) * r, -14.5, 14.5);
              const sz = THREE.MathUtils.clamp(-11.5 + Math.sin(a) * r, -26.5, 3.0);
              _strikePos.set(sx, level.getGroundHeight(sx, sz), sz);
            }
            this.attacks.spawnThunderStrike(
              _strikePos,
              3.5,
              1.05,
              Math.round(38 * dmgScale),
              0xc084fc,
            );
          }
        } else if (t < 2.85) {
          const s = (t - 2.35) / 0.5;
          this.attacks.hideRadialTelegraph();
          this.mouthChargeOrb.visible = false;
          this.bodyGroup.position.y = THREE.MathUtils.lerp(1.45, 0, Math.min(1, s * 2.4));
          this.torsoGroup.rotation.x = THREE.MathUtils.lerp(-0.45, 0.25, Math.min(1, s * 2.2));
          this.leftWingPivot.rotation.z = THREE.MathUtils.lerp(0.96, -0.4, Math.min(1, s * 2.2));
          this.rightWingPivot.rotation.z = THREE.MathUtils.lerp(-0.96, 0.4, Math.min(1, s * 2.2));

          // Final colossal Storm Apocalypse explosion!
          if (this.attackStepCount < 99) {
            this.attackStepCount = 99;
            audio.playStormApocalypse();
            callbacks.onCameraShake?.(0.45);
            this.attacks.spawnWingSlamShockwave(this.root.position, blastRadius, true);

            const dist = Math.hypot(
              playerPos.x - this.root.position.x,
              playerPos.z - this.root.position.z,
            );
            if (dist <= blastRadius) {
              _knockDir
                .subVectors(playerPos, this.root.position)
                .setY(0)
                .normalize();
              if (_knockDir.lengthSq() < 0.01) _knockDir.set(0, 0, 1);
              _knockDir.multiplyScalar(1.65);
              callbacks.onPlayerDamaged(Math.round(58 * dmgScale), _knockDir);
            }
          }
        } else if (t < 3.45) {
          if (this.stormDarknessActive) {
            this.stormDarknessActive = false;
            callbacks.onStormDarkening?.(0);
          }
          const r = (t - 2.85) / 0.6;
          this.torsoGroup.rotation.x = THREE.MathUtils.lerp(0.25, 0, r);
          this.neckBase.rotation.x = THREE.MathUtils.lerp(-0.35, 0, r);
          this.jawPivot.rotation.x = THREE.MathUtils.lerp(0.72, 0.08, r);
          this.bodyGroup.position.y = 0;
        } else {
          if (this.stormDarknessActive) {
            this.stormDarknessActive = false;
            callbacks.onStormDarkening?.(0);
          }
          this.finishAttack(2.2);
        }
        break;
      }

      default:
        this.finishAttack(1.5);
    }
  }

  private finishAttack(cooldownSec: number): void {
    this.currentAttack = 'NONE';
    this.attackTimer = 0;
    this.attackStepCount = 0;
    this.attackCooldown = cooldownSec;
    this.mouthChargeOrb.visible = false;
    this.attacks.hideRadialTelegraph();
    this.attacks.hideBreathTelegraph();
    this.attacks.hideLightningBreathBeam();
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
    const breath = Math.sin(t * 2.1);
    const recoil = this.staggerRecoil * 0.24;

    this.bodyGroup.position.y = 0;
    this.torsoGroup.position.y = 2.95 + breath * 0.1;
    this.torsoGroup.rotation.set(breath * 0.03 - recoil * 0.5, Math.sin(t * 0.7) * 0.04, 0);

    this.neckBase.rotation.set(Math.sin(t * 1.4) * 0.06 - recoil, Math.sin(t * 0.85) * 0.08, 0);
    this.neckMid.rotation.set(Math.cos(t * 1.5) * 0.05, Math.sin(t * 0.9) * 0.08, 0);
    this.headGroup.rotation.set(Math.sin(t * 1.6) * 0.04 - recoil * 0.6, 0, 0);
    this.jawPivot.rotation.x = 0.08 + Math.max(0, breath) * 0.1;

    const wingLift = 0.22 + Math.sin(t * 1.9) * 0.14;
    this.leftWingPivot.rotation.set(0.08, 0.18, wingLift);
    this.rightWingPivot.rotation.set(0.08, -0.18, -wingLift);
    this.leftWingOuter.rotation.z = -0.18 + Math.sin(t * 1.9 - 0.5) * 0.12;
    this.rightWingOuter.rotation.z = 0.18 - Math.sin(t * 1.9 - 0.5) * 0.12;

    for (let i = 0; i < this.legPivots.length; i++) {
      this.legPivots[i].rotation.x = 0;
    }

    this.animateTail(t, 1.0);
  }

  private applyWalkPose(): void {
    const t = this.animTime;
    const freq = this.phase >= 2 ? 4.8 : 3.9;
    const s = Math.sin(t * freq);
    const c = Math.cos(t * freq);

    this.bodyGroup.position.y = Math.abs(c) * 0.22;
    this.torsoGroup.position.y = 2.95;
    this.torsoGroup.rotation.set(0.08, -s * 0.08, c * 0.04);

    // Diagonal quadruped stride
    if (this.legPivots.length === 4) {
      this.legPivots[0].rotation.x = s * 0.45;
      this.legPivots[3].rotation.x = s * 0.45;
      this.legPivots[1].rotation.x = -s * 0.45;
      this.legPivots[2].rotation.x = -s * 0.45;
    }

    const wingFlap = 0.34 + Math.sin(t * freq) * 0.24;
    this.leftWingPivot.rotation.set(0.12, 0.15, wingFlap);
    this.rightWingPivot.rotation.set(0.12, -0.15, -wingFlap);
    this.neckBase.rotation.set(0.12, s * 0.08, 0);
    this.jawPivot.rotation.x = 0.18;

    this.animateTail(t, 1.35);
  }

  private applyRoarSpreadPose(progress: number): void {
    const bell = Math.sin(THREE.MathUtils.clamp(progress, 0, 1) * Math.PI);
    this.bodyGroup.position.y = bell * 0.65;
    this.torsoGroup.rotation.x = -bell * 0.36;
    this.neckBase.rotation.x = -bell * 0.38;
    this.headGroup.rotation.x = -bell * 0.28;
    this.jawPivot.rotation.x = 0.12 + bell * 0.72;
    this.leftWingPivot.rotation.set(0.16, 0.26 * bell, 0.25 + bell * 0.75);
    this.rightWingPivot.rotation.set(0.16, -0.26 * bell, -0.25 - bell * 0.75);
    this.animateTail(this.animTime, 1.6);
  }

  private animateTail(t: number, amp: number): void {
    for (let i = 0; i < this.tailSegments.length; i++) {
      this.tailSegments[i].rotation.y =
        Math.sin(t * 2.2 - i * 0.58) * (0.14 + i * 0.03) * amp;
      this.tailSegments[i].rotation.x =
        Math.cos(t * 1.7 - i * 0.45) * 0.045;
    }
  }

  private updateAuraParticles(delta: number): void {
    const attr = this.auraPoints.geometry.getAttribute(
      'position',
    ) as THREE.BufferAttribute;
    const spinSpeed = this.phase === 3 ? 2.6 : this.phase === 2 ? 1.85 : 1.25;
    const cos = Math.cos(delta * spinSpeed);
    const sin = Math.sin(delta * spinSpeed);

    for (let i = 0; i < attr.count; i++) {
      const x = attr.getX(i);
      let y = attr.getY(i) + delta * (0.9 + (i % 4) * 0.25);
      const z = attr.getZ(i);
      if (y > 7.4) y = 0.8;
      attr.setXYZ(i, x * cos - z * sin, y, x * sin + z * cos);
    }
    attr.needsUpdate = true;
  }

  private updateEmissiveTint(): void {
    if (this.damageFlashTimer > 0) {
      this.scaleMat.emissive.setHex(0x7dd3fc);
      this.scaleMat.emissiveIntensity = 0.22;
      return;
    }
    if (this.poisonRemaining > 0) {
      const pulse = 0.16 + Math.sin(this.animTime * 7) * 0.045;
      this.scaleMat.emissive.setHex(0x22c55e);
      this.scaleMat.emissiveIntensity = pulse;
      return;
    }
    if (this.slowRemaining > 0) {
      this.scaleMat.emissive.setHex(0xc084fc);
      this.scaleMat.emissiveIntensity = 0.16;
      return;
    }
    if (this.phase === 3) {
      this.scaleMat.emissive.setHex(0x581c87);
      this.scaleMat.emissiveIntensity = 0.14 + Math.sin(this.animTime * 8) * 0.04;
    } else if (this.phase === 2) {
      this.scaleMat.emissive.setHex(0x0c4a6e);
      this.scaleMat.emissiveIntensity = 0.1 + Math.sin(this.animTime * 5) * 0.03;
    } else {
      this.scaleMat.emissive.setHex(0x0a1c3f);
      this.scaleMat.emissiveIntensity = 0.14;
    }
  }

  private updateDeathAnimation(): void {
    // Stage 1 (0..0.75s): Final rearing gasp; Stage 2 (0.75..2.1s): Dramatic collapse onto sanctum floor
    const p1 = THREE.MathUtils.clamp(this.deathTimer / 0.75, 0, 1);
    const p2 = THREE.MathUtils.clamp((this.deathTimer - 0.75) / 1.35, 0, 1);
    const easeCollapse = p2 * p2 * (3 - 2 * p2);

    this.bodyGroup.position.y = Math.sin(p1 * Math.PI) * 0.4 - easeCollapse * 1.85;
    this.bodyGroup.rotation.z = easeCollapse * 0.52;
    this.torsoGroup.rotation.x = -Math.sin(p1 * Math.PI) * 0.25 + easeCollapse * 0.24;
    this.neckBase.rotation.x = easeCollapse * 0.55;
    this.headGroup.rotation.x = easeCollapse * 0.32;
    this.jawPivot.rotation.x = THREE.MathUtils.lerp(0.65, 0.22, easeCollapse);
    this.leftWingPivot.rotation.set(0.1, 0, THREE.MathUtils.lerp(0.6, -0.58, easeCollapse));
    this.rightWingPivot.rotation.set(0.1, 0, THREE.MathUtils.lerp(-0.6, 0.58, easeCollapse));

    // Lightning energy dissipates completely
    const fade = Math.max(0, 1 - this.deathTimer / 1.9);
    this.bossAuraLight.intensity = 3.8 * fade;
    this.auraPointsMat.opacity = 0.78 * fade;
    if (fade <= 0.02) {
      this.auraPoints.visible = false;
    }
    this.scaleMat.emissive.setHex(0x38bdf8);
    this.scaleMat.emissiveIntensity = fade * 0.16;
    this.wingMembraneMat.emissiveIntensity = fade * 0.12;
    this.eyeMat.color.setRGB(fade, fade * 0.12, fade * 0.15);
    this.lightningMarkMat.color.setRGB(0.22 * fade, 0.74 * fade, 0.97 * fade);
  }

  dispose(): void {
    this.attacks.dispose(this.scene);
    this.scene.remove(this.root);
    this.disposables.forEach((d) => d.dispose());
    this.disposables.length = 0;
  }
}
