import type { Session } from '../src/mcp/session.js';

export const SANTORINI_LAYERS: { layer: string; seed: number; script: string }[] = [
  {
    layer: 'courtyard',
    seed: 101,
    script: `
      // Cycladic coastal limestone & warm sandstone courtyard palette
      ctx.mat('base-stone',  { rgb: '#cbbba3', roughness: 0.92, jitter: 0.075, bevel: 0.55 });
      ctx.mat('paver-warm',  { rgb: '#d7c7ad', roughness: 0.90, jitter: 0.075, bevel: 0.60 });
      ctx.mat('paver-light', { rgb: '#e7dcc8', roughness: 0.90, jitter: 0.055, bevel: 0.55 });
      ctx.mat('wall-coping', { rgb: '#ede6da', roughness: 0.88, jitter: 0.040, bevel: 0.50 });
      ctx.mat('plaster',     { rgb: '#f3eee4', roughness: 0.92, jitter: 0.038, bevel: 0.58 });
      ctx.mat('aegean-blue', { rgb: '#1366b2', roughness: 0.72, jitter: 0.038, bevel: 0.32 });
      ctx.mat('aegean-dark', { rgb: '#0d467c', roughness: 0.78, jitter: 0.028, bevel: 0.25 });
      ctx.mat('soil',        { rgb: '#6b4d35', roughness: 0.96, jitter: 0.065, bevel: 0.15 });

      // Raised limestone foundation slab (44x44, y=0..2)
      ctx.prim.box(2, 0, 2, 45, 1, 45, 'base-stone');

      // Patterned warm stone courtyard pavers at y=2
      for (let z = 3; z <= 44; z++) {
        for (let x = 3; x <= 44; x++) {
          const tile = ((Math.floor(x / 3) + Math.floor(z / 3)) % 2 === 0) ? 'paver-warm' : 'paver-light';
          ctx.set(x, 2, z, tile);
        }
      }

      // Low stone perimeter courtyard wall (2 voxels thick on outer rim, y=2..4)
      ctx.prim.hollowBox(2, 2, 2, 45, 4, 45, 'base-stone', { thickness: 2, openTop: true, openBottom: true });
      // Crisp whitewashed coping along top of perimeter wall
      ctx.prim.hollowBox(2, 5, 2, 45, 5, 45, 'wall-coping', { thickness: 2, openTop: true, openBottom: true });

      // Carve front garden gate opening on +Z wall (x=13..18)
      ctx.prim.carveBox(13, 3, 44, 18, 6, 45);
      // Gate side piers
      ctx.prim.box(11, 3, 43, 12, 7, 45, 'plaster');
      ctx.prim.box(19, 3, 43, 20, 7, 45, 'plaster');

      // Aegean blue slatted garden gate (x=13..18, z=44)
      for (let x = 13; x <= 18; x++) {
        ctx.set(x, 3, 44, 'aegean-blue');
        ctx.set(x, 6, 44, 'aegean-blue');
        if ((x - 13) % 2 === 0 || x === 18) {
          ctx.prim.box(x, 3, 44, x, 7, 44, 'aegean-blue');
        }
      }

      // Corner stone planter bed on far-left (-X, +Z) for tall cypress
      ctx.prim.box(4, 2, 32, 11, 3, 43, 'soil');
    `
  },
  {
    layer: 'villa-shell',
    seed: 202,
    script: `
      ctx.mat('terrace-tile', { rgb: '#e5dac7', roughness: 0.90, jitter: 0.050, bevel: 0.38 });
      ctx.mat('vent-stone',   { rgb: '#c2a67d', roughness: 0.90, jitter: 0.055, bevel: 0.30 });

      // Ground floor main whitewashed mass (x=10..36, z=8..33, y=3..14) — hollow 2-voxel walls!
      ctx.prim.hollowBox(10, 3, 8, 36, 14, 33, 'plaster', { thickness: 2, openTop: true });
      // Ground floor subtle stepped corner pilaster & side garden low wall at +X
      ctx.prim.box(37, 3, 14, 41, 6, 18, 'plaster');
      ctx.prim.box(37, 3, 19, 39, 9, 22, 'plaster');

      // 2nd-floor terrace deck (y=15) & crisp parapet wall (y=16..18)
      ctx.arch.roof({
        x1: 10, z1: 8, x2: 36, z2: 33, y: 15,
        style: 'flat-parapet',
        mat: 'plaster',
        deckMat: 'terrace-tile',
        trimMat: 'plaster',
        parapetHeight: 3
      });

      // Open gap in front parapet where exterior staircase lands (x=10..14, z=32..33)
      ctx.prim.carveBox(11, 16, 31, 14, 19, 33);
      // Open gap on front-right parapet for blue slatted terrace balustrade (x=22..33, z=32..33)
      ctx.prim.carveBox(22, 16, 32, 33, 19, 33);

      // Upper 2nd-story whitewashed pavilion stepped back (x=10..33, z=8..21, y=16..27)
      ctx.prim.hollowBox(10, 16, 8, 33, 27, 21, 'plaster', { thickness: 2, openTop: true });
      // Upper flat roof with parapet (y=28..30)
      ctx.arch.roof({
        x1: 10, z1: 8, x2: 33, z2: 21, y: 28,
        style: 'flat-parapet',
        mat: 'plaster',
        deckMat: 'terrace-tile',
        trimMat: 'plaster',
        parapetHeight: 2
      });

      // Sculpted Cycladic chimney stack on back-left roof
      ctx.arch.chimney({ x: 14, y: 29, z: 10, height: 7, width: 2, mat: 'plaster', capMat: 'wall-coping' });
      // Sandstone roof skylight/vent block
      ctx.prim.box(21, 29, 13, 24, 31, 16, 'vent-stone');
      ctx.prim.carveBox(22, 31, 14, 23, 31, 15);
    `
  },
  {
    layer: 'openings-and-trim',
    seed: 303,
    script: `
      ctx.mat('window-glass', { rgb: '#103b66', roughness: 0.25, jitter: 0.02, bevel: 0.10 });

      // Ground-floor front double blue doorway (+Z face, z=33)
      ctx.arch.doorway({
        x: 24, y: 3, z: 33, face: '+z', width: 5, height: 8, wallThickness: 2,
        frameMat: 'aegean-blue', doorMat: 'aegean-blue', panelMat: 'aegean-dark', stepMat: 'paver-light'
      });

      // Small blue accent window beside front door (+Z face)
      ctx.arch.recessedWindow({
        x: 31, y: 5, z: 33, face: '+z', width: 3, height: 4, wallThickness: 2,
        frameMat: 'aegean-blue', glassMat: 'window-glass', mullions: false
      });

      // Ground-floor left-side windows (-X face, x=10)
      ctx.arch.recessedWindow({
        x: 10, y: 6, z: 22, face: '-x', width: 4, height: 5, wallThickness: 2,
        frameMat: 'aegean-blue', glassMat: 'window-glass', mullions: true
      });
      ctx.arch.recessedWindow({
        x: 10, y: 6, z: 14, face: '-x', width: 3, height: 4, wallThickness: 2,
        frameMat: 'aegean-blue', glassMat: 'window-glass', mullions: false
      });

      // Ground-floor right-side large mullioned window (+X face, x=36)
      ctx.arch.recessedWindow({
        x: 36, y: 6, z: 23, face: '+x', width: 5, height: 6, wallThickness: 2,
        frameMat: 'aegean-blue', glassMat: 'window-glass', mullions: true
      });

      // 2nd-floor left doorway opening onto front terrace (+Z face, z=21)
      ctx.arch.doorway({
        x: 14, y: 16, z: 21, face: '+z', width: 5, height: 8, wallThickness: 2,
        frameMat: 'aegean-blue', doorMat: 'aegean-blue', panelMat: 'aegean-dark'
      });
      // 2nd-floor small window between doors
      ctx.arch.recessedWindow({
        x: 21, y: 19, z: 21, face: '+z', width: 3, height: 4, wallThickness: 2,
        frameMat: 'aegean-blue', glassMat: 'window-glass', mullions: false
      });
      // 2nd-floor doorway under the pergola (+Z face, z=21)
      ctx.arch.doorway({
        x: 26, y: 16, z: 21, face: '+z', width: 5, height: 8, wallThickness: 2,
        frameMat: 'aegean-blue', doorMat: 'aegean-blue', panelMat: 'aegean-dark'
      });

      // Blue slatted balcony balustrade along front upper terrace (x=22..33, z=32, y=16..19)
      for (let x = 22; x <= 33; x++) {
        ctx.set(x, 16, 32, 'aegean-blue');
        ctx.set(x, 19, 32, 'aegean-blue');
        if ((x - 22) % 2 === 0 || x === 33) {
          ctx.prim.box(x, 16, 32, x, 19, 32, 'aegean-blue');
        }
      }

      // Ground-floor cantilevered blue pergola awning above front entrance (no posts!)
      ctx.arch.pergola({
        x1: 23, z1: 34, x2: 30, z2: 37, y: 11, height: 1,
        mat: 'aegean-blue', beamSpacing: 2, slatSpacing: 2, overhang: 1, posts: false
      });

      // Large 2nd-floor terrace Aegean blue wooden pergola (x=22..35, z=22..31, y=16..26)
      ctx.arch.pergola({
        x1: 22, z1: 22, x2: 35, z2: 31, y: 16, height: 10,
        mat: 'aegean-blue', beamSpacing: 3, slatSpacing: 2, overhang: 1, posts: true
      });
    `
  },
  {
    layer: 'stairs-and-lantern',
    seed: 404,
    script: `
      ctx.mat('lantern-stone', { rgb: '#b8b1a4', roughness: 0.90, jitter: 0.04, bevel: 0.30 });
      ctx.mat('lantern-glow',  { rgb: '#fff2cc', roughness: 0.20, emissive: 2.4, jitter: 0.01, bevel: 0.0 });

      // Exterior whitewashed staircase ascending from front-left courtyard (z=42) up to 2nd terrace (z=30)
      ctx.arch.stairs({
        x: 11, y: 3, z: 42, dir: '-z', steps: 13, width: 4,
        mat: 'plaster', solidBelow: true
      });
      // Stair outer cheek parapet on -X side
      for (let s = 0; s < 13; s++) {
        ctx.prim.box(10, 3, 42 - s, 10, 3 + s + 1, 42 - s, 'plaster');
      }

      // Sculpted stone garden lantern on right courtyard pier
      ctx.prim.box(38, 3, 35, 41, 7, 38, 'plaster');
      ctx.arch.lantern({
        x: 39, y: 8, z: 36, height: 6,
        postMat: 'lantern-stone', glowMat: 'lantern-glow', capMat: 'lantern-stone'
      });
    `
  },
  {
    layer: 'foliage-and-props',
    seed: 505,
    script: `
      ctx.mat('terracotta',    { rgb: '#b46233', roughness: 0.88, jitter: 0.045, bevel: 0.28 });
      ctx.mat('cypress-dark',  { rgb: '#495d28', roughness: 0.94, jitter: 0.050, bevel: 0.20 });
      ctx.mat('cypress-mid',   { rgb: '#5f7634', roughness: 0.92, jitter: 0.055, bevel: 0.20 });
      ctx.mat('cypress-light', { rgb: '#789242', roughness: 0.90, jitter: 0.050, bevel: 0.18 });
      ctx.mat('vine-leaf',     { rgb: '#53732c', roughness: 0.92, jitter: 0.050, bevel: 0.15 });
      ctx.mat('boug-pink',     { rgb: '#e0538b', roughness: 0.82, jitter: 0.055, bevel: 0.15 });
      ctx.mat('boug-bright',   { rgb: '#f279ab', roughness: 0.80, jitter: 0.050, bevel: 0.15 });
      ctx.mat('boug-deep',     { rgb: '#bf346e', roughness: 0.85, jitter: 0.050, bevel: 0.15 });
      ctx.mat('wood-stem',     { rgb: '#6b4c30', roughness: 0.94, jitter: 0.050, bevel: 0.15 });

      const greens = ['cypress-dark', 'cypress-mid', 'cypress-light'];
      const pinks  = ['boug-pink', 'boug-bright', 'boug-deep'];

      // Tall sculpted Mediterranean cypress in front-left corner garden
      ctx.flora.cypress({
        x: 7, y: 4, z: 36, height: 19, radius: 2.3,
        leafMats: greens, trunkMat: 'wood-stem'
      });

      // Lower garden bushes around cypress & staircase base
      ctx.flora.pottedPlant({ x: 7, y: 3, z: 41, potMat: 'terracotta', leafMats: greens, style: 'bush', size: 'md', height: 3 });
      ctx.flora.pottedPlant({ x: 7, y: 3, z: 30, potMat: 'terracotta', leafMats: greens, style: 'bush', size: 'md', height: 3 });

      // Front courtyard terracotta pots framing entrance & steps
      ctx.flora.pottedPlant({ x: 21, y: 3, z: 37, potMat: 'terracotta', leafMats: greens, style: 'cypress', size: 'md', height: 6 });
      ctx.flora.pottedPlant({ x: 29, y: 3, z: 38, potMat: 'terracotta', leafMats: greens, flowerMats: pinks, style: 'flowers', size: 'md', height: 3 });
      ctx.flora.pottedPlant({ x: 22, y: 3, z: 41, potMat: 'terracotta', leafMats: greens, style: 'bush', size: 'sm', height: 2 });
      ctx.flora.pottedPlant({ x: 27, y: 3, z: 41, potMat: 'terracotta', leafMats: greens, flowerMats: pinks, style: 'flowers', size: 'sm', height: 2 });
      ctx.flora.pottedPlant({ x: 34, y: 3, z: 38, potMat: 'terracotta', leafMats: greens, style: 'cypress', size: 'md', height: 7 });
      ctx.flora.pottedPlant({ x: 35, y: 3, z: 41, potMat: 'terracotta', leafMats: greens, flowerMats: pinks, style: 'flowers', size: 'sm', height: 2 });

      // Right courtyard walkway potted plants
      ctx.flora.pottedPlant({ x: 41, y: 3, z: 32, potMat: 'terracotta', leafMats: greens, style: 'bush', size: 'md', height: 3 });
      ctx.flora.pottedPlant({ x: 41, y: 3, z: 26, potMat: 'terracotta', leafMats: greens, style: 'bush', size: 'md', height: 3 });
      ctx.flora.pottedPlant({ x: 41, y: 3, z: 16, potMat: 'terracotta', leafMats: greens, style: 'bush', size: 'md', height: 3 });

      // Upper terrace & rooftop potted accents
      ctx.flora.pottedPlant({ x: 12, y: 16, z: 27, potMat: 'terracotta', leafMats: greens, style: 'bush', size: 'sm', height: 2 });
      ctx.flora.pottedPlant({ x: 33, y: 16, z: 24, potMat: 'terracotta', leafMats: greens, flowerMats: pinks, style: 'flowers', size: 'sm', height: 2 });
      ctx.flora.pottedPlant({ x: 24, y: 16, z: 29, potMat: 'terracotta', leafMats: greens, style: 'bush', size: 'sm', height: 2 });
      ctx.flora.pottedPlant({ x: 14, y: 29, z: 18, potMat: 'terracotta', leafMats: greens, flowerMats: pinks, style: 'flowers', size: 'sm', height: 2 });

      // Airy pink bougainvillea climbing right courtyard wall and draping gracefully over the blue pergola!
      ctx.flora.vine({
        points: [
          [40, 5, 25],
          [38, 10, 24],
          [38, 15, 23],
          [37, 21, 22],
          [36, 27, 22],
          [31, 28, 22],
          [25, 28, 23],
          [22, 28, 26]
        ],
        leafMats: ['vine-leaf', 'cypress-mid'],
        flowerMats: pinks,
        spread: 1.35,
        flowerChance: 0.66,
        stemMat: 'wood-stem'
      });

      // Delicate blossom clusters trailing along outer right pergola edge (leaving blue slats clearly visible!)
      ctx.flora.vine({
        points: [
          [36, 28, 24],
          [36, 28, 29],
          [35, 28, 32],
          [31, 28, 32]
        ],
        leafMats: ['vine-leaf', 'cypress-light'],
        flowerMats: pinks,
        spread: 1.15,
        flowerChance: 0.72
      });
      // Slender trailing tendril down right front pergola post
      ctx.flora.vine({
        points: [
          [35, 26, 31],
          [35, 21, 31],
          [35, 17, 31]
        ],
        leafMats: ['vine-leaf'],
        flowerMats: pinks,
        spread: 0.75,
        flowerChance: 0.55,
        stemMat: 'wood-stem'
      });
      // Light climbing accent on left pergola post
      ctx.flora.vine({
        points: [
          [22, 18, 31],
          [22, 23, 31],
          [22, 26, 31]
        ],
        leafMats: ['vine-leaf'],
        flowerMats: pinks,
        spread: 0.75,
        flowerChance: 0.58,
        stemMat: 'wood-stem'
      });
    `
  }
];

export async function buildSantoriniVilla(session: Session) {
  const opened = await session.openWorld({
    name: 'santorini-villa',
    size: [48, 48, 44],
    seed: 7,
    fresh: true,
    scene: { preset: 'cycladic-noon', projection: 'isometric' }
  });
  for (const item of SANTORINI_LAYERS) {
    session.execLayer(item);
  }
  return opened;
}
