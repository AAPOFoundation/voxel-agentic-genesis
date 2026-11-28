import { AIR, CARVE, type Bounds3, type Vec3 } from '../core/types.js';

export type MatInput = string | number;
export type CardinalDir = '+x' | '-x' | '+z' | '-z';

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
    mat: MatInput,
    opts?: { axis?: 'x' | 'y' | 'z'; hollow?: number }
  ): void {
    const id = w.resolveMat(mat);
    const axis = opts?.axis ?? 'y';
    const hollow = opts?.hollow !== undefined ? Math.max(0, opts.hollow) : 0;
    const r2 = r * r;
    const innerR = hollow > 0 ? Math.max(0, r - hollow) : -1;
    const innerR2 = innerR >= 0 ? innerR * innerR : -1;
    const len = Math.max(1, Math.floor(height));

    if (axis === 'y') {
      const x0 = Math.floor(cx - r);
      const x1 = Math.ceil(cx + r);
      const z0 = Math.floor(cz - r);
      const z1 = Math.ceil(cz + r);
      const minY = Math.floor(y1);
      const maxY = Math.floor(y1 + len - 1);
      for (let y = minY; y <= maxY; y++) {
        for (let z = z0; z <= z1; z++) {
          const dz = z - cz;
          for (let x = x0; x <= x1; x++) {
            const dx = x - cx;
            const d2 = dx * dx + dz * dz;
            if (d2 <= r2 && (innerR2 < 0 || d2 >= innerR2)) w.setRaw(x, y, z, id);
          }
        }
      }
    } else if (axis === 'x') {
      const x0 = Math.floor(cx);
      const x1 = Math.floor(cx + len - 1);
      const y0 = Math.floor(y1 - r);
      const y1b = Math.ceil(y1 + r);
      const z0 = Math.floor(cz - r);
      const z1 = Math.ceil(cz + r);
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1b; y++) {
          const dy = y - y1;
          for (let z = z0; z <= z1; z++) {
            const dz = z - cz;
            const d2 = dy * dy + dz * dz;
            if (d2 <= r2 && (innerR2 < 0 || d2 >= innerR2)) w.setRaw(x, y, z, id);
          }
        }
      }
    } else {
      const z0 = Math.floor(cz);
      const z1 = Math.floor(cz + len - 1);
      const x0 = Math.floor(cx - r);
      const x1 = Math.ceil(cx + r);
      const y0 = Math.floor(y1 - r);
      const y1b = Math.ceil(y1 + r);
      for (let z = z0; z <= z1; z++) {
        for (let y = y0; y <= y1b; y++) {
          const dy = y - y1;
          for (let x = x0; x <= x1; x++) {
            const dx = x - cx;
            const d2 = dx * dx + dy * dy;
            if (d2 <= r2 && (innerR2 < 0 || d2 >= innerR2)) w.setRaw(x, y, z, id);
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

  /**
   * P1: Watertight hollow hemispherical / ellipsoidal dome with optional geodesic icosahedral ribs
   * or meridian/parallel ribs, base ring, interior carve, and doorway cutout.
   * Returns { interior, floorY, apex } so crops/furniture can be placed inside without guesswork.
   */
  function dome(opts: {
    cx: number;
    y: number;
    cz: number;
    r: number;
    ry?: number;
    glassMat: MatInput;
    ribMat?: MatInput;
    baseRingMat?: MatInput;
    ribs?: { geodesic?: 1 | 2 | 3 | 4 } | { meridians: number; parallels: number };
    shell?: number;
    clearInside?: boolean;
    door?: { face: CardinalDir; width: number; height: number };
  }): { interior: Bounds3; floorY: number; apex: Vec3 } {
    const glassId = w.resolveMat(opts.glassMat);
    const ribId = opts.ribMat !== undefined ? w.resolveMat(opts.ribMat) : null;
    const baseId = opts.baseRingMat !== undefined ? w.resolveMat(opts.baseRingMat) : ribId;
    const rx = Math.max(3, opts.r);
    const ry = Math.max(3, opts.ry ?? opts.r);
    const shell = Math.max(1, Math.floor(opts.shell ?? 1));
    const baseY = Math.floor(opts.y);
    const cx = opts.cx;
    const cz = opts.cz;

    // Build geodesic great-circle edge arcs (subdivided icosahedron) if requested
    const geoEdges: Array<{ a: Vec3; b: Vec3; n: Vec3 }> = [];
    if (ribId !== null && opts.ribs && 'geodesic' in opts.ribs) {
      const freq = Math.max(1, Math.min(4, Math.floor(opts.ribs.geodesic ?? 2)));
      const phi = (1 + Math.sqrt(5)) / 2;
      const norm3 = (v: Vec3): Vec3 => {
        const l = Math.hypot(v[0], v[1], v[2]) || 1;
        return [v[0] / l, v[1] / l, v[2] / l];
      };
      const rawV: Vec3[] = [
        [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
        [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
        [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1]
      ].map(v => norm3(v as Vec3));
      const faces: [number, number, number][] = [
        [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
        [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
        [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
        [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]
      ];
      const edgeSet = new Set<string>();
      const addEdge = (a: Vec3, b: Vec3) => {
        if (a[1] < -0.15 && b[1] < -0.15) return;
        const k1 = `${a[0].toFixed(3)},${a[1].toFixed(3)},${a[2].toFixed(3)}`;
        const k2 = `${b[0].toFixed(3)},${b[1].toFixed(3)},${b[2].toFixed(3)}`;
        const key = k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
        if (edgeSet.has(key)) return;
        edgeSet.add(key);
        const cross: Vec3 = [
          a[1] * b[2] - a[2] * b[1],
          a[2] * b[0] - a[0] * b[2],
          a[0] * b[1] - a[1] * b[0]
        ];
        const cl = Math.hypot(cross[0], cross[1], cross[2]);
        if (cl > 1e-5) geoEdges.push({ a, b, n: [cross[0] / cl, cross[1] / cl, cross[2] / cl] });
      };
      for (const [i0, i1, i2] of faces) {
        const v0 = rawV[i0], v1 = rawV[i1], v2 = rawV[i2];
        const grid: Vec3[][] = [];
        for (let i = 0; i <= freq; i++) {
          grid[i] = [];
          for (let j = 0; j <= freq - i; j++) {
            const u = i / freq, v = j / freq, wt = 1 - u - v;
            grid[i][j] = norm3([
              v0[0] * wt + v1[0] * u + v2[0] * v,
              v0[1] * wt + v1[1] * u + v2[1] * v,
              v0[2] * wt + v1[2] * u + v2[2] * v
            ]);
          }
        }
        for (let i = 0; i < freq; i++) {
          for (let j = 0; j < freq - i; j++) {
            const p00 = grid[i][j];
            const p10 = grid[i + 1][j];
            const p01 = grid[i][j + 1];
            addEdge(p00, p10);
            addEdge(p00, p01);
            addEdge(p10, p01);
            if (j + 1 < freq - i) {
              const p11 = grid[i + 1][j + 1];
              addEdge(p10, p11);
              addEdge(p01, p11);
            }
          }
        }
      }
    }

    const inside = (x: number, y: number, z: number): boolean => {
      if (y < baseY) return false;
      const dx = (x - cx) / rx;
      const dy = (y - baseY) / ry;
      const dz = (z - cz) / rx;
      return dx * dx + dy * dy + dz * dz <= 1.0;
    };

    const innerRx = Math.max(1, rx - shell);
    const innerRy = Math.max(1, ry - shell);
    const strictlyInside = (x: number, y: number, z: number): boolean => {
      if (y <= baseY) return false;
      const dx = (x - cx) / innerRx;
      const dy = (y - baseY) / innerRy;
      const dz = (z - cz) / innerRx;
      return dx * dx + dy * dy + dz * dz < 1.0;
    };

    const x0 = Math.floor(cx - rx - 1);
    const x1 = Math.ceil(cx + rx + 1);
    const z0 = Math.floor(cz - rx - 1);
    const z1 = Math.ceil(cz + rx + 1);
    const y1 = Math.ceil(baseY + ry + 1);

    const isDoorCutout = (x: number, y: number, z: number): boolean => {
      if (!opts.door) return false;
      const hw = opts.door.width * 0.5;
      if (y < baseY + 1 || y >= baseY + 1 + opts.door.height) return false;
      if (opts.door.face === '+x') return x >= cx + rx * 0.5 && Math.abs(z - cz) <= hw;
      if (opts.door.face === '-x') return x <= cx - rx * 0.5 && Math.abs(z - cz) <= hw;
      if (opts.door.face === '+z') return z >= cz + rx * 0.5 && Math.abs(x - cx) <= hw;
      return z <= cz - rx * 0.5 && Math.abs(x - cx) <= hw;
    };

    const shellCells: Array<[number, number, number]> = [];
    for (let y = baseY; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          if (!inside(x, y, z)) continue;
          const isOuter =
            !inside(x + 1, y, z) ||
            !inside(x - 1, y, z) ||
            !inside(x, y + 1, z) ||
            !inside(x, y, z + 1) ||
            !inside(x, y, z - 1) ||
            (shell > 1 && !strictlyInside(x, y, z));
          if (isOuter && y >= baseY) {
            if (isDoorCutout(x, y, z)) {
              if (opts.clearInside) w.setRaw(x, y, z, CARVE);
              continue;
            }
            if (y === baseY && baseId !== null) {
              w.setRaw(x, y, z, baseId);
            } else {
              w.setRaw(x, y, z, glassId);
              shellCells.push([x, y, z]);
            }
          } else if (opts.clearInside && y > baseY) {
            w.setRaw(x, y, z, CARVE);
          }
        }
      }
    }

    // Overlay ribs cleanly on shell cells
    if (ribId !== null) {
      const tol = Math.max(0.032, 0.72 / rx);
      for (const [x, y, z] of shellCells) {
        const dx = (x - cx) / rx;
        const dy = (y - baseY) / ry;
        const dz = (z - cz) / rx;
        const l = Math.hypot(dx, dy, dz) || 1;
        const nx = dx / l, ny = dy / l, nz = dz / l;

        let isRib = false;
        if (geoEdges.length > 0) {
          for (const e of geoEdges) {
            const distPlane = Math.abs(nx * e.n[0] + ny * e.n[1] + nz * e.n[2]);
            if (distPlane > tol) continue;
            // Check point lies between arc endpoints a & b
            const dotAB = e.a[0] * e.b[0] + e.a[1] * e.b[1] + e.a[2] * e.b[2];
            const dotA = nx * e.a[0] + ny * e.a[1] + nz * e.a[2];
            const dotB = nx * e.b[0] + ny * e.b[1] + nz * e.b[2];
            if (dotA >= dotAB - 0.04 && dotB >= dotAB - 0.04) {
              isRib = true;
              break;
            }
          }
        } else if (opts.ribs && 'meridians' in opts.ribs) {
          const mCount = Math.max(2, opts.ribs.meridians);
          const pCount = Math.max(1, opts.ribs.parallels);
          const az = Math.atan2(dz, dx);
          const sector = (Math.PI * 2) / mCount;
          const azMod = Math.abs((((az % sector) + sector) % sector) - sector * 0.5);
          const distMeridian = Math.abs(sector * 0.5 - azMod) * Math.hypot(dx, dz) * rx;
          if (distMeridian < 0.65) isRib = true;
          const elev = Math.asin(Math.max(0, Math.min(1, ny)));
          for (let p = 1; p <= pCount; p++) {
            const targetElev = (p / (pCount + 1)) * (Math.PI * 0.5);
            if (Math.abs(elev - targetElev) * ry < 0.65) {
              isRib = true;
              break;
            }
          }
        }
        if (isRib) w.setRaw(x, y, z, ribId);
      }
    }

    const rInt = Math.max(1, Math.floor(rx - shell - 1));
    return {
      interior: {
        minX: Math.floor(cx - rInt),
        minY: baseY + 1,
        minZ: Math.floor(cz - rInt),
        maxX: Math.floor(cx + rInt),
        maxY: Math.floor(baseY + ry - shell - 1),
        maxZ: Math.floor(cz + rInt)
      },
      floorY: baseY + 1,
      apex: [Math.round(cx), Math.round(baseY + ry), Math.round(cz)]
    };
  }

  /**
   * P2: Universal architectural portal / opening carver (round Hobbit door, semicircular arch,
   * gothic pointed arch, or rectangular doorway) with optional proud frame, inset leaf, knob & sill.
   */
  function portal(opts: {
    x: number;
    y: number;
    z: number;
    face: CardinalDir;
    shape: 'round' | 'arch' | 'pointed' | 'rect';
    width: number;
    height?: number;
    depth: number;
    frameMat?: MatInput;
    frameWidth?: number;
    frameProud?: 0 | 1;
    leafMat?: MatInput;
    leafInset?: number;
    knobMat?: MatInput;
    sillMat?: MatInput;
  }): { center: Vec3; inner: Bounds3 } {
    const ox = Math.floor(opts.x);
    const oy = Math.floor(opts.y);
    const oz = Math.floor(opts.z);
    const width = Math.max(3, Math.floor(opts.width));
    const height = Math.max(3, Math.floor(opts.height ?? (opts.shape === 'round' ? width : Math.round(width * 1.4))));
    const depth = Math.max(1, Math.floor(opts.depth));
    const fw = Math.max(1, Math.floor(opts.frameWidth ?? 1));
    const proud = opts.frameProud ?? 1;
    const frameId = opts.frameMat !== undefined ? w.resolveMat(opts.frameMat) : null;
    const leafId = opts.leafMat !== undefined ? w.resolveMat(opts.leafMat) : null;
    const knobId = opts.knobMat !== undefined ? w.resolveMat(opts.knobMat) : null;
    const sillId = opts.sillMat !== undefined ? w.resolveMat(opts.sillMat) : null;
    const leafInset = Math.max(0, Math.min(depth - 1, Math.floor(opts.leafInset ?? Math.min(1, depth - 1))));

    const nx = opts.face === '+x' ? 1 : opts.face === '-x' ? -1 : 0;
    const nz = opts.face === '+z' ? 1 : opts.face === '-z' ? -1 : 0;
    const ux = nz !== 0 ? 1 : 0;
    const uz = nx !== 0 ? 1 : 0;
    const halfW = (width - 1) * 0.5;
    const halfH = (height - 1) * 0.5;

    const inShape = (u: number, v: number, expand: number): boolean => {
      const rw = halfW + 0.45 + expand;
      const rh = halfH + 0.45 + expand;
      if (opts.shape === 'rect') {
        return Math.abs(u) <= rw && v >= -expand && v <= height - 1 + expand;
      }
      if (opts.shape === 'round') {
        const dy = v - halfH;
        return (u * u) / (rw * rw) + (dy * dy) / (rh * rh) <= 1.0;
      }
      const springY = Math.max(0, height - 1 - halfW);
      if (v <= springY) return Math.abs(u) <= rw && v >= -expand;
      const dy = v - springY;
      if (opts.shape === 'arch') {
        return (u * u) / (rw * rw) + (dy * dy) / (rw * rw) <= 1.0;
      }
      // Pointed gothic arch (two offset circular arcs)
      const off = rw * 0.45;
      const R = rw + off;
      const leftD = Math.hypot(u + off, dy);
      const rightD = Math.hypot(u - off, dy);
      return leftD <= R && rightD <= R && Math.abs(u) <= rw;
    };

    const uMin = Math.floor(-halfW - fw - 1);
    const uMax = Math.ceil(halfW + fw + 1);
    const vMin = -fw;
    const vMax = height + fw;

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

    for (let v = vMin; v <= vMax; v++) {
      for (let u = uMin; u <= uMax; u++) {
        const insideOpen = inShape(u, v, 0);
        const insideFrame = frameId !== null && !insideOpen && inShape(u, v, fw);
        if (!insideOpen && !insideFrame) continue;

        if (insideOpen) {
          for (let d = 0; d < depth; d++) {
            const px = Math.round(ox + ux * u - nx * d);
            const py = oy + v;
            const pz = Math.round(oz + uz * u - nz * d);
            minX = Math.min(minX, px); minY = Math.min(minY, py); minZ = Math.min(minZ, pz);
            maxX = Math.max(maxX, px); maxY = Math.max(maxY, py); maxZ = Math.max(maxZ, pz);
            if (leafId !== null && d === leafInset) {
              w.setRaw(px, py, pz, leafId);
            } else {
              w.setRaw(px, py, pz, CARVE);
            }
          }
        } else if (insideFrame && frameId !== null) {
          for (let d = -proud; d <= 0; d++) {
            const px = Math.round(ox + ux * u - nx * d);
            const py = oy + v;
            const pz = Math.round(oz + uz * u - nz * d);
            w.setRaw(px, py, pz, frameId);
          }
        }
      }
    }

    if (sillId !== null) {
      for (let u = Math.floor(-halfW - fw); u <= Math.ceil(halfW + fw); u++) {
        const px = Math.round(ox + ux * u + nx * proud);
        const pz = Math.round(oz + uz * u + nz * proud);
        w.setRaw(px, oy - 1, pz, sillId);
      }
    }

    if (knobId !== null && leafId !== null) {
      const ku = opts.shape === 'round' ? 0 : Math.round(halfW * 0.45);
      const kv = Math.round(halfH);
      const px = Math.round(ox + ux * ku - nx * Math.max(0, leafInset - 1));
      const pz = Math.round(oz + uz * ku - nz * Math.max(0, leafInset - 1));
      w.setRaw(px, oy + kv, pz, knobId);
    }

    return {
      center: [ox, Math.round(oy + halfH), oz],
      inner: {
        minX: Number.isFinite(minX) ? minX : ox,
        minY: Number.isFinite(minY) ? minY : oy,
        minZ: Number.isFinite(minZ) ? minZ : oz,
        maxX: Number.isFinite(maxX) ? maxX : ox,
        maxY: Number.isFinite(maxY) ? maxY : oy + height - 1,
        maxZ: Number.isFinite(maxZ) ? maxZ : oz
      }
    };
  }

  /**
   * Lathe / surface-of-revolution primitive (dishes, domes, beacons, silos, spires).
   * `profile` is an array of [radius, dy] pairs sorted by dy.
   */
  function revolve(opts: {
    cx: number;
    y: number;
    cz: number;
    profile: [number, number][];
    mat: MatInput;
    hollow?: number;
  }): void {
    if (opts.profile.length < 2) return;
    const id = w.resolveMat(opts.mat);
    const hollow = opts.hollow !== undefined ? Math.max(0, opts.hollow) : 0;
    const sorted = [...opts.profile].sort((a, b) => a[1] - b[1]);
    const minDy = Math.floor(sorted[0][1]);
    const maxDy = Math.ceil(sorted[sorted.length - 1][1]);
    for (let dy = minDy; dy <= maxDy; dy++) {
      let r = sorted[0][0];
      for (let i = 0; i < sorted.length - 1; i++) {
        const [r0, y0] = sorted[i];
        const [r1, y1] = sorted[i + 1];
        if (dy >= y0 && dy <= y1) {
          const t = y1 === y0 ? 0 : (dy - y0) / (y1 - y0);
          r = r0 + (r1 - r0) * t;
          break;
        }
      }
      if (r <= 0.1) continue;
      const r2 = r * r;
      const innerR = hollow > 0 ? Math.max(0, r - hollow) : -1;
      const innerR2 = innerR >= 0 ? innerR * innerR : -1;
      const x0 = Math.floor(opts.cx - r);
      const x1 = Math.ceil(opts.cx + r);
      const z0 = Math.floor(opts.cz - r);
      const z1 = Math.ceil(opts.cz + r);
      const py = Math.floor(opts.y + dy);
      for (let z = z0; z <= z1; z++) {
        const dz = z - opts.cz;
        for (let x = x0; x <= x1; x++) {
          const dx = x - opts.cx;
          const d2 = dx * dx + dz * dz;
          if (d2 <= r2 && (innerR2 < 0 || d2 >= innerR2)) w.setRaw(x, py, z, id);
        }
      }
    }
  }

  function unsetBox(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number): void {
    const minX = Math.floor(Math.min(x1, x2));
    const maxX = Math.floor(Math.max(x1, x2));
    const minY = Math.floor(Math.min(y1, y2));
    const maxY = Math.floor(Math.max(y1, y2));
    const minZ = Math.floor(Math.min(z1, z2));
    const maxZ = Math.floor(Math.max(z1, z2));
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) w.setRaw(x, y, z, AIR);
      }
    }
  }

  return { box, carveBox, unsetBox, hollowBox, ellipsoid, sphere, cylinder, line, extrude2D, mirror, archSpan, dome, portal, revolve };
}
