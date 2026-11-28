# Voxel Agentic Genesis

A high-craft, agent-native voxel studio built for multimodal AI agents and human co-creators.

![Kyoto Shirakawa Canal at Twilight — built autonomously by an AI agent via MCP](https://raw.githubusercontent.com/AAPOFoundation/voxel-agentic-genesis/main/docs/images/kyoto-canal.png)

## Why This Exists
Rather than restricting agents to rigid 20-color box stamping and ASCII feedback, `voxel-agentic-genesis` amplifies what frontier agents are best at (**procedural geometry, custom micro-props, and multimodal visual art direction**) while owning the hard infrastructure bare-agent scripts struggle with:

- **Sparse `16×16×16` chunked `Uint16` grid** (up to `512×512×256` worlds, up to 65,534 custom materials with `{ rgb, roughness, emissive, opacity, jitter, bevel }`, static architecture with zero unwanted gravity collapse).
- **Named layers + `CARVE` compositing + deterministic `node:vm` sandbox (`world_exec`)** with a rich **Voxel Craft SDK** (`prim`, `arch`, `flora`, `terrain`, `asset`, `micro`, `light`, `query`) so agents can surgically refine individual layers on Turn 10 without breaking the rest of the world.
- **3-Tier Multi-Scale GPU-Instanced Voxels (`ctx.micro`)**: hardware `gl.drawArraysInstanced` `0.5×` foliage and `0.25×` architectural filigree props alongside `1.0×` macro architecture, plus **up to 48 warm local point lights** (`ctx.light`).
- **4-Pass WebGL2 Studio Renderer**: greedy meshing with exact per-vertex voxel AO (with quad diagonal flipping), `3072×3072` 9-tap Poisson PCF soft shadows, **true alpha-blended translucent water/glass pass** with Schlick Fresnel sky reflections, depth-buffer 8-tap cross-scale contact SSAO, `4×4` sub-voxel grain & bevels, twilight/golden-hour sky dome, separable emissive bloom, ACES filmic tone mapping, subtle tilt-shift DOF, and Isometric + Perspective cameras.
- **Multimodal `world_look` Vision Loop & Interactive Co-Edit Pins**: returns real WebGL2 PNG renders via MCP `image` content blocks (live SSE offscreen FBO or warm headless system Chrome/Edge), plus **3D DDA click-to-pick** with a 3D selection wireframe, floating numbered pin badges, and **Follow Agent** camera mode so humans can drop coordinate-pinned instructions (`world_look { view: "pins" }`).
- **Zero-Dependency Production Exporters (`world_export` & CLI)**:
  - **`.glb` (glTF 2.0):** unified macro greedy mesh + deduplicated rotated/scaled micro-voxel instances with baked AO and `voxel_matte`, `voxel_emissive`, and `voxel_translucent` (`BLEND`) PBR materials.
  - **`.vox` (MagicaVoxel):** RIFF VOX v150 tight-cropped volume + RGBA palette.
  - **`.html` (Interactive Showcase):** single self-contained WebGL2 HTML file with shadows, bloom, SSAO, translucent water, and orbit controls embedded—zero external dependencies.

### Gallery — Autonomous `v0.3.0` Showcase (Claude Fable 5.2 via MCP)

| Spirit Bathhouse (`8.4/10`) | Medieval Harbor (`8.9/10`) | Mars Biodome (`8.5/10`) |
| :---: | :---: | :---: |
| ![Spirit Bathhouse](https://raw.githubusercontent.com/AAPOFoundation/voxel-agentic-genesis/main/docs/images/fable-ghibli-bathhouse.png) | ![Medieval Harbor](https://raw.githubusercontent.com/AAPOFoundation/voxel-agentic-genesis/main/docs/images/fable-medieval-harbor.png) | ![Mars Biodome](https://raw.githubusercontent.com/AAPOFoundation/voxel-agentic-genesis/main/docs/images/fable-mars-biodome.png) |

| Swiss Alpine Village (`8.9/10`) | Venetian Canal Bend (`8.5/10`) | The Shire — Bag End (`8.6/10`) |
| :---: | :---: | :---: |
| ![Swiss Alpine Village](https://raw.githubusercontent.com/AAPOFoundation/voxel-agentic-genesis/main/docs/images/fable-alpine-village.png) | ![Venetian Canal Bend](https://raw.githubusercontent.com/AAPOFoundation/voxel-agentic-genesis/main/docs/images/fable-venice-canal.png) | ![The Shire](https://raw.githubusercontent.com/AAPOFoundation/voxel-agentic-genesis/main/docs/images/fable-the-shire.png) |

### VoxelBench — 6-World Blind VLM Judge Scoreboard (Randomized A–G Evaluation)

Every contender below built the exact same 6 prompts + Turn-10 localized co-edit and was scored blindly in randomized order across 5 rubrics (*Architecture, Scale Consistency, Lighting, Prompt Fidelity, Craft Overall*):

| Contender | 6-World Mean | Avg Cost / World | Avg Micro-Props | `ghibli` | `harbor` | `mars` | `alpine` | `venice` | `shire` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Claude Fable 5.2 + MCP (`v0.3.0`)** | **8.63 / 10** | $3.60 | **296** | 8.4 | **8.9** | **8.5** | **8.9** | **8.5** | **8.6** |
| **Claude Opus 5.5 + MCP (`v0.3.0`)** | **7.65 / 10** | **$0.95** | 138 | **8.5** | 7.9 | 7.4 | 6.8 | 7.5 | 7.8 |
| Claude Opus 4.6 + MCP (`v0.1.0`) | 4.97 / 10 | $3.17 | 76 | 5.6 | 5.9 | 5.0 | 3.8 | 5.5 | 4.0 |
| Fair Bare Three.js *(Opus 4.6 + 16k tok + 2 debug turns)* | 4.62 / 10 | $1.08 | 0 | 6.0 | 4.3 | 6.4 | 1.0* | 7.0 | 3.0 |
| Claude Sonnet 4.6 + MCP (`v0.1.0`) | 4.37 / 10 | $2.67 | 30 | 4.8 | 4.8 | 4.6 | 5.3 | 3.5 | 3.2 |
| Claude Haiku 4.5 + MCP (`v0.1.0`) | 2.08 / 10 | $0.52 | 26 | 1.8 | 2.2 | 2.8 | 1.5 | 2.0 | 2.2 |

*\*Fair Bare Three.js crashed to a black render on `alpine-village` after the Turn-10 co-edit; MCP maintained 100% clean co-edit reliability and exports portable `.glb`, `.vox`, and offline `.html` files.*

### What's New in `v0.3.0` (Cross-Model Engine Audit)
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
```

---

## Connecting AI Agents via MCP

Exposes 7 tools: `world_open`, `world_exec`, `world_layer`, `world_scene`, `world_look`, `world_export`, `world_undo`.

### Local `stdio` MCP (Claude Desktop, Codex CLI, Cursor, Antigravity)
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
- **Interactive SDK Reference** ([docs/sdk.html](docs/sdk.html)): Searchable browser reference covering all 7 MCP tools and v0.2 universal helpers (`archSpan`, `fillWater`, `pitchedRoof`, `sakuraTree`, `oakTree`, `snowPine`, `palmTree`, `toroLantern`, `marketCanopy`).

## License
[Apache-2.0](LICENSE)
