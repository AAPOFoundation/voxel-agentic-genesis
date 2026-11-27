#!/usr/bin/env node
/**
 * VoxelBench — Automated Claude API Benchmark, Build-Timelapse MP4 Video Recorder,
 * Bare-Three.js A/B Comparison, and Interactive GitHub Pages Gallery Generator.
 *
 * Zero extra npm dependencies: uses Node 24 native `fetch`, in-process MCP `Session`,
 * `HeadlessCapturer` WebGL2 rendering, and local `ffmpeg` for X-ready H.264 `.mp4` videos.
 *
 * Usage:
 *   $env:ANTHROPIC_API_KEY="sk-ant-..."
 *   node dist/scripts/voxelbench.js --model claude-opus-4-6 --max-usd 100
 *   node dist/scripts/voxelbench.js --worlds kyoto-canal,the-shire,cyberpunk-alley --max-usd 35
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

export const BENCH_PROMPTS: BenchPrompt[] = [
  {
    id: 'kyoto-canal',
    title: 'Kyoto Shirakawa Canal at Twilight',
    genre: 'Japanese Historic',
    size: [168, 152, 84],
    preset: 'dusk',
    prompt:
      'Build a richly detailed Kyoto riverside tea-house alley (Shirakawa Canal) at twilight with useSkyDome: true. Include a shallow stone-lined canal with pebble riverbed & mossy stepping stones under translucent teal water (opacity: 0.58), 3 staggered dark-cedar machiya tea-houses with dark slatted eaves & warm glowing amber shoji screens, an arched cedar-and-vermilion footbridge, a vermilion Torii gate & mossy steps leading to a small hillside shrine, lush custom 0.5x pink sakura & crimson maple trees overhanging the water, and 0.25x carved stone Toro lanterns, hanging chochin lanterns, bonsai planters, and real ctx.light warm point lights.',
    coEditNote: 'Add two glowing red paper lanterns on the center bridge posts and scattered fallen pink sakura petals floating on the water.'
  },
  {
    id: 'the-shire',
    title: 'The Shire — Bag End Hillside',
    genre: 'Fantasy Pastoral',
    size: [168, 152, 84],
    preset: 'golden-hour',
    prompt:
      'Build an iconic Lord of the Rings Shire (Hobbiton) rolling emerald hillside at golden hour with useSkyDome: true. Include lush terraced green slopes, a winding golden-dirt lane, a shallow translucent brook (opacity: 0.60) crossed by an arched stone footbridge, 3 Hobbit holes carved cleanly into the slopes (Bag End at the top with curved stone retaining facade, iconic round green wooden door, warm glowing circular porthole windows & brick chimneys; 2 smaller yellow/red-door Hobbit holes lower down), dry-stone garden walls, pumpkin & flower beds, a grand sprawling 0.5x micro-voxel Party Tree oak, and 0.25x split-rail fences, warm lantern posts with ctx.light, garden benches, and wooden signpost.',
    coEditNote: 'Add a festive wooden Hobbit picnic table with glowing warm party lanterns outside Bag End and switch lighting to warm dusk.'
  },
  {
    id: 'cyberpunk-alley',
    title: 'Neo-Kowloon Rain Alley',
    genre: 'Cyberpunk Sci-Fi',
    size: [152, 152, 96],
    preset: 'dusk',
    prompt:
      'Build a dense rain-slicked cyberpunk back-alley at neon twilight with useSkyDome: true. Include a dark wet cobblestone street with shallow reflective rainwater puddles (opacity: 0.55), 4 narrow staggered multi-story concrete/steel shopfronts (ramen stall, cyberware clinic, arcade, noodle bar) with glowing cyan, magenta, and amber vertical neon signs (high emissive), overhead steel walkways & power cables, rooftop AC vents & water tanks, and 0.25x micro-voxel vending machines, glowing street lamps, stools, steam vents, and dramatic cyan/magenta/amber ctx.light point lights.',
    coEditNote: 'Add a glowing magenta-and-cyan rooftop hologram sign above the noodle bar and a bright street-level vending machine alcove.'
  },
  {
    id: 'venice-canal',
    title: 'Venetian Canal Bend at Golden Hour',
    genre: 'Italian Historic',
    size: [168, 152, 84],
    preset: 'golden-hour',
    prompt:
      'Build a picturesque Venetian canal corner at golden hour with useSkyDome: true. Include a curving turquoise-green canal (translucent water opacity: 0.62 over stone canal bed) spanned by an arched white-limestone Rialto-inspired stepped footbridge, 3 staggered pastel palazzos (ochre, dusty rose, cream) with terracotta roofs, gothic arched windows, dark shutters & marble balconies, striped wooden mooring poles, 2 detailed dark wooden gondolas docked along the quay, and 0.25x wrought-iron lamps, flower boxes, café tables, and warm ctx.light glow.',
    coEditNote: 'Add a cozy waterside café terrace with striped umbrella and warm glowing string lanterns along the quay.'
  },
  {
    id: 'petra-canyon',
    title: 'Petra Rose-Red Canyon Treasury',
    genre: 'Ancient Desert',
    size: [168, 152, 96],
    preset: 'golden-hour',
    prompt:
      'Build a dramatic rose-red sandstone canyon inspired by Petra at sunset with useSkyDome: true. Sculpt towering layered terracotta-and-rose sandstone cliff walls flanking a sandy canyon floor, carve a monumental classical Nabataean rock-cut treasury facade directly into the rear cliff (fluted columns, triangular pediment, urn rotunda, deep dark recessed doorway), add weathered stone steps, desert palm trees & scrub in 0.5x micro-voxels, and 0.25x Bedouin rugs, terracotta amphorae, flickering brazier torches, and warm ctx.light firelight across the canyon floor.',
    coEditNote: 'Add a shaded woven desert tea pavilion with warm glowing fire bowls and lantern-lit stone path leading into the treasury doorway.'
  },
  {
    id: 'alpine-village',
    title: 'Snowy Swiss Alpine Village',
    genre: 'Winter Mountain',
    size: [168, 152, 88],
    preset: 'dusk',
    prompt:
      'Build a cozy snow-blanketed Swiss alpine hillside village at blue-pink twilight with useSkyDome: true. Include stepped snowy terrain, a plowed cobblestone village lane curving past a stone fountain square, 3 staggered timber-and-stone chalets with steep snow-capped pitched roofs, carved wooden balconies, warm glowing golden windows, and smoking stone chimneys, snow-frosted 0.5x micro-voxel pine trees, and 0.25x glowing iron streetlamps, wooden benches, stacked firewood, and warm ctx.light point lights illuminating the snow.',
    coEditNote: 'Add a glowing wooden winter market stall with warm festive string lights in the village square.'
  },
  {
    id: 'sky-citadel',
    title: 'Floating Cloud Citadel',
    genre: 'High Fantasy',
    size: [160, 160, 104],
    preset: 'golden-hour',
    prompt:
      'Build a breathtaking floating island citadel suspended in mid-air at golden hour with useSkyDome: true. Sculpt a craggy tapered floating rock underside with hanging moss/roots, topped by terraced emerald lawns and an ivory-marble classical citadel with an arched aqueduct, brass-domed observatory tower, white marble colonnades, a crystal-clear translucent spring pond (opacity: 0.58) spilling over the cliff edge as a translucent waterfall, lush 0.5x micro-voxel hanging gardens & cypresses, and glowing crystal beacons with warm ctx.light.',
    coEditNote: 'Add a cantilevered timber sky-dock pier with glowing amber beacon lanterns extending from the island edge.'
  },
  {
    id: 'santorini-cliff',
    title: 'Santorini Caldera Cliffside',
    genre: 'Cycladic Mediterranean',
    size: [168, 152, 92],
    preset: 'mediterranean-gold',
    prompt:
      'Build an iconic Oia Santorini cliffside cascading down toward the Aegean with useSkyDome: true. Sculpt dark volcanic cliff terraces supporting gleaming whitewashed Cycladic cave houses, 2 iconic cobalt-blue church domes with arched bell-gables, bright turquoise translucent infinity plunge pools (opacity: 0.60), stepped whitewashed alleyways with blue doors & shutters, cascading magenta bougainvillea vines, 0.5x micro-voxel olive trees, and 0.25x terracotta pots, café chairs, and warm golden lanterns.',
    coEditNote: 'Add a whitewashed sunset pergola terrace with warm hanging lanterns overlooking the cliff and switch to warm golden-hour lighting.'
  },
  {
    id: 'egyptian-oasis',
    title: 'Nile Desert Temple Oasis',
    genre: 'Ancient Egyptian',
    size: [168, 152, 84],
    preset: 'golden-hour',
    prompt:
      'Build a sunlit ancient Egyptian desert oasis at golden hour with useSkyDome: true. Sculpt warm wind-rippled golden sand dunes framing a clear turquoise translucent oasis pool (opacity: 0.58 over sandy bed), a monumental sandstone temple pylon gate with twin obelisks, carved colonnade courtyard & hieroglyphic relief accents, mudbrick trader stalls with linen awnings, lush 0.5x date palm trees & papyrus reeds, and 0.25x flaming bronze braziers, pottery jars, and warm ctx.light pools.',
    coEditNote: 'Switch the oasis to warm twilight dusk and intensify the glowing temple entrance braziers and market lanterns.'
  },
  {
    id: 'medieval-harbor',
    title: 'Cobblestone Medieval Harbor',
    genre: 'Medieval Maritime',
    size: [176, 152, 88],
    preset: 'golden-hour',
    prompt:
      'Build a bustling medieval coastal harbor at golden hour with useSkyDome: true. Include a deep translucent teal harbor basin (opacity: 0.62 over seabed rocks) bordered by a thick weathered stone sea wall and timber pier, 3 staggered half-timbered Tudor/Hanseatic waterfront taverns & warehouses with pitched slate roofs & glowing leaded windows, a tall circular stone lighthouse at the pier tip with a glowing beacon lantern, a wooden medieval sailing cog moored at the dock, and 0.25x barrels, crates, harbor lamps, and warm ctx.light.',
    coEditNote: 'Add a glowing warm waterfront tavern patio with wooden benches, barrels, and hanging pier lanterns.'
  },
  {
    id: 'wizard-library',
    title: 'Arcane Mage Tower Cutaway',
    genre: 'Cozy Fantasy Interior',
    size: [128, 128, 96],
    preset: 'dusk',
    prompt:
      'Build a richly detailed architectural cutaway cross-section of a circular stone wizard tower library (front 90-degree quadrant open so we see cleanly inside!). Include thick weathered stone outer walls with tall arched stained/leaded windows, 2 spiraling wooden mezzanine floors connected by a curved oak staircase, floor-to-ceiling colorful book-filled shelves, a glowing cyan-and-gold crystal chandelier, cluttered alchemist workbench, hearth fireplace with warm glowing embers, and 0.25x micro-voxel glowing floating candles, potions, reading tables, and warm amber + arcane cyan ctx.light point lights.',
    coEditNote: 'Add a glowing golden celestial astrolabe sculpture in the center of the main floor surrounded by floating candles.'
  },
  {
    id: 'mars-biodome',
    title: 'Red Crater Mars Biodome',
    genre: 'Hard Sci-Fi',
    size: [168, 152, 88],
    preset: 'golden-hour',
    prompt:
      'Build a sleek near-future Martian research outpost on a rust-red rocky crater terrace under a dusty amber sky with useSkyDome: true. Construct a dramatic translucent geodesic glass biodome (opacity: 0.42 with crisp white structural ribs) enclosing lush terraced emerald hydroponic crops, a miniature central water basin & glowing grow-lights, connected via pressurized airlock tunnels to white-and-orange modular habitat pods, angled dark-blue solar panel arrays, a detailed 0.25x micro-voxel 6-wheeled Mars rover, communications dish, and warm habitat + amber beacon ctx.light.',
    coEditNote: 'Add a glowing illuminated rover landing pad with amber perimeter beacons next to the main airlock.'
  },
  {
    id: 'ghibli-bathhouse',
    title: 'Spirit Bathhouse on a Misty Bridge',
    genre: 'Anime Fantasy',
    size: [168, 152, 104],
    preset: 'dusk',
    prompt:
      'Build a breathtaking multi-tiered traditional Japanese fantasy bathhouse inspired by Spirited Away at glowing twilight with useSkyDome: true. Place a sweeping crimson-and-timber arched bridge spanning a deep translucent misty teal river (opacity: 0.58 over stone riverbed) leading directly to a grand 4-story vermilion, cream, and dark-green tiled bathhouse with upturned sweeping eaves, balconies, glowing warm amber paper windows, a tall brick boiler smokestack, cliffside rocky retaining walls with lush 0.5x sakura & pine trees, and 0.25x glowing red paper lanterns, stone bridge lanterns, wooden boats, and rich warm ctx.light glow.',
    coEditNote: 'Add rows of warm glowing golden lanterns along both sides of the crimson bridge and glowing lantern reflections near the entrance gate.'
  },
  {
    id: 'machu-picchu',
    title: 'Andean Cloud Citadel Terraces',
    genre: 'Ancient Mountain',
    size: [168, 152, 96],
    preset: 'golden-hour',
    prompt:
      'Build a dramatic Inca mountain citadel inspired by Machu Picchu bathed in golden-hour sunlight with useSkyDome: true. Sculpt a steep emerald-green mountain ridge with sweeping stepped dry-stone agricultural terraces, a central ceremonial stone plaza, weathered granite temples & gabled stone houses with warm thatched roofs, carved stone staircases climbing up to an upper sun-temple lookout peak, lush 0.5x micro-voxel mountain shrubs & stunted cloud-forest trees, and 0.25x stone fire braziers, terrace planters, wooden footbridges, and subtle warm ctx.light accents.',
    coEditNote: 'Add warm glowing ceremonial fire braziers lining the main staircase up to the Sun Temple peak and switch to dramatic low-angle sunset.'
  },
  {
    id: 'amalfi-covetown',
    title: 'Amalfi Cliffside Cove Village',
    genre: 'Coastal Italian',
    size: [176, 152, 96],
    preset: 'mediterranean-gold',
    prompt:
      'Build a vibrant Amalfi Coast / Positano cliffside village cascading steeply down into a crystal-clear translucent turquoise cove (opacity: 0.58 over sandy rocky seabed) with useSkyDome: true. Stack 6+ staggered pastel ochre, coral-pink, lemon-yellow, and cream stucco cliff houses with shallow terracotta barrel-tile roofs, arched balconies, recessed green shutters, a majolica-tiled church dome, stepped stone stair-alleys descending to a pebble beach with colorful striped beach umbrellas and docked wooden fishing boats, lush 0.5x lemon trees, cypresses & magenta bougainvillea vines, and 0.25x wrought-iron lamps, flower boxes, café tables, and warm ctx.light glow.',
    coEditNote: 'Add a glowing cliffside sunset pergola tavern overlooking the cove and switch lighting to warm golden hour.'
  }
];

interface Pricing {
  inputPerM: number;
  outputPerM: number;
  cacheReadPerM: number;
  cacheWritePerM: number;
}

function getModelPricing(model: string): Pricing {
  const m = model.toLowerCase();
  if (m.includes('opus')) {
    return { inputPerM: 15, outputPerM: 75, cacheReadPerM: 1.5, cacheWritePerM: 18.75 };
  }
  if (m.includes('haiku')) {
    return { inputPerM: 0.8, outputPerM: 4, cacheReadPerM: 0.08, cacheWritePerM: 1.0 };
  }
  // Sonnet default
  return { inputPerM: 3, outputPerM: 15, cacheReadPerM: 0.3, cacheWritePerM: 3.75 };
}

interface UsageTotals {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  usd: number;
}

function addUsage(totals: UsageTotals, usage: Record<string, number> | undefined, pricing: Pricing): void {
  if (!usage) return;
  const inp = usage.input_tokens ?? 0;
  const out = usage.output_tokens ?? 0;
  const cr = usage.cache_read_input_tokens ?? 0;
  const cw = usage.cache_creation_input_tokens ?? 0;
  totals.inputTokens += inp;
  totals.outputTokens += out;
  totals.cacheReadTokens += cr;
  totals.cacheWriteTokens += cw;
  totals.usd +=
    (inp * pricing.inputPerM +
      out * pricing.outputPerM +
      cr * pricing.cacheReadPerM +
      cw * pricing.cacheWritePerM) /
    1_000_000;
}

interface AnthropicContentBlock {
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
  content: string | AnthropicContentBlock[];
}

async function callAnthropic(opts: {
  apiKey: string;
  model: string;
  system: string;
  tools?: unknown[];
  messages: AnthropicMessage[];
  maxTokens?: number;
}): Promise<{ content: AnthropicContentBlock[]; stop_reason: string; usage?: Record<string, number> }> {
  const body: Record<string, unknown> = {
    model: opts.model,
    max_tokens: opts.maxTokens ?? 8192,
    system: [
      {
        type: 'text',
        text: opts.system,
        cache_control: { type: 'ephemeral' }
      }
    ],
    messages: opts.messages
  };
  if (opts.tools && opts.tools.length > 0) {
    const toolsWithCache = opts.tools.map((t, idx) =>
      idx === opts.tools!.length - 1 ? { ...(t as Record<string, unknown>), cache_control: { type: 'ephemeral' } } : t
    );
    body.tools = toolsWithCache;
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
      return (await res.json()) as {
        content: AnthropicContentBlock[];
        stop_reason: string;
        usage?: Record<string, number>;
      };
    }
    const errText = await res.text();
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      const waitMs = 3000 * Math.pow(2, attempt);
      console.warn(`  [retry ${attempt + 1}] Anthropic HTTP ${res.status}, waiting ${waitMs}ms...`);
      await new Promise(r => setTimeout(r, waitMs));
      continue;
    }
    throw new Error(`Anthropic API error (${res.status}): ${errText}`);
  }
  throw new Error('Anthropic API failed after retries');
}

/** Trim older base64 images from message history so multi-turn vision loops stay lean & affordable. */
function pruneOldImages(messages: AnthropicMessage[], keepLatest = 2): void {
  const imageRefs: Array<{ arr: AnthropicContentBlock[]; idx: number }> = [];
  for (const m of messages) {
    if (!Array.isArray(m.content)) continue;
    for (const block of m.content) {
      if (block.type === 'tool_result' && Array.isArray(block.content)) {
        const inner = block.content as AnthropicContentBlock[];
        for (let i = 0; i < inner.length; i++) {
          if (inner[i].type === 'image') imageRefs.push({ arr: inner, idx: i });
        }
      }
    }
  }
  const toDrop = imageRefs.length - keepLatest;
  for (let i = 0; i < toDrop; i++) {
    const ref = imageRefs[i];
    ref.arr[ref.idx] = { type: 'text', text: '[earlier render omitted from history to save context]' };
  }
}

function hasFfmpeg(): boolean {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/** Compute a smooth cinematic hero orbit camera frame around the world bounds. */
function orbitSpecForWorld(
  worldBounds: { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number } | null,
  worldSize: [number, number, number],
  angleDeg: number,
  elevDeg = 25,
  distScale = 1.25
): CameraSpec {
  const cx = worldBounds ? (worldBounds.minX + worldBounds.maxX) * 0.5 : worldSize[0] * 0.5;
  const cy = worldBounds ? worldBounds.minY + (worldBounds.maxY - worldBounds.minY) * 0.36 : worldSize[2] * 0.3;
  const cz = worldBounds ? (worldBounds.minZ + worldBounds.maxZ) * 0.5 : worldSize[1] * 0.5;
  const spanX = worldBounds ? worldBounds.maxX - worldBounds.minX + 1 : worldSize[0];
  const spanZ = worldBounds ? worldBounds.maxZ - worldBounds.minZ + 1 : worldSize[1];
  const spanY = worldBounds ? worldBounds.maxY - worldBounds.minY + 1 : worldSize[2];
  const radius = Math.max(28, Math.hypot(spanX, spanZ, spanY) * 0.58 * distScale);
  const rad = (angleDeg * Math.PI) / 180;
  const el = (elevDeg * Math.PI) / 180;
  const eye: Vec3 = [
    cx + Math.cos(el) * Math.sin(rad) * radius,
    cy + Math.sin(el) * radius,
    cz + Math.cos(el) * Math.cos(rad) * radius
  ];
  return {
    eye,
    target: [cx, cy, cz],
    fov: 38,
    projection: 'perspective',
    width: 1280,
    height: 720
  };
}

/** Stitch opening hook + build-step timelapse + smooth hero orbit into an X-native H.264 MP4! */
function stitchTimelapseMp4(opts: {
  worldDir: string;
  buildFrames: string[];
  orbitFrames: string[];
  coEditBefore?: string;
  coEditAfter?: string;
}): string | null {
  if (!hasFfmpeg() || (opts.buildFrames.length === 0 && opts.orbitFrames.length === 0)) return null;

  const listPath = path.join(opts.worldDir, 'frames', 'concat.txt');
  const lines: string[] = [];
  const pushFrame = (absPath: string, durationSec: number) => {
    const safe = absPath.replace(/\\/g, '/').replace(/'/g, "'\\''");
    lines.push(`file '${safe}'`);
    lines.push(`duration ${durationSec.toFixed(3)}`);
  };

  // 1. Opening 1.8s payoff hook (first 24 frames of finished hero orbit!)
  const hookFrames = opts.orbitFrames.slice(0, Math.min(24, opts.orbitFrames.length));
  for (const f of hookFrames) pushFrame(f, 0.075);

  // 2. Fast layer-by-layer build timelapse (0.5s per step)
  for (const f of opts.buildFrames) pushFrame(f, 0.50);

  // 3. Turn-10 Co-Edit before -> after reveal
  if (opts.coEditBefore && opts.coEditAfter) {
    pushFrame(opts.coEditBefore, 0.65);
    pushFrame(opts.coEditAfter, 1.15);
  }

  // 4. Full smooth 48-frame hero orbit (~3.6s) + hold final frame
  for (const f of opts.orbitFrames) pushFrame(f, 0.075);
  const lastFrame = opts.orbitFrames[opts.orbitFrames.length - 1] ?? opts.buildFrames[opts.buildFrames.length - 1];
  if (lastFrame) {
    const safe = lastFrame.replace(/\\/g, '/').replace(/'/g, "'\\''");
    lines.push(`file '${safe}'`);
  }

  fs.writeFileSync(listPath, lines.join('\n') + '\n', 'utf8');
  const outMp4 = path.join(opts.worldDir, 'timelapse.mp4');
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      listPath,
      '-vf',
      'fps=30,scale=1280:720:flags=lanczos',
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      '19',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      outMp4
    ],
    { stdio: 'ignore' }
  );
  return outMp4;
}

/** Render a bare single-file HTML Three.js scene in headless Chrome and capture screenshot + console errors. */
async function captureBareHtml(html: string, outPng: string): Promise<{ ok: boolean; errors: string[] }> {
  const errors: string[] = [];
  let browser;
  const args = [
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--no-sandbox'
  ];
  for (const channel of ['chrome', 'msedge'] as const) {
    try {
      browser = await chromium.launch({ channel, headless: true, args });
      break;
    } catch {
      // try next
    }
  }
  if (!browser) browser = await chromium.launch({ headless: true, args });

  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
    page.on('console', m => {
      if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
    });
    await page.setContent(html, { waitUntil: 'networkidle', timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(2000);
    await page.screenshot({ path: outPng, type: 'png' });
    return { ok: errors.length === 0, errors };
  } finally {
    await browser.close().catch(() => {});
  }
}

function extractHtmlBlock(text: string): string {
  const m = text.match(/```html\s*([\s\S]*?)```/i) ?? text.match(/(<!doctype html[\s\S]*<\/html>)/i);
  return m ? m[1].trim() : text.trim();
}

interface WorldBenchReport {
  id: string;
  title: string;
  genre: string;
  model: string;
  completedAt: string;
  mcp: {
    turns: number;
    toolCalls: number;
    voxels: number;
    layers: number;
    microInstances: number;
    lights: number;
    buildSeconds: number;
    costUsd: number;
    coEditOk: boolean;
    hasVideo: boolean;
    htmlBytes: number;
    glbBytes: number;
  };
  bare?: {
    costUsd: number;
    buildSeconds: number;
    initialErrors: number;
    coEditErrors: number;
  };
}

function buildGalleryHtml(outDir: string, reports: WorldBenchReport[]): void {
  const cards = reports
    .map(r => {
      const hasBare = Boolean(r.bare && fs.existsSync(path.join(outDir, 'worlds', r.id, 'bare.png')));
      const hasMp4 = r.mcp.hasVideo && fs.existsSync(path.join(outDir, 'worlds', r.id, 'timelapse.mp4'));
      return `
      <article class="card">
        <div class="media">
          ${
            hasMp4
              ? `<video src="./worlds/${r.id}/timelapse.mp4" poster="./worlds/${r.id}/hero.png" autoplay loop muted playsinline controls></video>`
              : `<img src="./worlds/${r.id}/hero.png" alt="${r.title}" loading="lazy" />`
          }
          <span class="badge">${r.genre}</span>
        </div>
        <div class="body">
          <h2>${r.title}</h2>
          <p class="stats">
            ${r.mcp.voxels.toLocaleString()} voxels · ${r.mcp.layers} layers · ${r.mcp.microInstances} micro-props · ${r.mcp.lights} lights · ${(r.mcp.htmlBytes / 1024).toFixed(0)} KB HTML · \$${r.mcp.costUsd.toFixed(2)}
          </p>
          <div class="actions">
            <a class="btn primary" href="./worlds/${r.id}/showcase.html" target="_blank">Launch Interactive 3D</a>
            <a class="btn" href="./worlds/${r.id}/world.glb" download="${r.id}.glb">.glb (${(r.mcp.glbBytes / 1024 / 1024).toFixed(1)} MB)</a>
            <a class="btn" href="./worlds/${r.id}/world.vox" download="${r.id}.vox">.vox</a>
            ${hasBare ? `<a class="btn" href="./worlds/${r.id}/bare.html" target="_blank">Bare Three.js (${r.bare!.initialErrors} err)</a>` : ''}
          </div>
          ${
            hasBare
              ? `<details class="ab"><summary>Compare vs Bare Claude Three.js</summary><div class="ab-grid">
                   <figure><img src="./worlds/${r.id}/hero.png" loading="lazy"/><figcaption>Voxel Agentic Genesis MCP</figcaption></figure>
                   <figure><img src="./worlds/${r.id}/bare.png" loading="lazy"/><figcaption>Bare Three.js (${r.bare!.initialErrors} JS errors)</figcaption></figure>
                 </div></details>`
              : ''
          }
        </div>
      </article>`;
    })
    .join('\n');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>VoxelBench — Voxel Agentic Genesis Interactive Gallery</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif; background: #0c0f14; color: #f3f4f6; }
    header { max-width: 1280px; margin: 0 auto; padding: 40px 20px 20px; }
    h1 { margin: 0 0 8px; font-size: 32px; letter-spacing: -0.02em; }
    .sub { color: #9ca3af; max-width: 760px; line-height: 1.5; margin: 0; }
    .grid { max-width: 1280px; margin: 0 auto; padding: 20px; display: grid; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); gap: 22px; }
    .card { background: #151a23; border: 1px solid #262e3d; border-radius: 14px; overflow: hidden; display: flex; flex-direction: column; }
    .media { position: relative; aspect-ratio: 16/9; background: #090c10; }
    .media img, .media video { width: 100%; height: 100%; object-fit: cover; display: block; }
    .badge { position: absolute; top: 10px; left: 10px; background: rgba(12,15,20,0.82); color: #fcd34d; border: 1px solid rgba(252,211,77,0.35); padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 600; }
    .body { padding: 16px; display: flex; flex-direction: column; gap: 10px; }
    .body h2 { margin: 0; font-size: 18px; }
    .stats { margin: 0; font-size: 12px; color: #9ca3af; font-variant-numeric: tabular-nums; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; }
    .btn { text-decoration: none; font-size: 12px; font-weight: 600; padding: 7px 11px; border-radius: 8px; background: #222a38; color: #e5e7eb; border: 1px solid #333e52; }
    .btn:hover { background: #2d3748; }
    .btn.primary { background: #f59e0b; color: #111827; border-color: #f59e0b; }
    .btn.primary:hover { background: #fbbf24; }
    details.ab { font-size: 12px; color: #cbd5e1; margin-top: 4px; }
    details.ab summary { cursor: pointer; color: #93c5fd; }
    .ab-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px; }
    .ab-grid figure { margin: 0; }
    .ab-grid img { width: 100%; border-radius: 6px; display: block; }
    .ab-grid figcaption { font-size: 11px; color: #9ca3af; margin-top: 4px; }
  </style>
</head>
<body>
  <header>
    <h1>VoxelBench — Autonomous AI Voxel Gallery</h1>
    <p class="sub">Every world below was built autonomously by Claude driving <strong>Voxel Agentic Genesis</strong> over MCP (<code>world_open → world_exec → world_look → Co-Edit Pin → world_export</code>). Click any world to orbit it live in WebGL2 with zero server required.</p>
  </header>
  <main class="grid">
    ${cards}
  </main>
</body>
</html>`;
  fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');
}

async function runMcpWorld(
  spec: BenchPrompt,
  opts: {
    apiKey: string;
    model: string;
    pricing: Pricing;
    worldDir: string;
    maxTurns: number;
    maxUsd: number;
    globalUsage: UsageTotals;
    recordVideo: boolean;
  }
): Promise<WorldBenchReport['mcp']> {
  const t0 = performance.now();
  const framesDir = path.join(opts.worldDir, 'frames');
  fs.mkdirSync(framesDir, { recursive: true });

  const session = new Session({ homeDir: path.join(opts.worldDir, '.vag-home'), port: 0 });
  const localUsage: UsageTotals = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, usd: 0 };

  const anthropicTools = TOOL_DEFINITIONS.map(t => ({
    name: t.name,
    description: t.description,
    input_schema: t.inputSchema
  }));

  const systemPrompt = [
    SERVER_INSTRUCTIONS,
    'You are building a showcase-grade voxel diorama autonomously for VoxelBench.',
    'Follow a crisp, disciplined 5-layer plan (1: terrain/water -> 2: hero architecture with varied silhouettes -> 3: secondary structures/bridges/roofs -> 4: 0.5x micro foliage -> 5: 0.25x micro-props & ctx.light warm glow).',
    'Budget your turns wisely: finish terrain in 1 turn, hero buildings in 2-3 turns, and ALWAYS dedicate turns to 0.5x micro-foliage, 0.25x micro-props, and warm ctx.light point lights before running out of turns.',
    'Always set useSkyDome: true AND save your single most dramatic front-facing heroCamera ({ eye, target, fov: 38, projection: "perspective" }) via world_scene so the gallery thumbnail faces the hero front (never a blank back wall!).',
    'Call world_look after major passes to critique and refine proportions, silhouettes, and lighting.'
  ].join('\n');

  const messages: AnthropicMessage[] = [
    {
      role: 'user',
      content: `Open a fresh world named "${spec.id}" (fresh: true, size ${JSON.stringify(spec.size)}, preset "${spec.preset}"). ${spec.prompt} Save your best cinematic heroCamera in world_scene before finishing.`
    }
  ];

  const buildFrames: string[] = [];
  let turns = 0;
  let toolCalls = 0;
  let coEditBefore: string | undefined;
  let coEditAfter: string | undefined;
  let coEditOk = false;

  const snapTimelapseFrame = async (label: string): Promise<string | undefined> => {
    if (!session.world || session.world.composite.countSolid() === 0) return undefined;
    const w = session.world;
    const hero = w.scene.heroCamera;
    const camSpec: CameraSpec = hero
      ? { eye: hero.eye, target: hero.target, fov: hero.fov ?? 38, projection: hero.projection ?? 'perspective', width: 1280, height: 720 }
      : orbitSpecForWorld(w.composite.bounds(), w.config.size, 36, 26, 1.28);
    const png = await session.capturePng(camSpec);
    const file = path.join(framesDir, `${label}.png`);
    fs.writeFileSync(file, png);
    return file;
  };

  try {
    // Phase 1: Initial Multi-Layer Build + Self-Critique Loop
    while (turns < opts.maxTurns) {
      if (opts.globalUsage.usd >= opts.maxUsd) {
        console.log(`  [budget] Hit --max-usd \$${opts.maxUsd.toFixed(2)}, wrapping up ${spec.id}.`);
        break;
      }
      turns++;
      pruneOldImages(messages, 2);
      const resp = await callAnthropic({
        apiKey: opts.apiKey,
        model: opts.model,
        system: systemPrompt,
        tools: anthropicTools,
        messages
      });
      addUsage(localUsage, resp.usage, opts.pricing);
      addUsage(opts.globalUsage, resp.usage, opts.pricing);

      messages.push({ role: 'assistant', content: resp.content });
      const toolUses = resp.content.filter(b => b.type === 'tool_use');
      if (toolUses.length === 0) break;

      const results: AnthropicContentBlock[] = [];
      for (const tu of toolUses) {
        toolCalls++;
        const toolName = String(tu.name);
        const toolArgs = (tu.input ?? {}) as Record<string, unknown>;
        console.log(`    [turn ${turns}] ${toolName}${toolName === 'world_exec' ? ` (${toolArgs.layer})` : ''}  (total \$${opts.globalUsage.usd.toFixed(2)})`);
        const res = await dispatchTool(session, toolName, toolArgs);

        const converted: AnthropicContentBlock[] = res.content.map(c =>
          c.type === 'image'
            ? { type: 'image', source: { type: 'base64', media_type: c.mimeType, data: c.data } }
            : { type: 'text', text: c.text }
        );
        results.push({
          type: 'tool_result',
          tool_use_id: tu.id,
          content: converted,
          ...(res.isError ? { is_error: true } : {})
        });

        // Automatically record a crisp build-timelapse frame after every successful geometry/scene mutation!
        if (opts.recordVideo && !res.isError && (toolName === 'world_exec' || toolName === 'world_scene')) {
          const framePath = await snapTimelapseFrame(`build_${String(buildFrames.length + 1).padStart(3, '0')}`);
          if (framePath) buildFrames.push(framePath);
        }
      }
      messages.push({ role: 'user', content: results });
    }

    // Phase 2: Standardized Turn-10 Human Co-Edit Pin Stress Test!
    if (session.world && opts.globalUsage.usd < opts.maxUsd) {
      const w = session.world;
      const b = w.composite.bounds();
      if (b) {
        const px = Math.round((b.minX + b.maxX) * 0.5);
        const pz = Math.round((b.minZ + b.maxZ) * 0.5);
        const py = Math.max(b.minY, w.composite.groundY(px, pz));
        session.addPin({ pos: [px, py, pz], normal: [0, 1, 0], note: spec.coEditNote });
        coEditBefore = await snapTimelapseFrame('coedit_before');

        messages.push({
          role: 'user',
          content: `A human co-creator just dropped a Co-Edit Pin in the studio viewer. Call world_look with view="pins" (clearPins: true), apply that exact localized edit cleanly without breaking the rest of the world, inspect the result with world_look, and save the updated heroCamera in world_scene.`
        });

        for (let ct = 0; ct < 5 && opts.globalUsage.usd < opts.maxUsd; ct++) {
          turns++;
          pruneOldImages(messages, 2);
          const resp = await callAnthropic({
            apiKey: opts.apiKey,
            model: opts.model,
            system: systemPrompt,
            tools: anthropicTools,
            messages
          });
          addUsage(localUsage, resp.usage, opts.pricing);
          addUsage(opts.globalUsage, resp.usage, opts.pricing);
          messages.push({ role: 'assistant', content: resp.content });

          const toolUses = resp.content.filter(b => b.type === 'tool_use');
          if (toolUses.length === 0) {
            coEditOk = true;
            break;
          }
          const results: AnthropicContentBlock[] = [];
          for (const tu of toolUses) {
            toolCalls++;
            const toolName = String(tu.name);
            const toolArgs = (tu.input ?? {}) as Record<string, unknown>;
            console.log(`    [co-edit ${ct + 1}] ${toolName}${toolName === 'world_exec' ? ` (${toolArgs.layer})` : ''}  (total \$${opts.globalUsage.usd.toFixed(2)})`);
            const res = await dispatchTool(session, toolName, toolArgs);
            if (toolName === 'world_exec' && !res.isError) coEditOk = true;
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
        coEditAfter = await snapTimelapseFrame('coedit_after');
      }
    }

    // Phase 3: Export .html, .glb, .vox, hero.png & 48-frame smooth hero orbit -> timelapse.mp4!
    const w = session.requireWorld();
    const htmlExp = session.exportWorld('html', path.join(opts.worldDir, 'showcase.html'));
    const glbExp = session.exportWorld('glb', path.join(opts.worldDir, 'world.glb'));
    session.exportWorld('vox', path.join(opts.worldDir, 'world.vox'));

    const hero = w.scene.heroCamera;
    const heroSpec: CameraSpec = hero
      ? { eye: hero.eye, target: hero.target, fov: hero.fov ?? 38, projection: hero.projection ?? 'perspective', width: 1280, height: 720 }
      : orbitSpecForWorld(w.composite.bounds(), w.config.size, 36, 24, 1.22);
    const heroPng = await session.capturePng(heroSpec);
    fs.writeFileSync(path.join(opts.worldDir, 'hero.png'), heroPng);

    let hasVideo = false;
    if (opts.recordVideo) {
      console.log(`    [video] Rendering 48-frame smooth cinematic orbit for ${spec.id}...`);
      const orbitFrames: string[] = [];
      const b = w.composite.bounds();
      const baseAngle = hero
        ? (Math.atan2(hero.eye[0] - hero.target[0], hero.eye[2] - hero.target[2]) * 180) / Math.PI
        : 36;
      const totalOrbitFrames = 48;
      for (let i = 0; i < totalOrbitFrames; i++) {
        const t = i / (totalOrbitFrames - 1);
        const angle = baseAngle - 45 + t * 110;
        const elev = 22 + Math.sin(t * Math.PI) * 8;
        const png = await session.capturePng(orbitSpecForWorld(b, w.config.size, angle, elev, 1.2));
        const fp = path.join(framesDir, `orbit_${String(i).padStart(3, '0')}.png`);
        fs.writeFileSync(fp, png);
        orbitFrames.push(fp);
      }
      const mp4 = stitchTimelapseMp4({
        worldDir: opts.worldDir,
        buildFrames,
        orbitFrames,
        coEditBefore,
        coEditAfter
      });
      hasVideo = Boolean(mp4);
      if (mp4) console.log(`    [video] Saved X-ready MP4: ${mp4}`);
    }

    const layers = w.listLayers();
    const microInstances = layers.reduce((acc, l) => acc + (l.microInstances ?? 0), 0);
    const lights = layers.reduce((acc, l) => acc + (l.lights ?? 0), 0);

    return {
      turns,
      toolCalls,
      voxels: w.composite.countSolid(),
      layers: layers.length,
      microInstances,
      lights,
      buildSeconds: Math.round((performance.now() - t0) / 100) / 10,
      costUsd: Math.round(localUsage.usd * 1000) / 1000,
      coEditOk,
      hasVideo,
      htmlBytes: htmlExp.bytes,
      glbBytes: glbExp.bytes
    };
  } finally {
    await session.close();
  }
}

async function runBareThreeJsControl(
  spec: BenchPrompt,
  opts: {
    apiKey: string;
    model: string;
    pricing: Pricing;
    worldDir: string;
    globalUsage: UsageTotals;
  }
): Promise<WorldBenchReport['bare']> {
  const t0 = performance.now();
  const localUsage: UsageTotals = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, usd: 0 };
  const messages: AnthropicMessage[] = [
    {
      role: 'user',
      content: `Write a complete self-contained single-file HTML page using Three.js (from unpkg/jsdelivr CDN) that renders a voxel-style 3D diorama of: ${spec.prompt}\nInclude orbit controls, warm lighting, shadows, and frame the hero angle immediately on load. Output ONLY the complete HTML inside a single \`\`\`html code block.`
    }
  ];
  const resp1 = await callAnthropic({
    apiKey: opts.apiKey,
    model: opts.model,
    system: 'You are an expert Three.js WebGL creative coder. Return complete, working single-file HTML.',
    messages,
    maxTokens: 10000
  });
  addUsage(localUsage, resp1.usage, opts.pricing);
  addUsage(opts.globalUsage, resp1.usage, opts.pricing);
  const text1 = resp1.content.filter(b => b.type === 'text').map(b => b.text ?? '').join('\n');
  const html1 = extractHtmlBlock(text1);
  fs.writeFileSync(path.join(opts.worldDir, 'bare.html'), html1, 'utf8');
  const cap1 = await captureBareHtml(html1, path.join(opts.worldDir, 'bare.png'));

  messages.push({ role: 'assistant', content: resp1.content });
  messages.push({
    role: 'user',
    content: `Now apply this localized edit without breaking the rest of the scene: ${spec.coEditNote}\nReturn the updated complete single-file HTML inside a \`\`\`html code block.`
  });
  const resp2 = await callAnthropic({
    apiKey: opts.apiKey,
    model: opts.model,
    system: 'You are an expert Three.js WebGL creative coder. Return complete, working single-file HTML.',
    messages,
    maxTokens: 10000
  });
  addUsage(localUsage, resp2.usage, opts.pricing);
  addUsage(opts.globalUsage, resp2.usage, opts.pricing);
  const text2 = resp2.content.filter(b => b.type === 'text').map(b => b.text ?? '').join('\n');
  const html2 = extractHtmlBlock(text2);
  fs.writeFileSync(path.join(opts.worldDir, 'bare_after.html'), html2, 'utf8');
  const cap2 = await captureBareHtml(html2, path.join(opts.worldDir, 'bare_after.png'));

  return {
    costUsd: Math.round(localUsage.usd * 1000) / 1000,
    buildSeconds: Math.round((performance.now() - t0) / 100) / 10,
    initialErrors: cap1.errors.length,
    coEditErrors: cap2.errors.length
  };
}

function argVal(args: string[], flag: string, fallback: string): string {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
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

async function resolveWorkingModel(apiKey: string, preferred: string): Promise<string> {
  const candidates = Array.from(
    new Set([preferred, 'claude-opus-4-6', 'claude-opus-4-5', 'claude-sonnet-4-6', 'claude-sonnet-4-5', 'claude-sonnet-4-20250514'])
  );
  for (const model of candidates) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({ model, max_tokens: 16, messages: [{ role: 'user', content: 'hi' }] })
    });
    if (res.ok) {
      if (model !== preferred) console.log(`[model] "${preferred}" unavailable; auto-selected "${model}".`);
      return model;
    }
    const txt = await res.text();
    if (res.status === 401) throw new Error(`Invalid ANTHROPIC_API_KEY (HTTP 401): ${txt}`);
    if (res.status !== 404 && !txt.includes('not_found')) {
      throw new Error(`Anthropic preflight error (${res.status}): ${txt}`);
    }
  }
  throw new Error(`None of the candidate Claude models were accepted by your API key.`);
}

async function main(): Promise<void> {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  loadDotEnv(process.cwd());
  loadDotEnv(repoRoot);
  const args = process.argv.slice(2);
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  const preferredModel = argVal(args, '--model', 'claude-opus-4-6');
  const maxUsd = Number(argVal(args, '--max-usd', '150'));
  const maxTurns = Number(argVal(args, '--max-turns', '18'));
  const outDir = path.resolve(argVal(args, '--out', path.join(repoRoot, 'voxelbench')));
  const worldsFilter = argVal(args, '--worlds', '');
  const skipBare = args.includes('--skip-bare');
  const noVideo = args.includes('--no-video');
  const force = args.includes('--force');

  if (args.includes('--list')) {
    for (const p of BENCH_PROMPTS) console.log(`${p.id.padEnd(18)} | ${p.genre.padEnd(22)} | ${p.title}`);
    return;
  }

  if (!apiKey) {
    console.error('Missing ANTHROPIC_API_KEY (set env var or place ANTHROPIC_API_KEY=sk-ant-... in .env).');
    process.exit(1);
  }

  const model = await resolveWorkingModel(apiKey, preferredModel);

  const selected = worldsFilter
    ? BENCH_PROMPTS.filter(p => worldsFilter.split(',').map(s => s.trim()).includes(p.id))
    : BENCH_PROMPTS;
  if (selected.length === 0) {
    throw new Error(`No matching worlds for --worlds ${worldsFilter}. Run with --list to see valid IDs.`);
  }

  fs.mkdirSync(path.join(outDir, 'worlds'), { recursive: true });
  const pricing = getModelPricing(model);
  const globalUsage: UsageTotals = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, usd: 0 };

  const summaryPath = path.join(outDir, 'summary.json');
  const existingReports: WorldBenchReport[] = fs.existsSync(summaryPath)
    ? (JSON.parse(fs.readFileSync(summaryPath, 'utf8')) as WorldBenchReport[])
    : [];
  const reportById = new Map<string, WorldBenchReport>(existingReports.map(r => [r.id, r]));

  console.log('');
  console.log(`VoxelBench starting — ${selected.length} worlds | model=${model} | budget=\$${maxUsd.toFixed(2)} | video=${!noVideo && hasFfmpeg()}`);
  console.log(`Output directory: ${outDir}`);
  console.log('');

  for (const spec of selected) {
    if (globalUsage.usd >= maxUsd) {
      console.log(`Reached budget cap (\$${globalUsage.usd.toFixed(2)} / \$${maxUsd.toFixed(2)}). Stopping cleanly.`);
      break;
    }
    if (!force && reportById.has(spec.id)) {
      console.log(`[skip] ${spec.id} already completed (pass --force to re-run).`);
      continue;
    }

    const worldDir = path.join(outDir, 'worlds', spec.id);
    fs.mkdirSync(worldDir, { recursive: true });
    console.log(`\n=== [${spec.id}] ${spec.title} ===`);

    try {
      const mcp = await runMcpWorld(spec, {
        apiKey,
        model,
        pricing,
        worldDir,
        maxTurns,
        maxUsd,
        globalUsage,
        recordVideo: !noVideo
      });

      let bare: WorldBenchReport['bare'];
      if (!skipBare && globalUsage.usd < maxUsd) {
        console.log(`  [bare] Running Bare Claude Three.js control for ${spec.id}...`);
        bare = await runBareThreeJsControl(spec, {
          apiKey,
          model,
          pricing,
          worldDir,
          globalUsage
        });
      }

      const report: WorldBenchReport = {
        id: spec.id,
        title: spec.title,
        genre: spec.genre,
        model,
        completedAt: new Date().toISOString(),
        mcp,
        ...(bare ? { bare } : {})
      };
      reportById.set(spec.id, report);

      const allReports = [...reportById.values()];
      fs.writeFileSync(summaryPath, JSON.stringify(allReports, null, 2), 'utf8');
      buildGalleryHtml(outDir, allReports);
      console.log(
        `  [done] ${spec.id}: ${mcp.voxels.toLocaleString()} voxels, ${mcp.microInstances} micro-props, \$${mcp.costUsd.toFixed(2)} (cumulative \$${globalUsage.usd.toFixed(2)} / \$${maxUsd.toFixed(2)})`
      );
    } catch (err) {
      console.error(`  [error] ${spec.id} failed:`, err instanceof Error ? err.message : err);
    }
  }

  console.log('');
  console.log(`VoxelBench complete! Total estimated spend: \$${globalUsage.usd.toFixed(2)}`);
  console.log(`Open your interactive gallery: ${path.join(outDir, 'index.html')}`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
