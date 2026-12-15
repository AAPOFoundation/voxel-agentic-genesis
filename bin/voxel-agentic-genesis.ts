#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { runMcpHttp, runMcpStdio } from '../src/mcp/server.js';
import { Session } from '../src/mcp/session.js';
import { buildSantoriniVilla } from '../examples/santorini-villa.js';
import { buildMediterraneanTown } from '../examples/mediterranean-town.js';
import { buildBellemontStreet } from '../examples/bellemont-street.js';

async function main(): Promise<void> {
  const [cmd, ...rest] = process.argv.slice(2);

  if (cmd === '--version' || cmd === '-v') {
    const pkgPath = new URL('../../package.json', import.meta.url);
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
    console.log(pkg.version ?? '0.1.0');
    return;
  }

  if (cmd === 'mcp') {
    await runMcpStdio();
    return;
  }

  if (cmd === 'mcp-http') {
    const portIdx = rest.indexOf('--port');
    const port = portIdx >= 0 ? Number(rest[portIdx + 1]) : 4848;
    const tokenIdx = rest.indexOf('--token');
    const token = tokenIdx >= 0 ? rest[tokenIdx + 1] : undefined;
    const worldIdx = rest.indexOf('--world');
    const worldName = worldIdx >= 0 ? rest[worldIdx + 1] : undefined;

    const { session, viewerUrl, mcpUrl } = await runMcpHttp({ port, token, worldName });
    if (worldName) {
      const existing = session.listWorlds();
      if (existing.includes(worldName)) {
        await session.openWorld({ name: worldName });
      } else if (worldName === 'santorini-villa') {
        await buildSantoriniVilla(session);
      } else if (worldName === 'bellemont-street') {
        await buildBellemontStreet(session);
      } else if (worldName === 'mediterranean-town') {
        await buildMediterraneanTown(session);
      }
    }

    const actualPort = new URL(viewerUrl).port;
    console.log('');
    console.log('Voxel Agentic Genesis — Streamable HTTP MCP + Live Studio Viewer');
    console.log(`  Live Studio Viewer : ${viewerUrl}`);
    console.log(`  Local MCP Endpoint : ${mcpUrl}`);
    console.log(`  Auth               : ${token ? 'Bearer token enabled' : 'None (local / quick tunnel)'}`);
    console.log('');
    console.log('To connect from ChatGPT Desktop (Settings -> Apps & Connectors -> Developer Mode):');
    console.log(`  1. In a second terminal, expose HTTPS: cloudflared tunnel --url http://127.0.0.1:${actualPort}`);
    console.log('  2. Paste https://<your-tunnel-domain>/mcp as the MCP Server URL in ChatGPT.');
    console.log(`  3. Keep ${viewerUrl} open in your browser to watch ChatGPT build live & drop Co-Edit Pins!`);
    console.log('');

    const shutdown = async () => {
      await session.close();
      process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
    return;
  }

  if (cmd === 'serve') {
    const portArgIdx = rest.indexOf('--port');
    const port = portArgIdx >= 0 ? Number(rest[portArgIdx + 1]) : 4848;
    const worldIdx = rest.indexOf('--world');
    const worldName = worldIdx >= 0 ? rest[worldIdx + 1] : 'mediterranean-town';
    const session = new Session({ port });
    const existing = session.listWorlds();
    if (existing.includes(worldName)) {
      const { viewerUrl } = await session.openWorld({ name: worldName });
      console.log(`Serving "${worldName}" at ${viewerUrl}`);
    } else if (worldName === 'santorini-villa') {
      const { viewerUrl } = await buildSantoriniVilla(session);
      console.log(`Built & serving Santorini Villa benchmark at ${viewerUrl}`);
    } else if (worldName === 'bellemont-street') {
      const { viewerUrl } = await buildBellemontStreet(session);
      console.log(`Built & serving Bellemont Street benchmark at ${viewerUrl}`);
    } else {
      const { viewerUrl } = await buildMediterraneanTown(session);
      console.log(`Built & serving Mediterranean Hillside Town benchmark at ${viewerUrl}`);
    }
    process.on('SIGINT', async () => {
      await session.close();
      process.exit(0);
    });
    return;
  }

  if (cmd === 'benchmark') {
    const outDir = rest[0] ? path.resolve(rest[0]) : path.resolve('renders');
    fs.mkdirSync(outDir, { recursive: true });
    const session = new Session({ port: 0 });
    try {
      const { world } = await buildSantoriniVilla(session);
      const isoPng = await session.capturePng({ preset: 'isometric', width: 960, height: 960 });
      fs.writeFileSync(path.join(outDir, 'santorini-iso.png'), isoPng);

      session.updateScene({ preset: 'golden-hour', projection: 'perspective' });
      const goldenPng = await session.capturePng({ preset: 'hero', width: 1024, height: 768 });
      fs.writeFileSync(path.join(outDir, 'santorini-golden.png'), goldenPng);

      console.log(
        JSON.stringify({
          ok: true,
          voxels: world.composite.countSolid(),
          layers: world.listLayers().length,
          outputs: [path.join(outDir, 'santorini-iso.png'), path.join(outDir, 'santorini-golden.png')]
        })
      );
    } finally {
      await session.close();
    }
    return;
  }

  if (cmd === 'benchmark-town') {
    const outDir = rest[0] ? path.resolve(rest[0]) : path.resolve('renders');
    fs.mkdirSync(outDir, { recursive: true });
    const session = new Session({ port: 0 });
    try {
      const t0 = performance.now();
      const { world } = await buildMediterraneanTown(session);
      const buildMs = Math.round(performance.now() - t0);

      // Shot 1: Panoramic golden-hour sunset city with harbor promenade, windmill, bell tower & sunset sky (Image 1!)
      session.updateScene({
        preset: 'golden-hour',
        projection: 'perspective',
        sunAzimuth: -34,
        sunElevation: 19,
        fogDensity: 0.0020,
        bloomStrength: 0.72,
        exposure: 1.05
      });
      const panoPng = await session.capturePng({
        eye: [122, 62, 186],
        target: [88, 22, 70],
        fov: 44,
        width: 1280,
        height: 720,
        projection: 'perspective'
      });
      fs.writeFileSync(path.join(outDir, 'town-panoramic-sunset.png'), panoPng);

      // Shot 2: Low dusk perspective looking cleanly up the sweeping lavender ramp to the ruined Greek temple (Image 2!)
      session.updateScene({
        preset: 'dusk',
        projection: 'perspective',
        sunAzimuth: -48,
        sunElevation: 16,
        fogDensity: 0.0016,
        bloomStrength: 0.85,
        exposure: 1.08
      });
      const acroPng = await session.capturePng({
        eye: [82, 23, 101],
        target: [84, 38, 38],
        fov: 48,
        width: 1280,
        height: 720,
        projection: 'perspective'
      });
      fs.writeFileSync(path.join(outDir, 'town-acropolis-dusk.png'), acroPng);

      // Shot 3: Unobstructed Bellemont Row street close-up — ochre/coral/white townhouses, green shutters, streetlamps & park (Image 4!)
      session.updateScene({
        preset: 'golden-hour',
        projection: 'perspective',
        sunAzimuth: -38,
        sunElevation: 24,
        fogDensity: 0.0010,
        bloomStrength: 0.76,
        exposure: 1.05
      });
      const streetPng = await session.capturePng({
        eye: [72, 34, 146],
        target: [46, 17, 106],
        fov: 40,
        width: 1280,
        height: 720,
        projection: 'perspective'
      });
      fs.writeFileSync(path.join(outDir, 'town-street-closeup.png'), streetPng);

      console.log(
        JSON.stringify({
          ok: true,
          buildMs,
          voxels: world.composite.countSolid(),
          chunks: world.composite.chunks.size,
          layers: world.listLayers().length,
          outputs: [
            path.join(outDir, 'town-panoramic-sunset.png'),
            path.join(outDir, 'town-acropolis-dusk.png'),
            path.join(outDir, 'town-street-closeup.png')
          ]
        })
      );
    } finally {
      await session.close();
    }
    return;
  }

  if (cmd === 'benchmark-street') {
    const outDir = rest[0] ? path.resolve(rest[0]) : path.resolve('renders');
    fs.mkdirSync(outDir, { recursive: true });
    const session = new Session({ port: 0 });
    try {
      const t0 = performance.now();
      const { world } = await buildBellemontStreet(session);
      const buildMs = Math.round(performance.now() - t0);

      // Primary Hero Shot matching Image 4 (Bellemont Peaks terraced street close-up!)
      const heroPng = await session.capturePng({
        eye: [110, 56, 128],
        target: [64, 18, 62],
        fov: 35,
        width: 1280,
        height: 720,
        projection: 'perspective'
      });
      fs.writeFileSync(path.join(outDir, 'bellemont-street-hero.png'), heroPng);

      // Secondary Eye-Level Street Shot verifying architectural scale & calm stucco walls up close!
      const walkPng = await session.capturePng({
        eye: [96, 22, 86],
        target: [48, 21, 56],
        fov: 42,
        width: 1280,
        height: 720,
        projection: 'perspective'
      });
      fs.writeFileSync(path.join(outDir, 'bellemont-street-eyelevel.png'), walkPng);

      console.log(
        JSON.stringify({
          ok: true,
          buildMs,
          voxels: world.composite.countSolid(),
          chunks: world.composite.chunks.size,
          layers: world.listLayers().length,
          outputs: [
            path.join(outDir, 'bellemont-street-hero.png'),
            path.join(outDir, 'bellemont-street-eyelevel.png')
          ]
        })
      );
    } finally {
      await session.close();
    }
    return;
  }

  if (cmd === 'export') {
    const worldName = rest[0] ?? 'bellemont-street';
    const format: 'glb' | 'vox' | 'html' = rest[1] === 'vox' ? 'vox' : rest[1] === 'html' ? 'html' : 'glb';
    const outPath = rest[2] ? path.resolve(rest[2]) : undefined;
    const session = new Session({ port: 0 });
    try {
      const existing = session.listWorlds();
      if (existing.includes(worldName)) {
        await session.openWorld({ name: worldName });
      } else if (worldName === 'santorini-villa') {
        await buildSantoriniVilla(session);
      } else if (worldName === 'mediterranean-town') {
        await buildMediterraneanTown(session);
      } else if (worldName === 'bellemont-street') {
        await buildBellemontStreet(session);
      } else {
        throw new Error(
          `Unknown world "${worldName}". Saved worlds: ${existing.join(', ') || 'none'}. Built-in benchmarks: santorini-villa, bellemont-street, mediterranean-town.`
        );
      }
      const res = session.exportWorld(format, outPath);
      console.log(JSON.stringify({ ok: true, world: worldName, ...res }));
    } finally {
      await session.close();
    }
    return;
  }

  if (cmd === 'record') {
    const worldName = rest[0] && !rest[0].startsWith('--') ? rest[0] : 'bellemont-street';
    const flag = (k: string): string | undefined => {
      const idx = rest.indexOf(k);
      return idx >= 0 && rest[idx + 1] && !rest[idx + 1].startsWith('--') ? rest[idx + 1] : undefined;
    };
    const styleRaw = flag('--style') ?? 'cinema';
    const style =
      styleRaw === 'timelapse' || styleRaw === 'orbit' || styleRaw === 'crane' ? styleRaw : 'cinema';
    const aspect = flag('--aspect') === '9:16' ? '9:16' : '16:9';
    const width = flag('--width') ? Number(flag('--width')) : aspect === '9:16' ? 720 : 1280;
    const height = flag('--height') ? Number(flag('--height')) : aspect === '9:16' ? 1280 : 720;
    const fps = flag('--fps') ? Number(flag('--fps')) : 24;
    const durationSec = flag('--duration') ? Number(flag('--duration')) : style === 'cinema' ? 10 : 8;
    const outPath = flag('--out') ? path.resolve(flag('--out')!) : undefined;
    const overlay = rest.includes('--overlay');

    const session = new Session({ port: 0 });
    try {
      const existing = session.listWorlds();
      if (existing.includes(worldName)) {
        await session.openWorld({ name: worldName });
      } else if (worldName === 'santorini-villa') {
        await buildSantoriniVilla(session);
      } else if (worldName === 'mediterranean-town') {
        await buildMediterraneanTown(session);
      } else if (worldName === 'bellemont-street') {
        await buildBellemontStreet(session);
      } else {
        throw new Error(
          `Unknown world "${worldName}". Saved worlds: ${existing.join(', ') || 'none'}. Built-in benchmarks: santorini-villa, bellemont-street, mediterranean-town.`
        );
      }
      const res = await session.recordVideo({ style, width, height, fps, durationSec, overlay, outPath });
      console.log(JSON.stringify({ ok: true, world: worldName, ...res }));
    } finally {
      await session.close();
    }
    return;
  }

  console.log(
    'Usage: voxel-agentic-genesis <mcp | mcp-http [--port 4848] [--token secret] [--world name] | serve [--port 4848] [--world name] | export <world> <glb|vox|html> [outPath] | record <world> [--style cinema|timelapse|orbit|crane] [--aspect 16:9|9:16] [--duration 10] [--fps 24] [--overlay] [--out path.mp4] | benchmark | benchmark-town | benchmark-street>'
  );
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
