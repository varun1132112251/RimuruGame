import * as THREE from 'three';
import type { LevelBase } from './levels/LevelBase';

const _desiredPos = new THREE.Vector3();
const _focusTarget = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _lookDir = new THREE.Vector3();

/**
 * Reusable third-person adventure CameraController.
 * Features smooth exponential following, mouse yaw/pitch rotation,
 * cave wall collision raycasting, subtle combat shake, and menu preview orbit.
 */
export class CameraController {
  public readonly camera: THREE.PerspectiveCamera;
  public yaw = 0; // 0 looks straight along -Z (into the crystal cavern)
  public pitch = 0.22; // Slightly elevated behind Rimuru

  private readonly minPitch = -0.18;
  private readonly maxPitch = 0.88;
  private readonly baseDistance = 7.4;
  private readonly focusHeight = 1.15;

  private readonly currentPos = new THREE.Vector3(0, 3.5, 27);
  private readonly currentLookAt = new THREE.Vector3(0, 1.0, 18);
  private readonly raycaster = new THREE.Raycaster();
  private shakeIntensity = 0;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(56, aspect, 0.15, 160);
    this.camera.position.copy(this.currentPos);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = Math.max(0.1, width / Math.max(1, height));
    this.camera.updateProjectionMatrix();
  }

  resetBehindPlayer(playerPos: THREE.Vector3): void {
    this.yaw = 0;
    this.pitch = 0.22;
    this.shakeIntensity = 0;
    this.computeDesiredPosition(playerPos, _desiredPos);
    this.currentPos.copy(_desiredPos);
    this.currentLookAt.set(playerPos.x, playerPos.y + this.focusHeight, playerPos.z - 2.2);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLookAt);
  }

  rotateByMouse(dx: number, dy: number): void {
    const sensitivity = 0.0028;
    this.yaw -= dx * sensitivity;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch + dy * sensitivity,
      this.minPitch,
      this.maxPitch,
    );
  }

  addShake(amount: number): void {
    this.shakeIntensity = Math.min(0.45, this.shakeIntensity + amount);
  }

  /**
   * Returns normalized 3D world direction the camera is facing (for Fireball aiming).
   */
  getAimDirection(target: THREE.Vector3): THREE.Vector3 {
    this.camera.getWorldDirection(target);
    return target.normalize();
  }

  private computeDesiredPosition(
    playerPos: THREE.Vector3,
    out: THREE.Vector3,
  ): void {
    const horizDist = Math.cos(this.pitch) * this.baseDistance;
    const vertOffset = Math.sin(this.pitch) * this.baseDistance + 1.55;
    out.set(
      playerPos.x + Math.sin(this.yaw) * horizDist,
      playerPos.y + vertOffset,
      playerPos.z + Math.cos(this.yaw) * horizDist,
    );
  }

  update(
    delta: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    level: LevelBase,
    isMenuMode: boolean,
  ): void {
    if (isMenuMode) {
      // Atmospheric gentle cinematic framing showing Rimuru, blue crystals, waterfall & wolf ahead
      const swayX = Math.sin(elapsed * 0.28) * 1.65;
      const swayY = Math.sin(elapsed * 0.42) * 0.22;
      _desiredPos.set(playerPos.x + swayX, playerPos.y + 2.55 + swayY, playerPos.z + 6.4);
      _focusTarget.set(playerPos.x - 0.6, playerPos.y + 1.1, playerPos.z - 7.5);

      const damp = 1 - Math.exp(-3.5 * delta);
      this.currentPos.lerp(_desiredPos, damp);
      this.currentLookAt.lerp(_focusTarget, damp);
      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentLookAt);
      return;
    }

    _focusTarget.set(playerPos.x, playerPos.y + this.focusHeight, playerPos.z);
    this.computeDesiredPosition(playerPos, _desiredPos);

    // Cave wall & ceiling collision check via raycast from player focus to camera
    _rayDir.subVectors(_desiredPos, _focusTarget);
    const fullDist = _rayDir.length();
    if (fullDist > 0.01) {
      _rayDir.divideScalar(fullDist);
      this.raycaster.set(_focusTarget, _rayDir);
      this.raycaster.far = fullDist;

      const hits = this.raycaster.intersectObjects(level.getCameraOccluders(), false);
      if (hits.length > 0) {
        const clampedDist = Math.max(2.1, hits[0].distance - 0.55);
        _desiredPos.copy(_focusTarget).addScaledVector(_rayDir, clampedDist);
      }
    }

    // Never let camera sink below cave floor
    const floorAtCam = level.getGroundHeight(_desiredPos.x, _desiredPos.z);
    if (_desiredPos.y < floorAtCam + 0.65) {
      _desiredPos.y = floorAtCam + 0.65;
    }

    // Smooth exponential camera follow without abrupt snapping
    const posLambda = 11.5;
    this.currentPos.x = THREE.MathUtils.damp(this.currentPos.x, _desiredPos.x, posLambda, delta);
    this.currentPos.y = THREE.MathUtils.damp(this.currentPos.y, _desiredPos.y, posLambda, delta);
    this.currentPos.z = THREE.MathUtils.damp(this.currentPos.z, _desiredPos.z, posLambda, delta);

    // Look slightly ahead of Rimuru along camera yaw so enemies ahead remain framed in combat
    _lookDir.set(-Math.sin(this.yaw), -Math.sin(this.pitch) * 0.35, -Math.cos(this.yaw));
    const lookTargetX = _focusTarget.x + _lookDir.x * 1.4;
    const lookTargetY = _focusTarget.y + 0.25 + _lookDir.y * 1.2;
    const lookTargetZ = _focusTarget.z + _lookDir.z * 1.4;

    const lookLambda = 15.0;
    this.currentLookAt.x = THREE.MathUtils.damp(this.currentLookAt.x, lookTargetX, lookLambda, delta);
    this.currentLookAt.y = THREE.MathUtils.damp(this.currentLookAt.y, lookTargetY, lookLambda, delta);
    this.currentLookAt.z = THREE.MathUtils.damp(this.currentLookAt.z, lookTargetZ, lookLambda, delta);

    this.camera.position.copy(this.currentPos);

    // Apply subtle impact camera micro-shake
    if (this.shakeIntensity > 0.002) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 12, delta);
    }

    this.camera.lookAt(this.currentLookAt);
  }

  /**
   * Smoothly glides the camera to frame cinematic story moments (e.g., Level 5 Ancient Door opening).
   */
  updateCinematicLookAt(
    delta: number,
    desiredPos: THREE.Vector3,
    focusTarget: THREE.Vector3,
  ): void {
    const damp = 1 - Math.exp(-2.8 * delta);
    this.currentPos.lerp(desiredPos, damp);
    this.currentLookAt.lerp(focusTarget, damp);
    this.camera.position.copy(this.currentPos);

    if (this.shakeIntensity > 0.002) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 10, delta);
    }

    this.camera.lookAt(this.currentLookAt);
  }
}
