import * as THREE from 'three';
import type { ProceduralTextureSet } from '../AssetLoader';
import type { GraphicsQuality, LevelDescriptor } from '../types';
import { LevelBase } from './LevelBase';

interface CrystalLightRef {
  light: THREE.PointLight;
  baseIntensity: number;
  phase: number;
}

/**
 * Level 1 – Cave Awakening
 * Underground fantasy crystal cavern inspired by the reference atmosphere:
 * luminous blue crystal clusters, rocky cave walls & vaulted ceiling,
 * cascading waterfalls into shallow reflective water pools, uneven stone path,
 * moss & luminescent cave flora, atmospheric fog, and floating magicule particles.
 */
export class Level1CaveAwakening extends LevelBase {
  public readonly descriptor: LevelDescriptor = {
    id: 1,
    name: 'LEVEL 1: CAVE AWAKENING',
    shortTitle: 'Cave Awakening',
    subtitle: 'Underground Crystal Cavern',
    objective: 'Defeat the Fire Wolf.',
    bossName: 'Fire Wolf',
    implemented: true,
    rewardAbility: 'fire_power',
    playerLevel: 1,
    playerMaxHp: 120,
    playerMaxMp: 60,
  };

  private readonly textures: ProceduralTextureSet;
  private readonly disposables: Array<THREE.BufferGeometry | THREE.Material> = [];
  private readonly crystalLights: CrystalLightRef[] = [];
  private waterfallMeshes: THREE.Mesh[] = [];
  private waterPools: THREE.Mesh[] = [];
  private ambientParticles: THREE.Points | null = null;
  private mistParticles: THREE.Points | null = null;
  private keyLight: THREE.DirectionalLight | null = null;
  private mistBasePositions: Float32Array | null = null;
  private ambientBasePositions: Float32Array | null = null;

  private readonly waterfallPos = new THREE.Vector3(-11.2, 2.5, 3.0);

  constructor(textures: ProceduralTextureSet) {
    super();
    this.textures = textures;
  }

  getPlayerSpawn(): THREE.Vector3 {
    const x = 0;
    const z = 19.5;
    return new THREE.Vector3(x, this.getGroundHeight(x, z), z);
  }

  getBossSpawn(): THREE.Vector3 {
    const x = 0.5;
    const z = -6.5;
    return new THREE.Vector3(x, this.getGroundHeight(x, z), z);
  }

  getWaterfallPosition(): THREE.Vector3 {
    return this.waterfallPos;
  }

  /**
   * Returns navigable cavern half-width at any Z coordinate so walls & collision
   * match organically: wider battle arena around z = -12..+10, cozy start, receding tunnel.
   */
  private getHalfWidthAtZ(z: number): number {
    if (z > 10) {
      // Entry corridor gently narrows toward back wall
      return 11.2 - Math.max(0, (z - 16) * 0.25);
    }
    if (z > -20) {
      // Spacious Fire Wolf arena & waterfall grotto
      const t = (z + 20) / 30;
      return 12.6 + Math.sin(t * Math.PI) * 2.2;
    }
    // Deep receding crystal tunnel vista
    return Math.max(5.5, 12.6 - (-20 - z) * 0.28);
  }

  getGroundHeight(x: number, z: number): number {
    // Gentle uneven natural stone path contours
    const pathWave =
      Math.sin(x * 0.22) * Math.cos(z * 0.18) * 0.18 +
      Math.sin(x * 0.55 + z * 0.35) * 0.06;

    // Shallow depression for the left waterfall water pool around (-9.2, 3.0)
    const dxPool = (x + 9.2) / 5.2;
    const dzPool = (z - 3.0) / 6.8;
    const poolDistSq = dxPool * dxPool + dzPool * dzPool;
    const poolDip = poolDistSq < 1.2 ? -0.45 * Math.max(0, 1 - poolDistSq / 1.2) : 0;

    // Slight natural rise near outer cave wall edges
    const halfW = this.getHalfWidthAtZ(z);
    const edgeRatio = Math.max(0, (Math.abs(x) - (halfW - 3.2)) / 3.5);
    const edgeRise = edgeRatio * edgeRatio * 0.65;

    return pathWave + poolDip + edgeRise;
  }

  resolveActorCollision(position: THREE.Vector3, radius: number): void {
    // Longitudinal cavern limits (keep players in the playable area while distant tunnel remains scenic)
    const minZ = -21.5;
    const maxZ = 24.5;
    if (position.z < minZ) position.z = minZ;
    if (position.z > maxZ) position.z = maxZ;

    // Lateral organic cave wall bounds
    const maxAbsX = Math.max(3.5, this.getHalfWidthAtZ(position.z) - 1.6 - radius);
    if (position.x > maxAbsX) position.x = maxAbsX;
    if (position.x < -maxAbsX) position.x = -maxAbsX;

    // Resolve circular rock & crystal cluster colliders smoothly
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
    // Deep sapphire-indigo cavern atmosphere & distance fog
    scene.background = new THREE.Color(0x081326);
    scene.fog = new THREE.FogExp2(0x0a1933, 0.0165);

    this.buildLighting(scene, isSoftwareGl);
    this.buildTerrainFloor();
    this.buildCaveWallsAndVault();
    this.buildWaterfallsAndPools(isSoftwareGl);
    this.buildCrystalClusters();
    this.buildCaveBouldersAndPathStones();
    this.buildCaveVegetation();
    this.buildAtmosphericParticles();

    scene.add(this.root);
  }

  private buildLighting(scene: THREE.Scene, isSoftwareGl: boolean): void {
    // Cool crystalline sky bounce + slate cavern ground fill
    const hemi = new THREE.HemisphereLight(0x8eb7d5, 0x202632, 0.88);
    hemi.position.set(0, 28, 0);
    this.root.add(hemi);

    // Subtle cool cavern bounce light so rocky walls retain readable form
    const bounce = new THREE.AmbientLight(0x34465b, 0.3);
    this.root.add(bounce);

    // Primary angled directional key light filtering through crystal fissures
    const keyLight = new THREE.DirectionalLight(0xd0d8e0, 1.15);
    keyLight.position.set(14, 24, 18);
    keyLight.target.position.set(0, 0, -2);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(isSoftwareGl ? 512 : 2048, isSoftwareGl ? 512 : 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 75;
    const d = 28;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.03;
    this.root.add(keyLight);
    this.root.add(keyLight.target);
    this.keyLight = keyLight;

    // Subtle warm-amber counter-rim light for figure-ground separation
    const rimLight = new THREE.DirectionalLight(0xc5b9a5, 0.32);
    rimLight.position.set(-16, 12, -20);
    this.root.add(rimLight);

    // Strategic glowing blue crystal point lights (no shadow casting for high FPS)
    const crystalLightSpots: Array<[number, number, number, number, number, number]> = [
      [-8.5, 3.2, 16.5, 0x38bdf8, 8, 20], // Left foreground cluster
      [-10.2, 5.2, 3.5, 0x22d3ee, 9, 22], // Waterfall ledge crystals
      [10.2, 3.4, -3.5, 0x3b82f6, 8, 20], // Right arena crystals
      [0.0, 5.5, -34.0, 0x38bdf8, 12, 30], // Deep cave tunnel glow beacon
    ];

    crystalLightSpots.forEach(([x, y, z, color, intensity, distance], idx) => {
      const pl = new THREE.PointLight(color, intensity, distance, 1.5);
      pl.position.set(x, y, z);
      this.root.add(pl);
      this.crystalLights.push({
        light: pl,
        baseIntensity: intensity,
        phase: idx * 1.65,
      });
    });

    scene.userData.ambientReady = true;
  }

  private buildTerrainFloor(): void {
    const width = 46;
    const depth = 98;
    const segX = 64;
    const segZ = 98;
    const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cPath = new THREE.Color(0x475a7a);
    const cEdge = new THREE.Color(0x253552);
    const cMoss = new THREE.Color(0x27594d);
    const cTmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i) - 10; // spans z = -59 to +39
      pos.setZ(i, z);

      const h = this.getGroundHeight(x, z);
      pos.setY(i, h);

      // Blend stone path center with darker mossy edges
      const centerFactor = Math.min(1, Math.abs(x) / 9.5);
      cTmp.copy(cPath).lerp(cEdge, centerFactor);
      const mossNoise = Math.sin(x * 0.45) * Math.cos(z * 0.32);
      if (centerFactor > 0.35 && mossNoise > 0.25) {
        cTmp.lerp(cMoss, 0.38);
      }
      colors[i * 3] = cTmp.r;
      colors[i * 3 + 1] = cTmp.g;
      colors[i * 3 + 2] = cTmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      map: this.textures.pathAlbedo,
      bumpMap: this.textures.pathBump,
      bumpScale: 0.28,
      vertexColors: true,
      roughness: 0.82,
      metalness: 0.08,
    });

    const floor = new THREE.Mesh(geo, mat);
    floor.receiveShadow = true;
    this.root.add(floor);
    this.cameraOccluders.push(floor);
    this.disposables.push(geo, mat);
  }

  private buildCaveWallsAndVault(): void {
    // Build organic sculpted cavern tunnel arch + side walls from z = +36 to z = -56
    const lengthSegs = 88;
    const radialSegs = 36;
    const zStart = 36;
    const zEnd = -56;

    const vertices: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let iz = 0; iz <= lengthSegs; iz++) {
      const vz = iz / lengthSegs;
      const z = THREE.MathUtils.lerp(zStart, zEnd, vz);
      const halfW = this.getHalfWidthAtZ(z);
      const vaultH = z < -20 ? Math.max(7.2, 13.5 - (-20 - z) * 0.18) : 13.8;

      for (let ir = 0; ir <= radialSegs; ir++) {
        const vr = ir / radialSegs;
        // Arch angle from -0.1*PI (embedded below floor right) to 1.1*PI (below floor left)
        const angle = THREE.MathUtils.lerp(-0.1, Math.PI + 0.1, vr);

        // Organic craggy rock displacement
        const rockNoise =
          Math.sin(z * 0.27 + angle * 3.1) * 1.05 +
          Math.cos(z * 0.58 - angle * 5.2) * 0.52 +
          Math.sin(z * 0.13 + angle * 2.0) * 0.85 +
          Math.sin(z * 1.17 + angle * 11.3) * 0.24 +
          Math.cos(z * 2.05 - angle * 17.0) * 0.11;

        const rx = Math.cos(angle) * (halfW + 1.4 + rockNoise * 0.85);
        const ry = Math.sin(angle) * (vaultH + rockNoise * 0.75) - 0.6;

        vertices.push(rx, ry, z);
        uvs.push(vr * 6, vz * 9);
      }
    }

    const row = radialSegs + 1;
    for (let iz = 0; iz < lengthSegs; iz++) {
      for (let ir = 0; ir < radialSegs; ir++) {
        const a = iz * row + ir;
        const b = a + 1;
        const c = (iz + 1) * row + ir;
        const d = c + 1;
        // Inward-facing winding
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
      bumpScale: 0.62,
      roughness: 0.96,
      metalness: 0.015,
      side: THREE.DoubleSide,
    });

    const caveShell = new THREE.Mesh(caveGeo, caveMat);
    caveShell.receiveShadow = true;
    this.root.add(caveShell);
    this.cameraOccluders.push(caveShell);
    this.disposables.push(caveGeo, caveMat);

    // Close the behind-spawn cave wall well behind the camera (front face sits at ~z = 32.5)
    const backWallGeo = new THREE.IcosahedronGeometry(14, 2);
    const bwPos = backWallGeo.attributes.position;
    for (let i = 0; i < bwPos.count; i++) {
      const vx = bwPos.getX(i);
      const vy = bwPos.getY(i);
      const vz = bwPos.getZ(i);
      const n = 1 + Math.sin(vx * 0.4) * Math.cos(vy * 0.4) * 0.14;
      bwPos.setXYZ(i, vx * 1.15 * n, vy * 0.95 * n, vz * 0.38 * n);
    }
    backWallGeo.computeVertexNormals();
    const backWall = new THREE.Mesh(backWallGeo, caveMat);
    backWall.position.set(0, 5.5, 38.5);
    backWall.receiveShadow = true;
    this.root.add(backWall);
    this.cameraOccluders.push(backWall);
    this.disposables.push(backWallGeo);

    // Sculpted rocky waterfall cliff ledge on the left side
    const ledgeGeo = new THREE.CylinderGeometry(4.2, 5.8, 7.6, 9, 3);
    const lPos = ledgeGeo.attributes.position;
    for (let i = 0; i < lPos.count; i++) {
      const vx = lPos.getX(i);
      const vy = lPos.getY(i);
      const vz = lPos.getZ(i);
      const jitter = Math.sin(vx * 0.9 + vy * 0.6) * 0.45 + Math.cos(vz * 0.8) * 0.35;
      lPos.setXYZ(i, vx + jitter, vy, vz + jitter * 0.6);
    }
    ledgeGeo.computeVertexNormals();
    const ledge = new THREE.Mesh(ledgeGeo, caveMat);
    ledge.position.set(-13.8, 3.2, 3.2);
    ledge.castShadow = true;
    ledge.receiveShadow = true;
    this.root.add(ledge);
    this.cameraOccluders.push(ledge);
    this.disposables.push(ledgeGeo);
  }

  private buildWaterfallsAndPools(isSoftwareGl: boolean): void {
    // 1. Primary left cascading waterfall (matches reference image)
    const wfGeo1 = new THREE.PlaneGeometry(3.4, 7.6, 8, 12);
    const wfPos = wfGeo1.attributes.position;
    for (let i = 0; i < wfPos.count; i++) {
      const y = wfPos.getY(i);
      // Slight graceful outward curve at top lip of the waterfall
      const t = (y + 3.8) / 7.6;
      wfPos.setZ(i, Math.sin(t * Math.PI) * 0.45);
    }
    wfGeo1.computeVertexNormals();

    const wfMat = new THREE.MeshStandardMaterial({
      map: this.textures.waterfallMap,
      color: 0xbae6fd,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.84,
      roughness: 0.18,
      metalness: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const wf1 = new THREE.Mesh(wfGeo1, wfMat);
    wf1.position.set(-10.6, 3.2, 3.0);
    wf1.rotation.y = Math.PI * 0.42;
    this.root.add(wf1);
    this.waterfallMeshes.push(wf1);

    // 2. Distant right cavern waterfall for atmospheric depth
    const wfGeo2 = new THREE.PlaneGeometry(2.6, 6.8, 4, 8);
    const wf2 = new THREE.Mesh(wfGeo2, wfMat);
    wf2.position.set(11.4, 3.0, -21.5);
    wf2.rotation.y = -Math.PI * 0.38;
    this.root.add(wf2);
    this.waterfallMeshes.push(wf2);

    // 3. Shallow reflective turquoise water pool at the waterfall base
    const poolGeo = new THREE.CircleGeometry(6.2, 32);
    poolGeo.rotateX(-Math.PI / 2);
    const poolMat = new THREE.MeshPhysicalMaterial({
      color: 0x0c4a6e,
      emissive: 0x0369a1,
      emissiveIntensity: 0.35,
      roughness: 0.08,
      metalness: 0.15,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      bumpMap: this.textures.waterBump,
      bumpScale: 0.05,
      transparent: true,
      opacity: isSoftwareGl ? 0.78 : 0.84,
    });

    const pool1 = new THREE.Mesh(poolGeo, poolMat);
    pool1.position.set(-9.1, -0.14, 3.0);
    pool1.scale.set(0.95, 1, 1.32);
    pool1.receiveShadow = true;
    this.root.add(pool1);
    this.waterPools.push(pool1);

    // Second shallow pool by distant right waterfall
    const pool2 = new THREE.Mesh(poolGeo, poolMat);
    pool2.position.set(10.2, -0.12, -21.0);
    pool2.scale.set(0.75, 1, 1.05);
    this.root.add(pool2);
    this.waterPools.push(pool2);

    // Soft glowing foam ring at primary waterfall impact
    const foamGeo = new THREE.RingGeometry(0.4, 2.2, 24);
    foamGeo.rotateX(-Math.PI / 2);
    const foamMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const foam = new THREE.Mesh(foamGeo, foamMat);
    foam.position.set(-10.1, -0.09, 3.0);
    this.root.add(foam);

    this.disposables.push(wfGeo1, wfGeo2, wfMat, poolGeo, poolMat, foamGeo, foamMat);
  }

  private buildCrystalClusters(): void {
    // Faceted tapered hexagonal crystal prism geometry
    const shardGeo = this.createCrystalShardGeometry();
    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x0b3b54,
      emissiveIntensity: 0.18,
      roughness: 0.22,
      metalness: 0.04,
      clearcoat: 0.72,
      clearcoatRoughness: 0.18,
      flatShading: true,
    });

    const tipMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x244b69,
      emissiveIntensity: 0.2,
      roughness: 0.26,
      metalness: 0.05,
      flatShading: true,
    });

    // Hero crystal cluster locations framing the cave without obstructing the combat arena
    const clusters: Array<{
      x: number;
      z: number;
      yOffset?: number;
      scale: number;
      count: number;
      colliderRadius?: number;
    }> = [
      { x: -7.8, z: 16.5, scale: 1.35, count: 7, colliderRadius: 1.8 }, // Foreground left hero cluster
      { x: 8.6, z: 15.2, scale: 1.0, count: 5, colliderRadius: 1.4 }, // Foreground right
      { x: -11.4, z: 4.6, yOffset: 5.5, scale: 1.55, count: 8 }, // Crown above waterfall ledge
      { x: 10.6, z: 6.0, scale: 1.25, count: 6, colliderRadius: 1.6 }, // Mid-right ledge
      { x: -11.2, z: -8.5, scale: 1.3, count: 6, colliderRadius: 1.6 }, // Arena left flank
      { x: 11.4, z: -7.5, scale: 1.35, count: 7, colliderRadius: 1.7 }, // Arena right flank
      { x: -8.2, z: -18.5, scale: 1.25, count: 6, colliderRadius: 1.5 }, // Far arena left
      { x: 8.4, z: -19.2, scale: 1.45, count: 7, colliderRadius: 1.6 }, // Far arena right
      // Receding tunnel scenic clusters (no collision needed beyond playable z)
      { x: -5.4, z: -31.0, scale: 1.5, count: 6 },
      { x: 5.8, z: -34.5, scale: 1.6, count: 6 },
      { x: 0.0, z: -46.0, scale: 2.3, count: 9 }, // Glowing cavern heart spire
    ];

    // Collect transforms for InstancedMesh for high FPS
    const matrices: THREE.Matrix4[] = [];
    const colors: THREE.Color[] = [];
    const dummy = new THREE.Object3D();
    const palette = [
      new THREE.Color(0x38bdf8),
      new THREE.Color(0x60a5fa),
      new THREE.Color(0x22d3ee),
      new THREE.Color(0x818cf8),
    ];

    let seed = 9001;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    clusters.forEach((cluster) => {
      const baseY =
        cluster.yOffset !== undefined
          ? cluster.yOffset
          : this.getGroundHeight(cluster.x, cluster.z) - 0.15;

      if (cluster.colliderRadius) {
        this.colliders.push({
          x: cluster.x,
          z: cluster.z,
          radius: cluster.colliderRadius,
        });
      }

      for (let i = 0; i < cluster.count; i++) {
        const isMain = i === 0;
        const angle = (i / cluster.count) * Math.PI * 2 + rand() * 0.5;
        const spread = isMain ? 0 : 0.35 + rand() * 0.85 * cluster.scale;
        const sx = cluster.scale * (isMain ? 1.05 : 0.42 + rand() * 0.52);
        const sy = cluster.scale * (isMain ? 1.4 : 0.55 + rand() * 0.72);
        const sz = sx * (0.85 + rand() * 0.3);

        dummy.position.set(
          cluster.x + Math.cos(angle) * spread,
          baseY,
          cluster.z + Math.sin(angle) * spread,
        );
        dummy.rotation.set(
          isMain ? (rand() - 0.5) * 0.18 : (rand() - 0.5) * 0.65,
          rand() * Math.PI * 2,
          isMain ? (rand() - 0.5) * 0.18 : (rand() - 0.5) * 0.65,
        );
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
        colors.push(palette[Math.floor(rand() * palette.length)]);
      }
    });

    // Hanging glowing blue ceiling crystal stalactites (like upper-right of reference image)
    const ceilingSpots: Array<[number, number, number]> = [
      [5.5, 11.4, 14.0],
      [-4.2, 11.8, 8.0],
      [6.8, 11.2, 2.0],
      [-5.8, 11.6, -5.0],
      [4.5, 11.0, -14.0],
      [-2.5, 9.6, -26.0],
      [2.8, 8.8, -33.0],
      [0.0, 8.2, -41.0],
    ];
    ceilingSpots.forEach(([x, y, z]) => {
      for (let i = 0; i < 3; i++) {
        dummy.position.set(
          x + (rand() - 0.5) * 1.8,
          y + 0.6,
          z + (rand() - 0.5) * 1.8,
        );
        dummy.rotation.set(
          Math.PI + (rand() - 0.5) * 0.28,
          rand() * Math.PI * 2,
          (rand() - 0.5) * 0.28,
        );
        const sc = 0.75 + rand() * 0.95;
        dummy.scale.set(sc * 0.7, sc * 1.45, sc * 0.7);
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
        colors.push(palette[Math.floor(rand() * palette.length)]);
      }
    });

    const instancedCrystals = new THREE.InstancedMesh(
      shardGeo,
      crystalMat,
      matrices.length,
    );
    matrices.forEach((m, i) => {
      instancedCrystals.setMatrixAt(i, m);
      instancedCrystals.setColorAt(i, colors[i]);
    });
    instancedCrystals.instanceMatrix.needsUpdate = true;
    if (instancedCrystals.instanceColor) {
      instancedCrystals.instanceColor.needsUpdate = true;
    }
    instancedCrystals.computeBoundingSphere();
    instancedCrystals.castShadow = false;
    this.root.add(instancedCrystals);

    // Bright inner core spire inside the foreground hero cluster for visual punch
    const coreSpire = new THREE.Mesh(shardGeo, tipMat);
    coreSpire.position.set(-7.8, this.getGroundHeight(-7.8, 16.5) - 0.1, 16.5);
    coreSpire.scale.set(0.7, 2.35, 0.7);
    coreSpire.rotation.set(0.08, 0.4, -0.1);
    this.root.add(coreSpire);

    this.disposables.push(shardGeo, crystalMat, tipMat);
  }

  private createCrystalShardGeometry(): THREE.BufferGeometry {
    // Bottom-center pivoted hexagonal crystal column with pointed pyramid apex
    const radiusBottom = 0.44;
    const radiusMid = 0.34;
    const midY = 1.65;
    const tipY = 2.45;
    const sides = 6;

    const positions: number[] = [];
    const ringBottom: THREE.Vector3[] = [];
    const ringMid: THREE.Vector3[] = [];
    const tip = new THREE.Vector3(0.045, tipY, -0.025);

    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 + Math.sin(i * 2.37) * 0.045;
      const bottomR = radiusBottom * (0.9 + 0.1 * Math.sin(i * 3.1));
      const midR = radiusMid * (0.92 + 0.12 * Math.cos(i * 2.2));
      const midHeight = midY + Math.sin(i * 4.7) * 0.09;
      ringBottom.push(new THREE.Vector3(Math.cos(a) * bottomR, 0, Math.sin(a) * bottomR));
      ringMid.push(new THREE.Vector3(Math.cos(a) * midR, midHeight, Math.sin(a) * midR));
    }

    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      const b0 = ringBottom[i];
      const b1 = ringBottom[next];
      const m0 = ringMid[i];
      const m1 = ringMid[next];

      // Side quad (2 triangles)
      positions.push(b0.x, b0.y, b0.z, m0.x, m0.y, m0.z, b1.x, b1.y, b1.z);
      positions.push(b1.x, b1.y, b1.z, m0.x, m0.y, m0.z, m1.x, m1.y, m1.z);

      // Apex triangle
      positions.push(m0.x, m0.y, m0.z, tip.x, tip.y, tip.z, m1.x, m1.y, m1.z);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    return geo;
  }

  private buildCaveBouldersAndPathStones(): void {
    const rockGeo = new THREE.DodecahedronGeometry(1.0, 2);
    const pos = rockGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const factor =
        0.84 +
        Math.sin(vx * 3.1 + vy * 2.4) * 0.12 +
        Math.cos(vz * 2.9 - vx * 1.8) * 0.1 +
        Math.sin(vx * 9.1 + vy * 6.7 + vz * 4.3) * 0.055;
      pos.setXYZ(i, vx * factor, vy * factor * 0.72, vz * factor);
    }
    rockGeo.computeVertexNormals();

    const rockMat = new THREE.MeshStandardMaterial({
      map: this.textures.rockAlbedo,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.22,
      roughness: 0.9,
      metalness: 0.05,
    });

    // Edge-framing boulders (keeps central arena completely clean & playable)
    const boulders: Array<{ x: number; z: number; sx: number; sy: number; sz: number; collide?: boolean }> = [
      { x: -6.8, z: 20.5, sx: 1.9, sy: 1.2, sz: 1.6, collide: true },
      { x: 7.4, z: 19.8, sx: 2.1, sy: 1.1, sz: 1.8, collide: true },
      { x: -9.2, z: 12.2, sx: 2.2, sy: 1.5, sz: 2.0, collide: true },
      { x: 9.8, z: 10.5, sx: 2.0, sy: 1.3, sz: 1.9, collide: true },
      { x: -5.4, z: 6.2, sx: 1.3, sy: 0.65, sz: 1.1, collide: true }, // Pool bank rock
      { x: 10.8, z: 0.5, sx: 2.4, sy: 1.6, sz: 2.1, collide: true },
      { x: -11.4, z: -13.5, sx: 2.3, sy: 1.7, sz: 2.2, collide: true },
      { x: 11.2, z: -13.8, sx: 2.5, sy: 1.8, sz: 2.2, collide: true },
      { x: -8.8, z: -21.2, sx: 2.2, sy: 1.5, sz: 1.9, collide: true },
      { x: 9.0, z: -21.4, sx: 2.3, sy: 1.5, sz: 2.0, collide: true },
    ];

    const instRocks = new THREE.InstancedMesh(rockGeo, rockMat, boulders.length);
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    boulders.forEach((b, i) => {
      const y = this.getGroundHeight(b.x, b.z) + b.sy * 0.28;
      dummy.position.set(b.x, y, b.z);
      dummy.rotation.set(i * 0.3, i * 1.1, i * 0.15);
      dummy.scale.set(b.sx, b.sy, b.sz);
      dummy.updateMatrix();
      instRocks.setMatrixAt(i, dummy.matrix);
      tint.setHSL(0.6 + (i % 3) * 0.015, 0.22, 0.45 + (i % 4) * 0.05);
      instRocks.setColorAt(i, tint);

      if (b.collide) {
        this.colliders.push({
          x: b.x,
          z: b.z,
          radius: Math.max(b.sx, b.sz) * 0.72,
        });
      }
    });
    instRocks.instanceMatrix.needsUpdate = true;
    if (instRocks.instanceColor) instRocks.instanceColor.needsUpdate = true;
    instRocks.castShadow = true;
    instRocks.receiveShadow = true;
    instRocks.computeBoundingSphere();
    this.root.add(instRocks);

    // Subtle flat stepping stones along the main cave pathway
    const stepGeo = new THREE.CylinderGeometry(1.15, 1.35, 0.16, 7);
    const stepMat = new THREE.MeshStandardMaterial({
      color: 0x3b4d6b,
      roughness: 0.85,
      metalness: 0.05,
    });
    const stepSpots: Array<[number, number, number]> = [
      [0.1, 17.5, 1.2],
      [-0.6, 14.5, 1.0],
      [0.4, 11.4, 1.3],
      [-0.2, 8.2, 1.15],
      [0.5, 4.8, 1.25],
      [-0.3, 1.4, 1.1],
      [0.2, -2.0, 1.2],
    ];
    const instSteps = new THREE.InstancedMesh(stepGeo, stepMat, stepSpots.length);
    stepSpots.forEach(([x, z, sc], i) => {
      dummy.position.set(x, this.getGroundHeight(x, z) - 0.03, z);
      dummy.rotation.set(0, i * 0.85, 0);
      dummy.scale.set(sc, 1, sc * 0.82);
      dummy.updateMatrix();
      instSteps.setMatrixAt(i, dummy.matrix);
    });
    instSteps.instanceMatrix.needsUpdate = true;
    instSteps.receiveShadow = true;
    instSteps.computeBoundingSphere();
    this.root.add(instSteps);

    this.disposables.push(rockGeo, rockMat, stepGeo, stepMat);
  }

  private buildCaveVegetation(): void {
    // Luminescent emerald cave fern/herb tufts + purple cave blossoms along edges (non-collectible scenery)
    const leafGeo = new THREE.ConeGeometry(0.18, 0.75, 5);
    leafGeo.translate(0, 0.37, 0);

    const herbMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 0.38,
      roughness: 0.55,
      metalness: 0.05,
    });

    const flowerMat = new THREE.MeshStandardMaterial({
      color: 0xa78bfa,
      emissive: 0x7c3aed,
      emissiveIntensity: 0.45,
      roughness: 0.45,
      metalness: 0.05,
    });

    const herbSpots: Array<[number, number, number]> = [
      [5.4, 16.5, 1.15],
      [6.8, 15.2, 1.35],
      [4.9, 13.8, 0.95],
      [7.4, 11.2, 1.1],
      [-6.2, 14.2, 1.05],
      [-7.2, 9.8, 1.2],
      [8.2, 4.5, 1.1],
      [9.4, -1.8, 1.25],
      [-9.5, -4.5, 1.15],
      [8.8, -11.5, 1.05],
      [-8.5, -14.8, 1.1],
    ];

    // 5 leaves per herb cluster
    const totalLeaves = herbSpots.length * 5;
    const instHerbs = new THREE.InstancedMesh(leafGeo, herbMat, totalLeaves);
    const dummy = new THREE.Object3D();
    const cTint = new THREE.Color();

    let idx = 0;
    herbSpots.forEach(([x, z, scale], sIdx) => {
      const y = this.getGroundHeight(x, z);
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + sIdx * 0.4;
        dummy.position.set(x + Math.cos(a) * 0.18, y, z + Math.sin(a) * 0.18);
        dummy.rotation.set(Math.sin(a) * 0.45, a, Math.cos(a) * 0.45);
        const sc = scale * (0.75 + (k % 3) * 0.18);
        dummy.scale.set(sc, sc * 1.1, sc);
        dummy.updateMatrix();
        instHerbs.setMatrixAt(idx, dummy.matrix);
        cTint.setHSL(0.41 + (k % 3) * 0.025, 0.72, 0.48 + (k % 2) * 0.08);
        instHerbs.setColorAt(idx, cTint);
        idx++;
      }
    });
    instHerbs.instanceMatrix.needsUpdate = true;
    if (instHerbs.instanceColor) instHerbs.instanceColor.needsUpdate = true;
    instHerbs.computeBoundingSphere();
    this.root.add(instHerbs);

    // Subtle glowing purple cave flower spires by the left waterfall & bank
    const flowerSpots: Array<[number, number]> = [
      [-6.5, 11.4],
      [-7.4, 10.6],
      [-6.8, 8.8],
      [7.8, 8.6],
      [-8.4, -2.5],
      [8.6, -15.2],
    ];
    const flowerGeo = new THREE.OctahedronGeometry(0.16, 0);
    const instFlowers = new THREE.InstancedMesh(
      flowerGeo,
      flowerMat,
      flowerSpots.length * 3,
    );
    let fIdx = 0;
    flowerSpots.forEach(([x, z], i) => {
      const y = this.getGroundHeight(x, z);
      for (let b = 0; b < 3; b++) {
        dummy.position.set(
          x + (b - 1) * 0.22,
          y + 0.55 + b * 0.18,
          z + ((i + b) % 2) * 0.18,
        );
        dummy.rotation.set(0.2, b * 0.9, 0.1);
        const s = 0.85 + b * 0.15;
        dummy.scale.set(s, s * 1.4, s);
        dummy.updateMatrix();
        instFlowers.setMatrixAt(fIdx++, dummy.matrix);
      }
    });
    instFlowers.instanceMatrix.needsUpdate = true;
    instFlowers.computeBoundingSphere();
    this.root.add(instFlowers);

    this.disposables.push(leafGeo, herbMat, flowerGeo, flowerMat);
  }

  private buildAtmosphericParticles(): void {
    // 1. Drifting glowing blue cavern magicule dust particles
    const count = 220;
    const positions = new Float32Array(count * 3);
    const basePositions = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const z = THREE.MathUtils.randFloat(-38, 25);
      const maxX = Math.max(4, this.getHalfWidthAtZ(z) - 1.5);
      const x = THREE.MathUtils.randFloat(-maxX, maxX);
      const y = THREE.MathUtils.randFloat(0.6, 10.5);
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      basePositions[i * 3] = x;
      basePositions[i * 3 + 1] = y;
      basePositions[i * 3 + 2] = z;
    }

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0x7dd3fc,
      map: this.textures.particleGlow,
      size: 0.34,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ambientParticles = new THREE.Points(pGeo, pMat);
    this.ambientParticles.frustumCulled = false;
    this.ambientBasePositions = basePositions;
    this.root.add(this.ambientParticles);

    // 2. Waterfall spray mist particles at the waterfall impact pool
    const mistCount = 60;
    const mistPos = new Float32Array(mistCount * 3);
    const mistBase = new Float32Array(mistCount * 3);
    for (let i = 0; i < mistCount; i++) {
      const mx = -10.3 + (Math.random() - 0.5) * 3.4;
      const my = Math.random() * 2.4;
      const mz = 3.0 + (Math.random() - 0.5) * 3.4;
      mistPos[i * 3] = mx;
      mistPos[i * 3 + 1] = my;
      mistPos[i * 3 + 2] = mz;
      mistBase[i * 3] = mx;
      mistBase[i * 3 + 1] = my;
      mistBase[i * 3 + 2] = mz;
    }

    const mGeo = new THREE.BufferGeometry();
    mGeo.setAttribute('position', new THREE.BufferAttribute(mistPos, 3));
    const mMat = new THREE.PointsMaterial({
      color: 0xbae6fd,
      map: this.textures.particleGlow,
      size: 1.35,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.mistParticles = new THREE.Points(mGeo, mMat);
    this.mistParticles.frustumCulled = false;
    this.mistBasePositions = mistBase;
    this.root.add(this.mistParticles);

    this.disposables.push(pGeo, pMat, mGeo, mMat);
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
    // Scroll waterfall froth texture downwards
    this.textures.waterfallMap.offset.y += delta * 1.15;

    // Gentle shimmering ripple motion on shallow pools
    this.textures.waterBump.offset.x += delta * 0.08;
    this.textures.waterBump.offset.y -= delta * 0.06;

    // Subtle organic breathing pulse on crystal point lights
    for (let i = 0; i < this.crystalLights.length; i++) {
      const cl = this.crystalLights[i];
      cl.light.intensity =
        cl.baseIntensity + Math.sin(elapsed * 1.4 + cl.phase) * 1.8;
    }

    // Drift glowing magicule particles
    if (this.ambientParticles && this.ambientBasePositions && this.ambientParticles.visible) {
      const posAttr = this.ambientParticles.geometry.attributes
        .position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const base = this.ambientBasePositions;
      const count = posAttr.count;
      for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        arr[i3] = base[i3] + Math.sin(elapsed * 0.45 + i * 0.7) * 0.55;
        arr[i3 + 1] =
          base[i3 + 1] + Math.sin(elapsed * 0.65 + i * 1.1) * 0.42;
      }
      posAttr.needsUpdate = true;
    }

    // Rise & recycle waterfall mist spray
    if (this.mistParticles && this.mistBasePositions) {
      const posAttr = this.mistParticles.geometry.attributes
        .position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const base = this.mistBasePositions;
      for (let i = 0; i < posAttr.count; i++) {
        const i3 = i * 3;
        const cycle = (elapsed * 0.75 + i * 0.17) % 1;
        arr[i3] = base[i3] + Math.sin(elapsed + i) * 0.35 + cycle * 0.9;
        arr[i3 + 1] = 0.05 + cycle * 2.1;
        arr[i3 + 2] = base[i3 + 2] + Math.cos(elapsed * 0.8 + i) * 0.35;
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
    this.crystalLights.length = 0;
    this.waterfallMeshes.length = 0;
    this.waterPools.length = 0;
  }
}
