/** What the page was built from. Written into index.html by scripts/vite-plugins/buildInfo.ts. */
export interface BuildInfo {
  version: string;
  /** Built from the release tag of this version, with no edits. */
  release: boolean;
  /** Null when git was not available, such as in a Docker build. */
  commit: string | null;
  /** ISO 8601. */
  committedAt: string | null;
  /** Null when no branch is checked out. */
  branch: string | null;
  /** App files differ from the commit. */
  modified: boolean;
}

export const BUILD_INFO_META = 'world-pulse-build';

/** Encoded, so that a branch name can't break out of the HTML attribute. */
export function encodeBuildInfo(info: BuildInfo): string {
  return encodeURIComponent(JSON.stringify(info));
}

export function readBuildInfo(): BuildInfo | null {
  const content = document.querySelector<HTMLMetaElement>(
    `meta[name="${BUILD_INFO_META}"]`
  )?.content;
  if (!content) return null;
  try {
    return JSON.parse(decodeURIComponent(content)) as BuildInfo;
  } catch {
    return null;
  }
}
