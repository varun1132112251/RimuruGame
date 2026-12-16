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
 * LEVEL 3: SPIDER'S LAIR — The Ancient Web Cavern
 * Seamless continuation of the underground crystal cavern tunnel system from Levels 1 & 2:
 * - Massive vaulted dark-blue & deep-purple underground cavern shell
 * - Glowing cyan/blue crystal clusters & large hanging ceiling crystals
 * - Purple bioluminescent mushrooms & subtle damp cave flora
 * - Underground reflective water pools & small flanking cave waterfalls
 * - Uneven ancient stone pathways leading into a spacious circular spider boss arena
 * - Large procedural spider webs covering cave walls, ceilings, archway & pillars,
 *   plus 3D silk strands connecting rocks, hanging crystals, and formations
 * - Purple & cyan atmospheric lighting, dramatic light shafts, and subtle floating particles.
 */
export class Level3SpidersLair extends LevelBase {
  public readonly descriptor: LevelDescriptor = {
    id: 3,
    name: "LEVEL 3: SPIDER'S LAIR",
    shortTitle: "Spider's Lair",
    subtitle: 'The Ancient Web Cavern',
    objective: 'Defeat the Giant Spider.',
    bossName: 'Giant Spider',
    implemented: true,
    rewardAbility: 'web_shooter',
    playerLevel: 3,
    playerMaxHp: 180,
    playerMaxMp: 100,
  };

  private readonly textures: ProceduralTextureSet;
  private readonly disposables: Array<
    THREE.BufferGeometry | THREE.Material | THREE.Texture
  > = [];
  private readonly pulsingLights: PulsingLightRef[] = [];

  private keyLight: THREE.DirectionalLight | null = null;
  private ambientParticles: THREE.Points | null = null;
  private ambientBasePositions: Float32Array | null = null;
  private waterfallMist: THREE.Points | null = null;
  private waterfallMistBase: Float32Array | null = null;
  private floorWebSigil: THREE.Mesh | null = null;
  private webTexture: THREE.CanvasTexture | null = null;

  private readonly arenaCenter = new THREE.Vector3(0, 0.35, -10.5);
  private readonly arenaRadius = 14.5;
  private readonly waterfallPos = new THREE.Vector3(-14.2, 3.6, 5.2);

  constructor(textures: ProceduralTextureSet) {
    super();
    this.textures = textures;
  }

  getPlayerSpawn(): THREE.Vector3 {
    const x = 0;
    const z = 21.2;
    return new THREE.Vector3(x, this.getGroundHeight(x, z), z);
  }

  getBossSpawn(): THREE.Vector3 {
    const x = 0;
    const z = -13.0;
    return new THREE.Vector3(x, this.getGroundHeight(x, z), z);
  }

  getWaterfallPosition(): THREE.Vector3 {
    return this.waterfallPos;
  }

  getArenaCenter(): THREE.Vector3 {
    return this.arenaCenter;
  }

  getArenaRadius(): number {
    return this.arenaRadius;
  }

  getGroundHeight(x: number, z: number): number {
    const ripple = Math.sin(x * 0.28) * Math.cos(z * 0.26) * 0.055;

    // Spacious circular spider boss arena centered at (0, -10.5)
    const distArena = Math.hypot(x - this.arenaCenter.x, z - this.arenaCenter.z);
    if (distArena <= this.arenaRadius + 0.85) {
      return 0.35 + ripple * 0.45;
    }

    // Uneven ancient stone bridge & ramp from z = +3.5 to z = +17.2
    if (z >= 3.5 && z <= 17.2 && Math.abs(x) <= 4.7) {
      const rampT = THREE.MathUtils.clamp((7.0 - z) / 3.5, 0, 1);
      return THREE.MathUtils.lerp(0.08, 0.35, rampT) + ripple;
    }

    // Entrance crystal clearing around (0, 21.2)
    const distEntrance = Math.hypot(x, z - 21.2);
    if (distEntrance <= 8.0) {
      return 0.08 + ripple;
    }

    // Shallow underground water pool basin
    return -0.68;
  }

  /**
   * Smooth navigable union of Entrance Clearing + Ancient Stone Walkway + Circular Boss Arena,
   * with solid circle colliders for arena pillars & flanking boulders so Rimuru never gets stuck.
   */
  resolveActorCollision(position: THREE.Vector3, radius: number): void {
    const arenaR = this.arenaRadius - 0.7 - radius;
    const entranceZ = 21.2;
    const entranceR = 7.2 - radius;
    const bridgeHalfW = 3.8 - Math.min(0.6, radius * 0.55);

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
      position.z <= 18.2 &&
      Math.abs(position.x) <= bridgeHalfW;

    if (!insideArena && !insideEntrance && !insideBridge) {
      if (position.z < 3.6) {
        const inv = dArena > 0.0001 ? arenaR / dArena : 1;
        position.x = this.arenaCenter.x + dxArena * inv;
        position.z = this.arenaCenter.z + dzArena * inv;
      } else if (position.z > 16.6) {
        const inv = dEnt > 0.0001 ? entranceR / dEnt : 1;
        position.x = dxEnt * inv;
        position.z = entranceZ + dzEnt * inv;
      } else {
        position.x = THREE.MathUtils.clamp(position.x, -bridgeHalfW, bridgeHalfW);
      }
    }

    // Smooth circular push-out from stone pillars & perimeter boulders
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
    // Deep midnight-indigo & violet underground crystal cavern atmosphere
    scene.background = new THREE.Color(0x05070c);
    scene.fog = new THREE.FogExp2(0x090c12, 0.017);

    this.webTexture = this.createSpiderWebTexture();
    this.disposables.push(this.webTexture);

    this.buildLighting(isSoftwareGl);
    this.buildCavernShellAndLightShafts();
    this.buildUndergroundWaterAndWaterfalls(isSoftwareGl);
    this.buildStonePathwaysAndBossArena();
    this.buildArenaPillarsAndWebArchway();
    this.buildCrystalsAndHangingStalactites();
    this.buildPurpleMushroomsAndCaveFlora();
    this.buildSpiderWebsAndSilkStrands();
    this.buildFloatingParticles();

    scene.add(this.root);
  }

  private buildLighting(isSoftwareGl: boolean): void {
    // Cyan skylight + deep purple cavern bounce
    const hemi = new THREE.HemisphereLight(0x7891a5, 0x211b28, 0.52);
    hemi.position.set(0, 34, 0);
    this.root.add(hemi);

    const ambient = new THREE.AmbientLight(0x292634, 0.16);
    this.root.add(ambient);

    // Dramatic angled key light pouring through upper cavern rift
    const keyLight = new THREE.DirectionalLight(0xc2b8c8, 0.82);
    keyLight.position.set(-11, 29, 13);
    keyLight.target.position.set(0, 0, -9);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(isSoftwareGl ? 512 : 2048, isSoftwareGl ? 512 : 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 74;
    const d = 27;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.03;
    this.root.add(keyLight);
    this.root.add(keyLight.target);
    this.keyLight = keyLight;

    // Cyan counter-rim light to sculpt spider chitin & wet cavern rock facets
    const rimLight = new THREE.DirectionalLight(0x527085, 0.28);
    rimLight.position.set(16, 15, -24);
    this.root.add(rimLight);

    // Purple and cyan atmospheric crystal/web accent point lights
    const spots: Array<[number, number, number, number, number, number]> = [
      [-9.5, 3.6, 18.5, 0x527f91, 5.5, 17], // Entrance left crystal pool
      [9.5, 3.2, 16.5, 0x765d82, 4.5, 15], // Entrance right mushroom pool
      [-13.5, 5.2, 5.2, 0x527f91, 6.5, 18], // Left waterfall
      [13.5, 4.4, 2.0, 0x625b82, 4.5, 16], // Right cascade
      [0.0, 8.2, -11.5, 0x594868, 6, 20], // Boss arena local fill
      [0.0, 6.4, -22.5, 0x527688, 5.5, 18], // Web archway local fill
    ];

    spots.forEach(([x, y, z, color, intensity, distance], idx) => {
      const pl = new THREE.PointLight(color, intensity, distance, 1.48);
      pl.position.set(x, y, z);
      this.root.add(pl);
      this.pulsingLights.push({
        light: pl,
        baseIntensity: intensity,
        phase: idx * 1.38,
      });
    });
  }

  private buildCavernShellAndLightShafts(): void {
    // Vaulted dark blue & deep purple underground tunnel cavern (z = +38 to -45)
    const lengthSegs = 72;
    const radialSegs = 36;
    const zStart = 38;
    const zEnd = -45;

    const vertices: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let iz = 0; iz <= lengthSegs; iz++) {
      const vz = iz / lengthSegs;
      const z = THREE.MathUtils.lerp(zStart, zEnd, vz);
      const halfW =
        z > 10
          ? 20.5
          : z > -26
            ? 26.2
            : Math.max(15.0, 26.2 - (-26 - z) * 0.55);
      const vaultH = z > -26 ? 20.5 : 16.5;

      for (let ir = 0; ir <= radialSegs; ir++) {
        const vr = ir / radialSegs;
        const angle = THREE.MathUtils.lerp(-0.12, Math.PI + 0.12, vr);

        const rockNoise =
          Math.sin(z * 0.23 + angle * 3.5) * 1.5 +
          Math.cos(z * 0.51 - angle * 5.2) * 0.72 +
          Math.sin(z * 0.13 + angle * 2.2) * 1.15 +
          Math.sin(z * 1.08 + angle * 12.4) * 0.2 +
          Math.cos(z * 1.86 - angle * 17.8) * 0.095;

        const rX = halfW + rockNoise;
        const rY = vaultH + rockNoise * 0.78;
        const x = Math.cos(angle) * rX;
        const y = Math.sin(angle) * rY - 1.2;

        vertices.push(x, y, z);
        uvs.push(vr * 4.2, vz * 6.2);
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

    const shellGeo = new THREE.BufferGeometry();
    shellGeo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    shellGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    shellGeo.setIndex(indices);
    shellGeo.computeVertexNormals();

    const shellMat = new THREE.MeshStandardMaterial({
      color: 0x716a70, // Neutral slate tint keeps texture detail legible in low light
      map: this.textures.rockAlbedo,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.68,
      roughness: 0.97,
      metalness: 0.015,
      side: THREE.DoubleSide,
    });

    const shellMesh = new THREE.Mesh(shellGeo, shellMat);
    shellMesh.receiveShadow = true;
    this.root.add(shellMesh);
    this.disposables.push(shellGeo, shellMat);

    // Far northern deep cave tunnel wall (z = -43) & rear entry tunnel cap (z = 40.5, well behind camera)
    const wallGeo = new THREE.DodecahedronGeometry(21, 2);
    const northWall = new THREE.Mesh(wallGeo, shellMat);
    northWall.position.set(0, 7.5, -43.5);
    northWall.scale.set(1.42, 0.95, 0.42);
    this.root.add(northWall);

    const southWall = new THREE.Mesh(wallGeo, shellMat);
    southWall.position.set(0, 7.5, 40.5);
    southWall.scale.set(1.25, 0.9, 0.34);
    this.root.add(southWall);
    this.disposables.push(wallGeo);

    // Dramatic purple & cyan light shafts piercing through cave ceiling openings
    const shaftGeo = new THREE.CylinderGeometry(1.5, 6.2, 26, 18, 1, true);
    const shaftConfigs: Array<[number, number, number, number, number, number]> = [
      [-6.5, 12.2, 5.5, 0.22, -0.26, 0x7dd3fc],
      [4.5, 13.0, -9.5, -0.18, 0.2, 0xc084fc],
      [-4.2, 12.6, -14.8, 0.16, 0.14, 0x38bdf8],
    ];

    shaftConfigs.forEach(([x, y, z, rx, rz, colorHex], i) => {
      const shaftMat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: i === 1 ? 0.035 : 0.028,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const shaft = new THREE.Mesh(shaftGeo, shaftMat);
      shaft.position.set(x, y, z);
      shaft.rotation.set(rx, 0, rz);
      this.root.add(shaft);
      this.disposables.push(shaftMat);
    });
    this.disposables.push(shaftGeo);
  }

  private buildUndergroundWaterAndWaterfalls(isSoftwareGl: boolean): void {
    // Deep recessed lake floor
    const bedGeo = new THREE.PlaneGeometry(58, 78);
    bedGeo.rotateX(-Math.PI / 2);
    const bedMat = new THREE.MeshStandardMaterial({
      color: 0x0b102c,
      roughness: 0.95,
      metalness: 0.05,
    });
    const bed = new THREE.Mesh(bedGeo, bedMat);
    bed.position.set(0, -1.12, -2);
    this.root.add(bed);
    this.disposables.push(bedGeo, bedMat);

    // Reflective dark turquoise-indigo underground water pools
    const waterGeo = new THREE.PlaneGeometry(56, 76);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x164e63,
      emissive: 0x080d15,
      emissiveIntensity: 0.08,
      bumpMap: this.textures.waterBump,
      bumpScale: 0.055,
      roughness: isSoftwareGl ? 0.22 : 0.11,
      metalness: 0.18,
      clearcoat: isSoftwareGl ? 0.35 : 0.9,
      clearcoatRoughness: 0.12,
      transparent: true,
      opacity: 0.87,
    });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.set(0, -0.28, -2);
    water.receiveShadow = true;
    this.root.add(water);
    this.disposables.push(waterGeo, waterMat);

    // Two small cascading underground waterfalls (left & right cave walls)
    const wfMat = new THREE.MeshBasicMaterial({
      map: this.textures.waterfallMap,
      color: 0x748b99,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    const foamMat = new THREE.MeshBasicMaterial({
      color: 0x8d9aa2,
      transparent: true,
      opacity: 0.24,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    const ledgeMat = new THREE.MeshStandardMaterial({
      color: 0x262952,
      map: this.textures.rockAlbedo,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.55,
      roughness: 0.96,
    });

    const wfGeo1 = new THREE.PlaneGeometry(3.2, 9.8);
    const wfGeo2 = new THREE.PlaneGeometry(2.3, 7.6);
    const foamGeo = new THREE.RingGeometry(0.6, 2.2, 24);
    foamGeo.rotateX(-Math.PI / 2);
    const ledgeGeo = new THREE.DodecahedronGeometry(2.6, 1);

    // Left Waterfall
    const leftWf = new THREE.Mesh(wfGeo1, wfMat);
    leftWf.position.set(-14.2, 4.4, 5.2);
    leftWf.rotation.y = Math.PI * 0.34;
    this.root.add(leftWf);

    const leftLedge = new THREE.Mesh(ledgeGeo, ledgeMat);
    leftLedge.position.set(-15.5, 9.2, 4.6);
    leftLedge.scale.set(1.3, 0.55, 1.1);
    this.root.add(leftLedge);

    const leftFoam = new THREE.Mesh(foamGeo, foamMat);
    leftFoam.position.set(-13.6, -0.23, 5.4);
    this.root.add(leftFoam);

    // Right Smaller Waterfall
    const rightWf = new THREE.Mesh(wfGeo2, wfMat);
    rightWf.position.set(14.4, 3.4, 2.0);
    rightWf.rotation.y = -Math.PI * 0.38;
    this.root.add(rightWf);

    const rightLedge = new THREE.Mesh(ledgeGeo, ledgeMat);
    rightLedge.position.set(15.6, 7.1, 1.6);
    rightLedge.scale.set(1.1, 0.5, 1.0);
    this.root.add(rightLedge);

    const rightFoam = new THREE.Mesh(foamGeo, foamMat);
    rightFoam.position.set(13.8, -0.23, 2.2);
    rightFoam.scale.setScalar(0.8);
    this.root.add(rightFoam);

    this.disposables.push(wfMat, foamMat, ledgeMat, wfGeo1, wfGeo2, foamGeo, ledgeGeo);
  }

  private buildStonePathwaysAndBossArena(): void {
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x474a7a,
      map: this.textures.pathAlbedo,
      bumpMap: this.textures.pathBump,
      bumpScale: 0.34,
      roughness: 0.86,
      metalness: 0.08,
    });

    const rimStoneMat = new THREE.MeshStandardMaterial({
      color: 0x2f2d59,
      map: this.textures.rockAlbedo,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.42,
      roughness: 0.9,
      metalness: 0.07,
    });

    // 1. Entrance clearing stone island at (0, 21.2)
    const entranceGeo = new THREE.CylinderGeometry(8.2, 9.5, 1.2, 24);
    const entrance = new THREE.Mesh(entranceGeo, stoneMat);
    entrance.position.set(0, -0.52, 21.2);
    entrance.receiveShadow = true;
    this.root.add(entrance);

    // 2. Uneven ancient stone bridge slabs connecting entrance to boss arena
    const slabGeo = new THREE.BoxGeometry(1, 0.72, 1);
    const slabs: Array<[number, number, number, number, number, number]> = [
      [0, 15.8, 7.2, 2.9, 0.03, 0.02],
      [-0.25, 13.0, 7.5, 3.0, -0.04, 0.04],
      [0.2, 10.2, 7.2, 3.0, 0.03, -0.03],
      [-0.15, 7.4, 7.6, 3.0, -0.02, 0.02],
      [0, 4.8, 8.8, 3.2, 0.0, 0.0],
    ];
    slabs.forEach(([x, z, w, d, rotY, tiltZ]) => {
      const mesh = new THREE.Mesh(slabGeo, stoneMat);
      mesh.position.set(x, this.getGroundHeight(x, z) - 0.36, z);
      mesh.scale.set(w, 1, d);
      mesh.rotation.set(0, rotY, tiltZ);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      this.root.add(mesh);
    });

    // 3. Large circular boss arena stone dais centered at (0, 0.35, -10.5), radius 14.5m
    const arenaGeo = new THREE.CylinderGeometry(
      this.arenaRadius + 0.5,
      this.arenaRadius + 1.9,
      1.5,
      40,
    );
    const arena = new THREE.Mesh(arenaGeo, stoneMat);
    arena.position.set(this.arenaCenter.x, -0.4, this.arenaCenter.z);
    arena.receiveShadow = true;
    this.root.add(arena);

    // Outer stepped ancient stone ring framing the circular arena
    const rimRingGeo = new THREE.TorusGeometry(this.arenaRadius + 0.15, 0.48, 8, 44);
    rimRingGeo.rotateX(Math.PI / 2);
    const rimRing = new THREE.Mesh(rimRingGeo, rimStoneMat);
    rimRing.position.set(this.arenaCenter.x, 0.32, this.arenaCenter.z);
    rimRing.receiveShadow = true;
    this.root.add(rimRing);

    // Subtle translucent purple-cyan ancient spider-web mandala etched onto arena floor
    const floorWebGeo = new THREE.PlaneGeometry(17.5, 17.5);
    floorWebGeo.rotateX(-Math.PI / 2);
    const floorWebMat = new THREE.MeshBasicMaterial({
      map: this.webTexture,
      color: 0x9d9aa2,
      transparent: true,
      opacity: 0.15,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    this.floorWebSigil = new THREE.Mesh(floorWebGeo, floorWebMat);
    this.floorWebSigil.position.set(this.arenaCenter.x, 0.41, this.arenaCenter.z);
    this.root.add(this.floorWebSigil);

    // Flanking mossy rocky boulders framing the entrance & bridge sides (non-blocking)
    const rockGeo = new THREE.DodecahedronGeometry(1.6, 1);
    const boulders: Array<[number, number, number, number, boolean]> = [
      [-6.8, 17.8, 1.5, 1.15, true],
      [6.9, 17.6, 1.4, 1.1, true],
      [-7.6, 23.4, 1.8, 1.4, false],
      [7.8, 23.2, 1.7, 1.35, false],
      [-11.8, -1.5, 2.4, 1.9, false],
      [12.2, -1.2, 2.3, 1.85, false],
      [-15.6, -10.5, 2.9, 2.4, false],
      [15.8, -10.2, 2.8, 2.3, false],
      [-12.8, -21.2, 2.6, 2.1, false],
      [12.6, -21.0, 2.7, 2.2, false],
    ];
    boulders.forEach(([x, z, sx, sy, collide], idx) => {
      const m = new THREE.Mesh(rockGeo, rimStoneMat);
      m.position.set(x, -0.15 + sy * 0.32, z);
      m.scale.set(sx, sy, sx * 0.92);
      m.rotation.set(idx * 0.4, idx * 1.1, idx * 0.2);
      m.castShadow = true;
      m.receiveShadow = true;
      this.root.add(m);
      if (collide) {
        this.colliders.push({ x, z, radius: sx * 0.72 });
      }
    });

    this.disposables.push(
      stoneMat,
      rimStoneMat,
      entranceGeo,
      slabGeo,
      arenaGeo,
      rimRingGeo,
      floorWebGeo,
      floorWebMat,
      rockGeo,
    );
  }

  private buildArenaPillarsAndWebArchway(): void {
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x383668,
      map: this.textures.rockAlbedo,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.4,
      roughness: 0.85,
      metalness: 0.1,
    });
    const runeBandMat = new THREE.MeshStandardMaterial({
      color: 0x665d70,
      emissive: 0x21162c,
      emissiveIntensity: 0.16,
      roughness: 0.72,
    });

    const shaftGeo = new THREE.CylinderGeometry(0.95, 1.22, 8.8, 8);
    const capGeo = new THREE.BoxGeometry(2.6, 0.75, 2.6);
    const bandGeo = new THREE.TorusGeometry(1.06, 0.08, 6, 16);
    bandGeo.rotateX(Math.PI / 2);

    // 4 ancient stone pillars positioned neatly around the outer rim of the circular boss arena
    const pillarPositions: Array<[number, number]> = [
      [-9.8, -4.2],
      [9.8, -4.2],
      [-10.4, -17.0],
      [10.4, -17.0],
    ];

    pillarPositions.forEach(([px, pz]) => {
      const g = new THREE.Group();
      g.position.set(px, 0.35, pz);

      const shaft = new THREE.Mesh(shaftGeo, pillarMat);
      shaft.position.y = 4.4;
      shaft.castShadow = true;
      shaft.receiveShadow = true;

      const base = new THREE.Mesh(capGeo, pillarMat);
      base.position.y = 0.35;
      base.receiveShadow = true;

      const cap = new THREE.Mesh(capGeo, pillarMat);
      cap.position.y = 8.9;
      cap.castShadow = true;

      const band1 = new THREE.Mesh(bandGeo, runeBandMat);
      band1.position.y = 3.2;
      const band2 = new THREE.Mesh(bandGeo, runeBandMat);
      band2.position.y = 6.2;

      g.add(shaft, base, cap, band1, band2);
      this.root.add(g);
      this.cameraOccluders.push(shaft);
      this.colliders.push({ x: px, z: pz, radius: 1.32 });
    });

    // Monumental ancient stone archway at the far north of the boss arena (z = -24.0)
    const archGroup = new THREE.Group();
    archGroup.position.set(0, 0.35, -24.2);

    const archColGeo = new THREE.CylinderGeometry(1.2, 1.5, 10.6, 10);
    const leftArchCol = new THREE.Mesh(archColGeo, pillarMat);
    leftArchCol.position.set(-6.4, 5.3, 0);
    const rightArchCol = new THREE.Mesh(archColGeo, pillarMat);
    rightArchCol.position.set(6.4, 5.3, 0);

    const archSpanGeo = new THREE.TorusGeometry(6.4, 1.12, 8, 22, Math.PI);
    const archSpan = new THREE.Mesh(archSpanGeo, pillarMat);
    archSpan.position.set(0, 10.2, 0);

    archGroup.add(leftArchCol, rightArchCol, archSpan);
    this.root.add(archGroup);

    this.disposables.push(
      pillarMat,
      runeBandMat,
      shaftGeo,
      capGeo,
      bandGeo,
      archColGeo,
      archSpanGeo,
    );
  }

  private buildCrystalsAndHangingStalactites(): void {
    // Faceted glowing cyan, blue, and violet crystal formations + hanging ceiling crystals
    const crystalGeo = new THREE.CylinderGeometry(0.06, 0.56, 2.7, 6, 1);
    crystalGeo.translate(0, 1.35, 0);

    const cyanMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x071722,
      emissiveIntensity: 0.18,
      roughness: 0.28,
      metalness: 0.035,
      clearcoat: 0.65,
      clearcoatRoughness: 0.2,
    });

    const violetMat = new THREE.MeshPhysicalMaterial({
      color: 0xc084fc,
      emissive: 0x1b0d20,
      emissiveIntensity: 0.16,
      roughness: 0.3,
      metalness: 0.035,
      clearcoat: 0.6,
      clearcoatRoughness: 0.22,
    });

    const groundClusters: Array<[number, number, number, number, boolean]> = [
      // Entrance & walkway flanking crystals
      [-7.4, 0.0, 20.5, 1.25, true],
      [7.6, 0.0, 19.8, 1.15, false],
      [-8.8, -0.25, 12.8, 1.4, true],
      [8.6, -0.25, 11.4, 1.3, false],
      [-10.4, -0.25, 5.2, 1.45, true],
      [10.2, -0.25, 4.6, 1.25, true],
      // Boss arena perimeter crystals
      [-14.6, 0.1, -5.0, 1.5, false],
      [14.8, 0.1, -4.8, 1.45, true],
      [-15.4, 0.1, -13.5, 1.6, true],
      [15.4, 0.1, -13.2, 1.55, false],
      [-9.5, 0.2, -23.6, 1.75, true],
      [9.5, 0.2, -23.6, 1.75, true],
      [0.0, 0.1, -26.5, 1.85, false],
    ];

    const cyanTransforms: THREE.Matrix4[] = [];
    const violetTransforms: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    let seed = 3107;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Ground crystal clusters
    groundClusters.forEach(([cx, cy, cz, scale, isCyan]) => {
      const shards = 4 + Math.floor(rand() * 3);
      for (let i = 0; i < shards; i++) {
        const a = (i / shards) * Math.PI * 2 + rand() * 0.5;
        const r = i === 0 ? 0 : 0.38 + rand() * 0.72;
        dummy.position.set(cx + Math.cos(a) * r, cy, cz + Math.sin(a) * r);
        dummy.rotation.set(
          (rand() - 0.5) * 0.48,
          rand() * Math.PI * 2,
          (rand() - 0.5) * 0.48,
        );
        const hScale = scale * (i === 0 ? 1.15 : 0.58 + rand() * 0.55);
        const wScale = scale * (0.62 + rand() * 0.45);
        dummy.scale.set(wScale, hScale, wScale);
        dummy.updateMatrix();
        if (isCyan) cyanTransforms.push(dummy.matrix.clone());
        else violetTransforms.push(dummy.matrix.clone());
      }
    });

    // Large hanging ceiling crystals descending from the vaulted roof
    const hangingClusters: Array<[number, number, number, number, boolean]> = [
      [-7.5, 17.6, 14.5, 1.65, true],
      [8.2, 17.2, 12.2, 1.55, true],
      [-10.2, 18.4, 2.0, 1.85, false],
      [10.5, 18.2, 0.5, 1.8, true],
      [-8.6, 19.2, -9.2, 2.0, true],
      [8.8, 19.0, -9.8, 1.95, false],
      [0.0, 19.6, -14.5, 2.1, true],
      [-5.5, 18.6, -21.0, 1.85, true],
      [5.5, 18.6, -21.0, 1.85, false],
    ];

    hangingClusters.forEach(([cx, cy, cz, scale, isCyan]) => {
      const shards = 3 + Math.floor(rand() * 2);
      for (let i = 0; i < shards; i++) {
        const a = (i / shards) * Math.PI * 2 + rand() * 0.6;
        const r = i === 0 ? 0 : 0.55 + rand() * 0.9;
        dummy.position.set(cx + Math.cos(a) * r, cy, cz + Math.sin(a) * r);
        // Invert vertically so crystals hang downward from the cavern ceiling
        dummy.rotation.set(
          Math.PI + (rand() - 0.5) * 0.34,
          rand() * Math.PI * 2,
          (rand() - 0.5) * 0.34,
        );
        const hScale = scale * (i === 0 ? 1.25 : 0.65 + rand() * 0.55);
        const wScale = scale * (0.65 + rand() * 0.4);
        dummy.scale.set(wScale, hScale, wScale);
        dummy.updateMatrix();
        if (isCyan) cyanTransforms.push(dummy.matrix.clone());
        else violetTransforms.push(dummy.matrix.clone());
      }
    });

    const cyanMesh = new THREE.InstancedMesh(crystalGeo, cyanMat, cyanTransforms.length);
    cyanTransforms.forEach((mat, i) => cyanMesh.setMatrixAt(i, mat));
    cyanMesh.instanceMatrix.needsUpdate = true;
    cyanMesh.castShadow = true;
    cyanMesh.receiveShadow = true;
    this.root.add(cyanMesh);

    const violetMesh = new THREE.InstancedMesh(
      crystalGeo,
      violetMat,
      violetTransforms.length,
    );
    violetTransforms.forEach((mat, i) => violetMesh.setMatrixAt(i, mat));
    violetMesh.instanceMatrix.needsUpdate = true;
    violetMesh.castShadow = true;
    violetMesh.receiveShadow = true;
    this.root.add(violetMesh);

    this.disposables.push(crystalGeo, cyanMat, violetMat);
  }

  private buildPurpleMushroomsAndCaveFlora(): void {
    // Purple bioluminescent cavern mushrooms matching the underground world palette
    const stemGeo = new THREE.CylinderGeometry(0.08, 0.14, 0.9, 8);
    stemGeo.translate(0, 0.45, 0);
    const capGeo = new THREE.SphereGeometry(0.54, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
    capGeo.translate(0, 0.82, 0);

    const stemMat = new THREE.MeshStandardMaterial({
      color: 0x9b8b9f,
      emissive: 0x1b1021,
      emissiveIntensity: 0.08,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.035,
      roughness: 0.86,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x76657f,
      emissive: 0x21152a,
      emissiveIntensity: 0.14,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.055,
      roughness: 0.76,
    });

    const mushroomGroups: Array<[number, number, number]> = [
      [-5.2, 19.4, 1.05],
      [5.5, 19.2, 0.95],
      [-4.6, 13.8, 0.85],
      [4.8, 12.2, 0.92],
      [-5.0, 6.2, 0.9],
      [5.2, 5.8, 0.88],
      [-11.6, -5.5, 1.15],
      [11.5, -5.2, 1.1],
      [-12.2, -16.2, 1.2],
      [12.0, -16.5, 1.15],
      [-7.2, -22.2, 1.0],
      [7.4, -22.0, 1.05],
    ];

    mushroomGroups.forEach(([mx, mz, scale], idx) => {
      const baseY = Math.max(-0.15, this.getGroundHeight(mx, mz));
      const count = 3;
      for (let i = 0; i < count; i++) {
        const a = idx * 1.1 + i * 2.15;
        const r = i === 0 ? 0 : 0.46 + i * 0.22;
        const s = scale * (i === 0 ? 1.0 : 0.56 + (i % 2) * 0.22);
        const g = new THREE.Group();
        g.position.set(mx + Math.cos(a) * r, baseY, mz + Math.sin(a) * r);
        g.rotation.set((i - 1) * 0.08, a, (1 - i) * 0.07);
        g.scale.setScalar(s);

        const stem = new THREE.Mesh(stemGeo, stemMat);
        const cap = new THREE.Mesh(capGeo, capMat);
        stem.castShadow = true;
        stem.receiveShadow = true;
        cap.castShadow = true;
        cap.receiveShadow = true;
        g.add(stem, cap);
        this.root.add(g);
      }
    });

    // Subtle bioluminescent moss tufts near damp rock rims
    const mossGeo = new THREE.DodecahedronGeometry(0.45, 0);
    const mossMat = new THREE.MeshStandardMaterial({
      color: 0x1e3a5f,
      emissive: 0x102027,
      emissiveIntensity: 0.1,
      roughness: 0.92,
    });
    const mossSpots: Array<[number, number]> = [
      [-4.4, 17.5],
      [4.5, 16.2],
      [-4.2, 9.6],
      [4.3, 8.8],
      [-10.8, -2.8],
      [10.8, -2.9],
      [-11.2, -18.5],
      [11.2, -18.2],
    ];
    mossSpots.forEach(([x, z], i) => {
      const m = new THREE.Mesh(mossGeo, mossMat);
      m.position.set(x, Math.max(-0.1, this.getGroundHeight(x, z)), z);
      m.scale.set(1.3, 0.42, 1.1);
      m.rotation.y = i * 0.9;
      this.root.add(m);
    });

    this.disposables.push(stemGeo, capGeo, stemMat, capMat, mossGeo, mossMat);
  }

  /**
   * Generates crisp radial spider-web sheets along cave walls, ceiling vaults, archway,
   * and pillars plus taut 3D silk strands connecting rocks, hanging crystals, and stone formations.
   */
  private buildSpiderWebsAndSilkStrands(): void {
    const webMat = new THREE.MeshBasicMaterial({
      map: this.webTexture,
      color: 0xb2b0b4,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });

    const webPlaneGeo = new THREE.PlaneGeometry(1, 1);

    // Large architectural spider webs draped over cave walls, ceilings, archway & upper pillar spans
    const webSheets: Array<[number, number, number, number, number, number, number, number]> = [
      // [x, y, z, scaleX, scaleY, rotX, rotY, rotZ]
      // Giant archway crown web behind the boss
      [0, 10.6, -24.0, 13.2, 9.2, 0, 0, 0.06],
      [-5.6, 5.2, -23.6, 6.2, 6.2, 0, 0.25, -0.15],
      [5.6, 5.2, -23.6, 6.2, 6.2, 0, -0.25, 0.15],
      // Left & right cavern wall webs framing the tunnel entrance & bridge
      [-14.5, 8.2, 13.0, 10.5, 9.5, 0.1, Math.PI * 0.44, 0.12],
      [14.5, 7.8, 12.2, 10.5, 9.5, 0.1, -Math.PI * 0.44, -0.12],
      [-17.2, 9.5, -2.5, 12.2, 10.2, 0.12, Math.PI * 0.42, 0.08],
      [17.2, 9.5, -2.5, 12.2, 10.2, 0.12, -Math.PI * 0.42, -0.08],
      [-17.5, 8.8, -14.8, 12.5, 10.5, 0.08, Math.PI * 0.36, -0.1],
      [17.5, 8.8, -14.8, 12.5, 10.5, 0.08, -Math.PI * 0.36, 0.1],
      // Upper arena pillar-to-wall hanging webs (elevated so gameplay sightlines stay crystal clear)
      [-11.8, 7.4, -10.5, 8.2, 7.2, 0.08, Math.PI * 0.48, 0.18],
      [11.8, 7.4, -10.5, 8.2, 7.2, 0.08, -Math.PI * 0.48, -0.18],
      // Vaulted ceiling canopy webs overhead
      [-4.8, 16.5, 4.5, 12.0, 11.0, Math.PI * 0.46, 0.15, 0.2],
      [5.2, 16.8, -6.5, 13.5, 12.5, Math.PI * 0.48, -0.1, -0.15],
      [0.0, 16.2, -16.0, 14.5, 13.0, Math.PI * 0.44, 0, 0.1],
    ];

    webSheets.forEach(([x, y, z, sx, sy, rx, ry, rz]) => {
      const m = new THREE.Mesh(webPlaneGeo, webMat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, 1);
      m.rotation.set(rx, ry, rz);
      this.root.add(m);
    });

    // 3D Silk Strands connecting pillars, hanging crystals, cave walls, and stone ledges
    const strandPairs: Array<[[number, number, number], [number, number, number], number]> = [
      // Pillar-to-pillar & pillar-to-ceiling catenary silk cables
      [[-9.8, 8.8, -4.2], [-17.5, 12.5, -2.0], 1.1],
      [[9.8, 8.8, -4.2], [17.5, 12.5, -2.0], 1.1],
      [[-9.8, 8.6, -4.2], [-10.4, 8.6, -17.0], 1.4],
      [[9.8, 8.6, -4.2], [10.4, 8.6, -17.0], 1.4],
      [[-10.4, 8.8, -17.0], [-6.4, 10.8, -24.2], 0.9],
      [[10.4, 8.8, -17.0], [6.4, 10.8, -24.2], 0.9],
      [[-9.8, 9.0, -4.2], [-8.6, 17.5, -9.2], 0.8],
      [[9.8, 9.0, -4.2], [8.8, 17.2, -9.8], 0.8],
      // Cross-cavern overhead silk bridges between hanging crystals
      [[-7.5, 15.8, 14.5], [8.2, 15.4, 12.2], 1.8],
      [[-10.2, 16.5, 2.0], [10.5, 16.2, 0.5], 2.1],
      [[-8.6, 17.2, -9.2], [8.8, 17.0, -9.8], 2.2],
      [[-8.6, 16.8, -9.2], [0.0, 17.4, -14.5], 1.1],
      [[8.8, 16.8, -9.8], [0.0, 17.4, -14.5], 1.1],
      // Entrance crystal-to-wall silk lines
      [[-7.4, 2.8, 20.5], [-16.2, 7.6, 18.0], 0.6],
      [[7.6, 2.6, 19.8], [16.2, 7.4, 17.5], 0.6],
      [[-8.8, 3.0, 12.8], [-15.2, 8.8, 10.5], 0.7],
      [[8.6, 2.8, 11.4], [15.4, 8.2, 9.8], 0.7],
      // Archway upper silk canopy lines
      [[-6.4, 10.5, -24.2], [-14.2, 14.5, -20.0], 0.9],
      [[6.4, 10.5, -24.2], [14.2, 14.5, -20.0], 0.9],
      [[-5.5, 16.6, -21.0], [5.5, 16.6, -21.0], 1.5],
    ];

    const linePositions: number[] = [];
    const segsPerStrand = 10;
    strandPairs.forEach(([p0, p1, sag]) => {
      for (let s = 0; s < segsPerStrand; s++) {
        const t0 = s / segsPerStrand;
        const t1 = (s + 1) / segsPerStrand;
        const sag0 = Math.sin(t0 * Math.PI) * sag;
        const sag1 = Math.sin(t1 * Math.PI) * sag;
        linePositions.push(
          THREE.MathUtils.lerp(p0[0], p1[0], t0),
          THREE.MathUtils.lerp(p0[1], p1[1], t0) - sag0,
          THREE.MathUtils.lerp(p0[2], p1[2], t0),
          THREE.MathUtils.lerp(p0[0], p1[0], t1),
          THREE.MathUtils.lerp(p0[1], p1[1], t1) - sag1,
          THREE.MathUtils.lerp(p0[2], p1[2], t1),
        );
      }
    });

    const strandGeo = new THREE.BufferGeometry();
    strandGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(linePositions, 3),
    );
    const strandMat = new THREE.LineBasicMaterial({
      color: 0x96939a,
      transparent: true,
      opacity: 0.42,
    });
    const strands = new THREE.LineSegments(strandGeo, strandMat);
    this.root.add(strands);

    // Subtle suspended silk cocoons tucked high along the cavern ledges
    const cocoonGeo = new THREE.CapsuleGeometry(0.42, 0.95, 6, 10);
    const cocoonMat = new THREE.MeshStandardMaterial({
      color: 0xe2d9f3,
      emissive: 0x3b0764,
      emissiveIntensity: 0.28,
      roughness: 0.88,
    });
    const cocoonSpots: Array<[number, number, number]> = [
      [-12.2, 6.4, -7.2],
      [12.4, 6.2, -7.8],
      [-12.5, 6.8, -14.5],
      [12.3, 6.5, -15.2],
      [-7.2, 8.4, -22.8],
      [7.2, 8.4, -22.8],
    ];
    cocoonSpots.forEach(([x, y, z], i) => {
      const c = new THREE.Mesh(cocoonGeo, cocoonMat);
      c.position.set(x, y, z);
      c.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.12;
      this.root.add(c);
    });

    this.disposables.push(webMat, webPlaneGeo, strandGeo, strandMat, cocoonGeo, cocoonMat);
  }

  private createSpiderWebTexture(): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, size, size);

    const cx = size * 0.5;
    const cy = size * 0.5;
    const maxR = size * 0.47;
    const spokes = 22;

    // Subtle radial silk sheen
    const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, maxR);
    glow.addColorStop(0, 'rgba(186, 185, 190, 0.07)');
    glow.addColorStop(0.5, 'rgba(151, 150, 157, 0.025)');
    glow.addColorStop(1, 'rgba(151, 150, 157, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);

    // Radial anchor spokes
    ctx.strokeStyle = 'rgba(197, 196, 201, 0.62)';
    ctx.lineWidth = 1.15;
    const spokeAngles: number[] = [];
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2 + Math.sin(i * 3.1) * 0.04;
      spokeAngles.push(a);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * maxR, cy + Math.sin(a) * maxR);
      ctx.stroke();
    }

    // Concentric drooping silk spiral rings
    const rings = 14;
    for (let r = 1; r <= rings; r++) {
      const radius = (r / rings) * maxR * 0.94;
      const alpha = 0.24 + (1 - r / (rings + 2)) * 0.34;
      ctx.strokeStyle = `rgba(197, 196, 201, ${alpha.toFixed(2)})`;
      ctx.lineWidth = r % 4 === 0 ? 1.2 : 0.75;

      for (let i = 0; i < spokes; i++) {
        const a0 = spokeAngles[i];
        const a1 = spokeAngles[(i + 1) % spokes];
        const x0 = cx + Math.cos(a0) * radius;
        const y0 = cy + Math.sin(a0) * radius;
        const x1 = cx + Math.cos(a1) * radius;
        const y1 = cy + Math.sin(a1) * radius;
        // Slight inward curve like real taut spider silk
        const midA = a0 + (((a1 - a0 + Math.PI * 2) % (Math.PI * 2)) * 0.5);
        const ctrlR = radius * 0.87;
        const mx = cx + Math.cos(midA) * ctrlR;
        const my = cy + Math.sin(midA) * ctrlR;

        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(mx, my, x1, y1);
        ctx.stroke();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildFloatingParticles(): void {
    // 1. Floating violet & cyan cavern dust motes
    const count = 210;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const base = new Float32Array(count * 3);

    const cCyan = new THREE.Color(0x7dd3fc);
    const cViolet = new THREE.Color(0xd8b4fe);
    const cWhite = new THREE.Color(0xf5f3ff);

    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 34;
      const y = 0.8 + Math.random() * 14.5;
      const z = -25 + Math.random() * 50;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      base[i * 3] = x;
      base[i * 3 + 1] = y;
      base[i * 3 + 2] = z;

      const pick = i % 3 === 0 ? cCyan : i % 3 === 1 ? cViolet : cWhite;
      colors[i * 3] = pick.r;
      colors[i * 3 + 1] = pick.g;
      colors[i * 3 + 2] = pick.b;
    }

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const pMat = new THREE.PointsMaterial({
      size: 0.26,
      map: this.textures.particleGlow,
      vertexColors: true,
      transparent: true,
      opacity: 0.4,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });

    this.ambientParticles = new THREE.Points(pGeo, pMat);
    this.ambientBasePositions = base;
    this.root.add(this.ambientParticles);

    // 2. Waterfall spray mist
    const mistCount = 54;
    const mPos = new Float32Array(mistCount * 3);
    const mBase = new Float32Array(mistCount * 3);
    for (let i = 0; i < mistCount; i++) {
      const leftSide = i < 34;
      const ox = leftSide ? -13.6 : 13.8;
      const oz = leftSide ? 5.4 : 2.2;
      const x = ox + (Math.random() - 0.5) * 3.0;
      const y = 0.1 + Math.random() * 3.2;
      const z = oz + (Math.random() - 0.5) * 3.0;
      mPos[i * 3] = x;
      mPos[i * 3 + 1] = y;
      mPos[i * 3 + 2] = z;
      mBase[i * 3] = x;
      mBase[i * 3 + 1] = y;
      mBase[i * 3 + 2] = z;
    }
    const mGeo = new THREE.BufferGeometry();
    mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
    const mMat = new THREE.PointsMaterial({
      color: 0xbae6fd,
      map: this.textures.particleGlow,
      size: 0.92,
      transparent: true,
      opacity: 0.2,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    this.waterfallMist = new THREE.Points(mGeo, mMat);
    this.waterfallMistBase = mBase;
    this.root.add(this.waterfallMist);

    this.disposables.push(pGeo, pMat, mGeo, mMat);
  }

  update(delta: number, elapsed: number): void {
    // Scroll waterfalls & ripple water surface
    this.textures.waterfallMap.offset.y += delta * 1.15;
    this.textures.waterBump.offset.x += delta * 0.045;
    this.textures.waterBump.offset.y += delta * 0.032;

    // Gentle crystal/cavern light pulse
    for (let i = 0; i < this.pulsingLights.length; i++) {
      const ref = this.pulsingLights[i];
      ref.light.intensity = ref.baseIntensity +
        Math.sin(elapsed * 1.65 + ref.phase) * Math.min(0.45, ref.baseIntensity * 0.08);
    }

    // Subtle rotation of floor web mandala
    if (this.floorWebSigil) {
      this.floorWebSigil.rotation.z = elapsed * 0.035;
      const mat = this.floorWebSigil.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.11 + Math.sin(elapsed * 1.4) * 0.025;
    }

    // Drift cavern dust motes
    if (this.ambientParticles && this.ambientBasePositions) {
      const posAttr = this.ambientParticles.geometry.attributes
        .position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const base = this.ambientBasePositions;
      for (let i = 0; i < posAttr.count; i++) {
        const i3 = i * 3;
        arr[i3] = base[i3] + Math.sin(elapsed * 0.42 + i * 0.7) * 0.65;
        arr[i3 + 1] =
          base[i3 + 1] + ((elapsed * 0.26 + i * 0.19) % 3.4) - 1.7;
        arr[i3 + 2] = base[i3 + 2] + Math.cos(elapsed * 0.38 + i * 0.5) * 0.65;
      }
      posAttr.needsUpdate = true;
    }

    // Rising waterfall mist
    if (this.waterfallMist && this.waterfallMistBase) {
      const posAttr = this.waterfallMist.geometry.attributes
        .position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const base = this.waterfallMistBase;
      for (let i = 0; i < posAttr.count; i++) {
        const i3 = i * 3;
        const cycle = (elapsed * 0.55 + i * 0.13) % 1;
        arr[i3] = base[i3] + Math.sin(elapsed * 1.2 + i) * 0.4;
        arr[i3 + 1] = 0.05 + cycle * 3.1;
        arr[i3 + 2] = base[i3 + 2] + Math.cos(elapsed * 1.1 + i) * 0.4;
      }
      posAttr.needsUpdate = true;
    }
  }

  setGraphicsQuality(quality: GraphicsQuality, isSoftwareGl: boolean): void {
    if (this.keyLight) {
      if (isSoftwareGl || quality === 'low') {
        this.keyLight.castShadow = false;
      } else {
        this.keyLight.castShadow = true;
        const size = quality === 'high' ? 2048 : 1024;
        if (this.keyLight.shadow.mapSize.x !== size) {
          this.keyLight.shadow.mapSize.set(size, size);
          this.keyLight.shadow.map?.dispose();
          this.keyLight.shadow.map = null;
        }
      }
    }
    if (this.ambientParticles) {
      this.ambientParticles.visible = quality !== 'low';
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
