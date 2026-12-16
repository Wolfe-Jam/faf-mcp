/**
 * faf_quick, faf_git (with path) and faf_write follow the same root rule as
 * faf_init and faf_auto (faf-cli projectRootProblem, 8.16): a new project.faf
 * goes only in a project's root folder. A subfolder of a git repo without its
 * own manifest is refused and nothing is written; faf_git refuses before any
 * clone. Temp folders only; HOME is never touched.
 */
import { describe, test, expect, beforeAll, afterAll } from 'bun:test';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { execFileSync } from 'child_process';
import { FafToolHandler } from '../src/handlers/tools';
import { FafEngineAdapter } from '../src/handlers/engine-adapter';

const textOf = (r: any): string => (r?.content ?? []).map((c: any) => c.text ?? '').join('\n');

describe('the root rule holds for every writer of a new project.faf', () => {
  let handler: FafToolHandler;
  let base: string;
  let repo: string;
  let sub: string;
  let rootsBefore: string | undefined;

  beforeAll(() => {
    base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fafmcp-root-')));
    repo = path.join(base, 'repo');
    sub = path.join(repo, 'docs');
    fs.mkdirSync(sub, { recursive: true });
    execFileSync('git', ['init', '-q'], { cwd: repo });
    fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'tide-api', version: '1.0.0' }));
    rootsBefore = process.env.FAF_ALLOWED_ROOTS;
    process.env.FAF_ALLOWED_ROOTS = base;
    handler = new FafToolHandler(new FafEngineAdapter('native'));
  });

  afterAll(() => {
    if (rootsBefore === undefined) delete process.env.FAF_ALLOWED_ROOTS;
    else process.env.FAF_ALLOWED_ROOTS = rootsBefore;
    fs.rmSync(base, { recursive: true, force: true });
  });

  test('faf_quick refuses a repo subfolder; nothing is written', async () => {
    const r: any = await handler.callTool('faf_quick', { input: 'tide-docs, tide tables, TypeScript', path: sub });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toContain('Nothing was changed');
    expect(fs.existsSync(path.join(sub, 'project.faf'))).toBe(false);
  });

  test('faf_quick still writes in the repo root', async () => {
    const r: any = await handler.callTool('faf_quick', { input: 'tide-api, tide tables, TypeScript', path: repo });
    expect(r.isError).toBeFalsy();
    expect(fs.existsSync(path.join(repo, 'project.faf'))).toBe(true);
    fs.rmSync(path.join(repo, 'project.faf'));
  });

  test('faf_git with a repo subfolder as path refuses before any clone', async () => {
    const r: any = await handler.callTool('faf_git', { url: 'https://github.com/example-org/example-repo', path: sub });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toContain('Nothing was changed');
    expect(fs.existsSync(path.join(sub, 'project.faf'))).toBe(false);
  });

  test('faf_write refuses a new project.faf in a repo subfolder; nothing is written', async () => {
    const target = path.join(sub, 'project.faf');
    const r: any = await handler.callTool('faf_write', { path: target, content: 'faf_version: 3.0\nproject:\n  name: x\n' });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toContain('Nothing was written');
    expect(fs.existsSync(target)).toBe(false);
  });

  test('a leftover .faf in a repo subfolder does not switch the rule off', async () => {
    const legacy = path.join(repo, 'legacy');
    fs.mkdirSync(legacy, { recursive: true });
    fs.writeFileSync(path.join(legacy, '.faf'), 'faf_version: 2.5.0\n');
    const q: any = await handler.callTool('faf_quick', { input: 'legacy, old notes, TypeScript', path: legacy });
    expect(q.isError).toBe(true);
    const g: any = await handler.callTool('faf_git', { url: 'https://github.com/example-org/example-repo', path: legacy });
    expect(g.isError).toBe(true);
    expect(textOf(g)).toContain('Nothing was changed');
    expect(fs.existsSync(path.join(legacy, 'project.faf'))).toBe(false);
  });

  test('faf_write refuses a new project.fafm in a repo subfolder', async () => {
    const target = path.join(sub, 'project.fafm');
    const r: any = await handler.callTool('faf_write', { path: target, content: 'fafm: 1\n' });
    expect(r.isError).toBe(true);
    expect(fs.existsSync(target)).toBe(false);
  });

  test('still allowed: a package subfolder with its own manifest, and a new folder outside git', async () => {
    const pkg = path.join(repo, 'packages', 'tide-cli');
    fs.mkdirSync(pkg, { recursive: true });
    fs.writeFileSync(path.join(pkg, 'package.json'), JSON.stringify({ name: 'tide-cli', version: '1.0.0' }));
    const a: any = await handler.callTool('faf_quick', { input: 'tide-cli, tide tables in a terminal, TypeScript', path: pkg });
    expect(a.isError).toBeFalsy();
    expect(fs.existsSync(path.join(pkg, 'project.faf'))).toBe(true);
    const outside = path.join(base, 'new-app');
    fs.mkdirSync(outside);
    const b: any = await handler.callTool('faf_write', { path: path.join(outside, 'project.faf'), content: 'faf_version: 3.0\nproject:\n  name: new-app\n' });
    expect(b.isError).toBeFalsy();
    expect(fs.existsSync(path.join(outside, 'project.faf'))).toBe(true);
  });

  test('faf_write still writes other files in the subfolder', async () => {
    const target = path.join(sub, 'notes.md');
    const r: any = await handler.callTool('faf_write', { path: target, content: '# notes\n' });
    expect(r.isError).toBeFalsy();
    expect(fs.existsSync(target)).toBe(true);
  });
});
