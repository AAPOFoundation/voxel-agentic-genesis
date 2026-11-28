import { AIR, CARVE, type Bounds3, type MaterialDef, type MicroAssetDef, type MicroInstance, type PointLightDef } from '../core/types.js';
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
  shared?: Record<string, unknown>;
  layerBoundsLookup: (name?: string) => Bounds3 | null;
  layerAtLookup?: (x: number, y: number, z: number) => string | null;
}

export function createBuilderContext(opts: SandboxContextOptions) {
  const combinedSeed = hashInts(opts.worldSeed, opts.layerSeed);
  const rng = mulberry32(combinedSeed);
  const noise = createNoise(combinedSeed);
  const registeredMaterials: string[] = [];
  const lintWarnings: string[] = [];
  let outOfBoundsWrites = 0;
  let totalWrites = 0;
  let readsBelow = false;

  const pushWarn = (msg: string) => {
    if (lintWarnings.length < 16 && !lintWarnings.includes(msg)) lintWarnings.push(msg);
  };

  const writer: VoxelWriter = {
    resolveMat(mat: MatInput): number {
      if (typeof mat === 'number') return mat;
      return opts.materials.idOf(mat);
    },
    setRaw(x: number, y: number, z: number, id: number): void {
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
      const ix = Math.floor(x);
      const iy = Math.floor(y);
      const iz = Math.floor(z);
      if (!opts.target.inBounds(ix, iy, iz)) {
        outOfBoundsWrites++;
        return;
      }
      opts.target.set(ix, iy, iz, id);
      totalWrites++;
    },
    getLocal(x: number, y: number, z: number): number {
      return opts.target.get(Math.floor(x), Math.floor(y), Math.floor(z));
    }
  };

  // D1 guard: catch NaN arguments immediately & warn when any SDK helper writes 0 voxels (guessed-wrong keys)
  function guard<T extends Record<string, unknown>>(ns: string, api: T): T {
    const out: Record<string, unknown> = {};
    for (const [k, fn] of Object.entries(api)) {
      if (typeof fn !== 'function') {
        out[k] = fn;
        continue;
      }
      out[k] = (...args: unknown[]) => {
        const chk = (v: unknown, p: string, depth: number): void => {
          if (depth > 3) return;
          if (typeof v === 'number' && !Number.isFinite(v)) {
            throw new Error(`ctx.${ns}.${k}: ${p} is ${v}`);
          }
          if (v && typeof v === 'object' && !Array.isArray(v)) {
            for (const [kk, vv] of Object.entries(v)) chk(vv, `${p}.${kk}`, depth + 1);
          }
        };
        args.forEach((a, i) => chk(a, `arg${i}`, 0));
        const before = totalWrites;
        const result = (fn as (...a: unknown[]) => unknown)(...args);
        if (totalWrites === before && k !== 'set' && k !== 'carve' && k !== 'unsetBox') {
          const keys =
            args[0] && typeof args[0] === 'object' && !Array.isArray(args[0])
              ? ` — got keys {${Object.keys(args[0] as object).join(',')}}`
              : '';
          pushWarn(`ctx.${ns}.${k} wrote 0 voxels${keys}; check exact signature in SDK_CHEATSHEET.`);
        }
        return result;
      };
    }
    return out as T;
  }

  function mat(
    name: string,
    def: Omit<MaterialDef, 'name' | 'rgb'> & { rgb: string | [number, number, number] }
  ): number {
    const prev = opts.materials.has(name) ? opts.materials.get(opts.materials.idOf(name)) : undefined;
    const id = opts.materials.define(name, def);
    const curr = opts.materials.get(id);
    if (
      prev &&
      curr &&
      (prev.rgb[0] !== curr.rgb[0] ||
        prev.rgb[1] !== curr.rgb[1] ||
        prev.rgb[2] !== curr.rgb[2] ||
        Math.abs(prev.opacity - curr.opacity) > 0.01)
    ) {
      pushWarn(`Material "${name}" redefined (global palette affects all layers using it).`);
    }
    if (!registeredMaterials.includes(name)) registeredMaterials.push(name);
    return id;
  }

  function set(x: number, y: number, z: number, material: MatInput): void {
    writer.setRaw(x, y, z, writer.resolveMat(material));
  }

  function carve(x: number, y: number, z: number): void {
    writer.setRaw(x, y, z, CARVE);
  }

  function unset(x: number, y: number, z: number): void {
    writer.setRaw(x, y, z, AIR);
  }

  const groundQuery = (x: number, z: number): number => {
    readsBelow = true;
    return opts.below.groundY(Math.floor(x), Math.floor(z));
  };

  function surface(x: number, z: number): { y: number; mat: string; layer: string | null } | null {
    readsBelow = true;
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const gy = opts.below.groundY(ix, iz);
    if (gy < 0) return null;
    const id = opts.below.get(ix, gy, iz);
    const m = opts.materials.get(id);
    return {
      y: gy,
      mat: m?.name ?? String(id),
      layer: opts.layerAtLookup ? opts.layerAtLookup(ix, gy, iz) : null
    };
  }

  const query = {
    w: opts.w,
    d: opts.d,
    h: opts.h,
    groundY: groundQuery,
    surface,
    get: (x: number, y: number, z: number) => {
      readsBelow = true;
      const id = opts.below.get(Math.floor(x), Math.floor(y), Math.floor(z));
      return id ? (opts.materials.get(id)?.name ?? null) : null;
    },
    isAir: (x: number, y: number, z: number) => {
      readsBelow = true;
      return opts.below.isAir(Math.floor(x), Math.floor(y), Math.floor(z));
    },
    bounds: (layerName?: string) => opts.layerBoundsLookup(layerName)
  };

  const prim = guard('prim', createPrimitives(writer));
  const arch = guard('arch', createArch(writer, groundQuery));
  const flora = guard('flora', createFlora(writer, rng));
  const terrain = guard('terrain', createTerrain(writer, noise, rng, groundQuery));
  const asset = createAssets(writer);
  const micro = createMicroApi({
    materials: opts.materials,
    knownAssets: opts.knownMicroAssets ?? new Map(),
    layerAssets: opts.layerMicroAssets ?? new Map(),
    layerInstances: opts.layerMicroInstances ?? [],
    rng,
    groundQuery,
    onWarning: pushWarn
  });

  /**
   * P5: Seeded Poisson-disk surface-grounded scatterer (guarantees trees, lamps, rocks never float,
   * never spawn in water, and respect slope/clearance/material filters).
   */
  function scatter(sOpts: {
    region:
      | [number, number, number, number]
      | { cx: number; cz: number; r: number }
      | { frames: Array<{ x: number; z: number; nx: number; nz: number }>; side: 1 | -1 | 0; offset: [number, number] };
    spacing: number;
    count?: number;
    on?: string[];
    avoid?: string[];
    layers?: string[];
    excludeLayers?: string[];
    terrainOnly?: boolean;
    maxSlope?: number;
    clearance?: number;
    margin?: number;
    place: (p: { x: number; y: number; z: number; i: number; rng: () => number }) => void;
  }): { placed: number; rejected: { material: number; slope: number; clearance: number; edge: number } } {
    readsBelow = true;
    const spacing = Math.max(1.5, sOpts.spacing);
    const spacing2 = spacing * spacing;
    const maxCount = Math.max(1, Math.floor(sOpts.count ?? 80));
    const maxSlope = sOpts.maxSlope ?? 3;
    const clearance = Math.max(1, Math.floor(sOpts.clearance ?? 3));
    const margin = Math.max(0, Math.floor(sOpts.margin ?? 2));
    const onSet = sOpts.on ? new Set(sOpts.on) : null;
    const avoidSet = sOpts.avoid ? new Set(sOpts.avoid) : null;
    const layerSet = sOpts.layers ? new Set(sOpts.layers) : null;
    const excludeSet = sOpts.excludeLayers ? new Set(sOpts.excludeLayers) : null;
    // Safe-by-default: when neither `on` nor `layers` is given, keep scatter off roofs/structures!
    const autoTerrainOnly =
      sOpts.terrainOnly !== false && !onSet && !layerSet && !excludeSet;

    const accepted: Array<[number, number]> = [];
    const rejected = { material: 0, slope: 0, clearance: 0, edge: 0 };

    const sampleCandidate = (): [number, number] | null => {
      const reg = sOpts.region;
      if (Array.isArray(reg)) {
        const [x1, z1, x2, z2] = reg;
        const loX = Math.min(x1, x2), hiX = Math.max(x1, x2);
        const loZ = Math.min(z1, z2), hiZ = Math.max(z1, z2);
        return [Math.floor(loX + rng() * (hiX - loX + 1)), Math.floor(loZ + rng() * (hiZ - loZ + 1))];
      }
      if ('cx' in reg) {
        const a = rng() * Math.PI * 2;
        const rr = Math.sqrt(rng()) * reg.r;
        return [Math.round(reg.cx + Math.cos(a) * rr), Math.round(reg.cz + Math.sin(a) * rr)];
      }
      if (!reg.frames.length) return null;
      const f = reg.frames[Math.floor(rng() * reg.frames.length)];
      const side = reg.side === 0 ? (rng() < 0.5 ? -1 : 1) : reg.side;
      const off = reg.offset[0] + rng() * (reg.offset[1] - reg.offset[0]);
      return [Math.round(f.x + f.nx * side * off), Math.round(f.z + f.nz * side * off)];
    };

    const attempts = Math.min(5000, maxCount * 28);
    let placed = 0;
    for (let a = 0; a < attempts && placed < maxCount; a++) {
      const pt = sampleCandidate();
      if (!pt) break;
      const [x, z] = pt;
      if (x < margin || z < margin || x >= opts.w - margin || z >= opts.d - margin) {
        rejected.edge++;
        continue;
      }
      let tooClose = false;
      for (const [ax, az] of accepted) {
        if ((ax - x) ** 2 + (az - z) ** 2 < spacing2) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      const surf = surface(x, z);
      if (!surf || surf.y < 0) {
        rejected.edge++;
        continue;
      }
      const id = opts.below.get(x, surf.y, z);
      const rec = opts.materials.get(id);
      if ((rec?.opacity ?? 1) < 0.99) {
        rejected.material++;
        continue;
      }
      if (onSet && !onSet.has(surf.mat)) {
        rejected.material++;
        continue;
      }
      if (avoidSet && avoidSet.has(surf.mat)) {
        rejected.material++;
        continue;
      }
      if (layerSet && (!surf.layer || !layerSet.has(surf.layer))) {
        rejected.material++;
        continue;
      }
      if (excludeSet && surf.layer && excludeSet.has(surf.layer)) {
        rejected.material++;
        continue;
      }
      if (autoTerrainOnly && surf.layer && !/terrain|ground|island|hill|plinth|land|base|snow|meadow/i.test(surf.layer)) {
        rejected.material++;
        continue;
      }

      // Slope check across 4 neighbors
      const nHeights = [
        opts.below.groundY(x + 1, z),
        opts.below.groundY(x - 1, z),
        opts.below.groundY(x, z + 1),
        opts.below.groundY(x, z - 1)
      ];
      if (nHeights.some(ny => ny < 0 || Math.abs(ny - surf.y) > maxSlope)) {
        rejected.slope++;
        continue;
      }

      // Vertical clearance check
      let clear = true;
      for (let cy = 1; cy <= clearance; cy++) {
        if (surf.y + cy >= opts.h || !opts.below.isAir(x, surf.y + cy, z)) {
          clear = false;
          break;
        }
      }
      if (!clear) {
        rejected.clearance++;
        continue;
      }

      accepted.push([x, z]);
      sOpts.place({ x, y: surf.y + 1, z, i: placed, rng });
      placed++;
    }

    if (sOpts.count && placed < Math.ceil(sOpts.count * 0.5)) {
      pushWarn(
        `ctx.scatter placed ${placed}/${sOpts.count} (rejected: mat=${rejected.material}, slope=${rejected.slope}, clear=${rejected.clearance}, edge=${rejected.edge}).`
      );
    }
    return { placed, rejected };
  }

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
    shared: opts.shared ?? {},
    mat,
    set,
    carve,
    unset,
    light,
    query,
    scatter,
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
    getStats: () => {
      const warnings = [...lintWarnings];
      if (outOfBoundsWrites > 0) {
        warnings.push(`Clipped ${outOfBoundsWrites} out-of-bounds voxel write(s) outside [${opts.w}, ${opts.d}, ${opts.h}].`);
      }
      return {
        registeredMaterials,
        warnings,
        readsBelow
      };
    }
  };
}
