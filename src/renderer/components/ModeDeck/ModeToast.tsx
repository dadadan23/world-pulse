import { useModeFeedback } from '../../modes/useModeFeedback';

/**
 * Names the mode or scene that just changed (#376). The visible text and the announcement are
 * separate, so that Showtime can name scenes without a screen reader reading each one out.
 */
export function ModeToast() {
  const feedback = useModeFeedback((state) => state.feedback);
  return (
    <>
      {feedback && (
        <div className="ob-toast" data-tone={feedback.tone} data-testid="mode-toast" aria-hidden>
          {feedback.text}
        </div>
      )}
      <div role="status" aria-live="polite" className="sr-only">
        {feedback?.spoken}
      </div>
    </>
  );
}
