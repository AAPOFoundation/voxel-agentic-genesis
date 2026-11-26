import { CARVE, type Bounds3, type MaterialDef, type MicroAssetDef, type MicroInstance, type PointLightDef } from '../core/types.js';
import type { ChunkStore } from '../core/chunks.js';
import { parseColor, type MaterialRegistry } from '../core/materials.js';
import { createNoise, hashInts, mulberry32 } from '../core/rng.js';
import { createPrimitives, type MatInput, type VoxelWriter } from './primitives.js';
import { createArch } from './arch.js';
import { createFlora } from './flora.js';
import { createTerrain } from './terrain.js';
import { createAssets } from './assets.js';
import { createMicroApi } from './micro.js';

export interface SandboxContextOptions {
  worldSeed: number;
  layerSeed: number;
  w: number;
  d: number;
  h: number;
  target: ChunkStore;
  below: ChunkStore;
  materials: MaterialRegistry;
  knownMicroAssets?: Map<string, MicroAssetDef>;
  layerMicroAssets?: Map<string, MicroAssetDef>;
  layerMicroInstances?: MicroInstance[];
  layerLights?: PointLightDef[];
  layerBoundsLookup: (name?: string) => Bounds3 | null;
}

export function createBuilderContext(opts: SandboxContextOptions) {
  const combinedSeed = hashInts(opts.worldSeed, opts.layerSeed);
  const rng = mulberry32(combinedSeed);
  const noise = createNoise(combinedSeed);
  const registeredMaterials: string[] = [];
  let outOfBoundsWrites = 0;

  const writer: VoxelWriter = {
    resolveMat(mat: MatInput): number {
      if (typeof mat === 'number') return mat;
      return opts.materials.idOf(mat);
    },
    setRaw(x: number, y: number, z: number, id: number): void {
      const ix = Math.floor(x);
      const iy = Math.floor(y);
      const iz = Math.floor(z);
      if (!opts.target.inBounds(ix, iy, iz)) {
        outOfBoundsWrites++;
        return;
      }
      opts.target.set(ix, iy, iz, id);
    },
    getLocal(x: number, y: number, z: number): number {
      return opts.target.get(Math.floor(x), Math.floor(y), Math.floor(z));
    }
  };

  function mat(
    name: string,
    def: Omit<MaterialDef, 'name' | 'rgb'> & { rgb: string | [number, number, number] }
  ): number {
    const id = opts.materials.define(name, def);
    if (!registeredMaterials.includes(name)) registeredMaterials.push(name);
    return id;
  }

  function set(x: number, y: number, z: number, material: MatInput): void {
    writer.setRaw(x, y, z, writer.resolveMat(material));
  }

  function carve(x: number, y: number, z: number): void {
    writer.setRaw(x, y, z, CARVE);
  }

  const query = {
    w: opts.w,
    d: opts.d,
    h: opts.h,
    groundY: (x: number, z: number) => opts.below.groundY(x, z),
    get: (x: number, y: number, z: number) => {
      const id = opts.below.get(Math.floor(x), Math.floor(y), Math.floor(z));
      return id ? (opts.materials.get(id)?.name ?? null) : null;
    },
    isAir: (x: number, y: number, z: number) => opts.below.isAir(Math.floor(x), Math.floor(y), Math.floor(z)),
    bounds: (layerName?: string) => opts.layerBoundsLookup(layerName)
  };

  const prim = createPrimitives(writer);
  const arch = createArch(writer);
  const flora = createFlora(writer, rng);
  const terrain = createTerrain(writer, noise, rng, (x, z) => opts.below.groundY(x, z));
  const asset = createAssets(writer);
  const micro = createMicroApi({
    materials: opts.materials,
    knownAssets: opts.knownMicroAssets ?? new Map(),
    layerAssets: opts.layerMicroAssets ?? new Map(),
    layerInstances: opts.layerMicroInstances ?? [],
    rng
  });

  function light(
    x: number,
    y: number,
    z: number,
    lightOpts?: { color?: string | [number, number, number]; intensity?: number; radius?: number }
  ): void {
    const col = lightOpts?.color ? parseColor(lightOpts.color) : ([255, 198, 112] as [number, number, number]);
    opts.layerLights?.push({
      pos: [x, y, z],
      color: col,
      intensity: Math.max(0.1, Math.min(8, lightOpts?.intensity ?? 1.6)),
      radius: Math.max(2, Math.min(48, lightOpts?.radius ?? 14))
    });
  }

  const ctx = {
    w: opts.w,
    d: opts.d,
    h: opts.h,
    mat,
    set,
    carve,
    light,
    query,
    prim,
    arch,
    flora,
    terrain,
    asset,
    micro,
    rng,
    noise2D: noise.noise2D,
    noise3D: noise.noise3D,
    fbm2D: noise.fbm2D,
    fbm3D: noise.fbm3D
  };

  return {
    ctx,
    getStats: () => ({
      registeredMaterials,
      warnings:
        outOfBoundsWrites > 0
          ? [`Clipped ${outOfBoundsWrites} out-of-bounds voxel write(s) outside [${opts.w}, ${opts.d}, ${opts.h}].`]
          : []
    })
  };
}
