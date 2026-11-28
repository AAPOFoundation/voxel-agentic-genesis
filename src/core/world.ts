import {
  AIR,
  CARVE,
  DEFAULT_WORLD_SIZE,
  MAX_WORLD_SIZE,
  type ExecResult,
  type LayerInfo,
  type LightingPresetName,
  type MicroAssetDef,
  type MicroInstance,
  type PointLightDef,
  type SceneConfig,
  type WorldConfig,
  type WorldLogRecord,
  type WorldWireDelta,
  type WorldWireState
} from './types.js';
import { ChunkStore } from './chunks.js';
import { collectLayerExtras, compositeBelow, compositeLayers, layerInfoOf, sortedLayers, type Layer } from './layers.js';
import { MaterialRegistry } from './materials.js';
import { createSceneConfig } from './presets.js';
import { hashString } from './rng.js';
import { runLayerScript } from '../sdk/sandbox.js';

export function validateWorldConfig(input: Partial<WorldConfig>): WorldConfig {
  const name = (input.name ?? 'my-world').trim();
  if (!/^[a-z0-9-]{1,48}$/.test(name)) {
    throw new Error('World name must use lowercase letters, digits, or hyphens (1..48 chars).');
  }
  const size = input.size ?? [...DEFAULT_WORLD_SIZE];
  if (
    !Array.isArray(size) ||
    size.length !== 3 ||
    size.some((n, i) => !Number.isInteger(n) || n < 16 || n > MAX_WORLD_SIZE[i])
  ) {
    throw new Error(
      `World size must be [width, depth, height] integers from [16, 16, 16] up to ${JSON.stringify(MAX_WORLD_SIZE)}.`
    );
  }
  const seed = input.seed ?? 1;
  if (!Number.isInteger(seed) || seed < 0 || seed > 2147483647) {
    throw new Error('Seed must be an integer between 0 and 2147483647.');
  }
  return { name, size: [size[0], size[1], size[2]], seed };
}

export class World {
  readonly config: WorldConfig;
  materials: MaterialRegistry;
  layers: Layer[] = [];
  composite: ChunkStore;
  scene: SceneConfig;
  rev = 0;
  log: WorldLogRecord[] = [];
  lastDirtyChunks = new Set<number>();
  sharedData: Record<string, unknown> = {};

  constructor(config: Partial<WorldConfig>, scenePatch?: Partial<SceneConfig>) {
    this.config = validateWorldConfig(config);
    const [w, d, h] = this.config.size;
    this.materials = new MaterialRegistry();
    this.composite = new ChunkStore(w, d, h);
    const preset: LightingPresetName = scenePatch?.preset ?? 'cycladic-noon';
    this.scene = createSceneConfig(preset, scenePatch);
    this.log.push({ op: 'open', config: this.config, ...(scenePatch ? { scene: scenePatch } : {}) });
  }

  get w(): number { return this.config.size[0]; }
  get d(): number { return this.config.size[1]; }
  get h(): number { return this.config.size[2]; }

  private nextOrder(): number {
    return this.layers.reduce((m, l) => Math.max(m, l.order), -10) + 10;
  }

  execLayer(opts: {
    layer: string;
    script: string;
    seed?: number;
    order?: number;
    append?: boolean;
    recordLog?: boolean;
  }): ExecResult {
    const start = performance.now();
    const layerName = opts.layer.trim();
    if (!/^[a-z0-9_-]{1,48}$/i.test(layerName)) {
      throw new Error('Layer name must be 1..48 alphanumeric, dash, or underscore characters.');
    }
    const existing = this.layers.find(l => l.name === layerName);
    const effectiveScript =
      opts.append && existing
        ? `(function() {\n${existing.script}\n})();\n// --- appended patch ---\n${opts.script}`
        : opts.script;
    const order = opts.order ?? existing?.order ?? this.nextOrder();
    const seed = opts.seed ?? existing?.seed ?? (hashString(layerName) % 1000000);

    // Prepare candidate store, materials, micro-assets, micro-instances & point lights atomically
    const candidateStore = new ChunkStore(this.w, this.d, this.h);
    const candidateMaterials = this.materials.clone();
    const belowStore = compositeBelow(this.w, this.d, this.h, this.layers, order, layerName);
    const knownMicroAssets = new Map<string, MicroAssetDef>();
    for (const l of sortedLayers(this.layers)) {
      if (l.visible && l.name !== layerName && l.order <= order) {
        for (const [k, v] of l.microAssets) knownMicroAssets.set(k, v);
      }
    }
    const layerMicroAssets = new Map<string, MicroAssetDef>();
    const layerMicroInstances: MicroInstance[] = [];
    const layerLights: PointLightDef[] = [];

    const run = runLayerScript({
      script: effectiveScript,
      worldSeed: this.config.seed,
      layerSeed: seed,
      w: this.w,
      d: this.d,
      h: this.h,
      target: candidateStore,
      below: belowStore,
      materials: candidateMaterials,
      knownMicroAssets,
      layerMicroAssets,
      layerMicroInstances,
      layerLights,
      shared: this.sharedData,
      layerBoundsLookup: (name?: string) => {
        if (!name) return belowStore.bounds();
        const found = this.layers.find(l => l.name === name);
        return found ? layerInfoOf(found, knownMicroAssets).bounds : null;
      },
      layerAtLookup: (x: number, y: number, z: number) => this.layerAt(x, y, z)
    });

    candidateStore.pruneEmpty();

    // Commit atomically
    this.materials = candidateMaterials;
    if (existing) {
      existing.seed = seed;
      existing.script = effectiveScript;
      existing.order = order;
      existing.store = candidateStore;
      existing.microAssets = layerMicroAssets;
      existing.microInstances = layerMicroInstances;
      existing.lights = layerLights;
      existing.readsBelow = run.readsBelow;
      existing.visible = true;
    } else {
      this.layers.push({
        name: layerName,
        seed,
        script: effectiveScript,
        visible: true,
        order,
        store: candidateStore,
        microAssets: layerMicroAssets,
        microInstances: layerMicroInstances,
        lights: layerLights,
        readsBelow: run.readsBelow
      });
    }

    const { composite, dirtyChunks } = compositeLayers(this.w, this.d, this.h, this.layers, this.composite);
    this.composite = composite;
    this.lastDirtyChunks = dirtyChunks;
    this.rev++;

    if (opts.recordLog !== false) {
      this.log.push({ op: 'exec', layer: layerName, script: effectiveScript, seed, order });
    }

    // Automated v0.3.0 lint warnings (L4 light cap, L5 opaque glass, L8 stale dependents, L9 0 micro-props)
    const warnings = [...run.warnings];
    const totalLights = this.layers.reduce((n, l) => n + (l.visible ? l.lights.length : 0), 0);
    if (totalLights > 48) {
      warnings.push(
        `LIGHTS: ${totalLights} active point lights exceed the 48-light per-frame cap; renderer selects the 48 strongest near the camera. Merge clustered lanterns into fewer, larger lights.`
      );
    }
    for (const mName of run.registeredMaterials) {
      const m = this.materials.get(this.materials.idOf(mName));
      if (m && m.opacity < 0.99 && m.surface === 'glass' && m.opacity > 0.35) {
        warnings.push(
          `GLASS: "${m.name}" has opacity ${m.opacity.toFixed(2)} — use opacity 0.15–0.28 for see-through domes/windows.`
        );
      }
    }
    const staleDeps = this.layers
      .filter(l => l.visible && l.name !== layerName && l.order > order && l.readsBelow)
      .map(l => l.name);
    if (existing && staleDeps.length > 0) {
      warnings.push(
        `STALE: layer(s) [${staleDeps.join(', ')}] sampled ground below "${layerName}" — re-run them if terrain heights changed.`
      );
    }
    const totalMicro = this.layers.reduce((n, l) => n + (l.visible ? l.microInstances.length : 0), 0);
    const totalVoxels = this.composite.countSolid();
    if (this.rev >= 3 && totalVoxels > 20000 && totalMicro === 0) {
      warnings.push(
        `HINT: 0 micro-instances placed yet. Use ctx.micro.presets or ctx.micro.define for 0.125x–0.5x fine details (foliage, lamps, cables, railings, props).`
      );
    }
    // v0.4.0 Scale/overlap lint: detect densely colliding micro-instances in this layer
    if (layerMicroInstances.length >= 6) {
      let overlaps = 0;
      const n = Math.min(layerMicroInstances.length, 300);
      for (let i = 0; i < n; i++) {
        const a = layerMicroInstances[i];
        for (let j = i + 1; j < n; j++) {
          const b = layerMicroInstances[j];
          const dx = a.pos[0] - b.pos[0], dy = a.pos[1] - b.pos[1], dz = a.pos[2] - b.pos[2];
          if (dx * dx + dy * dy + dz * dz < 0.64) {
            overlaps++;
            break;
          }
        }
      }
      if (overlaps > Math.max(2, n * 0.2)) {
        warnings.push(
          `MICRO_OVERLAP: ${overlaps}/${n} micro-instances sit within 0.8 voxels of another instance — increase ctx.scatter spacing for cleaner silhouette separation.`
        );
      }
    }

    const updatedLayer = this.layers.find(l => l.name === layerName)!;
    return {
      rev: this.rev,
      layer: layerName,
      seed,
      layerVoxels: candidateStore.countSolid(),
      totalVoxels,
      microAssets: layerMicroAssets.size,
      microInstances: layerMicroInstances.length,
      lights: layerLights.length,
      dirtyChunks: dirtyChunks.size,
      bounds: layerInfoOf(updatedLayer, knownMicroAssets).bounds,
      materialsRegistered: run.registeredMaterials,
      warnings,
      ...(run.logs.length > 0 ? { logs: run.logs } : {}),
      ...(run.returned !== undefined ? { returned: run.returned } : {}),
      ms: Math.round((performance.now() - start) * 10) / 10
    };
  }

  mutateLayer(
    action: 'show' | 'hide' | 'delete' | 'reorder',
    layerName: string,
    order?: number,
    recordLog = true
  ): { rev: number; dirtyChunks: number; layers: LayerInfo[] } {
    const idx = this.layers.findIndex(l => l.name === layerName);
    if (idx < 0) throw new Error(`Unknown layer "${layerName}".`);

    if (action === 'show') this.layers[idx].visible = true;
    else if (action === 'hide') this.layers[idx].visible = false;
    else if (action === 'delete') this.layers.splice(idx, 1);
    else if (action === 'reorder') {
      if (order === undefined || !Number.isFinite(order)) {
        throw new Error('Reorder requires a numeric order.');
      }
      this.layers[idx].order = order;
    }

    const { composite, dirtyChunks } = compositeLayers(this.w, this.d, this.h, this.layers, this.composite);
    this.composite = composite;
    this.lastDirtyChunks = dirtyChunks;
    this.rev++;

    if (recordLog) {
      this.log.push({ op: 'layer', action, layer: layerName, ...(order !== undefined ? { order } : {}) });
    }
    return { rev: this.rev, dirtyChunks: dirtyChunks.size, layers: this.listLayers() };
  }

  updateScene(patch: Partial<SceneConfig>, recordLog = true): SceneConfig {
    if (patch.preset && patch.preset !== this.scene.preset) {
      // Preserve saved heroCamera when switching lighting presets (F7 fix!)
      this.scene = createSceneConfig(patch.preset, {
        ...(this.scene.heroCamera ? { heroCamera: this.scene.heroCamera } : {}),
        ...patch
      });
    } else {
      this.scene = { ...this.scene, ...patch };
    }
    this.rev++;
    if (recordLog) {
      this.log.push({ op: 'scene', patch });
    }
    return this.scene;
  }

  getLayer(name: string): Layer | undefined {
    return this.layers.find(l => l.name === name);
  }

  listLayers(): LayerInfo[] {
    const assetMap = new Map<string, MicroAssetDef>();
    for (const l of this.layers) {
      for (const [k, v] of l.microAssets) assetMap.set(k, v);
    }
    return sortedLayers(this.layers).map(l => layerInfoOf(l, assetMap));
  }

  /** Return the topmost visible layer that authored the voxel at (x, y, z), or null if air. */
  layerAt(x: number, y: number, z: number): string | null {
    const ordered = sortedLayers(this.layers);
    for (let i = ordered.length - 1; i >= 0; i--) {
      const l = ordered[i];
      if (!l.visible) continue;
      const v = l.store.get(x, y, z);
      if (v === CARVE) return null;
      if (v !== AIR) return l.name;
    }
    return null;
  }

  /** Replay log with undo steps resolved. */
  static replay(records: WorldLogRecord[]): World {
    if (!records.length || records[0].op !== 'open') {
      throw new Error('Save log must begin with an open record.');
    }
    const open = records[0];
    const active: WorldLogRecord[] = [];
    for (let i = 1; i < records.length; i++) {
      const rec = records[i];
      if (rec.op === 'undo') {
        const steps = Math.min(rec.steps, active.length);
        active.splice(active.length - steps, steps);
      } else {
        active.push(rec);
      }
    }
    const world = new World(open.config, open.scene);
    for (const rec of active) {
      if (rec.op === 'exec') {
        world.execLayer({ layer: rec.layer, script: rec.script, seed: rec.seed, order: rec.order, recordLog: false });
      } else if (rec.op === 'layer') {
        world.mutateLayer(rec.action, rec.layer, rec.order, false);
      } else if (rec.op === 'scene') {
        world.updateScene(rec.patch, false);
      }
    }
    world.log = [...records];
    world.rev = records.length - 1;
    return world;
  }

  undo(steps = 1): World {
    if (!Number.isInteger(steps) || steps < 1 || steps > 20) {
      throw new Error('Undo steps must be an integer between 1 and 20.');
    }
    const activeOps = this.log.slice(1).reduce((n, r) => (r.op === 'undo' ? Math.max(0, n - r.steps) : n + 1), 0);
    if (steps > activeOps) {
      throw new Error(`Cannot undo ${steps} step(s); only ${activeOps} revision(s) in history.`);
    }
    const nextLog: WorldLogRecord[] = [...this.log, { op: 'undo', steps }];
    return World.replay(nextLog);
  }

  toWireState(): WorldWireState {
    const extras = collectLayerExtras(this.layers);
    return {
      config: this.config,
      rev: this.rev,
      scene: this.scene,
      materials: this.materials.list(),
      layers: this.listLayers(),
      bounds: this.composite.bounds(),
      totalVoxels: this.composite.countSolid(),
      chunks: this.composite.serializeChunks(),
      ...extras
    };
  }

  /** Serialize only chunks modified in the latest revision plus active micro-instances & point lights. */
  toWireDelta(): WorldWireDelta {
    const removedKeys: number[] = [];
    for (const key of this.lastDirtyChunks) {
      if (!this.composite.chunks.has(key)) removedKeys.push(key);
    }
    const extras = collectLayerExtras(this.layers);
    return {
      rev: this.rev,
      scene: this.scene,
      materials: this.materials.list(),
      layers: this.listLayers(),
      bounds: this.composite.bounds(),
      totalVoxels: this.composite.countSolid(),
      chunks: this.composite.serializeChunks(this.lastDirtyChunks),
      removedKeys,
      ...extras
    };
  }
}
