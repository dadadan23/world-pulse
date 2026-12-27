import { useEffect, useState } from 'react';
import type { AlertPhase } from '../../alert/alertMachine';
import { useAlertStore } from '../../alert/useAlertStore';
import { useAlertTimer } from '../../alert/useAlertTimer';
import { formatEventTime } from '../../utils/time';
import { calloutContent } from '../Callout/calloutContent';
import { isModalOpen } from '../ModeDeck/useModeHotkeys';

/** Time left as `00:45`. */
function formatRemaining(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function Countdown({ endsAt }: { endsAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  return (
    <span className="ob-label tabular-nums" data-testid="alert-countdown">
      RETURNS TO NORMAL IN {formatRemaining(endsAt - now)}
    </span>
  );
}

function AlertCard({ phase }: { phase: Extract<AlertPhase, { name: 'alert' }> }) {
  const onTarget = useAlertStore((state) => state.facingId === phase.event.id);
  const dismiss = useAlertStore((state) => state.dismiss);
  const { event, drill, endsAt } = phase;
  const content = calloutContent(event, formatEventTime(event));
  // Earthquake titles start with the magnitude, which is already the headline.
  const title = event.title.startsWith(`${content.headline} - `)
    ? event.title.slice(content.headline.length + 3)
    : event.title;

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      // An open dialog closes first.
      if (e.key === 'Escape' && !isModalOpen()) dismiss();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [dismiss]);

  return (
    <div className="ob-alert" data-testid="alert-overlay" data-located={event.location !== null}>
      <div className="ob-alert-vignette" />
      {event.location && onTarget && (
        // The globe has put the event at the centre of the screen, under this marker.
        <div className="ob-alert-reticle" aria-hidden="true">
          <i className="ob-pulse-ring" />
          <i className="ob-alert-leader" />
        </div>
      )}
      <section className="ob-hud-panel ob-alert-card" aria-label="Critical event alert">
        <div role="alert">
          {drill && <div className="ob-alert-drill">ALERT DRILL {'//'} NOT A REAL EVENT</div>}
          <div className="ob-alert-severity">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 4l9 16H3z M12 10v5 M12 17.5v.5" />
            </svg>
            {content.severity}
          </div>
          <div className="ob-alert-headline">{content.headline}</div>
          {title !== content.headline && <div className="ob-alert-title">{title}</div>}
          {content.lines.map((line) => (
            <div key={line} className="ob-label">
              {line}
            </div>
          ))}
        </div>
        <div className="ob-alert-footer">
          <Countdown endsAt={endsAt} />
          <button type="button" className="ob-label ob-alert-dismiss" onClick={dismiss}>
            [ ESC ] DISMISS
          </button>
        </div>
      </section>
    </div>
  );
}

/** Alert mode (#396, #397): takes over the display for one critical event at a time. */
export function AlertOverlay() {
  useAlertTimer();
  const phase = useAlertStore((state) => state.phase);
  return phase.name === 'alert' ? <AlertCard phase={phase} /> : null;
}
