import * as THREE from 'three';
import type { ProceduralTextureSet } from '../AssetLoader';
import type { GraphicsQuality, LevelDescriptor } from '../types';
import { LevelBase } from './LevelBase';

interface AnimatedWaterfall {
  material: THREE.MeshBasicMaterial;
  foam: THREE.Mesh;
  mist: THREE.Mesh;
  phase: number;
}

interface FloatingRunePillar {
  runeMat: THREE.MeshBasicMaterial;
  orb: THREE.Mesh;
  baseY: number;
  phase: number;
}

/**
 * LEVEL 5: THE DRAGON'S TRIAL — Sanctum of the Final Door
 * The grand culmination of the five-level underground crystal tunnel:
 * massive vaulted crystal cavern, ancient rune-inlaid stone causeway,
 * reflective underground water & twin waterfalls, volumetric light shafts,
 * spacious circular Dragon Sanctum arena, and the monumental Ancient Sealed
 * Stone Door behind Veldora that unlocks and swings open with radiant golden
 * and blue light ONLY after the Thunder Dragon is defeated.
 */
export class Level5DragonsTrial extends LevelBase {
  public readonly descriptor: LevelDescriptor = {
    id: 5,
    name: "LEVEL 5: THE DRAGON'S TRIAL",
    shortTitle: "The Dragon's Trial",
    subtitle: 'Sanctum of the Final Door',
    objective: 'Defeat Veldora (Thunder Dragon) and open the Ancient Door.',
    bossName: 'Veldora (Thunder Dragon)',
    implemented: true,
    rewardAbility: undefined,
    playerLevel: 5,
    playerMaxHp: 280,
    playerMaxMp: 150,
  };

  private readonly textures: ProceduralTextureSet;
  private readonly disposables: Array<
    THREE.BufferGeometry | THREE.Material | THREE.Texture
  > = [];

  private readonly waterfalls: AnimatedWaterfall[] = [];
  private readonly runePillars: FloatingRunePillar[] = [];

  // Lighting references (modulated cleanly during Storm Apocalypse & Door Opening)
  private sceneRef: THREE.Scene | null = null;
  private hemiLight: THREE.HemisphereLight | null = null;
  private keyDirLight: THREE.DirectionalLight | null = null;
  private sanctumFillLight: THREE.PointLight | null = null;
  private doorSealLight: THREE.PointLight | null = null;
  private portalLight: THREE.PointLight | null = null;

  private readonly baseFogColor = new THREE.Color(0x11100f);
  private readonly stormFogColor = new THREE.Color(0x080a10);
  private readonly victoryFogColor = new THREE.Color(0x211c19);
  private stormDarkening = 0;
  private targetStormDarkening = 0;

  // Arena & particle elements
  private arenaOuterRuneRing: THREE.Mesh | null = null;
  private arenaInnerRuneRing: THREE.Mesh | null = null;
  private dustPoints: THREE.Points | null = null;
  private portalSparkPoints: THREE.Points | null = null;
  private portalSparkMat: THREE.PointsMaterial | null = null;

  // Monumental Ancient Sealed Stone Door behind Veldora (z = -31.8)
  private leftDoorPivot: THREE.Group | null = null;
  private rightDoorPivot: THREE.Group | null = null;
  private doorSealOuter: THREE.Mesh | null = null;
  private doorSealInner: THREE.Mesh | null = null;
  private lockMechanismGroup: THREE.Group | null = null;
  private lockRingA: THREE.Mesh | null = null;
  private lockRingB: THREE.Mesh | null = null;
  private lockKeystone: THREE.Mesh | null = null;
  private doorRuneBlueMat: THREE.MeshBasicMaterial | null = null;
  private doorRuneGoldMat: THREE.MeshBasicMaterial | null = null;
  private portalBackdropMat: THREE.MeshBasicMaterial | null = null;
  private readonly portalLightBeams: THREE.Mesh[] = [];

  // Door opening cinematic state (strictly locked until Veldora is defeated!)
  private doorSequenceActive = false;
  private doorSequenceComplete = false;
  private doorSequenceTime = 0;
  private readonly doorSequenceDuration = 5.6;

  // Spatial layout (generous 18.0m circular boss sanctum)
  private readonly arenaCenter = new THREE.Vector3(0, 0.35, -11.5);
  private readonly arenaRadius = 18.0;
  private readonly entranceCenter = new THREE.Vector3(0, 0.08, 22.5);
  private readonly entranceRadius = 7.8;
  private readonly waterfallFocusPos = new THREE.Vector3(-20.2, 3.5, 2.0);
  private readonly doorWorldPos = new THREE.Vector3(0, 6.2, -31.8);

  constructor(textures: ProceduralTextureSet) {
    super();
    this.textures = textures;
  }

  build(scene: THREE.Scene, isSoftwareGl: boolean): void {
    this.sceneRef = scene;
    scene.background = new THREE.Color(0x0c0b0a);
    scene.fog = new THREE.FogExp2(0x11100f, 0.0145);

    this.buildLighting(isSoftwareGl);
    this.buildCavernShell();
    this.buildWaterAndWaterfalls();
    this.buildWalkableStoneSanctum();
    this.buildAncientRunePillars();
    this.buildAncientSealedDoor();
    this.buildCrystalsAndStalactites();
    this.buildRuinsBonesAndChains();
    this.buildLightShaftsAndParticles();

    this.resetDoor();
    scene.add(this.root);
  }

  private createSeededRandom(seedInit: number): () => number {
    let seed = seedInit;
    return () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
  }

  private buildLighting(isSoftwareGl: boolean): void {
    this.hemiLight = new THREE.HemisphereLight(0x77716a, 0x11100e, 0.46);
    this.root.add(this.hemiLight);

    this.keyDirLight = new THREE.DirectionalLight(0xa59886, 0.62);
    this.keyDirLight.position.set(12, 28, 12);
    this.keyDirLight.target.position.set(0, 0, -11.5);
    if (!isSoftwareGl) {
      this.keyDirLight.castShadow = true;
      this.keyDirLight.shadow.mapSize.set(2048, 2048);
      this.keyDirLight.shadow.camera.near = 2;
      this.keyDirLight.shadow.camera.far = 82;
      const d = 32;
      this.keyDirLight.shadow.camera.left = -d;
      this.keyDirLight.shadow.camera.right = d;
      this.keyDirLight.shadow.camera.top = d;
      this.keyDirLight.shadow.camera.bottom = -d;
      this.keyDirLight.shadow.bias = -0.0005;
    }
    this.root.add(this.keyDirLight, this.keyDirLight.target);

    // Cool cyan crystal fill at spawn so Rimuru looks crisp and radiant
    const spawnLight = new THREE.PointLight(0x9b7146, 1.8, 13, 1.8);
    spawnLight.position.set(-5.8, 3.8, 21.8);
    this.root.add(spawnLight);

    // Sanctum ambient arcane fill above the central arena
    this.sanctumFillLight = new THREE.PointLight(0x68627e, 2.4, 22, 1.8);
    this.sanctumFillLight.position.set(0, 12.5, -11.5);
    this.root.add(this.sanctumFillLight);

    // Subtle seal glow right in front of the Ancient Door
    this.doorSealLight = new THREE.PointLight(0x7b6848, 2.2, 14, 1.8);
    this.doorSealLight.position.set(0, 7.2, -28.2);
    this.root.add(this.doorSealLight);

    // Warm golden-blue portal radiance hidden behind the Ancient Door (swells on open!)
    this.portalLight = new THREE.PointLight(0xfde047, 0, 56, 1.25);
    this.portalLight.position.set(0, 7.5, -34.0);
    this.root.add(this.portalLight);
  }

  private buildCavernShell(): void {
    const caveMat = new THREE.MeshStandardMaterial({
      map: this.textures.rockAlbedo,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.78,
      color: 0x37332e,
      roughness: 0.97,
      metalness: 0.01,
      side: THREE.BackSide,
    });
    this.disposables.push(caveMat);

    // Grand vaulted crystal cavern shell spanning entrance to behind the Ancient Door
    const tunnelGeo = new THREE.CylinderGeometry(33.0, 34.0, 108, 28, 12, true);
    const posAttr = tunnelGeo.attributes.position;
    const rand = this.createSeededRandom(5501);
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      const vz = posAttr.getZ(i);
      const wave =
        Math.sin(vy * 0.14 + vx * 0.12) * 1.65 +
        Math.cos(vy * 0.1 - vz * 0.12) * 1.45 +
        (rand() - 0.5) * 0.9;
      const radialLen = Math.hypot(vx, vz) || 1;
      posAttr.setXYZ(
        i,
        vx + (vx / radialLen) * wave,
        vy,
        vz + (vz / radialLen) * wave,
      );
    }
    tunnelGeo.computeVertexNormals();
    tunnelGeo.rotateX(Math.PI / 2);
    this.disposables.push(tunnelGeo);

    const tunnel = new THREE.Mesh(tunnelGeo, caveMat);
    tunnel.position.set(0, 9.2, -5.5);
    tunnel.receiveShadow = true;
    this.root.add(tunnel);

    const cliffMat = new THREE.MeshStandardMaterial({
      map: this.textures.rockAlbedo,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.82,
      color: 0x302c27,
      roughness: 0.98,
      metalness: 0.01,
    });
    this.disposables.push(cliffMat);

    // Endcaps positioned well outside camera/door range
    const endRockGeo = new THREE.DodecahedronGeometry(30, 2);
    this.disposables.push(endRockGeo);

    const northCap = new THREE.Mesh(endRockGeo, cliffMat);
    northCap.scale.set(1.55, 1.05, 0.4);
    northCap.position.set(0, 12.0, -52.5);
    this.root.add(northCap);

    // South wall placed safely far behind spawn so third-person camera never clips
    const southCap = new THREE.Mesh(endRockGeo, cliffMat);
    southCap.scale.set(1.5, 0.95, 0.34);
    southCap.position.set(0, 10.8, 43.5);
    this.root.add(southCap);

    // Rugged rocky cliff buttresses flanking the subterranean sanctum
    const buttressGeo = new THREE.DodecahedronGeometry(5.2, 1);
    this.disposables.push(buttressGeo);
    const buttresses: Array<[number, number, number, number, number, number]> = [
      [-19.5, 3.8, 22.5, 1.6, 2.3, 1.5],
      [19.5, 3.8, 22.0, 1.6, 2.3, 1.5],
      [-23.5, 4.8, 8.5, 1.8, 2.8, 1.9],
      [23.5, 4.8, 8.5, 1.8, 2.8, 1.9],
      [-25.5, 5.4, -7.5, 2.0, 3.0, 2.0],
      [25.5, 5.4, -7.5, 2.0, 3.0, 2.0],
      [-24.2, 5.8, -24.5, 2.0, 3.2, 2.1],
      [24.2, 5.8, -24.5, 2.0, 3.2, 2.1],
    ];
    for (const [x, y, z, sx, sy, sz] of buttresses) {
      const m = new THREE.Mesh(buttressGeo, cliffMat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.rotation.set(rand() * 0.4, rand() * Math.PI, rand() * 0.3);
      m.receiveShadow = true;
      this.root.add(m);
    }
  }

  private buildWaterAndWaterfalls(): void {
    const waterGeo = new THREE.PlaneGeometry(66, 98, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x181c1a,
      emissive: 0x000000,
      emissiveIntensity: 0,
      bumpMap: this.textures.waterBump,
      bumpScale: 0.14,
      roughness: 0.42,
      metalness: 0.2,
      transparent: true,
      opacity: 0.9,
    });
    this.disposables.push(waterGeo, waterMat);

    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.set(0, -0.28, -4.0);
    water.receiveShadow = true;
    this.root.add(water);

    // Two shimmering cavern waterfalls flanking the sanctum approach
    const wfConfigs: Array<{ x: number; z: number; rotY: number; height: number; width: number }> = [
      { x: -20.2, z: 2.0, rotY: Math.PI * 0.42, height: 16.5, width: 4.2 },
      { x: 20.6, z: -18.5, rotY: -Math.PI * 0.44, height: 17.0, width: 4.0 },
    ];

    const foamGeo = new THREE.RingGeometry(0.95, 3.0, 24);
    foamGeo.rotateX(-Math.PI / 2);
    const mistGeo = new THREE.PlaneGeometry(6.0, 3.8);
    this.disposables.push(foamGeo, mistGeo);

    wfConfigs.forEach((cfg, idx) => {
      const wfGeo = new THREE.PlaneGeometry(cfg.width, cfg.height);
      const wfTex = this.textures.waterfallMap.clone();
      wfTex.needsUpdate = true;
      wfTex.wrapS = THREE.RepeatWrapping;
      wfTex.wrapT = THREE.RepeatWrapping;
      wfTex.repeat.set(1, 2.5);

      const wfMat = new THREE.MeshBasicMaterial({
        map: wfTex,
        color: 0x848a87,
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });
      this.disposables.push(wfGeo, wfTex, wfMat);

      const sheet = new THREE.Mesh(wfGeo, wfMat);
      sheet.position.set(cfg.x, cfg.height * 0.5 - 0.35, cfg.z);
      sheet.rotation.y = cfg.rotY;
      this.root.add(sheet);

      const foamMat = new THREE.MeshBasicMaterial({
        color: 0x9b9c93,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });
      const foam = new THREE.Mesh(foamGeo, foamMat);
      foam.position.set(cfg.x, -0.22, cfg.z);
      this.root.add(foam);

      const mistMat = new THREE.MeshBasicMaterial({
        map: this.textures.particleGlow,
        color: 0x79766d,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });
      const mist = new THREE.Mesh(mistGeo, mistMat);
      mist.position.set(cfg.x, 0.95, cfg.z);
      mist.rotation.y = cfg.rotY;
      this.root.add(mist);

      this.disposables.push(foamMat, mistMat);
      this.waterfalls.push({
        material: wfMat,
        foam,
        mist,
        phase: idx * 2.2,
      });
    });
  }

  private buildWalkableStoneSanctum(): void {
    const stoneFloorMat = new THREE.MeshStandardMaterial({
      map: this.textures.pathAlbedo,
      bumpMap: this.textures.pathBump,
      bumpScale: 0.52,
      color: 0x49443c,
      roughness: 0.97,
      metalness: 0.02,
    });
    const trimStoneMat = new THREE.MeshStandardMaterial({
      map: this.textures.rockAlbedo,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.64,
      color: 0x37322b,
      roughness: 0.97,
      metalness: 0.02,
    });
    const goldInlayMat = new THREE.MeshStandardMaterial({
      color: 0xd4a853,
      emissive: 0x92681a,
      emissiveIntensity: 0.08,
      roughness: 0.62,
      metalness: 0.55,
    });
    this.disposables.push(stoneFloorMat, trimStoneMat, goldInlayMat);

    // 1. Entrance landing platform (z = 22.5, r = 8.4)
    const entGeo = new THREE.CylinderGeometry(8.4, 9.6, 1.4, 32);
    this.disposables.push(entGeo);
    const entMesh = new THREE.Mesh(entGeo, stoneFloorMat);
    entMesh.position.set(0, -0.62, this.entranceCenter.z);
    entMesh.receiveShadow = true;
    this.root.add(entMesh);

    // 2. Ancient stone causeway leading into the Dragon Sanctum (z = 4.2..18.8)
    const bridgeGeo = new THREE.BoxGeometry(9.8, 1.5, 15.6);
    this.disposables.push(bridgeGeo);
    const bridgeMesh = new THREE.Mesh(bridgeGeo, stoneFloorMat);
    bridgeMesh.position.set(0, -0.53, 11.4);
    bridgeMesh.rotation.x = 0.017;
    bridgeMesh.receiveShadow = true;
    this.root.add(bridgeMesh);

    // Glowing cyan rune strip inlaid along center of the ancient stone pathway
    const pathStripGeo = new THREE.PlaneGeometry(0.45, 13.8);
    pathStripGeo.rotateX(-Math.PI / 2);
    const pathStripMat = new THREE.MeshBasicMaterial({
      color: 0x776248,
      transparent: true,
      opacity: 0.12,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    this.disposables.push(pathStripGeo, pathStripMat);
    const pathStrip = new THREE.Mesh(pathStripGeo, pathStripMat);
    pathStrip.position.set(0, 0.26, 11.4);
    pathStrip.rotation.x = 0.017;
    this.root.add(pathStrip);

    // Side stone curbs lining the causeway
    const curbGeo = new THREE.BoxGeometry(0.85, 0.68, 14.2);
    this.disposables.push(curbGeo);
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(curbGeo, trimStoneMat);
      curb.position.set(side * 5.05, 0.36, 11.4);
      curb.castShadow = true;
      curb.receiveShadow = true;
      this.root.add(curb);
    }

    // 3. Grand Circular Final Boss Arena (center z = -11.5, radius 18.6m visual / 18.0m walkable)
    const arenaGeo = new THREE.CylinderGeometry(18.6, 20.2, 1.9, 52);
    this.disposables.push(arenaGeo);
    const arenaMesh = new THREE.Mesh(arenaGeo, stoneFloorMat);
    arenaMesh.position.set(this.arenaCenter.x, -0.6, this.arenaCenter.z);
    arenaMesh.receiveShadow = true;
    this.root.add(arenaMesh);

    // Elevated stepped stone bridge behind the arena connecting to the Ancient Door threshold
    const doorStepGeo = new THREE.BoxGeometry(15.5, 2.0, 5.2);
    this.disposables.push(doorStepGeo);
    const doorStep = new THREE.Mesh(doorStepGeo, trimStoneMat);
    doorStep.position.set(0, -0.45, -29.8);
    doorStep.receiveShadow = true;
    this.root.add(doorStep);

    // Ancient carved stone parapet blocks encircling the arena rim (open at south entry & north door)
    const rimSegGeo = new THREE.BoxGeometry(3.4, 1.15, 1.15);
    this.disposables.push(rimSegGeo);
    const rimCount = 28;
    for (let i = 0; i < rimCount; i++) {
      const angle = (i / rimCount) * Math.PI * 2;
      const fromSouth = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
      const fromNorth = Math.abs(Math.atan2(Math.sin(angle - Math.PI), Math.cos(angle - Math.PI)));
      if (fromSouth < 0.32 || fromNorth < 0.42) continue;

      const rx = Math.sin(angle) * 18.1;
      const rz = this.arenaCenter.z + Math.cos(angle) * 18.1;
      const block = new THREE.Mesh(rimSegGeo, trimStoneMat);
      block.position.set(rx, 0.65 + (i % 3 === 0 ? 0.25 : 0), rz);
      block.rotation.y = angle;
      block.scale.y = i % 4 === 1 ? 0.72 : 1.0;
      block.castShadow = true;
      block.receiveShadow = true;
      this.root.add(block);
    }

    // Glowing arcane Sanctum floor rings inlaid into the boss arena
    const outerTex = this.createSanctumRuneRingTexture('#38bdf8', '#fde047');
    this.disposables.push(outerTex);

    const outerRingGeo = new THREE.PlaneGeometry(31.0, 31.0);
    outerRingGeo.rotateX(-Math.PI / 2);
    const outerRingMat = new THREE.MeshBasicMaterial({
      map: outerTex,
      transparent: true,
      opacity: 0.1,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    this.disposables.push(outerRingGeo, outerRingMat);
    this.arenaOuterRuneRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    this.arenaOuterRuneRing.position.set(this.arenaCenter.x, 0.37, this.arenaCenter.z);
    this.root.add(this.arenaOuterRuneRing);

    const innerRingGeo = new THREE.RingGeometry(8.6, 9.1, 48);
    innerRingGeo.rotateX(-Math.PI / 2);
    const innerRingMat = new THREE.MeshBasicMaterial({
      color: 0x675648,
      transparent: true,
      opacity: 0.08,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    this.disposables.push(innerRingGeo, innerRingMat);
    this.arenaInnerRuneRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    this.arenaInnerRuneRing.position.set(this.arenaCenter.x, 0.38, this.arenaCenter.z);
    this.root.add(this.arenaInnerRuneRing);

    // Subtle inlaid golden ring framing the sanctum perimeter
    const goldRimGeo = new THREE.RingGeometry(15.2, 15.55, 56);
    goldRimGeo.rotateX(-Math.PI / 2);
    this.disposables.push(goldRimGeo);
    const goldRim = new THREE.Mesh(goldRimGeo, goldInlayMat);
    goldRim.position.set(this.arenaCenter.x, 0.375, this.arenaCenter.z);
    this.root.add(goldRim);
  }

  private buildAncientRunePillars(): void {
    const stoneMat = new THREE.MeshStandardMaterial({
      map: this.textures.rockAlbedo,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.66,
      color: 0x3b352d,
      roughness: 0.97,
      metalness: 0.02,
    });
    const goldTrimMat = new THREE.MeshStandardMaterial({
      color: 0x806747,
      roughness: 0.62,
      metalness: 0.5,
    });
    this.disposables.push(stoneMat, goldTrimMat);

    const baseGeo = new THREE.CylinderGeometry(1.32, 1.56, 1.1, 8);
    const shaftGeo = new THREE.CylinderGeometry(0.98, 1.14, 10.6, 8);
    const capGeo = new THREE.BoxGeometry(2.5, 0.85, 2.5);
    const goldBandGeo = new THREE.TorusGeometry(1.08, 0.1, 8, 16);
    goldBandGeo.rotateX(Math.PI / 2);
    const runeStripGeo = new THREE.BoxGeometry(0.2, 6.2, 0.08);
    const orbGeo = new THREE.OctahedronGeometry(0.46, 0);
    this.disposables.push(
      baseGeo,
      shaftGeo,
      capGeo,
      goldBandGeo,
      runeStripGeo,
      orbGeo,
    );

    // Four outer sanctum rune pillars placed along the wide rim so Rimuru has huge dodging room
    const pillarSpots: Array<[number, number]> = [
      [-14.2, -3.5],
      [14.2, -3.5],
      [-14.4, -20.2],
      [14.4, -20.2],
    ];

    pillarSpots.forEach(([px, pz], idx) => {
      const grp = new THREE.Group();
      grp.position.set(px, 0.35, pz);

      const base = new THREE.Mesh(baseGeo, stoneMat);
      base.position.y = 0.55;
      base.receiveShadow = true;

      const shaft = new THREE.Mesh(shaftGeo, stoneMat);
      shaft.position.y = 5.9;
      shaft.castShadow = true;
      shaft.receiveShadow = true;

      const cap = new THREE.Mesh(capGeo, stoneMat);
      cap.position.y = 11.4;

      const bandLow = new THREE.Mesh(goldBandGeo, goldTrimMat);
      bandLow.position.y = 2.4;
      const bandHigh = new THREE.Mesh(goldBandGeo, goldTrimMat);
      bandHigh.position.y = 9.4;

      const runeMat = new THREE.MeshBasicMaterial({
        color: idx % 2 === 0 ? 0x53647c : 0x8b7045,
        transparent: true,
        opacity: 0.28,
      });
      this.disposables.push(runeMat);

      for (let side = 0; side < 4; side++) {
        const a = (side / 4) * Math.PI * 2;
        const strip = new THREE.Mesh(runeStripGeo, runeMat);
        strip.position.set(Math.sin(a) * 1.06, 5.9, Math.cos(a) * 1.06);
        strip.rotation.y = a;
        grp.add(strip);
      }

      const orb = new THREE.Mesh(orbGeo, runeMat);
      orb.position.y = 12.6;
      grp.add(base, shaft, cap, bandLow, bandHigh, orb);

      this.root.add(grp);
      this.cameraOccluders.push(shaft);
      this.colliders.push({ x: px, z: pz, radius: 1.38 });
      this.runePillars.push({
        runeMat,
        orb,
        baseY: 12.6,
        phase: idx * 1.55,
      });
    });

    // Twin entrance gateway obelisks framing entry into the Dragon Sanctum (z = 5.2)
    for (const side of [-1, 1]) {
      const ob = new THREE.Group();
      ob.position.set(side * 5.9, 0.32, 5.2);
      const shaft = new THREE.Mesh(shaftGeo, stoneMat);
      shaft.scale.set(0.85, 0.72, 0.85);
      shaft.position.y = 3.8;
      shaft.castShadow = true;
      const band = new THREE.Mesh(goldBandGeo, goldTrimMat);
      band.position.y = 6.8;
      band.scale.setScalar(0.86);
      const orbMat = new THREE.MeshBasicMaterial({ color: 0x53647c });
      this.disposables.push(orbMat);
      const orb = new THREE.Mesh(orbGeo, orbMat);
      orb.position.y = 8.4;
      ob.add(shaft, band, orb);
      this.root.add(ob);
      this.colliders.push({ x: side * 5.9, z: 5.2, radius: 1.15 });
      this.runePillars.push({
        runeMat: orbMat,
        orb,
        baseY: 8.4,
        phase: side * 1.1 + 3.0,
      });
    }
  }

  /**
   * Monumental Ancient Sealed Stone Door directly behind Veldora (z = -31.8).
   * Features carved stone masonry, blue & golden magical runes, a glowing circular
   * magical seal, a central interlocking locking mechanism, and a hidden radiant
   * golden-blue portal chamber that bursts with light when unlocked & opened.
   */
  private buildAncientSealedDoor(): void {
    const doorRoot = new THREE.Group();
    doorRoot.position.set(0, 0.35, -31.8);
    this.root.add(doorRoot);

    const doorStoneMat = new THREE.MeshStandardMaterial({
      map: this.textures.rockAlbedo,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.72,
      color: 0x3c352d,
      roughness: 0.97,
      metalness: 0.02,
    });
    const darkStoneMat = new THREE.MeshStandardMaterial({
      map: this.textures.rockAlbedo,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.66,
      color: 0x302c27,
      roughness: 0.98,
      metalness: 0.02,
    });
    const ancientGoldMat = new THREE.MeshStandardMaterial({
      color: 0x806342,
      emissive: 0x241a0f,
      emissiveIntensity: 0.08,
      roughness: 0.62,
      metalness: 0.52,
    });
    this.doorRuneBlueMat = new THREE.MeshBasicMaterial({
      color: 0x8792a0,
      transparent: true,
      opacity: 0.85,
    });
    this.doorRuneGoldMat = new THREE.MeshBasicMaterial({
      color: 0x9a8051,
      transparent: true,
      opacity: 0.85,
    });
    this.disposables.push(
      doorStoneMat,
      darkStoneMat,
      ancientGoldMat,
      this.doorRuneBlueMat,
      this.doorRuneGoldMat,
    );

    // 1. Massive Carved Ancient Stone Archway Frame (16m wide x 16.5m tall)
    const jambGeo = new THREE.BoxGeometry(3.2, 15.2, 3.8);
    const lintelGeo = new THREE.BoxGeometry(17.6, 3.0, 4.2);
    const pedimentGeo = new THREE.CylinderGeometry(8.2, 8.8, 3.2, 16, 1, false, 0, Math.PI);
    pedimentGeo.rotateZ(Math.PI / 2);
    pedimentGeo.rotateY(Math.PI / 2);
    const buttressWallGeo = new THREE.BoxGeometry(8.2, 13.0, 3.4);
    this.disposables.push(jambGeo, lintelGeo, pedimentGeo, buttressWallGeo);

    for (const side of [-1, 1]) {
      const jamb = new THREE.Mesh(jambGeo, darkStoneMat);
      jamb.position.set(side * 6.8, 7.6, 0);
      jamb.castShadow = true;
      jamb.receiveShadow = true;
      doorRoot.add(jamb);

      // Flanking bastion wing walls seamlessly tying the door into cavern rock
      const wing = new THREE.Mesh(buttressWallGeo, darkStoneMat);
      wing.position.set(side * 12.2, 6.5, -0.4);
      wing.rotation.y = side * 0.22;
      doorRoot.add(wing);

      // Vertical golden & blue rune inlay strips along the stone jambs
      const goldTrim = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 13.4, 0.24),
        ancientGoldMat,
      );
      goldTrim.position.set(side * 5.25, 7.2, 1.92);
      const blueRune = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 12.6, 0.16),
        this.doorRuneBlueMat,
      );
      blueRune.position.set(side * 6.8, 7.2, 1.95);
      this.disposables.push(goldTrim.geometry, blueRune.geometry);
      doorRoot.add(goldTrim, blueRune);
    }

    const lintel = new THREE.Mesh(lintelGeo, darkStoneMat);
    lintel.position.set(0, 15.4, 0);
    lintel.castShadow = true;
    doorRoot.add(lintel);

    const lintelGold = new THREE.Mesh(
      new THREE.BoxGeometry(15.6, 0.35, 0.28),
      ancientGoldMat,
    );
    lintelGold.position.set(0, 14.1, 2.12);
    const lintelRune = new THREE.Mesh(
      new THREE.BoxGeometry(13.2, 0.28, 0.22),
      this.doorRuneGoldMat,
    );
    lintelRune.position.set(0, 15.4, 2.15);
    this.disposables.push(lintelGold.geometry, lintelRune.geometry);
    doorRoot.add(lintelGold, lintelRune);

    // 2. Radiant Golden & Blue Portal Chamber BEHIND the sealed doors
    const portalTex = this.createPortalRadianceTexture();
    this.disposables.push(portalTex);
    const portalGeo = new THREE.PlaneGeometry(11.6, 14.6);
    this.portalBackdropMat = new THREE.MeshBasicMaterial({
      map: portalTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
    });
    this.disposables.push(portalGeo, this.portalBackdropMat);
    const portalBackdrop = new THREE.Mesh(portalGeo, this.portalBackdropMat);
    portalBackdrop.position.set(0, 7.2, -1.65);
    doorRoot.add(portalBackdrop);

    // Volumetric golden & blue light shafts that surge forward as the doors open
    const beamGeo = new THREE.ConeGeometry(4.4, 24.0, 16, 1, true);
    beamGeo.rotateX(Math.PI / 2);
    this.disposables.push(beamGeo);

    const beamSpecs: Array<{ x: number; y: number; color: number; rotY: number }> = [
      { x: 0, y: 7.4, color: 0xfef08a, rotY: 0 },
      { x: -1.8, y: 6.4, color: 0x38bdf8, rotY: 0.14 },
      { x: 1.8, y: 6.4, color: 0x38bdf8, rotY: -0.14 },
    ];
    for (const bs of beamSpecs) {
      const bMat = new THREE.MeshBasicMaterial({
        color: bs.color,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.disposables.push(bMat);
      const beam = new THREE.Mesh(beamGeo, bMat);
      beam.position.set(bs.x, bs.y, 9.6);
      beam.rotation.y = bs.rotY;
      beam.visible = false;
      doorRoot.add(beam);
      this.portalLightBeams.push(beam);
    }

    // 3. Two Colossal Hinged Stone Door Leaves (pivoted at x = -5.2 and x = +5.2)
    const doorPanelTex = this.createAncientDoorLeafTexture();
    const doorLeafMat = new THREE.MeshStandardMaterial({
      map: doorPanelTex,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.35,
      color: 0x554c40,
      roughness: 0.94,
      metalness: 0.04,
    });
    const leafGeo = new THREE.BoxGeometry(5.2, 13.8, 1.25);
    const leafFrameGeo = new THREE.BoxGeometry(0.28, 13.4, 1.38);
    const leafCrossGeo = new THREE.BoxGeometry(4.6, 0.32, 1.36);
    const leafRuneGeo = new THREE.BoxGeometry(0.22, 10.6, 0.14);
    this.disposables.push(
      doorPanelTex,
      doorLeafMat,
      leafGeo,
      leafFrameGeo,
      leafCrossGeo,
      leafRuneGeo,
    );

    const buildDoorLeaf = (side: -1 | 1): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 5.2, 0, 0.15);

      const leafOffsetX = -side * 2.6;
      const leaf = new THREE.Mesh(leafGeo, doorLeafMat);
      leaf.position.set(leafOffsetX, 6.9, 0);
      leaf.castShadow = true;
      leaf.receiveShadow = true;

      // Golden metallic trim edges & horizontal ancient relief bars
      const seamTrim = new THREE.Mesh(leafFrameGeo, ancientGoldMat);
      seamTrim.position.set(-side * 5.06, 6.9, 0);
      const topBar = new THREE.Mesh(leafCrossGeo, ancientGoldMat);
      topBar.position.set(leafOffsetX, 12.2, 0);
      const botBar = new THREE.Mesh(leafCrossGeo, ancientGoldMat);
      botBar.position.set(leafOffsetX, 1.9, 0);

      // Glowing blue & golden rune bars carved into the stone leaf face
      const blueStrip = new THREE.Mesh(leafRuneGeo, this.doorRuneBlueMat!);
      blueStrip.position.set(leafOffsetX + side * 0.9, 7.0, 0.65);
      const goldStrip = new THREE.Mesh(leafRuneGeo, this.doorRuneGoldMat!);
      goldStrip.position.set(leafOffsetX - side * 0.9, 7.0, 0.65);

      pivot.add(leaf, seamTrim, topBar, botBar, blueStrip, goldStrip);
      doorRoot.add(pivot);
      return pivot;
    };

    this.leftDoorPivot = buildDoorLeaf(-1);
    this.rightDoorPivot = buildDoorLeaf(1);

    // 4. Glowing Circular Magical Seal & Central Locking Mechanism on the door seam
    const sealOuterTex = this.createDoorSealTexture('#38bdf8', '#fde047');
    const sealInnerTex = this.createDoorSealTexture('#facc15', '#7dd3fc');
    this.disposables.push(sealOuterTex, sealInnerTex);

    const sealOuterGeo = new THREE.PlaneGeometry(8.8, 8.8);
    const sealOuterMat = new THREE.MeshBasicMaterial({
      map: sealOuterTex,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const sealInnerGeo = new THREE.PlaneGeometry(5.6, 5.6);
    const sealInnerMat = new THREE.MeshBasicMaterial({
      map: sealInnerTex,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.disposables.push(sealOuterGeo, sealOuterMat, sealInnerGeo, sealInnerMat);

    this.doorSealOuter = new THREE.Mesh(sealOuterGeo, sealOuterMat);
    this.doorSealOuter.position.set(0, 7.2, 1.05);
    this.doorSealInner = new THREE.Mesh(sealInnerGeo, sealInnerMat);
    this.doorSealInner.position.set(0, 7.2, 1.12);
    doorRoot.add(this.doorSealOuter, this.doorSealInner);

    // 3D Central Magical Locking Mechanism (interlocking golden/cyan rings + crystal keystone)
    this.lockMechanismGroup = new THREE.Group();
    this.lockMechanismGroup.position.set(0, 7.2, 1.25);

    const ringAGeo = new THREE.TorusGeometry(1.75, 0.14, 10, 32);
    const ringBGeo = new THREE.TorusGeometry(1.18, 0.1, 10, 28);
    const keystoneGeo = new THREE.OctahedronGeometry(0.68, 0);
    const keystoneMat = new THREE.MeshPhysicalMaterial({
      color: 0x738093,
      emissive: 0x15202e,
      emissiveIntensity: 0.18,
      roughness: 0.32,
      metalness: 0.18,
      clearcoat: 0.4,
    });
    this.disposables.push(ringAGeo, ringBGeo, keystoneGeo, keystoneMat);

    this.lockRingA = new THREE.Mesh(ringAGeo, ancientGoldMat);
    this.lockRingB = new THREE.Mesh(ringBGeo, this.doorRuneBlueMat);
    this.lockKeystone = new THREE.Mesh(keystoneGeo, keystoneMat);
    this.lockMechanismGroup.add(this.lockRingA, this.lockRingB, this.lockKeystone);
    doorRoot.add(this.lockMechanismGroup);

    // Rising golden & blue magical particles emerging from the opened portal
    const pCount = 150;
    const pPos = new Float32Array(pCount * 3);
    const pCol = new Float32Array(pCount * 3);
    const rand = this.createSeededRandom(5599);
    const cGold = new THREE.Color(0xfef08a);
    const cCyan = new THREE.Color(0x38bdf8);
    for (let i = 0; i < pCount; i++) {
      pPos[i * 3] = (rand() - 0.5) * 10.2;
      pPos[i * 3 + 1] = 0.6 + rand() * 13.0;
      pPos[i * 3 + 2] = -32.2 + rand() * 12.5;
      const col = i % 2 === 0 ? cGold : cCyan;
      pCol[i * 3] = col.r;
      pCol[i * 3 + 1] = col.g;
      pCol[i * 3 + 2] = col.b;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
    this.portalSparkMat = new THREE.PointsMaterial({
      map: this.textures.particleGlow,
      size: 0.56,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(pGeo, this.portalSparkMat);
    this.portalSparkPoints = new THREE.Points(pGeo, this.portalSparkMat);
    this.portalSparkPoints.visible = false;
    this.root.add(this.portalSparkPoints);
  }

  private buildCrystalsAndStalactites(): void {
    const rand = this.createSeededRandom(5821);

    const crystalGeo = new THREE.ConeGeometry(0.48, 3.0, 6);
    crystalGeo.translate(0, 1.5, 0);
    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: 0x617083,
      emissive: 0x0a1724,
      emissiveIntensity: 0.12,
      roughness: 0.3,
      metalness: 0.2,
      clearcoat: 0.35,
      transparent: true,
      opacity: 0.92,
    });
    this.disposables.push(crystalGeo, crystalMat);

    const clusters: Array<[number, number, number, number]> = [
      [-8.0, 0.05, 23.2, 1.2],
      [8.0, 0.05, 22.4, 1.15],
      [-7.8, -0.1, 14.2, 1.05],
      [7.8, -0.1, 14.0, 1.05],
      [-18.8, 0.1, 2.5, 1.4],
      [18.8, 0.1, 2.2, 1.4],
      [-20.4, 0.2, -11.5, 1.65],
      [20.4, 0.2, -11.5, 1.65],
      [-17.8, 0.2, -26.2, 1.75],
      [17.8, 0.2, -26.2, 1.75],
      [-11.8, 0.3, -30.2, 1.55],
      [11.8, 0.3, -30.2, 1.55],
    ];

    const shardsPerCluster = 5;
    const total = clusters.length * shardsPerCluster;
    const crystalInst = new THREE.InstancedMesh(crystalGeo, crystalMat, total);
    const dummy = new THREE.Object3D();
    const colorA = new THREE.Color(0x60758d);
    const colorB = new THREE.Color(0x414d66);
    const colorC = new THREE.Color(0x748293);
    let idx = 0;

    for (const [cx, cy, cz, scaleMult] of clusters) {
      for (let s = 0; s < shardsPerCluster; s++) {
        const angle = (s / shardsPerCluster) * Math.PI * 2 + rand() * 0.6;
        const offsetR = s === 0 ? 0 : 0.5 + rand() * 0.65;
        dummy.position.set(
          cx + Math.cos(angle) * offsetR,
          cy,
          cz + Math.sin(angle) * offsetR,
        );
        dummy.rotation.set(
          (rand() - 0.5) * 0.5,
          rand() * Math.PI * 2,
          (rand() - 0.5) * 0.5,
        );
        const hScale = (s === 0 ? 1.45 : 0.7 + rand() * 0.75) * scaleMult;
        const wScale = (0.75 + rand() * 0.55) * scaleMult;
        dummy.scale.set(wScale, hScale, wScale);
        dummy.updateMatrix();
        crystalInst.setMatrixAt(idx, dummy.matrix);
        crystalInst.setColorAt(idx, s % 3 === 0 ? colorC : s % 2 === 0 ? colorA : colorB);
        idx++;
      }
    }
    crystalInst.instanceMatrix.needsUpdate = true;
    if (crystalInst.instanceColor) crystalInst.instanceColor.needsUpdate = true;
    crystalInst.computeBoundingSphere();
    this.root.add(crystalInst);

    // Hanging cavern stalactites
    const stalGeo = new THREE.ConeGeometry(1.05, 7.0, 7);
    stalGeo.rotateX(Math.PI);
    const stalMat = new THREE.MeshStandardMaterial({
      map: this.textures.rockAlbedo,
      color: 0x39332c,
      roughness: 0.9,
      metalness: 0.08,
    });
    this.disposables.push(stalGeo, stalMat);

    const stalCount = 52;
    const stalInst = new THREE.InstancedMesh(stalGeo, stalMat, stalCount);
    for (let i = 0; i < stalCount; i++) {
      const z = -34 + rand() * 64;
      const x = (rand() - 0.5) * 40;
      const archY = 24.0 - x * x * 0.015 + (rand() - 0.5) * 2.4;
      dummy.position.set(x, archY, z);
      dummy.rotation.set(
        (rand() - 0.5) * 0.16,
        rand() * Math.PI * 2,
        (rand() - 0.5) * 0.16,
      );
      const sx = 0.65 + rand() * 1.15;
      const sy = 0.75 + rand() * 1.5;
      dummy.scale.set(sx, sy, sx);
      dummy.updateMatrix();
      stalInst.setMatrixAt(i, dummy.matrix);
    }
    stalInst.instanceMatrix.needsUpdate = true;
    stalInst.computeBoundingSphere();
    this.root.add(stalInst);
  }

  private buildRuinsBonesAndChains(): void {
    const stoneMat = new THREE.MeshStandardMaterial({
      map: this.textures.rockAlbedo,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.72,
      color: 0x3a342d,
      roughness: 0.98,
      metalness: 0.01,
    });
    const boneMat = new THREE.MeshStandardMaterial({
      color: 0x776b57,
      roughness: 0.94,
      metalness: 0.02,
    });
    const chainMat = new THREE.MeshStandardMaterial({
      color: 0x282725,
      roughness: 0.76,
      metalness: 0.58,
    });
    const stoneGeo = new THREE.DodecahedronGeometry(1.5, 0);
    const boneGeo = new THREE.CylinderGeometry(0.16, 0.23, 2.8, 8);
    const jointGeo = new THREE.SphereGeometry(0.28, 8, 6);
    const linkGeo = new THREE.TorusGeometry(0.22, 0.075, 5, 8);
    this.disposables.push(stoneMat, boneMat, chainMat, stoneGeo, boneGeo, jointGeo, linkGeo);

    // Low broken piers and rubble hug the tunnel margins, leaving traversal lanes open.
    const ruinedPiers: Array<[number, number, number, number]> = [
      [-18, 3.4, 11, 0.38], [18, 2.6, 7, -0.52],
      [-21, 2.8, -7, 0.62], [21, 3.2, -14, -0.42],
      [-17, 2.2, -27, 0.35], [17, 2.5, -28, -0.7],
    ];
    for (const [x, height, z, tilt] of ruinedPiers) {
      const pier = new THREE.Mesh(stoneGeo, stoneMat);
      pier.position.set(x, height, z);
      pier.scale.set(1.45, height * 0.9, 1.15);
      pier.rotation.z = tilt;
      pier.castShadow = true;
      pier.receiveShadow = true;
      this.root.add(pier);
    }

    // Dragon-like fossil ribs and weathered chain curtains frame the rear chamber.
    for (const side of [-1, 1]) {
      for (let rib = 0; rib < 4; rib++) {
        const x = side * (19.4 + rib * 0.38);
        const z = -24.5 + rib * 2.0;
        const bone = new THREE.Mesh(boneGeo, boneMat);
        bone.position.set(x, 1.15, z);
        bone.rotation.z = side * (0.58 + rib * 0.05);
        bone.rotation.x = 0.18;
        bone.castShadow = true;
        const joint = new THREE.Mesh(jointGeo, boneMat);
        joint.position.set(x + side * 0.9, 2.25, z);
        this.root.add(bone, joint);
      }

      const links = new THREE.InstancedMesh(linkGeo, chainMat, 18);
      links.castShadow = true;
      links.receiveShadow = true;
      const helper = new THREE.Object3D();
      for (let i = 0; i < 18; i++) {
        helper.position.set(side * 22.2, 10.5 - i * 0.53, -28.5);
        helper.rotation.set(i % 2 ? Math.PI / 2 : 0, 0, side * 0.08);
        helper.updateMatrix();
        links.setMatrixAt(i, helper.matrix);
      }
      links.instanceMatrix.needsUpdate = true;
      this.root.add(links);
    }
  }

  private buildLightShaftsAndParticles(): void {
    // Dramatic volumetric-style cyan & indigo shafts pouring down into the Dragon Sanctum
    const shaftGeo = new THREE.CylinderGeometry(1.6, 5.8, 28, 16, 1, true);
    const shaftMat = new THREE.MeshBasicMaterial({
      color: 0x72707b,
      transparent: true,
      opacity: 0.018,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    this.disposables.push(shaftGeo, shaftMat);

    const shafts: Array<[number, number, number, number]> = [
      [-5.2, 13.5, 16.0, 0.15],
      [7.5, 14.0, -4.5, -0.17],
      [-7.2, 14.0, -16.5, 0.16],
      [0, 14.5, -26.5, 0.04],
    ];
    for (const [sx, sy, sz, tilt] of shafts) {
      const m = new THREE.Mesh(shaftGeo, shaftMat);
      m.position.set(sx, sy, sz);
      m.rotation.z = tilt;
      this.root.add(m);
    }

    // Blue magical floating motes across the sanctum
    const rand = this.createSeededRandom(5017);
    const dustCount = 260;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (rand() - 0.5) * 44;
      dustPos[i * 3 + 1] = 0.6 + rand() * 16.5;
      dustPos[i * 3 + 2] = -32 + rand() * 58;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({
      map: this.textures.particleGlow,
      color: 0xaaa18e,
      size: 0.17,
      transparent: true,
      opacity: 0.3,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    this.disposables.push(dustGeo, dustMat);
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.root.add(this.dustPoints);
  }

  private createAncientDoorLeafTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#39342e';
    ctx.fillRect(0, 0, 256, 512);

    // Carved ancient masonry blocks
    ctx.strokeStyle = '#24211e';
    ctx.lineWidth = 4;
    for (let y = 0; y < 512; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
      const offset = (y / 64) % 2 === 0 ? 0 : 64;
      for (let x = offset; x < 256; x += 128) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 64);
        ctx.stroke();
      }
    }

    // Engraved golden & cyan decorative geometric borders
    ctx.strokeStyle = '#735c3e';
    ctx.lineWidth = 6;
    ctx.strokeRect(18, 18, 220, 476);

    ctx.strokeStyle = '#596575';
    ctx.lineWidth = 2;
    ctx.strokeRect(36, 36, 184, 440);

    // Ancient arcane geometric reliefs down the door panel
    ctx.strokeStyle = '#806949';
    ctx.lineWidth = 3;
    for (let y = 96; y <= 416; y += 106) {
      ctx.beginPath();
      ctx.moveTo(128, y - 34);
      ctx.lineTo(176, y);
      ctx.lineTo(128, y + 34);
      ctx.lineTo(80, y);
      ctx.closePath();
      ctx.stroke();

      ctx.strokeStyle = '#687487';
      ctx.beginPath();
      ctx.arc(128, y, 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#e5b94c';
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createDoorSealTexture(
    primary: string,
    highlight: string,
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    const cx = 256;
    const cy = 256;

    const glow = ctx.createRadialGradient(cx, cy, 18, cx, cy, 246);
    glow.addColorStop(0, 'rgba(170, 137, 76, 0.12)');
    glow.addColorStop(0.5, 'rgba(91, 110, 133, 0.1)');
    glow.addColorStop(1, 'rgba(14, 165, 233, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = primary;
    ctx.shadowColor = highlight;
    ctx.shadowBlur = 14;

    const radii = [236, 212, 174, 152, 102];
    radii.forEach((r, i) => {
      ctx.lineWidth = i % 2 === 0 ? 5.5 : 2.8;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    });

    // Twin interlocking hexagram / octagonal seal star
    ctx.strokeStyle = highlight;
    ctx.lineWidth = 3.5;
    for (let k = 0; k < 2; k++) {
      ctx.beginPath();
      for (let i = 0; i <= 6; i++) {
        const a = (i / 6) * Math.PI * 2 + (k * Math.PI) / 6;
        const px = cx + Math.cos(a) * 174;
        const py = cy + Math.sin(a) * 174;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }

    // Outer rune ticks
    ctx.lineWidth = 4;
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 214, cy + Math.sin(a) * 214);
      ctx.lineTo(cx + Math.cos(a) * 234, cy + Math.sin(a) * 234);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createSanctumRuneRingTexture(
    primary: string,
    gold: string,
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    const cx = 256;
    const cy = 256;

    ctx.strokeStyle = primary;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, 236, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = gold;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 206, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = primary;
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 208, cy + Math.sin(a) * 208);
      ctx.lineTo(cx + Math.cos(a) * 234, cy + Math.sin(a) * 234);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createPortalRadianceTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(256, 256, 16, 256, 256, 252);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.28, '#fef08a');
    grad.addColorStop(0.62, '#38bdf8');
    grad.addColorStop(1, '#1d4ed8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // --- Storm Apocalypse & Ancient Door Opening Public Controls ---

  public setStormDarkening(amount: number): void {
    this.targetStormDarkening = THREE.MathUtils.clamp(amount, 0, 1);
  }

  public resetDoor(): void {
    this.doorSequenceActive = false;
    this.doorSequenceComplete = false;
    this.doorSequenceTime = 0;
    this.stormDarkening = 0;
    this.targetStormDarkening = 0;

    if (this.leftDoorPivot) this.leftDoorPivot.rotation.y = 0;
    if (this.rightDoorPivot) this.rightDoorPivot.rotation.y = 0;

    if (this.doorSealOuter) {
      this.doorSealOuter.visible = true;
      this.doorSealOuter.scale.setScalar(1);
      (this.doorSealOuter.material as THREE.MeshBasicMaterial).opacity = 0.42;
    }
    if (this.doorSealInner) {
      this.doorSealInner.visible = true;
      this.doorSealInner.scale.setScalar(1);
      (this.doorSealInner.material as THREE.MeshBasicMaterial).opacity = 0.36;
    }
    if (this.lockMechanismGroup) {
      this.lockMechanismGroup.visible = true;
      this.lockMechanismGroup.scale.setScalar(1);
      this.lockMechanismGroup.position.set(0, 7.2, 1.25);
    }
    if (this.portalBackdropMat) {
      this.portalBackdropMat.opacity = 0;
    }
    if (this.portalLight) {
      this.portalLight.intensity = 0;
    }
    if (this.doorSealLight) {
      this.doorSealLight.intensity = 2.2;
      this.doorSealLight.color.setHex(0x7b6848);
    }
    for (const beam of this.portalLightBeams) {
      beam.visible = false;
      (beam.material as THREE.MeshBasicMaterial).opacity = 0;
    }
    if (this.portalSparkPoints && this.portalSparkMat) {
      this.portalSparkPoints.visible = false;
      this.portalSparkMat.opacity = 0;
    }
  }

  /**
   * Starts the multi-stage Ancient Door unlocking and opening sequence.
   * Called strictly ONLY after Veldora (Thunder Dragon) has been defeated.
   */
  public startDoorOpeningSequence(): void {
    if (this.doorSequenceActive || this.doorSequenceComplete) return;
    this.doorSequenceActive = true;
    this.doorSequenceComplete = false;
    this.doorSequenceTime = 0;
    this.targetStormDarkening = 0;
  }

  public isDoorSequenceActive(): boolean {
    return this.doorSequenceActive;
  }

  public isDoorSequenceComplete(): boolean {
    return this.doorSequenceComplete;
  }

  public getDoorSequenceCaption(): string {
    if (this.doorSequenceTime < 1.55) {
      return 'THE ANCIENT SEAL ILLUMINATES & UNLOCKS...';
    }
    if (this.doorSequenceTime < 4.55) {
      return 'THE ANCIENT DOOR IS OPENING!';
    }
    return 'THE PATH BEYOND THE CAVERN LIES OPEN!';
  }

  public getDoorCameraPosition(out: THREE.Vector3): THREE.Vector3 {
    const t = THREE.MathUtils.clamp(
      this.doorSequenceTime / this.doorSequenceDuration,
      0,
      1,
    );
    // Gentle forward cinematic glide framing the grand stone doorway & light rays
    return out.set(
      Math.sin(t * Math.PI * 0.45) * 2.2,
      5.4 + t * 1.6,
      -8.5 - t * 6.5,
    );
  }

  public getDoorCameraLookAt(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.doorWorldPos);
  }

  update(delta: number, elapsed: number): void {
    // 1. Water & waterfall animations
    this.textures.waterBump.offset.y = (elapsed * 0.045) % 1;
    this.textures.waterBump.offset.x = Math.sin(elapsed * 0.25) * 0.04;

    for (const wf of this.waterfalls) {
      if (wf.material.map) {
        wf.material.map.offset.y = (elapsed * 0.95 + wf.phase) % 1;
      }
      const pulse = 1 + Math.sin(elapsed * 4.2 + wf.phase) * 0.1;
      wf.foam.scale.setScalar(pulse);
      wf.mist.position.y = 0.9 + Math.sin(elapsed * 2.4 + wf.phase) * 0.18;
    }

    // 2. Sanctum rune pillars & floor rings
    for (const rp of this.runePillars) {
      rp.orb.position.y = rp.baseY + Math.sin(elapsed * 2.4 + rp.phase) * 0.28;
      rp.orb.rotation.y = elapsed * 1.4 + rp.phase;
      rp.runeMat.opacity = 0.24 + Math.sin(elapsed * 2.6 + rp.phase) * 0.07;
    }

    if (this.arenaOuterRuneRing) {
      this.arenaOuterRuneRing.rotation.z = elapsed * 0.06;
    }
    if (this.arenaInnerRuneRing) {
      (this.arenaInnerRuneRing.material as THREE.MeshBasicMaterial).opacity =
        0.08 + Math.sin(elapsed * 2.5) * 0.025;
    }

    // 3. Storm Apocalypse lighting darkening & smooth recovery
    this.stormDarkening = THREE.MathUtils.damp(
      this.stormDarkening,
      this.targetStormDarkening,
      4.5,
      delta,
    );
    if (this.hemiLight && this.keyDirLight && this.sanctumFillLight) {
      const darkMult = 1 - this.stormDarkening * 0.72;
      this.hemiLight.intensity = 0.46 * darkMult;
      this.keyDirLight.intensity = 0.62 * darkMult;
      this.sanctumFillLight.intensity =
        2.4 * (1 - this.stormDarkening * 0.55) +
        (this.stormDarkening > 0.15 ? Math.sin(elapsed * 26) * 1.2 : 0);
    }
    if (this.sceneRef && this.sceneRef.fog instanceof THREE.FogExp2) {
      const targetColor =
        this.doorSequenceActive || this.doorSequenceComplete
          ? this.victoryFogColor
          : this.baseFogColor;
      this.sceneRef.fog.color
        .copy(targetColor)
        .lerp(this.stormFogColor, this.stormDarkening);
    }

    // 4. Ancient Door idle seal animation OR active opening cinematic
    if (this.doorSequenceActive) {
      this.doorSequenceTime += delta;
      this.updateDoorOpeningAnimation(delta, elapsed);
      if (this.doorSequenceTime >= this.doorSequenceDuration) {
        this.doorSequenceActive = false;
        this.doorSequenceComplete = true;
      }
    } else if (!this.doorSequenceComplete) {
      // Sealed closed state throughout the entire battle
      if (this.doorSealOuter) {
        this.doorSealOuter.rotation.z = elapsed * 0.16;
      }
      if (this.doorSealInner) {
        this.doorSealInner.rotation.z = -elapsed * 0.28;
        this.doorSealInner.scale.setScalar(1 + Math.sin(elapsed * 2.1) * 0.03);
      }
      if (this.lockRingA) this.lockRingA.rotation.z = elapsed * 0.45;
      if (this.lockRingB) this.lockRingB.rotation.z = -elapsed * 0.72;
      if (this.lockKeystone) {
        this.lockKeystone.rotation.y = elapsed * 1.1;
        this.lockKeystone.rotation.x = Math.sin(elapsed * 1.4) * 0.25;
      }
    } else {
      // Opened steady-state radiance
      this.animateOpenedPortalParticles(delta, elapsed);
    }

    // 5. Floating cavern magical particles
    if (this.dustPoints) {
      const attr = this.dustPoints.geometry.getAttribute(
        'position',
      ) as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        let y = attr.getY(i) + delta * (0.22 + (i % 5) * 0.045);
        if (y > 17.2) y = 0.6;
        attr.setY(i, y);
      }
      attr.needsUpdate = true;
    }
  }

  private updateDoorOpeningAnimation(delta: number, elapsed: number): void {
    const t = this.doorSequenceTime;

    // Stage 1 (0.0 .. 1.55s): Runes flare golden-blue, circular seal accelerates & unlocks
    const unlockPhase = THREE.MathUtils.clamp(t / 1.55, 0, 1);
    // Stage 2 (1.45 .. 4.55s): Massive stone doors smoothly swing wide open & light pours forth
    const openRaw = THREE.MathUtils.clamp((t - 1.45) / 3.1, 0, 1);
    const openSmooth = openRaw * openRaw * (3 - 2 * openRaw); // smoothstep

    if (this.doorRuneBlueMat) {
      this.doorRuneBlueMat.color.setHex(unlockPhase > 0.5 ? 0x7dd3fc : 0x38bdf8);
      this.doorRuneBlueMat.opacity = 0.85 + Math.sin(elapsed * 14) * 0.15;
    }
    if (this.doorRuneGoldMat) {
      this.doorRuneGoldMat.color.setHex(unlockPhase > 0.4 ? 0xfef08a : 0xfacc15);
      this.doorRuneGoldMat.opacity = 0.88 + Math.sin(elapsed * 12) * 0.12;
    }

    // Circular seal accelerates, expands, and dissolves into radiant golden-blue energy
    if (this.doorSealOuter && this.doorSealInner) {
      const sealSpin = 0.5 + unlockPhase * 5.2;
      this.doorSealOuter.rotation.z += delta * sealSpin;
      this.doorSealInner.rotation.z -= delta * sealSpin * 1.45;
      const sealFade = THREE.MathUtils.clamp(1 - (t - 1.2) / 0.85, 0, 1);
      const sealExpand = 1 + THREE.MathUtils.clamp((t - 1.0) / 1.0, 0, 1) * 0.85;
      this.doorSealOuter.scale.setScalar(sealExpand);
      this.doorSealInner.scale.setScalar(sealExpand * 1.15);
      (this.doorSealOuter.material as THREE.MeshBasicMaterial).opacity =
        0.92 * sealFade;
      (this.doorSealInner.material as THREE.MeshBasicMaterial).opacity =
        0.9 * sealFade;
      if (sealFade <= 0.01) {
        this.doorSealOuter.visible = false;
        this.doorSealInner.visible = false;
      }
    }

    // Central locking mechanism spins up, lifts, and dissolves as the lock disengages
    if (this.lockMechanismGroup && this.lockRingA && this.lockRingB && this.lockKeystone) {
      this.lockRingA.rotation.z += delta * (1.2 + unlockPhase * 6.5);
      this.lockRingB.rotation.z -= delta * (1.8 + unlockPhase * 8.0);
      this.lockRingB.rotation.x += delta * unlockPhase * 3.5;
      this.lockKeystone.rotation.y += delta * (2.0 + unlockPhase * 9.0);
      const lockFade = THREE.MathUtils.clamp(1 - (t - 1.35) / 0.55, 0, 1);
      this.lockMechanismGroup.position.z = 1.25 + unlockPhase * 1.4;
      this.lockMechanismGroup.scale.setScalar(Math.max(0.01, lockFade * (1 + unlockPhase * 0.35)));
      if (lockFade <= 0.02) {
        this.lockMechanismGroup.visible = false;
      }
    }

    // Massive left & right ancient stone leaves swing outward/inward smoothly (~102 degrees)
    const maxOpenAngle = 1.78;
    if (this.leftDoorPivot) {
      this.leftDoorPivot.rotation.y = -openSmooth * maxOpenAngle;
    }
    if (this.rightDoorPivot) {
      this.rightDoorPivot.rotation.y = openSmooth * maxOpenAngle;
    }

    // Bright golden and blue light emerges from behind the opening door
    if (this.portalBackdropMat) {
      this.portalBackdropMat.opacity = Math.min(1, openSmooth * 1.35);
    }
    if (this.portalLight) {
      this.portalLight.intensity = openSmooth * 42;
    }
    if (this.doorSealLight) {
      this.doorSealLight.color.setHex(openSmooth > 0.2 ? 0xfef08a : 0x38bdf8);
      this.doorSealLight.intensity = 3 + unlockPhase * 4 + openSmooth * 8;
    }

    for (let i = 0; i < this.portalLightBeams.length; i++) {
      const beam = this.portalLightBeams[i];
      beam.visible = openSmooth > 0.04;
      const mat = beam.material as THREE.MeshBasicMaterial;
      mat.opacity =
        openSmooth * (i === 0 ? 0.24 : 0.16) * (0.9 + Math.sin(elapsed * 4 + i) * 0.1);
      beam.scale.set(0.4 + openSmooth * 0.9, 0.4 + openSmooth * 0.9, 0.3 + openSmooth * 0.85);
    }

    if (this.portalSparkPoints && this.portalSparkMat) {
      this.portalSparkPoints.visible = openSmooth > 0.05;
      this.portalSparkMat.opacity = openSmooth * 0.92;
      this.animateOpenedPortalParticles(delta, elapsed);
    }
  }

  private animateOpenedPortalParticles(delta: number, _elapsed: number): void {
    if (!this.portalSparkPoints) return;
    const attr = this.portalSparkPoints.geometry.getAttribute(
      'position',
    ) as THREE.BufferAttribute;
    for (let i = 0; i < attr.count; i++) {
      let y = attr.getY(i) + delta * (1.4 + (i % 4) * 0.35);
      let z = attr.getZ(i) + delta * (2.6 + (i % 3) * 0.7);
      if (y > 14.5 || z > -16.0) {
        y = 0.8 + ((i * 1.37) % 10.5);
        z = -32.2;
      }
      attr.setY(i, y);
      attr.setZ(i, z);
    }
    attr.needsUpdate = true;
  }

  getGroundHeight(_x: number, z: number): number {
    if (z >= 18.2) return 0.08;
    if (z <= 4.4) return 0.35;
    const t = (18.2 - z) / (18.2 - 4.4);
    return THREE.MathUtils.lerp(0.08, 0.35, THREE.MathUtils.clamp(t, 0, 1));
  }

  resolveActorCollision(position: THREE.Vector3, radius: number): void {
    const inEntrance =
      Math.hypot(
        position.x - this.entranceCenter.x,
        position.z - this.entranceCenter.z,
      ) <=
      this.entranceRadius - radius;

    const inCauseway =
      position.z >= 3.8 &&
      position.z <= 18.8 &&
      Math.abs(position.x) <= 4.45 - radius;

    const dxArena = position.x - this.arenaCenter.x;
    const dzArena = position.z - this.arenaCenter.z;
    const distArena = Math.hypot(dxArena, dzArena);
    const maxArenaR = this.arenaRadius - 0.5 - radius;
    const inArena = distArena <= maxArenaR;

    if (!inEntrance && !inCauseway && !inArena) {
      if (position.z > 18.4) {
        const dx = position.x - this.entranceCenter.x;
        const dz = position.z - this.entranceCenter.z;
        const d = Math.hypot(dx, dz) || 1;
        const maxR = this.entranceRadius - radius;
        position.x = this.entranceCenter.x + (dx / d) * maxR;
        position.z = this.entranceCenter.z + (dz / d) * maxR;
      } else if (position.z >= 4.2) {
        const maxX = Math.max(0.5, 4.45 - radius);
        position.x = THREE.MathUtils.clamp(position.x, -maxX, maxX);
      } else {
        const d = distArena || 1;
        position.x = this.arenaCenter.x + (dxArena / d) * maxArenaR;
        position.z = this.arenaCenter.z + (dzArena / d) * maxArenaR;
      }
    }

    // Never allow walking through the sealed Ancient Door plane
    if (position.z < -28.8 + radius) {
      position.z = -28.8 + radius;
    }

    for (let i = 0; i < this.colliders.length; i++) {
      const col = this.colliders[i];
      const dx = position.x - col.x;
      const dz = position.z - col.z;
      const minDist = col.radius + radius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq) || 0.001;
        const push = minDist - dist;
        position.x += (dx / dist) * push;
        position.z += (dz / dist) * push;
      }
    }
  }

  getPlayerSpawn(): THREE.Vector3 {
    return new THREE.Vector3(0, 0.08, 22.5);
  }

  getBossSpawn(): THREE.Vector3 {
    return new THREE.Vector3(0, 0.35, -16.8);
  }

  getWaterfallPosition(): THREE.Vector3 {
    return this.waterfallFocusPos;
  }

  setGraphicsQuality(quality: GraphicsQuality, isSoftwareGl: boolean): void {
    if (this.keyDirLight) {
      this.keyDirLight.castShadow = !isSoftwareGl && quality !== 'low';
      const size = quality === 'high' ? 2048 : 1024;
      if (this.keyDirLight.shadow.mapSize.width !== size) {
        this.keyDirLight.shadow.mapSize.set(size, size);
        this.keyDirLight.shadow.map?.dispose();
        this.keyDirLight.shadow.map = null;
      }
    }
    if (this.dustPoints) {
      this.dustPoints.visible = quality !== 'low';
    }
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.root);
    this.disposables.forEach((d) => d.dispose());
    this.disposables.length = 0;
    this.waterfalls.length = 0;
    this.runePillars.length = 0;
    this.portalLightBeams.length = 0;
    this.colliders.length = 0;
    this.cameraOccluders.length = 0;
    this.sceneRef = null;
  }
}
