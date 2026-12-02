/**
 * 🏁 WJTTC — faf-mcp publishes to npm through OIDC Trusted Publishing (4.3.0)
 *
 * A GitHub release runs publish-npm.yml: no npm token in the repo, id-token
 * write, environment `npm` (npm's Trusted Publisher names this workflow file
 * and environment), Node 24 for npm 11.5.1+, and a version already on npm (a
 * hand publish) is not published again.
 */
import { describe, test, expect } from 'bun:test';
import * as fs from 'fs';
import * as path from 'path';
import { parse } from 'yaml';

const ROOT = path.join(__dirname, '..');
const read = (f: string): string => fs.readFileSync(path.join(ROOT, f), 'utf-8');

describe('🏁 WJTTC — npm publish through OIDC', () => {
  test('on release: no token, id-token write, environment npm, Node 24, a hand publish is not re-published', () => {
    const t = read('.github/workflows/publish-npm.yml');
    const wf = parse(t);
    expect(wf.on.release.types).toEqual(['published']);
    const job = wf.jobs.publish;
    expect(job.environment).toBe('npm');
    expect(job.permissions['id-token']).toBe('write');
    expect(t).not.toMatch(/NPM_TOKEN|_authToken|secrets\./);
    expect(t).toContain('unset NODE_AUTH_TOKEN');
    const node = job.steps.find((s: { uses?: string }) => String(s.uses ?? '').startsWith('actions/setup-node'));
    expect(node.with['node-version']).toBe('24.x');
    expect(JSON.stringify(job.steps)).toContain('already on npm');
    expect(t).toContain('registry.npmjs.org/faf-mcp/');
  });

  test('the tag must equal package.json, and the registry publish waits for npm', () => {
    expect(read('.github/workflows/publish-npm.yml')).toContain('package.json version == release tag');
    expect(read('.github/workflows/mcp-registry-publish.yml')).toMatch(/registry\.npmjs\.org\/\$\{PKG\}\/\$\{VER\}/);
  });
});
