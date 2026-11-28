# v0.4.0 launch kit

Posting copy below uses the recorded **v0.3.0** Dual-Judged Cross-Lab Benchmark. The two v0.4.0 Codex worlds are feature demonstrations, not newly judged benchmark entries. Nothing in this kit has been posted or deployed.

## Show HN

**Title**

Show HN: A voxel studio for AI agents, with visual feedback and portable 3D exports

**Body**

I built Voxel Agentic Genesis, an open-source voxel studio that agents can operate through MCP. They write deterministic JavaScript into named layers, inspect real WebGL2 renders, and revise the scene. Humans can orbit the same world and leave coordinate-pinned co-edit instructions.

The engineering goal is to make iteration and asset reuse practical: seeded replay, layer edits and undo, a procedural geometry SDK, and exports to GLB, MagicaVoxel and self-contained HTML. v0.4.0 adds 0.125× cable and filigree geometry, sculpted island bases, batched layer execution, append patches, and framing/lighting diagnostics.

We compared six world briefs plus a localized Turn-10 edit across nine contenders. In the Dual-Judged Cross-Lab Benchmark, gpt-6.2-astra and Claude Opus 5.5 scored the renders independently in randomized blind order. Their scores had Pearson r = 0.985 across 54 pairs. That is agreement between two model judges on this set, not a human evaluation.

The strongest result was gpt-6.2-astra writing Bare Three.js: 8.99/10 at an average $1.14/world, with a 16k output budget and two debug turns. MCP did not win overall image quality. gpt-6.2-sol with MCP scored 8.13/10 at $0.23/world; gpt-6.2-astra with MCP scored 8.31 at $0.56/world. The tradeoff is lower recorded generation cost plus editable layers and portable 3D assets. These are v0.3 results, not a claim that v0.4 has surpassed the baseline.

One useful cross-model debugging result: Claude Fable 5.2 traced the opaque-looking Mars biodome to backface Fresnel, stacked transparency and glass being shaded like water or masonry. The resulting v0.3 renderer fixes improved visibility into existing scenes. The before/after images also use different framing, so they are a renderer comparison rather than a controlled shader-only ablation.

The new Venice and Mars showcases exercise the v0.4 features end to end. I would particularly welcome feedback on the export workflow, the visual feedback loop and how to make the benchmark more informative.

Code, setup and results: https://github.com/AAPOFoundation/voxel-agentic-genesis

## Five-post X thread

Post the five entries as a single reply chain. Lead with the native video so the first post stands alone for people who do not follow the account. Attach the media specified below; attachment notes and alt text are not part of the post. Keep the repository link in the last entry. No follower-count framing, hashtag pile or engagement bait.

### 1 of 5

```text
I built an open-source voxel studio that AI agents use through MCP: write a layer, inspect a render, revise it, export a 3D asset.

v0.4 adds thin drooping light cables, sculpted islands and batch edits. Here's what the studio can make.
```

**Attach:** `voxelbench/showcase_reel.mp4` (existing 23-second gallery reel; it predates the new v0.4 showcases).
**Video description:** A sequence of voxel worlds with architecture, water, vegetation and local lighting.
**Cover:** Use a recognizable world frame from the reel, without adding a claim that it is v0.4 footage.

### 2 of 5

```text
We tested 6 briefs + a localized edit. Two independent blind model judges agreed strongly: r = 0.985 across 54 pairs.

gpt-6.2-sol + MCP: 8.13/10 at $0.23/world.
These are v0.3 benchmark results, not human ratings or a new v0.4 score.
```

**Attach:** `voxelbench/v04-codex/launch/dual-judged-table.png`, the Dual-Judged table reproduced from `README.md`.
**Alt text:** Nine contenders scored by gpt-6.2-astra and Claude Opus 5.5. Bare Three.js leads at 8.99; Fable MCP scores 8.33, Astra MCP 8.31, and Sol MCP 8.13 at $0.23 per world. Pearson r is 0.985.

### 3 of 5

```text
Bare Three.js won overall: gpt-6.2-astra scored 8.99/10 at $1.14/world.

Astra + MCP scored 8.31 at $0.56. Sol + MCP cost $0.23. The MCP tradeoff: cheaper recorded runs, deterministic editable layers, and GLB/VOX/offline HTML exports.
```

**Attach:** `voxelbench/v04-codex/launch/dual-judged-table.png` again, so this post remains understandable when shared alone.
**Alt text:** Dual-judged benchmark table comparing image-quality scores and average recorded generation costs; all MCP frontier-model rows shown are v0.3.

### 4 of 5

```text
The Mars dome looked opaque. Claude Fable 5.2 traced backface Fresnel and glass/water shading problems; the v0.3 renderer fixes exposed the crops inside.

Before/after below. Framing also changed: this isn't a controlled shader-only ablation.
```

**Attach in order:** `voxelbench/worlds/mars-biodome/hero.png` (before), `voxelbench/audit/v03-rerender-mars-opus.png` (after).
**Alt text, before:** Original Mars biodome render: the pale dome obscures the interior, and the surrounding terrain is cropped.
**Alt text, after:** Rerender of the Mars world with the upgraded renderer: green interior crops are more visible and the terrain fits in frame.

### 5 of 5

```text
Two new v0.4 MCP builds: Rio d'Oro and Aster Station. Fine cables, 32/30 warm lights, glass crops, saved cameras and portable exports. Both fit fully in frame; neither has a new benchmark score.

Try it: https://github.com/AAPOFoundation/voxel-agentic-genesis
```

**Attach:** `voxelbench/v04-codex/venice/hero.png` and `voxelbench/v04-codex/mars/hero.png`.
**Alt text, Venice:** Three pastel Venetian palazzos around a turquoise canal, a white stepped bridge, two gondolas and a lit café with striped umbrellas.
**Alt text, Mars:** A transparent geodesic crop dome on layered red terrain, connected habitats, tilted solar panels, dish and six-wheeled rover on an R landing pad.

## GitHub Release

**Tag:** `v0.4.0`
**Title:** `v0.4.0 — Cross-lab ergonomics and 0.125× filigree`

Paste the following release body:

---

Voxel Agentic Genesis v0.4.0 improves the build–inspect–refine loop and adds finer exportable detail.

### New in v0.4.0

- **0.125× micro-voxels and `ctx.micro.catenary`:** drooping cables, festoon bulbs and architectural filigree, preserved in GLB exports.
- **`ctx.terrain.plinth`:** rounded, organic and octagonal diorama bases; atmospheric horizon silhouettes in the sky dome.
- **Eight MCP tools:** `world_exec_batch` builds up to eight layers sequentially in one call; `world_exec({append:true})` applies a patch while retaining the existing layer script.
- **Better diagnostics:** column-aware minified-script error snippets with `«HERE»`, `LOW_MOOD_CONTRAST` lighting guidance and `MICRO_OVERLAP` density warnings.
- **Safer placement:** terrain-aware scatter defaults help keep vegetation off rooftops.
- **`world_scene.titleCard`:** saved title/subtitle overlays in the viewer and standalone HTML without adding text geometry to GLB.

### Included from v0.3

Glass/water material separation, translucent depth handling, four-level bloom, camera-relevant top-48 lights, twilight lighting, explicit sun/ambient intensity, projected-corner framing and spatial telemetry. The SDK includes dome, portal, revolve, bridge, channel, scatter, ground-snapped micro placement, shared state, current-layer unset, and console/return echoing.

The glass fixes followed Claude Fable 5.2's cross-model shader audit of the opaque-looking Mars biodome.

### Benchmark context

The existing **v0.3.0** Dual-Judged Cross-Lab Benchmark covers six world briefs and a localized co-edit across nine contenders. Independent blind gpt-6.2-astra and Claude Opus 5.5 judge scores correlate at **r = 0.985** across 54 pairs.

| Contender | Consensus /10 | Average recorded cost/world |
| --- | ---: | ---: |
| gpt-6.2-astra Bare Three.js | 8.99 | $1.14 |
| Claude Fable 5.2 + MCP v0.3 | 8.33 | $3.60 |
| gpt-6.2-astra + MCP v0.3 | 8.31 | $0.56 |
| gpt-6.2-sol + MCP v0.3 | 8.13 | $0.23 |

Bare Three.js leads overall image quality in this evaluation. MCP provides deterministic layers, co-editing and portable GLB/VOX/HTML outputs at lower recorded cost for the GPT runs. These model-judge results do not establish a v0.4 score.

### v0.4 dogfood showcases

- **Rio d'Oro:** rounded plinth, stone-lined turquoise channel, stepped bridge, three palazzos, gondolas, café furniture, 0.125× festoon cables and 32 point lights.
- **Aster Station:** organic stratified terrain, geodesic glass dome with terraced crops, habitats, solar arrays, six-wheeled rover, dish, 0.125× cables and 30 point lights.

Both have saved hero cameras and 100% in-frame telemetry for the world and every layer at 1280×720. Local artifacts are in `voxelbench/v04-codex/{venice,mars}/`: `showcase.html`, `world.glb`, `hero.png`, `world.jsonl`, `build.json` and `telemetry.json`. These files live under the repository's existing ignored `voxelbench/` directory; attach the HTML, GLB and PNG files to the release when publishing.

### Validation

`pnpm run typecheck`, `pnpm run build` and `pnpm test` pass; 25 tests across 12 files.

Node.js 22+, pnpm and an installed Chrome/Chromium/Edge are required for local setup and headless captures. See the [README](https://github.com/AAPOFoundation/voxel-agentic-genesis#quick-start) and [SDK reference](https://github.com/AAPOFoundation/voxel-agentic-genesis/blob/main/docs/sdk.html).

---

## Cloudflare Pages deployment

This uses Cloudflare Pages as explicitly requested; no deployment has been performed. Authenticate Wrangler with your Cloudflare account first (`pnpm dlx wrangler@4 login`), and use or create a Direct Upload project named `voxelbench` with production branch `main`. Wrangler is run ephemerally; it is not added as a project dependency.

From the repository root, the following **single PowerShell command** stages `voxelbench/`, the SDK docs and importer files, then deploys them. Including `docs/` and `integrations/` preserves the gallery's existing relative links. It copies only public web/media artifacts, leaving build logs and hidden world state out of the upload.

```powershell
& { $launchStage = Join-Path ([IO.Path]::GetTempPath()) ('voxelbench-pages-' + [guid]::NewGuid().ToString('N')); $launchRoot = (Resolve-Path 'voxelbench').Path; New-Item -ItemType Directory -Path $launchStage | Out-Null; Get-ChildItem -LiteralPath $launchRoot -Recurse -File | Where-Object { $_.Extension -in '.html','.png','.jpg','.jpeg','.webp','.mp4','.glb','.vox','.css','.js' -and $_.FullName.Substring($launchRoot.Length + 1) -notmatch '[\\/]\.' } | ForEach-Object { $launchTarget = Join-Path $launchStage $_.FullName.Substring($launchRoot.Length + 1); New-Item -ItemType Directory -Force -Path (Split-Path -Parent $launchTarget) | Out-Null; Copy-Item -LiteralPath $_.FullName -Destination $launchTarget }; Copy-Item -LiteralPath 'docs','integrations' -Destination $launchStage -Recurse; pnpm dlx wrangler@4 pages deploy $launchStage --project-name voxelbench --branch main }
```

The command prints the deployment URL. The gallery is at `/`, the cross-lab results at `/benchmark.html`, and the new showcases at `/v04-codex/venice/showcase.html` and `/v04-codex/mars/showcase.html`. It leaves the uniquely named temporary staging directory available for inspection.

Cloudflare Pages currently limits individual assets to **25 MiB** and Free-plan sites to **20,000 files**. The local gallery's largest asset is about 19.2 MiB, and its file count is below that limit. Recheck if adding new media. See [Pages deploy command](https://developers.cloudflare.com/workers/wrangler/commands/pages/), [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) and [Pages limits](https://developers.cloudflare.com/pages/platform/limits/).

## Evidence and media provenance

- [README benchmark table](../README.md#voxelbench--dual-lab-blind-vlm-judge-scoreboard-r--0985), [raw cross-lab report](../voxelbench/benchmark-report-crosslab.json), and [telemetry](../voxelbench/cross-lab-telemetry.json).
- [Fable 5.2 graphics audit](../voxelbench/audit/fable-01-graphics-shaders.md); its source analysis should not be presented as a live visual test by that auditor.
- [Mars before](../voxelbench/worlds/mars-biodome/hero.png) and [Mars rerender](../voxelbench/audit/v03-rerender-mars-opus.png). Different camera framing; no isolated shader-only attribution.
- [Venice hero](../voxelbench/v04-codex/venice/hero.png), [Mars hero](../voxelbench/v04-codex/mars/hero.png), and [Dual-Judged table image](../voxelbench/v04-codex/launch/dual-judged-table.png).

