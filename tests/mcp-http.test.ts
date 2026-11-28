import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import type http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Session } from '../src/mcp/session.js';
import { handleMcpPayload } from '../src/mcp/server.js';
import { ViewerServer } from '../src/server/http.js';

function invokeHttp(
  server: ViewerServer,
  opts: { url: string; method?: string; headers?: Record<string, string>; body?: string }
): Promise<{ status: number; headers: Record<string, string>; body: string }> {
  return new Promise(resolve => {
    const req = new EventEmitter() as unknown as http.IncomingMessage;
    req.url = opts.url;
    req.method = opts.method ?? 'GET';
    req.headers = {};
    for (const [k, v] of Object.entries(opts.headers ?? {})) {
      req.headers[k.toLowerCase()] = v;
    }

    let status = 200;
    const resHeaders: Record<string, string> = {};
    const chunks: Buffer[] = [];

    const res = {
      writeHead(code: number, hdrs?: Record<string, string | string[]>) {
        status = code;
        if (hdrs) {
          for (const [k, v] of Object.entries(hdrs)) {
            resHeaders[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : String(v);
          }
        }
        return res;
      },
      write(chunk: string | Buffer) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        return true;
      },
      end(chunk?: string | Buffer) {
        if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        resolve({ status, headers: resHeaders, body: Buffer.concat(chunks).toString('utf8') });
        return res;
      }
    } as unknown as http.ServerResponse;

    server.dispatchHttp(req, res);

    if (opts.body !== undefined) {
      queueMicrotask(() => {
        req.emit('data', Buffer.from(opts.body!, 'utf8'));
        req.emit('end');
      });
    }
  });
}

describe('Streamable HTTP MCP (/mcp) for ChatGPT Desktop & Remote Clients', () => {
  it('completes full MCP Streamable HTTP lifecycle with CORS, auth, annotations, and tool execution', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vag-mcp-http-'));
    const session = new Session({ homeDir: tmp, port: 0, mcpToken: 'secret-test-token' });
    const server = new ViewerServer({
      getState: () => session.world?.toWireState() ?? null,
      getDelta: () => session.world?.toWireDelta() ?? null,
      getPins: () => session.listPins(),
      addPin: input => session.addPin(input),
      clearPins: () => session.clearPins(),
      mcpHandler: payload => handleMcpPayload(session, payload),
      mcpToken: 'secret-test-token'
    });

    try {
      // 1. CORS preflight succeeds without auth
      const preflight = await invokeHttp(server, { url: '/mcp', method: 'OPTIONS' });
      expect(preflight.status).toBe(204);
      expect(preflight.headers['access-control-allow-origin']).toBe('*');

      // 2. Rejects unauthorized POST when token is configured
      const unauth = await invokeHttp(server, {
        url: '/mcp',
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' })
      });
      expect(unauth.status).toBe(401);

      const authHeaders = {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: 'Bearer secret-test-token'
      };

      // 3. Initialize handshake returns protocolVersion, serverInfo, and Mcp-Session-Id header
      const initRes = await invokeHttp(server, {
        url: '/mcp',
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: { protocolVersion: '2025-03-26', clientInfo: { name: 'chatgpt-desktop', version: '1.0' } }
        })
      });
      expect(initRes.status).toBe(200);
      expect(initRes.headers['mcp-session-id']).toBeTruthy();
      const initJson = JSON.parse(initRes.body);
      expect(initJson.result.protocolVersion).toBe('2025-03-26');
      expect(initJson.result.serverInfo.name).toBe('voxel-agentic-genesis');

      // 4. Notification returns 202 Accepted with empty body
      const notifRes = await invokeHttp(server, {
        url: '/mcp',
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })
      });
      expect(notifRes.status).toBe(202);

      // 5. tools/list returns all 7 tools with ChatGPT-friendly annotations
      const listRes = await invokeHttp(server, {
        url: '/mcp',
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
      });
      expect(listRes.status).toBe(200);
      const tools = JSON.parse(listRes.body).result.tools as Array<{
        name: string;
        annotations?: { readOnlyHint: boolean };
      }>;
      expect(tools.length).toBe(8);
      const lookTool = tools.find(t => t.name === 'world_look');
      expect(lookTool?.annotations?.readOnlyHint).toBe(true);

      // 6. Execute world_open + world_exec + resources/list + prompts/list over HTTP MCP
      const openRes = await invokeHttp(server, {
        url: '/mcp',
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: { name: 'world_open', arguments: { name: 'chatgpt-test', size: [32, 32, 32], fresh: true } }
        })
      });
      expect(openRes.status).toBe(200);
      expect(JSON.parse(openRes.body).result.isError).toBeFalsy();

      const execRes = await invokeHttp(server, {
        url: '/mcp',
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 4,
          method: 'tools/call',
          params: {
            name: 'world_exec',
            arguments: {
              layer: 'plaza',
              script: `const stone = ctx.mat('stone', { rgb: '#d4ccc0' }); ctx.prim.box(4, 0, 4, 24, 2, 24, stone);`
            }
          }
        })
      });
      expect(execRes.status).toBe(200);
      const execData = JSON.parse(JSON.parse(execRes.body).result.content[0].text);
      expect(execData.totalVoxels).toBe(21 * 3 * 21);

      const batchRes = await invokeHttp(server, {
        url: '/mcp',
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify([
          { jsonrpc: '2.0', id: 5, method: 'resources/list' },
          { jsonrpc: '2.0', id: 6, method: 'prompts/list' }
        ])
      });
      expect(batchRes.status).toBe(200);
      const batchJson = JSON.parse(batchRes.body) as Array<{ id: number; result: Record<string, unknown> }>;
      expect(batchJson.length).toBe(2);

      // 7. DELETE /mcp cleanly acknowledges session teardown
      const delRes = await invokeHttp(server, { url: '/mcp', method: 'DELETE', headers: authHeaders });
      expect(delRes.status).toBe(204);
    } finally {
      await server.close();
      await session.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
