import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  createBirdMesh,
  createPigMesh,
  createSlingshot,
  type PigVisual,
  type SlingshotVisual,
} from '../assets/Models';
import { createMaterialKit, getBlockMaterial, type MaterialKit } from '../assets/Textures';
import { Loop } from '../core/Loop';
import { createRenderer, resizeRenderer } from '../core/Renderer';
import { AudioSystem } from '../systems/AudioSystem';
import { CameraRig } from '../systems/CameraRig';
import { createScenicEnvironment, type ScenicEnvironment } from '../systems/Environment';
import { FeelSystem } from '../systems/FeelSystem';
import { Hud } from '../systems/Hud';
import { PhysicsWorld } from '../systems/PhysicsWorld';
import { VfxSystem } from '../systems/VfxSystem';
import { createSeededRandom } from '../utils/random';
import { LEVELS } from './levels';
import {
  BIRD_SPECS,
  GRAVITY_Y,
  LAUNCH_SPEED_SCALE,
  MATERIAL_SPECS,
  MAX_PULL_DISTANCE,
  PIG_SPECS,
  SLINGSHOT_ORIGIN,
  type BirdType,
  type BlockMaterial,
  type GamePhase,
  type HudSnapshot,
  type PigType,
} from './types';

interface BlockEntity {
  readonly entityId: number;
  readonly material: BlockMaterial;
  readonly mesh: THREE.Mesh;
  hp: number;
  readonly maxHp: number;
  damaged: boolean;
  detonating: boolean;
}

interface PigEntity {
  readonly entityId: number;
  readonly type: PigType;
  readonly visual: PigVisual;
  hp: number;
  readonly maxHp: number;
  damaged: boolean;
}

interface FlyingBirdEntity {
  readonly entityId: number;
  readonly type: BirdType;
  readonly mesh: THREE.Group;
  abilityUsed: boolean;
  hasImpacted: boolean;
  fuseTimer: number;
  flightAge: number;
}

const HIGH_SCORE_PREFIX = 'feather-fury-3d-hs-';
const TRAJECTORY_DOT_COUNT = 22;
const TRAIL_DOT_POOL = 36;

export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.2, 220);
  private readonly cameraRig = new CameraRig(this.camera);
  private readonly physics = new PhysicsWorld();
  private readonly feel = new FeelSystem();
  private readonly materials: MaterialKit;
  private readonly slingshot: SlingshotVisual;
  private readonly hud: Hud;
  private readonly loop: Loop;

  private rng = createSeededRandom(42);
  private readonly audio: AudioSystem;
  private readonly vfx: VfxSystem;
  private readonly environment: ScenicEnvironment;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

  // Level dynamic containers
  private readonly levelGroup = new THREE.Group();
  private readonly blocks = new Map<number, BlockEntity>();
  private readonly pigs = new Map<number, PigEntity>();
  private readonly flyingBirds: FlyingBirdEntity[] = [];
  private readonly queuedBirdMeshes: THREE.Group[] = [];
  private perchedBirdMesh: THREE.Group | null = null;

  // Trajectory preview & flight trail dots
  private readonly trajectoryDots: THREE.Mesh[] = [];
  private readonly trailDots: THREE.Mesh[] = [];
  private trailCursor = 0;
  private trailTimer = 0;

  // Slingshot & pointer interaction
  private readonly raycaster = new THREE.Raycaster();
  private readonly playPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private readonly pointerNdc = new THREE.Vector2();
  private readonly planeHit = new THREE.Vector3();
  private readonly pullPos = new THREE.Vector3(SLINGSHOT_ORIGIN.x, SLINGSHOT_ORIGIN.y, 0);
  private isDraggingSlingshot = false;
  private isPanningCamera = false;
  private lastPanClientX = 0;
  private activePointerId: number | null = null;

  // Game state
  private phase: GamePhase = 'title';
  private levelIndex = 0;
  private score = 0;
  private birdQueue: BirdType[] = [];
  private activeBirdType: BirdType | null = null;
  private spawnGraceTimer = 0;
  private settleTimer = 0;
  private frame = 0;
  private elapsed = 0;
  private pausedForScreenshot = false;
  private reducedMotion = false;
  private ready = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = createRenderer(canvas);
    this.renderer.toneMappingExposure = 1.06;
    this.feel.setBaseFov(42);

    this.audio = new AudioSystem(() => this.rng());
    this.vfx = new VfxSystem(() => this.rng());
    this.materials = createMaterialKit();
    this.environment = createScenicEnvironment(this.materials, () => this.rng());
    this.slingshot = createSlingshot(this.materials);

    this.hud = new Hud({
      onStartLevel: (idx) => this.startLevel(idx),
      onRestart: () => this.startLevel(this.levelIndex),
      onNextLevel: () => this.startLevel((this.levelIndex + 1) % LEVELS.length),
      onToggleMute: () => {
        this.audio.unlock();
        this.audio.toggleMute();
        this.pushHud();
      },
      onToggleOverview: () => {
        this.cameraRig.setOverviewMode(!this.cameraRig.isOverviewMode());
        this.pushHud();
      },
      onTriggerAbility: () => this.triggerMidAirAbility(),
    });

    this.loop = new Loop(
      (delta) => this.update(delta),
      () => this.render(),
    );

    this.setupLightingAndScene();
    this.createTrajectoryAndTrailDots();
    this.bindInputListeners();
    this.installTestHooks();
    resizeRenderer(this.renderer, this.camera, 2);
  }

  async start(): Promise<void> {
    await this.physics.init();
    this.ready = true;
    this.loadLevelGeometry(0);
    this.phase = 'title';
    this.cameraRig.setOverviewMode(true);
    this.cameraRig.frameAiming(this.camera.aspect);
    this.cameraRig.snapToTarget();
    this.pushHud();
    this.publishDiagnostics();
    this.loop.start();
  }

  dispose(): void {
    this.loop.stop();
    this.unbindInputListeners();
    this.clearLevelEntities();
    this.physics.dispose();
    this.feel.dispose();
    this.vfx.dispose();
    this.audio.dispose();
    this.environment.dispose();
    this.materials.dispose();
    this.envRenderTarget?.dispose();
    this.renderer.dispose();
    window.__THREE_GAME_DIAGNOSTICS__ = undefined;
    window.__THREE_GAME_TEST_HOOKS__ = undefined;
  }

  private setupLightingAndScene(): void {
    this.scene.fog = new THREE.Fog('#9cd6f5', 48, 128);

    // Subtle RoomEnvironment IBL for rich speculars on glass, helmets, and King Pig's crown
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.42;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight('#fff8e6', '#4a7a36', 1.15);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff2cf', 2.45);
    sun.position.set(-16, 26, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 75;
    sun.shadow.camera.left = -26;
    sun.shadow.camera.right = 28;
    sun.shadow.camera.top = 18;
    sun.shadow.camera.bottom = -6;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight('#8ecaff', 0.65);
    rim.position.set(18, 10, -14);
    this.scene.add(rim);

    this.scene.add(this.environment.group);
    this.scene.add(this.slingshot.group);
    this.scene.add(this.levelGroup);
    this.scene.add(this.vfx.group);
  }

  private createTrajectoryAndTrailDots(): void {
    const dotGeo = new THREE.SphereGeometry(0.13, 10, 8);
    const previewMat = new THREE.MeshBasicMaterial({ color: '#fffdf2', transparent: true, opacity: 0.92 });
    for (let i = 0; i < TRAJECTORY_DOT_COUNT; i += 1) {
      const dot = new THREE.Mesh(dotGeo, previewMat);
      dot.visible = false;
      this.scene.add(dot);
      this.trajectoryDots.push(dot);
    }

    const trailMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.65 });
    for (let i = 0; i < TRAIL_DOT_POOL; i += 1) {
      const dot = new THREE.Mesh(dotGeo, trailMat);
      dot.visible = false;
      this.scene.add(dot);
      this.trailDots.push(dot);
    }
  }

  private startLevel(index: number): void {
    if (!this.ready) return;
    this.audio.unlock();
    this.levelIndex = index;
    this.loadLevelGeometry(index);
    this.phase = 'aiming';
    this.cameraRig.setOverviewMode(false);
    this.cameraRig.resetPan();
    this.cameraRig.frameAiming(this.camera.aspect);
    this.pushHud();
  }

  private loadLevelGeometry(index: number): void {
    this.clearLevelEntities();
    this.physics.resetWorld();
    this.vfx.clearTransient();

    const level = LEVELS[index];
    this.score = 0;
    this.spawnGraceTimer = 0.5;
    this.settleTimer = 0;
    this.isDraggingSlingshot = false;
    this.birdQueue = [...level.birds];
    this.activeBirdType = null;

    // Build fortress blocks
    for (const bp of level.blocks) {
      const spec = MATERIAL_SPECS[bp.material];
      const depth = bp.depth ?? 1.15;
      const reg = this.physics.createBoxBody({
        x: bp.x,
        y: bp.y,
        width: bp.width,
        height: bp.height,
        depth,
        density: spec.density,
        friction: spec.friction,
        restitution: spec.restitution,
        angle: bp.angle,
      });

      const geo = new THREE.BoxGeometry(bp.width, bp.height, depth);
      const mesh = new THREE.Mesh(geo, getBlockMaterial(this.materials, bp.material, false));
      mesh.position.set(bp.x, bp.y, 0);
      if (bp.angle) mesh.rotation.z = bp.angle;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.levelGroup.add(mesh);

      this.blocks.set(reg.entityId, {
        entityId: reg.entityId,
        material: bp.material,
        mesh,
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        damaged: false,
        detonating: false,
      });
    }

    // Build pigs
    for (const bp of level.pigs) {
      const spec = PIG_SPECS[bp.type];
      const reg = this.physics.createSphereBody({
        kind: 'pig',
        x: bp.x,
        y: bp.y,
        radius: spec.radius,
        density: spec.density,
        friction: 0.65,
        restitution: 0.22,
      });

      const visual = createPigMesh(bp.type);
      visual.group.position.set(bp.x, bp.y, 0);
      this.levelGroup.add(visual.group);

      this.pigs.set(reg.entityId, {
        entityId: reg.entityId,
        type: bp.type,
        visual,
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        damaged: false,
      });
    }

    this.loadNextBirdIntoSlingshot();
    this.hideTrajectory();
    this.hideTrailDots();
  }

  private loadNextBirdIntoSlingshot(): void {
    if (this.perchedBirdMesh) {
      this.levelGroup.remove(this.perchedBirdMesh);
      this.perchedBirdMesh = null;
    }

    const nextType = this.birdQueue.shift() ?? null;
    this.activeBirdType = nextType;
    this.pullPos.set(SLINGSHOT_ORIGIN.x, SLINGSHOT_ORIGIN.y, 0);
    this.slingshot.updatePull(this.pullPos);

    if (nextType) {
      const birdMesh = createBirdMesh(nextType);
      birdMesh.position.copy(this.pullPos);
      this.levelGroup.add(birdMesh);
      this.perchedBirdMesh = birdMesh;
      this.feel.squash(birdMesh, 0.78, 0.22);
    }

    this.rebuildQueuedBirdMeshes();
    this.pushHud();
  }

  private rebuildQueuedBirdMeshes(): void {
    for (const m of this.queuedBirdMeshes) {
      this.levelGroup.remove(m);
    }
    this.queuedBirdMeshes.length = 0;

    this.birdQueue.forEach((type, idx) => {
      const mesh = createBirdMesh(type);
      const spec = BIRD_SPECS[type];
      mesh.position.set(SLINGSHOT_ORIGIN.x - 2.4 - idx * 1.35, spec.radius + 0.04, 0.2);
      mesh.userData.baseY = spec.radius + 0.04;
      mesh.userData.phase = idx * 1.4;
      this.levelGroup.add(mesh);
      this.queuedBirdMeshes.push(mesh);
    });
  }

  private launchActiveBird(): void {
    if (!this.activeBirdType || !this.perchedBirdMesh) return;
    const dx = SLINGSHOT_ORIGIN.x - this.pullPos.x;
    const dy = SLINGSHOT_ORIGIN.y - this.pullPos.y;
    const pullDist = Math.hypot(dx, dy);
    if (pullDist < 0.45) {
      this.pullPos.set(SLINGSHOT_ORIGIN.x, SLINGSHOT_ORIGIN.y, 0);
      this.slingshot.updatePull(this.pullPos);
      this.perchedBirdMesh.position.copy(this.pullPos);
      this.hideTrajectory();
      return;
    }

    const birdType = this.activeBirdType;
    const spec = BIRD_SPECS[birdType];
    const vx = dx * LAUNCH_SPEED_SCALE;
    const vy = dy * LAUNCH_SPEED_SCALE;

    const density = spec.mass / ((4 / 3) * Math.PI * Math.pow(spec.radius, 3));
    const reg = this.physics.createSphereBody({
      kind: 'bird',
      x: this.pullPos.x,
      y: this.pullPos.y,
      radius: spec.radius,
      density,
      friction: 0.48,
      restitution: spec.restitution,
      ccd: true,
      velocity: { x: vx, y: vy },
    });

    const mesh = this.perchedBirdMesh;
    this.perchedBirdMesh = null;
    this.activeBirdType = null;

    this.flyingBirds.push({
      entityId: reg.entityId,
      type: birdType,
      mesh,
      abilityUsed: false,
      hasImpacted: false,
      fuseTimer: birdType === 'bomb' ? 1.15 : -1,
      flightAge: 0,
    });

    // Snap slingshot bands back with elastic feedback
    this.slingshot.updatePull(new THREE.Vector3(SLINGSHOT_ORIGIN.x, SLINGSHOT_ORIGIN.y, 0));
    this.feel.squash(mesh, 1.18, 0.16);
    this.feel.addTrauma(0.16);
    this.audio.playLaunch(birdType);
    this.vfx.spawnFeathers(this.pullPos, spec.color, 5);

    this.hideTrajectory();
    this.hideTrailDots();
    this.trailCursor = 0;
    this.trailTimer = 0;
    this.phase = 'flying';
    this.settleTimer = 0;
    this.pushHud();
  }

  private triggerMidAirAbility(): void {
    if (this.phase !== 'flying') return;
    const primary = this.flyingBirds[0];
    if (!primary || primary.abilityUsed) return;
    if (primary.hasImpacted && primary.type !== 'bomb') return;

    const body = this.physics.getBody(primary.entityId);
    if (!body) return;

    primary.abilityUsed = true;
    const pos = body.translation();
    const vel = body.linvel();
    const origin = new THREE.Vector3(pos.x, pos.y, 0);
    const angle = Math.atan2(vel.y, vel.x);

    this.audio.playAbility(primary.type);

    if (primary.type === 'red') {
      // Battle Cry: radial shockwave push
      this.vfx.spawnAbilityEffect(origin, '#ff5938', angle);
      this.feel.addTrauma(0.28);
      const hits = this.physics.applyRadialExplosion(origin, 4.4, 14);
      for (const hit of hits) {
        this.applyDirectDamage(hit.entityId, 24 * hit.strength);
      }
    } else if (primary.type === 'chuck') {
      // Turbo Dash: velocity rocket boost + FOV punch
      const speed = Math.max(12, Math.hypot(vel.x, vel.y));
      const nx = vel.x / Math.max(0.1, speed);
      const ny = vel.y / Math.max(0.1, speed);
      body.setLinvel({ x: nx * 32, y: ny * 32, z: 0 }, true);
      this.feel.punchFov(6.5);
      this.feel.squash(primary.mesh, 1.24, 0.18);
      this.feel.addTrauma(0.26);
      this.vfx.spawnAbilityEffect(origin, '#ffe142', angle);
    } else if (primary.type === 'blues') {
      // Triple Split: spawn 2 twin blue birds at +/- 15 degrees
      this.vfx.spawnAbilityEffect(origin, '#45c4ff', angle);
      this.feel.addTrauma(0.18);
      const spec = BIRD_SPECS.blues;
      const density = spec.mass / ((4 / 3) * Math.PI * Math.pow(spec.radius, 3));
      const speed = Math.hypot(vel.x, vel.y);
      for (const offset of [-0.24, 0.24]) {
        const splitAngle = angle + offset;
        const reg = this.physics.createSphereBody({
          kind: 'bird',
          x: pos.x,
          y: pos.y + Math.sign(offset) * 0.42,
          radius: spec.radius,
          density,
          friction: 0.45,
          restitution: spec.restitution,
          ccd: true,
          velocity: { x: Math.cos(splitAngle) * speed * 1.08, y: Math.sin(splitAngle) * speed * 1.08 },
        });
        const cloneMesh = createBirdMesh('blues');
        cloneMesh.position.set(pos.x, pos.y + Math.sign(offset) * 0.42, 0);
        this.levelGroup.add(cloneMesh);
        this.flyingBirds.push({
          entityId: reg.entityId,
          type: 'blues',
          mesh: cloneMesh,
          abilityUsed: true,
          hasImpacted: false,
          fuseTimer: -1,
          flightAge: primary.flightAge,
        });
      }
    } else if (primary.type === 'bomb') {
      // 5-Beat Signature Explosion!
      this.detonateBomb(primary);
    }

    this.pushHud();
  }

  private detonateBomb(bird: FlyingBirdEntity): void {
    const body = this.physics.getBody(bird.entityId);
    const origin = body
      ? new THREE.Vector3(body.translation().x, body.translation().y, 0)
      : bird.mesh.position.clone();

    const bodyMat = bird.mesh.userData.bodyMaterial as THREE.MeshStandardMaterial | undefined;
    if (bodyMat) {
      this.feel.flashMaterial(bodyMat, 3.2, 0.17);
    }
    this.feel.squash(bird.mesh, 1.35, 0.17);

    this.vfx.triggerFiveBeatExplosion(origin, 6.2, () => {
      this.executeExplosionClimax(origin, 6.2, 42, 130);
      this.physics.removeEntity(bird.entityId);
      this.levelGroup.remove(bird.mesh);
      const idx = this.flyingBirds.indexOf(bird);
      if (idx >= 0) this.flyingBirds.splice(idx, 1);
    });
  }

  private executeExplosionClimax(
    origin: THREE.Vector3,
    radius: number,
    maxImpulse: number,
    maxDamage: number,
  ): void {
    this.feel.triggerHitstop(75, 0.05);
    this.feel.addTrauma(0.76);
    this.feel.punchFov(7.5);
    this.feel.triggerScreenFlash('#fff6cc', 0.5, 110);
    this.audio.playExplosion();

    const affected = this.physics.applyRadialExplosion(origin, radius, maxImpulse);
    for (const target of affected) {
      this.applyDirectDamage(target.entityId, maxDamage * target.strength);
    }
  }

  private update(realDelta: number): void {
    this.frame += 1;
    resizeRenderer(this.renderer, this.camera, 2);

    if (this.pausedForScreenshot) {
      this.publishDiagnostics();
      return;
    }

    this.elapsed += realDelta;
    const gameplayDelta = this.feel.computeGameplayDelta(realDelta);
    this.audio.setDuck(this.feel.isHitstopActive() ? 0.55 : 1);

    this.environment.update(realDelta, this.reducedMotion);
    this.updateQueuedBirdIdle(this.elapsed);

    if (this.ready && this.phase !== 'title') {
      if (this.spawnGraceTimer > 0) {
        this.spawnGraceTimer = Math.max(0, this.spawnGraceTimer - gameplayDelta);
      }

      const impacts = this.physics.step(gameplayDelta);
      if (this.spawnGraceTimer <= 0) {
        this.processImpacts(impacts);
      }
      this.syncPhysicsToMeshes(gameplayDelta);
      this.evaluateRoundProgression(realDelta);
    }

    // Update camera before applying trauma shake + FOV punch
    if (this.phase === 'flying' && this.flyingBirds.length > 0) {
      this.cameraRig.frameFlight(this.flyingBirds[0].mesh.position, this.camera.aspect);
    } else if (this.phase === 'settling') {
      this.cameraRig.frameFortress(this.camera.aspect);
    } else {
      this.cameraRig.frameAiming(this.camera.aspect);
    }

    this.cameraRig.update(realDelta);
    this.feel.updateCameraAndTweens(realDelta, this.camera);
    this.vfx.update(realDelta, this.camera);
    this.publishDiagnostics();
  }

  private updateQueuedBirdIdle(elapsed: number): void {
    if (this.reducedMotion) return;
    for (const mesh of this.queuedBirdMeshes) {
      const baseY = mesh.userData.baseY as number;
      const phase = mesh.userData.phase as number;
      const hop = Math.max(0, Math.sin(elapsed * 3.1 + phase)) * 0.24;
      mesh.position.y = baseY + hop;
    }
    if (this.perchedBirdMesh && this.activeBirdType === 'bomb') {
      const spark = this.perchedBirdMesh.getObjectByName('bomb-spark');
      if (spark) {
        spark.rotation.y += 0.14;
        spark.scale.setScalar(0.85 + Math.sin(elapsed * 22) * 0.28);
      }
    }
  }

  private processImpacts(impacts: ReturnType<PhysicsWorld['step']>): void {
    for (const impact of impacts) {
      const birdA = this.flyingBirds.find((b) => b.entityId === impact.entityId);
      const birdB = this.flyingBirds.find((b) => b.entityId === impact.otherId);
      if (birdA && !birdA.hasImpacted) {
        birdA.hasImpacted = true;
        this.vfx.spawnFeathers(impact.point, BIRD_SPECS[birdA.type].color, 5);
        if (impact.impulse > 8) this.feel.addTrauma(0.24);
        this.pushHud();
      }
      if (birdB && !birdB.hasImpacted) {
        birdB.hasImpacted = true;
        this.vfx.spawnFeathers(impact.point, BIRD_SPECS[birdB.type].color, 5);
        if (impact.impulse > 8) this.feel.addTrauma(0.24);
        this.pushHud();
      }

      // Compute material multipliers (Chuck vs wood, Blues vs glass)
      const activeBird = birdA ?? birdB;
      const damageBase = impact.impulse * 2.55;
      if (damageBase < 4.5) continue;

      this.applyImpactDamageToEntity(impact.entityId, damageBase, activeBird?.type);
      this.applyImpactDamageToEntity(impact.otherId, damageBase, activeBird?.type);
    }
  }

  private applyImpactDamageToEntity(entityId: number, damage: number, birdType?: BirdType): void {
    const block = this.blocks.get(entityId);
    if (block) {
      let mult = 1;
      if (birdType === 'chuck' && block.material === 'wood') mult = 2.1;
      if (birdType === 'blues' && block.material === 'glass') mult = 2.4;
      if (birdType === 'bomb' && block.material === 'stone') mult = 1.65;
      this.applyDirectDamage(entityId, damage * mult);
      return;
    }
    if (this.pigs.has(entityId)) {
      this.applyDirectDamage(entityId, damage * 1.15);
    }
  }

  private applyDirectDamage(entityId: number, amount: number): void {
    const block = this.blocks.get(entityId);
    if (block && !block.detonating) {
      block.hp -= amount;
      if (block.material === 'tnt' && block.hp <= 0) {
        block.detonating = true;
        const origin = block.mesh.position.clone();
        this.audio.playAbility('bomb');
        this.vfx.triggerFiveBeatExplosion(origin, 6.6, () => {
          this.destroyBlock(block);
          this.executeExplosionClimax(origin, 6.6, 46, 140);
        });
        return;
      }

      if (block.hp <= 0) {
        this.audio.playMaterialHit(block.material, 8);
        this.destroyBlock(block);
      } else {
        if (amount > 9) this.audio.playMaterialHit(block.material, 3);
        if (!block.damaged && block.hp < block.maxHp * 0.58) {
          block.damaged = true;
          block.mesh.material = getBlockMaterial(this.materials, block.material, true);
        }
      }
      return;
    }

    const pig = this.pigs.get(entityId);
    if (pig) {
      pig.hp -= amount;
      if (pig.hp <= 0) {
        this.defeatPig(pig);
      } else if (!pig.damaged && pig.hp < pig.maxHp * 0.6) {
        pig.damaged = true;
        pig.visual.setDamaged(true);
      }
    }
  }

  private destroyBlock(block: BlockEntity): void {
    if (!this.blocks.has(block.entityId)) return;
    const pos = block.mesh.position.clone();
    this.blocks.delete(block.entityId);
    this.physics.removeEntity(block.entityId);
    this.levelGroup.remove(block.mesh);
    block.mesh.geometry.dispose();

    const pts = MATERIAL_SPECS[block.material].scoreValue;
    this.addScore(pts);
    this.vfx.spawnBlockShatter(pos, block.material);
    this.vfx.spawnScorePopup(pos, `+${pts}`, '#fff3cf');
  }

  private defeatPig(pig: PigEntity): void {
    if (!this.pigs.has(pig.entityId)) return;
    const pos = pig.visual.group.position.clone();
    this.pigs.delete(pig.entityId);
    this.physics.removeEntity(pig.entityId);
    this.levelGroup.remove(pig.visual.group);

    const pts = PIG_SPECS[pig.type].scoreValue;
    this.addScore(pts);
    this.audio.playPigPop();
    this.feel.triggerHitstop(45, 0.08);
    this.feel.addTrauma(0.32);
    this.vfx.spawnPigPop(pos, pts);
    this.pushHud();
  }

  private syncPhysicsToMeshes(gameplayDelta: number): void {
    for (const block of this.blocks.values()) {
      const body = this.physics.getBody(block.entityId);
      if (!body) continue;
      const t = body.translation();
      const r = body.rotation();
      block.mesh.position.set(t.x, t.y, 0);
      block.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }

    for (const pig of this.pigs.values()) {
      const body = this.physics.getBody(pig.entityId);
      if (!body) continue;
      const t = body.translation();
      const r = body.rotation();
      pig.visual.group.position.set(t.x, t.y, 0);
      pig.visual.group.quaternion.set(r.x, r.y, r.z, r.w);
      if (t.y < -3 || t.x > 34 || t.x < -28) {
        this.defeatPig(pig);
      }
    }

    for (let i = this.flyingBirds.length - 1; i >= 0; i -= 1) {
      const bird = this.flyingBirds[i];
      bird.flightAge += gameplayDelta;
      const body = this.physics.getBody(bird.entityId);
      if (!body) continue;
      const t = body.translation();
      const r = body.rotation();
      bird.mesh.position.set(t.x, t.y, 0);
      bird.mesh.quaternion.set(r.x, r.y, r.z, r.w);

      // Leave crisp dotted flight trail for primary bird before impact
      if (i === 0 && !bird.hasImpacted) {
        this.trailTimer += gameplayDelta;
        if (this.trailTimer >= 0.065) {
          this.trailTimer = 0;
          const dot = this.trailDots[this.trailCursor % TRAIL_DOT_POOL];
          this.trailCursor += 1;
          dot.position.set(t.x, t.y, -0.15);
          dot.scale.setScalar(0.85);
          dot.visible = true;
        }
      }

      // Auto-detonate Bomb bird shortly after impact
      if (bird.type === 'bomb' && bird.hasImpacted && !bird.abilityUsed) {
        bird.fuseTimer -= gameplayDelta;
        if (bird.fuseTimer <= 0) {
          bird.abilityUsed = true;
          this.detonateBomb(bird);
        }
      }
    }
  }

  private evaluateRoundProgression(realDelta: number): void {
    if (this.phase !== 'flying' && this.phase !== 'settling') return;

    if (this.phase === 'flying') {
      const primary = this.flyingBirds[0];
      const shouldTransitionToSettle =
        !primary ||
        primary.flightAge > 5.5 ||
        primary.mesh.position.x > 30 ||
        primary.mesh.position.y < -2 ||
        (primary.hasImpacted && this.physics.isWorldSettled(0.45));
      if (shouldTransitionToSettle) {
        this.phase = 'settling';
        this.settleTimer = 0;
        this.pushHud();
      }
      return;
    }

    this.settleTimer += realDelta;
    const worldCalm = this.physics.isWorldSettled(0.32);
    if (!worldCalm && this.settleTimer < 2.8) return;
    if (this.settleTimer < 0.75) return;

    // Clear spent flying birds
    for (const bird of this.flyingBirds) {
      this.vfx.spawnFeathers(bird.mesh.position, BIRD_SPECS[bird.type].color, 4);
      this.physics.removeEntity(bird.entityId);
      this.levelGroup.remove(bird.mesh);
    }
    this.flyingBirds.length = 0;

    if (this.pigs.size === 0) {
      this.finishVictory();
    } else if (this.birdQueue.length > 0) {
      this.phase = 'aiming';
      this.loadNextBirdIntoSlingshot();
    } else {
      this.phase = 'defeat';
      this.audio.playDefeat();
      this.pushHud();
    }
  }

  private finishVictory(): void {
    // Award +10,000 bonus per unused bird
    const unusedCount = this.birdQueue.length + (this.activeBirdType ? 1 : 0);
    if (unusedCount > 0) {
      const bonus = unusedCount * 10000;
      this.addScore(bonus);
      this.vfx.spawnScorePopup(
        new THREE.Vector3(SLINGSHOT_ORIGIN.x, SLINGSHOT_ORIGIN.y + 1.4, 0),
        `+${bonus.toLocaleString()} FLOCK BONUS!`,
        '#ffdf4a',
      );
    }
    this.saveHighScore();
    this.phase = 'victory';
    this.audio.playVictory();
    this.pushHud();
  }

  private addScore(points: number): void {
    this.score += points;
    this.pushHud();
  }

  private computeStars(): number {
    const thresholds = LEVELS[this.levelIndex].starThresholds;
    if (this.score >= thresholds[2]) return 3;
    if (this.score >= thresholds[1]) return 2;
    if (this.score >= thresholds[0]) return 1;
    return 0;
  }

  private getHighScore(): number {
    const raw = window.localStorage.getItem(`${HIGH_SCORE_PREFIX}${this.levelIndex}`);
    return raw ? Number(raw) || 0 : 0;
  }

  private saveHighScore(): void {
    const prev = this.getHighScore();
    if (this.score > prev) {
      window.localStorage.setItem(`${HIGH_SCORE_PREFIX}${this.levelIndex}`, String(this.score));
    }
  }

  private updateTrajectoryPreview(): void {
    const dx = SLINGSHOT_ORIGIN.x - this.pullPos.x;
    const dy = SLINGSHOT_ORIGIN.y - this.pullPos.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.45) {
      this.hideTrajectory();
      return;
    }
    const vx = dx * LAUNCH_SPEED_SCALE;
    const vy = dy * LAUNCH_SPEED_SCALE;

    for (let i = 0; i < TRAJECTORY_DOT_COUNT; i += 1) {
      const t = (i + 1) * 0.085;
      const px = this.pullPos.x + vx * t;
      const py = this.pullPos.y + vy * t + 0.5 * GRAVITY_Y * t * t;
      const dot = this.trajectoryDots[i];
      if (py < 0.1) {
        dot.visible = false;
      } else {
        dot.visible = true;
        dot.position.set(px, py, 0.2);
        dot.scale.setScalar(1.15 - (i / TRAJECTORY_DOT_COUNT) * 0.65);
      }
    }
  }

  private hideTrajectory(): void {
    for (const dot of this.trajectoryDots) dot.visible = false;
  }

  private hideTrailDots(): void {
    for (const dot of this.trailDots) dot.visible = false;
  }

  private clearLevelEntities(): void {
    for (const block of this.blocks.values()) {
      this.levelGroup.remove(block.mesh);
      block.mesh.geometry.dispose();
    }
    this.blocks.clear();

    for (const pig of this.pigs.values()) {
      this.levelGroup.remove(pig.visual.group);
    }
    this.pigs.clear();

    for (const bird of this.flyingBirds) {
      this.levelGroup.remove(bird.mesh);
    }
    this.flyingBirds.length = 0;

    if (this.perchedBirdMesh) {
      this.levelGroup.remove(this.perchedBirdMesh);
      this.perchedBirdMesh = null;
    }
    for (const m of this.queuedBirdMeshes) {
      this.levelGroup.remove(m);
    }
    this.queuedBirdMeshes.length = 0;
  }

  private render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  private pushHud(): void {
    const level = LEVELS[this.levelIndex];
    const primaryFlying = this.flyingBirds[0];
    const canTriggerAbility =
      this.phase === 'flying' &&
      Boolean(primaryFlying) &&
      !primaryFlying.abilityUsed &&
      (!primaryFlying.hasImpacted || primaryFlying.type === 'bomb');

    const snapshot: HudSnapshot = {
      phase: this.phase,
      levelIndex: this.levelIndex,
      levelCount: LEVELS.length,
      levelName: level.name,
      levelSubtitle: level.subtitle,
      score: this.score,
      highScore: Math.max(this.score, this.getHighScore()),
      starThresholds: level.starThresholds,
      starsEarned: this.computeStars(),
      pigsRemaining: this.pigs.size,
      pigsTotal: level.pigs.length,
      activeBird: this.activeBirdType ?? primaryFlying?.type ?? null,
      birdQueue: this.birdQueue,
      canTriggerAbility,
      pullRatio: Math.hypot(SLINGSHOT_ORIGIN.x - this.pullPos.x, SLINGSHOT_ORIGIN.y - this.pullPos.y) / MAX_PULL_DISTANCE,
      isMuted: this.audio.isMuted(),
      isOverviewMode: this.cameraRig.isOverviewMode(),
    };
    this.hud.render(snapshot);
  }

  // Input listeners
  private readonly handlePointerDown = (event: PointerEvent): void => {
    this.audio.unlock();
    if (this.phase === 'flying') {
      this.triggerMidAirAbility();
      return;
    }
    if (this.phase !== 'aiming' || !this.perchedBirdMesh) return;

    const worldPoint = this.screenToPlayPlane(event.clientX, event.clientY);
    if (!worldPoint) return;

    const distToSlingshot = Math.hypot(
      worldPoint.x - SLINGSHOT_ORIGIN.x,
      worldPoint.y - SLINGSHOT_ORIGIN.y,
    );

    this.activePointerId = event.pointerId;
    this.canvas.setPointerCapture(event.pointerId);

    if (distToSlingshot <= 5.2) {
      this.isDraggingSlingshot = true;
      this.updateSlingshotDrag(worldPoint);
    } else {
      this.isPanningCamera = true;
      this.lastPanClientX = event.clientX;
    }
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (this.activePointerId !== event.pointerId) return;
    if (this.isDraggingSlingshot) {
      const worldPoint = this.screenToPlayPlane(event.clientX, event.clientY);
      if (worldPoint) this.updateSlingshotDrag(worldPoint);
    } else if (this.isPanningCamera) {
      const dx = (this.lastPanClientX - event.clientX) * 0.032;
      this.lastPanClientX = event.clientX;
      this.cameraRig.nudgePan(dx);
    }
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    if (this.activePointerId !== event.pointerId) return;
    if (this.canvas.hasPointerCapture(event.pointerId)) {
      this.canvas.releasePointerCapture(event.pointerId);
    }
    this.activePointerId = null;

    if (this.isDraggingSlingshot) {
      this.isDraggingSlingshot = false;
      this.launchActiveBird();
    }
    this.isPanningCamera = false;
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'Space') {
      if (this.phase === 'flying') {
        event.preventDefault();
        this.triggerMidAirAbility();
      } else if (this.phase === 'title') {
        event.preventDefault();
        this.startLevel(this.levelIndex);
      }
    } else if (event.code === 'KeyR' && this.phase !== 'title') {
      this.startLevel(this.levelIndex);
    } else if (event.code === 'KeyV' && this.phase !== 'title') {
      this.cameraRig.setOverviewMode(!this.cameraRig.isOverviewMode());
      this.pushHud();
    } else if (event.code === 'KeyM') {
      this.audio.unlock();
      this.audio.toggleMute();
      this.pushHud();
    } else if (event.code === 'ArrowRight' || event.code === 'KeyD') {
      this.cameraRig.nudgePan(2.2);
    } else if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
      this.cameraRig.nudgePan(-2.2);
    }
  };

  private updateSlingshotDrag(worldPoint: THREE.Vector3): void {
    let dx = worldPoint.x - SLINGSHOT_ORIGIN.x;
    let dy = worldPoint.y - SLINGSHOT_ORIGIN.y;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_PULL_DISTANCE) {
      const scale = MAX_PULL_DISTANCE / dist;
      dx *= scale;
      dy *= scale;
    }

    const clampedY = Math.max(0.55, SLINGSHOT_ORIGIN.y + dy);
    this.pullPos.set(SLINGSHOT_ORIGIN.x + dx, clampedY, 0);
    this.slingshot.updatePull(this.pullPos);
    if (this.perchedBirdMesh) {
      this.perchedBirdMesh.position.copy(this.pullPos);
    }
    this.updateTrajectoryPreview();
    this.audio.playSlingshotStretch(Math.min(1, dist / MAX_PULL_DISTANCE));
  }

  private screenToPlayPlane(clientX: number, clientY: number): THREE.Vector3 | null {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.playPlane, this.planeHit);
    return hit ? this.planeHit : null;
  }

  private bindInputListeners(): void {
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    window.addEventListener('keydown', this.handleKeyDown);
  }

  private unbindInputListeners(): void {
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    window.removeEventListener('keydown', this.handleKeyDown);
  }

  private installTestHooks(): void {
    window.__THREE_GAME_TEST_HOOKS__ = {
      seed: (value: number) => {
        this.rng = createSeededRandom(value);
      },
      setState: async (name: string) => {
        if (!this.ready) await this.physics.init();
        if (name === 'title') {
          this.loadLevelGeometry(0);
          this.phase = 'title';
          this.cameraRig.setOverviewMode(true);
          this.cameraRig.frameAiming(this.camera.aspect);
          this.cameraRig.snapToTarget();
        } else if (name === 'active-play') {
          this.loadLevelGeometry(0);
          this.phase = 'aiming';
          this.cameraRig.setOverviewMode(true);
          this.cameraRig.frameAiming(this.camera.aspect);
          this.cameraRig.snapToTarget();
        } else if (name === 'aiming-pull') {
          this.loadLevelGeometry(0);
          this.phase = 'aiming';
          this.cameraRig.setOverviewMode(true);
          this.cameraRig.frameAiming(this.camera.aspect);
          this.cameraRig.snapToTarget();
          this.updateSlingshotDrag(new THREE.Vector3(SLINGSHOT_ORIGIN.x - 2.35, SLINGSHOT_ORIGIN.y - 1.15, 0));
        } else if (name === 'explosion-climax') {
          this.loadLevelGeometry(0);
          this.phase = 'aiming';
          this.cameraRig.setOverviewMode(true);
          this.cameraRig.frameAiming(this.camera.aspect);
          this.cameraRig.snapToTarget();
          this.spawnGraceTimer = 0;
          // Launch a direct hit toward the TNT crate & trigger 5-beat explosion
          const tnt = Array.from(this.blocks.values()).find((b) => b.material === 'tnt');
          if (tnt) this.applyDirectDamage(tnt.entityId, 999);
        } else if (name === 'victory' || name === 'complete') {
          this.loadLevelGeometry(0);
          for (const pig of Array.from(this.pigs.values())) this.defeatPig(pig);
          this.finishVictory();
          this.cameraRig.setOverviewMode(true);
          this.cameraRig.frameAiming(this.camera.aspect);
          this.cameraRig.snapToTarget();
        } else if (name === 'defeat') {
          this.loadLevelGeometry(0);
          this.birdQueue.length = 0;
          this.activeBirdType = null;
          this.phase = 'defeat';
          this.cameraRig.setOverviewMode(true);
          this.cameraRig.frameAiming(this.camera.aspect);
          this.cameraRig.snapToTarget();
        } else {
          throw new Error(`Unknown test state: ${name}`);
        }
        this.pushHud();
        this.render();
        this.publishDiagnostics();
        return { state: name };
      },
      setPausedForScreenshot: (paused: boolean) => {
        this.pausedForScreenshot = paused;
      },
      setReducedMotion: (enabled: boolean) => {
        this.reducedMotion = enabled;
        this.feel.setReducedMotion(enabled);
        this.vfx.setReducedMotion(enabled);
        this.render();
        this.publishDiagnostics();
      },
      hideDebugUi: (_hidden: boolean) => {
        // No debug UI panel mounted by default
      },
    };
  }

  private publishDiagnostics(): void {
    const info = this.renderer.info;
    const activePos = this.flyingBirds[0]?.mesh.position ?? this.perchedBirdMesh?.position ?? this.pullPos;
    const physStats = this.physics.getStats();

    window.__THREE_GAME_DIAGNOSTICS__ = {
      frame: this.frame,
      elapsed: this.elapsed,
      score: this.score,
      targetScore: LEVELS[this.levelIndex].starThresholds[2],
      complete: this.phase === 'victory',
      player: {
        position: { x: activePos.x, y: activePos.y, z: activePos.z },
        speed: this.flyingBirds[0]
          ? Math.hypot(
              this.physics.getBody(this.flyingBirds[0].entityId)?.linvel().x ?? 0,
              this.physics.getBody(this.flyingBirds[0].entityId)?.linvel().y ?? 0,
            )
          : 0,
      },
      renderer: {
        calls: info.render.calls,
        triangles: info.render.triangles,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
      },
      canvas: {
        clientWidth: this.canvas.clientWidth,
        clientHeight: this.canvas.clientHeight,
        width: this.canvas.width,
        height: this.canvas.height,
        dpr: Math.min(window.devicePixelRatio || 1, 2),
      },
      physics: physStats,
    } as ThreeGameDiagnostics;
  }
}
