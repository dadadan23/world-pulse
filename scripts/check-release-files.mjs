#!/usr/bin/env node
/**
 * Pre-publish check for a packaged build:
 * - every file named in the electron-updater metadata (latest*.yml) exists under exactly that
 *   name, because the updater builds its download URLs from those names
 * - no published file name contains a space, because GitHub renames such assets on upload
 * - the AppImage name has no version, because the updater renames a versioned AppImage on every
 *   update, which breaks autostart entries and shortcuts that point at it
 * - with a tag argument, the tag matches the package.json version
 *
 * Usage: node scripts/check-release-files.mjs <release-dir> [tag]
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const [dir = 'release', tag] = process.argv.slice(2);
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const failures = [];

if (tag && tag !== `v${version}`) {
  failures.push(`tag ${tag} does not match package.json version ${version}`);
}

const names = existsSync(dir) ? readdirSync(dir) : [];
const metadata = names.filter((name) => /^latest.*\.yml$/.test(name));
if (metadata.length === 0) failures.push(`no latest*.yml found in ${dir}`);

for (const file of metadata) {
  const source = readFileSync(join(dir, file), 'utf8');
  const listed = [...source.matchAll(/^\s*(?:- )?(?:url|path):\s*(.+?)\s*$/gm)].map((match) =>
    match[1].replace(/^(['"])(.*)\1$/, '$2')
  );
  if (listed.length === 0) failures.push(`${file} names no files`);
  for (const name of new Set(listed)) {
    if (!names.includes(name)) failures.push(`${file} names ${name}, which is not in ${dir}`);
  }
}

for (const name of names) {
  if (/\.(AppImage|deb|dmg|zip|exe)$/.test(name) && name.includes(' ')) {
    failures.push(`${name} contains a space`);
  }
  if (/\d+\.\d+\.\d+.*\.AppImage$/.test(name)) {
    failures.push(`${name} contains a version, so the updater would rename it`);
  }
}

if (failures.length > 0) {
  console.error(`Release file check failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.warn(`OK: ${metadata.join(', ')} matches the files in ${dir} (version ${version})`);
