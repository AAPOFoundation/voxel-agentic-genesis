import {
  AIR,
  CARVE,
  CHUNK_VOLUME,
  type Bounds3,
  type LayerInfo,
  type MicroAssetDef,
  type MicroInstance,
  type PointLightDef
} from './types.js';
import { ChunkStore, chunkKey, unpackChunkKey } from './chunks.js';

export interface Layer {
  name: string;
  seed: number;
  script: string;
  visible: boolean;
  order: number;
  store: ChunkStore;
  microAssets: Map<string, MicroAssetDef>;
  microInstances: MicroInstance[];
  lights: PointLightDef[];
  readsBelow?: boolean;
}

export function sortedLayers(layers: Layer[]): Layer[] {
  return [...layers].sort((a, b) => a.order - b.order);
}

/**
 * Composite visible layers in order.
 * - AIR (0) leaves lower layers intact.
 * - 1..65534 overwrites lower layers.
 * - CARVE (65535) explicitly clears lower layers to AIR (0).
 *
 * Returns the composited ChunkStore and the set of chunk keys whose voxels changed
 * (expanded by 1 chunk in all 26 neighbor directions for cross-chunk AO correctness).
 */
export function compositeLayers(
  w: number,
  d: number,
  h: number,
  layers: Layer[],
  prev?: ChunkStore
): { composite: ChunkStore; dirtyChunks: Set<number> } {
  const composite = new ChunkStore(w, d, h);
  const ordered = sortedLayers(layers).filter(l => l.visible);

  // Collect all active chunk keys across visible layers
  const activeKeys = new Set<number>();
  for (const layer of ordered) {
    for (const key of layer.store.chunks.keys()) {
      activeKeys.add(key);
    }
  }

  for (const key of activeKeys) {
    const out = new Uint16Array(CHUNK_VOLUME);
    let anySolid = false;
    for (const layer of ordered) {
      const src = layer.store.chunks.get(key);
      if (!src) continue;
      for (let i = 0; i < CHUNK_VOLUME; i++) {
        const v = src[i];
        if (v === AIR) continue;
        out[i] = v === CARVE ? AIR : v;
      }
    }
    for (let i = 0; i < CHUNK_VOLUME; i++) {
      if (out[i] !== AIR) {
        anySolid = true;
        break;
      }
    }
    if (anySolid) {
      composite.chunks.set(key, out);
    }
  }

  const changedKeys = new Set<number>();
  if (!prev) {
    for (const key of composite.chunks.keys()) changedKeys.add(key);
  } else {
    const union = new Set<number>([...prev.chunks.keys(), ...composite.chunks.keys()]);
    for (const key of union) {
      const a = prev.chunks.get(key);
      const b = composite.chunks.get(key);
      if (!a || !b) {
        changedKeys.add(key);
        continue;
      }
      for (let i = 0; i < CHUNK_VOLUME; i++) {
        if (a[i] !== b[i]) {
          changedKeys.add(key);
          break;
        }
      }
    }
  }

  // Expand dirty set to 26 neighbors so cross-chunk faces & AO stay exact
  const dirtyChunks = new Set<number>();
  for (const key of changedKeys) {
    const [cx, cy, cz] = unpackChunkKey(key);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = cx + dx;
          const ny = cy + dy;
          const nz = cz + dz;
          if (nx < 0 || ny < 0 || nz < 0) continue;
          const nKey = chunkKey(nx, ny, nz);
          if (composite.chunks.has(nKey) || prev?.chunks.has(nKey)) {
            dirtyChunks.add(nKey);
          }
        }
      }
    }
  }

  return { composite, dirtyChunks };
}

/** Composite only layers strictly below `targetOrder` so a layer script can query ground truth below it. */
export function compositeBelow(w: number, d: number, h: number, layers: Layer[], targetOrder: number, excludeName: string): ChunkStore {
  const below = layers.filter(l => l.visible && l.name !== excludeName && l.order <= targetOrder);
  return compositeLayers(w, d, h, below).composite;
}

export function collectLayerExtras(layers: Layer[]): {
  microAssets: MicroAssetDef[];
  microInstances: MicroInstance[];
  lights: PointLightDef[];
} {
  const ordered = sortedLayers(layers).filter(l => l.visible);
  const assetMap = new Map<string, MicroAssetDef>();
  const microInstances: MicroInstance[] = [];
  const lights: PointLightDef[] = [];
  for (const l of ordered) {
    for (const [name, def] of l.microAssets) {
      assetMap.set(name, def);
    }
    for (const inst of l.microInstances) {
      microInstances.push(inst);
    }
    for (const light of l.lights) {
      lights.push(light);
    }
  }
  return { microAssets: [...assetMap.values()], microInstances, lights };
}

export function layerBoundsWithExtras(layer: Layer, knownAssets?: Map<string, MicroAssetDef>): Bounds3 | null {
  let b = layer.store.bounds();
  const expand = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
    if (!b) {
      b = { minX: Math.floor(x0), minY: Math.floor(y0), minZ: Math.floor(z0), maxX: Math.ceil(x1), maxY: Math.ceil(y1), maxZ: Math.ceil(z1) };
    } else {
      b = {
        minX: Math.min(b.minX, Math.floor(x0)),
        minY: Math.min(b.minY, Math.floor(y0)),
        minZ: Math.min(b.minZ, Math.floor(z0)),
        maxX: Math.max(b.maxX, Math.ceil(x1)),
        maxY: Math.max(b.maxY, Math.ceil(y1)),
        maxZ: Math.max(b.maxZ, Math.ceil(z1))
      };
    }
  };
  for (const inst of layer.microInstances) {
    const def = layer.microAssets.get(inst.asset) ?? knownAssets?.get(inst.asset);
    const halfX = def ? def.size[0] * inst.scale * 0.5 : 1;
    const halfZ = def ? def.size[1] * inst.scale * 0.5 : 1;
    const hY = def ? def.size[2] * inst.scale : 2;
    expand(inst.pos[0] - halfX, inst.pos[1], inst.pos[2] - halfZ, inst.pos[0] + halfX, inst.pos[1] + hY, inst.pos[2] + halfZ);
  }
  for (const l of layer.lights) {
    expand(l.pos[0] - 1, l.pos[1] - 1, l.pos[2] - 1, l.pos[0] + 1, l.pos[1] + 1, l.pos[2] + 1);
  }
  return b;
}

export function layerInfoOf(layer: Layer, knownAssets?: Map<string, MicroAssetDef>): LayerInfo {
  return {
    name: layer.name,
    seed: layer.seed,
    visible: layer.visible,
    order: layer.order,
    voxels: layer.store.countSolid(),
    microInstances: layer.microInstances.length,
    lights: layer.lights.length,
    bounds: layerBoundsWithExtras(layer, knownAssets)
  };
}
