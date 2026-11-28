import { describe, expect, it } from 'vitest';
import { World } from '../src/core/world.js';
import { Session } from '../src/mcp/session.js';
import { dispatchTool } from '../src/mcp/tools.js';

describe('v0.4.0 cross-lab behavioral & filigree upgrades', () => {
  it('supports organic plinth, 0.125x catenary string lights, safe terrain-only scatter, append patch & overlap lint', () => {
    const w = new World({ name: 'v04-test', size: [80, 80, 48], seed: 12 }, { preset: 'twilight' });

    const r1 = w.execLayer({
      layer: 'terrain',
      script: `
        ctx.mat('grass', { rgb: '#4d8a3c' });
        ctx.mat('earth', { rgb: '#6b472b' });
        ctx.mat('roof', { rgb: '#b84a32' });
        ctx.mat('wire', { rgb: '#22262e' });
        ctx.mat('bulb', { rgb: '#ffcf66', emissive: 2.2 });
        ctx.mat('trunk', { rgb: '#5c3c24' });
        ctx.mat('leaf', { rgb: '#3e7c36' });
        const p = ctx.terrain.plinth({
          x1: 6, z1: 6, x2: 74, z2: 74, height: 6, shape: 'organic',
          topMat: 'grass', sideMat: 'earth'
        });
        return p;
      `
    });
    expect(r1.layerVoxels).toBeGreaterThan(15000);
    // Corners outside rounded/organic plinth should stay air
    expect(w.composite.isAir(6, 5, 6)).toBe(true);

    // Add a building layer (non-terrain)
    w.execLayer({
      layer: 'structures',
      script: `ctx.prim.box(30, 6, 30, 50, 18, 50, 'roof');`
    });

    // Safe-by-default ctx.scatter with no `on`/`layers` should NEVER place on structures/roof!
    const rScatter = w.execLayer({
      layer: 'foliage',
      script: `
        const oak = ctx.micro.presets.oakTree('oak', { trunkMat: 'trunk', leafMats: ['leaf'] });
        const placedYs = [];
        const sc = ctx.scatter({
          region: [12, 12, 68, 68],
          spacing: 6,
          count: 15,
          place: ({ x, y, z }) => {
            placedYs.push(y);
            ctx.micro.place(oak, x, y, z, { scale: 0.5 });
          }
        });
        return { placed: sc.placed, maxY: Math.max(...placedYs) };
      `
    });
    expect((rScatter.returned as { placed: number; maxY: number }).placed).toBeGreaterThan(5);
    expect((rScatter.returned as { maxY: number }).maxY).toBeLessThanOrEqual(7); // stayed on terrain, NOT y=19 roof!

    // Sub-voxel 0.125x catenary string lights + append:true surgical patch
    const rCat = w.execLayer({
      layer: 'lights',
      script: `
        const cat = ctx.micro.catenary({
          from: [28, 16, 28],
          to: [52, 16, 52],
          sag: 2.5,
          wireMat: 'wire',
          bulbMat: 'bulb',
          bulbEvery: 4,
          scale: 0.125
        });
        return { bulbs: cat.bulbPositions.length };
      `
    });
    expect(rCat.microInstances).toBe(1);
    expect((rCat.returned as { bulbs: number }).bulbs).toBeGreaterThan(3);

    // Append mode preserves original catenary and adds a second one
    const rApp = w.execLayer({
      layer: 'lights',
      append: true,
      script: `
        ctx.micro.catenary({ from: [28, 16, 52], to: [52, 16, 28], wireMat: 'wire', bulbMat: 'bulb' });
      `
    });
    expect(rApp.microInstances).toBe(2);

    // Overlap lint triggers when too many micro-instances stack at the same spot
    const rOverlap = w.execLayer({
      layer: 'clutter',
      script: `
        for (let i = 0; i < 8; i++) ctx.micro.place('oak', 20, 6, 20, { scale: 0.25 });
      `
    });
    expect(rOverlap.warnings.some(msg => msg.startsWith('MICRO_OVERLAP:'))).toBe(true);
  });

  it('reports column-aware error snippets on minified 1-line scripts and supports world_exec_batch + titleCard', async () => {
    const w = new World({ name: 'v04-minified', size: [48, 48, 32], seed: 3 });
    const padding = 'const a=1;'.repeat(25); // > 250 chars on line 1
    expect(() =>
      w.execLayer({
        layer: 'min',
        script: `${padding}ctx.set(1,1,1,unknownIdent);`
      })
    ).toThrow(/script line 1:\d+:.*«HERE»/);

    const session = new Session({ homeDir: '.test-home', port: 0 });
    try {
      await dispatchTool(session, 'world_open', { name: 'v04-batch', size: [48, 48, 32], fresh: true, preset: 'twilight' });
      const batchRes = await dispatchTool(session, 'world_exec_batch', {
        layers: [
          { layer: 'terrain', script: `ctx.mat('s', { rgb: '#888' }); ctx.terrain.plinth({ x1: 4, z1: 4, x2: 44, z2: 44, height: 4, topMat: 's', sideMat: 's' });` },
          { layer: 'tower', script: `ctx.prim.box(20, 4, 20, 28, 16, 28, 's');` }
        ]
      });
      expect(batchRes.isError).toBeUndefined();
      const parsed = JSON.parse(batchRes.content[0].type === 'text' ? batchRes.content[0].text : '{}');
      expect(parsed.count).toBe(2);

      const scRes = await dispatchTool(session, 'world_scene', {
        titleCard: { title: 'Aster Station', subtitle: 'ARCADIA PLANITIA' }
      });
      expect(scRes.isError).toBeUndefined();
      expect(session.world?.scene.titleCard?.title).toBe('Aster Station');
    } finally {
      await session.close();
    }
  });
});
