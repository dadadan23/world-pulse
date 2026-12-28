import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { BUILD_INFO_META, encodeBuildInfo, type BuildInfo } from '../../utils/buildInfo';
import { BuildFooter } from './BuildFooter';

const DEV_BUILD: BuildInfo = {
  version: '0.3.0',
  release: false,
  commit: 'abc1234',
  committedAt: '2026-12-28T12:06:00-08:00',
  branch: 'claude/some-"branch"',
  modified: false,
};

function setMeta(content: string) {
  const meta = document.createElement('meta');
  meta.name = BUILD_INFO_META;
  meta.content = content;
  document.head.append(meta);
}

const show = (info: Partial<BuildInfo>) => {
  setMeta(encodeBuildInfo({ ...DEV_BUILD, ...info }));
  render(<BuildFooter />);
};

describe('BuildFooter', () => {
  afterEach(() => document.head.querySelector(`meta[name="${BUILD_INFO_META}"]`)?.remove());

  it('identifies an unreleased build by branch, commit and commit time', () => {
    show({});
    expect(screen.getByText('0.3.0 (DEV BUILD)')).toBeInTheDocument();
    expect(screen.getByText('claude/some-"branch"')).toHaveStyle({ textTransform: 'none' });
    expect(screen.getByText('abc1234')).toBeInTheDocument();
    expect(screen.getByText('2026-12-28 20:06 UTC')).toBeInTheDocument();
  });

  it('says when files were edited since the commit', () => {
    show({ modified: true });
    expect(screen.getByText('abc1234 + LOCAL EDITS')).toBeInTheDocument();
  });

  it('shows only version and commit for a release', () => {
    show({ release: true });
    expect(screen.getByText('0.3.0')).toBeInTheDocument();
    expect(screen.getByText('abc1234')).toBeInTheDocument();
    expect(screen.queryByText('BRANCH')).not.toBeInTheDocument();
    expect(screen.queryByText('COMMITTED')).not.toBeInTheDocument();
  });

  it('does not guess when git was not available', () => {
    show({ commit: null, committedAt: null, branch: null });
    expect(screen.getByText('0.3.0')).toBeInTheDocument();
    expect(screen.getByText('NOT RECORDED')).toBeInTheDocument();
  });

  it('shows nothing when the page carries no usable build info', () => {
    setMeta('%');
    const { container } = render(<BuildFooter />);
    expect(container).toBeEmptyDOMElement();
  });
});
