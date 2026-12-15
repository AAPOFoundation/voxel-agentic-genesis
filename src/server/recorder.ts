import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright-core';
import type { CameraSpec, LightingPresetName, SceneConfig, Vec3, WorldWireState } from '../core/types.js';
import { World } from '../core/world.js';
import { orbitEye, resolveCameraSpec } from '../core/camera.js';
import { createSceneConfig } from '../core/presets.js';

export type RecordStyle = 'cinema' | 'timelapse' | 'orbit' | 'crane';

export interface RecordVideoOptions {
  style?: RecordStyle;
  outPath: string;
  width?: number;
  height?: number;
  fps?: number;
  durationSec?: number;
  dayPreset?: LightingPresetName;
  overlay?: boolean;
}

export interface RecordVideoResult {
  format: 'mp4';
  style: RecordStyle;
  path: string;
  bytes: number;
  width: number;
  height: number;
  fps: number;
  frames: number;
  durationSec: number;
}

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

function easeInOut(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - clamp01(t), 3);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [
    Math.round(lerp(a[0], b[0], t)),
    Math.round(lerp(a[1], b[1], t)),
    Math.round(lerp(a[2], b[2], t))
  ];
}

export function interpolateScene(a: SceneConfig, b: SceneConfig, t: number): SceneConfig {
  const u = clamp01(t);
  return {
    ...b,
    sunAzimuth: lerp(a.sunAzimuth, b.sunAzimuth, u),
    sunElevation: lerp(a.sunElevation, b.sunElevation, u),
    sunIntensity: lerp(a.sunIntensity, b.sunIntensity, u),
    ambientIntensity: lerp(a.ambientIntensity, b.ambientIntensity, u),
    sunColor: lerpRgb(a.sunColor, b.sunColor, u),
    skyTop: lerpRgb(a.skyTop, b.skyTop, u),
    skyHorizon: lerpRgb(a.skyHorizon, b.skyHorizon, u),
    groundBounce: lerpRgb(a.groundBounce, b.groundBounce, u),
    fogColor: lerpRgb(a.fogColor, b.fogColor, u),
    fogDensity: lerp(a.fogDensity, b.fogDensity, u),
    bloomStrength: lerp(a.bloomStrength, b.bloomStrength, u),
    aoStrength: lerp(a.aoStrength, b.aoStrength, u),
    exposure: lerp(a.exposure, b.exposure, u),
    bgColor: lerpRgb(a.bgColor, b.bgColor, u)
  };
}

export interface KeyframeState {
  camera: CameraSpec;
  sceneBlend: number; // 0 = dayScene, 1 = finalScene
  layerFraction: number; // 0..1 fraction of layers active
  phase: 'build' | 'reveal' | 'showcase';
}

/**
 * Pure deterministic camera + lighting keyframe evaluator for all 4 recording styles.
 */
export function computeRecordKeyframe(params: {
  style: RecordStyle;
  frame: number;
  totalFrames: number;
  baseEye: Vec3;
  baseTarget: Vec3;
  boundsMinY: number;
  boundsMaxY: number;
  fov: number;
  projection: 'isometric' | 'perspective';
  width: number;
  height: number;
}): KeyframeState {
  const { style, frame, totalFrames, baseEye, baseTarget, boundsMinY, boundsMaxY, fov, projection, width, height } = params;
  const u = totalFrames <= 1 ? 1 : frame / (totalFrames - 1);
  const dx0 = baseEye[0] - baseTarget[0];
  const dy0 = baseEye[1] - baseTarget[1];
  const dz0 = baseEye[2] - baseTarget[2];

  if (style === 'orbit') {
    // Seamless 360-degree loop (frame N aligns right back to frame 0!)
    const theta = (frame / Math.max(1, totalFrames)) * Math.PI * 2;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const eye: Vec3 = [
      baseTarget[0] + dx0 * cos - dz0 * sin,
      baseEye[1],
      baseTarget[2] + dx0 * sin + dz0 * cos
    ];
    return {
      camera: { eye, target: baseTarget, fov, projection, width, height },
      sceneBlend: 1,
      layerFraction: 1,
      phase: 'showcase'
    };
  }

  if (style === 'crane') {
    // Vertical architectural crane sweep from bottom floor up to rooftop (ideal for 9:16 towers & cutaways)
    const ue = easeInOut(u);
    const spanY = Math.max(16, boundsMaxY - boundsMinY);
    const yStart = boundsMinY + spanY * 0.14;
    const yEnd = boundsMinY + spanY * 0.88;
    const curY = lerp(yStart, yEnd, ue);
    const horizDist = Math.max(24, Math.hypot(dx0, dz0) * 0.62);
    const baseAng = Math.atan2(dx0, dz0);
    const theta = baseAng + lerp(-0.12, 0.12, ue);
    const eye: Vec3 = [
      baseTarget[0] + Math.sin(theta) * horizDist,
      curY + 4,
      baseTarget[2] + Math.cos(theta) * horizDist
    ];
    const target: Vec3 = [baseTarget[0], curY, baseTarget[2]];
    return {
      camera: { eye, target, fov: Math.max(36, fov), projection: 'perspective', width, height },
      sceneBlend: 1,
      layerFraction: 1,
      phase: 'showcase'
    };
  }

  if (style === 'timelapse') {
    const buildEnd = 0.48;
    const inBuild = u < buildEnd;
    const ue = easeInOut(u);
    const theta = lerp(-0.34, 0.72, ue);
    const zoom = lerp(1.0, 0.9, easeInOut(clamp01((u - 0.25) / 0.75)));
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const eye: Vec3 = [
      baseTarget[0] + (dx0 * cos - dz0 * sin) * zoom,
      baseTarget[1] + dy0 * zoom + Math.sin(u * Math.PI) * 5,
      baseTarget[2] + (dx0 * sin + dz0 * cos) * zoom
    ];
    return {
      camera: { eye, target: baseTarget, fov, projection, width, height },
      sceneBlend: 1,
      layerFraction: inBuild ? clamp01(u / buildEnd) : 1,
      phase: inBuild ? 'build' : 'showcase'
    };
  }

  // 'cinema': Act 1 daylight layer build (0..0.36) -> Act 2 live lighting reveal (0.36..0.55) -> Act 3 low-angle push-in (0.55..1.0)
  const buildEnd = 0.36;
  const revealEnd = 0.55;
  let theta = 0;
  let zoom = 1;
  let dyOff = 0;
  let curFov = fov;
  let sceneBlend = 1;
  let layerFraction = 1;
  let phase: KeyframeState['phase'] = 'showcase';

  if (u < buildEnd) {
    const lu = easeInOut(u / buildEnd);
    theta = lerp(-0.32, 0, lu);
    zoom = lerp(1.04, 0.98, lu);
    dyOff = lerp(6, 1, lu);
    sceneBlend = 0;
    layerFraction = clamp01(u / buildEnd);
    phase = 'build';
  } else if (u < revealEnd) {
    const lu = easeInOut((u - buildEnd) / (revealEnd - buildEnd));
    theta = lerp(0, 0.30, lu);
    zoom = lerp(0.98, 0.86, lu);
    dyOff = lerp(1, -5, lu);
    curFov = lerp(fov, fov + 1.5, lu);
    sceneBlend = lu;
    phase = 'reveal';
  } else {
    const lu = easeOutCubic((u - revealEnd) / (1 - revealEnd));
    theta = lerp(0.30, 0.65, lu);
    zoom = lerp(0.86, 0.56, lu);
    dyOff = lerp(-5, -18, lu);
    curFov = lerp(fov + 1.5, fov + 4.5, lu);
    sceneBlend = 1;
    phase = 'showcase';
  }

  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const eye: Vec3 = [
    baseTarget[0] + (dx0 * cos - dz0 * sin) * zoom,
    Math.max(boundsMinY + 8, baseTarget[1] + dy0 * zoom + dyOff),
    baseTarget[2] + (dx0 * sin + dz0 * cos) * zoom
  ];
  return {
    camera: { eye, target: baseTarget, fov: curFov, projection, width, height },
    sceneBlend,
    layerFraction,
    phase
  };
}

function resolveViewerDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, '../../viewer'),
    path.resolve(here, '../../../dist/viewer'),
    path.resolve(process.cwd(), 'dist/viewer')
  ];
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, 'index.html')) && fs.existsSync(path.join(c, 'assets'))) return c;
  }
  throw new Error('Built viewer bundle not found in dist/viewer. Run `pnpm run build` first.');
}

function loadViewerBundle(): { html: string; jsCode: string } {
  const viewerDir = resolveViewerDir();
  const rawHtml = fs.readFileSync(path.join(viewerDir, 'index.html'), 'utf8');
  const scriptMatch = rawHtml.match(/<script[^>]*src="([^"]+)"[^>]*><\/script>/i);
  if (!scriptMatch) throw new Error('Could not locate viewer JS entry in dist/viewer/index.html.');
  const jsCode = fs.readFileSync(path.join(viewerDir, scriptMatch[1].replace(/^\/+/, '')), 'utf8');
  const html = rawHtml.replace(/<link[^>]*rel="stylesheet"[^>]*>/gi, '').replace(scriptMatch[0], '');
  return { html, jsCode };
}

export function checkFfmpegAvailable(): boolean {
  const res = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  return res.status === 0;
}

async function launchBrowser(): Promise<Browser> {
  const args = [
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-gpu-sandbox',
    '--no-sandbox'
  ];
  const customExec = process.env.VOXEL_AGENTIC_BROWSER;
  if (customExec && fs.existsSync(customExec)) {
    return await chromium.launch({ executablePath: customExec, headless: true, args });
  }
  for (const channel of ['chrome', 'msedge'] as const) {
    try {
      return await chromium.launch({ channel, headless: true, args });
    } catch {
      // try next installed browser
    }
  }
  for (const bin of [
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ]) {
    if (fs.existsSync(bin)) {
      try {
        return await chromium.launch({ executablePath: bin, headless: true, args });
      } catch {
        // try next executable path
      }
    }
  }
  try {
    return await chromium.launch({ headless: true, args });
  } catch (err) {
    throw new Error(
      `No Chrome/Chromium/Edge binary found for headless world_record. Install Google Chrome/Chromium/Edge, run \`npx playwright install chromium\`, or set VOXEL_AGENTIC_BROWSER=/path/to/chrome. (${err instanceof Error ? err.message : String(err)})`
    );
  }
}

/**
 * Record a 3D WebGL2 MP4 video directly from a World's deterministic layer stack.
 * Requires `ffmpeg` on PATH and a local Chrome/Chromium/Edge install.
 */
export async function recordWorldVideo(sourceWorld: World, opts: RecordVideoOptions): Promise<RecordVideoResult> {
  if (!checkFfmpegAvailable()) {
    throw new Error('`ffmpeg` was not found on PATH. Install ffmpeg (e.g. `winget install Gyan.FFmpeg` or `brew install ffmpeg`) to record MP4 videos.');
  }

  const style: RecordStyle = opts.style ?? 'cinema';
  const width = Math.max(256, Math.min(1920, Math.floor((opts.width ?? 1280) / 2) * 2));
  const height = Math.max(256, Math.min(1920, Math.floor((opts.height ?? 720) / 2) * 2));
  const fps = Math.max(12, Math.min(60, Math.round(opts.fps ?? 24)));
  const durationSec = Math.max(2, Math.min(30, opts.durationSec ?? (style === 'cinema' ? 10 : 8)));
  const totalFrames = Math.max(2, Math.round(durationSec * fps));

  fs.mkdirSync(path.dirname(opts.outPath), { recursive: true });

  // Clone world deterministically via its log so we never mutate caller's live layer visibility
  const world = World.replay(sourceWorld.log);
  const finalScene: SceneConfig = { ...world.scene };
  const bounds = world.composite.bounds() ?? {
    minX: 0,
    minY: 0,
    minZ: 0,
    maxX: world.w - 1,
    maxY: world.h - 1,
    maxZ: world.d - 1
  };

  let baseEye: Vec3;
  let baseTarget: Vec3;
  let baseFov: number;
  let baseProj: 'isometric' | 'perspective';
  if (finalScene.heroCamera) {
    baseEye = [...finalScene.heroCamera.eye];
    baseTarget = [...finalScene.heroCamera.target];
    baseFov = finalScene.heroCamera.fov ?? 38;
    baseProj = finalScene.heroCamera.projection ?? 'perspective';
  } else {
    const orb = resolveCameraSpec(bounds, world.config.size, finalScene.projection, width / height, { preset: 'hero' });
    baseEye = orbitEye(orb);
    baseTarget = [...orb.target];
    baseFov = orb.fov;
    baseProj = orb.projection;
  }

  const defaultDayPreset: LightingPresetName =
    opts.dayPreset ?? (finalScene.preset === 'twilight' || finalScene.preset === 'dusk' ? 'golden-hour' : 'cycladic-noon');
  const dayScene = createSceneConfig(defaultDayPreset, { useSkyDome: true, heroCamera: finalScene.heroCamera });

  const sortedLayers = [...world.layers].filter(l => l.visible).sort((a, b) => a.order - b.order);
  const incrementalLayers = (style === 'cinema' || style === 'timelapse') && sortedLayers.length > 1;
  if (incrementalLayers) {
    for (let i = 1; i < sortedLayers.length; i++) {
      world.mutateLayer('hide', sortedLayers[i].name, undefined, false);
    }
  }

  const { html, jsCode } = loadViewerBundle();
  const browser = await launchBrowser();
  const proc = spawn(
    'ffmpeg',
    [
      '-y',
      '-f', 'image2pipe',
      '-vcodec', 'png',
      '-framerate', String(fps),
      '-i', '-',
      '-c:v', 'libx264',
      '-preset', 'medium',
      '-crf', '19',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      opts.outPath
    ],
    { stdio: ['pipe', 'ignore', 'pipe'] }
  );
  let ffErr = '';
  let ffClosed = false;
  let ffError: Error | null = null;
  let rejectEncoder: ((err: Error) => void) | null = null;
  const encoderFailed = new Promise<never>((_resolve, reject) => {
    rejectEncoder = reject;
  });
  // Prevent unhandled rejection when recording succeeds cleanly
  encoderFailed.catch(() => {});

  const failEncoder = (err: Error): void => {
    if (!ffError) {
      ffError = err;
      rejectEncoder?.(err);
    }
  };

  proc.stderr.on('data', chunk => {
    ffErr += String(chunk);
  });
  proc.on('error', err => {
    failEncoder(new Error(`ffmpeg spawn/runtime error: ${err.message}`));
  });
  proc.stdin.on('error', err => {
    const code = (err as NodeJS.ErrnoException).code;
    failEncoder(
      new Error(
        `ffmpeg stdin error (${code ?? err.message})${ffErr ? `: ${ffErr.slice(-400)}` : ''}`
      )
    );
  });
  const ffDone = new Promise<void>((resolve, reject) => {
    proc.on('close', (code, signal) => {
      ffClosed = true;
      if (code === 0 && !ffError) {
        resolve();
      } else {
        const err =
          ffError ??
          new Error(
            `ffmpeg exited with ${code !== null ? `code ${code}` : `signal ${signal ?? 'unknown'}`}: ${ffErr.slice(-400)}`
          );
        failEncoder(err);
        reject(err);
      }
    });
  });
  ffDone.catch(() => {});

  let endedCleanly = false;
  try {
    const page: Page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    await page.setContent(html, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      (window as unknown as { __VAG_HEADLESS__?: boolean }).__VAG_HEADLESS__ = true;
    });
    await page.addScriptTag({ content: jsCode, type: 'module' });
    await page.waitForFunction(() => (window as unknown as { __VAG_READY__?: boolean }).__VAG_READY__ === true, null, {
      timeout: 15000
    });

    if (opts.overlay) {
      await page.evaluate(({ w, h }) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d')!;
        (window as unknown as { __VAG_OVERLAY_CAP__?: (sp: CameraSpec, badge: string, accent: boolean) => Promise<string> }).__VAG_OVERLAY_CAP__ =
          (sp, badge, accent) => {
            const raw = (window as unknown as { __VAG_CAPTURE__: (c?: CameraSpec) => string }).__VAG_CAPTURE__(sp);
            return new Promise((resolve, reject) => {
              const im = new Image();
              im.onload = () => {
                ctx.clearRect(0, 0, w, h);
                ctx.drawImage(im, 0, 0, w, h);
                if (badge) {
                  ctx.font = '700 14px Inter, "Segoe UI", system-ui, sans-serif';
                  const tw = ctx.measureText(badge).width;
                  const px = 24, py = 20, pw = tw + 28, ph = 30;
                  ctx.beginPath();
                  ctx.roundRect(px, py, pw, ph, 15);
                  ctx.fillStyle = 'rgba(10,13,20,0.86)';
                  ctx.fill();
                  ctx.lineWidth = 1.5;
                  ctx.strokeStyle = accent ? '#f59e0b' : 'rgba(255,255,255,0.28)';
                  ctx.stroke();
                  ctx.textBaseline = 'middle';
                  ctx.fillStyle = accent ? '#f59e0b' : '#ffffff';
                  ctx.fillText(badge, px + 14, py + ph / 2 + 0.5);
                }
                resolve(c.toDataURL('image/png'));
              };
              im.onerror = reject;
              im.src = raw;
            });
          };
      }, { w: width, h: height });
    }

    let activeLayers = incrementalLayers ? 1 : sortedLayers.length;
    let needsMeshUpload = true;

    for (let f = 0; f < totalFrames; f++) {
      if (ffError) throw ffError;
      if (ffClosed) {
        throw new Error(`ffmpeg exited unexpectedly while streaming frame ${f}/${totalFrames}: ${ffErr.slice(-400)}`);
      }

      const kf = computeRecordKeyframe({
        style,
        frame: f,
        totalFrames,
        baseEye,
        baseTarget,
        boundsMinY: bounds.minY,
        boundsMaxY: bounds.maxY,
        fov: baseFov,
        projection: baseProj,
        width,
        height
      });

      if (incrementalLayers) {
        const needed =
          kf.layerFraction >= 1
            ? sortedLayers.length
            : Math.min(sortedLayers.length, Math.floor(kf.layerFraction * sortedLayers.length) + 1);
        if (needed > activeLayers) {
          for (let k = activeLayers; k < needed; k++) {
            world.mutateLayer('show', sortedLayers[k].name, undefined, false);
          }
          activeLayers = needed;
          needsMeshUpload = true;
        }
      }

      const frameScene = kf.sceneBlend >= 0.999 ? finalScene : kf.sceneBlend <= 0.001 ? dayScene : interpolateScene(dayScene, finalScene, kf.sceneBlend);

      if (needsMeshUpload) {
        const state: WorldWireState = { ...world.toWireState(), scene: frameScene };
        await page.evaluate(s => {
          (window as unknown as { __VAG_LOAD__: (st: WorldWireState) => void }).__VAG_LOAD__(s);
        }, state);
        needsMeshUpload = false;
      } else {
        await page.evaluate(sc => {
          (window as unknown as { __VAG_SET_SCENE__?: (s: SceneConfig) => void }).__VAG_SET_SCENE__?.(sc);
        }, frameScene);
      }

      let dataUrl: string;
      if (opts.overlay) {
        const curName = sortedLayers[Math.max(0, activeLayers - 1)]?.name.replace(/[-_]+/g, ' ').toUpperCase() ?? 'WORLD';
        const badge =
          kf.phase === 'build'
            ? `LAYER ${activeLayers}/${sortedLayers.length} · ${curName}`
            : kf.phase === 'reveal'
              ? 'LIGHTING REVEAL'
              : 'LIVE 3D';
        dataUrl = await page.evaluate(
          ({ c, b, a }) =>
            (window as unknown as { __VAG_OVERLAY_CAP__: (sp: CameraSpec, badge: string, accent: boolean) => Promise<string> }).__VAG_OVERLAY_CAP__(c, b, a),
          { c: kf.camera, b: badge, a: kf.phase !== 'build' }
        );
      } else {
        dataUrl = await page.evaluate(
          c => (window as unknown as { __VAG_CAPTURE__: (sp?: CameraSpec) => string }).__VAG_CAPTURE__(c),
          kf.camera
        );
      }

      if (ffError) throw ffError;
      if (ffClosed || proc.stdin.destroyed) {
        throw new Error(`ffmpeg closed before accepting frame ${f}/${totalFrames}: ${ffErr.slice(-400)}`);
      }
      const buf = Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');
      if (!proc.stdin.write(buf)) {
        await Promise.race([
          new Promise<void>(resolve => proc.stdin.once('drain', resolve)),
          encoderFailed
        ]);
      }
    }

    endedCleanly = true;
    proc.stdin.end();
    await ffDone;
  } finally {
    if (!endedCleanly && !ffClosed) {
      try {
        proc.stdin.destroy();
      } catch {
        // ignore stdin cleanup errors
      }
      try {
        proc.kill();
      } catch {
        // ignore kill errors if already exited
      }
      await Promise.race([ffDone.catch(() => {}), new Promise<void>(r => setTimeout(r, 2000))]);
    }
    await browser.close();
  }

  const stat = fs.statSync(opts.outPath);
  return {
    format: 'mp4',
    style,
    path: opts.outPath,
    bytes: stat.size,
    width,
    height,
    fps,
    frames: totalFrames,
    durationSec: Math.round((totalFrames / fps) * 10) / 10
  };
}
