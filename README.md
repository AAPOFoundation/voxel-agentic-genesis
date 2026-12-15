# Voxel Agentic Genesis

[![CI](https://github.com/AAPOFoundation/voxel-agentic-genesis/actions/workflows/ci.yml/badge.svg)](https://github.com/AAPOFoundation/voxel-agentic-genesis/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/AAPOFoundation/voxel-agentic-genesis)](https://github.com/AAPOFoundation/voxel-agentic-genesis/releases)

A high-craft, agent-native 3D voxel architectural studio built for multimodal AI agents (**Claude, Codex, Grok, Cursor**) and human co-creators — with real WebGL2 visual self-critique, built-in 3D cinema MP4 recording, and portable `.glb` / `.vox` / `.html` exports.

> **[▶ Orbit 13+ Live Autonomous 3D Worlds in Your Browser (Zero Install)](https://voxelbench.pages.dev/)** · **[★ NEW 10-Floor Kowloon Cutaway](https://voxelbench.pages.dev/v04-arch/kowloon-10f/codex/showcase)** · **[9-Contender Benchmark](https://voxelbench.pages.dev/benchmark)** · **[Interactive SDK Reference](https://voxelbench.pages.dev/sdk)**

![Ten Floors of Kowloon — Open-Front Dollhouse Architectural Section built autonomously over MCP v0.5.0](https://raw.githubusercontent.com/AAPOFoundation/voxel-agentic-genesis/main/docs/images/v05-kowloon-10f.png)

![3 Frontier Labs — Claude Fable 5.2 vs. gpt-6-astra (Codex) vs. Grok 4.7 on Fallingwater & Kowloon Sky-Well](https://raw.githubusercontent.com/AAPOFoundation/voxel-agentic-genesis/main/docs/images/3-lab-showdown.png)

![Six Iconic Architectural Studies built autonomously via MCP](https://raw.githubusercontent.com/AAPOFoundation/voxel-agentic-genesis/main/docs/images/fable-6-architecture-grid.png)

## Why This Exists
Rather than restricting agents to rigid 20-color box stamping and ASCII feedback, `voxel-agentic-genesis` amplifies what frontier agents are best at (**procedural geometry, custom micro-props, and multimodal visual art direction**) while owning the hard infrastructure bare-agent scripts struggle with:

- **Sparse `16×16×16` chunked `Uint16` grid** (up to `512×512×256` worlds, up to 65,534 custom materials with `{ rgb, roughness, emissive, opacity, jitter, bevel }`, static architecture with zero unwanted gravity collapse).
- **Named layers + `CARVE` compositing + deterministic `node:vm` sandbox (`world_exec`)** with a rich **Voxel Craft SDK** (`prim`, `arch`, `flora`, `terrain`, `asset`, `micro`, `light`, `query`) so agents can surgically refine individual layers on Turn 10 without breaking the rest of the world.
- **3-Tier Multi-Scale GPU-Instanced Voxels (`ctx.micro`)**: hardware `gl.drawArraysInstanced` `0.5×` foliage and `0.25×` architectural filigree props alongside `1.0×` macro architecture, plus **up to 48 warm local point lights** (`ctx.light`).
- **5-Pass WebGL2 Studio Renderer**: greedy meshing with exact per-vertex voxel AO (with quad diagonal flipping), `3072×3072` 9-tap Poisson PCF soft shadows, **true alpha-blended translucent water/glass pass** with Schlick Fresnel sky reflections and point-light specular water shimmer, depth-buffer 8-tap cross-scale contact SSAO, `4×4` sub-voxel grain & bevels, twilight/golden-hour sky dome with Mie sun-halo, separable emissive bloom, ACES filmic tone mapping, luminance-guided **FXAA anti-aliasing**, and Isometric + Perspective cameras with **Auto-Orbit Turntable**.
- **Multimodal `world_look` Vision Loop & Interactive Co-Edit Pins**: returns real WebGL2 PNG renders via MCP `image` content blocks (live SSE offscreen FBO or warm headless system Chrome/Edge), plus **3D DDA click-to-pick** with a 3D selection wireframe, floating numbered pin badges, and **Follow Agent** camera mode so humans can drop coordinate-pinned instructions (`world_look { view: "pins" }`).
- **Zero-Dependency Production Exporters (`world_export` & CLI)**:
  - **`.glb` (glTF 2.0):** unified macro greedy mesh + deduplicated rotated/scaled micro-voxel instances with baked AO and `voxel_matte`, `voxel_emissive`, and `voxel_translucent` (`BLEND`) PBR materials.
  - **`.vox` (MagicaVoxel):** RIFF VOX v150 tight-cropped volume + RGBA palette.
  - **`.html` (Interactive Showcase):** single self-contained WebGL2 HTML file with shadows, bloom, SSAO, translucent water, and orbit controls embedded—zero external dependencies.

### Gallery — Cross-Lab Autonomous Showcase (Claude Fable 5.2, GPT-6.2 Astra & GPT-6.2 Sol via MCP)

| Spirit Bathhouse (`gpt-6.2-sol`, `$0.23`, `8.80/10`) | Medieval Harbor (`Fable 5.2`, `8.50/10`) | Mars Biodome (`gpt-6.2-astra`, `$0.50`, `8.60/10`) |
| :---: | :---: | :---: |
| ![Spirit Bathhouse](https://raw.githubusercontent.com/AAPOFoundation/voxel-agentic-genesis/main/docs/images/sol-ghibli-bathhouse.png) | ![Medieval Harbor](https://raw.githubusercontent.com/AAPOFoundation/voxel-agentic-genesis/main/docs/images/fable-medieval-harbor.png) | ![Mars Biodome](https://raw.githubusercontent.com/AAPOFoundation/voxel-agentic-genesis/main/docs/images/astra-mars-biodome.png) |

| Swiss Alpine Village (`Fable 5.2`, `8.45/10`) | Venetian Canal Bend (`Fable 5.2`, `7.85/10`) | The Shire — Bag End (`gpt-6.2-astra`, `$0.56`, `8.95/10`) |
| :---: | :---: | :---: |
| ![Swiss Alpine Village](https://raw.githubusercontent.com/AAPOFoundation/voxel-agentic-genesis/main/docs/images/fable-alpine-village.png) | ![Venetian Canal Bend](https://raw.githubusercontent.com/AAPOFoundation/voxel-agentic-genesis/main/docs/images/fable-venice-canal.png) | ![The Shire](https://raw.githubusercontent.com/AAPOFoundation/voxel-agentic-genesis/main/docs/images/astra-the-shire.png) |

### VoxelBench — Dual-Lab Blind VLM Judge Scoreboard (`r = 0.985`)

Every contender below built the exact same 6 flagship worlds + Turn-10 localized co-edit and was scored blindly in randomized order by **both `gpt-6.2-astra` and `claude-opus-5-5`** independently (inter-judge Pearson correlation **`r = 0.985`** across 54 blind pairs):

| Rank | Contender | Consensus | OpenAI Judge | Claude Judge | Arch | Scale | Light | Fidelity | Avg Cost | Avg Micro |
| :-: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | `gpt-6.2-astra` Fair Bare Three.js *(16k + 2 debug turns, webpage only)* | **8.99** | 9.32 | 8.67 | **8.93** | **8.63** | 8.00 | **8.94** | $1.14 | 0 |
| **2** | **Claude Fable 5.2 + MCP (`v0.3.0`)** | **8.33** | 8.55 | 8.12 | 8.33 | 7.86 | **8.28** | 8.49 | $3.60 | **296** |
| **3** | **`gpt-6.2-astra` + MCP (`v0.3.0`)** | **8.31** | 8.68 | 7.93 | 8.44 | 8.29 | 7.43 | 8.34 | **$0.56** | 222 |
| **4** | **`gpt-6.2-sol` + MCP (`v0.3.0`)** | **8.13** | 8.60 | 7.67 | 8.25 | 8.00 | 7.51 | 8.22 | **$0.23** | 200 |
| 5 | Claude Opus 5.5 + MCP (`v0.3.0`) | 7.31 | 7.55 | 7.07 | 7.46 | 7.32 | 7.36 | 7.35 | $0.95 | 138 |
| 6 | Claude Opus 4.6 + MCP (`v0.1.0`) | 4.17 | 4.23 | 4.12 | 4.21 | 4.52 | 4.89 | 4.09 | $3.17 | 76 |
| 7 | Opus 4.6 Fair Bare Three.js *(16k + 2 debug turns)* | 3.80 | 3.93 | 3.67 | 4.05 | 4.02 | 3.94 | 3.86 | $1.08 | 0 |
| 8 | Claude Sonnet 4.6 + MCP (`v0.1.0`) | 3.57 | 3.47 | 3.67 | 3.77 | 3.55 | 4.63 | 3.72 | $2.67 | 30 |
| 9 | Claude Haiku 4.5 + MCP (`v0.1.0`) | 1.83 | 1.77 | 1.88 | 1.85 | 2.07 | 2.93 | 1.77 | $0.52 | 26 |

*Unlike one-off Bare Three.js webpages, MCP runs cost **2×–5× less** (`$0.23–$0.56/world` on GPT-6.2), preserve deterministic layers + undo + 3D Co-Edit Pins, and export portable `.glb` (Blender/Godot), `.vox`, and offline `.html` assets.*

### What's New in `v0.5.0` (Cinema Engine, Compact `.glb` & Built-In Video Recorder)
- **Built-In 3D Video Recorder (`world_record` 9th MCP tool + CLI `record`):** Record 24–60fps H.264 `.mp4` videos directly from any world's deterministic layer stack via local `ffmpeg` — supporting **`cinema`** (daylight layer build → live twilight reveal → low-angle push-in), **`timelapse`** (layer build + orbit), **`orbit`** (seamless 360° loop), and **`crane`** (vertical floor-by-floor sweep, including `9:16` vertical aspect).
- **5-Pass WebGL2 Renderer with FXAA, Water Shimmer & Sun Halo:** Adds luminance-guided **FXAA anti-aliasing** (eliminates stair-stepping & crawl on `0.125×` catenary cables and glass mullions), **point-light specular water shimmer** (lanterns & neon reflect across canals and plunge pools), and warmer horizon **Mie sun-halo scattering**.
- **~50% Smaller Core glTF 2.0 (`.glb`) Exports:** Switches `src/export/glb.ts` to indexed vertex deduplication, `UNSIGNED_BYTE` normalized `COLOR_0`, and normalized `paletteMap` mesh sharing — cutting real-world `.glb` sizes by **46%–55%** (`positano-cliff` `25.2 MB → 11.8 MB`, `kowloon` `22.7 MB → 10.4 MB`, `fallingwater` `17.4 MB → 8.1 MB`) with zero extensions required.
- **Auto-Orbit Turntable in Viewer & `.html` Exports:** One-click smooth **Turntable** toggle in the live studio viewer and every standalone `.html` showcase (auto-pauses on drag).

### What's New in `v0.4.0` (Cross-Lab Behavioral & Filigree Upgrades)
Driven directly by our Cross-Lab telemetry comparing Anthropic (`Fable 5.2`, `Opus 5.5`, `Sonnet 4.6`) vs. OpenAI (`gpt-6.2-astra`, `gpt-6.2-sol`):
- **Sub-Voxel `0.125×` Filigree & `ctx.micro.catenary`:** GPU-instanced drooping string-light cables, festoon bulbs, and razor-thin architectural filigree — 100% `.glb` exportable.
- **Sculpted Island Plinths (`ctx.terrain.plinth`) & Distant Horizon Silhouettes:** 1-line `rounded` / `organic` / `octagonal` diorama bases + atmospheric horizon mountain ridges in the WebGL2 sky dome.
- **Editorial `titleCard` Overlay (`world_scene.titleCard`):** Clean corner title/subtitle display in the viewer & `.html` exports without polluting `.glb` geometry.
- **OpenAI-Friendly Ergonomics:** Column-aware `line:col ± 70 char` error relocation (`«HERE»`) for minified 1-line scripts, `world_exec_batch` for multi-layer single-turn execution, and `LOW_MOOD_CONTRAST` lighting coaching in `world_look`.
- **Claude-Friendly Guardrails:** Terrain-safe default `ctx.scatter` (prevents rooftop tree scatter), `MICRO_OVERLAP` scale/density linting, and `append: true` surgical patching in `world_exec`.

### Highlights from `v0.3.0` (Cross-Model Engine Audit)
Audited end-to-end by **Claude Fable 5.2** (full-repo + visual failure analysis) and **Claude Opus 5.5** (live first-time builder red-team):
- **Order-Independent Translucent Depth-Peel & Glass/Water Separation:** Fixes backface Fresnel opacity blowout on domes, separates `surface: 'glass'` vs `'water'`, removes masonry jitter/bevel from glass, and writes nearest depth so glass-over-sky never disappears.
- **4-Level Progressive Mip Bloom, Camera-Relevant Top-48 Lights & `twilight` Preset:** Replaces half-res blocky bloom with a `1/2 → 1/16` mip chain, switches to smooth windowed point-light attenuation, dynamically selects the 48 strongest lights near the camera, and fixes world-scaled shadow bias & contact SSAO.
- **Projected-Corner Camera Framing & `world_look` Spatial Telemetry:** Eliminates cropped rivers/landmarks with exact projected-corner `fitView()`, preserves `heroCamera` across preset changes, adds `views`, `fov`, and `fit: "contain"`, and returns per-layer in-frame coverage & clipping warnings alongside every PNG.
- **Universal `v0.3.0` SDK & Deterministic Sandbox:** Adds `ctx.prim.dome` (geodesic & ribbed), `ctx.prim.portal` (round/arch/pointed/rect), `ctx.prim.revolve`, `ctx.arch.bridge`, `ctx.terrain.channel`, `ctx.scatter`, `ctx.micro.place(..., 'ground', ...)`, `ctx.shared`, `ctx.unset`, `console.log()` + `return` echoing, script line-number errors, NaN/0-voxel guards, and seeded `Math.random = ctx.rng`.
- **Upgraded glTF 2.0 (`.glb`) Export:** Emits per-vertex `VEC4` translucent opacity and per-material `KHR_materials_emissive_strength` for true-hue glow in Blender & Godot.

---

## Quick Start

**Requirements:** Node.js `>= 22`, `pnpm`, and a local Chrome, Chromium, or Edge install (for headless `world_look` captures; or set `VOXEL_AGENTIC_BROWSER`).

```sh
pnpm install
pnpm run build
pnpm test
```

### Run the Live Studio Viewer
```sh
node dist/bin/voxel-agentic-genesis.js serve --world bellemont-street
```
Open `http://127.0.0.1:4848` to orbit, click any voxel to inspect/pin, switch lighting presets, or export `.glb` / `.vox` / `.html`.

### Render Benchmarks & Export via CLI
```sh
node dist/bin/voxel-agentic-genesis.js benchmark ./renders          # Santorini Villa
node dist/bin/voxel-agentic-genesis.js benchmark-town ./renders     # Mediterranean Hillside Town
node dist/bin/voxel-agentic-genesis.js benchmark-street ./renders   # Bellemont Street

node dist/bin/voxel-agentic-genesis.js export bellemont-street glb ./exports/bellemont-street.glb
node dist/bin/voxel-agentic-genesis.js export bellemont-street vox ./exports/bellemont-street.vox
node dist/bin/voxel-agentic-genesis.js export bellemont-street html ./exports/bellemont-street.html

# Record 3D cinema / timelapse / seamless 360° orbit / 9:16 crane MP4 videos (requires ffmpeg)
node dist/bin/voxel-agentic-genesis.js record bellemont-street --style cinema --duration 10 --out ./exports/bellemont-cinema.mp4
node dist/bin/voxel-agentic-genesis.js record bellemont-street --style orbit --aspect 9:16 --duration 8 --out ./exports/bellemont-loop.mp4
```

---

## Connecting AI Agents via MCP

Exposes **9 tools**: `world_open`, `world_exec`, `world_exec_batch`, `world_layer`, `world_scene`, `world_look`, `world_export`, `world_record`, `world_undo`.

### 1-Command CLI Registration (Claude Code, Codex CLI, Grok CLI)
```sh
# Claude Code
claude mcp add voxel-agentic-genesis -- node /path/to/voxel-agentic-genesis/dist/bin/voxel-agentic-genesis.js mcp

# OpenAI Codex CLI
codex mcp add voxel-agentic-genesis -- node /path/to/voxel-agentic-genesis/dist/bin/voxel-agentic-genesis.js mcp

# xAI Grok CLI
grok mcp add voxel-agentic-genesis -- node /path/to/voxel-agentic-genesis/dist/bin/voxel-agentic-genesis.js mcp
```

### JSON `stdio` MCP Config (Claude Desktop, Cursor, Antigravity)
```jsonc
{
  "mcpServers": {
    "voxel-agentic-genesis": {
      "command": "node",
      "args": ["/path/to/voxel-agentic-genesis/dist/bin/voxel-agentic-genesis.js", "mcp"]
    }
  }
}
```
*(Or after publishing to npm: `"command": "npx", "args": ["-y", "voxel-agentic-genesis", "mcp"]`.)*

### Remote Streamable HTTP `/mcp` (ChatGPT Desktop / Web Connectors)
```sh
# Terminal 1: Start unified Streamable HTTP MCP + Live Studio Viewer
node dist/bin/voxel-agentic-genesis.js mcp-http --port 4848 --token your-secret-token

# Terminal 2: Expose privately over HTTPS
cloudflared tunnel --url http://127.0.0.1:4848
```
Paste `https://<your-tunnel-domain>/mcp` into your MCP Connector settings, and keep `http://127.0.0.1:4848` open in your browser (with **Follow Agent** enabled) to watch your agent build live and drop **Co-Edit Pins**.

> **Security Note:** `mcp-http` is designed for personal, single-user sessions. Always pass `--token` when tunneling over the internet and see [SECURITY.md](SECURITY.md) for the `node:vm` trust boundary.

## Companion Game Engine & 3D Importers (`integrations/`)
- **Blender 4.x Add-on** ([integrations/blender/voxel_agentic_importer.py](integrations/blender/voxel_agentic_importer.py)): One-click `.glb` import wiring linear `COLOR_0` baked-AO vertex colors, emissive bloom glow, translucent Fresnel water/glass alpha, and crisp flat shading.
- **Godot 4.x Post-Import Script** ([integrations/godot/voxel_agentic_import.gd](integrations/godot/voxel_agentic_import.gd)): Auto-enables linear vertex albedo, emissive glow energy, alpha transparency, and static trimesh collision on macro chunks.
- **Interactive SDK Reference** ([docs/sdk.html](docs/sdk.html)): Searchable browser reference covering all 9 MCP tools (`world_record` included) and the complete `v0.5` Voxel Craft SDK (`dome`, `portal`, `revolve`, `bridge`, `channel`, `plinth`, `catenary`, `archSpan`, `fillWater`, `pitchedRoof`, `scatter`, and 17 micro-presets).

## License
[Apache-2.0](LICENSE)
