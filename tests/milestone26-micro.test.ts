import { describe, expect, it } from 'vitest';
import { World } from '../src/core/world.js';

describe('Milestone 2.6 — Dual-Scale Micro-Voxel Assemblies, Point Lights & Delta Sync', () => {
  it('defines, instances at arbitrary rotations/scales, remaps palettes, and scopes point lights per layer', () => {
    const world = new World({ name: 'micro-test', size: [48, 48, 32], seed: 11 });
    world.execLayer({
      layer: 'props',
      script: `
        ctx.mat('iron', { rgb: '#222222' });
        ctx.mat('gold', { rgb: '#ffbe55', emissive: 2.0 });
        ctx.mat('wood', { rgb: '#6b4226' });
        ctx.mat('oak',  { rgb: '#a07246' });
        ctx.micro.presets.ornateStreetLamp('lamp', { postMat: 'iron', glowMat: 'gold' });
        ctx.micro.presets.parkBench('bench', { woodMat: 'wood', ironMat: 'iron' });
        ctx.micro.place('lamp', 12.5, 0, 12.5, { scale: 0.25, yawDeg: 27 });
        ctx.micro.place('bench', 20.0, 0, 18.0, { scale: 0.30, yawDeg: -42, paletteMap: { wood: 'oak' } });
        ctx.light(12.5, 8.5, 12.5, { color: '#ffbe55', intensity: 1.8, radius: 16 });
      `
    });

    const wire = world.toWireState();
    expect(wire.microAssets.map(a => a.name)).toEqual(['lamp', 'bench']);
    expect(wire.microInstances).toHaveLength(2);
    expect(wire.microInstances[0].yawDeg).toBe(27);
    expect(wire.microInstances[1].paletteMap).toEqual({
      [world.materials.idOf('wood')]: world.materials.idOf('oak')
    });
    expect(wire.lights).toHaveLength(1);

    // Hiding the layer atomically hides its micro-instances & point lights in delta sync!
    world.mutateLayer('hide', 'props');
    const delta = world.toWireDelta();
    expect(delta.microInstances).toHaveLength(0);
    expect(delta.lights).toHaveLength(0);
  });
});
