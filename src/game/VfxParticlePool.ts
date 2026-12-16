import * as THREE from 'three';

export interface PooledParticle {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  age: number;
  maxAge: number;
}

/** Small per-effect-system pool for short-lived combat particles. */
export class VfxParticlePool {
  private readonly free: PooledParticle[] = [];

  constructor(
    private readonly geometry: THREE.BufferGeometry,
    private readonly blending: THREE.Blending = THREE.AdditiveBlending,
  ) {}

  acquire(
    parent: THREE.Object3D,
    color: number,
    position: THREE.Vector3,
    velocity: THREE.Vector3,
    scale: number,
    opacity: number,
    maxAge: number,
  ): PooledParticle {
    const particle = this.free.pop() ?? {
      mesh: new THREE.Mesh(
        this.geometry,
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity,
          blending: this.blending,
          depthWrite: false,
        }),
      ),
      velocity: new THREE.Vector3(),
      age: 0,
      maxAge,
    };
    particle.mesh.visible = true;
    particle.mesh.position.copy(position);
    particle.mesh.scale.setScalar(scale);
    const material = particle.mesh.material as THREE.MeshBasicMaterial;
    material.color.setHex(color);
    material.opacity = opacity;
    particle.velocity.copy(velocity);
    particle.age = 0;
    particle.maxAge = maxAge;
    parent.add(particle.mesh);
    return particle;
  }

  release(particle: PooledParticle): void {
    particle.mesh.removeFromParent();
    particle.mesh.visible = false;
    particle.velocity.set(0, 0, 0);
    particle.age = 0;
    this.free.push(particle);
  }

  dispose(): void {
    for (const particle of this.free) {
      (particle.mesh.material as THREE.Material).dispose();
    }
    this.free.length = 0;
  }
}

/** Reuses short-lived point lights without changing their per-effect settings. */
export class VfxPointLightPool {
  private readonly free: THREE.PointLight[] = [];

  acquire(
    parent: THREE.Object3D,
    color: THREE.ColorRepresentation,
    intensity: number,
    distance: number,
    decay: number,
  ): THREE.PointLight {
    const light = this.free.pop() ?? new THREE.PointLight();
    light.color.set(color);
    light.intensity = intensity;
    light.distance = distance;
    light.decay = decay;
    light.position.set(0, 0, 0);
    light.visible = true;
    parent.add(light);
    return light;
  }

  release(light: THREE.PointLight): void {
    light.removeFromParent();
    light.intensity = 0;
    light.visible = false;
    this.free.push(light);
  }
}
