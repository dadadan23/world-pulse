import type { CostClass, LadderLevel, LiteBehaviour } from './effectCost';

export type ModeTone = 'default' | 'alert';

export interface ModeDefinition {
  id: string;
  label: string;
  /** SVG path data drawn on a 24x24 grid with a stroke (no fill). */
  glyph: string;
  /** Single lower-case character that toggles the mode. */
  hotkey: string;
  tone: ModeTone;
  defaultOn: boolean;
  /** Collector whose data the mode depends on, if any. */
  collector?: string;
  /** Environment variable with the key that the collector needs, if any. */
  keyVariable?: string;
  costClass: CostClass;
  liteBehaviour: LiteBehaviour;
  ladderLevel: LadderLevel;
}

/** Keys set aside for scenes (Q W E R), peek/pause (Space) and mute (M). */
export const RESERVED_HOTKEYS: readonly string[] = ['q', 'w', 'e', 'r', ' ', 'm'];

/** Ordered list of modes. New effects add an entry here. */
export const MODES = [
  {
    id: 'terminator',
    label: 'Terminator',
    glyph: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18 M12 3v18 M12 7h6 M12 12h9 M12 17h6',
    hotkey: '1',
    tone: 'default',
    defaultOn: false,
    costClass: 'low',
    liteBehaviour: 'same',
    ladderLevel: 'L0',
  },
  {
    id: 'cityLabels',
    label: 'Cities',
    glyph: 'M4 20V10h6v10 M10 20V4h10v16 M2 20h20 M14 8h2 M14 12h2 M14 16h2',
    hotkey: '2',
    tone: 'default',
    defaultOn: true,
    costClass: 'medium',
    liteBehaviour: 'same',
    ladderLevel: 'L0',
  },
  {
    id: 'graticule',
    label: 'Grid',
    glyph: 'M4 4h16v16H4z M4 9h16 M4 15h16 M9 4v16 M15 4v16',
    hotkey: '3',
    tone: 'default',
    defaultOn: true,
    costClass: 'low',
    liteBehaviour: 'same',
    ladderLevel: 'L0',
  },
  {
    id: 'issTrack',
    label: 'ISS Track',
    glyph: 'M3 17C7 7 17 7 21 17 M10 7h4v4h-4z M6 9h4 M14 9h4',
    hotkey: '4',
    tone: 'default',
    defaultOn: true,
    collector: 'ISS Tracker',
    costClass: 'low',
    liteBehaviour: 'same',
    ladderLevel: 'L0',
  },
  {
    id: 'aurora',
    label: 'Aurora',
    glyph: 'M4 18C6 8 8 8 9 14 M9 18c2-14 5-14 6-4 M15 18c1-9 3-9 5-3',
    hotkey: '5',
    tone: 'default',
    defaultOn: true,
    collector: 'Aurora/Space Weather',
    costClass: 'low',
    liteBehaviour: 'same',
    ladderLevel: 'L0',
  },
  {
    id: 'callouts',
    label: 'Callouts',
    glyph: 'M4 20l6-8h10 M10 4h10v8 M10 4v8 M4 20h.01',
    hotkey: '6',
    tone: 'default',
    defaultOn: false,
    costClass: 'low',
    liteBehaviour: 'reduced',
    ladderLevel: 'L0',
  },
  {
    id: 'baselines',
    label: 'Baselines',
    glyph: 'M3 13h18 M5 20v-4 M10 20V6 M15 20v-9 M20 20V4',
    hotkey: '7',
    tone: 'default',
    defaultOn: false,
    costClass: 'none',
    liteBehaviour: 'same',
    ladderLevel: 'L0',
  },
  {
    id: 'spaceWeather',
    label: 'Space Wx',
    glyph:
      'M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0 M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2',
    hotkey: '8',
    tone: 'default',
    // Off until asked for. No `collector`: the panel has two sources and marks each gap itself.
    defaultOn: false,
    costClass: 'none',
    liteBehaviour: 'same',
    ladderLevel: 'L0',
  },
  {
    id: 'fires',
    label: 'Fires',
    glyph: 'M4 14h6v6H4z M14 13h7v7h-7z M9 4h6v6H9z',
    hotkey: '9',
    tone: 'default',
    defaultOn: false,
    collector: 'NASA Wildfires',
    keyVariable: 'FIRMS_MAP_KEY',
    costClass: 'low',
    liteBehaviour: 'reduced',
    ladderLevel: 'L3',
  },
] as const satisfies readonly ModeDefinition[];

export type ModeId = (typeof MODES)[number]['id'];

export function getMode(id: string): ModeDefinition | undefined {
  return MODES.find((mode) => mode.id === id);
}

export function isModeId(id: string): id is ModeId {
  return MODES.some((mode) => mode.id === id);
}
