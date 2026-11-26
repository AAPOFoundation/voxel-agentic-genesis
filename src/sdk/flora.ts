import type { MatInput, VoxelWriter } from './primitives.js';

export function createFlora(w: VoxelWriter, rng: () => number) {
  function pick(mats: MatInput | MatInput[]): number {
    if (!Array.isArray(mats)) return w.resolveMat(mats);
    return w.resolveMat(mats[Math.floor(rng() * mats.length)]);
  }

  /** Slender Mediterranean cypress with organic surface tufts. */
  function cypress(opts: {
    x: number;
    y: number;
    z: number;
    height: number;
    radius?: number;
    leafMats: MatInput[];
    trunkMat?: MatInput;
  }): void {
    const cx = Math.floor(opts.x);
    const y0 = Math.floor(opts.y);
    const cz = Math.floor(opts.z);
    const h = Math.max(6, Math.floor(opts.height));
    const maxR = opts.radius ?? 2.2;
    const trunkId = opts.trunkMat ? w.resolveMat(opts.trunkMat) : null;

    if (trunkId !== null) {
      w.setRaw(cx, y0, cz, trunkId);
      w.setRaw(cx, y0 + 1, cz, trunkId);
    }

    const startY = trunkId !== null ? 1 : 0;
    for (let dy = startY; dy < h; dy++) {
      const t = (dy - startY) / Math.max(1, h - startY - 1);
      // Spindle profile: swells quickly near base, tapers smoothly to a fine tip
      const profile = Math.sin(Math.pow(t, 0.72) * Math.PI) * 0.92 + (1 - t) * 0.25;
      const r = Math.max(0.35, maxR * profile);
      const ir = Math.ceil(r);
      for (let dz = -ir; dz <= ir; dz++) {
        for (let dx = -ir; dx <= ir; dx++) {
          const dist = Math.hypot(dx, dz);
          const wobble = (rng() - 0.5) * 0.45;
          if (dist <= r + wobble) {
            w.setRaw(cx + dx, y0 + dy, cz + dz, pick(opts.leafMats));
          }
        }
      }
    }
    // Fine spire tip
    w.setRaw(cx, y0 + h, cz, pick(opts.leafMats));
  }

  /** Multi-lobe organic broadleaf tree (olive, oak, Mediterranean shade tree). */
  function broadleaf(opts: {
    x: number;
    y: number;
    z: number;
    height: number;
    canopyRadius?: number;
    trunkMat: MatInput;
    leafMats: MatInput[];
  }): void {
    const cx = Math.floor(opts.x);
    const y0 = Math.floor(opts.y);
    const cz = Math.floor(opts.z);
    const h = Math.max(7, Math.floor(opts.height));
    const cr = opts.canopyRadius ?? Math.max(2.5, h * 0.36);
    const trunkId = w.resolveMat(opts.trunkMat);
    const trunkH = Math.floor(h * 0.55);

    for (let dy = 0; dy < trunkH; dy++) {
      w.setRaw(cx, y0 + dy, cz, trunkId);
    }

    // 4 overlapping canopy lobes for an organic silhouette
    const lobes: [number, number, number, number][] = [
      [0, trunkH + cr * 0.55, 0, cr],
      [cr * 0.5, trunkH + cr * 0.25, 0, cr * 0.72],
      [-cr * 0.45, trunkH + cr * 0.3, cr * 0.4, cr * 0.72],
      [0, trunkH + cr * 0.3, -cr * 0.5, cr * 0.68]
    ];

    for (const [lx, ly, lz, lr] of lobes) {
      const ir = Math.ceil(lr);
      for (let dy = -ir; dy <= ir; dy++) {
        for (let dz = -ir; dz <= ir; dz++) {
          for (let dx = -ir; dx <= ir; dx++) {
            const d = Math.hypot(dx, dy * 1.15, dz);
            if (d <= lr + (rng() - 0.45) * 0.6) {
              w.setRaw(Math.round(cx + lx + dx), Math.round(y0 + ly + dy), Math.round(cz + lz + dz), pick(opts.leafMats));
            }
          }
        }
      }
    }
  }

  /** Terracotta potted plant: bush, mini cypress, or flowering shrub. */
  function pottedPlant(opts: {
    x: number;
    y: number;
    z: number;
    potMat: MatInput;
    leafMats: MatInput[];
    flowerMats?: MatInput[];
    style?: 'bush' | 'cypress' | 'flowers';
    size?: 'sm' | 'md';
    height?: number;
  }): void {
    const cx = Math.floor(opts.x);
    const y0 = Math.floor(opts.y);
    const cz = Math.floor(opts.z);
    const potId = w.resolveMat(opts.potMat);
    const style = opts.style ?? 'bush';
    const sm = opts.size === 'sm';

    // Sculpted terracotta pot (2x2 or 3x3 tapered)
    if (sm) {
      for (let dx = 0; dx <= 1; dx++) {
        for (let dz = 0; dz <= 1; dz++) {
          w.setRaw(cx + dx, y0, cz + dz, potId);
          w.setRaw(cx + dx, y0 + 1, cz + dz, potId);
        }
      }
      const fy = y0 + 2;
      for (let dy = 0; dy < (opts.height ?? 2); dy++) {
        for (let dx = -1; dx <= 2; dx++) {
          for (let dz = -1; dz <= 2; dz++) {
            const dist = Math.hypot(dx - 0.5, dz - 0.5, dy * 0.9);
            if (dist <= 1.55 + (rng() - 0.5) * 0.4) {
              const useFlower = opts.flowerMats?.length && dy > 0 && rng() < 0.42;
              w.setRaw(cx + dx, fy + dy, cz + dz, useFlower ? pick(opts.flowerMats!) : pick(opts.leafMats));
            }
          }
        }
      }
      return;
    }

    // Medium 3x3 tapered pot
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const corner = Math.abs(dx) === 1 && Math.abs(dz) === 1;
        if (!corner) w.setRaw(cx + dx, y0, cz + dz, potId);
        w.setRaw(cx + dx, y0 + 1, cz + dz, potId);
        w.setRaw(cx + dx, y0 + 2, cz + dz, potId);
      }
    }

    const fy = y0 + 3;
    if (style === 'cypress') {
      const h = opts.height ?? 7;
      cypress({ x: cx, y: fy, z: cz, height: h, radius: 1.5, leafMats: opts.leafMats });
      return;
    }

    const h = opts.height ?? 3;
    for (let dy = 0; dy < h; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          const dist = Math.hypot(dx, dz, (dy - 0.6) * 1.1);
          if (dist <= 2.05 + (rng() - 0.5) * 0.55) {
            const isOuter = dy >= 1 || dist > 1.2;
            const useFlower = style === 'flowers' && opts.flowerMats?.length && isOuter && rng() < 0.48;
            w.setRaw(cx + dx, fy + dy, cz + dz, useFlower ? pick(opts.flowerMats!) : pick(opts.leafMats));
          }
        }
      }
    }
  }

  /** Climbing & cascading vines (e.g. pink bougainvillea over whitewash walls and pergolas). */
  function vine(opts: {
    points: [number, number, number][];
    leafMats: MatInput[];
    flowerMats?: MatInput[];
    spread?: number;
    flowerChance?: number;
    stemMat?: MatInput;
  }): void {
    const spread = opts.spread ?? 1.2;
    const fChance = opts.flowerChance ?? 0.52;
    const stemId = opts.stemMat ? w.resolveMat(opts.stemMat) : null;

    for (let i = 0; i < opts.points.length - 1; i++) {
      const [x1, y1, z1] = opts.points[i];
      const [x2, y2, z2] = opts.points[i + 1];
      const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1, z2 - z1) * 1.5));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const bx = Math.round(x1 + (x2 - x1) * t);
        const by = Math.round(y1 + (y2 - y1) * t);
        const bz = Math.round(z1 + (z2 - z1) * t);
        if (stemId !== null && rng() < 0.4) {
          w.setRaw(bx, by, bz, stemId);
        }
        const ir = Math.ceil(spread);
        for (let dy = -ir; dy <= ir; dy++) {
          for (let dz = -ir; dz <= ir; dz++) {
            for (let dx = -ir; dx <= ir; dx++) {
              const d = Math.hypot(dx, dy, dz);
              if (d <= spread && rng() < 0.55 - d * 0.22) {
                const useFlower = opts.flowerMats?.length && rng() < fChance;
                w.setRaw(bx + dx, by + dy, bz + dz, useFlower ? pick(opts.flowerMats!) : pick(opts.leafMats));
              }
            }
          }
        }
      }
    }
  }

  /** Sculpted garden hedge or lavender flower bed. */
  function hedge(opts: {
    x1: number;
    z1: number;
    x2: number;
    z2: number;
    y: number;
    height: number;
    leafMats: MatInput[];
    flowerMats?: MatInput[];
    flowerChance?: number;
  }): void {
    const minX = Math.floor(Math.min(opts.x1, opts.x2));
    const maxX = Math.floor(Math.max(opts.x1, opts.x2));
    const minZ = Math.floor(Math.min(opts.z1, opts.z2));
    const maxZ = Math.floor(Math.max(opts.z1, opts.z2));
    const y0 = Math.floor(opts.y);
    const h = Math.max(1, Math.floor(opts.height));
    const fc = opts.flowerChance ?? 0.35;
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        for (let dy = 0; dy < h; dy++) {
          const isTop = dy === h - 1;
          const useFlower = isTop && opts.flowerMats?.length && rng() < fc;
          w.setRaw(x, y0 + dy, z, useFlower ? pick(opts.flowerMats!) : pick(opts.leafMats));
        }
      }
    }
  }

  /** Layered tapering hillside pine / conifer for distant ridges (Image 1). */
  function pine(opts: {
    x: number;
    y: number;
    z: number;
    height: number;
    radius?: number;
    trunkMat: MatInput;
    leafMats: MatInput[];
  }): void {
    const cx = Math.floor(opts.x);
    const y0 = Math.floor(opts.y);
    const cz = Math.floor(opts.z);
    const h = Math.max(8, Math.floor(opts.height));
    const maxR = opts.radius ?? Math.max(2.6, h * 0.28);
    const trunkId = w.resolveMat(opts.trunkMat);
    const trunkH = Math.max(2, Math.floor(h * 0.28));

    for (let dy = 0; dy < trunkH; dy++) w.setRaw(cx, y0 + dy, cz, trunkId);
    for (let dy = trunkH; dy < h; dy++) {
      const t = (dy - trunkH) / Math.max(1, h - trunkH);
      const tier = ((dy - trunkH) % 3 === 0 ? 1.12 : 0.86);
      const r = Math.max(0.4, maxR * (1 - t * 0.92) * tier);
      const ir = Math.ceil(r);
      for (let dz = -ir; dz <= ir; dz++) {
        for (let dx = -ir; dx <= ir; dx++) {
          if (Math.hypot(dx, dz) <= r + (rng() - 0.5) * 0.45) {
            w.setRaw(cx + dx, y0 + dy, cz + dz, pick(opts.leafMats));
          }
        }
      }
    }
    w.setRaw(cx, y0 + h, cz, pick(opts.leafMats));
  }

  /** Rounded lush roadside bush with optional flowers. */
  function bush(opts: {
    x: number;
    y: number;
    z: number;
    radius?: number;
    leafMats: MatInput[];
    flowerMats?: MatInput[];
    flowerChance?: number;
  }): void {
    const cx = Math.floor(opts.x);
    const y0 = Math.floor(opts.y);
    const cz = Math.floor(opts.z);
    const r = opts.radius ?? 1.8;
    const ir = Math.ceil(r);
    const fc = opts.flowerChance ?? 0.25;
    for (let dy = 0; dy <= ir; dy++) {
      for (let dz = -ir; dz <= ir; dz++) {
        for (let dx = -ir; dx <= ir; dx++) {
          if (Math.hypot(dx, dy * 1.25, dz) <= r + (rng() - 0.5) * 0.5) {
            const useF = opts.flowerMats?.length && dy > 0 && rng() < fc;
            w.setRaw(cx + dx, y0 + dy, cz + dz, useF ? pick(opts.flowerMats!) : pick(opts.leafMats));
          }
        }
      }
    }
  }

  return { cypress, broadleaf, pine, bush, pottedPlant, vine, hedge };
}
