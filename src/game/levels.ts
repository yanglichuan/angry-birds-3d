import type { LevelDefinition } from './types';

/**
 * Three hand-crafted, non-overlapping physics fortresses.
 * Ground sits at y = 0; every block center y is computed from exact stacked heights
 * so structures settle cleanly with zero initial interpenetration.
 */
export const LEVELS: readonly LevelDefinition[] = [
  {
    id: 1,
    name: 'Sunlit Outpost',
    subtitle: 'Aim for the central TNT crate to collapse the timber arch.',
    birds: ['red', 'chuck', 'red', 'bomb'],
    starThresholds: [18000, 30000, 40000],
    blocks: [
      // Left timber pillar & glass window
      { x: 6.4, y: 1.1, width: 0.46, height: 2.2, material: 'wood' },
      { x: 9.2, y: 1.1, width: 0.46, height: 2.2, material: 'wood' },
      { x: 7.8, y: 2.42, width: 3.5, height: 0.42, material: 'wood' },
      // Central TNT tucked under the arch
      { x: 7.8, y: 0.56, width: 1.08, height: 1.08, material: 'tnt' },
      // Right twin chamber
      { x: 11.4, y: 1.1, width: 0.46, height: 2.2, material: 'glass' },
      { x: 14.2, y: 1.1, width: 0.46, height: 2.2, material: 'wood' },
      { x: 12.8, y: 2.42, width: 3.5, height: 0.42, material: 'wood' },
      // Upper lookout tower spanning the bridge
      { x: 9.2, y: 3.64, width: 0.44, height: 2.0, material: 'glass' },
      { x: 11.4, y: 3.64, width: 0.44, height: 2.0, material: 'glass' },
      { x: 10.3, y: 4.85, width: 3.1, height: 0.4, material: 'wood' },
      // Decorative stone parapet on left & right wings
      { x: 6.4, y: 3.15, width: 0.5, height: 1.0, material: 'stone' },
      { x: 14.2, y: 3.15, width: 0.5, height: 1.0, material: 'stone' },
    ],
    pigs: [
      { x: 12.8, y: 0.48, type: 'minion' },
      { x: 10.3, y: 0.48, type: 'minion' },
      { x: 10.3, y: 3.12, type: 'minion' },
    ],
  },
  {
    id: 2,
    name: 'Twin Watchtowers',
    subtitle: 'Split Blues through the glass skywalk, then blast the stone base.',
    birds: ['blues', 'chuck', 'bomb', 'red', 'chuck'],
    starThresholds: [26000, 42000, 56000],
    blocks: [
      // West stone-and-wood tower
      { x: 5.8, y: 1.2, width: 0.54, height: 2.4, material: 'stone' },
      { x: 8.6, y: 1.2, width: 0.54, height: 2.4, material: 'stone' },
      { x: 7.2, y: 2.62, width: 3.5, height: 0.42, material: 'wood' },
      { x: 6.0, y: 3.84, width: 0.44, height: 2.0, material: 'wood' },
      { x: 8.4, y: 3.84, width: 0.44, height: 2.0, material: 'wood' },
      { x: 7.2, y: 5.05, width: 3.2, height: 0.4, material: 'wood' },
      // Center glass skybridge & TNT
      { x: 10.4, y: 0.56, width: 1.08, height: 1.08, material: 'tnt' },
      { x: 10.4, y: 2.62, width: 2.8, height: 0.36, material: 'glass' },
      { x: 9.6, y: 3.7, width: 0.38, height: 1.75, material: 'glass' },
      { x: 11.2, y: 3.7, width: 0.38, height: 1.75, material: 'glass' },
      { x: 10.4, y: 4.78, width: 2.5, height: 0.36, material: 'glass' },
      // East tower
      { x: 12.2, y: 1.2, width: 0.54, height: 2.4, material: 'wood' },
      { x: 15.0, y: 1.2, width: 0.54, height: 2.4, material: 'stone' },
      { x: 13.6, y: 2.62, width: 3.5, height: 0.42, material: 'wood' },
      { x: 12.4, y: 3.84, width: 0.44, height: 2.0, material: 'glass' },
      { x: 14.8, y: 3.84, width: 0.44, height: 2.0, material: 'wood' },
      { x: 13.6, y: 5.05, width: 3.2, height: 0.4, material: 'stone' },
      { x: 13.6, y: 3.38, width: 1.04, height: 1.04, material: 'tnt' },
    ],
    pigs: [
      { x: 7.2, y: 0.5, type: 'minion' },
      { x: 7.2, y: 3.35, type: 'helmet' },
      { x: 10.4, y: 3.28, type: 'minion' },
      { x: 13.6, y: 0.5, type: 'minion' },
    ],
  },
  {
    id: 3,
    name: "King Pig's Citadel",
    subtitle: 'Breach the outer stone bastion and topple King Pig in his throne room.',
    birds: ['chuck', 'blues', 'bomb', 'bomb', 'red'],
    starThresholds: [35000, 52000, 68000],
    blocks: [
      // Outer stone shield wall
      { x: 5.2, y: 1.2, width: 0.58, height: 2.4, material: 'stone' },
      { x: 5.2, y: 2.95, width: 0.54, height: 1.05, material: 'wood' },
      // Inner left bastion
      { x: 7.2, y: 1.2, width: 0.52, height: 2.4, material: 'stone' },
      { x: 10.0, y: 1.2, width: 0.52, height: 2.4, material: 'stone' },
      { x: 8.6, y: 2.62, width: 3.5, height: 0.44, material: 'stone' },
      { x: 8.6, y: 0.56, width: 1.08, height: 1.08, material: 'tnt' },
      // Central throne hall (King Pig inside!)
      { x: 13.6, y: 1.2, width: 0.54, height: 2.4, material: 'stone' },
      { x: 11.8, y: 2.62, width: 3.0, height: 0.44, material: 'wood' },
      // Second floor over throne hall
      { x: 7.6, y: 3.86, width: 0.44, height: 2.0, material: 'wood' },
      { x: 10.2, y: 3.86, width: 0.44, height: 2.0, material: 'glass' },
      { x: 13.4, y: 3.86, width: 0.44, height: 2.0, material: 'wood' },
      { x: 8.9, y: 5.08, width: 3.2, height: 0.42, material: 'wood' },
      { x: 11.8, y: 5.08, width: 3.6, height: 0.42, material: 'wood' },
      // Royal spire
      { x: 10.5, y: 6.2, width: 0.4, height: 1.8, material: 'glass' },
      { x: 13.1, y: 6.2, width: 0.4, height: 1.8, material: 'glass' },
      { x: 11.8, y: 7.3, width: 3.2, height: 0.38, material: 'stone' },
      // East guardhouse
      { x: 16.4, y: 1.2, width: 0.52, height: 2.4, material: 'wood' },
      { x: 15.0, y: 2.62, width: 3.2, height: 0.42, material: 'wood' },
      { x: 15.0, y: 3.38, width: 1.04, height: 1.04, material: 'tnt' },
    ],
    pigs: [
      { x: 11.8, y: 0.74, type: 'king' },
      { x: 8.9, y: 3.38, type: 'helmet' },
      { x: 11.8, y: 3.38, type: 'helmet' },
      { x: 15.0, y: 0.5, type: 'minion' },
      { x: 11.8, y: 5.78, type: 'minion' },
    ],
  },
];
