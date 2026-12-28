import type { NextPassState } from '../../../iss/useNextPass';
import { formatAge } from '../../../utils/time';

const HOUR_MS = 3_600_000;

const minutes = (ms: number) => `${Math.max(1, Math.round(ms / 60_000))} MIN`;
const clock = (time: number) => `${new Date(time).toISOString().slice(11, 16)} UTC`;

/** Headline and detail lines for the next pass. */
function describe(state: NextPassState): { headline: string; lines: string[]; active?: boolean } {
  if (state.kind === 'no-location') {
    return { headline: 'LOCATION NEEDED', lines: ['SET IT IN SETTINGS'] };
  }
  const { now } = state;
  if (state.kind === 'none') {
    return {
      headline: 'NONE VISIBLE',
      lines: [`NEXT ${Math.floor((state.until - now) / HOUR_MS)} HOURS`],
    };
  }
  const { start, end, maxElevation, from, to } = state.pass;
  const active = start <= now;
  return {
    active,
    headline: active ? 'VISIBLE NOW' : `IN ${formatAge(now, start)}`,
    lines: [
      active ? `FOR ${minutes(end - now)} MORE` : `${clock(start)} FOR ${minutes(end - start)}`,
      `${from} TO ${to}, UP TO ${Math.round(maxElevation)}°`,
    ],
  };
}

/** When the ISS can next be seen from the viewer's location (#408), with the age of NASA's data. */
export function NextPass({ pass }: { pass: NextPassState }) {
  const { headline, lines, active } = describe(pass);
  return (
    <div
      className="flex flex-col gap-1 whitespace-nowrap portrait:gap-0 portrait:leading-[15px]"
      data-testid="iss-next-pass"
    >
      <span className="ob-label text-ob-text-dim">NEXT VISIBLE PASS</span>
      <span className={`ob-value uppercase ${active ? 'text-ob-amber' : 'text-ob-cyan'}`}>
        {headline}
      </span>
      {lines.map((line) => (
        <span key={line} className="ob-label">
          {line}
        </span>
      ))}
      <span className="ob-label text-ob-text-dim">
        NASA DATA, {formatAge(pass.publishedAt, pass.now)} OLD
      </span>
    </div>
  );
}
