import type { Bounds3, CameraSpec, ProjectionMode, Vec3 } from '../../src/core/types.js';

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

  // Handle looking straight down/up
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

export function cameraMatrices(cam: OrbitCamera, aspect: number): {
  eye: Vec3;
  view: Mat4;
  proj: Mat4;
  viewProj: Mat4;
  invViewProj: Mat4;
} {
  const eye = orbitEye(cam);
  const view = mat4LookAt(eye, cam.target, [0, 1, 0]);
  const proj =
    cam.projection === 'isometric'
      ? mat4Ortho(
          -cam.orthoHalfHeight * aspect,
          cam.orthoHalfHeight * aspect,
          -cam.orthoHalfHeight,
          cam.orthoHalfHeight,
          -cam.distance * 4,
          cam.distance * 4
        )
      : mat4Perspective(cam.fov, aspect, 0.5, Math.max(800, cam.distance * 12));
  const viewProj = mat4Multiply(proj, view);
  return { eye, view, proj, viewProj, invViewProj: mat4Invert(viewProj) };
}

/** Fit an orbit camera tightly around a 3D bounding box for any preset or explicit eye/target. */
export function resolveCameraSpec(
  bounds: Bounds3 | null,
  worldSize: [number, number, number],
  defaultProjection: ProjectionMode,
  aspect: number,
  spec?: CameraSpec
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
  const sx = b.maxX - b.minX + 1;
  const sy = b.maxY - b.minY + 1;
  const sz = b.maxZ - b.minZ + 1;
  const radius = Math.max(6, Math.hypot(sx, sy, sz) * 0.5);

  const preset = spec?.preset ?? (defaultProjection === 'isometric' ? 'isometric' : 'hero');
  let projection: ProjectionMode = spec?.projection ?? defaultProjection;
  let yaw = Math.PI * 0.25; // +X, +Z front-right classic 3/4
  let pitch = 0.6154797;    // true isometric ~35.264 deg
  let fov = spec?.fov ?? 36;
  let target: Vec3 = spec?.target ?? [cx, cy, cz];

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
    pitch = 0.44;
    fov = spec?.fov ?? 36;
  } else if (preset === 'street') {
    projection = spec?.projection ?? 'perspective';
    yaw = Math.PI * 0.18;
    pitch = 0.14;
    fov = spec?.fov ?? 44;
    target = spec?.target ?? [cx, b.minY + sy * 0.35, cz];
  } else if (preset === 'top') {
    projection = spec?.projection ?? 'isometric';
    yaw = 0;
    pitch = Math.PI * 0.495;
  } else if (preset === 'closeup') {
    projection = spec?.projection ?? 'perspective';
    yaw = Math.PI * 0.22;
    pitch = 0.32;
    fov = spec?.fov ?? 34;
  }

  let distance = (radius / Math.sin((fov * Math.PI) / 360)) * (preset === 'closeup' ? 0.92 : 1.12);

  // Project all 8 AABB corners into view space to fit isometric tightly with margin
  const margin = spec?.orthoMargin ?? 1.09;
  const tmpEye: Vec3 = [
    target[0] + Math.sin(yaw) * Math.cos(pitch) * distance,
    target[1] + Math.sin(pitch) * distance,
    target[2] + Math.cos(yaw) * Math.cos(pitch) * distance
  ];
  const view = mat4LookAt(tmpEye, target, [0, 1, 0]);
  let maxAbsX = 1;
  let maxAbsY = 1;
  for (const x of [b.minX, b.maxX + 1]) {
    for (const y of [b.minY, b.maxY + 1]) {
      for (const z of [b.minZ, b.maxZ + 1]) {
        const vx = view[0] * x + view[4] * y + view[8] * z + view[12];
        const vy = view[1] * x + view[5] * y + view[9] * z + view[13];
        if (Math.abs(vx) > maxAbsX) maxAbsX = Math.abs(vx);
        if (Math.abs(vy) > maxAbsY) maxAbsY = Math.abs(vy);
      }
    }
  }
  const orthoHalfHeight = Math.max(maxAbsY, maxAbsX / Math.max(0.1, aspect)) * margin;

  if (spec?.eye) {
    const dx = spec.eye[0] - target[0];
    const dy = spec.eye[1] - target[1];
    const dz = spec.eye[2] - target[2];
    distance = Math.max(1, Math.hypot(dx, dy, dz));
    yaw = Math.atan2(dx, dz);
    pitch = Math.asin(Math.max(-0.999, Math.min(0.999, dy / distance)));
  }

  return { target, yaw, pitch, distance, orthoHalfHeight, fov, projection };
}

/** Build a tight directional sun orthographic view-projection matrix covering the scene bounds. */
export function sunShadowMatrix(
  bounds: Bounds3 | null,
  worldSize: [number, number, number],
  sunDir: Vec3
): Mat4 {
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
  const proj = mat4Ortho(-radius, radius, -radius, radius, 1, radius * 5.0);
  return mat4Multiply(proj, view);
}

export function sunDirectionFromAngles(azimuthDeg: number, elevationDeg: number): Vec3 {
  const az = (azimuthDeg * Math.PI) / 180;
  const el = (elevationDeg * Math.PI) / 180;
  const ce = Math.cos(el);
  return [Math.sin(az) * ce, Math.sin(el), Math.cos(az) * ce];
}
