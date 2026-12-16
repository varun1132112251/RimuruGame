import * as THREE from 'three';
import type { ProceduralTextureSet } from './AssetLoader';
import type { AudioManager } from './AudioManager';
import type { BossEntity, BossUpdateCallbacks } from './BossBase';
import { EnemyHealth } from './EnemyHealth';
import type { LevelBase } from './levels/LevelBase';
import { SerpentAttacks } from './SerpentAttacks';
import type { EnemyAIState } from './types';

type SerpentAttackType = 'POISON_SPIT' | 'SERPENT_STRIKE' | 'POISON_CLOUD' | 'BODY_SLAM';

interface BodySegment {
  group: THREE.Group;
  baseRadius: number;
}

const _toPlayer = new THREE.Vector3();
const _headWorldPos = new THREE.Vector3();
const _knockDir = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _hitCenterScratch = new THREE.Vector3();

/**
 * Level 2 Boss – BLACK SERPENT (Lv. 2, 1200 HP)
 * Multi-part articulated 18-segment muscular serpent with dark obsidian-purple scales,
 * glowing crimson eyes, curved venomous fangs, flicking forked tongue, coiling/uncoiling
 * spine kinematics, green poison particles, Boss Intro animation, 4 distinct attack patterns,
 * and a Phase 2 enrage transition at 40% HP.
 */
export class BlackSerpentBoss implements BossEntity {
  public readonly name = 'Black Serpent';
  public readonly level = 2;
  public readonly health: EnemyHealth;
  public readonly root = new THREE.Group();
  public readonly radius = 2.0;
  public readonly hitRadius = 2.55;
  public aiState: EnemyAIState = 'IDLE';

  private readonly scene: THREE.Scene;
  private readonly attacks: SerpentAttacks;
  private readonly disposables: Array<
    THREE.BufferGeometry | THREE.Material | THREE.Texture
  > = [];

  private readonly segments: BodySegment[] = [];
  private spineTube: THREE.Mesh | null = null;
  private spineTubeGeometry: THREE.BufferGeometry | null = null;
  private spineNormalsDynamic = false;
  private readonly spineRadialSegments = 12;
  private readonly spineUp = new THREE.Vector3(0, 1, 0);
  private readonly spineReference = new THREE.Vector3();
  private readonly spineTangent = new THREE.Vector3();
  private readonly spineAxisA = new THREE.Vector3();
  private readonly spineAxisB = new THREE.Vector3();
  private readonly spineCenter = new THREE.Vector3();
  private readonly spinePoint = new THREE.Vector3();
  private headGroup!: THREE.Group;
  private lowerJawGroup!: THREE.Group;
  private tongueGroup!: THREE.Group;
  private scaleMat!: THREE.MeshPhysicalMaterial;
  private bellyMat!: THREE.MeshStandardMaterial;
  private spineMat!: THREE.MeshStandardMaterial;
  private eyeMat!: THREE.MeshStandardMaterial;
  private mouthLight!: THREE.PointLight;
  private auraLight!: THREE.PointLight;
  private poisonParticles!: THREE.Points;
  private poisonPhases!: Float32Array;
  private contactShadow!: THREE.Mesh;

  private arenaCenter = new THREE.Vector3(0, 0.35, -9.5);
  private facingYaw = 0;
  private phase = 1;
  private introTriggered = false;
  private introTimer = 0;
  private animTime = 0;

  private activeAttack: SerpentAttackType | null = null;
  private lastAttack: SerpentAttackType | null = null;
  private attackTimer = 0;
  private attackExecuted = false;
  private attackCooldown = 1.4;
  private damageFlashTimer = 0;
  private deathProgress = 0;
  private deathNotified = false;
  private combatDisabled = false;

  // Player-applied Poison Power DoT & Web Shooter slow tracking
  private poisonTimer = 0;
  private poisonDps = 0;
  private poisonTickAccum = 0;
  private slowTimer = 0;
  private slowFactor = 1.0;

  // Dynamic kinematic animation modifiers
  private lungeOffset = 0;
  private slamLift = 0;
  private jawOpenTarget = 0.08;

  constructor(
    scene: THREE.Scene,
    textures: ProceduralTextureSet,
    maxHp = 1200,
  ) {
    this.scene = scene;
    this.health = new EnemyHealth(maxHp);
    this.attacks = new SerpentAttacks(scene, textures);
    this.buildSerpentMesh(textures);
  }

  private createScaleTexture(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#140f24';
    ctx.fillRect(0, 0, 512, 512);

    const bCanvas = document.createElement('canvas');
    bCanvas.width = 512;
    bCanvas.height = 512;
    const bCtx = bCanvas.getContext('2d')!;
    bCtx.fillStyle = '#404040';
    bCtx.fillRect(0, 0, 512, 512);

    const rows = 22;
    const cols = 22;
    const cw = 512 / cols;
    const ch = 512 / rows;

    for (let r = -1; r <= rows; r++) {
      for (let c = -1; c <= cols; c++) {
        const cx = c * cw + (r % 2 === 0 ? 0 : cw * 0.5);
        const cy = r * ch;

        // Overlapping curved scales with a subtle ridge and dark seam.
        const grad = ctx.createLinearGradient(cx, cy - ch * 0.48, cx, cy + ch * 0.5);
        grad.addColorStop(0, '#594775');
        grad.addColorStop(0.22, '#322743');
        grad.addColorStop(0.72, '#1b1724');
        grad.addColorStop(1, '#0b0a10');
        ctx.fillStyle = grad;
        ctx.strokeStyle = 'rgba(4, 4, 8, 0.88)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - cw * 0.48, cy - ch * 0.34);
        ctx.quadraticCurveTo(cx, cy - ch * 0.62, cx + cw * 0.48, cy - ch * 0.34);
        ctx.quadraticCurveTo(cx + cw * 0.42, cy + ch * 0.12, cx, cy + ch * 0.48);
        ctx.quadraticCurveTo(cx - cw * 0.42, cy + ch * 0.12, cx - cw * 0.48, cy - ch * 0.34);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = 'rgba(177, 157, 196, 0.3)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx - cw * 0.32, cy - ch * 0.28);
        ctx.quadraticCurveTo(cx, cy - ch * 0.44, cx + cw * 0.32, cy - ch * 0.28);
        ctx.stroke();

        bCtx.fillStyle = '#262626';
        bCtx.beginPath();
        bCtx.moveTo(cx - cw * 0.48, cy - ch * 0.34);
        bCtx.quadraticCurveTo(cx, cy - ch * 0.62, cx + cw * 0.48, cy - ch * 0.34);
        bCtx.quadraticCurveTo(cx + cw * 0.42, cy + ch * 0.12, cx, cy + ch * 0.48);
        bCtx.quadraticCurveTo(cx - cw * 0.42, cy + ch * 0.12, cx - cw * 0.48, cy - ch * 0.34);
        bCtx.closePath();
        bCtx.fill();
      }
    }

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(1.5, 1.5);

    const bump = new THREE.CanvasTexture(bCanvas);
    bump.colorSpace = THREE.NoColorSpace;
    bump.wrapS = THREE.RepeatWrapping;
    bump.wrapT = THREE.RepeatWrapping;
    bump.repeat.set(1.5, 1.5);

    this.disposables.push(map, bump);
    return { map, bump };
  }

  private createSpineTubeGeometry(ringCount: number): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    const radial = this.spineRadialSegments;
    const positions = new Float32Array(ringCount * radial * 3);
    const uvs = new Float32Array(ringCount * radial * 2);
    const indices: number[] = [];
    for (let ring = 0; ring < ringCount; ring++) {
      for (let side = 0; side < radial; side++) {
        const vertex = ring * radial + side;
        uvs[vertex * 2] = side / radial;
        uvs[vertex * 2 + 1] = ring / (ringCount - 1);
        if (ring < ringCount - 1) {
          const nextSide = (side + 1) % radial;
          indices.push(vertex, ring * radial + nextSide, (ring + 1) * radial + side);
          indices.push(ring * radial + nextSide, (ring + 1) * radial + nextSide, (ring + 1) * radial + side);
        }
      }
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    (geometry.getAttribute('position') as THREE.BufferAttribute).setUsage(
      THREE.DynamicDrawUsage,
    );
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    return geometry;
  }

  private updateSpineTube(): void {
    if (!this.spineTubeGeometry) return;
    const positions = this.spineTubeGeometry.getAttribute('position') as THREE.BufferAttribute;
    const radial = this.spineRadialSegments;
    const up = this.spineUp;
    const reference = this.spineReference;
    const tangent = this.spineTangent;
    const axisA = this.spineAxisA;
    const axisB = this.spineAxisB;
    const center = this.spineCenter;
    const point = this.spinePoint;
    for (let i = 0; i < this.segments.length; i++) {
      const previous = this.segments[Math.max(0, i - 1)].group.position;
      const next = this.segments[Math.min(this.segments.length - 1, i + 1)].group.position;
      tangent.subVectors(next, previous).normalize();
      if (Math.abs(tangent.dot(up)) > 0.92) reference.set(1, 0, 0);
      else reference.copy(up);
      axisA.crossVectors(tangent, reference).normalize();
      axisB.crossVectors(tangent, axisA).normalize();
      center.copy(this.segments[i].group.position);
      const radius = this.segments[i].baseRadius * 0.9;
      for (let j = 0; j < radial; j++) {
        const angle = (j / radial) * Math.PI * 2;
        point.copy(center)
          .addScaledVector(axisA, Math.cos(angle) * radius)
          .addScaledVector(axisB, Math.sin(angle) * radius);
        positions.setXYZ(i * radial + j, point.x, point.y, point.z);
      }
    }
    positions.needsUpdate = true;
    this.spineTubeGeometry.computeVertexNormals();
    if (!this.spineNormalsDynamic) {
      (this.spineTubeGeometry.getAttribute('normal') as THREE.BufferAttribute)
        .setUsage(THREE.DynamicDrawUsage);
      this.spineNormalsDynamic = true;
    }
  }

  private buildSerpentMesh(textures: ProceduralTextureSet): void {
    const scaleTex = this.createScaleTexture();

    this.scaleMat = new THREE.MeshPhysicalMaterial({
      map: scaleTex.map,
      bumpMap: scaleTex.bump,
      bumpScale: 0.2,
      color: 0x402f4a,
      emissive: 0x100b14,
      emissiveIntensity: 0.12,
      roughness: 0.46,
      metalness: 0.08,
      clearcoat: 0.42,
      clearcoatRoughness: 0.3,
    });

    this.bellyMat = new THREE.MeshStandardMaterial({
      color: 0x403843,
      roughness: 0.76,
      metalness: 0.02,
    });

    this.spineMat = new THREE.MeshStandardMaterial({
      color: 0x392b45,
      emissive: 0x100b14,
      emissiveIntensity: 0.1,
      roughness: 0.68,
      metalness: 0.04,
    });

    this.eyeMat = new THREE.MeshStandardMaterial({
      color: 0xd64530,
      emissive: 0x681409,
      emissiveIntensity: 0.75,
      roughness: 0.15,
    });

    const fangMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.22,
      metalness: 0.05,
    });

    const venomMat = new THREE.MeshBasicMaterial({
      color: 0x75a85d,
      transparent: true,
      opacity: 0.72,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });

    const tongueMat = new THREE.MeshStandardMaterial({
      color: 0xe11d48,
      emissive: 0x4c1025,
      emissiveIntensity: 0.16,
      roughness: 0.35,
    });

    // 1. 18 Articulated Muscular Body Segments (tapered from thick coiled torso to tail tip)
    const segGeo = new THREE.SphereGeometry(1.0, 24, 18);
    const bellyGeo = new THREE.CylinderGeometry(0.72, 0.72, 0.45, 10);
    bellyGeo.rotateX(Math.PI / 2);
    const dorsalGeo = new THREE.ConeGeometry(0.22, 0.62, 4);

    const segCount = 18;
    for (let i = 0; i < segCount; i++) {
      const t = i / (segCount - 1); // 0 = neck right behind head, 1 = tail tip
      const baseRadius =
        t < 0.15
          ? THREE.MathUtils.lerp(0.66, 0.88, t / 0.15)
          : t < 0.65
            ? THREE.MathUtils.lerp(0.88, 0.72, (t - 0.15) / 0.5)
            : THREE.MathUtils.lerp(0.72, 0.2, (t - 0.65) / 0.35);

      const segGroup = new THREE.Group();
      const bodyMesh = new THREE.Mesh(segGeo, this.scaleMat);
      bodyMesh.scale.set(baseRadius * 1.05, baseRadius * 0.96, baseRadius * 1.38);
      bodyMesh.visible = false;
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      segGroup.add(bodyMesh);

      // Ribbed lighter ventral belly scale band
      const belly = new THREE.Mesh(bellyGeo, this.bellyMat);
      belly.scale.set(baseRadius * 0.92, baseRadius * 0.55, baseRadius * 1.25);
      belly.position.set(0, -baseRadius * 0.56, 0);
      belly.visible = false;
      segGroup.add(belly);

      // Dorsal menacing spine ridges along the upper back
      if (i < segCount - 2) {
        const spike = new THREE.Mesh(dorsalGeo, this.spineMat);
        spike.position.set(0, baseRadius * 0.92, 0);
        spike.rotation.x = -0.35;
        spike.scale.setScalar(0.55 + baseRadius * 0.65);
        segGroup.add(spike);
      }

      // Cobra-like flared hood plates on upper neck segments (i = 0..3)
      if (i <= 3) {
        const hoodScale = (1 - i * 0.2) * 0.78;
        const hoodL = new THREE.Mesh(dorsalGeo, this.scaleMat);
        hoodL.position.set(-baseRadius * 0.95, 0.05, 0);
        hoodL.rotation.z = Math.PI * 0.45;
        hoodL.scale.set(0.45, hoodScale * 1.35, 0.9);
        const hoodR = new THREE.Mesh(dorsalGeo, this.scaleMat);
        hoodR.position.set(baseRadius * 0.95, 0.05, 0);
        hoodR.rotation.z = -Math.PI * 0.45;
        hoodR.scale.set(0.45, hoodScale * 1.35, 0.9);
        segGroup.add(hoodL, hoodR);
      }

      this.root.add(segGroup);
      this.segments.push({ group: segGroup, baseRadius });
    }

    // A low-poly ring mesh follows the existing animated spine points, making
    // the neck and ground coils read as one connected tapered serpent body.
    this.spineTubeGeometry = this.createSpineTubeGeometry(segCount);
    this.spineTube = new THREE.Mesh(this.spineTubeGeometry, this.scaleMat);
    this.spineTube.frustumCulled = false;
    this.spineTube.castShadow = true;
    this.spineTube.receiveShadow = true;
    this.root.add(this.spineTube);
    this.disposables.push(this.spineTubeGeometry!);

    // 2. Detailed Sculpted Viper Head (hood crest, glowing red eyes, fangs, articulated jaw, forked tongue)
    this.headGroup = new THREE.Group();

    const skullGeo = new THREE.DodecahedronGeometry(0.95, 1);
    const skull = new THREE.Mesh(skullGeo, this.scaleMat);
    skull.scale.set(1.02, 0.68, 1.28);
    skull.castShadow = true;
    this.headGroup.add(skull);

    // Angular viper brow horns / crest ridges
    const hornGeo = new THREE.ConeGeometry(0.18, 0.75, 5);
    const hornL = new THREE.Mesh(hornGeo, this.spineMat);
    hornL.position.set(-0.56, 0.46, -0.35);
    hornL.rotation.set(-0.78, 0, 0.42);
    const hornR = new THREE.Mesh(hornGeo, this.spineMat);
    hornR.position.set(0.56, 0.46, -0.35);
    hornR.rotation.set(-0.78, 0, -0.42);
    this.headGroup.add(hornL, hornR);

    // Upper snout
    const snoutGeo = new THREE.SphereGeometry(1, 20, 14);
    snoutGeo.scale(0.47, 0.24, 0.66);
    const snout = new THREE.Mesh(snoutGeo, this.scaleMat);
    snout.position.set(0, 0.08, 0.92);
    snout.castShadow = true;
    this.headGroup.add(snout);

    const nostrilGeo = new THREE.SphereGeometry(0.052, 10, 8);
    const nostrilMat = new THREE.MeshStandardMaterial({ color: 0x08070b, roughness: 0.72 });
    const nostrilL = new THREE.Mesh(nostrilGeo, nostrilMat);
    const nostrilR = new THREE.Mesh(nostrilGeo, nostrilMat);
    nostrilL.position.set(-0.17, 0.14, 1.48);
    nostrilR.position.set(0.17, 0.14, 1.48);
    this.headGroup.add(nostrilL, nostrilR);

    // Glowing Crimson Red Eyes (fierce angled slits)
    const eyeGeo = new THREE.BoxGeometry(0.28, 0.14, 0.18);
    const eyeL = new THREE.Mesh(eyeGeo, this.eyeMat);
    eyeL.position.set(-0.54, 0.24, 0.62);
    eyeL.rotation.set(0, -0.35, -0.25);
    const eyeR = new THREE.Mesh(eyeGeo, this.eyeMat);
    eyeR.position.set(0.54, 0.24, 0.62);
    eyeR.rotation.set(0, 0.35, 0.25);
    this.headGroup.add(eyeL, eyeR);

    // Two Large Curved Poisonous Fangs + Dripping Green Venom Tips
    const fangGeo = new THREE.ConeGeometry(0.085, 0.56, 6);
    fangGeo.rotateX(Math.PI);
    const fangL = new THREE.Mesh(fangGeo, fangMat);
    fangL.position.set(-0.28, -0.32, 1.24);
    fangL.rotation.x = 0.14;
    const fangR = new THREE.Mesh(fangGeo, fangMat);
    fangR.position.set(0.28, -0.32, 1.24);
    fangR.rotation.x = 0.14;

    const dropGeo = new THREE.SphereGeometry(0.075, 8, 6);
    const dropL = new THREE.Mesh(dropGeo, venomMat);
    dropL.position.set(-0.28, -0.6, 1.26);
    const dropR = new THREE.Mesh(dropGeo, venomMat);
    dropR.position.set(0.28, -0.6, 1.26);
    this.headGroup.add(fangL, fangR, dropL, dropR);

    // Articulated Lower Jaw + Bottom Teeth
    this.lowerJawGroup = new THREE.Group();
    this.lowerJawGroup.position.set(0, -0.2, 0.15);
    const jawGeo = new THREE.SphereGeometry(1, 18, 12);
    jawGeo.scale(0.4, 0.15, 0.65);
    const jawMesh = new THREE.Mesh(jawGeo, this.scaleMat);
    jawMesh.position.set(0, -0.08, 0.62);
    const innerMouthGeo = new THREE.BoxGeometry(0.62, 0.14, 1.05);
    const innerMouthMat = new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      emissive: 0x17271a,
      emissiveIntensity: 0.08,
      roughness: 0.4,
    });
    const innerMouth = new THREE.Mesh(innerMouthGeo, innerMouthMat);
    innerMouth.position.set(0, 0.04, 0.58);
    this.lowerJawGroup.add(jawMesh, innerMouth);

    // Long Animated Forked Crimson Tongue
    this.tongueGroup = new THREE.Group();
    this.tongueGroup.position.set(0, 0.02, 1.05);
    const tongueStemGeo = new THREE.BoxGeometry(0.09, 0.03, 0.85);
    const tongueStem = new THREE.Mesh(tongueStemGeo, tongueMat);
    tongueStem.position.set(0, 0, 0.4);
    const forkGeo = new THREE.BoxGeometry(0.055, 0.025, 0.36);
    const forkL = new THREE.Mesh(forkGeo, tongueMat);
    forkL.position.set(-0.1, 0, 0.94);
    forkL.rotation.y = -0.42;
    const forkR = new THREE.Mesh(forkGeo, tongueMat);
    forkR.position.set(0.1, 0, 0.94);
    forkR.rotation.y = 0.42;
    this.tongueGroup.add(tongueStem, forkL, forkR);
    this.lowerJawGroup.add(this.tongueGroup);

    this.headGroup.add(this.lowerJawGroup);

    // Mouth Venom Glow Light
    this.mouthLight = new THREE.PointLight(0x4b9a55, 2, 5, 1.8);
    this.mouthLight.position.set(0, -0.15, 1.35);
    this.headGroup.add(this.mouthLight);

    this.root.add(this.headGroup);

    // 3. Boss Aura Point Light & Green Poisonous Particles Around Mouth & Coils
    this.auraLight = new THREE.PointLight(0x4ade80, 3, 9, 1.8);
    this.auraLight.position.set(0, 2.2, 0);
    this.root.add(this.auraLight);

    const pCount = 46;
    const pPos = new Float32Array(pCount * 3);
    this.poisonPhases = new Float32Array(pCount);
    for (let i = 0; i < pCount; i++) {
      this.poisonPhases[i] = Math.random();
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0x759466,
      map: textures.particleGlow,
      size: 0.4,
      transparent: true,
      opacity: 0.58,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    this.poisonParticles = new THREE.Points(pGeo, pMat);
    this.poisonParticles.frustumCulled = false;
    this.root.add(this.poisonParticles);

    // 4. Large Grounded Contact Shadow
    const shGeo = new THREE.PlaneGeometry(7.2, 7.2);
    shGeo.rotateX(-Math.PI / 2);
    const shMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.contactShadow = new THREE.Mesh(shGeo, shMat);
    this.contactShadow.position.y = 0.05;
    this.root.add(this.contactShadow);

    this.disposables.push(
      this.scaleMat,
      this.bellyMat,
      this.spineMat,
      this.eyeMat,
      fangMat,
      venomMat,
      tongueMat,
      segGeo,
      bellyGeo,
      dorsalGeo,
      skullGeo,
      hornGeo,
      snoutGeo,
      nostrilGeo,
      nostrilMat,
      eyeGeo,
      fangGeo,
      dropGeo,
      jawGeo,
      innerMouthGeo,
      innerMouthMat,
      tongueStemGeo,
      forkGeo,
      pGeo,
      pMat,
      shGeo,
      shMat,
    );
  }

  spawnAt(pos: THREE.Vector3): void {
    this.root.position.copy(pos);
    this.arenaCenter.set(pos.x, pos.y, pos.z + 2.0);
    this.health.reset();
    this.attacks.clearAll();
    this.aiState = 'IDLE';
    this.facingYaw = 0; // Faces +Z toward the stone bridge & Rimuru
    this.phase = 1;
    this.introTriggered = false;
    this.introTimer = 0;
    this.activeAttack = null;
    this.lastAttack = null;
    this.attackTimer = 0;
    this.attackExecuted = false;
    this.attackCooldown = 1.25;
    this.damageFlashTimer = 0;
    this.deathProgress = 0;
    this.deathNotified = false;
    this.combatDisabled = false;
    this.poisonTimer = 0;
    this.poisonTickAccum = 0;
    this.slowTimer = 0;
    this.slowFactor = 1.0;
    this.lungeOffset = 0;
    this.slamLift = 0;
    this.jawOpenTarget = 0.08;
    this.root.visible = true;
    this.eyeMat.emissiveIntensity = 0.75;
    this.auraLight.color.setHex(0x4ade80);
    this.auraLight.intensity = 3;
    (this.poisonParticles.material as THREE.PointsMaterial).opacity = 0.58;
    this.updateSerpentKinematics(0.016);
  }

  getPhase(): number {
    return this.phase;
  }

  isPoisoned(): boolean {
    return this.poisonTimer > 0 && !this.health.isDead();
  }

  isHealthBarVisible(): boolean {
    return this.introTriggered && !this.health.isDead();
  }

  applyPoison(dps: number, duration: number): void {
    if (this.health.isDead() || this.combatDisabled) return;
    this.poisonDps = Math.max(this.poisonDps, dps);
    this.poisonTimer = Math.max(this.poisonTimer, duration);
  }

  isSlowed(): boolean {
    return this.slowTimer > 0 && !this.health.isDead();
  }

  applySlow(duration: number, speedFactor: number): void {
    if (this.health.isDead() || this.combatDisabled) return;
    this.slowTimer = Math.max(this.slowTimer, duration);
    this.slowFactor = Math.min(this.slowFactor, THREE.MathUtils.clamp(speedFactor, 0.35, 0.9));
  }

  stopCombat(): void {
    this.combatDisabled = true;
    this.poisonTimer = 0;
    this.slowTimer = 0;
    this.slowFactor = 1.0;
    this.attacks.clearAll();
  }

  getHitCenter(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(
      this.root.position.x + Math.sin(this.facingYaw) * (0.8 + this.lungeOffset * 0.5),
      this.root.position.y + 2.35,
      this.root.position.z + Math.cos(this.facingYaw) * (0.8 + this.lungeOffset * 0.5),
    );
  }

  getHealthBarWorldPos(out: THREE.Vector3): THREE.Vector3 {
    return out.set(
      this.root.position.x,
      this.root.position.y + 5.75,
      this.root.position.z,
    );
  }

  receiveDamage(
    amount: number,
    _attackerPos: THREE.Vector3,
    audio: AudioManager,
  ): number {
    if (this.health.isDead() || this.combatDisabled) return 0;

    const dealt = this.health.takeDamage(amount);
    if (dealt <= 0) return 0;

    audio.playEnemyDamage();
    this.damageFlashTimer = 0.22;

    // Trigger intro immediately if attacked from bridge range
    if (!this.introTriggered) {
      this.introTriggered = true;
      this.aiState = 'CHASE';
    }

    if (this.health.isDead()) {
      this.aiState = 'DEATH';
      this.deathProgress = 0;
      this.activeAttack = null;
      this.attacks.clearAll();
      audio.playSerpentHiss();
    }

    return dealt;
  }

  private turnToward(targetYaw: number, speed: number, delta: number): void {
    let diff = targetYaw - this.facingYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.facingYaw += diff * (1 - Math.exp(-speed * delta));
  }

  private chooseNextAttack(distToPlayer: number): SerpentAttackType {
    const candidates: SerpentAttackType[] = [];

    if (distToPlayer > 9.5) {
      candidates.push('POISON_SPIT', 'POISON_SPIT', 'SERPENT_STRIKE');
    } else if (distToPlayer > 5.0) {
      candidates.push('SERPENT_STRIKE', 'POISON_SPIT', 'BODY_SLAM', 'POISON_CLOUD');
    } else {
      candidates.push('POISON_CLOUD', 'BODY_SLAM', 'SERPENT_STRIKE', 'POISON_SPIT');
    }

    // Avoid repeating identical attack back-to-back
    const filtered = candidates.filter((c) => c !== this.lastAttack);
    const pool = filtered.length > 0 ? filtered : candidates;
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    this.lastAttack = chosen;
    return chosen;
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

    if (this.damageFlashTimer > 0) {
      this.damageFlashTimer = Math.max(0, this.damageFlashTimer - delta);
    }
    if (this.slowTimer > 0) {
      this.slowTimer = Math.max(0, this.slowTimer - delta);
      if (this.slowTimer <= 0) {
        this.slowFactor = 1.0;
      }
    }

    // Update active boss projectiles, lingering poison clouds & shockwaves
    this.attacks.update(
      delta,
      playerPos,
      playerDead,
      level,
      audio,
      (dmg, kb, isPoison) => callbacks.onPlayerDamaged(dmg, kb, isPoison),
    );

    // Check Phase 2 Enrage Transition at <= 40% HP
    if (
      this.phase === 1 &&
      !this.health.isDead() &&
      this.health.hp <= this.health.maxHp * 0.4
    ) {
      this.phase = 2;
      audio.playSerpentHiss();
      this.auraLight.color.setHex(0xa855f7);
      this.auraLight.intensity = 5;
      callbacks.onPhaseChange?.(2);
      callbacks.onCameraShake?.(0.28);
    }

    // Process Poison Power DoT ticks if afflicted by player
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
            this.activeAttack = null;
            this.attacks.clearAll();
            audio.playSerpentHiss();
          }
        }
      }
    }

    // Handle DEATH collapse animation
    if (this.aiState === 'DEATH') {
      this.deathProgress = Math.min(1, this.deathProgress + delta * 0.68);
      this.updateSerpentKinematics(delta);
      if (this.deathProgress >= 0.98 && !this.deathNotified) {
        this.deathNotified = true;
        callbacks.onDeathCompleted();
      }
      return;
    }

    // Keep grounded on arena platform
    this.root.position.y = level.getGroundHeight(
      this.root.position.x,
      this.root.position.z,
    );

    if (!aiActive || this.combatDisabled) {
      this.lungeOffset = THREE.MathUtils.damp(this.lungeOffset, 0, 8, delta);
      this.slamLift = THREE.MathUtils.damp(this.slamLift, 0, 8, delta);
      this.jawOpenTarget = 0.08;
      this.updateSerpentKinematics(delta);
      return;
    }

    _toPlayer.subVectors(playerPos, this.root.position);
    _toPlayer.y = 0;
    const distToPlayer = _toPlayer.length();
    const yawToPlayer = Math.atan2(_toPlayer.x, _toPlayer.z);

    // STEP 2->3: Trigger Boss Intro when Rimuru approaches across the bridge toward the arena
    if (!this.introTriggered) {
      this.turnToward(yawToPlayer, 3.2, delta);
      if (!playerDead && (distToPlayer <= 21.5 || playerPos.z <= 8.5)) {
        this.introTriggered = true;
        this.aiState = 'INTRO';
        this.introTimer = 1.55;
        audio.playSerpentHiss();
        callbacks.onCameraShake?.(0.18);
      }
      this.updateSerpentKinematics(delta);
      return;
    }

    // Intro Rearing Animation
    if (this.aiState === 'INTRO') {
      this.introTimer -= delta;
      this.turnToward(yawToPlayer, 6.5, delta);
      this.jawOpenTarget = 0.62;
      this.slamLift = THREE.MathUtils.damp(this.slamLift, 1.15, 6, delta);
      if (this.introTimer <= 0) {
        this.aiState = 'CHASE';
        this.attackCooldown = 0.9;
      }
      this.updateSerpentKinematics(delta);
      return;
    }

    if (this.attackCooldown > 0) {
      this.attackCooldown = Math.max(0, this.attackCooldown - delta);
    }

    const isP2 = this.phase === 2;
    const dmgMult = isP2 ? 1.22 : 1.0;

    if (this.aiState === 'ATTACK' && this.activeAttack) {
      this.runActiveAttack(delta, playerPos, playerDead, yawToPlayer, dmgMult, isP2, audio, callbacks);
    } else {
      // CHASE / REPOSITION inside circular boss arena
      this.lungeOffset = THREE.MathUtils.damp(this.lungeOffset, 0, 8, delta);
      this.slamLift = THREE.MathUtils.damp(this.slamLift, 0, 8, delta);
      this.jawOpenTarget = isP2 ? 0.24 : 0.12;
      this.turnToward(yawToPlayer, isP2 ? 6.5 : 4.8, delta);

      if (!playerDead) {
        // Slither smoothly toward player while staying inside the circular boss arena
        const slitherSpeed = (isP2 ? 4.3 : 3.2) * (this.slowTimer > 0 ? this.slowFactor : 1.0);
        if (distToPlayer > 5.2) {
          const dirX = _toPlayer.x / Math.max(0.001, distToPlayer);
          const dirZ = _toPlayer.z / Math.max(0.001, distToPlayer);
          this.root.position.x += dirX * slitherSpeed * delta;
          this.root.position.z += dirZ * slitherSpeed * delta;

          // Keep serpent coiled within the circular stone arena
          const adx = this.root.position.x - 0;
          const adz = this.root.position.z - -9.5;
          const adist = Math.hypot(adx, adz);
          if (adist > 9.5) {
            this.root.position.x = (adx / adist) * 9.5;
            this.root.position.z = -9.5 + (adz / adist) * 9.5;
          }
          level.resolveActorCollision(this.root.position, this.radius);
        }

        // Select next intelligent boss attack once recovery interval finishes
        if (this.attackCooldown <= 0 && distToPlayer <= 23.0) {
          this.activeAttack = this.chooseNextAttack(distToPlayer);
          this.aiState = 'ATTACK';
          this.attackTimer = 0;
          this.attackExecuted = false;
        }
      }
    }

    this.root.position.y = level.getGroundHeight(
      this.root.position.x,
      this.root.position.z,
    );
    this.updateSerpentKinematics(delta);
  }

  private runActiveAttack(
    delta: number,
    playerPos: THREE.Vector3,
    playerDead: boolean,
    yawToPlayer: number,
    dmgMult: number,
    isP2: boolean,
    audio: AudioManager,
    callbacks: BossUpdateCallbacks,
  ): void {
    this.attackTimer += delta;

    switch (this.activeAttack) {
      case 'POISON_SPIT': {
        // 0..0.55s Preparation: open jaws & aim at Rimuru
        if (this.attackTimer < 0.55) {
          this.turnToward(yawToPlayer, 8, delta);
          this.jawOpenTarget = 0.68;
          this.lungeOffset = THREE.MathUtils.damp(this.lungeOffset, -0.55, 8, delta);
        } else if (!this.attackExecuted) {
          this.attackExecuted = true;
          this.lungeOffset = 0.65;
          audio.playPoisonSpit();
          this.headGroup.getWorldPosition(_headWorldPos);
          const spitOrigin = _headWorldPos
            .clone()
            .add(
              new THREE.Vector3(
                Math.sin(this.facingYaw) * 1.1,
                -0.15,
                Math.cos(this.facingYaw) * 1.1,
              ),
            );
          const dmg = Math.round(22 * dmgMult);
          const speed = isP2 ? 20.5 : 17.5;
          this.attacks.spawnPoisonSpit(spitOrigin, playerPos, speed, dmg, 0);
          if (isP2) {
            // Phase 2 fires twin flanking venom globs
            this.attacks.spawnPoisonSpit(spitOrigin, playerPos, speed * 0.94, dmg, 0.22);
            this.attacks.spawnPoisonSpit(spitOrigin, playerPos, speed * 0.94, dmg, -0.22);
          }
        } else if (this.attackTimer >= 1.15) {
          this.finishAttack(isP2 ? 1.2 : 1.75);
        } else {
          this.lungeOffset = THREE.MathUtils.damp(this.lungeOffset, 0, 8, delta);
          this.jawOpenTarget = 0.14;
        }
        break;
      }

      case 'SERPENT_STRIKE': {
        // 0..0.62s Preparation: rear back with wide jaws
        if (this.attackTimer < 0.62) {
          this.turnToward(yawToPlayer, 9, delta);
          this.jawOpenTarget = 0.74;
          this.slamLift = THREE.MathUtils.damp(this.slamLift, 1.35, 8, delta);
          this.lungeOffset = THREE.MathUtils.damp(this.lungeOffset, -1.1, 8, delta);
          if (this.attackTimer < 0.08) {
            audio.playSerpentHiss();
          }
        } else if (this.attackTimer < 0.92) {
          // Rapid forward strike lunge
          this.slamLift = THREE.MathUtils.damp(this.slamLift, -0.75, 16, delta);
          this.lungeOffset = THREE.MathUtils.damp(this.lungeOffset, 4.6, 18, delta);
          this.jawOpenTarget = 0.22;

          if (!this.attackExecuted && this.attackTimer >= 0.72) {
            this.attackExecuted = true;
            audio.playWolfBite();
            const strikePoint = new THREE.Vector3(
              this.root.position.x + Math.sin(this.facingYaw) * 4.4,
              this.root.position.y,
              this.root.position.z + Math.cos(this.facingYaw) * 4.4,
            );
            this.attacks.spawnSlamShockwave(strikePoint, 3.0, 0xef4444, 0x4ade80);
            callbacks.onCameraShake?.(0.2);

            if (!playerDead && playerPos.distanceTo(strikePoint) <= 3.35) {
              _knockDir
                .set(Math.sin(this.facingYaw), 0, Math.cos(this.facingYaw))
                .normalize();
              callbacks.onPlayerDamaged(
                Math.round(26 * dmgMult),
                _knockDir.clone(),
                true,
              );
            }
          }
        } else if (this.attackTimer >= 1.5) {
          this.finishAttack(isP2 ? 1.25 : 1.85);
        } else {
          // Recovery recoil
          this.lungeOffset = THREE.MathUtils.damp(this.lungeOffset, 0, 7, delta);
          this.slamLift = THREE.MathUtils.damp(this.slamLift, 0, 7, delta);
          this.jawOpenTarget = 0.1;
        }
        break;
      }

      case 'POISON_CLOUD': {
        const cloudRadius = isP2 ? 6.5 : 5.4;
        // 0..0.62s Preparation with green ring warning
        if (this.attackTimer < 0.62) {
          this.turnToward(yawToPlayer, 5, delta);
          this.jawOpenTarget = 0.58;
          this.attacks.showTelegraphRing(
            this.root.position,
            cloudRadius,
            this.attackTimer / 0.62,
            0x22c55e,
          );
        } else if (!this.attackExecuted) {
          this.attackExecuted = true;
          this.attacks.hideTelegraphRing();
          audio.playPoisonCloud();
          this.attacks.spawnPoisonCloud(
            this.root.position,
            cloudRadius,
            isP2 ? 6.2 : 5.2,
            Math.round(10 * dmgMult),
          );
        } else if (this.attackTimer >= 1.3) {
          this.finishAttack(isP2 ? 1.35 : 1.95);
        } else {
          this.jawOpenTarget = 0.15;
        }
        break;
      }

      case 'BODY_SLAM': {
        const slamRadius = isP2 ? 6.4 : 5.5;
        // 0..0.75s Preparation: raise massive torso & pulse violet warning ring
        if (this.attackTimer < 0.75) {
          this.turnToward(yawToPlayer, 6, delta);
          this.slamLift = THREE.MathUtils.damp(this.slamLift, 2.25, 7, delta);
          this.jawOpenTarget = 0.52;
          this.attacks.showTelegraphRing(
            this.root.position,
            slamRadius,
            this.attackTimer / 0.75,
            0xa855f7,
          );
        } else if (this.attackTimer < 1.0) {
          // Forceful downward slam
          this.slamLift = THREE.MathUtils.damp(this.slamLift, -0.55, 22, delta);
          if (!this.attackExecuted && this.attackTimer >= 0.82) {
            this.attackExecuted = true;
            this.attacks.hideTelegraphRing();
            audio.playBodySlam();
            this.attacks.spawnSlamShockwave(
              this.root.position,
              slamRadius,
              0xa855f7,
              0x4ade80,
            );
            callbacks.onCameraShake?.(0.32);

            if (!playerDead) {
              const horizDist = Math.hypot(
                playerPos.x - this.root.position.x,
                playerPos.z - this.root.position.z,
              );
              const playerHeightOffset = playerPos.y - this.root.position.y;
              // Jumping high or moving outside slam radius dodges the ground shockwave!
              if (horizDist <= slamRadius && playerHeightOffset < 1.35) {
                _knockDir
                  .set(
                    playerPos.x - this.root.position.x,
                    0,
                    playerPos.z - this.root.position.z,
                  )
                  .normalize();
                callbacks.onPlayerDamaged(
                  Math.round(30 * dmgMult),
                  _knockDir.clone(),
                  false,
                );
              }
            }
          }
        } else if (this.attackTimer >= 1.65) {
          this.finishAttack(isP2 ? 1.4 : 2.05);
        } else {
          this.slamLift = THREE.MathUtils.damp(this.slamLift, 0, 7, delta);
          this.jawOpenTarget = 0.1;
        }
        break;
      }
    }
  }

  private finishAttack(cooldown: number): void {
    this.attacks.hideTelegraphRing();
    this.activeAttack = null;
    this.aiState = 'CHASE';
    this.attackCooldown = cooldown;
  }

  /**
   * Drives realistic coiling & uncoiling 3D spine animation across all 18 body segments,
   * towering viper head posture, jaw hinge, forked tongue flick, and mouth poison mist.
   */
  private updateSerpentKinematics(delta: number): void {
    const t = this.animTime;
    const isP2 = this.phase === 2;
    const speedMul = (isP2 ? 1.4 : 1.0) * (this.slowTimer > 0 ? this.slowFactor : 1.0);

    // Damage flash, player-applied Poison DoT, or Web slow tint
    if (this.damageFlashTimer > 0) {
      const flash = Math.sin(this.damageFlashTimer * 55) > 0;
      this.scaleMat.emissive.setHex(flash ? 0xff4500 : 0x1a0b2e);
      this.scaleMat.emissiveIntensity = flash ? 0.55 : 0.12;
    } else if (this.poisonTimer > 0) {
      this.scaleMat.emissive.setHex(0x16a34a);
      this.scaleMat.emissiveIntensity = 0.2 + Math.sin(t * 8) * 0.035;
    } else if (this.slowTimer > 0) {
      this.scaleMat.emissive.setHex(0xc084fc);
      this.scaleMat.emissiveIntensity = 0.2 + Math.sin(t * 9) * 0.035;
    } else {
      this.scaleMat.emissive.setHex(isP2 ? 0x3b0764 : 0x1a0b2e);
      this.scaleMat.emissiveIntensity = isP2 ? 0.2 : 0.12;
    }

    const collapse = this.aiState === 'DEATH' ? 1 - Math.pow(1 - this.deathProgress, 3) : 0;
    const sinY = Math.sin(this.facingYaw);
    const cosY = Math.cos(this.facingYaw);

    const n = this.segments.length;
    for (let i = 0; i < n; i++) {
      const seg = this.segments[i];
      const u = i / (n - 1); // 0 = neck below head, 1 = tail tip

      let lx: number;
      let ly: number;
      let lz: number;

      if (u < 0.38) {
        // Towering S-curved cobra/serpent neck rising gracefully out of its coils
        const nu = u / 0.38; // 0 at head base, 1 at coil shoulder
        const archHeight = THREE.MathUtils.lerp(4.15, 0.95, nu);
        const sway = Math.sin(t * 2.4 * speedMul + nu * 3.2) * (0.42 * (1 - nu * 0.5));
        const forwardReach =
          Math.cos(nu * Math.PI * 0.85) * 1.45 +
          this.lungeOffset * (1 - nu * 0.75);
        lx = sway;
        ly = Math.max(0.55, (archHeight + this.slamLift * (1 - nu * 0.4)) * (1 - collapse * 0.86));
        lz = forwardReach;
      } else {
        // Heavy muscular coiled spiral hugging the circular stone arena floor
        const cu = (u - 0.38) / 0.62; // 0..1 along coiled tail
        const coilAngle =
          cu * Math.PI * 2.85 + Math.sin(t * 1.6 * speedMul) * 0.22;
        const coilRadius = THREE.MathUtils.lerp(1.45, 3.05, cu);
        lx = Math.sin(coilAngle) * coilRadius;
        lz = Math.cos(coilAngle) * coilRadius - 0.8;
        const slitherWave = Math.sin(t * 3.0 * speedMul - cu * 6.0) * 0.14;
        ly =
          Math.max(
            seg.baseRadius * 0.85,
            (seg.baseRadius * 0.92 +
              (1 - cu) * 0.35 +
              slitherWave +
              Math.max(0, this.slamLift) * (1 - cu) * 0.45) *
              (1 - collapse * 0.55),
          );
      }

      // Rotate local offset by boss facingYaw
      const wx = lx * cosY + lz * sinY;
      const wz = -lx * sinY + lz * cosY;
      seg.group.position.set(wx, ly, wz);
    }

    // Orient each body segment smoothly toward the previous segment
    for (let i = 1; i < n; i++) {
      this.segments[i].group.lookAt(
        this.root.position.x + this.segments[i - 1].group.position.x,
        this.root.position.y + this.segments[i - 1].group.position.y,
        this.root.position.z + this.segments[i - 1].group.position.z,
      );
    }
    this.updateSpineTube();

    // Position sculpted Head right at the tip of segment 0
    const neckPos = this.segments[0].group.position;
    this.headGroup.position.set(
      neckPos.x + sinY * 0.55,
      neckPos.y + 0.12 * (1 - collapse),
      neckPos.z + cosY * 0.55,
    );

    _lookTarget.set(
      this.root.position.x + neckPos.x + sinY * 6.0,
      this.root.position.y + Math.max(0.4, neckPos.y - 1.25 * (1 - collapse)),
      this.root.position.z + neckPos.z + cosY * 6.0,
    );
    this.headGroup.lookAt(_lookTarget);
    if (collapse > 0) {
      this.headGroup.rotation.z += collapse * 1.1;
    }

    // Smooth jaw opening & animated forked tongue flick
    const jawVal = collapse > 0 ? 0.35 * collapse : this.jawOpenTarget;
    this.lowerJawGroup.rotation.x = THREE.MathUtils.damp(
      this.lowerJawGroup.rotation.x,
      jawVal,
      14,
      delta,
    );

    const tongueCycle = (t * 0.85) % 2.4;
    const tongueOut =
      collapse === 0 && tongueCycle < 0.45
        ? Math.sin((tongueCycle / 0.45) * Math.PI)
        : 0;
    this.tongueGroup.scale.set(1, 1, Math.max(0.05, tongueOut));
    this.tongueGroup.rotation.y = Math.sin(t * 28) * 0.22 * tongueOut;

    // Fade eyes & aura on death
    if (collapse > 0) {
      this.eyeMat.emissiveIntensity = THREE.MathUtils.lerp(0.75, 0, collapse);
      this.auraLight.intensity = THREE.MathUtils.lerp(3, 0, collapse);
      this.mouthLight.intensity = THREE.MathUtils.lerp(2, 0, collapse);
      (this.poisonParticles.material as THREE.PointsMaterial).opacity = Math.max(
        0,
        (1 - collapse) * 0.58,
      );
    } else {
      this.auraLight.intensity =
        (isP2 ? 5.5 : 3.2) + Math.sin(t * 5.5) * 0.45;
    }

    // Animate green poisonous particles drifting around mouth & coiled base
    const posAttr = this.poisonParticles.geometry.attributes
      .position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < posAttr.count; i++) {
      const cyc = (t * (isP2 ? 0.95 : 0.68) + this.poisonPhases[i]) % 1;
      if (i < 16) {
        // Mouth venom mist
        const angle = i * 2.1 + t * 2.2;
        arr[i * 3] = this.headGroup.position.x + Math.cos(angle) * (0.45 + cyc * 0.85);
        arr[i * 3 + 1] = this.headGroup.position.y - 0.25 + cyc * 1.1;
        arr[i * 3 + 2] = this.headGroup.position.z + Math.sin(angle) * (0.45 + cyc * 0.85);
      } else {
        // Swirling base coil poison fumes
        const angle = i * 1.618 + t * 0.9;
        const r = 1.6 + (i % 4) * 0.55;
        arr[i * 3] = Math.cos(angle) * r;
        arr[i * 3 + 1] = 0.4 + cyc * 2.6;
        arr[i * 3 + 2] = Math.sin(angle) * r;
      }
    }
    posAttr.needsUpdate = true;
  }

  dispose(): void {
    this.attacks.dispose(this.scene);
    this.disposables.forEach((d) => d.dispose());
    this.disposables.length = 0;
  }
}
