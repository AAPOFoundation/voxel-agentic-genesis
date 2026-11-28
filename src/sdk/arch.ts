import { CARVE, type Vec3 } from '../core/types.js';
import type { MatInput, VoxelWriter } from './primitives.js';

export type CardinalDir = '+x' | '-x' | '+z' | '-z';

export function createArch(w: VoxelWriter, groundQuery?: (x: number, z: number) => number) {
  function set(x: number, y: number, z: number, mat: MatInput): void {
    w.setRaw(Math.floor(x), Math.floor(y), Math.floor(z), w.resolveMat(mat));
  }

  function carve(x: number, y: number, z: number): void {
    w.setRaw(Math.floor(x), Math.floor(y), Math.floor(z), CARVE);
  }

  /**
   * Build architectural roofs: flat-parapet (Cycladic), gabled, hipped, or corrugated terracotta.
   */
  function roof(opts: {
    x1: number;
    z1: number;
    x2: number;
    z2: number;
    y: number;
    style: 'flat-parapet' | 'gabled' | 'hipped' | 'corrugated' | 'shed';
    mat: MatInput;
    deckMat?: MatInput;
    trimMat?: MatInput;
    parapetHeight?: number;
    overhang?: number;
    ridgeAxis?: 'x' | 'z';
    pitch?: number;
  }): void {
    const minX = Math.floor(Math.min(opts.x1, opts.x2));
    const maxX = Math.floor(Math.max(opts.x1, opts.x2));
    const minZ = Math.floor(Math.min(opts.z1, opts.z2));
    const maxZ = Math.floor(Math.max(opts.z1, opts.z2));
    const y0 = Math.floor(opts.y);
    const matId = w.resolveMat(opts.mat);
    const deckId = opts.deckMat !== undefined ? w.resolveMat(opts.deckMat) : matId;
    const trimId = opts.trimMat !== undefined ? w.resolveMat(opts.trimMat) : matId;

    if (opts.style === 'flat-parapet') {
      const ph = Math.max(1, Math.floor(opts.parapetHeight ?? 2));
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          const edge = x === minX || x === maxX || z === minZ || z === maxZ;
          w.setRaw(x, y0, z, edge ? matId : deckId);
          if (edge) {
            for (let dy = 1; dy <= ph; dy++) {
              w.setRaw(x, y0 + dy, z, dy === ph ? trimId : matId);
            }
          }
        }
      }
      return;
    }

    const ov = Math.floor(opts.overhang ?? 1);
    const rx1 = minX - ov;
    const rx2 = maxX + ov;
    const rz1 = minZ - ov;
    const rz2 = maxZ + ov;
    const axis = opts.ridgeAxis ?? (rx2 - rx1 >= rz2 - rz1 ? 'x' : 'z');
    const pitch = opts.pitch ?? 0.55;

    for (let z = rz1; z <= rz2; z++) {
      for (let x = rx1; x <= rx2; x++) {
        let distFromEdge = 0;
        if (opts.style === 'hipped') {
          distFromEdge = Math.min(x - rx1, rx2 - x, z - rz1, rz2 - z);
        } else if (opts.style === 'shed') {
          distFromEdge = axis === 'x' ? z - rz1 : x - rx1;
        } else {
          distFromEdge = axis === 'x' ? Math.min(z - rz1, rz2 - z) : Math.min(x - rx1, rx2 - x);
        }
        const h = Math.floor(distFromEdge * pitch);
        const ry = y0 + h;
        const isRib = opts.style === 'corrugated' && ((axis === 'x' ? x : z) & 1) === 0;
        const isPeak =
          opts.style === 'corrugated' &&
          (axis === 'x' ? Math.abs(z - (rz1 + rz2) * 0.5) <= 0.6 : Math.abs(x - (rx1 + rx2) * 0.5) <= 0.6);
        // Smooth sloped roof with clean corrugated tile ribs (no harsh deep trenches)
        w.setRaw(x, ry, z, isRib ? trimId : matId);
        if (isPeak) w.setRaw(x, ry + 1, z, trimId);
        else if (isRib && distFromEdge % 2 === 0) w.setRaw(x, ry, z, trimId);
        // Fill solid underlay 1 voxel beneath sloped roof so diagonal steps have zero light leaks
        if (ry > y0) w.setRaw(x, ry - 1, z, matId);
        // Fill gable end walls cleanly under sloped roof inside footprint
        if (opts.style === 'gabled' || opts.style === 'corrugated') {
          const onEnd =
            (axis === 'x' && (x === minX || x === maxX) && z >= minZ && z <= maxZ) ||
            (axis === 'z' && (z === minZ || z === maxZ) && x >= minX && x <= maxX);
          if (onEnd) {
            for (let fy = y0; fy < ry; fy++) w.setRaw(x, fy, z, deckId);
          }
        }
      }
    }
  }

  /**
   * Carve a recessed window into a wall with frame, mullions, glass/interior, optional sill and shutters.
   * (x, y, z) is the bottom-left exterior corner on the wall face.
   */
  function recessedWindow(opts: {
    x: number;
    y: number;
    z: number;
    face: CardinalDir;
    width: number;
    height: number;
    wallThickness?: number;
    frameMat: MatInput;
    glassMat: MatInput;
    shutterMat?: MatInput;
    sillMat?: MatInput;
    mullions?: boolean;
  }): void {
    const wt = Math.max(1, Math.floor(opts.wallThickness ?? 2));
    const wd = Math.max(2, Math.floor(opts.width));
    const ht = Math.max(2, Math.floor(opts.height));
    const frameId = w.resolveMat(opts.frameMat);
    const glassId = w.resolveMat(opts.glassMat);
    const shutterId = opts.shutterMat !== undefined ? w.resolveMat(opts.shutterMat) : null;
    const sillId = opts.sillMat !== undefined ? w.resolveMat(opts.sillMat) : null;
    const mullions = opts.mullions ?? true;

    // Face normal points outward; inward is -normal; tangent runs along width
    const [nx, nz, tx, tz] =
      opts.face === '+z' ? [0, 1, 1, 0]
      : opts.face === '-z' ? [0, -1, 1, 0]
      : opts.face === '+x' ? [1, 0, 0, 1]
      : [-1, 0, 0, 1];

    const ox = Math.floor(opts.x);
    const oy = Math.floor(opts.y);
    const oz = Math.floor(opts.z);

    // 1. Carve exterior recess (depth 0 .. wt-1 inward)
    for (let u = 0; u < wd; u++) {
      for (let v = 0; v < ht; v++) {
        for (let d = 0; d < wt; d++) {
          const px = ox + tx * u - nx * d;
          const py = oy + v;
          const pz = oz + tz * u - nz * d;
          carve(px, py, pz);
        }
      }
    }

    // 2. Place recessed frame & glass at depth = Math.min(1, wt - 1)
    const frameDepth = wt >= 2 ? 1 : 0;
    const midU = Math.floor(wd / 2);
    const midV = Math.floor(ht / 2);
    for (let u = 0; u < wd; u++) {
      for (let v = 0; v < ht; v++) {
        const px = ox + tx * u - nx * frameDepth;
        const py = oy + v;
        const pz = oz + tz * u - nz * frameDepth;
        const border = u === 0 || u === wd - 1 || v === 0 || v === ht - 1;
        const mullion = mullions && ((wd >= 4 && u === midU) || (ht >= 4 && v === midV));
        w.setRaw(px, py, pz, border || mullion ? frameId : glassId);
      }
    }

    // 3. Optional protruding sill
    if (sillId !== null) {
      for (let u = -1; u <= wd; u++) {
        w.setRaw(ox + tx * u + nx, oy - 1, oz + tz * u + nz, sillId);
      }
    }

    // 4. Optional flanking shutters protruding 1 voxel on exterior
    if (shutterId !== null) {
      for (let v = 0; v < ht; v++) {
        w.setRaw(ox - tx + nx, oy + v, oz - tz + nz, shutterId);
        w.setRaw(ox + tx * wd + nx, oy + v, oz + tz * wd + nz, shutterId);
      }
    }
  }

  /** Carve a recessed architectural doorway with framed wooden/painted door and transom/panels. */
  function doorway(opts: {
    x: number;
    y: number;
    z: number;
    face: CardinalDir;
    width: number;
    height: number;
    wallThickness?: number;
    frameMat: MatInput;
    doorMat: MatInput;
    panelMat?: MatInput;
    stepMat?: MatInput;
  }): void {
    const wt = Math.max(1, Math.floor(opts.wallThickness ?? 2));
    const wd = Math.max(3, Math.floor(opts.width));
    const ht = Math.max(4, Math.floor(opts.height));
    const frameId = w.resolveMat(opts.frameMat);
    const doorId = w.resolveMat(opts.doorMat);
    const panelId = opts.panelMat !== undefined ? w.resolveMat(opts.panelMat) : doorId;
    const stepId = opts.stepMat !== undefined ? w.resolveMat(opts.stepMat) : null;

    const [nx, nz, tx, tz] =
      opts.face === '+z' ? [0, 1, 1, 0]
      : opts.face === '-z' ? [0, -1, 1, 0]
      : opts.face === '+x' ? [1, 0, 0, 1]
      : [-1, 0, 0, 1];

    const ox = Math.floor(opts.x);
    const oy = Math.floor(opts.y);
    const oz = Math.floor(opts.z);
    const recessDepth = wt >= 2 ? 1 : 0;

    for (let u = 0; u < wd; u++) {
      for (let v = 0; v < ht; v++) {
        for (let d = 0; d < wt; d++) {
          carve(ox + tx * u - nx * d, oy + v, oz + tz * u - nz * d);
        }
        const px = ox + tx * u - nx * recessDepth;
        const py = oy + v;
        const pz = oz + tz * u - nz * recessDepth;
        const isFrame = u === 0 || u === wd - 1 || v === ht - 1;
        const isCenterSplit = wd >= 4 && u === Math.floor(wd / 2);
        const isUpperPanel = v >= Math.floor(ht * 0.55) && v < ht - 1 && u > 0 && u < wd - 1;
        w.setRaw(px, py, pz, isFrame || isCenterSplit ? frameId : isUpperPanel ? panelId : doorId);
      }
    }

    if (stepId !== null) {
      for (let u = 0; u < wd; u++) {
        w.setRaw(ox + tx * u + nx, oy, oz + tz * u + nz, stepId);
      }
    }
  }

  /** Stepped staircase ascending in `dir` (+x, -x, +z, -z), optionally solid underneath. */
  function stairs(opts: {
    x: number;
    y: number;
    z: number;
    dir: CardinalDir;
    steps: number;
    width: number;
    mat: MatInput;
    solidBelow?: boolean;
    railingMat?: MatInput;
    railingSide?: 'left' | 'right' | 'both' | 'none';
  }): void {
    const id = w.resolveMat(opts.mat);
    const railId = opts.railingMat !== undefined ? w.resolveMat(opts.railingMat) : null;
    const solidBelow = opts.solidBelow ?? true;
    const [dx, dz, tx, tz] =
      opts.dir === '+x' ? [1, 0, 0, 1]
      : opts.dir === '-x' ? [-1, 0, 0, 1]
      : opts.dir === '+z' ? [0, 1, 1, 0]
      : [0, -1, 1, 0];

    const ox = Math.floor(opts.x);
    const oy = Math.floor(opts.y);
    const oz = Math.floor(opts.z);
    const wd = Math.max(1, Math.floor(opts.width));
    const n = Math.max(1, Math.floor(opts.steps));
    const side = opts.railingSide ?? 'none';

    for (let s = 0; s < n; s++) {
      for (let u = 0; u < wd; u++) {
        const px = ox + dx * s + tx * u;
        const pz = oz + dz * s + tz * u;
        const topY = oy + s;
        if (solidBelow) {
          for (let y = oy; y <= topY; y++) w.setRaw(px, y, pz, id);
        } else {
          w.setRaw(px, topY, pz, id);
        }
      }
      if (railId !== null && side !== 'none') {
        if (side === 'left' || side === 'both') {
          w.setRaw(ox + dx * s - tx, oy + s + 1, oz + dz * s - tz, railId);
          w.setRaw(ox + dx * s - tx, oy + s + 2, oz + dz * s - tz, railId);
        }
        if (side === 'right' || side === 'both') {
          w.setRaw(ox + dx * s + tx * wd, oy + s + 1, oz + dz * s + tz * wd, railId);
          w.setRaw(ox + dx * s + tx * wd, oy + s + 2, oz + dz * s + tz * wd, railId);
        }
      }
    }
  }

  /** Overhead wooden pergola with corner posts, main perimeter beams, and cross-lattice slats. */
  function pergola(opts: {
    x1: number;
    z1: number;
    x2: number;
    z2: number;
    y: number;
    height: number;
    mat: MatInput;
    beamSpacing?: number;
    slatSpacing?: number;
    overhang?: number;
    posts?: boolean;
  }): void {
    const id = w.resolveMat(opts.mat);
    const minX = Math.floor(Math.min(opts.x1, opts.x2));
    const maxX = Math.floor(Math.max(opts.x1, opts.x2));
    const minZ = Math.floor(Math.min(opts.z1, opts.z2));
    const maxZ = Math.floor(Math.max(opts.z1, opts.z2));
    const y0 = Math.floor(opts.y);
    const topY = y0 + Math.max(2, Math.floor(opts.height));
    const ov = Math.floor(opts.overhang ?? 1);
    const bStep = Math.max(2, Math.floor(opts.beamSpacing ?? 3));
    const sStep = Math.max(2, Math.floor(opts.slatSpacing ?? 2));
    const posts = opts.posts ?? true;

    if (posts) {
      for (const [px, pz] of [
        [minX, minZ],
        [maxX, minZ],
        [minX, maxZ],
        [maxX, maxZ]
      ]) {
        for (let y = y0; y <= topY; y++) w.setRaw(px, y, pz, id);
      }
    }

    // Perimeter support beams at topY
    for (let x = minX - ov; x <= maxX + ov; x++) {
      w.setRaw(x, topY, minZ, id);
      w.setRaw(x, topY, maxZ, id);
    }
    for (let z = minZ - ov; z <= maxZ + ov; z++) {
      w.setRaw(minX, topY, z, id);
      w.setRaw(maxX, topY, z, id);
    }

    // Primary joists along Z at topY
    for (let x = minX; x <= maxX; x += bStep) {
      for (let z = minZ - ov; z <= maxZ + ov; z++) {
        w.setRaw(x, topY, z, id);
      }
    }

    // Cross-slats along X at topY + 1
    for (let z = minZ; z <= maxZ; z += sStep) {
      for (let x = minX - ov; x <= maxX + ov; x++) {
        w.setRaw(x, topY + 1, z, id);
      }
    }
  }

  /** Semicircular masonry arch spanning `span` along `axis` ('x' or 'z'). */
  function arch(opts: {
    cx: number;
    y: number;
    cz: number;
    axis: 'x' | 'z';
    span: number;
    height: number;
    thickness?: number;
    mat: MatInput;
    carveInterior?: boolean;
  }): void {
    const id = w.resolveMat(opts.mat);
    const th = Math.max(1, Math.floor(opts.thickness ?? 1));
    const r = opts.span / 2;
    const springY = opts.y + Math.max(0, opts.height - r);
    const halfSpan = Math.ceil(r);
    const carveInner = opts.carveInterior ?? true;

    for (let u = -halfSpan - 1; u <= halfSpan + 1; u++) {
      for (let dy = 0; dy <= Math.ceil(opts.height) + 1; dy++) {
        const py = Math.floor(opts.y + dy);
        const relY = py - springY;
        const dist = relY > 0 ? Math.hypot(u, relY) : Math.abs(u);
        const insideVoid = dist < r - 0.25 && py >= opts.y;
        const isRing = dist >= r - 0.25 && dist <= r + 1.05 && py >= opts.y;
        if (!insideVoid && !isRing) continue;
        for (let t = 0; t < th; t++) {
          const px = opts.axis === 'x' ? Math.floor(opts.cx + u) : Math.floor(opts.cx + t);
          const pz = opts.axis === 'x' ? Math.floor(opts.cz + t) : Math.floor(opts.cz + u);
          if (insideVoid && carveInner) carve(px, py, pz);
          else if (isRing) w.setRaw(px, py, pz, id);
        }
      }
    }
  }

  /** Classical column with plinth base, shaft, and capital. */
  function column(opts: {
    cx: number;
    y: number;
    cz: number;
    height: number;
    radius?: number;
    mat: MatInput;
    trimMat?: MatInput;
  }): void {
    const id = w.resolveMat(opts.mat);
    const trimId = opts.trimMat !== undefined ? w.resolveMat(opts.trimMat) : id;
    const r = opts.radius ?? 1;
    const cx = Math.floor(opts.cx);
    const cz = Math.floor(opts.cz);
    const y0 = Math.floor(opts.y);
    const h = Math.max(3, Math.floor(opts.height));

    // Base plinth & top capital
    for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
      for (let dz = -Math.ceil(r); dz <= Math.ceil(r); dz++) {
        w.setRaw(cx + dx, y0, cz + dz, trimId);
        w.setRaw(cx + dx, y0 + h - 1, cz + dz, trimId);
      }
    }
    // Shaft
    for (let y = y0 + 1; y < y0 + h - 1; y++) {
      for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
        for (let dz = -Math.ceil(r); dz <= Math.ceil(r); dz++) {
          if (dx * dx + dz * dz <= r * r + 0.15) {
            w.setRaw(cx + dx, y, cz + dz, id);
          }
        }
      }
    }
  }

  /** Sculpted chimney stack with overhanging cap. */
  function chimney(opts: {
    x: number;
    y: number;
    z: number;
    height: number;
    mat: MatInput;
    capMat?: MatInput;
    width?: number;
  }): void {
    const id = w.resolveMat(opts.mat);
    const capId = opts.capMat !== undefined ? w.resolveMat(opts.capMat) : id;
    const wd = Math.max(2, Math.floor(opts.width ?? 2));
    const ox = Math.floor(opts.x);
    const oy = Math.floor(opts.y);
    const oz = Math.floor(opts.z);
    const h = Math.max(3, Math.floor(opts.height));

    for (let dy = 0; dy < h; dy++) {
      for (let dz = 0; dz < wd; dz++) {
        for (let dx = 0; dx < wd; dx++) {
          w.setRaw(ox + dx, oy + dy, oz + dz, id);
        }
      }
    }
    // Cap with overhanging crown
    for (let dz = -1; dz <= wd; dz++) {
      for (let dx = -1; dx <= wd; dx++) {
        const corner = (dx === -1 || dx === wd) && (dz === -1 || dz === wd);
        if (!corner) w.setRaw(ox + dx, oy + h - 2, oz + dz, capId);
      }
    }
  }

  /** Stone garden pedestal or streetlamp lantern with emissive core. */
  function lantern(opts: {
    x: number;
    y: number;
    z: number;
    postMat: MatInput;
    glowMat: MatInput;
    capMat?: MatInput;
    height?: number;
  }): void {
    const postId = w.resolveMat(opts.postMat);
    const glowId = w.resolveMat(opts.glowMat);
    const capId = opts.capMat !== undefined ? w.resolveMat(opts.capMat) : postId;
    const x = Math.floor(opts.x);
    const y = Math.floor(opts.y);
    const z = Math.floor(opts.z);
    const h = Math.max(4, Math.floor(opts.height ?? 6));

    // Base plinth (3x3)
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        w.setRaw(x + dx, y, z + dz, postId);
      }
    }
    // Shaft
    for (let dy = 1; dy < h - 2; dy++) {
      w.setRaw(x, y + dy, z, postId);
    }
    // Lantern housing: frame corners + emissive center
    const ly = y + h - 2;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const isCorner = Math.abs(dx) === 1 && Math.abs(dz) === 1;
        w.setRaw(x + dx, ly, z + dz, isCorner ? postId : glowId);
      }
    }
    // Cap roof
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        w.setRaw(x + dx, ly + 1, z + dz, capId);
      }
    }
    w.setRaw(x, ly + 2, z, capId);
  }

  /**
   * Authentic shallow-pitched Mediterranean barrel-tile roof (~20-26 deg) with overhanging eaves,
   * pale cornice molding underneath, mottled alternating barrel-tile ribs, and gable end infill.
   */
  function barrelTileRoof(opts: {
    x1: number;
    z1: number;
    x2: number;
    z2: number;
    y: number;
    tileA: MatInput;
    tileB: MatInput;
    tileC?: MatInput;
    eaveMat?: MatInput;
    gableMat?: MatInput;
    ridgeAxis?: 'x' | 'z';
    pitch?: number;
    overhang?: number;
    style?: 'gabled' | 'hipped' | 'shed';
  }): void {
    const minX = Math.floor(Math.min(opts.x1, opts.x2));
    const maxX = Math.floor(Math.max(opts.x1, opts.x2));
    const minZ = Math.floor(Math.min(opts.z1, opts.z2));
    const maxZ = Math.floor(Math.max(opts.z1, opts.z2));
    const y0 = Math.floor(opts.y);
    const aId = w.resolveMat(opts.tileA);
    const bId = w.resolveMat(opts.tileB);
    const cId = opts.tileC !== undefined ? w.resolveMat(opts.tileC) : aId;
    const eaveId = opts.eaveMat !== undefined ? w.resolveMat(opts.eaveMat) : null;
    const gableId = opts.gableMat !== undefined ? w.resolveMat(opts.gableMat) : aId;

    const ov = Math.floor(opts.overhang ?? 1);
    const rx1 = minX - ov;
    const rx2 = maxX + ov;
    const rz1 = minZ - ov;
    const rz2 = maxZ + ov;
    const axis = opts.ridgeAxis ?? (rx2 - rx1 >= rz2 - rz1 ? 'x' : 'z');
    // Shallow authentic Mediterranean slope (~20-24 deg!)
    const pitch = opts.pitch ?? 0.34;
    const style = opts.style ?? 'gabled';

    // Subtle protruding cream stone cornice trim right under the eaves
    if (eaveId !== null) {
      for (let z = minZ - 1; z <= maxZ + 1; z++) {
        for (let x = minX - 1; x <= maxX + 1; x++) {
          const rim = x === minX - 1 || x === maxX + 1 || z === minZ - 1 || z === maxZ + 1;
          if (rim) w.setRaw(x, y0 - 1, z, eaveId);
        }
      }
    }

    for (let z = rz1; z <= rz2; z++) {
      for (let x = rx1; x <= rx2; x++) {
        let dist = 0;
        if (style === 'hipped') {
          dist = Math.min(x - rx1, rx2 - x, z - rz1, rz2 - z);
        } else if (style === 'shed') {
          dist = axis === 'x' ? maxZ - z + ov : maxX - x + ov;
        } else {
          dist = axis === 'x' ? Math.min(z - rz1, rz2 - z) : Math.min(x - rx1, rx2 - x);
        }
        const h = Math.floor(dist * pitch);
        const ry = y0 + h;

        // Tactile Mediterranean barrel-tile ribs: alternating clay ridges running down the slope
        const colCoord = axis === 'x' ? x : z;
        const rowCoord = axis === 'x' ? z : x;
        const isRib = (colCoord & 1) === 0;
        const mottle = ((x * 7 + z * 13) % 5 === 0) ? cId : isRib ? bId : aId;

        w.setRaw(x, ry, z, aId);
        if (ry > y0) w.setRaw(x, ry - 1, z, aId);
        const midCoord = axis === 'x' ? (rz1 + rz2) * 0.5 : (rx1 + rx2) * 0.5;
        const onRidge = style === 'gabled' && Math.abs(rowCoord - midCoord) <= 0.65;
        if (onRidge) {
          w.setRaw(x, ry + 1, z, bId);
          if (isRib) w.setRaw(x, ry + 2, z, bId);
        } else if (isRib) {
          // Raised barrel-tile courses catching low afternoon sun & casting tiny shadows (Image 4!)
          w.setRaw(x, ry + 1, z, mottle);
        }

        // Fill solid stucco gable end triangles cleanly
        if (style === 'gabled') {
          const onEnd =
            (axis === 'x' && (x === minX || x === maxX) && z >= minZ && z <= maxZ) ||
            (axis === 'z' && (z === minZ || z === maxZ) && x >= minX && x <= maxX);
          if (onEnd) {
            for (let fy = y0; fy < ry; fy++) w.setRaw(x, fy, z, gableId);
          }
        }
      }
    }
  }

  /**
   * True micro-voxel Mediterranean house (1 voxel ≈ 0.25m, 20-26 wide x 22-26 tall — Image 4 quality!).
   * Prioritizes calm 75%+ sun-baked stucco wall mass, small delicate recessed windows with 1-voxel louvered
   * shutters, recessed wood doorway + tiny glowing wall sconce, optional open front sun terrace with stone
   * coping, shallow barrel-tile terracotta roof, and optional boutique timber shopfront.
   */
  function mediterraneanHouse(opts: {
    x: number;
    y: number;
    z: number;
    width: number;
    depth: number;
    face: CardinalDir;
    wallMat: MatInput;
    copingMat: MatInput;
    plinthMat: MatInput;
    roofA: MatInput;
    roofB: MatInput;
    roofC?: MatInput;
    shutterMat: MatInput;
    woodMat: MatInput;
    glassMat: MatInput;
    glowMat: MatInput;
    ironMat: MatInput;
    variant: 'terrace-row' | 'shopfront' | 'full-villa';
    shopTrimMat?: MatInput;
    signMat?: MatInput;
    rackMats?: MatInput[];
    macroSconce?: boolean;
    groundFn?: (x: number, z: number) => number;
  }): void {
    const ox = Math.floor(opts.x);
    const oy = Math.floor(opts.y);
    const oz = Math.floor(opts.z);
    const wX = Math.max(18, Math.floor(opts.width));
    const dZ = Math.max(16, Math.floor(opts.depth));

    const wallId = w.resolveMat(opts.wallMat);
    const copingId = w.resolveMat(opts.copingMat);
    const plinthId = w.resolveMat(opts.plinthMat);
    const shutterId = w.resolveMat(opts.shutterMat);
    const woodId = w.resolveMat(opts.woodMat);
    const glassId = w.resolveMat(opts.glassMat);
    const glowId = w.resolveMat(opts.glowMat);
    const ironId = w.resolveMat(opts.ironMat);

    // Local-to-world mapper so `u` runs along front width (0..frontW-1), `v` runs front-to-back (0 = front face)
    const frontW = opts.face === '+z' || opts.face === '-z' ? wX : dZ;
    const backD = opts.face === '+z' || opts.face === '-z' ? dZ : wX;
    const toWorld = (u: number, y: number, v: number): [number, number, number] => {
      if (opts.face === '+z') return [ox + u, oy + y, oz + dZ - 1 - v];
      if (opts.face === '-z') return [ox + wX - 1 - u, oy + y, oz + v];
      if (opts.face === '+x') return [ox + wX - 1 - v, oy + y, oz + u];
      return [ox + v, oy + y, oz + dZ - 1 - u];
    };
    const putL = (u: number, y: number, v: number, id: number) => {
      const [wx, wy, wz] = toWorld(u, y, v);
      w.setRaw(wx, wy, wz, id);
    };
    const carveL = (u: number, y: number, v: number) => {
      const [wx, wy, wz] = toWorld(u, y, v);
      carve(wx, wy, wz);
    };

    // Delicate 2x3 or 3x3 recessed Mediterranean window with thin 1-voxel flanking shutters + sill
    const addSmallWindow = (u0: number, y0: number, vFace: number, winW = 2, winH = 3, withShutters = true) => {
      for (let du = 0; du < winW; du++) {
        for (let dy = 0; dy < winH; dy++) {
          carveL(u0 + du, y0 + dy, vFace);
          putL(u0 + du, y0 + dy, vFace + 1, glassId);
        }
      }
      // Subtle recessed sill & top header
      for (let du = 0; du < winW; du++) {
        putL(u0 + du, y0 - 1, vFace, copingId);
      }
      if (withShutters) {
        for (let dy = 0; dy < winH; dy++) {
          putL(u0 - 1, y0 + dy, vFace - 1, shutterId);
          putL(u0 + winW, y0 + dy, vFace - 1, shutterId);
        }
      }
    };

    // 1. Stone foundation plinth reaching down cleanly into terrain
    for (let v = 0; v < backD; v++) {
      for (let u = 0; u < frontW; u++) {
        const [wx, , wz] = toWorld(u, 0, v);
        const g = opts.groundFn ? Math.max(0, opts.groundFn(wx, wz)) : oy - 3;
        for (let y = Math.min(g, oy - 1); y < oy; y++) w.setRaw(wx, y, wz, plinthId);
      }
    }

    if (opts.variant === 'terrace-row') {
      // Exact Image 4 Bellemont Peaks terraced townhouse!
      // Lower 2-story front mass (y=0..16, v=0..backD-1) + open front sun terrace (v=0..7) + set-back upper volume (y=17..23, v=8..backD-1)
      const lowerH = 16;
      const terraceD = Math.min(8, Math.floor(backD * 0.38));
      const upperTopY = 23;

      for (let y = 0; y <= lowerH; y++) {
        for (let v = 0; v < backD; v++) {
          for (let u = 0; u < frontW; u++) {
            const shell = u < 2 || u >= frontW - 2 || v < 2 || v >= backD - 2 || y === 0 || y === lowerH;
            if (shell) putL(u, y, v, y === 0 ? plinthId : wallId);
          }
        }
      }

      // Open roof terrace parapet around front deck (y=17..19, v=0..terraceD)
      for (let v = 0; v <= terraceD; v++) {
        for (let u = 0; u < frontW; u++) {
          const rim = u === 0 || u === frontW - 1 || v === 0;
          if (rim) {
            putL(u, lowerH + 1, v, wallId);
            putL(u, lowerH + 2, v, wallId);
            putL(u, lowerH + 3, v, copingId);
          }
        }
      }

      // Set-back 3rd-level roof pavilion (y=17..23, v=terraceD..backD-1)
      for (let y = lowerH + 1; y <= upperTopY; y++) {
        for (let v = terraceD; v < backD; v++) {
          for (let u = 0; u < frontW; u++) {
            const shell = u < 2 || u >= frontW - 2 || v < terraceD + 2 || v >= backD - 2 || y === upperTopY;
            if (shell) putL(u, y, v, wallId);
          }
        }
      }

      // Shallow mottled terracotta barrel-tile roof over the set-back upper pavilion (WORLD Y = oy + upperTopY + 1!)
      const [r1x, r1y, r1z] = toWorld(0, upperTopY + 1, terraceD);
      const [r2x, , r2z] = toWorld(frontW - 1, upperTopY + 1, backD - 1);
      barrelTileRoof({
        x1: r1x, z1: r1z, x2: r2x, z2: r2z, y: r1y,
        tileA: opts.roofA, tileB: opts.roofB, tileC: opts.roofC,
        eaveMat: copingId, gableMat: wallId,
        ridgeAxis: opts.face === '+z' || opts.face === '-z' ? 'x' : 'z',
        pitch: 0.36, overhang: 1, style: 'gabled'
      });

      // Tiny refined chimney on ridge (WORLD Y!)
      const [chx, chy, chz] = toWorld(Math.floor(frontW * 0.52), upperTopY + 3, terraceD + Math.floor((backD - terraceD) * 0.5));
      chimney({ x: chx, y: chy, z: chz, height: 5, width: 2, mat: copingId, capMat: opts.roofA });

      // Ground floor recessed warm wood door (right side) + small shuttered window (left side) + tiny warm wall sconce!
      const doorU = Math.floor(frontW * 0.62);
      for (let du = 0; du < 3; du++) {
        for (let dy = 1; dy <= 5; dy++) {
          carveL(doorU + du, dy, 0);
          putL(doorU + du, dy, 1, woodId);
        }
      }
      putL(doorU + 1, 5, 1, glassId); // tiny transom glass pane
      // Optional macro wall sconce (disable when placing finer micro-voxel wallSconce!)
      if (opts.macroSconce !== false) {
        putL(doorU - 1, 5, -1, ironId);
        putL(doorU - 1, 4, -1, glowId);
      }

      // Ground-floor left shuttered window
      addSmallWindow(4, 3, 0, 2, 3, true);
      // 2nd-floor pair of crisp small shuttered windows (plenty of calm stucco wall around them!)
      addSmallWindow(4, 10, 0, 2, 3, true);
      addSmallWindow(frontW - 7, 10, 0, 2, 3, true);

      // Roof terrace access door (right) + small horizontal twin-shuttered window (left)
      const tdU = Math.floor(frontW * 0.64);
      for (let du = 0; du < 3; du++) {
        for (let dy = 0; dy < 5; dy++) {
          carveL(tdU + du, lowerH + 1 + dy, terraceD);
          putL(tdU + du, lowerH + 1 + dy, terraceD + 1, woodId);
        }
      }
      addSmallWindow(4, lowerH + 3, terraceD, 3, 2, true);
      return;
    }

    if (opts.variant === 'shopfront') {
      // Corner Mediterranean boutique shopfront (Image 4 right-side coral shop with dark tiled gable roof!)
      const shopTrimId = opts.shopTrimMat ? w.resolveMat(opts.shopTrimMat) : shutterId;
      const wallTopY = 17;

      for (let y = 0; y <= wallTopY; y++) {
        for (let v = 0; v < backD; v++) {
          for (let u = 0; u < frontW; u++) {
            const shell = u < 2 || u >= frontW - 2 || v < 2 || v >= backD - 2 || y === 0 || y === wallTopY;
            if (shell) putL(u, y, v, y === 0 ? plinthId : wallId);
          }
        }
      }

      // Ground-floor recessed dark-green boutique storefront arcade with hanging goods & warm interior glow
      for (let u = 2; u < frontW - 2; u++) {
        putL(u, 8, -1, shopTrimId); // overhanging shop fascia lintel
        putL(u, 8, 0, shopTrimId);
        for (let dy = 1; dy <= 7; dy++) {
          if (u === 2 || u === frontW - 3 || u === Math.floor(frontW / 2)) {
            putL(u, dy, 0, shopTrimId);
          } else {
            carveL(u, dy, 0);
            carveL(u, dy, 1);
            putL(u, dy, 2, dy >= 4 && dy <= 6 && (u % 3 === 0) ? glowId : glassId);
          }
        }
      }
      // Outdoor boutique timber porch overhang & clothing display racks
      for (let u = 1; u < frontW - 1; u++) {
        putL(u, 9, -1, opts.roofA ? w.resolveMat(opts.roofA) : shopTrimId);
        putL(u, 8, -2, opts.roofB ? w.resolveMat(opts.roofB) : shopTrimId);
      }
      // Corner timber porch posts
      for (let dy = 1; dy <= 8; dy++) {
        putL(2, dy, -2, woodId);
        putL(frontW - 3, dy, -2, woodId);
      }
      // Colorful outdoor clothing/goods display racks beside storefront
      const rMats = (opts.rackMats ?? [opts.copingMat]).map(m => w.resolveMat(m));
      for (let u = 4; u <= 8; u++) {
        putL(u, 3, -1, woodId);
        putL(u, 2, -1, rMats[u % rMats.length]);
        putL(u, 1, -1, rMats[(u + 1) % rMats.length]);
      }
      // Projecting painted hanging shop sign!
      if (opts.signMat) {
        const sId = w.resolveMat(opts.signMat);
        putL(frontW - 1, 10, -2, ironId);
        putL(frontW - 1, 10, -3, ironId);
        putL(frontW - 1, 9, -2, sId);
        putL(frontW - 1, 8, -2, sId);
        putL(frontW - 1, 9, -3, sId);
        putL(frontW - 1, 8, -3, sId);
      }

      // Upper floor 2-3 crisp shuttered windows
      addSmallWindow(4, 11, 0, 2, 3, true);
      addSmallWindow(Math.floor(frontW / 2) - 1, 11, 0, 2, 3, true);
      addSmallWindow(frontW - 6, 11, 0, 2, 3, true);

      // Dark brown/espresso mottled barrel-tile gable roof (WORLD Y!)
      const [r1x, r1y, r1z] = toWorld(0, wallTopY + 1, 0);
      const [r2x, , r2z] = toWorld(frontW - 1, wallTopY + 1, backD - 1);
      barrelTileRoof({
        x1: r1x, z1: r1z, x2: r2x, z2: r2z, y: r1y,
        tileA: opts.roofA, tileB: opts.roofB, tileC: opts.roofC,
        eaveMat: woodId, gableMat: wallId,
        ridgeAxis: opts.face === '+z' || opts.face === '-z' ? 'x' : 'z',
        pitch: 0.44, overhang: 2, style: 'gabled'
      });
      return;
    }

    // Full tall Mediterranean background villa (26 voxels tall)
    const fullH = 24;
    for (let y = 0; y <= fullH; y++) {
      for (let v = 0; v < backD; v++) {
        for (let u = 0; u < frontW; u++) {
          const shell = u < 2 || u >= frontW - 2 || v < 2 || v >= backD - 2 || y === 0 || y === fullH;
          if (shell) putL(u, y, v, y === 0 ? plinthId : wallId);
        }
      }
    }
    addSmallWindow(4, 10, 0, 2, 3, true);
    addSmallWindow(frontW - 6, 10, 0, 2, 3, true);
    addSmallWindow(4, 17, 0, 2, 3, true);
    addSmallWindow(frontW - 6, 17, 0, 2, 3, true);
    const [r1x, r1y, r1z] = toWorld(0, fullH + 1, 0);
    const [r2x, , r2z] = toWorld(frontW - 1, fullH + 1, backD - 1);
    barrelTileRoof({
      x1: r1x, z1: r1z, x2: r2x, z2: r2z, y: r1y,
      tileA: opts.roofA, tileB: opts.roofB, tileC: opts.roofC,
      eaveMat: copingId, gableMat: wallId,
      ridgeAxis: opts.face === '+z' || opts.face === '-z' ? 'x' : 'z',
      pitch: 0.34, overhang: 1, style: 'gabled'
    });
  }

  /** Slender wrought-iron streetlamp with delicate 1-voxel pole & warm amber lantern head (Image 4 scale!). */
  function streetLamp(opts: {
    x: number;
    y: number;
    z: number;
    postMat: MatInput;
    glowMat: MatInput;
    height?: number;
  }): void {
    const postId = w.resolveMat(opts.postMat);
    const glowId = w.resolveMat(opts.glowMat);
    const x = Math.floor(opts.x);
    const y = Math.floor(opts.y);
    const z = Math.floor(opts.z);
    const h = Math.max(6, Math.floor(opts.height ?? 10));

    // Neat base plinth + slender 1-voxel pole
    w.setRaw(x, y, z, postId);
    w.setRaw(x, y + 1, z, postId);
    for (let dy = 2; dy <= h - 2; dy++) w.setRaw(x, y + dy, z, postId);
    // Compact delicate lantern head (1x2 glowing warm amber core + slim cap!)
    const ly = y + h - 1;
    w.setRaw(x, ly, z, glowId);
    w.setRaw(x, ly + 1, z, postId);
    w.setRaw(x + 1, ly + 1, z, postId);
    w.setRaw(x - 1, ly + 1, z, postId);
    w.setRaw(x, ly + 1, z + 1, postId);
    w.setRaw(x, ly + 1, z - 1, postId);
    w.setRaw(x, ly + 2, z, postId);
  }

  /** Street market stall with striped voxel awning, timber posts, and colorful wares (Images 1 & 4). */
  function marketStall(opts: {
    x: number;
    y: number;
    z: number;
    face: CardinalDir;
    woodMat: MatInput;
    awningA: MatInput;
    awningB: MatInput;
    goodsMats: MatInput[];
    width?: number;
    depth?: number;
  }): void {
    const woodId = w.resolveMat(opts.woodMat);
    const aId = w.resolveMat(opts.awningA);
    const bId = w.resolveMat(opts.awningB);
    const goodsIds = opts.goodsMats.map(m => w.resolveMat(m));
    const wd = Math.max(4, Math.floor(opts.width ?? 6));
    const dp = Math.max(3, Math.floor(opts.depth ?? 4));
    const ox = Math.floor(opts.x);
    const oy = Math.floor(opts.y);
    const oz = Math.floor(opts.z);
    const alongX = opts.face === '+z' || opts.face === '-z';
    const sx = alongX ? wd : dp;
    const sz = alongX ? dp : wd;

    // Counter table
    for (let dz = 0; dz < sz; dz++) {
      for (let dx = 0; dx < sx; dx++) {
        w.setRaw(ox + dx, oy, oz + dz, woodId);
        if (dx > 0 && dx < sx - 1 && dz > 0 && dz < sz - 1) {
          w.setRaw(ox + dx, oy + 1, oz + dz, goodsIds[(dx + dz) % goodsIds.length]);
        }
      }
    }
    // Corner timber posts
    for (const [dx, dz] of [[0, 0], [sx - 1, 0], [0, sz - 1], [sx - 1, sz - 1]]) {
      for (let dy = 1; dy <= 4; dy++) w.setRaw(ox + dx, oy + dy, oz + dz, woodId);
    }
    // Sloped striped awning overhanging by 1
    for (let dz = -1; dz <= sz; dz++) {
      for (let dx = -1; dx <= sx; dx++) {
        const stripe = ((alongX ? dx : dz) & 1) === 0 ? aId : bId;
        const slope = alongX
          ? (opts.face === '+z' ? (dz < sz / 2 ? 5 : 4) : (dz > sz / 2 ? 5 : 4))
          : (opts.face === '+x' ? (dx < sx / 2 ? 5 : 4) : (dx > sx / 2 ? 5 : 4));
        w.setRaw(ox + dx, oy + slope, oz + dz, stripe);
      }
    }
  }

  /**
   * High-craft Mediterranean townhouse (Images 1 & 4):
   * Terrain-adaptive stone plinth, multi-story stucco facade, recessed shuttered windows (dark & glowing),
   * overhanging corrugated terracotta tile roof, optional stepped roof terrace, chimney, and shop awning.
   */
  function townhouse(opts: {
    x: number;
    y: number;
    z: number;
    width: number;
    depth: number;
    floors: number;
    face: CardinalDir;
    wallMat: MatInput;
    trimMat?: MatInput;
    roofMat: MatInput;
    roofTrimMat?: MatInput;
    shutterMat: MatInput;
    frameMat: MatInput;
    glassMat: MatInput;
    glowGlassMat?: MatInput;
    plinthMat: MatInput;
    doorMat?: MatInput;
    terraceTop?: boolean;
    shopAwningA?: MatInput;
    shopAwningB?: MatInput;
    chimney?: boolean;
    groundFn?: (x: number, z: number) => number;
  }): void {
    const ox = Math.floor(opts.x);
    const oy = Math.floor(opts.y);
    const oz = Math.floor(opts.z);
    const wX = Math.max(8, Math.floor(opts.width));
    const dZ = Math.max(8, Math.floor(opts.depth));
    const floors = Math.max(1, Math.min(4, Math.floor(opts.floors)));
    const floorH = 6;
    const totalH = floors * floorH;

    const wallId = w.resolveMat(opts.wallMat);
    const trimId = opts.trimMat !== undefined ? w.resolveMat(opts.trimMat) : wallId;
    const plinthId = w.resolveMat(opts.plinthMat);
    const doorId = opts.doorMat !== undefined ? w.resolveMat(opts.doorMat) : w.resolveMat(opts.frameMat);

    // 1. Stone foundation plinth extending down into any sloped terrain
    for (let z = oz; z < oz + dZ; z++) {
      for (let x = ox; x < ox + wX; x++) {
        const g = opts.groundFn ? Math.max(0, opts.groundFn(x, z)) : Math.max(0, oy - 4);
        const startY = Math.min(g, oy - 1);
        for (let y = startY; y < oy; y++) w.setRaw(x, y, z, plinthId);
      }
    }

    // 2. Main hollow stucco shell (2-voxel thick walls for crisp deep window recesses!)
    const topY = oy + totalH - 1;
    const terraceSplit = opts.terraceTop && floors >= 2;
    const mainEndY = terraceSplit ? oy + (floors - 1) * floorH - 1 : topY;

    for (let y = oy; y <= mainEndY; y++) {
      for (let z = oz; z < oz + dZ; z++) {
        for (let x = ox; x < ox + wX; x++) {
          const edge = x < ox + 2 || x >= ox + wX - 2 || z < oz + 2 || z >= oz + dZ - 2 || y === oy || y === mainEndY;
          if (edge) w.setRaw(x, y, z, y === oy ? plinthId : wallId);
        }
      }
    }

    // Optional Bellemont Peaks stepped front roof terrace on top floor (Image 4!)
    let roofX1 = ox, roofZ1 = oz, roofX2 = ox + wX - 1, roofZ2 = oz + dZ - 1;
    let roofY = topY + 1;
    if (terraceSplit) {
      const inset = 4;
      if (opts.face === '+z') roofZ2 -= inset;
      else if (opts.face === '-z') roofZ1 += inset;
      else if (opts.face === '+x') roofX2 -= inset;
      else roofX1 += inset;

      // Terrace parapet wall around front deck
      for (let z = oz; z < oz + dZ; z++) {
        for (let x = ox; x < ox + wX; x++) {
          const rim = x === ox || x === ox + wX - 1 || z === oz || z === oz + dZ - 1;
          if (rim) {
            w.setRaw(x, mainEndY + 1, z, wallId);
            w.setRaw(x, mainEndY + 2, z, trimId);
          }
        }
      }
      // Set-back top story
      for (let y = mainEndY + 1; y <= topY; y++) {
        for (let z = roofZ1; z <= roofZ2; z++) {
          for (let x = roofX1; x <= roofX2; x++) {
            const edge = x <= roofX1 + 1 || x >= roofX2 - 1 || z <= roofZ1 + 1 || z >= roofZ2 - 1 || y === topY;
            if (edge) w.setRaw(x, y, z, wallId);
          }
        }
      }
    }

    // 3. Corrugated terracotta overhanging roof + optional chimney
    roof({
      x1: roofX1,
      z1: roofZ1,
      x2: roofX2,
      z2: roofZ2,
      y: roofY,
      style: 'corrugated',
      mat: opts.roofMat,
      deckMat: wallId,
      trimMat: opts.roofTrimMat ?? opts.roofMat,
      overhang: 1,
      pitch: 0.42
    });

    if (opts.chimney !== false) {
      chimney({
        x: roofX1 + 2,
        y: roofY + 2,
        z: roofZ1 + 2,
        height: 5,
        width: 2,
        mat: trimId,
        capMat: opts.roofMat
      });
    }

    // 4. Front doorway + shuttered recessed windows across all floors
    const frontLen = opts.face === '+z' || opts.face === '-z' ? wX : dZ;
    const doorOff = Math.floor(frontLen / 2) - 2;
    const frontCoord = (u: number): [number, number] =>
      opts.face === '+z' ? [ox + u, oz + dZ - 1]
      : opts.face === '-z' ? [ox + u, oz]
      : opts.face === '+x' ? [ox + wX - 1, oz + u]
      : [ox, oz + u];

    const [dx0, dz0] = frontCoord(doorOff);
    doorway({
      x: dx0, y: oy + 1, z: dz0, face: opts.face,
      width: 4, height: 5, wallThickness: 2,
      frameMat: opts.frameMat, doorMat: doorId, panelMat: opts.glassMat
    });

    // Optional striped shopfront awning above ground floor
    if (opts.shopAwningA && opts.shopAwningB) {
      const aId = w.resolveMat(opts.shopAwningA);
      const bId = w.resolveMat(opts.shopAwningB);
      const [nx, nz] = opts.face === '+z' ? [0, 1] : opts.face === '-z' ? [0, -1] : opts.face === '+x' ? [1, 0] : [-1, 0];
      for (let u = 1; u < frontLen - 1; u++) {
        const [bx, bz] = frontCoord(u);
        const stripe = (u & 1) === 0 ? aId : bId;
        w.setRaw(bx + nx, oy + 6, bz + nz, stripe);
        w.setRaw(bx + nx * 2, oy + 5, bz + nz * 2, stripe);
      }
    }

    // Upper floor shuttered windows
    const winFloors = terraceSplit ? floors - 1 : floors;
    for (let fl = 0; fl < winFloors; fl++) {
      const wy = oy + fl * floorH + 2;
      const positions = fl === 0 ? [2, frontLen - 5] : frontLen >= 13 ? [2, Math.floor(frontLen / 2) - 1, frontLen - 5] : [2, frontLen - 5];
      for (let idx = 0; idx < positions.length; idx++) {
        const u = positions[idx];
        if (fl === 0 && Math.abs(u - doorOff) < 4) continue;
        const [wx, wz] = frontCoord(u);
        const lit = opts.glowGlassMat !== undefined && ((ox + oz + fl + idx) % 3 === 0);
        recessedWindow({
          x: wx, y: wy, z: wz, face: opts.face,
          width: 3, height: 3, wallThickness: 2,
          frameMat: opts.frameMat,
          glassMat: lit ? opts.glowGlassMat! : opts.glassMat,
          shutterMat: opts.shutterMat,
          sillMat: trimId,
          mullions: false
        });
      }
    }

    // Set-back terrace door & window if terraceTop
    if (terraceSplit) {
      const ty = mainEndY + 1;
      const tx = opts.face === '+x' ? roofX2 : opts.face === '-x' ? roofX1 : roofX1 + 2;
      const tz = opts.face === '+z' ? roofZ2 : opts.face === '-z' ? roofZ1 : roofZ1 + 2;
      doorway({
        x: tx, y: ty, z: tz, face: opts.face,
        width: 3, height: 5, wallThickness: 2,
        frameMat: opts.frameMat, doorMat: doorId
      });
    }
  }

  /**
   * Ruined Classical Greek Temple / Acropolis (Image 2 hero landmark!):
   * Stepped marble stylobate, fluted columns with capitals, architrave, sculpted pediment, and broken colonnade.
   */
  function templeRuin(opts: {
    cx: number;
    y: number;
    cz: number;
    width?: number;
    depth?: number;
    colHeight?: number;
    mat: MatInput;
    trimMat?: MatInput;
    reliefMat?: MatInput;
  }): void {
    const cx = Math.floor(opts.cx);
    const y0 = Math.floor(opts.y);
    const cz = Math.floor(opts.cz);
    const wX = Math.floor(opts.width ?? 22);
    const dZ = Math.floor(opts.depth ?? 26);
    const colH = Math.floor(opts.colHeight ?? 15);
    const id = w.resolveMat(opts.mat);
    const trimId = opts.trimMat !== undefined ? w.resolveMat(opts.trimMat) : id;
    const reliefId = opts.reliefMat !== undefined ? w.resolveMat(opts.reliefMat) : trimId;

    const halfW = Math.floor(wX / 2);
    const halfD = Math.floor(dZ / 2);

    // 1. 3-step marble stylobate platform
    for (let step = 0; step < 3; step++) {
      const sx1 = cx - halfW - (2 - step);
      const sx2 = cx + halfW + (2 - step);
      const sz1 = cz - halfD - (2 - step);
      const sz2 = cz + halfD + (2 - step);
      for (let z = sz1; z <= sz2; z++) {
        for (let x = sx1; x <= sx2; x++) {
          w.setRaw(x, y0 + step, z, step === 2 ? trimId : id);
        }
      }
    }

    const deckY = y0 + 3;
    const colSpacing = 4;
    const frontZ = cz + halfD - 2;
    const backZ = cz - halfD + 2;
    const leftX = cx - halfW + 2;
    const rightX = cx + halfW - 2;

    // 2. Front hexastyle colonnade (6 full columns!)
    for (let x = leftX; x <= rightX; x += colSpacing) {
      column({ cx: x, y: deckY, cz: frontZ, height: colH, radius: 1, mat: id, trimMat: trimId });
    }
    // 3. Side colonnades (partially ruined for authentic classical silhouette!)
    let sideIdx = 0;
    for (let z = frontZ - colSpacing; z >= backZ; z -= colSpacing, sideIdx++) {
      // Right side mostly intact near front, broken toward rear
      const hRight = sideIdx <= 2 ? colH : sideIdx === 3 ? Math.floor(colH * 0.65) : Math.floor(colH * 0.35);
      column({ cx: rightX, y: deckY, cz: z, height: hRight, radius: 1, mat: id, trimMat: trimId });
      // Left side dramatic ruin steps
      const hLeft = sideIdx === 0 ? colH : sideIdx === 1 ? Math.floor(colH * 0.55) : sideIdx === 3 ? Math.floor(colH * 0.78) : 0;
      if (hLeft > 0) {
        column({ cx: leftX, y: deckY, cz: z, height: hLeft, radius: 1, mat: id, trimMat: trimId });
      }
    }

    // 4. Front entablature / architrave & sculpted triangular pediment!
    const entY = deckY + colH;
    for (let x = leftX - 2; x <= rightX + 2; x++) {
      for (let z = frontZ - 1; z <= frontZ + 1; z++) {
        w.setRaw(x, entY, z, id);
        w.setRaw(x, entY + 1, z, trimId);
      }
    }
    // Side architrave spanning intact right columns
    for (let z = frontZ - colSpacing * 2; z <= frontZ; z++) {
      for (let x = rightX - 1; x <= rightX + 1; x++) {
        w.setRaw(x, entY, z, id);
        w.setRaw(x, entY + 1, z, trimId);
      }
    }

    // Sculpted pediment triangle over front colonnade (solid tympanum + protruding sculpted cornice & figures)
    const pedSpan = rightX - leftX + 4;
    const pedHalf = Math.floor(pedSpan / 2);
    const pedH = Math.floor(pedHalf * 0.50);
    for (let dx = -pedHalf; dx <= pedHalf; dx++) {
      const h = Math.round(pedH * (1 - Math.abs(dx) / (pedHalf + 0.5)));
      for (let dy = 0; dy <= h; dy++) {
        const isEdge = dy === h || dy === 0;
        w.setRaw(cx + dx, entY + 2 + dy, frontZ, isEdge ? trimId : id);
        w.setRaw(cx + dx, entY + 2 + dy, frontZ - 1, id);
        if (isEdge) {
          w.setRaw(cx + dx, entY + 2 + dy, frontZ + 1, trimId);
        } else if (Math.abs(dx) <= pedHalf - 3 && dy <= h - 1 && (Math.abs(dx) % 3 === 0 || (dy === 1 && Math.abs(dx) % 2 === 0))) {
          // Classical frieze/pediment relief sculptures recessed cleanly inside the cornice
          w.setRaw(cx + dx, entY + 2 + dy, frontZ + 1, reliefId);
        }
      }
    }
  }

  /**
   * Mediterranean stone windmill with tapered tower, conical cap, and 4 solid diagonal timber+canvas sail blades (Image 1!).
   */
  function windmill(opts: {
    cx: number;
    y: number;
    cz: number;
    radius?: number;
    height?: number;
    face?: CardinalDir;
    wallMat: MatInput;
    trimMat: MatInput;
    roofMat: MatInput;
    woodMat: MatInput;
    sailMat: MatInput;
  }): void {
    const cx = Math.floor(opts.cx);
    const y0 = Math.floor(opts.y);
    const cz = Math.floor(opts.cz);
    const baseR = opts.radius ?? 5.2;
    const h = Math.floor(opts.height ?? 18);
    const wallId = w.resolveMat(opts.wallMat);
    const trimId = w.resolveMat(opts.trimMat);
    const roofId = w.resolveMat(opts.roofMat);
    const woodId = w.resolveMat(opts.woodMat);
    const sailId = w.resolveMat(opts.sailMat);

    // Tapered stone cylinder tower
    for (let dy = 0; dy < h; dy++) {
      const r = baseR * (1 - (dy / h) * 0.28);
      const ir = Math.ceil(r);
      for (let dz = -ir; dz <= ir; dz++) {
        for (let dx = -ir; dx <= ir; dx++) {
          const d = Math.hypot(dx, dz);
          if (d <= r && d >= r - 2.0) {
            w.setRaw(cx + dx, y0 + dy, cz + dz, dy < 2 ? trimId : wallId);
          }
        }
      }
    }
    // Conical terracotta cap
    const capH = 6;
    const topR = baseR * 0.78 + 0.8;
    for (let dy = 0; dy <= capH; dy++) {
      const r = topR * (1 - dy / (capH + 0.5));
      const ir = Math.ceil(r);
      for (let dz = -ir; dz <= ir; dz++) {
        for (let dx = -ir; dx <= ir; dx++) {
          if (Math.hypot(dx, dz) <= r) w.setRaw(cx + dx, y0 + h + dy, cz + dz, roofId);
        }
      }
    }
    // Hub & 4 solid diagonal timber + canvas sails facing +Z (zero diagonal pinholes!)
    const hubY = y0 + h - 2;
    const hubZ = cz + Math.ceil(baseR * 0.82) + 1;
    for (let z = hubZ - 2; z <= hubZ + 1; z++) {
      w.setRaw(cx, hubY, z, woodId);
      w.setRaw(cx, hubY + 1, z, woodId);
    }
    const sailLen = 11;
    const angles = [Math.PI * 0.2, Math.PI * 0.7, Math.PI * 1.2, Math.PI * 1.7];
    for (const ang of angles) {
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      const px = -dy;
      const py = dx;
      for (let k = 0.5; k <= sailLen; k += 0.45) {
        const sx = Math.round(cx + dx * k);
        const sy = Math.round(hubY + dy * k);
        w.setRaw(sx, sy, hubZ + 1, woodId);
        if (k >= 2.8) {
          for (let wOff = 0.6; wOff <= 3.2; wOff += 0.45) {
            const wx = Math.round(cx + dx * k + px * wOff);
            const wy = Math.round(hubY + dy * k + py * wOff);
            const isRim = wOff >= 2.9 || k >= sailLen - 0.5;
            w.setRaw(wx, wy, hubZ + 1, isRim ? woodId : sailId);
          }
        }
      }
    }
  }

  /** Tuscan brick/stone bell & clock tower with arched belfry openings and tiled pyramid cap (Image 1!). */
  function bellTower(opts: {
    x: number;
    y: number;
    z: number;
    width?: number;
    height?: number;
    wallMat: MatInput;
    trimMat: MatInput;
    roofMat: MatInput;
    bellMat: MatInput;
    glowMat?: MatInput;
  }): void {
    const ox = Math.floor(opts.x);
    const oy = Math.floor(opts.y);
    const oz = Math.floor(opts.z);
    const wd = Math.max(7, Math.floor(opts.width ?? 9));
    const h = Math.max(20, Math.floor(opts.height ?? 28));
    const wallId = w.resolveMat(opts.wallMat);
    const trimId = w.resolveMat(opts.trimMat);
    const bellId = w.resolveMat(opts.bellMat);
    const glowId = opts.glowMat !== undefined ? w.resolveMat(opts.glowMat) : null;

    // Hollow tower shaft with stone stringcourses
    for (let dy = 0; dy < h; dy++) {
      const band = dy === 0 || dy === Math.floor(h * 0.45) || dy === h - 7 || dy === h - 1;
      for (let dz = 0; dz < wd; dz++) {
        for (let dx = 0; dx < wd; dx++) {
          const edge = dx < 2 || dx >= wd - 2 || dz < 2 || dz >= wd - 2;
          if (edge) w.setRaw(ox + dx, oy + dy, oz + dz, band ? trimId : wallId);
        }
      }
    }
    // Belfry open arches on all 4 faces near top
    const belfryY = oy + h - 6;
    const mid = Math.floor(wd / 2);
    for (let dy = 0; dy < 4; dy++) {
      for (let u = -1; u <= 1; u++) {
        carve(ox + mid + u, belfryY + dy, oz);
        carve(ox + mid + u, belfryY + dy, oz + 1);
        carve(ox + mid + u, belfryY + dy, oz + wd - 1);
        carve(ox + mid + u, belfryY + dy, oz + wd - 2);
        carve(ox, belfryY + dy, oz + mid + u);
        carve(ox + 1, belfryY + dy, oz + mid + u);
        carve(ox + wd - 1, belfryY + dy, oz + mid + u);
        carve(ox + wd - 2, belfryY + dy, oz + mid + u);
      }
    }
    // Hanging bronze bell + optional warm lantern glow inside belfry
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        w.setRaw(ox + mid + dx, belfryY + 1, oz + mid + dz, bellId);
      }
    }
    w.setRaw(ox + mid, belfryY + 2, oz + mid, bellId);
    if (glowId !== null) w.setRaw(ox + mid, belfryY, oz + mid, glowId);

    // Hipped terracotta roof cap
    roof({
      x1: ox, z1: oz, x2: ox + wd - 1, z2: oz + wd - 1,
      y: oy + h, style: 'hipped', mat: opts.roofMat, overhang: 1, pitch: 0.75
    });
  }

  /**
   * Genre-agnostic pitched roof supporting 'gable', 'hip', and 'pagoda' (upturned Japanese/fantasy eaves),
   * with optional ridge cap, snow dusting (`snowCapMat`), and overhanging rafters.
   */
  function pitchedRoof(opts: {
    x1: number;
    z1: number;
    x2: number;
    z2: number;
    y: number;
    style?: 'gable' | 'hip' | 'pagoda';
    ridgeAxis?: 'x' | 'z';
    pitch?: number;
    overhang?: number;
    eaveSweep?: number;
    mat: MatInput;
    ridgeMat?: MatInput;
    gableWallMat?: MatInput;
    snowCapMat?: MatInput;
  }): number {
    const style = opts.style ?? 'gable';
    const minX = Math.floor(Math.min(opts.x1, opts.x2));
    const maxX = Math.floor(Math.max(opts.x1, opts.x2));
    const minZ = Math.floor(Math.min(opts.z1, opts.z2));
    const maxZ = Math.floor(Math.max(opts.z1, opts.z2));
    const baseY = Math.floor(opts.y);
    const ov = Math.max(0, Math.floor(opts.overhang ?? 1));
    const pitch = opts.pitch ?? (style === 'pagoda' ? 0.55 : 0.65);
    const sweep = opts.eaveSweep ?? (style === 'pagoda' ? 1.5 : 0);
    const id = w.resolveMat(opts.mat);
    const ridgeId = opts.ridgeMat !== undefined ? w.resolveMat(opts.ridgeMat) : id;
    const gableId = opts.gableWallMat !== undefined ? w.resolveMat(opts.gableWallMat) : null;
    const snowId = opts.snowCapMat !== undefined ? w.resolveMat(opts.snowCapMat) : null;

    const spanX = maxX - minX + 1;
    const spanZ = maxZ - minZ + 1;
    const ridgeAxis = opts.ridgeAxis ?? (spanX >= spanZ ? 'x' : 'z');
    const ox1 = minX - ov;
    const ox2 = maxX + ov;
    const oz1 = minZ - ov;
    const oz2 = maxZ + ov;
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const halfX = (ox2 - ox1) * 0.5 || 1;
    const halfZ = (oz2 - oz1) * 0.5 || 1;

    let maxTopY = baseY;
    for (let z = oz1; z <= oz2; z++) {
      for (let x = ox1; x <= ox2; x++) {
        const dx = Math.abs(x - cx);
        const dz = Math.abs(z - cz);
        let distFromEdge: number;
        let maxHalf: number;
        if (style === 'gable') {
          distFromEdge = ridgeAxis === 'x' ? halfZ - dz : halfX - dx;
          maxHalf = ridgeAxis === 'x' ? halfZ : halfX;
        } else {
          const nx = 1 - dx / halfX;
          const nz = 1 - dz / halfZ;
          maxHalf = Math.min(halfX, halfZ);
          distFromEdge = Math.min(nx, nz) * maxHalf;
        }
        const normEdge = Math.max(0, Math.min(1, distFromEdge / Math.max(1, maxHalf)));
        const curve = style === 'pagoda' ? Math.pow(normEdge, 1.32) : normEdge;
        // Corner flare uplift for pagoda style
        const cornerDist = Math.hypot(dx / halfX, dz / halfZ);
        const cornerLift = style === 'pagoda' && cornerDist > 1.05 ? Math.round((cornerDist - 1.05) * sweep * 3) : 0;
        const ry = baseY + Math.round(curve * maxHalf * pitch) + cornerLift;
        if (ry > maxTopY) maxTopY = ry;

        const isRidge = style === 'gable'
          ? (ridgeAxis === 'x' ? dz <= 0.6 : dx <= 0.6)
          : normEdge > 0.92;
        w.setRaw(x, ry, z, isRidge ? ridgeId : id);
        if (ry > baseY) w.setRaw(x, ry - 1, z, id);
        if (snowId !== null && normEdge > 0.12) w.setRaw(x, ry + 1, z, snowId);

        // Fill gable end triangle walls cleanly
        if (style === 'gable' && gableId !== null) {
          const onEnd = ridgeAxis === 'x' ? (x === minX || x === maxX) : (z === minZ || z === maxZ);
          const insideOther = ridgeAxis === 'x' ? (z >= minZ && z <= maxZ) : (x >= minX && x <= maxX);
          if (onEnd && insideOther) {
            for (let gy = baseY; gy < ry - 1; gy++) w.setRaw(x, gy, z, gableId);
          }
        }
      }
    }
    return maxTopY;
  }

  /**
   * P3: Arbitrary-direction arched stone/timber bridge between two bank coordinates `from` and `to`.
   * Features solid spandrels between intrados & deck, smooth stepped/ramped/flat deck (|Δy| <= 1),
   * parapets, and returns { apex, lampPosts, frames } so lanterns & micro-props attach effortlessly.
   */
  function bridge(opts: {
    from: [number, number];
    to: [number, number];
    baseY?: number;
    width: number;
    rise: number;
    arches?: number;
    archShape?: 'round' | 'segmental' | 'pointed';
    deck?: 'steps' | 'ramp' | 'flat';
    mat: MatInput;
    deckMat?: MatInput;
    parapetMat?: MatInput;
    parapetHeight?: number;
    lampEvery?: number;
  }): {
    apex: Vec3;
    lampPosts: Vec3[];
    frames: Array<{ x: number; y: number; z: number; tx: number; tz: number; nx: number; nz: number; dist: number }>;
  } {
    const id = w.resolveMat(opts.mat);
    const deckId = opts.deckMat !== undefined ? w.resolveMat(opts.deckMat) : id;
    const paraId = opts.parapetMat !== undefined ? w.resolveMat(opts.parapetMat) : id;
    const paraH = Math.max(0, Math.floor(opts.parapetHeight ?? 2));
    const arches = Math.max(1, Math.floor(opts.arches ?? 1));
    const width = Math.max(2, Math.floor(opts.width));
    const rise = Math.max(2, Math.floor(opts.rise));
    const deckStyle = opts.deck ?? 'steps';
    const shape = opts.archShape ?? 'segmental';

    const [fx, fz] = opts.from;
    const [tx0, tz0] = opts.to;
    const dx = tx0 - fx;
    const dz = tz0 - fz;
    const spanLen = Math.max(4, Math.hypot(dx, dz));
    const ux = dx / spanLen;
    const uz = dz / spanLen;
    const nx = -uz;
    const nz = ux;

    const gFrom = groundQuery ? groundQuery(Math.floor(fx), Math.floor(fz)) : -1;
    const gTo = groundQuery ? groundQuery(Math.floor(tx0), Math.floor(tz0)) : -1;
    const startY = Math.floor(opts.baseY ?? (gFrom >= 0 ? gFrom + 1 : 4));
    const endY = Math.floor(opts.baseY ?? (gTo >= 0 ? gTo + 1 : startY));
    const baseY = Math.min(startY, endY);

    const steps = Math.max(8, Math.ceil(spanLen * 2));
    const halfW = (width - 1) * 0.5;
    const lampEvery = opts.lampEvery && opts.lampEvery > 0 ? opts.lampEvery : Math.max(4, Math.round(spanLen / 3));

    const frames: Array<{ x: number; y: number; z: number; tx: number; tz: number; nx: number; nz: number; dist: number }> = [];
    const lampPosts: Vec3[] = [];
    let apex: Vec3 = [Math.round((fx + tx0) * 0.5), baseY + rise + 2, Math.round((fz + tz0) * 0.5)];
    let maxDeckY = -Infinity;
    let lastLampDist = -lampEvery;

    for (let i = 0; i <= steps; i++) {
      const s = i / steps; // 0..1
      const dist = s * spanLen;
      const cx = fx + ux * dist;
      const cz = fz + uz * dist;
      const linBase = startY + (endY - startY) * s;

      // Deck height profile: smooth crown for steps/ramp, flat for aqueduct/flat
      const crown = deckStyle === 'flat' ? rise + 1 : Math.round(Math.sin(s * Math.PI) * rise);
      const deckY = Math.round(linBase) + crown + 1;

      // Multi-arch intrados curve (clear underside opening over water)
      const localS = (s * arches) % 1;
      const uArch = localS * 2 - 1; // -1..1 per arch
      const nearPier = s < 0.06 || s > 0.94 || (arches > 1 && Math.abs(uArch) > 0.88);
      let archClear = 0;
      if (!nearPier) {
        if (shape === 'round') {
          archClear = Math.sqrt(Math.max(0, 1 - uArch * uArch)) * rise;
        } else if (shape === 'pointed') {
          archClear = Math.max(0, 1 - Math.pow(Math.abs(uArch), 1.35)) * rise;
        } else {
          archClear = Math.max(0, 1 - uArch * uArch) * rise;
        }
      }
      const intradosY = nearPier ? baseY - 4 : Math.floor(baseY + archClear);

      if (deckY > maxDeckY) {
        maxDeckY = deckY;
        apex = [Math.round(cx), deckY, Math.round(cz)];
      }
      if (i % 2 === 0) {
        frames.push({ x: cx, y: deckY, z: cz, tx: ux, tz: uz, nx, nz, dist });
      }

      const vSteps = Math.max(2, Math.ceil(width * 2));
      for (let vi = 0; vi <= vSteps; vi++) {
        const off = -halfW + (vi / vSteps) * (halfW * 2);
        const px = Math.round(cx + nx * off);
        const pz = Math.round(cz + nz * off);
        const isEdge = vi === 0 || vi === vSteps;

        // Solid spandrel & arch ring between intradosY and deckY
        const fillFrom = Math.min(deckY - 1, intradosY);
        for (let y = fillFrom; y < deckY; y++) {
          w.setRaw(px, y, pz, id);
        }
        w.setRaw(px, deckY, pz, deckId);

        // Parapet walls on outer edges
        if (isEdge && paraH > 0) {
          for (let py = 1; py <= paraH; py++) {
            w.setRaw(px, deckY + py, pz, paraId);
          }
        }
      }

      if (dist - lastLampDist >= lampEvery && dist >= 1.5 && dist <= spanLen - 1.5) {
        lastLampDist = dist;
        for (const side of [-1, 1]) {
          const lx = Math.round(cx + nx * side * halfW);
          const lz = Math.round(cz + nz * side * halfW);
          w.setRaw(lx, deckY + paraH + 1, lz, paraId);
          lampPosts.push([lx, deckY + paraH + 2, lz]);
        }
      }
    }

    return { apex, lampPosts, frames };
  }

  return {
    roof, barrelTileRoof, pitchedRoof, recessedWindow, doorway, stairs, pergola, arch, bridge, column, chimney, lantern,
    streetLamp, marketStall, mediterraneanHouse, townhouse, templeRuin, windmill, bellTower, set, carve
  };
}
