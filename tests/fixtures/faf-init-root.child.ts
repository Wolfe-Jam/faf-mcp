/**
 * Run ONLY by tests/wjttc-faf-init-root-rule.test.ts, in a child `bun test`
 * started with HOME set to a fresh folder inside the system temp dir (Bun reads
 * HOME once at startup). The guard refuses to run with any other home.
 */
import { describe, test, expect, beforeAll } from 'bun:test';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { execFileSync } from 'child_process';
import { FafToolHandler } from '../../src/handlers/tools';
import { FafEngineAdapter } from '../../src/handlers/engine-adapter';

const home = fs.realpathSync(os.homedir());
if (!home.startsWith(fs.realpathSync(os.tmpdir()) + path.sep) || process.env.FAF_INIT_ROOT_CHILD !== '1') {
  throw new Error('faf-init-root spec must run in the child with a fake HOME inside the temp dir');
}
const textOf = (r: any): string => (r?.content ?? []).map((c: any) => c.text ?? '').join('\n');

describe('#137 — faf_init follows faf init\'s folder rules (fake HOME)', () => {
  let handler: FafToolHandler;
  let work: string;

  beforeAll(() => {
    delete process.env.FAF_ALLOWED_ROOTS;
    work = path.join(path.dirname(home), 'work');
    fs.mkdirSync(work, { recursive: true });
    handler = new FafToolHandler(new FafEngineAdapter('native'));
  });

  test('the home folder is refused, with a path to pass; nothing is written', async () => {
    const r: any = await handler.callTool('faf_init', { path: home + path.sep });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toContain('Pass path');
    expect(fs.existsSync(path.join(home, 'project.faf'))).toBe(false);
  });

  test('/ is refused', async () => {
    const r: any = await handler.callTool('faf_init', { path: '/' });
    expect(r.isError).toBe(true);
  });

  test('a new, empty ~/Projects/new-app is created (the Desktop new-project flow)', async () => {
    const r: any = await handler.callTool('faf_init', { path: '~/Projects/new-app' });
    expect(r.isError).toBeFalsy();
    expect(fs.existsSync(path.join(home, 'Projects', 'new-app', 'project.faf'))).toBe(true);
  });

  for (const [lang, file, body] of [
    ['Python', 'pyproject.toml', '[project]\nname = "acme-py"\nversion = "0.1.0"\n'],
    ['Rust', 'Cargo.toml', '[package]\nname = "acme-rs"\nversion = "0.1.0"\nedition = "2021"\n'],
    ['Go', 'go.mod', 'module example.com/acme\n\ngo 1.22\n'],
  ] as const) {
    test(`a ${lang} project root (${file}) in a git repo is allowed`, async () => {
      const repo = path.join(work, `repo-${lang.toLowerCase()}`);
      fs.mkdirSync(repo, { recursive: true });
      execFileSync('git', ['init', '-q', repo]);
      fs.writeFileSync(path.join(repo, file), body);
      const r: any = await handler.callTool('faf_init', { path: repo });
      expect(r.isError).toBeFalsy();
      expect(fs.existsSync(path.join(repo, 'project.faf'))).toBe(true);
    });
  }

  test('a subfolder of a git repo without its own manifest is refused; nothing is created', async () => {
    const repo = path.join(work, 'repo-sub');
    fs.mkdirSync(repo, { recursive: true });
    execFileSync('git', ['init', '-q', repo]);
    fs.writeFileSync(path.join(repo, 'package.json'), '{"name":"acme-web","version":"1.0.0"}');
    const r: any = await handler.callTool('faf_init', { path: path.join(repo, 'src', 'components') });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toContain('Nothing was changed');
    expect(fs.existsSync(path.join(repo, 'src'))).toBe(false);
  });

  test('"~" is the home folder, refused with a path to pass; nothing lands in ~/Projects', async () => {
    fs.mkdirSync(path.join(home, 'Projects'), { recursive: true });
    const r: any = await handler.callTool('faf_init', { path: '~' });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toContain('Pass path');
    expect(fs.existsSync(path.join(home, 'Projects', 'project.faf'))).toBe(false);
    expect(fs.existsSync(path.join(home, 'project.faf'))).toBe(false);
  });

  test('"." is the working folder, not a project name', async () => {
    const repo = path.join(work, 'repo-dot');
    fs.mkdirSync(repo, { recursive: true });
    execFileSync('git', ['init', '-q', repo]);
    fs.writeFileSync(path.join(repo, 'package.json'), '{"name":"acme-dot","version":"1.0.0"}');
    const adapter = new FafEngineAdapter('native');
    adapter.setWorkingDirectory(repo);
    const r: any = await new FafToolHandler(adapter).callTool('faf_init', { path: '.' });
    expect(r.isError).toBeFalsy();
    expect(fs.existsSync(path.join(repo, 'project.faf'))).toBe(true);
    expect(fs.existsSync(path.join(home, 'Projects', 'project.faf'))).toBe(false);
  });

  test('a symlink to a subfolder of a git repo is refused like the subfolder', async () => {
    const repo = path.join(work, 'repo-link');
    fs.mkdirSync(path.join(repo, 'src', 'lib'), { recursive: true });
    execFileSync('git', ['init', '-q', repo]);
    fs.writeFileSync(path.join(repo, 'package.json'), '{"name":"acme-link","version":"1.0.0"}');
    const link = path.join(work, 'liblink');
    fs.symlinkSync(path.join(repo, 'src', 'lib'), link);
    const r: any = await handler.callTool('faf_init', { path: link });
    expect(r.isError).toBe(true);
    expect(fs.existsSync(path.join(repo, 'src', 'lib', 'project.faf'))).toBe(false);
  });

  test('a name that comes out empty, or "." resolving to ~/Projects, never writes into ~/Projects itself', async () => {
    const projects = path.join(home, 'Projects');
    fs.rmSync(projects, { recursive: true, force: true });
    fs.mkdirSync(projects, { recursive: true });
    for (const p of [' ~', '!!!', '@']) {
      const r: any = await handler.callTool('faf_init', { path: p });
      expect(r.isError).toBe(true);
      expect(textOf(r)).toContain('Pass a project name or path');
    }
    const adapter = new FafEngineAdapter('native');
    adapter.setWorkingDirectory(projects);
    const dot: any = await new FafToolHandler(adapter).callTool('faf_init', { path: '.' });
    expect(dot.isError).toBe(true);
    expect(fs.existsSync(path.join(projects, 'project.faf'))).toBe(false);
  });

  // ── no path: the session's working folder, under the same rules ──
  const initIn = (wd: string, args: Record<string, unknown> = {}) => {
    const adapter = new FafEngineAdapter('native');
    adapter.setWorkingDirectory(wd);
    return { adapter, run: new FafToolHandler(adapter).callTool('faf_init', args) };
  };

  test('no path, working folder = home: refused, nothing written', async () => {
    const r: any = await initIn(home).run;
    expect(r.isError).toBe(true);
    expect(textOf(r)).toContain('nothing was written');
    expect(fs.existsSync(path.join(home, 'project.faf'))).toBe(false);
  });

  test('no path, working folder = /: refused', async () => {
    const r: any = await initIn('/').run;
    expect(r.isError).toBe(true);
  });

  test('no path, working folder = ~/Projects itself: refused', async () => {
    const projects = path.join(home, 'Projects');
    fs.mkdirSync(projects, { recursive: true });
    const r: any = await initIn(projects).run;
    expect(r.isError).toBe(true);
    expect(fs.existsSync(path.join(projects, 'project.faf'))).toBe(false);
  });

  test('no path, working folder = a repo subfolder without a manifest: refused', async () => {
    const repo = path.join(work, 'repo-nopath-sub');
    fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
    execFileSync('git', ['init', '-q', repo]);
    fs.writeFileSync(path.join(repo, 'package.json'), '{"name":"acme-nopath","version":"1.0.0"}');
    const r: any = await initIn(path.join(repo, 'src')).run;
    expect(r.isError).toBe(true);
    expect(fs.existsSync(path.join(repo, 'src', 'project.faf'))).toBe(false);
  });

  test('no path, working folder outside FAF_ALLOWED_ROOTS: PATH DENIED', async () => {
    const outside = path.join(home, 'Projects', 'outside-nopath');
    fs.mkdirSync(outside, { recursive: true });
    process.env.FAF_ALLOWED_ROOTS = work;
    try {
      const r: any = await initIn(outside).run;
      expect(textOf(r)).toContain('PATH DENIED');
      expect(fs.existsSync(path.join(outside, 'project.faf'))).toBe(false);
    } finally {
      delete process.env.FAF_ALLOWED_ROOTS;
    }
  });

  test('no path, a relative working folder (FAF_WORKING_DIR=rel-app) is that folder, not a project name', async () => {
    const app = path.join(work, 'rel-app');
    fs.mkdirSync(app, { recursive: true });
    fs.writeFileSync(path.join(app, 'package.json'), '{"name":"rel-app","version":"1.0.0"}');
    const prev = process.cwd();
    process.chdir(work);
    try {
      const r: any = await initIn('rel-app').run;
      expect(r.isError).toBeFalsy();
      expect(fs.existsSync(path.join(app, 'project.faf'))).toBe(true);
      expect(fs.existsSync(path.join(home, 'Projects', 'rel-app'))).toBe(false);
    } finally {
      process.chdir(prev);
    }
  });

  test('FAF_ALLOWED_ROOTS, when set, is honoured', async () => {
    process.env.FAF_ALLOWED_ROOTS = work;
    try {
      const r: any = await handler.callTool('faf_init', { path: '~/Projects/outside-roots' });
      expect(r.isError).toBe(true);
      expect(textOf(r)).toContain('PATH DENIED');
      expect(fs.existsSync(path.join(home, 'Projects', 'outside-roots'))).toBe(false);
    } finally {
      delete process.env.FAF_ALLOWED_ROOTS;
    }
  });
});
