import type { CallToolResult, Tool } from '@modelcontextprotocol/sdk/types.js';
import { FafEngineAdapter } from './engine-adapter';
import { fileHandlers } from './fileHandler';
import * as fs from 'fs';
import { gitEverTracked } from '../utils/git-history';
import * as os from 'os';
import * as pathModule from 'path';
import { findFafFile } from '../utils/faf-file-finder.js';
import { confinePath, PathConfinementError } from '../utils/safe-path';
import { VERSION } from '../version';
import { resolveProjectPath, formatPathConfirmation, getProjectsDirectory } from '../utils/path-resolver';
// v2.1.1: single-source scoring — same path the championship handler uses.
// faf_score now reads faf-cli's real scorer (the IANA-spec one) instead of
// the legacy 40+30+15+14 file-presence pseudo-score. NEVER reimplement
// scoring or the tier ladder here — that's exactly the drift v2.1.0 set out
// to kill across the surface; v2.1.1 closes the loop on the active handler.
//
// Imported via ../utils/faf-cli-bridge.js — a one-file re-export that pins
// the relative dist path. It began as a workaround for faf-cli 6.7.1's `bun`
// exports condition (pointed at a non-shipped src/); 6.8.0 dropped it and
// 7.12.0 exports only `types`/`default`. Node and Bun load the same compiled
// module through the bridge, which stays for the CJS-to-ESM load and
// bundledFafCliVersion()'s path-walk. See the bridge header for the rationale.
import {
  fafCli,
  bundledFafCliVersion,
} from '../utils/faf-cli-bridge.js';
import { turboCatDisplay } from '../faf-core/extract/turbocat-bridge.js';

/**
 * The Core tier — the 15 distinct, well-described tools advertised by default.
 * Everything else is Extended: still callable by name (the dispatch in callTool
 * is unchanged), but advertised only when FAF_TOOLS=all (or FAF_EXTENDED=1).
 * Glama (and any client) runs the server and scores the default tools/list, so a
 * tight, non-overlapping, craft-grade Core is what earns the quality grade —
 * the 40%-MIN rule means one weak tool on the surface caps the whole server.
 *
 * Spine mirrors claude-faf-mcp's proven-A Core; the interop quad
 * (faf_claude + faf_agents/faf_cursor/faf_gemini) is this edition's identity —
 * the Cursor / IDE multi-format write — where CFM carries memory tools instead.
 */
const CORE_TOOLS = new Set<string>([
  // Spine — mirrors CFM
  'faf_init', 'faf_auto', 'faf_go', 'faf_score', 'faf_doctor',
  'faf_sync', 'faf_context', 'faf_trust', 'faf_about',
  // IDE-edition interop — the differentiator
  'faf_claude', 'faf_agents', 'faf_cursor', 'faf_gemini',
  // Craft-grade utility
  'faf_check', 'faf_git',
]);

export class FafToolHandler {
  constructor(private engineAdapter: FafEngineAdapter) {}

  /**
   * Get the project path - uses explicit path if provided, otherwise returns current context
   * If an explicit path is provided, it also sets the session context for subsequent calls
   */
  private getProjectPath(explicitPath?: string): string {
    if (explicitPath) {
      // Confine the caller-supplied path. A passed *file* must be a .faf/.fafm
      // context file; absolute/`..` escapes to secrets are refused. Throws
      // PathConfinementError, caught centrally in callTool() (CWE-22/73/200).
      const resolvedPath = confinePath(explicitPath);

      // If it's a file path, get the directory
      const projectDir = fs.existsSync(resolvedPath) && fs.statSync(resolvedPath).isFile()
        ? pathModule.dirname(resolvedPath)
        : resolvedPath;

      // Set as the new session context
      if (fs.existsSync(projectDir)) {
        this.engineAdapter.setWorkingDirectory(projectDir);
      }

      return projectDir;
    }
    return this.engineAdapter.getWorkingDirectory();
  }

  async listTools() {
    const allTools = [
        {
          name: 'faf_about',
          description: 'Explain what the .faf format is — the IANA-registered, portable context file (application/vnd.faf+yaml) that gives any AI instant project understanding. Returns a plain-language overview of the format and its purpose. Use this when you or the user are new to FAF and want the concept before running other tools.',
          annotations: {
            title: 'About FAF',
            readOnlyHint: true,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {},
            additionalProperties: false
          }
        },
        {
          name: 'faf_what',
          description: 'What is .faf format? Quick explanation of project DNA for AI',
          annotations: {
            title: 'What is FAF',
            readOnlyHint: true,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {},
            additionalProperties: false
          }
        },
        {
          name: 'faf_status',
          description: 'Check if your project has project.faf (project DNA for AI) - Shows AI-readability status',
          annotations: {
            title: 'Project Status',
            readOnlyHint: true,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'Project path. Sets session context for subsequent calls.' }
            },
            additionalProperties: false
          }
        },
        {
          name: 'faf_score',
          description: 'Calculate a project.faf AI-readiness score (0-100%) from the populated context slots. Returns the percentage and tier, and with details a slot-by-slot breakdown with improvement suggestions. Use this to measure how complete the AI context is and what to fill next.',
          annotations: {
            title: 'AI-Readiness Score',
            readOnlyHint: true,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {
              details: { type: 'boolean', description: 'Include detailed breakdown and improvement suggestions' },
              path: { type: 'string', description: 'Project path. Sets session context for subsequent calls.' }
            },
            additionalProperties: false
          }
        },
        {
          name: 'faf_init',
          description: 'Create a project.faf for a project, making it instantly AI-readable. Returns the new file location and starting score. Accepts a path or bare project name (e.g. ~/Projects/my-app, my-app) and omitting it uses the current directory.',
          annotations: {
            title: 'Initialize .faf',
            readOnlyHint: false,
            destructiveHint: false,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {
              path: {
                type: 'string',
                description: 'Project path or name. Smart resolution: "my-app" finds ~/Projects/my-app OR ~/Code/my-app. Full paths like ~/Projects/app or /Users/me/code/app work too. Omit to use current directory.'
              },
              force: { type: 'boolean', description: 'Overwrite existing project.faf if it exists' }
            },
            additionalProperties: false
          }
        },
        {
          name: 'faf_trust',
          description: 'Validate a project.faf\'s required fields (faf_version, project.name) and about.* block with faf-cli\'s validator, and report its real score.',
          annotations: {
            title: 'Trust Score',
            readOnlyHint: true,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {},
            additionalProperties: false
          }
        },
        {
          name: 'faf_sync',
          description: 'Reconcile project.faf with what the repo manifests say now (package.json name, description, framework dependencies). Dry-run by default: reports the fields that would change. Pass apply:true to write them into project.faf. Does not touch CLAUDE.md — use faf_claude for CLAUDE.md, AGENTS.md, .cursorrules and GEMINI.md.',
          annotations: {
            title: 'Reconcile .faf with repo manifests',
            readOnlyHint: false,
            destructiveHint: false,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {
              apply: { type: 'boolean', description: 'Write the detected changes into project.faf (default: dry-run report only)' },
              path: { type: 'string', description: 'Project path. Sets session context for subsequent calls.' }
            },
            additionalProperties: false
          }
        },
        {
          name: 'faf_claude',
          description: 'Write CLAUDE.md from project.faf (one direction: .faf → CLAUDE.md) and, with the format flags or all, also AGENTS.md, .cursorrules, GEMINI.md and .github/copilot-instructions.md. Content outside the faf-managed block is preserved. Returns the files written. Use this to keep every AI tool\'s context file current from one source. (Named faf_bi_sync before 3.0.1; that name still works.)',
          annotations: {
            title: 'Write CLAUDE.md and IDE formats from .faf',
            readOnlyHint: false,
            destructiveHint: false,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {
              agents: { type: 'boolean', description: 'Also write AGENTS.md (OpenAI/Codex format)' },
              cursor: { type: 'boolean', description: 'Also write .cursorrules (Cursor IDE format)' },
              gemini: { type: 'boolean', description: 'Also write GEMINI.md (Google Gemini format)' },
              copilot: { type: 'boolean', description: 'Also write .github/copilot-instructions.md (GitHub Copilot format)' },
              all: { type: 'boolean', description: 'Write ALL formats: CLAUDE.md + AGENTS.md + .cursorrules + GEMINI.md + .github/copilot-instructions.md' },
              path: { type: 'string', description: 'Project path. Sets session context for subsequent calls.' }
            },
            additionalProperties: false
          }
        },
        {
          name: 'faf_clear',
          description: 'Remove ~/.faf-cli-cache/technical-credit.json, the cache file left by faf-mcp versions before 3.0. Other files in ~/.faf-cli-cache are left in place.',
          annotations: {
            title: 'Clear .faf Data',
            readOnlyHint: false,
            destructiveHint: true,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {
              cache: { type: 'boolean', description: 'Remove ~/.faf-cli-cache/technical-credit.json (written by faf-mcp < 3.0)' },
              all: { type: 'boolean', description: 'Remove everything older versions left behind (default; today that is technical-credit.json)' }
            },
            additionalProperties: false
          }
        },
        {
          name: 'faf_debug',
          description: 'Debug faf-mcp environment - show working directory, write permissions, the bundled faf-cli version, and whether a project.faf is present',
          annotations: {
            title: 'Debug Info',
            readOnlyHint: true,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {},
            additionalProperties: false
          }
        },
        {
          name: 'faf_read',
          description: 'Read a file within the allowed roots (cwd, the OS temp dir, or FAF_ALLOWED_ROOTS). Paths outside them are refused.',
          annotations: {
            title: 'Read Project File',
            readOnlyHint: true,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {
              path: {
                type: 'string',
                description: 'Absolute or relative file path to read'
              }
            },
            required: ['path'],
            additionalProperties: false
          }
        },
        {
          name: 'faf_write',
          description: 'Write a file within the project root (cwd, or FAF_ALLOWED_ROOTS when set). Paths outside it, inside .git/, and .faf-dna (the birth certificate) are always refused. An existing *.faf, CLAUDE.md or AGENTS.md is not replaced unless overwrite is true. Writes via temp file + rename.',
          annotations: {
            title: 'Write Project File',
            readOnlyHint: false,
            destructiveHint: true,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {
              path: {
                type: 'string',
                description: 'Absolute or relative file path to write'
              },
              overwrite: {
                type: 'boolean',
                description: 'Set true to replace an existing *.faf, CLAUDE.md or AGENTS.md. Without it, faf_write refuses and leaves the file unchanged. Never applies to .faf-dna.'
              },
              content: {
                type: 'string',
                description: 'Content to write to the file'
              }
            },
            required: ['path', 'content'],
            additionalProperties: false
          }
        },
        {
          name: 'faf_list',
          description: 'List directories and discover projects with project.faf files - Essential for FAF discovery workflow',
          annotations: {
            title: 'List Directories',
            readOnlyHint: true,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {
              path: {
                type: 'string',
                description: 'Directory path to list (e.g., ~/Projects, /Users/username/Projects)'
              },
              filter: {
                type: 'string',
                enum: ['faf', 'dirs', 'all'],
                description: 'Filter: "faf" (only dirs with project.faf), "dirs" (all directories), "all" (dirs and files). Default: "dirs"'
              },
              depth: {
                type: 'number',
                enum: [1, 2],
                description: 'Directory depth to scan: 1 (immediate children) or 2 (one level deeper). Default: 1'
              },
              showHidden: {
                type: 'boolean',
                description: 'Show hidden files/directories (starting with .). Default: false'
              }
            },
            required: ['path'],
            additionalProperties: false
          }
        },
        // faf_chat — DEPRECATED, un-advertised. The host IS the chat — a chat-shim
        // tool is redundant. Dispatch keeps a deprecation stub (below). Fleet sweep —
        {
          name: 'faf_guide',
          description: 'FAF MCP usage guide for your MCP host - Projects convention, path resolution, and UX patterns',
          annotations: {
            title: 'Usage Guide',
            readOnlyHint: true,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {},
            additionalProperties: false
          }
        },
        {
          name: 'faf_readme',
          description: 'Suggest the goal and the 6 Ws (Who/What/Why/Where/When/How) from README.md, package.json and Cargo.toml with faf-cli\'s suggestIntent: each with its source, for the user to confirm. These are human slots: nothing is written here. Confirmed text goes in with faf_go answers.',
          annotations: {
            title: 'Suggest from README',
            readOnlyHint: true,
            destructiveHint: false,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {
              apply: { type: 'boolean', description: 'Accepted for compatibility. Since faf-cli 8.10.0 the goal and 6 Ws are confirmed by a person, so nothing is written either way: confirm each suggestion with the user, then pass it to faf_go answers.' },
              force: { type: 'boolean', description: 'Accepted for compatibility; nothing is written.' },
              path: { type: 'string', description: 'Project path. Sets session context for subsequent calls.' }
            },
            additionalProperties: false
          }
        },
        {
          name: 'faf_human_add',
          description: 'Add a human_context field (who/what/why/where/when/how) with text the user has confirmed - Non-interactive for MCP',
          annotations: {
            title: 'Add Human Context',
            readOnlyHint: false,
            destructiveHint: false,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {
              field: {
                type: 'string',
                enum: ['who', 'what', 'why', 'where', 'when', 'how'],
                description: 'The 6 W field to set'
              },
              value: { type: 'string', description: 'The text the user confirmed for the field' },
              path: { type: 'string', description: 'Project path. Sets session context for subsequent calls.' }
            },
            required: ['field', 'value'],
            additionalProperties: false
          }
        },
        {
          name: 'faf_check',
          description: 'Inspect the human_context fields and rate each empty/generic/good. Returns the ratings; with protect it records the good fields in _protected_fields as an advisory list (other tools do not enforce it), with unlock it clears that list. Use this to gauge context quality.',
          annotations: {
            title: 'Check .faf Health',
            readOnlyHint: false,
            destructiveHint: false,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {
              protect: { type: 'boolean', description: 'Record good fields in _protected_fields (advisory; other tools do not enforce it)' },
              unlock: { type: 'boolean', description: 'Clear the _protected_fields list' },
              path: { type: 'string', description: 'Project path. Sets session context for subsequent calls.' }
            },
            additionalProperties: false
          }
        },
        {
          name: 'faf_context',
          description: 'Set or show the active project path that later faf_ project tools resolve against (faf_read and faf_write resolve relative paths against the server\'s working directory instead). Returns the current context path. Call this once at the start of a session so the project tools target the right project.',
          annotations: {
            title: 'View Context',
            readOnlyHint: true,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'Set active project path. If omitted, shows current context.' }
            },
            additionalProperties: false
          }
        },
        {
          name: 'faf_go',
          description: 'Drive a project.faf to 100% through a guided interview — returns the next questions for the missing human-context and goal fields, each with faf-cli\'s suggestion from the repo and its source, then applies the answers the user confirmed. Returns the updated score after each round. Use this to close the gap to a complete context when auto-detection cannot fill the human slots.',
          annotations: {
            title: 'Guided Setup',
            readOnlyHint: false,
            destructiveHint: false,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'Project path. Sets session context for subsequent calls.' },
              answers: {
                type: 'object',
                description: 'Answers to apply. Keys are field paths (e.g., "project.goal", "human_context.why"), values are the text the user confirmed. If provided, applies answers and returns new score.',
                additionalProperties: { type: 'string' }
              }
            },
            additionalProperties: false
          }
        },
        {
          name: 'faf_auto',
          description: 'Run the setup pipeline in one call — init or merge, stack detection, CLAUDE.md, and score — taking a project from no context to a scored project.faf plus CLAUDE.md; faf_go closes the human slots. Returns the final AI-readiness score and what was created. Use this as the fast path on a fresh project; use the individual tools when you need finer control.',
          annotations: {
            title: 'Auto-detect Context',
            readOnlyHint: false,
            destructiveHint: false,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'Project path. Sets session context for subsequent calls.' }
              // `force` used to be declared here; handleFafAuto never read it.
              // faf_auto merges into an existing project.faf non-destructively
              // and there is no overwrite mode to switch on.
            },
            additionalProperties: false
          }
        },
        {
          name: 'faf_dna',
          description: 'Show and record your FAF DNA journey — the score evolution of this project.faf from birth to today (e.g. 22% → 85% → 100%). Creates .faf-dna on the first call and appends a milestone when the score changes.',
          annotations: {
            title: 'View Project DNA',
            readOnlyHint: false,
            destructiveHint: false,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'Project path. Sets session context for subsequent calls.' }
            },
            additionalProperties: false
          }
        },
        {
          name: 'faf_formats',
          description: 'Scan the project for tech-stack signals across 150+ manifest types (package.json, Cargo.toml, pyproject.toml, go.mod, and more). Returns the detected formats, the stack signature and faf-cli\'s slot-fill hints. Use this to see what stack detection finds.',
          annotations: {
            title: 'List Formats',
            readOnlyHint: true,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'Project path. Sets session context for subsequent calls.' },
              json: { type: 'boolean', description: 'Return results as JSON' }
            },
            additionalProperties: false
          }
        },
        {
          name: 'faf_quick',
          description: 'Lightning-fast .faf creation - One-liner format: "name, description, language, framework, hosting" (the description is the goal: the user\'s own words; faf_go asks for the six W\'s)',
          annotations: {
            title: 'Quick Create',
            readOnlyHint: false,
            destructiveHint: false,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'Project path. Sets session context for subsequent calls.' },
              input: { type: 'string', description: 'Quick input: "project-name, description, language, framework, hosting" (minimum: name, description)' },
              force: { type: 'boolean', description: 'Force overwrite existing .faf file' }
            },
            required: ['input'],
            additionalProperties: false
          }
        },
        {
          name: 'faf_doctor',
          description: 'Diagnose a project.faf setup — report missing files, the real score with populated/active slot counts, and common configuration issues, each with a fix. Returns a checklist. Use this when your score is low and you need to know why.',
          annotations: {
            title: 'Diagnose Issues',
            readOnlyHint: true,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'Project path. Sets session context for subsequent calls.' }
            },
            additionalProperties: false
          }
        },
        // ============================================================================
        // INTEROP TOOLS — landed in faf-mcp 2.0.0 (The Interop MCP for Context); ported from faf-cli 4.5.0 via claude-faf-mcp 4.5.0
        // ============================================================================
        {
          name: 'faf_agents',
          description: 'Import AGENTS.md (the OpenAI/Codex convention) into project.faf, or write it from project.faf. Returns the merged or written result for the chosen action. Use this to keep a Codex/OpenAI-style AGENTS.md and your .faf in agreement from one source.',
          annotations: {
            title: 'Sync AGENTS.md',
            readOnlyHint: false,
            destructiveHint: false,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {
              action: { type: 'string', enum: ['import', 'export', 'sync'], description: 'Action: import (AGENTS.md -> .faf; merge:true writes it into project.faf), export (.faf -> AGENTS.md), sync (re-writes AGENTS.md from .faf; export with force)' },
              force: { type: 'boolean', description: 'Update the faf-managed block in an existing file (content outside it is preserved)' },
              merge: { type: 'boolean', description: 'Write the imported data into project.faf (without it, import only reports the section count and writes nothing)' },
              path: { type: 'string', description: 'Project path. Sets session context for subsequent calls.' }
            },
            required: ['action'],
            additionalProperties: false
          }
        },
        {
          name: 'faf_cursor',
          description: 'Import .cursorrules (the Cursor IDE convention) into project.faf, or write it from project.faf. Returns the merged or written result for the chosen action. Use this to keep Cursor rules and your .faf in agreement from one source.',
          annotations: {
            title: 'Sync .cursorrules',
            readOnlyHint: false,
            destructiveHint: false,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {
              action: { type: 'string', enum: ['import', 'export', 'sync'], description: 'Action: import (.cursorrules -> .faf; merge:true writes it into project.faf), export (.faf -> .cursorrules), sync (re-writes .cursorrules from .faf; export with force)' },
              force: { type: 'boolean', description: 'Update the faf-managed block in an existing file (content outside it is preserved)' },
              merge: { type: 'boolean', description: 'Write the imported data into project.faf (without it, import only reports the section count and writes nothing)' },
              path: { type: 'string', description: 'Project path. Sets session context for subsequent calls.' }
            },
            required: ['action'],
            additionalProperties: false
          }
        },
        {
          name: 'faf_gemini',
          description: 'Import GEMINI.md (the Google Gemini CLI convention) into project.faf, or write it from project.faf. Returns the merged or written result for the chosen action. Use this to keep a Gemini context file and your .faf in agreement from one source.',
          annotations: {
            title: 'Sync GEMINI.md',
            readOnlyHint: false,
            destructiveHint: false,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {
              action: { type: 'string', enum: ['import', 'export', 'sync'], description: 'Action: import (GEMINI.md -> .faf; merge:true writes it into project.faf), export (.faf -> GEMINI.md), sync (re-writes GEMINI.md from .faf; export with force)' },
              force: { type: 'boolean', description: 'Update the faf-managed block in an existing file (content outside it is preserved)' },
              merge: { type: 'boolean', description: 'Write the imported data into project.faf (without it, import only reports the section count and writes nothing)' },
              path: { type: 'string', description: 'Project path. Sets session context for subsequent calls.' }
            },
            required: ['action'],
            additionalProperties: false
          }
        },
        {
          name: 'faf_conductor',
          description: 'Import/Export between conductor/ directory (Google Conductor) and project.faf - AI interop!',
          annotations: {
            title: 'Sync Conductor',
            readOnlyHint: false,
            destructiveHint: true,
            openWorldHint: false
          },
          inputSchema: {
            type: 'object',
            properties: {
              action: { type: 'string', enum: ['import', 'export'], description: 'Action: import (conductor/ -> .faf), export (.faf -> conductor/)' },
              force: { type: 'boolean', description: 'Force overwrite existing files' },
              merge: { type: 'boolean', description: 'Write the imported data into project.faf (without it, import only reports the section count and writes nothing)' },
              path: { type: 'string', description: 'Project path. Sets session context for subsequent calls.' }
            },
            required: ['action'],
            additionalProperties: false
          }
        },
        {
          name: 'faf_git',
          description: 'Author a project.faf from any public GitHub repository URL — fetches the repo and extracts its stack and context. Returns the authored .faf. Use this to bootstrap context for a project you have the URL for but not cloned locally.',
          annotations: {
            title: 'Extract from GitHub',
            readOnlyHint: false,
            destructiveHint: true,
            openWorldHint: true
          },
          inputSchema: {
            type: 'object',
            properties: {
              url: { type: 'string', description: 'GitHub repository URL (e.g., https://github.com/owner/repo or owner/repo)' },
              path: { type: 'string', description: 'Output directory for the authored project.faf. If omitted, returns content without writing.' },
              force: { type: 'boolean', description: 'Overwrite an existing project.faf at path (without it, faf_git refuses)' }
            },
            required: ['url'],
            additionalProperties: false
          }
        },
      ] as Tool[];

    // Core-tier gate: advertise only the Core by default; FAF_TOOLS=all (or
    // FAF_EXTENDED=1) exposes the full set. Dispatch in callTool keeps every
    // tool callable by name regardless — the gate only shapes tools/list.
    const showAll = process.env.FAF_TOOLS === 'all' || process.env.FAF_EXTENDED === '1';
    return { tools: showAll ? allTools : allTools.filter((t) => CORE_TOOLS.has(t.name)) };
  }

  async callTool(name: string, args: any): Promise<CallToolResult> {
    // Input validation
    if (!name || typeof name !== 'string') {
      throw new Error('Tool name must be a non-empty string');
    }
    
    try {
    switch (name) {
      case 'faf_status':
        return await this.handleFafStatus(args);
      case 'faf_score':
        return await this.handleFafScore(args);
      case 'faf_init':
        return await this.handleFafInit(args);
      case 'faf_trust':
        return await this.handleFafTrust(args);
      case 'faf_sync':
        return await this.handleFafSync(args);
      case 'faf_bi_sync': // pre-3.0.1 name: still callable, never listed
      case 'faf_claude':
        return await this.handleFafClaude(args);
      case 'faf_clear':
        return await this.handleFafClear(args);
      case 'faf_debug':
        return await this.handleFafDebug(args);
      case 'faf_about':
        return await this.handleFafAbout(args);
      case 'faf_what':
        return await this.handleFafWhat(args);
      case 'faf_read': {
        // Handle faf_read specially to set context when reading project.faf files
        const readResult = await fileHandlers.faf_read(args);
        // If reading a project.faf file, set the session context
        if (args?.path && (args.path.includes('project.faf') || args.path.endsWith('.faf'))) {
          this.getProjectPath(args.path);
        }
        return readResult;
      }
      case 'faf_chat':
        return await this.handleFafChat(args);
      case 'faf_write':
        return await fileHandlers.faf_write(args);
      case 'faf_list':
        return await this.handleFafList(args);
      case 'faf_guide':
        return await this.handleFafGuide(args);
      case 'faf_readme':
        return await this.handleFafReadme(args);
      case 'faf_human_add':
        return await this.handleFafHumanAdd(args);
      case 'faf_check':
        return await this.handleFafCheck(args);
      case 'faf_context':
        return await this.handleFafContext(args);
      case 'faf_go':
        return await this.handleFafGo(args);
      case 'faf_auto':
        return await this.handleFafAuto(args);
      case 'faf_dna':
        return await this.handleFafDna(args);
      case 'faf_formats':
        return await this.handleFafFormats(args);
      case 'faf_quick':
        return await this.handleFafQuick(args);
      case 'faf_doctor':
        return await this.handleFafDoctor(args);
      // Interop tools (faf-mcp 2.0.0; ported from faf-cli 4.5.0 via claude-faf-mcp 4.5.0)
      case 'faf_agents':
        return await this.handleFafAgents(args);
      case 'faf_cursor':
        return await this.handleFafCursor(args);
      case 'faf_gemini':
        return await this.handleFafGemini(args);
      case 'faf_conductor':
        return await this.handleFafConductor(args);
      case 'faf_git':
        return await this.handleFafGit(args);
      default:
        throw new Error(`Unknown tool: ${name}`);
    }
    } catch (err) {
      // Central catch for path-confinement violations from getProjectPath()
      // (CWE-22/73/200). Anything else propagates unchanged.
      if (err instanceof PathConfinementError) {
        return { content: [{ type: 'text', text: `PATH DENIED\n\n${err.message}` }], isError: true };
      }
      throw err;
    }
  }

  private async handleFafStatus(args: any): Promise<CallToolResult> {
    // Native implementation - no CLI needed!
    const cwd = this.getProjectPath(args?.path);

    try {
      const fafResult = await findFafFile(cwd);

      if (!fafResult) {
        return {
          content: [{
            type: 'text',
            text: `🤖 FAF Project Status:\n\n❌ No FAF file found in ${cwd}\n💡 Run faf_init to create project.faf`
          }]
        };
      }

      const fafContent = fs.readFileSync(fafResult.path, 'utf-8');
      const lines = fafContent.split('\n').slice(0, 20);

      return {
        content: [{
          type: 'text',
          text: `🤖 FAF Project Status:\n\n✅ ${fafResult.filename} found in ${cwd}\n\nContent preview:\n${lines.join('\n')}`
        }]
      };
    } catch (error: any) {
      return {
        content: [{
          type: 'text',
          text: `🤖 FAF Project Status:\n\n❌ Error: ${error.message}`
        }],
        isError: true
      };
    }
  }

  private async handleFafScore(args: any): Promise<CallToolResult> {
    // v2.1.1: single-sourced from faf-cli's real scorer — same number `faf
    // score` (CLI) and the championship handler emit. The legacy file-
    // presence pseudo-score (40 + 30 + 15 + 14, capped at 100) is dead.
    // Headline format carries both `FAF SCORE: <n>/100` AND `(<n>%)` so the
    // AERO parity regex AND any consumer scanning for the legacy `\d+%`
    // form continue to match. Invalid/unreadable .faf paths return an
    // honest `0/100 (0%)` with a diagnostic — no fake numbers, no crash.
    const cwd = this.getProjectPath(args?.path);
    const { findFafFile, readFafRaw, scoreFafYaml, getNextTier } = await fafCli;

    const fafPath = findFafFile(cwd);
    if (!fafPath) {
      return {
        content: [
          {
            type: 'text',
            text:
              `FAF SCORE: 0/100 (0%)  ♡ no .faf\n\n` +
              `No \`.faf\` found in \`${cwd}\`.\n` +
              `Run \`faf_init\` to create one — then \`faf_score\` reports the real score.`,
          },
        ],
      };
    }

    // Strip ANSI from tier indicator (faf-cli emits colored glyphs).
    // eslint-disable-next-line no-control-regex
    const strip = (s: string): string => s.replace(/\x1b\[[0-9;]*m/g, '').trim();

    let raw: string;
    try {
      raw = readFafRaw(fafPath);
    } catch (error: any) {
      return {
        content: [
          {
            type: 'text',
            text:
              `FAF SCORE: 0/100 (0%)  ○ UNREADABLE\n\n` +
              `Could not read \`${fafPath}\`: ${error?.message ?? String(error)}`,
          },
        ],
        isError: true,
      };
    }

    let result: ReturnType<Awaited<typeof fafCli>['scoreFafYaml']>;
    try {
      result = scoreFafYaml(raw);
    } catch (error: any) {
      // Invalid .faf content (malformed YAML, etc.) — honest 0 score with a
      // diagnostic, not a fake number. The output still carries `0%` so
      // downstream regex matchers like `/\d+%/` find a percentage token.
      return {
        content: [
          {
            type: 'text',
            text:
              `FAF SCORE: 0/100 (0%)  ○ INVALID\n\n` +
              `\`${fafPath}\` couldn't be parsed as a valid .faf YAML:\n` +
              `  ${error?.message ?? String(error)}\n\n` +
              `Re-run \`faf_init\` with force: true to write a fresh, valid file.`,
          },
        ],
        isError: true,
      };
    }

    const score = result.score;
    const tierDisplay = strip(result.tier.indicator);
    const next = getNextTier(score);
    const nextTierDisplay = next ? `${strip(next.indicator)} (${next.threshold}%)` : null;

    // Progress bar — same width/style as the championship handler.
    const barWidth = 24;
    const filled = Math.max(0, Math.min(barWidth, Math.round((score / 100) * barWidth)));
    const progressBar = '█'.repeat(filled) + '░'.repeat(barWidth - filled);

    // Headline carries both `/100` AND `(%)` so multiple matchers stay happy.
    let output =
      `FAF SCORE: ${score}/100 (${score}%)  ${tierDisplay}\n` +
      `${progressBar} ${score}%\n` +
      `${result.populated}/${result.active} slots populated` +
      (nextTierDisplay ? `  ·  next: ${nextTierDisplay}` : '  ·  top tier') +
      `\n\n` +
      `Scored by faf-cli — the same context your AI reads.`;

    if (args?.details) {
      const populatedSlots = Object.entries(result.slots)
        .filter(([, state]) => state === 'populated')
        .map(([slot]) => slot);
      const emptySlots = Object.entries(result.slots)
        .filter(([, state]) => state === 'empty')
        .map(([slot]) => slot);
      const ignoredSlots = Object.entries(result.slots)
        .filter(([, state]) => state === 'slotignored')
        .map(([slot]) => slot);

      output += `\n\n--- Slot breakdown ---\n`;
      output += `Populated (${populatedSlots.length}): ${populatedSlots.join(', ') || '(none)'}\n`;
      output += `Empty (${emptySlots.length}): ${emptySlots.join(', ') || '(none)'}\n`;
      output += `Ignored (${ignoredSlots.length}): ${ignoredSlots.join(', ') || '(none)'}`;
      if (score < 100 && emptySlots.length > 0) {
        output += `\n\nTip: fill empty slots or mark them \`slotignored\` to climb tiers.`;
      }
    }

    return {
      content: [
        {
          type: 'text',
          text: output,
        },
      ],
    };
  }

  private async handleFafInit(args: any): Promise<CallToolResult> {
    // faf_init is `faf init`: the same exported faf-cli steps the CLI command
    // runs (assembleFreshFaf detects the folder → writeFaf → readFafRaw →
    // scoreFafYaml), on the folder the path resolves to. Until 3.0.1 this
    // wrote its own legacy template (no format version, `project:` as a
    // plain string) that scored 0% whatever the folder held, failed faf_trust and
    // crashed faf_go. The folder rules of `faf init` are applied below; its
    // .faf-dna birth record is not (faf_dna writes that on its first call).
    try {
      // No path: the session's current directory, as the description says
      // (#117; it used to fall back to ~/Projects/unnamed-project). "~", "."
      // and ".." are folders, not project names. "my-app", "~/Projects/my-app"
      // and "/full/path" resolve as before. Home, / and ~/Projects itself are
      // refused below, as `faf init` refuses them.
      const userInput = args?.path;
      const noPath = userInput === undefined || userInput === null || userInput === '';
      // The working folder can be relative (FAF_WORKING_DIR=my-app): resolve it,
      // so it is a folder, never read as a project name.
      const wd = pathModule.resolve(this.engineAdapter.getWorkingDirectory());
      const asFolder = noPath
        ? wd
        : userInput === '~'
          ? os.homedir()
          : userInput === '.' || userInput === '..'
            ? pathModule.resolve(wd, userInput)
            : null;
      const resolution = resolveProjectPath(asFolder ?? userInput);

      let targetDir = resolution.projectPath;
      const refuse = (text: string): CallToolResult => ({ content: [{ type: 'text', text: `🚀 FAF Initialization:\n\n❌ ${text}` }], isError: true });

      // The same folder rules as `faf init` (faf-cli is the source of truth),
      // all checked before any folder is created:
      // 1. FAF_ALLOWED_ROOTS, when set, is honoured (through symlinks).
      try {
        // The real folder (through symlinks): every check below runs on it.
        targetDir = confinePath(targetDir);
      } catch (err) {
        if (err instanceof PathConfinementError) {return { content: [{ type: 'text', text: `PATH DENIED\n\n${err.message}` }], isError: true };}
        throw err;
      }
      // 2. Never the home folder or / (faf-cli isNonProjectRoot), and never
      //    the ~/Projects folder itself: a name that comes out empty ("!!!"),
      //    or "." on a server whose working folder fell back to ~/Projects.
      const { isNonProjectRoot, projectRootProblem } = await fafCli;
      if (isNonProjectRoot(targetDir)) {
        return refuse(`${targetDir} is your home folder or the filesystem root, not a project, so nothing was written. Pass path: the project's folder, e.g. ~/Projects/my-app.`);
      }
      const projectsDir = getProjectsDirectory();
      const realProjectsDir = fs.existsSync(projectsDir) ? fs.realpathSync(projectsDir) : pathModule.resolve(projectsDir);
      if (pathModule.resolve(targetDir) === realProjectsDir) {
        return refuse(`${targetDir} is the folder your projects live in, not a project, so nothing was written. Pass a project name or path, e.g. ~/Projects/my-app.`);
      }
      // 3. A new project.faf goes only in a project's root folder (faf-cli
      //    projectRootProblem, 8.16): a new folder outside a git repo is a
      //    root; a subfolder of a repo without its own manifest is not. A file
      //    already there is the user's (force replaces it).
      const hasFaf = fs.existsSync(pathModule.join(targetDir, 'project.faf')) || fs.existsSync(pathModule.join(targetDir, '.faf'));
      if (!hasFaf) {
        const problem = projectRootProblem(targetDir);
        if (problem !== null) {return refuse(`${problem} Nothing was changed.`);}
      }

      // Create the folder when it isn't there: how a new project starts from a
      // host with no `cd`.
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
      const fafPath = pathModule.join(targetDir, 'project.faf');

      // Check if any FAF file exists and force flag
      const existingFaf = await findFafFile(targetDir);
      if (existingFaf && !args?.force) {
        return {
          content: [{
            type: 'text',
            text: `🚀 FAF Initialization:\n\n⚠️ ${existingFaf.filename} already exists in ${targetDir}\n💡 Use force: true to overwrite`
          }]
        };
      }

      const { assembleFreshFaf, writeFaf, readFafRaw, scoreFafYaml } = await fafCli;
      writeFaf(fafPath, assembleFreshFaf(targetDir));
      const score = scoreFafYaml(readFafRaw(fafPath));

      // Like `cd` + `faf init`: the new project becomes the current one, so the
      // next steps printed below (faf_score, faf_claude, faf_go) act on it.
      this.engineAdapter.setWorkingDirectory(targetDir);

      // Pomelli-style success confirmation with path resolution info
      const pathConfirmation = formatPathConfirmation(resolution);
      const sourceExplanation = resolution.source === 'user-name'
        ? `\n\n💡 Smart resolution: "${userInput}" → ${targetDir}`
        : '';

      const initNote = await this.suggestionLine(targetDir, fafPath);

      return {
        content: [{
          type: 'text',
          text: `🚀 FAF Initialization:\n\n✅ Created project.faf\n📊 ${score.score}/100 (${score.populated}/${score.active} slots populated) — ${score.tier.name}\n${initNote ? `\n${initNote}\n` : ''}\n${pathConfirmation}${sourceExplanation}\n\n🍊 Vitamin Context activated!\n⚡ FAFFLESS AI ready!\n\n🏁 Next steps:\n  • Run faf_score for AI-readiness score\n  • Run faf_claude to write CLAUDE.md\n  • Run faf_go to fill the gaps`
        }]
      };
    } catch (error: any) {
      return {
        content: [{
          type: 'text',
          text: `🚀 FAF Initialization:\n\n❌ Error: ${error.message}`
        }],
        isError: true
      };
    }
  }

  /**
   * v3.0: was `this.engineAdapter.callEngine('trust')` — no bundled 'trust'
   * branch exists in engine-adapter.ts, so this fell straight through to
   * the ambient-PATH shell-out fallback (`which faf`, then execAsync).
   * faf-cli itself has no `trust` subcommand at all — on any host where an
   * unrelated `faf`-named binary sits first on PATH (verified live on this
   * machine: Rust "FAFb"), this either hard-errors on an "unrecognized
   * subcommand" or, worse, silently "succeeds" with that tool's own output.
   * Rewired onto the bundled faf-cli bridge — bundled faf-cli only, never
   * ambient PATH — composing `validateFaf` (structural integrity) +
   * `scoreFafYaml` (trust metrics) directly, matching the tool's own
   * description ("structural integrity and field consistency... trust
   * metrics"). No CLI subcommand to shell out to even exists for this.
   */
  private async handleFafTrust(_args: any): Promise<CallToolResult> {  // ✅ FIXED: Prefixed unused args
    const cwd = this.getProjectPath();
    const { findFafFile: findFaf, readFaf, readFafRaw, validateFaf, scoreFafYaml } = await fafCli;

    const fafPath = findFaf(cwd);
    if (!fafPath) {
      return {
        content: [{
          type: 'text',
          text: `🔒 FAF Trust Validation:\n\n❌ No .faf found in ${cwd}\n💡 Run faf_init to create one — then faf_trust reports real trust metrics.`
        }]
      };
    }

    let raw: string;
    let data: unknown;
    try {
      raw = readFafRaw(fafPath);
      data = readFaf(fafPath);
    } catch (error: any) {
      return {
        content: [{
          type: 'text',
          text: `🔒 FAF Trust Validation:\n\n❌ Could not read ${fafPath}: ${error?.message ?? String(error)}`
        }],
        isError: true
      };
    }

    const validation = validateFaf(data);
    let output = validation.valid
      ? `✅ Required fields present (faf_version, project.name) — no validation errors.`
      : `❌ ${validation.errors.length} issue${validation.errors.length === 1 ? '' : 's'} found:\n` +
        validation.errors.map((e) => `   • ${e}`).join('\n');

    try {
      const score = scoreFafYaml(raw);
      output += `\n\n📊 ${score.score}/100 (${score.populated}/${score.active} slots populated) — ${score.tier.name}`;
    } catch {
      // Score is a bonus signal here; a validation-only result is still honest.
    }

    return {
      content: [{
        type: 'text',
        text: `🔒 FAF Trust Validation:\n\n${output}`
      }],
      isError: !validation.valid
    };
  }

  private async handleFafSync(args: any): Promise<CallToolResult> {
    // Set project context if path provided
    if (args?.path) {
      this.getProjectPath(args.path);
    }
    // `apply` maps to the bundled sync command's --auto; without it the
    // command only reports what would change.
    const result = await this.engineAdapter.callEngine('sync', args?.apply ? ['--auto'] : []);

    if (!result.success) {
      return {
        content: [{
          type: 'text',
          text: `🔄 FAF Sync:\n\nFailed to sync: ${result.error}`
        }],
        isError: true
      };
    }

    // A dry run carries the fields it would change: list them by name, so the
    // agent sees what `apply: true` would write instead of a bare count.
    const changes = result.data?.changes;
    const shown = (v: unknown): string =>
      v === undefined || v === null || v === '' ? '(empty)' : typeof v === 'string' ? v : JSON.stringify(v);
    const output = Array.isArray(changes) && changes.length > 0
      ? `${result.data.message}\n` +
        changes.map((c: { path: string; oldValue: unknown; newValue: unknown }) =>
          `• ${c.path}: ${shown(c.oldValue)} → ${shown(c.newValue)}`).join('\n')
      : typeof result.data === 'string'
        ? result.data
        : result.data?.output || JSON.stringify(result.data, null, 2);

    // The goal and six W's are never synced (faf-cli 8.10.0): say what faf-cli
    // suggests for them, for the user to confirm with faf_go.
    const note = await this.suggestionLine(this.engineAdapter.getWorkingDirectory());

    return {
      content: [{
        type: 'text',
        text: `🔄 FAF Sync:\n\n${output}${note ? `\n\n${note}` : ''}`
      }]
    };
  }

  private async handleFafClaude(args: any): Promise<CallToolResult> {
    // Set project context if path provided. A folder that isn't there is
    // refused here: the session's previous folder is never written instead.
    if (args?.path) {
      const dir = this.getProjectPath(args.path);
      if (!fs.existsSync(dir)) {
        return {
          content: [{ type: 'text', text: `🔗 FAF → CLAUDE.md:\n\nNo folder at ${dir}, so CLAUDE.md was not written.` }],
          isError: true,
        };
      }
    }

    // auto / watch / force used to be declared here too; none of them was
    // ever read by the command, so the schema no longer promises them.
    const claudeArgs: string[] = [];

    // v3.0 fix: the tool's own schema advertises agents/cursor/gemini/all,
    // but before 3.0 they were never forwarded to the engine adapter —
    // the tool silently ignored them and only ever wrote CLAUDE.md.
    if (args?.agents) {
      claudeArgs.push('--agents');
    }
    if (args?.cursor) {
      claudeArgs.push('--cursor');
    }
    if (args?.gemini) {
      claudeArgs.push('--gemini');
    }
    if (args?.copilot) {
      claudeArgs.push('--copilot');
    }
    if (args?.all) {
      claudeArgs.push('--all');
    }

    const result = await this.engineAdapter.callEngine('claude', claudeArgs);

    if (!result.success) {
      return {
        content: [{
          type: 'text',
          text: `🔗 FAF → CLAUDE.md:\n\nCould not write CLAUDE.md: ${result.error}`
        }],
        isError: true
      };
    }

    // The command's message (it carries "FAF Score: N%") plus the files it
    // wrote, one per line — not the raw result object.
    const filesChanged: string[] = Array.isArray(result.data?.filesChanged) ? result.data.filesChanged : [];
    const output = typeof result.data === 'string'
      ? result.data
      : `${result.data?.message ?? ''}` +
        (filesChanged.length > 0 ? `\n\nFiles written:\n${filesChanged.map((f) => `• ${f}`).join('\n')}` : '');

    return {
      content: [{
        type: 'text',
        text: `🔗 FAF → CLAUDE.md:\n\n${output}`
      }]
    };
  }

  /**
   * v3.0: was `this.engineAdapter.callEngine('clear', clearArgs)` — no
   * bundled 'clear' branch exists in engine-adapter.ts, so this fell
   * straight through to the ambient-PATH shell-out fallback. Worse: even
   * when a real faf-cli WAS first on PATH, its actual `clear` subcommand
   * only clears `faf-git-*` temp directories from the OS tmpdir (see
   * ~/FAF/cli/src/commands/clear.ts) — entirely unrelated to this tool's
   * own cache/todos/backups semantics. There was never a correct backing
   * implementation for this tool's contract, on any PATH.
   *
   * Rewired as a genuinely local operation — no CLI dependency, bundled or
   * ambient, at all. `cache` clears the one real cache path this codebase
   * writes (~/.faf-cli-cache, faf-core/utils/technical-credit.ts). The
   * schema used to advertise `todos` and `backups` as well; no persisted todo
   * list or backup-file store exists anywhere in faf-mcp, so those flags are
   * gone rather than answered with a made-up "cleared".
   */
  private async handleFafClear(args: any): Promise<CallToolResult> {
    const wantCache = !!args?.cache;
    const wantAll = !!args?.all || !wantCache;

    const lines: string[] = [];

    if (wantCache || wantAll) {
      // HOME/USERPROFILE first (Node's own os.homedir() precedence; Bun's ignores a
      // runtime override) so a test can redirect the home dir instead of
      // deleting from the developer's real one.
      const home = process.env.HOME || process.env.USERPROFILE || os.homedir();
      const cacheDir = pathModule.join(home, '.faf-cli-cache');
      const creditCache = pathModule.join(cacheDir, 'technical-credit.json');
      if (fs.existsSync(creditCache)) {
        fs.rmSync(creditCache, { force: true });
        lines.push(`✅ cache: cleared ${creditCache}`);
      } else {
        lines.push('✅ cache: nothing to clear');
      }
    }

    return {
      content: [{
        type: 'text',
        text: `🧹 FAF Clear:\n\n${lines.join('\n')}`
      }]
    };
  }

  private async handleFafAbout(_args: any): Promise<CallToolResult> {  // ✅ FIXED: Prefixed unused args
    // Stop FAFfing about and get the facts!
    const packageInfo = {
      name: 'faf-mcp',
      version: VERSION,
      description: 'We ARE the C in MCP. I - The formula that changes everything.',
      author: 'FAF Team (team@faf.one)',
      website: 'https://faf.one',
      npm: 'https://www.npmjs.com/package/faf-mcp'
    };

    const aboutText = `well seeing as you clearly have time to burn, faf is about saving your AI time, how is that working out...

faff about (v., Brit.) — what your AI does for 20 minutes relearning your project, every session.
.faf (n.) — what stops it. Same four letters, opposite outcomes.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🤖 .faf = project DNA for AI
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

WHAT IS .FAF?
• .faf = Foundational AI-context Format
• Like JPEG for images, .faf for AI context
• The dot (.) means it's a file format!

🧡 Trust: Context verified
⚡️ Speed: Authored in <29ms
SPEEDY AI you can TRUST!

Version ${packageInfo.version}

Just like JPEG makes images portable,
.faf makes projects AI-readable.

HOW IT WORKS:
1. Drop a file or paste the path
2. Create .faf (Foundational AI-context Format)
3. Ask your AI to run faf_claude
4. You're done⚡

🩵 You just made your AI happy
🧡⚡️ SPEEDY AI you can TRUST!`;

    return {
      content: [{
        type: 'text',
        text: aboutText
      }]
    };
  }

  private async handleFafWhat(_args: any): Promise<CallToolResult> {  // ✅ FIXED: Prefixed unused args
    const whatText = `.faf = project DNA for AI

WHAT: .faf = Foundational AI-context Format
      (The dot means it's a file format, like .jpg or .pdf)

WHY:  Just like JPEG makes images viewable everywhere,
      .faf makes projects understandable by AI.

HOW:  Run faf_init or faf_auto on any project to create one.
      Run 'faf_score' to check AI-readiness (target: 100%).

REMEMBER: Always use ".faf" with the dot - it's a FORMAT!

🧡⚡️ SPEEDY AI you can TRUST!`;

    return {
      content: [{
        type: 'text',
        text: whatText
      }]
    };
  }

  private async handleFafDebug(_args: any): Promise<CallToolResult> {  // ✅ FIXED: Prefixed unused args
    try {
      const fs = await import('fs');

      const cwd = this.engineAdapter.getWorkingDirectory();
      const debugInfo = {
        workingDirectory: cwd,
        canWrite: false,
        // Every tool runs on the faf-cli bundled in node_modules — report
        // that, not whatever `which faf` happens to find on PATH.
        fafVersion: bundledFafCliVersion(),
        permissions: {} as any,
        enginePath: this.engineAdapter.getEnginePath(),
      };
      
      // Check write permissions — an access check, never a probe file in the
      // user's workspace.
      try {
        fs.accessSync(cwd, fs.constants.W_OK);
        debugInfo.canWrite = true;
      } catch (error) {
        debugInfo.permissions.writeError = error instanceof Error ? error.message : String(error);
      }
      
      // Check for existing FAF file (v1.2.0: project.faf, *.faf, or .faf)
      const fafResult = await findFafFile(cwd);
      const hasFaf = fafResult !== null;

      const debugOutput = `🔍 faf-mcp Debug Information:

📂 Working Directory: ${debugInfo.workingDirectory}
✏️ Write Permissions: ${debugInfo.canWrite ? '✅ writable' : '❌ not writable'}
${debugInfo.permissions.writeError ? `   Error: ${debugInfo.permissions.writeError}\n` : ''}🤖 FAF Engine Path: ${debugInfo.enginePath}
📋 faf-cli (bundled): ${debugInfo.fafVersion ? `v${debugInfo.fafVersion}` : '❌ not found in node_modules — reinstall faf-mcp'}
📄 FAF File: ${hasFaf ? `✅ ${fafResult.filename} exists` : '❌ Not found (run faf_init)'}

💡 Quick Start:
   1. If .faf file missing: use faf_init or faf_auto
   2. To check AI-readiness: use faf_score
`;
      
      return {
        content: [{
          type: 'text',
          text: debugOutput
        }]
      };
    } catch (error) {
      return {
        content: [{
          type: 'text',
          text: `🔍 faf-mcp Debug Failed: ${error instanceof Error ? error.message : String(error)}`
        }],
        isError: true
      };
    }
  }

  private async handleFafChat(_args: any): Promise<CallToolResult> {
    // DEPRECATED: the host IS the chat — a chat-shim MCP tool is redundant.
    // Un-advertised in listTools; this stub stays so anyone still wired gets a
    // clear signal, not a crash. The old body shelled `faf chat` via the engine
    // subprocess (a command faf-cli no longer ships) — removing it ends that dead shell.
    return {
      content: [{
        type: 'text',
        text:
          'faf_chat is retired — the host is your chat, just talk here. ' +
          'For FAF: faf_init / faf_score / faf_sync, or "ask questions" to build context.',
      }],
    };
  }

  private async handleFafGuide(_args: any): Promise<CallToolResult> {
    const guide = `# FAF MCP - your MCP host Guide

## Path Convention (CRITICAL)
**Default**: \`~/Projects/[project-name]/project.faf\`

**Project name from:**
1. AI inference (README, files, context)
2. User statement
3. User custom path (always wins)

**Example Flow:**
- User uploads README for "Heritage Club Dubai"
- Infer: \`~/Projects/heritage-club-dubai/project.faf\`
- Confirm: "Creating at ~/Projects/heritage-club-dubai/"

## Real Filesystem Only
- ✅ \`~/Projects/my-app/\`
- ❌ \`/mnt/user-data/\` (container paths)
- ❌ \`/home/claude/\` (container paths)

## Commands
Call these MCP tools:
- \`faf_init\` (path) - create project.faf (infer path from context)
- \`faf_auto\` - init or merge, stack detection, CLAUDE.md, and score in one call
- \`faf_score\` - show AI-readiness
- \`faf_go\` - guided questions for the human slots, to 100%
- \`faf_sync\` - reconcile project.faf with package.json (dry-run; \`apply: true\` writes)
- \`faf_claude\` - write CLAUDE.md from project.faf (\`all: true\` also writes AGENTS.md, .cursorrules, GEMINI.md, .github/copilot-instructions.md)

## UX Rules
1. **Don't offer option menus** - just solve it
2. **Infer project name** from context
3. **Suggest Projects path** if ambiguous
4. **User path always wins**
5. **No CLI talk** - you ARE the FAF system

## Quick Patterns

**User uploads README:**
→ Infer project name
→ Create at \`~/Projects/[name]/project.faf\`
→ Confirm location

**User gives path:**
→ Use exactly as provided
→ No validation needed

**No context available:**
→ Ask once: "Project name or path?"
→ Use Projects convention with answer

## Username Detection
- Check \`$HOME\` environment
- Default to \`~/Projects/\` structure
- Works across macOS/Linux/Windows

## Test Your Understanding
❌ "I need more information" (when README uploaded)
❌ "Option 1, Option 2, Option 3..." (option menus)
❌ Creating files in \`/mnt/user-data/\`
✅ "Creating FAF for [project] at ~/Projects/[name]/"
✅ Using context to infer and act
✅ Real filesystem paths only`;

    return {
      content: [{
        type: 'text',
        text: guide
      }]
    };
  }

  private async handleFafList(args: any): Promise<CallToolResult> {
    try {
      const fs = await import('fs');
      const path = await import('path');

      // Parse arguments
      const targetPath = args?.path || this.engineAdapter.getWorkingDirectory();
      const filter = args?.filter || 'dirs';
      const depth = args?.depth || 1;
      const showHidden = args?.showHidden || false;

      // Expand tilde
      const expandedPath = targetPath.startsWith('~')
        ? path.join(os.homedir(), targetPath.slice(1))
        : targetPath;

      const resolvedPath = path.resolve(expandedPath);

      // Check if directory exists
      if (!fs.existsSync(resolvedPath)) {
        return {
          content: [{
            type: 'text',
            text: `❌ Directory not found: ${resolvedPath}`
          }],
          isError: true
        };
      }

      // Check if it's actually a directory
      const stats = fs.statSync(resolvedPath);
      if (!stats.isDirectory()) {
        return {
          content: [{
            type: 'text',
            text: `❌ Not a directory: ${resolvedPath}`
          }],
          isError: true
        };
      }

      // Scan directory
      const results: Array<{name: string; path: string; hasFaf: boolean; isDir: boolean}> = [];

      const scanDir = (dirPath: string, currentDepth: number) => {
        if (currentDepth > depth) return;

        const entries = fs.readdirSync(dirPath);

        for (const entry of entries) {
          // Skip hidden files unless requested
          if (!showHidden && entry.startsWith('.')) continue;

          const fullPath = path.join(dirPath, entry);
          const entryStats = fs.statSync(fullPath);
          const isDir = entryStats.isDirectory();

          // Check for project.faf
          const hasFaf = isDir && fs.existsSync(path.join(fullPath, 'project.faf'));

          // Apply filter
          if (filter === 'faf' && !hasFaf) continue;
          if (filter === 'dirs' && !isDir) continue;

          results.push({
            name: entry,
            path: fullPath,
            hasFaf,
            isDir
          });

          // Recurse if needed
          if (isDir && currentDepth < depth) {
            scanDir(fullPath, currentDepth + 1);
          }
        }
      };

      scanDir(resolvedPath, 1);

      // Sort: FAF projects first, then alphabetically
      results.sort((a, b) => {
        if (a.hasFaf && !b.hasFaf) return -1;
        if (!a.hasFaf && b.hasFaf) return 1;
        return a.name.localeCompare(b.name);
      });

      // Format output
      let output = `📁 ${resolvedPath}\n\n`;

      if (results.length === 0) {
        output += '(empty)\n';
      } else {
        for (const item of results) {
          const indent = item.path.split('/').length - resolvedPath.split('/').length - 1;
          const prefix = '  '.repeat(indent);
          const icon = item.isDir ? '📁' : '📄';
          const status = item.hasFaf ? '✅ project.faf' : '';

          output += `${prefix}${icon} ${item.name}`;
          if (status) output += ` ${status}`;
          output += '\n';
        }
      }

      output += `\nTotal: ${results.length} items`;
      if (filter === 'faf') {
        const fafCount = results.filter(r => r.hasFaf).length;
        output += ` (${fafCount} with project.faf)`;
      }

      return {
        content: [{
          type: 'text',
          text: output
        }]
      };
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      return {
        content: [{
          type: 'text',
          text: `❌ Failed to list directory: ${errorMessage}`
        }],
        isError: true
      };
    }
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // Human Context Tools (parity with faf-cli v3.2.0)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /** What the reply says about the goal and 6 Ws (faf-cli 8.10.0): faf-cli's
   *  note when suggestions wait, pointed at faf_go; otherwise which are still
   *  empty; '' when all seven hold words. */
  private async suggestionLine(dir: string, fafPath?: string): Promise<string> {
    const { suggestionNote, readFaf, isPlaceholder } = await fafCli;
    let faf: Record<string, unknown> | undefined;
    try { faf = readFaf(fafPath ?? pathModule.join(dir, 'project.faf')); } catch { faf = undefined; }
    const note = suggestionNote(dir, faf);
    if (note) {return note.replace("'faf go'", 'faf_go');}
    const mapping = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
    const project = mapping(faf?.project);
    const hc = mapping(faf?.human_context);
    const values = [project.goal, ...['who', 'what', 'why', 'where', 'when', 'how'].map((w) => hc[w])];
    const empty = values.filter((v) => v === undefined || v === null || (typeof v === 'string' && (v.trim() === '' || isPlaceholder(v)))).length;
    if (empty === 0) {return '';}
    if (empty === 7) {return "The goal and six W's are empty: faf_go asks for them.";}
    return `${empty} of the goal and six W's ${empty === 1 ? 'is' : 'are'} empty: faf_go asks for ${empty === 1 ? 'it' : 'them'}.`;
  }

  private async handleFafReadme(args: any): Promise<CallToolResult> {
    try {
      const cwd = this.getProjectPath(args?.path);

      // The .faf the suggestions read: slots that already hold words are skipped.
      const fafResult = await findFafFile(cwd);
      if (!fafResult) {
        return {
          content: [{
            type: 'text',
            text: `📖 FAF README Extraction:\n\n❌ No project.faf found in ${cwd}\n💡 Run faf_init first`
          }],
          isError: true
        };
      }

      // faf-cli 8.10.0: the goal and 6 Ws are the user's. suggestIntent reads
      // README.md, package.json and Cargo.toml and returns each suggestion with
      // its source. Nothing is written, apply or not.
      const { suggestIntent, readFaf } = await fafCli;
      let faf: Record<string, unknown> | undefined;
      try { faf = readFaf(fafResult.path); } catch { faf = undefined; }
      const suggested = Object.entries(suggestIntent(cwd, faf as any) as Record<string, { value: string; source: string }>);

      let output = `📖 FAF README Extraction\n\n`;
      if (suggested.length === 0) {
        output += `No suggestions for the empty goal or six W's in this repo.\n`;
      } else {
        output += `Suggestions for the goal and six W's (from the repo, not yet confirmed):\n`;
        for (const [slot, sug] of suggested) {
          output += `  ${slot}: ${sug.value}  (${sug.source})\n`;
        }
      }
      output += `\n💡 These are the user's slots: nothing was written${args?.apply || args?.force ? ' (apply and force are accepted and write nothing since faf-cli 8.10.0)' : ''}. Ask the user, then send only what they confirm as faf_go answers.`;
      return { content: [{ type: 'text', text: output }] };
    } catch (error: any) {
      return {
        content: [{ type: 'text', text: `📖 FAF README Extraction:\n\n❌ Error: ${error.message}` }],
        isError: true
      };
    }
  }

  private async handleFafHumanAdd(args: any): Promise<CallToolResult> {
    try {
      const { field, value } = args;

      if (!field || !value) {
        return {
          content: [{
            type: 'text',
            text: `🧡 FAF Human Set:\n\n❌ Both field and value are required\n💡 Example: field="who", value="Development team"`
          }],
          isError: true
        };
      }

      const validFields = ['who', 'what', 'why', 'where', 'when', 'how'];
      if (!validFields.includes(field)) {
        return {
          content: [{
            type: 'text',
            text: `🧡 FAF Human Set:\n\n❌ Invalid field: ${field}\n💡 Valid fields: ${validFields.join(', ')}`
          }],
          isError: true
        };
      }

      const cwd = this.getProjectPath(args?.path);
      const fafResult = await findFafFile(cwd);

      if (!fafResult) {
        return {
          content: [{
            type: 'text',
            text: `🧡 FAF Human Add:\n\n❌ No project.faf found in ${cwd}\n💡 Run faf_init first`
          }],
          isError: true
        };
      }

      const fafContent = fs.readFileSync(fafResult.path, 'utf-8');
      const yaml = await import('yaml');
      const fafData = yaml.parse(fafContent) || {};

      if (!fafData.human_context) {
        fafData.human_context = {};
      }

      fafData.human_context[field] = value;
      fs.writeFileSync(fafResult.path, yaml.stringify(fafData), 'utf-8');

      return {
        content: [{
          type: 'text',
          text: `🧡 FAF Human Set:\n\n✅ Set ${field.toUpperCase()} = "${value}"\n📁 Updated: ${fafResult.filename}`
        }]
      };
    } catch (error: any) {
      return {
        content: [{ type: 'text', text: `🧡 FAF Human Set:\n\n❌ Error: ${error.message}` }],
        isError: true
      };
    }
  }

  private async handleFafCheck(args: any): Promise<CallToolResult> {
    try {
      const cwd = this.getProjectPath(args?.path);
      const fafResult = await findFafFile(cwd);

      if (!fafResult) {
        return {
          content: [{
            type: 'text',
            text: `🔍 FAF Check:\n\n❌ No project.faf found in ${cwd}\n💡 Run faf_init first`
          }],
          isError: true
        };
      }

      const fafContent = fs.readFileSync(fafResult.path, 'utf-8');
      const yaml = await import('yaml');
      const fafData = yaml.parse(fafContent) || {};
      const humanContext = fafData.human_context || {};
      const protectedFields: string[] = fafData._protected_fields || [];

      const fields = ['who', 'what', 'why', 'where', 'when', 'how'];

      // Handle --unlock
      if (args?.unlock) {
        fafData._protected_fields = [];
        fs.writeFileSync(fafResult.path, yaml.stringify(fafData), 'utf-8');
        return {
          content: [{
            type: 'text',
            text: `🔓 FAF Check:\n\n✅ Cleared _protected_fields\n📁 Updated: ${fafResult.filename}`
          }]
        };
      }

      // Assess quality
      const assessField = (value: string | null): string => {
        if (!value || value.trim() === '') return 'empty';
        if (value.length < 10) return 'generic';
        if (value.length > 20) return 'good';
        return 'generic';
      };

      const qualities: Record<string, string> = {};
      for (const field of fields) {
        qualities[field] = assessField(humanContext[field]);
      }

      // Handle --protect. _protected_fields is an advisory list: it is
      // recorded here and nothing else in faf-mcp reads it.
      if (args?.protect) {
        const toProtect = fields.filter(f => qualities[f] === 'good');
        if (toProtect.length === 0) {
          return {
            content: [{
              type: 'text',
              text: `🔒 FAF Check:\n\n⚠️ No fields rated good — nothing recorded in _protected_fields`
            }]
          };
        }
        fafData._protected_fields = [...new Set([...protectedFields, ...toProtect])];
        fs.writeFileSync(fafResult.path, yaml.stringify(fafData), 'utf-8');
        return {
          content: [{
            type: 'text',
            text: `🔒 FAF Check:\n\n✅ Recorded ${toProtect.length} field(s) in _protected_fields: ${toProtect.join(', ')}\nℹ️ Advisory only — other tools do not enforce it.\n📁 Updated: ${fafResult.filename}`
          }]
        };
      }

      // Default: show quality report
      const icons: Record<string, string> = {
        empty: '⬜', generic: '◻️', good: '◼️'
      };

      let output = `🔍 FAF Human Context Quality\n\n`;
      for (const field of fields) {
        const q = qualities[field];
        const locked = protectedFields.includes(field) ? '🔒' : '  ';
        const value = humanContext[field] || '(empty)';
        const displayValue = value.length > 40 ? value.substring(0, 37) + '...' : value;
        output += `${icons[q]} ${locked} ${field.toUpperCase().padEnd(6)} ${displayValue}\n`;
      }

      const goodCount = fields.filter(f => qualities[f] === 'good').length;
      const emptyCount = fields.filter(f => qualities[f] === 'empty').length;

      output += `\n📊 Quality: ${Math.round((goodCount / fields.length) * 100)}%\n`;
      if (protectedFields.length > 0) {
        output += `🔒 _protected_fields (advisory, not enforced): ${protectedFields.join(', ')}\n`;
      }
      if (emptyCount > 0) {
        output += `\n💡 faf_go asks the user for the empty slots, with faf-cli's suggestions`;
      }

      return { content: [{ type: 'text', text: output }] };
    } catch (error: any) {
      return {
        content: [{ type: 'text', text: `🔍 FAF Check:\n\n❌ Error: ${error.message}` }],
        isError: true
      };
    }
  }

  private async handleFafContext(args: any): Promise<CallToolResult> {
    try {
      if (args?.path) {
        // Set the new context
        const newPath = this.getProjectPath(args.path);
        const fafResult = await findFafFile(newPath);

        return {
          content: [{
            type: 'text',
            text: `📂 FAF Context Set:\n\n✅ Active project: ${newPath}\n${fafResult ? `✅ project.faf found: ${fafResult.filename}` : '⚠️ No project.faf in this directory'}\n\n💡 Later faf_ project tools use this context (faf_read / faf_write resolve relative paths against the server's working directory)`
          }]
        };
      } else {
        // Show current context
        const currentPath = this.engineAdapter.getWorkingDirectory();
        const fafResult = await findFafFile(currentPath);

        return {
          content: [{
            type: 'text',
            text: `📂 FAF Current Context:\n\n📁 Active project: ${currentPath}\n${fafResult ? `✅ project.faf: ${fafResult.filename}` : '⚠️ No project.faf found'}\n\n💡 Use path parameter to change context`
          }]
        };
      }
    } catch (error: any) {
      return {
        content: [{ type: 'text', text: `📂 FAF Context:\n\n❌ Error: ${error.message}` }],
        isError: true
      };
    }
  }

  /**
   * faf_go - Guided interview to 100% (Trophy)
   *
   * Two-phase operation:
   * 1. Without answers: Returns questions for missing fields
   * 2. With answers: Applies answers to .faf file and returns new score
   */
  private async handleFafGo(args: any): Promise<CallToolResult> {
    const yaml = await import('yaml');
    const cwd = this.getProjectPath(args?.path);

    try {
      // Find .faf file
      const fafResult = await findFafFile(cwd);

      if (!fafResult) {
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              needsInit: true,
              context: 'faf_go',
              message: 'No project.faf found. Run faf_init first to create project DNA.',
              suggestion: 'Use faf_init to create project.faf, then use faf_go to reach 100%.'
            }, null, 2)
          }]
        };
      }

      const fafContent = fs.readFileSync(fafResult.path, 'utf-8');
      const fafData = yaml.parse(fafContent) || {};

      // Single-source the HUMAN interview from faf-cli's canonical SIX_WS_INTERVIEW
      // (8 = the 6Ws + name + goal; public since 6.9.0). This is THE 6Ws — human-
      // only context that can't be derived. main_language + stack are NOT here:
      // they're SOURCED by Turbo-Cat (faf-cli's separate STACK_INTERVIEW if ever
      // needed), never asked of a human. (Decision: single-source the 8-Q 6Ws
      // Interview, wolfejam 2026-06-10 — language is not on the human side.)
      const { SIX_WS_INTERVIEW, isPlaceholder, scoreFafYaml, suggestIntent } = await fafCli;
      const QUESTION_REGISTRY: Record<string, (typeof SIX_WS_INTERVIEW)[number]> =
        Object.fromEntries(SIX_WS_INTERVIEW.map((q) => [q.path, q]));

      // Priority order for questions
      const priorityOrder = [
        'project.goal',
        'human_context.why',
        'human_context.who',
        'human_context.what',
        'project.name',
        'project.main_language',
        'stack.database',
        'stack.hosting',
        'stack.frontend',
        'stack.backend',
        'human_context.where',
        'human_context.when',
        'human_context.how'
      ];

      // Helper to get nested value
      const getNestedValue = (obj: any, path: string): any => {
        const parts = path.split('.');
        let value = obj;
        for (const part of parts) {
          if (value && typeof value === 'object' && part in value) {
            value = value[part];
          } else {
            return undefined;
          }
        }
        return value;
      };

      // Helper to set nested value
      const setNestedValue = (obj: any, path: string, value: any): void => {
        const parts = path.split('.');
        let current = obj;
        for (let i = 0; i < parts.length - 1; i++) {
          const part = parts[i];
          // Checked above: a missing or empty parent becomes a block.
          if (!Object.hasOwn(current, part) || current[part] === null || current[part] === '') {
            current[part] = {};
          }
          current = current[part];
        }
        current[parts[parts.length - 1]] = value;
      };

      // Empty = what the scorer calls empty. faf-cli's isPlaceholder is the one
      // rule the kernel scores by; a local list ('TBD', 'Unknown', ...) drifted
      // from it in both directions and made faf_go's numbers disagree with
      // faf_score on the same file. slotignored is inactive, never asked.
      const isEmpty = (value: unknown): boolean => isPlaceholder(value) && value !== 'slotignored';

      // One score function, period: the real scorer on the real bytes.
      const scoreOf = (raw: string): number => scoreFafYaml(raw).score;
      const tierLabel = (score: number): string =>
        score >= 100 ? '✪ Trophy — 100% AI-Readiness' :
        score >= 99 ? '★ Gold' :
        score >= 95 ? '◆ Silver' :
        score >= 85 ? '◇ Bronze — production ready' :
        score >= 70 ? '● Green — solid foundation' : '📈 Keep going!';

      // PHASE 2: Apply answers if provided
      // null is no answers, as before (a client may send null for an unused
      // optional argument): the questions come back.
      if (args?.answers !== undefined && args?.answers !== null) {
        // Only real slots, only text, and never through __proto__,
        // constructor or prototype. One bad key refuses the whole call and
        // nothing is written (as claude-faf-mcp 7.2.1).
        const { SLOT_BY_PATH } = await fafCli;
        const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);
        const answers: unknown = args.answers;
        const rejected: string[] = [];
        const entries: Array<{ path: string; value: string }> = [];
        if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
          rejected.push('answers must be an object: slot path → answer text');
        } else {
          const seen = new Map<string, string>();
          for (const [key, value] of Object.entries(answers as Record<string, unknown>)) {
            const segments = key.split('.');
            const safe = !segments.some((seg) => seg === '' || FORBIDDEN.has(seg));
            const slot = safe ? SLOT_BY_PATH.get(key) : undefined;
            const asked = safe && Object.hasOwn(QUESTION_REGISTRY, key);
            if (!slot && !asked) {
              rejected.push(`${JSON.stringify(key)} is not a slot faf_go fills (use a slot path such as "project.goal", "human_context.why" or "stack.database")`);
              continue;
            }
            if (typeof value !== 'string') {
              rejected.push(`${key}: the answer must be text, not ${Array.isArray(value) ? 'a list' : value === null ? 'null' : typeof value}`);
              continue;
            }
            if (value.trim() === '') {continue;}
            // The kernel scores the on-wire key: a Mk4 name is written there.
            const onWire = slot ? slot.path : key;
            const other = seen.get(onWire);
            if (other !== undefined) {
              rejected.push(`${other} and ${key} both answer ${onWire}; send one`);
              continue;
            }
            // A parent that holds text (human_context: "…") is the user's:
            // refused, never replaced with a block.
            const parts = onWire.split('.');
            let node: unknown = fafData;
            let blocked: string | null = null;
            for (let i = 0; i < parts.length - 1 && !blocked; i++) {
              const next = node && typeof node === 'object' ? (node as Record<string, unknown>)[parts[i]] : undefined;
              const isBlock = next !== null && typeof next === 'object' && !Array.isArray(next);
              const isEmpty = next === undefined || next === null || next === '';
              if (!isBlock && !isEmpty) {blocked = parts.slice(0, i + 1).join('.');}
              node = next;
            }
            if (blocked) {
              rejected.push(`${key}: ${blocked} in the file holds a value, not a block of fields; fix the file first`);
              continue;
            }
            seen.set(onWire, key);
            entries.push({ path: onWire, value: value.trim() });
          }
        }
        if (rejected.length > 0) {
          return {
            content: [{ type: 'text', text: `🎯 FAF Go:\n\n❌ Nothing was written:\n${rejected.map((r) => `  • ${r}`).join('\n')}` }],
            isError: true
          };
        }
        if (entries.length === 0) {
          return {
            content: [{ type: 'text', text: `🎯 FAF Go:\n\nNo answers to write: nothing was written. Send each slot path with the text the user confirmed.` }]
          };
        }

        let appliedCount = 0;
        for (const { path: fieldPath, value } of entries) {
          setNestedValue(fafData, fieldPath, value);
          appliedCount++;
        }

        // Write updated file, then score the bytes that were written.
        fs.writeFileSync(fafResult.path, yaml.stringify(fafData), 'utf-8');
        const newScore = scoreOf(fs.readFileSync(fafResult.path, 'utf-8'));
        const celebration = tierLabel(newScore);

        return {
          content: [{
            type: 'text',
            text: `🎯 FAF Go - Answers Applied!\n\n✅ Updated ${appliedCount} field(s) in ${fafResult.filename}\n📊 New Score: ${newScore}%\n${celebration}\n\n${newScore < 100 ? '💡 Run faf_go again to continue to 100%.' : '✨ Your AI now has complete context!'}`
          }]
        };
      }

      // PHASE 1: Analyze and return questions — the canonical 6Ws (SIX_WS_INTERVIEW),
      // scoped to slots that are empty AND active (slotignored is never asked).
      const missingFields: string[] = SIX_WS_INTERVIEW
        .filter((q) => isEmpty(getNestedValue(fafData, q.path)))
        .map((q) => q.path);

      // Current score — the same number faf_score reports for this file.
      const currentScore = scoreOf(fafContent);

      // Already at 100%?
      if (currentScore >= 100) {
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              complete: true,
              score: 100,
              message: '✪ Trophy: 100% AI-Readiness.',
              context: 'faf_go'
            }, null, 2)
          }]
        };
      }

      // No missing fields but score < 100? Content quality issue
      if (missingFields.length === 0) {
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              score: currentScore,
              message: `Score is ${currentScore}%. All fields filled but content may need enhancement.`,
              suggestion: 'Use faf_go or faf_human_add to improve content quality.',
              context: 'faf_go'
            }, null, 2)
          }]
        };
      }

      // Sort by priority
      const prioritizedFields = missingFields.sort((a, b) => {
        const aIdx = priorityOrder.indexOf(a);
        const bIdx = priorityOrder.indexOf(b);
        if (aIdx === -1) return 1;
        if (bIdx === -1) return -1;
        return aIdx - bIdx;
      });

      // faf-cli 8.10.0: the goal and 6 Ws are the user's. Each question carries
      // faf-cli's suggestion from the repo and its source ('' when none), to
      // offer the user; only what they confirm comes back as answers.
      const repoSuggestions = suggestIntent(cwd, fafData) as Record<string, { value: string; source: string }>;

      // Build questions
      const questions = prioritizedFields.map(field => {
        const reg = QUESTION_REGISTRY[field];
        const fromRepo = repoSuggestions[field];
        return {
          field,
          suggested: fromRepo?.value ?? '',
          source: fromRepo?.source ?? '',
          question: reg.question,
          header: reg.header,
          type: reg.type,
          required: reg.required,
          options: reg.options
        };
      });

      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            needsInput: true,
            context: 'faf_go - guided path to 100%',
            currentScore,
            targetScore: 100,
            questionsRemaining: questions.length,
            questions,
            instructions: 'Ask the user each question, offering the suggestion (and its source) where there is one, then call faf_go again with the answers parameter: only what the user confirms or writes, never a suggestion they have not confirmed.'
          }, null, 2)
        }]
      };

    } catch (error: any) {
      return {
        content: [{ type: 'text', text: `🎯 FAF Go:\n\n❌ Error: ${error.message}` }],
        isError: true
      };
    }
  }

  /**
   * faf_auto - ONE COMMAND TO RULE THEM ALL
   * Zero to Championship in one command
   *
   * v3.0: composes faf-cli's own `faf auto` chain — `updateExistingFaf` on an
   * existing file, `assembleFreshFaf` on a new one, `writeFaf` for the bytes,
   * `renderClaudeMd`/`writeClaudeMd` for CLAUDE.md — plus the same
   * `scoreFafYaml` faf_score reads. Previously this handler ran a bespoke
   * bootstrap template plus a local `calculateSimpleScore` pseudo-scorer,
   * which could (and did) report a different score than faf_score for the
   * identical file in the same server run. NEVER reimplement detection or
   * scoring here — compose faf-cli, exactly like faf_score/faf_formats do.
   */
  private async handleFafAuto(args: any): Promise<CallToolResult> {
    const startTime = Date.now();
    const cwd = this.getProjectPath(args?.path);
    const path = await import('path');

    try {
      const steps: string[] = [];

      const {
        readFaf,
        readFafRaw,
        scoreFafYaml,
        assembleFreshFaf,
        updateExistingFaf,
        writeFaf,
        syncClaudeMd,
        factsRefFor,
        legacyStampNoteAt,
      } = await fafCli;

      // Step 1: an existing <cwd>/project.faf and its real "before" score.
      // Only this folder's project.faf, as `faf auto` reads it: a project.faf
      // one folder up or a legacy .faf is never rewritten with this folder's
      // detection; a new project.faf is created here instead.
      const here = path.join(cwd, 'project.faf');
      const existingPath = fs.existsSync(here) ? here : null;
      const beforeScore = existingPath ? scoreFafYaml(readFafRaw(existingPath)).score : 0;
      steps.push(existingPath ? `✅ Found ${path.basename(existingPath)}` : '✅ Will create project.faf');

      // Step 2: exactly what faf-cli's own `faf auto` does — an existing file
      // is updated with updateExistingFaf (existing values win; interrogated →
      // detected → Turbo-Cat fill the empty stack slots; since faf-cli 8.10.0
      // the goal and six W's stay empty for the user), a new one is
      // assembled with assembleFreshFaf — and written with faf-cli's writer,
      // so the bytes match `faf auto` (no runtime `_meta` block, same layout).
      let fafPath: string;
      if (existingPath) {
        fafPath = existingPath;
        writeFaf(fafPath, updateExistingFaf(cwd, readFaf(existingPath)));
        steps.push('✅ Merged fresh facts into existing project.faf (existing values preserved)');
      } else {
        fafPath = path.join(cwd, 'project.faf');
        writeFaf(fafPath, assembleFreshFaf(cwd));
        steps.push('✅ Created project.faf');
      }

      // Step 3: CLAUDE.md — faf-cli's render of the file just written (the
      // same bytes `faf sync` writes), injected non-destructively.
      const claudeExisted = fs.existsSync(path.join(cwd, 'CLAUDE.md'));
      const stampNote = claudeExisted ? legacyStampNoteAt(path.join(cwd, 'CLAUDE.md'), 'CLAUDE.md') : null;
      // `faf sync`'s own call: the facts file named as found, and the
      // @AGENTS.md import when an AGENTS.md sits beside CLAUDE.md.
      syncClaudeMd(cwd, readFaf(fafPath), factsRefFor(cwd, fafPath));
      steps.push(claudeExisted ? '✅ Updated CLAUDE.md (faf-managed block)' : '✅ Created CLAUDE.md');
      if (stampNote) {steps.push(stampNote);}

      // Step 4: final score — same real scorer faf_score reads, on the file
      // just written. By construction this can never disagree with faf_score.
      const newScore = scoreFafYaml(readFafRaw(fafPath)).score;
      const scoreDelta = newScore - beforeScore;

      // Calculate elapsed time
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

      // Format output
      const deltaDisplay = scoreDelta > 0 ? `(+${scoreDelta}%)` : scoreDelta < 0 ? `(${scoreDelta}%)` : '(no change)';

      let output = `⚡️ FAF AUTO\n`;
      output += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
      output += steps.join('\n') + '\n\n';
      output += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
      output += `⏱️ Completed in ${elapsed}s\n`;
      output += `📊 Before: ${beforeScore}% | After: ${newScore}% ${deltaDisplay}\n`;
      output += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;

      if (newScore >= 100) {
        output += `✪ TROPHY — 100% AI-Readiness. Your AI has complete context.\n`;
      } else if (newScore >= 99) {
        output += `★ Gold — 1% to Trophy. Run faf_go to finish.\n`;
      } else if (newScore >= 95) {
        output += `◆ Silver — ${100 - newScore}% to Trophy.\n`;
      } else if (newScore >= 85) {
        output += `◇ Bronze — production ready. ${100 - newScore}% to Trophy.\n`;
      } else if (newScore >= 70) {
        output += `● Green — solid foundation. Run faf_go to climb tiers.\n`;
      } else {
        output += `🚀 Good start! Run faf_go for guided improvement.\n`;
      }

      const autoNote = await this.suggestionLine(cwd, fafPath);
      if (autoNote) {output += `\n${autoNote}\n`;}

      output += `\n💡 Next: faf_score | faf_go | faf_claude`;

      return { content: [{ type: 'text', text: output }] };

    } catch (error: any) {
      return {
        content: [{ type: 'text', text: `⚡️ FAF Auto:\n\n❌ Error: ${error.message}` }],
        isError: true
      };
    }
  }

  /**
   * faf_dna - Show your FAF DNA journey
   * Displays the score evolution from birth to today (e.g. 22% → 85% → 100%)
   */
  private async handleFafDna(args: any): Promise<CallToolResult> {
    const cwd = this.getProjectPath(args?.path);
    const path = await import('path');

    try {
      const dnaPath = path.join(cwd, '.faf-dna');

      // Check if DNA file exists
      if (!fs.existsSync(dnaPath)) {
        // No DNA yet - check if .faf exists
        const fafResult = await findFafFile(cwd);

        if (!fafResult) {
          return {
            content: [{
              type: 'text',
              text: `🧬 FAF DNA Journey\n\n❌ No FAF DNA found\n💡 Run faf_auto to start your journey!`
            }]
          };
        }

        // A .faf-dna that was ever committed is a birth that already happened.
        // Reissuing would replace the certificate; restore it from git instead.
        const history = gitEverTracked(dnaPath);
        if (history.status === 'found') {
          const committed = history.where;
          return {
            content: [{
              type: 'text',
              text: `🧬 FAF DNA Journey\n\n❌ .faf-dna is missing, but git shows it existed (${committed}).\nThe birth certificate is issued once and is not reissued.\n\n💡 Restore it from git instead:\n   git log --all --reflog --diff-filter=AM --oneline -- .faf-dna   (the first line is the latest version, reflog included)\n   git checkout <sha> -- .faf-dna                 (restore that version)`
            }],
            isError: true
          };
        }
        // Fail closed: if git history could not be read in full, a deleted
        // certificate cannot be ruled out, so none is issued.
        if (history.status === 'unknown') {
          return {
            content: [{
              type: 'text',
              text: `🧬 FAF DNA Journey\n\n❌ .faf-dna is missing and git history could not be checked (${history.reason}).\nThe birth certificate is issued once and is not reissued, so faf_dna did not create one.\n\n💡 If .faf-dna existed before, restore it from git:\n   git log --all --reflog --diff-filter=AM --oneline -- .faf-dna   (the first line is the latest version, reflog included)\n   git checkout <sha> -- .faf-dna                 (restore that version)\n💡 If this really is a brand-new project, create the first one with faf-cli:\n   faf init`
            }],
            isError: true
          };
        }
        // Outside git there is no history to check: say so in the reply.
        const noHistoryNote = history.status === 'not-a-repo'
          ? `\n\n⚠️ Not a git repository: no history could be checked, so a lost .faf-dna cannot be told apart from a new project. If this project had a .faf-dna before, replace this one with the restored original.`
          : '';

        // .faf exists but no DNA - create initial DNA. Real scorer — same
        // one faf_score reads — never a local pseudo-score (v3.0 fix).
        const { readFafRaw, scoreFafYaml } = await fafCli;
        const currentScore = scoreFafYaml(readFafRaw(fafResult.path)).score;

        const dna = {
          birthCertificate: {
            born: new Date().toISOString(),
            birthDNA: currentScore,
            birthDNASource: 'auto',
            authenticated: false,
            certificate: `FAF-${new Date().getFullYear()}-${path.basename(cwd).toUpperCase().slice(0, 8)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
          },
          current: {
            score: currentScore,
            version: 'v1.0.0',
            lastSync: new Date().toISOString()
          },
          milestones: [
            { type: 'birth', score: currentScore, date: new Date().toISOString(), version: 'v1.0.0' }
          ],
          format: 'faf-dna-v1'
        };

        // Exclusive create (O_EXCL): the birth certificate is written once.
        // If another call created it in the meantime, that one stands and is
        // the one reported — never a second certificate.
        try {
          fs.writeFileSync(dnaPath, JSON.stringify(dna, null, 2), { flag: 'wx' });
        } catch (err: unknown) {
          if ((err as NodeJS.ErrnoException)?.code !== 'EEXIST') throw err;
          const existing = JSON.parse(fs.readFileSync(dnaPath, 'utf-8')) as {
            birthCertificate?: { birthDNA?: number; born?: string; certificate?: string };
          };
          const bc = existing.birthCertificate ?? {};
          return {
            content: [{
              type: 'text',
              text: `🧬 FAF DNA Journey\n\n🎫 Birth Certificate already exists — not reissued.\n\n📊 Birth DNA: ${bc.birthDNA ?? 0}%\n📅 Born: ${String(bc.born ?? '').split('T')[0]}\n🎫 Certificate: ${bc.certificate ?? 'unknown'}`
            }]
          };
        }

        return {
          content: [{
            type: 'text',
            text: `🧬 FAF DNA Journey\n\n🐣 Birth Certificate Created!\n\n📊 Birth DNA: ${currentScore}%\n📅 Born: ${new Date().toISOString().split('T')[0]}\n🎫 Certificate: ${dna.birthCertificate.certificate}\n\n💡 Your journey begins here! Run faf_auto or faf_go to grow.${noHistoryNote}`
          }]
        };
      }

      // Load existing DNA
      const dnaContent = fs.readFileSync(dnaPath, 'utf-8');
      const dna = JSON.parse(dnaContent);

      // Build journey string
      const birthScore = dna.birthCertificate?.birthDNA || 0;
      let currentScore: number = dna.current?.score || 0;
      const milestones: any[] = dna.milestones || [];
      dna.milestones = milestones;

      // "Current" is the live score of the file on disk, not whatever was
      // stored last time. Nothing else records growth into .faf-dna, so this
      // is where the journey gets its next point.
      const fafResult = await findFafFile(cwd);
      if (fafResult) {
        const { readFafRaw, scoreFafYaml } = await fafCli;
        const live = scoreFafYaml(readFafRaw(fafResult.path)).score;
        if (live !== currentScore) {
          const now = new Date().toISOString();
          dna.current = { ...(dna.current ?? {}), score: live, lastSync: now };
          milestones.push({ type: 'sync', score: live, date: now, version: dna.current.version ?? 'v1.0.0' });
          // birthCertificate is carried over unchanged; temp + rename so a
          // crash mid-write cannot truncate the certificate.
          const tmpDna = `${dnaPath}.tmp-${process.pid}-${Date.now()}`;
          fs.writeFileSync(tmpDna, JSON.stringify(dna, null, 2), { flag: 'wx' });
          fs.chmodSync(tmpDna, fs.statSync(dnaPath).mode & 0o7777); // keep the certificate's mode
          fs.renameSync(tmpDna, dnaPath);
          currentScore = live;
        }
      }

      // Find key milestones
      const _birth = milestones.find((m: any) => m.type === 'birth');
      const peak = milestones.find((m: any) => m.type === 'peak');
      const championship = milestones.find((m: any) => m.type === 'championship');
      const elite = milestones.find((m: any) => m.type === 'elite');

      // Build compact journey
      let journey = `${birthScore}%`;

      if (championship && championship.score !== birthScore) {
        journey += ` → ${championship.score}%`;
      }

      if (elite && (!championship || elite.score !== championship.score)) {
        journey += ` → ${elite.score}%`;
      }

      if (peak) {
        journey += ` → ${peak.score}%`;
        if (currentScore < peak.score) {
          journey += ` ← ${currentScore}%`;
        }
      } else if (currentScore !== birthScore) {
        journey += ` → ${currentScore}%`;
      }

      // Calculate stats
      const birthDate = new Date(dna.birthCertificate?.born || Date.now());
      const daysActive = Math.floor((Date.now() - birthDate.getTime()) / (1000 * 60 * 60 * 24));
      const totalGrowth = currentScore - birthScore;

      let output = `🧬 YOUR FAF DNA\n\n`;
      output += `   ${journey}\n\n`;
      output += `═══════════════════════════════════════════════════\n\n`;
      output += `📊 QUICK STATS\n`;
      output += `   Born: ${birthDate.toISOString().split('T')[0]}\n`;
      output += `   Days Active: ${daysActive}\n`;
      output += `   Total Growth: +${totalGrowth}%\n`;

      if (dna.birthCertificate?.authenticated) {
        output += `   ✅ Authenticated: ${dna.birthCertificate.certificate}\n`;
      } else {
        output += `   ⚠️ Not authenticated\n`;
      }

      output += `\n🧬 MILESTONES\n`;
      const milestoneIcons: Record<string, string> = {
        birth: '🐣', first_save: '💾', doubled: '2️⃣', sync: '🔄',
        championship: '✪', elite: '⭐', peak: '🏔️', perfect: '💎'
      };

      for (const m of milestones) {
        const icon = milestoneIcons[m.type] || '📍';
        const isCurrent = m.score === currentScore;
        output += `   ${icon} ${m.type}: ${m.score}%${isCurrent ? ' ← You are here!' : ''}\n`;
      }

      output += `\n═══════════════════════════════════════════════════\n`;

      // Motivational message
      if (totalGrowth > 70) {
        output += `🚀 Incredible journey! You've transformed your AI context!\n`;
      } else if (totalGrowth > 50) {
        output += `📈 Great progress! Your context is evolving beautifully.\n`;
      } else if (totalGrowth > 0) {
        output += `🌱 Your journey has begun. Every step counts!\n`;
      } else {
        output += `🐣 Just born! Your growth story starts now.\n`;
      }

      return { content: [{ type: 'text', text: output }] };

    } catch (error: any) {
      return {
        content: [{ type: 'text', text: `🧬 FAF DNA:\n\n❌ Error: ${error.message}` }],
        isError: true
      };
    }
  }

  /**
   * faf_formats - TURBO-CAT format discovery
   * Discovers all formats in the project
   */
  private async handleFafFormats(args: any): Promise<CallToolResult> {
    const cwd = this.getProjectPath(args?.path);
    const startTime = Date.now();

    try {
      const analysis = await turboCatDisplay(cwd);
      const elapsed = Date.now() - startTime;

      if (args?.json) {
        // The sum of format priorities is not a FAF score; name it for what
        // it is so no second "score" reaches clients next to faf_score's.
        const { totalIntelligenceScore, ...rest } = analysis;
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ ...rest, formatPriorityTotal: totalIntelligenceScore }, null, 2)
          }]
        };
      }

      // Format human-readable output
      let output = `😽 TURBO-CAT™ Format Discovery\n`;
      output += `═══════════════════════════════════════════════════\n\n`;
      output += `✅ Found ${analysis.discoveredFormats.length} formats in ${elapsed}ms!\n\n`;

      output += `📋 Discovered Formats (A-Z):\n`;
      const sorted = [...analysis.discoveredFormats].sort((a, b) => a.fileName.localeCompare(b.fileName));
      for (const format of sorted) {
        output += `  ✅ ${format.fileName}\n`;
      }

      output += `\n💡 Stack Signature: ${analysis.stackSignature}\n\n`;

      if (Object.keys(analysis.slotFillRecommendations).length > 0) {
        output += `📊 Recommended Slot Fills:\n`;
        for (const [key, value] of Object.entries(analysis.slotFillRecommendations)) {
          output += `  • ${key}: ${value}\n`;
        }
        output += `\n`;
      }

      output += `───────────────────────────────────────────────────\n`;
      output += `😽 TURBO-CAT™: "I detected ${analysis.discoveredFormats.length} formats and made your stack PURRR!"\n`;

      return { content: [{ type: 'text', text: output }] };

    } catch (error: any) {
      return {
        content: [{ type: 'text', text: `😽 TURBO-CAT:\n\n❌ Error: ${error.message}` }],
        isError: true
      };
    }
  }

  /**
  /**
   * faf_quick - Lightning-fast .faf creation
   * One-liner format: "name, description, language, framework, hosting"
   */
  private async handleFafQuick(args: any): Promise<CallToolResult> {
    const cwd = this.getProjectPath(args?.path);
    const path = await import('path');
    const yaml = await import('yaml');
    const startTime = Date.now();

    try {
      const input = args?.input;

      if (!input || typeof input !== 'string') {
        return {
          content: [{
            type: 'text',
            text: `⚡ FAF Quick

Usage: Provide a comma-separated string:
  "project-name, description, language, framework, hosting"

Examples:
  "my-app, e-commerce platform, typescript, react, vercel"
  "api-service, REST API for mobile app, python, fastapi, aws"
  "cli-tool, developer productivity tool, go"

Minimum: name and description. Rest is optional.`
          }]
        };
      }

      // Parse the quick input
      const parts = input.split(',').map((s: string) => s.trim());

      if (parts.length < 2) {
        return {
          content: [{
            type: 'text',
            text: `⚡ FAF Quick: Need at least: project-name, description

Got: "${input}"

Example: "my-app, e-commerce platform"`
          }],
          isError: true
        };
      }

      const projectName = parts[0] || 'my-project';
      const projectGoal = parts[1] || 'Build amazing software';
      // Only what the user gave: no language is written unless they named one.
      const mainLanguage: string | undefined = parts[2] || undefined;
      const framework = parts[3] || 'none';
      const hosting = parts[4] || 'cloud';

      // Check if .faf exists
      const fafPath = path.join(cwd, 'project.faf');
      if (fs.existsSync(fafPath) && !args?.force) {
        return {
          content: [{
            type: 'text',
            text: `⚡ FAF Quick

⚠️ project.faf already exists at: ${fafPath}

Use force: true to overwrite, or use faf_go / faf_human_add to modify.`
          }]
        };
      }
      // A new project.faf goes only in a project's root folder (faf-cli
      // projectRootProblem, 8.16), as faf_init and faf_auto write it.
      if (!fs.existsSync(fafPath) && !fs.existsSync(path.join(cwd, '.faf'))) {
        const { projectRootProblem } = await fafCli;
        const problem = projectRootProblem(cwd);
        if (problem !== null) {
          return { content: [{ type: 'text', text: `⚡ FAF Quick\n\n❌ ${problem} Nothing was changed.` }], isError: true };
        }
      }

      // Detect project type from inputs
      const projectType = this.detectProjectTypeFromQuick(projectGoal, framework, mainLanguage ?? '');

      // Build .faf content
      const fafData: any = {
        faf_version: '3.0',
        project: {
          name: projectName,
          goal: projectGoal,
          ...(mainLanguage ? { main_language: mainLanguage } : {})
        },
        type: projectType,
        version: VERSION,
        initialized_by: 'faf-mcp-quick'
      };

      if (framework && framework !== 'none') {
        fafData.stack = { frontend: framework };
      }

      if (hosting && hosting !== 'cloud') {
        if (!fafData.stack) fafData.stack = {};
        fafData.stack.hosting = hosting;
      }

      // Write the file
      fs.writeFileSync(fafPath, yaml.stringify(fafData), 'utf-8');

      const elapsed = Date.now() - startTime;

      let output = `⚡ FAF Quick - Created in ${elapsed}ms!\n\n`;
      output += `📦 Project: ${projectName}\n`;
      output += `🎯 Purpose: ${projectGoal}\n`;
      const stackShown = [mainLanguage, framework !== 'none' ? framework : undefined].filter(Boolean).join(' + ');
      output += `💻 Stack: ${stackShown || '(not given)'}\n`;
      output += `📍 Type: ${projectType}\n\n`;
      output += `✅ Created: ${fafPath}\n\n`;
      output += `Next steps:\n`;
      output += `  • faf_score - Check AI-readiness\n`;
      output += `  • faf_go - Guided interview to 100%`;

      return { content: [{ type: 'text', text: output }] };

    } catch (error: any) {
      return {
        content: [{ type: 'text', text: `⚡ FAF Quick:\n\n❌ Error: ${error.message}` }],
        isError: true
      };
    }
  }

  /**
   * Helper: Detect project type from quick input
   */
  private detectProjectTypeFromQuick(goal: string, framework: string, language: string): string {
    const fw = framework?.toLowerCase() || '';
    const lang = language?.toLowerCase() || '';
    const g = goal?.toLowerCase() || '';

    // Framework-based detection
    if (fw.includes('react') || fw.includes('next')) return 'react';
    if (fw.includes('vue') || fw.includes('nuxt')) return 'vue';
    if (fw.includes('svelte') || fw.includes('kit')) return 'svelte';
    if (fw.includes('angular')) return 'angular';
    if (fw.includes('fastapi')) return 'python-fastapi';
    if (fw.includes('django')) return 'python-django';
    if (fw.includes('flask')) return 'python-flask';
    if (fw.includes('express')) return 'node-api';

    // Goal-based detection
    if (g.includes('chrome extension') || g.includes('browser extension')) return 'chrome-extension';
    if (g.includes('api') || g.includes('backend')) return 'node-api';
    if (g.includes('cli') || g.includes('command')) return 'cli-tool';
    if (g.includes('library') || g.includes('package')) return 'library';
    if (g.includes('mcp') || g.includes('model context')) return 'mcp-server';

    // Language-based fallback
    if (lang.includes('python')) return 'python';
    if (lang.includes('go')) return 'golang';
    if (lang.includes('rust')) return 'rust';
    if (lang.includes('typescript')) return 'typescript';

    return 'general';
  }

  /**
   * faf_doctor - Health check for .faf setup
   * Diagnose and fix common issues
   */
  private async handleFafDoctor(args: any): Promise<CallToolResult> {
    const cwd = this.getProjectPath(args?.path);
    const path = await import('path');
    const yaml = await import('yaml');

    try {
      interface DiagnosticResult {
        status: 'ok' | 'warning' | 'error';
        message: string;
        fix?: string;
      }

      const results: DiagnosticResult[] = [];

      // Check 1: MCP Version
      results.push({
        status: 'ok',
        message: `faf-mcp version: ${VERSION}`
      });

      // Check 2: .faf file exists
      const fafResult = await findFafFile(cwd);

      if (!fafResult) {
        results.push({
          status: 'error',
          message: 'No .faf file found',
          fix: 'Run: faf_init, faf_quick, or faf_auto to create one'
        });
      } else {
        results.push({
          status: 'ok',
          message: `Found .faf at: ${fafResult.path}`
        });

        // Check 3: .faf file validity
        try {
          const content = fs.readFileSync(fafResult.path, 'utf-8');
          const fafData = yaml.parse(content);

          if (!fafData) {
            results.push({
              status: 'error',
              message: '.faf file is empty',
              fix: 'Run: faf_init with force option to rewrite it'
            });
          } else {
            // Check for required fields
            const missingFields: string[] = [];
            if (!fafData.project?.name && !fafData.project) missingFields.push('project.name');
            if (!fafData.project?.goal) missingFields.push('project.goal');

            if (missingFields.length > 0) {
              results.push({
                status: 'warning',
                message: `Missing important fields: ${missingFields.join(', ')}`,
                fix: 'Run: faf_go to add missing info'
              });
            } else {
              results.push({
                status: 'ok',
                message: '.faf structure is valid'
              });
            }

            // Check 4: Score — real scorer (same one faf_score reads), never
            // a local pseudo-score (v3.0 fix). Slot breakdown included so
            // faf_doctor's "score could be better" fix advice is actionable.
            const { scoreFafYaml } = await fafCli;
            const scoreResult = scoreFafYaml(content);
            const score = scoreResult.score;
            const slotSummary = `${scoreResult.populated}/${scoreResult.active} slots populated`;

            if (score < 30) {
              results.push({
                status: 'error',
                message: `Score too low: ${score}% (${slotSummary})`,
                fix: 'Run: faf_go to improve context'
              });
            } else if (score < 70) {
              results.push({
                status: 'warning',
                message: `Score could be better: ${score}% (${slotSummary})`,
                fix: 'Run faf_go — the target is 100%'
              });
            } else {
              results.push({
                status: 'ok',
                message: `Great score: ${score}% (${slotSummary})`
              });
            }
          }
        } catch {
          results.push({
            status: 'error',
            message: '.faf file is corrupted or invalid YAML',
            fix: 'Run: faf_init with force option to rewrite it'
          });
        }
      }

      // Check 5: CLAUDE.md exists
      const claudePath = path.join(cwd, 'CLAUDE.md');
      if (!fs.existsSync(claudePath)) {
        results.push({
          status: 'warning',
          message: 'No CLAUDE.md file',
          fix: 'Run: faf_auto or faf_claude to write CLAUDE.md'
        });
      } else {
        results.push({
          status: 'ok',
          message: 'CLAUDE.md found'
        });
      }

      // Check 6: Project detection
      const packageJsonPath = path.join(cwd, 'package.json');
      const requirementsPath = path.join(cwd, 'requirements.txt');
      const goModPath = path.join(cwd, 'go.mod');
      const cargoPath = path.join(cwd, 'Cargo.toml');

      if (fs.existsSync(packageJsonPath)) {
        results.push({
          status: 'ok',
          message: 'Node.js/JavaScript project detected'
        });
      } else if (fs.existsSync(requirementsPath)) {
        results.push({
          status: 'ok',
          message: 'Python project detected'
        });
      } else if (fs.existsSync(goModPath)) {
        results.push({
          status: 'ok',
          message: 'Go project detected'
        });
      } else if (fs.existsSync(cargoPath)) {
        results.push({
          status: 'ok',
          message: 'Rust project detected'
        });
      } else {
        results.push({
          status: 'warning',
          message: 'No standard project files detected',
          fix: 'FAF works best with package.json, requirements.txt, go.mod, or Cargo.toml'
        });
      }

      // Build output
      let output = `🏥 FAF Doctor - Health Check\n`;
      output += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;

      let hasErrors = false;
      let hasWarnings = false;

      for (const result of results) {
        const icon = result.status === 'ok' ? '✅' :
                     result.status === 'warning' ? '⚠️' : '❌';

        output += `${icon} ${result.message}\n`;

        if (result.fix) {
          output += `   💡 ${result.fix}\n`;
        }

        if (result.status === 'error') hasErrors = true;
        if (result.status === 'warning') hasWarnings = true;
      }

      output += `\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;

      if (!hasErrors && !hasWarnings) {
        output += `✅ Perfect health — no issues found.`;
      } else if (!hasErrors) {
        output += `🎯 Good health with minor improvements suggested.`;
      } else {
        output += `⚠️ Issues detected. Follow the fixes above.`;
      }

      return { content: [{ type: 'text', text: output }] };

    } catch (error: any) {
      return {
        content: [{ type: 'text', text: `🏥 FAF Doctor:\n\n❌ Error: ${error.message}` }],
        isError: true
      };
    }
  }

  // ============================================================================
  // INTEROP HANDLERS (faf-mcp 2.0.0; ported from faf-cli 4.5.0 via claude-faf-mcp 4.5.0)
  // ============================================================================

  private async handleFafAgents(args: any): Promise<CallToolResult> {
    const cwd = this.getProjectPath(args?.path);
    const action = args?.action || 'sync';

    try {
      const result = await this.engineAdapter.callEngine('agents', [
        cwd,
        `--action=${action}`,
        ...(args?.force ? ['--force'] : []),
        ...(args?.merge ? ['--merge'] : []),
      ]);

      if (!result.success) {
        return {
          content: [{ type: 'text', text: `AGENTS.md ${action}:\n\n❌ ${result.error}` }],
          isError: true
        };
      }

      const data = result.data;
      return {
        content: [{ type: 'text', text: `AGENTS.md ${action}:\n\n✅ ${data?.message || 'Done'}\n⏱️ ${result.duration}ms` }]
      };
    } catch (error: any) {
      return {
        content: [{ type: 'text', text: `AGENTS.md ${action}:\n\n❌ Error: ${error.message}` }],
        isError: true
      };
    }
  }

  private async handleFafCursor(args: any): Promise<CallToolResult> {
    const cwd = this.getProjectPath(args?.path);
    const action = args?.action || 'sync';

    try {
      const result = await this.engineAdapter.callEngine('cursor', [
        cwd,
        `--action=${action}`,
        ...(args?.force ? ['--force'] : []),
        ...(args?.merge ? ['--merge'] : []),
      ]);

      if (!result.success) {
        return {
          content: [{ type: 'text', text: `.cursorrules ${action}:\n\n❌ ${result.error}` }],
          isError: true
        };
      }

      const data = result.data;
      return {
        content: [{ type: 'text', text: `.cursorrules ${action}:\n\n✅ ${data?.message || 'Done'}\n⏱️ ${result.duration}ms` }]
      };
    } catch (error: any) {
      return {
        content: [{ type: 'text', text: `.cursorrules ${action}:\n\n❌ Error: ${error.message}` }],
        isError: true
      };
    }
  }

  private async handleFafGemini(args: any): Promise<CallToolResult> {
    const cwd = this.getProjectPath(args?.path);
    const action = args?.action || 'sync';

    try {
      const result = await this.engineAdapter.callEngine('gemini', [
        cwd,
        `--action=${action}`,
        ...(args?.force ? ['--force'] : []),
        ...(args?.merge ? ['--merge'] : []),
      ]);

      if (!result.success) {
        return {
          content: [{ type: 'text', text: `GEMINI.md ${action}:\n\n❌ ${result.error}` }],
          isError: true
        };
      }

      const data = result.data;
      return {
        content: [{ type: 'text', text: `GEMINI.md ${action}:\n\n✅ ${data?.message || 'Done'}\n⏱️ ${result.duration}ms` }]
      };
    } catch (error: any) {
      return {
        content: [{ type: 'text', text: `GEMINI.md ${action}:\n\n❌ Error: ${error.message}` }],
        isError: true
      };
    }
  }

  private async handleFafConductor(args: any): Promise<CallToolResult> {
    const cwd = this.getProjectPath(args?.path);
    const action = args?.action || 'import';

    try {
      const result = await this.engineAdapter.callEngine('conductor', [
        cwd,
        `--action=${action}`,
        ...(args?.force ? ['--force'] : []),
        ...(args?.merge ? ['--merge'] : []),
      ]);

      if (!result.success) {
        return {
          content: [{ type: 'text', text: `Conductor ${action}:\n\n❌ ${result.error}` }],
          isError: true
        };
      }

      const data = result.data;
      return {
        content: [{ type: 'text', text: `Conductor ${action}:\n\n✅ ${data?.message || 'Done'}\n⏱️ ${result.duration}ms` }]
      };
    } catch (error: any) {
      return {
        content: [{ type: 'text', text: `Conductor ${action}:\n\n❌ Error: ${error.message}` }],
        isError: true
      };
    }
  }

  private async handleFafGit(args: any): Promise<CallToolResult> {
    const url = args?.url;
    if (!url) {
      return {
        content: [{ type: 'text', text: 'faf_git: Missing required parameter "url"' }],
        isError: true
      };
    }

    const outputPath = args?.path ? this.getProjectPath(args.path) : undefined;

    // A new project.faf goes only in a project's root folder (faf-cli
    // projectRootProblem, 8.16): checked before anything is cloned.
    if (outputPath && !fs.existsSync(pathModule.join(outputPath, 'project.faf')) && !fs.existsSync(pathModule.join(outputPath, '.faf'))) {
      const { projectRootProblem } = await fafCli;
      const problem = projectRootProblem(outputPath);
      if (problem !== null) {
        return { content: [{ type: 'text', text: `GitHub Context:\n\n❌ ${problem} Nothing was changed.` }], isError: true };
      }
    }

    try {
      // --force goes last: the engine reads url and the output path from the
      // positional args, flags excluded.
      const result = await this.engineAdapter.callEngine('git', [
        url,
        ...(outputPath ? [outputPath] : []),
        ...(args?.force ? ['--force'] : []),
      ]);

      if (!result.success) {
        return {
          content: [{ type: 'text', text: `GitHub Context:\n\n❌ ${result.error}` }],
          isError: true
        };
      }

      const data = result.data;
      let output = `GitHub Context:\n\n✅ ${data?.message || 'Done'}\n⏱️ ${result.duration}ms`;

      // Include the authored .faf content if no output path (preview mode)
      if (!outputPath && data?.data?.fafContent) {
        output += `\n\n--- Authored project.faf ---\n${data.data.fafContent}`;
      }

      return {
        content: [{ type: 'text', text: output }]
      };
    } catch (error: any) {
      return {
        content: [{ type: 'text', text: `GitHub Context:\n\n❌ Error: ${error.message}` }],
        isError: true
      };
    }
  }

}
