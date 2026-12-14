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
