import dotenv from 'dotenv';
import { createApp } from './app';
import { CollectorRegistry } from './collectors/registry';
import { EarthquakeCollector } from './collectors/earthquakes';
import { ISSCollector } from './collectors/iss';
import { IssTrajectoryCollector } from './collectors/issTrajectory';
import { AuroraCollector } from './collectors/aurora';
import { SpaceWeatherCollector } from './collectors/spaceWeather';
import { AsteroidCollector } from './collectors/asteroids';
import { VolcanoCollector } from './collectors/volcanoes';
import {
  WILDFIRE_KEY_VARIABLE,
  WILDFIRE_SOURCE_NAME,
  WildfireCollector,
} from './collectors/wildfires';
import { GdacsCollector } from './collectors/gdacs';
import { PlanetCollector } from './collectors/planets';
import { WeatherCollector } from './collectors/weather';
import { HistoricalCollector } from './collectors/historical';
import { NewsCollector } from './collectors/news';
import { ActivityLog } from './activityLog';
import { HistoryStore } from './history/historyStore';
import { parseWindowDays, startBaselineJob } from './baselines/baselineJob';
import type { CollectorManifest } from '@shared/types';

// Load environment variables — .env.local (gitignored, local dev) takes precedence over .env
dotenv.config({ path: '.env.local' });
dotenv.config();

const PORT = process.env.PORT || 3000;
const DB_PATH = process.env.DB_PATH || './data/world-pulse.db';

let history: HistoryStore | null = null;
let stopBaselines: (() => void) | null = null;

const {
  httpServer,
  io,
  addEvents,
  setBaselines,
  setSpaceWeather,
  setFires,
  setIssTrajectory,
  setActivity,
  setCollectors,
  startSweep,
  stopSweep,
} = createApp({
  corsOrigin: process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173',
  historyStatus: () => history?.status ?? 'unavailable',
});

// ---------------------------------------------------------------------------
// Collector manifests - one per module, versioned and validated at startup.
// ---------------------------------------------------------------------------

const registry = new CollectorRegistry();

const manifests: {
  manifest: CollectorManifest;
  factory: () => InstanceType<
    | typeof EarthquakeCollector
    | typeof ISSCollector
    | typeof IssTrajectoryCollector
    | typeof AuroraCollector
    | typeof SpaceWeatherCollector
    | typeof AsteroidCollector
    | typeof VolcanoCollector
    | typeof WildfireCollector
    | typeof GdacsCollector
    | typeof PlanetCollector
    | typeof WeatherCollector
    | typeof HistoricalCollector
    | typeof NewsCollector
  >;
}[] = [
  {
    manifest: {
      id: 'earthquakes',
      version: '1.0.0',
      displayName: 'USGS Earthquake Hazards',
      capabilities: ['earthquake'],
      qualityTier: 'primary',
      enabledByDefault: true,
      description: 'Real-time earthquake data from the USGS Earthquake Hazards Program.',
      sourceUrl: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php',
    },
    factory: () => new EarthquakeCollector(),
  },
  {
    manifest: {
      id: 'iss',
      version: '1.0.0',
      displayName: 'ISS Tracker',
      capabilities: ['iss'],
      qualityTier: 'supplementary',
      enabledByDefault: true,
      description: 'Real-time International Space Station position.',
      sourceUrl: 'http://api.open-notify.org/iss-now.json',
    },
    factory: () => new ISSCollector(),
  },
  {
    manifest: {
      id: 'iss_trajectory',
      version: '1.0.0',
      displayName: 'NASA ISS Trajectory',
      capabilities: ['iss'],
      qualityTier: 'supplementary',
      enabledByDefault: true,
      description: 'Planned path of the ISS from NASA. A trajectory, not events.',
      sourceUrl:
        'https://nasa-public-data.s3.amazonaws.com/iss-coords/current/ISS_OEM/ISS.OEM_J2K_EPH.txt',
    },
    factory: () => new IssTrajectoryCollector(setIssTrajectory),
  },
  {
    manifest: {
      id: 'aurora',
      version: '1.0.0',
      displayName: 'NOAA Aurora Forecast',
      capabilities: ['aurora'],
      qualityTier: 'supplementary',
      enabledByDefault: true,
      description: 'Aurora borealis activity from NOAA Space Weather Prediction Center.',
      sourceUrl: 'https://services.swpc.noaa.gov/',
    },
    factory: () => new AuroraCollector(),
  },
  {
    manifest: {
      id: 'space_weather',
      version: '1.0.0',
      displayName: 'NOAA Solar Wind and X-rays',
      capabilities: ['aurora'],
      qualityTier: 'supplementary',
      enabledByDefault: true,
      description: 'Solar wind and solar flare readings from NOAA. Readings, not events.',
      sourceUrl: 'https://www.spaceweather.gov/products/solar-wind',
    },
    factory: () => new SpaceWeatherCollector(setSpaceWeather),
  },
  {
    manifest: {
      id: 'asteroids',
      version: '1.0.0',
      displayName: 'NASA Near-Earth Objects',
      capabilities: ['asteroid'],
      qualityTier: 'supplementary',
      enabledByDefault: true,
      description: 'Near-Earth asteroid close-approach data from NASA JPL.',
      sourceUrl: 'https://api.nasa.gov/neo/rest/v1/feed',
    },
    factory: () => new AsteroidCollector(),
  },
  {
    manifest: {
      id: 'volcanoes',
      version: '1.0.0',
      displayName: 'USGS Volcano Hazards',
      capabilities: ['volcano'],
      qualityTier: 'primary',
      enabledByDefault: true,
      description: 'US volcanoes above their normal alert level.',
      sourceUrl: 'https://www.usgs.gov/programs/VHP',
    },
    factory: () => new VolcanoCollector(),
  },
  {
    manifest: {
      id: 'wildfires',
      version: '1.0.0',
      displayName: WILDFIRE_SOURCE_NAME,
      capabilities: ['wildfire'],
      qualityTier: 'supplementary',
      enabledByDefault: true,
      description: 'Heat detections of the last 24 hours from NASA FIRMS. Groups, not events.',
      sourceUrl: 'https://firms.modaps.eosdis.nasa.gov/',
      requiredEnvVars: [WILDFIRE_KEY_VARIABLE],
    },
    factory: () => new WildfireCollector(setFires),
  },
  {
    manifest: {
      id: 'cyclones',
      version: '1.0.0',
      displayName: 'GDACS Tropical Cyclones',
      capabilities: ['cyclone'],
      qualityTier: 'supplementary',
      enabledByDefault: true,
      description: 'Current tropical cyclones that GDACS rates Orange or Red.',
      sourceUrl: 'https://www.gdacs.org/',
    },
    factory: () => new GdacsCollector('cyclone'),
  },
  {
    manifest: {
      id: 'floods',
      version: '1.0.0',
      displayName: 'GDACS Floods',
      capabilities: ['flood'],
      qualityTier: 'supplementary',
      enabledByDefault: true,
      description: 'Current floods that GDACS rates Orange or Red.',
      sourceUrl: 'https://www.gdacs.org/',
    },
    factory: () => new GdacsCollector('flood'),
  },
  {
    manifest: {
      id: 'planets',
      version: '1.0.0',
      displayName: 'Planet Visibility',
      capabilities: ['planet'],
      qualityTier: 'supplementary',
      enabledByDefault: true,
      description: 'Nightly visibility data for planets observable from Earth.',
    },
    factory: () => new PlanetCollector(),
  },
  {
    manifest: {
      id: 'weather',
      version: '1.0.0',
      displayName: 'OpenWeatherMap',
      capabilities: ['weather'],
      qualityTier: 'primary',
      enabledByDefault: true,
      description: 'Current conditions and forecast from OpenWeatherMap.',
      sourceUrl: 'https://openweathermap.org/',
      requiredEnvVars: ['OPENWEATHER_API_KEY'],
    },
    factory: () => new WeatherCollector(),
  },
  {
    manifest: {
      id: 'historical',
      version: '1.0.0',
      displayName: 'Historical Geo-Context',
      capabilities: ['historical'],
      qualityTier: 'supplementary',
      enabledByDefault: true,
      description: 'Curated historical events (shipwrecks, battles) for globe enrichment.',
    },
    factory: () => new HistoricalCollector(),
  },
  {
    manifest: {
      id: 'news',
      version: '1.0.0',
      displayName: 'Global Headlines',
      capabilities: ['news'],
      qualityTier: 'primary',
      enabledByDefault: true,
      description: 'Global top headline news from NewsAPI.',
      sourceUrl: 'https://newsapi.org/',
      requiredEnvVars: ['NEWSAPI_KEY'],
    },
    factory: () => new NewsCollector(),
  },
];

for (const { manifest, factory } of manifests) {
  try {
    registry.register(manifest, factory);
  } catch (err) {
    console.error(`[Server] Failed to register collector "${manifest.id}":`, err);
  }
}

// Start server
httpServer.listen(PORT, () => {
  console.warn(`[Server] Running on http://localhost:${PORT}`);
  console.warn(`[Socket.io] WebSocket server ready`);

  startSweep();

  // Opened only once the port is ours, so a second copy on the same port never writes to the file.
  const store = new HistoryStore(DB_PATH);
  history = store;

  const collectors = registry.start((events) => {
    addEvents(events);
  });

  setCollectors(collectors, registry.getSkippedManifests());

  const activityLog = new ActivityLog();

  // Wire history, activity and disable notifications
  for (const c of collectors) {
    c.onSuccess = (events) => {
      store.record(c.type, events);
      if (activityLog.record(c.type, events)) setActivity(activityLog.list());
    };
    c.onDisabled = (reason?: string) => {
      console.warn(`[Server] Collector disabled: ${c.name} (${reason || 'unknown'})`);
      try {
        io.emit('collector:disabled', {
          name: c.name,
          reason: reason || null,
          timestamp: Date.now(),
        });
      } catch (err) {
        console.warn('[Server] Failed to emit collector:disabled', err);
      }
    };
  }

  stopBaselines = startBaselineJob(
    store,
    parseWindowDays(process.env.BASELINE_WINDOW_DAYS),
    setBaselines
  );

  console.warn(`[Server] ${collectors.length} collectors started`);
});

// Graceful shutdown
function shutdown(signal: string) {
  console.warn(`[Server] ${signal} received, shutting down gracefully`);
  registry.stop();
  stopSweep();
  stopBaselines?.();
  history?.close();
  httpServer.close(() => {
    console.warn('[Server] HTTP server closed');
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('uncaughtException', (error) => {
  console.error('[Server] Uncaught exception:', error);
});

process.on('unhandledRejection', (reason) => {
  console.error('[Server] Unhandled rejection:', reason);
});
