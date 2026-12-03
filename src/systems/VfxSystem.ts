import * as THREE from 'three';
import type { BlockMaterial } from '../game/types';

interface Particle {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshStandardMaterial;
  readonly velocity: THREE.Vector3;
  readonly rotSpeed: THREE.Vector3;
  age: number;
  maxAge: number;
  gravity: number;
  startScale: number;
  endScale: number;
  active: boolean;
}

interface PendingExplosion {
  readonly origin: THREE.Vector3;
  readonly radius: number;
  readonly telegraphMesh: THREE.Mesh;
  readonly coreMesh: THREE.Mesh;
  elapsed: number;
  readonly anticipationDuration: number;
  detonated: boolean;
  readonly onDetonate: () => void;
}

interface ExpandingWave {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
}

interface ScorchDecal {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
}

interface FloatingScore {
  readonly element: HTMLDivElement;
  readonly worldPos: THREE.Vector3;
  age: number;
  maxAge: number;
}

/**
 * 5-Beat Signature VFX System (threejs-aaa-vfx-builder):
 * - Anticipation -> Telegraph -> Hold/Climax -> Sustain -> Cooling Aftermath
 * - Anti-circle topology diversity (faceted shards, directional wave blades, chevron cones, billows)
 * - Deterministic trajectories driven by seeded RNG and real delta (stays live during hitstop)
 */
export class VfxSystem {
  readonly group = new THREE.Group();
  private readonly particles: Particle[] = [];
  private readonly pendingExplosions: PendingExplosion[] = [];
  private readonly waves: ExpandingWave[] = [];
  private readonly scorches: ScorchDecal[] = [];
  private readonly floatingScores: FloatingScore[] = [];
  private readonly flashLight: THREE.PointLight;
  private flashLightDecay = 0;

  // Shared geometries (allocated once)
  private readonly boxGeo = new THREE.BoxGeometry(0.28, 0.14, 0.14);
  private readonly shardGeo = new THREE.OctahedronGeometry(0.18, 0);
  private readonly puffGeo = new THREE.DodecahedronGeometry(0.36, 1);
  private readonly telegraphGeo = new THREE.RingGeometry(0.88, 1.0, 28);
  private readonly waveArcGeo = new THREE.RingGeometry(0.55, 0.95, 18, 1, -Math.PI * 0.45, Math.PI * 0.9);
  private readonly starCoreGeo = new THREE.IcosahedronGeometry(0.7, 0);
  private readonly scorchGeo = new THREE.CircleGeometry(1.8, 18);
  private readonly featherGeo = new THREE.BoxGeometry(0.26, 0.08, 0.04);

  // Scratch vectors (zero alloc in update)
  private readonly projVec = new THREE.Vector3();
  private readonly popupRoot: HTMLDivElement;
  private reducedMotion = false;

  constructor(private readonly rng: () => number) {
    this.flashLight = new THREE.PointLight('#ffaa44', 0, 18, 1.8);
    this.flashLight.position.set(0, 4, 2);
    this.group.add(this.flashLight);

    this.popupRoot = document.createElement('div');
    this.popupRoot.className = 'score-popup-layer';
    document.body.appendChild(this.popupRoot);
  }

  setReducedMotion(enabled: boolean): void {
    this.reducedMotion = enabled;
  }

  /**
   * 5-Beat Signature Explosion:
   * Beat 1-2: 170ms anticipation swell + ground/plane telegraph radius ring + inward suction sparks
   * Beat 3: Climax callback (hitstop + radial physics + flash light + faceted star core + shock arc)
   * Beat 4: Sustained fiery billow + dark smoke contrast + debris
   * Beat 5: Cooling smoke wisps + floating embers + fading ground scorch
   */
  triggerFiveBeatExplosion(
    origin: THREE.Vector3,
    radius: number,
    onClimaxDetonate: () => void,
  ): void {
    const anticipationSec = this.reducedMotion ? 0.02 : 0.17;
    const telegraphMat = new THREE.MeshBasicMaterial({
      color: '#ff5126',
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const telegraphMesh = new THREE.Mesh(this.telegraphGeo, telegraphMat);
    telegraphMesh.position.set(origin.x, origin.y, 0.45);
    telegraphMesh.scale.setScalar(0.35);
    this.group.add(telegraphMesh);

    const coreMat = new THREE.MeshBasicMaterial({
      color: '#fff2b0',
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const coreMesh = new THREE.Mesh(this.starCoreGeo, coreMat);
    coreMesh.position.copy(origin);
    coreMesh.scale.setScalar(0.45);
    this.group.add(coreMesh);

    // Beat 1 inward suction sparks
    for (let i = 0; i < 10; i += 1) {
      const angle = (i / 10) * Math.PI * 2 + this.rng() * 0.4;
      const dist = 1.6 + this.rng() * 1.1;
      const spawn = new THREE.Vector3(
        origin.x + Math.cos(angle) * dist,
        origin.y + Math.sin(angle) * dist,
        (this.rng() - 0.5) * 0.8,
      );
      const inwardVel = new THREE.Vector3(-Math.cos(angle) * 9.5, -Math.sin(angle) * 9.5, 0);
      this.spawnParticle({
        geo: this.shardGeo,
        color: '#ffd65c',
        emissive: '#ff6a00',
        emissiveIntensity: 2.0,
        origin: spawn,
        velocity: inwardVel,
        maxAge: anticipationSec,
        gravity: 0,
        startScale: 0.75,
        endScale: 0.15,
      });
    }

    this.pendingExplosions.push({
      origin: origin.clone(),
      radius,
      telegraphMesh,
      coreMesh,
      elapsed: 0,
      anticipationDuration: anticipationSec,
      detonated: false,
      onDetonate: onClimaxDetonate,
    });
  }

  private fireExplosionClimax(origin: THREE.Vector3, radius: number): void {
    // Pooled point light burst
    this.flashLight.position.set(origin.x, origin.y + 0.6, 2.2);
    this.flashLight.intensity = 28;
    this.flashLightDecay = 0.28;

    // Anti-circle shockwave directional arcs (upper & lower faceted blast arcs)
    for (let i = 0; i < 2; i += 1) {
      const waveMat = new THREE.MeshBasicMaterial({
        color: i === 0 ? '#fff4c2' : '#ff7b29',
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const waveMesh = new THREE.Mesh(this.waveArcGeo, waveMat);
      waveMesh.position.set(origin.x, origin.y, 0.5 + i * 0.08);
      waveMesh.rotation.z = i * Math.PI + 0.45;
      this.group.add(waveMesh);
      this.waves.push({
        mesh: waveMesh,
        material: waveMat,
        age: 0,
        maxAge: 0.34 + i * 0.08,
        startScale: 0.5,
        endScale: radius * 1.15,
      });
    }

    // Beat 4: Fiery core billows + dark charcoal smoke contrast
    const count = this.reducedMotion ? 8 : 20;
    for (let i = 0; i < count; i += 1) {
      const angle = this.rng() * Math.PI * 2;
      const speed = 2.6 + this.rng() * 7.8;
      const isHot = i < count * 0.45;
      this.spawnParticle({
        geo: this.puffGeo,
        color: isHot ? '#ff7d24' : '#3a3533',
        emissive: isHot ? '#ff4400' : '#181412',
        emissiveIntensity: isHot ? 1.8 : 0.1,
        origin: new THREE.Vector3(
          origin.x + (this.rng() - 0.5) * 0.8,
          origin.y + (this.rng() - 0.5) * 0.8,
          (this.rng() - 0.5) * 0.9,
        ),
        velocity: new THREE.Vector3(
          Math.cos(angle) * speed,
          Math.sin(angle) * speed + 2.5,
          (this.rng() - 0.5) * 3.5,
        ),
        maxAge: isHot ? 0.48 + this.rng() * 0.25 : 0.95 + this.rng() * 0.55,
        gravity: isHot ? -3 : 1.8, // smoke rises in Beat 5 aftermath
        startScale: isHot ? 1.35 : 0.9,
        endScale: isHot ? 0.2 : 2.1,
      });
    }

    // Beat 5: Cooling embers + ground scorch decal
    for (let i = 0; i < 12; i += 1) {
      const angle = this.rng() * Math.PI * 2;
      const speed = 5 + this.rng() * 10;
      this.spawnParticle({
        geo: this.shardGeo,
        color: '#ffd24d',
        emissive: '#ff6e14',
        emissiveIntensity: 2.4,
        origin: origin.clone(),
        velocity: new THREE.Vector3(
          Math.cos(angle) * speed,
          Math.abs(Math.sin(angle)) * speed + 3,
          (this.rng() - 0.5) * 4,
        ),
        maxAge: 0.7 + this.rng() * 0.5,
        gravity: -16,
        startScale: 0.65,
        endScale: 0.08,
      });
    }

    const scorchMat = new THREE.MeshBasicMaterial({
      color: '#1b1614',
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    const scorch = new THREE.Mesh(this.scorchGeo, scorchMat);
    scorch.rotation.x = -Math.PI * 0.5;
    scorch.position.set(origin.x, 0.11, 0);
    scorch.scale.setScalar(Math.min(1.5, radius * 0.28));
    this.group.add(scorch);
    this.scorches.push({ mesh: scorch, material: scorchMat, age: 0, maxAge: 5.5 });
  }

  spawnBlockShatter(origin: THREE.Vector3, material: BlockMaterial): void {
    const colorMap: Record<BlockMaterial, string> = {
      wood: '#cc8c42',
      glass: '#9ce7ff',
      stone: '#88929b',
      tnt: '#d43c2c',
    };
    const geo = material === 'wood' ? this.boxGeo : this.shardGeo;
    const count = this.reducedMotion ? 4 : 10;
    for (let i = 0; i < count; i += 1) {
      const angle = this.rng() * Math.PI * 2;
      const speed = 2.4 + this.rng() * 6.5;
      this.spawnParticle({
        geo,
        color: colorMap[material],
        emissive: material === 'glass' ? '#62d9ff' : '#000000',
        emissiveIntensity: material === 'glass' ? 0.5 : 0,
        origin: new THREE.Vector3(
          origin.x + (this.rng() - 0.5) * 0.5,
          origin.y + (this.rng() - 0.5) * 0.5,
          (this.rng() - 0.5) * 0.4,
        ),
        velocity: new THREE.Vector3(
          Math.cos(angle) * speed,
          Math.abs(Math.sin(angle)) * speed + 2.2,
          (this.rng() - 0.5) * 4.5,
        ),
        maxAge: 0.65 + this.rng() * 0.35,
        gravity: -18,
        startScale: 1.0 + this.rng() * 0.45,
        endScale: 0.25,
      });
    }
  }

  spawnPigPop(origin: THREE.Vector3, scoreValue: number): void {
    for (let i = 0; i < 10; i += 1) {
      const angle = (i / 10) * Math.PI * 2;
      const speed = 1.6 + this.rng() * 3.2;
      this.spawnParticle({
        geo: this.puffGeo,
        color: i % 2 === 0 ? '#a8eb70' : '#f2ffe6',
        emissive: '#6ec438',
        emissiveIntensity: 0.35,
        origin: origin.clone(),
        velocity: new THREE.Vector3(Math.cos(angle) * speed, Math.sin(angle) * speed + 1.5, (this.rng() - 0.5) * 2),
        maxAge: 0.55 + this.rng() * 0.25,
        gravity: 1.2,
        startScale: 0.9,
        endScale: 1.65,
      });
    }
    this.spawnScorePopup(origin, `+${scoreValue.toLocaleString()}`, '#ffe047');
  }

  spawnAbilityEffect(origin: THREE.Vector3, color: string, directionAngle: number): void {
    const waveMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const waveMesh = new THREE.Mesh(this.waveArcGeo, waveMat);
    waveMesh.position.set(origin.x, origin.y, 0.45);
    waveMesh.rotation.z = directionAngle;
    this.group.add(waveMesh);
    this.waves.push({
      mesh: waveMesh,
      material: waveMat,
      age: 0,
      maxAge: 0.28,
      startScale: 0.4,
      endScale: 2.6,
    });
    this.spawnFeathers(origin, color, 9);
  }

  spawnFeathers(origin: THREE.Vector3, color: string, count = 6): void {
    const n = this.reducedMotion ? 3 : count;
    for (let i = 0; i < n; i += 1) {
      const angle = this.rng() * Math.PI * 2;
      const speed = 1.5 + this.rng() * 4.5;
      this.spawnParticle({
        geo: this.featherGeo,
        color,
        emissive: color,
        emissiveIntensity: 0.2,
        origin: origin.clone(),
        velocity: new THREE.Vector3(Math.cos(angle) * speed, Math.sin(angle) * speed + 1.6, (this.rng() - 0.5) * 2.5),
        maxAge: 0.75 + this.rng() * 0.4,
        gravity: -4.2,
        startScale: 1.1,
        endScale: 0.35,
      });
    }
  }

  spawnScorePopup(origin: THREE.Vector3, text: string, color = '#ffffff'): void {
    const el = document.createElement('div');
    el.className = 'score-popup';
    el.textContent = text;
    el.style.color = color;
    this.popupRoot.appendChild(el);
    this.floatingScores.push({
      element: el,
      worldPos: origin.clone().add(new THREE.Vector3(0, 0.65, 0)),
      age: 0,
      maxAge: 1.05,
    });
  }

  update(realDelta: number, camera: THREE.PerspectiveCamera): void {
    // Update pooled flash light
    if (this.flashLightDecay > 0) {
      this.flashLightDecay = Math.max(0, this.flashLightDecay - realDelta);
      this.flashLight.intensity = 28 * (this.flashLightDecay / 0.28);
    }

    // Update 5-beat pending explosions (Anticipation -> Telegraph -> Climax)
    for (let i = this.pendingExplosions.length - 1; i >= 0; i -= 1) {
      const exp = this.pendingExplosions[i];
      exp.elapsed += realDelta;
      const progress = Math.min(exp.elapsed / exp.anticipationDuration, 1);

      exp.telegraphMesh.scale.setScalar(0.35 + (exp.radius - 0.35) * progress);
      exp.coreMesh.scale.setScalar(0.45 + 0.75 * Math.sin(progress * Math.PI));
      exp.coreMesh.rotation.z += realDelta * 12;

      if (!exp.detonated && exp.elapsed >= exp.anticipationDuration) {
        exp.detonated = true;
        this.group.remove(exp.telegraphMesh);
        this.group.remove(exp.coreMesh);
        (exp.telegraphMesh.material as THREE.Material).dispose();
        (exp.coreMesh.material as THREE.Material).dispose();
        this.fireExplosionClimax(exp.origin, exp.radius);
        exp.onDetonate();
        this.pendingExplosions.splice(i, 1);
      }
    }

    // Update directional waves
    for (let i = this.waves.length - 1; i >= 0; i -= 1) {
      const wave = this.waves[i];
      wave.age += realDelta;
      const k = Math.min(wave.age / wave.maxAge, 1);
      wave.mesh.scale.setScalar(wave.startScale + (wave.endScale - wave.startScale) * (1 - Math.pow(1 - k, 3)));
      wave.material.opacity = (1 - k) * 0.9;
      if (wave.age >= wave.maxAge) {
        this.group.remove(wave.mesh);
        wave.material.dispose();
        this.waves.splice(i, 1);
      }
    }

    // Update 3D particles
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.age += realDelta;
      if (p.age >= p.maxAge) {
        this.group.remove(p.mesh);
        p.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.velocity.y += p.gravity * realDelta;
      p.mesh.position.addScaledVector(p.velocity, realDelta);
      if (p.mesh.position.y < 0.08 && p.velocity.y < 0) {
        p.mesh.position.y = 0.08;
        p.velocity.y *= -0.35;
        p.velocity.x *= 0.7;
      }
      p.mesh.rotation.x += p.rotSpeed.x * realDelta;
      p.mesh.rotation.y += p.rotSpeed.y * realDelta;
      p.mesh.rotation.z += p.rotSpeed.z * realDelta;

      const k = p.age / p.maxAge;
      const scale = p.startScale + (p.endScale - p.startScale) * k;
      p.mesh.scale.setScalar(Math.max(0.01, scale));
      p.material.opacity = 1 - k * k;
    }

    // Update fading scorches
    for (let i = this.scorches.length - 1; i >= 0; i -= 1) {
      const sc = this.scorches[i];
      sc.age += realDelta;
      if (sc.age >= sc.maxAge) {
        this.group.remove(sc.mesh);
        sc.material.dispose();
        this.scorches.splice(i, 1);
        continue;
      }
      sc.material.opacity = 0.62 * (1 - sc.age / sc.maxAge);
    }

    // Update projected floating score popups
    const width = window.innerWidth;
    const height = window.innerHeight;
    for (let i = this.floatingScores.length - 1; i >= 0; i -= 1) {
      const pop = this.floatingScores[i];
      pop.age += realDelta;
      if (pop.age >= pop.maxAge) {
        pop.element.remove();
        this.floatingScores.splice(i, 1);
        continue;
      }
      pop.worldPos.y += realDelta * 1.45;
      this.projVec.copy(pop.worldPos).project(camera);
      const sx = (this.projVec.x * 0.5 + 0.5) * width;
      const sy = (-this.projVec.y * 0.5 + 0.5) * height;
      const k = pop.age / pop.maxAge;
      pop.element.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%) scale(${(1 + 0.25 * (1 - k)).toFixed(2)})`;
      pop.element.style.opacity = String(Math.max(0, 1 - k * k));
    }
  }

  clearTransient(): void {
    for (const p of this.particles) {
      this.group.remove(p.mesh);
      p.material.dispose();
    }
    this.particles.length = 0;

    for (const exp of this.pendingExplosions) {
      this.group.remove(exp.telegraphMesh);
      this.group.remove(exp.coreMesh);
      (exp.telegraphMesh.material as THREE.Material).dispose();
      (exp.coreMesh.material as THREE.Material).dispose();
    }
    this.pendingExplosions.length = 0;

    for (const w of this.waves) {
      this.group.remove(w.mesh);
      w.material.dispose();
    }
    this.waves.length = 0;

    for (const s of this.scorches) {
      this.group.remove(s.mesh);
      s.material.dispose();
    }
    this.scorches.length = 0;

    for (const f of this.floatingScores) {
      f.element.remove();
    }
    this.floatingScores.length = 0;
    this.flashLight.intensity = 0;
  }

  dispose(): void {
    this.clearTransient();
    this.boxGeo.dispose();
    this.shardGeo.dispose();
    this.puffGeo.dispose();
    this.telegraphGeo.dispose();
    this.waveArcGeo.dispose();
    this.starCoreGeo.dispose();
    this.scorchGeo.dispose();
    this.featherGeo.dispose();
    this.popupRoot.remove();
  }

  private spawnParticle(params: {
    geo: THREE.BufferGeometry;
    color: string;
    emissive: string;
    emissiveIntensity: number;
    origin: THREE.Vector3;
    velocity: THREE.Vector3;
    maxAge: number;
    gravity: number;
    startScale: number;
    endScale: number;
  }): void {
    const material = new THREE.MeshStandardMaterial({
      color: params.color,
      emissive: params.emissive,
      emissiveIntensity: params.emissiveIntensity,
      roughness: 0.65,
      transparent: true,
      opacity: 1,
    });
    const mesh = new THREE.Mesh(params.geo, material);
    mesh.position.copy(params.origin);
    mesh.scale.setScalar(params.startScale);
    this.group.add(mesh);

    this.particles.push({
      mesh,
      material,
      velocity: params.velocity,
      rotSpeed: new THREE.Vector3(
        (this.rng() - 0.5) * 11,
        (this.rng() - 0.5) * 11,
        (this.rng() - 0.5) * 11,
      ),
      age: 0,
      maxAge: params.maxAge,
      gravity: params.gravity,
      startScale: params.startScale,
      endScale: params.endScale,
      active: true,
    });
  }
}
