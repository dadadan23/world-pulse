import { beforeEach, describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { ActivityEntry, Event, EventType } from '@shared/types';
import { useAppStore } from '../store/useAppStore';
import { useActivity } from './useActivity';

const entry = (type: EventType, id: string, hoursAgo = 0): ActivityEntry => ({
  id,
  type,
  timestamp: Date.now() - hoursAgo * 60 * 60 * 1000,
});
const onDisplay = (type: EventType, id: string, hoursAgo = 0): Event => ({
  ...entry(type, id, hoursAgo),
  source: 'Test',
  location: null,
  title: id,
  data: {},
});
const counted = () =>
  renderHook(() => useActivity())
    .result.current.map((e) => e.id)
    .sort();

describe('useActivity', () => {
  beforeEach(() =>
    useAppStore.setState({
      events: [onDisplay('earthquake', 'old', 30), onDisplay('iss', 'iss')],
      activity: null,
    })
  );

  it('counts the display until the server sends its log', () => {
    expect(counted()).toEqual(['iss', 'old']);
  });

  it('adds the events that are not on display, and counts each once', () => {
    const activity = [entry('earthquake', 'extra', 1), entry('earthquake', 'old', 30)];
    useAppStore.setState({ activity });
    expect(counted()).toEqual(['extra', 'iss', 'old']);
  });

  it('stops counting an earthquake that is not on display after a day', () => {
    useAppStore.setState({
      activity: [entry('earthquake', 'gone', 25), entry('volcano', 'alert', 25)],
    });
    expect(counted()).toEqual(['alert', 'iss', 'old']);
  });

  it('counts an article once when it is both a global and a local headline', () => {
    useAppStore.setState({
      events: [onDisplay('news', 'news-1x'), onDisplay('news', 'news-local-1x')],
      activity: [entry('news', 'news-1x')],
    });
    expect(counted()).toHaveLength(1);
  });

  it('drops the log on reconnecting, because an older server never sends a new one', () => {
    useAppStore.setState({ activity: [entry('volcano', 'alert')] });
    useAppStore.getState().setEvents([onDisplay('iss', 'iss')]);
    expect(counted()).toEqual(['iss']);
  });
});
