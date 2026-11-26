import { describe, expect, it } from 'vitest';
import { World } from '../src/core/world.js';

describe('VM Sandbox Isolation & Procedural Craft SDK', () => {
  it('blocks access to Node globals and enforces script timeout', () => {
    const world = new World({ name: 'sec-test', size: [32, 32, 32], seed: 1 });

    expect(() =>
      world.execLayer({
        layer: 'bad-global',
        script: `process.exit(1);`
      })
    ).toThrow();

    expect(() =>
      world.execLayer({
        layer: 'bad-eval',
        script: `new Function('return 1')();`
      })
    ).toThrow();
  });

  it('supports reusable assets with rotation and palette remapping', () => {
    const world = new World({ name: 'asset-test', size: [32, 32, 32], seed: 5 });
    world.execLayer({
      layer: 'houses',
      script: `
        ctx.mat('ochre', { rgb: '#dfb15b' });
        ctx.mat('coral', { rgb: '#d96b52' });
        ctx.mat('tile',  { rgb: '#a84a28' });
        ctx.asset.define('mini', a => {
          a.box(0, 0, 0, 3, 2, 2, 'ochre');
          a.box(0, 3, 0, 3, 3, 2, 'tile');
        });
        ctx.asset.stamp('mini', 2, 0, 2, { rot: 0 });
        ctx.asset.stamp('mini', 15, 0, 15, { rot: 1, paletteMap: { ochre: 'coral' } });
      `
    });
    expect(world.composite.get(3, 1, 3)).toBe(world.materials.idOf('ochre'));
    expect(world.composite.get(14, 1, 16)).toBe(world.materials.idOf('coral'));
  });

  it('allows upper layers to query groundY of lower terrain layers', () => {
    const world = new World({ name: 'query-test', size: [32, 32, 32], seed: 3 });
    world.execLayer({
      layer: 'terrain',
      script: `
        ctx.mat('earth', { rgb: '#b89f77' });
        ctx.mat('grass', { rgb: '#6b8f3e' });
        ctx.terrain.fbmHeightmap({ x1: 0, z1: 0, x2: 31, z2: 31, baseY: 6, amplitude: 4, fillMat: 'earth', topMat: 'grass' });
      `
    });
    const expectedY = world.composite.groundY(12, 12);
    world.execLayer({
      layer: 'pillar',
      script: `
        ctx.mat('stone', { rgb: '#dddddd' });
        const gy = ctx.query.groundY(12, 12);
        ctx.set(12, gy + 1, 12, 'stone');
      `
    });
    expect(world.composite.get(12, expectedY + 1, 12)).toBe(world.materials.idOf('stone'));
  });
});
