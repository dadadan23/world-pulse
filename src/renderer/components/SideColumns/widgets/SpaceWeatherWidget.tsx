import { useEffect, useState } from 'react';
import type { AuroraEvent } from '@shared/types';
import { useAppStore } from '../../../store/useAppStore';
import { Sparkline } from '../../BaselineGauge/BaselineGauge';
import {
  describeBz,
  describeKp,
  describeSolarWind,
  describeXray,
  type Reading,
} from './describeSpaceWeather';

const KP_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const AGE_REFRESH_MS = 30_000;

/** Fixed scale for the speed line, so its height means the same every day. */
const SPEED_MIN = 200;
const SPEED_MAX = 900;

function ReadingRow({ label, reading }: { label: string; reading: Reading }) {
  return (
    <div
      className="ob-space-tone flex items-baseline justify-between gap-2"
      data-tone={reading.tone}
      data-testid={`space-${label.toLowerCase().replace(/\W+/g, '-')}`}
    >
      <span className="ob-label">{label}</span>
      <span className="whitespace-nowrap">
        <span className="ob-label ob-space-note mr-2">{reading.note}</span>
        <span className="ob-value text-xs">{reading.value}</span>
      </span>
    </div>
  );
}

/**
 * Space Wx mode (#413): Kp with its storm level, solar wind, magnetic field and X-ray class. Takes
 * the aurora widget's place in the right column. In portrait it is wider, with the Kp index beside
 * the readings, because the band is low.
 */
export function SpaceWeatherWidget({ isPortrait = false }: { isPortrait?: boolean }) {
  const aurora = useAppStore((state) =>
    state.events.find((e): e is AuroraEvent => e.type === 'aurora')
  );
  const weather = useAppStore((state) => state.spaceWeather);
  const [now, setNow] = useState(Date.now);

  // A reading has to turn stale even when nothing new arrives.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), AGE_REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  const kp = describeKp(aurora, now);
  const kpLevel = aurora?.data.kpIndex ?? 0;
  const history = weather?.solarWind?.history ?? [];

  return (
    <div
      className={`ob-hud-panel ${isPortrait ? 'ob-space-portrait h-full' : ''}`}
      data-testid="space-weather"
    >
      <div className="flex items-center mb-3 pb-2 portrait:mb-1 portrait:pb-1 border-b border-ob-border">
        <span className="ob-label text-ob-text-dim tracking-ultrawide">◆ SPACE WEATHER</span>
      </div>
      <div className={isPortrait ? 'grid grid-cols-2 gap-4' : 'flex flex-col gap-3'}>
        <div className="ob-space-tone" data-tone={kp.tone} data-testid="space-kp">
          <div className="ob-kp-bars" aria-hidden="true">
            {KP_LEVELS.map((level) => (
              <div
                key={level}
                className="ob-kp-bar"
                data-filled={level <= kpLevel || undefined}
                style={{ height: `${(level / 9) * 100}%` }}
              />
            ))}
          </div>
          <div className="flex items-baseline justify-between mt-1">
            <span className="ob-value text-xs">{kp.value}</span>
            <span className="ob-label ob-space-note">{kp.note}</span>
          </div>
          <span className="ob-label">ESTIMATE, NOT FINAL KP</span>
        </div>
        <div className={`flex flex-col ${isPortrait ? '' : 'gap-1'}`}>
          <ReadingRow
            label="Solar wind"
            reading={describeSolarWind(weather?.solarWind ?? null, now)}
          />
          <Sparkline
            values={history.map(
              (speed) => speed && Math.min(Math.max(speed, SPEED_MIN), SPEED_MAX) - SPEED_MIN
            )}
            max={SPEED_MAX - SPEED_MIN}
          />
          <ReadingRow label="Bz" reading={describeBz(weather?.magneticField ?? null, now)} />
          <ReadingRow label="X-ray" reading={describeXray(weather?.xray ?? null, now)} />
        </div>
      </div>
    </div>
  );
}
