import 'server-only';
import {
  type Actor,
  liveStateFor,
  liveViewerBidderId,
  type LiveSnapshot,
  loadLiveSnapshot,
} from '@domik/core';
import { AUCTION_EVENTS_CHANNEL, parseAuctionEvent } from '@domik/db';
import { AUCTION_STREAM_EVENTS } from '@domik/shared';
import { dbHandle } from './db';
import { toLiveStateDto } from './dto';
import { serviceContext } from './services';

/** One open SSE stream, as the hub sees it. */
interface Subscriber {
  snapshot: (snap: LiveSnapshot) => void;
  failed: () => void;
}

/** Full resync even without notifications (keeps serverTime fresh, heals missed events). */
const RESYNC_MS = 10_000;

/**
 * Everyone watching one auction in this process. A change loads ONE snapshot from the database
 * and hands it to every stream; each stream derives its viewer's state in memory. So the
 * database work per change does not grow with the number of viewers.
 */
class AuctionChannel {
  readonly subscribers = new Set<Subscriber>();
  private running = false;
  private again = false;
  private readonly resync: ReturnType<typeof setInterval>;

  constructor(private readonly auctionId: string) {
    this.resync = setInterval(() => {
      this.refresh();
    }, RESYNC_MS);
  }

  /** Coalesces bursts: at most one load in flight, plus one queued. */
  refresh(): void {
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    void this.run().finally(() => {
      this.running = false;
    });
  }

  close(): void {
    clearInterval(this.resync);
  }

  // Read through a method: TS would otherwise keep `again` narrowed across the await.
  private queued(): boolean {
    return this.again && this.subscribers.size > 0;
  }

  private async run(): Promise<void> {
    do {
      this.again = false;
      try {
        const snap = await loadLiveSnapshot(serviceContext(), this.auctionId);
        for (const s of this.subscribers) {
          try {
            s.snapshot(snap); // one broken stream must not starve the others
          } catch (e) {
            console.error('[sse] send failed', e);
          }
        }
      } catch (e) {
        console.error('[sse] reload failed', e);
        for (const s of this.subscribers) s.failed();
      }
    } while (this.queued());
  }
}

/**
 * One Postgres LISTEN per web process, fanned out to the auction's channel. Notifications only
 * say "auction X changed"; the channel then reloads the state, so a lost or coalesced
 * notification can never leave a viewer with a wrong price.
 */
class AuctionEventHub {
  private readonly channels = new Map<string, AuctionChannel>();
  private listening: Promise<unknown> | null = null;

  async subscribe(auctionId: string, subscriber: Subscriber): Promise<() => void> {
    this.listening ??= dbHandle()
      .listen(AUCTION_EVENTS_CHANNEL, (payload) => {
        const event = parseAuctionEvent(payload);
        if (event) this.channels.get(event.auctionId)?.refresh();
      })
      .catch((e: unknown) => {
        this.listening = null; // retry on the next subscription
        throw e;
      });
    await this.listening;
    let channel = this.channels.get(auctionId);
    if (!channel) this.channels.set(auctionId, (channel = new AuctionChannel(auctionId)));
    const ch = channel;
    ch.subscribers.add(subscriber);
    return () => {
      ch.subscribers.delete(subscriber);
      if (ch.subscribers.size === 0 && this.channels.get(auctionId) === ch) {
        ch.close();
        this.channels.delete(auctionId);
      }
    };
  }
}

const g = globalThis as unknown as { __domikAuctionHub?: AuctionEventHub };
const hub = (): AuctionEventHub => (g.__domikAuctionHub ??= new AuctionEventHub());

const HEARTBEAT_MS = 15_000;

/**
 * Server-sent events for one auction: an initial `state` event, then a new `state` on every
 * change (bid, price step, phase change). Throws NOT_FOUND before streaming if not public.
 */
export async function auctionStreamResponse(
  request: Request,
  auctionId: string,
  actor: Actor | null,
): Promise<Response> {
  const ctx = serviceContext();
  // The viewer's bidder profile never changes, so it is resolved once per stream.
  const [initial, viewerBidderId] = await Promise.all([
    loadLiveSnapshot(ctx, auctionId), // 404 as JSON if the auction is not public
    liveViewerBidderId(ctx, actor),
  ]);
  const encoder = new TextEncoder();
  let cleanup: () => void = () => undefined;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const life = { closed: false };
      const write = (chunk: string) => {
        if (life.closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };
      const send = (event: string, data: unknown) => {
        write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };
      const sendState = (snap: LiveSnapshot) => {
        send(AUCTION_STREAM_EVENTS.state, toLiveStateDto(liveStateFor(snap, viewerBidderId)));
      };

      write('retry: 3000\n\n');
      sendState(initial);
      const unsubscribe = await hub().subscribe(auctionId, {
        snapshot: sendState,
        failed: () => {
          send(AUCTION_STREAM_EVENTS.error, { message: 'Osveževanje ni uspelo.' });
        },
      });
      const heartbeat = setInterval(() => {
        write(': ping\n\n');
      }, HEARTBEAT_MS);

      cleanup = () => {
        if (life.closed) return;
        life.closed = true;
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // already closed by the client
        }
      };
      request.signal.addEventListener('abort', cleanup);
      if (request.signal.aborted) cleanup(); // closed while we were subscribing
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
