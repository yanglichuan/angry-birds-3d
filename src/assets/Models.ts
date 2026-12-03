import * as THREE from 'three';
import {
  BIRD_SPECS,
  PIG_SPECS,
  SLINGSHOT_ORIGIN,
  type BirdType,
  type PigType,
} from '../game/types';
import type { MaterialKit } from './Textures';

export interface SlingshotVisual {
  readonly group: THREE.Group;
  readonly leftBand: THREE.Mesh;
  readonly rightBand: THREE.Mesh;
  readonly pouch: THREE.Mesh;
  updatePull(pouchWorldPos: THREE.Vector3): void;
}

export interface PigVisual {
  readonly group: THREE.Group;
  readonly bodyMaterial: THREE.MeshStandardMaterial;
  setDamaged(damaged: boolean): void;
}

const WHITE_MAT = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, metalness: 0.02 });
const PUPIL_MAT = new THREE.MeshStandardMaterial({ color: '#14161a', roughness: 0.2, metalness: 0.1 });
const BEAK_MAT = new THREE.MeshStandardMaterial({ color: '#f5a623', roughness: 0.42, metalness: 0.05 });
const BROW_MAT = new THREE.MeshStandardMaterial({ color: '#1d1614', roughness: 0.7 });
const TAIL_MAT = new THREE.MeshStandardMaterial({ color: '#1b1d24', roughness: 0.72 });
const CREAM_MAT = new THREE.MeshStandardMaterial({ color: '#f2e0c4', roughness: 0.7 });

/**
 * Builds a stylized, expressive 3D bird facing +X (toward the fortress).
 */
export function createBirdMesh(type: BirdType): THREE.Group {
  const spec = BIRD_SPECS[type];
  const r = spec.radius;
  const root = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: spec.color,
    roughness: type === 'bomb' ? 0.55 : 0.44,
    metalness: type === 'bomb' ? 0.18 : 0.04,
    emissive: new THREE.Color(type === 'bomb' ? '#ff5511' : spec.color),
    emissiveIntensity: 0,
  });

  if (type === 'chuck') {
    // Sleek triangular-cone aerodynamic body
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r * 1.08, r * 2.15, 16), bodyMat);
    cone.rotation.z = -0.15;
    cone.castShadow = true;
    cone.receiveShadow = true;
    root.add(cone);
  } else {
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(r, 22, 18), bodyMat);
    sphere.scale.set(1.06, 0.98, 0.96);
    sphere.castShadow = true;
    sphere.receiveShadow = true;
    root.add(sphere);
  }

  // Belly patch
  const belly = new THREE.Mesh(
    new THREE.SphereGeometry(r * 0.76, 16, 12),
    type === 'bomb' ? new THREE.MeshStandardMaterial({ color: '#585c68', roughness: 0.6 }) : CREAM_MAT,
  );
  belly.position.set(r * 0.24, -r * 0.3, 0);
  belly.scale.set(0.85, 0.75, 0.92);
  root.add(belly);

  // Expressive eyes facing +X and slightly +Z toward camera
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(r * 0.24, 12, 10), WHITE_MAT);
    eye.position.set(r * 0.68, r * 0.16, side * r * 0.26);
    root.add(eye);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(r * 0.11, 10, 8), PUPIL_MAT);
    pupil.position.set(r * 0.87, r * 0.16, side * r * 0.27);
    root.add(pupil);

    // Furrowed angry eyebrow
    const brow = new THREE.Mesh(
      new THREE.BoxGeometry(r * 0.16, r * 0.12, r * 0.44),
      type === 'bomb' ? new THREE.MeshStandardMaterial({ color: '#a82c22', roughness: 0.5 }) : BROW_MAT,
    );
    brow.position.set(r * 0.78, r * 0.36, side * r * 0.24);
    brow.rotation.x = side * 0.34;
    brow.rotation.y = -side * 0.22;
    root.add(brow);
  }

  // Hooked two-part beak
  const upperBeak = new THREE.Mesh(new THREE.ConeGeometry(r * 0.24, r * 0.52, 8), BEAK_MAT);
  upperBeak.rotation.z = -Math.PI * 0.52;
  upperBeak.position.set(r * 1.04, -r * 0.04, 0);
  upperBeak.castShadow = true;
  root.add(upperBeak);

  const lowerBeak = new THREE.Mesh(new THREE.ConeGeometry(r * 0.17, r * 0.34, 8), BEAK_MAT);
  lowerBeak.rotation.z = -Math.PI * 0.44;
  lowerBeak.position.set(r * 0.94, -r * 0.2, 0);
  root.add(lowerBeak);

  // Crest / Fuse
  if (type === 'bomb') {
    const fuseBase = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.12, r * 0.18, r * 0.24, 10), TAIL_MAT);
    fuseBase.position.set(0, r * 0.98, 0);
    root.add(fuseBase);

    const fuseCord = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.05, r * 0.06, r * 0.45, 8),
      new THREE.MeshStandardMaterial({ color: '#c9a66b', roughness: 0.9 }),
    );
    fuseCord.position.set(-r * 0.08, r * 1.24, 0);
    fuseCord.rotation.z = 0.35;
    root.add(fuseCord);

    const spark = new THREE.Mesh(
      new THREE.OctahedronGeometry(r * 0.16, 0),
      new THREE.MeshStandardMaterial({
        color: '#fff08a',
        emissive: '#ff6a00',
        emissiveIntensity: 2.2,
        roughness: 0.2,
      }),
    );
    spark.name = 'bomb-spark';
    spark.position.set(-r * 0.16, r * 1.46, 0);
    root.add(spark);
  } else {
    const crestCount = type === 'blues' ? 3 : 2;
    for (let i = 0; i < crestCount; i += 1) {
      const feather = new THREE.Mesh(new THREE.ConeGeometry(r * 0.14, r * 0.48, 8), bodyMat);
      feather.position.set(-r * 0.1 - i * r * 0.14, r * 0.98 - i * r * 0.05, 0);
      feather.rotation.z = 0.42 + i * 0.24;
      feather.castShadow = true;
      root.add(feather);
    }
  }

  // Tail feathers
  for (let i = -1; i <= 1; i += 1) {
    const tail = new THREE.Mesh(new THREE.BoxGeometry(r * 0.42, r * 0.1, r * 0.12), TAIL_MAT);
    tail.position.set(-r * 1.02, i * r * 0.12, 0);
    tail.rotation.z = i * 0.28;
    root.add(tail);
  }

  root.userData.bodyMaterial = bodyMat;
  return root;
}

/**
 * Builds a stylized 3D pig (Minion, Helmet, or King Pig) with expressive snout & bruised cue.
 */
export function createPigMesh(type: PigType): PigVisual {
  const spec = PIG_SPECS[type];
  const r = spec.radius;
  const root = new THREE.Group();

  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: '#6ec438',
    roughness: 0.48,
    metalness: 0.04,
    emissive: new THREE.Color('#b8ff6b'),
    emissiveIntensity: 0,
  });

  const body = new THREE.Mesh(new THREE.SphereGeometry(r, 22, 18), bodyMaterial);
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);

  // Snout facing slightly toward camera (+Z) and left (-X)
  const snoutMat = new THREE.MeshStandardMaterial({ color: '#9be05a', roughness: 0.42 });
  const snout = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.34, r * 0.38, r * 0.28, 16), snoutMat);
  snout.rotation.x = Math.PI * 0.5;
  snout.position.set(-r * 0.12, -r * 0.06, r * 0.86);
  snout.scale.set(1.18, 1, 0.88);
  root.add(snout);

  const nostrilMat = new THREE.MeshStandardMaterial({ color: '#274d14', roughness: 0.6 });
  for (const side of [-1, 1]) {
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(r * 0.09, 8, 8), nostrilMat);
    nostril.position.set(-r * 0.12 + side * r * 0.15, -r * 0.04, r * 0.99);
    root.add(nostril);

    // Googly eyes
    const eye = new THREE.Mesh(new THREE.SphereGeometry(r * 0.22, 12, 10), WHITE_MAT);
    eye.position.set(-r * 0.12 + side * r * 0.42, r * 0.14, r * 0.72);
    root.add(eye);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(r * 0.09, 8, 8), PUPIL_MAT);
    pupil.position.set(-r * 0.12 + side * r * 0.44, r * 0.14, r * 0.92);
    root.add(pupil);

    // Round pig ears
    const ear = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.18, r * 0.16, r * 0.14, 12), bodyMaterial);
    ear.rotation.x = Math.PI * 0.5;
    ear.position.set(side * r * 0.56, r * 0.78, 0);
    root.add(ear);
  }

  // Helmet Pig armor
  if (type === 'helmet') {
    const helmetMat = new THREE.MeshStandardMaterial({
      color: '#6b7785',
      roughness: 0.38,
      metalness: 0.65,
    });
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(r * 1.07, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
      helmetMat,
    );
    helmet.position.y = r * 0.08;
    helmet.castShadow = true;
    root.add(helmet);

    const brim = new THREE.Mesh(new THREE.TorusGeometry(r * 1.05, r * 0.08, 8, 24), helmetMat);
    brim.rotation.x = Math.PI * 0.5;
    brim.position.y = r * 0.14;
    root.add(brim);
  }

  // King Pig royal golden crown
  if (type === 'king') {
    const goldMat = new THREE.MeshStandardMaterial({
      color: '#f7c52b',
      roughness: 0.24,
      metalness: 0.82,
      emissive: '#5a3b00',
      emissiveIntensity: 0.15,
    });
    const crownBand = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.56, r * 0.48, r * 0.36, 14), goldMat);
    crownBand.position.y = r * 1.04;
    crownBand.castShadow = true;
    root.add(crownBand);

    const gemMat = new THREE.MeshStandardMaterial({
      color: '#e62e4d',
      roughness: 0.15,
      metalness: 0.2,
      emissive: '#a80f28',
      emissiveIntensity: 0.45,
    });
    for (let i = 0; i < 5; i += 1) {
      const angle = (i / 5) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(r * 0.14, r * 0.34, 6), goldMat);
      spike.position.set(Math.cos(angle) * r * 0.46, r * 1.32, Math.sin(angle) * r * 0.46);
      root.add(spike);

      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(r * 0.09, 0), gemMat);
      gem.position.set(Math.cos(angle) * r * 0.53, r * 1.06, Math.sin(angle) * r * 0.53);
      root.add(gem);
    }
  }

  return {
    group: root,
    bodyMaterial,
    setDamaged(damaged: boolean) {
      bodyMaterial.color.set(damaged ? '#91c94c' : '#6ec438');
      if (damaged) {
        bodyMaterial.emissive.set('#668822');
        bodyMaterial.emissiveIntensity = 0.25;
      }
    },
  };
}

/**
 * Builds the iconic 3D wooden Y-fork slingshot with animated dual elastic bands & leather pouch.
 */
export function createSlingshot(materials: MaterialKit): SlingshotVisual {
  const group = new THREE.Group();
  group.position.set(SLINGSHOT_ORIGIN.x, 0, SLINGSHOT_ORIGIN.z);

  // Grassy launch mound
  const mound = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.2, 0.55, 18), materials.grassTop);
  mound.position.y = 0.27;
  mound.receiveShadow = true;
  group.add(mound);

  // Wooden main stem
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 1.55, 12), materials.bark);
  stem.position.y = 1.02;
  stem.castShadow = true;
  stem.receiveShadow = true;
  group.add(stem);

  // Iron binding collar
  const collarMat = new THREE.MeshStandardMaterial({ color: '#454c54', roughness: 0.42, metalness: 0.72 });
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.2, 14), collarMat);
  collar.position.y = 1.55;
  group.add(collar);

  // Front & back wooden fork arms (spaced along Z so bird flies cleanly between them)
  const leftAnchorLocal = new THREE.Vector3(0, SLINGSHOT_ORIGIN.y, -0.58);
  const rightAnchorLocal = new THREE.Vector3(0, SLINGSHOT_ORIGIN.y, 0.58);

  for (const side of [-1, 1]) {
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.21, 1.28, 12), materials.bark);
    fork.position.set(0, 2.04, side * 0.35);
    fork.rotation.x = side * 0.48;
    fork.castShadow = true;
    fork.receiveShadow = true;
    group.add(fork);

    const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.045, 8, 14), collarMat);
    wrap.position.set(0, SLINGSHOT_ORIGIN.y - 0.04, side * 0.56);
    wrap.rotation.x = Math.PI * 0.5;
    group.add(wrap);
  }

  // Elastic rubber bands
  const bandMat = new THREE.MeshStandardMaterial({ color: '#3b2016', roughness: 0.65, metalness: 0.05 });
  const bandGeom = new THREE.CylinderGeometry(0.065, 0.065, 1, 8);
  const leftBand = new THREE.Mesh(bandGeom, bandMat);
  const rightBand = new THREE.Mesh(bandGeom, bandMat);
  leftBand.castShadow = true;
  rightBand.castShadow = true;
  group.add(leftBand, rightBand);

  // Leather pouch
  const pouch = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.42, 0.58),
    new THREE.MeshStandardMaterial({ color: '#4d2b18', roughness: 0.78 }),
  );
  pouch.castShadow = true;
  group.add(pouch);

  const upAxis = new THREE.Vector3(0, 1, 0);
  const localTarget = new THREE.Vector3();
  const deltaVec = new THREE.Vector3();

  const positionBand = (band: THREE.Mesh, anchor: THREE.Vector3, target: THREE.Vector3): void => {
    deltaVec.subVectors(target, anchor);
    const length = Math.max(0.05, deltaVec.length());
    band.position.copy(anchor).addScaledVector(deltaVec, 0.5);
    band.scale.set(1, length, 1);
    band.quaternion.setFromUnitVectors(upAxis, deltaVec.normalize());
  };

  const updatePull = (pouchWorldPos: THREE.Vector3): void => {
    localTarget.set(
      pouchWorldPos.x - SLINGSHOT_ORIGIN.x,
      pouchWorldPos.y,
      pouchWorldPos.z - SLINGSHOT_ORIGIN.z,
    );
    pouch.position.copy(localTarget);
    const pullDirX = -localTarget.x;
    const pullDirY = SLINGSHOT_ORIGIN.y - localTarget.y;
    pouch.rotation.z = Math.atan2(pullDirY, Math.max(0.1, pullDirX));
    positionBand(leftBand, leftAnchorLocal, localTarget);
    positionBand(rightBand, rightAnchorLocal, localTarget);
  };

  updatePull(new THREE.Vector3(SLINGSHOT_ORIGIN.x, SLINGSHOT_ORIGIN.y, SLINGSHOT_ORIGIN.z));

  return { group, leftBand, rightBand, pouch, updatePull };
}
