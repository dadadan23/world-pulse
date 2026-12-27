import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useAlertStore } from '../../alert/useAlertStore';
import { endPeek, startPeek, toggleMode } from '../../modes/modeActions';
import { createPressMachine } from '../../modes/pressMachine';
import { MODES, type ModeId } from '../../modes/registry';
import { SCENES } from '../../modes/scenes';
import { useShowtime } from '../../modes/useShowtime';
import { selectModeActive, useSettingsStore } from '../../store/useSettingsStore';
import { ModeChip } from './ModeChip';
import { ModeToast } from './ModeToast';
import { SceneButton, ShowtimeButton } from './SceneButton';
import { useDeckIdle } from './useDeckIdle';
import { isModalOpen, useModeHotkeys } from './useModeHotkeys';

const STEP: Record<string, number> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/** Chips, then scenes, then Showtime. */
const CONTROL_COUNT = MODES.length + SCENES.length + 1;

const createPresses = () =>
  createPressMachine<ModeId>({
    isOn: (id) => selectModeActive(id)(useSettingsStore.getState()),
    onTap: toggleMode,
    onPeekStart: startPeek,
    onPeekEnd: endPeek,
  });

/** Thin line that fills while a Showtime scene is on. An alert pauses the cycle and hides it. */
function ShowtimeProgress() {
  const scene = useSettingsStore((state) => state.showtime?.scene);
  const seconds = useSettingsStore((state) => state.showtimeCycleSeconds);
  const alerting = useAlertStore((state) => state.phase.name === 'alert');
  if (!scene || alerting) return null;
  return (
    <div className="ob-showtime-progress" data-testid="showtime-progress" aria-hidden="true">
      <i key={scene} style={{ animationDuration: `${seconds}s` }} />
    </div>
  );
}

/**
 * Mode toggles and scenes above the ticker. One tab stop; arrow keys move between controls and
 * Enter activates, so a TV remote can drive it. Collapses to a strip of LEDs when nobody is there.
 */
export function ModeDeck({ isPortrait = false }: { isPortrait?: boolean }) {
  const [focusIndex, setFocusIndex] = useState(0);
  const [presses] = useState(createPresses);
  const deck = useRef<HTMLDivElement>(null);
  const idle = useDeckIdle(deck);
  useModeHotkeys(presses);
  useShowtime();

  const focusControl = (index: number) => deck.current?.querySelectorAll('button')[index]?.focus();

  // A remote has no Tab key: an arrow press with nothing focused enters the deck.
  useEffect(() => {
    function enterDeck(event: globalThis.KeyboardEvent) {
      if (!(event.key in STEP) || document.activeElement !== document.body || isModalOpen()) return;
      event.preventDefault();
      focusControl(focusIndex);
    }
    window.addEventListener('keydown', enterDeck);
    return () => window.removeEventListener('keydown', enterDeck);
  }, [focusIndex]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    let next: number;
    if (event.key in STEP) next = (focusIndex + STEP[event.key] + CONTROL_COUNT) % CONTROL_COUNT;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = CONTROL_COUNT - 1;
    else return;
    event.preventDefault();
    event.stopPropagation();
    focusControl(next);
  }

  const control = (index: number) => ({
    tabIndex: index === focusIndex ? 0 : -1,
    onFocus: () => setFocusIndex(index),
  });

  return (
    <div
      ref={deck}
      role="toolbar"
      aria-label="Display modes"
      data-idle={idle || undefined}
      className={`ob-deck fixed z-20 ${
        isPortrait ? 'bottom-[182px] left-5 right-5' : 'bottom-[52px] left-[260px] right-[260px]'
      }`}
      onKeyDown={handleKeyDown}
    >
      <ModeToast />
      <div className="ob-deck-row">
        {MODES.map((mode, index) => (
          <ModeChip key={mode.id} mode={mode} presses={presses} {...control(index)} />
        ))}
      </div>
      <div className="ob-deck-row ob-deck-scenes">
        {SCENES.map((scene, index) => (
          <SceneButton key={scene.id} scene={scene} {...control(MODES.length + index)} />
        ))}
        <ShowtimeButton {...control(CONTROL_COUNT - 1)} />
      </div>
      <ShowtimeProgress />
    </div>
  );
}
