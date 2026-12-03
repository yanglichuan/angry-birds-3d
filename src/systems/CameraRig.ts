import * as THREE from 'three';

/**
 * Side-scrolling 2.5D/3D diorama camera rig with smooth aiming, flight follow,
 * overview framing, and horizontal pan clamping.
 */
export class CameraRig {
  private readonly currentPos = new THREE.Vector3(-1, 5.8, 25);
  private readonly currentLook = new THREE.Vector3(-1, 3.4, 0);
  private readonly targetPos = new THREE.Vector3(-1, 5.8, 25);
  private readonly targetLook = new THREE.Vector3(-1, 3.4, 0);
  private manualPanOffset = 0;
  private overviewMode = false;

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  setOverviewMode(enabled: boolean): void {
    this.overviewMode = enabled;
    if (enabled) this.manualPanOffset = 0;
  }

  isOverviewMode(): boolean {
    return this.overviewMode;
  }

  nudgePan(deltaX: number): void {
    this.overviewMode = false;
    this.manualPanOffset = THREE.MathUtils.clamp(this.manualPanOffset + deltaX, -5, 16);
  }

  resetPan(): void {
    this.manualPanOffset = 0;
  }

  frameAiming(aspect: number): void {
    const isNarrow = aspect < 1.05;
    if (this.overviewMode) {
      const zDist = isNarrow ? 39 : 29.5;
      this.targetPos.set(1.8, 6.6, zDist);
      this.targetLook.set(1.8, 3.0, 0);
      return;
    }
    const baseZ = isNarrow ? 30 : 23.5;
    const baseX = (isNarrow ? -3.4 : -0.4) + this.manualPanOffset;
    this.targetPos.set(baseX, 5.6, baseZ);
    this.targetLook.set(baseX + 1.2, 3.1, 0);
  }

  frameFlight(birdPos: THREE.Vector3, aspect: number): void {
    const isNarrow = aspect < 1.05;
    const followX = THREE.MathUtils.clamp(birdPos.x + 2.8, -6, 13.5);
    const followY = THREE.MathUtils.clamp(birdPos.y * 0.35 + 4.4, 4.8, 10.5);
    const zDist = (isNarrow ? 28 : 22) + Math.max(0, birdPos.y - 5) * 0.7;
    this.targetPos.set(followX, followY, zDist);
    this.targetLook.set(followX + 1.0, Math.max(2.6, birdPos.y * 0.45), 0);
  }

  frameFortress(aspect: number): void {
    const isNarrow = aspect < 1.05;
    this.targetPos.set(10.5, 5.8, isNarrow ? 28 : 21.5);
    this.targetLook.set(10.8, 3.2, 0);
  }

  snapToTarget(): void {
    this.currentPos.copy(this.targetPos);
    this.currentLook.copy(this.targetLook);
    this.applyToCamera();
  }

  update(realDelta: number): void {
    const alpha = 1 - Math.exp(-realDelta * 5.2);
    this.currentPos.lerp(this.targetPos, alpha);
    this.currentLook.lerp(this.targetLook, alpha);
    this.applyToCamera();
  }

  private applyToCamera(): void {
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }
}
