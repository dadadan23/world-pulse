import { useVisibleEvents } from '../../../hooks/useVisibleEvents';
import type { EventType } from '@shared/types';
import { VerticalEventTicker } from './VerticalEventTicker';

const TYPES: ReadonlySet<EventType> = new Set<EventType>([
  'earthquake',
  'volcano',
  'cyclone',
  'flood',
]);

/** Left column widget: scrolling feed of earthquakes, volcanoes, cyclones and floods. */
export function GeologicTicker() {
  const events = useVisibleEvents();

  const shown = events.filter((e) => TYPES.has(e.type)).sort((a, b) => b.timestamp - a.timestamp);

  return <VerticalEventTicker headerLabel="◆ EARTH PULSE" events={shown} />;
}
