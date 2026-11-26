import { AIR, CHUNK_SHIFT, CHUNK_SIZE } from '../core/types.js';
import { ChunkStore, unpackChunkKey } from '../core/chunks.js';

export const FLOATS_PER_VERTEX = 6; // x, y, z, faceIdx, matId, ao

interface FaceSpec {
  faceIdx: number;
  normal: [number, number, number];
  uDir: [number, number, number];
  vDir: [number, number, number];
  planeOffset: number; // 1 for +normal faces, 0 for -normal faces
}

/**
 * All 6 cardinal faces with guaranteed right-handed CCW winding: (uDir x vDir) == normal.
 */
export const FACE_SPECS: FaceSpec[] = [
  { faceIdx: 0, normal: [1, 0, 0], uDir: [0, 1, 0], vDir: [0, 0, 1], planeOffset: 1 },  // +X
  { faceIdx: 1, normal: [-1, 0, 0], uDir: [0, 0, 1], vDir: [0, 1, 0], planeOffset: 0 }, // -X
  { faceIdx: 2, normal: [0, 1, 0], uDir: [0, 0, 1], vDir: [1, 0, 0], planeOffset: 1 },  // +Y
  { faceIdx: 3, normal: [0, -1, 0], uDir: [1, 0, 0], vDir: [0, 0, 1], planeOffset: 0 }, // -Y
  { faceIdx: 4, normal: [0, 0, 1], uDir: [1, 0, 0], vDir: [0, 1, 0], planeOffset: 1 },  // +Z
  { faceIdx: 5, normal: [0, 0, -1], uDir: [0, 1, 0], vDir: [1, 0, 0], planeOffset: 0 }  // -Z
];

class VertexWriter {
  data: Float32Array;
  length = 0;

  constructor(initialFloats = 4096) {
    this.data = new Float32Array(initialFloats);
  }

  private ensure(extra: number): void {
    if (this.length + extra <= this.data.length) return;
    const next = new Float32Array(Math.max(this.length + extra, this.data.length * 2));
    next.set(this.data);
    this.data = next;
  }

  pushVertex(x: number, y: number, z: number, faceIdx: number, matId: number, ao: number): void {
    this.ensure(FLOATS_PER_VERTEX);
    const d = this.data;
    let i = this.length;
    d[i++] = x;
    d[i++] = y;
    d[i++] = z;
    d[i++] = faceIdx;
    d[i++] = matId;
    d[i++] = ao;
    this.length = i;
  }

  finish(): Float32Array {
    return this.data.subarray(0, this.length);
  }
}

/**
 * Compute classic 0fps/MagicaVoxel corner ambient occlusion (0..3, where 3 = fully open).
 */
export function vertexAO(side1: boolean, side2: boolean, corner: boolean): number {
  if (side1 && side2) return 0;
  return 3 - (Number(side1) + Number(side2) + Number(corner));
}

export type TranslucentPredicate = (matId: number) => boolean;

/**
 * Greedy-mesh a single 16x16x16 chunk with exact cross-chunk per-vertex AO and quad diagonal flipping.
 * When `isTranslucent` is supplied, opaque faces are never culled by translucent neighbors (so riverbeds
 * and window interiors remain visible), and `pass` selects opaque vs translucent faces (or 'all').
 */
function meshChunkInternal(
  store: ChunkStore,
  key: number,
  isTranslucent: TranslucentPredicate | undefined,
  pass: 'all' | 'opaque' | 'translucent'
): Float32Array {
  const chunk = store.chunks.get(key);
  if (!chunk) return new Float32Array(0);

  const [cx, cy, cz] = unpackChunkKey(key);
  const bx = cx << CHUNK_SHIFT;
  const by = cy << CHUNK_SHIFT;
  const bz = cz << CHUNK_SHIFT;

  const isOpaque = (x: number, y: number, z: number): boolean => {
    const id = store.get(x, y, z);
    if (id === AIR) return false;
    return isTranslucent ? !isTranslucent(id) : true;
  };

  const out = new VertexWriter(4096);
  const maskMat = new Uint16Array(CHUNK_SIZE * CHUNK_SIZE);
  const maskAo = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE); // 2 bits per corner: ao0<<6 | ao1<<4 | ao2<<2 | ao3
  const maskUniform = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE); // 1 if all 4 corners have equal AO

  for (const spec of FACE_SPECS) {
    const [nx, ny, nz] = spec.normal;
    const [ux, uy, uz] = spec.uDir;
    const [vx, vy, vz] = spec.vDir;
    const dAxis = nx !== 0 ? 0 : ny !== 0 ? 1 : 2;
    const uAxis = ux !== 0 ? 0 : uy !== 0 ? 1 : 2;
    const vAxis = vx !== 0 ? 0 : vy !== 0 ? 1 : 2;

    const coords = [0, 0, 0];
    for (let d = 0; d < CHUNK_SIZE; d++) {
      maskMat.fill(0);
      maskAo.fill(0);
      maskUniform.fill(0);

      let anyFace = false;
      coords[dAxis] = d;
      for (let v = 0; v < CHUNK_SIZE; v++) {
        coords[vAxis] = v;
        const rowOff = v * CHUNK_SIZE;
        for (let u = 0; u < CHUNK_SIZE; u++) {
          coords[uAxis] = u;
          const wx = bx + coords[0];
          const wy = by + coords[1];
          const wz = bz + coords[2];
          const matId = store.get(wx, wy, wz);
          if (matId === AIR) continue;

          const selfTrans = isTranslucent ? isTranslucent(matId) : false;
          if (pass === 'opaque' && selfTrans) continue;
          if (pass === 'translucent' && !selfTrans) continue;

          // Cull hidden internal face
          const fx = wx + nx;
          const fy = wy + ny;
          const fz = wz + nz;
          const neighborId = store.get(fx, fy, fz);
          if (neighborId !== AIR) {
            const neighborTrans = isTranslucent ? isTranslucent(neighborId) : false;
            if (!selfTrans && !neighborTrans) continue; // opaque-to-opaque hidden
            if (selfTrans && (!neighborTrans || neighborId === matId)) continue; // water-to-solid or water-to-water hidden
          }

          // Compute 4 corner AO values on the neighbor plane (fx, fy, fz) against opaque blockers only
          const sUneg = isOpaque(fx - ux, fy - uy, fz - uz);
          const sUpos = isOpaque(fx + ux, fy + uy, fz + uz);
          const sVneg = isOpaque(fx - vx, fy - vy, fz - vz);
          const sVpos = isOpaque(fx + vx, fy + vy, fz + vz);

          const c00 = isOpaque(fx - ux - vx, fy - uy - vy, fz - uz - vz);
          const c10 = isOpaque(fx + ux - vx, fy + uy - vy, fz + uz - vz);
          const c11 = isOpaque(fx + ux + vx, fy + uy + vy, fz + uz + vz);
          const c01 = isOpaque(fx - ux + vx, fy - uy + vy, fz - uz + vz);

          const ao0 = vertexAO(sUneg, sVneg, c00);
          const ao1 = vertexAO(sUpos, sVneg, c10);
          const ao2 = vertexAO(sUpos, sVpos, c11);
          const ao3 = vertexAO(sUneg, sVpos, c01);

          const idx = rowOff + u;
          maskMat[idx] = matId;
          maskAo[idx] = (ao0 << 6) | (ao1 << 4) | (ao2 << 2) | ao3;
          maskUniform[idx] = ao0 === ao1 && ao1 === ao2 && ao2 === ao3 ? 1 : 0;
          anyFace = true;
        }
      }

      if (!anyFace) continue;

      // Greedy merge over the 16x16 slice
      for (let v = 0; v < CHUNK_SIZE; v++) {
        for (let u = 0; u < CHUNK_SIZE; u++) {
          const idx = v * CHUNK_SIZE + u;
          const matId = maskMat[idx];
          if (matId === AIR) continue;

          const aoPack = maskAo[idx];
          const uniform = maskUniform[idx];

          let width = 1;
          let height = 1;

          if (uniform) {
            while (
              u + width < CHUNK_SIZE &&
              maskMat[idx + width] === matId &&
              maskAo[idx + width] === aoPack &&
              maskUniform[idx + width] === 1
            ) {
              width++;
            }
            outer: while (v + height < CHUNK_SIZE) {
              const rowBase = (v + height) * CHUNK_SIZE + u;
              for (let k = 0; k < width; k++) {
                if (
                  maskMat[rowBase + k] !== matId ||
                  maskAo[rowBase + k] !== aoPack ||
                  maskUniform[rowBase + k] !== 1
                ) {
                  break outer;
                }
              }
              height++;
            }
          }

          // Clear consumed cells
          for (let dv = 0; dv < height; dv++) {
            const rowBase = (v + dv) * CHUNK_SIZE + u;
            for (let du = 0; du < width; du++) {
              maskMat[rowBase + du] = AIR;
            }
          }

          // Compute world-space quad origin (corner c0)
          const origin = [bx, by, bz];
          origin[dAxis] += d + spec.planeOffset;
          origin[uAxis] += u;
          origin[vAxis] += v;

          const x0 = origin[0];
          const y0 = origin[1];
          const z0 = origin[2];

          const x1 = x0 + ux * width;
          const y1 = y0 + uy * width;
          const z1 = z0 + uz * width;

          const x2 = x1 + vx * height;
          const y2 = y1 + vy * height;
          const z2 = z1 + vz * height;

          const x3 = x0 + vx * height;
          const y3 = y0 + vy * height;
          const z3 = z0 + vz * height;

          const ao0 = ((aoPack >> 6) & 3) / 3;
          const ao1 = ((aoPack >> 4) & 3) / 3;
          const ao2 = ((aoPack >> 2) & 3) / 3;
          const ao3 = (aoPack & 3) / 3;

          // Flip quad diagonal when c0+c2 is darker than c1+c3 to avoid AO interpolation artifacts
          if (ao0 + ao2 < ao1 + ao3) {
            out.pushVertex(x1, y1, z1, spec.faceIdx, matId, ao1);
            out.pushVertex(x2, y2, z2, spec.faceIdx, matId, ao2);
            out.pushVertex(x3, y3, z3, spec.faceIdx, matId, ao3);

            out.pushVertex(x1, y1, z1, spec.faceIdx, matId, ao1);
            out.pushVertex(x3, y3, z3, spec.faceIdx, matId, ao3);
            out.pushVertex(x0, y0, z0, spec.faceIdx, matId, ao0);
          } else {
            out.pushVertex(x0, y0, z0, spec.faceIdx, matId, ao0);
            out.pushVertex(x1, y1, z1, spec.faceIdx, matId, ao1);
            out.pushVertex(x2, y2, z2, spec.faceIdx, matId, ao2);

            out.pushVertex(x0, y0, z0, spec.faceIdx, matId, ao0);
            out.pushVertex(x2, y2, z2, spec.faceIdx, matId, ao2);
            out.pushVertex(x3, y3, z3, spec.faceIdx, matId, ao3);
          }
        }
      }
    }
  }

  return out.finish();
}

export function meshChunk(store: ChunkStore, key: number, isTranslucent?: TranslucentPredicate): Float32Array {
  return meshChunkInternal(store, key, isTranslucent, 'all');
}

export function meshChunkSplit(
  store: ChunkStore,
  key: number,
  isTranslucent?: TranslucentPredicate
): { opaque: Float32Array; translucent: Float32Array } {
  if (!isTranslucent) {
    return { opaque: meshChunkInternal(store, key, undefined, 'all'), translucent: new Float32Array(0) };
  }
  return {
    opaque: meshChunkInternal(store, key, isTranslucent, 'opaque'),
    translucent: meshChunkInternal(store, key, isTranslucent, 'translucent')
  };
}

export function meshAllChunks(store: ChunkStore, isTranslucent?: TranslucentPredicate): Map<number, Float32Array> {
  const result = new Map<number, Float32Array>();
  for (const key of store.chunks.keys()) {
    const verts = meshChunk(store, key, isTranslucent);
    if (verts.length > 0) result.set(key, verts);
  }
  return result;
}
