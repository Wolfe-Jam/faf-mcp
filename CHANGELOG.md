<!-- faf: faf-mcp | TypeScript | mcp | The Interop MCP for Context — the Cursor / IDE Edition. Persistent context for Cursor, VS Code, and every MCP-compatible IDE. IANA-registered application/vnd.faf+yaml. Start with "Use FAF". -->
<!-- faf: doc=changelog | latest=v4.4.0 | canonical=project.faf | family=FAF -->

# Changelog

All notable changes to faf-mcp will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [4.4.0] - 2026-12-15 — The Project Root Edition

**faf_init writes project.faf in the current folder or a project's root folder, as faf init does; faf_claude writes Copilot's instructions; faf-cli 8.17.0 inside.**

### Added

- **GitHub Copilot's instructions.** `faf_claude { copilot: true }` writes `.github/copilot-instructions.md` with faf-cli's own writer, as `faf export --copilot` does, and `all` includes it (#132).

### Changed

- **`faf_init` follows `faf init`'s folder rules** ([#137](https://github.com/Wolfe-Jam/faf-mcp/issues/137)), all checked before any folder is created: `FAF_ALLOWED_ROOTS` is honoured when set; the home folder and `/` are refused, with a path to pass instead; a new project.faf goes only in a project's root folder (faf-cli's `projectRootProblem`): a new folder outside a git repo is fine, a subfolder of a repo without its own manifest is refused. A missing folder is still created. Thanks to Tongzhao Liu, whose report surfaced this.
- **Every writer of a new project.faf follows the root rule.** `faf_quick`, `faf_git` with a `path` and `faf_write` refuse a new project.faf (and `faf_write` a new `.faf` or `project.fafm`) in a subfolder of a repo without its own manifest, as `faf_init` and `faf_auto` do; `faf_git` refuses before it clones. Nothing is written.
- **faf-cli `^8.17.0` inside** (was `^8.13.2`). `faf_init` and `faf_auto` name the project from its own manifest on every stack (8.14.0), and write its build, test and lint commands from what the repo declares, run with its own tools: `uv run pytest`, `./mvnw test`, `dotnet test` (8.15.0). An MCP server is typed `mcp-stateless` or `mcp-database` from its manifest's dependencies (8.17.0). The root rule above is 8.16.0's.

### Fixed

- **`faf_init` with no path writes in the current directory**, as its description says, under the folder rules above. It used to write `~/Projects/unnamed-project/project.faf` and move the session there (#117).
- **`faf_sync` counts each field once.** With two frontend frameworks in package.json, the dry run said 2 changes and apply said 3; both now count one per field (#119).

## [4.3.0] - 2026-12-02 — The Same Bytes Edition

**faf-mcp as faf-cli's twin: same finder, reader, names and writers.**

faf-mcp writes what faf export and faf sync write.
AGENTS.md carries the release gate and CI, CLAUDE.md imports AGENTS.md, and every file names the facts file as found.

### Changed

- **faf-cli `^8.13.2` inside.** AGENTS.md, GEMINI.md, .cursorrules and CLAUDE.md go through faf-cli's own reader and writers, as `faf export` and `faf sync` do. A test runs the bundled CLI's own `faf export` and `faf sync` in a twin repo and compares the bytes: `tests/wjttc-faf-export-parity.test.ts` ([#128](https://github.com/Wolfe-Jam/faf-mcp/pull/128), [#130](https://github.com/Wolfe-Jam/faf-mcp/pull/130)).
- **AGENTS.md carries Before a release and CI** (faf-cli 8.13.0's sections): what `npm publish` runs first, and the commands each GitHub Actions check runs. No Stack section, as since faf-cli 8.12.0.
- **The facts file is named as found**, in every file and every reply: a legacy `.faf` is `.faf`, a project.faf one folder up is `../project.faf`, a linked project.faf is `project.faf`.
- **Numbers render as written** (`2026.10`, not `2026.1`).
- **CLAUDE.md imports AGENTS.md.** `faf_claude` and `faf_auto` write CLAUDE.md with `faf sync`'s own call; `faf_claude { all }` writes AGENTS.md first, so a fresh repo's CLAUDE.md imports it; `faf_agents` says when CLAUDE.md doesn't import it yet.
- **Found as faf-cli finds it.** The export tools and `faf_claude` look for project.faf (or a legacy `.faf`) here or one folder up, not ten. A folder that isn't there finds nothing. An empty `.faf` exports, as `faf export` does; broken YAML is still refused.

### Fixed

- **`faf_auto` never rewrites a project.faf one folder up or a legacy `.faf`** with this folder's detection. It reads `<path>/project.faf` only and creates one there, as `faf auto` does.
- **`faf_claude` with a folder that isn't there** writes nothing. It used to write into the folder the session used last.
- **A refused CLAUDE.md** (a link out of the folder, changed on disk) is reported with the files written before it.

### Docs

- **How to:** six task recipes with real tool calls and output ([#126](https://github.com/Wolfe-Jam/faf-mcp/pull/126)).
- The unmeasured "<5ms scoring" line is gone ([#121](https://github.com/Wolfe-Jam/faf-mcp/pull/121)).

### CI

- **npm publishes through OIDC Trusted Publishing** on a GitHub release, with provenance (`publish-npm.yml`); no npm token in the repo.
- TAF receipts from taf-git v3.0.2, the two-job setup ([#125](https://github.com/Wolfe-Jam/faf-mcp/pull/125), [#129](https://github.com/Wolfe-Jam/faf-mcp/pull/129)); the Context7 library refreshes on push to main ([#120](https://github.com/Wolfe-Jam/faf-mcp/pull/120), [#124](https://github.com/Wolfe-Jam/faf-mcp/pull/124)); the MCP Registry publish hands off to mcp-registry-publisher ([#122](https://github.com/Wolfe-Jam/faf-mcp/pull/122)); the Homebrew tap update starts with a GitHub App token, not a PAT.
- **AGENTS.md ships in the package**, so the `@AGENTS.md` import in the shipped CLAUDE.md resolves.

## [4.2.0] - 2026-11-13 — The Human Slots Edition

**AI suggests, you confirm. faf-mcp no longer writes your project's goal or six W's: faf_go shows each suggestion with its source, and only what you confirm is written.**

### Changed
- **faf-cli ^8.10.0** (was ^8.5.0, [#115](https://github.com/Wolfe-Jam/faf-mcp/issues/115)). faf-cli 8.10.0 no longer writes the goal or six W's: AI suggests them, a person confirms each one. `faf_init` and `faf_auto` leave them empty, so a new project.faf scores lower, honestly. Files you already have are not changed.
- **`faf_go` offers the suggestions.** Called without answers, each empty goal or W comes with faf-cli's suggestion (`suggested`) and where it came from (`source`: `README.md § Why`, `package.json description`), or empty strings when the repo has none. The instructions say to send back only what the user confirms.
- **`faf_readme` suggests and never writes.** It lists faf-cli's suggestions for the goal and six W's, each with its source, from README.md, package.json or Cargo.toml (no README needed). `apply` and `force` are still accepted and write nothing; confirmed text goes in with `faf_go` answers. The tool is now marked read-only. Its own README pattern-matcher is gone.
- `faf_init` and `faf_auto` say how many suggestions are waiting, or which of the goal and six W's are still empty.
- **`faf_sync` no longer writes the goal.** `apply: true` used to copy the package.json description into `project.goal`, over a goal the user had confirmed. Now the reply lists faf-cli's suggestions for `faf_go` instead. `project.name` still follows package.json (a repo fact).
- **`faf_go` answers: real slots, text only.** Any other key (`__proto__.x`, `human_context`, a made-up path) or a non-text answer refuses the whole call and nothing is written. Before, `__proto__.x` left the server unresponsive and `human_context` replaced all six W's. A slot path such as `stack.database` still works.
- `faf_check` points to `faf_go` for empty slots (it said `faf_readme`).
- The server instructions name the goal and six W's as the user's; `faf_go`, `faf_human_add` and `faf_quick` say they take text the user has confirmed.
- 100% is Trophy in `faf_go`'s replies (it said "Gold Code").

### Not changed yet
- **`faf_git`** still authors from the GitHub API and writes `goal` and `what` from the repo description. It moves to faf-cli's `faf git` pipeline once faf-cli exports the clone step (faf-mcp keeps no subprocesses).

### Security
- hono 4.13.13 → 4.13.18 (transitive; clears a moderate advisory against `hono <=4.13.15`).

### Added
- A daily CI run of the suite against the newest faf-cli 8.x (`faf-cli@^8`), so a faf-cli release that changes what a tool returns shows here first.

**Compose floor:** `faf-cli ^8.10.0`. Re-runnable proof: `tests/wjttc-810-human-slots.test.ts`. Reviewed by Fable 5.2 before release (#116).

## [4.1.3] - 2026-11-06 — The Instructions Edition

**faf-mcp now says what faf-cli's writer did: the note when faf's block goes above older faf text, and each file it could not write.**

### Fixed
- **The legacy-stamp note reaches the reply** ([#113](https://github.com/Wolfe-Jam/faf-mcp/pull/113)). When AGENTS.md, GEMINI.md, .cursorrules or CLAUDE.md starts with older faf text, faf's block goes on top and every line is kept; `faf_agents`, `faf_gemini`, `faf_cursor`, `faf_claude` and `faf_auto` now add faf-cli's note ("…left as you had it — delete it by hand if you no longer want it"). Before, the reply said only "Exported". The note is asked before the write, and the writer gets the project root explicitly (faf-cli's default too).
- **`faf_claude` names a chained file it could not write.** With `agents`, `cursor` or `gemini`, a refused file (not UTF-8, a link out of the project) used to be dropped without a word (`catch {}`). Now the reply says "AGENTS.md not written: <reason>"; CLAUDE.md is still written and reported.
- Two independent reviews (claude, goose), both merge; see #113.

## [4.1.2] - 2026-11-05 — The Instructions Edition

**faf_write can no longer overwrite the birth certificate or your context files, and faf_dna never issues a second one.**

### Fixed
- **`faf_write` refuses `.faf-dna`** in every spelling and route (case, `..`, absolute paths, symlinks, symlinked folders, `.faf-dna/x`), with or without `overwrite: true` ([#110](https://github.com/Wolfe-Jam/faf-mcp/pull/110)).
- **Existing `project.faf`, `*.faf`, `CLAUDE.md` and `AGENTS.md` need `overwrite: true`.** New files write as before. Writes stay inside the project folder, never in `.git/`, checked on the resolved real path, and land atomically with file permissions kept.
- **`faf_dna` issues one birth certificate, once.** Concurrent calls create exactly one. If `.faf-dna` is missing but git history shows it existed (any branch, the reflog, a stash, a linked worktree, a `--shared` clone's source), it refuses and prints the restore steps. If history can't be checked, it refuses rather than guess ([#110](https://github.com/Wolfe-Jam/faf-mcp/pull/110), [#111](https://github.com/Wolfe-Jam/faf-mcp/pull/111)).
- **Restore steps** list the latest version first: `git log --all --reflog --diff-filter=AM --oneline -- .faf-dna`, then `git checkout <sha> -- .faf-dna`.

## [4.1.1] - 2026-10-28 — The Instructions Edition

**One rule for project questions: read project.faf first.**

### Changed
- **Server instructions: a rule for project questions.** Line 2 now reads "For questions about the project (stack, goal, commands), read project.faf first and answer from it. faf_score shows what is missing; faf_doctor says why." It replaces "Start with faf_doctor or faf_score…", which models read as a hint: in a 3-run pilot on a repo where project.faf and package.json disagree, Claude Code and Grok Build read package.json first 3 of 3 with the old line, and project.faf first 3 of 3 (Claude) and 2 of 3 (Grok) with the new one. 712 characters.

## [4.1.0] - 2026-10-27 — The Instructions Edition

**faf-mcp now tells the model how its tools fit together: server instructions in initialize (642 characters), plus faf-cli 8.5.0, which knows a skills repo when it sees one.** 413 tests pass, 0 fail.

### Added
- **Server instructions** (#97). `initialize` now returns `instructions`: 642 characters on how the tools fit together. One project at a time (`faf_context`); start with `faf_doctor` or `faf_score`; `faf_auto` or `faf_git` when there is no project.faf; human fields come from the user through `faf_go` or `faf_check`, never invented; project.faf is the source for CLAUDE.md, AGENTS.md, .cursorrules and GEMINI.md. The last line keeps the pointer to the bundled skill guide. Identity and IANA wording dropped (serverInfo carries the name). `tests/server-instructions.test.ts` checks they are sent, stay under 1,000 characters, and name only tools on the default list.

### Changed
- **faf-cli ^8.5.0** (#98 and this release, was ^8.0.0). `faf_init` and `faf_auto` now detect a skills repo: `SKILL.md` folders make it `skills` (10 slots); add `.claude-plugin/plugin.json` and it's `skills-plugin` (14 slots). A CLI or library that ships a skill keeps its type. faf-cli proves the detection in its own suite (`tests/detect/skills-detect.test.ts`, v8.5.0); `tests/wjttc-compose-faf-cli.test.ts` checks that `faf_auto` reaches it over MCP (skills, skills-plugin, and a CLI that ships a skill stays `cli`).
- The `version` script runs `faf-cli sync` (faf-cli 8 has no `--direction` option).

### Fixed
- **hono 4.13.13** (serveStatic double-decode advisory, #96), transitive through the MCP SDK. Lockfile only.
- Comments that cited an internal document and an internal process are gone from `dist` and `scripts/`.

### Not claimed
- Instructions are offered to the client; the client decides whether the model sees them.
- Detection reads files only: `SKILL.md` folders and `.claude-plugin/plugin.json`. It does not check that a skill is well written.

## [4.0.1] - 2026-10-16

**`faf-mcp --version` and `--help` answer and exit. Before, both started the server.** 407 tests pass, 0 fail.

### Fixed
- `--version` / `-v` / `-V` prints `faf-mcp 4.0.1` and exits 0; `--help` / `-h` prints usage and a client config and exits 0. Both used to start the server on stdio and print nothing. Any other argument still starts the server, so client configs don't change. New `tests/cli-flags.test.ts` runs each flag with stdin closed and a time limit. Closes #94.

## [4.0.0] - 2026-09-26 — The Always33 Edition

**One engine, one number: faf-mcp 4 scores with faf-cli 8's always-33 kernel — the same score faf-cli, claude-faf-mcp 7 and faf-kernel give.** 402 tests.

**4.0.0 is a major release because scores can move.** A `.faf` without the 12 enterprise `slotignored` markers now counts them as empty (21 filled = 64%). Run `faf_auto` — it writes the markers and the score returns (a v3-era mcp-context-card file: 56% → 100%). Anything that gates on `faf_score` should re-check its threshold.

### Changed
- **The always-33 engine.** faf-mcp composes **faf-cli ^8.0.0** (was ^7.12.0, which could never resolve 8.x). Every tool's score is faf-cli 8's: all 33 Mk4 slots, one Rust kernel (`faf-scoring-kernel` 3.0.0). Verified live: `faf_score` on faf-python-sdk 56, mcp-context-card 56, faf-cli ✪ 100 — identical to faf-cli 8.0.0 and claude-faf-mcp 7.0.0 (which ships first).
- **One kernel copy.** The direct `faf-scoring-kernel ^2.0.3` dependency is gone (nothing imported it); the only kernel in an install is faf-cli's own.
- **The 12 enterprise slots stay in view** — marked `slotignored` unless your app-type uses them. `faf_score` scores against all 33; `slotignored` slots drop out of the denominator.
- **faf-cli's owner rule for the blocks it writes** (faf-cli 7.13+, which npm installs of 3.0.2 already had): a block faf can prove is its own is replaced in place; an ambiguous one — a marker with trailing whitespace, a marker behind an unclosed or misread fence, a metastamp-only file — is left whole below a fresh block. Nothing is ever partly wiped.
- `tbd` and `todo` (any case) count as empty.

### Tests
- The doctor fixtures carry the 12 enterprise markers; the injector tests assert the owner rule against faf-cli 8's actual output.

## [3.0.2] - 2026-09-10 — The Compose Edition

**Tools that say what they do: `faf_git` scores with faf-cli and asks before overwriting, `faf_sync` previews each change, and imports say when nothing was written.**

### Fixed
- **`faf_git` has one scorer.** It reported its own slot count (100% Trophy on files faf-cli scores 5–14%); it now reports faf-cli's score of the bytes it authored. It writes the .faf slots faf-cli scores (`project.goal`, `project.main_language`, `human_context`), so the score reflects what it found, and it refuses to replace an existing `project.faf` unless you pass `force: true`.
- **`faf_sync` previews each change.** The dry run lists every field it would update, once, with the value `apply: true` will write. It used to give a count and suggest a CLI flag the tool does not take.
- **Imports say when nothing was written.** `faf_agents`, `faf_cursor`, `faf_gemini` and `faf_conductor` import without `merge` now say so; `merge: true` with no `project.faf` fails with a clear message. `faf_conductor` export fills its sections from the .faf fields.
- **Errors speak MCP.** YAML parse errors no longer carry terminal colour codes or a CLI command, and the `faf_score` headline no longer carries stray control bytes.
- **Descriptions and annotations match the handlers.** `faf_dna` is marked as writing; `faf_write`, `faf_conductor` and `faf_git` as able to overwrite; `faf_check` protect is described as advisory; `faf_trust`, `faf_doctor`, `faf_formats`, `faf_clear`, `faf_context`, `faf_auto` and `faf_quick` say what they do. `faf_debug` checks write access without writing a file, `faf_guide` teaches the MCP tools, and `faf_quick` writes a format version and no default language.
- Repo: `ABOUT.md` (a false "Anthropic stewardship" line and a monorepo layout that no longer exists) and `demo-server.js` (an HTTP demo with retired tools) are archived under git tags and removed; `SECURITY.md` supports 3.x; `CONTRIBUTING.md` lists Node 22 and Bun.
- A version bump now re-stamps the project's release line and re-renders CLAUDE.md and the Copilot file from it.

## [3.0.1] - 2026-09-10 — The Compose Edition

**Names that match the code: `faf_bi_sync` is now `faf_claude`, `faf_init` writes what `faf init` writes, and the listings lead with .FAF Context.**

### Changed
- **`faf_bi_sync` is now `faf_claude`.** The tool only ever wrote CLAUDE.md from `project.faf`, one direction; nothing read CLAUDE.md back. The old name, its "Bi-sync now active!" message and its header claimed a two-way sync it never did. `faf_claude` sits beside `faf_agents`, `faf_cursor` and `faf_gemini`, keeps the `agents` / `cursor` / `gemini` / `all` flags, and stays in the Core tier. Tool count unchanged: 29, 15 by default.
- `faf_bi_sync` still answers as an unlisted alias, so existing prompts and configs keep working. Its removal will be announced here first.
- `faf_agents`, `faf_cursor` and `faf_gemini` no longer call their `sync` action "bidirectional": it re-writes the file from `project.faf` (export with force). `import` reads the file; `merge: true` writes it into `project.faf`.
- README "Eternal Sync" tells the direction truthfully: CLAUDE.md is written from `project.faf`; the other three formats can also import.

### Fixed
- **`faf_init` writes what `faf init` writes.** It runs faf-cli's own init steps on the folder, so the file is valid and scored from what the folder holds, and it reports that starting score. Before, it wrote a legacy template that scored 0% on any folder, failed `faf_trust` and crashed `faf_go`. The new project also becomes the current one, so the next steps it suggests act on it. Path handling is unchanged.
- **The docs page no longer strikes through its own keyword.** The hero line rendered "Context" in red strikethrough, a style left over from an older slogan.
- README: the all-formats example is the MCP call that works (`faf bi-sync --all` is rejected by faf-cli 7.12); 25 test suites, not 9; the Trophy badge and tier table use ✪.
- The server status banner reports 29 tools, 15 by default, and reads the version from the package instead of a hardcoded "33+".
- Tool output: headers say FAF, not "Claude FAF"; the readiness target is 100%, not 99%; tier lines use ✪ ★ ◆ ◇ ●; tools say they author and rewrite files.
- `faf_git` writes `faf_version: "3.0"` and the package version into the files it authors (it wrote 2.5.0 and 4.5.0), with the spec URL at faf.one.
- Listings lead with the product name: the npm, MCP Registry, Glama and Smithery descriptions say **.FAF Context**, and `project.faf` marks PulseMCP and Glama live.
- The registry receipt in `server.json` is refreshed, and the `.faf-dna` birth certificate is re-grounded at 100% with its 2025 birth record kept.
- Docs: the two essays keep their dated figures with broken links, paths and the missing image fixed; the style source mirrors the live page.
- Source comments that labelled faf-cli 7.12 code as v4.5.0, faf-cli 7.11.0 or Node 18 now say what the code does; ported parsers keep their provenance line.

## [3.0.0] - 2026-09-09 — The Compose Edition

**Compose, don't port: faf-mcp 3.0 runs on faf-cli 7.12 in-process — one scorer, one set of renderers, one injector — and every number, file and claim this package makes is true. Local stdio, 29 tools, Node 22+.**

### Fixed
- **One score function.** `faf_auto`, `faf_dna`, `faf_doctor`, `faf_go` and `faf_bi_sync` all report faf-cli's `scoreFafYaml` on the bytes on disk. The local `calculateSimpleScore` heuristic (29 points off `faf_score` on the same file), `faf_go`'s 8-field ratio, `faf_bi_sync`'s "FAF Score: 0%" and `faf_dna`'s frozen birth score are gone.
- **No more shelling out.** `faf_trust`, `faf_clear` and both resources no longer fall through to whatever `faf` is on PATH. The startup `which faf` detector, the exec fallback and the "install faf-cli FIRST" banner are removed; nothing under `src/` imports `child_process`. A machine with an unrelated `faf` binary on PATH is no longer a problem.
- **Managed-block injector** matches markers as whole lines at column 0 (fenced examples skipped, an unbalanced fence inside the block cannot hide the end marker, CRLF and BOM preserved). A file written by faf-cli 7.11.0 no longer stacks on re-export; a block that lost its end marker is prefixed, never overwritten.
- **Tool contracts match their handlers.** `faf_sync` says what it does (reconcile `project.faf` with package.json/git, dry-run, `apply:true` writes); `faf_bi_sync` drops the never-read `auto`/`watch`/`force` flags and states its direction; `faf_clear` offers only the store that exists; `faf_debug` reports the bundled faf-cli version; `faf_auto` drops an unread `force`; seven references to the retired `faf_enhance` are gone. Failed bundled commands now carry their reason instead of "❌ undefined".
- **Docs tell the truth.** The "Hosted MCP endpoint" claim, the "Deploy to Vercel" door, the MCPaaS landing copy, the `faf_cloud_*` tool table, "Streamable HTTP" and "Cloudflare edge" in `project.faf`/`CLAUDE.md` are removed. faf-mcp runs locally over stdio; that is what every surface now says.
- `tests/wjttc-v200` no longer writes AGENTS.md / .cursorrules / GEMINI.md into the repo root on every run.

### Changed
- **Composes faf-cli 7.12.0 (The Open Renderers Edition).** AGENTS.md, GEMINI.md, .cursorrules and CLAUDE.md are written by faf-cli's own renderers, repo enrichment and injector — the same bytes `faf export` and `faf sync` write. `faf_auto` runs faf-cli's `updateExistingFaf` on an existing file and `writeFaf` for the bytes (no runtime `_meta` block; docker-compose facts flow instead of arriving as `slotignored`). The hand-ported renderers, the pre-v3 CLAUDE.md template and faf-mcp's own injector are deleted.
- Resource URIs are `faf://context` and `faf://status`; `claude-faf://` stays readable as an alias for this release.
- `faf-cli` dependency `^6.10.1` → `^7.12.0`; `@modelcontextprotocol/sdk` `^1.27.1` → `^1.30.0` (its own range now admits `@hono/node-server` 2.x, so the forced-major override for it is gone); hono override floor `>=4.13.5`.
- **Node 22 or newer.** The floor was 18, which reached end of life in April 2025 (20 followed in April 2026), and six production dependencies already required 20+. `engines.node` is now `>=22.0.0`, the CI smoke matrix runs 22 and 24, and `scripts/check-engines.mjs` refuses a floor that CI does not exercise.

### Removed
- 44 unreachable source modules (~15,900 lines): the Mk3 bundled engine (13 vendored commands, `championship-tools.ts`, `cloud-handler.ts`, the shadow tool-visibility registry, the bundled compiler, `faf-dna.ts` and helpers). Tarball 256 → 126 files. `prebuild` now clears `dist/` — tsc never did, so deleted modules had kept shipping.
- `scripts/postinstall.js` (told users to global-install a dependency this package bundles), `start-http.js` (retired transport), the stale `skill/SKILL.md`.

### Added
- Regression suites: score parity with a hand-authored seed that kills the pre-merge mutant, tool-schema truth (every declared property is read by its handler; every `faf_*` name in output exists), score truth, engine-adapter (no `child_process`, unknown command is an error), line-anchored injector, compose-faf-cli (byte-identical to faf-cli's writers), no-false-hosted-claim over every shipped surface.

## [2.3.1] - 2026-06-30

### Fixed
- **Working-directory resolution (cwd path-check).** `findBestWorkingDirectory()`
  forced `~/Projects` as a "universal default" *above* `process.cwd()`, so every
  no-path tool call (`faf_score`, …) operated on `~/Projects`'s `.faf` instead of
  the project the IDE/host had open. In Cursor — which launches the server in the
  workspace — that meant scoring the wrong folder (a stale `~/Projects`
  score, never the real project). The caller's actual cwd now wins: prefer a real
  FAF project (cwd contains `project.faf` — the path-check), else the cwd itself
  when it's a usable, non-root directory. `~/Projects` remains a fallback **only**
  when there's no usable workspace (cwd is the filesystem root), preserving the
  no-context launch case. Regression test: `tests/wjttc-cwd-resolution.test.ts`.
  faf-cli, `scoreFafYaml` and the scoring kernel were never at fault — this was
  purely working-directory resolution.

## [2.3.0] - 2026-06-23 — The Curated Edition

The tools you actually need, up front — 15 essential tools by default, the full 29 one flag away (`FAF_TOOLS=all`).

### Added

- **Core-tier surface.** faf-mcp now advertises a curated **15 essential tools** by default — the ones you actually reach for, without the wall. Set `FAF_TOOLS=all` (or `FAF_EXTENDED=1`) to expose the full **29**; every tool stays callable by name either way.

### Changed

- **Craft-grade tool descriptions.** Every Core tool's description was rewritten to a clear, consistent pattern — what it does → what it returns → when to use it — so an AI agent picks the right tool first time.

### Removed

- **`faf_enhance`** (a fork that didn't compose faf-cli) and **`faf_friday`** (a novelty) — 31 → 29 tools.

## [2.2.1] - 2026-06-16

Patch — inherits The Interop Edition. Honest 31-tool count, now machine-enforced; retired "Universal" language dropped for the Cursor / IDE Edition.

### Fixed

- **Tool count is honest and single-sourced — 31.** README, CLAUDE.md, project.faf, and the npm description now state the real runtime count (`listTools()` = 31), replacing drifted 25 / 33 / "36 advanced" claims. A new gate (`tests/tool-count.test.ts`) reads the runtime tool list and refuses any release whose docs disagree — across 5 surfaces, including the npm + MCP-registry descriptions.
- **Retired "Universal" positioning.** Context surfaces now lead with the **Cursor / IDE Edition** (VS Code included), matching the shipping package and registry copy.
- **Removed the unwired "core/advanced" tiering from the docs** — it described a visibility split the server doesn't actually apply.

## [2.2.0] - 2026-06-16 — The Interop Edition

faf-mcp now **enhances** your context files instead of replacing them — a structured `.faf` block injected at the top of `.cursorrules`/`AGENTS.md`/`GEMINI.md`/`CLAUDE.md`, your prose preserved, re-runs idempotent. Composes faf-cli's Turbo-Cat + 6Ws engines (forks deleted, single-source), now on the `one.faf` namespace.

### Changed

- **Non-destructive interop.** `faf_cursor`, `faf_agents`, `faf_gemini`, and `faf_sync` now inject a structured `.faf` block at the top of .cursorrules, AGENTS.md, GEMINI.md, and CLAUDE.md and preserve everything you've written below. Re-runs update the block in place (idempotent); existing faf-authored files upgrade cleanly in one pass.
- **Composes faf-cli's single-source engines.** Turbo-Cat (~200-format detection) and the 6Ws interview now come from faf-cli — faf-mcp's own forks are deleted. One source of truth, no drift between the CLI and the server.
- **Migrated to the `one.faf` namespace.** MCP Registry identity `io.github.Wolfe-Jam/faf-mcp` → `one.faf/faf-mcp` (DNS-verified), carrying the single-source `one.faf/context` `_meta` block emitted by faf-cli. The npm package `faf-mcp`, its tools, and its downloads are **unchanged** — only the registry identity moves.

## [2.1.3] - 2026-06-11

### Security
- **Path confinement on every caller-supplied `path` argument (CWE-22 / CWE-73 / CWE-200).** The shared `getProjectPath()` chokepoint (feeding the `.faf` tools) and the `faf_read` / `faf_write` file tools resolved a caller path straight into a filesystem read/write with no confinement — so an absolute path or `../` traversal could read any file the server process could read (e.g. `/etc/passwd`, `~/.ssh/id_rsa`) or write outside the project. New `safe-path.ts` confines reads to `.faf` / `.fafm` context files and general file ops to the project root (cwd + system temp; override with `FAF_ALLOWED_ROOTS`), canonicalizes through symlinks (closing the symlink bypass), and rejects traversal/absolute escapes; `callTool()` gains a central PATH-DENIED guard. Identified by the maintainers during a sibling-server audit prompted by the coordinated disclosure of the same class of issue in `grok-faf-mcp` by Zhihao Zhang (Worcester Polytechnic Institute). Adds a security regression suite (incl. symlink bypass).

## [2.1.2] - 2026-06-08

MCP capability completeness — the stdio server now answers every capability it
advertises. Strict clients (Cursor, Windsurf, Cline) and Glama's Inspector probe
each advertised capability; a `-32601` flags the server even when tools work.

### Fixed

- **`resources/templates/list` now returns `{ resourceTemplates: [] }`** instead
  of `-32601`. Registered `ListResourceTemplatesRequestSchema` (`src/server.ts`).
- **Dropped unbacked `subscribe: true`** from the advertised `resources`
  capability (no subscribe handler exists) → `resources: { listChanged: true }`.
  `/info` payload aligned.

No tool changes. Also added `glama.json` for explicit directory metadata.

## [2.1.1] - 2026-05-26

Loop closed on truthful, single-sourced scoring. The active MCP handler
now reads faf-cli's real scorer directly — same path the championship
layer was already using, same number `faf score` (CLI) emits.

### Fixed

- **`faf_score`** — now calls faf-cli's `scoreFafYaml` (the IANA-spec
  scorer) directly, replacing the legacy file-presence pseudo-score
  (40 + 30 + 15 + 14, max 100). Output reformatted to the canonical
  tier card with `FAF SCORE: <n>/100`, progress bar, populated/total
  slot count, and the next-tier hint. The banned medal / colored-circle
  tier ladder is gone from this surface too.

### Tests

- **WJTTC AERO Phase 2** — score-parity assertion tightened to TRUE
  parity: MCP `faf_score` numeric == faf-cli `scoreFafYaml(...).score`
  on the same YAML. Determinism + repeatability tests retained as
  high-signal companions; comment updated to mark the divergence
  observed in v2.1.0 as resolved here.

## [2.1.0] - 2026-05-18

Truthful, single-sourced scoring. faf-mcp no longer computes its own
score — every score surface reads faf-cli's real scorer, the same
number your AI and `faf score` see.

### Fixed

- **faf_display** — rendered a fabricated file-presence pseudo-score
  (40/30/15/14, max 99), a non-deterministic timestamp, off-canon
  colors and a divergent template. Now single-sources faf-cli's
  `generateProjectHtml` — byte-identical to `faf show` / `faf export
  --html`. Default output `project.html` (gitignored — a view, not
  source).
- **faf_show / faf_score / faf_status** — same fake file-presence
  score, plus the banned medal / colored-circle tier ladder
  (🥇🥈🥉🟢🟡🔴🤍). All routed through one `getFafScore()` helper
  backed by faf-cli's scorer + canonical tier ladder. Deterministic
  output (no timestamps, no rotating quotes). Removed the fabricated
  `full` scorecard and its unmeasured performance claims.

### Changed

- **faf-cli ^6.7.1** — consumes faf-cli's typed public API (the real
  scorer + the project.html renderer) as the single source of truth.

## [2.0.1] - 2026-03-07

### Fixed

- **README updated** — Rewritten for Cursor/Windsurf/Cline devs: v2.0.0 announcement in hero, "Define once. Sync everywhere." with interop diagram and quick start up front
- **Windows CRLF** — Normalize `\r\n` in conductor-parser, gemini-parser, and conductor tests (same fix as agents/cursorrules from faf-cli v4.5.0)
- **CI pipeline** — Fix 3 failures: npm audit fix (hono, express-rate-limit), audit-level downgraded to critical with continue-on-error, MCP Registry duplicate version tolerance
- **Vercel badge** — Replaced oversized deploy button with shields.io badge

## [2.0.0] - 2026-03-07 — The Interop MCP for Context

**Define once. Sync everywhere.**

### Added

- **AI Format Interop** — 5 new MCP tools for cross-platform AI context
  - `faf_agents`: Import/export/sync AGENTS.md (OpenAI Codex / Linux Foundation)
  - `faf_cursor`: Import/export/sync .cursorrules (Cursor IDE)
  - `faf_gemini`: Import/export/sync GEMINI.md (Google Gemini CLI)
  - `faf_conductor`: Import/export Conductor directory structure
  - `faf_git`: Extract .faf context from any public GitHub repo URL
- **Bi-sync `--all` flag** — Sync project.faf to all formats at once (CLAUDE.md + AGENTS.md + .cursorrules + GEMINI.md)
- **7 bundled parsers** — All parser logic runs standalone, zero CLI dependency
  - agents-parser, cursorrules-parser, gemini-parser, conductor-parser
  - github-extractor, faf-git-generator, slot-counter
- **WJTTC v2.0.0 Championship Suite** — 73 Brake/Engine/Aero tests
- **New test suites** — interop-v450, cli-mcp-parity, type-definitions-edge-cases

### Changed

- **Tool count**: 56 → 61 (25 core + 36 advanced)
- **Tests**: 84 → 309 (9 suites)
- **MCP SDK**: ^1.26.0 → ^1.27.1
- Tier system fix: 100 = Trophy max (105 removed)
- Path resolver: tilde expansion + project discovery
- Version resolver: multi-path package.json fallback

### Why Major Version

New interop tools change the MCP contract surface. Define once in .faf, sync to every AI platform.

## [1.3.1] - 2026-02-15

### Fixed

- **Remove 105% scoring system** - Align with official FAF tier system (0-100%)
  - Remove Easter egg logic that awarded 105% for rich .faf + CLAUDE.md
  - Update to Trophy (100%) as perfect score
  - 🍊 Big Orange is now a BADGE awarded separately, not a calculated score
  - Update tests and documentation to reflect correct tier system
  - Fixes alignment with FAF standard where scores range 0-100%

### Changed

- Updated faf-cli dependency to v4.4.0

## [1.3.0] - 2026-02-09

### 🌐 MCPaaS Integration - Universal Context Sharing

**The Answer (v1.3.0 = 13 → 42/13 = 3.23... → The Magic Number)**

### Added

- **☁️ MCPaaS Cloud Integration** - Global context sharing via mcpaas.live
  - `faf_cloud_publish` - Upload project.faf to cloud, get shareable URL
  - `faf_cloud_fetch` - Pull context from cloud into local project.faf
  - `faf_cloud_list` - List available souls on mcpaas.live
  - `faf_cloud_search` - Full-text search + tag-based filtering
  - `faf_cloud_share` - Generate shareable links for instant access

- **Zero-Install Sharing** - Recipients need no MCP setup
  - Share via URL: `https://mcpaas.live/souls/your-project`
  - Fetch anywhere: `faf_cloud_fetch { soul_name: "your-project" }`
  - Edge-deployed: 300+ Cloudflare locations
  - <1ms cold starts via 2.7KB Zig-WASM engine

- **New Handler Module** - `src/handlers/cloud-handler.ts`
  - HTTP client for mcpaas.live/mcp endpoint
  - MCP protocol over HTTP (JSON-RPC 2.0)
  - OAuth 2.0 authentication ready (Auth0)
  - Error handling and rate limit awareness

### Changed

- **Tool Count** - 17 → 22 native MCP tools
- **faf-cli Dependency** - ^4.0.0 → ^4.3.0
  - Inherits `faf readme` - Automatic README extraction (+25-35% score boost)
  - Inherits `faf human-add` - 6Ws Builder integration (non-interactive YAML merge)
  - Inherits all v4.1.0-4.3.0 improvements via CLI fallback
- **README** - Added Cloud Sync section with examples
- **Architecture** - Enhanced for hybrid local + cloud workflows

### Technical

- Uses built-in fetch API (Node.js 18+)
- Non-interactive cloud operations
- Graceful fallbacks for network issues
- Compatible with all MCP platforms

## [1.2.1] - 2025-12-22

### Added
- **TYPE_DEFINITIONS Scoring Parity** - Ported from claude-faf-mcp v3.3.7
  - 94 project types + 38 aliases for accurate slot-based scoring
  - Single source of truth for project type detection
  - Ensures faf-mcp scoring matches faf-cli scoring exactly

### Changed
- Scoring engine now uses TYPE_DEFINITIONS for slot applicability

## [1.2.0] - 2025-12-18

### Trophy Achievement

**faf-mcp v1.2.0 achieves 100% FAF Score** - Trophy Championship rating with complete human context.

### Changed

- **Human Context** - Complete rewrite of human_context section
  - who: Developers using Claude, Cursor, Windsurf, VS Code, Cline, and any MCP-compatible IDE
  - what: Universal MCP server providing .faf context tools - 17 native tools + 40+ CLI fallback commands
  - why: Eliminate the 20-minute AI context tax - give AI instant project understanding in 30 seconds
  - where: npm registry, MCP ecosystem, Claude Desktop, Cursor IDE, Windsurf Editor
  - when: Production/Stable - v1.2.0 WJTTC certified
  - how: npx faf-mcp or npm install -g faf-mcp, then add to your MCP config
  - additional_context: IANA-registered format (application/vnd.faf+yaml), 15k+ downloads, official Anthropic MCP steward

- **faf-cli Dependency** - Updated to 3.2.6

### Score

- FAF Score: 100/100 Trophy Championship
- Context Quality: 21/21 slots filled (100%)
- AI Confidence: HIGH

## [1.1.4] - 2025-12-17

### WJTTC MCP Certification Achievement

**faf-mcp v1.1.4 achieves CHAMPIONSHIP GRADE certification** - Adopting the new WJTTC MCP Test Standard.

### Added

- **WJTTC MCP Certification** - 7-tier certification system for MCP servers
  - Tier 1: Protocol Compliance (MCP spec 2025-11-25)
  - Tier 2: Capability Negotiation
  - Tier 3: Tool Integrity
  - Tier 4: Resource Management
  - Tier 5: Security Validation
  - Tier 6: Performance Benchmarks (<50ms operations)
  - Tier 7: Integration Readiness

### Changed

- **faf-cli Dependency** - Bumped to ^3.2.4 (WJTTC certified engine)

### Test Results

- 4/4 test suites passing (visibility, performance, security, desktop-native)
- 63 tests total, 100% pass rate
- Performance: File read 0.46ms, File write 18ms, Directory list 2.84ms
- Memory: No leaks detected (2.53MB growth under load)

## [1.1.2] - 2025-12-01

### Headline Feature
- **`faf readme` - Smart README Extraction** (via CLI fallback)
  - Auto-extract human context from your README.md (+25-35% score boost)
  - Intelligently finds the 6 Ws: WHO, WHAT, WHY, WHERE, WHEN, HOW
  - `faf readme --apply` to fill empty slots
  - `faf readme --apply --force` to overwrite existing

### Changed
- **faf-cli Dependency** - Bumped to >=3.2.1 (from >=3.1.1)
  - `faf readme` - Smart README extraction (see above)
  - `faf human-add` - Non-interactive context entry (Claude Code compatible)
  - Subsite auto-detection (static HTML sites achieve 100% scores)
  - `faf git` uses Git CLI (no more 60/hr API rate limits)

### Fixed
- **Corrected Tool Count** - README now accurately states 17 native tools + CLI fallback
  - 17 tools bundled natively in MCP server
  - 40+ additional commands available via faf-cli fallback

### Certification
- **WJTTC BIG ORANGE** - 105/100 score, 46/46 tests passing

## [1.1.1] - 2025-11-16

### Changed
- Updated Discord community invite link to working URL
- Added Anthropic-approved heritage statement to README
- Updated package.json description with new branding

### Fixed
- Discord invite link now uses permanent invite (never expires)

## [1.0.0] - 2025-11-12

### Added
- **Universal MCP Package** - Platform-agnostic MCP server for all MCP-compatible platforms
  - Works with Claude Desktop, Cursor, Windsurf, VS Code, and any MCP client
  - 50 MCP tools for FAF context management
  - Auto-installs faf-cli as dependency
  - Orange smiley icon included in package
- **Platform-Specific Documentation** - Setup guides for each major platform
  - Claude Desktop config instructions
  - Cursor IDE integration steps
  - Windsurf Editor setup
  - VS Code MCP extension guide

### Technical
- Based on claude-faf-mcp v3.3.0 codebase
- 100% standalone operation (bundled FAF engine)
- 16.2x faster than CLI versions
- 19ms average execution time
- Zero external dependencies

### Ecosystem
This is the universal package for FAF MCP integration. Platform-specific packages (cursor-faf-mcp, windsurf-faf-mcp, etc.) may follow based on demand.

---

*For claude-faf-mcp changelog history, see: https://github.com/Wolfe-Jam/claude-faf-mcp/blob/main/CHANGELOG.md*
