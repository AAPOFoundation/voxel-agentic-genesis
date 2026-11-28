import type { MicroAssetDef, MicroInstance, Vec3 } from '../core/types.js';
import { ChunkStore } from '../core/chunks.js';
import type { MaterialRegistry } from '../core/materials.js';
import { createPrimitives, type MatInput, type VoxelWriter } from './primitives.js';

export interface MicroBuilder {
  w: number;
  d: number;
  h: number;
  set(x: number, y: number, z: number, mat: MatInput): void;
  box(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, mat: MatInput): void;
  hollowBox(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, mat: MatInput, opts?: { thickness?: number; openTop?: boolean; openBottom?: boolean }): void;
  sphere(cx: number, cy: number, cz: number, r: number, mat: MatInput): void;
  ellipsoid(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, mat: MatInput): void;
  cylinder(cx: number, y1: number, cz: number, r: number, height: number, mat: MatInput): void;
  line(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, mat: MatInput, radius?: number): void;
}

export function createMicroApi(opts: {
  materials: MaterialRegistry;
  knownAssets: Map<string, MicroAssetDef>;
  layerAssets: Map<string, MicroAssetDef>;
  layerInstances: MicroInstance[];
  rng: () => number;
  groundQuery?: (x: number, z: number) => number;
  onWarning?: (msg: string) => void;
}) {
  const resolveMat = (mat: MatInput): number => (typeof mat === 'number' ? mat : opts.materials.idOf(mat));

  function define(name: string, size: [number, number, number], fn: (m: MicroBuilder) => void): string {
    const clean = name.trim();
    if (!clean) throw new Error('Micro asset name must be non-empty.');
    const [w, d, h] = size.map(n => Math.max(1, Math.min(96, Math.floor(n)))) as [number, number, number];
    const store = new ChunkStore(w, d, h);
    let clipped = 0;
    const writer: VoxelWriter = {
      resolveMat,
      setRaw: (x, y, z, id) => {
        const ix = Math.floor(x);
        const iy = Math.floor(y);
        const iz = Math.floor(z);
        if (!store.inBounds(ix, iy, iz)) {
          clipped++;
          return;
        }
        store.set(ix, iy, iz, id);
      },
      getLocal: (x, y, z) => store.get(Math.floor(x), Math.floor(y), Math.floor(z))
    };
    const prim = createPrimitives(writer);
    const builder: MicroBuilder = {
      w,
      d,
      h,
      set: (x, y, z, mat) => writer.setRaw(x, y, z, resolveMat(mat)),
      box: prim.box,
      hollowBox: prim.hollowBox,
      sphere: prim.sphere,
      ellipsoid: prim.ellipsoid,
      cylinder: prim.cylinder,
      line: prim.line
    };
    fn(builder);
    store.pruneEmpty();
    if (clipped > 0) {
      opts.onWarning?.(`micro asset "${clean}": clipped ${clipped} write(s) outside [${w}, ${d}, ${h}].`);
    }
    const def: MicroAssetDef = { name: clean, size: [w, d, h], chunks: store.serializeChunks() };
    opts.layerAssets.set(clean, def);
    opts.knownAssets.set(clean, def);
    return clean;
  }

  function place(
    name: string,
    x: number,
    y: number | 'ground',
    z: number,
    placeOpts?: {
      scale?: number;
      yawDeg?: number;
      pitchDeg?: number;
      rollDeg?: number;
      pivot?: Vec3;
      paletteMap?: Record<string, MatInput>;
    }
  ): void {
    if (!opts.knownAssets.has(name) && !opts.layerAssets.has(name)) {
      throw new Error(`Unknown micro asset "${name}". Define it first with ctx.micro.define(...) or ctx.micro.presets.`);
    }
    let resolvedY: number;
    if (y === 'ground') {
      const g = opts.groundQuery ? opts.groundQuery(Math.floor(x), Math.floor(z)) : -1;
      if (g < 0) {
        opts.onWarning?.(`micro.place("${name}", ${x}, "ground", ${z}): no solid ground below; skipped.`);
        return;
      }
      resolvedY = g + 1;
    } else {
      resolvedY = y;
    }
    let idMap: Record<number, number> | undefined;
    if (placeOpts?.paletteMap) {
      idMap = {};
      for (const [k, v] of Object.entries(placeOpts.paletteMap)) {
        idMap[resolveMat(k)] = resolveMat(v);
      }
    }
    opts.layerInstances.push({
      asset: name,
      pos: [x, resolvedY, z],
      scale: Math.max(0.06, Math.min(4.0, placeOpts?.scale ?? 0.25)),
      yawDeg: placeOpts?.yawDeg ?? 0,
      pitchDeg: placeOpts?.pitchDeg,
      rollDeg: placeOpts?.rollDeg,
      pivot: placeOpts?.pivot,
      paletteMap: idMap
    });
  }

  let catenarySeq = 0;
  /**
   * v0.4.0 Sub-voxel filigree catenary cable / festoon string lights between two 3D points.
   * Renders at 0.125x micro-voxel resolution so drooping wires & hanging glowing bulbs stay razor-thin
   * while remaining 100% GPU-instanced and .glb exportable!
   */
  function catenary(cOpts: {
    from: Vec3;
    to: Vec3;
    sag?: number;
    wireMat: MatInput;
    bulbMat?: MatInput;
    bulbEvery?: number;
    scale?: number;
  }): { asset: string; bulbPositions: Vec3[] } {
    const scale = Math.max(0.08, Math.min(0.5, cOpts.scale ?? 0.125));
    const [x0, y0, z0] = cOpts.from;
    const [x1, y1, z1] = cOpts.to;
    const horizDist = Math.hypot(x1 - x0, z1 - z0);
    const sag = Math.max(0.2, cOpts.sag ?? Math.max(0.8, horizDist * 0.12));
    const yawRad = Math.atan2(x1 - x0, z1 - z0);
    const yawDeg = (yawRad * 180) / Math.PI;

    const minY = Math.min(y0, y1) - sag - 0.5;
    const maxY = Math.max(y0, y1) + 0.5;
    const spanMicro = Math.max(4, Math.min(92, Math.ceil(horizDist / scale) + 2));
    const heightMicro = Math.max(4, Math.min(92, Math.ceil((maxY - minY) / scale) + 2));
    const assetName = `__catenary_${++catenarySeq}`;
    const bulbEvery = Math.max(1, cOpts.bulbEvery ?? 3);
    const bulbPositions: Vec3[] = [];

    define(assetName, [4, spanMicro, heightMicro], m => {
      const steps = Math.max(12, spanMicro * 2);
      let nextBulbDist = bulbEvery * 0.5;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const wy = y0 + (y1 - y0) * t - 4 * sag * t * (1 - t);
        const lz = Math.min(spanMicro - 1, Math.max(0, Math.round(t * (spanMicro - 1))));
        const ly = Math.min(heightMicro - 1, Math.max(0, Math.round((wy - minY) / scale)));
        m.set(1, ly, lz, cOpts.wireMat);
        if (cOpts.bulbMat !== undefined) {
          const distAlong = t * horizDist;
          if (distAlong >= nextBulbDist && t > 0.06 && t < 0.94) {
            nextBulbDist += bulbEvery;
            if (ly >= 1) m.set(1, ly - 1, lz, cOpts.bulbMat);
            if (ly >= 2) m.set(1, ly - 2, lz, cOpts.bulbMat);
            bulbPositions.push([
              x0 + (x1 - x0) * t,
              wy - scale * 1.5,
              z0 + (z1 - z0) * t
            ]);
          }
        }
      }
    });

    place(assetName, x0, minY, z0, {
      scale,
      yawDeg,
      pivot: [1.5, 0, 0]
    });
    return { asset: assetName, bulbPositions };
  }

  /** Curated fine-scale (~0.25x-0.30x) parametric Mediterranean micro-voxel starter props. */
  const presets = {
    /** Ornate 10x10x38 European wrought-iron streetlamp with stepped base, thin iron cage & amber lantern core. */
    ornateStreetLamp(name: string, p: { postMat: MatInput; glowMat: MatInput }): string {
      return define(name, [10, 10, 38], m => {
        // Stepped base plinth
        m.box(3, 0, 3, 6, 2, 6, p.postMat);
        m.box(4, 3, 4, 5, 6, 5, p.postMat);
        // Slender tapered pole (2x2 lower -> 1x1 upper with decorative collar)
        m.box(4, 7, 4, 5, 16, 5, p.postMat);
        m.box(4, 17, 4, 4, 27, 4, p.postMat);
        m.box(3, 26, 3, 5, 26, 5, p.postMat);
        // Lantern cage base & 4 delicate 1-micro-voxel corner ribs around glowing warm amber core
        m.box(3, 27, 3, 5, 27, 5, p.postMat);
        m.box(3, 28, 3, 5, 32, 5, p.glowMat);
        for (const [cx, cz] of [[2, 2], [6, 2], [2, 6], [6, 6]]) {
          m.box(cx, 28, cz, cx, 32, cz, p.postMat);
        }
        // Tapered pagoda lantern cap + spire finial
        m.box(2, 33, 2, 6, 33, 6, p.postMat);
        m.box(3, 34, 3, 5, 34, 5, p.postMat);
        m.box(4, 35, 4, 4, 37, 4, p.postMat);
      });
    },

    /** Delicate 6x8x12 curved iron wall sconce lantern for beside Mediterranean doorways. */
    wallSconce(name: string, p: { postMat: MatInput; glowMat: MatInput }): string {
      return define(name, [6, 8, 12], m => {
        // Wall mount plate (at z=0) + curved arm extending to +z
        m.box(2, 2, 0, 3, 8, 0, p.postMat);
        m.box(2, 7, 1, 3, 7, 4, p.postMat);
        m.box(2, 6, 4, 3, 6, 4, p.postMat);
        // Lantern housing & warm amber core
        m.box(2, 2, 3, 3, 5, 5, p.glowMat);
        m.box(1, 6, 2, 4, 6, 6, p.postMat);
        m.box(2, 7, 3, 3, 7, 5, p.postMat);
        m.box(2, 1, 3, 3, 1, 5, p.postMat);
      });
    },

    /** Crisp 4x2x12 louvered Mediterranean wooden shutter with horizontal slat depth. */
    louveredShutter(name: string, p: { mat: MatInput; trimMat?: MatInput }): string {
      const trim = p.trimMat ?? p.mat;
      return define(name, [4, 2, 12], m => {
        // Perimeter frame
        m.box(0, 0, 0, 3, 11, 0, trim);
        m.box(0, 0, 1, 0, 11, 1, trim);
        m.box(3, 0, 1, 3, 11, 1, trim);
        m.box(0, 0, 1, 3, 0, 1, trim);
        m.box(0, 11, 1, 3, 11, 1, trim);
        m.box(0, 6, 1, 3, 6, 1, trim);
        // Alternating recessed louver slats
        for (let y = 1; y <= 10; y++) {
          if (y === 6) continue;
          if (y % 2 === 1) m.box(1, y, 1, 2, y, 1, p.mat);
        }
      });
    },

    /** Slatted timber & wrought-iron Mediterranean park bench (20x9x11, freely rotatable!). */
    parkBench(name: string, p: { woodMat: MatInput; ironMat: MatInput }): string {
      return define(name, [20, 9, 11], m => {
        // Iron legs & armrests at x=2 and x=17
        for (const x of [2, 17]) {
          m.box(x, 0, 1, x, 5, 2, p.ironMat);
          m.box(x, 0, 6, x, 5, 7, p.ironMat);
          m.box(x, 4, 2, x, 4, 6, p.ironMat);
          m.box(x, 5, 1, x, 10, 2, p.ironMat);
          m.box(x, 6, 2, x, 6, 7, p.ironMat);
        }
        // Horizontal wooden seat slats
        m.box(1, 5, 3, 18, 5, 4, p.woodMat);
        m.box(1, 5, 6, 18, 5, 7, p.woodMat);
        // Backrest wooden slats
        m.box(1, 7, 2, 18, 8, 2, p.woodMat);
        m.box(1, 9, 2, 18, 10, 2, p.woodMat);
      });
    },

    /** Boutique outdoor clothing display rack with individual tiny colorful hanging garments (Image 4!). */
    clothingRack(name: string, p: { woodMat: MatInput; garmentMats: MatInput[] }): string {
      return define(name, [18, 8, 15], m => {
        // A-frame wooden rack legs & top crossbar
        for (const x of [1, 16]) {
          m.box(x, 0, 1, x, 1, 6, p.woodMat);
          m.line(x, 1, 1, x, 13, 3, p.woodMat);
          m.line(x, 1, 6, x, 13, 4, p.woodMat);
        }
        m.box(1, 13, 3, 16, 13, 4, p.woodMat);
        // Bottom shoe/basket shelf
        m.box(2, 2, 2, 15, 2, 5, p.woodMat);
        // Individual hanging micro-voxel garments in alternating colors & lengths!
        for (let gx = 3; gx <= 14; gx += 2) {
          const gMat = p.garmentMats[(gx >> 1) % p.garmentMats.length];
          const len = 5 + ((gx * 3) % 4);
          m.box(gx, 12 - len, 2, gx + 1, 12, 5, gMat);
        }
      });
    },

    /** Terracotta windowsill flower box bursting with fine micro-voxel leaves and blossoms. */
    flowerBox(name: string, p: { potMat: MatInput; leafMats: MatInput[]; flowerMats: MatInput[] }): string {
      return define(name, [12, 6, 9], m => {
        m.box(1, 0, 1, 10, 3, 4, p.potMat);
        m.box(0, 3, 0, 11, 3, 5, p.potMat);
        for (let x = 1; x <= 10; x++) {
          for (let z = 1; z <= 4; z++) {
            const h = 4 + Math.floor(opts.rng() * 4);
            for (let y = 4; y <= h; y++) {
              const isFl = y >= h - 1 && opts.rng() < 0.45;
              const arr = isFl ? p.flowerMats : p.leafMats;
              m.set(x, y, z, arr[Math.floor(opts.rng() * arr.length)]);
            }
          }
        }
      });
    },

    /** Tapered terracotta patio urn with fine sculpted Mediterranean olive shrub. */
    pottedUrn(name: string, p: { potMat: MatInput; leafMats: MatInput[]; flowerMats?: MatInput[] }): string {
      return define(name, [10, 10, 16], m => {
        m.cylinder(4.5, 0, 4.5, 2.6, 2, p.potMat);
        m.cylinder(4.5, 2, 4.5, 3.4, 3, p.potMat);
        m.cylinder(4.5, 5, 4.5, 3.9, 1, p.potMat);
        for (let y = 6; y <= 14; y++) {
          for (let z = 1; z <= 8; z++) {
            for (let x = 1; x <= 8; x++) {
              const d = Math.hypot((x - 4.5) / 3.6, (y - 9.8) / 4.2, (z - 4.5) / 3.6);
              if (d <= 0.92 + (opts.rng() - 0.5) * 0.28) {
                const useFl = p.flowerMats?.length && y >= 9 && opts.rng() < 0.32;
                const arr = useFl ? p.flowerMats! : p.leafMats;
                m.set(x, y, z, arr[Math.floor(opts.rng() * arr.length)]);
              }
            }
          }
        }
      });
    },

    /** Rustic split-rail wooden fence segment (16x4x10, freely rotatable along curved paths!). */
    splitRailFence(name: string, p: { woodMat: MatInput }): string {
      return define(name, [16, 4, 10], m => {
        m.box(1, 0, 1, 2, 9, 2, p.woodMat);
        m.box(14, 0, 1, 15, 9, 2, p.woodMat);
        m.box(0, 3, 1, 15, 4, 2, p.woodMat);
        m.box(0, 7, 1, 15, 8, 2, p.woodMat);
      });
    },

    /** 0.5x-octave fine Mediterranean cypress (14x14x38 micro-voxels -> lush sculpted spire at scale ~0.5!). */
    cypressTree(name: string, p: { trunkMat: MatInput; leafMats: MatInput[]; height?: number; radius?: number }): string {
      const h = Math.max(20, Math.min(54, Math.floor(p.height ?? 36)));
      const maxR = p.radius ?? 4.6;
      const side = Math.min(24, Math.ceil(maxR * 2) + 4);
      const cx = Math.floor(side / 2);
      const cz = Math.floor(side / 2);
      return define(name, [side, side, h + 2], m => {
        m.box(cx - 1, 0, cz - 1, cx, 5, cz, p.trunkMat);
        for (let y = 3; y < h; y++) {
          const t = (y - 3) / Math.max(1, h - 4);
          const profile = Math.sin(Math.pow(t, 0.70) * Math.PI) * 0.94 + (1 - t) * 0.24;
          const r = Math.max(0.5, maxR * profile);
          const ir = Math.ceil(r);
          for (let dz = -ir; dz <= ir; dz++) {
            for (let dx = -ir; dx <= ir; dx++) {
              const d = Math.hypot(dx, dz);
              if (d <= r + (opts.rng() - 0.48) * 0.85) {
                // Sun-facing upper-outer tufts lean toward lighter leaf shades naturally
                const idx = Math.min(
                  p.leafMats.length - 1,
                  Math.max(0, Math.floor((t * 0.45 + opts.rng() * 0.75) * p.leafMats.length))
                );
                m.set(cx + dx, y, cz + dz, p.leafMats[idx]);
              }
            }
          }
        }
        m.set(cx, h, cz, p.leafMats[p.leafMats.length - 1]);
        m.set(cx, h + 1, cz, p.leafMats[p.leafMats.length - 1]);
      });
    },

    /** 0.5x-octave fine Mediterranean olive / broadleaf shade tree with branching limbs & airy dappled canopy. */
    oliveTree(name: string, p: { trunkMat: MatInput; leafMats: MatInput[]; height?: number; canopyRadius?: number }): string {
      const h = Math.max(24, Math.min(56, Math.floor(p.height ?? 38)));
      const cr = p.canopyRadius ?? 10.5;
      const side = Math.min(36, Math.ceil(cr * 2.5) + 4);
      const cx = Math.floor(side / 2);
      const cz = Math.floor(side / 2);
      const trunkH = Math.floor(h * 0.52);
      return define(name, [side, side, h + 4], m => {
        m.cylinder(cx, 0, cz, 1.7, trunkH, p.trunkMat);
        // 3 organic upper branches
        m.line(cx, trunkH - 3, cz, cx + 4, trunkH + 4, cz + 2, p.trunkMat, 0.9);
        m.line(cx, trunkH - 2, cz, cx - 4, trunkH + 5, cz - 2, p.trunkMat, 0.9);
        m.line(cx, trunkH - 2, cz, cx + 1, trunkH + 5, cz - 4, p.trunkMat, 0.8);

        const lobes: [number, number, number, number][] = [
          [0, trunkH + cr * 0.65, 0, cr * 0.92],
          [cr * 0.52, trunkH + cr * 0.30, cr * 0.20, cr * 0.68],
          [-cr * 0.48, trunkH + cr * 0.35, -cr * 0.22, cr * 0.68],
          [cr * 0.12, trunkH + cr * 0.32, -cr * 0.52, cr * 0.64],
          [-cr * 0.20, trunkH + cr * 0.25, cr * 0.48, cr * 0.60]
        ];
        for (const [lx, ly, lz, lr] of lobes) {
          const ir = Math.ceil(lr);
          for (let dy = -ir; dy <= ir; dy++) {
            for (let dz = -ir; dz <= ir; dz++) {
              for (let dx = -ir; dx <= ir; dx++) {
                const d = Math.hypot(dx, dy * 1.18, dz);
                if (d <= lr + (opts.rng() - 0.45) * 1.1 && opts.rng() < 0.86) {
                  const topBias = (dy + ir) / Math.max(1, ir * 2);
                  const idx = Math.min(
                    p.leafMats.length - 1,
                    Math.max(0, Math.floor((topBias * 0.6 + opts.rng() * 0.55) * p.leafMats.length))
                  );
                  m.set(Math.round(cx + lx + dx), Math.round(ly + dy), Math.round(cz + lz + dz), p.leafMats[idx]);
                }
              }
            }
          }
        }
      });
    },

    /** 0.5x-octave fine lush roadside olive/garden shrub. */
    bushCluster(name: string, p: { leafMats: MatInput[]; flowerMats?: MatInput[] }): string {
      return define(name, [12, 12, 10], m => {
        for (let y = 0; y < 8; y++) {
          for (let z = 1; z < 11; z++) {
            for (let x = 1; x < 11; x++) {
              const d = Math.hypot((x - 5.5) / 4.8, (y - 2.2) / 4.2, (z - 5.5) / 4.8);
              if (d <= 0.92 + (opts.rng() - 0.5) * 0.30 && opts.rng() < 0.88) {
                const useFl = p.flowerMats?.length && y >= 4 && opts.rng() < 0.22;
                const arr = useFl ? p.flowerMats! : p.leafMats;
                m.set(x, y, z, arr[Math.floor(opts.rng() * arr.length)]);
              }
            }
          }
        }
      });
    },

    /** 0.5x-octave Japanese cherry blossom (Sakura) tree with dark crooked trunk & layered pink-white blossom clouds. */
    sakuraTree(name: string, p: { trunkMat: MatInput; blossomMats: MatInput[]; height?: number }): string {
      const h = Math.max(24, Math.min(48, Math.floor(p.height ?? 34)));
      const side = 32;
      const cx = 16;
      const cz = 16;
      const trunkH = Math.floor(h * 0.48);
      return define(name, [side, side, h + 4], m => {
        m.line(cx, 0, cz, cx + 2, trunkH, cz - 1, p.trunkMat, 1.35);
        m.line(cx + 2, trunkH - 3, cz - 1, cx + 8, trunkH + 5, cz + 4, p.trunkMat, 0.9);
        m.line(cx + 1, trunkH - 2, cz, cx - 7, trunkH + 6, cz - 3, p.trunkMat, 0.9);
        m.line(cx + 2, trunkH, cz - 1, cx - 1, trunkH + 7, cz + 6, p.trunkMat, 0.8);
        const clouds: [number, number, number, number, number][] = [
          [cx + 1, trunkH + 9, cz, 8.5, 4.4],
          [cx + 8, trunkH + 6, cz + 4, 6.8, 3.6],
          [cx - 7, trunkH + 7, cz - 3, 6.8, 3.6],
          [cx - 1, trunkH + 8, cz + 6, 6.0, 3.2],
          [cx + 4, trunkH + 6, cz - 6, 5.8, 3.2]
        ];
        for (const [lx, ly, lz, rx, ry] of clouds) {
          const irx = Math.ceil(rx);
          const iry = Math.ceil(ry);
          for (let dy = -iry; dy <= iry; dy++) {
            for (let dz = -irx; dz <= irx; dz++) {
              for (let dx = -irx; dx <= irx; dx++) {
                const d = Math.hypot(dx / rx, dy / ry, dz / rx);
                if (d <= 0.94 + (opts.rng() - 0.5) * 0.28 && opts.rng() < 0.88) {
                  const topBias = (dy + iry) / Math.max(1, iry * 2);
                  const idx = Math.min(p.blossomMats.length - 1, Math.max(0, Math.floor((topBias * 0.65 + opts.rng() * 0.45) * p.blossomMats.length)));
                  m.set(Math.round(lx + dx), Math.round(ly + dy), Math.round(lz + dz), p.blossomMats[idx]);
                }
              }
            }
          }
        }
      });
    },

    /** 0.5x-octave grand sprawling hillside oak (ideal for Shire Party Tree / medieval meadows). */
    oakTree(name: string, p: { trunkMat: MatInput; leafMats: MatInput[]; height?: number }): string {
      const h = Math.max(28, Math.min(56, Math.floor(p.height ?? 42)));
      const side = 40;
      const cx = 20;
      const cz = 20;
      const trunkH = Math.floor(h * 0.44);
      return define(name, [side, side, h + 4], m => {
        m.cylinder(cx, 0, cz, 2.3, trunkH, p.trunkMat);
        // Flared roots
        for (const [rx, rz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) {
          m.line(cx, 3, cz, cx + rx, 0, cz + rz, p.trunkMat, 1.1);
        }
        const branches: [number, number, number, number][] = [
          [cx, trunkH + 11, cz, 10.5],
          [cx + 8, trunkH + 7, cz + 4, 8.0],
          [cx - 8, trunkH + 8, cz - 3, 8.0],
          [cx + 3, trunkH + 7, cz - 8, 7.2],
          [cx - 4, trunkH + 6, cz + 8, 7.2]
        ];
        for (const [bx, by, bz, br] of branches) {
          m.line(cx, trunkH - 2, cz, bx, by - 3, bz, p.trunkMat, 1.0);
          const ir = Math.ceil(br);
          for (let dy = -ir; dy <= ir; dy++) {
            for (let dz = -ir; dz <= ir; dz++) {
              for (let dx = -ir; dx <= ir; dx++) {
                const d = Math.hypot(dx, dy * 1.25, dz);
                if (d <= br + (opts.rng() - 0.5) * 1.2 && opts.rng() < 0.87) {
                  const topBias = (dy + ir) / Math.max(1, ir * 2);
                  const idx = Math.min(p.leafMats.length - 1, Math.max(0, Math.floor((topBias * 0.55 + opts.rng() * 0.55) * p.leafMats.length)));
                  m.set(Math.round(bx + dx), Math.round(by + dy), Math.round(bz + dz), p.leafMats[idx]);
                }
              }
            }
          }
        }
      });
    },

    /** 0.5x-octave tiered alpine conifer pine with optional fresh snow dusting. */
    snowPine(name: string, p: { trunkMat: MatInput; needleMats: MatInput[]; snowMat?: MatInput; height?: number }): string {
      const h = Math.max(24, Math.min(54, Math.floor(p.height ?? 38)));
      const side = 24;
      const cx = 12;
      const cz = 12;
      return define(name, [side, side, h + 2], m => {
        m.cylinder(cx, 0, cz, 1.4, Math.floor(h * 0.75), p.trunkMat);
        for (let y = 5; y < h; y++) {
          const t = (y - 5) / Math.max(1, h - 6);
          const tier = 1 - ((y - 5) % 5) * 0.14;
          const r = Math.max(0.6, (1 - t) * 8.6 * tier);
          const ir = Math.ceil(r);
          const snowLayer = p.snowMat !== undefined && (y - 5) % 5 === 4;
          for (let dz = -ir; dz <= ir; dz++) {
            for (let dx = -ir; dx <= ir; dx++) {
              const d = Math.hypot(dx, dz);
              if (d <= r + (opts.rng() - 0.5) * 0.8) {
                const useSnow = snowLayer && d >= r * 0.45 && opts.rng() < 0.82;
                const mat = useSnow ? p.snowMat! : p.needleMats[Math.floor(opts.rng() * p.needleMats.length)];
                m.set(cx + dx, y, cz + dz, mat);
              }
            }
          }
        }
        m.set(cx, h, cz, p.snowMat ?? p.needleMats[0]);
      });
    },

    /** 0.5x-octave coastal/desert date palm with curved ringed trunk & arching frond crown. */
    palmTree(name: string, p: { trunkMat: MatInput; frondMats: MatInput[]; height?: number }): string {
      const h = Math.max(24, Math.min(52, Math.floor(p.height ?? 36)));
      const side = 32;
      const cx = 16;
      const cz = 16;
      const topX = cx + 4;
      const topZ = cz + 2;
      return define(name, [side, side, h + 6], m => {
        for (let y = 0; y <= h - 6; y++) {
          const t = y / Math.max(1, h - 6);
          const bx = Math.round(cx + Math.sin(t * Math.PI * 0.65) * 4);
          const bz = Math.round(cz + t * 2);
          m.box(bx, y, bz, bx + 1, y, bz + 1, p.trunkMat);
        }
        const crownY = h - 5;
        for (let a = 0; a < 8; a++) {
          const ang = (a / 8) * Math.PI * 2;
          const dx = Math.cos(ang);
          const dz = Math.sin(ang);
          for (let s = 1; s <= 11; s++) {
            const fx = Math.round(topX + dx * s);
            const fz = Math.round(topZ + dz * s);
            const fy = Math.round(crownY + Math.sin((s / 11) * Math.PI) * 3.8 - (s / 11) * 3.2);
            const mat = p.frondMats[Math.floor(opts.rng() * p.frondMats.length)];
            m.set(fx, fy, fz, mat);
            if (s >= 3 && s <= 9) {
              m.set(fx + Math.round(-dz), fy, fz + Math.round(dx), mat);
              m.set(fx + Math.round(dz), fy - 1, fz + Math.round(-dx), mat);
            }
          }
        }
      });
    },

    /** 0.25x-octave carved Japanese stone Toro garden lantern with warm glowing firebox. */
    toroLantern(name: string, p: { stoneMat: MatInput; glowMat: MatInput }): string {
      return define(name, [10, 10, 20], m => {
        m.box(2, 0, 2, 7, 1, 7, p.stoneMat); // plinth
        m.box(4, 2, 4, 5, 8, 5, p.stoneMat); // pillar
        m.box(2, 9, 2, 7, 10, 7, p.stoneMat); // platform
        m.box(3, 11, 3, 6, 14, 6, p.glowMat); // glowing firebox
        for (const [cx, cz] of [[3, 3], [6, 3], [3, 6], [6, 6]]) m.box(cx, 11, cz, cx, 14, cz, p.stoneMat);
        m.box(1, 15, 1, 8, 16, 8, p.stoneMat); // wide pagoda cap
        m.box(2, 17, 2, 7, 17, 7, p.stoneMat);
        m.box(4, 18, 4, 5, 19, 5, p.stoneMat); // finial
      });
    },

    /** 0.25x-octave striped timber market/café stall canopy (rotatable!). */
    marketCanopy(name: string, p: { woodMat: MatInput; stripeA: MatInput; stripeB: MatInput; counterMat?: MatInput }): string {
      const counter = p.counterMat ?? p.woodMat;
      return define(name, [22, 14, 18], m => {
        for (const [px, pz] of [[1, 1], [20, 1], [1, 12], [20, 12]]) {
          m.box(px, 0, pz, px, 14, pz, p.woodMat);
        }
        m.box(1, 0, 1, 20, 5, 5, counter); // front counter
        for (let x = 0; x <= 21; x++) {
          const mat = Math.floor(x / 2) % 2 === 0 ? p.stripeA : p.stripeB;
          for (let z = 0; z <= 13; z++) {
            const ry = 17 - Math.floor((z / 13) * 3);
            m.set(x, ry, z, mat);
          }
        }
      });
    }
  };

  return { define, place, catenary, presets };
}
