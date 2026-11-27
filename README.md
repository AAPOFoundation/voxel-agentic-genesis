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

### Gallery

| Bellemont Street (Multi-Scale `1×` / `0.5×` / `0.25×`) | Santorini Villa (Isometric Cycladic Noon) |
| :---: | :---: |
| ![Bellemont Street Hero](https://raw.githubusercontent.com/AAPOFoundation/voxel-agentic-genesis/main/docs/images/bellemont-street.png) | ![Santorini Villa Isometric](https://raw.githubusercontent.com/AAPOFoundation/voxel-agentic-genesis/main/docs/images/santorini-iso.png) |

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
