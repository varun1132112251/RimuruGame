import * as THREE from 'three';
import type { ProceduralTextureSet } from './AssetLoader';
import type { AudioManager } from './AudioManager';
import type { BossEntity, BossUpdateCallbacks } from './BossBase';
import { EnemyHealth } from './EnemyHealth';
import { SpiderAttacks } from './SpiderAttacks';
import type { LevelBase } from './levels/LevelBase';

type SpiderAIState = 'IDLE' | 'INTRO' | 'CHASE' | 'ATTACK' | 'DEATH';
type SpiderAttackType = 'VENOM_BITE' | 'WEB_PROJECTILE' | 'POISON_SPIT';

interface ArticulatedSpiderLeg {
  side: -1 | 1; // -1 = left, +1 = right
  index: number; // 0 = front-most .. 3 = rear-most
  hipPivot: THREE.Group;
  kneePivot: THREE.Group;
  anklePivot: THREE.Group;
  baseYaw: number;
  phaseOffset: number;
}

const _toPlayer = new THREE.Vector3();
const _mouthWorldPos = new THREE.Vector3();
const _knockDir = new THREE.Vector3();
const _hitCenterScratch = new THREE.Vector3();

/**
 * Level 3 Boss: Giant Spider (Lv. 3, 1800 HP)
 * Detailed procedural 3D arachnid featuring:
 * - Dark obsidian & deep-purple chitin armor with glowing violet arcane markings
 * - 8 articulated 3-segment spider legs with tetrapod walking gait, threat rear-up & death leg-curl
 * - 8 glowing crimson eyes, animated fangs/chelicerae, pedipalps, and bulbous highlighted abdomen
 * - 3 telegraphed, cooldown-gated primary attacks:
 *   1. VENOM BITE (close-range lunging fang bite)
 *   2. WEB PROJECTILE (visible white-purple web orb that slows Rimuru briefly)
 *   3. POISON SPIT (glowing emerald venomous projectile with green impact burst)
 */
export class GiantSpiderBoss implements BossEntity {
  public readonly name = 'Giant Spider';
  public readonly level = 3;
  public readonly health: EnemyHealth;
  public readonly root = new THREE.Group();
  public readonly radius = 2.05;
  public readonly hitRadius = 2.75;

  private readonly scene: THREE.Scene;
  private readonly attacks: SpiderAttacks;
  private readonly disposables: Array<
    THREE.BufferGeometry | THREE.Material | THREE.Texture
  > = [];

  private readonly bodyRig = new THREE.Group();
  private readonly thoraxGroup = new THREE.Group();
  private readonly abdomenGroup = new THREE.Group();
  private readonly leftFangPivot = new THREE.Group();
  private readonly rightFangPivot = new THREE.Group();
  private readonly leftPalpPivot = new THREE.Group();
  private readonly rightPalpPivot = new THREE.Group();
  private readonly legs: ArticulatedSpiderLeg[] = [];

  private chitinMat!: THREE.MeshStandardMaterial;
  private accentMat!: THREE.MeshStandardMaterial;
  private eyeMat!: THREE.MeshStandardMaterial;
  private fangTipMat!: THREE.MeshStandardMaterial;
  private auraLight!: THREE.PointLight;
  private mouthLight!: THREE.PointLight;
  private webMistParticles!: THREE.Points;
  private mistPhases: Float32Array = new Float32Array(0);

  public aiState: SpiderAIState = 'IDLE';
  private facingYaw = 0;
  private animTime = 0;
  private phase = 1;
  private introTriggered = false;
  private introTimer = 0;

  private activeAttack: SpiderAttackType | null = null;
  private lastAttack: SpiderAttackType | null = null;
  private attackTimer = 0;
  private attackExecuted = false;
  private attackCooldown = 1.15;

  private damageFlashTimer = 0;
  private deathProgress = 0;
  private deathNotified = false;
  private combatDisabled = false;

  // Player-applied Poison DoT & Web Slow states
  private poisonTimer = 0;
  private poisonDps = 0;
  private poisonTickAccum = 0;
  private slowTimer = 0;
  private slowFactor = 1.0;

  // Motion & pose kinematics
  private moveSpeedCurrent = 0;
  private rearUpAmount = 0;
  private lungeOffset = 0;
  private fangFlare = 0;
  private readonly arenaCenter = new THREE.Vector3(0, 0.35, -10.5);

  constructor(
    scene: THREE.Scene,
    textures: ProceduralTextureSet,
    maxHp = 1800,
  ) {
    this.scene = scene;
    this.health = new EnemyHealth(maxHp);
    this.attacks = new SpiderAttacks(scene);

    this.buildSpiderMesh(textures);
    scene.add(this.root);
  }

  private createChitinTexture(): {
    albedo: THREE.CanvasTexture;
    bump: THREE.CanvasTexture;
  } {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    // Deep obsidian-black to royal dark-purple carapace gradient
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, '#0f0a1f');
    grad.addColorStop(0.5, '#1e1038');
    grad.addColorStop(1, '#0c0818');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Overlapping dark chitin plates with restrained purple edge variation.
    for (let row = -1; row < 13; row++) {
      for (let col = -1; col < 13; col++) {
        const x = col * 44 + (row % 2) * 22;
        const y = row * 40;
        const shade = 16 + ((row * 17 + col * 11) % 9);
        ctx.fillStyle = `rgb(${shade + 5}, ${shade + 1}, ${shade + 13})`;
        ctx.strokeStyle = 'rgba(5, 4, 10, 0.72)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x - 20, y - 10);
        ctx.lineTo(x, y - 19);
        ctx.lineTo(x + 20, y - 10);
        ctx.lineTo(x + 18, y + 10);
        ctx.lineTo(x, y + 19);
        ctx.lineTo(x - 18, y + 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // Glowing arcane violet & cyan dorsal chevron markings
    ctx.strokeStyle = 'rgba(132, 103, 151, 0.22)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const cy = 44 + i * 48;
      ctx.beginPath();
      ctx.moveTo(size * 0.24, cy + 16);
      ctx.lineTo(size * 0.5, cy);
      ctx.lineTo(size * 0.76, cy + 16);
      ctx.stroke();
    }

    // Subtle blue-violet chitin flecks
    for (let i = 0; i < 60; i++) {
      const x = (i * 53) % size;
      const y = (i * 97) % size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(74, 104, 124, 0.11)' : 'rgba(109, 78, 125, 0.14)';
      ctx.beginPath();
      ctx.arc(x, y, 2.5 + (i % 4), 0, Math.PI * 2);
      ctx.fill();
    }

    const albedo = new THREE.CanvasTexture(canvas);
    albedo.colorSpace = THREE.SRGBColorSpace;
    albedo.wrapS = THREE.RepeatWrapping;
    albedo.wrapT = THREE.RepeatWrapping;

    // Matching procedural chitin bump map
    const bCanvas = document.createElement('canvas');
    bCanvas.width = 256;
    bCanvas.height = 256;
    const bctx = bCanvas.getContext('2d')!;
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, 256, 256);
    bctx.strokeStyle = '#b0b0b0';
    bctx.lineWidth = 3;
    for (let y = 0; y < 256; y += 20) {
      bctx.beginPath();
      bctx.moveTo(0, y);
      bctx.quadraticCurveTo(128, y + 8, 256, y);
      bctx.stroke();
    }
    bctx.fillStyle = 'rgba(35,35,35,0.65)';
    for (let i = 0; i < 220; i++) {
      const x = (i * 73) % 256;
      const y = (i * 131) % 256;
      bctx.beginPath();
      bctx.arc(x, y, 1.5 + (i % 3), 0, Math.PI * 2);
      bctx.fill();
    }
    const bump = new THREE.CanvasTexture(bCanvas);
    bump.colorSpace = THREE.NoColorSpace;
    bump.wrapS = THREE.RepeatWrapping;
    bump.wrapT = THREE.RepeatWrapping;

    this.disposables.push(albedo, bump);
    return { albedo, bump };
  }

  private buildSpiderMesh(textures: ProceduralTextureSet): void {
    const { albedo, bump } = this.createChitinTexture();

    this.chitinMat = new THREE.MeshStandardMaterial({
      color: 0x827b87,
      map: albedo,
      bumpMap: bump,
      bumpScale: 0.24,
      emissive: 0x100a16,
      emissiveIntensity: 0.1,
      roughness: 0.58,
      metalness: 0.12,
    });

    const legMat = new THREE.MeshStandardMaterial({
      color: 0x6b626f,
      map: albedo,
      bumpMap: bump,
      bumpScale: 0.1,
      emissive: 0x09070d,
      emissiveIntensity: 0.06,
      roughness: 0.66,
      metalness: 0.08,
    });

    this.accentMat = new THREE.MeshStandardMaterial({
      color: 0x594561,
      emissive: 0x170e1d,
      emissiveIntensity: 0.16,
      roughness: 0.6,
    });

    const blueHighlightMat = new THREE.MeshStandardMaterial({
      color: 0x496575,
      emissive: 0x0b1820,
      emissiveIntensity: 0.12,
      roughness: 0.58,
    });

    this.eyeMat = new THREE.MeshStandardMaterial({
      color: 0xc33945,
      emissive: 0x4a0a13,
      emissiveIntensity: 0.82,
      roughness: 0.24,
    });

    this.fangTipMat = new THREE.MeshStandardMaterial({
      color: 0xb2acb1,
      emissive: 0x160e1b,
      emissiveIntensity: 0.12,
      roughness: 0.38,
      metalness: 0.08,
    });

    this.root.add(this.bodyRig);
    this.bodyRig.position.y = 2.05;

    // 1. CEPHALOTHORAX (armored front spider body)
    this.thoraxGroup.position.set(0, 0, 0.75);
    this.bodyRig.add(this.thoraxGroup);

    const thoraxGeo = new THREE.SphereGeometry(1.18, 28, 20);
    const thoraxMesh = new THREE.Mesh(thoraxGeo, this.chitinMat);
    thoraxMesh.scale.set(1.12, 0.76, 1.24);
    thoraxMesh.castShadow = true;
    thoraxMesh.receiveShadow = true;
    this.thoraxGroup.add(thoraxMesh);

    // Armored dorsal carapace crest plates
    const crestGeo = new THREE.ConeGeometry(0.42, 0.95, 6);
    for (let i = 0; i < 3; i++) {
      const crest = new THREE.Mesh(crestGeo, i === 1 ? this.accentMat : this.chitinMat);
      crest.position.set(0, 0.68 - i * 0.08, 0.45 - i * 0.52);
      crest.rotation.x = -0.68;
      crest.scale.set(1.15 - i * 0.12, 0.72, 0.8);
      this.thoraxGroup.add(crest);
    }

    // 8 GLOWING RED EYES arranged in an intimidating arachnid cluster
    const eyeGeo = new THREE.SphereGeometry(0.14, 14, 10);
    const eyeSocketGeo = new THREE.SphereGeometry(0.23, 12, 8);
    const eyeConfigs: Array<[number, number, number, number]> = [
      // Primary front pair (largest)
      [-0.3, 0.24, 1.34, 1.28],
      [0.3, 0.24, 1.34, 1.28],
      // Upper flanking secondary pair
      [-0.62, 0.34, 1.18, 0.88],
      [0.62, 0.34, 1.18, 0.88],
      // Lower outer pair
      [-0.78, 0.14, 1.02, 0.68],
      [0.78, 0.14, 1.02, 0.68],
      // Top crown micro eyes
      [-0.22, 0.48, 1.18, 0.62],
      [0.22, 0.48, 1.18, 0.62],
    ];
    eyeConfigs.forEach(([ex, ey, ez, s]) => {
      const socket = new THREE.Mesh(eyeSocketGeo, legMat);
      socket.position.set(ex, ey, ez - 0.055);
      socket.scale.set(s * 1.65, s * 1.3, 0.48);
      this.thoraxGroup.add(socket);
      const eye = new THREE.Mesh(eyeGeo, this.eyeMat);
      eye.position.set(ex, ey, ez + 0.06);
      eye.scale.setScalar(s);
      this.thoraxGroup.add(eye);
    });

    // ARTICULATED CHELICERAE & VENOM FANGS
    const cheliceraGeo = new THREE.CapsuleGeometry(0.22, 0.42, 6, 10);
    const fangGeo = new THREE.ConeGeometry(0.11, 0.68, 8);
    fangGeo.translate(0, -0.34, 0);

    const buildFangSide = (pivot: THREE.Group, side: -1 | 1) => {
      pivot.position.set(side * 0.38, -0.14, 1.32);
      const base = new THREE.Mesh(cheliceraGeo, legMat);
      base.rotation.x = 0.5;
      base.position.set(0, -0.12, 0.14);

      const fang = new THREE.Mesh(fangGeo, this.fangTipMat);
      fang.position.set(-side * 0.04, -0.34, 0.28);
      fang.rotation.set(0.32, 0, -side * 0.24);
      pivot.add(base, fang);
      this.thoraxGroup.add(pivot);
    };
    buildFangSide(this.leftFangPivot, -1);
    buildFangSide(this.rightFangPivot, 1);

    // FRONT PEDIPALPS (sensory claws framing the fangs)
    const palpSegGeo = new THREE.CapsuleGeometry(0.11, 0.68, 5, 8);
    const buildPalp = (pivot: THREE.Group, side: -1 | 1) => {
      pivot.position.set(side * 0.84, -0.1, 1.05);
      const seg1 = new THREE.Mesh(palpSegGeo, legMat);
      seg1.position.set(side * 0.25, -0.05, 0.36);
      seg1.rotation.set(Math.PI * 0.42, side * 0.42, 0);
      const tip = new THREE.Mesh(palpSegGeo, this.accentMat);
      tip.scale.set(0.7, 0.72, 0.7);
      tip.position.set(side * 0.38, -0.36, 0.78);
      tip.rotation.set(Math.PI * 0.22, -side * 0.2, 0);
      pivot.add(seg1, tip);
      this.thoraxGroup.add(pivot);
    };
    buildPalp(this.leftPalpPivot, -1);
    buildPalp(this.rightPalpPivot, 1);

    // 2. LARGE BULBOUS ABDOMEN WITH PURPLE/BLUE HIGHLIGHTS & SPINNERETS
    this.abdomenGroup.position.set(0, 0.46, -1.72);
    this.bodyRig.add(this.abdomenGroup);

    const abdomenGeo = new THREE.SphereGeometry(1.78, 32, 24);
    const abdomenMesh = new THREE.Mesh(abdomenGeo, this.chitinMat);
    abdomenMesh.scale.set(1.06, 0.94, 1.38);
    abdomenMesh.castShadow = true;
    abdomenMesh.receiveShadow = true;
    this.abdomenGroup.add(abdomenMesh);

    // Glowing violet dorsal markings & cyan-blue ridge accents on abdomen
    const ridgeGeo = new THREE.TorusGeometry(1.52, 0.11, 6, 20, Math.PI * 0.72);
    for (let i = 0; i < 3; i++) {
      const ridge = new THREE.Mesh(
        ridgeGeo,
        i === 1 ? blueHighlightMat : this.accentMat,
      );
      ridge.position.set(0, 0.16 - i * 0.08, 0.75 - i * 0.78);
      ridge.rotation.z = Math.PI * 0.14;
      ridge.scale.set(0.92 - i * 0.12, 0.95 - i * 0.1, 1.0);
      this.abdomenGroup.add(ridge);
    }

    // Twin rear web spinnerets
    const spinneretGeo = new THREE.ConeGeometry(0.18, 0.62, 8);
    spinneretGeo.rotateX(-Math.PI * 0.5);
    [-0.36, 0.36].forEach((sx) => {
      const sp = new THREE.Mesh(spinneretGeo, legMat);
      sp.position.set(sx, -0.22, -2.42);
      this.abdomenGroup.add(sp);
    });

    // 3. EIGHT LONG ARTICULATED 3-SEGMENT SPIDER LEGS (4 left, 4 right)
    const femurLen = 2.55;
    const tibiaLen = 2.65;
    const tarsusLen = 1.95;

    const femurGeo = new THREE.CylinderGeometry(0.14, 0.23, femurLen, 10);
    femurGeo.translate(0, femurLen * 0.5, 0);
    const tibiaGeo = new THREE.CylinderGeometry(0.09, 0.15, tibiaLen, 10);
    tibiaGeo.translate(0, -tibiaLen * 0.5, 0);
    const tarsusGeo = new THREE.ConeGeometry(0.11, tarsusLen, 7);
    tarsusGeo.rotateX(Math.PI);
    tarsusGeo.translate(0, -tarsusLen * 0.5, 0);
    const jointGeo = new THREE.SphereGeometry(0.22, 12, 10);

    const legYawTable = [0.68, 0.22, -0.26, -0.78]; // Front to rear spread angles
    const legZTable = [1.05, 0.52, -0.02, -0.56];
    const legLenScale = [1.12, 1.0, 0.98, 1.15];

    ([-1, 1] as const).forEach((side) => {
      for (let idx = 0; idx < 4; idx++) {
        const lenScale = legLenScale[idx];
        const hipPivot = new THREE.Group();
        hipPivot.position.set(side * 0.92, -0.06, legZTable[idx]);
        this.bodyRig.add(hipPivot);

        const femur = new THREE.Mesh(femurGeo, legMat);
        femur.scale.set(1, lenScale, 1);
        femur.castShadow = true;
        hipPivot.add(femur);

        const kneeJoint = new THREE.Mesh(jointGeo, this.accentMat);
        kneeJoint.position.set(0, femurLen * lenScale, 0);
        hipPivot.add(kneeJoint);

        const kneePivot = new THREE.Group();
        kneePivot.position.set(0, femurLen * lenScale, 0);
        hipPivot.add(kneePivot);

        const tibia = new THREE.Mesh(tibiaGeo, legMat);
        tibia.scale.set(1, lenScale, 1);
        tibia.castShadow = true;
        kneePivot.add(tibia);

        const ankleJoint = new THREE.Mesh(jointGeo, legMat);
        ankleJoint.scale.setScalar(0.75);
        ankleJoint.position.set(0, -tibiaLen * lenScale, 0);
        kneePivot.add(ankleJoint);

        const anklePivot = new THREE.Group();
        anklePivot.position.set(0, -tibiaLen * lenScale, 0);
        kneePivot.add(anklePivot);

        const tarsus = new THREE.Mesh(tarsusGeo, this.chitinMat);
        tarsus.scale.set(1, lenScale, 1);
        tarsus.castShadow = true;
        anklePivot.add(tarsus);

        // Alternating tetrapod gait phase: (side === 1) ^ (idx % 2 === 0)
        const phaseOffset =
          (side === 1 ? idx % 2 === 0 : idx % 2 === 1) ? 0 : Math.PI;

        this.legs.push({
          side,
          index: idx,
          hipPivot,
          kneePivot,
          anklePivot,
          baseYaw: side * legYawTable[idx],
          phaseOffset: phaseOffset + idx * 0.25,
        });
      }
    });

    // 4. BOSS LIGHTING & SUBTLE PURPLE-WHITE WEB MIST PARTICLES
    this.auraLight = new THREE.PointLight(0x765589, 4.5, 12, 1.8);
    this.auraLight.position.set(0, 2.8, -0.5);
    this.root.add(this.auraLight);

    this.mouthLight = new THREE.PointLight(0x9b3d46, 1.5, 5.5, 1.8);
    this.mouthLight.position.set(0, 0.0, 1.8);
    this.thoraxGroup.add(this.mouthLight);

    const pCount = 34;
    const pPositions = new Float32Array(pCount * 3);
    this.mistPhases = new Float32Array(pCount);
    for (let i = 0; i < pCount; i++) {
      this.mistPhases[i] = Math.random();
      pPositions[i * 3] = (Math.random() - 0.5) * 4;
      pPositions[i * 3 + 1] = 0.6 + Math.random() * 2.5;
      pPositions[i * 3 + 2] = (Math.random() - 0.5) * 4;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0xd8b4fe,
      map: textures.particleGlow,
      size: 0.5,
      transparent: true,
      opacity: 0.38,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    this.webMistParticles = new THREE.Points(pGeo, pMat);
    this.webMistParticles.frustumCulled = false;
    this.root.add(this.webMistParticles);

    // Grounded contact shadow beneath the Giant Spider
    const shadowGeo = new THREE.PlaneGeometry(7.8, 7.8);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.y = 0.05;
    this.root.add(shadow);

    this.disposables.push(
      this.chitinMat,
      legMat,
      this.accentMat,
      blueHighlightMat,
      this.eyeMat,
      this.fangTipMat,
      thoraxGeo,
      crestGeo,
      eyeGeo,
      eyeSocketGeo,
      cheliceraGeo,
      fangGeo,
      palpSegGeo,
      abdomenGeo,
      ridgeGeo,
      spinneretGeo,
      femurGeo,
      tibiaGeo,
      tarsusGeo,
      jointGeo,
      pGeo,
      pMat,
      shadowGeo,
      shadowMat,
    );
  }

  spawnAt(pos: THREE.Vector3): void {
    this.root.position.copy(pos);
    this.arenaCenter.set(pos.x, pos.y, pos.z + 2.5);
    this.health.reset();
    this.attacks.clearAll();
    this.aiState = 'IDLE';
    this.facingYaw = 0; // Face +Z toward Rimuru entering across the stone walkway
    this.phase = 1;
    this.introTriggered = false;
    this.introTimer = 0;
    this.activeAttack = null;
    this.lastAttack = null;
    this.attackTimer = 0;
    this.attackExecuted = false;
    this.attackCooldown = 1.15;
    this.damageFlashTimer = 0;
    this.deathProgress = 0;
    this.deathNotified = false;
    this.combatDisabled = false;
    this.poisonTimer = 0;
    this.poisonTickAccum = 0;
    this.slowTimer = 0;
    this.slowFactor = 1.0;
    this.moveSpeedCurrent = 0;
    this.rearUpAmount = 0;
    this.lungeOffset = 0;
    this.fangFlare = 0;
    this.root.visible = true;
    this.eyeMat.emissiveIntensity = 0.82;
    this.auraLight.color.setHex(0xa855f7);
    this.auraLight.intensity = 4.5;
    this.mouthLight.color.setHex(0xef4444);
    this.mouthLight.intensity = 1.5;
    (this.webMistParticles.material as THREE.PointsMaterial).opacity = 0.65;
    this.updateSpiderKinematics(0.016);
  }

  getPhase(): number {
    return this.phase;
  }

  isPoisoned(): boolean {
    return this.poisonTimer > 0 && !this.health.isDead();
  }

  isSlowed(): boolean {
    return this.slowTimer > 0 && !this.health.isDead();
  }

  isHealthBarVisible(): boolean {
    return this.introTriggered && !this.health.isDead();
  }

  applyPoison(dps: number, duration: number): void {
    if (this.health.isDead() || this.combatDisabled) return;
    this.poisonDps = Math.max(this.poisonDps, dps);
    this.poisonTimer = Math.max(this.poisonTimer, duration);
  }

  applySlow(duration: number, speedFactor: number): void {
    if (this.health.isDead() || this.combatDisabled) return;
    this.slowTimer = Math.max(this.slowTimer, duration);
    this.slowFactor = Math.min(
      this.slowFactor,
      THREE.MathUtils.clamp(speedFactor, 0.35, 0.9),
    );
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
      this.root.position.x + Math.sin(this.facingYaw) * (0.4 + this.lungeOffset * 0.45),
      this.root.position.y + 2.05,
      this.root.position.z + Math.cos(this.facingYaw) * (0.4 + this.lungeOffset * 0.45),
    );
  }

  getHealthBarWorldPos(out: THREE.Vector3): THREE.Vector3 {
    return out.set(
      this.root.position.x,
      this.root.position.y + 5.1,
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

    if (!this.introTriggered) {
      this.introTriggered = true;
      this.aiState = 'CHASE';
    }

    if (this.health.isDead()) {
      this.triggerDeath(audio);
    }

    return dealt;
  }

  private triggerDeath(audio: AudioManager): void {
    this.aiState = 'DEATH';
    this.deathProgress = 0;
    this.activeAttack = null;
    this.moveSpeedCurrent = 0;
    this.attacks.clearAll(); // Immediately remove all projectiles & telegraphs so zero post-death damage occurs
    audio.playSpiderScreech();
  }

  private turnToward(targetYaw: number, speed: number, delta: number): void {
    let diff = targetYaw - this.facingYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const effectiveSpeed = speed * (this.slowTimer > 0 ? this.slowFactor : 1.0);
    this.facingYaw += diff * (1 - Math.exp(-effectiveSpeed * delta));
  }

  private chooseNextAttack(distToPlayer: number): SpiderAttackType {
    const candidates: SpiderAttackType[] = [];

    if (distToPlayer <= 6.2) {
      candidates.push('VENOM_BITE', 'VENOM_BITE', 'WEB_PROJECTILE', 'POISON_SPIT');
    } else if (distToPlayer <= 12.5) {
      candidates.push('VENOM_BITE', 'WEB_PROJECTILE', 'POISON_SPIT');
    } else {
      candidates.push('WEB_PROJECTILE', 'WEB_PROJECTILE', 'POISON_SPIT', 'POISON_SPIT');
    }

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

    // Update active boss projectiles & shockwaves (cleared immediately upon death)
    this.attacks.update(
      delta,
      playerPos,
      playerDead,
      level,
      audio,
      (dmg, kb, isPoison) => callbacks.onPlayerDamaged(dmg, kb, isPoison),
      (dur, factor) => callbacks.onPlayerSlowed?.(dur, factor),
    );

    // Phase 2 aggressive escalation at <= 45% HP
    if (
      this.phase === 1 &&
      !this.health.isDead() &&
      this.health.hp <= this.health.maxHp * 0.45
    ) {
      this.phase = 2;
      audio.playSpiderScreech();
      this.auraLight.color.setHex(0xd946ef);
      this.auraLight.intensity = 7;
      callbacks.onPhaseChange?.(2);
      callbacks.onCameraShake?.(0.28);
    }

    // Process Poison Power DoT ticks if afflicted by Rimuru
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
            this.triggerDeath(audio);
          }
        }
      }
    }

    // Death curl animation & single reward callback
    if (this.aiState === 'DEATH') {
      this.deathProgress = Math.min(1, this.deathProgress + delta * 0.65);
      this.updateSpiderKinematics(delta);
      if (this.deathProgress >= 0.98 && !this.deathNotified) {
        this.deathNotified = true;
        callbacks.onDeathCompleted();
      }
      return;
    }

    this.root.position.y = level.getGroundHeight(
      this.root.position.x,
      this.root.position.z,
    );

    if (!aiActive || this.combatDisabled) {
      this.moveSpeedCurrent = THREE.MathUtils.damp(this.moveSpeedCurrent, 0, 8, delta);
      this.rearUpAmount = THREE.MathUtils.damp(this.rearUpAmount, 0, 8, delta);
      this.lungeOffset = THREE.MathUtils.damp(this.lungeOffset, 0, 8, delta);
      this.fangFlare = THREE.MathUtils.damp(this.fangFlare, 0, 8, delta);
      this.updateSpiderKinematics(delta);
      return;
    }

    _toPlayer.subVectors(playerPos, this.root.position);
    _toPlayer.y = 0;
    const distToPlayer = _toPlayer.length();
    const yawToPlayer = Math.atan2(_toPlayer.x, _toPlayer.z);

    // Trigger Boss Intro as Rimuru approaches the ancient web arena
    if (!this.introTriggered) {
      this.turnToward(yawToPlayer, 3.0, delta);
      if (!playerDead && (distToPlayer <= 24.0 || playerPos.z <= 9.0)) {
        this.introTriggered = true;
        this.aiState = 'INTRO';
        this.introTimer = 1.45;
        audio.playSpiderScreech();
        callbacks.onCameraShake?.(0.2);
      }
      this.updateSpiderKinematics(delta);
      return;
    }

    // Threatening front-leg rear-up intro
    if (this.aiState === 'INTRO') {
      this.introTimer -= delta;
      this.turnToward(yawToPlayer, 6.2, delta);
      this.rearUpAmount = THREE.MathUtils.damp(this.rearUpAmount, 1.0, 7, delta);
      this.fangFlare = THREE.MathUtils.damp(this.fangFlare, 1.0, 8, delta);
      if (this.introTimer <= 0) {
        this.aiState = 'CHASE';
        this.attackCooldown = 0.85;
      }
      this.updateSpiderKinematics(delta);
      return;
    }

    if (this.attackCooldown > 0) {
      this.attackCooldown = Math.max(0, this.attackCooldown - delta);
    }

    const isP2 = this.phase === 2;
    const dmgMult = isP2 ? 1.18 : 1.0;
    const slowMul = this.slowTimer > 0 ? this.slowFactor : 1.0;

    if (this.aiState === 'ATTACK' && this.activeAttack) {
      this.runActiveAttack(
        delta,
        playerPos,
        playerDead,
        yawToPlayer,
        dmgMult,
        isP2,
        slowMul,
        level,
        audio,
        callbacks,
      );
    } else {
      this.rearUpAmount = THREE.MathUtils.damp(this.rearUpAmount, 0, 8, delta);
      this.lungeOffset = THREE.MathUtils.damp(this.lungeOffset, 0, 8, delta);
      this.fangFlare = THREE.MathUtils.damp(this.fangFlare, isP2 ? 0.35 : 0.1, 7, delta);
      this.turnToward(yawToPlayer, isP2 ? 6.8 : 5.2, delta);

      let movingSpeed = 0;
      if (!playerDead) {
        const chaseSpeed = (isP2 ? 5.6 : 4.2) * slowMul;
        if (distToPlayer > 5.0) {
          const dirX = _toPlayer.x / Math.max(0.001, distToPlayer);
          const dirZ = _toPlayer.z / Math.max(0.001, distToPlayer);
          this.root.position.x += dirX * chaseSpeed * delta;
          this.root.position.z += dirZ * chaseSpeed * delta;
          movingSpeed = chaseSpeed;
        } else if (this.attackCooldown > 0.25) {
          // Subtle menacing sideways stalk during cooldown recovery
          const strafeSign = Math.sin(this.animTime * 0.7) >= 0 ? 1 : -1;
          const dirX = -(_toPlayer.z / Math.max(0.001, distToPlayer)) * strafeSign;
          const dirZ = (_toPlayer.x / Math.max(0.001, distToPlayer)) * strafeSign;
          const strafeSpeed = chaseSpeed * 0.45;
          this.root.position.x += dirX * strafeSpeed * delta;
          this.root.position.z += dirZ * strafeSpeed * delta;
          movingSpeed = strafeSpeed;
        }

        this.clampToArena(level);

        // Strictly cooldown-gated attack initiation
        if (this.attackCooldown <= 0 && distToPlayer <= 24.5) {
          this.activeAttack = this.chooseNextAttack(distToPlayer);
          this.aiState = 'ATTACK';
          this.attackTimer = 0;
          this.attackExecuted = false;
        }
      }
      this.moveSpeedCurrent = THREE.MathUtils.damp(
        this.moveSpeedCurrent,
        movingSpeed,
        10,
        delta,
      );
    }

    this.root.position.y = level.getGroundHeight(
      this.root.position.x,
      this.root.position.z,
    );
    this.updateSpiderKinematics(delta);
  }

  private clampToArena(level: LevelBase): void {
    const adx = this.root.position.x - this.arenaCenter.x;
    const adz = this.root.position.z - this.arenaCenter.z;
    const adist = Math.hypot(adx, adz);
    const maxRoam = 11.4;
    if (adist > maxRoam) {
      this.root.position.x = this.arenaCenter.x + (adx / adist) * maxRoam;
      this.root.position.z = this.arenaCenter.z + (adz / adist) * maxRoam;
    }
    level.resolveActorCollision(this.root.position, this.radius);
  }

  private runActiveAttack(
    delta: number,
    playerPos: THREE.Vector3,
    playerDead: boolean,
    yawToPlayer: number,
    dmgMult: number,
    isP2: boolean,
    slowMul: number,
    level: LevelBase,
    audio: AudioManager,
    callbacks: BossUpdateCallbacks,
  ): void {
    this.attackTimer += delta;

    switch (this.activeAttack) {
      case 'VENOM_BITE': {
        // 0..0.52s Preparation: rear front legs up, flare fangs, crimson telegraph
        if (this.attackTimer < 0.52) {
          this.turnToward(yawToPlayer, 9.5, delta);
          this.rearUpAmount = THREE.MathUtils.damp(this.rearUpAmount, 0.92, 10, delta);
          this.fangFlare = THREE.MathUtils.damp(this.fangFlare, 1.0, 12, delta);
          this.mouthLight.color.setHex(0xef4444);
          this.mouthLight.intensity = 5.5;

          const strikePreview = new THREE.Vector3(
            this.root.position.x + Math.sin(this.facingYaw) * 3.8,
            this.root.position.y,
            this.root.position.z + Math.cos(this.facingYaw) * 3.8,
          );
          this.attacks.showTelegraphRing(
            strikePreview,
            3.2,
            this.attackTimer / 0.52,
            0xef4444,
          );
          this.moveSpeedCurrent = THREE.MathUtils.damp(this.moveSpeedCurrent, 0, 10, delta);
        } else if (this.attackTimer < 0.84) {
          // Rapid forward lunge & crushing fang bite
          this.rearUpAmount = THREE.MathUtils.damp(this.rearUpAmount, -0.25, 18, delta);
          this.lungeOffset = THREE.MathUtils.damp(this.lungeOffset, 2.2, 18, delta);
          const lungeStep = (isP2 ? 9.5 : 7.6) * slowMul * delta;
          this.root.position.x += Math.sin(this.facingYaw) * lungeStep;
          this.root.position.z += Math.cos(this.facingYaw) * lungeStep;
          this.clampToArena(level);
          this.moveSpeedCurrent = 6.5;

          if (!this.attackExecuted && this.attackTimer >= 0.62) {
            this.attackExecuted = true;
            this.attacks.hideTelegraphRing();
            audio.playSpiderBite();

            const bitePoint = new THREE.Vector3(
              this.root.position.x + Math.sin(this.facingYaw) * 2.8,
              this.root.position.y,
              this.root.position.z + Math.cos(this.facingYaw) * 2.8,
            );
            this.attacks.spawnBiteImpact(bitePoint, 3.3, 0xef4444, 0xa855f7);
            callbacks.onCameraShake?.(0.22);

            if (!playerDead && playerPos.distanceTo(bitePoint) <= 3.5) {
              _knockDir
                .set(Math.sin(this.facingYaw), 0, Math.cos(this.facingYaw))
                .normalize();
              callbacks.onPlayerDamaged(
                Math.round(28 * dmgMult),
                _knockDir.clone(),
                false,
              );
            }
          }
        } else if (this.attackTimer >= 1.32) {
          this.finishAttack(isP2 ? 1.15 : 1.55);
        } else {
          this.rearUpAmount = THREE.MathUtils.damp(this.rearUpAmount, 0, 8, delta);
          this.lungeOffset = THREE.MathUtils.damp(this.lungeOffset, 0, 8, delta);
          this.fangFlare = THREE.MathUtils.damp(this.fangFlare, 0.15, 8, delta);
          this.moveSpeedCurrent = THREE.MathUtils.damp(this.moveSpeedCurrent, 0, 10, delta);
        }
        break;
      }

      case 'WEB_PROJECTILE': {
        // 0..0.54s Preparation: white-violet silk charge telegraph
        if (this.attackTimer < 0.54) {
          this.turnToward(yawToPlayer, 8.5, delta);
          this.rearUpAmount = THREE.MathUtils.damp(this.rearUpAmount, 0.42, 9, delta);
          this.fangFlare = THREE.MathUtils.damp(this.fangFlare, 0.78, 10, delta);
          this.mouthLight.color.setHex(0xd8b4fe);
          this.mouthLight.intensity = 5;
          this.attacks.showTelegraphRing(
            this.root.position,
            3.6,
            this.attackTimer / 0.54,
            0xc084fc,
          );
          this.moveSpeedCurrent = THREE.MathUtils.damp(this.moveSpeedCurrent, 0, 10, delta);
        } else if (!this.attackExecuted) {
          this.attackExecuted = true;
          this.attacks.hideTelegraphRing();
          this.lungeOffset = 0.75;
          audio.playWebShoot();

          this.thoraxGroup.getWorldPosition(_mouthWorldPos);
          const origin = _mouthWorldPos.clone().add(
            new THREE.Vector3(
              Math.sin(this.facingYaw) * 1.45,
              -0.1,
              Math.cos(this.facingYaw) * 1.45,
            ),
          );
          const speed = isP2 ? 20.5 : 17.5;
          const dmg = Math.round(22 * dmgMult);
          this.attacks.spawnWebProjectile(origin, playerPos, speed, dmg, 0);
          if (isP2) {
            this.attacks.spawnWebProjectile(origin, playerPos, speed * 0.94, dmg, 0.21);
            this.attacks.spawnWebProjectile(origin, playerPos, speed * 0.94, dmg, -0.21);
          }
        } else if (this.attackTimer >= 1.15) {
          this.finishAttack(isP2 ? 1.45 : 1.95);
        } else {
          this.rearUpAmount = THREE.MathUtils.damp(this.rearUpAmount, 0, 8, delta);
          this.lungeOffset = THREE.MathUtils.damp(this.lungeOffset, 0, 8, delta);
          this.fangFlare = THREE.MathUtils.damp(this.fangFlare, 0.15, 8, delta);
        }
        break;
      }

      case 'POISON_SPIT': {
        // 0..0.54s Preparation: bright emerald venom charge telegraph
        if (this.attackTimer < 0.54) {
          this.turnToward(yawToPlayer, 8.5, delta);
          this.rearUpAmount = THREE.MathUtils.damp(this.rearUpAmount, 0.55, 9, delta);
          this.fangFlare = THREE.MathUtils.damp(this.fangFlare, 0.92, 10, delta);
          this.mouthLight.color.setHex(0x22c55e);
          this.mouthLight.intensity = 5.5;
          this.attacks.showTelegraphRing(
            this.root.position,
            3.6,
            this.attackTimer / 0.54,
            0x22c55e,
          );
          this.moveSpeedCurrent = THREE.MathUtils.damp(this.moveSpeedCurrent, 0, 10, delta);
        } else if (!this.attackExecuted) {
          this.attackExecuted = true;
          this.attacks.hideTelegraphRing();
          this.lungeOffset = 0.7;
          audio.playPoisonSpit();

          this.thoraxGroup.getWorldPosition(_mouthWorldPos);
          const origin = _mouthWorldPos.clone().add(
            new THREE.Vector3(
              Math.sin(this.facingYaw) * 1.45,
              -0.1,
              Math.cos(this.facingYaw) * 1.45,
            ),
          );
          const speed = isP2 ? 21.0 : 18.0;
          const dmg = Math.round(26 * dmgMult);
          this.attacks.spawnPoisonSpit(origin, playerPos, speed, dmg, 0);
          if (isP2) {
            this.attacks.spawnPoisonSpit(origin, playerPos, speed * 0.94, dmg, 0.22);
            this.attacks.spawnPoisonSpit(origin, playerPos, speed * 0.94, dmg, -0.22);
          }
        } else if (this.attackTimer >= 1.15) {
          this.finishAttack(isP2 ? 1.35 : 1.85);
        } else {
          this.rearUpAmount = THREE.MathUtils.damp(this.rearUpAmount, 0, 8, delta);
          this.lungeOffset = THREE.MathUtils.damp(this.lungeOffset, 0, 8, delta);
          this.fangFlare = THREE.MathUtils.damp(this.fangFlare, 0.15, 8, delta);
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
    this.mouthLight.color.setHex(0xef4444);
    this.mouthLight.intensity = 1.5;
  }

  /**
   * Drives articulated 8-leg spider scuttling gait, body pitch/bob, fang flare,
   * threat rear-up, status glow tints, and inward leg-curling death collapse.
   */
  private updateSpiderKinematics(_delta: number): void {
    const t = this.animTime;
    const isP2 = this.phase === 2;
    const slowMul = this.slowTimer > 0 ? this.slowFactor : 1.0;
    const collapse =
      this.aiState === 'DEATH' ? 1 - Math.pow(1 - this.deathProgress, 3) : 0;

    this.root.rotation.y = this.facingYaw;

    // Carapace damage flash / Poisoned / Webbed emissive tint
    if (this.damageFlashTimer > 0) {
      const flash = Math.sin(this.damageFlashTimer * 55) > 0;
      this.chitinMat.emissive.setHex(flash ? 0xff4500 : 0x240b46);
      this.chitinMat.emissiveIntensity = flash ? 0.5 : 0.1;
    } else if (this.poisonTimer > 0) {
      this.chitinMat.emissive.setHex(0x16a34a);
      this.chitinMat.emissiveIntensity = 0.18 + Math.sin(t * 8) * 0.03;
    } else if (this.slowTimer > 0) {
      this.chitinMat.emissive.setHex(0xc084fc);
      this.chitinMat.emissiveIntensity = 0.18 + Math.sin(t * 9) * 0.03;
    } else {
      this.chitinMat.emissive.setHex(isP2 ? 0x4c1d95 : 0x240b46);
      this.chitinMat.emissiveIntensity = isP2 ? 0.2 : 0.1;
    }

    // Body rig bob, threat rear-up, forward lunge & death collapse onto floor
    const idleBob = Math.sin(t * (isP2 ? 4.0 : 2.8) * slowMul) * 0.1;
    const walkBob =
      Math.abs(Math.sin(t * 9.5 * slowMul)) *
      Math.min(0.2, this.moveSpeedCurrent * 0.032);

    this.bodyRig.position.y = THREE.MathUtils.lerp(
      2.02 + idleBob + walkBob + this.rearUpAmount * 0.72,
      0.72,
      collapse,
    );
    this.bodyRig.position.z = this.lungeOffset * (1 - collapse);
    this.bodyRig.rotation.x = THREE.MathUtils.lerp(
      -this.rearUpAmount * 0.46,
      0.16,
      collapse,
    );
    this.bodyRig.rotation.z = collapse * 0.22;

    // Breathing abdomen pulse
    const breath = 1 + Math.sin(t * 3.1) * 0.035 * (1 - collapse);
    this.abdomenGroup.scale.set(breath, 1 / Math.sqrt(breath), breath);
    this.abdomenGroup.rotation.x =
      0.1 + Math.sin(t * 2.4) * 0.04 + this.rearUpAmount * 0.18;

    // Animated fangs & pedipalps
    const fangSpread = (0.14 + this.fangFlare * 0.45 + Math.sin(t * 6) * 0.05) * (1 - collapse);
    this.leftFangPivot.rotation.z = -fangSpread;
    this.rightFangPivot.rotation.z = fangSpread;
    this.leftFangPivot.rotation.x = -this.fangFlare * 0.35;
    this.rightFangPivot.rotation.x = -this.fangFlare * 0.35;

    const palpWave = Math.sin(t * 5.2 * slowMul) * 0.15 * (1 - collapse);
    this.leftPalpPivot.rotation.x = -this.rearUpAmount * 0.5 + palpWave;
    this.rightPalpPivot.rotation.x = -this.rearUpAmount * 0.5 - palpWave;

    // 8 Articulated 3-Segment Legs (tetrapod scuttling, front rear-up, & death leg-curl)
    const walkFactor = Math.min(1, this.moveSpeedCurrent / 3.8);
    const gaitFreq = (isP2 ? 12.2 : 9.4) * slowMul;

    for (let i = 0; i < this.legs.length; i++) {
      const leg = this.legs[i];
      const wave = Math.sin(t * gaitFreq + leg.phaseOffset);
      const lift = Math.max(0, Math.cos(t * gaitFreq + leg.phaseOffset));

      // Front pair lifts dramatically off the floor when spider rears up for Intro or Venom Bite
      const frontLift = leg.index === 0 ? this.rearUpAmount * 0.72 : leg.index === 1 ? this.rearUpAmount * 0.26 : 0;

      // Hip sweep (Y) and elevation (Z)
      const strideYaw = wave * 0.28 * walkFactor * (1 - collapse);
      leg.hipPivot.rotation.y = leg.baseYaw + strideYaw;

      const baseHipTilt = -leg.side * 0.88; // Angles femur upward & outward from thorax
      const walkHipLift = leg.side * lift * 0.24 * walkFactor;
      const rearTilt = leg.side * frontLift * 0.78;
      const deathCurlHip = leg.side * collapse * 0.65;
      leg.hipPivot.rotation.z = baseHipTilt + walkHipLift + rearTilt + deathCurlHip;

      // Knee hinge (femur -> tibia arches cleanly back down toward arena stones)
      const baseKnee = leg.side * 0.42;
      const walkKnee = -leg.side * lift * 0.22 * walkFactor;
      const deathCurlKnee = -leg.side * collapse * 1.18;
      leg.kneePivot.rotation.z = baseKnee + walkKnee + deathCurlKnee;

      // Ankle hinge (tibia -> tarsus claw angles inward/downward, curling tightly on death)
      const baseAnkle = -leg.side * 0.28;
      const deathCurlAnkle = -leg.side * collapse * 1.05;
      leg.anklePivot.rotation.z = baseAnkle + deathCurlAnkle;
    }

    // Fade glowing crimson eyes, aura & web mist on death
    if (collapse > 0) {
      this.eyeMat.emissiveIntensity = THREE.MathUtils.lerp(0.82, 0, collapse);
      this.accentMat.emissiveIntensity = THREE.MathUtils.lerp(0.16, 0.04, collapse);
      this.auraLight.intensity = THREE.MathUtils.lerp(4.5, 0, collapse);
      this.mouthLight.intensity = THREE.MathUtils.lerp(1.5, 0, collapse);
      (this.webMistParticles.material as THREE.PointsMaterial).opacity = Math.max(
        0,
        (1 - collapse) * 0.38,
      );
    } else {
      this.auraLight.intensity =
        (isP2 ? 6.5 : 4.5) + Math.sin(t * 5.2) * 0.4;
    }

    // Animate subtle violet-white web energy drifting around spider abdomen & legs
    const posAttr = this.webMistParticles.geometry.attributes
      .position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < posAttr.count; i++) {
      const cyc = (t * (isP2 ? 0.9 : 0.65) + this.mistPhases[i]) % 1;
      const angle = i * 1.82 + t * 1.1;
      const r = 1.6 + (i % 4) * 0.65;
      arr[i * 3] = Math.cos(angle) * r;
      arr[i * 3 + 1] = 0.45 + cyc * 2.8;
      arr[i * 3 + 2] = Math.sin(angle) * r - 0.5;
    }
    posAttr.needsUpdate = true;
  }

  dispose(): void {
    this.attacks.dispose(this.scene);
    this.disposables.forEach((d) => d.dispose());
    this.disposables.length = 0;
  }
}
