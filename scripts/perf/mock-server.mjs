// Deterministic mock backend for globe performance measurement (issue #384).
//
// Serves /health, /api/status and a Socket.io endpoint that emits a fixed,
// seeded set of synthetic events on connect, so that every measurement run
// renders the same scene. No collectors, no network, no API keys.
//
// Usage: node scripts/perf/mock-server.mjs [--port 3000] [--markers 50] [--host 127.0.0.1]
//          [--static dist/renderer]
//   --static DIR  also serve a built renderer. A production build talks to the address it was
//                 loaded from, so without this it needs VITE_SERVER_URL at build time.
//   --host H      interface to bind. Defaults to 127.0.0.1 (loopback only). For an
//                 on-device run where the device fetches from another machine, pass
//                 the LAN address (or 0.0.0.0) on a trusted network only.
//   --markers N   number of located events to emit (plus 1 ISS + 1 aurora event)
//                 Events are spread on a golden-angle spiral so the client-side
//                 5-degree proximity dedup does not collapse them.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Server } from 'socket.io';

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : fallback;
}

const PORT = Number(arg('port', process.env.PORT ?? 3000));
const MARKERS = Number(arg('markers', process.env.MARKERS ?? 50));
const STATIC_DIR = arg('static', null);
const HOST = arg('host', process.env.PERF_MOCK_HOST ?? '127.0.0.1');

// Small seeded PRNG (mulberry32) so severities are identical between runs.
function rng(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildEvents(n) {
  const rand = rng(384);
  const now = Date.now();
  const events = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / Math.max(1, n - 1)) * 2;
    const lat = (Math.asin(Math.max(-1, Math.min(1, y * 0.9))) * 180) / Math.PI;
    const lon = (((((i * golden * 180) / Math.PI) % 360) + 360) % 360) - 180;
    // Severity spread over 0-9 so EventPulseRing (severity >= 5) is exercised.
    const severity = Math.round(rand() * 9 * 10) / 10;
    // A few of each symbol, so that their cost is measured too.
    const disaster = { 4: 'cyclone', 9: 'flood' }[i % 10];
    const isVolcano = !disaster && i % 3 === 0;
    events.push({
      id: `perf-${i}`,
      timestamp: now - i * 60_000,
      type: disaster ?? (isVolcano ? 'volcano' : 'earthquake'),
      source: 'perf-mock',
      location: { lat, lon },
      severity,
      title: `Synthetic event ${i}`,
      // Realistic data payloads: side-column widgets dereference these fields.
      data: disaster
        ? { name: `Synthetic ${disaster} ${i}`, alertLevel: 'orange', ended: false, peakWind: 180 }
        : isVolcano
          ? { volcanoName: `Synthetic ${i}`, alertLevel: 'advisory', colorCode: 'yellow' }
          : { magnitude: severity, depth: 10 + i, region: `Synthetic region ${i}` },
    });
  }
  events.push({
    id: 'perf-iss',
    timestamp: now,
    type: 'iss',
    source: 'perf-mock',
    location: { lat: 20, lon: -40 },
    severity: 1,
    title: 'ISS',
    data: { altitude: 420, velocity: 27600, visibility: 'daylight' },
  });
  events.push({
    id: 'perf-aurora',
    timestamp: now,
    type: 'aurora',
    source: 'perf-mock',
    location: { lat: 60, lon: 0 },
    severity: 6,
    title: 'Aurora',
    data: { kpIndex: 6, stormLevel: 'storm', hemisphere: 'both' },
  });
  return events;
}

// Fixed baselines: one normal, one well above normal, one still learning.
const baselines = [
  {
    type: 'earthquake',
    status: 'ready',
    current: 58,
    median: 52,
    daysCollected: 28,
    daysRequired: 7,
    daily: Array.from({ length: 30 }, (_, i) =>
      i === 11 || i === 12 ? null : 52 + Math.round(14 * Math.sin(i * 1.7))
    ),
  },
  {
    type: 'aurora',
    status: 'ready',
    current: 6,
    median: 3,
    daysCollected: 30,
    daysRequired: 7,
    daily: Array.from({ length: 30 }, (_, i) => 3 + Math.round(2 * Math.sin(i * 0.9))),
  },
  {
    type: 'volcano',
    status: 'learning',
    current: 4,
    median: null,
    daysCollected: 5,
    daysRequired: 14,
    daily: Array.from({ length: 30 }, (_, i) => (i < 25 ? null : 4)),
  },
];

// Fixed space weather: a storm, with a gap in the wind history.
const spaceWeather = {
  solarWind: {
    speed: 640,
    time: Date.now(),
    history: Array.from({ length: 48 }, (_, i) =>
      i === 20 || i === 21 ? null : 430 + i * 4 + Math.round(40 * Math.sin(i * 0.6))
    ),
  },
  magneticField: { bz: -8, time: Date.now() },
  xray: { fluxClass: 'M2.1', time: Date.now() },
};

// Fixed wildfires: the most the server ever sends, in regions that do burn, strongest first.
function buildFires(n) {
  const rand = rng(409);
  const regions = [
    [8, 20, 9, 22],
    [-12, 25, 10, 14],
    [-10, -55, 10, 12],
    [18, 100, 8, 9],
    [-22, 134, 9, 16],
    [38, -110, 10, 12],
    [55, 95, 7, 35],
  ];
  const clusters = Array.from({ length: n }, (_, i) => {
    const [lat, lon, height, width] = regions[i % regions.length];
    const detections = 1 + Math.floor(rand() ** 3 * 400);
    return {
      lat: Number((lat + (rand() * 2 - 1) * height).toFixed(3)),
      lon: Number((lon + (rand() * 2 - 1) * width).toFixed(3)),
      time: Date.now() - Math.floor(rand() * 20 + 3) * 3_600_000,
      detections,
      highConfidence: Math.floor(detections * 0.1),
      power: Number((detections * (1 + rand() * 20)).toFixed(1)),
      brightness: 300 + Math.floor(rand() * 67),
    };
  });
  return clusters.sort((a, b) => b.power - a.power);
}

const fires = { clusters: buildFires(1000), satellite: 'NOAA-21', timestamp: Date.now() };

const events = buildEvents(MARKERS);

const CONTENT_TYPES = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
};

/** Answers with a file of the built renderer; false if there is none. */
function sendStatic(url, res) {
  if (!STATIC_DIR) return false;
  const root = path.resolve(STATIC_DIR);
  const { pathname } = new URL(url, 'http://localhost');
  const file = path.join(root, pathname === '/' ? 'index.html' : decodeURIComponent(pathname));
  if (!file.startsWith(root + path.sep)) return false;
  let content;
  try {
    content = fs.readFileSync(file);
  } catch {
    return false;
  }
  res.setHeader('Content-Type', CONTENT_TYPES[path.extname(file)] ?? 'application/octet-stream');
  res.end(content);
  return true;
}

// A circular orbit like the ISS's, so that the globe draws the full predicted track.
const issTrajectory = {
  publishedAt: Date.now(),
  states: Array.from({ length: 720 }, (_, i) => {
    const seconds = (i - 2) * 240;
    const [radius, tilt, rate] = [6790, (51.64 * Math.PI) / 180, (2 * Math.PI) / (92.68 * 60)];
    const [cos, sin] = [Math.cos(rate * seconds), Math.sin(rate * seconds)];
    const speed = radius * rate;
    return [
      Date.now() + seconds * 1000,
      ...[radius * cos, radius * sin * Math.cos(tilt), radius * sin * Math.sin(tilt)],
      ...[-speed * sin, speed * cos * Math.cos(tilt), speed * cos * Math.sin(tilt)],
    ];
  }),
};

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'application/json');
  if (req.url?.startsWith('/health')) {
    res.end(JSON.stringify({ status: 'ok', timestamp: new Date().toISOString(), uptime: 1 }));
  } else if (req.url?.startsWith('/api/status')) {
    res.end(JSON.stringify({ status: 'ready', collectors: [], eventCount: events.length }));
  } else if (req.url?.startsWith('/api/events')) {
    res.end(JSON.stringify({ events }));
  } else if (!req.url?.startsWith('/socket.io') && !sendStatic(req.url ?? '/', res)) {
    res.statusCode = 404;
    res.end('{}');
  }
});

const io = new Server(server, { cors: { origin: '*' } });
io.on('connection', (socket) => {
  socket.emit('events:initial', { events, timestamp: Date.now() });
  socket.emit('baselines:update', { baselines, windowDays: 30, timestamp: Date.now() });
  socket.emit('space-weather:update', spaceWeather);
  socket.emit('fires:update', fires);
  socket.emit('iss-trajectory:update', issTrajectory);
});

server.listen(PORT, HOST, () => {
  console.warn(
    `[perf-mock] listening on ${HOST}:${PORT} with ${MARKERS} located events (+ISS, +aurora)`
  );
});
