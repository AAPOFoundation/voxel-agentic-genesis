import { CARVE } from '../core/types.js';
import type { NoiseField } from '../core/rng.js';
import type { MatInput, VoxelWriter } from './primitives.js';

export interface SplineFrame {
  x: number;
  y: number;
  z: number;
  tx: number; // unit tangent X
  tz: number; // unit tangent Z
  nx: number; // unit right normal X
  nz: number; // unit right normal Z
  dist: number;
}

export function createTerrain(
  w: VoxelWriter,
  noise: NoiseField,
  rng: () => number,
  groundQuery: (x: number, z: number) => number
) {
  function fbmHeightmap(opts: {
    x1: number;
    z1: number;
    x2: number;
    z2: number;
    baseY: number;
    amplitude: number;
    scale?: number;
    octaves?: number;
    fillMat: MatInput;
    topMat?: MatInput;
    slopeMat?: MatInput;
  }): void {
    const minX = Math.floor(Math.min(opts.x1, opts.x2));
    const maxX = Math.floor(Math.max(opts.x1, opts.x2));
    const minZ = Math.floor(Math.min(opts.z1, opts.z2));
    const maxZ = Math.floor(Math.max(opts.z1, opts.z2));
    const scale = opts.scale ?? 0.035;
    const octaves = opts.octaves ?? 4;
    const fillId = w.resolveMat(opts.fillMat);
    const topId = opts.topMat !== undefined ? w.resolveMat(opts.topMat) : fillId;
    const slopeId = opts.slopeMat !== undefined ? w.resolveMat(opts.slopeMat) : fillId;

    const stride = maxX - minX + 1;
    const heights = new Int16Array(stride * (maxZ - minZ + 1));
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        const n = noise.fbm2D(x * scale, z * scale, octaves);
        heights[(z - minZ) * stride + (x - minX)] = Math.max(0, Math.round(opts.baseY + n * opts.amplitude));
      }
    }
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        const idx = (z - minZ) * stride + (x - minX);
        const h = heights[idx];
        const hx = x < maxX ? Math.abs(heights[idx + 1] - h) : 0;
        const hz = z < maxZ ? Math.abs(heights[idx + stride] - h) : 0;
        const steep = Math.max(hx, hz) >= 2;
        for (let y = 0; y <= h; y++) {
          w.setRaw(x, y, z, y === h ? (steep ? slopeId : topId) : fillId);
        }
      }
    }
  }

  /**
   * Sculpt an arbitrary hillside, valley, or coastal bay using a custom height function + optional water level.
   */
  function sculptHillside(opts: {
    x1: number;
    z1: number;
    x2: number;
    z2: number;
    heightFn: (x: number, z: number) => number;
    fillMat: MatInput;
    topMat: MatInput;
    slopeMat?: MatInput;
    waterY?: number;
    waterMat?: MatInput;
    seabedMat?: MatInput;
  }): void {
    const minX = Math.floor(Math.min(opts.x1, opts.x2));
    const maxX = Math.floor(Math.max(opts.x1, opts.x2));
    const minZ = Math.floor(Math.min(opts.z1, opts.z2));
    const maxZ = Math.floor(Math.max(opts.z1, opts.z2));
    const fillId = w.resolveMat(opts.fillMat);
    const topId = w.resolveMat(opts.topMat);
    const slopeId = opts.slopeMat !== undefined ? w.resolveMat(opts.slopeMat) : fillId;
    const waterId = opts.waterMat !== undefined ? w.resolveMat(opts.waterMat) : null;
    const seabedId = opts.seabedMat !== undefined ? w.resolveMat(opts.seabedMat) : fillId;
    const waterY = opts.waterY !== undefined ? Math.floor(opts.waterY) : -1;

    const stride = maxX - minX + 1;
    const heights = new Int16Array(stride * (maxZ - minZ + 1));
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        heights[(z - minZ) * stride + (x - minX)] = Math.max(0, Math.round(opts.heightFn(x, z)));
      }
    }
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        const idx = (z - minZ) * stride + (x - minX);
        const h = heights[idx];
        const hx = x < maxX ? Math.abs(heights[idx + 1] - h) : 0;
        const hz = z < maxZ ? Math.abs(heights[idx + stride] - h) : 0;
        const steep = Math.max(hx, hz) >= 2;
        const underwater = waterId !== null && h < waterY;
        for (let y = 0; y <= h; y++) {
          const mat = y === h ? (underwater ? seabedId : steep ? slopeId : topId) : fillId;
          w.setRaw(x, y, z, mat);
        }
        if (underwater && waterId !== null) {
          for (let y = h + 1; y <= waterY; y++) {
            w.setRaw(x, y, z, waterId);
          }
        }
      }
    }
  }

  /**
   * Build a flat stone-walled hillside terrace (rectangular or elliptical) with automatic stone retaining foundation.
   */
  function terrace(opts: {
    cx: number;
    cz: number;
    rx: number;
    rz: number;
    y: number;
    wallMat: MatInput;
    fillMat: MatInput;
    topMat?: MatInput;
    copingMat?: MatInput;
    shape?: 'rect' | 'ellipse';
    carveAbove?: number;
  }): void {
    const cx = Math.floor(opts.cx);
    const cz = Math.floor(opts.cz);
    const rx = Math.max(2, Math.floor(opts.rx));
    const rz = Math.max(2, Math.floor(opts.rz));
    const topY = Math.floor(opts.y);
    const wallId = w.resolveMat(opts.wallMat);
    const fillId = w.resolveMat(opts.fillMat);
    const topId = opts.topMat !== undefined ? w.resolveMat(opts.topMat) : fillId;
    const copingId = opts.copingMat !== undefined ? w.resolveMat(opts.copingMat) : null;
    const shape = opts.shape ?? 'rect';
    const carveH = Math.floor(opts.carveAbove ?? 0);

    for (let z = cz - rz; z <= cz + rz; z++) {
      for (let x = cx - rx; x <= cx + rx; x++) {
        let inside = true;
        let isRim = false;
        if (shape === 'ellipse') {
          const d = Math.hypot((x - cx) / rx, (z - cz) / rz);
          inside = d <= 1.0;
          isRim = d >= 0.88 && d <= 1.0;
        } else {
          isRim = x === cx - rx || x === cx + rx || z === cz - rz || z === cz + rz;
        }
        if (!inside) continue;

        const g = Math.max(0, groundQuery(x, z));
        const startY = Math.min(g, Math.max(0, topY - 12));
        for (let y = startY; y <= topY; y++) {
          const mat = y === topY ? (isRim ? wallId : topId) : isRim ? wallId : fillId;
          w.setRaw(x, y, z, mat);
        }
        if (isRim && copingId !== null) {
          w.setRaw(x, topY + 1, z, copingId);
        }
        if (carveH > 0) {
          const clearStart = isRim && copingId !== null ? topY + 2 : topY + 1;
          for (let y = clearStart; y <= topY + carveH; y++) {
            w.setRaw(x, y, z, CARVE);
          }
        }
      }
    }
  }

  /**
   * Smooth Catmull-Rom spline road/cobblestone ramp with elevation smoothing,
   * stone retaining walls on slopes, overhead carving, and tangent/normal frame output.
   */
  function splineRoad(opts: {
    points: ([number, number] | [number, number, number])[];
    width: number;
    mat: MatInput;
    cobbleAltMat?: MatInput;
    borderMat?: MatInput;
    wallMat?: MatInput;
    samplesPerSeg?: number;
    fixedY?: number;
    carveAbove?: number;
  }): SplineFrame[] {
    const pts = opts.points;
    if (pts.length < 2) return [];
    const matId = w.resolveMat(opts.mat);
    const altId = opts.cobbleAltMat !== undefined ? w.resolveMat(opts.cobbleAltMat) : null;
    const borderId = opts.borderMat !== undefined ? w.resolveMat(opts.borderMat) : null;
    const wallId = opts.wallMat !== undefined ? w.resolveMat(opts.wallMat) : borderId ?? matId;
    const halfW = opts.width / 2;
    const samples = Math.max(6, Math.floor(opts.samplesPerSeg ?? 28));
    const carveAbove = Math.floor(opts.carveAbove ?? 5);

    const catmull = (p0: number, p1: number, p2: number, p3: number, t: number) => {
      const t2 = t * t;
      const t3 = t2 * t;
      return (
        0.5 *
        (2 * p1 +
          (-p0 + p2) * t +
          (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
          (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
      );
    };

    const rawCenter: { x: number; y: number; z: number }[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      const steps = i === pts.length - 2 ? samples : samples - 1;
      for (let s = 0; s <= steps; s++) {
        const t = s / samples;
        const cx = catmull(p0[0], p1[0], p2[0], p3[0], t);
        const cz = catmull(p0[1], p1[1], p2[1], p3[1], t);
        const hasY = p1.length === 3 && p2.length === 3;
        const cy =
          opts.fixedY !== undefined
            ? opts.fixedY
            : hasY
              ? catmull(
                  p0[2] ?? p1[2]!,
                  p1[2]!,
                  p2[2]!,
                  p3[2] ?? p2[2]!,
                  t
                )
              : Math.max(0, groundQuery(Math.round(cx), Math.round(cz)));
        rawCenter.push({ x: cx, y: cy, z: cz });
      }
    }

    // Smooth road Y profile gently so cobblestone climbs steadily without bumpy stair noise
    const frames: SplineFrame[] = [];
    let cumDist = 0;
    for (let i = 0; i < rawCenter.length; i++) {
      let sumY = 0;
      let cnt = 0;
      for (let k = Math.max(0, i - 3); k <= Math.min(rawCenter.length - 1, i + 3); k++) {
        sumY += rawCenter[k].y;
        cnt++;
      }
      const prev = rawCenter[Math.max(0, i - 1)];
      const next = rawCenter[Math.min(rawCenter.length - 1, i + 1)];
      let tx = next.x - prev.x;
      let tz = next.z - prev.z;
      const len = Math.hypot(tx, tz) || 1;
      tx /= len;
      tz /= len;
      if (i > 0) {
        cumDist += Math.hypot(rawCenter[i].x - rawCenter[i - 1].x, rawCenter[i].z - rawCenter[i - 1].z);
      }
      frames.push({
        x: rawCenter[i].x,
        y: sumY / cnt,
        z: rawCenter[i].z,
        tx,
        tz,
        nx: -tz,
        nz: tx,
        dist: cumDist
      });
    }

    // Rasterize road ribbon
    const painted = new Map<string, { y: number; id: number; border: boolean }>();
    for (const f of frames) {
      const rOuter = Math.ceil(halfW + (borderId !== null ? 1.15 : 0));
      for (let dz = -rOuter; dz <= rOuter; dz++) {
        for (let dx = -rOuter; dx <= rOuter; dx++) {
          const px = Math.round(f.x + dx);
          const pz = Math.round(f.z + dz);
          const dist = Math.hypot(px - f.x, pz - f.z);
          const key = `${px},${pz}`;
          const ry = Math.round(f.y);
          if (dist <= halfW) {
            // Organic non-repeating stone variation (zero artificial checkerboard!)
            const hMix = ((Math.imul(px, 374761393) ^ Math.imul(pz, 668265263)) >>> 0) % 100;
            const useAlt = altId !== null && hMix < 32;
            painted.set(key, { y: ry, id: useAlt ? altId : matId, border: false });
          } else if (borderId !== null && dist <= halfW + 1.1 && !painted.has(key)) {
            painted.set(key, { y: ry, id: borderId, border: true });
          }
        }
      }
    }

    for (const [k, cell] of painted) {
      const [xs, zs] = k.split(',');
      const x = Number(xs);
      const z = Number(zs);
      const g = Math.max(0, groundQuery(x, z));
      // Fill retaining support underneath raised road edges
      const base = Math.min(g, Math.max(0, cell.y - 6));
      for (let y = base; y < cell.y; y++) {
        w.setRaw(x, y, z, wallId);
      }
      w.setRaw(x, cell.y, z, cell.id);
      // Carve overhanging terrain cleanly above the road
      if (carveAbove > 0) {
        for (let y = cell.y + 1; y <= Math.max(g + 2, cell.y + carveAbove); y++) {
          w.setRaw(x, y, z, CARVE);
        }
      }
    }

    return frames;
  }

  /**
   * Fill a carved basin (canal, cove, pond, river) up to `waterY` with `waterMat` strictly where
   * cells are empty (AIR), preserving banks, stepping stones, bridges, and retaining walls cleanly.
   */
  function fillWater(opts: {
    x1: number;
    z1: number;
    x2: number;
    z2: number;
    waterY: number;
    minY?: number;
    waterMat: MatInput;
  }): number {
    const id = w.resolveMat(opts.waterMat);
    const minX = Math.floor(Math.min(opts.x1, opts.x2));
    const maxX = Math.floor(Math.max(opts.x1, opts.x2));
    const minZ = Math.floor(Math.min(opts.z1, opts.z2));
    const maxZ = Math.floor(Math.max(opts.z1, opts.z2));
    const topY = Math.floor(opts.waterY);
    const floorY = Math.max(0, Math.floor(opts.minY ?? 0));
    let filled = 0;

    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        const gBelow = groundQuery(x, z);
        for (let y = topY; y >= floorY; y--) {
          const local = w.getLocal(x, y, z);
          if (local !== 0 && local !== CARVE) break;
          if (local === 0 && y <= gBelow) break;
          w.setRaw(x, y, z, id);
          filled++;
        }
      }
    }
    return filled;
  }

  /**
   * Curved lavender / flower terrace beds hugging a spline road (Image 2 signature detail!).
   */
  function lavenderBed(opts: {
    frames: SplineFrame[];
    side: 1 | -1;
    offsetMin: number;
    offsetMax: number;
    startFrac?: number;
    endFrac?: number;
    hedgeMat: MatInput;
    flowerMats: MatInput[];
    wallMat?: MatInput;
  }): void {
    const startIdx = Math.floor((opts.startFrac ?? 0) * opts.frames.length);
    const endIdx = Math.min(opts.frames.length - 1, Math.floor((opts.endFrac ?? 1) * opts.frames.length));
    const hedgeId = w.resolveMat(opts.hedgeMat);
    const flowerIds = opts.flowerMats.map(m => w.resolveMat(m));
    const wallId = opts.wallMat !== undefined ? w.resolveMat(opts.wallMat) : null;

    const cells = new Map<string, { y: number; kind: 'wall' | 'hedge' | 'flower' }>();
    for (let i = startIdx; i <= endIdx; i++) {
      const f = opts.frames[i];
      const steps = Math.ceil((opts.offsetMax - opts.offsetMin) * 2) + 2;
      for (let s = 0; s <= steps; s++) {
        const off = opts.offsetMin + ((opts.offsetMax - opts.offsetMin) * s) / steps;
        const px = Math.round(f.x + f.nx * opts.side * off);
        const pz = Math.round(f.z + f.nz * opts.side * off);
        const key = `${px},${pz}`;
        const nearInner = off <= opts.offsetMin + 1.05;
        const nearOuter = off >= opts.offsetMax - 1.05;
        const isEnd = i <= startIdx + 2 || i >= endIdx - 2;
        const kind = nearInner || nearOuter || isEnd ? 'hedge' : 'flower';
        const prev = cells.get(key);
        if (!prev || prev.kind !== 'flower') {
          cells.set(key, { y: Math.round(f.y), kind });
        }
      }
    }

    for (const [k, cell] of cells) {
      const [xs, zs] = k.split(',');
      const x = Number(xs);
      const z = Number(zs);
      const g = Math.max(0, groundQuery(x, z));
      const baseY = Math.max(g, cell.y);
      if (wallId !== null) {
        for (let y = Math.min(g, cell.y - 3); y <= baseY; y++) {
          w.setRaw(x, y, z, wallId);
        }
      }
      if (cell.kind === 'hedge') {
        w.setRaw(x, baseY + 1, z, hedgeId);
        if (rng() < 0.75) w.setRaw(x, baseY + 2, z, hedgeId);
      } else {
        w.setRaw(x, baseY + 1, z, hedgeId);
        const fId = flowerIds[Math.floor(rng() * flowerIds.length)];
        w.setRaw(x, baseY + 2, z, fId);
        if (rng() < 0.45) w.setRaw(x, baseY + 3, z, flowerIds[Math.floor(rng() * flowerIds.length)]);
      }
    }
  }

  /**
   * P4: Curved Catmull-Rom canal / river / moat carver with lined seabed, vertical walls,
   * optional stone quay/coping, and strictly contained constant-Y water fill (zero water leaks!).
   * Returns tangent frames [{x,y,z,tx,tz,nx,nz,dist}] for placing bridges, boats, and mooring poles.
   */
  function channel(opts: {
    points: [number, number][];
    width: number;
    depth: number;
    waterMat: MatInput;
    waterLevel?: number;
    bedMat: MatInput;
    wallMat?: MatInput;
    copingMat?: MatInput;
    quayWidth?: number;
    quayMat?: MatInput;
  }): Array<{ x: number; y: number; z: number; tx: number; tz: number; nx: number; nz: number; dist: number }> {
    if (opts.points.length < 2) return [];
    const waterId = w.resolveMat(opts.waterMat);
    const bedId = w.resolveMat(opts.bedMat);
    const wallId = opts.wallMat !== undefined ? w.resolveMat(opts.wallMat) : bedId;
    const copingId = opts.copingMat !== undefined ? w.resolveMat(opts.copingMat) : wallId;
    const quayId = opts.quayMat !== undefined ? w.resolveMat(opts.quayMat) : copingId;
    const halfW = Math.max(1.5, opts.width * 0.5);
    const depth = Math.max(2, Math.floor(opts.depth));
    const quayW = Math.max(0, opts.quayWidth ?? 0);

    // Sample smooth Catmull-Rom spline along control points
    const pts = opts.points;
    const sampled: Array<{ x: number; z: number; tx: number; tz: number; nx: number; nz: number; dist: number }> = [];
    let accDist = 0;
    const catmull = (p0: number, p1: number, p2: number, p3: number, t: number) => {
      const t2 = t * t;
      const t3 = t2 * t;
      return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
    };
    for (let seg = 0; seg < pts.length - 1; seg++) {
      const p0 = pts[Math.max(0, seg - 1)];
      const p1 = pts[seg];
      const p2 = pts[seg + 1];
      const p3 = pts[Math.min(pts.length - 1, seg + 2)];
      const segLen = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) * 2));
      for (let i = 0; i <= segLen; i++) {
        if (seg > 0 && i === 0) continue;
        const t = i / segLen;
        const x = catmull(p0[0], p1[0], p2[0], p3[0], t);
        const z = catmull(p0[1], p1[1], p2[1], p3[1], t);
        if (sampled.length > 0) {
          const prev = sampled[sampled.length - 1];
          accDist += Math.hypot(x - prev.x, z - prev.z);
        }
        sampled.push({ x, z, tx: 0, tz: 1, nx: 1, nz: 0, dist: accDist });
      }
    }
    for (let i = 0; i < sampled.length; i++) {
      const a = sampled[Math.max(0, i - 1)];
      const b = sampled[Math.min(sampled.length - 1, i + 1)];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const l = Math.hypot(dx, dz) || 1;
      sampled[i].tx = dx / l;
      sampled[i].tz = dz / l;
      sampled[i].nx = -dz / l;
      sampled[i].nz = dx / l;
    }

    // Collect channel interior, wall & quay column sets
    const waterCols = new Map<string, [number, number]>();
    const wallCols = new Map<string, [number, number]>();
    const quayCols = new Map<string, [number, number]>();
    let minBankY = Infinity;
    const totalR = halfW + 1 + quayW;

    for (const s of sampled) {
      const ix0 = Math.floor(s.x - totalR - 1);
      const ix1 = Math.ceil(s.x + totalR + 1);
      const iz0 = Math.floor(s.z - totalR - 1);
      const iz1 = Math.ceil(s.z + totalR + 1);
      for (let z = iz0; z <= iz1; z++) {
        for (let x = ix0; x <= ix1; x++) {
          const dist = Math.hypot(x - s.x, z - s.z);
          const k = `${x},${z}`;
          if (dist <= halfW) {
            waterCols.set(k, [x, z]);
          } else if (dist <= halfW + 1.2) {
            wallCols.set(k, [x, z]);
          } else if (quayW > 0 && dist <= halfW + 1.2 + quayW) {
            quayCols.set(k, [x, z]);
          }
        }
      }
    }
    for (const k of waterCols.keys()) {
      wallCols.delete(k);
      quayCols.delete(k);
    }
    for (const k of wallCols.keys()) quayCols.delete(k);

    for (const [x, z] of wallCols.values()) {
      const g = groundQuery(x, z);
      if (g >= 1) minBankY = Math.min(minBankY, g);
    }
    const bankY = Number.isFinite(minBankY) ? minBankY : Math.max(depth + 2, 6);
    const waterY = Math.floor(opts.waterLevel ?? Math.max(2, bankY - 1));
    const bedY = Math.max(1, waterY - depth + 1);

    // 1. Line walls & coping cleanly
    for (const [x, z] of wallCols.values()) {
      const g = Math.max(bankY, groundQuery(x, z));
      for (let y = bedY - 1; y <= g; y++) w.setRaw(x, y, z, y === g ? copingId : wallId);
    }
    // 2. Optional stone quay walkway along banks
    for (const [x, z] of quayCols.values()) {
      const g = Math.max(bankY, groundQuery(x, z));
      for (let y = bedY; y <= g; y++) w.setRaw(x, y, z, y === g ? quayId : wallId);
    }
    // 3. Carve channel interior, lay seabed, and fill water strictly inside the wall ring!
    for (const [x, z] of waterCols.values()) {
      const g = Math.max(bankY + 4, groundQuery(x, z));
      w.setRaw(x, bedY - 1, z, bedId);
      w.setRaw(x, bedY, z, bedId);
      for (let y = bedY + 1; y <= waterY; y++) w.setRaw(x, y, z, waterId);
      for (let y = waterY + 1; y <= g + 6; y++) w.setRaw(x, y, z, CARVE);
    }

    return sampled.map(s => ({ ...s, y: waterY }));
  }

  /**
   * v0.4.0 Sculpted diorama island plinth (rounded rectangle, organic rocky perimeter, or octagonal)
   * eliminating harsh raw slab edges in a single call.
   */
  function plinth(opts: {
    x1: number;
    z1: number;
    x2: number;
    z2: number;
    baseY?: number;
    height: number;
    shape?: 'rounded' | 'organic' | 'octagonal';
    cornerRadius?: number;
    organicAmp?: number;
    topMat: MatInput;
    sideMat: MatInput;
    subMat?: MatInput;
  }): { cx: number; cz: number; topY: number } {
    const loX = Math.floor(Math.min(opts.x1, opts.x2));
    const hiX = Math.floor(Math.max(opts.x1, opts.x2));
    const loZ = Math.floor(Math.min(opts.z1, opts.z2));
    const hiZ = Math.floor(Math.max(opts.z1, opts.z2));
    const baseY = Math.floor(opts.baseY ?? 0);
    const height = Math.max(2, Math.floor(opts.height));
    const topY = baseY + height - 1;
    const shape = opts.shape ?? 'rounded';
    const topId = w.resolveMat(opts.topMat);
    const sideId = w.resolveMat(opts.sideMat);
    const subId = opts.subMat !== undefined ? w.resolveMat(opts.subMat) : sideId;

    const cx = (loX + hiX) * 0.5;
    const cz = (loZ + hiZ) * 0.5;
    const rx = Math.max(2, (hiX - loX) * 0.5);
    const rz = Math.max(2, (hiZ - loZ) * 0.5);
    const cr = Math.min(rx * 0.85, rz * 0.85, opts.cornerRadius ?? Math.min(rx, rz) * 0.28);
    const orgAmp = opts.organicAmp ?? 0.14;

    const insideMask = (x: number, z: number): boolean => {
      const dx = Math.abs(x - cx);
      const dz = Math.abs(z - cz);
      if (shape === 'octagonal') {
        return dx <= rx && dz <= rz && dx + dz <= rx + rz - cr * 0.85;
      }
      if (shape === 'organic') {
        const ang = Math.atan2(z - cz, x - cx);
        const n = noise.fbm2D(Math.cos(ang) * 1.8 + 4.1, Math.sin(ang) * 1.8 - 2.3, 3);
        const mod = 1.0 + n * orgAmp;
        const nx = dx / (rx * mod);
        const nz = dz / (rz * mod);
        return Math.pow(nx, 3.2) + Math.pow(nz, 3.2) <= 1.0;
      }
      // Rounded rectangle SDF
      const qx = Math.max(0, dx - (rx - cr));
      const qz = Math.max(0, dz - (rz - cr));
      return qx * qx + qz * qz <= cr * cr;
    };

    for (let z = loZ; z <= hiZ; z++) {
      for (let x = loX; x <= hiX; x++) {
        if (!insideMask(x, z)) continue;
        const onEdge =
          !insideMask(x + 1, z) ||
          !insideMask(x - 1, z) ||
          !insideMask(x, z + 1) ||
          !insideMask(x, z - 1);
        for (let y = baseY; y <= topY; y++) {
          const id = y === topY ? topId : (onEdge || y >= topY - 2 ? sideId : subId);
          w.setRaw(x, y, z, id);
        }
      }
    }
    return { cx: Math.round(cx), cz: Math.round(cz), topY };
  }

  return { fbmHeightmap, sculptHillside, terrace, splineRoad, lavenderBed, fillWater, channel, plinth };
}
