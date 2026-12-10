import { type TimestampPass } from '@domik/core';
import { type Logger } from './logger';

export interface TimestampLoopOptions {
  /** One pass over bids without a time-stamp (bounded batch). */
  pass: () => Promise<TimestampPass>;
  /** Batch size of `pass`: a full batch means there may be more, so run again at once. */
  batchSize: number;
  intervalMs: number;
  logger: Logger;
  /** Wake early on new bids instead of waiting for the interval. */
  subscribe?: (onWake: () => void) => Promise<() => Promise<void>>;
}

/**
 * Obtains trusted (RFC 3161) time-stamps for new bids. Idempotent and safe with several
 * worker instances: a token is attached at most once (DB trigger + conditional update).
 * While the TSA fails, it retries every interval and logs each failure.
 */
export async function startTimestampLoop(opts: TimestampLoopOptions): Promise<() => Promise<void>> {
  const state = { stopped: false, again: false, running: false, current: Promise.resolve() };
  let timer: NodeJS.Timeout | undefined;

  const pass = async (): Promise<void> => {
    try {
      const { stamped, error } = await opts.pass();
      if (stamped > 0)
        opts.logger.info(`time-stamps added (bids, attempt seals, events): ${String(stamped)}`);
      if (error) opts.logger.error(`time-stamping: ${error}`);
      else if (stamped >= opts.batchSize) state.again = true;
    } catch (e) {
      opts.logger.error(`time-stamping: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const run = (): void => {
    if (state.stopped) return;
    if (state.running) {
      state.again = true;
      return;
    }
    clearTimeout(timer);
    state.running = true;
    state.current = pass().finally(() => {
      state.running = false;
      if (state.again && !state.stopped) {
        state.again = false;
        run();
      } else if (!state.stopped) {
        timer = setTimeout(run, opts.intervalMs);
      }
    });
  };

  const unsubscribe = opts.subscribe ? await opts.subscribe(run) : undefined;
  run();

  return async () => {
    state.stopped = true;
    clearTimeout(timer);
    await unsubscribe?.();
    await state.current;
  };
}
