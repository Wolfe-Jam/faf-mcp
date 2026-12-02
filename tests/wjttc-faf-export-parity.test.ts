/**
 * 🏁 WJTTC — faf-mcp writes what `faf export` and `faf sync` write (BRAKE)
 *
 * The reference is the bundled faf-cli's own command (node_modules/faf-cli,
 * never a `faf` on PATH), run in a twin of the repo, not a copy of faf-mcp's
 * calls into faf-cli's writers: a copy drifts with the code it copies. The
 * cases are the ones that drifted before faf-cli 8.13.2 and this change:
 *   - a number in project.faf renders as written (`2026.10`, not `2026.1`)
 *   - a legacy `.faf` is named `.faf` in every file (claim=, the pointer)
 *   - a project.faf one folder up is named `../project.faf`
 */
import { describe, test, expect, beforeAll, afterAll } from 'bun:test';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { execFileSync } from 'child_process';
import { FafMcpServer } from '../src/server.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

type ToolText = { isError?: boolean; content: Array<{ type: string; text?: string }> };
const FIXTURE = path.join(__dirname, 'fixtures', 'polyglot-p0');
const CLI = path.join(__dirname, '..', 'node_modules', 'faf-cli', 'dist', 'cli.js');
const FAF = [
  'faf_version: "3.0"',
  'project:',
  '  name: parity-demo',
  '  goal: Prove the doors write the engine bytes',
  '  main_language: TypeScript',
  'human_context:',
  '  who: developers',
  '  when: 2026.10',
  '',
].join('\n');
const stripTs = (s: string): string => s.replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z?/g, '<TS>');
const FILES = ['AGENTS.md', 'GEMINI.md', '.cursorrules'];

/** A copy of the fixture repo; the facts file goes where `layout` says. */
function repo(layout: 'project.faf' | '.faf' | 'parent'): { root: string; work: string } {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'faf-parity-')));
  const work = layout === 'parent' ? path.join(root, 'pkg') : root;
  fs.mkdirSync(work, { recursive: true });
  for (const e of fs.readdirSync(FIXTURE)) {fs.cpSync(path.join(FIXTURE, e), path.join(work, e), { recursive: true });}
  fs.writeFileSync(path.join(root, layout === '.faf' ? '.faf' : 'project.faf'), FAF);
  return { root, work };
}

describe('🏁 WJTTC — faf-mcp writes what faf export / faf sync write (faf-cli 8.13.2)', () => {
  let client: Client;
  let server: FafMcpServer;
  const roots: string[] = [];

  beforeAll(async () => {
    server = new FafMcpServer({ transport: 'stdio', fafEnginePath: 'native' });
    const [clientT, serverT] = InMemoryTransport.createLinkedPair();
    await server.getServer().connect(serverT);
    client = new Client({ name: 'wjttc-parity', version: '1.0.0' }, { capabilities: {} });
    await client.connect(clientT);
  });
  afterAll(async () => {
    await client.close();
    await server.getServer().close();
    for (const r of roots) {fs.rmSync(r, { recursive: true, force: true });}
  });

  for (const layout of ['project.faf', '.faf', 'parent'] as const) {
    test(`${layout}: faf_agents / faf_gemini / faf_cursor = faf export --agents --gemini --cursor`, async () => {
      const mine = repo(layout);
      const theirs = repo(layout);
      roots.push(mine.root, theirs.root);
      for (const tool of ['faf_agents', 'faf_gemini', 'faf_cursor']) {
        const res = (await client.callTool({ name: tool, arguments: { path: mine.work, action: 'export', force: true } })) as ToolText;
        expect(res.isError).toBeFalsy();
      }
      execFileSync(process.execPath, [CLI, 'export', '--agents', '--gemini', '--cursor'], { cwd: theirs.work, stdio: 'ignore' });
      for (const f of FILES) {
        expect(fs.readFileSync(path.join(mine.work, f), 'utf-8')).toBe(fs.readFileSync(path.join(theirs.work, f), 'utf-8'));
      }
      const agents = fs.readFileSync(path.join(mine.work, 'AGENTS.md'), 'utf-8');
      const ref = layout === '.faf' ? '.faf' : layout === 'parent' ? '../project.faf' : 'project.faf';
      expect(agents).toContain(`claim=${ref}`);
      if (layout !== 'project.faf') {expect(agents).not.toContain('claim=project.faf');}
      expect(fs.readFileSync(path.join(mine.work, 'GEMINI.md'), 'utf-8')).toContain('2026.10');
    });
  }

  // faf_claude reads <path>/project.faf only (no legacy .faf, no folder up):
  // a separate gap, left to the one-engine work, so only that layout here.
  for (const layout of ['project.faf'] as const) {
    test(`${layout}: faf_claude = faf sync (CLAUDE.md, @AGENTS.md import included)`, async () => {
      const mine = repo(layout);
      const theirs = repo(layout);
      roots.push(mine.root, theirs.root);
      // An AGENTS.md beside CLAUDE.md: faf sync's block then imports it.
      for (const r of [mine, theirs]) {fs.writeFileSync(path.join(r.work, 'AGENTS.md'), '# Team notes\n');}
      const res = (await client.callTool({ name: 'faf_claude', arguments: { path: mine.work } })) as ToolText;
      expect(res.isError).toBeFalsy();
      execFileSync(process.execPath, [CLI, 'sync'], { cwd: theirs.work, stdio: 'ignore' });
      const got = fs.readFileSync(path.join(mine.work, 'CLAUDE.md'), 'utf-8');
      expect(stripTs(got)).toBe(stripTs(fs.readFileSync(path.join(theirs.work, 'CLAUDE.md'), 'utf-8')));
      expect(got).toContain('@AGENTS.md');
    });
  }
});
