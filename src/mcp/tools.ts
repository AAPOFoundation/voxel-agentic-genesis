import type { CameraSpec, SceneConfig } from '../core/types.js';
import { cameraMatrices, coverage, fitView, orbitEye, resolveCameraSpec } from '../core/camera.js';
import type { Session } from './session.js';
import type { World } from '../core/world.js';

export const SERVER_INSTRUCTIONS = [
  'voxel-agentic-genesis v0.5: layered procedural voxel studio. Axes: x right, y UP, z forward. World size is [w(x), d(z), h(y)].',
  'SCALE CONTRACT: 1 voxel ≈ 0.3 m (storey=8, door=3x6, lamp post=10). Use macro voxels for mass (terrain, walls, roofs, water) and ctx.micro (scale 0.125–0.5) for EVERY thin, curved, or repeated detail (0.5x foliage, 0.25x props/boats/vehicles, 0.125x cables/mullions/catenary string lights) — a finished diorama typically has 40+ micro-instances.',
  'LAYER CONTRACT: (1) Layers composite in ascending order; ctx.query sees only layers BELOW the current layer. Put terrain, hero structures, foliage, and props in separate layers (or use world_exec_batch to build multiple layers in one turn!). Use append:true in world_exec to patch an existing layer cleanly without rewriting it. (2) Never hardcode y: ground objects at ctx.query.groundY(x,z)+1, ctx.scatter(...), or ctx.micro.place(name, x, "ground", z, ...). (3) ctx.shared persists across layers for sharing canal splines, building footprints, and window anchors. (4) Materials are global; Math.random is seeded to ctx.rng. (5) console.log() and `return {...}` are echoed in world_exec; errors report exact line:col + source snippet.',
  'PLINTHS, CURVES & FILIGREE: Use ctx.terrain.plinth({ shape:"rounded"|"organic" }) for sculpted diorama islands instead of raw square slabs, ctx.prim.dome for hollow geodesic shells, ctx.prim.portal for round/gothic openings, ctx.arch.bridge for arbitrary-direction arched bridges, ctx.terrain.channel for non-leaking canals, and ctx.micro.catenary for 0.125x drooping string lights.',
  'GLASS vs WATER: For see-through glass domes/windows use opacity 0.15–0.28, surface:"glass", jitter:0, bevel:0, 1 voxel thick — and put visible content inside! For water/canals/rivers use opacity 0.55–0.70, surface:"water" over a dark seabed.',
  'LIGHTS & MOOD: Top 48 camera-relevant ctx.light point lights render per frame — pair 15–35 warm local lights with emissive voxels (1.2–2.2) for rich twilight/golden-hour depth. Use preset:"twilight" for dramatic glowing lantern scenes, set useSkyDome:true, and optionally set titleCard in world_scene.',
  'VISION LOOP: Build cleanly → read warnings/logs in world_exec → call world_look({ preset:"hero" }) (or views:["hero","top"]) and read the spatial coverage & lighting mood JSON → save your verified heroCamera in world_scene.'
].join(' ');

export const SDK_CHEATSHEET = `SDK inside world_exec (ctx) — options objects use EXACT keys below (NaN args throw; 0-voxel calls warn):
MATERIALS (global):
  ctx.mat(name, { rgb:'#rrggbb'|[r,g,b], roughness?:0..1, emissive?:0..4, opacity?:0..1, surface?:'water'|'glass', jitter?:0..0.2, bevel?:0..1 }) -> id
  Tip: glass => opacity:0.18..0.26, surface:'glass', jitter:0, bevel:0. water => opacity:0.58..0.68, surface:'water'.
RAW & SHARED:
  ctx.set(x,y,z,mat)  ctx.carve(x,y,z) [clears LOWER layers]  ctx.unset(x,y,z) [clears CURRENT layer to air]
  ctx.shared [persistent object shared across layers, e.g. ctx.shared.canalFrames = frames]
  console.log(...) & \`return { ... }\` are echoed in world_exec response!
QUERY (reads layers BELOW current layer):
  ctx.query.{ w, d, h, groundY(x,z) -> top solid y (-1 none; place on y+1), surface(x,z) -> {y,mat,layer}|null, get(x,y,z) -> matName|null, isAir(x,y,z), bounds(layer?) }
PRIMITIVES (ctx.prim):
  box(x1,y1,z1,x2,y2,z2,mat)  carveBox(x1,y1,z1,x2,y2,z2)  unsetBox(x1,y1,z1,x2,y2,z2)
  hollowBox(x1,y1,z1,x2,y2,z2,mat,{thickness?,openTop?,openBottom?})
  sphere(cx,cy,cz,r,mat)  ellipsoid(cx,cy,cz,rx,ry,rz,mat)  line(x1,y1,z1,x2,y2,z2,mat,radius?)
  cylinder(cx,y1,cz,r,height,mat,{axis?:'x'|'y'|'z', hollow?:number})
  extrude2D([[x,z],...],y1,y2,mat)  mirror(axis,at,x1,y1,z1,x2,y2,z2)
  dome({cx,y,cz,r,ry?,glassMat,ribMat?,baseRingMat?,ribs?:{geodesic:1|2|3|4}|{meridians,parallels},shell?:1,clearInside?,door?:{face,width,height}}) -> {interior,floorY,apex}
  portal({x,y,z,face:'+x'|'-x'|'+z'|'-z',shape:'round'|'arch'|'pointed'|'rect',width,height?,depth,frameMat?,frameWidth?,frameProud?:0|1,leafMat?,leafInset?,knobMat?,sillMat?}) -> {center,inner}
  revolve({cx,y,cz,profile:[[r,dy],...],mat,hollow?})
ARCH (ctx.arch):
  bridge({from:[x,z],to:[x,z],baseY?,width,rise,arches?:1,archShape?:'segmental'|'round'|'pointed',deck?:'steps'|'ramp'|'flat',mat,deckMat?,parapetMat?,parapetHeight?:2,lampEvery?}) -> {apex,lampPosts,frames}
  pitchedRoof({x1,z1,x2,z2,y,style:'gable'|'hip'|'pagoda',mat,ridgeMat?,gableWallMat?,snowCapMat?,pitch?,overhang?,eaveSweep?}) -> topY
  roof({x1,z1,x2,z2,y,style:'flat-parapet'|'gabled'|'hipped'|'corrugated'|'shed',mat,trimMat?,overhang?,pitch?,ridgeAxis?})
  recessedWindow({x,y,z,face,width,height,frameMat,glassMat,shutterMat?,sillMat?,wallThickness?})
  doorway({x,y,z,face,width,height,frameMat,doorMat,panelMat?,stepMat?})
  stairs({x,y,z,dir,steps,width,mat,solidBelow?,railingMat?,railingSide?})  column({cx,y,cz,height,radius?,mat,trimMat?})
  arch({cx,y,cz,axis:'x'|'z',span,height,thickness?,mat,carveInterior?})  chimney({x,y,z,height,mat,capMat?,width?})
  genre kits: barrelTileRoof, mediterraneanHouse, townhouse, templeRuin, windmill, bellTower, marketStall, pergola, streetLamp, lantern
TERRAIN (ctx.terrain):
  plinth({x1,z1,x2,z2,baseY?,height,shape?:'rounded'|'organic'|'octagonal',cornerRadius?,organicAmp?,topMat,sideMat,subMat?}) -> {cx,cz,topY}
  fbmHeightmap({x1,z1,x2,z2,baseY,amplitude,scale?,octaves?,fillMat,topMat?,slopeMat?})
  sculptHillside({x1,z1,x2,z2,heightFn:(x,z)=>y,fillMat,topMat,slopeMat?,waterY?,waterMat?,seabedMat?})
  terrace({cx,cz,rx,rz,y,wallMat,fillMat,topMat?,copingMat?,shape?:'rect'|'ellipse',carveAbove?})
  splineRoad({points:[[x,z]|[x,z,y],...],width,mat,cobbleAltMat?,borderMat?,wallMat?,carveAbove?}) -> frames[{x,y,z,tx,tz,nx,nz,dist}]
  channel({points:[[x,z],...],width,depth,waterMat,waterLevel?,bedMat,wallMat?,copingMat?,quayWidth?,quayMat?}) -> frames
  fillWater({x1,z1,x2,z2,waterY,waterMat})
SCATTER (ctx.scatter — terrain-safe by default, non-water, slope & clearance checked):
  ctx.scatter({ region:[x1,z1,x2,z2]|{cx,cz,r}|{frames,side:1|-1|0,offset:[min,max]}, spacing, count?, on?:[matNames], avoid?:[matNames], layers?, excludeLayers?, terrainOnly?:true, maxSlope?:3, clearance?:3, place:({x,y,z,i,rng})=>... }) -> {placed,rejected}
MICRO-VOXELS (ctx.micro — GPU-instanced, freely rotatable, scale 0.125..0.5, bottom-center pivot!):
  Define custom prop: const id = ctx.micro.define('rover', [16,24,12], m => { m.box(2,2,2,13,6,21,'body'); m.cylinder(...); });
  Place grounded:     ctx.micro.place(id, x, 'ground', z, { scale:0.25, yawDeg:35, paletteMap:{ body:'orange' } });
  Catenary cables:    ctx.micro.catenary({ from:[x0,y0,z0], to:[x1,y1,z1], sag?, wireMat, bulbMat?, bulbEvery?:3, scale?:0.125 }) -> {asset,bulbPositions}
  m supports: m.w, m.d, m.h, m.set, m.box, m.hollowBox, m.sphere, m.ellipsoid, m.cylinder, m.line (max 96³).
  Presets (call to register -> returns asset name, then ctx.micro.place(name, x, 'ground', z, {scale})):
    0.5x trees: cypressTree|oliveTree|oakTree(n,{trunkMat,leafMats,height?}), sakuraTree(n,{trunkMat,blossomMats}), snowPine(n,{trunkMat,needleMats,snowMat?}), palmTree(n,{trunkMat,frondMats}), bushCluster(n,{leafMats,flowerMats?})
    0.25x props: ornateStreetLamp|wallSconce(n,{postMat,glowMat}), toroLantern(n,{stoneMat,glowMat}), parkBench(n,{woodMat,ironMat}), splitRailFence(n,{woodMat}), flowerBox|pottedUrn(n,{potMat,leafMats,flowerMats}), marketCanopy(n,{woodMat,stripeA,stripeB}), louveredShutter(n,{mat}), clothingRack(n,{woodMat,garmentMats})
LIGHTS & NOISE:
  ctx.light(x,y,z,{ color:'#ffc878'|[r,g,b], intensity:0.1..8, radius:2..48 })  [top 48 camera-relevant render]
  ctx.rng() -> 0..1  ctx.noise2D(x,z) -> -1..1  ctx.fbm2D(x,z,oct?) -> -1..1  ctx.noise3D  ctx.fbm3D`;

function buildLookTelemetry(w: World, spec: CameraSpec) {
  const width = Math.max(128, Math.min(2048, Math.floor(spec.width ?? 800)));
  const height = Math.max(128, Math.min(2048, Math.floor(spec.height ?? 640)));
  const aspect = width / height;
  const layers = w.listLayers();
  const worldBounds = w.composite.bounds();
  const targetBounds = spec.layer
    ? (layers.find(l => l.name === spec.layer)?.bounds ?? worldBounds)
    : worldBounds;

  const effectiveSpec: CameraSpec =
    !spec.eye && !spec.layer && !spec.box && (!spec.preset || spec.preset === 'hero') && w.scene.heroCamera
      ? {
          ...spec,
          eye: w.scene.heroCamera.eye,
          target: w.scene.heroCamera.target,
          fov: spec.fov ?? w.scene.heroCamera.fov,
          projection: spec.projection ?? w.scene.heroCamera.projection
        }
      : spec;

  const cam = resolveCameraSpec(targetBounds, w.config.size, w.scene.projection, aspect, effectiveSpec, worldBounds);
  const { eye, viewProj } = cameraMatrices(cam, aspect);
  const contentCov = worldBounds ? coverage(viewProj, worldBounds) : { inFramePct: 0, screenAreaPct: 0, clipped: [] };
  const containFit = worldBounds ? fitView(worldBounds, cam.target, cam.yaw, cam.pitch, cam.fov, aspect, 1.08) : null;

  const layerCov = layers
    .filter(l => l.visible && l.bounds)
    .map(l => {
      const c = coverage(viewProj, l.bounds!);
      return {
        name: l.name,
        voxels: l.voxels,
        micro: l.microInstances ?? 0,
        lights: l.lights ?? 0,
        inFramePct: c.inFramePct,
        clipped: c.clipped
      };
    });

  const totalLights = layers.reduce((n, l) => n + (l.visible ? (l.lights ?? 0) : 0), 0);
  const totalMicro = layers.reduce((n, l) => n + (l.visible ? (l.microInstances ?? 0) : 0), 0);
  const warnings: string[] = [];

  if (worldBounds && contentCov.inFramePct < 80) {
    warnings.push(
      `CLIPPED: world content is ${contentCov.inFramePct}% in frame (clipped: ${contentCov.clipped.join(',')}); retry with fit:"contain" or distance≈${Math.round(containFit?.dist ?? cam.distance * 1.4)}.`
    );
  }
  for (const lc of layerCov) {
    if (lc.inFramePct < 70 && lc.clipped.length > 0) {
      warnings.push(`CLIPPED_LAYER: "${lc.name}" is ${lc.inFramePct}% in frame (${lc.clipped.join(',')}).`);
    }
  }
  if (totalLights > 48) {
    warnings.push(`LIGHTS: ${totalLights} active lights; top 48 near camera render (${totalLights - 48} culled).`);
  }
  const moodyPreset = w.scene.preset === 'twilight' || w.scene.preset === 'dusk' || w.scene.preset === 'golden-hour';
  if (moodyPreset && totalLights < 10 && w.composite.countSolid() > 30000) {
    warnings.push(
      `LOW_MOOD_CONTRAST: "${w.scene.preset}" scene has only ${totalLights} point lights — add 12–28 warm local ctx.light pools near windows, lanterns, and water (or try preset:"twilight") for stronger atmospheric depth.`
    );
  }
  const eyeSolid = !w.composite.isAir(Math.floor(eye[0]), Math.floor(eye[1]), Math.floor(eye[2]));
  if (eyeSolid) warnings.push('CAMERA: eye position is inside a solid voxel!');

  return {
    world: w.config.name,
    rev: w.rev,
    voxels: w.composite.countSolid(),
    microInstances: totalMicro,
    lights: { total: totalLights, rendered: Math.min(48, totalLights) },
    lighting: w.scene.preset,
    camera: {
      projection: cam.projection,
      fov: cam.fov,
      eye: eye.map(v => Math.round(v * 10) / 10),
      target: cam.target.map(v => Math.round(v * 10) / 10),
      distance: Math.round(cam.distance * 10) / 10,
      containDistance: containFit ? Math.round(containFit.dist * 10) / 10 : undefined
    },
    frame: contentCov,
    layers: layerCov,
    ...(warnings.length > 0 ? { warnings } : {})
  };
}

export const TOOL_DEFINITIONS = [
  {
    name: 'world_open',
    description:
      'Open or create a named voxel world (default size [64,64,48], max [512,512,256]). Returns viewer URL, layer list, and the full procedural SDK signature reference.',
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
          description: '[width(x), depth(z), height(y)], e.g. [168,152,88].'
        },
        seed: { type: 'integer', minimum: 0, maximum: 2147483647 },
        fresh: { type: 'boolean', description: 'Start clean (backs up any existing save).' },
        preset: { type: 'string', enum: ['cycladic-noon', 'mediterranean-gold', 'golden-hour', 'dusk', 'twilight', 'overcast'] }
      },
      additionalProperties: false
    }
  },
  {
    name: 'world_exec',
    description:
      'Execute a deterministic JavaScript builder script targeting a named layer. Receives `ctx` (global materials, primitives including dome/portal/revolve, arch including bridge/pitchedRoof, terrain including channel, scatter, micro-voxels with y:"ground", lights, ctx.shared, and lower-layer ctx.query). Echoes console.log(), return values, micro/light counts, lint warnings, and exact script line numbers on errors.',
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    },
    inputSchema: {
      type: 'object',
      properties: {
        layer: { type: 'string', description: 'Named layer, e.g. "terrain", "architecture", "foliage", "props".' },
        script: { type: 'string', description: 'JavaScript body receiving `ctx`.' },
        seed: { type: 'integer', description: 'Optional deterministic seed for this layer.' },
        order: { type: 'number', description: 'Optional numeric composite order (higher draws over lower).' },
        append: { type: 'boolean', description: 'If true and layer exists, append this patch to the existing layer script instead of replacing it.' }
      },
      required: ['layer', 'script'],
      additionalProperties: false
    }
  },
  {
    name: 'world_exec_batch',
    description:
      'Execute multiple named layer scripts sequentially in a single tool round-trip (great for building terrain + architecture + details cleanly with lower latency). Returns per-layer summaries, micro/light counts, and lint warnings.',
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    },
    inputSchema: {
      type: 'object',
      properties: {
        layers: {
          type: 'array',
          minItems: 1,
          maxItems: 8,
          items: {
            type: 'object',
            properties: {
              layer: { type: 'string' },
              script: { type: 'string' },
              seed: { type: 'integer' },
              order: { type: 'number' },
              append: { type: 'boolean' }
            },
            required: ['layer', 'script'],
            additionalProperties: false
          }
        }
      },
      required: ['layers'],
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
      'Configure lighting preset (including twilight), projection, sun angle/intensity/color, sky colors, fog, bloom, AO, exposure, or saved heroCamera. Returns scene config plus framing coverage telemetry when heroCamera is set.',
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    },
    inputSchema: {
      type: 'object',
      properties: {
        preset: { type: 'string', enum: ['cycladic-noon', 'mediterranean-gold', 'golden-hour', 'dusk', 'twilight', 'overcast'] },
        projection: { type: 'string', enum: ['isometric', 'perspective'] },
        sunAzimuth: { type: 'number' },
        sunElevation: { type: 'number' },
        sunIntensity: { type: 'number' },
        ambientIntensity: { type: 'number' },
        sunColor: { type: 'array', items: { type: 'integer' }, minItems: 3, maxItems: 3 },
        skyTop: { type: 'array', items: { type: 'integer' }, minItems: 3, maxItems: 3 },
        skyHorizon: { type: 'array', items: { type: 'integer' }, minItems: 3, maxItems: 3 },
        fogColor: { type: 'array', items: { type: 'integer' }, minItems: 3, maxItems: 3 },
        fogDensity: { type: 'number' },
        bloomStrength: { type: 'number' },
        aoStrength: { type: 'number' },
        exposure: { type: 'number' },
        useSkyDome: { type: 'boolean' },
        bgColor: { type: 'array', items: { type: 'integer' }, minItems: 3, maxItems: 3 },
        heroCamera: {
          type: 'object',
          description: 'Default hero camera saved with the world (used on viewer load, world_look preset:"hero", and exported .html).',
          properties: {
            eye: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
            target: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
            fov: { type: 'number' },
            projection: { type: 'string', enum: ['isometric', 'perspective'] }
          },
          required: ['eye', 'target'],
          additionalProperties: false
        },
        titleCard: {
          type: 'object',
          description: 'Optional editorial corner title overlay shown in viewer & exported .html (never alters .glb geometry).',
          properties: {
            title: { type: 'string' },
            subtitle: { type: 'string' }
          },
          required: ['title'],
          additionalProperties: false
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'world_look',
    description:
      'Render one or more WebGL2 PNGs (view="render", default) with exact spatial framing & clipping telemetry JSON, inspect heights/materials (view="query"), or read human co-edit pins (view="pins"). Pass views:["hero","top"] to inspect multiple angles in one turn.',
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
        clearPins: { type: 'boolean', description: 'For view="pins": clear pins after reading them.' },
        preset: {
          type: 'string',
          enum: ['hero', 'isometric', 'iso-back', 'iso-left', 'iso-right', 'street', 'top', 'closeup']
        },
        views: {
          type: 'array',
          items: { type: 'string', enum: ['hero', 'isometric', 'iso-back', 'iso-left', 'iso-right', 'street', 'top', 'closeup'] },
          maxItems: 4,
          description: 'Render multiple preset angles in one turn (e.g. ["hero", "top"]).'
        },
        projection: { type: 'string', enum: ['isometric', 'perspective'] },
        fov: { type: 'number', minimum: 15, maximum: 90, description: 'Vertical field of view in degrees (default 38).' },
        fit: { type: 'string', enum: ['none', 'contain'], description: 'Use "contain" with explicit eye/target to guarantee the whole world fits in frame.' },
        orthoMargin: { type: 'number', minimum: 1.0, maximum: 2.0 },
        layer: { type: 'string', description: 'Auto-frame this layer (includes micro-instances & lights).' },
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
          description: 'For view="query": [[x,z], ...] columns to report exact groundY & top surface material.'
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'world_export',
    description:
      'Export the active world to binary glTF 2.0 (.glb — macro greedy-meshed geometry + deduplicated instanced micro-voxels with per-material emissive & translucent opacity), MagicaVoxel (.vox), or a self-contained interactive WebGL2 showcase (.html).',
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
    name: 'world_record',
    description:
      'Record a 3D WebGL2 MP4 video directly from the active world (requires local ffmpeg). Supports "cinema" (daylight layer build -> live twilight reveal -> dramatic push-in), "timelapse" (layer build + orbit), "orbit" (seamless 360-degree loop), and "crane" (vertical floor-by-floor sweep, great for 9:16 towers).',
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    },
    inputSchema: {
      type: 'object',
      properties: {
        style: { type: 'string', enum: ['cinema', 'timelapse', 'orbit', 'crane'], default: 'cinema' },
        aspect: { type: 'string', enum: ['16:9', '9:16'], default: '16:9' },
        width: { type: 'integer', minimum: 256, maximum: 1920 },
        height: { type: 'integer', minimum: 256, maximum: 1920 },
        fps: { type: 'integer', minimum: 12, maximum: 60, default: 24 },
        durationSec: { type: 'number', minimum: 2, maximum: 30, default: 8 },
        dayPreset: { type: 'string', enum: ['cycladic-noon', 'mediterranean-gold', 'golden-hour', 'dusk', 'twilight', 'overcast'] },
        overlay: { type: 'boolean', default: false, description: 'Stamp a minimal top-left layer progress pill.' },
        path: { type: 'string', description: 'Optional output .mp4 path. Defaults to ~/.voxel-agentic-genesis/exports/<name>-<style>.mp4.' }
      },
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
        order: args.order !== undefined ? Number(args.order) : undefined,
        append: Boolean(args.append)
      });
      return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
    }

    if (name === 'world_exec_batch') {
      const list = Array.isArray(args.layers) ? (args.layers as Array<Record<string, unknown>>) : [];
      if (list.length === 0) throw new Error('world_exec_batch requires a non-empty layers array.');
      const results = [];
      for (const item of list) {
        results.push(
          session.execLayer({
            layer: String(item.layer ?? ''),
            script: String(item.script ?? ''),
            seed: item.seed !== undefined ? Number(item.seed) : undefined,
            order: item.order !== undefined ? Number(item.order) : undefined,
            append: Boolean(item.append)
          })
        );
      }
      return { content: [{ type: 'text', text: JSON.stringify({ count: results.length, results }, null, 2) }] };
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
        const info = w.listLayers().find(li => li.name === l.name);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                { name: l.name, order: l.order, seed: l.seed, visible: l.visible, bounds: info?.bounds ?? l.store.bounds(), script: l.script },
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
      const w = session.requireWorld();
      const extra =
        args.heroCamera !== undefined
          ? { heroTelemetry: buildLookTelemetry(w, { preset: 'hero', width: 1280, height: 720 }) }
          : {};
      return { content: [{ type: 'text', text: JSON.stringify({ scene, ...extra }, null, 2) }] };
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
        const samples = pts.map(([x, z]) => {
          const gy = w.composite.groundY(x, z);
          const id = gy >= 0 ? w.composite.get(x, gy, z) : 0;
          return { x, z, groundY: gy, material: id ? (w.materials.get(id)?.name ?? null) : null };
        });
        const info = {
          name: w.config.name,
          size: w.config.size,
          rev: w.rev,
          totalVoxels: w.composite.countSolid(),
          bounds: w.composite.bounds(),
          materials: w.materials.list().map(m => ({ name: m.name, opacity: m.opacity, emissive: m.emissive, surface: m.surface })),
          layers: w.listLayers(),
          samples
        };
        return { content: [{ type: 'text', text: JSON.stringify(info, null, 2) }] };
      }

      const viewsList = Array.isArray(args.views) && args.views.length > 0
        ? (args.views as CameraSpec['preset'][]).slice(0, 4)
        : [args.preset as CameraSpec['preset']];

      const outContent: ToolContent[] = [];
      for (const presetName of viewsList) {
        const spec: CameraSpec = {
          preset: presetName,
          projection: args.projection as CameraSpec['projection'],
          fov: args.fov !== undefined ? Number(args.fov) : undefined,
          fit: args.fit as CameraSpec['fit'],
          orthoMargin: args.orthoMargin !== undefined ? Number(args.orthoMargin) : undefined,
          layer: args.layer as string | undefined,
          box: args.box as CameraSpec['box'],
          eye: args.eye as CameraSpec['eye'],
          target: args.target as CameraSpec['target'],
          width: (args.width as number | undefined) ?? 800,
          height: (args.height as number | undefined) ?? 640
        };
        const png = await session.capturePng(spec);
        const telemetry = buildLookTelemetry(w, spec);
        outContent.push({ type: 'image', data: png.toString('base64'), mimeType: 'image/png' });
        outContent.push({ type: 'text', text: JSON.stringify(telemetry) });
      }
      return { content: outContent };
    }

    if (name === 'world_export') {
      const fmt = args.format === 'vox' ? 'vox' : args.format === 'html' ? 'html' : 'glb';
      const outPath = typeof args.path === 'string' && args.path.trim() ? args.path.trim() : undefined;
      const res = session.exportWorld(fmt, outPath);
      return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
    }

    if (name === 'world_record') {
      const style =
        args.style === 'timelapse' || args.style === 'orbit' || args.style === 'crane' ? args.style : 'cinema';
      const isVertical = args.aspect === '9:16';
      const width = args.width !== undefined ? Number(args.width) : isVertical ? 720 : 1280;
      const height = args.height !== undefined ? Number(args.height) : isVertical ? 1280 : 720;
      const res = await session.recordVideo({
        style,
        width,
        height,
        fps: args.fps !== undefined ? Number(args.fps) : 24,
        durationSec: args.durationSec !== undefined ? Number(args.durationSec) : style === 'cinema' ? 10 : 8,
        dayPreset: args.dayPreset as SceneConfig['preset'] | undefined,
        overlay: Boolean(args.overlay),
        outPath: typeof args.path === 'string' && args.path.trim() ? args.path.trim() : undefined
      });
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
