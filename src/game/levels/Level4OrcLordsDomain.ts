import * as THREE from 'three';
import type { ProceduralTextureSet } from '../AssetLoader';
import type { GraphicsQuality, LevelDescriptor } from '../types';
import { LevelBase } from './LevelBase';

interface AnimatedFlame {
  mesh: THREE.Mesh;
  baseY: number;
  phase: number;
  baseScale: number;
}

interface FlickeringLight {
  light: THREE.PointLight;
  baseIntensity: number;
  phase: number;
}

interface AnimatedBanner {
  mesh: THREE.Mesh;
  phase: number;
}

interface AnimatedWaterfall {
  material: THREE.MeshBasicMaterial;
  foam: THREE.Mesh;
  mist: THREE.Mesh;
  phase: number;
}

/**
 * LEVEL 4: ORC LORD'S DOMAIN — The Ancient Orc Fortress
 * Deep underground fantasy crystal cavern fused with a battle-worn ancient stone
 * Orc Fortress: watchtowers, fortress gatehouse, orc banners, burning braziers,
 * waterfalls, glowing cyan crystals, and a radiant blue magical circle behind Geld.
 */
export class Level4OrcLordsDomain extends LevelBase {
  public readonly descriptor: LevelDescriptor = {
    id: 4,
    name: "LEVEL 4: ORC LORD'S DOMAIN",
    shortTitle: "Orc Lord's Domain",
    subtitle: 'The Ancient Orc Fortress',
    objective: 'Defeat the Orc Lord (Geld).',
    bossName: 'Orc Lord (Geld)',
    implemented: true,
    rewardAbility: 'shield_skill',
    playerLevel: 4,
    playerMaxHp: 220,
    playerMaxMp: 120,
  };

  private readonly textures: ProceduralTextureSet;
  private readonly disposables: Array<
    THREE.BufferGeometry | THREE.Material | THREE.Texture
  > = [];

  private readonly flames: AnimatedFlame[] = [];
  private readonly fireLights: FlickeringLight[] = [];
  private readonly banners: AnimatedBanner[] = [];
  private readonly waterfalls: AnimatedWaterfall[] = [];
  private readonly waterMaterials: THREE.MeshStandardMaterial[] = [];

  private magicCircleOuter: THREE.Mesh | null = null;
  private magicCircleInner: THREE.Mesh | null = null;
  private floorRuneRing: THREE.Mesh | null = null;
  private dustPoints: THREE.Points | null = null;
  private emberPoints: THREE.Points | null = null;
  private keyDirLight: THREE.DirectionalLight | null = null;
  private hemiLight: THREE.HemisphereLight | null = null;

  private readonly arenaCenter = new THREE.Vector3(0, 0.35, -10.8);
  private readonly arenaRadius = 15.2;
  private readonly entranceCenter = new THREE.Vector3(0, 0.08, 21.5);
  private readonly entranceRadius = 7.8;

  private readonly waterfallFocusPos = new THREE.Vector3(-17.8, 3.2, 2.5);

  constructor(textures: ProceduralTextureSet) {
    super();
    this.textures = textures;
  }

  build(scene: THREE.Scene, isSoftwareGl: boolean): void {
    // Deep cavern indigo-slate fog & backdrop matching Levels 1–3 tunnel continuity
    scene.background = new THREE.Color(0x100d0a);
    scene.fog = new THREE.FogExp2(0x17120e, 0.016);

    this.buildLighting(isSoftwareGl);
    this.buildCavernShell();
    this.buildWaterAndWaterfalls();
    this.buildWalkableStoneTerrain();
    this.buildFortressGateAndWalls();
    this.buildWatchtowersAndProps();
    this.buildArenaPillarsAndBanners();
    this.buildArcaneMagicCircle();
    this.buildCrystalsAndStalactites();
    this.buildAtmosphericLightShaftsAndParticles();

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
    // Cool underground cavern ambient contrasted with warm fortress firelight
    this.hemiLight = new THREE.HemisphereLight(0x796c5c, 0x17120e, 0.48);
    this.root.add(this.hemiLight);

    this.keyDirLight = new THREE.DirectionalLight(0xb59a73, 0.62);
    this.keyDirLight.position.set(11, 24, 9);
    this.keyDirLight.target.position.set(0, 0, -10);
    if (!isSoftwareGl) {
      this.keyDirLight.castShadow = true;
      this.keyDirLight.shadow.mapSize.set(2048, 2048);
      this.keyDirLight.shadow.camera.near = 2;
      this.keyDirLight.shadow.camera.far = 72;
      const d = 28;
      this.keyDirLight.shadow.camera.left = -d;
      this.keyDirLight.shadow.camera.right = d;
      this.keyDirLight.shadow.camera.top = d;
      this.keyDirLight.shadow.camera.bottom = -d;
      this.keyDirLight.shadow.bias = -0.0005;
    }
    this.root.add(this.keyDirLight, this.keyDirLight.target);

    // Subtle cool cyan fill from arcane circle behind Orc Lord
    const arcaneFill = new THREE.PointLight(0x806446, 1.8, 18, 1.8);
    arcaneFill.position.set(0, 6.4, -22.5);
    this.root.add(arcaneFill);

    // Cool entrance crystal fill so Rimuru is crisp & vibrant at spawn
    const spawnCrystalLight = new THREE.PointLight(0x8d6138, 1.4, 12, 1.8);
    spawnCrystalLight.position.set(-5.8, 3.6, 21.0);
    this.root.add(spawnCrystalLight);
  }

  private buildCavernShell(): void {
    const caveMat = new THREE.MeshStandardMaterial({
      map: this.textures.rockAlbedo,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.72,
      color: 0x40382e,
      roughness: 0.96,
      metalness: 0.01,
      side: THREE.BackSide,
    });
    this.disposables.push(caveMat);

    // Vaulted underground tunnel cylinder spanning entrance to deep fortress bastion
    const tunnelGeo = new THREE.CylinderGeometry(28.5, 29.5, 92, 26, 12, true);
    const posAttr = tunnelGeo.attributes.position;
    const rand = this.createSeededRandom(4409);
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      const vz = posAttr.getZ(i);
      const wave =
        Math.sin(vy * 0.16 + vx * 0.14) * 1.45 +
        Math.cos(vy * 0.11 - vz * 0.12) * 1.25 +
        (rand() - 0.5) * 0.85;
      const radialLen = Math.hypot(vx, vz) || 1;
      const nx = vx / radialLen;
      const nz = vz / radialLen;
      posAttr.setXYZ(i, vx + nx * wave, vy, vz + nz * wave);
    }
    tunnelGeo.computeVertexNormals();
    tunnelGeo.rotateX(Math.PI / 2);
    this.disposables.push(tunnelGeo);

    const tunnel = new THREE.Mesh(tunnelGeo, caveMat);
    tunnel.position.set(0, 7.6, -2.5);
    tunnel.receiveShadow = true;
    this.root.add(tunnel);

    // Solid outer rock material for endcaps & flanking cavern cliff buttresses
    const cliffMat = new THREE.MeshStandardMaterial({
      map: this.textures.rockAlbedo,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.78,
      color: 0x352e26,
      roughness: 0.97,
      metalness: 0.05,
    });
    this.disposables.push(cliffMat);

    // North deep cavern closure well behind fortress bastion
    const endRockGeo = new THREE.DodecahedronGeometry(26, 2);
    this.disposables.push(endRockGeo);

    const northCap = new THREE.Mesh(endRockGeo, cliffMat);
    northCap.scale.set(1.5, 0.95, 0.45);
    northCap.position.set(0, 10.5, -42.0);
    this.root.add(northCap);

    // South rear cavern wall placed far behind spawn (z = 41.5, thin Z) so camera never clips
    const southCap = new THREE.Mesh(endRockGeo, cliffMat);
    southCap.scale.set(1.5, 0.95, 0.34);
    southCap.position.set(0, 10.5, 41.5);
    this.root.add(southCap);

    // Dramatic rocky cliff buttresses framing cavern flanks
    const buttressGeo = new THREE.DodecahedronGeometry(4.6, 1);
    this.disposables.push(buttressGeo);
    const buttressPositions: Array<[number, number, number, number, number, number]> = [
      [-18.8, 3.6, 22.0, 1.5, 2.2, 1.4],
      [18.8, 3.8, 21.5, 1.6, 2.1, 1.5],
      [-20.5, 4.4, 9.0, 1.7, 2.6, 1.8],
      [20.5, 4.4, 8.5, 1.7, 2.5, 1.8],
      [-22.2, 4.8, -5.5, 1.8, 2.7, 1.9],
      [22.2, 4.8, -6.0, 1.8, 2.7, 1.9],
      [-21.0, 4.8, -21.0, 1.9, 2.8, 1.9],
      [21.0, 4.8, -21.5, 1.9, 2.8, 1.9],
    ];
    for (const [x, y, z, sx, sy, sz] of buttressPositions) {
      const m = new THREE.Mesh(buttressGeo, cliffMat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.rotation.set(rand() * 0.4, rand() * Math.PI, rand() * 0.3);
      m.receiveShadow = true;
      this.root.add(m);
    }
  }

  private buildWaterAndWaterfalls(): void {
    // Reflective underground cavern water pools flanking the stone causeway and arena
    const waterGeo = new THREE.PlaneGeometry(58, 86, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x18211e,
      emissive: 0x000000,
      emissiveIntensity: 0,
      bumpMap: this.textures.waterBump,
      bumpScale: 0.14,
      roughness: 0.42,
      metalness: 0.22,
      transparent: true,
      opacity: 0.9,
    });
    this.disposables.push(waterGeo, waterMat);
    this.waterMaterials.push(waterMat);

    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.set(0, -0.28, -2.5);
    waterMesh.receiveShadow = true;
    this.root.add(waterMesh);

    // Two cascading cavern wall waterfalls feeding the subterranean moat
    const wfConfigs: Array<{ x: number; z: number; rotY: number; height: number; width: number }> = [
      { x: -17.8, z: 2.5, rotY: Math.PI * 0.42, height: 14.5, width: 4.0 },
      { x: 17.6, z: -16.5, rotY: -Math.PI * 0.45, height: 15.2, width: 3.8 },
    ];

    const foamGeo = new THREE.RingGeometry(0.9, 2.8, 24);
    foamGeo.rotateX(-Math.PI / 2);
    const mistGeo = new THREE.PlaneGeometry(5.6, 3.6);
    this.disposables.push(foamGeo, mistGeo);

    wfConfigs.forEach((cfg, idx) => {
      const wfGeo = new THREE.PlaneGeometry(cfg.width, cfg.height);
      const wfTex = this.textures.waterfallMap.clone();
      wfTex.needsUpdate = true;
      wfTex.wrapS = THREE.RepeatWrapping;
      wfTex.wrapT = THREE.RepeatWrapping;
      wfTex.repeat.set(1, 2.4);

      const wfMat = new THREE.MeshBasicMaterial({
        map: wfTex,
        color: 0x80918d,
        transparent: true,
        opacity: 0.34,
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
        color: 0x9ba29b,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });
      const foam = new THREE.Mesh(foamGeo, foamMat);
      foam.position.set(cfg.x, -0.22, cfg.z);
      this.root.add(foam);

      const mistMat = new THREE.MeshBasicMaterial({
        map: this.textures.particleGlow,
        color: 0x77756c,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });
      const mist = new THREE.Mesh(mistGeo, mistMat);
      mist.position.set(cfg.x, 0.9, cfg.z);
      mist.rotation.y = cfg.rotY;
      this.root.add(mist);

      this.disposables.push(foamMat, mistMat);
      this.waterfalls.push({
        material: wfMat,
        foam,
        mist,
        phase: idx * 2.1,
      });
    });
  }

  private buildWalkableStoneTerrain(): void {
    const stoneFloorMat = new THREE.MeshStandardMaterial({
      map: this.textures.pathAlbedo,
      bumpMap: this.textures.pathBump,
      bumpScale: 0.5,
      color: 0x51483a,
      roughness: 0.96,
      metalness: 0.02,
    });
    const trimStoneMat = new THREE.MeshStandardMaterial({
      map: this.textures.rockAlbedo,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.62,
      color: 0x373027,
      roughness: 0.97,
      metalness: 0.02,
    });
    this.disposables.push(stoneFloorMat, trimStoneMat);

    // 1. Entrance landing platform (z = 21.5, r = 8.4)
    const entGeo = new THREE.CylinderGeometry(8.5, 9.6, 1.4, 32);
    this.disposables.push(entGeo);
    const entMesh = new THREE.Mesh(entGeo, stoneFloorMat);
    entMesh.position.set(0, -0.62, this.entranceCenter.z);
    entMesh.receiveShadow = true;
    this.root.add(entMesh);

    // 2. Ancient stone fortress causeway bridge connecting entrance to boss arena (z = 3.5..17.6)
    const bridgeGeo = new THREE.BoxGeometry(9.6, 1.5, 15.2);
    this.disposables.push(bridgeGeo);
    const bridgeMesh = new THREE.Mesh(bridgeGeo, stoneFloorMat);
    bridgeMesh.position.set(0, -0.53, 10.6);
    bridgeMesh.rotation.x = 0.017;
    bridgeMesh.receiveShadow = true;
    this.root.add(bridgeMesh);

    // Causeway side stone curbs & broken parapets
    const curbGeo = new THREE.BoxGeometry(0.85, 0.62, 13.8);
    this.disposables.push(curbGeo);
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(curbGeo, trimStoneMat);
      curb.position.set(side * 4.95, 0.34, 10.8);
      curb.castShadow = true;
      curb.receiveShadow = true;
      this.root.add(curb);
    }

    // 3. Spacious Circular Orc Fortress Boss Arena (center z = -10.8, radius 15.8m)
    const arenaGeo = new THREE.CylinderGeometry(15.8, 17.2, 1.9, 44);
    this.disposables.push(arenaGeo);
    const arenaMesh = new THREE.Mesh(arenaGeo, stoneFloorMat);
    arenaMesh.position.set(this.arenaCenter.x, -0.6, this.arenaCenter.z);
    arenaMesh.receiveShadow = true;
    this.root.add(arenaMesh);

    // Carved outer fortress stone curb ring encircling arena rim (open at causeway south entry)
    const rimSegGeo = new THREE.BoxGeometry(3.2, 1.05, 1.15);
    this.disposables.push(rimSegGeo);
    const rimCount = 24;
    for (let i = 0; i < rimCount; i++) {
      const angle = (i / rimCount) * Math.PI * 2;
      const degFromSouth = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
      if (degFromSouth < 0.36) continue;
      const rx = Math.sin(angle) * 15.4;
      const rz = this.arenaCenter.z + Math.cos(angle) * 15.4;
      const block = new THREE.Mesh(rimSegGeo, trimStoneMat);
      block.position.set(rx, 0.62 + (i % 3 === 0 ? 0.25 : 0), rz);
      block.rotation.y = angle;
      block.scale.y = i % 4 === 1 ? 0.72 : 1.0;
      block.castShadow = true;
      block.receiveShadow = true;
      this.root.add(block);
    }

    // Subtle carved inner arena battle floor circle inlaid in the stone
    const inlayGeo = new THREE.RingGeometry(11.6, 12.15, 48);
    inlayGeo.rotateX(-Math.PI / 2);
    const inlayMat = new THREE.MeshBasicMaterial({
      color: 0x80613a,
      transparent: true,
      opacity: 0.09,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    this.disposables.push(inlayGeo, inlayMat);
    this.floorRuneRing = new THREE.Mesh(inlayGeo, inlayMat);
    this.floorRuneRing.position.set(this.arenaCenter.x, 0.37, this.arenaCenter.z);
    this.root.add(this.floorRuneRing);
  }

  private buildFortressGateAndWalls(): void {
    const fortStoneMat = new THREE.MeshStandardMaterial({
      map: this.textures.rockAlbedo,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.7,
      color: 0x40372c,
      roughness: 0.96,
      metalness: 0.02,
    });
    const darkIronMat = new THREE.MeshStandardMaterial({
      color: 0x29231d,
      roughness: 0.68,
      metalness: 0.62,
    });
    this.disposables.push(fortStoneMat, darkIronMat);

    // Grand Orc Fortress Gatehouse framing entrance into the boss arena (z = 4.6)
    const gateGroup = new THREE.Group();
    gateGroup.position.set(0, 0.28, 4.6);

    const towerGeo = new THREE.BoxGeometry(3.2, 10.6, 3.2);
    const merlonGeo = new THREE.BoxGeometry(0.95, 1.15, 0.95);
    const lintelGeo = new THREE.BoxGeometry(11.8, 2.2, 2.7);
    const spikeGeo = new THREE.ConeGeometry(0.24, 1.35, 6);
    this.disposables.push(towerGeo, merlonGeo, lintelGeo, spikeGeo);

    for (const side of [-1, 1]) {
      const tower = new THREE.Mesh(towerGeo, fortStoneMat);
      tower.position.set(side * 6.0, 5.2, 0);
      tower.castShadow = true;
      tower.receiveShadow = true;
      gateGroup.add(tower);
      this.cameraOccluders.push(tower);

      // Register solid colliders for the gatehouse piers
      this.colliders.push({ x: side * 6.0, z: 4.6, radius: 1.95 });

      const bandGeo = new THREE.BoxGeometry(3.38, 0.34, 3.38);
      this.disposables.push(bandGeo);
      for (const by of [2.4, 6.2, 9.4]) {
        const band = new THREE.Mesh(bandGeo, darkIronMat);
        band.position.set(side * 6.0, by, 0);
        gateGroup.add(band);
      }

      for (const mx of [-1.05, 1.05]) {
        for (const mz of [-1.05, 1.05]) {
          const merlon = new THREE.Mesh(merlonGeo, fortStoneMat);
          merlon.position.set(side * 6.0 + mx, 11.0, mz);
          gateGroup.add(merlon);
        }
      }
    }

    const lintel = new THREE.Mesh(lintelGeo, fortStoneMat);
    lintel.position.set(0, 9.0, 0);
    lintel.castShadow = true;
    gateGroup.add(lintel);

    for (let i = -4; i <= 4; i++) {
      const tooth = new THREE.Mesh(spikeGeo, darkIronMat);
      tooth.rotation.x = Math.PI;
      tooth.position.set(i * 0.95, 7.35, 0);
      gateGroup.add(tooth);
    }

    this.root.add(gateGroup);

    // Twin flaming braziers flanking the fortress gatehouse
    this.addBurningBrazier(-4.6, 0.32, 6.6, true);
    this.addBurningBrazier(4.6, 0.32, 6.6, true);

    // Rear Orc Fortress Bastion wall behind the boss arena (z = -26.8)
    const bastionWallGeo = new THREE.BoxGeometry(24, 12.5, 3.2);
    const sideTowerGeo = new THREE.CylinderGeometry(2.6, 3.1, 14.5, 10);
    this.disposables.push(bastionWallGeo, sideTowerGeo);

    const bastion = new THREE.Mesh(bastionWallGeo, fortStoneMat);
    bastion.position.set(0, 5.8, -26.8);
    bastion.receiveShadow = true;
    this.root.add(bastion);

    for (const side of [-1, 1]) {
      const rearTower = new THREE.Mesh(sideTowerGeo, fortStoneMat);
      rearTower.position.set(side * 12.2, 6.8, -25.4);
      rearTower.castShadow = true;
      rearTower.receiveShadow = true;
      this.root.add(rearTower);

      for (let s = 0; s < 6; s++) {
        const a = (s / 6) * Math.PI * 2;
        const sp = new THREE.Mesh(spikeGeo, darkIronMat);
        sp.position.set(
          side * 12.2 + Math.cos(a) * 2.1,
          14.5,
          -25.4 + Math.sin(a) * 2.1,
        );
        this.root.add(sp);
      }
    }
  }

  private buildWatchtowersAndProps(): void {
    const timberTex = this.createTimberTexture();
    const timberMat = new THREE.MeshStandardMaterial({
      map: timberTex,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.1,
      color: 0x72502e,
      roughness: 0.9,
      metalness: 0.05,
    });
    const darkTimberMat = new THREE.MeshStandardMaterial({
      map: timberTex,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.14,
      color: 0x49351f,
      roughness: 0.92,
      metalness: 0.06,
    });
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x30271f,
      roughness: 0.66,
      metalness: 0.64,
    });
    const rockLedgeMat = new THREE.MeshStandardMaterial({
      map: this.textures.rockAlbedo,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.4,
      color: 0x3a332a,
      roughness: 0.97,
    });
    this.disposables.push(timberTex, timberMat, darkTimberMat, ironMat, rockLedgeMat);

    const postGeo = new THREE.CylinderGeometry(0.24, 0.32, 9.2, 7);
    const deckGeo = new THREE.BoxGeometry(4.2, 0.42, 4.2);
    const railGeo = new THREE.BoxGeometry(4.2, 0.85, 0.25);
    const roofGeo = new THREE.ConeGeometry(3.4, 2.4, 4);
    const braceGeo = new THREE.BoxGeometry(0.18, 5.2, 0.18);
    const ledgeGeo = new THREE.CylinderGeometry(3.6, 4.8, 2.2, 10);
    this.disposables.push(postGeo, deckGeo, railGeo, roofGeo, braceGeo, ledgeGeo);

    const watchtowerSpots: Array<[number, number, number]> = [
      [-12.8, 12.4, 0.35],
      [12.8, 11.8, -0.35],
      [-16.4, -18.5, 0.6],
      [16.4, -18.5, -0.6],
    ];

    watchtowerSpots.forEach(([wx, wz, rotY], idx) => {
      const grp = new THREE.Group();
      grp.position.set(wx, -0.2, wz);
      grp.rotation.y = rotY;

      const ledge = new THREE.Mesh(ledgeGeo, rockLedgeMat);
      ledge.position.y = 0.6;
      grp.add(ledge);

      for (const px of [-1.55, 1.55]) {
        for (const pz of [-1.55, 1.55]) {
          const post = new THREE.Mesh(postGeo, darkTimberMat);
          post.position.set(px, 5.4, pz);
          grp.add(post);
        }
      }

      const b1 = new THREE.Mesh(braceGeo, timberMat);
      b1.position.set(0, 4.2, 1.55);
      b1.rotation.z = 0.64;
      const b2 = new THREE.Mesh(braceGeo, timberMat);
      b2.position.set(0, 4.2, 1.55);
      b2.rotation.z = -0.64;
      grp.add(b1, b2);

      const deck = new THREE.Mesh(deckGeo, timberMat);
      deck.position.y = 7.4;
      grp.add(deck);

      for (const rz of [-1.95, 1.95]) {
        const rail = new THREE.Mesh(railGeo, darkTimberMat);
        rail.position.set(0, 8.05, rz);
        grp.add(rail);
      }

      const roof = new THREE.Mesh(roofGeo, darkTimberMat);
      roof.position.y = 11.1;
      roof.rotation.y = Math.PI / 4;
      grp.add(roof);

      this.addWatchtowerTorch(wx, 8.5, wz, idx === 0 || idx === 1);
      this.root.add(grp);
    });

    // Instanced sharpened Orc wooden palisade stakes lining outer stone ramparts
    const stakeGeo = new THREE.ConeGeometry(0.24, 3.1, 6);
    this.disposables.push(stakeGeo);
    const stakeTransforms: Array<{ pos: THREE.Vector3; rot: THREE.Euler; scale: number }> = [];
    const rand = this.createSeededRandom(7731);

    for (let i = 0; i < 36; i++) {
      const a = 0.42 + (i / 35) * (Math.PI * 2 - 0.84);
      const dist = 16.2 + (i % 2) * 0.45;
      stakeTransforms.push({
        pos: new THREE.Vector3(
          Math.sin(a) * dist,
          1.35,
          this.arenaCenter.z + Math.cos(a) * dist,
        ),
        rot: new THREE.Euler(Math.cos(a) * 0.24, a, -Math.sin(a) * 0.24),
        scale: 0.85 + rand() * 0.42,
      });
    }

    const stakeInst = new THREE.InstancedMesh(stakeGeo, darkTimberMat, stakeTransforms.length);
    const dummy = new THREE.Object3D();
    stakeTransforms.forEach((st, idx) => {
      dummy.position.copy(st.pos);
      dummy.rotation.copy(st.rot);
      dummy.scale.setScalar(st.scale);
      dummy.updateMatrix();
      stakeInst.setMatrixAt(idx, dummy.matrix);
    });
    stakeInst.instanceMatrix.needsUpdate = true;
    this.root.add(stakeInst);

    const shieldGeo = new THREE.CylinderGeometry(0.95, 0.95, 0.14, 12);
    shieldGeo.rotateX(Math.PI / 2);
    this.disposables.push(shieldGeo);
    const propSpots: Array<[number, number, number]> = [
      [-14.2, -9.8, 1.3],
      [14.2, -9.8, -1.3],
      [-7.4, 19.6, 0.5],
      [7.4, 19.6, -0.5],
    ];
    for (const [px, pz, ry] of propSpots) {
      const sh = new THREE.Mesh(shieldGeo, ironMat);
      sh.position.set(px, 1.15, pz);
      sh.rotation.set(-0.22, ry, 0.14);
      this.root.add(sh);
    }
  }

  private buildArenaPillarsAndBanners(): void {
    const pillarMat = new THREE.MeshStandardMaterial({
      map: this.textures.rockAlbedo,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.4,
      color: 0x41372b,
      roughness: 0.96,
      metalness: 0.02,
    });
    const ironTrimMat = new THREE.MeshStandardMaterial({
      color: 0x2c241c,
      roughness: 0.66,
      metalness: 0.62,
    });
    const bannerTex = this.createOrcBannerTexture();
    const bannerMat = new THREE.MeshStandardMaterial({
      map: bannerTex,
      roughness: 0.78,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
    this.disposables.push(pillarMat, ironTrimMat, bannerTex, bannerMat);

    const baseGeo = new THREE.CylinderGeometry(1.42, 1.62, 1.1, 8);
    const shaftGeo = new THREE.CylinderGeometry(1.08, 1.24, 9.6, 8);
    const capGeo = new THREE.BoxGeometry(2.7, 0.95, 2.7);
    const ringGeo = new THREE.TorusGeometry(1.22, 0.12, 8, 16);
    ringGeo.rotateX(Math.PI / 2);
    const bannerGeo = new THREE.PlaneGeometry(1.65, 4.1, 1, 6);
    this.disposables.push(baseGeo, shaftGeo, capGeo, ringGeo, bannerGeo);

    const pillarCoords: Array<[number, number]> = [
      [-10.6, -4.4],
      [10.6, -4.4],
      [-11.2, -17.4],
      [11.2, -17.4],
    ];

    pillarCoords.forEach(([px, pz], idx) => {
      const pGroup = new THREE.Group();
      pGroup.position.set(px, 0.35, pz);

      const base = new THREE.Mesh(baseGeo, pillarMat);
      base.position.y = 0.55;
      base.receiveShadow = true;

      const shaft = new THREE.Mesh(shaftGeo, pillarMat);
      shaft.position.y = 5.4;
      shaft.castShadow = true;
      shaft.receiveShadow = true;

      const cap = new THREE.Mesh(capGeo, pillarMat);
      cap.position.y = 10.4;

      const ironRing = new THREE.Mesh(ringGeo, ironTrimMat);
      ironRing.position.y = 3.2;

      pGroup.add(base, shaft, cap, ironRing);
      this.root.add(pGroup);
      this.cameraOccluders.push(shaft);

      this.colliders.push({ x: px, z: pz, radius: 1.45 });

      const dirX = -Math.sign(px);
      const dirZ = Math.sign(this.arenaCenter.z - pz);
      this.addBurningBrazier(px + dirX * 1.65, 0.35, pz + dirZ * 0.45, idx < 2);

      const banner = new THREE.Mesh(bannerGeo, bannerMat);
      banner.position.set(px + dirX * 1.24, 6.2, pz);
      banner.rotation.y = px < 0 ? Math.PI / 2 : -Math.PI / 2;
      this.root.add(banner);
      this.banners.push({ mesh: banner, phase: idx * 1.4 });
    });

    for (const side of [-1, 1]) {
      const gBanner = new THREE.Mesh(bannerGeo, bannerMat);
      gBanner.position.set(side * 6.0, 5.8, 6.32);
      gBanner.scale.set(1.18, 1.15, 1);
      this.root.add(gBanner);
      this.banners.push({ mesh: gBanner, phase: side * 0.9 + 2.5 });
    }
  }

  private addBurningBrazier(
    x: number,
    y: number,
    z: number,
    attachPointLight: boolean,
  ): void {
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x29231d,
      roughness: 0.68,
      metalness: 0.62,
    });
    const coalMat = new THREE.MeshBasicMaterial({
      color: 0xff5a1f,
    });
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xd66b21,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const innerFlameMat = new THREE.MeshBasicMaterial({
      color: 0xffc36b,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const standGeo = new THREE.CylinderGeometry(0.28, 0.48, 1.35, 8);
    const bowlGeo = new THREE.CylinderGeometry(0.76, 0.36, 0.55, 8);
    const coalGeo = new THREE.SphereGeometry(0.55, 10, 8);
    coalGeo.scale(1, 0.35, 1);
    const flameGeo = new THREE.ConeGeometry(0.46, 1.55, 7);
    const innerGeo = new THREE.ConeGeometry(0.24, 1.0, 6);
    this.disposables.push(
      ironMat,
      coalMat,
      flameMat,
      innerFlameMat,
      standGeo,
      bowlGeo,
      coalGeo,
      flameGeo,
      innerGeo,
    );

    const group = new THREE.Group();
    group.position.set(x, y, z);

    const stand = new THREE.Mesh(standGeo, ironMat);
    stand.position.y = 0.68;
    const bowl = new THREE.Mesh(bowlGeo, ironMat);
    bowl.position.y = 1.52;
    const coals = new THREE.Mesh(coalGeo, coalMat);
    coals.position.y = 1.72;

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.y = 2.42;
    const inner = new THREE.Mesh(innerGeo, innerFlameMat);
    inner.position.y = 2.24;

    group.add(stand, bowl, coals, flame, inner);
    this.root.add(group);

    const phase = x * 0.7 + z * 0.3;
    this.flames.push({ mesh: flame, baseY: 2.42, phase, baseScale: 1.0 });
    this.flames.push({ mesh: inner, baseY: 2.24, phase: phase + 1.1, baseScale: 0.95 });

    if (attachPointLight) {
      const light = new THREE.PointLight(0xff9a43, 5.4, 12, 1.8);
      light.position.set(x, y + 2.9, z);
      this.root.add(light);
      this.fireLights.push({ light, baseIntensity: 5.4, phase });
    }
  }

  private addWatchtowerTorch(
    x: number,
    y: number,
    z: number,
    attachPointLight: boolean,
  ): void {
    const flameGeo = new THREE.ConeGeometry(0.38, 1.35, 7);
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xff7b1a,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(flameGeo, flameMat);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(x, y, z);
    this.root.add(flame);

    const phase = x * 0.5 - z * 0.4;
    this.flames.push({ mesh: flame, baseY: y, phase, baseScale: 1.1 });

    if (attachPointLight) {
      const light = new THREE.PointLight(0xff9840, 4.2, 11, 1.8);
      light.position.set(x, y + 0.6, z);
      this.root.add(light);
      this.fireLights.push({ light, baseIntensity: 4.2, phase });
    }
  }

  private buildArcaneMagicCircle(): void {
    const outerTex = this.createMagicCircleTexture('#765a39', '#b18b55');
    const innerTex = this.createMagicCircleTexture('#60482d', '#977142');
    this.disposables.push(outerTex, innerTex);

    const outerGeo = new THREE.PlaneGeometry(13.8, 13.8);
    const outerMat = new THREE.MeshBasicMaterial({
      map: outerTex,
      transparent: true,
      opacity: 0.16,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const innerGeo = new THREE.PlaneGeometry(9.4, 9.4);
    const innerMat = new THREE.MeshBasicMaterial({
      map: innerTex,
      transparent: true,
      opacity: 0.1,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.disposables.push(outerGeo, outerMat, innerGeo, innerMat);

    this.magicCircleOuter = new THREE.Mesh(outerGeo, outerMat);
    this.magicCircleOuter.position.set(0, 7.2, -24.85);

    this.magicCircleInner = new THREE.Mesh(innerGeo, innerMat);
    this.magicCircleInner.position.set(0, 7.2, -24.75);

    this.root.add(this.magicCircleOuter, this.magicCircleInner);
  }

  private createOrcBannerTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#30201a');
    grad.addColorStop(0.55, '#4a211b');
    grad.addColorStop(1, '#211613');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 512);

    ctx.strokeStyle = '#806343';
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, 228, 456);
    ctx.strokeStyle = '#17120f';
    ctx.lineWidth = 6;
    ctx.strokeRect(28, 28, 200, 428);

    ctx.save();
    ctx.translate(128, 220);

    ctx.strokeStyle = '#b29a72';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(-64, -76);
    ctx.lineTo(64, 82);
    ctx.moveTo(64, -76);
    ctx.lineTo(-64, 82);
    ctx.stroke();

    ctx.fillStyle = '#a1875f';
    ctx.beginPath();
    ctx.arc(0, -10, 48, Math.PI, 0, false);
    ctx.lineTo(42, 34);
    ctx.lineTo(24, 54);
    ctx.lineTo(-24, 54);
    ctx.lineTo(-42, 34);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#251813';
    ctx.beginPath();
    ctx.moveTo(-30, -8);
    ctx.lineTo(-8, 2);
    ctx.lineTo(-26, 12);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(30, -8);
    ctx.lineTo(8, 2);
    ctx.lineTo(26, 12);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f8f2e4';
    ctx.beginPath();
    ctx.moveTo(-30, 46);
    ctx.quadraticCurveTo(-56, 30, -48, -14);
    ctx.quadraticCurveTo(-36, 18, -18, 44);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(30, 46);
    ctx.quadraticCurveTo(56, 30, 48, -14);
    ctx.quadraticCurveTo(36, 18, 18, 44);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#120508';
    ctx.beginPath();
    ctx.moveTo(0, 472);
    ctx.lineTo(64, 438);
    ctx.lineTo(128, 495);
    ctx.lineTo(192, 442);
    ctx.lineTo(256, 480);
    ctx.lineTo(256, 512);
    ctx.lineTo(0, 512);
    ctx.closePath();
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createTimberTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#49331f';
    ctx.fillRect(0, 0, 256, 256);
    let seed = 83621;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 170; i++) {
      const y = rand() * 256;
      ctx.strokeStyle = `rgba(${Math.floor(24 + rand() * 52)}, ${Math.floor(18 + rand() * 34)}, ${Math.floor(10 + rand() * 20)}, ${0.16 + rand() * 0.32})`;
      ctx.lineWidth = 1 + rand() * 5;
      ctx.beginPath();
      ctx.moveTo(rand() * 32 - 16, y);
      ctx.bezierCurveTo(80, y - 10, 160, y + 10, 272, y + (rand() - 0.5) * 20);
      ctx.stroke();
    }
    for (let i = 0; i < 5; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      ctx.strokeStyle = 'rgba(20, 14, 9, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y, 5 + rand() * 5, 2 + rand() * 3, rand(), 0, Math.PI * 2);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  private createMagicCircleTexture(
    primary: string,
    highlight: string,
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    const cx = 256;
    const cy = 256;

    const glow = ctx.createRadialGradient(cx, cy, 12, cx, cy, 245);
    glow.addColorStop(0, 'rgba(56, 189, 248, 0.34)');
    glow.addColorStop(0.55, 'rgba(14, 165, 233, 0.14)');
    glow.addColorStop(1, 'rgba(14, 165, 233, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = primary;
    ctx.shadowColor = highlight;
    ctx.shadowBlur = 12;

    const radii = [234, 212, 168, 152, 92];
    radii.forEach((r, idx) => {
      ctx.lineWidth = idx % 2 === 0 ? 5 : 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    });

    ctx.strokeStyle = highlight;
    ctx.lineWidth = 3;
    for (let offset = 0; offset < 2; offset++) {
      ctx.beginPath();
      for (let i = 0; i <= 4; i++) {
        const a = (i / 4) * Math.PI * 2 + (offset * Math.PI) / 4;
        const px = cx + Math.cos(a) * 168;
        const py = cy + Math.sin(a) * 168;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }

    ctx.lineWidth = 4;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 214, cy + Math.sin(a) * 214);
      ctx.lineTo(cx + Math.cos(a) * 232, cy + Math.sin(a) * 232);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildCrystalsAndStalactites(): void {
    const rand = this.createSeededRandom(9412);

    const crystalGeo = new THREE.ConeGeometry(0.45, 2.7, 6);
    crystalGeo.translate(0, 1.35, 0);
    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: 0x52706a,
      emissive: 0x10231e,
      emissiveIntensity: 0.12,
      roughness: 0.28,
      metalness: 0.22,
      clearcoat: 0.35,
      transparent: true,
      opacity: 0.9,
    });
    this.disposables.push(crystalGeo, crystalMat);

    const clusterCenters: Array<[number, number, number, number]> = [
      [-7.8, 0.05, 22.8, 1.15],
      [7.6, 0.05, 21.6, 1.1],
      [-7.6, -0.1, 14.5, 1.0],
      [7.8, -0.1, 13.8, 1.05],
      [-15.8, 0.1, 1.2, 1.3],
      [15.8, 0.1, 1.5, 1.25],
      [-17.2, 0.2, -10.5, 1.45],
      [17.2, 0.2, -11.2, 1.4],
      [-14.6, 0.2, -23.5, 1.55],
      [14.6, 0.2, -23.5, 1.55],
      [-5.6, 0.2, -25.2, 1.3],
      [5.6, 0.2, -25.2, 1.3],
    ];

    const shardsPerCluster = 5;
    const totalCrystals = clusterCenters.length * shardsPerCluster;
    const crystalInst = new THREE.InstancedMesh(crystalGeo, crystalMat, totalCrystals);
    const dummy = new THREE.Object3D();
    let idx = 0;

    for (const [cx, cy, cz, scaleMult] of clusterCenters) {
      for (let s = 0; s < shardsPerCluster; s++) {
        const angle = (s / shardsPerCluster) * Math.PI * 2 + rand() * 0.6;
        const offsetR = s === 0 ? 0 : 0.45 + rand() * 0.55;
        dummy.position.set(
          cx + Math.cos(angle) * offsetR,
          cy,
          cz + Math.sin(angle) * offsetR,
        );
        dummy.rotation.set(
          (rand() - 0.5) * 0.52,
          rand() * Math.PI * 2,
          (rand() - 0.5) * 0.52,
        );
        const hScale = (s === 0 ? 1.35 : 0.65 + rand() * 0.72) * scaleMult;
        const wScale = (0.72 + rand() * 0.55) * scaleMult;
        dummy.scale.set(wScale, hScale, wScale);
        dummy.updateMatrix();
        crystalInst.setMatrixAt(idx++, dummy.matrix);
      }
    }
    crystalInst.instanceMatrix.needsUpdate = true;
    this.root.add(crystalInst);

    const stalGeo = new THREE.ConeGeometry(0.95, 6.2, 7);
    stalGeo.rotateX(Math.PI);
    const stalRockMat = new THREE.MeshStandardMaterial({
      map: this.textures.rockAlbedo,
      color: 0x373027,
      roughness: 0.9,
      metalness: 0.08,
    });
    this.disposables.push(stalGeo, stalRockMat);

    const stalCount = 46;
    const stalInst = new THREE.InstancedMesh(stalGeo, stalRockMat, stalCount);
    for (let i = 0; i < stalCount; i++) {
      const z = -30 + rand() * 58;
      const x = (rand() - 0.5) * 34;
      const archY = 20.5 - x * x * 0.018 + (rand() - 0.5) * 2.2;
      dummy.position.set(x, archY, z);
      dummy.rotation.set(
        (rand() - 0.5) * 0.16,
        rand() * Math.PI * 2,
        (rand() - 0.5) * 0.16,
      );
      const sx = 0.65 + rand() * 1.1;
      const sy = 0.75 + rand() * 1.45;
      dummy.scale.set(sx, sy, sx);
      dummy.updateMatrix();
      stalInst.setMatrixAt(i, dummy.matrix);
    }
    stalInst.instanceMatrix.needsUpdate = true;
    this.root.add(stalInst);
  }

  private buildAtmosphericLightShaftsAndParticles(): void {
    const shaftGeo = new THREE.CylinderGeometry(1.4, 5.2, 24, 16, 1, true);
    const shaftMat = new THREE.MeshBasicMaterial({
      color: 0x8a673f,
      transparent: true,
      opacity: 0.018,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    this.disposables.push(shaftGeo, shaftMat);

    const shaftSpots: Array<[number, number, number, number]> = [
      [-4.5, 11.5, 15.5, 0.16],
      [6.2, 12.2, -5.5, -0.18],
      [-5.5, 12.0, -17.5, 0.15],
    ];
    for (const [sx, sy, sz, tilt] of shaftSpots) {
      const shaft = new THREE.Mesh(shaftGeo, shaftMat);
      shaft.position.set(sx, sy, sz);
      shaft.rotation.z = tilt;
      this.root.add(shaft);
    }

    const rand = this.createSeededRandom(3104);
    const dustCount = 240;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (rand() - 0.5) * 38;
      dustPos[i * 3 + 1] = 0.6 + rand() * 14.5;
      dustPos[i * 3 + 2] = -28 + rand() * 54;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({
      map: this.textures.particleGlow,
      color: 0x7dd3fc,
      size: 0.34,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(dustGeo, dustMat);
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.root.add(this.dustPoints);

    const emberCount = 120;
    const emberPos = new Float32Array(emberCount * 3);
    for (let i = 0; i < emberCount; i++) {
      emberPos[i * 3] = (rand() - 0.5) * 28;
      emberPos[i * 3 + 1] = 1.0 + rand() * 11.0;
      emberPos[i * 3 + 2] = -23 + rand() * 34;
    }
    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
    const emberMat = new THREE.PointsMaterial({
      map: this.textures.particleGlow,
      color: 0xfb923c,
      size: 0.28,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(emberGeo, emberMat);
    this.emberPoints = new THREE.Points(emberGeo, emberMat);
    this.root.add(this.emberPoints);
  }

  update(delta: number, elapsed: number): void {
    this.textures.waterBump.offset.y = (elapsed * 0.045) % 1;
    this.textures.waterBump.offset.x = Math.sin(elapsed * 0.25) * 0.04;

    for (const wf of this.waterfalls) {
      if (wf.material.map) {
        wf.material.map.offset.y = (elapsed * 0.95 + wf.phase) % 1;
      }
      const pulse = 1 + Math.sin(elapsed * 4.2 + wf.phase) * 0.1;
      wf.foam.scale.setScalar(pulse);
      wf.mist.position.y = 0.85 + Math.sin(elapsed * 2.4 + wf.phase) * 0.18;
    }

    for (const fl of this.flames) {
      const flick =
        Math.sin(elapsed * 14.5 + fl.phase) * 0.12 +
        Math.cos(elapsed * 23.0 + fl.phase * 1.7) * 0.07;
      fl.mesh.scale.set(
        fl.baseScale * (1 - flick * 0.4),
        fl.baseScale * (1 + flick * 1.25),
        fl.baseScale * (1 - flick * 0.4),
      );
      fl.mesh.position.y = fl.baseY + flick * 0.1;
    }
    for (const flLight of this.fireLights) {
      flLight.light.intensity =
        flLight.baseIntensity *
        (0.9 +
          Math.sin(elapsed * 11.2 + flLight.phase) * 0.1 +
          Math.cos(elapsed * 19.3 + flLight.phase) * 0.06);
    }

    for (const b of this.banners) {
      b.mesh.rotation.z = Math.sin(elapsed * 1.9 + b.phase) * 0.045;
    }

    if (this.magicCircleOuter) {
      this.magicCircleOuter.rotation.z = elapsed * 0.18;
    }
    if (this.magicCircleInner) {
      this.magicCircleInner.rotation.z = -elapsed * 0.31;
      const pulse = 1 + Math.sin(elapsed * 2.4) * 0.025;
      this.magicCircleInner.scale.setScalar(pulse);
    }
    if (this.floorRuneRing) {
      (this.floorRuneRing.material as THREE.MeshBasicMaterial).opacity =
        0.18 + Math.sin(elapsed * 2.2) * 0.05;
    }

    if (this.dustPoints) {
      const attr = this.dustPoints.geometry.getAttribute(
        'position',
      ) as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        let y = attr.getY(i) + delta * (0.2 + (i % 5) * 0.04);
        if (y > 15.2) y = 0.6;
        attr.setY(i, y);
      }
      attr.needsUpdate = true;
    }
    if (this.emberPoints) {
      const attr = this.emberPoints.geometry.getAttribute(
        'position',
      ) as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        let y = attr.getY(i) + delta * (0.65 + (i % 4) * 0.18);
        if (y > 12.2) y = 1.0;
        attr.setY(i, y);
      }
      attr.needsUpdate = true;
    }
  }

  getGroundHeight(_x: number, z: number): number {
    if (z >= 17.2) return 0.08;
    if (z <= 3.8) return 0.35;
    const t = (17.2 - z) / (17.2 - 3.8);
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
      position.z >= 3.2 &&
      position.z <= 17.8 &&
      Math.abs(position.x) <= 4.35 - radius;

    const dxArena = position.x - this.arenaCenter.x;
    const dzArena = position.z - this.arenaCenter.z;
    const distArena = Math.hypot(dxArena, dzArena);
    const maxArenaR = this.arenaRadius - 0.55 - radius;
    const inArena = distArena <= maxArenaR;

    if (!inEntrance && !inCauseway && !inArena) {
      if (position.z > 17.6) {
        const dx = position.x - this.entranceCenter.x;
        const dz = position.z - this.entranceCenter.z;
        const d = Math.hypot(dx, dz) || 1;
        const maxR = this.entranceRadius - radius;
        position.x = this.entranceCenter.x + (dx / d) * maxR;
        position.z = this.entranceCenter.z + (dz / d) * maxR;
      } else if (position.z >= 3.6) {
        const maxX = Math.max(0.5, 4.35 - radius);
        position.x = THREE.MathUtils.clamp(position.x, -maxX, maxX);
      } else {
        const d = distArena || 1;
        position.x = this.arenaCenter.x + (dxArena / d) * maxArenaR;
        position.z = this.arenaCenter.z + (dzArena / d) * maxArenaR;
      }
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
    return new THREE.Vector3(0, 0.08, 21.5);
  }

  getBossSpawn(): THREE.Vector3 {
    return new THREE.Vector3(0, 0.35, -14.2);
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
    if (this.emberPoints) {
      this.emberPoints.visible = true;
    }
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.root);
    this.disposables.forEach((d) => d.dispose());
    this.disposables.length = 0;
    this.flames.length = 0;
    this.fireLights.length = 0;
    this.banners.length = 0;
    this.waterfalls.length = 0;
    this.waterMaterials.length = 0;
    this.colliders.length = 0;
    this.cameraOccluders.length = 0;
  }
}
