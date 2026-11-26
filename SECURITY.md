# Security Policy

## Trust Boundary & Deployment Model

`voxel-agentic-genesis` is designed as a **local-first single-user creative studio** driven by your own AI coding/chat agent over MCP (`stdio` or a private `mcp-http` tunnel).

### `world_exec` Script Execution (`node:vm`)
- Procedural builder scripts passed to `world_exec` execute inside an isolated `node:vm` context with `codeGeneration: { strings: false, wasm: false }` and a 5,000 ms timeout to prevent accidental crashes, hangs, or filesystem/network access.
- **Important:** Per the official Node.js documentation, `node:vm` is **not** a hardened security sandbox against deliberately hostile multi-tenant attackers. Do **not** expose `mcp-http` unauthenticated on the public internet for untrusted third-party users.

### Hardening `mcp-http` Tunnels
- Always bind locally (`127.0.0.1`, the default) and pass `--token <your-secret>` (or set `VOXEL_AGENTIC_TOKEN`) whenever exposing `mcp-http` through Cloudflare Tunnel, ngrok, or a reverse proxy.
- HTTP endpoints enforce a 10 MB payload cap (`413 Payload Too Large` on oversized bodies) and validate all static asset paths against directory traversal.
- Stop your tunnel process immediately when you finish a remote session.

## Reporting a Vulnerability
Please report suspected security issues privately to the repository maintainers via GitHub Security Advisories rather than opening a public issue.
