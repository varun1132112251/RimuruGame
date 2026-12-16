import * as THREE from 'three';
import type { GraphicsQuality, LevelDescriptor } from '../types';

export interface CircleCollider {
  x: number;
  z: number;
  radius: number;
}

/**
 * Abstract base interface for all five adventure levels.
 * Level 1 implements Cave Awakening; Levels 2–5 can extend this cleanly.
 */
export abstract class LevelBase {
  public abstract readonly descriptor: LevelDescriptor;
  public readonly root = new THREE.Group();
  protected readonly colliders: CircleCollider[] = [];
  protected readonly cameraOccluders: THREE.Object3D[] = [];

  abstract build(scene: THREE.Scene, isSoftwareGl: boolean): void;
  abstract update(delta: number, elapsed: number): void;
  abstract getGroundHeight(x: number, z: number): number;
  abstract resolveActorCollision(position: THREE.Vector3, radius: number): void;
  abstract getPlayerSpawn(): THREE.Vector3;
  abstract getBossSpawn(): THREE.Vector3;
  abstract getWaterfallPosition(): THREE.Vector3;
  abstract setGraphicsQuality(quality: GraphicsQuality, isSoftwareGl: boolean): void;

  getCameraOccluders(): THREE.Object3D[] {
    return this.cameraOccluders;
  }

  getCircleColliders(): CircleCollider[] {
    return this.colliders;
  }

  abstract dispose(scene: THREE.Scene): void;
}
