#!/usr/bin/env node
/**
 * VoxelBench A/B & Cross-Model Scaling Benchmark:
 *   - Completes amalfi-covetown & machu-picchu on Claude Opus 4.6
 *   - Runs a 100% FAIR Steel-Manned Bare Three.js baseline (16k tokens + 2 visual/console self-debug turns!)
 *   - Runs Cross-Model MCP Scaling on 6 flagship worlds: Opus 4.6 vs Sonnet 4.6 vs Haiku 4.5
 *   - Runs a Blind Opus 4.6 VLM Judge across 5 rubrics (randomized A/B/C/D order!)
 *   - Generates an interactive benchmark report + gallery at voxelbench/index.html
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import type { CameraSpec, Vec3 } from '../src/core/types.js';
import { Session } from '../src/mcp/session.js';
import { dispatchTool, SERVER_INSTRUCTIONS, TOOL_DEFINITIONS } from '../src/mcp/tools.js';

interface BenchPrompt {
  id: string;
  title: string;
  genre: string;
  size: [number, number, number];
  preset: 'cycladic-noon' | 'mediterranean-gold' | 'golden-hour' | 'dusk' | 'overcast';
  prompt: string;
  coEditNote: string;
}

const FLAGSHIP_IDS = [
  'ghibli-bathhouse',
  'medieval-harbor',
  'mars-biodome',
  'alpine-village',
  'venice-canal',
  'the-shire'
] as const;

const PROMPTS: Record<string, BenchPrompt> = {
  'ghibli-bathhouse': {
    id: 'ghibli-bathhouse',
    title: 'Spirit Bathhouse on a Misty Bridge',
    genre: 'Anime Fantasy',
    size: [168, 152, 104],
    preset: 'dusk',
    prompt:
      'Build a breathtaking multi-tiered traditional Japanese fantasy bathhouse inspired by Spirited Away at glowing twilight with useSkyDome: true. Place a sweeping crimson-and-timber arched bridge spanning a deep translucent misty teal river (opacity: 0.58 over stone riverbed) leading directly to a grand 4-story vermilion, cream, and dark-green tiled bathhouse with upturned sweeping eaves, balconies, glowing warm amber paper windows, a tall brick boiler smokestack, cliffside rocky retaining walls with lush 0.5x sakura & pine trees, and 0.25x glowing red paper lanterns, stone bridge lanterns, wooden boats, and rich warm ctx.light glow.',
    coEditNote: 'Add rows of warm glowing golden lanterns along both sides of the crimson bridge and glowing lantern reflections near the entrance gate.'
  },
  'medieval-harbor': {
    id: 'medieval-harbor',
    title: 'Cobblestone Medieval Harbor',
    genre: 'Medieval Maritime',
    size: [176, 152, 88],
    preset: 'golden-hour',
    prompt:
      'Build a bustling medieval coastal harbor at golden hour with useSkyDome: true. Include a deep translucent teal harbor basin (opacity: 0.62 over seabed rocks) bordered by a thick weathered stone sea wall and timber pier, 3 staggered half-timbered Tudor/Hanseatic waterfront taverns & warehouses with pitched slate roofs & glowing leaded windows, a tall circular stone lighthouse at the pier tip with a glowing beacon lantern, a wooden medieval sailing cog moored at the dock, and 0.25x barrels, crates, harbor lamps, and warm ctx.light.',
    coEditNote: 'Add a glowing warm waterfront tavern patio with wooden benches, barrels, and hanging pier lanterns.'
  },
  'mars-biodome': {
    id: 'mars-biodome',
    title: 'Red Crater Mars Biodome',
    genre: 'Hard Sci-Fi',
    size: [168, 152, 88],
    preset: 'golden-hour',
    prompt:
      'Build a sleek near-future Martian research outpost on a rust-red rocky crater terrace under a dusty amber sky with useSkyDome: true. Construct a dramatic translucent geodesic glass biodome (opacity: 0.42 with crisp white structural ribs) enclosing lush terraced emerald hydroponic crops, a miniature central water basin & glowing grow-lights, connected via pressurized airlock tunnels to white-and-orange modular habitat pods, angled dark-blue solar panel arrays, a detailed 0.25x micro-voxel 6-wheeled Mars rover, communications dish, and warm habitat + amber beacon ctx.light.',
    coEditNote: 'Add a glowing illuminated rover landing pad with amber perimeter beacons next to the main airlock.'
  },
  'alpine-village': {
    id: 'alpine-village',
    title: 'Snowy Swiss Alpine Village',
    genre: 'Winter Mountain',
    size: [168, 152, 88],
    preset: 'dusk',
    prompt:
      'Build a cozy snow-blanketed Swiss alpine hillside village at blue-pink twilight with useSkyDome: true. Include stepped snowy terrain, a plowed cobblestone village lane curving past a stone fountain square, 3 staggered timber-and-stone chalets with steep snow-capped pitched roofs, carved wooden balconies, warm glowing golden windows, and smoking stone chimneys, snow-frosted 0.5x micro-voxel pine trees, and 0.25x glowing iron streetlamps, wooden benches, stacked firewood, and warm ctx.light point lights illuminating the snow.',
    coEditNote: 'Add a glowing wooden winter market stall with warm festive string lights in the village square.'
  },
  'venice-canal': {
    id: 'venice-canal',
    title: 'Venetian Canal Bend at Golden Hour',
    genre: 'Italian Historic',
    size: [168, 152, 84],
    preset: 'golden-hour',
    prompt:
      'Build a picturesque Venetian canal corner at golden hour with useSkyDome: true. Include a curving turquoise-green canal (translucent water opacity: 0.62 over stone canal bed) spanned by an arched white-limestone Rialto-inspired stepped footbridge, 3 staggered pastel palazzos (ochre, dusty rose, cream) with terracotta roofs, gothic arched windows, dark shutters & marble balconies, striped wooden mooring poles, 2 detailed dark wooden gondolas docked along the quay, and 0.25x wrought-iron lamps, flower boxes, café tables, and warm ctx.light glow.',
    coEditNote: 'Add a cozy waterside café terrace with striped umbrella and warm glowing string lanterns along the quay.'
  },
  'the-shire': {
    id: 'the-shire',
    title: 'The Shire — Bag End Hillside',
    genre: 'Fantasy Pastoral',
    size: [168, 152, 84],
    preset: 'golden-hour',
    prompt:
      'Build an iconic Lord of the Rings Shire (Hobbiton) rolling emerald hillside at golden hour with useSkyDome: true. Include lush terraced green slopes, a winding golden-dirt lane, a shallow translucent brook (opacity: 0.60) crossed by an arched stone footbridge, 3 Hobbit holes carved cleanly into the slopes (Bag End at the top with curved stone retaining facade, iconic round green wooden door, warm glowing circular porthole windows & brick chimneys; 2 smaller yellow/red-door Hobbit holes lower down), dry-stone garden walls, pumpkin & flower beds, a grand sprawling 0.5x micro-voxel Party Tree oak, and 0.25x split-rail fences, warm lantern posts with ctx.light, garden benches, and wooden signpost.',
    coEditNote: 'Add a festive wooden Hobbit picnic table with glowing warm party lanterns outside Bag End and switch lighting to warm dusk.'
  },
  'amalfi-covetown': {
    id: 'amalfi-covetown',
    title: 'Amalfi Cliffside Cove Village',
    genre: 'Coastal Italian',
    size: [176, 152, 96],
    preset: 'mediterranean-gold',
    prompt:
      'Build a vibrant Amalfi Coast / Positano cliffside village cascading steeply down into a crystal-clear translucent turquoise cove (opacity: 0.58 over sandy rocky seabed) with useSkyDome: true. Stack 6+ staggered pastel ochre, coral-pink, lemon-yellow, and cream stucco cliff houses with shallow terracotta barrel-tile roofs, arched balconies, recessed green shutters, a majolica-tiled church dome, stepped stone stair-alleys descending to a pebble beach with colorful striped beach umbrellas and docked wooden fishing boats, lush 0.5x lemon trees, cypresses & magenta bougainvillea vines, and 0.25x wrought-iron lamps, flower boxes, café tables, and warm ctx.light glow.',
    coEditNote: 'Add a glowing cliffside sunset pergola tavern overlooking the cove and switch lighting to warm golden hour.'
  },
  'machu-picchu': {
    id: 'machu-picchu',
    title: 'Andean Cloud Citadel Terraces',
    genre: 'Ancient Mountain',
    size: [168, 152, 96],
    preset: 'golden-hour',
    prompt:
      'Build a dramatic Inca mountain citadel inspired by Machu Picchu bathed in golden-hour sunlight with useSkyDome: true. Sculpt a steep emerald-green mountain ridge with sweeping stepped dry-stone agricultural terraces, a central ceremonial stone plaza, weathered granite temples & gabled stone houses with warm thatched roofs, carved stone staircases climbing up to an upper sun-temple lookout peak, lush 0.5x micro-voxel mountain shrubs & stunted cloud-forest trees, and 0.25x stone fire braziers, terrace planters, wooden footbridges, and subtle warm ctx.light accents.',
    coEditNote: 'Add warm glowing ceremonial fire braziers lining the main staircase up to the Sun Temple peak and switch to dramatic low-angle sunset.'
  }
};

interface Pricing {
  inputPerM: number;
  outputPerM: number;
  cacheReadPerM: number;
  cacheWritePerM: number;
}

/** Real 2026 Anthropic API pricing for accurate spend caps. */
function getRealPricing(model: string): Pricing {
  const m = model.toLowerCase();
  if (m.includes('opus-4-6') || m.includes('opus-4-5')) {
    return { inputPerM: 5, outputPerM: 25, cacheReadPerM: 0.5, cacheWritePerM: 6.25 };
  }
  if (m.includes('opus')) {
    return { inputPerM: 15, outputPerM: 75, cacheReadPerM: 1.5, cacheWritePerM: 18.75 };
  }
  if (m.includes('haiku')) {
    return { inputPerM: 1, outputPerM: 5, cacheReadPerM: 0.1, cacheWritePerM: 1.25 };
  }
  return { inputPerM: 3, outputPerM: 15, cacheReadPerM: 0.3, cacheWritePerM: 3.75 };
}

interface UsageTotals {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  usd: number;
}

function addUsage(totals: UsageTotals, usage: Record<string, number> | undefined, model: string): void {
  if (!usage) return;
  const p = getRealPricing(model);
  const inp = usage.input_tokens ?? 0;
  const out = usage.output_tokens ?? 0;
  const cr = usage.cache_read_input_tokens ?? 0;
  const cw = usage.cache_creation_input_tokens ?? 0;
  totals.inputTokens += inp;
  totals.outputTokens += out;
  totals.cacheReadTokens += cr;
  totals.cacheWriteTokens += cw;
  totals.usd += (inp * p.inputPerM + out * p.outputPerM + cr * p.cacheReadPerM + cw * p.cacheWritePerM) / 1_000_000;
}

interface AnthropicBlock {
  type: 'text' | 'tool_use' | 'tool_result' | 'image';
  text?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
  tool_use_id?: string;
  content?: unknown;
  is_error?: boolean;
  source?: { type: 'base64'; media_type: string; data: string };
}

interface AnthropicMessage {
  role: 'user' | 'assistant';
  content: string | AnthropicBlock[];
}

function loadDotEnv(dir: string): void {
  const envPath = path.join(dir, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const rawLine of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

async function resolveModel(apiKey: string, candidates: string[]): Promise<string> {
  for (const model of candidates) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({ model, max_tokens: 12, messages: [{ role: 'user', content: 'ok' }] })
    });
    if (res.ok) return model;
    const txt = await res.text();
    if (res.status === 401) throw new Error(`Invalid ANTHROPIC_API_KEY: ${txt}`);
  }
  throw new Error(`No working model found in [${candidates.join(', ')}]`);
}

async function callAnthropic(opts: {
  apiKey: string;
  model: string;
  system: string;
  tools?: unknown[];
  messages: AnthropicMessage[];
  maxTokens?: number;
}): Promise<{ content: AnthropicBlock[]; stop_reason: string; usage?: Record<string, number> }> {
  const body: Record<string, unknown> = {
    model: opts.model,
    max_tokens: opts.maxTokens ?? 8192,
    system: [{ type: 'text', text: opts.system, cache_control: { type: 'ephemeral' } }],
    messages: opts.messages
  };
  if (opts.tools && opts.tools.length > 0) {
    body.tools = opts.tools.map((t, i) =>
      i === opts.tools!.length - 1 ? { ...(t as Record<string, unknown>), cache_control: { type: 'ephemeral' } } : t
    );
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': opts.apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify(body)
    });
    if (res.ok) {
      return (await res.json()) as { content: AnthropicBlock[]; stop_reason: string; usage?: Record<string, number> };
    }
    const errText = await res.text();
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      await new Promise(r => setTimeout(r, 3000 * Math.pow(2, attempt)));
      continue;
    }
    throw new Error(`Anthropic API (${opts.model}) HTTP ${res.status}: ${errText}`);
  }
  throw new Error('Anthropic API exhausted retries');
}

function pruneOldImages(messages: AnthropicMessage[], keepLatest = 2): void {
  const refs: Array<{ arr: AnthropicBlock[]; idx: number }> = [];
  for (const m of messages) {
    if (!Array.isArray(m.content)) continue;
    for (let i = 0; i < m.content.length; i++) {
      const b = m.content[i];
      if (b.type === 'image') refs.push({ arr: m.content, idx: i });
      if (b.type === 'tool_result' && Array.isArray(b.content)) {
        const inner = b.content as AnthropicBlock[];
        for (let j = 0; j < inner.length; j++) {
          if (inner[j].type === 'image') refs.push({ arr: inner, idx: j });
        }
      }
    }
  }
  const drop = refs.length - keepLatest;
  for (let i = 0; i < drop; i++) {
    refs[i].arr[refs[i].idx] = { type: 'text', text: '[earlier image omitted]' };
  }
}

function orbitSpecForWorld(
  b: { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number } | null,
  worldSize: [number, number, number],
  angleDeg: number,
  elevDeg = 25,
  distScale = 1.22
): CameraSpec {
  const cx = b ? (b.minX + b.maxX) * 0.5 : worldSize[0] * 0.5;
  const cy = b ? b.minY + (b.maxY - b.minY) * 0.36 : worldSize[2] * 0.3;
  const cz = b ? (b.minZ + b.maxZ) * 0.5 : worldSize[1] * 0.5;
  const spanX = b ? b.maxX - b.minX + 1 : worldSize[0];
  const spanZ = b ? b.maxZ - b.minZ + 1 : worldSize[1];
  const spanY = b ? b.maxY - b.minY + 1 : worldSize[2];
  const radius = Math.max(28, Math.hypot(spanX, spanZ, spanY) * 0.58 * distScale);
  const rad = (angleDeg * Math.PI) / 180;
  const el = (elevDeg * Math.PI) / 180;
  return {
    eye: [
      cx + Math.cos(el) * Math.sin(rad) * radius,
      cy + Math.sin(el) * radius,
      cz + Math.cos(el) * Math.cos(rad) * radius
    ] as Vec3,
    target: [cx, cy, cz],
    fov: 38,
    projection: 'perspective',
    width: 1280,
    height: 720
  };
}

function stitchMp4(worldDir: string, buildFrames: string[], orbitFrames: string[], before?: string, after?: string): boolean {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  } catch {
    return false;
  }
  const listPath = path.join(worldDir, 'frames', 'concat.txt');
  const lines: string[] = [];
  const push = (f: string, d: number) => {
    lines.push(`file '${f.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`);
    lines.push(`duration ${d.toFixed(3)}`);
  };
  for (const f of orbitFrames.slice(0, 24)) push(f, 0.075);
  for (const f of buildFrames) push(f, 0.45);
  if (before && after) {
    push(before, 0.65);
    push(after, 1.15);
  }
  for (const f of orbitFrames) push(f, 0.075);
  const last = orbitFrames[orbitFrames.length - 1] ?? buildFrames[buildFrames.length - 1];
  if (last) lines.push(`file '${last.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`);
  fs.writeFileSync(listPath, lines.join('\n') + '\n', 'utf8');
  execFileSync(
    'ffmpeg',
    [
      '-y', '-f', 'concat', '-safe', '0', '-i', listPath,
      '-vf', 'fps=30,scale=1280:720:flags=lanczos',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
      path.join(worldDir, 'timelapse.mp4')
    ],
    { stdio: 'ignore' }
  );
  return true;
}

/** Robustly extract HTML from fenced, unclosed-fence, or bare responses (fixes Round 1 truncation bug!). */
function extractCleanHtml(text: string): string {
  const closed = text.match(/```html\s*([\s\S]*?)```/i);
  if (closed) return closed[1].trim();
  const unclosedFence = text.match(/```html\s*([\s\S]*)$/i);
  if (unclosedFence) return unclosedFence[1].replace(/```\s*$/, '').trim();
  const docIdx = text.search(/<!doctype html|<html/i);
  if (docIdx >= 0) return text.slice(docIdx).replace(/```\s*$/, '').trim();
  return text.trim();
}

async function launchChrome() {
  const args = [
    '--enable-webgl', '--ignore-gpu-blocklist',
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'
  ];
  for (const channel of ['chrome', 'msedge'] as const) {
    try {
      return await chromium.launch({ channel, headless: true, args });
    } catch {
      // next
    }
  }
  return await chromium.launch({ headless: true, args });
}

async function renderBareHtmlToPng(html: string, outPng: string): Promise<{ errors: string[]; pngBase64: string }> {
  const errors: string[] = [];
  const browser = await launchChrome();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
    page.on('console', m => {
      if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
    });
    await page.setContent(html, { waitUntil: 'networkidle', timeout: 25000 }).catch(() => {});
    await page.waitForTimeout(2500);
    const buf = await page.screenshot({ path: outPng, type: 'png' });
    return { errors, pngBase64: buf.toString('base64') };
  } finally {
    await browser.close().catch(() => {});
  }
}

interface McpModelRun {
  model: string;
  voxels: number;
  layers: number;
  microInstances: number;
  lights: number;
  turns: number;
  buildSeconds: number;
  costUsd: number;
  coEditOk: boolean;
  htmlBytes: number;
  glbBytes: number;
  heroRelPath: string;
  showcaseRelPath: string;
}

async function runMcpBuild(opts: {
  spec: BenchPrompt;
  apiKey: string;
  model: string;
  outDir: string;
  relPrefix: string;
  maxTurns: number;
  recordVideo: boolean;
  maxUsd: number;
  globalUsage: UsageTotals;
}): Promise<McpModelRun> {
  const t0 = performance.now();
  fs.mkdirSync(opts.outDir, { recursive: true });
  const framesDir = path.join(opts.outDir, 'frames');
  if (opts.recordVideo) fs.mkdirSync(framesDir, { recursive: true });

  const session = new Session({ homeDir: path.join(opts.outDir, '.vag-home'), port: 0 });
  const localUsage: UsageTotals = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, usd: 0 };
  const anthropicTools = TOOL_DEFINITIONS.map(t => ({
    name: t.name,
    description: t.description,
    input_schema: t.inputSchema
  }));

  const systemPrompt = [
    SERVER_INSTRUCTIONS,
    'You are building a showcase-grade voxel diorama autonomously for VoxelBench.',
    'Follow a crisp 5-layer plan (1: terrain/water -> 2: hero architecture -> 3: secondary details -> 4: 0.5x micro-foliage -> 5: 0.25x micro-props & ctx.light warm glow).',
    'Budget turns wisely so every layer including micro-foliage, micro-props, and warm ctx.light finishes cleanly.',
    'Always set useSkyDome: true AND save your best front-facing heroCamera ({ eye, target, fov: 38, projection: "perspective" }) via world_scene so the gallery thumbnail faces the hero front.'
  ].join('\n');

  const messages: AnthropicMessage[] = [
    {
      role: 'user',
      content: `Open a fresh world named "${opts.spec.id}" (fresh: true, size ${JSON.stringify(opts.spec.size)}, preset "${opts.spec.preset}"). ${opts.spec.prompt} Save your best cinematic front heroCamera in world_scene before finishing.`
    }
  ];

  const buildFrames: string[] = [];
  let turns = 0;
  let coEditBefore: string | undefined;
  let coEditAfter: string | undefined;
  let coEditOk = false;

  const snapFrame = async (name: string): Promise<string | undefined> => {
    if (!opts.recordVideo || !session.world || session.world.composite.countSolid() === 0) return undefined;
    const w = session.world;
    const h = w.scene.heroCamera;
    const cam = h
      ? { eye: h.eye, target: h.target, fov: h.fov ?? 38, projection: h.projection ?? 'perspective', width: 1280, height: 720 }
      : orbitSpecForWorld(w.composite.bounds(), w.config.size, 36, 25, 1.25);
    const png = await session.capturePng(cam);
    const fp = path.join(framesDir, `${name}.png`);
    fs.writeFileSync(fp, png);
    return fp;
  };

  try {
    while (turns < opts.maxTurns && opts.globalUsage.usd < opts.maxUsd) {
      turns++;
      pruneOldImages(messages, 2);
      const resp = await callAnthropic({
        apiKey: opts.apiKey,
        model: opts.model,
        system: systemPrompt,
        tools: anthropicTools,
        messages
      });
      addUsage(localUsage, resp.usage, opts.model);
      addUsage(opts.globalUsage, resp.usage, opts.model);
      messages.push({ role: 'assistant', content: resp.content });

      const toolUses = resp.content.filter(b => b.type === 'tool_use');
      if (toolUses.length === 0) break;

      const results: AnthropicBlock[] = [];
      for (const tu of toolUses) {
        const tName = String(tu.name);
        const tArgs = (tu.input ?? {}) as Record<string, unknown>;
        console.log(`    [${opts.model} t${turns}] ${tName}${tName === 'world_exec' ? `(${tArgs.layer})` : ''}  (spend \$${opts.globalUsage.usd.toFixed(2)})`);
        const res = await dispatchTool(session, tName, tArgs);
        results.push({
          type: 'tool_result',
          tool_use_id: tu.id,
          content: res.content.map(c =>
            c.type === 'image'
              ? { type: 'image', source: { type: 'base64', media_type: c.mimeType, data: c.data } }
              : { type: 'text', text: c.text }
          ),
          ...(res.isError ? { is_error: true } : {})
        });
        if (!res.isError && (tName === 'world_exec' || tName === 'world_scene')) {
          const fp = await snapFrame(`build_${String(buildFrames.length + 1).padStart(3, '0')}`);
          if (fp) buildFrames.push(fp);
        }
      }
      messages.push({ role: 'user', content: results });
    }

    // Turn-10 Co-Edit Pin pass
    if (session.world && opts.globalUsage.usd < opts.maxUsd) {
      const w = session.world;
      const b = w.composite.bounds();
      if (b) {
        const px = Math.round((b.minX + b.maxX) * 0.5);
        const pz = Math.round((b.minZ + b.maxZ) * 0.5);
        const py = Math.max(b.minY, w.composite.groundY(px, pz));
        session.addPin({ pos: [px, py, pz], normal: [0, 1, 0], note: opts.spec.coEditNote });
        coEditBefore = await snapFrame('coedit_before');
        messages.push({
          role: 'user',
          content: 'A human co-creator dropped a Co-Edit Pin. Call world_look(view="pins", clearPins: true), apply that exact localized edit cleanly, verify with world_look, and save your best front heroCamera in world_scene.'
        });
        for (let ct = 0; ct < 4 && opts.globalUsage.usd < opts.maxUsd; ct++) {
          turns++;
          pruneOldImages(messages, 2);
          const resp = await callAnthropic({
            apiKey: opts.apiKey,
            model: opts.model,
            system: systemPrompt,
            tools: anthropicTools,
            messages
          });
          addUsage(localUsage, resp.usage, opts.model);
          addUsage(opts.globalUsage, resp.usage, opts.model);
          messages.push({ role: 'assistant', content: resp.content });
          const toolUses = resp.content.filter(b => b.type === 'tool_use');
          if (toolUses.length === 0) {
            coEditOk = true;
            break;
          }
          const results: AnthropicBlock[] = [];
          for (const tu of toolUses) {
            const tName = String(tu.name);
            const tArgs = (tu.input ?? {}) as Record<string, unknown>;
            const res = await dispatchTool(session, tName, tArgs);
            if (tName === 'world_exec' && !res.isError) coEditOk = true;
            results.push({
              type: 'tool_result',
              tool_use_id: tu.id,
              content: res.content.map(c =>
                c.type === 'image'
                  ? { type: 'image', source: { type: 'base64', media_type: c.mimeType, data: c.data } }
                  : { type: 'text', text: c.text }
              ),
              ...(res.isError ? { is_error: true } : {})
            });
          }
          messages.push({ role: 'user', content: results });
        }
        coEditAfter = await snapFrame('coedit_after');
      }
    }

    const w = session.requireWorld();
    const htmlExp = session.exportWorld('html', path.join(opts.outDir, 'showcase.html'));
    const glbExp = session.exportWorld('glb', path.join(opts.outDir, 'world.glb'));
    session.exportWorld('vox', path.join(opts.outDir, 'world.vox'));

    const h = w.scene.heroCamera;
    const heroSpec: CameraSpec = h
      ? { eye: h.eye, target: h.target, fov: h.fov ?? 38, projection: h.projection ?? 'perspective', width: 1280, height: 720 }
      : orbitSpecForWorld(w.composite.bounds(), w.config.size, 36, 24, 1.2);
    fs.writeFileSync(path.join(opts.outDir, 'hero.png'), await session.capturePng(heroSpec));

    if (opts.recordVideo) {
      const orbitFrames: string[] = [];
      const b = w.composite.bounds();
      const baseAngle = h ? (Math.atan2(h.eye[0] - h.target[0], h.eye[2] - h.target[2]) * 180) / Math.PI : 36;
      for (let i = 0; i < 48; i++) {
        const t = i / 47;
        const png = await session.capturePng(orbitSpecForWorld(b, w.config.size, baseAngle - 45 + t * 110, 22 + Math.sin(t * Math.PI) * 8, 1.2));
        const fp = path.join(framesDir, `orbit_${String(i).padStart(3, '0')}.png`);
        fs.writeFileSync(fp, png);
        orbitFrames.push(fp);
      }
      stitchMp4(opts.outDir, buildFrames, orbitFrames, coEditBefore, coEditAfter);
    }

    const layers = w.listLayers();
    return {
      model: opts.model,
      voxels: w.composite.countSolid(),
      layers: layers.length,
      microInstances: layers.reduce((s, l) => s + (l.microInstances ?? 0), 0),
      lights: layers.reduce((s, l) => s + (l.lights ?? 0), 0),
      turns,
      buildSeconds: Math.round((performance.now() - t0) / 100) / 10,
      costUsd: Math.round(localUsage.usd * 1000) / 1000,
      coEditOk,
      htmlBytes: htmlExp.bytes,
      glbBytes: glbExp.bytes,
      heroRelPath: `${opts.relPrefix}/hero.png`,
      showcaseRelPath: `${opts.relPrefix}/showcase.html`
    };
  } finally {
    await session.close();
  }
}

interface FairBareRun {
  model: string;
  costUsd: number;
  buildSeconds: number;
  refinementRounds: number;
  initialErrors: number;
  finalErrors: number;
  coEditErrors: number;
  heroRelPath: string;
  htmlRelPath: string;
}

/**
 * Steel-manned, 100% FAIR Bare Three.js control:
 *   - 16,384 max_tokens (no truncation!)
 *   - Uses classic global UMD Three.js CDN (three@0.128.0 + OrbitControls) for reliable browser loading
 *   - Gets up to 2 visual + console-error self-debug refinement turns (seeing its own PNG screenshot!)
 *   - Performs the exact same Turn-10 localized co-edit
 */
async function runFairBareThreeJs(opts: {
  spec: BenchPrompt;
  apiKey: string;
  model: string;
  outDir: string;
  relPrefix: string;
  globalUsage: UsageTotals;
}): Promise<FairBareRun> {
  const t0 = performance.now();
  fs.mkdirSync(opts.outDir, { recursive: true });
  const localUsage: UsageTotals = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, usd: 0 };

  const system = [
    'You are an expert Three.js WebGL creative coder competing in a fair visual benchmark.',
    'Write a complete, compact, working single-file HTML page using Three.js r128 UMD CDN (<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js"></script> and <script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js"></script>).',
    'Keep code concise and cleanly structured (under 500 lines using helper functions & InstancedMesh) so it NEVER truncates.',
    'Output ONLY the complete HTML inside a single ```html ... ``` code block.'
  ].join('\n');

  const messages: AnthropicMessage[] = [
    {
      role: 'user',
      content: `Build a richly detailed voxel-style 3D diorama in Three.js: ${opts.spec.prompt}\nFrame the hero perspective immediately on load with shadows, warm lighting, and sky background.`
    }
  ];

  let html = '';
  let lastCap = { errors: [] as string[], pngBase64: '' };
  let initialErrors = 0;
  let refinementRounds = 0;

  for (let round = 0; round < 3; round++) {
    pruneOldImages(messages, 1);
    const resp = await callAnthropic({
      apiKey: opts.apiKey,
      model: opts.model,
      system,
      messages,
      maxTokens: 16384
    });
    addUsage(localUsage, resp.usage, opts.model);
    addUsage(opts.globalUsage, resp.usage, opts.model);
    const txt = resp.content.filter(b => b.type === 'text').map(b => b.text ?? '').join('\n');
    html = extractCleanHtml(txt);
    fs.writeFileSync(path.join(opts.outDir, 'bare_fair.html'), html, 'utf8');
    lastCap = await renderBareHtmlToPng(html, path.join(opts.outDir, 'bare_fair.png'));
    if (round === 0) initialErrors = lastCap.errors.length;
    console.log(`    [bare-fair r${round + 1}] errors=${lastCap.errors.length} bytes=${html.length}  (spend \$${opts.globalUsage.usd.toFixed(2)})`);

    if (round === 2) break;
    refinementRounds++;
    messages.push({ role: 'assistant', content: resp.content });
    messages.push({
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/png', data: lastCap.pngBase64 } },
        {
          type: 'text',
          text:
            lastCap.errors.length > 0
              ? `Your page had runtime errors: ${lastCap.errors.slice(0, 5).join(' | ')}. Fix all errors and refine visual quality based on the rendered screenshot above. Output the full fixed HTML in \`\`\`html.`
              : `Here is your rendered screenshot. Visually critique silhouette, proportions, lighting, and detail, and make one strong polish pass. Output the full updated HTML in \`\`\`html.`
        }
      ]
    });
  }

  // Now run the exact same Turn-10 Co-Edit request!
  messages.push({
    role: 'user',
    content: `Now apply this localized edit without breaking any existing geometry: ${opts.spec.coEditNote}\nOutput the complete updated HTML in \`\`\`html.`
  });
  pruneOldImages(messages, 1);
  const coResp = await callAnthropic({
    apiKey: opts.apiKey,
    model: opts.model,
    system,
    messages,
    maxTokens: 16384
  });
  addUsage(localUsage, coResp.usage, opts.model);
  addUsage(opts.globalUsage, coResp.usage, opts.model);
  const coHtml = extractCleanHtml(coResp.content.filter(b => b.type === 'text').map(b => b.text ?? '').join('\n'));
  fs.writeFileSync(path.join(opts.outDir, 'bare_fair_after.html'), coHtml, 'utf8');
  const coCap = await renderBareHtmlToPng(coHtml, path.join(opts.outDir, 'bare_fair_after.png'));
  console.log(`    [bare-fair co-edit] errors=${coCap.errors.length}  (spend \$${opts.globalUsage.usd.toFixed(2)})`);

  return {
    model: opts.model,
    costUsd: Math.round(localUsage.usd * 1000) / 1000,
    buildSeconds: Math.round((performance.now() - t0) / 100) / 10,
    refinementRounds,
    initialErrors,
    finalErrors: lastCap.errors.length,
    coEditErrors: coCap.errors.length,
    heroRelPath: `${opts.relPrefix}/bare_fair_after.png`,
    htmlRelPath: `${opts.relPrefix}/bare_fair_after.html`
  };
}

interface JudgeScores {
  architecture: number;
  scaleConsistency: number;
  lighting: number;
  promptFidelity: number;
  craftOverall: number;
  notes: string;
}

/** Blind Opus 4.6 VLM Judge: shuffles candidate images A/B/C/D so zero ordering bias! */
async function judgeWorldBlind(opts: {
  spec: BenchPrompt;
  apiKey: string;
  judgeModel: string;
  candidates: Array<{ key: string; pngPath: string }>;
  globalUsage: UsageTotals;
}): Promise<Record<string, JudgeScores>> {
  const valid = opts.candidates.filter(c => fs.existsSync(c.pngPath));
  // Deterministic Fisher-Yates shuffle seeded by world id
  const shuffled = [...valid];
  let seed = 0;
  for (let i = 0; i < opts.spec.id.length; i++) seed = (seed * 31 + opts.spec.id.charCodeAt(i)) >>> 0;
  for (let i = shuffled.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const labels = ['A', 'B', 'C', 'D', 'E', 'F'];
  const content: AnthropicBlock[] = [
    {
      type: 'text',
      text: `You are an impartial 3D art director & voxel craft judge. Score each anonymized 3D render below against the exact prompt:\n\nPROMPT: "${opts.spec.prompt}"\nCO-EDIT REQUEST: "${opts.spec.coEditNote}"\n\nRate each candidate strictly from 1.0 to 10.0 on:\n- architecture (silhouette, roofs, structural readability, non-repetitive craft)\n- scaleConsistency (cohesive voxel proportions without jarring mixel clutter)\n- lighting (shadows, atmosphere, translucent water/glow, visual depth)\n- promptFidelity (all requested landmarks + co-edit clearly visible)\n- craftOverall (honest overall artistic impression — give blank/broken renders 1.0)\n\nReturn ONLY valid JSON mapping label ("A", "B", ...) to { architecture, scaleConsistency, lighting, promptFidelity, craftOverall, notes }.`
    }
  ];
  shuffled.forEach((c, idx) => {
    content.push({ type: 'text', text: `Candidate ${labels[idx]}:` });
    content.push({
      type: 'image',
      source: { type: 'base64', media_type: 'image/png', data: fs.readFileSync(c.pngPath).toString('base64') }
    });
  });

  const resp = await callAnthropic({
    apiKey: opts.apiKey,
    model: opts.judgeModel,
    system: 'You are a strict, unbiased 3D art director judging renders blindly. Output strict JSON only.',
    messages: [{ role: 'user', content }],
    maxTokens: 2048
  });
  addUsage(opts.globalUsage, resp.usage, opts.judgeModel);
  const txt = resp.content.filter(b => b.type === 'text').map(b => b.text ?? '').join('\n');
  const jsonMatch = txt.match(/\{[\s\S]*\}/);
  const raw = jsonMatch ? (JSON.parse(jsonMatch[0]) as Record<string, JudgeScores>) : {};
  const mapped: Record<string, JudgeScores> = {};
  shuffled.forEach((c, idx) => {
    const score = raw[labels[idx]];
    if (score) mapped[c.key] = score;
  });
  return mapped;
}

interface WorldComparisonEntry {
  id: string;
  title: string;
  genre: string;
  opusMcp?: McpModelRun;
  sonnetMcp?: McpModelRun;
  haikuMcp?: McpModelRun;
  bareFair?: FairBareRun;
  judgeScores?: Record<string, JudgeScores>;
}

function generateBenchmarkHtml(benchDir: string, entries: WorldComparisonEntry[], allOpusSummary: unknown[]): void {
  const avg = (key: 'opusMcp' | 'sonnetMcp' | 'haikuMcp' | 'bareFair', field: keyof JudgeScores): number => {
    const vals = entries
      .map(e => e.judgeScores?.[key]?.[field])
      .filter((v): v is number => typeof v === 'number');
    return vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100 : 0;
  };

  const trackMeta = [
    { key: 'opusMcp' as const, label: 'Claude Opus 4.6 + MCP', color: '#f59e0b' },
    { key: 'sonnetMcp' as const, label: 'Claude Sonnet 4.6 + MCP', color: '#38bdf8' },
    { key: 'haikuMcp' as const, label: 'Claude Haiku 4.5 + MCP', color: '#a78bfa' },
    { key: 'bareFair' as const, label: 'Fair Bare Three.js (Opus 4.6 + 2 visual debug turns)', color: '#f87171' }
  ];

  const barRows = trackMeta
    .map(t => {
      const score = avg(t.key, 'craftOverall');
      const arch = avg(t.key, 'architecture');
      const light = avg(t.key, 'lighting');
      const fid = avg(t.key, 'promptFidelity');
      return `
      <div class="bar-row">
        <div class="bar-label"><strong>${t.label}</strong><span>Arch ${arch} · Light ${light} · Fidelity ${fid}</span></div>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, score * 10)}%;background:${t.color}"></div></div>
        <div class="bar-val">${score.toFixed(2)} / 10</div>
      </div>`;
    })
    .join('\n');

  const comparisons = entries
    .map(e => {
      const cols = trackMeta
        .map(t => {
          const score = e.judgeScores?.[t.key];
          let img = '';
          let link = '';
          let sub = '';
          if (t.key === 'bareFair' && e.bareFair) {
            img = `./${e.bareFair.heroRelPath}`;
            link = `./${e.bareFair.htmlRelPath}`;
            sub = `\$${e.bareFair.costUsd.toFixed(2)} · ${e.bareFair.finalErrors} err`;
          } else {
            const run = e[t.key] as McpModelRun | undefined;
            if (run) {
              img = `./${run.heroRelPath}`;
              link = `./${run.showcaseRelPath}`;
              sub = `${(run.voxels / 1000).toFixed(0)}k vox · ${run.microInstances} props · \$${run.costUsd.toFixed(2)}`;
            }
          }
          if (!img) return '';
          return `
          <div class="cmp-cell">
            <a href="${link}" target="_blank"><img src="${img}" loading="lazy" /></a>
            <div class="cmp-meta">
              <strong style="color:${t.color}">${t.label.replace(' (Opus 4.6 + 2 visual debug turns)', '')}</strong>
              <span class="score-pill">${score ? `${score.craftOverall.toFixed(1)}/10` : '—'}</span>
            </div>
            <div class="cmp-sub">${sub}</div>
            ${score?.notes ? `<p class="cmp-note">${score.notes}</p>` : ''}
          </div>`;
        })
        .join('\n');
      return `
      <section class="cmp-world">
        <div class="cmp-head">
          <h2>${e.title}</h2>
          <span class="badge">${e.genre}</span>
        </div>
        <div class="cmp-grid">${cols}</div>
      </section>`;
    })
    .join('\n');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>VoxelBench — Cross-Model & Bare Three.js Fair Benchmark</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif; background: #0b0e14; color: #f3f4f6; }
    header, main { max-width: 1340px; margin: 0 auto; padding: 24px 20px; }
    h1 { margin: 0 0 8px; font-size: 32px; letter-spacing: -0.02em; }
    .sub { color: #9ca3af; max-width: 820px; line-height: 1.55; margin: 0 0 16px; }
    .nav { display: flex; gap: 10px; margin-bottom: 24px; }
    .nav a { text-decoration: none; padding: 8px 14px; border-radius: 8px; font-size: 13px; font-weight: 600; background: #1a2130; color: #e5e7eb; border: 1px solid #2b3548; }
    .nav a.primary { background: #f59e0b; color: #111827; border-color: #f59e0b; }
    .scoreboard { background: #141923; border: 1px solid #263042; border-radius: 14px; padding: 20px; margin-bottom: 28px; display: flex; flex-direction: column; gap: 14px; }
    .bar-row { display: grid; grid-template-columns: 340px 1fr 84px; align-items: center; gap: 14px; }
    .bar-label { display: flex; flex-direction: column; gap: 2px; font-size: 13px; }
    .bar-label span { font-size: 11px; color: #9ca3af; }
    .bar-track { height: 14px; background: #0b0e14; border-radius: 999px; overflow: hidden; border: 1px solid #263042; }
    .bar-fill { height: 100%; border-radius: 999px; }
    .bar-val { font-weight: 700; font-size: 14px; text-align: right; font-variant-numeric: tabular-nums; }
    .cmp-world { background: #141923; border: 1px solid #263042; border-radius: 14px; padding: 18px; margin-bottom: 22px; }
    .cmp-head { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; }
    .cmp-head h2 { margin: 0; font-size: 20px; }
    .badge { font-size: 11px; font-weight: 600; padding: 3px 9px; border-radius: 999px; background: rgba(245,158,11,0.14); color: #fcd34d; border: 1px solid rgba(245,158,11,0.35); }
    .cmp-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(270px, 1fr)); gap: 14px; }
    .cmp-cell { background: #0f131b; border: 1px solid #222b3b; border-radius: 10px; overflow: hidden; padding-bottom: 10px; }
    .cmp-cell img { width: 100%; aspect-ratio: 16/9; object-fit: cover; display: block; }
    .cmp-meta { display: flex; justify-content: space-between; align-items: center; padding: 8px 10px 2px; font-size: 12px; gap: 8px; }
    .score-pill { background: #1f2937; color: #f9fafb; padding: 2px 7px; border-radius: 6px; font-weight: 700; font-variant-numeric: tabular-nums; }
    .cmp-sub { padding: 0 10px; font-size: 11px; color: #9ca3af; font-variant-numeric: tabular-nums; }
    .cmp-note { margin: 6px 10px 0; font-size: 11px; color: #cbd5e1; line-height: 1.4; }
    @media (max-width: 780px) { .bar-row { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <header>
    <h1>VoxelBench A/B — Fair Bare Three.js vs. Multi-Model MCP Studio</h1>
    <p class="sub">Blind Opus 4.6 VLM evaluation (randomized A/B/C/D order) comparing <strong>Claude Opus 4.6</strong>, <strong>Sonnet 4.6</strong>, and <strong>Haiku 4.5</strong> driving <strong>Voxel Agentic Genesis MCP</strong> against a steel-manned <strong>Fair Bare Three.js</strong> baseline (16k token cap + 2 visual & console-error self-debug rounds + Turn-10 co-edit). Click any card to open the live interactive 3D world.</p>
    <div class="nav">
      <a class="primary" href="./index.html">15-World Opus Gallery (${allOpusSummary.length} worlds)</a>
      <a href="https://github.com/AAPOFoundation/voxel-agentic-genesis" target="_blank">GitHub Repo</a>
    </div>
    <section class="scoreboard">${barRows}</section>
  </header>
  <main>${comparisons}</main>
</body>
</html>`;
  fs.writeFileSync(path.join(benchDir, 'benchmark.html'), html, 'utf8');
}

async function main(): Promise<void> {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  loadDotEnv(process.cwd());
  loadDotEnv(repoRoot);
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) throw new Error('Missing ANTHROPIC_API_KEY in .env');

  const args = process.argv.slice(2);
  const getArg = (f: string, d: string) => {
    const i = args.indexOf(f);
    return i >= 0 && args[i + 1] ? args[i + 1] : d;
  };
  const maxUsd = Number(getArg('--max-usd', '130'));
  const benchDir = path.resolve(getArg('--out', path.join(repoRoot, 'voxelbench')));
  const abDir = path.join(benchDir, 'ab');
  fs.mkdirSync(abDir, { recursive: true });

  const opusModel = await resolveModel(apiKey, ['claude-opus-4-6', 'claude-opus-4-5']);
  const sonnetModel = await resolveModel(apiKey, ['claude-sonnet-4-6', 'claude-sonnet-4-5', 'claude-sonnet-4-20250514']);
  const haikuModel = await resolveModel(apiKey, ['claude-haiku-4-5-20251001', 'claude-haiku-4-5', 'claude-3-5-haiku-20241022']);

  console.log(`\nVoxelBench A/B starting | budget=\$${maxUsd.toFixed(2)}`);
  console.log(`  Opus   : ${opusModel}`);
  console.log(`  Sonnet : ${sonnetModel}`);
  console.log(`  Haiku  : ${haikuModel}\n`);

  const globalUsage: UsageTotals = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, usd: 0 };

  // Load existing 14-world Opus summary
  const summaryPath = path.join(benchDir, 'summary.json');
  const existingSummary: Array<{ id: string; title: string; genre: string; model: string; completedAt: string; mcp: Record<string, unknown> }> =
    fs.existsSync(summaryPath) ? JSON.parse(fs.readFileSync(summaryPath, 'utf8')) : [];
  const summaryMap = new Map(existingSummary.map(s => [s.id, s]));

  // STAGE A: Complete amalfi-covetown & full machu-picchu on Opus 4.6
  for (const id of ['amalfi-covetown', 'machu-picchu']) {
    if (globalUsage.usd >= maxUsd) break;
    const spec = PROMPTS[id];
    const worldDir = path.join(benchDir, 'worlds', id);
    console.log(`\n=== [Stage A Opus Showcase] ${id} ===`);
    const run = await runMcpBuild({
      spec,
      apiKey,
      model: opusModel,
      outDir: worldDir,
      relPrefix: `worlds/${id}`,
      maxTurns: 22,
      recordVideo: true,
      maxUsd,
      globalUsage
    });
    summaryMap.set(id, {
      id: spec.id,
      title: spec.title,
      genre: spec.genre,
      model: opusModel,
      completedAt: new Date().toISOString(),
      mcp: { ...run, hasVideo: true }
    });
    fs.writeFileSync(summaryPath, JSON.stringify([...summaryMap.values()], null, 2), 'utf8');
  }

  // Load/resume A/B report
  const abReportPath = path.join(benchDir, 'benchmark-report.json');
  const existingAb: WorldComparisonEntry[] = fs.existsSync(abReportPath)
    ? JSON.parse(fs.readFileSync(abReportPath, 'utf8'))
    : [];
  const abMap = new Map<string, WorldComparisonEntry>(existingAb.map(e => [e.id, e]));

  // STAGE B, C, D: For each of the 6 flagship worlds, run Fair Bare Three.js + Sonnet MCP + Haiku MCP + Blind Opus VLM Judge!
  for (const id of FLAGSHIP_IDS) {
    if (globalUsage.usd >= maxUsd) {
      console.log(`Hit budget cap (\$${globalUsage.usd.toFixed(2)} / \$${maxUsd.toFixed(2)}).`);
      break;
    }
    const spec = PROMPTS[id];
    const existingOpus = summaryMap.get(id)?.mcp as Record<string, unknown> | undefined;
    const entry: WorldComparisonEntry = abMap.get(id) ?? {
      id: spec.id,
      title: spec.title,
      genre: spec.genre
    };
    if (!entry.opusMcp && existingOpus) {
      entry.opusMcp = {
        model: opusModel,
        voxels: Number(existingOpus.voxels ?? 0),
        layers: Number(existingOpus.layers ?? 0),
        microInstances: Number(existingOpus.microInstances ?? 0),
        lights: Number(existingOpus.lights ?? 0),
        turns: Number(existingOpus.turns ?? 21),
        buildSeconds: Number(existingOpus.buildSeconds ?? 0),
        costUsd: Math.round((Number(existingOpus.costUsd ?? 0) / 3) * 1000) / 1000, // normalize to real Opus 4.6 pricing
        coEditOk: Boolean(existingOpus.coEditOk),
        htmlBytes: Number(existingOpus.htmlBytes ?? 0),
        glbBytes: Number(existingOpus.glbBytes ?? 0),
        heroRelPath: `worlds/${id}/hero.png`,
        showcaseRelPath: `worlds/${id}/showcase.html`
      };
    }

    console.log(`\n=== [Stage B/C/D Benchmark] ${id} ===`);

    if (!entry.bareFair && globalUsage.usd < maxUsd) {
      console.log(`  [Bare-Fair Three.js] ${id}...`);
      entry.bareFair = await runFairBareThreeJs({
        spec,
        apiKey,
        model: opusModel,
        outDir: path.join(abDir, id, 'bare-fair'),
        relPrefix: `ab/${id}/bare-fair`,
        globalUsage
      });
    }

    if (!entry.sonnetMcp && globalUsage.usd < maxUsd) {
      console.log(`  [Sonnet 4.6 MCP] ${id}...`);
      entry.sonnetMcp = await runMcpBuild({
        spec,
        apiKey,
        model: sonnetModel,
        outDir: path.join(abDir, id, 'sonnet'),
        relPrefix: `ab/${id}/sonnet`,
        maxTurns: 18,
        recordVideo: false,
        maxUsd,
        globalUsage
      });
    }

    if (!entry.haikuMcp && globalUsage.usd < maxUsd) {
      console.log(`  [Haiku 4.5 MCP] ${id}...`);
      entry.haikuMcp = await runMcpBuild({
        spec,
        apiKey,
        model: haikuModel,
        outDir: path.join(abDir, id, 'haiku'),
        relPrefix: `ab/${id}/haiku`,
        maxTurns: 18,
        recordVideo: false,
        maxUsd,
        globalUsage
      });
    }

    if (!entry.judgeScores && globalUsage.usd < maxUsd) {
      console.log(`  [Blind Opus VLM Judge] ${id}...`);
      const candidates = [
        { key: 'opusMcp', pngPath: path.join(benchDir, `worlds/${id}/hero.png`) },
        { key: 'sonnetMcp', pngPath: path.join(abDir, `${id}/sonnet/hero.png`) },
        { key: 'haikuMcp', pngPath: path.join(abDir, `${id}/haiku/hero.png`) },
        { key: 'bareFair', pngPath: path.join(abDir, `${id}/bare-fair/bare_fair_after.png`) }
      ];
      entry.judgeScores = await judgeWorldBlind({
        spec,
        apiKey,
        judgeModel: opusModel,
        candidates,
        globalUsage
      });
    }

    abMap.set(id, entry);
    const allEntries = [...abMap.values()];
    fs.writeFileSync(abReportPath, JSON.stringify(allEntries, null, 2), 'utf8');
    generateBenchmarkHtml(benchDir, allEntries, [...summaryMap.values()]);
    console.log(`  [saved] ${id} benchmark complete (cumulative real spend \$${globalUsage.usd.toFixed(2)} / \$${maxUsd.toFixed(2)})`);
  }

  console.log(`\nVoxelBench A/B complete! Total real spend: \$${globalUsage.usd.toFixed(2)}`);
  console.log(`Interactive Benchmark Report: ${path.join(benchDir, 'benchmark.html')}`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
