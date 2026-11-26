import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { World } from '../core/world.js';
import type { ExportResult } from './types.js';

function isBuiltViewerDir(dir: string): boolean {
  return fs.existsSync(path.join(dir, 'index.html')) && fs.existsSync(path.join(dir, 'assets'));
}

function resolveViewerDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, '../../viewer'),
    path.resolve(here, '../../../dist/viewer'),
    path.resolve(process.cwd(), 'dist/viewer')
  ];
  for (const c of candidates) {
    if (isBuiltViewerDir(c)) return c;
  }
  throw new Error('Built viewer bundle not found in dist/viewer. Run `pnpm run build` first.');
}

function escapeInlineScript(text: string): string {
  return text.replace(/<\/script/gi, '<\\/script');
}

/**
 * Export a self-contained, zero-dependency interactive WebGL2 `.html` showcase file.
 * Opens directly from disk (`file://`) or any static host (GitHub Pages, Netlify, S3)
 * with the full shadow/bloom/SSAO/translucent-water pipeline and orbit controls intact.
 */
export function exportHtml(world: World): ExportResult {
  const viewerDir = resolveViewerDir();
  const rawHtml = fs.readFileSync(path.join(viewerDir, 'index.html'), 'utf8');

  const cssMatch = rawHtml.match(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/i);
  const jsMatch = rawHtml.match(/<script[^>]*src="([^"]+)"[^>]*><\/script>/i);
  if (!jsMatch) {
    throw new Error('Could not locate viewer JS entry in dist/viewer/index.html.');
  }

  const cssRel = cssMatch ? cssMatch[1].replace(/^\/+/, '') : null;
  const cssCode = cssRel && fs.existsSync(path.join(viewerDir, cssRel))
    ? fs.readFileSync(path.join(viewerDir, cssRel), 'utf8')
    : '';
  const jsRel = jsMatch[1].replace(/^\/+/, '');
  const jsCode = fs.readFileSync(path.join(viewerDir, jsRel), 'utf8');

  const stateJson = escapeInlineScript(JSON.stringify(world.toWireState()));
  const titleSafe = world.config.name.replace(/[<>&"]/g, '');

  let html = rawHtml.replace(/<title>[^<]*<\/title>/i, () => `<title>${titleSafe} — Voxel Agentic Genesis</title>`);
  if (cssMatch) {
    html = html.replace(cssMatch[0], () => `<style>\n${cssCode}\n</style>`);
  }
  const injectedScripts = [
    `<script>window.__VAG_STATIC_STATE__ = ${stateJson};</script>`,
    `<script type="module">\n${escapeInlineScript(jsCode)}\n</script>`
  ].join('\n');
  html = html.replace(jsMatch[0], () => '');
  html = html.replace(/<\/body>/i, () => `${injectedScripts}\n</body>`);

  const bytes = new TextEncoder().encode(html);
  return {
    format: 'html',
    bytes,
    voxels: world.composite.countSolid()
  };
}
