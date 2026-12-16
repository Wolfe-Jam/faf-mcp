<!-- faf:start -->
<!-- faf: faf-mcp | TypeScript | mcp-stateless | The Interop MCP for Context — the Cursor / IDE Edition. Persistent context for Cursor, VS Code, and every MCP-compatible IDE. IANA-registered application/vnd.faf+yaml. Start with "Use FAF". -->
<!-- faf: claim=project.faf | family=FAF -->

# CLAUDE.md — faf-mcp

## What This Is

The Interop MCP for Context — the Cursor / IDE Edition. Persistent context for Cursor, VS Code, and every MCP-compatible IDE. IANA-registered application/vnd.faf+yaml. Start with "Use FAF".

## Stack

- **Language:** TypeScript
- **Backend:** MCP SDK (TS)
- **API:** MCP (stdio)
- **Runtime:** Node.js >=22
- **Hosting:** npm
- **Build:** TypeScript (tsc)
- **CI/CD:** GitHub Actions
- **Package Manager:** npm

## Context

- **Who:** Developers using Claude, Cursor, Windsurf, VS Code, Cline, and any MCP-compatible IDE
- **What:** The Cursor / IDE Edition — persistent context for Cursor, VS Code, and every MCP-compatible IDE — 29 MCP tools (15 essential shown by default), interop with AGENTS.md, .cursorrules, GEMINI.md
- **Why:** Eliminate the 20-minute AI context tax — give AI instant project understanding in 30 seconds
- **Where:** npm · MCP Registry · any MCP-compatible IDE — people get it how they wish
- **When:** Production since November 2025; built on faf-cli since May 2026
- **How:** Composes faf-cli in-process: detection, scoring and writes come from faf-cli, served as MCP tools over stdio

## Build, test and repo rules

@AGENTS.md

---

*STATUS: SYNC ACTIVE — 2026-12-16T02:02:24.981Z*
<!-- faf:end -->

## Working here

Build, test, layout and the load-bearing conventions live in AGENTS.md under "Working in this repo". Refresh the managed block above with `faf sync` (CLI) or the `faf_claude` tool (MCP); both keep this section.
