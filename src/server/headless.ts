import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright-core';
import type { CameraSpec, WorldWireState } from '../core/types.js';

function isBuiltViewerDir(dir: string): boolean {
  const indexPath = path.join(dir, 'index.html');
  if (!fs.existsSync(indexPath)) return false;
  return fs.existsSync(path.join(dir, 'assets'));
}

function resolveViewerDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, '../../viewer'),        // when running from dist/src/server/
    path.resolve(here, '../../../dist/viewer'),// when running from src/server/ (vitest / tsx)
    path.resolve(process.cwd(), 'dist/viewer')
  ];
  for (const c of candidates) {
    if (isBuiltViewerDir(c)) return c;
  }
  throw new Error('Built viewer bundle not found in dist/viewer. Run `pnpm run build` first.');
}

function loadHeadlessParts(viewerDir: string): { html: string; jsCode: string } {
  const rawHtml = fs.readFileSync(path.join(viewerDir, 'index.html'), 'utf8');
  const scriptMatch = rawHtml.match(/<script[^>]*src="([^"]+)"[^>]*><\/script>/i);
  if (!scriptMatch) throw new Error('Could not locate viewer JS entry in dist/viewer/index.html.');
  const scriptRel = scriptMatch[1].replace(/^\/+/, '');
  const jsCode = fs.readFileSync(path.join(viewerDir, scriptRel), 'utf8');
  const html = rawHtml
    .replace(/<link[^>]*rel="stylesheet"[^>]*>/gi, '')
    .replace(scriptMatch[0], '');
  return { html, jsCode };
}

/**
 * Warm headless Chromium renderer using locally installed Chrome or Edge (zero browser download,
 * zero loopback network required). Runs the exact same WebGL2 pipeline for pixel-identical PNG captures.
 */
export class HeadlessCapturer {
  private browser: Browser | null = null;
  private page: Page | null = null;
  private loadedToken = '';
  private launching: Promise<Page> | null = null;

  private async launchBrowser(): Promise<Browser> {
    const args = [
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--disable-gpu-sandbox',
      '--no-sandbox'
    ];
    const customExec = process.env.VOXEL_AGENTIC_BROWSER;
    if (customExec && fs.existsSync(customExec)) {
      return await chromium.launch({ executablePath: customExec, headless: true, args });
    }
    for (const channel of ['chrome', 'msedge'] as const) {
      try {
        return await chromium.launch({ channel, headless: true, args });
      } catch {
        // Try next installed system channel
      }
    }
    for (const bin of [
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/google-chrome',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    ]) {
      if (fs.existsSync(bin)) {
        try {
          return await chromium.launch({ executablePath: bin, headless: true, args });
        } catch {
          // Try next path
        }
      }
    }
    try {
      return await chromium.launch({ headless: true, args });
    } catch (err) {
      throw new Error(
        `No Chrome/Chromium/Edge binary found for headless world_look capture. Install Google Chrome/Chromium/Edge, run \`npx playwright install chromium\`, or set VOXEL_AGENTIC_BROWSER=/path/to/chrome. (${err instanceof Error ? err.message : String(err)})`
      );
    }
  }

  private async ensurePage(): Promise<Page> {
    if (this.page && !this.page.isClosed()) {
      return this.page;
    }
    if (this.launching) return this.launching;

    this.launching = (async () => {
      if (!this.browser || !this.browser.isConnected()) {
        this.browser = await this.launchBrowser();
      }
      const page = await this.browser.newPage({ viewport: { width: 1024, height: 768 } });
      const errors: string[] = [];
      page.on('pageerror', err => errors.push(`pageerror: ${err.message}`));
      page.on('console', msg => {
        if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
      });

      const { html, jsCode } = loadHeadlessParts(resolveViewerDir());
      await page.setContent(html, { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => {
        (window as unknown as { __VAG_HEADLESS__?: boolean }).__VAG_HEADLESS__ = true;
      });
      await page.addScriptTag({ content: jsCode, type: 'module' });

      try {
        await page.waitForFunction(
          () => (window as unknown as { __VAG_READY__?: boolean }).__VAG_READY__ === true,
          null,
          { timeout: 10000 }
        );
      } catch (err) {
        const detail = errors.length ? ` Browser errors: ${errors.join(' | ')}` : '';
        throw new Error(`${err instanceof Error ? err.message : String(err)}${detail}`);
      }

      this.page = page;
      this.loadedToken = '';
      this.launching = null;
      return page;
    })();

    return this.launching;
  }

  async capture(_viewerUrl: string, state: WorldWireState, spec?: CameraSpec): Promise<Buffer> {
    const page = await this.ensurePage();
    const token = `${state.config.name}:${state.config.seed}:${state.rev}:${state.totalVoxels}:${state.lights.length}:${state.microInstances.length}`;
    if (this.loadedToken !== token) {
      await page.evaluate(s => {
        (window as unknown as { __VAG_LOAD__: (st: WorldWireState) => void }).__VAG_LOAD__(s);
      }, state);
      this.loadedToken = token;
    }
    const dataUrl = await page.evaluate(sp => {
      return (window as unknown as { __VAG_CAPTURE__: (c?: CameraSpec) => string }).__VAG_CAPTURE__(sp);
    }, spec);
    const b64 = dataUrl.replace(/^data:image\/png;base64,/, '');
    return Buffer.from(b64, 'base64');
  }

  async close(): Promise<void> {
    this.loadedToken = '';
    if (this.page && !this.page.isClosed()) {
      await this.page.close().catch(() => {});
    }
    this.page = null;
    if (this.browser) {
      await this.browser.close().catch(() => {});
    }
    this.browser = null;
  }
}
