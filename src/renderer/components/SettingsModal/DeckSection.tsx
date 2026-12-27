import {
  DECK_IDLE_OPTIONS,
  SHOWTIME_CYCLE_OPTIONS,
  SHOWTIME_IDLE_OPTIONS,
  useSettingsStore,
} from '../../store/useSettingsStore';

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

/** Settings section (#375, #383): when Showtime starts, its pace, and when the deck collapses. */
export function DeckSection() {
  const auto = useSettingsStore((state) => state.showtimeAuto);
  const idle = useSettingsStore((state) => state.showtimeIdleSeconds);
  const cycle = useSettingsStore((state) => state.showtimeCycleSeconds);
  const deckIdle = useSettingsStore((state) => state.deckIdleSeconds);
  const update = useSettingsStore((state) => state.setDeckSettings);

  return (
    <section aria-labelledby="deck-heading">
      <span id="deck-heading" className="ob-label text-ob-text-dim tracking-ultrawide">
        SHOWTIME AND MODE DECK
      </span>
      <div className="flex flex-col gap-3 mt-2">
        <button
          type="button"
          onClick={() => update({ showtimeAuto: !auto })}
          aria-pressed={auto}
          className={`w-full flex items-center justify-between px-3 py-1.5 border transition-colors duration-150 cursor-pointer ${
            auto ? 'border-ob-cyan/40 text-ob-text' : 'border-ob-border text-ob-text-dim'
          }`}
        >
          <span className="ob-label">START SHOWTIME WHEN IDLE</span>
          <span className={`ob-label ${auto ? 'text-ob-cyan' : 'text-ob-text-dim'}`}>
            {auto ? 'ON' : 'OFF'}
          </span>
        </button>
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
      </div>
    </section>
  );
}
