// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { collectBuildInfo } from './buildInfo';

describe('collectBuildInfo', () => {
  let root: string;
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=t',
        '-c',
        'user.email=t@example.com',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd: root, encoding: 'utf8', stdio: 'pipe' }
    ).trim();

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'build-info-'));
    mkdirSync(path.join(root, 'src'));
    writeFileSync(path.join(root, 'package.json'), '{"version":"1.2.3"}');
    writeFileSync(path.join(root, 'src/a.ts'), 'a');
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const commitAll = () => {
    git('init', '-b', 'topic');
    git('add', '.');
    git('commit', '--no-verify', '-m', 'first');
  };

  it('reports the branch and commit of an unreleased build', () => {
    commitAll();
    const info = collectBuildInfo(root);
    expect(info).toMatchObject({
      version: '1.2.3',
      release: false,
      branch: 'topic',
      modified: false,
    });
    expect(git('rev-parse', 'HEAD').startsWith(info.commit!)).toBe(true);
    expect(Date.parse(info.committedAt!)).not.toBeNaN();
  });

  it('is a release only on the tag of its own version, without edits', () => {
    commitAll();
    git('tag', 'v1.2.2');
    expect(collectBuildInfo(root).release).toBe(false);
    git('tag', 'v1.2.3');
    git('checkout', '--detach');
    expect(collectBuildInfo(root)).toMatchObject({ release: true, branch: null });

    writeFileSync(path.join(root, 'package-lock.json'), '{}');
    expect(collectBuildInfo(root)).toMatchObject({ release: true, modified: false });
    writeFileSync(path.join(root, 'src/new.ts'), 'b');
    expect(collectBuildInfo(root)).toMatchObject({ release: false, modified: true });
  });

  it('still gives the version without git', () => {
    expect(collectBuildInfo(root)).toEqual({
      version: '1.2.3',
      release: false,
      commit: null,
      committedAt: null,
      branch: null,
      modified: false,
    });
  });
});
