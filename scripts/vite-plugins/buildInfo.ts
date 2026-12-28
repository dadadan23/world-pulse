import { execFileSync } from 'node:child_process';
import { readFileSync, unwatchFile, watchFile } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import {
  BUILD_INFO_META,
  encodeBuildInfo,
  type BuildInfo,
} from '../../src/renderer/utils/buildInfo.ts';

/** What ends up in the display. Edits elsewhere, such as a lockfile, don't change the build. */
const APP_FILES = ['src', 'public', 'index.html', 'package.json'];

/**
 * The environment without git's own pointers. Inside a commit hook they name the repository being
 * committed to and win over the working directory.
 */
export function gitEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env.GIT_DIR;
  delete env.GIT_WORK_TREE;
  delete env.GIT_INDEX_FILE;
  return env;
}

function git(root: string, ...args: string[]): string | null {
  try {
    return execFileSync('git', args, {
      cwd: root,
      env: gitEnv(),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

export function collectBuildInfo(root: string): BuildInfo {
  const { version } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as {
    version: string;
  };
  const commit = git(root, 'rev-parse', '--short=7', 'HEAD');
  const modified = Boolean(git(root, 'status', '--porcelain', '--', ...APP_FILES));
  const tags = git(root, 'tag', '--points-at', 'HEAD')?.split('\n') ?? [];
  return {
    version,
    release: !modified && tags.includes(`v${version}`),
    commit,
    committedAt: git(root, 'log', '-1', '--format=%cI'),
    branch: git(root, 'branch', '--show-current') || null,
    modified,
  };
}

/**
 * Puts the build's version, branch and commit into index.html (#578). A `define` constant would be
 * read once, when the dev server starts, and be wrong after a branch switch; the page is transformed
 * on every load.
 */
export function buildInfoPlugin(): Plugin {
  let root = '';
  return {
    name: 'build-info',
    configResolved(config) {
      root = config.root;
    },
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { name: BUILD_INFO_META, content: encodeBuildInfo(collectBuildInfo(root)) },
        injectTo: 'head',
      },
    ],
    configureServer(server) {
      // Git appends to this file on every checkout, commit and pull. Vite itself ignores .git.
      const headLog = git(root, 'rev-parse', '--git-path', 'logs/HEAD');
      if (!headLog) return;
      const file = path.resolve(root, headLog);
      const reload = () => server.ws.send({ type: 'full-reload' });
      watchFile(file, { interval: 1000, persistent: false }, reload);
      server.httpServer?.once('close', () => unwatchFile(file, reload));
    },
  };
}
