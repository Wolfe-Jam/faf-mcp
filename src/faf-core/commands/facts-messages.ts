/**
 * The lines the export and CLAUDE.md commands share, so every tool says the
 * same thing as `faf export` and `faf sync` find (or don't find) the facts file.
 */

/** No facts file where faf-cli's findFafFile looks: here, or one folder up. */
export const NO_FAF = 'No project.faf (or .faf) here or one folder up. Run faf_init first.';

/** `faf export --agents`'s hint: CLAUDE.md beside it doesn't import AGENTS.md yet. */
export const IMPORT_HINT = "Run faf_claude so CLAUDE.md imports AGENTS.md.";
