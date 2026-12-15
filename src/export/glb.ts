import type { ExportResult } from './types.js';
import type { MaterialRecord, MicroAssetDef, MicroInstance } from '../core/types.js';
import { ChunkStore } from '../core/chunks.js';
import { collectLayerExtras } from '../core/layers.js';
import type { World } from '../core/world.js';
import { FACE_SPECS, FLOATS_PER_VERTEX, meshAllChunks } from '../mesh/greedy.js';

function srgbToLinear(c: number): number {
  return Math.pow(Math.max(0, Math.min(1, c / 255)), 2.2);
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v * 255)));
}

function voxelHash(x: number, y: number, z: number): number {
  let h = (Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Convert Euler (yawDeg, pitchDeg, rollDeg) matching WebGL2 Ry * Rx * Rz into a glTF [x, y, z, w] quaternion. */
function eulerToQuat(yawDeg: number, pitchDeg = 0, rollDeg = 0): [number, number, number, number] {
  const hy = (yawDeg * Math.PI) / 360;
  const hp = (pitchDeg * Math.PI) / 360;
  const hr = (rollDeg * Math.PI) / 360;
  const cy = Math.cos(hy), sy = Math.sin(hy);
  const cp = Math.cos(hp), sp = Math.sin(hp);
  const cr = Math.cos(hr), sr = Math.sin(hr);
  // q = qy * qx * qz
  return [
    cy * sp * cr + sy * cp * sr,
    sy * cp * cr - cy * sp * sr,
    cy * cp * sr - sy * sp * cr,
    cy * cp * cr + sy * sp * sr
  ];
}

interface MeshPrimitiveBuffers {
  positions: Float32Array;
  normals: Float32Array;
  colors: Uint8Array;
  indices: Uint16Array | Uint32Array;
  indexComponentType: 5123 | 5125;
  min: [number, number, number];
  max: [number, number, number];
  vertexCount: number;
  indexCount: number;
}

class IndexedBucket {
  pos: number[] = [];
  norm: number[] = [];
  col: number[] = [];
  indices: number[] = [];
  private dedup = new Map<string, number>();

  pushVertex(
    x: number,
    y: number,
    z: number,
    faceIdx: number,
    nx: number,
    ny: number,
    nz: number,
    r8: number,
    g8: number,
    b8: number,
    a8: number
  ): void {
    const key = `${x},${y},${z},${faceIdx},${r8},${g8},${b8},${a8}`;
    let idx = this.dedup.get(key);
    if (idx === undefined) {
      idx = this.pos.length / 3;
      this.dedup.set(key, idx);
      this.pos.push(x, y, z);
      this.norm.push(nx, ny, nz);
      this.col.push(r8, g8, b8, a8);
    }
    this.indices.push(idx);
  }

  finalize(): MeshPrimitiveBuffers | null {
    if (this.indices.length === 0) return null;
    const min: [number, number, number] = [Infinity, Infinity, Infinity];
    const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < this.pos.length; i += 3) {
      if (this.pos[i] < min[0]) min[0] = this.pos[i];
      if (this.pos[i + 1] < min[1]) min[1] = this.pos[i + 1];
      if (this.pos[i + 2] < min[2]) min[2] = this.pos[i + 2];
      if (this.pos[i] > max[0]) max[0] = this.pos[i];
      if (this.pos[i + 1] > max[1]) max[1] = this.pos[i + 1];
      if (this.pos[i + 2] > max[2]) max[2] = this.pos[i + 2];
    }
    const vertexCount = this.pos.length / 3;
    const useUint16 = vertexCount <= 65535;
    return {
      positions: new Float32Array(this.pos),
      normals: new Float32Array(this.norm),
      colors: new Uint8Array(this.col),
      indices: useUint16 ? new Uint16Array(this.indices) : new Uint32Array(this.indices),
      indexComponentType: useUint16 ? 5123 : 5125,
      min,
      max,
      vertexCount,
      indexCount: this.indices.length
    };
  }
}

function splitAndBakeVertices(
  rawChunks: Map<number, Float32Array>,
  materialsById: Map<number, MaterialRecord>,
  aoStrength: number,
  pivotOffset: [number, number, number] = [0, 0, 0]
): {
  matte: MeshPrimitiveBuffers | null;
  emissiveByMat: Map<number, MeshPrimitiveBuffers>;
  translucent: MeshPrimitiveBuffers | null;
} {
  const matteBucket = new IndexedBucket();
  const emitBuckets = new Map<number, IndexedBucket>();
  const transBucket = new IndexedBucket();

  const [px, py, pz] = pivotOffset;

  for (const verts of rawChunks.values()) {
    for (let i = 0; i < verts.length; i += FLOATS_PER_VERTEX) {
      const x = verts[i];
      const y = verts[i + 1];
      const z = verts[i + 2];
      const faceIdx = Math.max(0, Math.min(5, Math.round(verts[i + 3])));
      const matId = Math.round(verts[i + 4]);
      const ao = verts[i + 5];

      const n = FACE_SPECS[faceIdx].normal;
      const mat = materialsById.get(matId);
      const rLin = mat ? srgbToLinear(mat.rgb[0]) : 0.7;
      const gLin = mat ? srgbToLinear(mat.rgb[1]) : 0.7;
      const bLin = mat ? srgbToLinear(mat.rgb[2]) : 0.7;

      // Bake subtle per-voxel jitter + sculpted per-vertex voxel AO directly into COLOR_0
      const vx = Math.floor(x - n[0] * 0.01);
      const vy = Math.floor(y - n[1] * 0.01);
      const vz = Math.floor(z - n[2] * 0.01);
      const jitter = mat ? (voxelHash(vx, vy, vz) - 0.5) * 1.4 * mat.jitter : 0;
      const aoCurve = 0.24 + 0.76 * Math.pow(Math.max(0, Math.min(1, ao)), 1.45);
      const aoMul = 1.0 - aoStrength * (1.0 - aoCurve);

      const isTranslucent = (mat?.opacity ?? 1) < 0.99;
      const isEmissive = !isTranslucent && (mat?.emissive ?? 0) > 0.05;
      const scaleCol = isEmissive || isTranslucent ? 1.0 : aoMul * (1.0 + jitter);
      const r8 = clampByte(rLin * scaleCol);
      const g8 = clampByte(gLin * scaleCol);
      const b8 = clampByte(bLin * scaleCol);

      if (isEmissive) {
        let bkt = emitBuckets.get(matId);
        if (!bkt) {
          bkt = new IndexedBucket();
          emitBuckets.set(matId, bkt);
        }
        bkt.pushVertex(x - px, y - py, z - pz, faceIdx, n[0], n[1], n[2], r8, g8, b8, 255);
      } else if (isTranslucent) {
        const a8 = clampByte(Math.max(0.04, Math.min(1, mat?.opacity ?? 0.6)));
        transBucket.pushVertex(x - px, y - py, z - pz, faceIdx, n[0], n[1], n[2], r8, g8, b8, a8);
      } else {
        matteBucket.pushVertex(x - px, y - py, z - pz, faceIdx, n[0], n[1], n[2], r8, g8, b8, 255);
      }
    }
  }

  const emissiveByMat = new Map<number, MeshPrimitiveBuffers>();
  for (const [mId, bkt] of emitBuckets) {
    const fin = bkt.finalize();
    if (fin) emissiveByMat.set(mId, fin);
  }

  return {
    matte: matteBucket.finalize(),
    emissiveByMat,
    translucent: transBucket.finalize()
  };
}

/**
 * Export a complete World (macro greedy-meshed chunks + deduplicated rotated micro-voxel instances
 * with indexed vertices, compact normalized UNSIGNED_BYTE COLOR_0, baked AO & emissive materials)
 * as a valid core glTF 2.0 binary `.glb` buffer.
 */
export function exportGlb(world: World): ExportResult {
  const matList = world.materials.list();
  const matMap = new Map<number, MaterialRecord>();
  for (const m of matList) matMap.set(m.id, m);

  const binChunks: Uint8Array[] = [];
  let binLength = 0;
  const bufferViews: Record<string, unknown>[] = [];
  const accessors: Record<string, unknown>[] = [];
  const meshes: Record<string, unknown>[] = [];
  const nodes: Record<string, unknown>[] = [];

  const appendBin = (typed: ArrayBufferView, target: 34962 | 34963 = 34962): number => {
    const raw = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
    // Pad start to 4-byte alignment
    const pad = (4 - (binLength % 4)) % 4;
    if (pad > 0) {
      binChunks.push(new Uint8Array(pad));
      binLength += pad;
    }
    const byteOffset = binLength;
    binChunks.push(new Uint8Array(raw));
    binLength += raw.byteLength;
    const bvIdx = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset, byteLength: raw.byteLength, target });
    return bvIdx;
  };

  const addPrimitive = (buf: MeshPrimitiveBuffers, materialIdx: number): Record<string, unknown> => {
    const posBv = appendBin(buf.positions, 34962);
    const posAcc = accessors.length;
    accessors.push({
      bufferView: posBv,
      componentType: 5126, // FLOAT
      count: buf.vertexCount,
      type: 'VEC3',
      min: buf.min,
      max: buf.max
    });

    const normBv = appendBin(buf.normals, 34962);
    const normAcc = accessors.length;
    accessors.push({
      bufferView: normBv,
      componentType: 5126, // FLOAT
      count: buf.vertexCount,
      type: 'VEC3'
    });

    const colBv = appendBin(buf.colors, 34962);
    const colAcc = accessors.length;
    accessors.push({
      bufferView: colBv,
      componentType: 5121, // UNSIGNED_BYTE
      normalized: true,
      count: buf.vertexCount,
      type: 'VEC4'
    });

    const idxBv = appendBin(buf.indices, 34963);
    const idxAcc = accessors.length;
    accessors.push({
      bufferView: idxBv,
      componentType: buf.indexComponentType,
      count: buf.indexCount,
      type: 'SCALAR'
    });

    return {
      attributes: { POSITION: posAcc, NORMAL: normAcc, COLOR_0: colAcc },
      indices: idxAcc,
      material: materialIdx,
      mode: 4 // TRIANGLES
    };
  };

  const gltfMaterials: Record<string, unknown>[] = [
    {
      name: 'voxel_matte',
      pbrMetallicRoughness: {
        baseColorFactor: [1, 1, 1, 1],
        metallicFactor: 0.0,
        roughnessFactor: 0.88
      }
    },
    {
      name: 'voxel_translucent',
      pbrMetallicRoughness: {
        baseColorFactor: [1, 1, 1, 1],
        metallicFactor: 0.0,
        roughnessFactor: 0.14
      },
      alphaMode: 'BLEND',
      doubleSided: true
    }
  ];
  const emissiveMatIndex = new Map<number, number>();
  let usesEmissiveExt = false;
  const getEmissiveMaterialIdx = (matId: number): number => {
    const existing = emissiveMatIndex.get(matId);
    if (existing !== undefined) return existing;
    const m = matMap.get(matId);
    const idx = gltfMaterials.length;
    const strength = Math.max(1, m?.emissive ?? 1);
    usesEmissiveExt = true;
    gltfMaterials.push({
      name: `voxel_emissive_${m?.name ?? matId}`,
      pbrMetallicRoughness: {
        baseColorFactor: [1, 1, 1, 1],
        metallicFactor: 0.0,
        roughnessFactor: 0.25
      },
      emissiveFactor: m
        ? [srgbToLinear(m.rgb[0]), srgbToLinear(m.rgb[1]), srgbToLinear(m.rgb[2])]
        : [1, 0.92, 0.72],
      extensions: {
        KHR_materials_emissive_strength: { emissiveStrength: strength }
      }
    });
    emissiveMatIndex.set(matId, idx);
    return idx;
  };

  const isTranslucent = (id: number): boolean => {
    const m = matMap.get(id);
    return m !== undefined && m.opacity < 0.99;
  };

  let totalVertices = 0;

  // 1. Macro World Geometry Node (centered horizontally on XZ, y=0 at ground base)
  const macroRaw = meshAllChunks(world.composite, isTranslucent);
  const macroBaked = splitAndBakeVertices(macroRaw, matMap, world.scene.aoStrength * 0.72);
  const macroPrims: Record<string, unknown>[] = [];
  if (macroBaked.matte) {
    macroPrims.push(addPrimitive(macroBaked.matte, 0));
    totalVertices += macroBaked.matte.vertexCount;
  }
  for (const [mId, buf] of macroBaked.emissiveByMat) {
    macroPrims.push(addPrimitive(buf, getEmissiveMaterialIdx(mId)));
    totalVertices += buf.vertexCount;
  }
  if (macroBaked.translucent) {
    macroPrims.push(addPrimitive(macroBaked.translucent, 1));
    totalVertices += macroBaked.translucent.vertexCount;
  }
  if (macroPrims.length > 0) {
    const meshIdx = meshes.length;
    meshes.push({ name: `${world.config.name}_macro`, primitives: macroPrims });
    nodes.push({ name: `${world.config.name}_macro`, mesh: meshIdx });
  }

  // 2. Deduplicated Rotated Multi-Scale Micro-Voxel Instances
  const { microAssets, microInstances } = collectLayerExtras(world.layers);
  const assetByName = new Map<string, MicroAssetDef>();
  const assetUsedMats = new Map<string, Set<number>>();
  for (const a of microAssets) {
    assetByName.set(a.name, a);
    const used = new Set<number>();
    for (const c of a.chunks) {
      for (let i = 0; i < c.rle.length; i += 2) {
        const val = c.rle[i];
        if (val > 0) used.add(val);
      }
    }
    assetUsedMats.set(a.name, used);
  }

  const microMeshIndex = new Map<string, number>();

  for (let idx = 0; idx < microInstances.length; idx++) {
    const inst: MicroInstance = microInstances[idx];
    const def = assetByName.get(inst.asset);
    if (!def) continue;

    // Normalize paletteMap to only non-identity entries for materials actually present in the asset
    const used = assetUsedMats.get(def.name);
    const effectiveMap = inst.paletteMap
      ? Object.entries(inst.paletteMap)
          .map(([k, v]) => [Number(k), v] as [number, number])
          .filter(([k, v]) => k !== v && (!used || used.has(k)))
          .sort((a, b) => a[0] - b[0])
      : [];
    const pKey = effectiveMap.length > 0 ? JSON.stringify(effectiveMap) : '';
    const pivot: [number, number, number] = inst.pivot ?? [def.size[0] * 0.5, 0, def.size[1] * 0.5];
    const meshKey = `${def.name}|${pKey}|${pivot.join(',')}`;

    let meshIdx = microMeshIndex.get(meshKey);
    if (meshIdx === undefined) {
      const localStore = ChunkStore.deserializeChunks(def.size[0], def.size[1], def.size[2], def.chunks);
      if (effectiveMap.length > 0) {
        const mapLookup = new Map<number, number>(effectiveMap);
        for (const chunk of localStore.chunks.values()) {
          for (let i = 0; i < chunk.length; i++) {
            const mapped = mapLookup.get(chunk[i]);
            if (mapped !== undefined) chunk[i] = mapped;
          }
        }
      }
      const raw = meshAllChunks(localStore, isTranslucent);
      const baked = splitAndBakeVertices(raw, matMap, world.scene.aoStrength * 0.72, pivot);
      const prims: Record<string, unknown>[] = [];
      if (baked.matte) {
        prims.push(addPrimitive(baked.matte, 0));
        totalVertices += baked.matte.vertexCount;
      }
      for (const [mId, buf] of baked.emissiveByMat) {
        prims.push(addPrimitive(buf, getEmissiveMaterialIdx(mId)));
        totalVertices += buf.vertexCount;
      }
      if (baked.translucent) {
        prims.push(addPrimitive(baked.translucent, 1));
        totalVertices += baked.translucent.vertexCount;
      }
      if (prims.length === 0) continue;
      meshIdx = meshes.length;
      meshes.push({ name: `micro_${def.name}`, primitives: prims });
      microMeshIndex.set(meshKey, meshIdx);
    }

    nodes.push({
      name: `${def.name}_${idx}`,
      mesh: meshIdx,
      translation: [inst.pos[0], inst.pos[1], inst.pos[2]],
      rotation: eulerToQuat(inst.yawDeg, inst.pitchDeg ?? 0, inst.rollDeg ?? 0),
      scale: [inst.scale, inst.scale, inst.scale]
    });
  }

  // Pad binary buffer to 4-byte boundary for GLB BIN chunk
  const binPad = (4 - (binLength % 4)) % 4;
  if (binPad > 0) {
    binChunks.push(new Uint8Array(binPad));
    binLength += binPad;
  }
  const binBuf = new Uint8Array(binLength);
  let writeOff = 0;
  for (const part of binChunks) {
    binBuf.set(part, writeOff);
    writeOff += part.byteLength;
  }

  const gltfJson = {
    asset: {
      version: '2.0',
      generator: 'voxel-agentic-genesis 0.5.0'
    },
    ...(usesEmissiveExt ? { extensionsUsed: ['KHR_materials_emissive_strength'] } : {}),
    scene: 0,
    scenes: [{ name: world.config.name, nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    materials: gltfMaterials,
    buffers: [{ byteLength: binBuf.byteLength }],
    bufferViews,
    accessors
  };

  const jsonRaw = new TextEncoder().encode(JSON.stringify(gltfJson));
  const jsonPad = (4 - (jsonRaw.byteLength % 4)) % 4;
  const jsonLen = jsonRaw.byteLength + jsonPad;

  const totalBytes = 12 + 8 + jsonLen + 8 + binBuf.byteLength;
  const glb = new Uint8Array(totalBytes);
  const dv = new DataView(glb.buffer);

  // 12-byte GLB header
  dv.setUint32(0, 0x46546c67, true); // 'glTF'
  dv.setUint32(4, 2, true);          // version 2
  dv.setUint32(8, totalBytes, true);

  // JSON chunk header + padded payload (spaces 0x20 per glTF spec)
  dv.setUint32(12, jsonLen, true);
  dv.setUint32(16, 0x4e4f534a, true); // 'JSON'
  glb.set(jsonRaw, 20);
  for (let i = 0; i < jsonPad; i++) glb[20 + jsonRaw.byteLength + i] = 0x20;

  // BIN chunk header + payload
  const binChunkStart = 20 + jsonLen;
  dv.setUint32(binChunkStart, binBuf.byteLength, true);
  dv.setUint32(binChunkStart + 4, 0x004e4942, true); // 'BIN\0'
  glb.set(binBuf, binChunkStart + 8);

  return {
    format: 'glb',
    bytes: glb,
    vertices: totalVertices,
    voxels: world.composite.countSolid()
  };
}
