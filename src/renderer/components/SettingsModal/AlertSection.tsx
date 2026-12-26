import { useAlertStore } from '../../alert/useAlertStore';
import { useAppStore } from '../../store/useAppStore';
import {
  ALERT_HOLD_OPTIONS,
  MAX_ALERT_THRESHOLD,
  MIN_ALERT_THRESHOLD,
  useSettingsStore,
} from '../../store/useSettingsStore';

/** Settings section (#397): alert mode on or off, what triggers it, how long it holds, a drill. */
export function AlertSection() {
  const enabled = useSettingsStore((state) => state.alertsEnabled);
  const setEnabled = useSettingsStore((state) => state.setAlertsEnabled);
  const threshold = useSettingsStore((state) => state.alertThreshold);
  const setThreshold = useSettingsStore((state) => state.setAlertThreshold);
  const hold = useSettingsStore((state) => state.alertHoldSeconds);
  const setHold = useSettingsStore((state) => state.setAlertHoldSeconds);
  const setSettingsOpen = useAppStore((state) => state.setSettingsOpen);
  const drill = useAlertStore((state) => state.drill);

  return (
    <section aria-labelledby="alert-heading">
      <span id="alert-heading" className="ob-label text-ob-text-dim tracking-ultrawide">
        CRITICAL EVENT ALERTS
      </span>
      <div className="flex flex-col gap-3 mt-2">
        <button
          type="button"
          onClick={() => setEnabled(!enabled)}
          aria-pressed={enabled}
          className={`w-full flex items-center justify-between px-3 py-1.5 border transition-colors duration-150 cursor-pointer ${
            enabled ? 'border-ob-cyan/40 text-ob-text' : 'border-ob-border text-ob-text-dim'
          }`}
        >
          <span className="ob-label">FULL-SCREEN ALERTS</span>
          <span className={`ob-label ${enabled ? 'text-ob-cyan' : 'text-ob-text-dim'}`}>
            {enabled ? 'ON' : 'OFF'}
          </span>
        </button>

        <label className="flex flex-col gap-1.5">
          <span className="ob-label text-ob-text-dim">
            ALERT FROM SEVERITY: {threshold.toFixed(1)}
          </span>
          <input
            type="range"
            min={MIN_ALERT_THRESHOLD}
            max={MAX_ALERT_THRESHOLD}
            step={0.5}
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
            aria-label="Alert from severity"
            className="w-full accent-ob-cyan"
          />
        </label>

        <div className="flex flex-col gap-1.5">
          <span id="alert-hold-label" className="ob-label text-ob-text-dim">
            HOLD EACH ALERT FOR
          </span>
          <div className="flex gap-2" role="group" aria-labelledby="alert-hold-label">
            {ALERT_HOLD_OPTIONS.map((seconds) => (
              <button
                key={seconds}
                type="button"
                onClick={() => setHold(seconds)}
                aria-pressed={hold === seconds}
                className={`flex-1 ob-label py-1.5 border transition-colors duration-150 cursor-pointer ${
                  hold === seconds
                    ? 'border-ob-cyan/40 text-ob-cyan'
                    : 'border-ob-border text-ob-text-dim'
                }`}
              >
                {seconds} S
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setSettingsOpen(false);
            drill();
          }}
          className="w-full ob-label py-1.5 border border-ob-border text-ob-text transition-colors duration-150 cursor-pointer"
        >
          RUN ALERT DRILL
        </button>
      </div>
    </section>
  );
}
