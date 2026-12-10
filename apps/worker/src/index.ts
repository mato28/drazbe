import {
  AUCTION_EVENTS_CHANNEL,
  auctionsRepository,
  createDb,
  createUnitOfWork,
  notificationsOutboxRepository,
  parseAuctionEvent,
} from '@domik/db';
import {
  auctionClock,
  generateAuctionReports,
  runEndingSoonReminders,
  runSaleReminders,
  systemClock,
  sealAttemptChains,
  timestampEvidenceStamps,
  timestampPendingBids,
} from '@domik/core';
import { renderDocumentPdf } from '@domik/pdf';
import { createS3Storage } from '@domik/storage';
import { loadWorkerConfig } from '@domik/shared/config';
import { startHeartbeat } from './heartbeat';
import { startAuctionClockLoop } from './auction-clock-loop';
import { createLogger } from './logger';
import { createMailer } from './mailer';
import { startOutboxLoop } from './outbox-loop';
import { startPostAuctionLoop } from './post-auction-loop';
import { startTimestampLoop } from './timestamp-loop';
import { createTimestampProvider, loadTimestampTrust } from './timestamping';

const config = loadWorkerConfig();
const logger = createLogger('worker', config.LOG_LEVEL);

logger.info(
  `starting (env=${config.NODE_ENV}, heartbeat=${config.WORKER_HEARTBEAT_INTERVAL_MS}ms)`,
);

const dbHandle = createDb(config.DATABASE_URL, { max: 5 });
const mailer = createMailer(config);

const stopHeartbeat = startHeartbeat({
  intervalMs: config.WORKER_HEARTBEAT_INTERVAL_MS,
  clock: systemClock,
  log: logger.info,
});

const stopOutbox = await startOutboxLoop({
  outbox: notificationsOutboxRepository(dbHandle.db),
  mailer,
  clock: systemClock,
  logger,
  pollIntervalMs: config.WORKER_OUTBOX_POLL_INTERVAL_MS,
  subscribe: (onWake) => dbHandle.listen('notifications_outbox', onWake),
});
logger.info(
  `outbox delivery started (email via ${
    config.EMAIL_PROVIDER === 'resend'
      ? 'Resend API'
      : `SMTP ${config.SMTP_HOST ?? ''}:${String(config.SMTP_PORT ?? '')}`
  })`,
);

const appUrl = config.APP_URL.replace(/\/$/, '');
const clockCtx = { uow: createUnitOfWork(dbHandle.db), clock: systemClock, appUrl };
const stopAuctionClock = startAuctionClockLoop({
  tick: () => auctionClock.runClockTick(clockCtx),
  intervalMs: config.WORKER_AUCTION_TICK_MS,
  logger,
});
logger.info(`auction clock started (tick=${String(config.WORKER_AUCTION_TICK_MS)}ms)`);

const storage = createS3Storage({
  endpoint: config.S3_ENDPOINT,
  region: config.S3_REGION,
  bucket: config.S3_BUCKET,
  accessKeyId: config.S3_ACCESS_KEY_ID,
  secretAccessKey: config.S3_SECRET_ACCESS_KEY,
  forcePathStyle: config.S3_FORCE_PATH_STYLE,
});
const timestampTrust = loadTimestampTrust(config);
const timestamps = createTimestampProvider(config, timestampTrust);
const reportCtx = {
  ...clockCtx,
  storage,
  pdf: { render: renderDocumentPdf },
  timestampTrust,
  timestampWaitSec: config.TSA_PROVIDER === 'none' ? 0 : config.TSA_REPORT_WAIT_SEC,
};
const stopPostAuction = await startPostAuctionLoop({
  jobs: {
    listAuctionsNeedingReport: () => auctionsRepository(dbHandle.db).listIdsNeedingReport(),
    generateReports: (auctionId) => generateAuctionReports(reportCtx, auctionId),
    // Sale deadlines and "1 uro pred koncem dražbe".
    sendReminders: async () =>
      (await runSaleReminders(clockCtx)) + (await runEndingSoonReminders(clockCtx)),
  },
  intervalMs: config.WORKER_POST_AUCTION_INTERVAL_MS,
  logger,
  // Closing an auction publishes an event: generate its report right away.
  subscribe: (onWake) =>
    dbHandle.listen(AUCTION_EVENTS_CHANNEL, (payload) => {
      // Status changes only (the clock publishes the transition name); bids are frequent.
      const type = parseAuctionEvent(payload)?.type;
      if (type && type !== 'bid' && type !== 'price_step') onWake();
    }),
});
logger.info('post-auction jobs started (reports, sale reminders)');

const TIMESTAMP_BATCH = 50;
const stopTimestamps =
  config.TSA_PROVIDER === 'none'
    ? () => Promise.resolve()
    : await startTimestampLoop({
        // Bids first (each gets its own token), then the attempt chain heads, then the auction
        // events (start, close, trustee action, sealed report).
        pass: async () => {
          const job = { ...clockCtx, timestamps };
          const bids = await timestampPendingBids(job, { limit: TIMESTAMP_BATCH });
          if (bids.error) return bids;
          const seals = await sealAttemptChains(job, { limit: TIMESTAMP_BATCH });
          if (seals.error) return { stamped: bids.stamped + seals.stamped, error: seals.error };
          const events = await timestampEvidenceStamps(job, { limit: TIMESTAMP_BATCH });
          return { stamped: bids.stamped + seals.stamped + events.stamped, error: events.error };
        },
        batchSize: TIMESTAMP_BATCH,
        intervalMs: config.WORKER_TIMESTAMP_INTERVAL_MS,
        logger,
        subscribe: (onWake) =>
          dbHandle.listen(AUCTION_EVENTS_CHANNEL, (payload) => {
            if (parseAuctionEvent(payload)?.type === 'bid') onWake();
          }),
      });
logger.info(
  config.TSA_PROVIDER === 'none'
    ? 'bid time-stamping DISABLED (TSA_PROVIDER=none)'
    : `bid time-stamping started (TSA ${timestamps.name})`,
);

let shuttingDown = false;
async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`received ${signal}, shutting down`);
  stopHeartbeat();
  await stopAuctionClock();
  await stopPostAuction();
  await stopTimestamps();
  await stopOutbox();
  mailer.close();
  await dbHandle.close();
  process.exit(0);
}

process.on('SIGINT', (s) => void shutdown(s));
process.on('SIGTERM', (s) => void shutdown(s));
