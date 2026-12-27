import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createRef } from 'react';
import { Callout, type CalloutHandle } from './Callout';
import { useAppStore } from '../../store/useAppStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import type { Event } from '@shared/types';

const quake: Event = {
  id: 'q',
  timestamp: Date.now(),
  type: 'earthquake',
  source: 'test',
  location: { lat: 38.5, lon: 37 },
  severity: 8,
  title: 'Quake',
  data: { magnitude: 6.2, depth: 10 },
};

describe('Callout', () => {
  beforeEach(() => {
    useAppStore.setState({ featuredEvent: quake });
    // Explicit, because the automatic profile depends on the machine running the test.
    useSettingsStore.setState({ mutedEventTypes: [], qualityProfile: 'full' });
    // jsdom has no layout.
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1280);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(720);
  });

  const mount = () => {
    const ref = createRef<CalloutHandle>();
    render(<Callout ref={ref} />);
    return ref;
  };

  it('shows the readout at the position it is given and hides it out of sight', () => {
    const ref = mount();
    const callout = screen.getByTestId('callout');
    expect(callout.style.visibility).toBe('hidden');

    act(() => ref.current!.moveTo({ x: 640, y: 360 }));
    expect(callout.style.visibility).toBe('visible');
    expect(callout.dataset.tone).toBe('danger');
    expect(callout.textContent).toContain('CRITICAL // SEV 8');
    expect(callout.textContent).toContain('M6.2');
    expect(callout.querySelector('polyline')!.getAttribute('points')).toContain('640,360');

    act(() => ref.current!.moveTo(null));
    expect(callout.style.visibility).toBe('hidden');
  });

  it('docks without a leader line when the event is off screen on the near side', () => {
    const ref = mount();
    act(() => ref.current!.moveTo({ x: 1400, y: 360 }));
    const callout = screen.getByTestId('callout');
    expect(callout.style.visibility).toBe('visible');
    expect(callout.dataset.docked).toBe('true');
    expect(callout.querySelector('polyline')!.getAttribute('points')).toBe('');
  });

  it('follows at 10 Hz under Lite and still lands on the last position', () => {
    vi.useFakeTimers();
    useSettingsStore.setState({ qualityProfile: 'lite' });
    const ref = mount();
    const points = () => screen.getByTestId('callout').querySelector('polyline')!;

    act(() => vi.advanceTimersByTime(100));
    act(() => ref.current!.moveTo({ x: 640, y: 360 }));
    act(() => ref.current!.moveTo({ x: 700, y: 360 }));
    expect(points().getAttribute('points')).toContain('640,360');
    act(() => vi.advanceTimersByTime(100));
    expect(points().getAttribute('points')).toContain('700,360');
    vi.useRealTimers();
  });

  it('shows nothing for a muted event type', () => {
    useSettingsStore.setState({ mutedEventTypes: ['earthquake'] });
    const ref = mount();
    act(() => ref.current!.moveTo({ x: 640, y: 360 }));
    expect(screen.getByTestId('callout').textContent).toBe('');
  });
});
