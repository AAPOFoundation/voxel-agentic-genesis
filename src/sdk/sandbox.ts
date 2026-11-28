import vm from 'node:vm';
import { createBuilderContext, type SandboxContextOptions } from './context.js';

export interface RunScriptOptions extends SandboxContextOptions {
  script: string;
  timeoutMs?: number;
}

export interface RunScriptOutput {
  registeredMaterials: string[];
  warnings: string[];
  logs: string[];
  returned?: unknown;
  readsBelow: boolean;
}

function safeSerializeReturn(val: unknown): unknown {
  if (val === undefined) return undefined;
  try {
    const json = JSON.stringify(val);
    if (!json) return undefined;
    if (json.length <= 4000) return JSON.parse(json);
    return json.slice(0, 4000) + '… [truncated]';
  } catch {
    return String(val).slice(0, 500);
  }
}

/**
 * Execute an agent-authored layer script inside an isolated, deterministic node:vm sandbox.
 * Zero fs/net/process access; Math.random aliased to ctx.rng; console.log & return values captured;
 * runtime/syntax errors relocated to exact script line number + source snippet.
 */
export function runLayerScript(opts: RunScriptOptions): RunScriptOutput {
  if (typeof opts.script !== 'string' || !opts.script.trim()) {
    throw new Error('Layer script must be a non-empty JavaScript string.');
  }

  const { ctx, getStats } = createBuilderContext(opts);
  const logs: string[] = [];
  const pushLog = (prefix: string, args: unknown[]) => {
    if (logs.length >= 40) return;
    const msg = args
      .map(a => {
        if (typeof a === 'string') return a;
        try {
          return JSON.stringify(a);
        } catch {
          return String(a);
        }
      })
      .join(' ');
    logs.push((prefix + msg).slice(0, 400));
  };

  const consoleShim = Object.freeze({
    log: (...args: unknown[]) => pushLog('', args),
    warn: (...args: unknown[]) => pushLog('[warn] ', args),
    info: (...args: unknown[]) => pushLog('', args),
    error: (...args: unknown[]) => pushLog('[error] ', args)
  });

  // Pass only ctx and consoleShim; VM creates fresh realm intrinsics (isolated prototypes!)
  const vmContext = vm.createContext(
    { ctx, console: consoleShim },
    {
      name: 'voxel-agentic-genesis-sandbox',
      codeGeneration: { strings: false, wasm: false }
    }
  );

  // Alias Math.random inside the sandbox to ctx.rng so undo/replay are 100% deterministic!
  const headerLines = 2;
  const wrapped = `'use strict';\nMath.random = ctx.rng; (function(ctx) {\n${opts.script}\n})(ctx);`;

  const relocate = (e: unknown): never => {
    const err = e instanceof Error ? e : new Error(String(e));
    const m = /layer-script\.js:(\d+)(?::(\d+))?/.exec(String(err.stack ?? ''));
    if (!m) throw err;
    const ln = Number(m[1]) - headerLines;
    const col = m[2] ? Math.max(1, Number(m[2])) : 1;
    if (ln < 1) throw err;
    const rawLine = opts.script.split(/\r?\n/)[ln - 1] ?? '';
    let snippet: string;
    if (rawLine.length > 160) {
      // Column-aware slice for minified 1-line scripts (e.g. gpt-6.2-astra)
      const start = Math.max(0, col - 70);
      const end = Math.min(rawLine.length, col + 70);
      const caret = Math.max(0, col - 1 - start);
      const chunk = rawLine.slice(start, end);
      snippet = `${start > 0 ? '…' : ''}${chunk.slice(0, caret)}«HERE»${chunk.slice(caret)}${end < rawLine.length ? '…' : ''}`;
    } else {
      snippet = rawLine.trim().slice(0, 140);
    }
    throw new Error(`${err.message} [script line ${ln}:${col}: ${snippet}]`);
  };

  let compiled: vm.Script;
  try {
    compiled = new vm.Script(wrapped, { filename: 'layer-script.js' });
  } catch (e) {
    relocate(e);
  }

  let returnVal: unknown;
  try {
    returnVal = compiled!.runInContext(vmContext, {
      timeout: opts.timeoutMs ?? 5000,
      breakOnSigint: true
    });
  } catch (e) {
    relocate(e);
  }

  const stats = getStats();
  const returned = safeSerializeReturn(returnVal);
  return {
    registeredMaterials: stats.registeredMaterials,
    warnings: stats.warnings,
    logs,
    ...(returned !== undefined ? { returned } : {}),
    readsBelow: stats.readsBelow
  };
}
