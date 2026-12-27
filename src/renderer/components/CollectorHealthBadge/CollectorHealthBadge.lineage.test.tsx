import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import CollectorHealthBadge from './CollectorHealthBadge';

const ago = (ms: number) => Date.now() - ms;

describe('CollectorHealthBadge lineage', () => {
  it.each([
    ['healthy', false, 'LIVE'],
    ['healthy', true, 'STALE'],
    ['degraded', false, 'DEGRADED'],
    ['disabled', false, 'DISABLED'],
  ] as const)('shows age and state text when %s (stale: %s)', (status, isStale, label) => {
    render(
      <CollectorHealthBadge
        name="source"
        status={status}
        isStale={isStale}
        lastFetchAt={ago(14 * 60_000)}
      />
    );
    expect(screen.getByText('14m')).toHaveAttribute('aria-label', 'updated 14m ago');
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it('says how long an update normally takes', () => {
    render(
      <CollectorHealthBadge
        name="source"
        status="healthy"
        lastFetchAt={ago(60_000)}
        expectedLatencyMs={3 * 60 * 60_000}
      />
    );
    expect(screen.getByText('1m')).toHaveAttribute('title', 'Normally updates within 3h');
  });

  it('marks a source that has never updated', () => {
    render(<CollectorHealthBadge name="source" status="healthy" lastFetchAt={null} />);
    expect(screen.getByLabelText('never updated')).toHaveTextContent('--');
  });

  it('shows no age for an unconfigured source', () => {
    render(<CollectorHealthBadge name="source" status="unconfigured" lastFetchAt={null} />);
    expect(screen.queryByLabelText('never updated')).not.toBeInTheDocument();
    expect(screen.getByText('KEY MISSING')).toBeInTheDocument();
  });
});
