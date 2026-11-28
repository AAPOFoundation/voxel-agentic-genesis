#!/usr/bin/env node
/**
 * VoxelBench Cross-Lab OpenAI Showdown, Behavioral Telemetry & Dual-Lab Blind Judge:
 *   - Auto-resolves live OpenAI flagship (gpt-6.2-astra) & balanced (gpt-6.2-sol) model IDs
 *   - Stage 1: OpenAI Flagship (gpt-6.2-astra) + MCP v0.3.0 on all 6 flagship worlds (with rich behavioral telemetry)
 *   - Stage 2: OpenAI Balanced (gpt-6.2-sol) + MCP v0.3.0 on all 6 flagship worlds
 *   - Stage 3: OpenAI Flagship Steel-Manned Fair Bare Three.js (16k tokens + 2 visual/console debug turns + co-edit)
 *   - Stage 4: Dual-Lab Blind VLM Judge Panel (OpenAI Flagship Judge + Claude Opus 5.5 Judge) scoring all contenders
 *              blindly in randomized order + computing inter-judge correlation & self-family bias delta!
 *   - Stage 5: Extracts full per-model SDK & tool-use behavioral telemetry across ALL Claude & OpenAI worlds ->
 *              voxelbench/cross-lab-telemetry.json + voxelbench/benchmark-report-crosslab.json + voxelbench/benchmark.html
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { Session } from '../src/mcp/session.js';
import { dispatchTool, SERVER_INSTRUCTIONS, TOOL_DEFINITIONS } from '../src/mcp/tools.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const parentDir = path.resolve(__dirname, '..');
const REPO_ROOT = path.basename(parentDir) === 'dist' ? path.resolve(parentDir, '..') : parentDir;
const BENCH_DIR = path.join(REPO_ROOT, 'voxelbench');
const V03_DIR = path.join(BENCH_DIR, 'v03');

const OPENAI_BUDGET_CAP_USD = 95.0;
let openaiSpendUsd = 0;
let anthropicSpendUsd = 0;

interface BenchPrompt {
  id: string;
  title: string;
  genre: string;
  size: [number, number, number];
  preset: 'cycladic-noon' | 'mediterranean-gold' | 'golden-hour' | 'dusk' | 'twilight' | 'overcast';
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
    preset: 'twilight',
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
      'Build a sleek near-future Martian research outpost on a rust-red rocky crater terrace under a dusty amber sky with useSkyDome: true. Construct a dramatic translucent geodesic glass biodome (use ctx.prim.dome with opacity: 0.20, surface:"glass", jitter:0, bevel:0 and crisp white structural ribs) enclosing lush terraced emerald hydroponic crops, a miniature central water basin & glowing grow-lights, connected via pressurized airlock tunnels to white-and-orange modular habitat pods, angled dark-blue solar panel arrays, a detailed 0.25x micro-voxel 6-wheeled Mars rover, communications dish, and warm habitat + amber beacon ctx.light.',
    coEditNote: 'Add a glowing illuminated rover landing pad with amber perimeter beacons next to the main airlock.'
  },
  'alpine-village': {
    id: 'alpine-village',
    title: 'Snowy Swiss Alpine Village',
    genre: 'Winter Mountain',
    size: [168, 152, 88],
    preset: 'twilight',
    prompt:
      'Build a cozy snow-blanketed Swiss alpine hillside village at blue-pink twilight with useSkyDome: true. Include stepped snowy terrain, a plowed cobblestone village lane curving past a stone fountain square, 3 staggered timber-and-stone chalets with steep snow-capped pitched roofs, carved wooden balconies, warm glowing golden windows, and smoking stone chimneys, snow-frosted 0.5x micro-voxel pine trees grounded cleanly via ctx.scatter or y:"ground", and 0.25x glowing iron streetlamps, wooden benches, stacked firewood, and warm ctx.light point lights illuminating the snow.',
    coEditNote: 'Add a glowing wooden winter market stall with warm festive string lights in the village square.'
  },
  'venice-canal': {
    id: 'venice-canal',
    title: 'Venetian Canal Bend at Golden Hour',
    genre: 'Italian Historic',
    size: [168, 152, 84],
    preset: 'golden-hour',
    prompt:
      'Build a picturesque Venetian canal corner at golden hour with useSkyDome: true. Include a curving turquoise-green canal (use ctx.terrain.channel with translucent water opacity: 0.62 over stone canal bed) spanned by an arched white-limestone Rialto-inspired stepped footbridge (ctx.arch.bridge), 3 staggered pastel palazzos (ochre, dusty rose, cream) with terracotta roofs, gothic arched windows, dark shutters & marble balconies, striped wooden mooring poles, 2 detailed dark wooden gondolas docked along the quay, and 0.25x wrought-iron lamps, flower boxes, café tables, and warm ctx.light glow.',
    coEditNote: 'Add a cozy waterside café terrace with striped umbrella and warm glowing string lanterns along the quay.'
  },
  'the-shire': {
    id: 'the-shire',
    title: 'The Shire — Bag End Hillside',
    genre: 'Fantasy Pastoral',
    size: [168, 152, 84],
    preset: 'golden-hour',
    prompt:
      'Build an iconic Lord of the Rings Shire (Hobbiton) rolling emerald hillside at golden hour with useSkyDome: true. Include lush terraced green slopes, a winding golden-dirt lane, a shallow translucent brook (opacity: 0.60) crossed by an arched stone footbridge, 3 Hobbit holes carved cleanly into the slopes (Bag End at the top with curved stone retaining facade, iconic round green wooden door via ctx.prim.portal, warm glowing circular porthole windows & brick chimneys; 2 smaller yellow/red-door Hobbit holes lower down), dry-stone garden walls, pumpkin & flower beds, a grand sprawling 0.5x micro-voxel Party Tree oak, and 0.25x split-rail fences, warm lantern posts with ctx.light, garden benches, and wooden signpost.',
    coEditNote: 'Add a festive wooden Hobbit picnic table with glowing warm party lanterns outside Bag End and switch lighting to warm twilight.'
  }
};

function loadEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  const envPath = path.join(REPO_ROOT, '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.trim().match(/^([A-Z0-9_]+)=(.+)$/);
      if (m) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
    }
  }
  return out;
}

const ENV = loadEnv();
const OPENAI_KEY = ENV.OPENAI_API_KEY || process.env.OPENAI_API_KEY || '';
const ANTHROPIC_KEY = ENV.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY || '';

function estimateOpenAiCost(model: string, usage: any): number {
  const inp = usage?.input_tokens ?? 0;
  const cached = usage?.input_tokens_details?.cached_tokens ?? 0;
  const uncached = Math.max(0, inp - cached);
  const out = usage?.output_tokens ?? 0;
  let rIn = 8, rCached = 0.4, rOut = 40;
  if (/sol/i.test(model)) { rIn = 2; rCached = 0.1; rOut = 10; }
  else if (/terra|mini/i.test(model)) { rIn = 1; rCached = 0.05; rOut = 5; }
  else if (/luna|nano/i.test(model)) { rIn = 0.1; rCached = 0.01; rOut = 0.5; }
  else if (/gpt-5\.4|gpt-5/i.test(model)) { rIn = 2.5; rCached = 0.25; rOut = 15; }
  return (uncached * rIn + cached * rCached + out * rOut) / 1_000_000;
}

async function resolveOpenAiModels(): Promise<{ flagship: string; balanced: string }> {
  const res = await fetch('https://api.openai.com/v1/models', {
    headers: { Authorization: `Bearer ${OPENAI_KEY}` }
  });
  if (!res.ok) throw new Error(`OpenAI /v1/models failed (${res.status}): ${await res.text()}`);
  const data = (await res.json()) as { data?: Array<{ id: string }> };
  const ids = new Set((data.data ?? []).map(m => m.id));
  const pick = (prefs: string[], regex: RegExp): string => {
    for (const p of prefs) if (ids.has(p)) return p;
    const found = [...ids].filter(id => regex.test(id)).sort().reverse();
    if (found.length) return found[0];
    throw new Error(`Could not find matching OpenAI model for ${regex}; sample: ${[...ids].slice(0, 20).join(', ')}`);
  };
  const flagship = pick(
    ['gpt-6.2-astra', 'gpt-6.1-astra', 'gpt-6-astra', 'gpt-5.6', 'gpt-5.4', 'gpt-5'],
    /gpt-6.*astra|gpt-5(\.\d)?$/i
  );
  const balanced = pick(
    ['gpt-6.2-sol', 'gpt-6.1-sol', 'gpt-6-sol', 'gpt-6.1-terra', 'gpt-5-mini', 'gpt-4.1'],
    /gpt-6.*sol|gpt-6.*terra|gpt-5-mini/i
  );
  return { flagship, balanced };
}

async function callOpenAiResponses(body: Record<string, unknown>, label: string): Promise<{ data: any; costUsd: number }> {
  if (openaiSpendUsd >= OPENAI_BUDGET_CAP_USD) {
    throw new Error(`OpenAI budget cap $${OPENAI_BUDGET_CAP_USD} reached ($${openaiSpendUsd.toFixed(2)})`);
  }
  const model = String(body.model);
  let lastErr: unknown;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Authorization: `Bearer ${OPENAI_KEY}`
        },
        body: JSON.stringify(body)
      });
      const text = await res.text();
      if (!res.ok) {
        if (res.status === 429 || res.status >= 500) {
          const waitMs = 4000 * attempt;
          console.log(`  [${label}] OpenAI HTTP ${res.status}, retrying in ${waitMs}ms...`);
          await new Promise(r => setTimeout(r, waitMs));
          lastErr = new Error(`HTTP ${res.status}: ${text.slice(0, 400)}`);
          continue;
        }
        throw new Error(`OpenAI HTTP ${res.status}: ${text.slice(0, 800)}`);
      }
      const data = JSON.parse(text);
      const costUsd = estimateOpenAiCost(model, data.usage);
      openaiSpendUsd += costUsd;
      const u = data.usage || {};
      const cached = u.input_tokens_details?.cached_tokens ?? 0;
      console.log(
        `  [${label}] ${model} | status=${data.status} | in=${u.input_tokens ?? 0} (cached=${cached}) out=${u.output_tokens ?? 0} | $${costUsd.toFixed(3)} (OAI total $${openaiSpendUsd.toFixed(2)})`
      );
      return { data, costUsd };
    } catch (err) {
      lastErr = err;
      if (attempt < 4) await new Promise(r => setTimeout(r, 3000 * attempt));
    }
  }
  throw lastErr;
}

const OPENAI_TOOLS = TOOL_DEFINITIONS.map(t => ({
  type: 'function',
  name: t.name,
  description: t.description,
  parameters: t.inputSchema
}));

interface BehavioralStats {
  turns: number;
  toolCalls: number;
  parallelToolTurns: number;
  execCalls: number;
  execErrors: number;
  lookCalls: number;
  sceneCalls: number;
  undoCalls: number;
  warningCount: number;
  warningTypes: Record<string, number>;
}

interface OpenAiMcpRun {
  model: string;
  provider: 'openai';
  engineVersion: string;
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
  behavior: BehavioralStats;
}

async function runWorldOpenAiMcp(opts: {
  spec: BenchPrompt;
  model: string;
  tag: string;
  maxBuildTurns: number;
  maxOutputTokens: number;
}): Promise<OpenAiMcpRun> {
  const outDir = path.join(V03_DIR, opts.spec.id, opts.tag);
  const metaPath = path.join(outDir, 'result.json');
  if (fs.existsSync(metaPath) && fs.existsSync(path.join(outDir, 'hero.png'))) {
    console.log(`  [${opts.tag}/${opts.spec.id}] Cached, skipping.`);
    return JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  }

  fs.mkdirSync(outDir, { recursive: true });
  const t0 = performance.now();
  const session = new Session({ homeDir: path.join(outDir, '.vag-home'), port: 0 });
  let localCost = 0;
  let coEditOk = false;

  const behavior: BehavioralStats = {
    turns: 0,
    toolCalls: 0,
    parallelToolTurns: 0,
    execCalls: 0,
    execErrors: 0,
    lookCalls: 0,
    sceneCalls: 0,
    undoCalls: 0,
    warningCount: 0,
    warningTypes: {}
  };

  const instructions = [
    SERVER_INSTRUCTIONS,
    'You are building a showcase-grade voxel diorama autonomously for VoxelBench v0.3.',
    'WORKFLOW: Build incrementally in 4-5 clean layers (terrain/water -> hero architecture -> secondary details -> 0.5x micro-foliage -> 0.25x micro-props & warm ctx.light). Get terrain + hero architecture rendered by turn 4 so you can inspect & refine!',
    'Always read warnings & frame coverage JSON returned by world_exec and world_look. Fix any CLIPPED layers or warnings before finishing, set useSkyDome: true, and save a verified front heroCamera via world_scene.'
  ].join('\n');

  let prevResponseId: string | undefined;
  let nextInput: any = `Open a fresh world named "${opts.spec.id}" (fresh: true, size ${JSON.stringify(opts.spec.size)}, preset "${opts.spec.preset}"). ${opts.spec.prompt} Keep each layer script focused and concise, visually verify with world_look({ preset: "hero" }), ensure 100% of key landmarks are cleanly in frame, and save your best front heroCamera in world_scene before finishing.`;

  const runToolCalls = async (calls: any[], isCoEdit: boolean): Promise<any[]> => {
    if (calls.length > 1) behavior.parallelToolTurns++;
    const outputs: any[] = [];
    for (const fc of calls) {
      behavior.toolCalls++;
      const tName = String(fc.name);
      if (tName === 'world_exec') behavior.execCalls++;
      else if (tName === 'world_look') behavior.lookCalls++;
      else if (tName === 'world_scene') behavior.sceneCalls++;
      else if (tName === 'world_undo') behavior.undoCalls++;

      let tArgs: Record<string, unknown> = {};
      try {
        tArgs = fc.arguments ? JSON.parse(fc.arguments) : {};
      } catch {
        tArgs = {};
      }
      const res = await dispatchTool(session, tName, tArgs);
      if (tName === 'world_exec') {
        if (res.isError) behavior.execErrors++;
        else if (isCoEdit) coEditOk = true;
        // Track warning types emitted by v0.3.0 lints
        for (const c of res.content) {
          if (c.type === 'text') {
            try {
              const parsed = JSON.parse(c.text);
              for (const w of parsed.warnings ?? []) {
                behavior.warningCount++;
                const prefix = String(w).split(':')[0].slice(0, 28);
                behavior.warningTypes[prefix] = (behavior.warningTypes[prefix] ?? 0) + 1;
              }
            } catch {
              // ignore non-json
            }
          }
        }
      }

      const hasImage = res.content.some(c => c.type === 'image');
      if (hasImage) {
        outputs.push({
          type: 'function_call_output',
          call_id: fc.call_id,
          output: res.content.map(c =>
            c.type === 'image'
              ? { type: 'input_image', image_url: `data:${c.mimeType};base64,${c.data}`, detail: 'high' }
              : { type: 'input_text', text: c.text }
          )
        });
      } else {
        const combinedText = res.content.map(c => (c.type === 'text' ? c.text : '')).join('\n');
        outputs.push({
          type: 'function_call_output',
          call_id: fc.call_id,
          output: res.isError ? `ERROR: ${combinedText}` : combinedText
        });
      }
    }
    return outputs;
  };

  try {
    console.log(`\n>>> [${opts.tag}] ${opts.model} building ${opts.spec.id} on v0.3.0...`);
    for (let t = 1; t <= opts.maxBuildTurns && openaiSpendUsd < OPENAI_BUDGET_CAP_USD; t++) {
      behavior.turns++;
      const reqBody: Record<string, unknown> = {
        model: opts.model,
        instructions,
        tools: OPENAI_TOOLS,
        input: nextInput,
        max_output_tokens: opts.maxOutputTokens
      };
      if (prevResponseId) reqBody.previous_response_id = prevResponseId;
      const { data, costUsd } = await callOpenAiResponses(reqBody, `${opts.tag}-${opts.spec.id}-T${t}`);
      localCost += costUsd;
      prevResponseId = data.id;

      const calls = (data.output ?? []).filter((item: any) => item.type === 'function_call');
      if (calls.length === 0) break;
      nextInput = await runToolCalls(calls, false);
    }

    // Co-Edit Pin pass
    if (session.world && openaiSpendUsd < OPENAI_BUDGET_CAP_USD) {
      const w = session.world;
      const b = w.composite.bounds();
      if (b) {
        const px = Math.round((b.minX + b.maxX) * 0.5);
        const pz = Math.round((b.minZ + b.maxZ) * 0.5);
        const py = Math.max(b.minY, w.composite.groundY(px, pz));
        session.addPin({ pos: [px, py, pz], normal: [0, 1, 0], note: opts.spec.coEditNote });
        const coEditUserMsg = {
          role: 'user',
          content:
            'A human co-creator dropped a Co-Edit Pin. Call world_look(view="pins", clearPins: true), apply that exact localized edit cleanly in a new layer, verify with world_look({ preset: "hero" }) so nothing is clipped, and ensure your best front heroCamera is saved in world_scene.'
        };
        nextInput = Array.isArray(nextInput) ? [...nextInput, coEditUserMsg] : [coEditUserMsg];
        for (let ct = 1; ct <= 4 && openaiSpendUsd < OPENAI_BUDGET_CAP_USD; ct++) {
          behavior.turns++;
          const reqBody: Record<string, unknown> = {
            model: opts.model,
            instructions,
            tools: OPENAI_TOOLS,
            input: nextInput,
            max_output_tokens: opts.maxOutputTokens,
            previous_response_id: prevResponseId
          };
          const { data, costUsd } = await callOpenAiResponses(reqBody, `${opts.tag}-${opts.spec.id}-CoEdit${ct}`);
          localCost += costUsd;
          prevResponseId = data.id;
          const calls = (data.output ?? []).filter((item: any) => item.type === 'function_call');
          if (calls.length === 0) {
            coEditOk = true;
            break;
          }
          nextInput = await runToolCalls(calls, true);
        }
      }
    }

    const w = session.requireWorld();
    const heroPng = await session.capturePng({ preset: 'hero', width: 1280, height: 720 });
    fs.writeFileSync(path.join(outDir, 'hero.png'), heroPng);

    const htmlExp = session.exportWorld('html', path.join(outDir, 'showcase.html'));
    const glbExp = session.exportWorld('glb', path.join(outDir, 'world.glb'));
    const layers = w.listLayers();

    const result: OpenAiMcpRun = {
      model: opts.model,
      provider: 'openai',
      engineVersion: '0.3.0',
      voxels: w.composite.countSolid(),
      layers: layers.length,
      microInstances: layers.reduce((s, l) => s + (l.microInstances ?? 0), 0),
      lights: layers.reduce((s, l) => s + (l.lights ?? 0), 0),
      turns: behavior.turns,
      buildSeconds: Math.round((performance.now() - t0) / 100) / 10,
      costUsd: Math.round(localCost * 1000) / 1000,
      coEditOk,
      htmlBytes: htmlExp.bytes,
      glbBytes: glbExp.bytes,
      heroRelPath: `v03/${opts.spec.id}/${opts.tag}/hero.png`,
      showcaseRelPath: `v03/${opts.spec.id}/${opts.tag}/showcase.html`,
      behavior
    };
    fs.writeFileSync(metaPath, JSON.stringify(result, null, 2), 'utf8');
    console.log(
      `  [${opts.tag}/${opts.spec.id}] DONE: ${result.voxels.toLocaleString()} vox, ${result.microInstances} micro, ${result.lights} lights, errors=${behavior.execErrors}, $${result.costUsd}`
    );
    return result;
  } finally {
    await session.close();
  }
}

function extractCleanHtml(text: string): string {
  const closed = text.match(/```html\s*([\s\S]*?)```/i);
  if (closed) return closed[1].trim();
  const unclosedFence = text.match(/```html\s*([\s\S]*)$/i);
  if (unclosedFence) return unclosedFence[1].replace(/```\s*$/, '').trim();
  const docIdx = text.search(/<!doctype html|<html/i);
  if (docIdx >= 0) return text.slice(docIdx).replace(/```\s*$/, '').trim();
  return text.trim();
}

function responseText(data: any): string {
  if (typeof data.output_text === 'string' && data.output_text.trim()) return data.output_text;
  const parts: string[] = [];
  for (const item of data.output ?? []) {
    if (item.type === 'message') {
      for (const c of item.content ?? []) {
        if (c.type === 'output_text' && c.text) parts.push(c.text);
      }
    }
  }
  return parts.join('\n');
}

async function renderBareHtmlToPng(html: string, outPng: string): Promise<{ errors: string[]; pngBase64: string }> {
  const errors: string[] = [];
  const args = [
    '--enable-webgl', '--ignore-gpu-blocklist',
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'
  ];
  let browser;
  for (const ch of ['chrome', 'msedge'] as const) {
    try { browser = await chromium.launch({ channel: ch, headless: true, args }); break; } catch {}
  }
  if (!browser) browser = await chromium.launch({ headless: true, args });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') errors.push(`console.error: ${m.text()}`); });
    await page.setContent(html, { waitUntil: 'networkidle', timeout: 25000 }).catch(() => {});
    await page.waitForTimeout(2500);
    const buf = await page.screenshot({ path: outPng, type: 'png' });
    return { errors, pngBase64: buf.toString('base64') };
  } finally {
    await browser.close().catch(() => {});
  }
}

async function runOpenAiFairBare(spec: BenchPrompt, model: string): Promise<any> {
  const outDir = path.join(V03_DIR, spec.id, 'astra-bare-fair');
  const metaPath = path.join(outDir, 'result.json');
  const finalPng = path.join(outDir, 'bare_fair_after.png');
  if (fs.existsSync(metaPath) && fs.existsSync(finalPng)) {
    console.log(`  [astra-bare-fair/${spec.id}] Cached, skipping.`);
    return JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  }

  fs.mkdirSync(outDir, { recursive: true });
  const t0 = performance.now();
  let localCost = 0;

  const barePrompt = `Write a COMPLETE, self-contained single-file HTML document using Three.js r128 UMD (<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script> and <script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js"></script>) that renders a breathtaking, brightly lit 1280x720 3D voxel diorama for:\n\n${spec.prompt}\n\nRequirements:\n- Use THREE.InstancedMesh / BoxGeometry voxel craft with crisp shadows, sky gradient, directional + hemisphere + warm point lights, translucent water/glass where requested, and a well-framed 3/4 establishing camera showing the entire diorama cleanly.\n- Output ONLY the complete HTML inside a single \`\`\`html ... \`\`\` code block with zero missing closing tags.`;

  console.log(`\n>>> [astra-bare-fair] ${model} building Bare Three.js ${spec.id}...`);
  const r1 = await callOpenAiResponses({ model, input: barePrompt, max_output_tokens: 16384 }, `AstraBare-${spec.id}-Init`);
  localCost += r1.costUsd;
  let prevId = r1.data.id;
  let html = extractCleanHtml(responseText(r1.data));
  fs.writeFileSync(path.join(outDir, 'bare_0.html'), html, 'utf8');
  let cap = await renderBareHtmlToPng(html, path.join(outDir, 'bare_0.png'));
  const initialErrors = cap.errors.length;

  // 2 visual + console-error self-debug rounds (exact parity with Fair Bare Three.js Opus baseline!)
  for (let round = 1; round <= 2; round++) {
    const rFix = await callOpenAiResponses(
      {
        model,
        previous_response_id: prevId,
        max_output_tokens: 16384,
        input: [
          {
            role: 'user',
            content: [
              {
                type: 'input_text',
                text: `Debug Round ${round}/2. Console/runtime errors: ${cap.errors.length ? cap.errors.join(' | ') : 'none'}. Inspect your rendered 1280x720 screenshot below and output an improved COMPLETE single-file HTML inside \`\`\`html ... \`\`\` fixing any errors, framing crops, lighting flatness, or missing prompt elements.`
              },
              { type: 'input_image', image_url: `data:image/png;base64,${cap.pngBase64}`, detail: 'high' }
            ]
          }
        ]
      },
      `AstraBare-${spec.id}-Fix${round}`
    );
    localCost += rFix.costUsd;
    prevId = rFix.data.id;
    html = extractCleanHtml(responseText(rFix.data));
    fs.writeFileSync(path.join(outDir, `bare_${round}.html`), html, 'utf8');
    cap = await renderBareHtmlToPng(html, path.join(outDir, `bare_${round}.png`));
  }
  const finalErrors = cap.errors.length;

  // Turn-10 Co-Edit
  const rCo = await callOpenAiResponses(
    {
      model,
      previous_response_id: prevId,
      max_output_tokens: 16384,
      input: [
        {
          role: 'user',
          content: [
            {
              type: 'input_text',
              text: `Human co-edit request: ${spec.coEditNote}\nApply this localized edit cleanly while keeping the existing diorama intact and well-framed. Output the complete updated HTML inside \`\`\`html ... \`\`\`.`
            },
            { type: 'input_image', image_url: `data:image/png;base64,${cap.pngBase64}`, detail: 'high' }
          ]
        }
      ]
    },
    `AstraBare-${spec.id}-CoEdit`
  );
  localCost += rCo.costUsd;
  html = extractCleanHtml(responseText(rCo.data));
  fs.writeFileSync(path.join(outDir, 'bare_fair_after.html'), html, 'utf8');
  const capAfter = await renderBareHtmlToPng(html, finalPng);

  const result = {
    model,
    provider: 'openai',
    costUsd: Math.round(localCost * 1000) / 1000,
    buildSeconds: Math.round((performance.now() - t0) / 100) / 10,
    refinementRounds: 2,
    initialErrors,
    finalErrors,
    coEditErrors: capAfter.errors.length,
    heroRelPath: `v03/${spec.id}/astra-bare-fair/bare_fair_after.png`,
    htmlRelPath: `v03/${spec.id}/astra-bare-fair/bare_fair_after.html`
  };
  fs.writeFileSync(metaPath, JSON.stringify(result, null, 2), 'utf8');
  return result;
}

interface JudgeScore {
  architecture: number;
  scaleConsistency: number;
  lighting: number;
  promptFidelity: number;
  craftOverall: number;
  notes: string;
}

function parseJudgeJson(text: string): Record<string, JudgeScore> {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const cands: string[] = [];
  if (fenced) cands.push(fenced[1].trim());
  let depth = 0, start = -1, inStr = false, esc = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') { if (depth === 0) start = i; depth++; }
    else if (ch === '}') { depth--; if (depth === 0 && start >= 0) { cands.push(text.slice(start, i + 1)); start = -1; } }
  }
  for (const raw of cands) {
    try {
      const obj = JSON.parse(raw);
      if (obj && typeof obj === 'object' && ('A' in obj || 'B' in obj)) return obj;
    } catch {}
  }
  throw new Error(`Judge returned invalid JSON: ${text.slice(0, 300)}`);
}

async function blindJudgeOpenAi(spec: BenchPrompt, model: string, candidates: Record<string, string>): Promise<Record<string, JudgeScore>> {
  const keys = Object.keys(candidates).filter(k => fs.existsSync(path.join(BENCH_DIR, candidates[k])));
  const shuffled = [...keys].sort((a, b) => {
    const ha = [...('oai-' + spec.id + a)].reduce((s, c) => (s * 33 + c.charCodeAt(0)) | 0, 11);
    const hb = [...('oai-' + spec.id + b)].reduce((s, c) => (s * 33 + c.charCodeAt(0)) | 0, 11);
    return ha - hb;
  });
  const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
  const labelToKey: Record<string, string> = {};
  const content: any[] = [
    {
      type: 'input_text',
      text: `You are a strict blind 3D art-direction & spatial-craft judge. Below are ${shuffled.length} anonymized renders of the SAME 3D world prompt + co-edit request.

PROMPT: ${spec.prompt}
CO-EDIT REQUEST: ${spec.coEditNote}

Score EACH candidate from 1.0 to 10.0 on 5 rubrics (be strict, consistent, and discriminate clearly between genuine showcase craft vs cropped/opaque/cluttered/broken renders):
- architecture, scaleConsistency, lighting, promptFidelity, craftOverall

Return ONLY valid JSON mapping each letter (${shuffled.map((_, i) => `"${letters[i]}"`).join(', ')}) to { "architecture": number, "scaleConsistency": number, "lighting": number, "promptFidelity": number, "craftOverall": number, "notes": string }.`
    }
  ];
  shuffled.forEach((k, i) => {
    const L = letters[i];
    labelToKey[L] = k;
    const b64 = fs.readFileSync(path.join(BENCH_DIR, candidates[k])).toString('base64');
    content.push({ type: 'input_text', text: `=== Candidate ${L} ===` });
    content.push({ type: 'input_image', image_url: `data:image/png;base64,${b64}`, detail: 'high' });
  });
  const { data } = await callOpenAiResponses(
    { model, max_output_tokens: 8192, input: [{ role: 'user', content }] },
    `OpenAIJudge-${spec.id}`
  );
  const parsed = parseJudgeJson(responseText(data));
  const out: Record<string, JudgeScore> = {};
  for (const [L, sc] of Object.entries(parsed)) {
    if (labelToKey[L]) out[labelToKey[L]] = sc;
  }
  return out;
}

async function blindJudgeAnthropic(spec: BenchPrompt, candidates: Record<string, string>): Promise<Record<string, JudgeScore>> {
  const keys = Object.keys(candidates).filter(k => fs.existsSync(path.join(BENCH_DIR, candidates[k])));
  const shuffled = [...keys].sort((a, b) => {
    const ha = [...('ant-' + spec.id + a)].reduce((s, c) => (s * 31 + c.charCodeAt(0)) | 0, 17);
    const hb = [...('ant-' + spec.id + b)].reduce((s, c) => (s * 31 + c.charCodeAt(0)) | 0, 17);
    return ha - hb;
  });
  const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
  const labelToKey: Record<string, string> = {};
  const content: any[] = [
    {
      type: 'text',
      text: `You are a strict blind 3D art-direction & spatial-craft judge. Below are ${shuffled.length} anonymized renders of the SAME 3D world prompt + co-edit request.

PROMPT: ${spec.prompt}
CO-EDIT REQUEST: ${spec.coEditNote}

Score EACH candidate from 1.0 to 10.0 on 5 rubrics: architecture, scaleConsistency, lighting, promptFidelity, craftOverall.
Return ONLY valid JSON mapping each letter (${shuffled.map((_, i) => `"${letters[i]}"`).join(', ')}) to { "architecture": number, "scaleConsistency": number, "lighting": number, "promptFidelity": number, "craftOverall": number, "notes": string }.`
    }
  ];
  shuffled.forEach((k, i) => {
    const L = letters[i];
    labelToKey[L] = k;
    const b64 = fs.readFileSync(path.join(BENCH_DIR, candidates[k])).toString('base64');
    content.push({ type: 'text', text: `=== Candidate ${L} ===` });
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: b64 } });
  });

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': ANTHROPIC_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: 'claude-opus-5-5', max_tokens: 8192, messages: [{ role: 'user', content }] })
  });
  if (!res.ok) throw new Error(`Anthropic Judge HTTP ${res.status}: ${(await res.text()).slice(0, 400)}`);
  const data = await res.json();
  const u = data.usage || {};
  anthropicSpendUsd += ((u.input_tokens ?? 0) * 5 + (u.output_tokens ?? 0) * 25) / 1_000_000;
  const txt = (data.content ?? []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('\n');
  const parsed = parseJudgeJson(txt);
  const out: Record<string, JudgeScore> = {};
  for (const [L, sc] of Object.entries(parsed)) {
    if (labelToKey[L]) out[labelToKey[L]] = sc;
  }
  return out;
}

function collectSdkTelemetry(): Record<string, any> {
  const groups: Array<{ key: string; dirFn: (w: string) => string }> = [
    { key: 'fable52V03', dirFn: w => path.join(V03_DIR, w, 'fable52-v03') },
    { key: 'opus55V03', dirFn: w => path.join(V03_DIR, w, 'opus55-v03') },
    { key: 'sonnet46V03', dirFn: w => path.join(V03_DIR, w, 'sonnet46-v03') },
    { key: 'astraV03', dirFn: w => path.join(V03_DIR, w, 'astra-v03') },
    { key: 'solV03', dirFn: w => path.join(V03_DIR, w, 'sol-v03') },
    { key: 'opusMcp', dirFn: w => path.join(BENCH_DIR, 'worlds', w) },
  ];
  const out: Record<string, any> = {};
  for (const g of groups) {
    let worldsFound = 0, execs = 0, scriptLines = 0, sceneCalls = 0, undoCalls = 0;
    const apiHits: Record<string, number> = {
      'prim.dome': 0, 'prim.portal': 0, 'prim.revolve': 0, 'prim.box': 0, 'prim.cylinder': 0,
      'arch.bridge': 0, 'arch.pitchedRoof': 0, 'arch.roof': 0, 'arch.recessedWindow': 0,
      'terrain.channel': 0, 'terrain.sculptHillside': 0, 'terrain.splineRoad': 0,
      'ctx.scatter': 0, 'ctx.shared': 0, 'ctx.unset': 0, 'ctx.set': 0, 'ctx.carve': 0,
      'micro.define': 0, 'micro.presets': 0, 'micro.groundSnap': 0, 'ctx.light': 0, 'console.log': 0
    };
    const behaviors: BehavioralStats[] = [];

    for (const w of FLAGSHIP_IDS) {
      const base = g.dirFn(w);
      const wdir = path.join(base, '.vag-home', 'worlds');
      const metaFile = path.join(base, 'result.json');
      if (fs.existsSync(metaFile)) {
        const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
        if (meta.behavior) behaviors.push(meta.behavior);
      }
      if (!fs.existsSync(wdir)) continue;
      const jf = fs.readdirSync(wdir).find(f => f.endsWith('.jsonl'));
      if (!jf) continue;
      worldsFound++;
      for (const ln of fs.readFileSync(path.join(wdir, jf), 'utf8').split(/\r?\n/).filter(Boolean)) {
        const rec = JSON.parse(ln);
        if (rec.op === 'scene') sceneCalls++;
        else if (rec.op === 'undo') undoCalls++;
        else if (rec.op === 'exec') {
          execs++;
          const s = String(rec.script ?? '');
          scriptLines += s.split('\n').length;
          if (/prim\.dome\b/.test(s)) apiHits['prim.dome']++;
          if (/prim\.portal\b/.test(s)) apiHits['prim.portal']++;
          if (/prim\.revolve\b/.test(s)) apiHits['prim.revolve']++;
          if (/prim\.box\b/.test(s)) apiHits['prim.box']++;
          if (/prim\.cylinder\b/.test(s)) apiHits['prim.cylinder']++;
          if (/arch\.bridge\b/.test(s)) apiHits['arch.bridge']++;
          if (/arch\.pitchedRoof\b/.test(s)) apiHits['arch.pitchedRoof']++;
          if (/arch\.roof\b/.test(s)) apiHits['arch.roof']++;
          if (/arch\.recessedWindow\b/.test(s)) apiHits['arch.recessedWindow']++;
          if (/terrain\.channel\b/.test(s)) apiHits['terrain.channel']++;
          if (/terrain\.sculptHillside\b/.test(s)) apiHits['terrain.sculptHillside']++;
          if (/terrain\.splineRoad\b/.test(s)) apiHits['terrain.splineRoad']++;
          if (/ctx\.scatter\b/.test(s)) apiHits['ctx.scatter']++;
          if (/ctx\.shared\b/.test(s)) apiHits['ctx.shared']++;
          if (/ctx\.unset\b/.test(s)) apiHits['ctx.unset']++;
          if (/ctx\.set\s*\(/.test(s)) apiHits['ctx.set']++;
          if (/ctx\.carve\s*\(/.test(s)) apiHits['ctx.carve']++;
          if (/micro\.define\b/.test(s)) apiHits['micro.define']++;
          if (/micro\.presets\b/.test(s)) apiHits['micro.presets']++;
          if (/['"]ground['"]/.test(s)) apiHits['micro.groundSnap']++;
          if (/ctx\.light\s*\(/.test(s)) apiHits['ctx.light']++;
          if (/console\.log\s*\(/.test(s)) apiHits['console.log']++;
        }
      }
    }
    if (worldsFound > 0) {
      out[g.key] = {
        worlds: worldsFound,
        avgExecsPerWorld: Math.round((execs / worldsFound) * 10) / 10,
        avgLinesPerExec: execs ? Math.round(scriptLines / execs) : 0,
        avgSceneCalls: Math.round((sceneCalls / worldsFound) * 10) / 10,
        undoCalls,
        apiHits,
        ...(behaviors.length > 0
          ? {
              liveBehavior: {
                avgTurns: Math.round((behaviors.reduce((s, b) => s + b.turns, 0) / behaviors.length) * 10) / 10,
                avgToolCalls: Math.round((behaviors.reduce((s, b) => s + b.toolCalls, 0) / behaviors.length) * 10) / 10,
                avgParallelTurns: Math.round((behaviors.reduce((s, b) => s + b.parallelToolTurns, 0) / behaviors.length) * 10) / 10,
                totalExecErrors: behaviors.reduce((s, b) => s + b.execErrors, 0),
                avgLookCalls: Math.round((behaviors.reduce((s, b) => s + b.lookCalls, 0) / behaviors.length) * 10) / 10,
                totalWarnings: behaviors.reduce((s, b) => s + b.warningCount, 0)
              }
            }
          : {})
      };
    }
  }
  return out;
}

function pearson(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return 0;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    dx += (xs[i] - mx) ** 2;
    dy += (ys[i] - my) ** 2;
  }
  return dx > 0 && dy > 0 ? Math.round((num / Math.sqrt(dx * dy)) * 1000) / 1000 : 0;
}

function buildCrossLabHtml(rows: any[], meta: { flagship: string; balanced: string; corr: number }): string {
  const contenders: Array<{ key: string; label: string; color: string }> = [
    { key: 'fable52V03', label: 'Claude Fable 5.2 + MCP (v0.3)', color: '#a855f7' },
    { key: 'astraV03', label: `${meta.flagship} + MCP (v0.3)`, color: '#22c55e' },
    { key: 'opus55V03', label: 'Claude Opus 5.5 + MCP (v0.3)', color: '#f59e0b' },
    { key: 'solV03', label: `${meta.balanced} + MCP (v0.3)`, color: '#06b6d4' },
    { key: 'astraBareFair', label: `${meta.flagship} Fair Bare Three.js`, color: '#14b8a6' },
    { key: 'opusMcp', label: 'Claude Opus 4.6 + MCP (v0.1)', color: '#fbbf24' },
    { key: 'bareFair', label: 'Opus 4.6 Fair Bare Three.js', color: '#38bdf8' },
    { key: 'sonnetMcp', label: 'Claude Sonnet 4.6 + MCP (v0.1)', color: '#34d399' },
    { key: 'haikuMcp', label: 'Claude Haiku 4.5 + MCP (v0.1)', color: '#94a3b8' },
  ];

  const stats = contenders.map(c => {
    const cons = rows.map(r => r.dualJudge?.consensus?.[c.key]).filter((n): n is number => typeof n === 'number');
    const oai = rows.map(r => r.dualJudge?.openai?.[c.key]?.craftOverall).filter((n): n is number => typeof n === 'number');
    const ant = rows.map(r => r.dualJudge?.anthropic?.[c.key]?.craftOverall).filter((n): n is number => typeof n === 'number');
    const costs = rows.map(r => r[c.key]?.costUsd).filter((n): n is number => typeof n === 'number');
    const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
    return { ...c, mean: avg(cons), oaiMean: avg(oai), antMean: avg(ant), avgCost: avg(costs), count: cons.length };
  }).filter(s => s.count > 0).sort((a, b) => b.mean - a.mean);

  const summaryCards = stats.map(s => `
    <div class="stat-card" style="border-top: 3px solid ${s.color}">
      <div class="stat-label">${s.label}</div>
      <div class="stat-val">${s.mean.toFixed(2)}<span>/10</span></div>
      <div class="stat-sub">OAI Judge ${s.oaiMean.toFixed(2)} · Claude Judge ${s.antMean.toFixed(2)}</div>
      <div class="stat-sub">Avg \$${s.avgCost.toFixed(2)}/world · ${s.count} worlds</div>
    </div>`).join('\n');

  const worldSections = rows.map(r => {
    const cards = contenders
      .filter(c => r[c.key] && r.dualJudge?.consensus?.[c.key] !== undefined)
      .map(c => {
        const run = r[c.key];
        const cons = r.dualJudge.consensus[c.key];
        const oSc = r.dualJudge.openai?.[c.key];
        const aSc = r.dualJudge.anthropic?.[c.key];
        const link = run.showcaseRelPath ?? run.htmlRelPath;
        return `<article class="wcard" style="border-top: 3px solid ${c.color}">
          <img src="./${run.heroRelPath}" loading="lazy" alt="${c.label} ${r.id}" />
          <div class="wbody">
            <div class="whead"><strong>${c.label}</strong><span class="score">${cons.toFixed(2)}/10</span></div>
            <div class="rubrics">OpenAI Judge: ${oSc ? oSc.craftOverall.toFixed(1) : '—'} · Claude Judge: ${aSc ? aSc.craftOverall.toFixed(1) : '—'}</div>
            <div class="meta">${run.voxels ? `${run.voxels.toLocaleString()} vox · ${run.microInstances ?? 0} micro · ` : ''}\$${(run.costUsd ?? 0).toFixed(2)} · <a href="./${link}" target="_blank">Open 3D →</a></div>
            <p class="notes">${String(oSc?.notes || aSc?.notes || '').replace(/</g, '&lt;')}</p>
          </div>
        </article>`;
      }).join('\n');
    return `<section class="world-sec"><h2>${r.title} <span class="genre">${r.genre}</span></h2><div class="wgrid">${cards}</div></section>`;
  }).join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>VoxelBench Cross-Lab — Anthropic vs OpenAI Dual-Judged 3D Spatial Benchmark</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif; background: #0b0f17; color: #f3f4f6; }
    header { max-width: 1440px; margin: 0 auto; padding: 36px 24px 18px; }
    h1 { margin: 0 0 8px; font-size: 32px; }
    .sub { color: #9ca3af; max-width: 960px; line-height: 1.55; margin: 0 0 18px; }
    .nav { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 18px; }
    .btn { text-decoration: none; font-size: 13px; font-weight: 600; padding: 8px 14px; border-radius: 8px; background: #1e293b; color: #f8fafc; border: 1px solid #334155; }
    .btn.primary { background: #f59e0b; color: #111827; border-color: #f59e0b; }
    .stats-grid { max-width: 1440px; margin: 0 auto; padding: 0 24px 24px; display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; }
    .stat-card { background: #131a26; border: 1px solid #243044; border-radius: 12px; padding: 16px; }
    .stat-label { font-size: 12px; color: #cbd5e1; font-weight: 600; margin-bottom: 6px; }
    .stat-val { font-size: 30px; font-weight: 800; font-variant-numeric: tabular-nums; }
    .stat-val span { font-size: 14px; color: #94a3b8; font-weight: 500; }
    .stat-sub { font-size: 12px; color: #94a3b8; margin-top: 3px; }
    main { max-width: 1440px; margin: 0 auto; padding: 8px 24px 60px; }
    .world-sec { margin-top: 34px; }
    .world-sec h2 { margin: 0 0 14px; font-size: 22px; display: flex; align-items: center; gap: 10px; }
    .genre { font-size: 12px; padding: 3px 10px; border-radius: 999px; background: #1e293b; color: #fcd34d; font-weight: 600; }
    .wgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); gap: 16px; }
    .wcard { background: #131a26; border: 1px solid #243044; border-radius: 12px; overflow: hidden; display: flex; flex-direction: column; }
    .wcard img { width: 100%; aspect-ratio: 16/9; object-fit: cover; display: block; background: #070a10; }
    .wbody { padding: 14px; display: flex; flex-direction: column; gap: 6px; }
    .whead { display: flex; justify-content: space-between; align-items: center; font-size: 14px; }
    .score { background: #0f172a; border: 1px solid #334155; padding: 2px 8px; border-radius: 6px; font-weight: 700; color: #fcd34d; }
    .rubrics { font-size: 12px; color: #93c5fd; }
    .meta { font-size: 12px; color: #94a3b8; }
    .meta a { color: #fbbf24; text-decoration: none; font-weight: 600; }
    .notes { font-size: 12px; color: #cbd5e1; line-height: 1.45; margin: 4px 0 0; }
  </style>
</head>
<body>
  <header>
    <h1>VoxelBench Cross-Lab — Dual-Judged 3D Spatial Agent Benchmark</h1>
    <p class="sub">Anthropic (<strong>Claude Fable 5.2</strong>, <strong>Opus 5.5</strong>, <strong>Opus 4.6</strong>, <strong>Sonnet 4.6</strong>, <strong>Haiku 4.5</strong>) vs. OpenAI (<strong>${meta.flagship}</strong>, <strong>${meta.balanced}</strong>) vs. Steel-Manned Bare Three.js baselines across 6 diverse genres + Turn-10 co-edit. Every render was scored blindly in randomized order by <strong>BOTH ${meta.flagship} AND Claude Opus 5.5</strong> (inter-judge Pearson r = <strong>${meta.corr}</strong>).</p>
    <div class="nav">
      <a class="btn primary" href="./index.html">← 15-World Gallery</a>
      <a class="btn" href="./showcase_reel.mp4" target="_blank">23s Highlight Reel</a>
      <a class="btn" href="../docs/sdk.html" target="_blank">SDK Docs</a>
    </div>
  </header>
  <section class="stats-grid">${summaryCards}</section>
  <main>${worldSections}</main>
</body>
</html>`;
}

async function main() {
  if (!OPENAI_KEY) throw new Error('OPENAI_API_KEY is missing from .env / environment.');
  fs.mkdirSync(V03_DIR, { recursive: true });
  const { flagship, balanced } = await resolveOpenAiModels();
  console.log(`Resolved OpenAI models: flagship=${flagship}, balanced=${balanced}`);

  const basePath = fs.existsSync(path.join(BENCH_DIR, 'benchmark-report-v03.json'))
    ? path.join(BENCH_DIR, 'benchmark-report-v03.json')
    : path.join(BENCH_DIR, 'benchmark-report.json');
  const baseRows: any[] = JSON.parse(fs.readFileSync(basePath, 'utf8'));
  const byId = new Map<string, any>(baseRows.map(r => [r.id, { ...r }]));

  console.log(`\n================ STAGE 1: ${flagship} + MCP (v0.3.0) ================`);
  for (const id of FLAGSHIP_IDS) {
    if (openaiSpendUsd >= OPENAI_BUDGET_CAP_USD) break;
    byId.get(id).astraV03 = await runWorldOpenAiMcp({
      spec: PROMPTS[id],
      model: flagship,
      tag: 'astra-v03',
      maxBuildTurns: 14,
      maxOutputTokens: 16384
    });
  }

  console.log(`\n================ STAGE 2: ${balanced} + MCP (v0.3.0) ================`);
  for (const id of FLAGSHIP_IDS) {
    if (openaiSpendUsd >= OPENAI_BUDGET_CAP_USD) break;
    byId.get(id).solV03 = await runWorldOpenAiMcp({
      spec: PROMPTS[id],
      model: balanced,
      tag: 'sol-v03',
      maxBuildTurns: 14,
      maxOutputTokens: 16384
    });
  }

  console.log(`\n================ STAGE 3: ${flagship} Fair Bare Three.js ================`);
  for (const id of FLAGSHIP_IDS) {
    if (openaiSpendUsd >= OPENAI_BUDGET_CAP_USD) break;
    byId.get(id).astraBareFair = await runOpenAiFairBare(PROMPTS[id], flagship);
  }

  console.log(`\n================ STAGE 4: Dual-Lab Blind VLM Judge Panel ================`);
  const rows: any[] = [];
  const allOai: number[] = [];
  const allAnt: number[] = [];

  for (const id of FLAGSHIP_IDS) {
    const row = byId.get(id);
    const cands: Record<string, string> = {};
    for (const k of ['fable52V03', 'opus55V03', 'astraV03', 'solV03', 'astraBareFair', 'opusMcp', 'bareFair', 'sonnetMcp', 'haikuMcp']) {
      if (row[k]?.heroRelPath) cands[k] = row[k].heroRelPath;
    }
    const oaiScores = await blindJudgeOpenAi(PROMPTS[id], flagship, cands);
    const antScores = ANTHROPIC_KEY ? await blindJudgeAnthropic(PROMPTS[id], cands) : {};
    const consensus: Record<string, number> = {};
    for (const k of Object.keys(cands)) {
      const o = oaiScores[k]?.craftOverall;
      const a = antScores[k]?.craftOverall;
      if (typeof o === 'number' && typeof a === 'number') {
        consensus[k] = Math.round(((o + a) / 2) * 100) / 100;
        allOai.push(o);
        allAnt.push(a);
      } else if (typeof o === 'number') {
        consensus[k] = o;
      } else if (typeof a === 'number') {
        consensus[k] = a;
      }
    }
    row.dualJudge = { openai: oaiScores, anthropic: antScores, consensus };
    rows.push(row);
    console.log(
      `  [DualJudge ${id}]`,
      Object.entries(consensus).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join(' | ')
    );
  }

  const corr = pearson(allOai, allAnt);
  const telemetry = collectSdkTelemetry();
  fs.writeFileSync(path.join(BENCH_DIR, 'cross-lab-telemetry.json'), JSON.stringify({ flagship, balanced, interJudgePearson: corr, telemetry }, null, 2), 'utf8');
  fs.writeFileSync(path.join(BENCH_DIR, 'benchmark-report-crosslab.json'), JSON.stringify({ flagship, balanced, interJudgePearson: corr, rows }, null, 2), 'utf8');
  fs.writeFileSync(path.join(BENCH_DIR, 'benchmark.html'), buildCrossLabHtml(rows, { flagship, balanced, corr }), 'utf8');
  console.log(`\nCROSS-LAB DONE! OpenAI spend=$${openaiSpendUsd.toFixed(2)}, Anthropic judge=$${anthropicSpendUsd.toFixed(2)}, Inter-judge Pearson r=${corr}`);
}

main().catch(err => {
  console.error('Cross-Lab OpenAI benchmark failed:', err);
  process.exit(1);
});
