import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Session } from '../src/mcp/session.js';
import { exportGlb } from '../src/export/glb.js';

describe('v0.2 Universal Genre-Agnostic SDK Helpers & Micro-Tree Presets', () => {
  it('builds archSpan bridge, fillWater basin without overwriting banks, pitchedRoof (pagoda/snow), and all 6 new micro presets', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vag-v02-sdk-'));
    const session = new Session({ homeDir: tmp, port: 0 });
    try {
      await session.openWorld({ name: 'v02-universal-test', size: [96, 96, 64], fresh: true });
      const res = session.execLayer({
        layer: 'v02-showcase',
        script: `
          const stone = ctx.mat('stone', { rgb: '#8c8a82' });
          const bank = ctx.mat('bank', { rgb: '#5a6b48' });
          const water = ctx.mat('water', { rgb: '#3e8e9e', opacity: 0.58, roughness: 0.08 });
          const red = ctx.mat('vermilion', { rgb: '#c83c2b' });
          const slate = ctx.mat('slate', { rgb: '#2e343d' });
          const gold = ctx.mat('gold', { rgb: '#e6b84c' });
          const snow = ctx.mat('snow', { rgb: '#eef2f6' });
          const bark = ctx.mat('bark', { rgb: '#543c2c' });
          const pink = ctx.mat('pink', { rgb: '#f4a8c0' });
          const green = ctx.mat('green', { rgb: '#48763e' });
          const glow = ctx.mat('glow', { rgb: '#ffe09e', emissive: 2.4 });

          // 1. Carved canal banks + fillWater strictly fills AIR cells without overwriting banks
          ctx.prim.box(10, 0, 10, 40, 2, 40, stone);
          ctx.prim.box(10, 3, 10, 16, 8, 40, bank);
          ctx.prim.box(34, 3, 10, 40, 8, 40, bank);
          const waterVoxels = ctx.terrain.fillWater({ x1: 10, z1: 10, x2: 40, z2: 40, waterY: 6, minY: 2, waterMat: water });
          if (waterVoxels <= 0) throw new Error('fillWater filled 0 voxels');

          // 2. Universal arched bridge spanning across the canal
          ctx.prim.archSpan({
            x: 15, y: 6, z: 22, axis: 'x', span: 20, width: 6, archRise: 4,
            mat: stone, deckMat: bark, railMat: red, carveUnder: true
          });

          // 3. Pagoda & snowy gable roofs
          const topPagoda = ctx.arch.pitchedRoof({
            x1: 50, z1: 14, x2: 66, z2: 26, y: 12, style: 'pagoda',
            pitch: 0.55, overhang: 2, mat: slate, ridgeMat: gold
          });
          const topAlpine = ctx.arch.pitchedRoof({
            x1: 50, z1: 36, x2: 64, z2: 48, y: 12, style: 'gable',
            pitch: 0.7, overhang: 1, mat: slate, gableWallMat: stone, snowCapMat: snow
          });
          if (topPagoda <= 12 || topAlpine <= 12) throw new Error('pitchedRoof failed');

          // 4. All 6 new v0.2 universal micro presets
          const sakura = ctx.micro.presets.sakuraTree('sakura', { trunkMat: bark, blossomMats: [pink, snow] });
          const oak = ctx.micro.presets.oakTree('oak', { trunkMat: bark, leafMats: [green] });
          const pine = ctx.micro.presets.snowPine('pine', { trunkMat: bark, needleMats: [green], snowMat: snow });
          const palm = ctx.micro.presets.palmTree('palm', { trunkMat: bark, frondMats: [green] });
          const toro = ctx.micro.presets.toroLantern('toro', { stoneMat: stone, glowMat: glow });
          const stall = ctx.micro.presets.marketCanopy('stall', { woodMat: bark, stripeA: red, stripeB: snow });

          ctx.micro.place(sakura, 12, 9, 14, { scale: 0.5 });
          ctx.micro.place(oak, 12, 9, 34, { scale: 0.5 });
          ctx.micro.place(pine, 74, 0, 18, { scale: 0.5 });
          ctx.micro.place(palm, 74, 0, 38, { scale: 0.5 });
          ctx.micro.place(toro, 38, 9, 25, { scale: 0.28 });
          ctx.micro.place(stall, 38, 9, 34, { scale: 0.28, yawDeg: 90 });
        `
      });

      expect(res.totalVoxels).toBeGreaterThan(3000);
      const w = session.requireWorld();

      // Bank cell at (12, 5, 20) MUST remain bank, NOT overwritten by water!
      expect(w.composite.get(12, 5, 20)).toBe(w.materials.idOf('bank'));
      // Canal interior at (25, 5, 15) MUST be water!
      expect(w.composite.get(25, 5, 15)).toBe(w.materials.idOf('water'));

      // Verify all 6 micro instances tracked on LayerInfo & exported to .glb cleanly
      const info = w.listLayers().find(l => l.name === 'v02-showcase');
      expect(info?.microInstances).toBe(6);

      const glb = exportGlb(w);
      expect(glb.bytes.byteLength).toBeGreaterThan(20_000);
    } finally {
      await session.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
