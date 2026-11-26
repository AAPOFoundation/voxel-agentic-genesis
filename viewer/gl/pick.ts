import { AIR, type Vec3 } from '../../src/core/types.js';
import type { ChunkStore } from '../../src/core/chunks.js';
import { cameraMatrices, type OrbitCamera } from './camera.js';

export interface PickHit {
  x: number;
  y: number;
  z: number;
  normal: Vec3;
  matId: number;
}

function unproject(ndcX: number, ndcY: number, ndcZ: number, invViewProj: Float32Array): Vec3 {
  const x = invViewProj[0] * ndcX + invViewProj[4] * ndcY + invViewProj[8] * ndcZ + invViewProj[12];
  const y = invViewProj[1] * ndcX + invViewProj[5] * ndcY + invViewProj[9] * ndcZ + invViewProj[13];
  const z = invViewProj[2] * ndcX + invViewProj[6] * ndcY + invViewProj[10] * ndcZ + invViewProj[14];
  const w = invViewProj[3] * ndcX + invViewProj[7] * ndcY + invViewProj[11] * ndcZ + invViewProj[15];
  const invW = Math.abs(w) > 1e-8 ? 1 / w : 1;
  return [x * invW, y * invW, z * invW];
}

/**
 * Exact 3D Amanatides & Woo DDA voxel raycast supporting BOTH Perspective and Isometric cameras.
 */
export function pickVoxel(
  store: ChunkStore,
  cam: OrbitCamera,
  canvasWidth: number,
  canvasHeight: number,
  px: number,
  py: number
): PickHit | null {
  const aspect = Math.max(1, canvasWidth) / Math.max(1, canvasHeight);
  const { invViewProj } = cameraMatrices(cam, aspect);

  const ndcX = (px / Math.max(1, canvasWidth)) * 2 - 1;
  const ndcY = 1 - (py / Math.max(1, canvasHeight)) * 2;

  const pNear = unproject(ndcX, ndcY, -1, invViewProj);
  const pFar = unproject(ndcX, ndcY, 1, invViewProj);

  let dx = pFar[0] - pNear[0];
  let dy = pFar[1] - pNear[1];
  let dz = pFar[2] - pNear[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-8) return null;
  dx /= len;
  dy /= len;
  dz /= len;

  // Clip ray cleanly against world AABB [0..w, 0..h, 0..d]
  let tMin = 0;
  let tMax = len;
  const boundsMax = [store.w, store.h, store.d];
  const orig = [pNear[0], pNear[1], pNear[2]];
  const dir = [dx, dy, dz];
  for (let axis = 0; axis < 3; axis++) {
    if (Math.abs(dir[axis]) < 1e-8) {
      if (orig[axis] < 0 || orig[axis] > boundsMax[axis]) return null;
    } else {
      let t1 = (0 - orig[axis]) / dir[axis];
      let t2 = (boundsMax[axis] - orig[axis]) / dir[axis];
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return null;
    }
  }

  // Nudge slightly inside the entry face
  const startT = Math.max(0, tMin) + 1e-4;
  let x = Math.floor(pNear[0] + dx * startT);
  let y = Math.floor(pNear[1] + dy * startT);
  let z = Math.floor(pNear[2] + dz * startT);

  const stepX = dx >= 0 ? 1 : -1;
  const stepY = dy >= 0 ? 1 : -1;
  const stepZ = dz >= 0 ? 1 : -1;

  const tDeltaX = Math.abs(dx) > 1e-8 ? Math.abs(1 / dx) : Infinity;
  const tDeltaY = Math.abs(dy) > 1e-8 ? Math.abs(1 / dy) : Infinity;
  const tDeltaZ = Math.abs(dz) > 1e-8 ? Math.abs(1 / dz) : Infinity;

  let tMaxX = Math.abs(dx) > 1e-8 ? ((dx > 0 ? x + 1 : x) - (pNear[0] + dx * startT)) / dx : Infinity;
  let tMaxY = Math.abs(dy) > 1e-8 ? ((dy > 0 ? y + 1 : y) - (pNear[1] + dy * startT)) / dy : Infinity;
  let tMaxZ = Math.abs(dz) > 1e-8 ? ((dz > 0 ? z + 1 : z) - (pNear[2] + dz * startT)) / dz : Infinity;

  let lastNormal: Vec3 = [0, 1, 0];
  const maxSteps = store.w + store.d + store.h + 16;

  for (let step = 0; step < maxSteps; step++) {
    if (store.inBounds(x, y, z)) {
      const id = store.get(x, y, z);
      if (id !== AIR) {
        return { x, y, z, normal: lastNormal, matId: id };
      }
    } else if (step > 4) {
      break;
    }

    if (tMaxX < tMaxY) {
      if (tMaxX < tMaxZ) {
        x += stepX;
        tMaxX += tDeltaX;
        lastNormal = [-stepX, 0, 0];
      } else {
        z += stepZ;
        tMaxZ += tDeltaZ;
        lastNormal = [0, 0, -stepZ];
      }
    } else {
      if (tMaxY < tMaxZ) {
        y += stepY;
        tMaxY += tDeltaY;
        lastNormal = [0, -stepY, 0];
      } else {
        z += stepZ;
        tMaxZ += tDeltaZ;
        lastNormal = [0, 0, -stepZ];
      }
    }
  }

  return null;
}
