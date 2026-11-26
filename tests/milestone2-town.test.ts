import { describe, expect, it } from 'vitest';
import { World } from '../src/core/world.js';
import { MEDITERRANEAN_TOWN_LAYERS } from '../examples/mediterranean-town.js';

describe('Milestone 2 — Panoramic Hillside Town & Incremental Delta Sync', () => {
  it('builds the 192x192x96 Mediterranean hillside town cleanly and tracks incremental dirty chunks', () => {
    const world = new World({ name: 'town-test', size: [192, 192, 96], seed: 42 }, { preset: 'golden-hour' });
    for (const item of MEDITERRANEAN_TOWN_LAYERS) {
      const res = world.execLayer(item);
      expect(res.layerVoxels).toBeGreaterThan(200);
    }

    const totalVoxels = world.composite.countSolid();
    expect(totalVoxels).toBeGreaterThan(400_000);
    expect(world.composite.chunks.size).toBeGreaterThan(150);

    // Edit just ONE small new layer on Turn 10 and verify incremental delta touches only a tiny fraction of chunks!
    const edit = world.execLayer({
      layer: 'extra-lamp',
      script: `
        ctx.arch.streetLamp({ x: 84, y: 15, z: 105, postMat: 'iron-lamp', glowMat: 'lamp-glow', height: 7 });
      `
    });
    const delta = world.toWireDelta();
    expect(edit.dirtyChunks).toBeLessThan(30);
    expect(delta.chunks.length).toBeLessThan(30);
    expect(delta.chunks.length).toBeGreaterThan(0);
  }, 20000);
});
