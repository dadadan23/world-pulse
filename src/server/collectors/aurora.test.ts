// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { AuroraCollector } from './aurora';

vi.mock('axios');

describe('AuroraCollector', () => {
  beforeEach(() => {
    vi.stubEnv('TZ', 'America/Los_Angeles');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each(['2026-12-24T22:12:00', '2026-12-24 22:12:00', '2026-12-24T22:12:00Z'])(
    'reads the NOAA time %s as UTC, whatever the local time zone',
    async (time_tag) => {
      expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(480);
      vi.mocked(axios.get).mockResolvedValue({
        data: [{ time_tag, kp_index: 3, estimated_kp: 3.0, kp: '3Z' }],
      });
      const [event] = await new AuroraCollector().fetch();
      expect(event.timestamp).toBe(Date.UTC(2026, 11, 24, 22, 12));
      expect(event.data.kpIndex).toBe(3);
    }
  );
});
