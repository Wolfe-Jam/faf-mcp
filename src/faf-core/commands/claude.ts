/**
 * Claude Command — writes CLAUDE.md from project.faf, one direction.
 *
 * CLAUDE.md is faf-cli's render of project.faf (the same bytes `faf sync`
 * pushes), injected with faf-cli's injector, so content outside the managed
 * block survives. With agents / cursor / gemini / copilot / all it also writes
 * AGENTS.md, .cursorrules, GEMINI.md and .github/copilot-instructions.md. Nothing here reads CLAUDE.md back
 * into project.faf. Backs the `faf_claude` tool, named `faf_bi_sync` before
 * 3.0.1; the old name claimed a two-way sync this code never did.
 */

import * as path from 'path';
import { fileExists } from '../utils/file-utils';
import { agentsExportCommand } from './agents.js';
import { cursorExportCommand } from './cursor.js';
import { geminiExportCommand } from './gemini.js';
import { COPILOT_FILE, copilotExportCommand } from './copilot.js';
import { fafCli } from '../../utils/faf-cli-bridge.js';
import { IMPORT_HINT, NO_FAF } from './facts-messages.js';

export interface ClaudeExportOptions {
  json?: boolean;
  agents?: boolean;
  cursor?: boolean;
  gemini?: boolean;
  copilot?: boolean;
  all?: boolean;
}

export interface ClaudeExportResult {
  success: boolean;
  direction: 'faf-to-claude' | 'none';
  filesChanged: string[];
  duration: number;
  message: string;
}

/**

/**
 * Write CLAUDE.md (and any requested IDE formats) from project.faf.
 */
export async function claudeExportCommand(projectPath?: string, _options: ClaudeExportOptions = {}): Promise<ClaudeExportResult> {
  const startTime = Date.now();
  const result: ClaudeExportResult = {
    success: false,
    direction: 'none',
    filesChanged: [],
    duration: 0,
    message: ''
  };

  try {
    // The facts file as `faf sync` finds it (faf-cli's findFafFile: project.faf
    // or a legacy .faf here, or one folder up), and CLAUDE.md written where
    // `faf sync` writes it: the folder asked for.
    const { findFafFile, readFaf, readFafRaw, scoreFafYaml, syncClaudeMd, factsRefFor, legacyStampNoteAt } = await fafCli;
    const projectDir = path.resolve(projectPath ?? process.cwd());
    const fafPath = (await fileExists(projectDir)) ? findFafFile(projectDir) : null;

    if (!fafPath) {
      result.message = NO_FAF;
      result.duration = Date.now() - startTime;
      return result;
    }

    const claudeMdPath = path.join(projectDir, 'CLAUDE.md');
    const claudeMdExists = await fileExists(claudeMdPath);
    // faf-cli's reader refuses broken YAML, a scalar or a list before anything
    // is written; an empty file reads as {}, as in `faf sync`.
    const data = readFaf(fafPath);
    // The score in the message is the real one — faf-cli's scorer on the
    // bytes read — not a `faf_score` key nothing ever writes.
    let currentScore = 'unknown';
    try {
      currentScore = `${scoreFafYaml(readFafRaw(fafPath)).score}%`;
    } catch {
      /* scorer unavailable — say so rather than invent a number */
    }
    const notes: string[] = [];
    const also: string[] = [];

    // The other formats first: CLAUDE.md imports AGENTS.md only when an
    // AGENTS.md sits beside it, so AGENTS.md is written before CLAUDE.md.
    const exports: Array<[boolean | undefined, string, (dir: string, o: { force?: boolean }) => Promise<{ success: boolean; message: string; warnings?: string[] }>]> = [
      [_options.agents || _options.all, 'AGENTS.md', agentsExportCommand],
      [_options.cursor || _options.all, '.cursorrules', cursorExportCommand],
      [_options.gemini || _options.all, 'GEMINI.md', geminiExportCommand],
      [_options.copilot || _options.all, COPILOT_FILE, copilotExportCommand],
    ];
    for (const [wanted, file, run] of exports) {
      if (!wanted) {continue;}
      try {
        const r = await run(projectDir, { force: true });
        if (r.success) {
          also.push(file);
          // faf_claude writes CLAUDE.md next, with the import: no hint needed.
          notes.push(...(r.warnings ?? []).filter((w) => w !== IMPORT_HINT));
        } else {
          notes.push(`${file} not written: ${r.message}`);
        }
      } catch (error) {
        notes.push(`${file} not written: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    // CLAUDE.md is `faf sync`'s own call: the facts file named as found
    // (factsRefFor), and the @AGENTS.md import when an AGENTS.md sits beside.
    // faf-cli's note is asked before the write, which changes the file.
    // A refused CLAUDE.md (a link out of the folder, changed on disk) is
    // reported with the files already written above, never instead of them.
    const factsRef = factsRefFor(projectDir, fafPath);
    try {
      const stampNote = claudeMdExists ? legacyStampNoteAt(claudeMdPath, 'CLAUDE.md') : null;
      syncClaudeMd(projectDir, data, factsRef);
      if (stampNote) {notes.unshift(stampNote);}
    } catch (error) {
      result.filesChanged.push(...also);
      // The tool reply leads with "Could not write CLAUDE.md:"; this is the reason.
      result.message = error instanceof Error ? error.message : String(error);
      if (also.length) {result.message += ` | Written before it: ${also.join(', ')}`;}
      if (notes.length) {result.message += `\n${notes.join('\n')}`;}
      result.duration = Date.now() - startTime;
      return result;
    }

    result.success = true;
    result.direction = 'faf-to-claude';
    result.filesChanged.push('CLAUDE.md', ...also);
    result.message = `CLAUDE.md ${claudeMdExists ? 'refreshed' : 'written'} from ${factsRef}. FAF Score: ${currentScore}`;
    if (also.length) {
      result.message += ` | Also wrote: ${also.join(', ')}`;
    }
    if (notes.length) {
      result.message += `\n${notes.join('\n')}`;
    }

    result.duration = Date.now() - startTime;
    return result;

  } catch (error) {
    result.duration = Date.now() - startTime;
    result.message = error instanceof Error ? error.message : 'CLAUDE.md write failed';
    return result;
  }
}
