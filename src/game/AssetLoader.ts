import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';

export interface LoadedModelAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  mixer: THREE.AnimationMixer | null;
}

export interface ProceduralTextureSet {
  rockAlbedo: THREE.CanvasTexture;
  rockBump: THREE.CanvasTexture;
  pathAlbedo: THREE.CanvasTexture;
  pathBump: THREE.CanvasTexture;
  waterfallMap: THREE.CanvasTexture;
  waterBump: THREE.CanvasTexture;
  particleGlow: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
}

/**
 * Reusable AssetLoader supporting GLTF/GLB external models and animations
 * alongside zero-404 procedural PBR CanvasTextures for desktop Three.js rendering.
 */
export class AssetLoader {
  private readonly gltfLoader: GLTFLoader;
  private readonly modelCache = new Map<string, GLTF>();
  private readonly createdTextures: THREE.Texture[] = [];

  constructor() {
    this.gltfLoader = new GLTFLoader();
  }

  /**
   * Loads an optional external GLB/GLTF 3D model and prepares an AnimationMixer
   * if embedded clips are present. Callers can fall back to procedural geometry
   * when no external model URL is supplied.
   */
  async loadGLTFModel(url: string): Promise<LoadedModelAsset> {
    let gltf = this.modelCache.get(url);
    if (!gltf) {
      gltf = await new Promise<GLTF>((resolve, reject) => {
        this.gltfLoader.load(url, resolve, undefined, reject);
      });
      this.modelCache.set(url, gltf);
    }

    const cloned = gltf.scene.clone(true);
    cloned.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });

    const mixer =
      gltf.animations.length > 0 ? new THREE.AnimationMixer(cloned) : null;

    return {
      scene: cloned,
      animations: gltf.animations,
      mixer,
    };
  }

  createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
    const aniso = Math.max(1, Math.min(maxAnisotropy, 16));

    const rockAlbedo = this.makeRockAlbedo(aniso);
    const rockBump = this.makeNoiseBump(256, 256, 12, aniso, 6, 6);
    const pathAlbedo = this.makeStonePathAlbedo(aniso);
    const pathBump = this.makeStonePathBump(aniso);
    const waterfallMap = this.makeWaterfallTexture(aniso);
    const waterBump = this.makeWaterRippleBump(aniso);
    const particleGlow = this.makeSoftRadialTexture(
      128,
      'rgba(255,255,255,1)',
      'rgba(255,255,255,0.45)',
      'rgba(255,255,255,0)',
    );
    const contactShadow = this.makeSoftRadialTexture(
      128,
      'rgba(3,7,18,0.72)',
      'rgba(3,7,18,0.28)',
      'rgba(3,7,18,0)',
    );

    const set: ProceduralTextureSet = {
      rockAlbedo,
      rockBump,
      pathAlbedo,
      pathBump,
      waterfallMap,
      waterBump,
      particleGlow,
      contactShadow,
    };

    Object.values(set).forEach((tex) => this.createdTextures.push(tex));
    return set;
  }

  private makeRockAlbedo(anisotropy: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d')!;

    // Deep blue-slate cave stone base matching reference atmosphere
    ctx.fillStyle = '#1b263b';
    ctx.fillRect(0, 0, 1024, 1024);

    // Layered mineral strata & jagged rock facets
    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 1800; i++) {
      const x = rand() * 1024;
      const y = rand() * 1024;
      const w = 8 + rand() * 110;
      const h = 5 + rand() * 68;
      const shade = Math.floor(24 + rand() * 54);
      const blueBoost = Math.floor(14 + rand() * 24);
      ctx.fillStyle = `rgba(${shade}, ${shade + 7}, ${shade + blueBoost}, ${0.22 + rand() * 0.4})`;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w * 0.7, y - h * 0.3);
      ctx.lineTo(x + w, y + h * 0.4);
      ctx.lineTo(x + w * 0.25, y + h);
      ctx.closePath();
      ctx.fill();
    }

    // Subtle cracks and damp mineral seams
    ctx.strokeStyle = 'rgba(5, 9, 19, 0.72)';
    for (let i = 0; i < 180; i++) {
      ctx.lineWidth = 0.7 + rand() * 2.2;
      ctx.beginPath();
      let px = rand() * 1024;
      let py = rand() * 1024;
      ctx.moveTo(px, py);
      for (let s = 0; s < 6; s++) {
        px += (rand() - 0.5) * 64;
        py += (rand() - 0.3) * 48;
        ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(100, 120, 148, 0.16)';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(px - 24, py - 18);
      ctx.lineTo(px - 8, py - 6);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(5, 9, 19, 0.72)';
    }

    // Cool mineral highlights catching crystal light
    for (let i = 0; i < 120; i++) {
      const x = rand() * 1024;
      const y = rand() * 1024;
      const r = 3 + rand() * 18;
      ctx.fillStyle = `rgba(116, 139, 166, ${0.025 + rand() * 0.045})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(8, 8);
    tex.anisotropy = anisotropy;
    return tex;
  }

  private makeStonePathAlbedo(anisotropy: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#253147';
    ctx.fillRect(0, 0, 512, 512);

    let seed = 8831;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Uneven natural stone slabs
    for (let i = 0; i < 160; i++) {
      const cx = rand() * 512;
      const cy = rand() * 512;
      const rx = 20 + rand() * 44;
      const ry = 14 + rand() * 34;
      const v = Math.floor(38 + rand() * 34);
      ctx.fillStyle = `rgb(${v}, ${v + 8}, ${v + 20})`;
      ctx.strokeStyle = 'rgba(10, 16, 28, 0.72)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      const sides = 5 + Math.floor(rand() * 3);
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2 + rand() * 0.25;
        const px = cx + Math.cos(a) * rx * (0.8 + rand() * 0.3);
        const py = cy + Math.sin(a) * ry * (0.8 + rand() * 0.3);
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Subtle earthy dirt & damp moss crevices
    for (let i = 0; i < 140; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const r = 6 + rand() * 18;
      const isMoss = rand() > 0.62;
      ctx.fillStyle = isMoss
        ? `rgba(34, 120, 82, ${0.14 + rand() * 0.16})`
        : `rgba(18, 25, 42, ${0.18 + rand() * 0.2})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(9, 14);
    tex.anisotropy = anisotropy;
    return tex;
  }

  private makeStonePathBump(anisotropy: number): THREE.CanvasTexture {
    const tex = this.makeNoiseBump(256, 256, 20, anisotropy, 9, 14);
    return tex;
  }

  private makeNoiseBump(
    w: number,
    h: number,
    featureSize: number,
    anisotropy: number,
    repeatX: number,
    repeatY: number,
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(w, 512);
    canvas.height = Math.max(h, 512);
    const ctx = canvas.getContext('2d')!;
    const width = canvas.width;
    const height = canvas.height;
    const pixels = ctx.createImageData(width, height);

    let seed = 1973;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const broad = Math.sin(x * 0.036) * Math.cos(y * 0.027);
        const medium = Math.sin(x * 0.13 + Math.cos(y * 0.09) * 2.1);
        const fine = (rand() - 0.5) * 0.42;
        const value = Math.max(0, Math.min(255, 128 + broad * 18 + medium * 12 + fine * 70));
        const idx = (y * width + x) * 4;
        pixels.data[idx] = value;
        pixels.data[idx + 1] = value;
        pixels.data[idx + 2] = value;
        pixels.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(pixels, 0, 0);
    // Fine fissures and fractured mineral edges also perturb the surface normals.
    ctx.strokeStyle = 'rgba(35,35,35,0.78)';
    let crackSeed = 9127;
    const crackRand = () => {
      crackSeed = (crackSeed * 16807) % 2147483647;
      return (crackSeed - 1) / 2147483646;
    };
    for (let i = 0; i < 120; i++) {
      let px = crackRand() * width;
      let py = crackRand() * height;
      ctx.lineWidth = 0.6 + crackRand() * 1.5;
      ctx.beginPath();
      ctx.moveTo(px, py);
      for (let s = 0; s < 5; s++) {
        px += (crackRand() - 0.5) * featureSize * 2.4;
        py += (crackRand() - 0.5) * featureSize * 2.4;
        ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = anisotropy;
    return tex;
  }

  private makeWaterfallTexture(anisotropy: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createLinearGradient(0, 0, 256, 0);
    grad.addColorStop(0, 'rgba(56, 189, 248, 0.25)');
    grad.addColorStop(0.25, 'rgba(125, 211, 252, 0.72)');
    grad.addColorStop(0.5, 'rgba(224, 242, 254, 0.92)');
    grad.addColorStop(0.75, 'rgba(125, 211, 252, 0.72)');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0.25)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 512);

    let seed = 5113;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Vertical cascading water streaks
    for (let i = 0; i < 140; i++) {
      const x = 16 + rand() * 224;
      const y = rand() * 512;
      const streakW = 2 + rand() * 7;
      const streakH = 38 + rand() * 140;
      const alpha = 0.22 + rand() * 0.55;
      ctx.fillStyle = `rgba(240, 249, 255, ${alpha})`;
      ctx.fillRect(x, y, streakW, streakH);
      if (y + streakH > 512) {
        ctx.fillRect(x, y - 512, streakW, streakH);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = anisotropy;
    return tex;
  }

  private makeWaterRippleBump(anisotropy: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);

    for (let y = 0; y < 256; y += 2) {
      for (let x = 0; x < 256; x += 2) {
        const v =
          Math.sin((x / 256) * Math.PI * 8) * 0.5 +
          Math.cos((y / 256) * Math.PI * 6) * 0.5 +
          Math.sin(((x + y) / 256) * Math.PI * 10) * 0.35;
        const c = Math.floor(128 + v * 65);
        ctx.fillStyle = `rgb(${c},${c},${c})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 4);
    tex.anisotropy = anisotropy;
    return tex;
  }

  private makeSoftRadialTexture(
    size: number,
    innerColor: string,
    midColor: string,
    outerColor: string,
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, innerColor);
    grad.addColorStop(0.45, midColor);
    grad.addColorStop(1, outerColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  dispose(): void {
    this.createdTextures.forEach((tex) => tex.dispose());
    this.createdTextures.length = 0;
    this.modelCache.clear();
  }
}
