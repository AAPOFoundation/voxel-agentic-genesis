import type { CameraSpec, SceneConfig } from '../core/types.js';
import type { Session } from './session.js';

export const SERVER_INSTRUCTIONS = [
  'voxel-agentic-genesis is a high-craft layered procedural voxel studio (x right, y up, z forward).',
  'Architecture is static by default (overhangs, eaves, pergolas, recessed windows, and hollow interiors never collapse).',
  'Build in 3-5 clean visual passes using named layers: (1) Terrain/plinth/stream & spline paths, (2) Architectural shells with varied heights/footprints, roofs, recessed windows/doors, stairs & balconies (avoid cloning identical boxes!), (3) Consistent 0.5x micro-voxel foliage (prefer ctx.micro.presets cypressTree/oliveTree/bushCluster or custom ctx.micro.define trees over blocky 1x ctx.flora in street/diorama views!), (4) 0.25x-0.3x micro-props + real ctx.light warm point lights.',
  'Enable useSkyDome: true for outdoor scenes (golden-hour, mediterranean-gold, dusk) and use opacity < 1 materials (e.g. 0.65) for see-through streams/pools/glass.',
  'Always call world_look (view="render") after major passes from a cinematic 3/4 or street-level perspective to inspect silhouette, proportions, AO crevices, and lighting, then refine individual layers cleanly without rebuilding the whole world.',
  'Check human co-edit pins dropped in the studio viewer via world_look (view="pins"), and export finished worlds to glTF 2.0 (.glb) or MagicaVoxel (.vox) via world_export.'
].join(' ');

export const SDK_CHEATSHEET = `SDK inside world_exec (ctx):
- ctx.mat(name, { rgb:'#rrggbb'|[r,g,b], roughness?:0..1, emissive?:0..4, opacity?:0..1 (use <0.95 for alpha-blended water/glass!), jitter?:0..0.15, bevel?:0..1 })
- ctx.set(x,y,z,mat), ctx.carve(x,y,z) [carves lower layers to air]
- ctx.query: { w, d, h, groundY(x,z), get(x,y,z), isAir(x,y,z), bounds(layer?) }
- ctx.prim: box, carveBox, hollowBox, sphere, ellipsoid, cylinder, line, extrude2D, mirror, archSpan (universal stone/timber bridges, viaducts & round openings!)
- ctx.arch: roof(flat-parapet|gabled|hipped|corrugated|shed), barrelTileRoof, pitchedRoof(gable|hip|pagoda + snowCapMat!), mediterraneanHouse(terrace-row|shopfront|full-villa — vary widths/stories/rooflines!), recessedWindow, doorway, stairs, pergola, arch, column, chimney, lantern, streetLamp, marketStall, townhouse, templeRuin, windmill, bellTower
- ctx.flora: cypress, broadleaf, pine, bush, pottedPlant, vine, hedge [1x macro foliage — use mainly for distant hills or vines; for street/diorama trees prefer 0.5x ctx.micro!]
- ctx.terrain: fbmHeightmap, sculptHillside, terrace, splineRoad (returns tangent/normal frames!), lavenderBed, fillWater (fills carved canals/coves/ponds cleanly without overwriting banks!)
- ctx.asset: define(name, fn), stamp(name, x, y, z, { rot, paletteMap })
- ctx.micro: define(name, [w,d,h], fn), place(name, x, y, z, { scale:0.25|0.5, yawDeg, paletteMap }), presets.{ cypressTree, oliveTree, bushCluster, sakuraTree, oakTree, snowPine, palmTree [use 0.5x!], ornateStreetLamp, wallSconce, louveredShutter, parkBench, clothingRack, flowerBox, pottedUrn, splitRailFence, toroLantern, marketCanopy [use 0.25x-0.3x!] }
- ctx.light(x, y, z, { color, intensity, radius }) [real warm local point lights — pair with emissive lamps/windows!]
- ctx.rng(), ctx.noise2D(x,z), ctx.fbm2D(x,z)`;

export const TOOL_DEFINITIONS = [
  {
    name: 'world_open',
    description:
      'Open or create a named voxel world (default size [64,64,48], max [512,512,256]). Returns viewer URL, layer list, and the procedural SDK reference.',
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    },
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Lowercase letters, digits, hyphens (1..48 chars).' },
        size: {
          type: 'array',
          items: { type: 'integer' },
          minItems: 3,
          maxItems: 3,
          description: '[width(x), depth(z), height(y)], e.g. [48,48,40] or [256,256,128].'
        },
        seed: { type: 'integer', minimum: 0, maximum: 2147483647 },
        fresh: { type: 'boolean', description: 'Start clean (backs up any existing save).' },
        preset: { type: 'string', enum: ['cycladic-noon', 'mediterranean-gold', 'golden-hour', 'dusk', 'overcast'] }
      },
      additionalProperties: false
    }
  },
  {
    name: 'world_exec',
    description:
      'Execute a deterministic JavaScript builder script targeting a named layer. Scripts use `ctx` (materials, primitives, arch, flora, terrain, reusable assets, micro-voxels, point lights, and read-only queries of lower layers). Re-running a layer replaces only that layer cleanly.',
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    },
    inputSchema: {
      type: 'object',
      properties: {
        layer: { type: 'string', description: 'Named layer, e.g. "courtyard", "villa-shell", "foliage".' },
        script: { type: 'string', description: 'JavaScript body receiving `ctx`.' },
        seed: { type: 'integer', description: 'Optional deterministic seed for this layer.' },
        order: { type: 'number', description: 'Optional numeric composite order (higher draws over lower).' }
      },
      required: ['layer', 'script'],
      additionalProperties: false
    }
  },
  {
    name: 'world_layer',
    description: 'List, inspect, show, hide, reorder, or delete named layers without rewriting scripts.',
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false
    },
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'inspect', 'show', 'hide', 'delete', 'reorder'] },
        layer: { type: 'string' },
        order: { type: 'number' }
      },
      required: ['action'],
      additionalProperties: false
    }
  },
  {
    name: 'world_scene',
    description:
      'Configure lighting preset, projection (isometric/perspective), sun angle, fog, bloom, AO strength, or backdrop color.',
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    },
    inputSchema: {
      type: 'object',
      properties: {
        preset: { type: 'string', enum: ['cycladic-noon', 'mediterranean-gold', 'golden-hour', 'dusk', 'overcast'] },
        projection: { type: 'string', enum: ['isometric', 'perspective'] },
        sunAzimuth: { type: 'number' },
        sunElevation: { type: 'number' },
        fogDensity: { type: 'number' },
        bloomStrength: { type: 'number' },
        aoStrength: { type: 'number' },
        exposure: { type: 'number' },
        useSkyDome: { type: 'boolean' },
        bgColor: { type: 'array', items: { type: 'integer' }, minItems: 3, maxItems: 3 },
        heroCamera: {
          type: 'object',
          description: 'Default hero camera saved with the world (used on viewer load, Fit, and exported .html).',
          properties: {
            eye: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
            target: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
            fov: { type: 'number' },
            projection: { type: 'string', enum: ['isometric', 'perspective'] }
          },
          required: ['eye', 'target'],
          additionalProperties: false
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'world_look',
    description:
      'Visually render the world as a real WebGL2 PNG (view="render", default) for art direction & critique, inspect exact spatial stats/heights (view="query"), or read human co-edit pins dropped in the studio viewer (view="pins").',
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    },
    inputSchema: {
      type: 'object',
      properties: {
        view: { type: 'string', enum: ['render', 'query', 'pins'], default: 'render' },
        clearPins: {
          type: 'boolean',
          description: 'For view="pins": clear pins after reading them.'
        },
        preset: {
          type: 'string',
          enum: ['hero', 'isometric', 'iso-back', 'iso-left', 'iso-right', 'street', 'top', 'closeup']
        },
        projection: { type: 'string', enum: ['isometric', 'perspective'] },
        layer: { type: 'string', description: 'Auto-frame this layer.' },
        box: {
          type: 'array',
          items: { type: 'number' },
          minItems: 6,
          maxItems: 6,
          description: '[x1,y1,z1,x2,y2,z2] region to frame.'
        },
        eye: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
        target: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
        width: { type: 'integer', minimum: 128, maximum: 2048 },
        height: { type: 'integer', minimum: 128, maximum: 2048 },
        samplePoints: {
          type: 'array',
          items: { type: 'array', items: { type: 'integer' }, minItems: 2, maxItems: 2 },
          description: 'For view="query": [[x,z], ...] columns to report exact groundY.'
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'world_export',
    description:
      'Export the active world to binary glTF 2.0 (.glb — macro greedy-meshed geometry + deduplicated instanced micro-voxels with baked AO, emissive & translucent materials), MagicaVoxel (.vox — macro voxel grid + palette), or a self-contained interactive WebGL2 showcase (.html).',
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    },
    inputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['glb', 'vox', 'html'], default: 'glb' },
        path: { type: 'string', description: 'Optional output file path. Defaults to ~/.voxel-agentic-genesis/exports/<name>.<format>.' }
      },
      required: ['format'],
      additionalProperties: false
    }
  },
  {
    name: 'world_undo',
    description: 'Undo the last 1 to 20 build/layer/scene revisions cleanly.',
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false
    },
    inputSchema: {
      type: 'object',
      properties: {
        steps: { type: 'integer', minimum: 1, maximum: 20, default: 1 }
      },
      additionalProperties: false
    }
  }
] as const;

export type ToolContent =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mimeType: 'image/png' };

export async function dispatchTool(
  session: Session,
  name: string,
  args: Record<string, unknown> = {}
): Promise<{ content: ToolContent[]; isError?: boolean }> {
  try {
    if (name === 'world_open') {
      const { viewerUrl, world, reopened } = await session.openWorld({
        name: args.name as string | undefined,
        size: args.size as [number, number, number] | undefined,
        seed: args.seed as number | undefined,
        fresh: Boolean(args.fresh),
        scene: args.preset ? { preset: args.preset as SceneConfig['preset'] } : undefined
      });
      const summary = [
        `${reopened ? 'Reopened' : 'Opened'} "${world.config.name}" size=${JSON.stringify(world.config.size)} seed=${world.config.seed} rev=${world.rev}`,
        `viewer: ${viewerUrl}`,
        `layers: ${world.listLayers().map(l => `${l.name}(${l.voxels})`).join(', ') || 'none'}`,
        '',
        SDK_CHEATSHEET
      ].join('\n');
      return { content: [{ type: 'text', text: summary }] };
    }

    if (name === 'world_exec') {
      const res = session.execLayer({
        layer: String(args.layer ?? ''),
        script: String(args.script ?? ''),
        seed: args.seed !== undefined ? Number(args.seed) : undefined,
        order: args.order !== undefined ? Number(args.order) : undefined
      });
      return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
    }

    if (name === 'world_layer') {
      const w = session.requireWorld();
      const action = String(args.action);
      if (action === 'list') {
        return { content: [{ type: 'text', text: JSON.stringify(w.listLayers(), null, 2) }] };
      }
      if (action === 'inspect') {
        const l = w.getLayer(String(args.layer ?? ''));
        if (!l) throw new Error(`Unknown layer "${args.layer}".`);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                { name: l.name, order: l.order, seed: l.seed, visible: l.visible, bounds: l.store.bounds(), script: l.script },
                null,
                2
              )
            }
          ]
        };
      }
      const res = session.mutateLayer(
        action as 'show' | 'hide' | 'delete' | 'reorder',
        String(args.layer ?? ''),
        args.order !== undefined ? Number(args.order) : undefined
      );
      return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
    }

    if (name === 'world_scene') {
      const scene = session.updateScene(args as Partial<SceneConfig>);
      return { content: [{ type: 'text', text: JSON.stringify(scene, null, 2) }] };
    }

    if (name === 'world_look') {
      const w = session.requireWorld();
      const view = (args.view as string | undefined) ?? 'render';
      if (view === 'pins') {
        const pins = session.listPins();
        if (args.clearPins) session.clearPins();
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  world: w.config.name,
                  rev: w.rev,
                  count: pins.length,
                  cleared: Boolean(args.clearPins),
                  pins
                },
                null,
                2
              )
            }
          ]
        };
      }
      if (view === 'query') {
        const pts = (args.samplePoints as [number, number][] | undefined) ?? [];
        const samples = pts.map(([x, z]) => ({ x, z, groundY: w.composite.groundY(x, z) }));
        const info = {
          name: w.config.name,
          size: w.config.size,
          rev: w.rev,
          totalVoxels: w.composite.countSolid(),
          bounds: w.composite.bounds(),
          materials: w.materials.list().map(m => m.name),
          layers: w.listLayers(),
          samples
        };
        return { content: [{ type: 'text', text: JSON.stringify(info, null, 2) }] };
      }

      const spec: CameraSpec = {
        preset: args.preset as CameraSpec['preset'],
        projection: args.projection as CameraSpec['projection'],
        layer: args.layer as string | undefined,
        box: args.box as CameraSpec['box'],
        eye: args.eye as CameraSpec['eye'],
        target: args.target as CameraSpec['target'],
        width: (args.width as number | undefined) ?? 800,
        height: (args.height as number | undefined) ?? 640
      };
      const png = await session.capturePng(spec);
      return {
        content: [
          { type: 'image', data: png.toString('base64'), mimeType: 'image/png' },
          {
            type: 'text',
            text: `Rendered ${w.config.name} rev=${w.rev} (${w.composite.countSolid()} voxels, preset=${spec.preset ?? w.scene.projection}, lighting=${w.scene.preset})`
          }
        ]
      };
    }

    if (name === 'world_export') {
      const fmt = args.format === 'vox' ? 'vox' : args.format === 'html' ? 'html' : 'glb';
      const outPath = typeof args.path === 'string' && args.path.trim() ? args.path.trim() : undefined;
      const res = session.exportWorld(fmt, outPath);
      return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
    }

    if (name === 'world_undo') {
      const next = session.undo(Number(args.steps ?? 1));
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              ok: true,
              rev: next.rev,
              totalVoxels: next.composite.countSolid(),
              layers: next.listLayers()
            })
          }
        ]
      };
    }

    throw new Error(`Unknown tool "${name}".`);
  } catch (err) {
    return {
      isError: true,
      content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }]
    };
  }
}
