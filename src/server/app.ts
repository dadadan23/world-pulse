import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { createServer } from 'http';
import { Server } from 'socket.io';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import type {
  ActivityEntry,
  ActivityPayload,
  BaselinesPayload,
  Event,
  EventsUpdate,
  FiresPayload,
  IssTrajectory,
  CollectorHealth,
  CollectorHealthStatus,
  CollectorManifest,
  SpaceWeather,
  WeatherEvent,
} from '@shared/types';
import type { BaseCollector } from './collectors/base';
import { fetchWeatherData } from './collectors/weatherClient';
import type { HistoryStatus } from './history/historyStore';
import { EventCache } from './eventRetention';
import { getLocationOverride, setLocationOverride } from './locationOverride';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/** Built frontend assets, produced by `vite build` (see vite.config.ts outDir). */
const RENDERER_DIST = path.resolve(__dirname, '../../dist/renderer');

/**
 * Derive a CollectorHealth summary from the internal collector status.
 */
function toCollectorHealth(collector: BaseCollector): CollectorHealth {
  const raw = collector.getStatus();
  let status: CollectorHealthStatus;
  if (!raw.enabled) {
    status = 'disabled';
  } else if (raw.errorCount > 0) {
    status = 'degraded';
  } else {
    status = 'healthy';
  }
  const intervalMs = collector.interval;
  const { expectedLatencyMs } = collector;
  const isStale = raw.lastFetch > 0 && Date.now() - raw.lastFetch > expectedLatencyMs;
  return {
    name: raw.name,
    status,
    lastFetchAt: raw.lastFetch || null,
    errorCount: raw.errorCount,
    isEnabled: raw.enabled,
    qualityTier: collector.qualityTier,
    intervalMs,
    expectedLatencyMs,
    isStale,
  };
}

export function createApp(options?: {
  corsOrigin?: string;
  rendererDist?: string;
  historyStatus?: () => HistoryStatus;
}) {
  const app = express();
  const rendererDist = options?.rendererDist ?? RENDERER_DIST;
  const corsOrigin = options?.corsOrigin ?? 'http://localhost:5173';
  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    cors: {
      origin: corsOrigin,
      methods: ['GET', 'POST'],
    },
  });

  const eventCache = new EventCache();
  /** Sweep interval in milliseconds (default: 60 seconds) */
  const SWEEP_INTERVAL_MS = 60 * 1000;
  let baselines: BaselinesPayload | null = null;
  let spaceWeather: SpaceWeather | null = null;
  let fires: FiresPayload | null = null;
  let issTrajectory: IssTrajectory | null = null;
  let activity: ActivityPayload | null = null;
  let collectors: BaseCollector[] = [];
  let skippedManifests: CollectorManifest[] = [];
  let sweepTimer: ReturnType<typeof setInterval> | null = null;

  /** Short-lived cache for on-demand weather lookups, keyed by rounded coordinates. */
  const weatherCache = new Map<string, { data: WeatherEvent['data']; expiresAt: number }>();
  const WEATHER_CACHE_TTL_MS = 10 * 60 * 1000;

  /** Simple in-process rate limiter for /api/weather: max 10 requests per IP per minute. */
  const weatherRateMap = new Map<string, { count: number; resetAt: number }>();
  const WEATHER_RATE_LIMIT = 10;
  const WEATHER_RATE_WINDOW_MS = 60 * 1000;

  /** Evict expired weather and rate-limit entries. Events are replaced in EventCache instead. */
  function sweepExpiredEntries() {
    const now = Date.now();
    // Evict expired weather cache entries to prevent unbounded growth on 24/7 deployments
    for (const [key, entry] of weatherCache) {
      if (entry.expiresAt <= now) weatherCache.delete(key);
    }
    // Evict stale rate-limit buckets
    for (const [ip, bucket] of weatherRateMap) {
      if (bucket.resetAt <= now) weatherRateMap.delete(ip);
    }
  }

  // Middleware
  // This server speaks plain HTTP. Asking browsers to upgrade requests to HTTPS leaves the page
  // blank on every device except localhost, which browsers exempt.
  app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } } }));
  app.use(cors({ origin: corsOrigin }));
  app.use(express.json());

  // Health check endpoint
  app.get('/health', (_req, res) => {
    const mem = process.memoryUsage();
    const collectorsSummary = collectors.map((c) => c.getStatus());
    const healthyCount = collectorsSummary.filter((c) => c.healthy).length;

    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      memory: {
        rss: mem.rss,
        heapTotal: mem.heapTotal,
        heapUsed: mem.heapUsed,
      },
      collectors: collectorsSummary,
      collectorsTotal: collectorsSummary.length,
      collectorsHealthy: healthyCount,
      // Informational: history is optional, so it never changes the overall status.
      history: options?.historyStatus?.() ?? 'unavailable',
    });
  });

  // Status endpoint for frontend initialization
  app.get('/api/status', (_req, res) => {
    const collectorHealth = collectors.map(toCollectorHealth);
    const unconfigured: CollectorHealth[] = skippedManifests.map((m) => ({
      name: m.displayName,
      status: 'unconfigured',
      lastFetchAt: null,
      errorCount: 0,
      isEnabled: false,
      qualityTier: m.qualityTier,
      intervalMs: 0,
      expectedLatencyMs: 0,
      isStale: false,
    }));
    const allHealth = [...collectorHealth, ...unconfigured];
    const healthyCount = collectorHealth.filter((c) => c.status === 'healthy').length;
    const primaryCollectors = collectorHealth.filter((c) => c.qualityTier === 'primary');
    const primaryAllHealthy =
      primaryCollectors.length === 0 || primaryCollectors.every((c) => c.status === 'healthy');
    const overallStatus = primaryAllHealthy ? 'ready' : 'degraded';

    res.json({
      status: overallStatus,
      timestamp: new Date().toISOString(),
      collectors: allHealth,
      collectorsTotal: allHealth.length,
      collectorsHealthy: healthyCount,
      eventCount: eventCache.events.length,
    });
  });

  // Get all cached events
  app.get('/api/events', (_req, res) => {
    res.json({
      events: eventCache.events,
      timestamp: new Date().toISOString(),
    });
  });

  // On-demand weather lookup for a given coordinate (client geolocation or a
  // selected event's location). Distinct from the WeatherCollector's ambient
  // broadcast, which always reflects the server's own IP-detected location.
  app.get('/api/weather', async (req, res) => {
    // Rate limit: 10 requests per IP per minute to protect the upstream API key
    const ip = String(req.ip ?? 'unknown');
    const now = Date.now();
    const bucket = weatherRateMap.get(ip);
    if (bucket && bucket.resetAt > now) {
      if (bucket.count >= WEATHER_RATE_LIMIT) {
        res.status(429).json({ error: 'rate_limited', message: 'Too many requests' });
        return;
      }
      bucket.count++;
    } else {
      weatherRateMap.set(ip, { count: 1, resetAt: now + WEATHER_RATE_WINDOW_MS });
    }

    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    const name = typeof req.query.name === 'string' ? req.query.name : 'Unknown location';

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      res.status(400).json({ error: 'invalid_coordinates' });
      return;
    }

    const apiKey = process.env.OPENWEATHER_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error: 'not_configured',
        message: 'OPENWEATHER_API_KEY is not set on the server',
      });
      return;
    }

    const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
    const cached = weatherCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ data: cached.data, timestamp: new Date().toISOString() });
      return;
    }

    try {
      const { data } = await fetchWeatherData(lat, lon, apiKey, name);
      weatherCache.set(cacheKey, { data, expiresAt: Date.now() + WEATHER_CACHE_TTL_MS });
      res.json({ data, timestamp: new Date().toISOString() });
    } catch (err) {
      console.error('[API] /api/weather fetch failed:', err);
      res.status(502).json({ error: 'fetch_failed', message: 'Failed to fetch weather data' });
    }
  });

  // "Near you" location override (#234): WeatherCollector/NewsCollector read
  // this instead of IP-geolocating (ipapi.co) once it's set.
  app.post('/api/settings/location', (req, res) => {
    const body = req.body as Record<string, unknown> | null;
    if (typeof body !== 'object' || body === null) {
      res.status(400).json({ error: 'invalid_body' });
      return;
    }

    const { lat, lon, name, countryCode } = body;

    if (
      typeof lat !== 'number' ||
      !Number.isFinite(lat) ||
      lat < -90 ||
      lat > 90 ||
      typeof lon !== 'number' ||
      !Number.isFinite(lon) ||
      lon < -180 ||
      lon > 180
    ) {
      res.status(400).json({ error: 'invalid_coordinates' });
      return;
    }
    if (name !== undefined && typeof name !== 'string') {
      res.status(400).json({ error: 'invalid_name' });
      return;
    }
    if (
      countryCode !== undefined &&
      (typeof countryCode !== 'string' || !/^[A-Za-z]{2}$/.test(countryCode))
    ) {
      res.status(400).json({ error: 'invalid_country_code' });
      return;
    }

    setLocationOverride({
      lat,
      lon,
      name: typeof name === 'string' && name.trim() !== '' ? name : undefined,
      countryCode: typeof countryCode === 'string' ? countryCode.toUpperCase() : undefined,
    });
    res.json({ override: getLocationOverride() });
  });

  app.delete('/api/settings/location', (_req, res) => {
    setLocationOverride(null);
    res.json({ override: null });
  });

  // Serve the built frontend (single-container deployment). In dev/test the
  // renderer is served by the Vite dev server instead, so this only activates
  // in production, and only if dist/renderer was actually built.
  if (process.env.NODE_ENV === 'production' && fs.existsSync(rendererDist)) {
    app.use(express.static(rendererDist));
    // Read index.html once at startup so the catch-all below serves a cached string and does no
    // per-request file system access (the built frontend is immutable for a running server).
    const indexPath = path.join(rendererDist, 'index.html');
    if (fs.existsSync(indexPath)) {
      const indexHtml = fs.readFileSync(indexPath, 'utf8');
      // Express 5 (path-to-regexp 8) rejects a bare '*'; the wildcard must be named.
      app.get('/{*splat}', (req, res, next) => {
        if (req.path === '/api' || req.path.startsWith('/api/')) return next();
        res.type('html').send(indexHtml);
      });
    }
  }

  // Socket.io connection handling
  io.on('connection', (socket) => {
    socket.emit('events:initial', {
      events: eventCache.events,
      timestamp: Date.now(),
    });
    if (baselines) socket.emit('baselines:update', baselines);
    if (spaceWeather) socket.emit('space-weather:update', spaceWeather);
    if (fires) socket.emit('fires:update', fires);
    if (issTrajectory) socket.emit('iss-trajectory:update', issTrajectory);
    if (activity) socket.emit('activity:update', activity);

    socket.on('disconnect', () => {
      // Client disconnected
    });
  });

  return {
    app,
    httpServer,
    io,
    addEvents(events: Event[]) {
      const { added, expired } = eventCache.add(events);
      if (added.length === 0 && expired.length === 0) return;
      // One message, so that clients swap the old events for the new ones in a single step
      try {
        const update: EventsUpdate = { events: added, expired, timestamp: Date.now() };
        io.emit('events:new', update);
      } catch (err) {
        // If emit fails, log and continue
        console.error('Failed to emit events:new', err);
      }
    },
    /** Sends baselines to every client, and to later ones when they connect. */
    setBaselines(payload: BaselinesPayload) {
      baselines = payload;
      io.emit('baselines:update', payload);
    },
    /** Sends space weather to every client, and to later ones when they connect. */
    setSpaceWeather(payload: SpaceWeather) {
      spaceWeather = payload;
      io.emit('space-weather:update', payload);
    },
    /** Sends wildfires to every client, and to later ones when they connect. */
    setFires(payload: FiresPayload) {
      fires = payload;
      io.emit('fires:update', payload);
    },
    /** Sends the ISS trajectory to every client, and to later ones when they connect. */
    setIssTrajectory(payload: IssTrajectory) {
      issTrajectory = payload;
      io.emit('iss-trajectory:update', payload);
    },
    /** Sends the counted events to every client, and to later ones when they connect. */
    setActivity(entries: ActivityEntry[]) {
      activity = { entries, timestamp: Date.now() };
      io.emit('activity:update', activity);
    },
    getEventCache() {
      return eventCache.events;
    },
    setCollectors(c: BaseCollector[], skipped: CollectorManifest[] = []) {
      collectors = c;
      skippedManifests = skipped;
    },
    startSweep() {
      if (!sweepTimer) {
        sweepTimer = setInterval(sweepExpiredEntries, SWEEP_INTERVAL_MS);
      }
    },
    stopSweep() {
      if (sweepTimer) {
        clearInterval(sweepTimer);
        sweepTimer = null;
      }
    },
  };
}
