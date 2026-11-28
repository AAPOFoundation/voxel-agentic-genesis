import { describe, expect, it } from 'vitest';
import { World } from '../src/core/world.js';
import { cameraMatrices, coverage, resolveCameraSpec } from '../src/core/camera.js';
import { exportGlb } from '../src/export/glb.js';

describe('v0.3.0 cross-model engine, shader, camera & SDK upgrades', () => {
  it('supports dome, portal, revolve, channel, bridge, scatter, ground-snapped micro, ctx.shared, logs & return values', () => {
    const w = new World({ name: 'v03-smoke', size: [96, 96, 64], seed: 42 }, { preset: 'twilight' });
    expect(w.scene.preset).toBe('twilight');
    expect(w.scene.sunIntensity).toBeLessThan(0.6);

    const r1 = w.execLayer({
      layer: 'terrain',
      script: `
        ctx.mat('soil', { rgb: '#8b4a2b' });
        ctx.mat('stone', { rgb: '#8c8a84' });
        ctx.mat('water', { rgb: '#28a8b8', opacity: 0.62 });
        ctx.mat('glass', { rgb: '#cdeeff', opacity: 0.22 });
        ctx.mat('rib', { rgb: '#f4f6f8' });
        ctx.mat('lamp_glow', { rgb: '#ff4433', emissive: 2.2 });
        ctx.prim.box(4, 0, 4, 90, 6, 90, 'soil');
        const frames = ctx.terrain.channel({
          points: [[12, 48], [48, 42], [84, 52]],
          width: 8,
          depth: 3,
          waterMat: 'water',
          bedMat: 'stone',
          wallMat: 'stone',
          quayWidth: 2
        });
        ctx.shared.canalMid = frames[Math.floor(frames.length / 2)];
        console.log('canal frames:', frames.length);
        return { frames: frames.length };
      `
    });
    expect(r1.layerVoxels).toBeGreaterThan(20000);
    expect(r1.logs?.[0]).toContain('canal frames:');
    expect((r1.returned as { frames: number }).frames).toBeGreaterThan(10);

    // Material surface inference: water vs glass
    const waterMat = w.materials.get(w.materials.idOf('water'))!;
    const glassMat = w.materials.get(w.materials.idOf('glass'))!;
    expect(waterMat.surface).toBe('water');
    expect(glassMat.surface).toBe('glass');
    expect(glassMat.jitter).toBe(0);
    expect(glassMat.bevel).toBe(0);

    const r2 = w.execLayer({
      layer: 'structures',
      script: `
        const mid = ctx.shared.canalMid;
        const br = ctx.arch.bridge({
          from: [Math.round(mid.x), Math.round(mid.z - 8)],
          to: [Math.round(mid.x + 2), Math.round(mid.z + 8)],
          width: 5,
          rise: 5,
          deck: 'steps',
          mat: 'stone',
          parapetMat: 'stone'
        });
        const dm = ctx.prim.dome({
          cx: 26, y: 7, cz: 26, r: 10, ry: 8,
          glassMat: 'glass', ribMat: 'rib',
          ribs: { geodesic: 2 },
          clearInside: true,
          door: { face: '+z', width: 4, height: 4 }
        });
        ctx.prim.box(64, 7, 16, 78, 17, 26, 'stone');
        const pt = ctx.prim.portal({
          x: 71, y: 7, z: 26, face: '+z', shape: 'round',
          width: 7, depth: 3, frameMat: 'rib', leafMat: 'soil', knobMat: 'lamp_glow'
        });
        ctx.prim.revolve({ cx: 70, y: 18, cz: 21, profile: [[4, 0], [3, 3], [1, 6]], mat: 'rib', hollow: 1 });
        ctx.prim.cylinder(52, 10, 22, 2, 8, 'rib', { axis: 'x', hollow: 1 });
        ctx.set(10, 10, 10, 'lamp_glow');
        ctx.unset(10, 10, 10);
        return { apex: dm.apex, portalCenter: pt.center, bridgeLamps: br.lampPosts.length };
      `
    });
    expect(r2.layerVoxels).toBeGreaterThan(1000);
    expect((r2.returned as { bridgeLamps: number }).bridgeLamps).toBeGreaterThan(0);

    const r3 = w.execLayer({
      layer: 'props',
      script: `
        const lamp = ctx.micro.presets.ornateStreetLamp('lamp', { postMat: 'stone', glowMat: 'lamp_glow' });
        const sc = ctx.scatter({
          region: [8, 8, 86, 36],
          spacing: 8,
          count: 10,
          on: ['soil'],
          place: ({ x, z }) => {
            ctx.micro.place(lamp, x, 'ground', z, { scale: 0.25 });
            ctx.light(x, ctx.query.groundY(x, z) + 3, z, { color: '#ff5544', intensity: 1.5, radius: 12 });
          }
        });
        return sc;
      `
    });
    expect(r3.microAssets).toBe(1);
    expect(r3.microInstances).toBeGreaterThan(0);
    expect(r3.lights).toBeGreaterThan(0);
    expect(r3.bounds).not.toBeNull();

    // Verify GLB export preserves per-material emissive KHR extension + VEC4 translucent COLOR_0
    const glb = exportGlb(w);
    const dv = new DataView(glb.bytes.buffer, glb.bytes.byteOffset, glb.bytes.byteLength);
    const jsonLen = dv.getUint32(12, true);
    const gltf = JSON.parse(new TextDecoder().decode(glb.bytes.subarray(20, 20 + jsonLen)));
    expect(gltf.asset.generator).toContain('voxel-agentic-genesis 0.');
    expect(gltf.extensionsUsed).toContain('KHR_materials_emissive_strength');
    expect(gltf.accessors.some((a: { type: string }) => a.type === 'VEC4')).toBe(true);
    expect(gltf.materials.some((m: { name: string }) => m.name === 'voxel_emissive_lamp_glow')).toBe(true);
  });

  it('catches NaN args, relocates script error line numbers, enforces Math.random determinism & preserves heroCamera', () => {
    const w = new World({ name: 'v03-guards', size: [48, 48, 32], seed: 7 });
    expect(() =>
      w.execLayer({
        layer: 'bad',
        script: `
          ctx.mat('s', { rgb: '#fff' });
          const x = undefined;
          ctx.prim.box(x + 1, 0, 0, 5, 5, 5, 's');
        `
      })
    ).toThrow(/NaN|script line 4/);

    // Math.random determinism across undo/replay
    w.execLayer({
      layer: 'rand',
      script: `
        ctx.mat('s', { rgb: '#fff' });
        const x = Math.floor(Math.random() * 20) + 5;
        ctx.set(x, 1, 10, 's');
        return x;
      `
    });
    const beforeBounds = w.composite.bounds();
    const replayed = World.replay(w.log);
    expect(replayed.composite.bounds()).toEqual(beforeBounds);

    // heroCamera preserved across preset switches (F7)
    w.updateScene({ heroCamera: { eye: [60, 40, 60], target: [24, 8, 24], fov: 40, projection: 'perspective' } });
    w.updateScene({ preset: 'twilight' });
    expect(w.scene.heroCamera?.eye).toEqual([60, 40, 60]);

    // Projected-corner camera fit keeps world 100% in frame
    const b = { minX: 4, minY: 0, minZ: 4, maxX: 40, maxY: 16, maxZ: 40 };
    const cam = resolveCameraSpec(b, [48, 48, 32], 'perspective', 16 / 9, { preset: 'hero' });
    const { viewProj } = cameraMatrices(cam, 16 / 9);
    const cov = coverage(viewProj, b);
    expect(cov.inFramePct).toBe(100);
    expect(cov.clipped).toEqual([]);
  });
});
