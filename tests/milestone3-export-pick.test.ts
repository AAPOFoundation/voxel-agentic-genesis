import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Session } from '../src/mcp/session.js';
import { dispatchTool, TOOL_DEFINITIONS } from '../src/mcp/tools.js';
import { exportGlb } from '../src/export/glb.js';
import { exportHtml } from '../src/export/html.js';
import { exportVox } from '../src/export/vox.js';
import { meshChunkSplit } from '../src/mesh/greedy.js';
import { resolveCameraSpec } from '../viewer/gl/camera.js';
import { pickVoxel } from '../viewer/gl/pick.js';
import { buildSantoriniVilla } from '../examples/santorini-villa.js';
import { buildBellemontStreet } from '../examples/bellemont-street.js';

function parseGlb(bytes: Uint8Array): {
  magic: number;
  version: number;
  length: number;
  json: Record<string, unknown>;
  binLength: number;
} {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = dv.getUint32(0, true);
  const version = dv.getUint32(4, true);
  const length = dv.getUint32(8, true);

  const jsonLen = dv.getUint32(12, true);
  const jsonType = dv.getUint32(16, true);
  expect(jsonType).toBe(0x4e4f534a); // "JSON"
  const jsonText = new TextDecoder().decode(bytes.subarray(20, 20 + jsonLen)).trim();
  const json = JSON.parse(jsonText) as Record<string, unknown>;

  const binStart = 20 + jsonLen;
  const binLen = dv.getUint32(binStart, true);
  const binType = dv.getUint32(binStart + 4, true);
  expect(binType).toBe(0x004e4942); // "BIN\0"
  expect(binStart + 8 + binLen).toBe(length);

  return { magic, version, length, json, binLength: binLen };
}

function parseVox(bytes: Uint8Array): {
  magic: string;
  version: number;
  size: [number, number, number];
  voxelCount: number;
  hasRgba: boolean;
} {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const version = dv.getUint32(4, true);
  const mainId = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  expect(mainId).toBe('MAIN');

  let offset = 20;
  let size: [number, number, number] = [0, 0, 0];
  let voxelCount = 0;
  let hasRgba = false;

  while (offset + 12 <= bytes.byteLength) {
    const id = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
    const contentSize = dv.getUint32(offset + 4, true);
    const childrenSize = dv.getUint32(offset + 8, true);
    const body = offset + 12;

    if (id === 'SIZE') {
      size = [dv.getUint32(body, true), dv.getUint32(body + 4, true), dv.getUint32(body + 8, true)];
    } else if (id === 'XYZI') {
      voxelCount = dv.getUint32(body, true);
      expect(contentSize).toBe(4 + voxelCount * 4);
      // Spot-check first and last voxel stay inside SIZE bounds and have palette index 1..255
      for (const idx of [0, Math.max(0, voxelCount - 1)]) {
        const off = body + 4 + idx * 4;
        expect(bytes[off]).toBeLessThan(size[0]);
        expect(bytes[off + 1]).toBeLessThan(size[1]);
        expect(bytes[off + 2]).toBeLessThan(size[2]);
        expect(bytes[off + 3]).toBeGreaterThanOrEqual(1);
      }
    } else if (id === 'RGBA') {
      expect(contentSize).toBe(256 * 4);
      hasRgba = true;
    }

    offset = body + contentSize + childrenSize;
  }

  return { magic, version, size, voxelCount, hasRgba };
}

describe('Milestone 3: glTF 2.0 (.glb), MagicaVoxel (.vox), 3D DDA Picking & Co-Edit Pins', () => {
  it('exports Bellemont Street to valid glTF 2.0 (.glb) with deduplicated micro-instances & emissives', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vag-m3-glb-'));
    const session = new Session({ homeDir: tmp, port: 0 });
    try {
      const { world } = await buildBellemontStreet(session);
      const res = exportGlb(world);
      expect(res.format).toBe('glb');
      expect(res.bytes.byteLength).toBeGreaterThan(50_000);
      expect(res.vertices).toBeGreaterThan(10_000);

      const glb = parseGlb(res.bytes);
      expect(glb.magic).toBe(0x46546c67); // "glTF"
      expect(glb.version).toBe(2);
      expect(glb.length).toBe(res.bytes.byteLength);

      const meshes = glb.json.meshes as Array<{ name: string; primitives: Array<{ attributes: Record<string, number>; material: number }> }>;
      const nodes = glb.json.nodes as Array<{ name: string; mesh: number; translation?: number[]; rotation?: number[]; scale?: number[] }>;
      const materials = glb.json.materials as Array<{ name: string }>;
      const accessors = glb.json.accessors as Array<{ type: string; min?: number[]; max?: number[] }>;

      // Bellemont Street has ~57 micro instances sharing far fewer unique micro assets!
      expect(meshes.length).toBeGreaterThan(3);
      expect(nodes.length).toBeGreaterThan(meshes.length + 10);
      expect(materials.map(m => m.name)).toContain('voxel_matte');
      expect(materials.some(m => m.name.startsWith('voxel_emissive'))).toBe(true);

      // Every primitive has POSITION, NORMAL, COLOR_0 and valid POSITION min/max
      for (const mesh of meshes) {
        for (const prim of mesh.primitives) {
          expect(prim.attributes.POSITION).toBeTypeOf('number');
          expect(prim.attributes.NORMAL).toBeTypeOf('number');
          expect(prim.attributes.COLOR_0).toBeTypeOf('number');
          const posAcc = accessors[prim.attributes.POSITION];
          expect(posAcc.type).toBe('VEC3');
          expect(posAcc.min?.length).toBe(3);
          expect(posAcc.max?.length).toBe(3);
        }
      }

      // Verify instanced micro nodes (mesh > 0) carry valid scale and unit quaternion rotation
      const instNodes = nodes.filter(n => n.mesh > 0);
      expect(instNodes.length).toBeGreaterThanOrEqual(40);
      for (const node of instNodes) {
        expect(node.translation?.length).toBe(3);
        expect(node.scale?.length).toBe(3);
        expect(node.scale![0]).toBeGreaterThan(0);
        expect(node.scale![0]).toBeLessThanOrEqual(1);
        if (node.rotation) {
          const qLen = Math.hypot(...node.rotation);
          expect(qLen).toBeCloseTo(1, 4);
        }
      }
    } finally {
      await session.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('exports Santorini Villa to valid MagicaVoxel (.vox) with exact voxel count parity', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vag-m3-vox-'));
    const session = new Session({ homeDir: tmp, port: 0 });
    try {
      const { world } = await buildSantoriniVilla(session);
      const res = exportVox(world);
      expect(res.format).toBe('vox');
      expect(res.voxels).toBe(world.composite.countSolid());

      const vox = parseVox(res.bytes);
      expect(vox.magic).toBe('VOX ');
      expect(vox.version).toBe(150);
      expect(vox.voxelCount).toBe(world.composite.countSolid());
      expect(vox.hasRgba).toBe(true);
      expect(vox.size[0]).toBeGreaterThan(20);
      expect(vox.size[1]).toBeGreaterThan(20);
      expect(vox.size[2]).toBeGreaterThan(10);
    } finally {
      await session.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('performs exact 3D DDA voxel picking in both isometric and perspective projections', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vag-m3-pick-'));
    const session = new Session({ homeDir: tmp, port: 0 });
    try {
      await session.openWorld({ name: 'pick-test', size: [32, 32, 32], fresh: true });
      session.execLayer({
        layer: 'cube',
        script: `
          const stone = ctx.mat('stone', { rgb: '#c8c4bc' });
          ctx.prim.box(10, 4, 10, 22, 16, 22, stone);
        `
      });
      const w = session.requireWorld();
      const bounds = w.composite.bounds();

      // Isometric center pick hits the solid box; corner misses
      const isoCam = resolveCameraSpec(bounds, w.config.size, 'isometric', 1, { preset: 'isometric' });
      const isoHit = pickVoxel(w.composite, isoCam, 512, 512, 256, 256);
      expect(isoHit).not.toBeNull();
      expect(isoHit!.x).toBeGreaterThanOrEqual(10);
      expect(isoHit!.x).toBeLessThanOrEqual(22);
      expect(isoHit!.y).toBeGreaterThanOrEqual(4);
      expect(isoHit!.y).toBeLessThanOrEqual(16);
      expect(isoHit!.z).toBeGreaterThanOrEqual(10);
      expect(isoHit!.z).toBeLessThanOrEqual(22);
      expect(Math.abs(isoHit!.normal[0]) + Math.abs(isoHit!.normal[1]) + Math.abs(isoHit!.normal[2])).toBe(1);

      const isoMiss = pickVoxel(w.composite, isoCam, 512, 512, 4, 4);
      expect(isoMiss).toBeNull();

      // Perspective center pick also hits the solid box
      const perspCam = resolveCameraSpec(bounds, w.config.size, 'perspective', 1, {
        eye: [30, 24, 30],
        target: [16, 10, 16],
        projection: 'perspective'
      });
      const perspHit = pickVoxel(w.composite, perspCam, 512, 512, 256, 256);
      expect(perspHit).not.toBeNull();
      expect(w.composite.get(perspHit!.x, perspHit!.y, perspHit!.z)).toBe(perspHit!.matId);
    } finally {
      await session.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('wires MCP world_export and human-to-agent Co-Edit Pins through world_look', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vag-m3-mcp-'));
    const session = new Session({ homeDir: tmp, port: 0 });
    try {
      expect(TOOL_DEFINITIONS.map(t => t.name)).toContain('world_export');

      await dispatchTool(session, 'world_open', { name: 'coedit-demo', size: [32, 32, 32], fresh: true });
      await dispatchTool(session, 'world_exec', {
        layer: 'facade',
        script: `
          const stucco = ctx.mat('warm-stucco', { rgb: '#eadcc8' });
          ctx.prim.box(8, 0, 8, 20, 12, 16, stucco);
        `
      });

      // Simulate human clicking voxel [14, 8, 16] in the viewer and dropping a Co-Edit Pin
      const pin = session.addPin({ pos: [14, 8, 16], normal: [0, 0, 1], note: 'Add arched stone balcony here' });
      expect(pin.material).toBe('warm-stucco');
      expect(pin.layer).toBe('facade');

      // Agent reads pins via world_look(view="pins")
      const readRes = await dispatchTool(session, 'world_look', { view: 'pins' });
      expect(readRes.isError).toBeFalsy();
      const parsed = JSON.parse((readRes.content[0] as { type: 'text'; text: string }).text);
      expect(parsed.count).toBe(1);
      expect(parsed.pins[0].note).toBe('Add arched stone balcony here');
      expect(parsed.pins[0].layer).toBe('facade');
      expect(parsed.pins[0].material).toBe('warm-stucco');

      // Agent reads & clears pins
      const clearRes = await dispatchTool(session, 'world_look', { view: 'pins', clearPins: true });
      expect(JSON.parse((clearRes.content[0] as { type: 'text'; text: string }).text).cleared).toBe(true);
      const afterClear = await dispatchTool(session, 'world_look', { view: 'pins' });
      expect(JSON.parse((afterClear.content[0] as { type: 'text'; text: string }).text).count).toBe(0);

      // Agent exports both .glb and .vox via world_export
      const glbOut = path.join(tmp, 'out.glb');
      const voxOut = path.join(tmp, 'out.vox');
      const glbRes = await dispatchTool(session, 'world_export', { format: 'glb', path: glbOut });
      const voxRes = await dispatchTool(session, 'world_export', { format: 'vox', path: voxOut });
      expect(glbRes.isError).toBeFalsy();
      expect(voxRes.isError).toBeFalsy();
      expect(fs.existsSync(glbOut)).toBe(true);
      expect(fs.existsSync(voxOut)).toBe(true);
      expect(fs.statSync(glbOut).size).toBeGreaterThan(200);
      expect(fs.statSync(voxOut).size).toBeGreaterThan(200);
    } finally {
      await session.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('splits opaque riverbeds from translucent water cleanly in greedy meshing & glTF 2.0 export', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vag-t1-trans-'));
    const session = new Session({ homeDir: tmp, port: 0 });
    try {
      await session.openWorld({ name: 'shire-brook', size: [32, 32, 32], fresh: true });
      session.execLayer({
        layer: 'brook',
        script: `
          const pebble = ctx.mat('pebble', { rgb: '#8b8274' });
          const water = ctx.mat('water', { rgb: '#4a98b0', opacity: 0.62, roughness: 0.1 });
          ctx.prim.box(4, 0, 4, 12, 0, 12, pebble);
          ctx.prim.box(4, 1, 4, 12, 2, 12, water);
        `
      });
      const w = session.requireWorld();
      const waterId = w.materials.idOf('water');
      const key = w.composite.chunks.keys().next().value!;
      const split = meshChunkSplit(w.composite, key, id => id === waterId);
      expect(split.opaque.length).toBeGreaterThan(0);
      expect(split.translucent.length).toBeGreaterThan(0);

      // Verify riverbed top face (+Y, faceIdx === 2) was NOT culled by the water sitting above it!
      let hasRiverbedTop = false;
      for (let i = 0; i < split.opaque.length; i += 6) {
        if (Math.round(split.opaque[i + 3]) === 2) {
          hasRiverbedTop = true;
          break;
        }
      }
      expect(hasRiverbedTop).toBe(true);

      // Verify GLB export includes the BLEND voxel_translucent material & primitive
      const glb = parseGlb(exportGlb(w).bytes);
      const mats = glb.json.materials as Array<{ name: string; alphaMode?: string }>;
      const transMatIdx = mats.findIndex(m => m.name === 'voxel_translucent');
      expect(transMatIdx).toBeGreaterThanOrEqual(0);
      expect(mats[transMatIdx].alphaMode).toBe('BLEND');
      const meshes = glb.json.meshes as Array<{ primitives: Array<{ material: number }> }>;
      expect(meshes[0].primitives.some(p => p.material === transMatIdx)).toBe(true);
    } finally {
      await session.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('tracks microInstances & lights on LayerInfo, persists heroCamera, and exports self-contained .html', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vag-t2-html-'));
    const session = new Session({ homeDir: tmp, port: 0 });
    try {
      await dispatchTool(session, 'world_open', { name: 'html-demo', size: [32, 32, 32], fresh: true });
      const execRes = await dispatchTool(session, 'world_exec', {
        layer: 'props-only',
        script: `
          const iron = ctx.mat('iron', { rgb: '#2b2d30' });
          const glow = ctx.mat('glow', { rgb: '#ffdf9e', emissive: 2.5 });
          const lamp = ctx.micro.presets.ornateStreetLamp('street-lamp', { postMat: iron, glowMat: glow });
          ctx.micro.place(lamp, 12, 0, 12, { scale: 0.28 });
          ctx.light(12, 6, 12, { color: '#ffcf86', intensity: 1.5, radius: 18 });
        `
      });
      expect(execRes.isError).toBeFalsy();
      await dispatchTool(session, 'world_scene', {
        preset: 'dusk',
        useSkyDome: true,
        heroCamera: { eye: [28, 16, 28], target: [12, 4, 12], fov: 40, projection: 'perspective' }
      });

      const w = session.requireWorld();
      const propsInfo = w.listLayers().find(l => l.name === 'props-only');
      expect(propsInfo?.voxels).toBe(0);
      expect(propsInfo?.microInstances).toBe(1);
      expect(propsInfo?.lights).toBe(1);

      const wire = w.toWireState();
      expect(wire.scene.heroCamera?.eye).toEqual([28, 16, 28]);

      const htmlRes = exportHtml(w);
      expect(htmlRes.format).toBe('html');
      const htmlText = new TextDecoder().decode(htmlRes.bytes);
      expect(htmlText).toContain('window.__VAG_STATIC_STATE__');
      expect(htmlText).toContain('html-demo');
      expect(htmlText).not.toMatch(/src="\/assets\//);

      const htmlOut = path.join(tmp, 'showcase.html');
      const mcpRes = await dispatchTool(session, 'world_export', { format: 'html', path: htmlOut });
      expect(mcpRes.isError).toBeFalsy();
      expect(fs.existsSync(htmlOut)).toBe(true);
      expect(fs.statSync(htmlOut).size).toBeGreaterThan(20_000);
    } finally {
      await session.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
