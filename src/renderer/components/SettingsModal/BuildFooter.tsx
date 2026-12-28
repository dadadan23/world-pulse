import { useState, type ReactNode } from 'react';
import { readBuildInfo } from '../../utils/buildInfo';

function Row({ label, exact, children }: { label: string; exact?: boolean; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="ob-label">{label}</dt>
      <dd
        className="ob-label text-right break-all"
        style={{
          color: 'var(--ob-text-primary)',
          // Branch names and commits are case-sensitive, and get copied into git commands.
          ...(exact && { textTransform: 'none' }),
        }}
      >
        {children}
      </dd>
    </div>
  );
}

const inUtc = (iso: string) => `${new Date(iso).toISOString().slice(0, 16).replace('T', ' ')} UTC`;

/** Foot of the settings panel (#578): the version, and for unreleased builds the exact code. */
export function BuildFooter() {
  const [build] = useState(readBuildInfo);
  if (!build) return null;
  const { version, release, commit, committedAt, branch, modified } = build;

  return (
    <footer className="mt-4 pt-3 border-t border-ob-border">
      <dl aria-label="Running version" className="flex flex-col gap-1">
        <Row label="VERSION">
          {version}
          {commit && !release && ' (DEV BUILD)'}
        </Row>
        {!release && branch && (
          <Row label="BRANCH" exact>
            {branch}
          </Row>
        )}
        <Row label="COMMIT" exact>
          {commit ?? 'NOT RECORDED'}
          {modified && ' + LOCAL EDITS'}
        </Row>
        {!release && committedAt && <Row label="COMMITTED">{inUtc(committedAt)}</Row>}
      </dl>
    </footer>
  );
}
