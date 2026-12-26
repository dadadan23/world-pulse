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
function typeDetails(event: Event): { headline: string; detail?: string } {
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
        detail: depth === undefined ? undefined : `DEPTH ${Math.round(depth)} KM`,
      };
    }
    case 'volcano': {
      const alert = text('alertLevel');
      return {
        headline: clip(text('volcanoName') ?? title),
        detail: alert && `ALERT ${alert.toUpperCase()}`,
      };
    }
    case 'asteroid': {
      const miss = num('missDistance');
      return {
        headline: clip(text('name') ?? title),
        detail:
          miss === undefined ? undefined : `MISS ${Math.round(miss).toLocaleString('en-US')} KM`,
      };
    }
    case 'iss': {
      const altitude = num('altitude');
      return {
        headline: title,
        detail: altitude === undefined ? undefined : `ALTITUDE ${Math.round(altitude)} KM`,
      };
    }
    case 'aurora': {
      const kp = num('kpIndex');
      const storm = text('stormLevel');
      return {
        headline: kp === undefined ? title : `KP ${kp}`,
        detail: storm && storm.toUpperCase(),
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

export function calloutContent(event: Event, age: string): CalloutContent {
  const { headline, detail } = typeDetails(event);
  const time = new Date(event.timestamp).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const lines = [
    detail,
    event.location && formatCoordinates(event.location.lat, event.location.lon),
    `${time} // ${age.toUpperCase()}`,
  ].filter((line): line is string => Boolean(line));

  return {
    ...severityText(event.severity),
    kind: event.type.toUpperCase(),
    headline,
    lines,
  };
}
