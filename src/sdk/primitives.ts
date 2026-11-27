import { CARVE } from '../core/types.js';

export type MatInput = string | number;

export interface VoxelWriter {
  resolveMat(mat: MatInput): number;
  setRaw(x: number, y: number, z: number, id: number): void;
  getLocal(x: number, y: number, z: number): number;
}

export function createPrimitives(w: VoxelWriter) {
  function box(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, mat: MatInput): void {
    const id = w.resolveMat(mat);
    const minX = Math.floor(Math.min(x1, x2));
    const maxX = Math.floor(Math.max(x1, x2));
    const minY = Math.floor(Math.min(y1, y2));
    const maxY = Math.floor(Math.max(y1, y2));
    const minZ = Math.floor(Math.min(z1, z2));
    const maxZ = Math.floor(Math.max(z1, z2));
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          w.setRaw(x, y, z, id);
        }
      }
    }
  }

  function carveBox(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number): void {
    const minX = Math.floor(Math.min(x1, x2));
    const maxX = Math.floor(Math.max(x1, x2));
    const minY = Math.floor(Math.min(y1, y2));
    const maxY = Math.floor(Math.max(y1, y2));
    const minZ = Math.floor(Math.min(z1, z2));
    const maxZ = Math.floor(Math.max(z1, z2));
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          w.setRaw(x, y, z, CARVE);
        }
      }
    }
  }

  function hollowBox(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    mat: MatInput,
    opts?: { thickness?: number; openTop?: boolean; openBottom?: boolean }
  ): void {
    const id = w.resolveMat(mat);
    const t = Math.max(1, Math.floor(opts?.thickness ?? 1));
    const openTop = opts?.openTop ?? false;
    const openBottom = opts?.openBottom ?? false;
    const minX = Math.floor(Math.min(x1, x2));
    const maxX = Math.floor(Math.max(x1, x2));
    const minY = Math.floor(Math.min(y1, y2));
    const maxY = Math.floor(Math.max(y1, y2));
    const minZ = Math.floor(Math.min(z1, z2));
    const maxZ = Math.floor(Math.max(z1, z2));
    for (let y = minY; y <= maxY; y++) {
      const onBottom = !openBottom && y < minY + t;
      const onTop = !openTop && y > maxY - t;
      for (let z = minZ; z <= maxZ; z++) {
        const onZ = z < minZ + t || z > maxZ - t;
        for (let x = minX; x <= maxX; x++) {
          const onX = x < minX + t || x > maxX - t;
          if (onBottom || onTop || onX || onZ) {
            w.setRaw(x, y, z, id);
          }
        }
      }
    }
  }

  function ellipsoid(
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    rz: number,
    mat: MatInput
  ): void {
    const id = w.resolveMat(mat);
    const x0 = Math.floor(cx - rx);
    const x1 = Math.ceil(cx + rx);
    const y0 = Math.floor(cy - ry);
    const y1 = Math.ceil(cy + ry);
    const z0 = Math.floor(cz - rz);
    const z1 = Math.ceil(cz + rz);
    for (let y = y0; y <= y1; y++) {
      const dy = (y - cy) / Math.max(0.01, ry);
      for (let z = z0; z <= z1; z++) {
        const dz = (z - cz) / Math.max(0.01, rz);
        for (let x = x0; x <= x1; x++) {
          const dx = (x - cx) / Math.max(0.01, rx);
          if (dx * dx + dy * dy + dz * dz <= 1.0) {
            w.setRaw(x, y, z, id);
          }
        }
      }
    }
  }

  function sphere(cx: number, cy: number, cz: number, r: number, mat: MatInput): void {
    ellipsoid(cx, cy, cz, r, r, r, mat);
  }

  function cylinder(
    cx: number,
    y1: number,
    cz: number,
    r: number,
    height: number,
    mat: MatInput
  ): void {
    const id = w.resolveMat(mat);
    const x0 = Math.floor(cx - r);
    const x1 = Math.ceil(cx + r);
    const z0 = Math.floor(cz - r);
    const z1 = Math.ceil(cz + r);
    const minY = Math.floor(y1);
    const maxY = Math.floor(y1 + height - 1);
    const r2 = r * r;
    for (let y = minY; y <= maxY; y++) {
      for (let z = z0; z <= z1; z++) {
        const dz = z - cz;
        for (let x = x0; x <= x1; x++) {
          const dx = x - cx;
          if (dx * dx + dz * dz <= r2) {
            w.setRaw(x, y, z, id);
          }
        }
      }
    }
  }

  function line(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    mat: MatInput,
    radius = 0
  ): void {
    const id = w.resolveMat(mat);
    const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1, z2 - z1) * 2));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = Math.round(x1 + (x2 - x1) * t);
      const y = Math.round(y1 + (y2 - y1) * t);
      const z = Math.round(z1 + (z2 - z1) * t);
      if (radius <= 0) {
        w.setRaw(x, y, z, id);
      } else {
        sphere(x, y, z, radius, id);
      }
    }
  }

  function extrude2D(points: [number, number][], y1: number, y2: number, mat: MatInput): void {
    if (points.length < 3) return;
    const id = w.resolveMat(mat);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [px, pz] of points) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    const loY = Math.floor(Math.min(y1, y2));
    const hiY = Math.floor(Math.max(y1, y2));
    for (let z = Math.floor(minZ); z <= Math.ceil(maxZ); z++) {
      for (let x = Math.floor(minX); x <= Math.ceil(maxX); x++) {
        // Point-in-polygon ray cast at cell center
        const px = x + 0.5;
        const pz = z + 0.5;
        let inside = false;
        for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
          const [xi, zi] = points[i];
          const [xj, zj] = points[j];
          const intersect = zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi;
          if (intersect) inside = !inside;
        }
        if (inside) {
          for (let y = loY; y <= hiY; y++) w.setRaw(x, y, z, id);
        }
      }
    }
  }

  function mirror(
    axis: 'x' | 'y' | 'z',
    at: number,
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number
  ): void {
    const minX = Math.floor(Math.min(x1, x2));
    const maxX = Math.floor(Math.max(x1, x2));
    const minY = Math.floor(Math.min(y1, y2));
    const maxY = Math.floor(Math.max(y1, y2));
    const minZ = Math.floor(Math.min(z1, z2));
    const maxZ = Math.floor(Math.max(z1, z2));
    const snapshot: [number, number, number, number][] = [];
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          const v = w.getLocal(x, y, z);
          if (!v) continue;
          const tx = axis === 'x' ? Math.round(2 * at - x) : x;
          const ty = axis === 'y' ? Math.round(2 * at - y) : y;
          const tz = axis === 'z' ? Math.round(2 * at - z) : z;
          snapshot.push([tx, ty, tz, v]);
        }
      }
    }
    for (const [x, y, z, v] of snapshot) w.setRaw(x, y, z, v);
  }

  /**
   * Universal arched span primitive for stone/timber bridges, viaducts, round Hobbit openings, and gothic vaults.
   * Spans along `axis` ('x' or 'z') from `start` to `end` at base `y` with rise `archRise` and cross-width `width`.
   */
  function archSpan(opts: {
    x: number;
    y: number;
    z: number;
    axis: 'x' | 'z';
    span: number;
    width: number;
    archRise: number;
    thickness?: number;
    mat: MatInput;
    deckMat?: MatInput;
    railMat?: MatInput;
    railHeight?: number;
    carveUnder?: boolean;
  }): void {
    const id = w.resolveMat(opts.mat);
    const deckId = opts.deckMat !== undefined ? w.resolveMat(opts.deckMat) : id;
    const railId = opts.railMat !== undefined ? w.resolveMat(opts.railMat) : null;
    const ox = Math.floor(opts.x);
    const oy = Math.floor(opts.y);
    const oz = Math.floor(opts.z);
    const span = Math.max(4, Math.floor(opts.span));
    const width = Math.max(1, Math.floor(opts.width));
    const rise = Math.max(1, Math.floor(opts.archRise));
    const thick = Math.max(1, Math.floor(opts.thickness ?? 2));
    const railH = Math.max(1, Math.floor(opts.railHeight ?? 2));

    for (let u = 0; u < span; u++) {
      const t = span > 1 ? (u / (span - 1)) * 2 - 1 : 0; // -1..1
      const archY = Math.round(Math.max(0, 1 - t * t) * rise);
      const deckY = oy + archY + thick;
      for (let v = 0; v < width; v++) {
        const px = opts.axis === 'x' ? ox + u : ox + v;
        const pz = opts.axis === 'x' ? oz + v : oz + u;
        if (opts.carveUnder) {
          for (let cy = oy; cy < oy + archY; cy++) w.setRaw(px, cy, pz, CARVE);
        }
        for (let dy = 0; dy < thick; dy++) {
          w.setRaw(px, oy + archY + dy, pz, id);
        }
        w.setRaw(px, deckY, pz, deckId);
        if (railId !== null && (v === 0 || v === width - 1)) {
          const isPost = u === 0 || u === span - 1 || u % 4 === 0;
          const rh = isPost ? railH + 1 : railH;
          for (let ry = 1; ry <= rh; ry++) {
            if (isPost || ry === railH) w.setRaw(px, deckY + ry, pz, railId);
          }
        }
      }
    }
  }

  return { box, carveBox, hollowBox, ellipsoid, sphere, cylinder, line, extrude2D, mirror, archSpan };
}
