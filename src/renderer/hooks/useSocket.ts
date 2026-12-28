import { useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { knownEvents, newOrWorse, useAppStore } from '../store/useAppStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { armAudioOnFirstInteraction } from '../utils/audio';
import { playChime, shouldPlayChime } from '../utils/chime';
import { useAlertStore } from '../alert/useAlertStore';
import { SERVER_URL } from '../config';
import type {
  ActivityPayload,
  BaselinesPayload,
  Event,
  EventsUpdate,
  FiresPayload,
  IssTrajectory,
  SpaceWeather,
} from '@shared/types';

/** Dormant retry interval after Socket.io exhausts its reconnection attempts */
const DORMANT_RETRY_MS = 30_000;

interface EventsPayload {
  events: Event[];
  timestamp: number;
}

export function useSocket() {
  const socketRef = useRef<Socket | null>(null);
  const dormantTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const { setConnectionStatus, setServerStatus, setEvents, addEvents, setInitialized } =
    useAppStore();

  useEffect(() => {
    // Sounds are opt-in, and browsers allow them only after the user interacts with the page
    armAudioOnFirstInteraction();

    // Fetch initial server status
    const checkServerStatus = async () => {
      try {
        const response = await fetch(`${SERVER_URL}/api/status`);
        if (response.ok) {
          const status = await response.json();
          setServerStatus({
            ready: status.status === 'ready' || status.status === 'degraded',
            collectors: status.collectors || [],
          });
        }
      } catch (error) {
        console.error('[Socket] Failed to fetch server status:', error);
      }
    };

    const clearDormantTimer = () => {
      if (dormantTimerRef.current) {
        clearInterval(dormantTimerRef.current);
        dormantTimerRef.current = null;
      }
    };

    /** Enter dormant-retry: periodically try to reconnect via a fresh connect() */
    const startDormantRetry = (socket: Socket) => {
      clearDormantTimer();
      setConnectionStatus('dormant-reconnecting');
      console.warn('[Socket] Entering dormant-retry mode (every 30s)');

      dormantTimerRef.current = setInterval(() => {
        console.warn('[Socket] Dormant retry attempt');
        // Reset Socket.io internal reconnection state and try again
        socket.io.opts.reconnectionAttempts = 10;
        socket.connect();
      }, DORMANT_RETRY_MS);
    };

    // Initialize socket connection
    const socket = io(SERVER_URL, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      console.warn('[Socket] Connected to server');
      clearDormantTimer();
      setConnectionStatus('connected');
      checkServerStatus();
    });

    socket.on('disconnect', () => {
      console.warn('[Socket] Disconnected from server');
      setConnectionStatus('disconnected');
    });

    socket.on('connect_error', (error) => {
      console.error('[Socket] Connection error:', error);
      setConnectionStatus('error');
    });

    // When Socket.io exhausts all reconnection attempts, enter dormant retry
    socket.io.on('reconnect_failed', () => {
      console.warn('[Socket] Reconnection attempts exhausted');
      startDormantRetry(socket);
    });

    // Handle initial events on connection
    socket.on('events:initial', (data: EventsPayload) => {
      console.warn(`[Socket] Received ${data.events.length} initial events`);
      setEvents(data.events);
      useAlertStore.getState().receiveInitial(data.events);
      setInitialized(true);
    });

    // Handle new events
    socket.on('events:new', (data: EventsUpdate) => {
      console.warn(`[Socket] Received ${data.events.length} new events`);
      const news = newOrWorse(data.events, knownEvents(useAppStore.getState()));
      addEvents(data.events, data.expired);
      useAlertStore.getState().receiveNew(data.events);

      const { audioChimeEnabled, severityThreshold, mutedEventTypes } = useSettingsStore.getState();
      if (audioChimeEnabled && shouldPlayChime(news, { mutedEventTypes, severityThreshold })) {
        playChime();
      }
    });

    socket.on('baselines:update', (data: BaselinesPayload) => {
      useAppStore.getState().setBaselines(data);
    });

    socket.on('space-weather:update', (data: SpaceWeather) => {
      useAppStore.getState().setSpaceWeather(data);
    });

    socket.on('fires:update', (data: FiresPayload) => {
      useAppStore.getState().setFires(data);
    });

    socket.on('iss-trajectory:update', (data: IssTrajectory) => {
      useAppStore.getState().setIssTrajectory(data);
    });

    socket.on('activity:update', (data: ActivityPayload) => {
      useAppStore.getState().setActivity(data.entries);
    });

    // Cleanup on unmount
    return () => {
      clearDormantTimer();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [setConnectionStatus, setServerStatus, setEvents, addEvents, setInitialized]);
}
