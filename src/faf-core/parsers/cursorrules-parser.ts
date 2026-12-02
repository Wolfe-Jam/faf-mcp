/**
 * .cursorrules Parser
 *
 * Parses Cursor IDE .cursorrules files for bidirectional
 * interoperability with FAF.
 *
 * .cursorrules Structure:
 * - Free-form markdown with sections
 * - H2: Section headers (optional)
 * - Bullets/paragraphs: Guidelines and rules
 *
 * Note: This generates legacy .cursorrules (single file).
 * The new .cursor/rules/ MDC directory format is a future enhancement.
 *
 * Import parser ported from faf-cli 4.5.0 via claude-faf-mcp 4.5.0;
 * landed in faf-mcp 2.0.0 (The Interop MCP for Context). Export composes faf-cli >=7.12.0 in-process.
 */

import { promises as fs } from 'fs';
import path from 'path';
import { fafCli } from '../../utils/faf-cli-bridge.js';

// ============================================================================
// Types
// ============================================================================

export interface CursorRulesSection {
  title: string;
  content: string[];
}

export interface CursorRulesFile {
  projectName: string;
  sections: CursorRulesSection[];
  rawLines: string[];
}

export interface FafFromCursor {
  project: {
    name: string;
    description: string;
    type: string;
    rules: string[];
    guidelines: string[];
    codingStyle: string[];
  };
  metadata: {
    source: string;
    imported: string;
  };
}

export interface CursorImportResult {
  success: boolean;
  faf: FafFromCursor;
  warnings: string[];
  sectionsFound: string[];
}

export interface CursorExportResult {
  success: boolean;
  filePath: string;
  warnings: string[];
}

// ============================================================================
// Parsing
// ============================================================================

/**
 * Parse .cursorrules file content
 */
export function parseCursorRules(content: string): CursorRulesFile {
  // Strip BOM and normalize line endings (Windows \r\n, old Mac \r)
  const normalized = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');
  let projectName = 'Unknown Project';
  let nameLocked = false; // first name wins; later `# …` lines never overwrite it
  let inFafBlock = false;
  const sections: CursorRulesSection[] = [];
  let currentSection: CursorRulesSection | null = null;
  const rawLines: string[] = [];

  for (const line of lines) {
    rawLines.push(line);

    // faf's own block markers — track the block, never treat them as content.
    if (line.trim() === '# faf:start') { inFafBlock = true; continue; }
    if (line.trim() === '# faf:end') { inFafBlock = false; continue; }

    // faf-cli's current .cursorrules shape (v3.0) has no project-name H1 at
    // all — just `# .cursorrules` then a comment line naming the project.
    // Recognize that comment line explicitly, and skip the bare file-type
    // header so it never gets mistaken for a project name below.
    const authoredMatch = line.match(/^#\s+Authored from project\.faf\s+—\s+(.+)$/);
    if (authoredMatch) {
      projectName = authoredMatch[1].trim();
      nameLocked = true;
      continue;
    }
    if (line.trim() === '# .cursorrules') continue;

    // Inside the managed block every other `# …` line is faf's own comment —
    // `# Stack`, `# Backend: Express`, `# Package Manager: npm` — never a
    // project name. (Pre-3.0 the last of those won and the import returned
    // "Package Manager: npm" as the project.)
    if (inFafBlock && line.startsWith('#')) continue;

    // H1 = Project name (legacy/hand-written .cursorrules fallback). First one wins.
    const h1Match = line.match(/^#\s+(?:Project:\s*)?(.+)$/);
    if (h1Match) {
      if (!nameLocked) { projectName = h1Match[1].trim(); nameLocked = true; }
      continue;
    }

    // H2 = Section header
    const h2Match = line.match(/^##\s+(.+)$/);
    if (h2Match) {
      if (currentSection) {
        sections.push(currentSection);
      }
      currentSection = {
        title: h2Match[1].trim(),
        content: [],
      };
      continue;
    }

    // Bullet point
    const bulletMatch = line.match(/^[-*]\s+(.+)$/);
    if (bulletMatch && currentSection) {
      currentSection.content.push(bulletMatch[1].trim());
      continue;
    }

    // Non-empty line in a section (paragraph text)
    const trimmed = line.trim();
    if (trimmed && currentSection && !trimmed.startsWith('#')) {
      currentSection.content.push(trimmed);
    }
  }

  // Push last section
  if (currentSection) {
    sections.push(currentSection);
  }

  return { projectName, sections, rawLines };
}

/**
 * Categorize .cursorrules sections into FAF structure
 */
function categorizeSections(sections: CursorRulesSection[]): {
  rules: string[];
  guidelines: string[];
  codingStyle: string[];
} {
  const rules: string[] = [];
  const guidelines: string[] = [];
  const codingStyle: string[] = [];

  for (const section of sections) {
    const titleLower = section.title.toLowerCase();

    if (titleLower.includes('coding') || titleLower.includes('style') || titleLower.includes('format') || titleLower.includes('convention')) {
      codingStyle.push(...section.content);
    } else if (titleLower.includes('rule') || titleLower.includes('constraint') || titleLower.includes('requirement') || titleLower.includes('preference')) {
      rules.push(...section.content);
    } else {
      // Default to guidelines
      guidelines.push(...section.content);
    }
  }

  return { rules, guidelines, codingStyle };
}

// ============================================================================
// Import: .cursorrules -> FAF
// ============================================================================

export async function cursorImport(cursorPath: string): Promise<CursorImportResult> {
  const warnings: string[] = [];

  // Check if file exists
  try {
    await fs.access(cursorPath);
  } catch {
    return {
      success: false,
      faf: createEmptyFaf(),
      warnings: [`.cursorrules not found: ${cursorPath}`],
      sectionsFound: [],
    };
  }

  // Read and parse
  const content = await fs.readFile(cursorPath, 'utf-8');
  const parsed = parseCursorRules(content);

  if (parsed.sections.length === 0) {
    warnings.push('No sections found in .cursorrules — treating all content as guidelines');
    // If no sections, treat all non-empty lines as guidelines
    const allLines = parsed.rawLines
      .map(l => l.trim())
      .filter(l => l && !l.startsWith('#'));

    const faf: FafFromCursor = {
      project: {
        name: parsed.projectName,
        description: 'Imported from .cursorrules',
        type: 'cursor-import',
        rules: [],
        guidelines: allLines,
        codingStyle: [],
      },
      metadata: {
        source: 'cursor',
        imported: new Date().toISOString(),
      },
    };

    return {
      success: true,
      faf,
      warnings,
      sectionsFound: [],
    };
  }

  const { rules, guidelines, codingStyle } = categorizeSections(parsed.sections);

  const faf: FafFromCursor = {
    project: {
      name: parsed.projectName,
      description: 'Imported from .cursorrules',
      type: 'cursor-import',
      rules,
      guidelines,
      codingStyle,
    },
    metadata: {
      source: 'cursor',
      imported: new Date().toISOString(),
    },
  };

  return {
    success: true,
    faf,
    warnings,
    sectionsFound: parsed.sections.map(s => s.title),
  };
}

function createEmptyFaf(): FafFromCursor {
  return {
    project: {
      name: 'Unknown',
      description: '',
      type: 'cursor-import',
      rules: [],
      guidelines: [],
      codingStyle: [],
    },
    metadata: {
      source: 'cursor',
      imported: new Date().toISOString(),
    },
  };
}

// ============================================================================
// Export: FAF -> .cursorrules
// ============================================================================

/**
 * Render .cursorrules content from .faf data.
 *
 * v3.0: composes faf-cli's `renderCursorrules` in-process (faf-cli >=7.12.0,
 * The Open Renderers Edition) — deliberately
 * minimal. Modern Cursor reads `.cursor/rules/*.mdc` (`alwaysApply: true`)
 * every turn; `.cursorrules` is the legacy, largely-ignored format faf-cli
 * itself keeps thin rather than richly authored — the previous v4.5.0-
 * vintage version here (Tech Stack / Coding Standards / Preferences /
 * Build Commands / General Instructions) was MORE elaborate than faf-cli's
 * own current .cursorrules, which is backwards: it over-invested in a
 * format Cursor barely reads. Real richness for Cursor now lives in
 * AGENTS.md (which Cursor also reads) — see agents-parser.ts. A first-
 * class `.cursor/rules/*.mdc` emitter is P1 scope, not this fix.
 */
export async function cursorExport(
  fafContent: any,
  outputPath: string,
  factsRef = 'project.faf'
): Promise<CursorExportResult> {
  // faf-cli's own writer (8.13.2+): the same bytes `faf export --cursor`
  // writes, factsRef included (no repo enrichment for .cursorrules, matching
  // faf-cli). It always writes <dir>/.cursorrules.
  const { writeCursorrules, legacyStampNoteAt } = await fafCli;
  const dir = path.dirname(outputPath);
  const file = path.join(dir, '.cursorrules');
  const note = legacyStampNoteAt(file, '.cursorrules', '# faf:start', '# faf:end', { root: dir });
  writeCursorrules(dir, fafContent ?? {}, factsRef);
  return { success: true, filePath: file, warnings: note ? [note] : [] };
}

// ============================================================================
// Detection
// ============================================================================

export async function detectCursorRules(basePath: string): Promise<string | null> {
  const possiblePaths = [
    path.join(basePath, '.cursorrules'),
    path.join(basePath, '.cursor-rules'),
  ];

  for (const p of possiblePaths) {
    try {
      await fs.access(p);
      return p;
    } catch {
      continue;
    }
  }

  return null;
}
