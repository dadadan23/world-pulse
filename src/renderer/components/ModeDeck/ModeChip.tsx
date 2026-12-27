import type { KeyboardEvent, PointerEvent } from 'react';
import { toggleMode } from '../../modes/modeActions';
import type { PressMachine } from '../../modes/pressMachine';
import type { ModeDefinition, ModeId } from '../../modes/registry';
import { useModeFeedback } from '../../modes/useModeFeedback';
import { selectModeActive, useSettingsStore } from '../../store/useSettingsStore';
import { hasModifier, keySource } from './useModeHotkeys';

interface ModeChipProps {
  mode: ModeDefinition & { id: ModeId };
  presses: PressMachine<ModeId>;
  tabIndex?: number;
  onFocus?: () => void;
}

const pointerSource = (event: PointerEvent) => `pointer:${event.pointerId}`;

/**
 * One toggle in the Mode Deck: glyph, name, hotkey cap, LED and state. A tap toggles; holding a
 * mode that is off previews it until release.
 */
export function ModeChip({ mode, presses, tabIndex, onFocus }: ModeChipProps) {
  const active = useSettingsStore(selectModeActive(mode.id));
  const peeking = useSettingsStore((state) => state.peekedModes.includes(mode.id));
  const engaging = useModeFeedback((state) => state.feedback?.engaged === mode.id);

  function handlePointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    // Touch keeps sending events here after the finger leaves, unless capture is released.
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    presses.down(mode.id, pointerSource(event));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if ((event.key !== 'Enter' && event.key !== ' ') || hasModifier(event)) return;
    // Stops the browser's own click; the release is picked up by useModeHotkeys.
    event.preventDefault();
    if (!event.repeat) presses.down(mode.id, keySource(event));
  }

  return (
    <button
      type="button"
      className="ob-panel ob-chip"
      data-tone={mode.tone}
      data-peeking={peeking || undefined}
      data-engaging={engaging || undefined}
      aria-pressed={active && !peeking}
      aria-keyshortcuts={mode.hotkey}
      aria-label={peeking ? `${mode.label}, previewing` : mode.label}
      tabIndex={tabIndex}
      onPointerDown={handlePointerDown}
      onPointerUp={(event) => presses.up(pointerSource(event))}
      onPointerLeave={(event) => presses.cancel(pointerSource(event))}
      onPointerCancel={(event) => presses.cancel(pointerSource(event))}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={handleKeyDown}
      onBlur={() => {
        presses.cancel('key:Enter');
        presses.cancel('key:Space');
      }}
      // Assistive tech sends a click with no pointer behind it. Other clicks were handled above.
      onClick={(event) => {
        if (event.detail === 0) toggleMode(mode.id);
      }}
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
          <span className="ob-chip-state">{peeking ? 'PEEK' : active ? 'ON' : 'OFF'}</span>
        </span>
      </span>
    </button>
  );
}
