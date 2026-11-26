import { describe, expect, it } from 'vitest';
import { World } from '../src/core/world.js';
import { BELLEMONT_STREET_LAYERS } from '../examples/bellemont-street.js';

describe('Milestone 2.5 — Micro-Voxel Mediterranean Architecture (Bellemont Street)', () => {
  it('builds the 168x144x84 micro-voxel Bellemont Street cleanly with calm masonry proportions', () => {
    const world = new World(
      { name: 'bellemont-test', size: [168, 144, 84], seed: 19 },
      { preset: 'mediterranean-gold' }
    );
    for (const item of BELLEMONT_STREET_LAYERS) {
      const res = world.execLayer(item);
      expect(res.layer).toBe(item.layer);
    }
    expect(world.composite.countSolid()).toBeGreaterThan(280_000);
    // Verify 3-tier octave ladder: macro masonry + 0.5x instanced foliage + 0.28x instanced street props + warm lights
    const wire = world.toWireState();
    expect(wire.microAssets.length).toBeGreaterThanOrEqual(11);
    expect(wire.microInstances.length).toBeGreaterThanOrEqual(50);
    expect(wire.lights.length).toBeGreaterThanOrEqual(8);
    // Verify calm stucco facade solid wall exists between windows on the white house
    expect(world.composite.get(73, 21, 62)).toBe(world.materials.idOf('stucco-white'));
  }, 15000);
});
