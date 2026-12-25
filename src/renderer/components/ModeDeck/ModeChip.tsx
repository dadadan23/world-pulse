import type { Ref } from 'react';
import type { ModeDefinition } from '../../modes/registry';

interface ModeChipProps {
  mode: ModeDefinition;
  active: boolean;
  tabIndex?: number;
  onToggle: () => void;
  onFocus?: () => void;
  ref?: Ref<HTMLButtonElement>;
}

/** One toggle in the Mode Deck: glyph, name, hotkey cap, LED and ON/OFF state. */
export function ModeChip({ mode, active, tabIndex, onToggle, onFocus, ref }: ModeChipProps) {
  return (
    <button
      ref={ref}
      type="button"
      className="ob-panel ob-chip"
      data-tone={mode.tone}
      aria-pressed={active}
      aria-keyshortcuts={mode.hotkey}
      aria-label={mode.label}
      tabIndex={tabIndex}
      onClick={onToggle}
      onFocus={onFocus}
    >
      <span className="ob-panel-inner ob-chip-inner">
        <svg className="ob-chip-glyph" viewBox="0 0 24 24" aria-hidden="true">
          <path d={mode.glyph} />
        </svg>
        <span className="ob-chip-name">{mode.label}</span>
        <span className="ob-chip-meta" aria-hidden="true">
          <kbd>{mode.hotkey}</kbd>
          <i className="ob-chip-led" />
          <span className="ob-chip-state">{active ? 'ON' : 'OFF'}</span>
        </span>
      </span>
    </button>
  );
}
