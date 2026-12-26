import { useAppStore } from '../../../store/useAppStore';
import { selectModeActive, useSettingsStore } from '../../../store/useSettingsStore';
import { BaselineGauge } from '../../BaselineGauge/BaselineGauge';

/**
 * Baselines mode: the last 24 hours against a normal day (#404). Part of the left column, or a
 * band of its own above the Mode Deck in portrait, where the columns are too low for it.
 */
export function BaselineWidget({ isPortrait = false }: { isPortrait?: boolean }) {
  const active = useSettingsStore(selectModeActive('baselines'));
  const payload = useAppStore((state) => state.baselines);

  if (!active || !payload || payload.baselines.length === 0) return null;

  return (
    <div className={`ob-hud-panel ${isPortrait ? 'ob-baselines-portrait z-10' : ''}`}>
      <div
        className={`flex justify-between gap-x-3 border-b border-ob-border ${
          isPortrait ? 'mb-1 pb-1' : 'flex-col mb-3 pb-2'
        }`}
      >
        <span className="ob-label text-ob-text-dim tracking-ultrawide">◆ NOW VS NORMAL</span>
        <span className="ob-label">LAST 24H VS MEDIAN DAY, PAST {payload.windowDays} DAYS</span>
      </div>
      <div className={isPortrait ? 'grid grid-cols-3 gap-4' : 'flex flex-col gap-3'}>
        {payload.baselines.map((baseline) => (
          <BaselineGauge key={baseline.type} baseline={baseline} />
        ))}
      </div>
    </div>
  );
}
