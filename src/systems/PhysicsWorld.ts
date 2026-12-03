import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { GRAVITY_Y, type ImpactEvent } from '../game/types';

export interface BodyRegistration {
  readonly entityId: number;
  readonly kind: 'bird' | 'block' | 'pig' | 'ground';
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
}

const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.1;

export class PhysicsWorld {
  private world: RAPIER.World | null = null;
  private eventQueue: RAPIER.EventQueue | null = null;
  private accumulator = 0;
  private readonly bodiesByEntityId = new Map<number, BodyRegistration>();
  private readonly entityIdByCollider = new Map<number, number>();
  private nextEntityId = 1;
  private initialized = false;

  async init(): Promise<void> {
    if (this.initialized) return;
    await RAPIER.init();
    this.initialized = true;
    this.resetWorld();
  }

  resetWorld(): void {
    this.bodiesByEntityId.clear();
    this.entityIdByCollider.clear();
    this.accumulator = 0;
    this.nextEntityId = 1;

    if (this.eventQueue) {
      this.eventQueue.free();
    }
    if (this.world) {
      this.world.free();
    }

    this.world = new RAPIER.World({ x: 0, y: GRAVITY_Y, z: 0 });
    this.eventQueue = new RAPIER.EventQueue(true);
    this.createGroundAndWalls();
  }

  private createGroundAndWalls(): void {
    const world = this.requireWorld();
    const groundId = this.allocateEntityId();
    const groundBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -1, 0));
    const groundCollider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(60, 1, 8)
        .setFriction(0.88)
        .setRestitution(0.12)
        .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS),
      groundBody,
    );
    this.registerBody(groundId, 'ground', groundBody, groundCollider);
  }

  createBoxBody(params: {
    x: number;
    y: number;
    width: number;
    height: number;
    depth: number;
    density: number;
    friction: number;
    restitution: number;
    angle?: number;
  }): BodyRegistration {
    const world = this.requireWorld();
    const entityId = this.allocateEntityId();
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(params.x, params.y, 0)
      .setLinearDamping(0.16)
      .setAngularDamping(0.32)
      .enabledTranslations(true, true, false)
      .enabledRotations(false, false, true);

    if (params.angle) {
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), params.angle);
      bodyDesc.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    }

    const body = world.createRigidBody(bodyDesc);
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(params.width * 0.5, params.height * 0.5, params.depth * 0.5)
        .setDensity(params.density)
        .setFriction(params.friction)
        .setRestitution(params.restitution)
        .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS)
        .setContactForceEventThreshold(2.2),
      body,
    );
    return this.registerBody(entityId, 'block', body, collider);
  }

  createSphereBody(params: {
    kind: 'bird' | 'pig';
    x: number;
    y: number;
    radius: number;
    density: number;
    friction: number;
    restitution: number;
    ccd?: boolean;
    velocity?: { x: number; y: number };
  }): BodyRegistration {
    const world = this.requireWorld();
    const entityId = this.allocateEntityId();
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(params.x, params.y, 0)
      .setLinearDamping(params.kind === 'bird' ? 0.04 : 0.22)
      .setAngularDamping(params.kind === 'bird' ? 0.2 : 0.45)
      .setCcdEnabled(Boolean(params.ccd))
      .enabledTranslations(true, true, false)
      .enabledRotations(false, false, true);

    if (params.velocity) {
      bodyDesc.setLinvel(params.velocity.x, params.velocity.y, 0);
    }

    const body = world.createRigidBody(bodyDesc);
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(params.radius)
        .setDensity(params.density)
        .setFriction(params.friction)
        .setRestitution(params.restitution)
        .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS)
        .setContactForceEventThreshold(1.8),
      body,
    );
    return this.registerBody(entityId, params.kind, body, collider);
  }

  removeEntity(entityId: number): void {
    const reg = this.bodiesByEntityId.get(entityId);
    if (!reg || !this.world) return;
    this.entityIdByCollider.delete(reg.collider.handle);
    this.bodiesByEntityId.delete(entityId);
    this.world.removeRigidBody(reg.body);
  }

  getBody(entityId: number): RAPIER.RigidBody | undefined {
    return this.bodiesByEntityId.get(entityId)?.body;
  }

  applyRadialExplosion(origin: THREE.Vector3, radius: number, maxImpulse: number): Array<{ entityId: number; strength: number; point: THREE.Vector3 }> {
    const affected: Array<{ entityId: number; strength: number; point: THREE.Vector3 }> = [];
    for (const reg of this.bodiesByEntityId.values()) {
      if (reg.kind === 'ground') continue;
      const pos = reg.body.translation();
      const dx = pos.x - origin.x;
      const dy = pos.y - origin.y;
      const dist = Math.hypot(dx, dy);
      if (dist > radius) continue;

      const falloff = Math.max(0.18, 1 - dist / radius);
      const nx = dist > 0.05 ? dx / dist : 0;
      const ny = dist > 0.05 ? dy / dist : 1;
      const impulseMag = maxImpulse * falloff;

      reg.body.wakeUp();
      reg.body.applyImpulse(
        { x: nx * impulseMag, y: (ny + 0.45) * impulseMag, z: 0 },
        true,
      );
      affected.push({
        entityId: reg.entityId,
        strength: falloff,
        point: new THREE.Vector3(pos.x, pos.y, 0),
      });
    }
    return affected;
  }

  step(deltaSeconds: number): ImpactEvent[] {
    const world = this.world;
    const queue = this.eventQueue;
    if (!world || !queue) return [];

    const impacts: ImpactEvent[] = [];
    this.accumulator += Math.min(deltaSeconds, MAX_FRAME_DT);

    while (this.accumulator >= FIXED_DT) {
      world.timestep = FIXED_DT;
      world.step(queue);
      queue.drainContactForceEvents((event) => {
        const idA = this.entityIdByCollider.get(event.collider1());
        const idB = this.entityIdByCollider.get(event.collider2());
        if (idA === undefined || idB === undefined) return;
        const magnitude = event.totalForceMagnitude() * FIXED_DT;
        if (magnitude < 0.8) return;

        const regA = this.bodiesByEntityId.get(idA);
        const regB = this.bodiesByEntityId.get(idB);
        const point = new THREE.Vector3();
        if (regA && regA.kind !== 'ground') {
          const t = regA.body.translation();
          point.set(t.x, t.y, 0);
        } else if (regB && regB.kind !== 'ground') {
          const t = regB.body.translation();
          point.set(t.x, t.y, 0);
        }
        impacts.push({ entityId: idA, otherId: idB, impulse: magnitude, point });
      });
      this.accumulator -= FIXED_DT;
    }

    return impacts;
  }

  isWorldSettled(speedThreshold = 0.28): boolean {
    for (const reg of this.bodiesByEntityId.values()) {
      if (reg.kind === 'ground') continue;
      if (reg.body.isSleeping()) continue;
      const v = reg.body.linvel();
      const speed = Math.hypot(v.x, v.y);
      if (speed > speedThreshold) return false;
    }
    return true;
  }

  getStats(): { bodies: number; colliders: number; ccdBodies: number } {
    let ccdBodies = 0;
    for (const reg of this.bodiesByEntityId.values()) {
      if (reg.body.isCcdEnabled()) ccdBodies += 1;
    }
    return {
      bodies: this.bodiesByEntityId.size,
      colliders: this.entityIdByCollider.size,
      ccdBodies,
    };
  }

  dispose(): void {
    this.bodiesByEntityId.clear();
    this.entityIdByCollider.clear();
    if (this.eventQueue) {
      this.eventQueue.free();
      this.eventQueue = null;
    }
    if (this.world) {
      this.world.free();
      this.world = null;
    }
  }

  private allocateEntityId(): number {
    const id = this.nextEntityId;
    this.nextEntityId += 1;
    return id;
  }

  private registerBody(
    entityId: number,
    kind: BodyRegistration['kind'],
    body: RAPIER.RigidBody,
    collider: RAPIER.Collider,
  ): BodyRegistration {
    const reg: BodyRegistration = { entityId, kind, body, collider };
    this.bodiesByEntityId.set(entityId, reg);
    this.entityIdByCollider.set(collider.handle, entityId);
    return reg;
  }

  private requireWorld(): RAPIER.World {
    if (!this.world) {
      throw new Error('PhysicsWorld accessed before init().');
    }
    return this.world;
  }
}
