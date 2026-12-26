import type { LadderLevel } from '../../modes/effectCost';
import { getDisplayTier, type DisplayTier } from '../../quality/displayTier';
import { LADDER, type QualityProfile } from '../../quality/qualityProfile';
import { selectLadderLevel, useSettingsStore } from '../../store/useSettingsStore';

const PROFILES: readonly QualityProfile[] = ['auto', 'full', 'lite'];

const TIER_LABELS: Record<DisplayTier, string> = {
  floor: 'BASIC',
  recommended: 'STANDARD',
  showpiece: 'HIGH-END',
};

function describeLevel(level: LadderLevel): string {
  const step = LADDER.indexOf(level);
  return step === 0 ? 'FULL QUALITY' : `REDUCED, STEP ${step} OF ${LADDER.length - 1}`;
}

/** Settings section (#449): quality profile, with what the display is doing right now. */
export function QualitySection() {
  const profile = useSettingsStore((state) => state.qualityProfile);
  const setProfile = useSettingsStore((state) => state.setQualityProfile);
  const level = useSettingsStore(selectLadderLevel);

  return (
    <section aria-labelledby="quality-heading">
      <span id="quality-heading" className="ob-label text-ob-text-dim tracking-ultrawide">
        DISPLAY QUALITY
      </span>
      <div className="flex gap-2 mt-2">
        {PROFILES.map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => setProfile(option)}
            aria-pressed={profile === option}
            className={`flex-1 ob-label py-1.5 border transition-colors duration-150 cursor-pointer ${
              profile === option
                ? 'border-ob-cyan/40 text-ob-cyan'
                : 'border-ob-border text-ob-text-dim'
            }`}
          >
            {option.toUpperCase()}
          </button>
        ))}
      </div>
      <p className="ob-label mt-2">
        DETECTED DISPLAY: {TIER_LABELS[getDisplayTier()]}
        <br />
        NOW: {describeLevel(level)}
      </p>
    </section>
  );
}
