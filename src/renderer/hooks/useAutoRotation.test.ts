import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Event, EventType } from '@shared/types';
import { useAlertStore } from '../alert/useAlertStore';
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
    useAppStore.setState({ events: [], featuredEvent: null, recentFeaturedIds: [] });
    useAppStore.getState().setEvents([event('earthquake', 8), event('volcano', 7)]);
  });
  afterEach(() => vi.useRealTimers());

  it('moves to the next event every minute', () => {
    renderHook(() => useAutoRotation());
    expect(featuredId()).toBe('earthquake');
    act(() => vi.advanceTimersByTime(FEATURED_ROTATION_MS));
    expect(featuredId()).toBe('volcano');
  });

  it('goes round the top five events and then starts again', () => {
    const types: EventType[] = ['earthquake', 'volcano', 'weather', 'aurora', 'asteroid', 'iss'];
    useAppStore.setState({ featuredEvent: null });
    useAppStore.getState().setEvents(types.map((type, i) => event(type, 9 - i)));
    renderHook(() => useAutoRotation());
    const shown = Array.from({ length: 7 }, () => {
      const id = featuredId();
      act(() => vi.advanceTimersByTime(FEATURED_ROTATION_MS));
      return id;
    });
    expect(shown).toEqual([...types.slice(0, 5), 'earthquake', 'volcano']);
  });

  it('gives an event that takes the slot its own full minute', () => {
    renderHook(() => useAutoRotation());
    act(() => vi.advanceTimersByTime(FEATURED_ROTATION_MS - 1000));
    act(() => useAppStore.getState().addEvents([event('weather', 9)]));
    act(() => vi.advanceTimersByTime(FEATURED_ROTATION_MS - 1000));
    expect(featuredId()).toBe('weather');
    act(() => vi.advanceTimersByTime(1000));
    expect(featuredId()).toBe('earthquake');
  });

  it('waits for an alert to end', () => {
    renderHook(() => useAutoRotation());
    act(() => useAlertStore.getState().drill());
    act(() => vi.advanceTimersByTime(FEATURED_ROTATION_MS));
    expect(featuredId()).toBe('earthquake');
    act(() => useAlertStore.getState().dismiss());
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
