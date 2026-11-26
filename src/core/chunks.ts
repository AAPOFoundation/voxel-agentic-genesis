import {
  AIR,
  CARVE,
  CHUNK_MASK,
  CHUNK_SHIFT,
  CHUNK_SIZE,
  CHUNK_VOLUME,
  type Bounds3,
  type SerializedChunk
} from './types.js';

/** Pack chunk coordinates (up to 64 chunks per axis = 1024x1024x1024 voxels) into one integer. */
export function chunkKey(cx: number, cy: number, cz: number): number {
  return (cy << 12) | (cz << 6) | cx;
}

export function unpackChunkKey(key: number): [number, number, number] {
  const cx = key & 63;
  const cz = (key >> 6) & 63;
  const cy = (key >> 12) & 63;
  return [cx, cy, cz];
}

export function localIndex(lx: number, ly: number, lz: number): number {
  return (ly << 8) | (lz << 4) | lx;
}

export class ChunkStore {
  readonly w: number;
  readonly d: number;
  readonly h: number;
  readonly chunks = new Map<number, Uint16Array>();

  constructor(w: number, d: number, h: number) {
    this.w = w;
    this.d = d;
    this.h = h;
  }

  inBounds(x: number, y: number, z: number): boolean {
    return x >= 0 && y >= 0 && z >= 0 && x < this.w && y < this.h && z < this.d;
  }

  get(x: number, y: number, z: number): number {
    if (!this.inBounds(x, y, z)) return AIR;
    const key = chunkKey(x >> CHUNK_SHIFT, y >> CHUNK_SHIFT, z >> CHUNK_SHIFT);
    const chunk = this.chunks.get(key);
    if (!chunk) return AIR;
    return chunk[localIndex(x & CHUNK_MASK, y & CHUNK_MASK, z & CHUNK_MASK)];
  }

  set(x: number, y: number, z: number, id: number): boolean {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    if (!this.inBounds(ix, iy, iz)) return false;
    const key = chunkKey(ix >> CHUNK_SHIFT, iy >> CHUNK_SHIFT, iz >> CHUNK_SHIFT);
    let chunk = this.chunks.get(key);
    const idx = localIndex(ix & CHUNK_MASK, iy & CHUNK_MASK, iz & CHUNK_MASK);
    if (!chunk) {
      if (id === AIR) return false;
      chunk = new Uint16Array(CHUNK_VOLUME);
      this.chunks.set(key, chunk);
    }
    if (chunk[idx] === id) return false;
    chunk[idx] = id;
    return true;
  }

  isAir(x: number, y: number, z: number): boolean {
    const v = this.get(x, y, z);
    return v === AIR || v === CARVE;
  }

  /** Highest solid (non-AIR, non-CARVE) Y coordinate in column (x, z), or -1 if empty. */
  groundY(x: number, z: number): number {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    if (ix < 0 || iz < 0 || ix >= this.w || iz >= this.d) return -1;
    const cx = ix >> CHUNK_SHIFT;
    const cz = iz >> CHUNK_SHIFT;
    const lx = ix & CHUNK_MASK;
    const lz = iz & CHUNK_MASK;
    const maxCy = (this.h - 1) >> CHUNK_SHIFT;
    for (let cy = maxCy; cy >= 0; cy--) {
      const chunk = this.chunks.get(chunkKey(cx, cy, cz));
      if (!chunk) continue;
      const topLy = Math.min(CHUNK_SIZE - 1, this.h - 1 - (cy << CHUNK_SHIFT));
      for (let ly = topLy; ly >= 0; ly--) {
        const v = chunk[localIndex(lx, ly, lz)];
        if (v !== AIR && v !== CARVE) {
          return (cy << CHUNK_SHIFT) + ly;
        }
      }
    }
    return -1;
  }

  /** Remove any chunks that became completely empty (all AIR). */
  pruneEmpty(): void {
    for (const [key, chunk] of this.chunks) {
      let any = false;
      for (let i = 0; i < chunk.length; i++) {
        if (chunk[i] !== AIR) {
          any = true;
          break;
        }
      }
      if (!any) this.chunks.delete(key);
    }
  }

  countSolid(): number {
    let n = 0;
    for (const chunk of this.chunks.values()) {
      for (let i = 0; i < chunk.length; i++) {
        const v = chunk[i];
        if (v !== AIR && v !== CARVE) n++;
      }
    }
    return n;
  }

  bounds(): Bounds3 | null {
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    let found = false;

    for (const [key, chunk] of this.chunks) {
      const [cx, cy, cz] = unpackChunkKey(key);
      const bx = cx << CHUNK_SHIFT;
      const by = cy << CHUNK_SHIFT;
      const bz = cz << CHUNK_SHIFT;
      for (let ly = 0; ly < CHUNK_SIZE; ly++) {
        const yOff = ly << 8;
        for (let lz = 0; lz < CHUNK_SIZE; lz++) {
          const zOff = yOff | (lz << 4);
          for (let lx = 0; lx < CHUNK_SIZE; lx++) {
            const v = chunk[zOff | lx];
            if (v !== AIR && v !== CARVE) {
              const x = bx + lx;
              const y = by + ly;
              const z = bz + lz;
              if (x < minX) minX = x;
              if (y < minY) minY = y;
              if (z < minZ) minZ = z;
              if (x > maxX) maxX = x;
              if (y > maxY) maxY = y;
              if (z > maxZ) maxZ = z;
              found = true;
            }
          }
        }
      }
    }
    return found ? { minX, minY, minZ, maxX, maxY, maxZ } : null;
  }

  clone(): ChunkStore {
    const copy = new ChunkStore(this.w, this.d, this.h);
    for (const [key, chunk] of this.chunks) {
      copy.chunks.set(key, new Uint16Array(chunk));
    }
    return copy;
  }

  clear(): void {
    this.chunks.clear();
  }

  serializeChunks(onlyKeys?: Iterable<number>): SerializedChunk[] {
    const out: SerializedChunk[] = [];
    const keys = onlyKeys ? [...onlyKeys] : [...this.chunks.keys()];
    for (const key of keys) {
      const chunk = this.chunks.get(key);
      if (!chunk) continue;
      const [cx, cy, cz] = unpackChunkKey(key);
      const rle: number[] = [];
      let cur = chunk[0];
      let run = 1;
      for (let i = 1; i < chunk.length; i++) {
        if (chunk[i] === cur) {
          run++;
        } else {
          rle.push(cur, run);
          cur = chunk[i];
          run = 1;
        }
      }
      rle.push(cur, run);
      if (rle.length === 2 && rle[0] === AIR) continue;
      out.push({ cx, cy, cz, rle });
    }
    return out;
  }

  static deserializeChunks(w: number, d: number, h: number, serialized: SerializedChunk[]): ChunkStore {
    const store = new ChunkStore(w, d, h);
    for (const sc of serialized) {
      const data = new Uint16Array(CHUNK_VOLUME);
      let pos = 0;
      for (let i = 0; i < sc.rle.length; i += 2) {
        const val = sc.rle[i];
        const count = sc.rle[i + 1];
        if (val !== AIR) data.fill(val, pos, pos + count);
        pos += count;
      }
      store.chunks.set(chunkKey(sc.cx, sc.cy, sc.cz), data);
    }
    return store;
  }
}
