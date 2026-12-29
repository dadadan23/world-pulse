import type { Event } from '@shared/types';

export interface CalloutContent {
  tone: 'cyan' | 'amber' | 'danger';
  /** Severity in words and numbers, so colour is never the only signal. */
  severity: string;
  kind: string;
  headline: string;
  lines: string[];
}

function severityText(severity: number | undefined): Pick<CalloutContent, 'tone' | 'severity'> {
  if (severity === undefined) return { tone: 'cyan', severity: 'INFO' };
  const value = `SEV ${Math.round(severity * 10) / 10}`;
  if (severity >= 7) return { tone: 'danger', severity: `CRITICAL // ${value}` };
  if (severity >= 4) return { tone: 'amber', severity: `ELEVATED // ${value}` };
  return { tone: 'cyan', severity: `NOMINAL // ${value}` };
}

const clip = (text: string, max = 48) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

/** Source data is loosely typed on the wire, so every field is checked before it is shown. */
function typeDetails(event: Event): {
  headline: string;
  details?: (string | undefined)[];
  /** Instead of the event type. */
  kind?: string;
} {
  const data = event.data;
  const num = (key: string) => (typeof data[key] === 'number' ? (data[key] as number) : undefined);
  const text = (key: string) =>
    typeof data[key] === 'string' && data[key] !== '' ? (data[key] as string) : undefined;
  const title = clip(event.title);

  switch (event.type) {
    case 'earthquake': {
      const magnitude = num('magnitude');
      const depth = num('depth');
      return {
        headline: magnitude === undefined ? title : `M${magnitude.toFixed(1)}`,
        details: [depth === undefined ? undefined : `DEPTH ${Math.round(depth)} KM`],
      };
    }
    case 'volcano': {
      const alert = text('alertLevel');
      return {
        headline: clip(text('volcanoName') ?? title),
        details: [alert && `ALERT ${alert.toUpperCase()}`],
      };
    }
    case 'cyclone':
    case 'flood': {
      const level = text('alertLevel');
      const wind = num('peakWind');
      return {
        // The name already says which type it is.
        kind: 'disaster',
        headline: clip(text('name') ?? title),
        // Names GDACS on every label, as credit and because the level is its judgement.
        details: [
          data.ended === true ? 'GDACS ALERT ENDED' : level && `GDACS ${level.toUpperCase()} ALERT`,
          wind === undefined ? undefined : `PEAK WIND ${wind} KM/H`,
        ],
      };
    }
    case 'asteroid': {
      const miss = num('missDistance');
      return {
        headline: clip(text('name') ?? title),
        details: [
          miss === undefined ? undefined : `MISS ${Math.round(miss).toLocaleString('en-US')} KM`,
        ],
      };
    }
    case 'iss': {
      const altitude = num('altitude');
      return {
        headline: title,
        details: [altitude === undefined ? undefined : `ALTITUDE ${Math.round(altitude)} KM`],
      };
    }
    case 'aurora': {
      const kp = num('kpIndex');
      const storm = text('stormLevel');
      return {
        headline: kp === undefined ? title : `KP ${kp}`,
        details: [storm && storm.toUpperCase()],
      };
    }
    default:
      return { headline: title };
  }
}

export function formatCoordinates(lat: number, lon: number): string {
  const ns = lat < 0 ? 'S' : 'N';
  const ew = lon < 0 ? 'W' : 'E';
  return `${Math.abs(lat).toFixed(1)}${ns} ${Math.abs(lon).toFixed(1)}${ew}`;
}

/** `time` is the event's time line, from `formatEventTime`. */
export function calloutContent(event: Event, time: string): CalloutContent {
  const { headline, details = [], kind = event.type } = typeDetails(event);
  const lines = [
    ...details,
    event.location && formatCoordinates(event.location.lat, event.location.lon),
    time.toUpperCase(),
  ].filter((line): line is string => Boolean(line));

  return {
    ...severityText(event.severity),
    kind: kind.toUpperCase(),
    headline,
    lines,
  };
}
