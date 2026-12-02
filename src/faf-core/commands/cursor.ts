/**
 * Cursor Command — Interop (faf-mcp 2.0.0; ported from faf-cli 4.5.0 via claude-faf-mcp 4.5.0)
 *
 * Import/Export/Sync between .cursorrules and project.faf
 * Bundled command — no shell-out; export composes faf-cli in-process.
 */

import path from 'path';
import { promises as fs } from 'fs';
import { findFafFile } from '../utils/file-utils.js';
import { fafCli } from '../../utils/faf-cli-bridge.js';
import { NO_FAF } from './facts-messages.js';
import { existsSync } from 'fs';
import { parse as parseYAML, stringify as stringifyYAML } from '../fix-once/yaml.js';
import {
  cursorImport,
  cursorExport,
  detectCursorRules,
} from '../parsers/cursorrules-parser.js';

export interface CursorCommandResult {
  success: boolean;
  action: 'import' | 'export' | 'sync';
  message: string;
  data?: any;
  warnings?: string[];
}

/**
 * Import .cursorrules into project.faf
 */
export async function cursorImportCommand(
  projectPath: string,
  options: { merge?: boolean } = {}
): Promise<CursorCommandResult> {
  const cursorPath = await detectCursorRules(projectPath);

  if (!cursorPath) {
    return {
      success: false,
      action: 'import',
      message: 'No .cursorrules found in project directory',
    };
  }

  const result = await cursorImport(cursorPath);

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
          message: `Merged .cursorrules into existing .faf (${result.sectionsFound.length} sections)`,
          data: { sectionsFound: result.sectionsFound, merged: true },
          warnings: result.warnings,
        };
      } catch (error) {
        return {
          success: false,
          action: 'import',
          message: `Could not merge .cursorrules into project.faf: ${error instanceof Error ? error.message : String(error)}`,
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
    message: `Parsed .cursorrules (${result.sectionsFound.length} sections) — nothing written; pass merge: true to write it into project.faf`,
    data: { faf: result.faf, sectionsFound: result.sectionsFound },
    warnings: result.warnings,
  };
}

/**
 * Export project.faf to .cursorrules
 */
export async function cursorExportCommand(
  projectPath: string,
  options: { force?: boolean } = {}
): Promise<CursorCommandResult> {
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

  const outputPath = path.join(projectPath, '.cursorrules');
  if (!options.force) {
    try {
      await fs.access(outputPath);
      return {
        success: false,
        action: 'export',
        message: '.cursorrules already exists. Pass force: true to update its faf-managed block (content outside it is kept).',
      };
    } catch {
      // File doesn't exist, proceed
    }
  }

  // faf-cli's reader: numbers as written; broken YAML, a scalar or a list is
  // refused before anything is written; an empty file reads as {}, as in
  // `faf export`. Then the facts-file name `faf export` passes to every writer:
  // `.faf`, `../project.faf`, or `project.faf`.
  const fafData = readFaf(fafPath);
  const factsRef = factsRefFor(projectPath, fafPath);

  const result = await cursorExport(fafData, outputPath, factsRef);

  return {
    success: result.success,
    action: 'export',
    message: result.success
      ? `Exported ${factsRef} to .cursorrules` + (result.warnings.length ? `\n${result.warnings.join('\n')}` : '')
      : 'Export failed',
    data: { filePath: result.filePath },
    warnings: result.warnings,
  };
}

/**
 * Sync .cursorrules <-> project.faf
 */
export async function cursorSyncCommand(
  projectPath: string
): Promise<CursorCommandResult> {
  return await cursorExportCommand(projectPath, { force: true });
}
