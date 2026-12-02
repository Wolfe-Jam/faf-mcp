<!-- faf:start -->
<!-- faf: faf-mcp | TypeScript | mcp | The Interop MCP for Context — the Cursor / IDE Edition. Persistent context for Cursor, VS Code, and every MCP-compatible IDE. IANA-registered application/vnd.faf+yaml. Start with "Use FAF". -->
<!-- faf: claim=project.faf | family=FAF -->

# GEMINI.md — faf-mcp

> Authored from project.faf — refresh with `faf export --gemini`.

Project: faf-mcp
Goal: The Interop MCP for Context — the Cursor / IDE Edition. Persistent context for Cursor, VS Code, and every MCP-compatible IDE. IANA-registered application/vnd.faf+yaml. Start with "Use FAF".
Language: TypeScript

## Setup & build

```bash
npm run build    # build
npm run dev    # dev
```

## Test & verify

```bash
npm run test
npm run lint
```

## Where things live

- `package.json`
- `src/index.ts`
- `src/cli.ts`
- `README.md`
- `tsconfig.json`
- `vercel.json`

## Stack
- Backend: MCP SDK (TS)
- API: MCP (stdio)
- Runtime: Node.js >=22
- Hosting: npm
- Build: TypeScript (tsc)
- CI/CD: GitHub Actions
- Package Manager: npm

## Context

- **Who:** Developers using Claude, Cursor, Windsurf, VS Code, Cline, and any MCP-compatible IDE
- **What:** The Cursor / IDE Edition — persistent context for Cursor, VS Code, and every MCP-compatible IDE — 29 MCP tools (15 essential shown by default), interop with AGENTS.md, .cursorrules, GEMINI.md
- **Why:** Eliminate the 20-minute AI context tax — give AI instant project understanding in 30 seconds
- **Where:** npm · MCP Registry · any MCP-compatible IDE — people get it how they wish
- **When:** Production since November 2025; built on faf-cli since May 2026
- **How:** Composes faf-cli in-process: detection, scoring and writes come from faf-cli, served as MCP tools over stdio

## Before changing things

- Ask first: dependency installs, deletions, migrations, schema changes, publish/release.
- Never: force-push · push straight to `main` · commit secrets.
<!-- faf:end -->
