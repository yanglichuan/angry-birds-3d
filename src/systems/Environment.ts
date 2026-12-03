import * as THREE from 'three';
import type { MaterialKit } from '../assets/Textures';

export interface ScenicEnvironment {
  readonly group: THREE.Group;
  update(delta: number, reducedMotion: boolean): void;
  dispose(): void;
}

/**
 * Builds the layered sunlit alpine valley using InstancedMesh batching for repeated props
 * (pine trees, pasture fence, boulders, wildflowers) so draw calls stay well within
 * desktop (<= 300) and mobile (<= 150) budgets.
 */
export function createScenicEnvironment(
  materials: MaterialKit,
  rng: () => number,
): ScenicEnvironment {
  const group = new THREE.Group();
  const clouds: THREE.Group[] = [];
  const disposableGeometries: THREE.BufferGeometry[] = [];
  const disposableMaterials: THREE.Material[] = [];
  const dummy = new THREE.Object3D();

  // 1. Procedural gradient sky dome
  const skyGeo = new THREE.SphereGeometry(135, 28, 18);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color('#2b86d6') },
      uMidColor: { value: new THREE.Color('#7ec8f2') },
      uHorizonColor: { value: new THREE.Color('#fff2cc') },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      varying vec3 vWorldPos;
      void main() {
        float h = clamp(normalize(vWorldPos + vec3(0.0001)).y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
        col = mix(col, uTopColor, smoothstep(0.24, 0.85, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  group.add(new THREE.Mesh(skyGeo, skyMat));
  disposableGeometries.push(skyGeo);
  disposableMaterials.push(skyMat);

  // Warm stylized sun disc
  const sunGeo = new THREE.SphereGeometry(5.2, 16, 12);
  const sunMat = new THREE.MeshBasicMaterial({ color: '#fff7c2', fog: false });
  const sunDisc = new THREE.Mesh(sunGeo, sunMat);
  sunDisc.position.set(-48, 36, -78);
  group.add(sunDisc);
  disposableGeometries.push(sunGeo);
  disposableMaterials.push(sunMat);

  // 2. Deep ground slab (thick enough so no sky ever peeks beneath on tall mobile viewports)
  const groundGeo = new THREE.BoxGeometry(118, 22, 16);
  const groundMaterials = [
    materials.soilSide,
    materials.soilSide,
    materials.grassTop,
    materials.soilSide,
    materials.soilSide,
    materials.soilSide,
  ];
  const ground = new THREE.Mesh(groundGeo, groundMaterials);
  ground.position.set(4, -11, 0);
  ground.receiveShadow = true;
  group.add(ground);
  disposableGeometries.push(groundGeo);

  // Stone courtyard pad beneath the fortress
  const padGeo = new THREE.BoxGeometry(18, 0.16, 4.4);
  const padMat = new THREE.MeshStandardMaterial({ color: '#a8b09c', roughness: 0.9, metalness: 0.03 });
  const fortressPad = new THREE.Mesh(padGeo, padMat);
  fortressPad.position.set(11.4, 0.02, 0);
  fortressPad.receiveShadow = true;
  group.add(fortressPad);
  disposableGeometries.push(padGeo);
  disposableMaterials.push(padMat);

  // 3. Rolling midground & background hills
  const hillConfigs = [
    { x: -24, y: -3.4, z: -17, rx: 19, ry: 8.2, rz: 10, color: '#4da33b' },
    { x: 2, y: -3.8, z: -20, rx: 24, ry: 9.4, rz: 11, color: '#58b043' },
    { x: 28, y: -3.2, z: -18, rx: 20, ry: 8.8, rz: 10, color: '#459636' },
    { x: -12, y: -5.8, z: -40, rx: 36, ry: 18, rz: 16, color: '#5c9d7d' },
    { x: 22, y: -6.0, z: -44, rx: 38, ry: 20, rz: 18, color: '#528f78' },
  ];
  const sphereGeo = new THREE.SphereGeometry(1, 18, 12);
  disposableGeometries.push(sphereGeo);
  for (const cfg of hillConfigs) {
    const hillMat = new THREE.MeshStandardMaterial({ color: cfg.color, roughness: 0.92, metalness: 0.02 });
    const hill = new THREE.Mesh(sphereGeo, hillMat);
    hill.position.set(cfg.x, cfg.y, cfg.z);
    hill.scale.set(cfg.rx, cfg.ry, cfg.rz);
    hill.receiveShadow = true;
    group.add(hill);
    disposableMaterials.push(hillMat);
  }

  // 4. Instanced pine trees (all cleanly grounded in front of the midground hills)
  const treeSpots = [
    [-21, -5.6, 1.2], [-18.2, -6.5, 1.4], [-15.2, -5.8, 1.05],
    [-8.4, -6.4, 1.25], [-3.2, -6.0, 1.15], [2.4, -6.2, 1.22],
    [19.5, -5.8, 1.3], [22.8, -6.6, 1.45], [25.6, -5.4, 1.1],
    [-22.5, 4.8, 0.95], [24.2, 4.5, 1.05],
  ];
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 1.5, 8);
  const coneGeo = new THREE.ConeGeometry(1.15, 2.2, 9);
  const pineLeafMat = new THREE.MeshStandardMaterial({ color: '#348338', roughness: 0.82 });
  disposableGeometries.push(trunkGeo, coneGeo);
  disposableMaterials.push(pineLeafMat);

  const trunkInst = new THREE.InstancedMesh(trunkGeo, materials.bark, treeSpots.length);
  const coneInst = new THREE.InstancedMesh(coneGeo, pineLeafMat, treeSpots.length * 3);
  coneInst.receiveShadow = true;

  let coneIdx = 0;
  treeSpots.forEach(([tx, tz, scale], i) => {
    dummy.position.set(tx, 0.75 * scale, tz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    for (let layer = 0; layer < 3; layer += 1) {
      const layerScale = scale * (1 - layer * 0.22);
      dummy.position.set(tx, (1.9 + layer * 1.05) * scale, tz);
      dummy.scale.setScalar(layerScale);
      dummy.updateMatrix();
      coneInst.setMatrixAt(coneIdx, dummy.matrix);
      coneIdx += 1;
    }
  });
  group.add(trunkInst, coneInst);

  // 5. Instanced wooden pasture fence
  const fenceX: number[] = [];
  for (let x = -18; x <= 22; x += 2.6) fenceX.push(x);

  const postGeo = new THREE.BoxGeometry(0.18, 1.15, 0.18);
  const railGeo = new THREE.BoxGeometry(2.6, 0.14, 0.1);
  const fenceMat = new THREE.MeshStandardMaterial({ color: '#9c6b3b', roughness: 0.85 });
  disposableGeometries.push(postGeo, railGeo);
  disposableMaterials.push(fenceMat);

  const postInst = new THREE.InstancedMesh(postGeo, fenceMat, fenceX.length);
  const railInst = new THREE.InstancedMesh(railGeo, fenceMat, (fenceX.length - 1) * 2);

  let railIdx = 0;
  fenceX.forEach((x, idx) => {
    dummy.position.set(x, 0.56, -4.1);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    postInst.setMatrixAt(idx, dummy.matrix);

    if (idx < fenceX.length - 1) {
      for (const ry of [0.42, 0.84]) {
        dummy.position.set(x + 1.3, ry, -4.08);
        dummy.updateMatrix();
        railInst.setMatrixAt(railIdx, dummy.matrix);
        railIdx += 1;
      }
    }
  });
  group.add(postInst, railInst);

  // 6. Instanced foreground boulders & wildflowers
  const rockGeo = new THREE.DodecahedronGeometry(0.45, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: '#7d858c', roughness: 0.9 });
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, 10);
  disposableGeometries.push(rockGeo);
  disposableMaterials.push(rockMat);

  for (let i = 0; i < 10; i += 1) {
    const rx = -19 + i * 4.4 + (rng() - 0.5) * 1.4;
    const rz = i % 2 === 0 ? 3.2 + rng() * 1.5 : -3.1 - rng() * 0.7;
    dummy.position.set(rx, 0.18, rz);
    dummy.rotation.set(0, rng() * Math.PI, 0);
    dummy.scale.set(1 + rng() * 0.6, 0.65 + rng() * 0.35, 0.9 + rng() * 0.5);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
  }
  group.add(rockInst);

  const flowerGeo = new THREE.SphereGeometry(0.11, 7, 6);
  const flowerMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 });
  const flowerInst = new THREE.InstancedMesh(flowerGeo, flowerMat, 26);
  const flowerPalette = [new THREE.Color('#ffd447'), new THREE.Color('#ff6b7a'), new THREE.Color('#ffffff')];
  disposableGeometries.push(flowerGeo);
  disposableMaterials.push(flowerMat);

  for (let i = 0; i < 26; i += 1) {
    dummy.position.set(-18 + rng() * 40, 0.1, (rng() > 0.5 ? 1 : -1) * (2.3 + rng() * 2.8));
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    flowerInst.setMatrixAt(i, dummy.matrix);
    flowerInst.setColorAt(i, flowerPalette[i % flowerPalette.length]);
  }
  group.add(flowerInst);

  // 7. Drifting 3D clouds
  const cloudMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.95,
    metalness: 0,
    emissive: '#e6f4ff',
    emissiveIntensity: 0.14,
  });
  disposableMaterials.push(cloudMat);

  for (let i = 0; i < 6; i += 1) {
    const cloud = new THREE.Group();
    const puffs = [
      [0, 0, 0, 1.5],
      [1.3, -0.15, 0.1, 1.15],
      [-1.25, -0.2, -0.1, 1.1],
      [0.55, 0.45, -0.15, 1.05],
    ];
    for (const [px, py, pz, pr] of puffs) {
      const puff = new THREE.Mesh(sphereGeo, cloudMat);
      puff.position.set(px, py, pz);
      puff.scale.set(pr * 1.15, pr * 0.8, pr * 0.9);
      cloud.add(puff);
    }
    cloud.position.set(-34 + i * 14, 12.5 + (i % 3) * 2.2, -20 - (i % 3) * 8);
    cloud.scale.setScalar(1.15 + (i % 3) * 0.25);
    cloud.userData.speed = 0.35 + (i % 3) * 0.15;
    group.add(cloud);
    clouds.push(cloud);
  }

  return {
    group,
    update(delta: number, reducedMotion: boolean) {
      if (reducedMotion) return;
      for (const cloud of clouds) {
        cloud.position.x += (cloud.userData.speed as number) * delta;
        if (cloud.position.x > 52) {
          cloud.position.x = -52;
        }
      }
    },
    dispose() {
      for (const g of disposableGeometries) g.dispose();
      for (const m of disposableMaterials) m.dispose();
    },
  };
}
