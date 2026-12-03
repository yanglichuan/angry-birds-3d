import type * as THREE from 'three';

export type BirdType = 'red' | 'chuck' | 'bomb' | 'blues';
export type BlockMaterial = 'wood' | 'glass' | 'stone' | 'tnt';
export type PigType = 'minion' | 'helmet' | 'king';
export type GamePhase = 'title' | 'aiming' | 'flying' | 'settling' | 'victory' | 'defeat';

export interface BlockBlueprint {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly depth?: number;
  readonly material: BlockMaterial;
  readonly angle?: number;
}

export interface PigBlueprint {
  readonly x: number;
  readonly y: number;
  readonly type: PigType;
}

export interface LevelDefinition {
  readonly id: number;
  readonly name: string;
  readonly subtitle: string;
  readonly birds: readonly BirdType[];
  readonly blocks: readonly BlockBlueprint[];
  readonly pigs: readonly PigBlueprint[];
  readonly starThresholds: readonly [number, number, number];
}

export interface BirdSpec {
  readonly type: BirdType;
  readonly label: string;
  readonly abilityName: string;
  readonly abilityHint: string;
  readonly radius: number;
  readonly mass: number;
  readonly restitution: number;
  readonly color: string;
}

export interface MaterialSpec {
  readonly material: BlockMaterial;
  readonly maxHp: number;
  readonly density: number;
  readonly friction: number;
  readonly restitution: number;
  readonly scoreValue: number;
}

export interface PigSpec {
  readonly type: PigType;
  readonly radius: number;
  readonly maxHp: number;
  readonly density: number;
  readonly scoreValue: number;
}

export interface PhysicsEntityRef {
  readonly id: number;
  readonly kind: 'bird' | 'block' | 'pig' | 'ground';
  readonly bodyHandle: number;
  readonly colliderHandle: number;
}

export interface ImpactEvent {
  readonly entityId: number;
  readonly otherId: number;
  readonly impulse: number;
  readonly point: THREE.Vector3;
}

export interface HudSnapshot {
  readonly phase: GamePhase;
  readonly levelIndex: number;
  readonly levelCount: number;
  readonly levelName: string;
  readonly levelSubtitle: string;
  readonly score: number;
  readonly highScore: number;
  readonly starThresholds: readonly [number, number, number];
  readonly starsEarned: number;
  readonly pigsRemaining: number;
  readonly pigsTotal: number;
  readonly activeBird: BirdType | null;
  readonly birdQueue: readonly BirdType[];
  readonly canTriggerAbility: boolean;
  readonly pullRatio: number;
  readonly isMuted: boolean;
  readonly isOverviewMode: boolean;
}

export const SLINGSHOT_ORIGIN = { x: -12, y: 2.35, z: 0 } as const;
export const GRAVITY_Y = -18.5;
export const MAX_PULL_DISTANCE = 2.9;
export const LAUNCH_SPEED_SCALE = 8.4;

export const BIRD_SPECS: Record<BirdType, BirdSpec> = {
  red: {
    type: 'red',
    label: 'Red',
    abilityName: 'Battle Cry',
    abilityHint: 'Tap mid-air for shockwave push',
    radius: 0.46,
    mass: 2.2,
    restitution: 0.38,
    color: '#d93025',
  },
  chuck: {
    type: 'chuck',
    label: 'Chuck',
    abilityName: 'Turbo Dash',
    abilityHint: 'Tap mid-air to rocket through wood',
    radius: 0.44,
    mass: 1.9,
    restitution: 0.32,
    color: '#f5be19',
  },
  bomb: {
    type: 'bomb',
    label: 'Bomb',
    abilityName: 'Detonate',
    abilityHint: 'Tap mid-air for 5-beat blast',
    radius: 0.56,
    mass: 3.4,
    restitution: 0.25,
    color: '#252830',
  },
  blues: {
    type: 'blues',
    label: 'Blues',
    abilityName: 'Triple Split',
    abilityHint: 'Tap mid-air to split & shatter glass',
    radius: 0.34,
    mass: 1.3,
    restitution: 0.42,
    color: '#2498e8',
  },
};

export const MATERIAL_SPECS: Record<BlockMaterial, MaterialSpec> = {
  glass: {
    material: 'glass',
    maxHp: 28,
    density: 0.75,
    friction: 0.42,
    restitution: 0.14,
    scoreValue: 500,
  },
  wood: {
    material: 'wood',
    maxHp: 56,
    density: 1.05,
    friction: 0.65,
    restitution: 0.1,
    scoreValue: 650,
  },
  stone: {
    material: 'stone',
    maxHp: 115,
    density: 2.1,
    friction: 0.72,
    restitution: 0.06,
    scoreValue: 900,
  },
  tnt: {
    material: 'tnt',
    maxHp: 18,
    density: 1.0,
    friction: 0.65,
    restitution: 0.08,
    scoreValue: 1500,
  },
};

export const PIG_SPECS: Record<PigType, PigSpec> = {
  minion: {
    type: 'minion',
    radius: 0.46,
    maxHp: 24,
    density: 0.9,
    scoreValue: 5000,
  },
  helmet: {
    type: 'helmet',
    radius: 0.52,
    maxHp: 46,
    density: 1.15,
    scoreValue: 6500,
  },
  king: {
    type: 'king',
    radius: 0.72,
    maxHp: 78,
    density: 1.35,
    scoreValue: 10000,
  },
};
