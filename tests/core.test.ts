import { describe, expect, it } from 'vitest';
import { World } from '../src/core/world.js';

describe('Sparse Chunks, CARVE Layers & Deterministic Replay', () => {
  it('composites layers in order and supports CARVE erasing lower layers without mutating them', () => {
    const world = new World({ name: 'carve-test', size: [32, 32, 32], seed: 42 });

    world.execLayer({
      layer: 'base',
      script: `
        ctx.mat('stone', { rgb: '#cccccc' });
        ctx.prim.box(4, 0, 4, 10, 6, 10, 'stone');
      `
    });
    expect(world.composite.get(7, 3, 7)).toBe(world.materials.idOf('stone'));
    const fullCount = world.composite.countSolid();
    expect(fullCount).toBe(7 * 7 * 7);

    // Upper layer carves a 3x3x3 alcove cleanly through base
    world.execLayer({
      layer: 'cutout',
      script: `ctx.prim.carveBox(6, 2, 6, 8, 4, 8);`
    });
    expect(world.composite.get(7, 3, 7)).toBe(0);
    expect(world.composite.countSolid()).toBe(fullCount - 27);

    // Hiding the cutout layer restores the untouched base layer underneath!
    world.mutateLayer('hide', 'cutout');
    expect(world.composite.get(7, 3, 7)).toBe(world.materials.idOf('stone'));
    expect(world.composite.countSolid()).toBe(fullCount);
  });

  it('keeps overhangs, bridges, and hollow interiors static without gravity collapse', () => {
    const world = new World({ name: 'overhang-test', size: [32, 32, 32], seed: 1 });
    world.execLayer({
      layer: 'pergola',
      script: `
        ctx.mat('wood', { rgb: '#176db8' });
        ctx.arch.pergola({ x1: 5, z1: 5, x2: 14, z2: 12, y: 2, height: 6, mat: 'wood', posts: false });
      `
    });
    // Floating pergola joist at (8, 8, 7) and cross-slat at (7, 9, 7) stay intact
    expect(world.composite.get(8, 8, 7)).toBe(world.materials.idOf('wood'));
    expect(world.composite.get(7, 9, 7)).toBe(world.materials.idOf('wood'));
    expect(world.composite.get(8, 0, 7)).toBe(0);
  });

  it('replays deterministically and undoes cleanly', () => {
    const world = new World({ name: 'replay-test', size: [32, 32, 32], seed: 99 });
    world.execLayer({
      layer: 'a',
      script: `
        ctx.mat('leaf', { rgb: '#4f8a4a' });
        ctx.flora.cypress({ x: 16, y: 0, z: 16, height: 12, leafMats: ['leaf'] });
      `
    });
    const countAfterA = world.composite.countSolid();

    world.execLayer({
      layer: 'b',
      script: `
        ctx.mat('red', { rgb: '#dd4444' });
        ctx.prim.box(2, 0, 2, 5, 5, 5, 'red');
      `
    });
    // 4 * 6 * 4 = 96 voxels
    expect(world.composite.countSolid()).toBe(countAfterA + 96);

    const replayed = World.replay(world.log);
    expect(replayed.composite.countSolid()).toBe(world.composite.countSolid());
    expect(replayed.composite.get(16, 5, 16)).toBe(world.composite.get(16, 5, 16));

    const undone = world.undo(1);
    expect(undone.composite.countSolid()).toBe(countAfterA);
    expect(undone.composite.get(3, 2, 3)).toBe(0);
  });
});
