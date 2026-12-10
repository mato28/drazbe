import { describe, expect, it, vi } from 'vitest';
import { startTimestampLoop } from './timestamp-loop';

const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };

describe('time-stamp loop', () => {
  it('drains a backlog in full batches, then waits; wakes on new bids', async () => {
    const results = [
      { stamped: 2, error: null },
      { stamped: 1, error: null },
      { stamped: 0, error: 'TSA timestamp.example unreachable' },
      { stamped: 1, error: null },
    ];
    let calls = 0;
    let wake: (() => void) | undefined;
    const stop = await startTimestampLoop({
      pass: () => Promise.resolve(results[calls++] ?? { stamped: 0, error: null }),
      batchSize: 2,
      intervalMs: 60_000,
      logger,
      subscribe: (onWake) => {
        wake = onWake;
        return Promise.resolve(() => Promise.resolve());
      },
    });
    // Full batch (2) -> immediate second pass; partial batch (1) -> wait for the interval.
    await vi.waitFor(() => {
      expect(calls).toBe(2);
    });
    wake?.();
    await vi.waitFor(() => {
      expect(calls).toBe(3);
    });
    expect(logger.error).toHaveBeenCalledWith('time-stamping: TSA timestamp.example unreachable');
    wake?.();
    await vi.waitFor(() => {
      expect(calls).toBe(4);
    });
    await stop();
    expect(logger.info).toHaveBeenCalledWith('time-stamps added (bids, attempt seals, events): 2');
  });
});
