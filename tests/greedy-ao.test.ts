import { describe, expect, it } from 'vitest';
import { ChunkStore, chunkKey } from '../src/core/chunks.js';
import { FLOATS_PER_VERTEX, meshChunk, vertexAO } from '../src/mesh/greedy.js';

describe('Greedy Mesher & Per-Vertex Voxel AO', () => {
  it('computes classic 0fps AO weights accurately', () => {
    expect(vertexAO(false, false, false)).toBe(3);
    expect(vertexAO(true, false, false)).toBe(2);
    expect(vertexAO(false, false, true)).toBe(2);
    expect(vertexAO(true, false, true)).toBe(1);
    expect(vertexAO(true, true, false)).toBe(0);
    expect(vertexAO(true, true, true)).toBe(0);
  });

  it('greedy-merges flat uniform surfaces into minimal triangles', () => {
    const store = new ChunkStore(32, 32, 32);
    // 10x10x1 flat slab in chunk (0,0,0)
    for (let z = 0; z < 10; z++) {
      for (let x = 0; x < 10; x++) {
        store.set(x, 0, z, 1);
      }
    }
    const verts = meshChunk(store, chunkKey(0, 0, 0));
    const quadCount = verts.length / (FLOATS_PER_VERTEX * 6);
    // Top + bottom + 4 perimeter sides = 6 merged quads instead of 240 unmerged faces!
    expect(quadCount).toBe(6);
  });

  it('preserves sharp per-corner AO around L-shaped creases across chunk boundaries', () => {
    const store = new ChunkStore(32, 32, 32);
    // Floor at y=0 spanning x=15 (chunk 0) and x=16 (chunk 1)
    store.set(15, 0, 5, 1);
    store.set(16, 0, 5, 1);
    // Wall rising at x=16, y=1, z=5 — should occlude the +Y face corner of voxel (15, 0, 5)!
    store.set(16, 1, 5, 2);

    const vertsChunk0 = meshChunk(store, chunkKey(0, 0, 0));
    // Verify at least one vertex on chunk 0 has AO < 1.0 due to the wall in chunk 1
    let minAo = 1;
    for (let i = 0; i < vertsChunk0.length; i += FLOATS_PER_VERTEX) {
      const faceIdx = vertsChunk0[i + 3];
      if (faceIdx === 2) {
        minAo = Math.min(minAo, vertsChunk0[i + 5]);
      }
    }
    expect(minAo).toBeLessThan(1);
  });
});
