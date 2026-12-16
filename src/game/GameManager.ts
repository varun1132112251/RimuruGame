import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { AssetLoader, type ProceduralTextureSet } from './AssetLoader';
import { AudioManager } from './AudioManager';
import { BlackSerpentBoss } from './BlackSerpentBoss';
import type { BossEntity } from './BossBase';
import { CameraController } from './CameraController';
import { EnemyAI } from './EnemyAI';
import { GiantSpiderBoss } from './GiantSpiderBoss';
import { LevelManager } from './LevelManager';
import { Level5DragonsTrial } from './levels/Level5DragonsTrial';
import { OrcLordBoss } from './OrcLordBoss';
import { PlayerAbilities } from './PlayerAbilities';
import { PlayerCombat } from './PlayerCombat';
import { PlayerController, type MovementInput } from './PlayerController';
import { PlayerHealth } from './PlayerHealth';
import { ThunderDragonBoss } from './ThunderDragonBoss';
import type {
  AbilityId,
  ActivePrimarySkill,
  FloatingDamageNumber,
  GameScreenState,
  GameSettings,
  GraphicsQuality,
  ProjectedEnemyHUD,
  UISnapshot,
} from './types';

const _projVec = new THREE.Vector3();
const _camAimDir = new THREE.Vector3();
const _doorCamPos = new THREE.Vector3();
const _doorCamLook = new THREE.Vector3();
const _bossHitCenter = new THREE.Vector3();
const _playerDamagePos = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Master GameManager orchestrating Three.js rendering, gameplay systems,
 * PC keyboard/mouse input, Level 1 & Level 2 transitions, Fire Power & Poison Power
 * progression, and UI state snapshots.
 */
export class GameManager {
  private readonly container: HTMLElement;
  private readonly onSnapshot: (snapshot: UISnapshot) => void;

  private renderer!: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private scene!: THREE.Scene;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private isSoftwareGl = false;

  private assetLoader!: AssetLoader;
  private textures!: ProceduralTextureSet;
  private audio!: AudioManager;
  private levelManager!: LevelManager;
  private cameraController!: CameraController;
  private playerHealth!: PlayerHealth;
  private playerAbilities!: PlayerAbilities;
  private playerController!: PlayerController;
  private playerCombat!: PlayerCombat;
  private activeBoss: BossEntity | null = null;

  private screen: GameScreenState = 'MAIN_MENU';
  private currentLevelId = 1;
  private levelCompletedOnce = false;
  private unlockedAbilityThisLevel: AbilityId | null = null;
  private freeRoamTestMode = false;
  private abilityUnlockAutoTimer = 0;
  private wasShieldActive = false;
  private doorOpenSfxTriggered = false;

  private settings: GameSettings = {
    musicVolume: 0.55,
    sfxVolume: 0.75,
    graphicsQuality: 'high',
  };

  private readonly input: MovementInput = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
    jumpPressed: false,
  };

  private pointerLocked = false;
  private expectingPointerUnlock = false;
  private isRightMouseDragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  private damageNumbers: FloatingDamageNumber[] = [];
  private nextDamageId = 1;
  private statusBanner: string | null = null;
  private statusBannerTimer = 0;
  private webglError: string | null = null;

  private frameId = 0;
  private lastTimeMs = 0;
  private gameElapsed = 0;
  private uiEmitAccum = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;

  constructor(container: HTMLElement, onSnapshot: (snapshot: UISnapshot) => void) {
    this.container = container;
    this.onSnapshot = onSnapshot;
    this.init();
  }

  private init(): void {
    this.isSoftwareGl = detectSoftwareWebGL();
    this.audio = new AudioManager();
    this.audio.setMusicVolume(this.settings.musicVolume);
    this.audio.setSfxVolume(this.settings.sfxVolume);

    this.playerHealth = new PlayerHealth(120, 60, 1);
    this.playerAbilities = new PlayerAbilities();
    this.playerAbilities.loadPersistedProgression();
    this.levelManager = new LevelManager();

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });

      const width = Math.max(1, this.container.clientWidth || window.innerWidth);
      const height = Math.max(1, this.container.clientHeight || window.innerHeight);

      this.renderer.setSize(width, height);
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.15;
      this.renderer.setPixelRatio(
        this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
      );
      this.renderer.shadowMap.enabled = !this.isSoftwareGl;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      this.renderer.domElement.style.display = 'block';
      this.renderer.domElement.style.width = '100%';
      this.renderer.domElement.style.height = '100%';
      this.container.appendChild(this.renderer.domElement);

      this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
      this.renderer.domElement.addEventListener(
        'webglcontextrestored',
        this.handleContextRestored,
      );

      this.scene = new THREE.Scene();

      // Studio environment map for PBR reflections on crystals, water & Rimuru
      try {
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        this.envRenderTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
        this.scene.environment = this.envRenderTarget.texture;
        pmrem.dispose();
      } catch {
        // Proceed gracefully if PMREM fails on constrained drivers
      }

      // Procedural PBR textures + GLTF AssetLoader
      this.assetLoader = new AssetLoader();
      this.textures = this.assetLoader.createProceduralTextures(
        this.renderer.capabilities.getMaxAnisotropy(),
      );

      // Initialize shared Player, Camera, and Combat systems
      this.cameraController = new CameraController(width / height);
      this.playerController = new PlayerController(this.textures);
      this.playerCombat = new PlayerCombat(this.scene, this.textures);
      this.scene.add(this.playerController.root);

      // Load Level 1 as default backdrop on launch (preserving Level 1 compatibility)
      this.loadAndSetupLevel(1);

      // Software renderers use direct rendering; post-processing adds costly
      // full-screen passes and may be unsupported by constrained drivers.
      if (!this.isSoftwareGl) {
        try {
          this.composer = new EffectComposer(this.renderer);
          this.composer.addPass(
            new RenderPass(this.scene, this.cameraController.camera),
          );
          this.bloomPass = new UnrealBloomPass(
            new THREE.Vector2(width, height),
            0.16,
            0.22,
            0.92,
          );
          this.composer.addPass(this.bloomPass);
          this.applyBloomQuality(this.settings.graphicsQuality);
        } catch {
          this.composer?.dispose();
          this.composer = null;
          this.bloomPass = null;
        }
      }

      if (!this.isSoftwareGl) {
        this.renderer.compile(this.scene, this.cameraController.camera);
      }

      // Render the initial menu scene immediately
      this.renderFrame();

      this.bindEvents();
      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => this.handleResize());
        this.resizeObserver.observe(this.container);
      }
      this.emitSnapshot();

      this.lastTimeMs = performance.now();
      this.scheduleNextFrame();
    } catch (err) {
      this.webglError =
        err instanceof Error
          ? `3D initialization failed: ${err.message}`
          : 'WebGL is unavailable in this browser environment.';
      this.emitSnapshot();
    }
  }

  /**
   * Loads a level scene cleanly, disposes the previous boss & level geometry,
   * configures Rimuru's level stats and abilities, and spawns player + boss.
   */
  private loadAndSetupLevel(levelId: number): boolean {
    const desc = this.levelManager.getDescriptor(levelId);
    if (!desc || !desc.implemented || !this.levelManager.isUnlocked(levelId)) {
      return false;
    }

    // 1. Dispose previous boss cleanly to prevent memory/scene leaks
    if (this.activeBoss) {
      this.scene.remove(this.activeBoss.root);
      this.activeBoss.dispose();
      this.activeBoss = null;
    }

    // 2. Clear active projectiles & VFX
    this.playerCombat.clearAll();

    // 3. Load level geometry & lighting
    const level = this.levelManager.loadLevel(
      levelId,
      this.scene,
      this.textures,
      this.isSoftwareGl,
    );
    if (!level) return false;

    level.setGraphicsQuality(this.settings.graphicsQuality, this.isSoftwareGl);
    this.currentLevelId = levelId;
    this.levelCompletedOnce = false;
    this.unlockedAbilityThisLevel = null;
    this.freeRoamTestMode = false;
    this.wasShieldActive = false;

    // 4. Configure player stats (Lv.1 = 120/60, Lv.2 = 150/80, Lv.3 = 180/100, Lv.4 = 220/120, Lv.5 = 280/150)
    this.playerHealth.configureForLevel(
      desc.playerLevel,
      desc.playerMaxHp,
      desc.playerMaxMp,
    );

    // 5. Make only previously acquired powers available in this level.
    if (levelId === 1) {
      this.playerAbilities.configureForLevel1Start();
    } else if (levelId === 2) {
      this.playerAbilities.configureForLevel2Start();
    } else if (levelId === 3) {
      this.playerAbilities.configureForLevel3Start();
    } else if (levelId === 4) {
      this.playerAbilities.configureForLevel4Start();
    } else if (levelId === 5) {
      this.playerAbilities.configureForLevel5Start();
    }

    // 6. Instantiate appropriate boss via unified BossEntity interface
    if (levelId === 1) {
      this.activeBoss = new EnemyAI(this.textures, 150);
    } else if (levelId === 2) {
      this.activeBoss = new BlackSerpentBoss(this.scene, this.textures, 1200);
    } else if (levelId === 3) {
      this.activeBoss = new GiantSpiderBoss(this.scene, this.textures, 1800);
    } else if (levelId === 4) {
      this.activeBoss = new OrcLordBoss(this.scene, this.textures, 2400);
    } else if (levelId === 5) {
      this.activeBoss = new ThunderDragonBoss(this.scene, this.textures, 3600);
    }

    if (this.activeBoss) {
      this.scene.add(this.activeBoss.root);
    }

    this.resetCurrentLevelEntities();

    if (!this.isSoftwareGl && this.renderer) {
      this.renderer.compile(this.scene, this.cameraController.camera);
    }

    return true;
  }

  private resetCurrentLevelEntities(): void {
    const level = this.levelManager.getActiveLevel();
    if (!level) return;

    if (level instanceof Level5DragonsTrial) {
      level.resetDoor();
    }
    this.doorOpenSfxTriggered = false;
    this.playerHealth.restoreFull();
    this.playerAbilities.resetCooldownsOnly();
    this.playerCombat.clearAll();
    this.playerController.spawnAt(level.getPlayerSpawn());
    this.activeBoss?.spawnAt(level.getBossSpawn());
    this.cameraController.resetBehindPlayer(this.playerController.root.position);
    this.damageNumbers = [];
    this.statusBanner = null;
    this.statusBannerTimer = 0;
  }

  // --- Public UI Actions ---

  private startUnlockedLevel(levelId: number, banner?: string, bannerDuration = 3.5): void {
    this.audio.unlock();
    this.audio.playUIClick();
    if (!this.levelManager.isUnlocked(levelId)) {
      this.showBanner(`Level ${levelId} is locked. Defeat the previous level's boss first.`, 3);
      this.emitSnapshot();
      return;
    }
    if (!this.loadAndSetupLevel(levelId)) {
      this.showBanner(`Unable to load Level ${levelId}.`, 3);
      this.emitSnapshot();
      return;
    }
    this.screen = 'PLAYING';
    this.audio.setPaused(false);
    if (banner) this.showBanner(banner, bannerDuration);
    this.requestCanvasPointerLock();
    this.emitSnapshot();
  }

  public startNewLevel1(): void {
    this.startUnlockedLevel(1);
  }

  public startNewGame(): void {
    this.audio.unlock();
    this.audio.playUIClick();
    this.clearMovementInputs();
    this.releasePointerLockSafely();
    this.levelManager.resetProgression();
    this.playerAbilities.resetProgression();

    if (!this.loadAndSetupLevel(1)) {
      this.showBanner('Unable to start a new adventure.', 3);
      this.emitSnapshot();
      return;
    }

    this.screen = 'PLAYING';
    this.audio.setPaused(false);
    this.requestCanvasPointerLock();
    this.emitSnapshot();
  }

  /**
   * Starts Level 2 – Poison Serpent's Den with Lv.2 stats (150 HP / 80 MP),
   * Fire Power already acquired, and Poison Power locked until Black Serpent is defeated.
   */
  public startNewLevel2(): void {
    this.startUnlockedLevel(
      2,
      "Level 2: Poison Serpent's Den — Fire Power ready (Q)!",
      3.4,
    );
  }

  /**
   * Starts Level 3 – Spider's Lair with Lv.3 stats (180 HP / 100 MP),
   * Fire Power (Q) and Poison Power (E) retained, and Web Shooter (R) locked until Giant Spider is defeated.
   */
  public startNewLevel3(): void {
    this.startUnlockedLevel(
      3,
      "Level 3: Spider's Lair — Fire Power (Q) & Poison Power (E) ready!",
      3.5,
    );
  }

  /**
   * Starts Level 4 – Orc Lord's Domain with Lv.4 stats (220 HP / 120 MP),
   * Fire (Q), Poison (E), and Web Shooter (R) retained, and Shield Power (F) locked until Orc Lord is defeated.
   */
  public startNewLevel4(): void {
    this.startUnlockedLevel(
      4,
      "Level 4: Orc Lord's Domain — Fire (Q), Poison (E) & Web Shooter (R) ready!",
      3.6,
    );
  }

  /**
   * Starts Level 5 – The Dragon's Trial (Final Battle) with Lv.5 stats (280 HP / 150 MP)
   * and ALL FOUR acquired abilities unlocked from the start (Q Fire, E Poison, R Web, F Shield).
   */
  public startNewLevel5(): void {
    this.startUnlockedLevel(
      5,
      "Level 5: The Dragon's Trial — All four abilities ready (Q Fire · E Poison · R Web · F Shield)!",
      3.8,
    );
  }

  public activateShieldFromUI(): void {
    this.tryActivateShield();
  }

  public restartLevel(): void {
    this.audio.unlock();
    this.audio.playUIClick();
    if (!this.loadAndSetupLevel(this.currentLevelId)) {
      this.showBanner(`Level ${this.currentLevelId} is locked.`, 3);
      this.emitSnapshot();
      return;
    }
    this.screen = 'PLAYING';
    this.audio.setPaused(false);
    this.requestCanvasPointerLock();
    this.emitSnapshot();
  }

  /**
   * Replays the specified level while keeping all already-acquired abilities
   * (e.g., replay Level 1 or Level 2 with both Fire Power and Poison Power!).
   */
  public replayLevelKeepingAbilities(levelId?: number): void {
    this.audio.unlock();
    this.audio.playUIClick();
    const targetId = levelId ?? this.currentLevelId;
    if (!this.levelManager.isUnlocked(targetId)) {
      this.showBanner(`Level ${targetId} is locked. Defeat the previous level's boss first.`, 3);
      this.emitSnapshot();
      return;
    }
    if (!this.loadAndSetupLevel(targetId)) {
      this.showBanner(`Unable to load Level ${targetId}.`, 3);
      this.emitSnapshot();
      return;
    }
    this.screen = 'PLAYING';
    this.audio.setPaused(false);
    this.requestCanvasPointerLock();
    this.emitSnapshot();
  }

  public pauseGame(): void {
    if (this.screen !== 'PLAYING') return;
    this.audio.playUIClick();
    this.screen = 'PAUSED';
    this.clearMovementInputs();
    this.audio.setPaused(true);
    this.releasePointerLockSafely();
    this.emitSnapshot();
  }

  public resumeGame(): void {
    if (this.screen !== 'PAUSED') return;
    this.audio.unlock();
    this.audio.playUIClick();
    this.screen = 'PLAYING';
    this.audio.setPaused(false);
    this.requestCanvasPointerLock();
    this.emitSnapshot();
  }

  public leaveToMainMenu(): void {
    this.audio.playUIClick();
    this.screen = 'MAIN_MENU';
    this.freeRoamTestMode = false;
    this.clearMovementInputs();
    this.audio.setPaused(false);
    this.releasePointerLockSafely();
    this.resetCurrentLevelEntities();
    this.emitSnapshot();
  }

  public continueFromAbilityUnlock(): void {
    if (this.screen !== 'ABILITY_UNLOCK') return;
    this.audio.playUIClick();
    this.transitionToLevelCompleted();
  }

  public enterFreeRoamAbilityTest(): void {
    const reward: ActivePrimarySkill =
      this.playerAbilities.isUnlocked('web_shooter')
        ? 'web_shooter'
        : this.playerAbilities.isUnlocked('poison_power')
          ? 'poison_power'
          : this.playerAbilities.isUnlocked('fire_power')
            ? 'fire_power'
            : 'basic_attack';

    this.audio.unlock();
    this.audio.playUIClick();
    this.freeRoamTestMode = true;
    this.playerController.exitVictoryToIdle();
    this.playerAbilities.setActivePrimarySkill(reward);
    this.playerHealth.restoreFull();
    this.screen = 'PLAYING';
    this.audio.setPaused(false);
    this.showBanner(
      reward === 'web_shooter'
        ? 'Web Shooter selected — press R or Left Click to fire silk webs! (Q Fire · E Poison)'
        : reward === 'poison_power'
          ? 'Poison Power selected — press E or Left Click to launch poison orbs! (Q for Fireball)'
          : reward === 'fire_power'
            ? 'Fire Power selected — press Q or Left Click to launch fireballs!'
            : 'Basic Attack selected — left click to strike!',
      3.9,
    );
    this.requestCanvasPointerLock();
    this.emitSnapshot();
  }

  public openLevelCompletedSummary(): void {
    if (!this.levelCompletedOnce) return;
    this.audio.playUIClick();
    this.freeRoamTestMode = false;
    this.clearMovementInputs();
    this.releasePointerLockSafely();
    this.screen = 'LEVEL_COMPLETED';
    this.emitSnapshot();
  }

  /**
   * Advances to the next level through the real LevelManager loading architecture:
   * - Level 1 -> Level 2: Poison Serpent's Den (retaining Fire Power)
   * - Level 2 -> Level 3: Spider's Lair (retaining Fire + Poison Power)
   * - Level 3 -> Level 4: Orc Lord's Domain (retaining Fire + Poison + Web Shooter)
   * - Level 4 -> Level 5: The Dragon's Trial (retaining all 4 abilities: Q, E, R, F)
   */
  public goToNextLevel(): void {
    if (this.currentLevelId >= 5) return;

    this.audio.unlock();
    this.audio.playUIClick();
    const nextId = this.currentLevelId + 1;
    if (
      !this.levelManager.isCompleted(this.currentLevelId) ||
      !this.levelManager.isUnlocked(nextId)
    ) {
      this.showBanner('Defeat this level’s boss to unlock the next level.', 3);
      this.emitSnapshot();
      return;
    }
    const nextDesc = this.levelManager.getDescriptor(nextId);

    if (nextDesc?.implemented) {
      const loaded = this.loadAndSetupLevel(nextId);
      if (loaded) {
        this.screen = 'PLAYING';
        this.audio.setPaused(false);
        this.showBanner(
          nextId === 5
            ? `${nextDesc.name} — All four abilities carried over (Q Fire · E Poison · R Web · F Shield)!`
            : nextId === 4
              ? `${nextDesc.name} — Fire (Q), Poison (E) & Web Shooter (R) carried over!`
              : nextId === 3
                ? `${nextDesc.name} — Fire Power (Q) & Poison Power (E) carried over!`
                : `${nextDesc.name} — Fire Power carried over (Q)!`,
          3.8,
        );
        this.requestCanvasPointerLock();
        this.emitSnapshot();
        return;
      }
    }

    this.showBanner(
      nextDesc
        ? `${nextDesc.name} is not implemented yet — Level ${this.currentLevelId} progression & all acquired abilities are saved.`
        : 'All five trials completed — journey finished.',
      4.0,
    );
  }

  public selectSkill(skill: ActivePrimarySkill): void {
    if (skill === 'fire_power' && !this.playerAbilities.isUnlocked('fire_power')) {
      this.showBanner('Defeat the Fire Wolf to unlock Fire Power.', 2.2);
      return;
    }
    if (skill === 'poison_power' && !this.playerAbilities.isUnlocked('poison_power')) {
      this.showBanner('Defeat the Black Serpent to unlock Poison Power.', 2.2);
      return;
    }
    if (skill === 'web_shooter' && !this.playerAbilities.isUnlocked('web_shooter')) {
      this.showBanner('Defeat the Giant Spider to unlock Web Shooter.', 2.2);
      return;
    }
    this.audio.playUIClick();
    this.playerAbilities.setActivePrimarySkill(skill);
    this.emitSnapshot();
  }

  public updateSettings(partial: Partial<GameSettings>): void {
    this.settings = { ...this.settings, ...partial };
    if (partial.musicVolume !== undefined) {
      this.audio.setMusicVolume(partial.musicVolume);
    }
    if (partial.sfxVolume !== undefined) {
      this.audio.setSfxVolume(partial.sfxVolume);
    }
    if (partial.graphicsQuality !== undefined) {
      this.applyGraphicsQuality(partial.graphicsQuality);
    }
    this.emitSnapshot();
  }

  private applyGraphicsQuality(quality: GraphicsQuality): void {
    if (!this.renderer) return;
    const pixelRatio = this.isSoftwareGl
      ? 1
      : quality === 'low'
        ? 1
        : quality === 'medium'
          ? Math.min(window.devicePixelRatio, 1.5)
          : Math.min(window.devicePixelRatio, 2);

    this.renderer.setPixelRatio(pixelRatio);
    this.composer?.setPixelRatio(pixelRatio);
    this.applyBloomQuality(quality);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && quality !== 'low';
    this.levelManager.getActiveLevel()?.setGraphicsQuality(quality, this.isSoftwareGl);
  }

  private applyBloomQuality(quality: GraphicsQuality): void {
    if (!this.bloomPass) return;
    this.bloomPass.enabled = quality !== 'low' && !this.isSoftwareGl;
    if (quality === 'high') {
      this.bloomPass.strength = 0.16;
      this.bloomPass.radius = 0.22;
      this.bloomPass.threshold = 0.92;
    } else {
      this.bloomPass.strength = 0.08;
      this.bloomPass.radius = 0.16;
      this.bloomPass.threshold = 0.96;
    }
  }

  private renderFrame(): void {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.cameraController.camera);
  }

  private showBanner(msg: string, duration = 2.4): void {
    this.statusBanner = msg;
    this.statusBannerTimer = duration;
    this.emitSnapshot();
  }

  private transitionToLevelCompleted(): void {
    this.screen = 'LEVEL_COMPLETED';
    this.clearMovementInputs();
    this.releasePointerLockSafely();
    this.audio.playVictory();
    this.emitSnapshot();
  }

  private requestCanvasPointerLock(): void {
    try {
      const el = this.renderer?.domElement;
      if (el && document.pointerLockElement !== el && el.requestPointerLock) {
        const res = el.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            // Pointer lock may be blocked in embedded previews; drag-orbit fallback remains active
          });
        }
      }
    } catch {
      // Ignore safely
    }
  }

  private releasePointerLockSafely(): void {
    if (document.pointerLockElement === this.renderer?.domElement) {
      this.expectingPointerUnlock = true;
      try {
        document.exitPointerLock();
      } catch {
        this.expectingPointerUnlock = false;
      }
    }
  }

  private clearMovementInputs(): void {
    this.input.forward = false;
    this.input.backward = false;
    this.input.left = false;
    this.input.right = false;
    this.input.sprint = false;
    this.input.jumpPressed = false;
    this.isRightMouseDragging = false;
  }

  // --- Combat & Event Callbacks ---

  private handlePrimaryMouseAction(): void {
    if (this.screen !== 'PLAYING' || this.playerHealth.isDead()) return;

    const activeSkill = this.playerAbilities.getActivePrimarySkill();
    if (activeSkill === 'fire_power' && this.playerAbilities.isUnlocked('fire_power')) {
      this.tryCastFireball();
      return;
    }
    if (
      activeSkill === 'poison_power' &&
      this.playerAbilities.isUnlocked('poison_power')
    ) {
      this.tryCastPoisonOrb();
      return;
    }
    if (
      activeSkill === 'web_shooter' &&
      this.playerAbilities.isUnlocked('web_shooter')
    ) {
      this.tryCastWebShot();
      return;
    }

    this.playerCombat.performBasicAttack(
      this.playerController,
      this.playerAbilities,
      this.playerHealth,
      this.activeBoss,
      this.cameraController.yaw,
      this.audio,
      (damage, worldPos, damageType) => {
        this.spawnDamageNumber(damage, worldPos, false, damageType);
        this.cameraController.addShake(0.14);
      },
    );
  }

  private tryCastFireball(): void {
    if (this.screen !== 'PLAYING' || this.playerHealth.isDead()) return;

    this.cameraController.getAimDirection(_camAimDir);
    const result = this.playerCombat.launchFireball(
      this.playerController,
      this.playerAbilities,
      this.playerHealth,
      _camAimDir,
      this.audio,
    );

    if (result === 'locked') {
      this.showBanner('Fire Power is locked. Defeat the Fire Wolf first!', 2.2);
    } else if (result === 'no_mana') {
      this.showBanner('Insufficient MP for Fireball (15 MP required).', 1.8);
    } else if (result === 'launched') {
      this.cameraController.addShake(0.08);
    }
  }

  private tryCastPoisonOrb(): void {
    if (this.screen !== 'PLAYING' || this.playerHealth.isDead()) return;

    this.cameraController.getAimDirection(_camAimDir);
    const result = this.playerCombat.launchPoisonOrb(
      this.playerController,
      this.playerAbilities,
      this.playerHealth,
      _camAimDir,
      this.audio,
    );

    if (result === 'locked') {
      this.showBanner(
        'Poison Power is locked. Defeat the Black Serpent first!',
        2.2,
      );
    } else if (result === 'no_mana') {
      this.showBanner('Insufficient MP for Poison Power (18 MP required).', 1.8);
    } else if (result === 'launched') {
      this.cameraController.addShake(0.09);
    }
  }

  private tryCastWebShot(): void {
    if (this.screen !== 'PLAYING' || this.playerHealth.isDead()) return;

    this.cameraController.getAimDirection(_camAimDir);
    const result = this.playerCombat.launchWebShot(
      this.playerController,
      this.playerAbilities,
      this.playerHealth,
      _camAimDir,
      this.audio,
    );

    if (result === 'locked') {
      this.showBanner(
        'Web Shooter is locked. Defeat the Giant Spider first!',
        2.2,
      );
    } else if (result === 'no_mana') {
      this.showBanner('Insufficient MP for Web Shooter (16 MP required).', 1.8);
    } else if (result === 'launched') {
      this.cameraController.addShake(0.09);
    }
  }

  private tryActivateShield(): void {
    if (this.screen !== 'PLAYING' || this.playerHealth.isDead()) return;

    const sh = this.playerAbilities.getAbility('shield_skill');
    if (!sh.unlocked) {
      this.showBanner(
        'Shield Power is locked. Defeat the Orc Lord (Geld) first!',
        2.2,
      );
      return;
    }
    if (this.playerController.isShieldActive()) {
      this.showBanner('Shield Power barrier is already active!', 1.5);
      return;
    }
    if (sh.cooldownRemaining > 0) {
      this.showBanner(
        `Shield Power recharging (${sh.cooldownRemaining.toFixed(1)}s).`,
        1.4,
      );
      return;
    }
    if (!this.playerHealth.hasMana(sh.manaCost)) {
      this.showBanner(
        `Insufficient MP for Shield Power (${sh.manaCost} MP required).`,
        1.8,
      );
      return;
    }

    this.playerHealth.consumeMana(sh.manaCost);
    this.playerAbilities.triggerCooldown('shield_skill');
    this.playerController.activateShield(4.0);
    this.wasShieldActive = true;
    this.audio.playShieldActivate();
    this.showBanner('Shield Power active! 65% damage reduction (4s).', 2.2);
  }

  private handleBossDeathCompleted(): void {
    if (this.levelCompletedOnce) return;
    this.levelCompletedOnce = true;

    // LEVEL 5 FINAL BATTLE: Do NOT award a 5th ability or open ABILITY_UNLOCK.
    // Instead, stop combat, keep dragon inactive, and trigger the Ancient Door opening sequence.
    if (this.currentLevelId === 5) {
      this.unlockedAbilityThisLevel = null;
      this.activeBoss?.stopCombat();
      this.playerCombat.clearAll();
      this.levelManager.markCompleted(5);
      this.playerController.triggerVictoryReward('shield');
      this.clearMovementInputs();
      this.releasePointerLockSafely();
      this.statusBanner = null;
      this.statusBannerTimer = 0;

      const activeLevel = this.levelManager.getActiveLevel();
      if (activeLevel instanceof Level5DragonsTrial) {
        activeLevel.startDoorOpeningSequence();
        this.doorOpenSfxTriggered = false;
        this.audio.playDoorSealUnlock();
        this.screen = 'FINAL_DOOR_SEQUENCE';
        this.emitSnapshot();
        return;
      }

      this.screen = 'LEVEL_COMPLETED';
      this.audio.playFinalVictoryFanfare();
      this.emitSnapshot();
      return;
    }

    const desc = this.levelManager.getDescriptor(this.currentLevelId);
    const rewardAbility: AbilityId =
      desc?.rewardAbility ??
      (this.currentLevelId === 4
        ? 'shield_skill'
        : this.currentLevelId === 3
          ? 'web_shooter'
          : this.currentLevelId === 2
            ? 'poison_power'
            : 'fire_power');
    const rewardTheme: 'fire' | 'poison' | 'web' | 'shield' =
      rewardAbility === 'shield_skill'
        ? 'shield'
        : rewardAbility === 'web_shooter'
          ? 'web'
          : rewardAbility === 'poison_power'
            ? 'poison'
            : 'fire';

    this.unlockedAbilityThisLevel = rewardAbility;

    // 1. Stop boss combat & mark level completed
    this.activeBoss?.stopCombat();
    this.levelManager.markCompleted(this.currentLevelId);

    // 2. Unlock level reward ability & persist across levels
    this.playerAbilities.unlock(rewardAbility);

    // 3. Stream glowing boss energy orbs into Rimuru + trigger victory absorption animation
    if (this.activeBoss) {
      this.playerCombat.spawnEnergyAbsorptionStream(
        this.activeBoss.getHitCenter(_bossHitCenter),
        rewardTheme,
      );
    }
    this.playerController.triggerVictoryReward(rewardTheme);
    this.audio.playAbilityUnlock();

    // 4. Display Ability Unlock sequence (auto-advances to Level Completed screen)
    this.clearMovementInputs();
    this.releasePointerLockSafely();
    this.screen = 'ABILITY_UNLOCK';
    this.abilityUnlockAutoTimer = 4.8;
    this.emitSnapshot();
  }

  private spawnDamageNumber(
    value: number,
    worldPos: THREE.Vector3,
    isPlayerTarget: boolean,
    damageType: 'melee' | 'fire' | 'poison' | 'web' | 'shield',
  ): void {
    const projected = this.projectWorldToScreen(worldPos);
    if (!projected) return;
    this.damageNumbers.push({
      id: this.nextDamageId++,
      value,
      x: projected.x + (Math.random() - 0.5) * 30,
      y: projected.y - 16,
      isPlayerTarget,
      damageType,
      age: 0,
    });
  }

  private projectWorldToScreen(
    worldPos: THREE.Vector3,
  ): { x: number; y: number } | null {
    _projVec.copy(worldPos).project(this.cameraController.camera);
    if (_projVec.z > 1) return null;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    return {
      x: (_projVec.x * 0.5 + 0.5) * width,
      y: (-_projVec.y * 0.5 + 0.5) * height,
    };
  }

  // --- DOM Input Listeners ---

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mouseup', this.handleMouseUp);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    this.renderer.domElement.addEventListener('mousedown', this.handleCanvasMouseDown);
    this.renderer.domElement.addEventListener('contextmenu', this.handleContextMenu);
  }

  private unbindEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mouseup', this.handleMouseUp);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    if (this.renderer?.domElement) {
      this.renderer.domElement.removeEventListener('mousedown', this.handleCanvasMouseDown);
      this.renderer.domElement.removeEventListener('contextmenu', this.handleContextMenu);
      this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
      this.renderer.domElement.removeEventListener(
        'webglcontextrestored',
        this.handleContextRestored,
      );
    }
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.webglError = 'WebGL rendering context was interrupted.';
    this.emitSnapshot();
  };

  private handleContextRestored = (): void => {
    this.webglError = null;
    this.emitSnapshot();
  };

  private handleResize = (): void => {
    if (!this.renderer || !this.cameraController) return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.cameraController.resize(width, height);
    this.renderer.setSize(width, height);
    this.composer?.setSize(width, height);
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handlePointerLockChange = (): void => {
    const locked = document.pointerLockElement === this.renderer?.domElement;
    const wasLocked = this.pointerLocked;
    this.pointerLocked = locked;

    if (wasLocked && !locked) {
      if (this.expectingPointerUnlock) {
        this.expectingPointerUnlock = false;
      } else if (this.screen === 'PLAYING') {
        this.pauseGame();
        return;
      }
    }
    this.emitSnapshot();
  };

  private handleCanvasMouseDown = (e: MouseEvent): void => {
    if (this.screen !== 'PLAYING') return;
    this.audio.unlock();

    if (e.button === 0) {
      if (!this.pointerLocked) {
        this.requestCanvasPointerLock();
      }
      this.handlePrimaryMouseAction();
    } else if (e.button === 2) {
      this.isRightMouseDragging = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 2) {
      this.isRightMouseDragging = false;
    }
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.screen !== 'PLAYING') return;

    if (this.pointerLocked) {
      this.cameraController.rotateByMouse(e.movementX, e.movementY);
    } else if (this.isRightMouseDragging) {
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.cameraController.rotateByMouse(dx * 1.4, dy * 1.4);
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Escape') {
      if (this.screen === 'PLAYING') {
        this.pauseGame();
      } else if (this.screen === 'PAUSED') {
        this.resumeGame();
      }
      return;
    }

    if (this.screen !== 'PLAYING') return;
    this.audio.unlock();

    switch (e.code) {
      case 'KeyW':
        this.input.forward = true;
        break;
      case 'KeyS':
        this.input.backward = true;
        break;
      case 'KeyA':
        this.input.left = true;
        break;
      case 'KeyD':
        this.input.right = true;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.input.sprint = true;
        break;
      case 'Space':
        e.preventDefault();
        this.input.jumpPressed = true;
        break;
      case 'KeyQ':
        if (!e.repeat && this.playerAbilities.isUnlocked('fire_power')) {
          this.tryCastFireball();
        }
        break;
      case 'KeyE':
        if (!e.repeat && this.playerAbilities.isUnlocked('poison_power')) {
          this.tryCastPoisonOrb();
        }
        break;
      case 'KeyR':
        if (!e.repeat && this.playerAbilities.isUnlocked('web_shooter')) {
          this.tryCastWebShot();
        }
        break;
      case 'KeyF':
        if (!e.repeat && this.playerAbilities.isUnlocked('shield_skill')) {
          this.tryActivateShield();
        }
        break;
      case 'Digit1':
        this.selectSkill('basic_attack');
        break;
      case 'Digit2':
        if (this.playerAbilities.isUnlocked('fire_power')) {
          this.selectSkill('fire_power');
        }
        break;
      case 'Digit3':
        if (this.playerAbilities.isUnlocked('poison_power')) {
          this.selectSkill('poison_power');
        }
        break;
      case 'Digit4':
        if (this.playerAbilities.isUnlocked('web_shooter')) {
          this.selectSkill('web_shooter');
        }
        break;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    switch (e.code) {
      case 'KeyW':
        this.input.forward = false;
        break;
      case 'KeyS':
        this.input.backward = false;
        break;
      case 'KeyA':
        this.input.left = false;
        break;
      case 'KeyD':
        this.input.right = false;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.input.sprint = false;
        break;
      case 'Space':
        this.input.jumpPressed = false;
        break;
    }
  };

  // --- Frame Loop (with Software-WebGL fence pacing) ---

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (this.disposed) return;

    const nowMs = performance.now();
    const rawDelta = (nowMs - this.lastTimeMs) / 1000;
    this.lastTimeMs = nowMs;
    const delta = Math.min(0.05, Math.max(0.001, rawDelta));

    const level = this.levelManager.getActiveLevel();
    if (level) {
      this.updateSimulation(delta, level);
      this.renderFrame();
    }

    this.scheduleNextFrame();
  }

  private updateSimulation(
    delta: number,
    level: ReturnType<LevelManager['getActiveLevel']>,
  ): void {
    if (!level) return;

    // Pause freezes all simulation timers, movement, AI, combat, and particles
    if (this.screen === 'PAUSED' || this.screen === 'LEVEL_TRANSITION') {
      return;
    }

    this.gameElapsed += delta;

    // Status banner fade timer
    if (this.statusBannerTimer > 0) {
      this.statusBannerTimer -= delta;
      if (this.statusBannerTimer <= 0) {
        this.statusBanner = null;
        this.emitSnapshot();
      }
    }

    // Auto-advance from ABILITY_UNLOCK celebration to LEVEL_COMPLETED screen
    if (this.screen === 'ABILITY_UNLOCK') {
      this.abilityUnlockAutoTimer -= delta;
      if (this.abilityUnlockAutoTimer <= 0) {
        this.transitionToLevelCompleted();
      }
    }

    const isPlaying = this.screen === 'PLAYING';
    const isMenu = this.screen === 'MAIN_MENU';

    // Update environment animations (waterfalls, water ripples, crystals, arcane sigil, poison mist)
    level.update(delta, this.gameElapsed);

    // Update spatial audio (waterfall proximity + ambient crystal chimes)
    const distToWaterfall = this.playerController.root.position.distanceTo(
      level.getWaterfallPosition(),
    );
    this.audio.update(delta, distToWaterfall);

    // Update player health/mana & ability cooldowns
    if (isPlaying) {
      this.playerHealth.update(delta);
      this.playerAbilities.update(delta);
    }

    // Update Rimuru movement & animation
    this.playerController.update(
      delta,
      this.input,
      this.cameraController.yaw,
      level,
      this.audio,
      isPlaying,
    );
    this.input.jumpPressed = false;

    // Trigger clean Shield deactivation SFX when the 4s barrier expires
    if (this.wasShieldActive && !this.playerController.isShieldActive()) {
      this.wasShieldActive = false;
      if (!this.playerHealth.isDead()) {
        this.audio.playShieldDeactivate();
      }
    }

    // Update Active Boss (Fire Wolf L1, Black Serpent L2, Giant Spider L3, Orc Lord L4)
    this.activeBoss?.update(
      delta,
      this.playerController.root.position,
      this.playerHealth.isDead(),
      level,
      this.audio,
      isPlaying && !this.freeRoamTestMode,
      {
        onPlayerDamaged: (damage, knockbackDir, isPoison) => {
          const shieldActive = this.playerController.isShieldActive();
          const effectiveDamage = shieldActive
            ? Math.max(1, Math.round(damage * 0.35))
            : damage;
          const effectiveKnockback = shieldActive
            ? knockbackDir.clone().multiplyScalar(0.45)
            : knockbackDir;

          if (this.playerHealth.takeDamage(effectiveDamage)) {
            if (shieldActive) {
              this.audio.playShieldImpact();
              this.playerController.triggerShieldImpactFlash();
              this.cameraController.addShake(0.11);
            } else {
              this.audio.playPlayerDamage();
              this.cameraController.addShake(isPoison ? 0.16 : 0.24);
            }
            this.playerController.triggerDamage(effectiveKnockback);
            _playerDamagePos.copy(this.playerController.root.position);
            _playerDamagePos.y += 1.2;
            this.spawnDamageNumber(
              effectiveDamage,
              _playerDamagePos,
              true,
              shieldActive ? 'shield' : isPoison ? 'poison' : 'melee',
            );
            if (this.playerHealth.isDead()) {
              this.playerController.triggerDeath();
              this.clearMovementInputs();
              this.releasePointerLockSafely();
              this.screen = 'GAME_OVER';
              this.emitSnapshot();
            }
          }
        },
        onPlayerSlowed: (duration, speedFactor) => {
          this.playerController.applySlow(duration, speedFactor);
          this.showBanner('Webbed! Movement temporarily slowed.', 2.0);
        },
        onPoisonTickDealt: (damage, worldPos) => {
          this.spawnDamageNumber(damage, worldPos, false, 'poison');
        },
        onPhaseChange: (phase) => {
          const bossTitle = this.activeBoss?.name ?? 'Boss';
          if (phase === 2) {
            const label = this.activeBoss?.getPhaseLabel?.() ?? 'Enraged';
            this.showBanner(`${bossTitle} enters Phase 2 — ${label}!`, 3.2);
          } else if (phase === 3) {
            const label = this.activeBoss?.getPhaseLabel?.() ?? 'Storm Apocalypse';
            this.showBanner(`${bossTitle} enters Phase 3 — ${label}!`, 3.6);
          }
        },
        onStormDarkening: (amount) => {
          if (level instanceof Level5DragonsTrial) {
            level.setStormDarkening(amount);
          }
        },
        onCameraShake: (amount) => {
          this.cameraController.addShake(amount);
        },
        onDeathCompleted: () => this.handleBossDeathCompleted(),
      },
    );

    // Update melee slashes, fireballs, poison orbs, explosions, and absorption stream
    this.playerCombat.update(
      delta,
      level,
      this.activeBoss,
      this.playerController.root.position,
      this.audio,
      (damage, worldPos, damageType) => {
        this.spawnDamageNumber(damage, worldPos, false, damageType);
        this.cameraController.addShake(damageType === 'melee' ? 0.14 : 0.22);
      },
      () => {
        this.cameraController.addShake(0.18);
      },
    );

    // Update floating damage numbers
    for (let i = this.damageNumbers.length - 1; i >= 0; i--) {
      const dn = this.damageNumbers[i];
      dn.age += delta;
      dn.y -= delta * 46;
      if (dn.age >= 0.85) {
        this.damageNumbers.splice(i, 1);
      }
    }

    // Update camera: cinematic Ancient Door framing during FINAL_DOOR_SEQUENCE, otherwise normal third-person follow
    if (
      this.screen === 'FINAL_DOOR_SEQUENCE' &&
      level instanceof Level5DragonsTrial
    ) {
      if (
        !this.doorOpenSfxTriggered &&
        level.getDoorSequenceCaption().includes('OPENING')
      ) {
        this.doorOpenSfxTriggered = true;
        this.audio.playAncientDoorOpen();
        this.cameraController.addShake(0.16);
      }
      this.cameraController.updateCinematicLookAt(
        delta,
        level.getDoorCameraPosition(_doorCamPos),
        level.getDoorCameraLookAt(_doorCamLook),
      );
      if (level.isDoorSequenceComplete()) {
        this.screen = 'LEVEL_COMPLETED';
        this.audio.playFinalVictoryFanfare();
        this.emitSnapshot();
      }
    } else {
      this.cameraController.update(
        delta,
        this.gameElapsed,
        this.playerController.root.position,
        level,
        isMenu,
      );
    }

    // Throttled HUD update (~20 Hz)
    this.uiEmitAccum += delta;
    if (this.uiEmitAccum >= 0.05) {
      this.uiEmitAccum = 0;
      this.emitSnapshot();
    }
  }

  private buildEnemyHudSnapshot(): ProjectedEnemyHUD | null {
    if (!this.activeBoss || this.activeBoss.health.isDead()) return null;
    if (this.screen !== 'PLAYING') return null;
    if (!this.activeBoss.isHealthBarVisible()) return null;

    const dist = this.activeBoss.root.position.distanceTo(
      this.playerController.root.position,
    );
    const maxHudDist =
      this.currentLevelId >= 5
        ? 58
        : this.currentLevelId >= 3
          ? 46
          : this.currentLevelId === 2
            ? 42
            : 34;
    if (dist > maxHudDist) return null;

    const worldPos = this.activeBoss.getHealthBarWorldPos(_projVec);
    const screenPos = this.projectWorldToScreen(worldPos);
    if (!screenPos && this.currentLevelId < 3) return null;

    return {
      visible: true,
      name: this.activeBoss.name,
      level: this.activeBoss.level,
      hp: Math.round(this.activeBoss.health.hp),
      maxHp: this.activeBoss.health.maxHp,
      phase: this.activeBoss.getPhase(),
      phaseLabel: this.activeBoss.getPhaseLabel?.(),
      isPoisoned: this.activeBoss.isPoisoned(),
      isSlowed: this.activeBoss.isSlowed?.() ?? false,
      state: this.activeBoss.aiState,
      screenX: screenPos?.x ?? 0,
      screenY: screenPos?.y ?? 0,
      distance: dist,
    };
  }

  private emitSnapshot(): void {
    const activeDesc = this.levelManager.getDescriptor(this.currentLevelId);
    const nextDesc = this.levelManager.getDescriptor(this.currentLevelId + 1);
    const activeLevel = this.levelManager.getActiveLevel();

    const objectiveCompleted = this.levelCompletedOnce;
    const objectiveText = objectiveCompleted
      ? this.currentLevelId === 5
        ? 'Veldora defeated — The Ancient Door has been opened!'
        : this.currentLevelId === 4
          ? 'Orc Lord (Geld) defeated — Shield Power acquired!'
          : this.currentLevelId === 3
            ? 'Giant Spider defeated — Web Shooter acquired!'
            : this.currentLevelId === 2
              ? 'Black Serpent defeated — Poison Power acquired!'
              : 'Fire Wolf defeated — Fire Power acquired!'
      : (activeDesc?.objective ?? 'Defeat the Fire Wolf.');

    this.onSnapshot({
      screen: this.screen,
      levelId: this.currentLevelId,
      levelTitle: activeDesc?.name ?? 'LEVEL 1: CAVE AWAKENING',
      levelShortTitle: activeDesc?.shortTitle ?? 'Cave Awakening',
      bossName: activeDesc?.bossName ?? 'Fire Wolf',
      objectiveText,
      objectiveCompleted,
      unlockedAbilityThisLevel: this.unlockedAbilityThisLevel,
      playerName: 'Rimuru (Slime)',
      playerLevel: this.playerHealth.level,
      hp: Math.round(this.playerHealth.hp),
      maxHp: this.playerHealth.maxHp,
      mp: Math.round(this.playerHealth.mp),
      maxMp: this.playerHealth.maxMp,
      playerSlowed: this.playerController.isSlowed(),
      shieldActive: this.playerController.isShieldActive(),
      shieldRemaining: this.playerController.getShieldRemaining(),
      shieldDuration: this.playerController.getShieldDuration(),
      activeSkill: this.playerAbilities.getActivePrimarySkill(),
      abilities: this.playerAbilities.getSnapshot(),
      enemyHud: this.buildEnemyHudSnapshot(),
      damageNumbers: this.damageNumbers.map((d) => ({ ...d })),
      pointerLocked: this.pointerLocked,
      canFreeRoamTest: this.freeRoamTestMode,
      settings: { ...this.settings },
      statusBanner: this.statusBanner,
      doorSequenceText:
        this.screen === 'FINAL_DOOR_SEQUENCE' &&
        activeLevel instanceof Level5DragonsTrial
          ? activeLevel.getDoorSequenceCaption()
          : null,
      nextLevelDescriptor: nextDesc,
      highestUnlockedLevel: this.levelManager.getHighestUnlockedLevel(),
      completedLevels: this.levelManager.getCompletedLevels(),
      webglError: this.webglError,
    });
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.unbindEvents();
    this.releasePointerLockSafely();

    this.playerCombat?.dispose();
    this.playerController?.dispose();
    if (this.activeBoss) {
      this.scene?.remove(this.activeBoss.root);
      this.activeBoss.dispose();
      this.activeBoss = null;
    }
    this.levelManager?.dispose(this.scene);
    this.assetLoader?.dispose();
    this.audio?.dispose();
    this.envRenderTarget?.dispose();
    this.composer?.dispose();
    this.composer = null;
    this.bloomPass = null;

    if (this.renderer) {
      this.renderer.dispose();
      if (this.renderer.domElement.parentNode === this.container) {
        this.container.removeChild(this.renderer.domElement);
      }
    }
  }
}
