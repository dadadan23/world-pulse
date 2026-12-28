/**
 * The real server with synthetic sources, run as a child process by soak.ts. It sends updates only
 * when told to, and reports its own memory.
 */
import { installScaledClock } from './scaledClock';
import { createSpaceWeather, createTraffic } from './traffic';
import { ActivityLog } from '../../src/server/activityLog';
import { createApp } from '../../src/server/app';
import { computeBaselines } from '../../src/server/baselines/baselineJob';
import { HistoricalCollector } from '../../src/server/collectors/historical';
import { PlanetCollector } from '../../src/server/collectors/planets';
import { HistoryStore } from '../../src/server/history/historyStore';

export type SoakCommand = { name: 'send'; ticks: number; everyMs: number } | { name: 'measure' };
export type SoakReply =
  | { name: 'ready'; port: number }
  | { name: 'sent'; updates: number }
  | { name: 'measured'; heapBytes: number; historyOk: boolean };

const [start, speed, dbPath] = process.argv.slice(2);
installScaledClock({ start: Number(start), speed: Number(speed) });

const reply = (message: SoakReply) => process.send?.(message);
const history = new HistoryStore(dbPath);
const activityLog = new ActivityLog();
const { httpServer, io, addEvents, setActivity, setBaselines, setSpaceWeather, startSweep } =
  createApp({ historyStatus: () => history.status });

// The server may decide that an update changes nothing and send nothing, so count what it sends.
let updates = 0;
const emit = io.emit.bind(io);
io.emit = (event, ...args) => {
  if (event === 'events:new') updates++;
  return emit(event, ...args);
};

const traffic = createTraffic();
const planets = new PlanetCollector();
const historical = new HistoricalCollector();
const HOUR_TICKS = 360;
let tick = 0;

async function sendTick(): Promise<void> {
  for (const events of traffic(tick, Date.now())) {
    if (events.length === 0) continue;
    const { type } = events[0];
    history.record(type, events);
    if (activityLog.record(type, events)) setActivity(activityLog.list());
    addEvents(events);
  }
  if (tick % HOUR_TICKS === 0) addEvents(await planets.fetch());
  if (tick % (24 * HOUR_TICKS) === 0) addEvents(await historical.fetch());
  if (tick % 30 === 0) setBaselines(computeBaselines(history, Date.now(), 30));
  if (tick % 30 === 0) setSpaceWeather(createSpaceWeather(tick, Date.now()));
  tick++;
}

process.on('message', async (command: SoakCommand) => {
  if (command.name === 'send') {
    updates = 0;
    for (let i = 0; i < command.ticks; i++) {
      await sendTick();
      await new Promise((resolve) => setTimeout(resolve, command.everyMs));
    }
    reply({ name: 'sent', updates });
  } else {
    globalThis.gc?.();
    reply({
      name: 'measured',
      heapBytes: process.memoryUsage().heapUsed,
      historyOk: history.status === 'ok',
    });
  }
});
process.on('disconnect', () => process.exit(0));

startSweep();
httpServer.listen(0, '127.0.0.1', () => {
  const address = httpServer.address();
  if (address && typeof address === 'object') reply({ name: 'ready', port: address.port });
});
