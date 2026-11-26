import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { Session } from '../src/mcp/session.js';
import { dispatchTool } from '../src/mcp/tools.js';
import { SANTORINI_LAYERS } from '../examples/santorini-villa.js';

describe('MCP Tools & Real WebGL2 PNG Capture', () => {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'vag-test-'));
  const session = new Session({ homeDir: tmpHome, port: 0 });

  afterAll(async () => {
    await session.close();
    fs.rmSync(tmpHome, { recursive: true, force: true });
  });

  it('builds the Santorini Villa via MCP tools and captures real WebGL2 PNGs via world_look', async () => {
    const opened = await dispatchTool(session, 'world_open', {
      name: 'santorini-test',
      size: [48, 48, 44],
      seed: 7,
      fresh: true,
      preset: 'cycladic-noon'
    });
    expect(opened.isError).toBeUndefined();

    for (const layer of SANTORINI_LAYERS) {
      const exec = await dispatchTool(session, 'world_exec', layer);
      expect(exec.isError).toBeUndefined();
    }

    const queryRes = await dispatchTool(session, 'world_look', {
      view: 'query',
      samplePoints: [[24, 24], [7, 36]]
    });
    expect(queryRes.isError).toBeUndefined();
    const queryJson = JSON.parse((queryRes.content[0] as { type: 'text'; text: string }).text);
    expect(queryJson.totalVoxels).toBeGreaterThan(5000);
    expect(queryJson.layers.length).toBe(5);

    const lookRes = await dispatchTool(session, 'world_look', {
      view: 'render',
      preset: 'isometric',
      width: 640,
      height: 640
    });
    if (lookRes.isError) {
      throw new Error(`world_look failed: ${JSON.stringify(lookRes.content)}`);
    }
    expect(lookRes.isError).toBeUndefined();
    expect(lookRes.content[0].type).toBe('image');
    const img = lookRes.content[0] as { type: 'image'; data: string; mimeType: string };
    expect(img.mimeType).toBe('image/png');
    const pngBytes = Buffer.from(img.data, 'base64');
    // Valid PNG magic header & substantial non-blank image
    expect(pngBytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);
    expect(pngBytes.length).toBeGreaterThan(15_000);
  }, 30000);
});
