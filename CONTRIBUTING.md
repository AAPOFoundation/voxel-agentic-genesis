# Contributing to Voxel Agentic Genesis

Thanks for your interest in contributing!

## Development Setup

Requirements: **Node.js >= 22**, **pnpm**, and a local Chrome, Chromium, or Edge binary (used by `playwright-core` for zero-download headless `world_look` PNG capture).

```sh
pnpm install
pnpm run build
pnpm test
```

## Architecture Overview

- `src/core/` — Sparse `16×16×16` `Uint16` chunk engine, dynamic material palette, `CARVE` layer compositing, deterministic JSONL replay & undo, lighting presets.
- `src/sdk/` — Sandboxed procedural SDK (`prim`, `arch`, `flora`, `terrain`, `asset`, `micro`, `light`, `query`).
- `src/mesh/` — Greedy voxel mesher with cross-chunk per-vertex AO, quad diagonal flipping, and translucent-aware face culling (`meshChunkSplit`).
- `src/export/` — Zero-dependency binary glTF 2.0 (`.glb`), MagicaVoxel (`.vox`), and self-contained interactive WebGL2 (`.html`) exporters.
- `src/mcp/` & `src/server/` — Dual-transport MCP server (`stdio` + Streamable HTTP `/mcp`), live SSE viewer server, and headless Chromium capturer.
- `viewer/` — Hardware-instanced 4-pass WebGL2 studio renderer, 3D DDA voxel picker, 3D selection wireframe, floating Co-Edit Pin badges, and Follow Agent camera.

## Pull Requests
- Keep relative TypeScript imports ending in `.js` (`NodeNext` module resolution).
- Run `pnpm run typecheck && pnpm run build && pnpm test` before opening a PR.
