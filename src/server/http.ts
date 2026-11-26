import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CameraSpec, PinNote, Vec3, WorldWireDelta, WorldWireState } from '../core/types.js';
import type { ExportFormat, ExportResult } from '../export/types.js';

const MAX_BODY_BYTES = 10 * 1024 * 1024; // 10 MB guard against oversized payloads

function readBody(req: http.IncomingMessage, maxBytes = MAX_BODY_BYTES): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let aborted = false;
    req.on('data', (chunk: Buffer) => {
      if (aborted) return;
      total += chunk.length;
      if (total > maxBytes) {
        aborted = true;
        reject(new Error(`Payload too large (exceeds ${maxBytes} bytes)`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!aborted) resolve(Buffer.concat(chunks));
    });
    req.on('error', err => {
      if (!aborted) reject(err);
    });
  });
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};

export type McpHttpHandler = (
  payload: unknown
) => Promise<Record<string, unknown> | Record<string, unknown>[] | null>;

export interface ViewerServerOptions {
  getState: () => WorldWireState | null;
  getDelta?: () => WorldWireDelta | null;
  getPins?: () => PinNote[];
  addPin?: (input: { pos: Vec3; normal?: Vec3; note: string }) => PinNote;
  clearPins?: () => void;
  exportBinary?: (format: ExportFormat) => { filename: string; result: ExportResult };
  mcpHandler?: McpHttpHandler;
  mcpToken?: string;
  viewerDir?: string;
  port?: number;
}

export class ViewerServer {
  private server: http.Server;
  private sseClients = new Set<http.ServerResponse>();
  private mcpSseClients = new Set<http.ServerResponse>();
  private mcpHeartbeat: NodeJS.Timeout | null = null;
  private mcpSessionId = crypto.randomUUID();
  private pendingCaptures = new Map<
    string,
    { resolve: (buf: Buffer) => void; reject: (err: Error) => void; timer: NodeJS.Timeout }
  >();
  private viewerDir: string;
  private getState: () => WorldWireState | null;
  private getDelta?: () => WorldWireDelta | null;
  private getPins?: () => PinNote[];
  private addPin?: (input: { pos: Vec3; normal?: Vec3; note: string }) => PinNote;
  private clearPins?: () => void;
  private exportBinary?: (format: ExportFormat) => { filename: string; result: ExportResult };
  private mcpHandler?: McpHttpHandler;
  private mcpToken?: string;
  port = 0;

  constructor(opts: ViewerServerOptions) {
    this.getState = opts.getState;
    this.getDelta = opts.getDelta;
    this.getPins = opts.getPins;
    this.addPin = opts.addPin;
    this.clearPins = opts.clearPins;
    this.exportBinary = opts.exportBinary;
    this.mcpHandler = opts.mcpHandler;
    this.mcpToken = opts.mcpToken?.trim() || undefined;
    const here = path.dirname(fileURLToPath(import.meta.url));
    const candidates = [
      path.resolve(here, '../../viewer'),
      path.resolve(here, '../../../dist/viewer'),
      path.resolve(process.cwd(), 'dist/viewer')
    ];
    this.viewerDir =
      opts.viewerDir ??
      candidates.find(c => fs.existsSync(path.join(c, 'index.html')) && fs.existsSync(path.join(c, 'assets'))) ??
      candidates[1];

    this.server = http.createServer((req, res) => this.handle(req, res));
  }

  get url(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  hasLiveViewer(): boolean {
    return this.sseClients.size > 0;
  }

  async start(preferredPort = 4848): Promise<string> {
    const tryListen = (p: number) =>
      new Promise<number>((resolve, reject) => {
        const onErr = (err: NodeJS.ErrnoException) => {
          this.server.off('listening', onListen);
          reject(err);
        };
        const onListen = () => {
          this.server.off('error', onErr);
          const addr = this.server.address();
          resolve(typeof addr === 'object' && addr ? addr.port : p);
        };
        this.server.once('error', onErr);
        this.server.once('listening', onListen);
        this.server.listen(p, '127.0.0.1');
      });

    if (preferredPort === 0) {
      this.port = await tryListen(0);
      return this.url;
    }

    for (let p = preferredPort; p < preferredPort + 10; p++) {
      try {
        this.port = await tryListen(p);
        return this.url;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw err;
      }
    }
    this.port = await tryListen(0);
    return this.url;
  }

  broadcastState(rev: number): void {
    const payload = `data: ${JSON.stringify({ type: 'state', rev })}\n\n`;
    for (const res of this.sseClients) {
      try {
        res.write(payload);
      } catch {
        this.sseClients.delete(res);
      }
    }
  }

  broadcastCamera(spec?: CameraSpec): void {
    if (!spec || this.sseClients.size === 0) return;
    const payload = `data: ${JSON.stringify({ type: 'camera', spec })}\n\n`;
    for (const res of this.sseClients) {
      try {
        res.write(payload);
      } catch {
        this.sseClients.delete(res);
      }
    }
  }

  requestLiveCapture(spec?: CameraSpec, timeoutMs = 4000): Promise<Buffer> {
    if (this.sseClients.size === 0) {
      return Promise.reject(new Error('No live viewer connected'));
    }
    const id = `cap_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    return new Promise<Buffer>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingCaptures.delete(id);
        reject(new Error('Live viewer capture timed out'));
      }, timeoutMs);
      this.pendingCaptures.set(id, { resolve, reject, timer });
      const payload = `data: ${JSON.stringify({ type: 'capture', id, spec })}\n\n`;
      // Send only to the first active client to avoid duplicate work
      const first = this.sseClients.values().next().value;
      if (first) first.write(payload);
    });
  }

  /** Direct request dispatcher for in-process HTTP testing without binding a TCP socket. */
  dispatchHttp(req: http.IncomingMessage, res: http.ServerResponse): void {
    this.handle(req, res);
  }

  private handle(req: http.IncomingMessage, res: http.ServerResponse): void {
    const parsed = new URL(req.url ?? '/', 'http://127.0.0.1');
    const pathname = parsed.pathname;

    // Streamable HTTP MCP transport (/mcp) for ChatGPT Desktop / Web & remote MCP clients
    if ((pathname === '/mcp' || pathname === '/mcp/') && this.mcpHandler) {
      const corsHeaders: Record<string, string> = {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
        'access-control-allow-headers': 'Content-Type, Accept, Authorization, Mcp-Session-Id, MCP-Protocol-Version',
        'access-control-expose-headers': 'Mcp-Session-Id, MCP-Protocol-Version'
      };

      if (req.method === 'OPTIONS') {
        res.writeHead(204, corsHeaders);
        res.end();
        return;
      }

      if (this.mcpToken) {
        const auth = String(req.headers.authorization ?? '');
        const queryToken = parsed.searchParams.get('token') ?? '';
        const bearerOk = auth === `Bearer ${this.mcpToken}`;
        if (!bearerOk && queryToken !== this.mcpToken) {
          res.writeHead(401, { ...corsHeaders, 'content-type': 'application/json' });
          res.end(JSON.stringify({ error: 'Unauthorized: invalid MCP bearer token' }));
          return;
        }
      }

      if (req.method === 'GET') {
        res.writeHead(200, {
          ...corsHeaders,
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
          'mcp-session-id': this.mcpSessionId
        });
        res.write(': mcp stream ready\n\n');
        this.mcpSseClients.add(res);
        if (!this.mcpHeartbeat) {
          this.mcpHeartbeat = setInterval(() => {
            for (const client of this.mcpSseClients) {
              try {
                client.write(': ping\n\n');
              } catch {
                this.mcpSseClients.delete(client);
              }
            }
          }, 25000);
          this.mcpHeartbeat.unref();
        }
        req.on('close', () => this.mcpSseClients.delete(res));
        return;
      }

      if (req.method === 'DELETE') {
        res.writeHead(204, corsHeaders);
        res.end();
        return;
      }

      if (req.method === 'POST') {
        readBody(req)
          .then(async buf => {
            let payload: unknown;
            try {
              payload = JSON.parse(buf.toString('utf8'));
            } catch {
              res.writeHead(400, { ...corsHeaders, 'content-type': 'application/json' });
              res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON' } }));
              return;
            }
            try {
              const result = await this.mcpHandler!(payload);
              if (result === null) {
                res.writeHead(202, { ...corsHeaders, 'mcp-session-id': this.mcpSessionId });
                res.end();
                return;
              }
              res.writeHead(200, {
                ...corsHeaders,
                'content-type': 'application/json',
                'cache-control': 'no-store',
                'mcp-session-id': this.mcpSessionId
              });
              res.end(JSON.stringify(result));
            } catch (err) {
              res.writeHead(500, { ...corsHeaders, 'content-type': 'application/json' });
              res.end(
                JSON.stringify({
                  jsonrpc: '2.0',
                  id: null,
                  error: { code: -32603, message: err instanceof Error ? err.message : String(err) }
                })
              );
            }
          })
          .catch(err => {
            res.writeHead(413, { ...corsHeaders, 'content-type': 'application/json' });
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
          });
        return;
      }

      res.writeHead(405, { ...corsHeaders, 'content-type': 'text/plain' });
      res.end('Method not allowed');
      return;
    }

    if (pathname === '/api/state' && req.method === 'GET') {
      const state = this.getState();
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(state));
      return;
    }

    if (pathname === '/api/delta' && req.method === 'GET') {
      const delta = this.getDelta ? this.getDelta() : null;
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(delta));
      return;
    }

    if (pathname === '/api/pins' && req.method === 'GET') {
      const pins = this.getPins ? this.getPins() : [];
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ pins }));
      return;
    }

    if (pathname === '/api/pins' && req.method === 'POST') {
      readBody(req, 64 * 1024)
        .then(buf => {
          try {
            if (!this.addPin) throw new Error('Co-edit pins are not enabled.');
            const body = JSON.parse(buf.toString('utf8')) as {
              pos: Vec3;
              normal?: Vec3;
              note?: string;
            };
            const pin = this.addPin({
              pos: body.pos,
              normal: body.normal,
              note: String(body.note ?? '').trim()
            });
            res.writeHead(201, { 'content-type': 'application/json', 'cache-control': 'no-store' });
            res.end(JSON.stringify({ pin, pins: this.getPins ? this.getPins() : [pin] }));
          } catch (err) {
            res.writeHead(400, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
          }
        })
        .catch(err => {
          res.writeHead(413, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
        });
      return;
    }

    if (pathname === '/api/pins' && req.method === 'DELETE') {
      if (this.clearPins) this.clearPins();
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ pins: [] }));
      return;
    }

    if (pathname === '/api/export' && req.method === 'GET') {
      const qFmt = parsed.searchParams.get('format');
      const fmt: ExportFormat = qFmt === 'vox' ? 'vox' : qFmt === 'html' ? 'html' : 'glb';
      try {
        if (!this.exportBinary) throw new Error('Export endpoint is not configured.');
        const { filename, result } = this.exportBinary(fmt);
        const contentType =
          fmt === 'glb'
            ? 'model/gltf-binary'
            : fmt === 'html'
              ? 'text/html; charset=utf-8'
              : 'application/octet-stream';
        res.writeHead(200, {
          'content-type': contentType,
          'content-disposition': `attachment; filename="${filename}"`,
          'cache-control': 'no-store'
        });
        res.end(Buffer.from(result.bytes));
      } catch (err) {
        res.writeHead(400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
      }
      return;
    }

    if (pathname === '/api/events' && req.method === 'GET') {
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
        connection: 'keep-alive'
      });
      res.write(': connected\n\n');
      this.sseClients.add(res);
      req.on('close', () => this.sseClients.delete(res));
      return;
    }

    if (pathname.startsWith('/api/capture/') && req.method === 'POST') {
      const id = decodeURIComponent(pathname.slice('/api/capture/'.length));
      const pending = this.pendingCaptures.get(id);
      readBody(req)
        .then(buf => {
          if (pending) {
            clearTimeout(pending.timer);
            this.pendingCaptures.delete(id);
            try {
              const { dataUrl } = JSON.parse(buf.toString('utf8'));
              const b64 = String(dataUrl).replace(/^data:image\/png;base64,/, '');
              pending.resolve(Buffer.from(b64, 'base64'));
            } catch (err) {
              pending.reject(err as Error);
            }
          }
          res.writeHead(204);
          res.end();
        })
        .catch(() => {
          res.writeHead(413);
          res.end();
        });
      return;
    }

    // Static viewer bundle files
    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const safePath = path.resolve(this.viewerDir, rel);
    if (!safePath.startsWith(this.viewerDir) || !fs.existsSync(safePath) || fs.statSync(safePath).isDirectory()) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('Not found. Run `pnpm run build` to build viewer assets.');
      return;
    }
    const ext = path.extname(safePath).toLowerCase();
    res.writeHead(200, { 'content-type': MIME[ext] ?? 'application/octet-stream' });
    fs.createReadStream(safePath).pipe(res);
  }

  async close(): Promise<void> {
    if (this.mcpHeartbeat) {
      clearInterval(this.mcpHeartbeat);
      this.mcpHeartbeat = null;
    }
    for (const res of this.mcpSseClients) res.end();
    this.mcpSseClients.clear();
    for (const res of this.sseClients) res.end();
    this.sseClients.clear();
    for (const p of this.pendingCaptures.values()) {
      clearTimeout(p.timer);
      p.reject(new Error('Server closed'));
    }
    this.pendingCaptures.clear();
    await new Promise<void>(resolve => this.server.close(() => resolve()));
  }
}
