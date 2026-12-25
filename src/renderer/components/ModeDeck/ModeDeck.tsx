import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { MODES, type ModeId } from '../../modes/registry';
import { selectModeActive, useSettingsStore } from '../../store/useSettingsStore';
import { ModeChip } from './ModeChip';
import { isModalOpen, useModeHotkeys } from './useModeHotkeys';

const STEP: Record<string, number> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

function DeckChip({
  index,
  focusIndex,
  onFocus,
  register,
}: {
  index: number;
  focusIndex: number;
  onFocus: (index: number) => void;
  register: (index: number, node: HTMLButtonElement | null) => void;
}) {
  const mode = MODES[index];
  const active = useSettingsStore(selectModeActive(mode.id as ModeId));
  const toggleMode = useSettingsStore((state) => state.toggleMode);

  return (
    <ModeChip
      ref={(node) => register(index, node)}
      mode={mode}
      active={active}
      tabIndex={index === focusIndex ? 0 : -1}
      onFocus={() => onFocus(index)}
      onToggle={() => toggleMode(mode.id)}
    />
  );
}

/**
 * Row of mode toggles above the ticker. One tab stop; arrow keys move between chips and
 * Enter toggles, so a TV remote can drive it.
 */
export function ModeDeck({ isPortrait = false }: { isPortrait?: boolean }) {
  const [focusIndex, setFocusIndex] = useState(0);
  const chips = useRef<(HTMLButtonElement | null)[]>([]);
  useModeHotkeys();

  // A remote has no Tab key: an arrow press with nothing focused enters the deck.
  useEffect(() => {
    function enterDeck(event: globalThis.KeyboardEvent) {
      if (!(event.key in STEP) || document.activeElement !== document.body || isModalOpen()) return;
      event.preventDefault();
      chips.current[focusIndex]?.focus();
    }
    window.addEventListener('keydown', enterDeck);
    return () => window.removeEventListener('keydown', enterDeck);
  }, [focusIndex]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    let next: number;
    if (event.key in STEP) next = (focusIndex + STEP[event.key] + MODES.length) % MODES.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = MODES.length - 1;
    else return;
    event.preventDefault();
    event.stopPropagation();
    chips.current[next]?.focus();
  }

  return (
    <div
      role="toolbar"
      aria-label="Display modes"
      className={`ob-deck fixed z-20 ${
        isPortrait ? 'bottom-[182px] left-5 right-5' : 'bottom-[52px] left-[260px] right-[260px]'
      }`}
      onKeyDown={handleKeyDown}
    >
      {MODES.map((mode, index) => (
        <DeckChip
          key={mode.id}
          index={index}
          focusIndex={focusIndex}
          onFocus={setFocusIndex}
          register={(i, node) => {
            chips.current[i] = node;
          }}
        />
      ))}
    </div>
  );
}
