/**
 * Agents Command — Interop (faf-mcp 2.0.0; ported from faf-cli 4.5.0 via claude-faf-mcp 4.5.0)
 *
 * Import/Export/Sync between AGENTS.md and project.faf
 * Bundled command — no shell-out; export composes faf-cli in-process.
 */

import path from 'path';
import { promises as fs } from 'fs';
import { findFafFile } from '../utils/file-utils.js';
import { fafCli } from '../../utils/faf-cli-bridge.js';
import { IMPORT_HINT, NO_FAF } from './facts-messages.js';
import { existsSync } from 'fs';
import { parse as parseYAML, stringify as stringifyYAML } from '../fix-once/yaml.js';
import {
  agentsImport,
  agentsExport,
  detectAgentsMd,
} from '../parsers/agents-parser.js';

export interface AgentsCommandResult {
  success: boolean;
  action: 'import' | 'export' | 'sync';
  message: string;
  data?: any;
  warnings?: string[];
}

/**
 * Import AGENTS.md into project.faf
 */
export async function agentsImportCommand(
  projectPath: string,
  options: { merge?: boolean } = {}
): Promise<AgentsCommandResult> {
  const agentsPath = await detectAgentsMd(projectPath);

  if (!agentsPath) {
    return {
      success: false,
      action: 'import',
      message: 'No AGENTS.md found in project directory',
    };
  }

  const result = await agentsImport(agentsPath);

  if (!result.success) {
    return {
      success: false,
      action: 'import',
      message: result.warnings.join(', '),
      warnings: result.warnings,
    };
  }

  // If merge mode, read existing .faf and merge
  if (options.merge) {
    const fafPath = await findFafFile(projectPath);
    if (fafPath) {
      try {
        const existingContent = await fs.readFile(fafPath, 'utf-8');
        const existingFaf = parseYAML(existingContent);

        // Merge: spread existing + overlay imported fields
        const merged = {
          ...existingFaf,
          project: {
            ...(existingFaf.project || {}),
            rules: [
              ...(existingFaf.project?.rules || []),
              ...result.faf.project.rules,
            ],
            guidelines: [
              ...(existingFaf.project?.guidelines || []),
              ...result.faf.project.guidelines,
            ],
            codingStyle: [
              ...(existingFaf.project?.codingStyle || []),
              ...result.faf.project.codingStyle,
            ],
          },
        };

        const yamlContent = stringifyYAML(merged);
        await fs.writeFile(fafPath, yamlContent);

        return {
          success: true,
          action: 'import',
          message: `Merged AGENTS.md into existing .faf (${result.sectionsFound.length} sections)`,
          data: { sectionsFound: result.sectionsFound, merged: true },
          warnings: result.warnings,
        };
      } catch (error) {
        return {
          success: false,
          action: 'import',
          message: `Could not merge AGENTS.md into project.faf: ${error instanceof Error ? error.message : String(error)}`,
          warnings: result.warnings,
        };
      }
    }
    // merge was asked for and there is nothing to merge into: say so rather
    // than report a no-op as an import.
    return {
      success: false,
      action: 'import',
      message: 'No project.faf to merge into — run faf_init first',
      warnings: result.warnings,
    };
  }

  // Without merge nothing is written: say exactly that.
  return {
    success: true,
    action: 'import',
    message: `Parsed AGENTS.md (${result.sectionsFound.length} sections) — nothing written; pass merge: true to write it into project.faf`,
    data: { faf: result.faf, sectionsFound: result.sectionsFound },
    warnings: result.warnings,
  };
}

/**
 * Export project.faf to AGENTS.md
 */
export async function agentsExportCommand(
  projectPath: string,
  options: { force?: boolean } = {}
): Promise<AgentsCommandResult> {
  // Check for existing .faf
  // faf-cli's lookup, as `faf export` runs it: project.faf or a legacy .faf
  // here, or one folder up. A folder that isn't there finds nothing.
  const { findFafFile: findFaf, readFaf, factsRefFor } = await fafCli;
  const fafPath = existsSync(projectPath) ? findFaf(projectPath) : null;
  if (!fafPath) {
    return {
      success: false,
      action: 'export',
      message: NO_FAF,
    };
  }

  // Check if AGENTS.md already exists
  const outputPath = path.join(projectPath, 'AGENTS.md');
  if (!options.force) {
    try {
      await fs.access(outputPath);
      return {
        success: false,
        action: 'export',
        message: 'AGENTS.md already exists. Pass force: true to update its faf-managed block (content outside it is kept).',
      };
    } catch {
      // File doesn't exist, proceed
    }
  }

  // Read and parse .faf
  // faf-cli's reader: numbers as written; broken YAML, a scalar or a list is
  // refused before anything is written; an empty file reads as {}, as in
  // `faf export`. Then the facts-file name `faf export` passes to every writer:
  // `.faf`, `../project.faf`, or `project.faf`.
  const fafData = readFaf(fafPath);
  const factsRef = factsRefFor(projectPath, fafPath);

  // Export
  const result = await agentsExport(fafData, outputPath, factsRef);
  // `faf export --agents`'s hint, when a CLAUDE.md beside it doesn't import AGENTS.md yet.
  const { agentsMdBeside, claudeMdImportsAgents } = await fafCli;
  if (result.success && agentsMdBeside(projectPath) && claudeMdImportsAgents(projectPath) === false) {
    result.warnings.push(IMPORT_HINT);
  }

  return {
    success: result.success,
    action: 'export',
    message: result.success
      ? `Exported ${factsRef} to AGENTS.md` + (result.warnings.length ? `\n${result.warnings.join('\n')}` : '')
      : 'Export failed',
    data: { filePath: result.filePath },
    warnings: result.warnings,
  };
}

/**
 * Sync AGENTS.md <-> project.faf (FAF is source of truth by default)
 */
export async function agentsSyncCommand(
  projectPath: string
): Promise<AgentsCommandResult> {
  // FAF is always source of truth in MCP context
  return await agentsExportCommand(projectPath, { force: true });
}
