#!/usr/bin/env node
/**
 * VoxelBench v0.3.0 Ablation & Frontier Benchmark:
 *   - Stage A (Ablation): Re-run claude-sonnet-4-6 on v0.3.0 across the 6 flagship worlds
 *                         (direct apples-to-apples comparison vs Sonnet 4.6 on v0.1.0!)
 *   - Stage B (Opus 5.5): Run claude-opus-5-5 on v0.3.0 across the 6 flagship worlds
 *   - Stage C (Fable 5.2): Run claude-fable-5-2 (streaming, max_tokens=32000) on v0.3.0 across the 6 flagship worlds
 *   - Stage D (Blind Judge): Re-score all 7 contenders blindly with randomized labels
 *                            (Fable 5.2 v0.3, Opus 5.5 v0.3, Sonnet 4.6 v0.3, Opus 4.6 v0.1, Sonnet 4.6 v0.1, Haiku 4.5 v0.1, Fair Bare Three.js)
 *   - Regenerates voxelbench/benchmark-report-v03.json + interactive voxelbench/benchmark.html
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CameraSpec } from '../src/core/types.js';
import { Session } from '../src/mcp/session.js';
import { dispatchTool, SERVER_INSTRUCTIONS, TOOL_DEFINITIONS } from '../src/mcp/tools.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const parentDir = path.resolve(__dirname, '..');
const REPO_ROOT = path.basename(parentDir) === 'dist' ? path.resolve(parentDir, '..') : parentDir;
const BENCH_DIR = path.join(REPO_ROOT, 'voxelbench');
const V03_DIR = path.join(BENCH_DIR, 'v03');

const BUDGET_CAP_USD = 75.0;
let totalSpendUsd = 0;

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

const RATES: Record<string, { in: number; out: number; cw: number; cr: number }> = {
  'claude-fable-5-2': { in: 8, out: 40, cw: 10, cr: 0.2 },
  'claude-opus-5-5': { in: 5, out: 25, cw: 6.25, cr: 0.5 },
  'claude-sonnet-4-6': { in: 3, out: 15, cw: 3.75, cr: 0.3 },
};

function loadApiKey(): string {
  const raw = fs.readFileSync(path.join(REPO_ROOT, '.env'), 'utf8');
  const m = raw.match(/^ANTHROPIC_API_KEY=(.+)$/m);
  if (!m) throw new Error('ANTHROPIC_API_KEY missing in .env');
  return m[1].trim();
}
const API_KEY = loadApiKey();

function estimateCost(model: string, usage: Record<string, number> | undefined): number {
  const r = RATES[model] ?? { in: 5, out: 25, cw: 6.25, cr: 0.5 };
  const inp = usage?.input_tokens ?? 0;
  const out = usage?.output_tokens ?? 0;
  const cw = usage?.cache_creation_input_tokens ?? 0;
  const cr = usage?.cache_read_input_tokens ?? 0;
  return (inp * r.in + out * r.out + cw * r.cw + cr * r.cr) / 1_000_000;
}

/**
 * Streaming Messages API client that preserves exact thinking/text/tool_use content blocks
 * (required by 5th-gen cryptographic thinking signatures on Fable 5.2 and Opus 5.5!).
 */
async function callAnthropicStream(body: Record<string, unknown>, label: string): Promise<{
  content: any[];
  stop_reason: string;
  usage: Record<string, number>;
  costUsd: number;
}> {
  if (totalSpendUsd >= BUDGET_CAP_USD) {
    throw new Error(`Budget cap $${BUDGET_CAP_USD} reached ($${totalSpendUsd.toFixed(2)})`);
  }
  const model = String(body.model);
  let lastErr: unknown;

  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': API_KEY,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({ ...body, stream: true }),
      });

      if (!res.ok || !res.body) {
        const errText = await res.text().catch(() => '');
        if (res.status === 429 || res.status === 529 || res.status >= 500) {
          const waitMs = 4000 * attempt;
          console.log(`  [${label}] HTTP ${res.status}, retrying in ${waitMs}ms...`);
          await new Promise(r => setTimeout(r, waitMs));
          lastErr = new Error(`HTTP ${res.status}: ${errText.slice(0, 400)}`);
          continue;
        }
        throw new Error(`HTTP ${res.status}: ${errText.slice(0, 800)}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      const blocks: any[] = [];
      const toolJsonBufs = new Map<number, string>();
      let stopReason = 'end_turn';
      const usage: Record<string, number> = {};

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          let ev: any;
          try {
            ev = JSON.parse(payload);
          } catch {
            continue;
          }
          if (ev.type === 'message_start' && ev.message?.usage) {
            Object.assign(usage, ev.message.usage);
          } else if (ev.type === 'content_block_start') {
            const idx = ev.index as number;
            const cb = { ...ev.content_block };
            if (cb.type === 'tool_use') {
              cb.input = {};
              toolJsonBufs.set(idx, '');
            }
            blocks[idx] = cb;
          } else if (ev.type === 'content_block_delta') {
            const idx = ev.index as number;
            const cb = blocks[idx];
            if (!cb) continue;
            if (ev.delta?.type === 'text_delta') {
              cb.text = (cb.text ?? '') + (ev.delta.text ?? '');
            } else if (ev.delta?.type === 'thinking_delta') {
              cb.thinking = (cb.thinking ?? '') + (ev.delta.thinking ?? '');
            } else if (ev.delta?.type === 'signature_delta') {
              cb.signature = (cb.signature ?? '') + (ev.delta.signature ?? '');
            } else if (ev.delta?.type === 'input_json_delta') {
              toolJsonBufs.set(idx, (toolJsonBufs.get(idx) ?? '') + (ev.delta.partial_json ?? ''));
            }
          } else if (ev.type === 'content_block_stop') {
            const idx = ev.index as number;
            const cb = blocks[idx];
            if (cb && cb.type === 'tool_use') {
              const raw = toolJsonBufs.get(idx) ?? '';
              if (raw.trim()) {
                try {
                  cb.input = JSON.parse(raw);
                } catch {
                  cb.input = {};
                }
              }
            }
          } else if (ev.type === 'message_delta') {
            if (ev.delta?.stop_reason) stopReason = ev.delta.stop_reason;
            if (ev.usage) Object.assign(usage, ev.usage);
          } else if (ev.type === 'error') {
            throw new Error(`Stream error: ${JSON.stringify(ev.error)}`);
          }
        }
      }

      const costUsd = estimateCost(model, usage);
      totalSpendUsd += costUsd;
      console.log(
        `  [${label}] ${model} | stop=${stopReason} | in=${usage.input_tokens ?? 0} cw=${usage.cache_creation_input_tokens ?? 0} cr=${usage.cache_read_input_tokens ?? 0} out=${usage.output_tokens ?? 0} | $${costUsd.toFixed(3)} (total $${totalSpendUsd.toFixed(2)})`
      );
      return { content: blocks.filter(Boolean), stop_reason: stopReason, usage, costUsd };
    } catch (err) {
      lastErr = err;
      if (attempt < 4) {
        await new Promise(r => setTimeout(r, 3000 * attempt));
      }
    }
  }
  throw lastErr;
}

interface V03RunResult {
  model: string;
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
}

const ANTHROPIC_TOOLS = TOOL_DEFINITIONS.map((t, idx) => ({
  name: t.name,
  description: t.description,
  input_schema: t.inputSchema,
  ...(idx === TOOL_DEFINITIONS.length - 1 ? { cache_control: { type: 'ephemeral' } } : {})
}));

async function runWorldOnV03(opts: {
  spec: BenchPrompt;
  model: string;
  tag: string;
  maxBuildTurns: number;
  maxTokens: number;
}): Promise<V03RunResult> {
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
  let turns = 0;
  let coEditOk = false;

  const systemPrompt = [
    SERVER_INSTRUCTIONS,
    'You are building a showcase-grade voxel diorama autonomously for VoxelBench v0.3.',
    'WORKFLOW: Build incrementally in 4-5 fast focused layers (terrain/water -> hero architecture -> secondary details -> 0.5x micro-foliage -> 0.25x micro-props & warm ctx.light). Never try to cram everything into one giant script; get terrain + hero structure rendered by turn 4 so you can inspect & refine!',
    'Always read warnings & frame coverage JSON returned by world_exec and world_look. Fix any CLIPPED layers or warnings before finishing, set useSkyDome: true, and save a verified front heroCamera via world_scene.'
  ].join('\n');

  const messages: any[] = [
    {
      role: 'user',
      content: `Open a fresh world named "${opts.spec.id}" (fresh: true, size ${JSON.stringify(opts.spec.size)}, preset "${opts.spec.preset}"). ${opts.spec.prompt} Keep each layer script focused and concise, visually verify with world_look({ preset: "hero" }), ensure 100% of key landmarks are cleanly in frame, and save your best front heroCamera in world_scene before finishing.`
    }
  ];

  // Attach ephemeral cache_control ONLY to the latest user message without mutating earlier messages
  const buildCachedMessages = (msgs: any[]) =>
    msgs.map((m, idx) => {
      if (idx !== msgs.length - 1) return m;
      if (typeof m.content === 'string') {
        return { role: m.role, content: [{ type: 'text', text: m.content, cache_control: { type: 'ephemeral' } }] };
      }
      const cloned = m.content.map((b: any) => ({ ...b }));
      if (cloned.length > 0) cloned[cloned.length - 1].cache_control = { type: 'ephemeral' };
      return { role: m.role, content: cloned };
    });

  try {
    console.log(`\n>>> [${opts.tag}] ${opts.model} building ${opts.spec.id} on v0.3.0...`);
    for (let t = 1; t <= opts.maxBuildTurns && totalSpendUsd < BUDGET_CAP_USD; t++) {
      turns++;
      const resp = await callAnthropicStream(
        {
          model: opts.model,
          max_tokens: opts.maxTokens,
          system: [{ type: 'text', text: systemPrompt, cache_control: { type: 'ephemeral' } }],
          tools: ANTHROPIC_TOOLS,
          messages: buildCachedMessages(messages),
        },
        `${opts.tag}-${opts.spec.id}-T${t}`
      );
      localCost += resp.costUsd;
      messages.push({ role: 'assistant', content: resp.content });

      const toolUses = resp.content.filter((b: any) => b.type === 'tool_use');
      if (toolUses.length === 0) break;

      const results: any[] = [];
      for (const tu of toolUses) {
        const res = await dispatchTool(session, String(tu.name), (tu.input ?? {}) as Record<string, unknown>);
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

    // Co-Edit Pin pass
    if (session.world && totalSpendUsd < BUDGET_CAP_USD) {
      const w = session.world;
      const b = w.composite.bounds();
      if (b) {
        const px = Math.round((b.minX + b.maxX) * 0.5);
        const pz = Math.round((b.minZ + b.maxZ) * 0.5);
        const py = Math.max(b.minY, w.composite.groundY(px, pz));
        session.addPin({ pos: [px, py, pz], normal: [0, 1, 0], note: opts.spec.coEditNote });
        messages.push({
          role: 'user',
          content: 'A human co-creator dropped a Co-Edit Pin. Call world_look(view="pins", clearPins: true), apply that exact localized edit cleanly in a new layer, verify with world_look({ preset: "hero" }) so nothing is clipped, and ensure your best front heroCamera is saved in world_scene.'
        });
        for (let ct = 1; ct <= 4 && totalSpendUsd < BUDGET_CAP_USD; ct++) {
          turns++;
          const resp = await callAnthropicStream(
            {
              model: opts.model,
              max_tokens: opts.maxTokens,
              system: [{ type: 'text', text: systemPrompt, cache_control: { type: 'ephemeral' } }],
              tools: ANTHROPIC_TOOLS,
              messages: buildCachedMessages(messages),
            },
            `${opts.tag}-${opts.spec.id}-CoEdit${ct}`
          );
          localCost += resp.costUsd;
          messages.push({ role: 'assistant', content: resp.content });
          const toolUses = resp.content.filter((b: any) => b.type === 'tool_use');
          if (toolUses.length === 0) {
            coEditOk = true;
            break;
          }
          const results: any[] = [];
          for (const tu of toolUses) {
            const res = await dispatchTool(session, String(tu.name), (tu.input ?? {}) as Record<string, unknown>);
            if (tu.name === 'world_exec' && !res.isError) coEditOk = true;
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
      }
    }

    const w = session.requireWorld();
    const heroPng = await session.capturePng({ preset: 'hero', width: 1280, height: 720 });
    fs.writeFileSync(path.join(outDir, 'hero.png'), heroPng);

    const htmlExp = session.exportWorld('html', path.join(outDir, 'showcase.html'));
    const glbExp = session.exportWorld('glb', path.join(outDir, 'world.glb'));
    const layers = w.listLayers();

    const result: V03RunResult = {
      model: opts.model,
      engineVersion: '0.3.0',
      voxels: w.composite.countSolid(),
      layers: layers.length,
      microInstances: layers.reduce((s, l) => s + (l.microInstances ?? 0), 0),
      lights: layers.reduce((s, l) => s + (l.lights ?? 0), 0),
      turns,
      buildSeconds: Math.round((performance.now() - t0) / 100) / 10,
      costUsd: Math.round(localCost * 1000) / 1000,
      coEditOk,
      htmlBytes: htmlExp.bytes,
      glbBytes: glbExp.bytes,
      heroRelPath: `v03/${opts.spec.id}/${opts.tag}/hero.png`,
      showcaseRelPath: `v03/${opts.spec.id}/${opts.tag}/showcase.html`
    };
    fs.writeFileSync(metaPath, JSON.stringify(result, null, 2), 'utf8');
    console.log(
      `  [${opts.tag}/${opts.spec.id}] DONE: ${result.voxels.toLocaleString()} vox, ${result.microInstances} micro, ${result.lights} lights, $${result.costUsd}`
    );
    return result;
  } finally {
    await session.close();
  }
}

interface JudgeScore {
  architecture: number;
  scaleConsistency: number;
  lighting: number;
  promptFidelity: number;
  craftOverall: number;
  notes: string;
}

async function blindJudgeAll(
  spec: BenchPrompt,
  candidates: Record<string, string>
): Promise<Record<string, JudgeScore>> {
  const keys = Object.keys(candidates).filter(k => fs.existsSync(path.join(BENCH_DIR, candidates[k])));
  // Deterministic shuffle by world id so blind order is unbiased & reproducible
  const shuffled = [...keys].sort((a, b) => {
    const ha = [...(spec.id + a)].reduce((s, c) => (s * 31 + c.charCodeAt(0)) | 0, 7);
    const hb = [...(spec.id + b)].reduce((s, c) => (s * 31 + c.charCodeAt(0)) | 0, 7);
    return ha - hb;
  });
  const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const labelToKey: Record<string, string> = {};
  const content: any[] = [
    {
      type: 'text',
      text: `You are a strict blind 3D art-direction & spatial-craft judge. Below are ${shuffled.length} anonymized renders of the SAME 3D world prompt + co-edit request.

PROMPT: ${spec.prompt}
CO-EDIT REQUEST: ${spec.coEditNote}

Score EACH candidate from 1.0 to 10.0 on 5 rubrics (be strict, consistent, and discriminate clearly between genuine architectural/lighting excellence vs blurry/cropped/opaque/broken renders):
- architecture (silhouette, roofs, arches, geodesic ribs, structural craft)
- scaleConsistency (no mixel noise, grounded trees/props, coherent proportions)
- lighting (atmosphere, warm point-light illumination, bloom balance, glass/water clarity)
- promptFidelity (how many requested landmarks + co-edit are clearly visible and well-framed)
- craftOverall (holistic showcase quality)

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

  const resp = await callAnthropicStream(
    {
      model: 'claude-opus-5-5',
      max_tokens: 8192,
      messages: [{ role: 'user', content }],
    },
    `BlindJudge-${spec.id}`
  );
  const text = resp.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('\n');
  let parsed: Record<string, JudgeScore> | null = null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidatesJson: string[] = [];
  if (fenced) candidatesJson.push(fenced[1].trim());
  // Walk balanced top-level {...} blocks
  let depth = 0;
  let start = -1;
  let inStr = false;
  let esc = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0 && start >= 0) {
        candidatesJson.push(text.slice(start, i + 1));
        start = -1;
      }
    }
  }
  for (const raw of candidatesJson) {
    try {
      const obj = JSON.parse(raw);
      if (obj && typeof obj === 'object' && ('A' in obj || 'B' in obj)) {
        parsed = obj as Record<string, JudgeScore>;
        break;
      }
    } catch {
      // try next candidate
    }
  }
  if (!parsed) throw new Error(`Judge failed to return valid JSON for ${spec.id}: ${text.slice(0, 300)}`);
  const out: Record<string, JudgeScore> = {};
  for (const [L, score] of Object.entries(parsed)) {
    const key = labelToKey[L];
    if (key) out[key] = score;
  }
  return out;
}

function buildHtmlReport(rows: any[]): string {
  const contenders: Array<{ key: string; label: string; color: string }> = [
    { key: 'fable52V03', label: 'Fable 5.2 + MCP (v0.3)', color: '#a855f7' },
    { key: 'opus55V03', label: 'Opus 5.5 + MCP (v0.3)', color: '#f59e0b' },
    { key: 'sonnet46V03', label: 'Sonnet 4.6 + MCP (v0.3)', color: '#10b981' },
    { key: 'sonnetMcp', label: 'Sonnet 4.6 + MCP (v0.1)', color: '#34d399' },
    { key: 'opusMcp', label: 'Opus 4.6 + MCP (v0.1)', color: '#fbbf24' },
    { key: 'bareFair', label: 'Fair Bare Three.js (Opus + 2 debug)', color: '#38bdf8' },
    { key: 'haikuMcp', label: 'Haiku 4.5 + MCP (v0.1)', color: '#94a3b8' },
  ];

  const stats = contenders.map(c => {
    const vals = rows.map(r => r.v03JudgeScores?.[c.key]?.craftOverall).filter((n): n is number => typeof n === 'number');
    const mean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    const costs = rows.map(r => r[c.key]?.costUsd).filter((n): n is number => typeof n === 'number');
    const avgCost = costs.length ? costs.reduce((a, b) => a + b, 0) / costs.length : 0;
    return { ...c, mean, avgCost, count: vals.length };
  }).filter(s => s.count > 0);

  const summaryCards = stats
    .map(
      s => `<div class="stat-card" style="border-top: 3px solid ${s.color}">
        <div class="stat-label">${s.label}</div>
        <div class="stat-val">${s.mean.toFixed(2)}<span>/10</span></div>
        <div class="stat-sub">Avg \$${s.avgCost.toFixed(2)}/world · ${s.count} worlds</div>
      </div>`
    )
    .join('\n');

  const worldSections = rows
    .map(r => {
      const cards = contenders
        .filter(c => r[c.key] && r.v03JudgeScores?.[c.key])
        .map(c => {
          const run = r[c.key];
          const sc = r.v03JudgeScores[c.key];
          const link = run.showcaseRelPath ?? run.htmlRelPath;
          return `<article class="wcard" style="border-top: 3px solid ${c.color}">
            <img src="./${run.heroRelPath}" loading="lazy" alt="${c.label} ${r.id}" />
            <div class="wbody">
              <div class="whead"><strong>${c.label}</strong><span class="score">${sc.craftOverall.toFixed(1)}/10</span></div>
              <div class="rubrics">Arch ${sc.architecture} · Scale ${sc.scaleConsistency} · Light ${sc.lighting} · Fidelity ${sc.promptFidelity}</div>
              <div class="meta">${run.voxels ? `${run.voxels.toLocaleString()} vox · ${run.microInstances ?? 0} micro · ` : ''}\$${(run.costUsd ?? 0).toFixed(2)} · <a href="./${link}" target="_blank">Open 3D →</a></div>
              <p class="notes">${String(sc.notes || '').replace(/</g, '&lt;')}</p>
            </div>
          </article>`;
        })
        .join('\n');
      return `<section class="world-sec">
        <h2>${r.title} <span class="genre">${r.genre}</span></h2>
        <div class="wgrid">${cards}</div>
      </section>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>VoxelBench v0.3 — Cross-Model Ablation &amp; Frontier Benchmark</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif; background: #0b0f17; color: #f3f4f6; }
    header { max-width: 1400px; margin: 0 auto; padding: 36px 24px 18px; }
    h1 { margin: 0 0 8px; font-size: 32px; }
    .sub { color: #9ca3af; max-width: 900px; line-height: 1.55; margin: 0 0 18px; }
    .nav { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 22px; }
    .btn { text-decoration: none; font-size: 13px; font-weight: 600; padding: 8px 14px; border-radius: 8px; background: #1e293b; color: #f8fafc; border: 1px solid #334155; }
    .btn.primary { background: #f59e0b; color: #111827; border-color: #f59e0b; }
    .stats-grid { max-width: 1400px; margin: 0 auto; padding: 0 24px 24px; display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 14px; }
    .stat-card { background: #131a26; border: 1px solid #243044; border-radius: 12px; padding: 16px; }
    .stat-label { font-size: 12px; color: #cbd5e1; font-weight: 600; margin-bottom: 6px; }
    .stat-val { font-size: 30px; font-weight: 800; font-variant-numeric: tabular-nums; }
    .stat-val span { font-size: 14px; color: #94a3b8; font-weight: 500; }
    .stat-sub { font-size: 12px; color: #94a3b8; margin-top: 4px; }
    main { max-width: 1400px; margin: 0 auto; padding: 8px 24px 60px; }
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
    <h1>VoxelBench v0.3 — Cross-Model Ablation &amp; Frontier Benchmark</h1>
    <p class="sub">Direct apples-to-apples evaluation of <strong>v0.3.0</strong> (upgraded via Claude Fable 5.2 + Opus 5.5 adversarial audits: depth-peel translucent glass, 4-mip bloom, projected-corner camera framing, spatial telemetry &amp; universal curves/bridge/channel/scatter SDK) vs. <strong>v0.1.0</strong> and <strong>Steel-Manned Bare Three.js</strong>. Every image below was scored blindly in randomized order by Claude Opus 5.5 Vision.</p>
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
  fs.mkdirSync(V03_DIR, { recursive: true });
  const baseReport: any[] = JSON.parse(fs.readFileSync(path.join(BENCH_DIR, 'benchmark-report.json'), 'utf8'));
  const byId = new Map<string, any>(baseReport.map(r => [r.id, { ...r }]));

  // Stage A: Apples-to-apples Ablation (Sonnet 4.6 on v0.3.0)
  console.log('\n================ STAGE A: Sonnet 4.6 on v0.3.0 (Ablation) ================');
  for (const id of FLAGSHIP_IDS) {
    if (totalSpendUsd >= BUDGET_CAP_USD) break;
    const res = await runWorldOnV03({
      spec: PROMPTS[id],
      model: 'claude-sonnet-4-6',
      tag: 'sonnet46-v03',
      maxBuildTurns: 14,
      maxTokens: 8192,
    });
    byId.get(id).sonnet46V03 = res;
  }

  // Stage B: Opus 5.5 on v0.3.0
  console.log('\n================ STAGE B: Opus 5.5 on v0.3.0 ================');
  for (const id of FLAGSHIP_IDS) {
    if (totalSpendUsd >= BUDGET_CAP_USD) break;
    const res = await runWorldOnV03({
      spec: PROMPTS[id],
      model: 'claude-opus-5-5',
      tag: 'opus55-v03',
      maxBuildTurns: 14,
      maxTokens: 16384,
    });
    byId.get(id).opus55V03 = res;
  }

  // Stage C: Fable 5.2 on v0.3.0
  console.log('\n================ STAGE C: Fable 5.2 on v0.3.0 ================');
  for (const id of FLAGSHIP_IDS) {
    if (totalSpendUsd >= BUDGET_CAP_USD) break;
    const res = await runWorldOnV03({
      spec: PROMPTS[id],
      model: 'claude-fable-5-2',
      tag: 'fable52-v03',
      maxBuildTurns: 12,
      maxTokens: 32000,
    });
    byId.get(id).fable52V03 = res;
  }

  // Stage D: Unified Blind Opus 5.5 VLM Judge across ALL 7 contenders!
  console.log('\n================ STAGE D: Unified Blind Opus 5.5 VLM Judge ================');
  const rows: any[] = [];
  for (const id of FLAGSHIP_IDS) {
    const row = byId.get(id);
    const candidates: Record<string, string> = {
      opusMcp: row.opusMcp.heroRelPath,
      sonnetMcp: row.sonnetMcp.heroRelPath,
      haikuMcp: row.haikuMcp.heroRelPath,
      bareFair: row.bareFair.heroRelPath,
    };
    if (row.sonnet46V03) candidates.sonnet46V03 = row.sonnet46V03.heroRelPath;
    if (row.opus55V03) candidates.opus55V03 = row.opus55V03.heroRelPath;
    if (row.fable52V03) candidates.fable52V03 = row.fable52V03.heroRelPath;

    row.v03JudgeScores = await blindJudgeAll(PROMPTS[id], candidates);
    rows.push(row);
    console.log(
      `  [Judge ${id}]`,
      Object.entries(row.v03JudgeScores)
        .map(([k, v]: [string, any]) => `${k}=${v.craftOverall}`)
        .join(' | ')
    );
  }

  fs.writeFileSync(path.join(BENCH_DIR, 'benchmark-report-v03.json'), JSON.stringify(rows, null, 2), 'utf8');
  fs.writeFileSync(path.join(BENCH_DIR, 'benchmark.html'), buildHtmlReport(rows), 'utf8');
  console.log(`\nALL DONE! Total Stage A-D spend: $${totalSpendUsd.toFixed(2)}`);
}

main().catch(err => {
  console.error('VoxelBench v0.3 failed:', err);
  process.exit(1);
});
