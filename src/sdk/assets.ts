import type { MatInput, VoxelWriter } from './primitives.js';

export interface AssetBuilder {
  set(x: number, y: number, z: number, mat: MatInput): void;
  box(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, mat: MatInput): void;
}

export type AssetFn = (a: AssetBuilder) => void;

export function createAssets(w: VoxelWriter) {
  const defs = new Map<string, [number, number, number, MatInput][]>();

  function define(name: string, fn: AssetFn): void {
    const cells: [number, number, number, MatInput][] = [];
    const builder: AssetBuilder = {
      set(x, y, z, mat) {
        cells.push([Math.floor(x), Math.floor(y), Math.floor(z), mat]);
      },
      box(x1, y1, z1, x2, y2, z2, mat) {
        for (let y = Math.floor(Math.min(y1, y2)); y <= Math.floor(Math.max(y1, y2)); y++) {
          for (let z = Math.floor(Math.min(z1, z2)); z <= Math.floor(Math.max(z1, z2)); z++) {
            for (let x = Math.floor(Math.min(x1, x2)); x <= Math.floor(Math.max(x1, x2)); x++) {
              cells.push([x, y, z, mat]);
            }
          }
        }
      }
    };
    fn(builder);
    defs.set(name, cells);
  }

  function stamp(
    name: string,
    ox: number,
    oy: number,
    oz: number,
    opts?: { rot?: 0 | 1 | 2 | 3; paletteMap?: Record<string, MatInput> }
  ): void {
    const cells = defs.get(name);
    if (!cells) throw new Error(`Unknown asset "${name}". Define it first with ctx.asset.define(name, fn).`);
    const rot = (((opts?.rot ?? 0) % 4) + 4) % 4;
    const map = opts?.paletteMap ?? {};
    for (const [lx, ly, lz, mat] of cells) {
      const rx = rot === 0 ? lx : rot === 1 ? -lz : rot === 2 ? -lx : lz;
      const rz = rot === 0 ? lz : rot === 1 ? lx : rot === 2 ? -lz : -lx;
      const mapped = typeof mat === 'string' && Object.hasOwn(map, mat) ? map[mat] : mat;
      w.setRaw(Math.floor(ox + rx), Math.floor(oy + ly), Math.floor(oz + rz), w.resolveMat(mapped));
    }
  }

  return { define, stamp };
}
