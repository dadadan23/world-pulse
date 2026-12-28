import type { CollectorHealthStatus } from '@shared/types';
import StatusBadge from '../StatusBadge/StatusBadge';
import { formatAge } from '../../utils/time';

type Props = {
  name: string;
  status: CollectorHealthStatus;
  errorCount?: number;
  isStale?: boolean;
  /** When given, the row shows how long ago the source last updated (`null` = never). */
  lastFetchAt?: number | null;
  /** Longest normal gap between updates, shown as a tooltip on the age. */
  expectedLatencyMs?: number;
};

const DOT_CLASSES: Record<CollectorHealthStatus, string> = {
  healthy: 'bg-ob-success ob-glow-success',
  degraded: 'bg-ob-amber',
  disabled: 'bg-ob-danger',
  unconfigured: 'bg-ob-amber opacity-50',
};

const BADGE_STATE: Record<CollectorHealthStatus, 'nominal' | 'warning' | 'critical'> = {
  healthy: 'nominal',
  degraded: 'warning',
  disabled: 'critical',
  unconfigured: 'warning',
};

const STATUS_LABELS: Record<CollectorHealthStatus, string> = {
  healthy: 'LIVE',
  degraded: 'DEGRADED',
  disabled: 'DISABLED',
  unconfigured: 'KEY MISSING',
};

export function CollectorHealthBadge({
  name,
  status,
  errorCount,
  isStale,
  lastFetchAt,
  expectedLatencyMs,
}: Props) {
  const title =
    errorCount != null && errorCount > 0
      ? `${errorCount} error${errorCount !== 1 ? 's' : ''}`
      : undefined;

  const showStale = isStale && status === 'healthy';
  const dotClass = showStale ? 'bg-ob-amber' : DOT_CLASSES[status];
  const badgeState = showStale ? 'warning' : BADGE_STATE[status];
  const label = showStale ? 'STALE' : STATUS_LABELS[status];

  return (
    <div className="flex items-center justify-between gap-1.5 w-full" title={title}>
      <span className="ob-label ob-source-name text-ob-text min-w-0 flex-1 break-words">
        {name.toUpperCase()}
      </span>
      {lastFetchAt !== undefined && status !== 'unconfigured' && (
        <span
          className="ob-label ob-lineage-age text-ob-text-dim tabular-nums"
          aria-label={
            lastFetchAt === null ? 'never updated' : `updated ${formatAge(lastFetchAt)} ago`
          }
          title={
            expectedLatencyMs
              ? `Normally updates within ${formatAge(0, expectedLatencyMs)}`
              : undefined
          }
        >
          {formatAge(lastFetchAt)}
        </span>
      )}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
        <StatusBadge state={badgeState}>{label}</StatusBadge>
      </div>
    </div>
  );
}

export default CollectorHealthBadge;
