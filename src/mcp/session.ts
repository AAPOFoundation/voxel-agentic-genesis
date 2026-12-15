import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { CameraSpec, PinNote, SceneConfig, Vec3, WorldConfig, WorldLogRecord } from '../core/types.js';
import { World } from '../core/world.js';
import { exportGlb } from '../export/glb.js';
import { exportHtml } from '../export/html.js';
import { exportVox } from '../export/vox.js';
import type { ExportFormat } from '../export/types.js';
import { ViewerServer, type McpHttpHandler } from '../server/http.js';
import { HeadlessCapturer } from '../server/headless.js';
import { recordWorldVideo, type RecordStyle, type RecordVideoResult } from '../server/recorder.js';

export class Session {
  readonly homeDir: string;
  readonly worldsDir: string;
  readonly exportsDir: string;
  world: World | null = null;
  private pins: PinNote[] = [];
  private pinSeq = 1;
  private viewer: ViewerServer | null = null;
  private capturer = new HeadlessCapturer();
  private preferredPort: number;
  private mcpHandler?: McpHttpHandler;
  private mcpToken?: string;

  constructor(opts?: { homeDir?: string; port?: number; mcpToken?: string }) {
    this.homeDir = opts?.homeDir ?? process.env.VOXEL_AGENTIC_HOME ?? path.join(os.homedir(), '.voxel-agentic-genesis');
    this.worldsDir = path.join(this.homeDir, 'worlds');
    this.exportsDir = path.join(this.homeDir, 'exports');
    this.preferredPort = opts?.port ?? Number(process.env.VOXEL_AGENTIC_PORT ?? 4848);
    this.mcpToken = opts?.mcpToken ?? process.env.VOXEL_AGENTIC_TOKEN;
    fs.mkdirSync(this.worldsDir, { recursive: true });
  }

  enableMcpHttp(handler: McpHttpHandler): void {
    this.mcpHandler = handler;
  }

  private savePath(name: string): string {
    return path.join(this.worldsDir, `${name}.jsonl`);
  }

  private writeLog(world: World): void {
    const file = this.savePath(world.config.name);
    const content = world.log.map(r => JSON.stringify(r)).join('\n') + '\n';
    fs.writeFileSync(file, content, 'utf8');
  }

  async ensureViewer(): Promise<string> {
    if (!this.viewer) {
      this.viewer = new ViewerServer({
        getState: () => this.world?.toWireState() ?? null,
        getDelta: () => this.world?.toWireDelta() ?? null,
        getPins: () => this.listPins(),
        addPin: input => this.addPin(input),
        clearPins: () => this.clearPins(),
        exportBinary: format => {
          const w = this.requireWorld();
          const result = format === 'vox' ? exportVox(w) : format === 'html' ? exportHtml(w) : exportGlb(w);
          return { filename: `${w.config.name}.${format}`, result };
        },
        mcpHandler: this.mcpHandler,
        mcpToken: this.mcpToken
      });
      await this.viewer.start(this.preferredPort);
    }
    return this.viewer.url;
  }

  listWorlds(): string[] {
    if (!fs.existsSync(this.worldsDir)) return [];
    return fs
      .readdirSync(this.worldsDir)
      .filter(f => f.endsWith('.jsonl') && !f.endsWith('.bak.jsonl'))
      .map(f => f.slice(0, -6))
      .sort();
  }

  async openWorld(opts: Partial<WorldConfig> & { fresh?: boolean; scene?: Partial<SceneConfig> }): Promise<{
    viewerUrl: string;
    world: World;
    reopened: boolean;
  }> {
    const name = (opts.name ?? 'my-world').trim();
    const file = this.savePath(name);
    let reopened = false;

    const prevName = this.world?.config.name;
    if (fs.existsSync(file) && !opts.fresh) {
      const lines = fs
        .readFileSync(file, 'utf8')
        .split(/\r?\n/)
        .filter(Boolean)
        .map(line => JSON.parse(line) as WorldLogRecord);
      this.world = World.replay(lines);
      reopened = true;
    } else {
      if (fs.existsSync(file) && opts.fresh) {
        fs.copyFileSync(file, path.join(this.worldsDir, `${name}.bak.jsonl`));
      }
      this.world = new World({ name, size: opts.size, seed: opts.seed }, opts.scene);
      this.writeLog(this.world);
    }
    if (opts.fresh || prevName !== this.world.config.name) {
      this.pins = [];
    }

    const viewerUrl = await this.ensureViewer();
    this.viewer?.broadcastState(this.world.rev);
    return { viewerUrl, world: this.world, reopened };
  }

  requireWorld(): World {
    if (!this.world) {
      throw new Error('No active world. Call world_open first.');
    }
    return this.world;
  }

  execLayer(opts: { layer: string; script: string; seed?: number; order?: number; append?: boolean }) {
    const w = this.requireWorld();
    const res = w.execLayer(opts);
    this.writeLog(w);
    this.viewer?.broadcastState(w.rev);
    return res;
  }

  mutateLayer(action: 'show' | 'hide' | 'delete' | 'reorder', layer: string, order?: number) {
    const w = this.requireWorld();
    const res = w.mutateLayer(action, layer, order);
    this.writeLog(w);
    this.viewer?.broadcastState(w.rev);
    return res;
  }

  updateScene(patch: Partial<SceneConfig>) {
    const w = this.requireWorld();
    const scene = w.updateScene(patch);
    this.writeLog(w);
    this.viewer?.broadcastState(w.rev);
    return scene;
  }

  undo(steps = 1) {
    const w = this.requireWorld();
    const next = w.undo(steps);
    this.world = next;
    this.writeLog(next);
    this.viewer?.broadcastState(next.rev);
    return next;
  }

  addPin(input: { pos: Vec3; normal?: Vec3; note: string }): PinNote {
    const w = this.requireWorld();
    if (!Array.isArray(input.pos) || input.pos.length !== 3) {
      throw new Error('Pin position must be [x, y, z].');
    }
    const x = Math.floor(Number(input.pos[0]));
    const y = Math.floor(Number(input.pos[1]));
    const z = Math.floor(Number(input.pos[2]));
    const normal: Vec3 =
      Array.isArray(input.normal) && input.normal.length === 3
        ? [Number(input.normal[0]), Number(input.normal[1]), Number(input.normal[2])]
        : [0, 1, 0];
    const matId = w.composite.get(x, y, z);
    const material = matId > 0 ? w.materials.get(matId)?.name ?? null : null;
    const layer = w.layerAt(x, y, z);
    const pin: PinNote = {
      id: `pin_${this.pinSeq++}`,
      pos: [x, y, z],
      normal,
      material,
      layer,
      note: (input.note ?? '').trim() || 'Inspect this voxel',
      createdAt: new Date().toISOString()
    };
    this.pins.push(pin);
    return pin;
  }

  listPins(): PinNote[] {
    return this.pins.map(p => ({ ...p, pos: [...p.pos] as Vec3, normal: [...p.normal] as Vec3 }));
  }

  clearPins(): void {
    this.pins = [];
  }

  exportWorld(format: ExportFormat, outPath?: string): {
    format: ExportFormat;
    path: string;
    bytes: number;
    vertices?: number;
    voxels?: number;
  } {
    const w = this.requireWorld();
    const result = format === 'vox' ? exportVox(w) : format === 'html' ? exportHtml(w) : exportGlb(w);
    const targetPath = outPath
      ? path.resolve(outPath)
      : path.join(this.exportsDir, `${w.config.name}.${format}`);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, result.bytes);
    return {
      format: result.format,
      path: targetPath,
      bytes: result.bytes.byteLength,
      ...(result.vertices !== undefined ? { vertices: result.vertices } : {}),
      ...(result.voxels !== undefined ? { voxels: result.voxels } : {})
    };
  }

  async recordVideo(opts?: {
    style?: RecordStyle;
    outPath?: string;
    width?: number;
    height?: number;
    fps?: number;
    durationSec?: number;
    dayPreset?: SceneConfig['preset'];
    overlay?: boolean;
  }): Promise<RecordVideoResult> {
    const w = this.requireWorld();
    const style = opts?.style ?? 'cinema';
    const targetPath = opts?.outPath
      ? path.resolve(opts.outPath)
      : path.join(this.exportsDir, `${w.config.name}-${style}.mp4`);
    return await recordWorldVideo(w, {
      style,
      outPath: targetPath,
      width: opts?.width,
      height: opts?.height,
      fps: opts?.fps,
      durationSec: opts?.durationSec,
      dayPreset: opts?.dayPreset,
      overlay: opts?.overlay
    });
  }

  async capturePng(spec?: CameraSpec): Promise<Buffer> {
    const w = this.requireWorld();
    const viewerUrl = await this.ensureViewer();
    if (spec) this.viewer?.broadcastCamera(spec);
    if (this.viewer?.hasLiveViewer()) {
      try {
        return await this.viewer.requestLiveCapture(spec);
      } catch {
        // Fall through cleanly to warm headless Chromium
      }
    }
    return await this.capturer.capture(viewerUrl, w.toWireState(), spec);
  }

  async close(): Promise<void> {
    await this.capturer.close();
    if (this.viewer) {
      await this.viewer.close();
      this.viewer = null;
    }
  }
}
