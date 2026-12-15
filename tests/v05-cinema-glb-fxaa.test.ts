import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { World } from '../src/core/world.js';
import { createSceneConfig } from '../src/core/presets.js';
import { exportGlb } from '../src/export/glb.js';
import { checkFfmpegAvailable, computeRecordKeyframe, interpolateScene } from '../src/server/recorder.js';
import { Session } from '../src/mcp/session.js';
import { dispatchTool, TOOL_DEFINITIONS } from '../src/mcp/tools.js';

describe('v0.5.0 indexed GLB, FXAA renderer, turntable & world_record cinema recorder', () => {
  it('exports compact indexed glTF 2.0 (.glb) with normalized UNSIGNED_BYTE COLOR_0 and deduplicated identity paletteMaps', () => {
    const w = new World({ name: 'v05-glb-opt', size: [48, 48, 36], seed: 1 }, { preset: 'twilight' });
    w.execLayer({
      layer: 'base',
      order: 0,
      script: `
        const stone = ctx.mat('stone', { rgb: '#b8b0a0' });
        const glass = ctx.mat('glass', { rgb: '#cfeaf0', opacity: 0.22, surface: 'glass' });
        const glow = ctx.mat('glow', { rgb: '#ffcc70', emissive: 2.2 });
        ctx.terrain.plinth({ x1: 6, z1: 6, x2: 41, z2: 41, height: 6, shape: 'rounded', topMat: stone, sideMat: stone });
        ctx.prim.box(16, 7, 16, 30, 16, 30, glass);
      `
    });
    w.execLayer({
      layer: 'props',
      order: 10,
      script: `
        const lamp = ctx.micro.define('post', [4, 4, 12], m => {
          m.box(1, 0, 1, 2, 8, 2, 'stone');
          m.box(0, 9, 0, 3, 11, 3, 'glow');
        });
        // Place 3 instances: plain, identity paletteMap, and unused-key paletteMap -> all should share ONE mesh!
        ctx.micro.place(lamp, 10, 'ground', 10, { scale: 0.25 });
        ctx.micro.place(lamp, 14, 'ground', 10, { scale: 0.25, paletteMap: { stone: 'stone' } });
        ctx.micro.place(lamp, 18, 'ground', 10, { scale: 0.25, paletteMap: { glass: 'stone' } });
      `
    });

    const glb = exportGlb(w);
    const dv = new DataView(glb.bytes.buffer, glb.bytes.byteOffset, glb.bytes.byteLength);
    const jsonLen = dv.getUint32(12, true);
    const gltf = JSON.parse(new TextDecoder().decode(glb.bytes.subarray(20, 20 + jsonLen)).trim());

    expect(gltf.asset.generator).toContain('0.5.0');
    // 1 macro mesh + 1 shared micro mesh (all 3 lamp instances share 1 deduplicated mesh)
    expect(gltf.meshes.length).toBe(2);
    expect(gltf.nodes.length).toBe(4);

    for (const mesh of gltf.meshes) {
      for (const prim of mesh.primitives) {
        expect(typeof prim.indices).toBe('number');
        const idxAcc = gltf.accessors[prim.indices];
        expect([5123, 5125]).toContain(idxAcc.componentType);
        expect(idxAcc.count).toBeGreaterThan(0);

        const colAcc = gltf.accessors[prim.attributes.COLOR_0];
        expect(colAcc.componentType).toBe(5121); // UNSIGNED_BYTE
        expect(colAcc.normalized).toBe(true);
        expect(colAcc.type).toBe('VEC4');
      }
    }
  });

  it('computes deterministic keyframes for cinema, timelapse, orbit, and crane styles + smooth scene interpolation', () => {
    const day = createSceneConfig('golden-hour');
    const night = createSceneConfig('twilight');
    const mid = interpolateScene(day, night, 0.5);
    expect(mid.sunElevation).toBeCloseTo((day.sunElevation + night.sunElevation) * 0.5, 4);
    expect(mid.bloomStrength).toBeCloseTo((day.bloomStrength + night.bloomStrength) * 0.5, 4);

    const common = {
      totalFrames: 48,
      baseEye: [80, 60, 120] as [number, number, number],
      baseTarget: [40, 24, 40] as [number, number, number],
      boundsMinY: 0,
      boundsMaxY: 80,
      fov: 38,
      projection: 'perspective' as const,
      width: 1280,
      height: 720
    };

    const cStart = computeRecordKeyframe({ ...common, style: 'cinema', frame: 0 });
    const cMid = computeRecordKeyframe({ ...common, style: 'cinema', frame: 22 });
    const cEnd = computeRecordKeyframe({ ...common, style: 'cinema', frame: 47 });
    expect(cStart.phase).toBe('build');
    expect(cStart.sceneBlend).toBe(0);
    expect(cMid.phase).toBe('reveal');
    expect(cMid.sceneBlend).toBeGreaterThan(0);
    expect(cMid.sceneBlend).toBeLessThan(1);
    expect(cEnd.phase).toBe('showcase');
    expect(cEnd.sceneBlend).toBe(1);

    // Crane climbs from lower floors to upper floors
    const cr0 = computeRecordKeyframe({ ...common, style: 'crane', frame: 0 });
    const cr1 = computeRecordKeyframe({ ...common, style: 'crane', frame: 47 });
    expect((cr1.camera.target as number[])[1]).toBeGreaterThan((cr0.camera.target as number[])[1] + 40);

    // Orbit starts at baseEye and stays on circular radius
    const o0 = computeRecordKeyframe({ ...common, style: 'orbit', frame: 0 });
    const oHalf = computeRecordKeyframe({ ...common, style: 'orbit', frame: 24 });
    expect((o0.camera.eye as number[])[0]).toBeCloseTo(80, 3);
    expect((oHalf.camera.eye as number[])[0]).toBeCloseTo(0, 3);
  });

  it('registers world_record as the 9th MCP tool and records a real MP4 when ffmpeg is available', async () => {
    expect(TOOL_DEFINITIONS.length).toBe(9);
    expect(TOOL_DEFINITIONS.some(t => t.name === 'world_record')).toBe(true);

    if (!checkFfmpegAvailable()) return;

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vag-v05-rec-'));
    const session = new Session({ homeDir: tmp, port: 0 });
    try {
      await dispatchTool(session, 'world_open', { name: 'rec-smoke', size: [36, 36, 28], preset: 'twilight' });
      await dispatchTool(session, 'world_exec', {
        layer: 'base',
        script: `
          const s = ctx.mat('stone', { rgb: '#c2b8a3' });
          const g = ctx.mat('glow', { rgb: '#ffcc70', emissive: 2.4 });
          ctx.terrain.plinth({ x1: 4, z1: 4, x2: 31, z2: 31, height: 5, shape: 'rounded', topMat: s, sideMat: s });
          ctx.prim.box(14, 6, 14, 21, 15, 21, s);
          ctx.prim.box(16, 10, 21, 19, 13, 21, g);
          ctx.light(18, 12, 24, { color: '#ffc870', intensity: 2.5, radius: 16 });
        `
      });
      const outMp4 = path.join(tmp, 'smoke-orbit.mp4');
      const res = await dispatchTool(session, 'world_record', {
        style: 'orbit',
        width: 320,
        height: 180,
        fps: 12,
        durationSec: 2,
        overlay: true,
        path: outMp4
      });
      expect(res.isError).toBeUndefined();
      const info = JSON.parse(res.content[0].type === 'text' ? res.content[0].text : '{}');
      expect(info.format).toBe('mp4');
      expect(info.frames).toBe(24);
      expect(fs.existsSync(outMp4)).toBe(true);
      const buf = fs.readFileSync(outMp4);
      expect(buf.byteLength).toBeGreaterThan(2000);
      expect(buf.subarray(4, 8).toString('ascii')).toBe('ftyp');

      // Verify encoder failure (unsupported extension) surfaces cleanly as a tool error without crashing
      const badRes = await dispatchTool(session, 'world_record', {
        style: 'orbit',
        width: 320,
        height: 180,
        fps: 12,
        durationSec: 2,
        path: path.join(tmp, 'bad.unsupportedext')
      });
      expect(badRes.isError).toBe(true);
    } finally {
      await session.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }, 30000);
});
