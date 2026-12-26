import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Event, EventType } from '@shared/types';
import { FEATURED_ROTATION_MS } from '../store/eventPrioritizer';
import { useAppStore } from '../store/useAppStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useAutoRotation } from './useAutoRotation';

const event = (type: EventType, severity: number): Event => ({
  id: type,
  timestamp: Date.now(),
  type,
  source: 'test',
  location: { lat: 0, lon: 0 },
  severity,
  title: type,
  data: {},
});

const featuredId = () => useAppStore.getState().featuredEvent?.id;
const mute = (...types: EventType[]) =>
  act(() => useSettingsStore.setState({ mutedEventTypes: types }));

describe('useAutoRotation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useSettingsStore.setState({ mutedEventTypes: [] });
    useAppStore.setState({ events: [], featuredEvent: null });
    useAppStore.getState().setEvents([event('earthquake', 8), event('volcano', 7)]);
  });
  afterEach(() => vi.useRealTimers());

  it('moves to the next event every minute', () => {
    renderHook(() => useAutoRotation());
    expect(featuredId()).toBe('earthquake');
    act(() => vi.advanceTimersByTime(FEATURED_ROTATION_MS));
    expect(featuredId()).toBe('volcano');
  });

  it('moves on at once when the featured type is muted, and only then', () => {
    renderHook(() => useAutoRotation());
    mute('volcano');
    expect(featuredId()).toBe('earthquake');
    mute('earthquake');
    expect(featuredId()).toBe('volcano');
  });

  it('empties the slot when every type is muted and refills it afterwards', () => {
    renderHook(() => useAutoRotation());
    mute('earthquake', 'volcano');
    expect(featuredId()).toBeUndefined();
    mute();
    expect(featuredId()).toBe('earthquake');
  });

  it('stops after unmount', () => {
    renderHook(() => useAutoRotation()).unmount();
    act(() => vi.advanceTimersByTime(FEATURED_ROTATION_MS));
    expect(featuredId()).toBe('earthquake');
  });
});
