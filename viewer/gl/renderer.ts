import type {
  Bounds3,
  CameraSpec,
  MaterialRecord,
  MicroAssetDef,
  MicroInstance,
  PointLightDef,
  SceneConfig,
  Vec3,
  WorldWireDelta,
  WorldWireState
} from '../../src/core/types.js';
import { ChunkStore, chunkKey } from '../../src/core/chunks.js';
import { packMaterialTextures } from '../../src/core/materials.js';
import { FLOATS_PER_VERTEX, meshChunkSplit } from '../../src/mesh/greedy.js';
import {
  cameraMatrices,
  mat4Identity,
  resolveCameraSpec,
  sunDirectionFromAngles,
  sunShadowBounds,
  type Mat4,
  type OrbitCamera
} from './camera.js';
import {
  BLUR_FS,
  COMPOSITE_FS,
  FULLSCREEN_VS,
  FXAA_FS,
  MAIN_FS,
  MAIN_VS,
  SHADOW_FS,
  SHADOW_VS,
  WIREFRAME_FS,
  WIREFRAME_VS
} from './shaders.js';

interface ChunkGpuBuffer {
  vao: WebGLVertexArrayObject;
  vbo: WebGLBuffer;
  vertexCount: number;
}

interface InstancedMicroBatch {
  vao: WebGLVertexArrayObject;
  vbo: WebGLBuffer;
  instVbo: WebGLBuffer;
  vertexCount: number;
  instanceCount: number;
}

const SHADOW_RES = 3072;
const MAX_LIGHTS = 48;
const IDENTITY_MAT4 = mat4Identity();

function buildInstanceModel(inst: MicroInstance, assetSize: [number, number, number]): Mat4 {
  const s = inst.scale;
  const yaw = (inst.yawDeg * Math.PI) / 180;
  const pitch = ((inst.pitchDeg ?? 0) * Math.PI) / 180;
  const roll = ((inst.rollDeg ?? 0) * Math.PI) / 180;

  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);

  const r00 = cy * cr + sy * sp * sr;
  const r01 = cp * sr;
  const r02 = -sy * cr + cy * sp * sr;

  const r10 = -cy * sr + sy * sp * cr;
  const r11 = cp * cr;
  const r12 = sy * sr + cy * sp * cr;

  const r20 = sy * cp;
  const r21 = -sp;
  const r22 = cy * cp;

  const px = inst.pivot ? inst.pivot[0] : assetSize[0] * 0.5;
  const py = inst.pivot ? inst.pivot[1] : 0;
  const pz = inst.pivot ? inst.pivot[2] : assetSize[1] * 0.5;

  const m = new Float32Array(16);
  m[0] = r00 * s; m[1] = r01 * s; m[2] = r02 * s; m[3] = 0;
  m[4] = r10 * s; m[5] = r11 * s; m[6] = r12 * s; m[7] = 0;
  m[8] = r20 * s; m[9] = r21 * s; m[10] = r22 * s; m[11] = 0;
  m[12] = inst.pos[0] - (m[0] * px + m[4] * py + m[8] * pz);
  m[13] = inst.pos[1] - (m[1] * px + m[5] * py + m[9] * pz);
  m[14] = inst.pos[2] - (m[2] * px + m[6] * py + m[10] * pz);
  m[15] = 1;
  return m;
}

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`Shader compile error: ${log}`);
  }
  return sh;
}

function linkProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`Program link error: ${log}`);
  }
  return prog;
}

interface BloomLevel {
  w: number;
  h: number;
  fboA: WebGLFramebuffer;
  texA: WebGLTexture;
  fboB: WebGLFramebuffer;
  texB: WebGLTexture;
}

interface RenderTargetBundle {
  w: number;
  h: number;
  sceneFbo: WebGLFramebuffer;
  colorTex: WebGLTexture;
  emissiveTex: WebGLTexture;
  depthTex: WebGLTexture;
  postFbo: WebGLFramebuffer;
  postTex: WebGLTexture;
  bloom: BloomLevel[];
}

export class VoxelGLRenderer {
  readonly gl: WebGL2RenderingContext;
  readonly canvas: HTMLCanvasElement;

  private shadowProg: WebGLProgram;
  private mainProg: WebGLProgram;
  private blurProg: WebGLProgram;
  private compositeProg: WebGLProgram;
  private fxaaProg: WebGLProgram;
  private wireframeProg: WebGLProgram;
  private wireVao: WebGLVertexArrayObject;
  private wireVbo: WebGLBuffer;

  private shadowFbo: WebGLFramebuffer;
  private shadowDepthTex: WebGLTexture;

  private albedoTex: WebGLTexture;
  private propsTex: WebGLTexture;
  private matTexSize: [number, number] = [256, 1];
  private translucentIds = new Set<number>();
  private emptyVao: WebGLVertexArrayObject;
  private identityInstVbo: WebGLBuffer;

  private chunkBuffers = new Map<number, ChunkGpuBuffer>();
  private translucentChunkBuffers = new Map<number, ChunkGpuBuffer>();
  private microBatches = new Map<string, InstancedMicroBatch>();
  private translucentMicroBatches = new Map<string, InstancedMicroBatch>();
  private allLights: PointLightDef[] = [];

  private targets: RenderTargetBundle | null = null;
  private hdrFormat: number;

  worldSize: [number, number, number] = [64, 64, 48];
  bounds: Bounds3 | null = null;
  scene!: SceneConfig;
  camera: OrbitCamera;
  store: ChunkStore | null = null;
  selectedVoxel: Vec3 | null = null;
  private layerBounds = new Map<string, Bounds3 | null>();

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance'
    });
    if (!gl) throw new Error('WebGL2 is required for voxel-agentic-genesis.');
    this.gl = gl;
    this.canvas = canvas;

    const floatExt = gl.getExtension('EXT_color_buffer_float');
    this.hdrFormat = floatExt ? gl.RGBA16F : gl.RGBA8;

    this.shadowProg = linkProgram(gl, SHADOW_VS, SHADOW_FS);
    this.mainProg = linkProgram(gl, MAIN_VS, MAIN_FS);
    this.blurProg = linkProgram(gl, FULLSCREEN_VS, BLUR_FS);
    this.compositeProg = linkProgram(gl, FULLSCREEN_VS, COMPOSITE_FS);
    this.fxaaProg = linkProgram(gl, FULLSCREEN_VS, FXAA_FS);
    this.wireframeProg = linkProgram(gl, WIREFRAME_VS, WIREFRAME_FS);

    // 12-edge inflated unit cube for 3D selected-voxel highlight box
    const lo = -0.025;
    const hi = 1.025;
    const wireVerts = new Float32Array([
      lo, lo, lo, hi, lo, lo,  hi, lo, lo, hi, lo, hi,  hi, lo, hi, lo, lo, hi,  lo, lo, hi, lo, lo, lo,
      lo, hi, lo, hi, hi, lo,  hi, hi, lo, hi, hi, hi,  hi, hi, hi, lo, hi, hi,  lo, hi, hi, lo, hi, lo,
      lo, lo, lo, lo, hi, lo,  hi, lo, lo, hi, hi, lo,  hi, lo, hi, hi, hi, hi,  lo, lo, hi, lo, hi, hi
    ]);
    this.wireVao = gl.createVertexArray()!;
    this.wireVbo = gl.createBuffer()!;
    gl.bindVertexArray(this.wireVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.wireVbo);
    gl.bufferData(gl.ARRAY_BUFFER, wireVerts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
    gl.bindVertexArray(null);

    this.emptyVao = gl.createVertexArray()!;
    this.identityInstVbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.identityInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, IDENTITY_MAT4, gl.STATIC_DRAW);

    this.shadowDepthTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.shadowDepthTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW_RES, SHADOW_RES, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.shadowFbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowDepthTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    this.albedoTex = this.createDataTex();
    this.propsTex = this.createDataTex();

    this.camera = resolveCameraSpec(null, this.worldSize, 'isometric', 1.33);
  }

  private createDataTex(): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  private createColorTex(w: number, h: number, internalFormat: number, linear: boolean): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    const type = internalFormat === gl.RGBA16F ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, gl.RGBA, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  private disposeTargets(t: RenderTargetBundle | null): void {
    if (!t) return;
    const gl = this.gl;
    gl.deleteFramebuffer(t.sceneFbo);
    gl.deleteTexture(t.colorTex);
    gl.deleteTexture(t.emissiveTex);
    gl.deleteTexture(t.depthTex);
    gl.deleteFramebuffer(t.postFbo);
    gl.deleteTexture(t.postTex);
    for (const lv of t.bloom) {
      gl.deleteFramebuffer(lv.fboA);
      gl.deleteFramebuffer(lv.fboB);
      gl.deleteTexture(lv.texA);
      gl.deleteTexture(lv.texB);
    }
  }

  private ensureTargets(w: number, h: number): RenderTargetBundle {
    if (this.targets && this.targets.w === w && this.targets.h === h) return this.targets;
    this.disposeTargets(this.targets);
    const gl = this.gl;
    const colorTex = this.createColorTex(w, h, this.hdrFormat, true);
    const emissiveTex = this.createColorTex(w, h, this.hdrFormat, true);
    const depthTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, depthTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const sceneFbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colorTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, emissiveTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthTex, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);

    // 4-level progressive mip bloom chain (1/2, 1/4, 1/8, 1/16) for soft atmospheric lantern halos
    const bloom: BloomLevel[] = [];
    for (let lvl = 1; lvl <= 4; lvl++) {
      const bw = Math.max(1, Math.floor(w / (1 << lvl)));
      const bh = Math.max(1, Math.floor(h / (1 << lvl)));
      const texA = this.createColorTex(bw, bh, this.hdrFormat, true);
      const fboA = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fboA);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texA, 0);

      const texB = this.createColorTex(bw, bh, this.hdrFormat, true);
      const fboB = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fboB);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texB, 0);
      bloom.push({ w: bw, h: bh, fboA, texA, fboB, texB });
    }

    const postTex = this.createColorTex(w, h, gl.RGBA8, true);
    const postFbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, postFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, postTex, 0);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.targets = { w, h, sceneFbo, colorTex, emissiveTex, depthTex, postFbo, postTex, bloom };
    return this.targets;
  }

  private isTranslucentMat = (id: number): boolean => this.translucentIds.has(id);

  private uploadMaterials(materials: MaterialRecord[]): void {
    const gl = this.gl;
    this.translucentIds.clear();
    for (const m of materials) {
      if (m.opacity < 0.99) this.translucentIds.add(m.id);
    }
    const packed = packMaterialTextures(materials);
    this.matTexSize = [packed.width, packed.height];
    gl.bindTexture(gl.TEXTURE_2D, this.albedoTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, packed.width, packed.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, packed.albedo);
    gl.bindTexture(gl.TEXTURE_2D, this.propsTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, packed.width, packed.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, packed.props);
  }

  private bindInstancedMatrixAttribs(instVbo: WebGLBuffer): void {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    for (let col = 0; col < 4; col++) {
      const loc = 4 + col;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 64, col * 16);
      gl.vertexAttribDivisor(loc, 1);
    }
  }

  private bindVoxelVertexAttribs(vbo: WebGLBuffer): void {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const stride = FLOATS_PER_VERTEX * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 16);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 20);
  }

  private clearChunks(): void {
    const gl = this.gl;
    for (const map of [this.chunkBuffers, this.translucentChunkBuffers]) {
      for (const buf of map.values()) {
        gl.deleteVertexArray(buf.vao);
        gl.deleteBuffer(buf.vbo);
      }
      map.clear();
    }
  }

  private clearMicroBatches(): void {
    const gl = this.gl;
    for (const map of [this.microBatches, this.translucentMicroBatches]) {
      for (const b of map.values()) {
        gl.deleteVertexArray(b.vao);
        gl.deleteBuffer(b.vbo);
        gl.deleteBuffer(b.instVbo);
      }
      map.clear();
    }
  }

  private uploadChunkToMap(map: Map<number, ChunkGpuBuffer>, key: number, verts: Float32Array): void {
    const gl = this.gl;
    const existing = map.get(key);
    if (verts.length === 0) {
      if (existing) {
        gl.deleteVertexArray(existing.vao);
        gl.deleteBuffer(existing.vbo);
        map.delete(key);
      }
      return;
    }
    const vao = existing?.vao ?? gl.createVertexArray()!;
    const vbo = existing?.vbo ?? gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    this.bindVoxelVertexAttribs(vbo);
    this.bindInstancedMatrixAttribs(this.identityInstVbo);
    gl.bindVertexArray(null);
    map.set(key, { vao, vbo, vertexCount: verts.length / FLOATS_PER_VERTEX });
  }

  private uploadChunkSplit(key: number, opaque: Float32Array, translucent: Float32Array): void {
    this.uploadChunkToMap(this.chunkBuffers, key, opaque);
    this.uploadChunkToMap(this.translucentChunkBuffers, key, translucent);
  }

  /**
   * Group all micro-instances by (assetName + paletteMap) into hardware GPU-instanced batches:
   * 1,000 trees/lamps/flower boxes render in just a handful of `gl.drawArraysInstanced` calls!
   */
  private rebuildMicroBatches(assets: MicroAssetDef[], instances: MicroInstance[]): void {
    this.clearMicroBatches();
    const gl = this.gl;
    const assetByName = new Map<string, MicroAssetDef>();
    for (const a of assets) assetByName.set(a.name, a);

    const groups = new Map<string, { def: MicroAssetDef; paletteMap?: Record<number, number>; models: Mat4[] }>();
    for (const inst of instances) {
      const def = assetByName.get(inst.asset);
      if (!def) continue;
      const pKey = inst.paletteMap
        ? JSON.stringify(Object.entries(inst.paletteMap).sort((a, b) => Number(a[0]) - Number(b[0])))
        : '';
      const key = `${def.name}|${pKey}`;
      let grp = groups.get(key);
      if (!grp) {
        grp = { def, paletteMap: inst.paletteMap, models: [] };
        groups.set(key, grp);
      }
      grp.models.push(buildInstanceModel(inst, def.size));
    }

    for (const [key, grp] of groups) {
      const [aw, ad, ah] = grp.def.size;
      const localStore = ChunkStore.deserializeChunks(aw, ad, ah, grp.def.chunks);
      if (grp.paletteMap) {
        for (const chunk of localStore.chunks.values()) {
          for (let i = 0; i < chunk.length; i++) {
            const mapped = grp.paletteMap[chunk[i]];
            if (mapped !== undefined) chunk[i] = mapped;
          }
        }
      }
      const opaqueParts: Float32Array[] = [];
      const transParts: Float32Array[] = [];
      let opaqueFloats = 0;
      let transFloats = 0;
      for (const cKey of localStore.chunks.keys()) {
        const split = meshChunkSplit(localStore, cKey, this.isTranslucentMat);
        if (split.opaque.length > 0) {
          opaqueParts.push(split.opaque);
          opaqueFloats += split.opaque.length;
        }
        if (split.translucent.length > 0) {
          transParts.push(split.translucent);
          transFloats += split.translucent.length;
        }
      }
      if (opaqueFloats === 0 && transFloats === 0) continue;

      const instData = new Float32Array(grp.models.length * 16);
      for (let i = 0; i < grp.models.length; i++) {
        instData.set(grp.models[i], i * 16);
      }

      const uploadBatch = (parts: Float32Array[], totalFloats: number, target: Map<string, InstancedMicroBatch>) => {
        if (totalFloats === 0) return;
        const verts = new Float32Array(totalFloats);
        let off = 0;
        for (const v of parts) {
          verts.set(v, off);
          off += v.length;
        }
        const vao = gl.createVertexArray()!;
        const vbo = gl.createBuffer()!;
        const instVbo = gl.createBuffer()!;
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
        this.bindVoxelVertexAttribs(vbo);

        gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
        gl.bufferData(gl.ARRAY_BUFFER, instData, gl.STATIC_DRAW);
        this.bindInstancedMatrixAttribs(instVbo);
        gl.bindVertexArray(null);

        target.set(key, {
          vao,
          vbo,
          instVbo,
          vertexCount: verts.length / FLOATS_PER_VERTEX,
          instanceCount: grp.models.length
        });
      };

      uploadBatch(opaqueParts, opaqueFloats, this.microBatches);
      uploadBatch(transParts, transFloats, this.translucentMicroBatches);
    }
  }

  loadWorld(state: WorldWireState, resetCamera = false): void {
    this.worldSize = state.config.size;
    this.bounds = state.bounds;
    this.scene = state.scene;
    this.allLights = state.lights ?? [];
    this.layerBounds.clear();
    for (const l of state.layers) this.layerBounds.set(l.name, l.bounds);

    this.uploadMaterials(state.materials);
    const [w, d, h] = state.config.size;
    this.store = ChunkStore.deserializeChunks(w, d, h, state.chunks);

    this.clearChunks();
    for (const sc of state.chunks) {
      const key = chunkKey(sc.cx, sc.cy, sc.cz);
      const split = meshChunkSplit(this.store, key, this.isTranslucentMat);
      if (split.opaque.length > 0 || split.translucent.length > 0) {
        this.uploadChunkSplit(key, split.opaque, split.translucent);
      }
    }

    this.rebuildMicroBatches(state.microAssets ?? [], state.microInstances ?? []);

    if (resetCamera) {
      const aspect = Math.max(1, this.canvas.width) / Math.max(1, this.canvas.height);
      const hero = this.scene.heroCamera;
      this.camera = resolveCameraSpec(
        this.bounds,
        this.worldSize,
        hero?.projection ?? this.scene.projection,
        aspect,
        hero ? { eye: hero.eye, target: hero.target, fov: hero.fov, projection: hero.projection } : undefined
      );
    }
  }

  patchDelta(delta: WorldWireDelta): void {
    if (!this.store) return;
    this.bounds = delta.bounds;
    this.scene = delta.scene;
    this.allLights = delta.lights ?? [];
    this.layerBounds.clear();
    for (const l of delta.layers) this.layerBounds.set(l.name, l.bounds);
    this.uploadMaterials(delta.materials);

    const touched = new Set<number>(delta.removedKeys);
    for (const key of delta.removedKeys) {
      this.store.chunks.delete(key);
      this.uploadChunkSplit(key, new Float32Array(0), new Float32Array(0));
    }
    for (const sc of delta.chunks) {
      const data = new Uint16Array(4096);
      let pos = 0;
      for (let i = 0; i < sc.rle.length; i += 2) {
        const val = sc.rle[i];
        const count = sc.rle[i + 1];
        if (val !== 0) data.fill(val, pos, pos + count);
        pos += count;
      }
      const key = chunkKey(sc.cx, sc.cy, sc.cz);
      this.store.chunks.set(key, data);
      touched.add(key);
    }
    for (const key of touched) {
      if (this.store.chunks.has(key)) {
        const split = meshChunkSplit(this.store, key, this.isTranslucentMat);
        this.uploadChunkSplit(key, split.opaque, split.translucent);
      }
    }
    this.rebuildMicroBatches(delta.microAssets ?? [], delta.microInstances ?? []);
  }

  /** Update lighting/atmosphere scene config without re-meshing chunk geometry. */
  updateScene(scene: SceneConfig): void {
    this.scene = scene;
  }

  /** Apply an agent/preset CameraSpec to the interactive viewport camera (for Follow Agent mode). */
  applyCameraSpec(spec?: CameraSpec): void {
    if (!this.scene) return;
    const aspect = Math.max(1, this.canvas.width) / Math.max(1, this.canvas.height);
    const targetBounds = spec?.layer ? (this.layerBounds.get(spec.layer) ?? this.bounds) : this.bounds;
    this.camera = resolveCameraSpec(targetBounds, this.worldSize, this.scene.projection, aspect, spec);
  }

  /** Project a 3D world coordinate into CSS pixel coordinates relative to the canvas viewport. */
  projectWorldToCss(pos: Vec3): { x: number; y: number; visible: boolean } {
    const rect = this.canvas.getBoundingClientRect();
    const aspect = Math.max(1, this.canvas.width) / Math.max(1, this.canvas.height);
    const { viewProj } = cameraMatrices(this.camera, aspect);
    const cx = viewProj[0] * pos[0] + viewProj[4] * pos[1] + viewProj[8] * pos[2] + viewProj[12];
    const cy = viewProj[1] * pos[0] + viewProj[5] * pos[1] + viewProj[9] * pos[2] + viewProj[13];
    const cz = viewProj[2] * pos[0] + viewProj[6] * pos[1] + viewProj[10] * pos[2] + viewProj[14];
    const cw = viewProj[3] * pos[0] + viewProj[7] * pos[1] + viewProj[11] * pos[2] + viewProj[15];
    if (cw <= 0.001) return { x: 0, y: 0, visible: false };
    const ndcX = cx / cw;
    const ndcY = cy / cw;
    const ndcZ = cz / cw;
    const visible = ndcZ >= -1 && ndcZ <= 1 && ndcX >= -1.1 && ndcX <= 1.1 && ndcY >= -1.1 && ndcY <= 1.1;
    return {
      x: (ndcX * 0.5 + 0.5) * rect.width,
      y: (0.5 - ndcY * 0.5) * rect.height,
      visible
    };
  }

  private drawOpaqueGeometry(): void {
    const gl = this.gl;
    for (const buf of this.chunkBuffers.values()) {
      gl.bindVertexArray(buf.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, buf.vertexCount, 1);
    }
    for (const batch of this.microBatches.values()) {
      gl.bindVertexArray(batch.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, batch.vertexCount, batch.instanceCount);
    }
  }

  private drawTranslucentGeometry(): void {
    const gl = this.gl;
    for (const buf of this.translucentChunkBuffers.values()) {
      gl.bindVertexArray(buf.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, buf.vertexCount, 1);
    }
    for (const batch of this.translucentMicroBatches.values()) {
      gl.bindVertexArray(batch.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, batch.vertexCount, batch.instanceCount);
    }
  }

  /** Pick the 48 most camera-relevant lights per frame (fixes silent slice truncation on dense worlds). */
  private pickLights(cam: OrbitCamera): PointLightDef[] {
    const L = this.allLights;
    if (L.length <= MAX_LIGHTS) return L;
    const [tx, ty, tz] = cam.target;
    const reach2 = Math.max(64, cam.distance * cam.distance * 0.25);
    return L.map(l => {
      const d2 = (l.pos[0] - tx) ** 2 + (l.pos[1] - ty) ** 2 + (l.pos[2] - tz) ** 2;
      return { l, s: (l.intensity * l.radius * l.radius) / (1 + d2 / reach2) };
    })
      .sort((a, b) => b.s - a.s)
      .slice(0, MAX_LIGHTS)
      .map(e => e.l);
  }

  render(cameraOverride?: OrbitCamera, outFbo: WebGLFramebuffer | null = null, outW?: number, outH?: number): void {
    if (!this.scene) return;
    const gl = this.gl;
    const width = outW ?? this.canvas.width;
    const height = outH ?? this.canvas.height;
    if (width <= 0 || height <= 0) return;

    const cam = cameraOverride ?? this.camera;
    const aspect = width / height;
    const { eye, viewProj, invViewProj } = cameraMatrices(cam, aspect);
    const sunDir = sunDirectionFromAngles(this.scene.sunAzimuth, this.scene.sunElevation);
    const shadowInfo = sunShadowBounds(this.bounds, this.worldSize, sunDir);
    const lightViewProj = shadowInfo.matrix;

    // --- Pass 1: Hardware-Instanced Shadow Depth ---
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, SHADOW_RES, SHADOW_RES);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.shadowProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.shadowProg, 'uLightViewProj'), false, lightViewProj);
    this.drawOpaqueGeometry();

    // --- Pass 2: Hardware-Instanced Main Scene HDR + Emissive MRT ---
    const tgt = this.ensureTargets(width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, tgt.sceneFbo);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.mainProg);
    const u = (name: string) => gl.getUniformLocation(this.mainProg, name);
    gl.uniformMatrix4fv(u('uViewProj'), false, viewProj);
    gl.uniformMatrix4fv(u('uLightViewProj'), false, lightViewProj);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.albedoTex);
    gl.uniform1i(u('uAlbedoTex'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.propsTex);
    gl.uniform1i(u('uPropsTex'), 1);
    gl.uniform2i(u('uMatTexSize'), this.matTexSize[0], this.matTexSize[1]);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowDepthTex);
    gl.uniform1i(u('uShadowMap'), 2);
    gl.uniform1f(u('uShadowTexelSize'), 1 / SHADOW_RES);
    gl.uniform1f(u('uShadowDepthRange'), shadowInfo.depthRange);

    gl.uniform3fv(u('uCameraPos'), eye);
    gl.uniform3fv(u('uSunDir'), sunDir);
    gl.uniform3f(u('uSunColor'), this.scene.sunColor[0] / 255, this.scene.sunColor[1] / 255, this.scene.sunColor[2] / 255);
    gl.uniform1f(u('uSunIntensity'), this.scene.sunIntensity);
    gl.uniform3f(u('uSkyTop'), this.scene.skyTop[0] / 255, this.scene.skyTop[1] / 255, this.scene.skyTop[2] / 255);
    gl.uniform3f(u('uSkyHorizon'), this.scene.skyHorizon[0] / 255, this.scene.skyHorizon[1] / 255, this.scene.skyHorizon[2] / 255);
    gl.uniform3f(u('uGroundBounce'), this.scene.groundBounce[0] / 255, this.scene.groundBounce[1] / 255, this.scene.groundBounce[2] / 255);
    gl.uniform1f(u('uAmbientIntensity'), this.scene.ambientIntensity);
    gl.uniform1f(u('uAoStrength'), this.scene.aoStrength);
    gl.uniform3f(u('uFogColor'), this.scene.fogColor[0] / 255, this.scene.fogColor[1] / 255, this.scene.fogColor[2] / 255);
    gl.uniform1f(u('uFogDensity'), this.scene.fogDensity);
    gl.uniform1f(u('uFogStart'), cam.distance * 1.15);

    const lights = this.pickLights(cam);
    const count = Math.min(MAX_LIGHTS, lights.length);
    gl.uniform1i(u('uLightCount'), count);
    if (count > 0) {
      const posRad = new Float32Array(count * 4);
      const colInt = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        const l = lights[i];
        posRad[i * 4] = l.pos[0];
        posRad[i * 4 + 1] = l.pos[1];
        posRad[i * 4 + 2] = l.pos[2];
        posRad[i * 4 + 3] = l.radius;
        colInt[i * 4] = l.color[0] / 255;
        colInt[i * 4 + 1] = l.color[1] / 255;
        colInt[i * 4 + 2] = l.color[2] / 255;
        colInt[i * 4 + 3] = l.intensity;
      }
      gl.uniform4fv(u('uLightPosRad'), posRad);
      gl.uniform4fv(u('uLightColInt'), colInt);
    }

    // Pass 2a: Opaque geometry
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    this.drawOpaqueGeometry();

    // Pass 2b: Order-independent nearest-layer translucent depth-peel (water & glass!)
    // Eliminates back-face Fresnel blowout & double-wall stacking, and writes nearest depth so glass-over-sky renders cleanly!
    if (this.translucentChunkBuffers.size > 0 || this.translucentMicroBatches.size > 0) {
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      // (i) Depth pre-pass: resolve nearest front translucent layer & record depth for composite sky test
      gl.colorMask(false, false, false, false);
      gl.depthMask(true);
      gl.depthFunc(gl.LESS);
      this.drawTranslucentGeometry();
      // (ii) Shade only the resolved nearest translucent surface: single clean alpha blend per pixel
      gl.colorMask(true, true, true, true);
      gl.depthMask(false);
      gl.depthFunc(gl.EQUAL);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.drawTranslucentGeometry();
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.depthFunc(gl.LESS);
    }

    // --- Pass 3: 4-Level Progressive Mip Emissive Bloom ---
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.emptyVao);
    gl.useProgram(this.blurProg);
    const bu = (name: string) => gl.getUniformLocation(this.blurProg, name);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(bu('uTex'), 0);

    let blurSrc: WebGLTexture = tgt.emissiveTex;
    for (const lv of tgt.bloom) {
      gl.viewport(0, 0, lv.w, lv.h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, lv.fboA);
      gl.bindTexture(gl.TEXTURE_2D, blurSrc);
      gl.uniform2f(bu('uTexelStep'), 1.0 / lv.w, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, lv.fboB);
      gl.bindTexture(gl.TEXTURE_2D, lv.texA);
      gl.uniform2f(bu('uTexelStep'), 0, 1.0 / lv.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      blurSrc = lv.texB;
    }

    // --- Pass 4: Composite + Cross-Scale Depth SSAO + DOF + Sky + ACES -> postFbo ---
    gl.bindFramebuffer(gl.FRAMEBUFFER, tgt.postFbo);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.compositeProg);
    const cu = (name: string) => gl.getUniformLocation(this.compositeProg, name);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tgt.colorTex);
    gl.uniform1i(cu('uSceneTex'), 0);

    for (let i = 0; i < 4; i++) {
      gl.activeTexture(gl.TEXTURE1 + i);
      gl.bindTexture(gl.TEXTURE_2D, tgt.bloom[i].texB);
      gl.uniform1i(cu(`uBloom${i}`), 1 + i);
    }

    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, tgt.depthTex);
    gl.uniform1i(cu('uDepthTex'), 5);

    gl.uniformMatrix4fv(cu('uInvViewProj'), false, invViewProj);
    gl.uniform3fv(cu('uCameraPos'), eye);
    gl.uniform3fv(cu('uSunDir'), sunDir);
    gl.uniform3f(cu('uSunColor'), this.scene.sunColor[0] / 255, this.scene.sunColor[1] / 255, this.scene.sunColor[2] / 255);
    gl.uniform2f(cu('uInvRes'), 1 / width, 1 / height);
    gl.uniform1f(cu('uBloomStrength'), this.scene.bloomStrength);
    gl.uniform1f(cu('uDofStrength'), this.scene.dofStrength ?? 0);
    gl.uniform1f(cu('uSsaoStrength'), 0.42 * this.scene.aoStrength);
    gl.uniform1f(cu('uExposure'), this.scene.exposure);
    gl.uniform3f(cu('uBgColor'), this.scene.bgColor[0] / 255, this.scene.bgColor[1] / 255, this.scene.bgColor[2] / 255);
    gl.uniform3f(cu('uSkyTop'), this.scene.skyTop[0] / 255, this.scene.skyTop[1] / 255, this.scene.skyTop[2] / 255);
    gl.uniform3f(cu('uSkyHorizon'), this.scene.skyHorizon[0] / 255, this.scene.skyHorizon[1] / 255, this.scene.skyHorizon[2] / 255);
    gl.uniform1f(cu('uUseSkyDome'), this.scene.useSkyDome ? 1 : 0);

    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // --- Pass 5: Luminance-Guided FXAA Anti-Aliasing -> outFbo ---
    gl.bindFramebuffer(gl.FRAMEBUFFER, outFbo);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.fxaaProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tgt.postTex);
    gl.uniform1i(gl.getUniformLocation(this.fxaaProg, 'uTex'), 0);
    gl.uniform2f(gl.getUniformLocation(this.fxaaProg, 'uInvRes'), 1 / width, 1 / height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);

    // Interactive 3D selected-voxel highlight box (skip during offscreen MCP PNG captures)
    if (outFbo === null && this.selectedVoxel) {
      gl.useProgram(this.wireframeProg);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.wireframeProg, 'uViewProj'), false, viewProj);
      gl.uniform3f(
        gl.getUniformLocation(this.wireframeProg, 'uBoxPos'),
        this.selectedVoxel[0],
        this.selectedVoxel[1],
        this.selectedVoxel[2]
      );
      gl.uniform4f(gl.getUniformLocation(this.wireframeProg, 'uColor'), 1.0, 0.78, 0.12, 1.0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(this.wireVao);
      gl.drawArrays(gl.LINES, 0, 24);
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
    }
  }

  capturePngDataUrl(spec?: CameraSpec): string {
    const gl = this.gl;
    const width = Math.max(128, Math.min(2048, Math.floor(spec?.width ?? 900)));
    const height = Math.max(128, Math.min(2048, Math.floor(spec?.height ?? 720)));
    const targetBounds = spec?.layer ? (this.layerBounds.get(spec.layer) ?? this.bounds) : this.bounds;
    const effectiveSpec: CameraSpec | undefined =
      !spec?.eye && !spec?.layer && !spec?.box && (!spec?.preset || spec.preset === 'hero') && this.scene.heroCamera
        ? {
            ...spec,
            eye: this.scene.heroCamera.eye,
            target: this.scene.heroCamera.target,
            fov: spec?.fov ?? this.scene.heroCamera.fov,
            projection: spec?.projection ?? this.scene.heroCamera.projection
          }
        : spec;
    const cam = resolveCameraSpec(targetBounds, this.worldSize, this.scene.projection, width / height, effectiveSpec, this.bounds);

    const outTex = this.createColorTex(width, height, gl.RGBA8, false);
    const outFbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, outFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, outTex, 0);

    this.render(cam, outFbo, width, height);

    const pixels = new Uint8Array(width * height * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, outFbo);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(outFbo);
    gl.deleteTexture(outTex);

    const tmp = document.createElement('canvas');
    tmp.width = width;
    tmp.height = height;
    const ctx2d = tmp.getContext('2d')!;
    const img = ctx2d.createImageData(width, height);
    const rowBytes = width * 4;
    for (let y = 0; y < height; y++) {
      const srcOff = (height - 1 - y) * rowBytes;
      const dstOff = y * rowBytes;
      img.data.set(pixels.subarray(srcOff, srcOff + rowBytes), dstOff);
    }
    ctx2d.putImageData(img, 0, 0);
    return tmp.toDataURL('image/png');
  }

  dispose(): void {
    this.clearChunks();
    this.clearMicroBatches();
    this.disposeTargets(this.targets);
    const gl = this.gl;
    gl.deleteBuffer(this.identityInstVbo);
    gl.deleteVertexArray(this.wireVao);
    gl.deleteBuffer(this.wireVbo);
    gl.deleteFramebuffer(this.shadowFbo);
    gl.deleteTexture(this.shadowDepthTex);
    gl.deleteTexture(this.albedoTex);
    gl.deleteTexture(this.propsTex);
    gl.deleteVertexArray(this.emptyVao);
    gl.deleteProgram(this.shadowProg);
    gl.deleteProgram(this.mainProg);
    gl.deleteProgram(this.blurProg);
    gl.deleteProgram(this.compositeProg);
    gl.deleteProgram(this.fxaaProg);
    gl.deleteProgram(this.wireframeProg);
  }
}
