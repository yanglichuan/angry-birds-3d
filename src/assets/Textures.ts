import * as THREE from 'three';
import type { BlockMaterial } from '../game/types';

export interface MaterialKit {
  readonly wood: THREE.MeshStandardMaterial;
  readonly woodDamaged: THREE.MeshStandardMaterial;
  readonly glass: THREE.MeshPhysicalMaterial;
  readonly glassDamaged: THREE.MeshPhysicalMaterial;
  readonly stone: THREE.MeshStandardMaterial;
  readonly stoneDamaged: THREE.MeshStandardMaterial;
  readonly tnt: THREE.MeshStandardMaterial;
  readonly grassTop: THREE.MeshStandardMaterial;
  readonly soilSide: THREE.MeshStandardMaterial;
  readonly bark: THREE.MeshStandardMaterial;
  readonly textures: THREE.Texture[];
  dispose(): void;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to acquire 2D context for procedural texture.');
  return [canvas, ctx];
}

function finalizeTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function createWoodTexture(damaged: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, '#c88b43');
  grad.addColorStop(0.5, '#dfa458');
  grad.addColorStop(1, '#b97b36');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Grain fibers
  for (let y = 0; y < 256; y += 6) {
    ctx.strokeStyle = y % 12 === 0 ? 'rgba(92, 52, 16, 0.28)' : 'rgba(255, 224, 168, 0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(85, y + Math.sin(y * 0.1) * 4, 170, y - Math.cos(y * 0.09) * 4, 256, y);
    ctx.stroke();
  }

  // Plank bevel border & corner nail heads
  ctx.strokeStyle = '#6c3e16';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 246);
  ctx.strokeStyle = 'rgba(255, 232, 190, 0.35)';
  ctx.lineWidth = 3;
  ctx.strokeRect(12, 12, 232, 232);

  ctx.fillStyle = '#47301c';
  for (const [nx, ny] of [[24, 24], [232, 24], [24, 232], [232, 232]]) {
    ctx.beginPath();
    ctx.arc(nx, ny, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  if (damaged) {
    drawCracks(ctx, '#3b1e08', 4.5);
  }
  return finalizeTexture(canvas);
}

function createGlassTexture(damaged: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const grad = ctx.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, '#bcefff');
  grad.addColorStop(0.45, '#7cd8f7');
  grad.addColorStop(1, '#58b9e6');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Diagonal glossy ice sheen stripes
  ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.beginPath();
  ctx.moveTo(24, 0);
  ctx.lineTo(84, 0);
  ctx.lineTo(0, 84);
  ctx.lineTo(0, 24);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.beginPath();
  ctx.moveTo(116, 0);
  ctx.lineTo(156, 0);
  ctx.lineTo(0, 156);
  ctx.lineTo(0, 116);
  ctx.closePath();
  ctx.fill();

  // Frosted rim
  ctx.strokeStyle = 'rgba(230, 250, 255, 0.85)';
  ctx.lineWidth = 12;
  ctx.strokeRect(6, 6, 244, 244);

  if (damaged) {
    drawCracks(ctx, 'rgba(255, 255, 255, 0.92)', 4);
  }
  return finalizeTexture(canvas);
}

function createStoneTexture(damaged: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#8b959e';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle chiseled speckles (deterministic pattern)
  for (let i = 0; i < 420; i += 1) {
    const px = ((i * 73) % 248) + 4;
    const py = ((i * 137) % 248) + 4;
    const size = (i % 4) + 2;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(42, 48, 56, 0.22)' : 'rgba(224, 232, 238, 0.22)';
    ctx.fillRect(px, py, size, size);
  }

  // Ashlar chamfer border & horizontal mortar groove
  ctx.strokeStyle = '#535c66';
  ctx.lineWidth = 12;
  ctx.strokeRect(6, 6, 244, 244);
  ctx.strokeStyle = 'rgba(225, 234, 242, 0.35)';
  ctx.lineWidth = 4;
  ctx.strokeRect(14, 14, 228, 228);

  ctx.strokeStyle = '#5e6873';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(16, 128);
  ctx.lineTo(240, 128);
  ctx.stroke();

  if (damaged) {
    drawCracks(ctx, '#282e35', 5.5);
  }
  return finalizeTexture(canvas);
}

function createTntTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#c93326';
  ctx.fillRect(0, 0, 256, 256);

  // Horizontal crate slats
  ctx.fillStyle = 'rgba(72, 12, 8, 0.25)';
  for (let y = 32; y < 256; y += 38) {
    ctx.fillRect(0, y, 256, 5);
  }

  // Wooden frame
  ctx.strokeStyle = '#752318';
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, 234, 234);

  // Cream label band with hazard border
  ctx.fillStyle = '#f8e6b8';
  ctx.fillRect(22, 84, 212, 88);
  ctx.fillStyle = '#241b16';
  ctx.fillRect(22, 84, 212, 8);
  ctx.fillRect(22, 164, 212, 8);

  // Bold TNT stencil
  ctx.fillStyle = '#1f1612';
  ctx.font = '900 62px "Trebuchet MS", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TNT', 128, 130);

  return finalizeTexture(canvas);
}

function createGrassTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#5aa83c';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 600; i += 1) {
    const px = (i * 59) % 256;
    const py = (i * 113) % 256;
    const h = 6 + (i % 9);
    ctx.fillStyle = i % 3 === 0 ? '#6fc248' : i % 3 === 1 ? '#48912f' : '#80cf53';
    ctx.fillRect(px, py, 3, h);
  }
  return finalizeTexture(canvas, 18, 4);
}

function createSoilTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#4f9934');
  grad.addColorStop(0.16, '#4f9934');
  grad.addColorStop(0.22, '#7d5230');
  grad.addColorStop(1, '#54351d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Pebbles in soil cross-section
  for (let i = 0; i < 65; i += 1) {
    const px = (i * 83) % 244 + 6;
    const py = 70 + ((i * 97) % 175);
    const r = 4 + (i % 8);
    ctx.fillStyle = i % 2 === 0 ? '#6a4427' : '#8f633e';
    ctx.beginPath();
    ctx.ellipse(px, py, r * 1.3, r * 0.85, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTexture(canvas, 12, 1);
}

function createBarkTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 256);
  ctx.fillStyle = '#6c4223';
  ctx.fillRect(0, 0, 128, 256);
  for (let x = 0; x < 128; x += 8) {
    ctx.fillStyle = x % 16 === 0 ? '#543118' : '#7f512e';
    ctx.fillRect(x, 0, 4, 256);
  }
  return finalizeTexture(canvas, 1, 2);
}

function drawCracks(ctx: CanvasRenderingContext2D, color: string, width: number): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(46, 32);
  ctx.lineTo(106, 98);
  ctx.lineTo(148, 128);
  ctx.lineTo(212, 206);
  ctx.moveTo(106, 98);
  ctx.lineTo(74, 174);
  ctx.moveTo(148, 128);
  ctx.lineTo(194, 78);
  ctx.stroke();
}

export function createMaterialKit(): MaterialKit {
  const woodTex = createWoodTexture(false);
  const woodDamagedTex = createWoodTexture(true);
  const glassTex = createGlassTexture(false);
  const glassDamagedTex = createGlassTexture(true);
  const stoneTex = createStoneTexture(false);
  const stoneDamagedTex = createStoneTexture(true);
  const tntTex = createTntTexture();
  const grassTex = createGrassTexture();
  const soilTex = createSoilTexture();
  const barkTex = createBarkTexture();

  const textures: THREE.Texture[] = [
    woodTex,
    woodDamagedTex,
    glassTex,
    glassDamagedTex,
    stoneTex,
    stoneDamagedTex,
    tntTex,
    grassTex,
    soilTex,
    barkTex,
  ];

  const wood = new THREE.MeshStandardMaterial({
    map: woodTex,
    roughness: 0.72,
    metalness: 0.04,
    emissive: new THREE.Color('#ffaa44'),
    emissiveIntensity: 0,
  });

  const woodDamaged = new THREE.MeshStandardMaterial({
    map: woodDamagedTex,
    roughness: 0.82,
    metalness: 0.03,
    emissive: new THREE.Color('#ffaa44'),
    emissiveIntensity: 0,
  });

  const glass = new THREE.MeshPhysicalMaterial({
    map: glassTex,
    color: '#c8f4ff',
    roughness: 0.14,
    metalness: 0.05,
    transmission: 0.35,
    transparent: true,
    opacity: 0.86,
    reflectivity: 0.85,
    emissive: new THREE.Color('#7ce8ff'),
    emissiveIntensity: 0,
  });

  const glassDamaged = new THREE.MeshPhysicalMaterial({
    map: glassDamagedTex,
    color: '#d8f8ff',
    roughness: 0.25,
    metalness: 0.04,
    transparent: true,
    opacity: 0.78,
    emissive: new THREE.Color('#7ce8ff'),
    emissiveIntensity: 0,
  });

  const stone = new THREE.MeshStandardMaterial({
    map: stoneTex,
    roughness: 0.86,
    metalness: 0.08,
    emissive: new THREE.Color('#d8e6f2'),
    emissiveIntensity: 0,
  });

  const stoneDamaged = new THREE.MeshStandardMaterial({
    map: stoneDamagedTex,
    roughness: 0.92,
    metalness: 0.06,
    emissive: new THREE.Color('#d8e6f2'),
    emissiveIntensity: 0,
  });

  const tnt = new THREE.MeshStandardMaterial({
    map: tntTex,
    roughness: 0.62,
    metalness: 0.06,
    emissive: new THREE.Color('#ff5522'),
    emissiveIntensity: 0.08,
  });

  const grassTop = new THREE.MeshStandardMaterial({
    map: grassTex,
    roughness: 0.88,
    metalness: 0.02,
  });

  const soilSide = new THREE.MeshStandardMaterial({
    map: soilTex,
    roughness: 0.94,
    metalness: 0.01,
  });

  const bark = new THREE.MeshStandardMaterial({
    map: barkTex,
    roughness: 0.85,
    metalness: 0.03,
  });

  return {
    wood,
    woodDamaged,
    glass,
    glassDamaged,
    stone,
    stoneDamaged,
    tnt,
    grassTop,
    soilSide,
    bark,
    textures,
    dispose() {
      for (const tex of textures) tex.dispose();
      wood.dispose();
      woodDamaged.dispose();
      glass.dispose();
      glassDamaged.dispose();
      stone.dispose();
      stoneDamaged.dispose();
      tnt.dispose();
      grassTop.dispose();
      soilSide.dispose();
      bark.dispose();
    },
  };
}

export function getBlockMaterial(
  kit: MaterialKit,
  type: BlockMaterial,
  damaged: boolean,
): THREE.Material {
  if (type === 'wood') return damaged ? kit.woodDamaged : kit.wood;
  if (type === 'glass') return damaged ? kit.glassDamaged : kit.glass;
  if (type === 'stone') return damaged ? kit.stoneDamaged : kit.stone;
  return kit.tnt;
}
