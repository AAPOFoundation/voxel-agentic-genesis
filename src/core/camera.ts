import type { Bounds3, CameraSpec, ProjectionMode, Vec3 } from './types.js';

export type Mat4 = Float32Array;

export function mat4Identity(): Mat4 {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

export function mat4Multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[0 * 4 + r] * b[c * 4 + 0] +
        a[1 * 4 + r] * b[c * 4 + 1] +
        a[2 * 4 + r] * b[c * 4 + 2] +
        a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

export function mat4LookAt(eye: Vec3, target: Vec3, up: Vec3 = [0, 1, 0]): Mat4 {
  let zx = eye[0] - target[0];
  let zy = eye[1] - target[1];
  let zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;

  let ux = up[0], uy = up[1], uz = up[2];
  if (Math.abs(zx * ux + zy * uy + zz * uz) > 0.999) {
    ux = 0; uy = 0; uz = -1;
  }

  let xx = uy * zz - uz * zy;
  let xy = uz * zx - ux * zz;
  let xz = ux * zy - uy * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len; xy /= len; xz /= len;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  const m = new Float32Array(16);
  m[0] = xx; m[1] = yx; m[2] = zx; m[3] = 0;
  m[4] = xy; m[5] = yy; m[6] = zy; m[7] = 0;
  m[8] = xz; m[9] = yz; m[10] = zz; m[11] = 0;
  m[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  m[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  m[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  m[15] = 1;
  return m;
}

export function mat4Perspective(fovDeg: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan((fovDeg * Math.PI) / 360);
  const nf = 1 / (near - far);
  const m = new Float32Array(16);
  m[0] = f / Math.max(0.01, aspect);
  m[5] = f;
  m[10] = (far + near) * nf;
  m[11] = -1;
  m[14] = 2 * far * near * nf;
  return m;
}

export function mat4Ortho(
  left: number,
  right: number,
  bottom: number,
  top: number,
  near: number,
  far: number
): Mat4 {
  const lr = 1 / (left - right);
  const bt = 1 / (bottom - top);
  const nf = 1 / (near - far);
  const m = new Float32Array(16);
  m[0] = -2 * lr;
  m[5] = -2 * bt;
  m[10] = 2 * nf;
  m[12] = (left + right) * lr;
  m[13] = (top + bottom) * bt;
  m[14] = (far + near) * nf;
  m[15] = 1;
  return m;
}

export interface OrbitCamera {
  target: Vec3;
  yaw: number;          // radians
  pitch: number;        // radians
  distance: number;     // perspective orbit distance
  orthoHalfHeight: number;
  fov: number;
  projection: ProjectionMode;
  sceneRadius?: number;
}

export function orbitEye(cam: OrbitCamera): Vec3 {
  const cp = Math.cos(cam.pitch);
  return [
    cam.target[0] + Math.sin(cam.yaw) * cp * cam.distance,
    cam.target[1] + Math.sin(cam.pitch) * cam.distance,
    cam.target[2] + Math.cos(cam.yaw) * cp * cam.distance
  ];
}

export function mat4Invert(m: Mat4): Mat4 {
  const out = new Float32Array(16);
  const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
  const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
  const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
  const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];

  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;

  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) return mat4Identity();
  det = 1 / det;

  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return out;
}

export function boundsCorners(b: Bounds3): Vec3[] {
  const out: Vec3[] = [];
  for (const x of [b.minX, b.maxX + 1]) {
    for (const y of [b.minY, b.maxY + 1]) {
      for (const z of [b.minZ, b.maxZ + 1]) {
        out.push([x, y, z]);
      }
    }
  }
  return out;
}

/** Minimal perspective distance & ortho half-height containing all 8 AABB corners along (yaw, pitch). */
export function fitView(
  b: Bounds3,
  target: Vec3,
  yaw: number,
  pitch: number,
  fovDeg: number,
  aspect: number,
  margin: number
): { dist: number; orthoHalf: number; shift: Vec3 } {
  const cp = Math.cos(pitch);
  const v = mat4LookAt(
    [target[0] + Math.sin(yaw) * cp, target[1] + Math.sin(pitch), target[2] + Math.cos(yaw) * cp],
    target
  );
  const tanV = Math.tan((fovDeg * Math.PI) / 360);
  const tanH = tanV * Math.max(0.1, aspect);
  const pts = boundsCorners(b).map(p => {
    const dx = p[0] - target[0];
    const dy = p[1] - target[1];
    const dz = p[2] - target[2];
    return [
      v[0] * dx + v[4] * dy + v[8] * dz,
      v[1] * dx + v[5] * dy + v[9] * dz,
      v[2] * dx + v[6] * dy + v[10] * dz
    ];
  });
  let dist = 1;
  let hw = 1;
  let hh = 1;
  let zMax = -Infinity;
  for (const [x, y, z] of pts) {
    dist = Math.max(dist, (Math.abs(x) * margin) / tanH + z, (Math.abs(y) * margin) / tanV + z);
    hw = Math.max(hw, Math.abs(x));
    hh = Math.max(hh, Math.abs(y));
    zMax = Math.max(zMax, z);
  }
  dist = Math.max(dist, zMax + 1);
  let loX = Infinity;
  let hiX = -Infinity;
  let loY = Infinity;
  let hiY = -Infinity;
  for (const [x, y, z] of pts) {
    const w = Math.max(0.1, dist - z);
    loX = Math.min(loX, x / w);
    hiX = Math.max(hiX, x / w);
    loY = Math.min(loY, y / w);
    hiY = Math.max(hiY, y / w);
  }
  const sx = (loX + hiX) * 0.5 * dist;
  const sy = (loY + hiY) * 0.5 * dist;
  return {
    dist,
    orthoHalf: Math.max(hh, hw / Math.max(0.1, aspect)) * margin,
    shift: [v[0] * sx + v[1] * sy, v[4] * sx + v[5] * sy, v[8] * sx + v[9] * sy]
  };
}

export function cameraMatrices(cam: OrbitCamera, aspect: number): {
  eye: Vec3;
  view: Mat4;
  proj: Mat4;
  viewProj: Mat4;
  invViewProj: Mat4;
} {
  const eye = orbitEye(cam);
  const view = mat4LookAt(eye, cam.target, [0, 1, 0]);
  const R = (cam.sceneRadius ?? Math.max(64, cam.distance * 2.5)) * 1.25 + 12;
  const near = Math.max(0.5, Math.min(cam.distance * 0.02, Math.max(0.5, (cam.distance - R) * 0.5)));
  const far = Math.max(800, cam.distance + R * 2);
  const proj =
    cam.projection === 'isometric'
      ? mat4Ortho(
          -cam.orthoHalfHeight * aspect,
          cam.orthoHalfHeight * aspect,
          -cam.orthoHalfHeight,
          cam.orthoHalfHeight,
          cam.distance - R * 2,
          cam.distance + R * 2
        )
      : mat4Perspective(cam.fov, aspect, near, far);
  const viewProj = mat4Multiply(proj, view);
  return { eye, view, proj, viewProj, invViewProj: mat4Invert(viewProj) };
}

/** Project all 8 AABB corners into NDC to measure frame coverage and clipped edges. */
export function coverage(
  vp: Mat4,
  b: Bounds3
): { inFramePct: number; screenAreaPct: number; clipped: string[] } {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  let behind = 0;
  for (const p of boundsCorners(b)) {
    const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
    if (w <= 1e-4) {
      behind++;
      continue;
    }
    const x = (vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12]) / w;
    const y = (vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13]) / w;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  if (behind === 8) return { inFramePct: 0, screenAreaPct: 0, clipped: ['behind'] };
  if (behind > 0) {
    x0 = Math.min(x0, -8);
    x1 = Math.max(x1, 8);
    y0 = Math.min(y0, -8);
    y1 = Math.max(y1, 8);
  }
  const ix = Math.max(0, Math.min(x1, 1) - Math.max(x0, -1));
  const iy = Math.max(0, Math.min(y1, 1) - Math.max(y0, -1));
  const area = Math.max(1e-9, (x1 - x0) * (y1 - y0));
  const clipped = [
    x0 < -1 && 'left',
    x1 > 1 && 'right',
    y0 < -1 && 'bottom',
    y1 > 1 && 'top',
    behind > 0 && 'near'
  ].filter(Boolean) as string[];
  return {
    inFramePct: Math.round((100 * ix * iy) / area),
    screenAreaPct: Math.round((100 * ix * iy) / 4),
    clipped
  };
}

/** Fit an orbit camera accurately around a 3D bounding box using projected-corner containment. */
export function resolveCameraSpec(
  bounds: Bounds3 | null,
  worldSize: [number, number, number],
  defaultProjection: ProjectionMode,
  aspect: number,
  spec?: CameraSpec,
  sceneBounds?: Bounds3 | null
): OrbitCamera {
  const b: Bounds3 = spec?.box
    ? {
        minX: Math.min(spec.box[0], spec.box[3]),
        minY: Math.min(spec.box[1], spec.box[4]),
        minZ: Math.min(spec.box[2], spec.box[5]),
        maxX: Math.max(spec.box[0], spec.box[3]),
        maxY: Math.max(spec.box[1], spec.box[4]),
        maxZ: Math.max(spec.box[2], spec.box[5])
      }
    : bounds ?? { minX: 0, minY: 0, minZ: 0, maxX: worldSize[0] - 1, maxY: worldSize[2] - 1, maxZ: worldSize[1] - 1 };

  const cx = (b.minX + b.maxX + 1) * 0.5;
  const cy = (b.minY + b.maxY + 1) * 0.5;
  const cz = (b.minZ + b.maxZ + 1) * 0.5;
  const sy = b.maxY - b.minY + 1;

  const preset = spec?.preset ?? (defaultProjection === 'isometric' ? 'isometric' : 'hero');
  let projection: ProjectionMode = spec?.projection ?? defaultProjection;
  let yaw = Math.PI * 0.25;
  let pitch = 0.6154797;
  let fov = spec?.fov ?? 38;
  let target: Vec3 = spec?.target ? [...spec.target] : [cx, cy, cz];

  if (preset === 'isometric') {
    projection = spec?.projection ?? 'isometric';
    yaw = Math.PI * 0.25;
    pitch = 0.6154797;
  } else if (preset === 'iso-back') {
    projection = spec?.projection ?? 'isometric';
    yaw = -Math.PI * 0.75;
    pitch = 0.6154797;
  } else if (preset === 'iso-left') {
    projection = spec?.projection ?? 'isometric';
    yaw = -Math.PI * 0.25;
    pitch = 0.6154797;
  } else if (preset === 'iso-right') {
    projection = spec?.projection ?? 'isometric';
    yaw = Math.PI * 0.75;
    pitch = 0.6154797;
  } else if (preset === 'hero') {
    projection = spec?.projection ?? 'perspective';
    yaw = Math.PI * 0.24;
    pitch = 0.42;
    fov = spec?.fov ?? 38;
  } else if (preset === 'street') {
    projection = spec?.projection ?? 'perspective';
    yaw = Math.PI * 0.18;
    pitch = 0.08;
    fov = spec?.fov ?? 52;
    target = spec?.target ? [...spec.target] : [cx, b.minY + sy * 0.35, cz];
  } else if (preset === 'top') {
    projection = spec?.projection ?? 'isometric';
    yaw = 0;
    pitch = Math.PI * 0.495;
  } else if (preset === 'closeup') {
    projection = spec?.projection ?? 'perspective';
    yaw = Math.PI * 0.22;
    pitch = 0.30;
    fov = spec?.fov ?? 36;
  }

  const margin = spec?.orthoMargin ?? (preset === 'closeup' ? 1.03 : 1.08);
  let eyeDist = 0;
  // 1. Explicit eye defines view direction BEFORE fitting (fixes ortho order-of-ops bug F3)
  if (spec?.eye) {
    const dx = spec.eye[0] - target[0];
    const dy = spec.eye[1] - target[1];
    const dz = spec.eye[2] - target[2];
    eyeDist = Math.max(1, Math.hypot(dx, dy, dz));
    yaw = Math.atan2(dx, dz);
    pitch = Math.asin(Math.max(-0.999, Math.min(0.999, dy / eyeDist)));
  }

  let f = fitView(b, target, yaw, pitch, fov, aspect, margin);
  // 2. Center projected silhouette for clean establishing shots (F1)
  if (!spec?.eye && !spec?.target && projection === 'perspective') {
    for (let i = 0; i < 2; i++) {
      target = [target[0] + f.shift[0], target[1] + f.shift[1], target[2] + f.shift[2]];
      f = fitView(b, target, yaw, pitch, fov, aspect, margin);
    }
  }

  // 3. Honor explicit eye distance unless caller requests fit:'contain' or names a layer/box subject
  const contain =
    !spec?.eye ||
    spec.fit === 'contain' ||
    (spec.fit !== 'none' && Boolean(spec.layer || spec.box));
  const distance = contain ? f.dist : eyeDist;
  const orthoHalfHeight = contain ? f.orthoHalf : eyeDist * Math.tan((fov * Math.PI) / 360);

  let sceneRadius = 0;
  for (const p of boundsCorners(sceneBounds ?? b)) {
    sceneRadius = Math.max(sceneRadius, Math.hypot(p[0] - target[0], p[1] - target[1], p[2] - target[2]));
  }

  return { target, yaw, pitch, distance, orthoHalfHeight, fov, projection, sceneRadius };
}

/** Build a tight directional sun orthographic matrix + world-unit depth range for scaled shadow bias. */
export function sunShadowBounds(
  bounds: Bounds3 | null,
  worldSize: [number, number, number],
  sunDir: Vec3
): { matrix: Mat4; depthRange: number } {
  const b: Bounds3 = bounds ?? {
    minX: 0, minY: 0, minZ: 0,
    maxX: worldSize[0] - 1, maxY: worldSize[2] - 1, maxZ: worldSize[1] - 1
  };
  const cx = (b.minX + b.maxX + 1) * 0.5;
  const cy = (b.minY + b.maxY + 1) * 0.5;
  const cz = (b.minZ + b.maxZ + 1) * 0.5;
  const radius = Math.max(12, Math.hypot(b.maxX - b.minX + 1, b.maxY - b.minY + 1, b.maxZ - b.minZ + 1) * 0.62);

  const eye: Vec3 = [cx + sunDir[0] * radius * 2.2, cy + sunDir[1] * radius * 2.2, cz + sunDir[2] * radius * 2.2];
  const view = mat4LookAt(eye, [cx, cy, cz], [0, 1, 0]);
  const near = radius * 1.1;
  const far = radius * 3.3;
  const proj = mat4Ortho(-radius, radius, -radius, radius, near, far);
  return { matrix: mat4Multiply(proj, view), depthRange: far - near };
}

export function sunShadowMatrix(
  bounds: Bounds3 | null,
  worldSize: [number, number, number],
  sunDir: Vec3
): Mat4 {
  return sunShadowBounds(bounds, worldSize, sunDir).matrix;
}

export function sunDirectionFromAngles(azimuthDeg: number, elevationDeg: number): Vec3 {
  const az = (azimuthDeg * Math.PI) / 180;
  const el = (elevationDeg * Math.PI) / 180;
  const ce = Math.cos(el);
  return [Math.sin(az) * ce, Math.sin(el), Math.cos(az) * ce];
}
