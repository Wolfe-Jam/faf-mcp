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

describe('🏁 WJTTC — faf-mcp writes what faf export / faf sync write (faf-cli 8.15.0)', () => {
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

  // faf_claude finds the facts file as `faf sync` does and writes CLAUDE.md in
  // the folder asked for; with `all`, AGENTS.md is written first, so a fresh
  // repo's CLAUDE.md already imports it.
  for (const layout of ['project.faf', '.faf', 'parent'] as const) {
    test(`${layout}, fresh repo: faf_claude { all } = faf export + faf sync`, async () => {
      const mine = repo(layout);
      const theirs = repo(layout);
      roots.push(mine.root, theirs.root);
      const res = (await client.callTool({ name: 'faf_claude', arguments: { path: mine.work, all: true } })) as ToolText;
      expect(res.isError).toBeFalsy();
      execFileSync(process.execPath, [CLI, 'export', '--agents', '--gemini', '--cursor', '--copilot'], { cwd: theirs.work, stdio: 'ignore' });
      execFileSync(process.execPath, [CLI, 'sync'], { cwd: theirs.work, stdio: 'ignore' });
      // `all` includes GitHub Copilot's instructions (faf-mcp 4.4.0).
      for (const f of [...FILES, '.github/copilot-instructions.md']) {
        expect(fs.readFileSync(path.join(mine.work, f), 'utf-8')).toBe(fs.readFileSync(path.join(theirs.work, f), 'utf-8'));
      }
      const got = fs.readFileSync(path.join(mine.work, 'CLAUDE.md'), 'utf-8');
      expect(stripTs(got)).toBe(stripTs(fs.readFileSync(path.join(theirs.work, 'CLAUDE.md'), 'utf-8')));
      expect(got).toContain('@AGENTS.md');
    });
  }

  test('an empty project.faf: the exports write what faf export writes from it', async () => {
    const mine = repo('project.faf');
    const theirs = repo('project.faf');
    roots.push(mine.root, theirs.root);
    for (const r of [mine, theirs]) {fs.writeFileSync(path.join(r.root, 'project.faf'), '# nothing yet\n');}
    for (const tool of ['faf_agents', 'faf_gemini', 'faf_cursor']) {
      const res = (await client.callTool({ name: tool, arguments: { path: mine.work, action: 'export', force: true } })) as ToolText;
      expect(res.isError).toBeFalsy();
    }
    execFileSync(process.execPath, [CLI, 'export', '--agents', '--gemini', '--cursor'], { cwd: theirs.work, stdio: 'ignore' });
    for (const f of FILES) {
      expect(fs.readFileSync(path.join(mine.work, f), 'utf-8')).toBe(fs.readFileSync(path.join(theirs.work, f), 'utf-8'));
    }
  });

  test('a project.faf two folders up is not found, as faf export does not find it', async () => {
    const { root } = repo('project.faf');
    roots.push(root);
    const deep = path.join(root, 'a', 'b');
    fs.mkdirSync(deep, { recursive: true });
    let cliFailed = false;
    try {
      execFileSync(process.execPath, [CLI, 'export', '--agents'], { cwd: deep, stdio: 'ignore' });
    } catch {
      cliFailed = true;
    }
    expect(cliFailed).toBe(true);
    for (const tool of ['faf_agents', 'faf_gemini', 'faf_cursor', 'faf_claude']) {
      await client.callTool({ name: tool, arguments: { path: deep, action: 'export', force: true } });
    }
    expect(fs.readdirSync(deep)).toEqual([]);
    const missing = (await client.callTool({ name: 'faf_agents', arguments: { path: path.join(root, 'nope'), action: 'export', force: true } })) as ToolText;
    expect(missing.content[0].text).not.toContain('ENOENT');
  });

  test('faf_auto leaves CLAUDE.md exactly as faf sync writes it (import included)', async () => {
    const mine = repo('project.faf');
    roots.push(mine.root);
    fs.writeFileSync(path.join(mine.work, 'AGENTS.md'), '# Team notes\n');
    const res = (await client.callTool({ name: 'faf_auto', arguments: { path: mine.work } })) as ToolText;
    expect(res.isError).toBeFalsy();
    const after = fs.readFileSync(path.join(mine.work, 'CLAUDE.md'), 'utf-8');
    expect(after).toContain('@AGENTS.md');
    execFileSync(process.execPath, [CLI, 'sync'], { cwd: mine.work, stdio: 'ignore' });
    expect(stripTs(fs.readFileSync(path.join(mine.work, 'CLAUDE.md'), 'utf-8'))).toBe(stripTs(after));
  });

  test('a refused CLAUDE.md still names the files written before it', async () => {
    const mine = repo('project.faf');
    roots.push(mine.root);
    const outside = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'faf-out-')));
    roots.push(outside);
    fs.writeFileSync(path.join(outside, 'CLAUDE.md'), '# elsewhere\n');
    fs.symlinkSync(path.join(outside, 'CLAUDE.md'), path.join(mine.work, 'CLAUDE.md'));
    const res = (await client.callTool({ name: 'faf_claude', arguments: { path: mine.work, all: true } })) as ToolText;
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain('Written before it: AGENTS.md, .cursorrules, GEMINI.md');
    expect(fs.readFileSync(path.join(outside, 'CLAUDE.md'), 'utf-8')).toBe('# elsewhere\n');
  });

  test('the replies name the facts file as found (.faf), and the not-found line is one line', async () => {
    const mine = repo('.faf');
    roots.push(mine.root);
    for (const [tool, file] of [['faf_agents', 'AGENTS.md'], ['faf_gemini', 'GEMINI.md'], ['faf_cursor', '.cursorrules']]) {
      const res = (await client.callTool({ name: tool, arguments: { path: mine.work, action: 'export', force: true } })) as ToolText;
      expect(res.content[0].text).toContain(`Exported .faf to ${file}`);
    }
    const res = (await client.callTool({ name: 'faf_claude', arguments: { path: mine.work } })) as ToolText;
    expect(res.content[0].text).toContain('from .faf');
    const empty = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'faf-none-')));
    roots.push(empty);
    const none = (await client.callTool({ name: 'faf_agents', arguments: { path: empty, action: 'export', force: true } })) as ToolText;
    expect(none.content[0].text).toContain('No project.faf (or .faf) here or one folder up.');
  });

  for (const layout of ['parent', '.faf'] as const) {
    test(`faf_auto never rewrites a ${layout === 'parent' ? 'project.faf one folder up' : 'legacy .faf'}: it creates project.faf here, as faf auto does`, async () => {
      const mine = repo(layout);
      roots.push(mine.root);
      const factsFile = path.join(mine.root, layout === '.faf' ? '.faf' : 'project.faf');
      const before = fs.readFileSync(factsFile, 'utf-8');
      const res = (await client.callTool({ name: 'faf_auto', arguments: { path: mine.work } })) as ToolText;
      expect(res.isError).toBeFalsy();
      expect(fs.readFileSync(factsFile, 'utf-8')).toBe(before);
      expect(fs.existsSync(path.join(mine.work, 'project.faf'))).toBe(true);
    });
  }

  test('faf_claude with a folder that is not there writes nothing, not into the last folder used', async () => {
    const first = repo('project.faf');
    roots.push(first.root);
    await client.callTool({ name: 'faf_score', arguments: { path: first.work } });
    const res = (await client.callTool({ name: 'faf_claude', arguments: { path: path.join(first.root, 'nope') } })) as ToolText;
    expect(res.isError).toBe(true);
    expect(fs.existsSync(path.join(first.work, 'CLAUDE.md'))).toBe(false);
  });

  test('faf_agents says when CLAUDE.md does not import AGENTS.md yet; faf_claude { all } does not', async () => {
    const mine = repo('project.faf');
    roots.push(mine.root);
    fs.writeFileSync(path.join(mine.work, 'CLAUDE.md'), '<!-- faf:start -->\nold\n<!-- faf:end -->\n');
    const res = (await client.callTool({ name: 'faf_agents', arguments: { path: mine.work, action: 'export', force: true } })) as ToolText;
    expect(res.content[0].text).toContain('Run faf_claude so CLAUDE.md imports AGENTS.md.');
    const all = (await client.callTool({ name: 'faf_claude', arguments: { path: mine.work, all: true } })) as ToolText;
    expect(all.content[0].text).not.toContain('Run faf_claude so CLAUDE.md imports AGENTS.md.');
    expect(fs.readFileSync(path.join(mine.work, 'CLAUDE.md'), 'utf-8')).toContain('@AGENTS.md');
  });

  for (const layout of ['project.faf', '.faf', 'parent'] as const) {
    test(`${layout}: faf_claude { copilot } = faf export --copilot (the facts file named as found)`, async () => {
      const mine = repo(layout);
      const theirs = repo(layout);
      roots.push(mine.root, theirs.root);
      const res = (await client.callTool({ name: 'faf_claude', arguments: { path: mine.work, copilot: true } })) as ToolText;
      expect(res.isError).toBeFalsy();
      expect(res.content[0].text).toContain('.github/copilot-instructions.md');
      execFileSync(process.execPath, [CLI, 'export', '--copilot'], { cwd: theirs.work, stdio: 'ignore' });
      const f = '.github/copilot-instructions.md';
      expect(fs.readFileSync(path.join(mine.work, f), 'utf-8')).toBe(fs.readFileSync(path.join(theirs.work, f), 'utf-8'));
      const ref = layout === '.faf' ? '.faf' : layout === 'parent' ? '../project.faf' : 'project.faf';
      expect(fs.readFileSync(path.join(mine.work, f), 'utf-8')).toContain(`claim=${ref}`);
      expect(fs.existsSync(path.join(mine.work, 'AGENTS.md'))).toBe(false); // copilot alone writes only Copilot + CLAUDE.md
    });
  }

  test('a refused Copilot file (a .github link out of the folder, or not UTF-8): CLAUDE.md is still written, the Copilot file is not, and the reply names why', async () => {
    const out = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'faf-cop-out-')));
    roots.push(out);
    for (const [label, setup] of [
      ['link out', (w: string) => fs.symlinkSync(out, path.join(w, '.github'))],
      ['not UTF-8', (w: string) => { fs.mkdirSync(path.join(w, '.github')); fs.writeFileSync(path.join(w, '.github', 'copilot-instructions.md'), Buffer.from([0xff, 0xfe, 0x00, 0x41])); }],
    ] as const) {
      const mine = repo('project.faf');
      roots.push(mine.root);
      setup(mine.work);
      const before = fs.existsSync(path.join(mine.work, '.github', 'copilot-instructions.md')) ? fs.readFileSync(path.join(mine.work, '.github', 'copilot-instructions.md')) : null;
      const res = (await client.callTool({ name: 'faf_claude', arguments: { path: mine.work, copilot: true } })) as ToolText;
      expect(fs.existsSync(path.join(mine.work, 'CLAUDE.md'))).toBe(true);
      expect(res.content[0].text).toContain('.github/copilot-instructions.md not written');
      if (label === 'link out') {expect(fs.readdirSync(out)).toEqual([]);}
      else {expect(fs.readFileSync(path.join(mine.work, '.github', 'copilot-instructions.md'))).toEqual(before);}
    }
  });
});
