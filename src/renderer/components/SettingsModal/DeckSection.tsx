import {
  DECK_IDLE_OPTIONS,
  SHOWTIME_CYCLE_OPTIONS,
  SHOWTIME_IDLE_OPTIONS,
  useSettingsStore,
} from '../../store/useSettingsStore';
import { playModeSound } from '../../modes/modeSound';
import { useReducedMotion } from '../../hooks/useReducedMotion';

const inWords = (seconds: number) =>
  seconds === 0 ? 'NEVER' : seconds < 60 ? `${seconds} S` : `${seconds / 60} MIN`;

function Choice<T extends number>({
  id,
  label,
  options,
  value,
  onChange,
}: {
  id: string;
  label: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span id={id} className="ob-label text-ob-text-dim">
        {label}
      </span>
      <div className="flex gap-2" role="group" aria-labelledby={id}>
        {options.map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => onChange(option)}
            aria-pressed={value === option}
            className={`flex-1 ob-label py-1.5 border transition-colors duration-150 cursor-pointer ${
              value === option
                ? 'border-ob-cyan/40 text-ob-cyan'
                : 'border-ob-border text-ob-text-dim'
            }`}
          >
            {inWords(option)}
          </button>
        ))}
      </div>
    </div>
  );
}

function Toggle({ label, on, onToggle }: { label: string; on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={on}
      className={`w-full flex items-center justify-between px-3 py-1.5 border transition-colors duration-150 cursor-pointer ${
        on ? 'border-ob-cyan/40 text-ob-text' : 'border-ob-border text-ob-text-dim'
      }`}
    >
      <span className="ob-label">{label}</span>
      <span className={`ob-label ${on ? 'text-ob-cyan' : 'text-ob-text-dim'}`}>
        {on ? 'ON' : 'OFF'}
      </span>
    </button>
  );
}

/** Settings section (#375, #377, #383): Showtime, when the deck collapses, and its sound. */
export function DeckSection() {
  const auto = useSettingsStore((state) => state.showtimeAuto);
  const idle = useSettingsStore((state) => state.showtimeIdleSeconds);
  const cycle = useSettingsStore((state) => state.showtimeCycleSeconds);
  const deckIdle = useSettingsStore((state) => state.deckIdleSeconds);
  const sound = useSettingsStore((state) => state.modeSoundEnabled);
  const reducedMotion = useReducedMotion();
  const update = useSettingsStore((state) => state.setDeckSettings);

  return (
    <section aria-labelledby="deck-heading">
      <span id="deck-heading" className="ob-label text-ob-text-dim tracking-ultrawide">
        SHOWTIME AND MODE DECK
      </span>
      <div className="flex flex-col gap-3 mt-2">
        <Toggle
          label="START SHOWTIME WHEN IDLE"
          on={auto}
          onToggle={() => update({ showtimeAuto: !auto })}
        />
        <Choice
          id="showtime-idle-label"
          label="START AFTER"
          options={SHOWTIME_IDLE_OPTIONS}
          value={idle}
          onChange={(showtimeIdleSeconds) => update({ showtimeIdleSeconds })}
        />
        <Choice
          id="showtime-cycle-label"
          label="CHANGE SCENE EVERY"
          options={SHOWTIME_CYCLE_OPTIONS}
          value={cycle}
          onChange={(showtimeCycleSeconds) => update({ showtimeCycleSeconds })}
        />
        <Choice
          id="deck-idle-label"
          label="COLLAPSE MODE DECK AFTER"
          options={DECK_IDLE_OPTIONS}
          value={deckIdle}
          onChange={(deckIdleSeconds) => update({ deckIdleSeconds })}
        />
        <Toggle
          label="SOUND WHEN A MODE CHANGES"
          on={sound}
          onToggle={() => {
            update({ modeSoundEnabled: !sound });
            playModeSound(true); // lets the viewer hear what they turned on
          }}
        />
        {sound && reducedMotion && (
          <span className="ob-label text-ob-text-dim">SILENT WHILE REDUCED MOTION IS ON</span>
        )}
      </div>
    </section>
  );
}
