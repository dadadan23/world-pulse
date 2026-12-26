import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { selectLadderLevel, useSettingsStore } from '../../store/useSettingsStore';
import { atLeast } from '../../quality/qualityProfile';
import { formatRelativeTime } from '../../utils/time';
import { calloutContent } from './calloutContent';
import { placeCallout, type Point, type Rect } from './placeCallout';

export interface CalloutHandle {
  /** The featured event's screen position, or null when it is out of sight. */
  moveTo: (anchor: Point | null) => void;
}

/** Panels the readout must not cover. */
const OBSTACLES = '.ob-hud-panel, .ob-deck, [data-callout-avoid]';
const OBSTACLE_REFRESH_MS = 250;
/** Under the Lite profile the position follows at no more than 10 Hz. */
const LITE_INTERVAL_MS = 100;
const AGE_REFRESH_MS = 30_000;

function measureObstacles(): Rect[] {
  return Array.from(document.querySelectorAll(OBSTACLES), (node) =>
    node.getBoundingClientRect()
  ).filter((rect) => rect.right > rect.left && rect.bottom > rect.top);
}

/**
 * Leader line and readout for the featured event (#358). Position is written straight to the
 * DOM, so following the globe causes no React renders.
 */
export function Callout({ ref }: { ref?: Ref<CalloutHandle> }) {
  const event = useAppStore((state) => state.featuredEvent);
  const muted = useSettingsStore(
    (state) => event !== null && state.mutedEventTypes.includes(event.type)
  );
  const lite = useSettingsStore((state) => atLeast(selectLadderLevel(state), 'L4'));
  const [, setAgeTick] = useState(0);

  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const line = useRef<SVGPolylineElement>(null);
  const state = useRef({
    anchor: null as Point | null,
    slot: undefined as number | undefined,
    obstacles: [] as Rect[],
    measuredAt: -Infinity,
    placedAt: -Infinity,
    trailing: null as ReturnType<typeof setTimeout> | null,
  });

  const place = useCallback(() => {
    const current = state.current;
    if (current.trailing) clearTimeout(current.trailing);
    current.trailing = null;
    const node = root.current;
    const readout = box.current;
    if (!node || !readout || !line.current) return;

    const now = performance.now();
    current.placedAt = now;
    let placement = null;
    if (current.anchor) {
      if (now - current.measuredAt >= OBSTACLE_REFRESH_MS) {
        current.obstacles = measureObstacles();
        current.measuredAt = now;
      }
      placement = placeCallout(
        current.anchor,
        { width: readout.offsetWidth, height: readout.offsetHeight },
        { width: node.clientWidth, height: node.clientHeight },
        current.obstacles,
        current.slot
      );
    }
    node.style.visibility = placement ? 'visible' : 'hidden';
    if (!placement) return;
    current.slot = placement.slot;
    readout.style.transform = `translate(${placement.box.left}px, ${placement.box.top}px)`;
    line.current.setAttribute('points', placement.line.map((p) => `${p.x},${p.y}`).join(' '));
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      moveTo(anchor) {
        const current = state.current;
        current.anchor = anchor;
        const wait = lite ? current.placedAt + LITE_INTERVAL_MS - performance.now() : 0;
        if (wait <= 0) place();
        // The last position of a movement must still land when no more frames follow.
        else current.trailing ??= setTimeout(place, wait);
      },
    }),
    [lite, place]
  );

  // Panels move without the globe redrawing, so re-place when the layout changes.
  useEffect(() => {
    const relayout = () => {
      state.current.measuredAt = -Infinity;
      place();
    };
    window.addEventListener('resize', relayout);
    document.addEventListener('transitionend', relayout);
    const timer = setInterval(() => setAgeTick((tick) => tick + 1), AGE_REFRESH_MS);
    const current = state.current;
    return () => {
      window.removeEventListener('resize', relayout);
      document.removeEventListener('transitionend', relayout);
      clearInterval(timer);
      if (current.trailing) clearTimeout(current.trailing);
    };
  }, [place]);

  // A new readout can be a different height.
  useEffect(() => place(), [event, muted, place]);

  const shown = event && !muted && event.location ? event : null;
  const content = shown && calloutContent(shown, formatRelativeTime(shown.timestamp));

  return (
    <div
      ref={root}
      className="ob-callout"
      data-testid="callout"
      data-tone={content?.tone}
      style={{ visibility: 'hidden' }}
    >
      {content && (
        <>
          <svg aria-hidden="true">
            <polyline ref={line} fill="none" stroke="currentColor" strokeWidth="1" />
          </svg>
          <div ref={box} className="ob-callout-box">
            {/* .ob-label sets its own colour; this line takes the severity colour. */}
            <div className="ob-label" style={{ color: 'inherit' }}>
              {content.severity}
            </div>
            <div className="ob-label text-ob-text">
              {content.kind} {'//'} {content.headline}
            </div>
            {content.lines.map((text) => (
              <div key={text} className="ob-label text-ob-text-dim">
                {text}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
