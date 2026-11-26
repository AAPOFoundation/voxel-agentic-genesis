import { AIR, CHUNK_SHIFT, CHUNK_SIZE } from '../core/types.js';
import { unpackChunkKey } from '../core/chunks.js';
import type { World } from '../core/world.js';
import type { ExportResult } from './types.js';

function writeAscii(buf: Uint8Array, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) buf[offset + i] = text.charCodeAt(i);
}

function makeChunk(id: string, content: Uint8Array, children: Uint8Array = new Uint8Array(0)): Uint8Array {
  const out = new Uint8Array(12 + content.byteLength + children.byteLength);
  const dv = new DataView(out.buffer);
  writeAscii(out, 0, id);
  dv.setUint32(4, content.byteLength, true);
  dv.setUint32(8, children.byteLength, true);
  out.set(content, 12);
  out.set(children, 12 + content.byteLength);
  return out;
}

/**
 * Export a World's occupied macro voxel volume & palette to MagicaVoxel `.vox` (RIFF VOX v150).
 * Automatically tight-crops to occupied bounds (up to MagicaVoxel's 256x256x256 single-model limit)
 * and converts Y-up `(x, y, z)` to MagicaVoxel Z-up `(x, depth - 1 - z, y)`.
 */
export function exportVox(world: World): ExportResult {
  const bounds = world.composite.bounds();
  if (!bounds) {
    throw new Error('Cannot export an empty world to .vox.');
  }

  const sizeX = Math.min(256, bounds.maxX - bounds.minX + 1);
  const sizeY = Math.min(256, bounds.maxZ - bounds.minZ + 1); // MagicaVoxel Y = our Z depth
  const sizeZ = Math.min(256, bounds.maxY - bounds.minY + 1); // MagicaVoxel Z = our Y height

  // Build 1..255 MagicaVoxel palette from world materials (nearest-RGB fallback if >255 materials)
  const materials = world.materials.list();
  const palette = new Uint8Array(256 * 4);
  const matToVoxIdx = new Map<number, number>();
  const paletteRgb: [number, number, number][] = [];

  for (const m of materials) {
    if (paletteRgb.length < 255) {
      const voxIdx = paletteRgb.length + 1; // 1-based!
      matToVoxIdx.set(m.id, voxIdx);
      paletteRgb.push(m.rgb);
      const pOff = (voxIdx - 1) * 4; // RGBA chunk stores index 1 at slot 0..3
      palette[pOff] = m.rgb[0];
      palette[pOff + 1] = m.rgb[1];
      palette[pOff + 2] = m.rgb[2];
      palette[pOff + 3] = Math.round(m.opacity * 255);
    } else {
      let best = 1;
      let bestD = Infinity;
      for (let i = 0; i < paletteRgb.length; i++) {
        const pr = paletteRgb[i];
        const d = (pr[0] - m.rgb[0]) ** 2 + (pr[1] - m.rgb[1]) ** 2 + (pr[2] - m.rgb[2]) ** 2;
        if (d < bestD) {
          bestD = d;
          best = i + 1;
        }
      }
      matToVoxIdx.set(m.id, best);
    }
  }

  // Collect all occupied voxels inside the 256^3 cropped volume
  const voxels: number[] = [];
  for (const [key, chunk] of world.composite.chunks) {
    const [cx, cy, cz] = unpackChunkKey(key);
    const bx = cx << CHUNK_SHIFT;
    const by = cy << CHUNK_SHIFT;
    const bz = cz << CHUNK_SHIFT;
    for (let ly = 0; ly < CHUNK_SIZE; ly++) {
      const wy = by + ly;
      const vz = wy - bounds.minY;
      if (vz < 0 || vz >= sizeZ) continue;
      const yOff = ly << 8;
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        const wz = bz + lz;
        const vyRaw = wz - bounds.minZ;
        if (vyRaw < 0 || vyRaw >= sizeY) continue;
        const vy = sizeY - 1 - vyRaw;
        const zOff = yOff | (lz << 4);
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          const id = chunk[zOff | lx];
          if (id === AIR) continue;
          const wx = bx + lx;
          const vx = wx - bounds.minX;
          if (vx < 0 || vx >= sizeX) continue;
          voxels.push(vx, vy, vz, matToVoxIdx.get(id) ?? 1);
        }
      }
    }
  }

  const numVoxels = voxels.length / 4;

  // SIZE chunk (12 bytes)
  const sizeContent = new Uint8Array(12);
  const sizeDv = new DataView(sizeContent.buffer);
  sizeDv.setUint32(0, sizeX, true);
  sizeDv.setUint32(4, sizeY, true);
  sizeDv.setUint32(8, sizeZ, true);
  const sizeChunk = makeChunk('SIZE', sizeContent);

  // XYZI chunk (4 + 4*N bytes)
  const xyziContent = new Uint8Array(4 + voxels.length);
  new DataView(xyziContent.buffer).setUint32(0, numVoxels, true);
  xyziContent.set(voxels, 4);
  const xyziChunk = makeChunk('XYZI', xyziContent);

  // RGBA chunk (1024 bytes)
  const rgbaChunk = makeChunk('RGBA', palette);

  // MAIN container
  const children = new Uint8Array(sizeChunk.byteLength + xyziChunk.byteLength + rgbaChunk.byteLength);
  let off = 0;
  children.set(sizeChunk, off); off += sizeChunk.byteLength;
  children.set(xyziChunk, off); off += xyziChunk.byteLength;
  children.set(rgbaChunk, off);
  const mainChunk = makeChunk('MAIN', new Uint8Array(0), children);

  // 8-byte VOX file header ('VOX ' + version 150)
  const vox = new Uint8Array(8 + mainChunk.byteLength);
  writeAscii(vox, 0, 'VOX ');
  new DataView(vox.buffer).setUint32(4, 150, true);
  vox.set(mainChunk, 8);

  return {
    format: 'vox',
    bytes: vox,
    voxels: numVoxels
  };
}
