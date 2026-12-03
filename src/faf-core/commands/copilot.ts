/**
 * Copilot Command — export only (faf-mcp 4.4.0)
 *
 * Writes .github/copilot-instructions.md from project.faf with faf-cli's own
 * writer: the same bytes `faf export --copilot` writes, facts file named as
 * found. Bundled command — no shell-out; composes faf-cli in-process.
 */

import path from 'path';
import { existsSync } from 'fs';
import { fafCli } from '../../utils/faf-cli-bridge.js';
import { NO_FAF } from './facts-messages.js';

/** Where faf-cli writes GitHub Copilot's instructions, relative to the folder. */
export const COPILOT_FILE = '.github/copilot-instructions.md';

export interface CopilotCommandResult {
  success: boolean;
  action: 'export';
  message: string;
  data?: { filePath: string };
  warnings?: string[];
}

/**
 * Export project.faf to .github/copilot-instructions.md (faf-managed block;
 * every line outside it is kept). Without `force`, an existing file is left
 * alone and the reply says so.
 */
export async function copilotExportCommand(
  projectPath: string,
  options: { force?: boolean } = {}
): Promise<CopilotCommandResult> {
  // faf-cli's lookup, as `faf export` runs it: project.faf or a legacy .faf
  // here, or one folder up. A folder that isn't there finds nothing.
  const { findFafFile, readFaf, factsRefFor, writeCopilotInstructions, legacyStampNoteAt } = await fafCli;
  const fafPath = existsSync(projectPath) ? findFafFile(projectPath) : null;
  if (!fafPath) {
    return { success: false, action: 'export', message: NO_FAF };
  }

  const outputPath = path.join(projectPath, COPILOT_FILE);
  if (!options.force && existsSync(outputPath)) {
    return {
      success: false,
      action: 'export',
      message: `${COPILOT_FILE} already exists. Pass force: true to update its faf-managed block (content outside it is kept).`,
    };
  }

  // faf-cli's reader (numbers as written, broken YAML refused) and the
  // facts-file name `faf export` passes to every writer.
  const fafData = readFaf(fafPath);
  const factsRef = factsRefFor(projectPath, fafPath);
  const note = legacyStampNoteAt(outputPath, 'copilot-instructions.md', undefined, undefined, { root: projectPath });
  writeCopilotInstructions(projectPath, fafData, factsRef);
  const warnings = note ? [note] : [];

  return {
    success: true,
    action: 'export',
    message: `Exported ${factsRef} to ${COPILOT_FILE}` + (warnings.length ? `\n${warnings.join('\n')}` : ''),
    data: { filePath: outputPath },
    warnings,
  };
}
