import * as THREE from 'three';
import type { ProceduralTextureSet } from '../AssetLoader';
import type { GraphicsQuality, LevelDescriptor } from '../types';
import { LevelBase } from './LevelBase';

interface PulsingLightRef {
  light: THREE.PointLight;
  baseIntensity: number;
  phase: number;
}

/**
 * Level 2 – Poison Serpent's Den
 * Massive dark blue & purple underground crystal cavern matching the Level 2 reference:
 * - High rocky vaulted ceiling with hanging cyan crystals & light shafts
 * - Underground shimmering turquoise water pools & tiered left waterfalls
 * - Ancient uneven stone bridge connecting entrance clearing to the boss arena
 * - Large circular stone boss arena with 4 rune-etched pillars, stone archway,
 *   giant glowing cyan arcane sigil, floor runes, purple cave mushrooms, floating lotuses,
 *   and swirling emerald poisonous mist.
 */
export class Level2PoisonSerpentsDen extends LevelBase {
  public readonly descriptor: LevelDescriptor = {
    id: 2,
    name: "LEVEL 2: POISON SERPENT'S DEN",
    shortTitle: "Poison Serpent's Den",
    subtitle: 'Ancient Underground Crystal Cavern',
    objective: 'Defeat the Black Serpent.',
    bossName: 'Black Serpent',
    implemented: true,
    rewardAbility: 'poison_power',
    playerLevel: 2,
    playerMaxHp: 150,
    playerMaxMp: 80,
  };

  private readonly textures: ProceduralTextureSet;
  private readonly disposables: Array<
    THREE.BufferGeometry | THREE.Material | THREE.Texture
  > = [];
  private readonly pulsingLights: PulsingLightRef[] = [];
  private keyLight: THREE.DirectionalLight | null = null;
  private arcaneSigilMesh: THREE.Mesh | null = null;
  private floorRuneRing: THREE.Mesh | null = null;
  private ambientParticles: THREE.Points | null = null;
  private ambientBasePositions: Float32Array | null = null;
  private poisonMistParticles: THREE.Points | null = null;
  private poisonMistBase: Float32Array | null = null;
  private waterfallMist: THREE.Points | null = null;
  private waterfallMistBase: Float32Array | null = null;

  private readonly arenaCenter = new THREE.Vector3(0, 0.35, -9.5);
  private readonly arenaRadius = 13.4;
  private readonly waterfallPos = new THREE.Vector3(-13.2, 3.2, 5.5);

  constructor(textures: ProceduralTextureSet) {
    super();
    this.textures = textures;
  }

  getPlayerSpawn(): THREE.Vector3 {
    const x = 0;
    const z = 20.2;
    return new THREE.Vector3(x, this.getGroundHeight(x, z), z);
  }

  getBossSpawn(): THREE.Vector3 {
    const x = 0;
    const z = -11.8;
    return new THREE.Vector3(x, this.getGroundHeight(x, z), z);
  }

  getWaterfallPosition(): THREE.Vector3 {
    return this.waterfallPos;
  }

  getArenaCenter(): THREE.Vector3 {
    return this.arenaCenter;
  }

  getGroundHeight(x: number, z: number): number {
    const ripple = Math.sin(x * 0.32) * Math.cos(z * 0.28) * 0.06;

    // Circular boss arena platform centered at (0, -9.5)
    const distArena = Math.hypot(x - this.arenaCenter.x, z - this.arenaCenter.z);
    if (distArena <= this.arenaRadius + 0.8) {
      return 0.35 + ripple * 0.5;
    }

    // Smooth stone ramp & bridge from z = +4 to z = +16
    if (z >= 3.2 && z <= 16.5 && Math.abs(x) <= 4.4) {
      const rampT = THREE.MathUtils.clamp((6.5 - z) / 3.3, 0, 1);
      return THREE.MathUtils.lerp(0.06, 0.35, rampT) + ripple;
    }

    // Entrance clearing platform around (0, 20.5)
    const distEntrance = Math.hypot(x, z - 20.2);
    if (distEntrance <= 7.8) {
      return 0.08 + ripple;
    }

    // Recessed shallow lake floor
    return -0.65;
  }

  /**
   * Smooth navigable boundary union of Entrance Clearing + Stone Bridge + Circular Boss Arena,
   * plus solid obstacle collision around the 4 ancient stone pillars & perimeter rocks.
   */
  resolveActorCollision(position: THREE.Vector3, radius: number): void {
    const arenaR = this.arenaRadius - 0.65 - radius;
    const entranceZ = 20.2;
    const entranceR = 7.0 - radius;
    const bridgeHalfW = 3.55 - Math.min(0.6, radius * 0.55);

    const dxArena = position.x - this.arenaCenter.x;
    const dzArena = position.z - this.arenaCenter.z;
    const dArena = Math.hypot(dxArena, dzArena);

    const dxEnt = position.x;
    const dzEnt = position.z - entranceZ;
    const dEnt = Math.hypot(dxEnt, dzEnt);

    const insideArena = dArena <= arenaR;
    const insideEntrance = dEnt <= entranceR;
    const insideBridge =
      position.z >= 2.2 &&
      position.z <= 17.5 &&
      Math.abs(position.x) <= bridgeHalfW;

    if (!insideArena && !insideEntrance && !insideBridge) {
      // Snap cleanly to the nearest valid navigable region
      if (position.z < 3.4) {
        // Clamp back onto circular boss arena
        const inv = dArena > 0.0001 ? arenaR / dArena : 1;
        position.x = this.arenaCenter.x + dxArena * inv;
        position.z = this.arenaCenter.z + dzArena * inv;
      } else if (position.z > 15.8) {
        // Clamp back onto entrance clearing
        const inv = dEnt > 0.0001 ? entranceR / dEnt : 1;
        position.x = dxEnt * inv;
        position.z = entranceZ + dzEnt * inv;
      } else {
        // Clamp onto stone bridge corridor
        position.x = THREE.MathUtils.clamp(position.x, -bridgeHalfW, bridgeHalfW);
      }
    }

    // Push cleanly out of circular stone pillars & perimeter boulder colliders
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      const dx = position.x - c.x;
      const dz = position.z - c.z;
      const minDist = c.radius + radius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist && distSq > 0.00001) {
        const dist = Math.sqrt(distSq);
        const push = (minDist - dist) / dist;
        position.x += dx * push;
        position.z += dz * push;
      }
    }
  }

  build(scene: THREE.Scene, isSoftwareGl: boolean): void {
    // Rich dark blue & deep indigo-purple crystal cavern atmosphere
    scene.background = new THREE.Color(0x090f26);
    scene.fog = new THREE.FogExp2(0x0e1535, 0.0145);

    this.buildLighting(isSoftwareGl);
    this.buildCavernShellAndLightShafts();
    this.buildUndergroundLakeAndWaterfalls(isSoftwareGl);
    this.buildWalkwaysAndBossArena();
    this.buildAncientPillarsAndRuneArchway();
    this.buildCrystalClusters();
    this.buildCaveMushroomsLotusesAndFlora();
    this.buildAtmosphericAndPoisonParticles();

    scene.add(this.root);
  }

  private buildLighting(isSoftwareGl: boolean): void {
    // Cool indigo-cyan skylight + deep purple-slate cavern bounce
    const hemi = new THREE.HemisphereLight(0x9ab4c7, 0x292735, 0.82);
    hemi.position.set(0, 32, 0);
    this.root.add(hemi);

    const ambient = new THREE.AmbientLight(0x3a3d53, 0.3);
    this.root.add(ambient);

    // Primary angled skylight shaft pouring down through upper cave opening
    const keyLight = new THREE.DirectionalLight(0xd5d1df, 1.2);
    keyLight.position.set(-10, 28, 12);
    keyLight.target.position.set(0, 0, -6);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(isSoftwareGl ? 512 : 2048, isSoftwareGl ? 512 : 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 72;
    const d = 26;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.03;
    this.root.add(keyLight);
    this.root.add(keyLight.target);
    this.keyLight = keyLight;

    // Violet-purple counter rim light for dramatic cavern contrast
    const rimLight = new THREE.DirectionalLight(0x84769f, 0.3);
    rimLight.position.set(16, 14, -22);
    this.root.add(rimLight);

    // Strategic glowing crystal, rune, and poison-arena accent point lights
    const spots: Array<[number, number, number, number, number, number]> = [
      [-9.5, 3.4, 17.5, 0x78a8c0, 7, 19], // Left foreground crystals & mushrooms
      [9.2, 3.0, 14.5, 0x6da2b3, 6, 18], // Right water bank crystals
      [-12.0, 5.2, 5.5, 0x78a8c0, 8, 20], // Tiered waterfall light
      [0.0, 7.2, -19.5, 0x8c82a5, 9, 23], // Giant arcane archway
      [0.0, 2.2, -11.0, 0x3b8a53, 4, 14], // Green poison ambience
    ];

    spots.forEach(([x, y, z, color, intensity, distance], idx) => {
      const pl = new THREE.PointLight(color, intensity, distance, 1.5);
      pl.position.set(x, y, z);
      this.root.add(pl);
      this.pulsingLights.push({
        light: pl,
        baseIntensity: intensity,
        phase: idx * 1.45,
      });
    });
  }

  private buildCavernShellAndLightShafts(): void {
    // Massive vaulted underground cavern dome spanning z = +37 to z = -42, width ~48m
    const lengthSegs = 76;
    const radialSegs = 36;
    const zStart = 37;
    const zEnd = -42;

    const vertices: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let iz = 0; iz <= lengthSegs; iz++) {
      const vz = iz / lengthSegs;
      const z = THREE.MathUtils.lerp(zStart, zEnd, vz);
      const halfW = z > 10 ? 19.5 : z > -24 ? 24.5 : Math.max(14.5, 24.5 - (-24 - z) * 0.55);
      const vaultH = z > -24 ? 19.0 : 15.5;

      for (let ir = 0; ir <= radialSegs; ir++) {
        const vr = ir / radialSegs;
        const angle = THREE.MathUtils.lerp(-0.12, Math.PI + 0.12, vr);

        const rockNoise =
          Math.sin(z * 0.24 + angle * 3.4) * 1.45 +
          Math.cos(z * 0.52 - angle * 5.0) * 0.7 +
          Math.sin(z * 0.12 + angle * 2.1) * 1.1 +
          Math.sin(z * 1.1 + angle * 12.7) * 0.19 +
          Math.cos(z * 1.9 - angle * 18.2) * 0.09;

        const rx = Math.cos(angle) * (halfW + rockNoise);
        const ry = Math.sin(angle) * (vaultH + rockNoise * 0.85) - 1.5;

        vertices.push(rx, ry, z);
        uvs.push(vr * 7, vz * 8);
      }
    }

    const row = radialSegs + 1;
    for (let iz = 0; iz < lengthSegs; iz++) {
      for (let ir = 0; ir < radialSegs; ir++) {
        const a = iz * row + ir;
        const b = a + 1;
        const c = (iz + 1) * row + ir;
        const d = c + 1;
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }

    const caveGeo = new THREE.BufferGeometry();
    caveGeo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    caveGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    caveGeo.setIndex(indices);
    caveGeo.computeVertexNormals();

    const caveMat = new THREE.MeshStandardMaterial({
      map: this.textures.rockAlbedo,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.58,
      color: 0xaaa6b0, // Neutral tint preserves mineral texture and light contrast
      roughness: 0.96,
      metalness: 0.015,
      side: THREE.DoubleSide,
    });

    const caveShell = new THREE.Mesh(caveGeo, caveMat);
    caveShell.receiveShadow = true;
    this.root.add(caveShell);
    this.cameraOccluders.push(caveShell);

    // Rear cave wall well behind camera spawn (front face ~z = 33.5)
    const wallCapGeo = new THREE.IcosahedronGeometry(18, 2);
    const backWall = new THREE.Mesh(wallCapGeo, caveMat);
    backWall.scale.set(1.25, 1.0, 0.34);
    backWall.position.set(0, 7.0, 39.5);
    this.root.add(backWall);
    this.cameraOccluders.push(backWall);

    // Far back cavern wall behind the rune archway
    const farWall = new THREE.Mesh(wallCapGeo, caveMat);
    farWall.scale.set(1.3, 1.0, 0.38);
    farWall.position.set(0, 6.5, -42.0);
    this.root.add(farWall);
    this.cameraOccluders.push(farWall);

    // Atmospheric volumetric cyan light shafts pouring down from upper cave fissures
    const shaftGeo = new THREE.CylinderGeometry(1.8, 5.2, 22, 16, 1, true);
    const shaftMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.085,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shaft1 = new THREE.Mesh(shaftGeo, shaftMat);
    shaft1.position.set(-7.5, 10.5, -2.0);
    shaft1.rotation.z = -0.18;
    const shaft2 = new THREE.Mesh(shaftGeo, shaftMat);
    shaft2.position.set(-1.5, 11.2, -13.5);
    shaft2.rotation.z = -0.12;
    shaft2.scale.set(1.25, 1.0, 1.25);
    this.root.add(shaft1, shaft2);

    // Tiered rocky cliff ledges for the left waterfalls
    const cliffGeo = new THREE.CylinderGeometry(5.5, 7.2, 9.5, 9, 2);
    const cliff1 = new THREE.Mesh(cliffGeo, caveMat);
    cliff1.position.set(-16.5, 4.2, 5.5);
    cliff1.receiveShadow = true;
    const cliff2 = new THREE.Mesh(cliffGeo, caveMat);
    cliff2.scale.set(0.85, 0.65, 0.85);
    cliff2.position.set(-14.2, 2.0, -3.5);
    this.root.add(cliff1, cliff2);
    this.cameraOccluders.push(cliff1, cliff2);

    this.disposables.push(caveGeo, caveMat, wallCapGeo, shaftGeo, shaftMat, cliffGeo);
  }

  private buildUndergroundLakeAndWaterfalls(isSoftwareGl: boolean): void {
    // 1. Expansive shimmering underground lake surrounding the bridge & arena
    const waterGeo = new THREE.PlaneGeometry(54, 72, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b3f63,
      emissive: 0x082333,
      emissiveIntensity: 0.1,
      roughness: 0.24,
      metalness: 0.08,
      clearcoat: 0.68,
      clearcoatRoughness: 0.2,
      bumpMap: this.textures.waterBump,
      bumpScale: 0.06,
      transparent: true,
      opacity: isSoftwareGl ? 0.84 : 0.88,
    });
    const lake = new THREE.Mesh(waterGeo, waterMat);
    lake.position.set(0, -0.34, 2.0);
    lake.receiveShadow = true;
    this.root.add(lake);

    // Dark seabed plane directly beneath the water
    const bedMat = new THREE.MeshStandardMaterial({
      color: 0x081529,
      roughness: 0.95,
    });
    const seabed = new THREE.Mesh(waterGeo, bedMat);
    seabed.position.set(0, -0.95, 2.0);
    this.root.add(seabed);

    // 2. Tiered cascading waterfalls flowing from left elevated cliffs into the lake
    const wfMat = new THREE.MeshStandardMaterial({
      map: this.textures.waterfallMap,
      color: 0xbae6fd,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.16,
      transparent: true,
      opacity: 0.86,
      roughness: 0.15,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const wfGeoLarge = new THREE.PlaneGeometry(3.8, 9.2, 6, 10);
    const wf1 = new THREE.Mesh(wfGeoLarge, wfMat);
    wf1.position.set(-13.2, 4.1, 6.2);
    wf1.rotation.y = Math.PI * 0.36;
    this.root.add(wf1);

    const wfGeoMid = new THREE.PlaneGeometry(3.2, 5.8, 6, 8);
    const wf2 = new THREE.Mesh(wfGeoMid, wfMat);
    wf2.position.set(-11.8, 2.4, -1.8);
    wf2.rotation.y = Math.PI * 0.28;
    this.root.add(wf2);

    const wfGeoSmall = new THREE.PlaneGeometry(2.6, 3.0, 4, 6);
    const wf3 = new THREE.Mesh(wfGeoSmall, wfMat);
    wf3.position.set(-9.5, 1.0, 3.2);
    wf3.rotation.y = Math.PI * 0.32;
    this.root.add(wf3);

    // Glowing foam rings where waterfalls hit the underground lake
    const foamGeo = new THREE.RingGeometry(0.45, 2.4, 24);
    foamGeo.rotateX(-Math.PI / 2);
    const foamMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const foam1 = new THREE.Mesh(foamGeo, foamMat);
    foam1.position.set(-12.6, -0.28, 6.2);
    const foam2 = new THREE.Mesh(foamGeo, foamMat);
    foam2.position.set(-11.2, -0.28, -1.8);
    foam2.scale.setScalar(0.85);
    this.root.add(foam1, foam2);

    this.disposables.push(
      waterGeo,
      waterMat,
      bedMat,
      wfMat,
      wfGeoLarge,
      wfGeoMid,
      wfGeoSmall,
      foamGeo,
      foamMat,
    );
  }

  private buildWalkwaysAndBossArena(): void {
    const stoneMat = new THREE.MeshStandardMaterial({
      map: this.textures.pathAlbedo,
      bumpMap: this.textures.pathBump,
      bumpScale: 0.28,
      color: 0xb0aeb4,
      roughness: 0.92,
      metalness: 0.02,
    });

    const mossStoneMat = new THREE.MeshStandardMaterial({
      map: this.textures.rockAlbedo,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.42,
      color: 0x777b7f,
      roughness: 0.96,
      metalness: 0.015,
    });

    // 1. Entrance Stone Platform (Rimuru spawn clearing)
    const entranceGeo = new THREE.CylinderGeometry(7.8, 8.8, 1.2, 16);
    const entrance = new THREE.Mesh(entranceGeo, stoneMat);
    entrance.position.set(0, -0.52, 20.2);
    entrance.receiveShadow = true;
    this.root.add(entrance);
    this.cameraOccluders.push(entrance);

    // 2. Ancient Uneven Stone Bridge & Stepping Slabs connecting entrance to boss arena
    const slabGeo = new THREE.BoxGeometry(1, 0.65, 1);
    const bridgeSlabs: Array<[number, number, number, number, number, number]> = [
      [0.0, 15.6, 5.8, 2.8, 0.05, 0.04],
      [-0.35, 13.0, 5.4, 2.7, 0.08, -0.05],
      [0.3, 10.4, 5.6, 2.8, 0.06, 0.03],
      [-0.2, 7.8, 5.8, 2.9, 0.12, -0.02],
      [0.0, 5.1, 6.4, 3.0, 0.24, 0.0], // Ascending step onto circular boss arena
    ];
    bridgeSlabs.forEach(([x, z, w, d, yTop, rotY]) => {
      const slab = new THREE.Mesh(slabGeo, stoneMat);
      slab.scale.set(w, 1.2, d);
      slab.position.set(x, yTop - 0.39, z);
      slab.rotation.y = rotY;
      slab.receiveShadow = true;
      slab.castShadow = true;
      this.root.add(slab);
      this.cameraOccluders.push(slab);
    });

    // 3. Large Circular Stone Boss Arena Platform (radius 13.8m centered at (0, -9.5))
    const arenaGeo = new THREE.CylinderGeometry(13.8, 15.0, 1.4, 36);
    const arena = new THREE.Mesh(arenaGeo, stoneMat);
    arena.position.set(this.arenaCenter.x, -0.35, this.arenaCenter.z);
    arena.receiveShadow = true;
    this.root.add(arena);
    this.cameraOccluders.push(arena);

    // Carved outer rim ring around the circular arena
    const rimGeo = new THREE.TorusGeometry(13.55, 0.34, 8, 48);
    rimGeo.rotateX(Math.PI / 2);
    const rim = new THREE.Mesh(rimGeo, mossStoneMat);
    rim.position.set(this.arenaCenter.x, 0.36, this.arenaCenter.z);
    rim.receiveShadow = true;
    this.root.add(rim);

    // Raised inner serpent boss pedestal inlay
    const daisGeo = new THREE.CylinderGeometry(4.4, 4.9, 0.12, 24);
    const dais = new THREE.Mesh(daisGeo, mossStoneMat);
    dais.position.set(0, 0.36, -11.8);
    dais.receiveShadow = true;
    this.root.add(dais);

    // Glowing arcane floor rune circle around the boss arena center
    const runeTex = this.createArcaneSigilTexture(512, '#38bdf8', '#22c55e');
    const floorRuneGeo = new THREE.PlaneGeometry(17.5, 17.5);
    floorRuneGeo.rotateX(-Math.PI / 2);
    const floorRuneMat = new THREE.MeshBasicMaterial({
      map: runeTex,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.floorRuneRing = new THREE.Mesh(floorRuneGeo, floorRuneMat);
    this.floorRuneRing.position.set(0, 0.44, -10.8);
    this.root.add(this.floorRuneRing);

    this.disposables.push(
      stoneMat,
      mossStoneMat,
      entranceGeo,
      slabGeo,
      arenaGeo,
      rimGeo,
      daisGeo,
      runeTex,
      floorRuneGeo,
      floorRuneMat,
    );
  }

  private buildAncientPillarsAndRuneArchway(): void {
    const ancientStoneMat = new THREE.MeshStandardMaterial({
      map: this.textures.rockAlbedo,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.25,
      color: 0x6f7ea3,
      roughness: 0.85,
      metalness: 0.1,
    });

    const pillarRuneTex = this.createPillarRuneTexture();
    const pillarRuneMat = new THREE.MeshBasicMaterial({
      map: pillarRuneTex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const brazierFlameMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // 4 Ancient Magical Stone Pillars flanking the circular boss arena
    const pillarCoords: Array<[number, number]> = [
      [-10.2, -3.2],
      [10.2, -3.2],
      [-9.8, -16.8],
      [9.8, -16.8],
    ];

    const baseGeo = new THREE.BoxGeometry(2.1, 0.9, 2.1);
    const shaftGeo = new THREE.BoxGeometry(1.35, 5.4, 1.35);
    const capGeo = new THREE.BoxGeometry(1.85, 0.65, 1.85);
    const runePlaneGeo = new THREE.PlaneGeometry(0.95, 3.6);
    const flameGeo = new THREE.OctahedronGeometry(0.42, 0);

    pillarCoords.forEach(([px, pz]) => {
      const group = new THREE.Group();
      group.position.set(px, 0.35, pz);

      const base = new THREE.Mesh(baseGeo, ancientStoneMat);
      base.position.y = 0.45;
      base.castShadow = true;
      base.receiveShadow = true;

      const shaft = new THREE.Mesh(shaftGeo, ancientStoneMat);
      shaft.position.y = 3.6;
      shaft.castShadow = true;
      shaft.receiveShadow = true;

      const cap = new THREE.Mesh(capGeo, ancientStoneMat);
      cap.position.y = 6.55;
      cap.castShadow = true;

      // Glowing cyan rune glyph etched on the arena-facing side of each pillar
      const runeFace = new THREE.Mesh(runePlaneGeo, pillarRuneMat);
      const facingAngle = Math.atan2(-px, -pz - 9.5);
      runeFace.position.set(
        Math.sin(facingAngle) * 0.72,
        3.6,
        Math.cos(facingAngle) * 0.72,
      );
      runeFace.rotation.y = facingAngle;

      // Subtle glowing brazier ember on top of pedestal front
      const flame = new THREE.Mesh(flameGeo, brazierFlameMat);
      flame.position.set(0, 7.25, 0);

      group.add(base, shaft, cap, runeFace, flame);
      this.root.add(group);
      this.cameraOccluders.push(shaft);

      // Solid pillar collision cylinder
      this.colliders.push({ x: px, z: pz, radius: 1.2 });
    });

    // Grand Ancient Stone Archway behind the Black Serpent (matches reference image)
    const archGroup = new THREE.Group();
    archGroup.position.set(0, 0.35, -20.2);

    const archColGeo = new THREE.BoxGeometry(2.0, 9.2, 2.0);
    const archLeft = new THREE.Mesh(archColGeo, ancientStoneMat);
    archLeft.position.set(-6.2, 4.6, 0);
    archLeft.castShadow = true;
    const archRight = new THREE.Mesh(archColGeo, ancientStoneMat);
    archRight.position.set(6.2, 4.6, 0);
    archRight.castShadow = true;

    const archCurveGeo = new THREE.TorusGeometry(6.2, 1.05, 8, 22, Math.PI);
    const archTop = new THREE.Mesh(archCurveGeo, ancientStoneMat);
    archTop.position.set(0, 8.6, 0);
    archTop.castShadow = true;

    // Etched glowing cyan runes on the archway pillars
    const archRuneL = new THREE.Mesh(runePlaneGeo, pillarRuneMat);
    archRuneL.position.set(-6.2, 4.8, 1.05);
    const archRuneR = new THREE.Mesh(runePlaneGeo, pillarRuneMat);
    archRuneR.position.set(6.2, 4.8, 1.05);

    // Giant Glowing Circular Cyan Arcane Sigil Mandala floating in the archway
    const sigilTex = this.createArcaneSigilTexture(512, '#38bdf8', '#818cf8');
    const sigilGeo = new THREE.PlaneGeometry(11.6, 11.6);
    const sigilMat = new THREE.MeshBasicMaterial({
      map: sigilTex,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.arcaneSigilMesh = new THREE.Mesh(sigilGeo, sigilMat);
    this.arcaneSigilMesh.position.set(0, 7.4, -0.35);

    archGroup.add(archLeft, archRight, archTop, archRuneL, archRuneR, this.arcaneSigilMesh);
    this.root.add(archGroup);
    this.cameraOccluders.push(archLeft, archRight);

    this.disposables.push(
      ancientStoneMat,
      pillarRuneTex,
      pillarRuneMat,
      brazierFlameMat,
      baseGeo,
      shaftGeo,
      capGeo,
      runePlaneGeo,
      flameGeo,
      archColGeo,
      archCurveGeo,
      sigilTex,
      sigilGeo,
      sigilMat,
    );
  }

  private buildCrystalClusters(): void {
    const shardGeo = this.createCrystalShardGeometry();
    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x10232d,
      emissiveIntensity: 0.14,
      roughness: 0.24,
      metalness: 0.045,
      clearcoat: 0.72,
      clearcoatRoughness: 0.18,
      flatShading: true,
    });

    const clusters: Array<{
      x: number;
      z: number;
      y: number;
      scale: number;
      count: number;
      collide?: number;
    }> = [
      { x: -6.8, z: 18.8, y: 0.0, scale: 1.5, count: 8, collide: 1.4 }, // Foreground left hero crystal
      { x: 7.4, z: 17.6, y: 0.0, scale: 1.25, count: 6, collide: 1.3 }, // Foreground right crystal
      { x: -10.8, z: 8.6, y: -0.3, scale: 1.65, count: 8 }, // Lake left crystal cluster
      { x: 10.6, z: 7.8, y: -0.3, scale: 1.5, count: 7 }, // Lake right crystal cluster
      { x: -13.4, z: -2.2, y: 0.1, scale: 1.45, count: 6 }, // Arena left flank
      { x: 13.6, z: -1.8, y: 0.1, scale: 1.45, count: 6 }, // Arena right flank
      { x: -13.2, z: -16.5, y: 0.1, scale: 1.6, count: 7 }, // Arena back-left
      { x: 13.4, z: -16.2, y: 0.1, scale: 1.6, count: 7 }, // Arena back-right
    ];

    const matrices: THREE.Matrix4[] = [];
    const colors: THREE.Color[] = [];
    const dummy = new THREE.Object3D();
    const palette = [
      new THREE.Color(0x38bdf8),
      new THREE.Color(0x22d3ee),
      new THREE.Color(0x60a5fa),
      new THREE.Color(0x818cf8),
    ];

    let seed = 31337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    clusters.forEach((cluster) => {
      if (cluster.collide) {
        this.colliders.push({ x: cluster.x, z: cluster.z, radius: cluster.collide });
      }
      for (let i = 0; i < cluster.count; i++) {
        const isMain = i === 0;
        const a = (i / cluster.count) * Math.PI * 2 + rand() * 0.4;
        const spread = isMain ? 0 : 0.35 + rand() * 0.9 * cluster.scale;
        const sx = cluster.scale * (isMain ? 1.1 : 0.44 + rand() * 0.5);
        const sy = cluster.scale * (isMain ? 1.5 : 0.6 + rand() * 0.72);
        dummy.position.set(
          cluster.x + Math.cos(a) * spread,
          cluster.y - 0.15,
          cluster.z + Math.sin(a) * spread,
        );
        dummy.rotation.set(
          isMain ? (rand() - 0.5) * 0.2 : (rand() - 0.5) * 0.68,
          rand() * Math.PI * 2,
          isMain ? (rand() - 0.5) * 0.2 : (rand() - 0.5) * 0.68,
        );
        dummy.scale.set(sx, sy, sx * 0.9);
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
        colors.push(palette[Math.floor(rand() * palette.length)].clone().multiplyScalar(0.68));
      }
    });

    // Hanging cyan crystals from the high rocky ceiling
    const ceilingSpots: Array<[number, number, number]> = [
      [1.5, 16.5, 12.0],
      [-5.5, 16.2, 6.0],
      [7.2, 16.0, 4.0],
      [-3.2, 16.8, -4.0],
      [6.5, 16.4, -10.0],
      [-7.8, 15.8, -15.0],
      [0.5, 16.2, -19.0],
    ];
    ceilingSpots.forEach(([x, y, z]) => {
      for (let i = 0; i < 3; i++) {
        dummy.position.set(x + (rand() - 0.5) * 2.2, y, z + (rand() - 0.5) * 2.2);
        dummy.rotation.set(
          Math.PI + (rand() - 0.5) * 0.25,
          rand() * Math.PI * 2,
          (rand() - 0.5) * 0.25,
        );
        const sc = 0.9 + rand() * 1.1;
        dummy.scale.set(sc * 0.75, sc * 1.65, sc * 0.75);
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
        colors.push(palette[Math.floor(rand() * palette.length)].clone().multiplyScalar(0.68));
      }
    });

    const inst = new THREE.InstancedMesh(shardGeo, crystalMat, matrices.length);
    matrices.forEach((m, i) => {
      inst.setMatrixAt(i, m);
      inst.setColorAt(i, colors[i]);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.castShadow = true;
    inst.receiveShadow = true;
    this.root.add(inst);

    this.disposables.push(shardGeo, crystalMat);
  }

  private buildCaveMushroomsLotusesAndFlora(): void {
    // 1. Luminous purple cave mushrooms along the entrance rocks (matches reference foreground left!)
    const stemGeo = new THREE.CylinderGeometry(0.08, 0.14, 0.65, 8);
    stemGeo.translate(0, 0.32, 0);
    const capGeo = new THREE.SphereGeometry(0.42, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58);
    capGeo.translate(0, 0.55, 0);

    const stemMat = new THREE.MeshStandardMaterial({
      color: 0xd8b4fe,
      emissive: 0x281b34,
      emissiveIntensity: 0.08,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.035,
      roughness: 0.82,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x886f98,
      emissive: 0x291b35,
      emissiveIntensity: 0.12,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.055,
      roughness: 0.68,
    });

    const mushroomSpots: Array<[number, number, number]> = [
      [-4.8, 17.8, 1.35],
      [-5.6, 17.1, 0.95],
      [-4.2, 16.9, 0.72],
      [5.2, 16.4, 1.05],
      [-11.2, 11.2, 1.2],
      [11.8, -6.5, 1.1],
      [-12.2, -10.5, 1.15],
    ];

    mushroomSpots.forEach(([mx, mz, sc]) => {
      const y = Math.max(-0.15, this.getGroundHeight(mx, mz));
      const grp = new THREE.Group();
      grp.position.set(mx, y, mz);
      grp.scale.setScalar(sc);
      grp.add(new THREE.Mesh(stemGeo, stemMat), new THREE.Mesh(capGeo, capMat));
      grp.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.castShadow = true;
          object.receiveShadow = true;
        }
      });
      this.root.add(grp);
    });

    // 2. Floating luminous lavender lotus lilies on the underground lake
    const petalGeo = new THREE.ConeGeometry(0.22, 0.55, 5);
    petalGeo.rotateX(Math.PI * 0.35);
    const lotusMat = new THREE.MeshStandardMaterial({
      color: 0xe9d5ff,
      emissive: 0x35283d,
      emissiveIntensity: 0.12,
      roughness: 0.58,
    });
    const padGeo = new THREE.CircleGeometry(0.68, 14);
    padGeo.rotateX(-Math.PI / 2);
    const padMat = new THREE.MeshStandardMaterial({
      color: 0x115e59,
      roughness: 0.75,
    });

    const lotusCoords: Array<[number, number]> = [
      [-6.8, 12.5],
      [7.4, 11.4],
      [-7.8, 5.2],
      [8.5, 4.6],
    ];
    lotusCoords.forEach(([lx, lz]) => {
      const lGrp = new THREE.Group();
      lGrp.position.set(lx, -0.3, lz);
      lGrp.add(new THREE.Mesh(padGeo, padMat));
      for (let p = 0; p < 6; p++) {
        const petal = new THREE.Mesh(petalGeo, lotusMat);
        const a = (p / 6) * Math.PI * 2;
        petal.position.set(Math.cos(a) * 0.2, 0.12, Math.sin(a) * 0.2);
        petal.rotation.y = -a + Math.PI / 2;
        lGrp.add(petal);
      }
      this.root.add(lGrp);
    });

    this.disposables.push(
      stemGeo,
      capGeo,
      stemMat,
      capMat,
      petalGeo,
      lotusMat,
      padGeo,
      padMat,
    );
  }

  private buildAtmosphericAndPoisonParticles(): void {
    // 1. Drifting cyan-violet cave magicules
    const count = 200;
    const positions = new Float32Array(count * 3);
    const base = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const x = THREE.MathUtils.randFloat(-18, 18);
      const y = THREE.MathUtils.randFloat(0.8, 13.0);
      const z = THREE.MathUtils.randFloat(-26, 24);
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      base[i * 3] = x;
      base[i * 3 + 1] = y;
      base[i * 3 + 2] = z;
    }
    const aGeo = new THREE.BufferGeometry();
    aGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const aMat = new THREE.PointsMaterial({
      color: 0x7dd3fc,
      map: this.textures.particleGlow,
      size: 0.36,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ambientParticles = new THREE.Points(aGeo, aMat);
    this.ambientParticles.frustumCulled = false;
    this.ambientBasePositions = base;
    this.root.add(this.ambientParticles);

    // 2. Swirling green poisonous mist hovering around the Black Serpent's circular arena
    const mistCount = 95;
    const mPos = new Float32Array(mistCount * 3);
    const mBase = new Float32Array(mistCount * 3);
    for (let i = 0; i < mistCount; i++) {
      const angle = (i / mistCount) * Math.PI * 2;
      const r = i % 3 === 0 ? 3.5 + Math.random() * 3.0 : 8.5 + Math.random() * 4.2;
      const x = this.arenaCenter.x + Math.cos(angle) * r;
      const y = 0.55 + Math.random() * 1.4;
      const z = this.arenaCenter.z - 1.2 + Math.sin(angle) * r;
      mPos[i * 3] = x;
      mPos[i * 3 + 1] = y;
      mPos[i * 3 + 2] = z;
      mBase[i * 3] = x;
      mBase[i * 3 + 1] = y;
      mBase[i * 3 + 2] = z;
    }
    const pmGeo = new THREE.BufferGeometry();
    pmGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
    const pmMat = new THREE.PointsMaterial({
      color: 0x4ade80,
      map: this.textures.particleGlow,
      size: 2.4,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.poisonMistParticles = new THREE.Points(pmGeo, pmMat);
    this.poisonMistParticles.frustumCulled = false;
    this.poisonMistBase = mBase;
    this.root.add(this.poisonMistParticles);

    // 3. Waterfall spray mist
    const wfCount = 50;
    const wfPos = new Float32Array(wfCount * 3);
    const wfBase = new Float32Array(wfCount * 3);
    for (let i = 0; i < wfCount; i++) {
      const x = -12.6 + (Math.random() - 0.5) * 3.8;
      const y = Math.random() * 2.2;
      const z = 5.8 + (Math.random() - 0.5) * 4.5;
      wfPos[i * 3] = x;
      wfPos[i * 3 + 1] = y;
      wfPos[i * 3 + 2] = z;
      wfBase[i * 3] = x;
      wfBase[i * 3 + 1] = y;
      wfBase[i * 3 + 2] = z;
    }
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.BufferAttribute(wfPos, 3));
    const wMat = new THREE.PointsMaterial({
      color: 0xbae6fd,
      map: this.textures.particleGlow,
      size: 1.5,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    this.waterfallMist = new THREE.Points(wGeo, wMat);
    this.waterfallMist.frustumCulled = false;
    this.waterfallMistBase = wfBase;
    this.root.add(this.waterfallMist);

    this.disposables.push(aGeo, aMat, pmGeo, pmMat, wGeo, wMat);
  }

  private createCrystalShardGeometry(): THREE.BufferGeometry {
    const rBot = 0.44;
    const rMid = 0.36;
    const midY = 1.75;
    const tipY = 2.65;
    const sides = 7;
    const positions: number[] = [];
    const bot: THREE.Vector3[] = [];
    const mid: THREE.Vector3[] = [];
    const tip = new THREE.Vector3(0.06, tipY, -0.035);

    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 + Math.sin(i * 2.3) * 0.035;
      const lowerRadius = rBot * (0.9 + 0.1 * Math.sin(i * 3.7));
      const upperRadius = rMid * (0.92 + 0.12 * Math.cos(i * 2.6));
      const ridgeY = midY + Math.sin(i * 4.1) * 0.08;
      bot.push(new THREE.Vector3(Math.cos(a) * lowerRadius, 0, Math.sin(a) * lowerRadius));
      mid.push(new THREE.Vector3(Math.cos(a) * upperRadius, ridgeY, Math.sin(a) * upperRadius));
    }
    for (let i = 0; i < sides; i++) {
      const n = (i + 1) % sides;
      positions.push(
        bot[i].x, bot[i].y, bot[i].z,
        mid[i].x, mid[i].y, mid[i].z,
        bot[n].x, bot[n].y, bot[n].z,
        bot[n].x, bot[n].y, bot[n].z,
        mid[i].x, mid[i].y, mid[i].z,
        mid[n].x, mid[n].y, mid[n].z,
        mid[i].x, mid[i].y, mid[i].z,
        tip.x, tip.y, tip.z,
        mid[n].x, mid[n].y, mid[n].z,
      );
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    return geo;
  }

  private createArcaneSigilTexture(
    size: number,
    primaryHex: string,
    secondaryHex: string,
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const cx = size / 2;
    const cy = size / 2;

    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = primaryHex;
    ctx.shadowColor = primaryHex;
    ctx.shadowBlur = 14;

    // Outer double rune circles
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.44, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.37, 0, Math.PI * 2);
    ctx.stroke();

    // Inner sacred hexagram / octagram geometry
    ctx.strokeStyle = secondaryHex;
    ctx.lineWidth = 2.5;
    for (let rot = 0; rot < 2; rot++) {
      ctx.beginPath();
      for (let i = 0; i <= 6; i++) {
        const a = (i / 6) * Math.PI * 2 + rot * (Math.PI / 6);
        const px = cx + Math.cos(a) * size * 0.36;
        const py = cy + Math.sin(a) * size * 0.36;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // Arcane tick glyphs around ring
    ctx.strokeStyle = primaryHex;
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const r1 = size * 0.385;
      const r2 = size * 0.425;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.stroke();
    }

    // Center inner circle
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.16, 0, Math.PI * 2);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createPillarRuneTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 128, 512);
    ctx.strokeStyle = '#7dd3fc';
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 16;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Vertical ancient diamond-spear rune matching the reference pillars
    ctx.beginPath();
    ctx.moveTo(64, 54);
    ctx.lineTo(64, 448);
    ctx.moveTo(64, 92);
    ctx.lineTo(94, 154);
    ctx.lineTo(64, 216);
    ctx.lineTo(34, 154);
    ctx.closePath();
    ctx.moveTo(32, 266);
    ctx.lineTo(96, 266);
    ctx.moveTo(64, 304);
    ctx.lineTo(90, 360);
    ctx.lineTo(64, 412);
    ctx.lineTo(38, 360);
    ctx.closePath();
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  setGraphicsQuality(quality: GraphicsQuality, isSoftwareGl: boolean): void {
    if (this.keyLight) {
      this.keyLight.castShadow = !isSoftwareGl && quality !== 'low';
      const mapSize =
        isSoftwareGl || quality === 'low'
          ? 512
          : quality === 'medium'
            ? 1024
            : 2048;
      if (this.keyLight.shadow.mapSize.width !== mapSize) {
        this.keyLight.shadow.mapSize.set(mapSize, mapSize);
        this.keyLight.shadow.map?.dispose();
        this.keyLight.shadow.map = null;
      }
    }
    if (this.ambientParticles) {
      this.ambientParticles.visible = quality !== 'low';
    }
  }

  update(delta: number, elapsed: number): void {
    // Scroll waterfalls & gentle lake ripples
    this.textures.waterfallMap.offset.y += delta * 1.25;
    this.textures.waterBump.offset.x += delta * 0.065;
    this.textures.waterBump.offset.y -= delta * 0.05;

    // Slow mystical rotation of archway & arena floor rune mandalas
    if (this.arcaneSigilMesh) {
      this.arcaneSigilMesh.rotation.z += delta * 0.14;
    }
    if (this.floorRuneRing) {
      this.floorRuneRing.rotation.z -= delta * 0.08;
    }

    // Subtle organic light pulse
    for (let i = 0; i < this.pulsingLights.length; i++) {
      const pl = this.pulsingLights[i];
      pl.light.intensity =
        pl.baseIntensity + Math.sin(elapsed * 1.5 + pl.phase) * Math.min(0.6, pl.baseIntensity * 0.08);
    }

    // Drift ambient blue magicules
    if (this.ambientParticles && this.ambientBasePositions && this.ambientParticles.visible) {
      const posAttr = this.ambientParticles.geometry.attributes
        .position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const base = this.ambientBasePositions;
      for (let i = 0; i < posAttr.count; i++) {
        const i3 = i * 3;
        arr[i3] = base[i3] + Math.sin(elapsed * 0.4 + i * 0.6) * 0.6;
        arr[i3 + 1] = base[i3 + 1] + Math.sin(elapsed * 0.6 + i * 1.0) * 0.45;
      }
      posAttr.needsUpdate = true;
    }

    // Gently swirl green poisonous arena mist
    if (this.poisonMistParticles && this.poisonMistBase) {
      const posAttr = this.poisonMistParticles.geometry.attributes
        .position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const base = this.poisonMistBase;
      for (let i = 0; i < posAttr.count; i++) {
        const i3 = i * 3;
        arr[i3] = base[i3] + Math.sin(elapsed * 0.55 + i * 0.8) * 0.85;
        arr[i3 + 1] = base[i3 + 1] + Math.sin(elapsed * 0.8 + i * 1.1) * 0.35;
        arr[i3 + 2] = base[i3 + 2] + Math.cos(elapsed * 0.5 + i * 0.7) * 0.85;
      }
      posAttr.needsUpdate = true;
    }

    // Waterfall mist spray
    if (this.waterfallMist && this.waterfallMistBase) {
      const posAttr = this.waterfallMist.geometry.attributes
        .position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const base = this.waterfallMistBase;
      for (let i = 0; i < posAttr.count; i++) {
        const i3 = i * 3;
        const cycle = (elapsed * 0.72 + i * 0.19) % 1;
        arr[i3] = base[i3] + cycle * 1.1;
        arr[i3 + 1] = -0.15 + cycle * 2.2;
      }
      posAttr.needsUpdate = true;
    }
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.root);
    this.disposables.forEach((d) => d.dispose());
    this.disposables.length = 0;
    this.colliders.length = 0;
    this.cameraOccluders.length = 0;
    this.pulsingLights.length = 0;
  }
}
