/**
 * #117 — faf_init with no path writes in the session's current directory,
 * as its description says (it used to fall back to ~/Projects/unnamed-project),
 * and never in the home folder or a filesystem root.
 * #119 — faf_sync's dry run and apply count the same changes when two
 * frontend frameworks both target stack.frontend.
 */
import { describe, test, expect, afterAll } from 'bun:test';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { FafToolHandler } from '../src/handlers/tools.js';
import { FafEngineAdapter } from '../src/handlers/engine-adapter.js';
import { syncFafFile } from '../src/faf-core/commands/sync.js';

const made: string[] = [];
const tmp = (name: string) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `faf-${name}-`));
  made.push(d);
  return d;
};
afterAll(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

const text = (r: any): string => r.content?.[0]?.text ?? '';

describe('#117 — faf_init {} uses the current directory', () => {
  test('writes project.faf in the session folder, not ~/Projects/unnamed-project', async () => {
    const dir = fs.realpathSync(tmp('init-cwd'));
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'acme-orders' }));
    const adapter = new FafEngineAdapter();
    adapter.setWorkingDirectory(dir);
    const r = await new FafToolHandler(adapter).callTool('faf_init', {});
    expect(r.isError).toBeFalsy();
    expect(fs.existsSync(path.join(dir, 'project.faf'))).toBe(true);
    expect(text(r)).toContain(dir);
    expect(text(r)).not.toContain('unnamed-project');
    expect(adapter.getWorkingDirectory()).toBe(dir);
  });

  test('refuses the home folder and writes nothing there', async () => {
    const adapter = new FafEngineAdapter();
    adapter.setWorkingDirectory(os.homedir());
    const existed = fs.existsSync(path.join(os.homedir(), 'project.faf'));
    const r = await new FafToolHandler(adapter).callTool('faf_init', {});
    expect(r.isError).toBe(true);
    expect(text(r)).toContain('nothing was written');
    expect(fs.existsSync(path.join(os.homedir(), 'project.faf'))).toBe(existed);
  });
});

describe('#119 — faf_sync counts each field once', () => {
  test('two frontend frameworks: dry run and apply report the same number', async () => {
    const dir = tmp('sync-two');
    fs.writeFileSync(path.join(dir, 'project.faf'), 'faf_version: "3.0"\nproject:\n  name: two\n');
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'two', dependencies: { react: '^18', svelte: '^4' } }));
    const dry = await syncFafFile(dir, { json: true });
    const applied = await syncFafFile(dir, { json: true, auto: true });
    expect(dry.changesDetected).toBe(1);
    expect(applied.changesApplied).toBe(dry.changesDetected);
    expect(applied.message).toBe('Applied 1 changes to project.faf');
  });
});
