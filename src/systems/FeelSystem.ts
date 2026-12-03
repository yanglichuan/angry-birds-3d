import * as THREE from 'three';

export type Easing = (t: number) => number;

export const easeInQuad: Easing = (t) => t * t;
export const easeOutCubic: Easing = (t) => 1 - Math.pow(1 - t, 3);
export const easeOutBack: Easing = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

interface ActiveTween {
  elapsed: number;
  duration: number;
  easing: Easing;
  onUpdate: (value: number) => void;
  onComplete?: () => void;
}

const TRAUMA_MAX = 1;
const TRAUMA_DECAY = 1.65;
const MAX_SHAKE_OFFSET = 0.62;
const MAX_SHAKE_ROLL = 0.055;

function deterministicNoise(t: number, seed: number): number {
  const value = Math.sin(t * 12.9898 + seed * 78.233) * 43758.5453;
  return (value - Math.floor(value)) * 2 - 1;
}

export class FeelSystem {
  private readonly tweens: ActiveTween[] = [];
  private trauma = 0;
  private noiseTime = 0;
  private hitstopRemaining = 0;
  private timeScale = 1;
  private baseFov = 42;
  private fovPunch = 0;
  private reducedMotion = false;
  private flashOverlay: HTMLDivElement | null = null;

  setReducedMotion(enabled: boolean): void {
    this.reducedMotion = enabled;
    if (enabled) {
      this.trauma = 0;
      this.fovPunch = 0;
      this.hitstopRemaining = 0;
      this.timeScale = 1;
    }
  }

  setBaseFov(fov: number): void {
    this.baseFov = fov;
  }

  isHitstopActive(): boolean {
    return this.hitstopRemaining > 0;
  }

  triggerHitstop(durationMs: number, scale = 0.05): void {
    if (this.reducedMotion) return;
    this.hitstopRemaining = Math.max(this.hitstopRemaining, durationMs / 1000);
    this.timeScale = scale;
  }

  addTrauma(amount: number): void {
    if (this.reducedMotion) return;
    this.trauma = Math.min(TRAUMA_MAX, this.trauma + amount);
  }

  punchFov(degrees: number): void {
    if (this.reducedMotion) return;
    this.fovPunch = Math.min(10, this.fovPunch + degrees);
  }

  squash(target: THREE.Object3D, squashY = 0.82, durationSec = 0.2): void {
    if (this.reducedMotion) return;
    const startXZ = 1 / Math.sqrt(squashY);
    this.tween(
      durationSec,
      (k) => {
        const y = squashY + (1 - squashY) * k;
        const xz = startXZ + (1 - startXZ) * k;
        target.scale.set(xz, y, xz);
      },
      easeOutBack,
    );
  }

  flashMaterial(material: THREE.MeshStandardMaterial, peak = 2.2, durationSec = 0.2): void {
    if (this.reducedMotion) return;
    const base = (material.userData.baseEmissive ??= material.emissiveIntensity);
    this.tween(
      durationSec,
      (k) => {
        material.emissiveIntensity = base + (peak - base) * (1 - k);
      },
      easeOutCubic,
    );
  }

  triggerScreenFlash(color = '#fff8dc', peakOpacity = 0.55, durationMs = 110): void {
    if (this.reducedMotion) return;
    if (!this.flashOverlay) {
      const el = document.createElement('div');
      el.style.position = 'fixed';
      el.style.inset = '0';
      el.style.pointerEvents = 'none';
      el.style.zIndex = '40';
      el.style.opacity = '0';
      document.body.appendChild(el);
      this.flashOverlay = el;
    }
    this.flashOverlay.style.background = color;
    this.flashOverlay.animate(
      [{ opacity: peakOpacity }, { opacity: 0 }],
      { duration: durationMs, easing: 'ease-out' },
    );
  }

  tween(
    durationSec: number,
    onUpdate: (value: number) => void,
    easing: Easing = easeOutCubic,
    onComplete?: () => void,
  ): void {
    this.tweens.push({ elapsed: 0, duration: durationSec, easing, onUpdate, onComplete });
  }

  computeGameplayDelta(realDelta: number): number {
    if (this.hitstopRemaining > 0) {
      this.hitstopRemaining -= realDelta;
      if (this.hitstopRemaining <= 0) {
        this.hitstopRemaining = 0;
        this.timeScale = 1;
      }
    }
    return realDelta * this.timeScale;
  }

  updateCameraAndTweens(realDelta: number, camera: THREE.PerspectiveCamera): void {
    for (let i = this.tweens.length - 1; i >= 0; i -= 1) {
      const active = this.tweens[i];
      active.elapsed += realDelta;
      const ratio = Math.min(active.elapsed / active.duration, 1);
      active.onUpdate(active.easing(ratio));
      if (active.elapsed >= active.duration) {
        active.onComplete?.();
        this.tweens.splice(i, 1);
      }
    }

    if (this.fovPunch > 0.001) {
      this.fovPunch *= Math.exp(-realDelta / 0.22);
      if (this.fovPunch < 0.001) this.fovPunch = 0;
      camera.fov = this.baseFov + this.fovPunch;
      camera.updateProjectionMatrix();
    }

    this.noiseTime += realDelta;
    this.trauma = Math.max(0, this.trauma - TRAUMA_DECAY * realDelta);
    if (this.trauma > 0.001) {
      const shake = this.trauma * this.trauma;
      const freq = this.noiseTime * 34;
      camera.position.x += MAX_SHAKE_OFFSET * shake * deterministicNoise(freq, 1);
      camera.position.y += MAX_SHAKE_OFFSET * shake * deterministicNoise(freq, 2);
      camera.rotation.z += MAX_SHAKE_ROLL * shake * deterministicNoise(freq, 3);
    }
  }

  dispose(): void {
    this.tweens.length = 0;
    if (this.flashOverlay) {
      this.flashOverlay.remove();
      this.flashOverlay = null;
    }
  }
}
