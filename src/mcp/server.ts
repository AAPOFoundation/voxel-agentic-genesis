import fs from 'node:fs';
import readline from 'node:readline';
import { Session } from './session.js';
import { dispatchTool, SERVER_INSTRUCTIONS, TOOL_DEFINITIONS } from './tools.js';

function loadPackageVersion(): string {
  for (const rel of ['../../../package.json', '../../package.json']) {
    try {
      const pkg = JSON.parse(fs.readFileSync(new URL(rel, import.meta.url), 'utf8')) as { version?: string };
      if (pkg.version) return pkg.version;
    } catch {
      // try next relative location (dist/src/mcp vs src/mcp)
    }
  }
  return '0.4.0';
}

const SERVER_VERSION = loadPackageVersion();

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

const SUPPORTED_PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];

async function handleSingleRpc(
  session: Session,
  req: JsonRpcRequest
): Promise<Record<string, unknown> | null> {
  if (!req || typeof req !== 'object' || typeof req.method !== 'string') {
    return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid JSON-RPC request' } };
  }

  const hasId = req.id !== undefined && req.id !== null;
  const id = req.id ?? null;

  try {
    if (req.method === 'initialize') {
      const reqVer = String(req.params?.protocolVersion ?? SUPPORTED_PROTOCOLS[0]);
      const protocolVersion = SUPPORTED_PROTOCOLS.includes(reqVer) ? reqVer : SUPPORTED_PROTOCOLS[0];
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'voxel-agentic-genesis', version: SERVER_VERSION },
          instructions: SERVER_INSTRUCTIONS
        }
      };
    }

    if (req.method.startsWith('notifications/')) {
      return null;
    }

    if (req.method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} };
    }

    if (req.method === 'tools/list') {
      return { jsonrpc: '2.0', id, result: { tools: TOOL_DEFINITIONS } };
    }

    if (req.method === 'resources/list') {
      return { jsonrpc: '2.0', id, result: { resources: [] } };
    }

    if (req.method === 'prompts/list') {
      return { jsonrpc: '2.0', id, result: { prompts: [] } };
    }

    if (req.method === 'tools/call') {
      const toolName = String(req.params?.name ?? '');
      const toolArgs = (req.params?.arguments as Record<string, unknown> | undefined) ?? {};
      const result = await dispatchTool(session, toolName, toolArgs);
      return { jsonrpc: '2.0', id, result };
    }

    if (hasId) {
      return { jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown method: ${req.method}` } };
    }
    return null;
  } catch (err) {
    if (hasId) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32603, message: err instanceof Error ? err.message : String(err) }
      };
    }
    return null;
  }
}

/**
 * Shared MCP JSON-RPC dispatcher supporting both stdio and Streamable HTTP (/mcp)
 * transports (single requests and JSON-RPC batches).
 */
export async function handleMcpPayload(
  session: Session,
  payload: unknown
): Promise<Record<string, unknown> | Record<string, unknown>[] | null> {
  if (Array.isArray(payload)) {
    const responses: Record<string, unknown>[] = [];
    for (const item of payload) {
      const resp = await handleSingleRpc(session, item as JsonRpcRequest);
      if (resp) responses.push(resp);
    }
    return responses.length > 0 ? responses : null;
  }
  return await handleSingleRpc(session, payload as JsonRpcRequest);
}

export async function runMcpStdio(): Promise<void> {
  const session = new Session();
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

  const send = (msg: Record<string, unknown> | Record<string, unknown>[]) => {
    process.stdout.write(JSON.stringify(msg) + '\n');
  };

  let queue: Promise<void> = Promise.resolve();
  let closing = false;

  rl.on('line', line => {
    const trimmed = line.trim();
    if (!trimmed) return;
    queue = queue.then(async () => {
      let payload: unknown;
      try {
        payload = JSON.parse(trimmed);
      } catch {
        send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON' } });
        return;
      }
      const resp = await handleMcpPayload(session, payload);
      if (resp) send(resp);
    });
  });

  const cleanup = async (waitForQueue: boolean) => {
    if (closing) return;
    closing = true;
    if (waitForQueue) {
      await queue.catch(() => undefined);
    }
    await session.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void cleanup(false));
  process.on('SIGTERM', () => void cleanup(false));
  rl.on('close', () => void cleanup(true));
}

/**
 * Run unified Streamable HTTP MCP (`/mcp`) + Live WebGL2 Studio Viewer (`/`) on one port.
 * Ideal for ChatGPT Desktop / Web Connectors via Cloudflare Tunnel or ngrok.
 */
export async function runMcpHttp(opts?: { port?: number; token?: string; worldName?: string }): Promise<{
  session: Session;
  viewerUrl: string;
  mcpUrl: string;
}> {
  const session = new Session({
    port: opts?.port ?? 4848,
    mcpToken: opts?.token
  });
  session.enableMcpHttp(payload => handleMcpPayload(session, payload));
  const viewerUrl = await session.ensureViewer();
  return { session, viewerUrl, mcpUrl: `${viewerUrl}/mcp` };
}
