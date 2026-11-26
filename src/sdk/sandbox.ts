import vm from 'node:vm';
import { createBuilderContext, type SandboxContextOptions } from './context.js';

export interface RunScriptOptions extends SandboxContextOptions {
  script: string;
  timeoutMs?: number;
}

export interface RunScriptOutput {
  registeredMaterials: string[];
  warnings: string[];
}

/**
 * Execute an agent-authored layer script inside an isolated, deterministic node:vm sandbox.
 * Zero fs/net/process access; no eval/Function code generation; bounded execution timeout.
 */
export function runLayerScript(opts: RunScriptOptions): RunScriptOutput {
  if (typeof opts.script !== 'string' || !opts.script.trim()) {
    throw new Error('Layer script must be a non-empty JavaScript string.');
  }

  const { ctx, getStats } = createBuilderContext(opts);
  const sandbox = Object.freeze({
    ctx,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    Int16Array,
    Int32Array,
    Uint8Array,
    Uint16Array,
    Float32Array,
    JSON
  });

  const vmContext = vm.createContext(sandbox, {
    name: 'voxel-agentic-genesis-sandbox',
    codeGeneration: { strings: false, wasm: false }
  });

  const wrapped = `'use strict';\n(function(ctx) {\n${opts.script}\n})(ctx);`;
  const compiled = new vm.Script(wrapped, { filename: 'layer-script.js' });
  compiled.runInContext(vmContext, {
    timeout: opts.timeoutMs ?? 5000,
    breakOnSigint: true
  });

  return getStats();
}
