# Evidence format: bid log, attempt log, frozen rules, auction events

This is the exact specification of what Slobid hashes and time-stamps for every auction, so an
independent expert can recompute everything without the platform's code. The evidence package
(`pnpm verify-auction <auctionId> --export <dir>`) contains every file named below and
`preveri.py`, a stand-alone checker (Python 3.9+, standard library only).

Code: `packages/core/src/evidence/canonical.ts`, `packages/core/src/bidding/hash.ts`,
`packages/core/src/bidding/attempt-chain.ts`, `packages/core/src/auctions/frozen-rules.ts`,
`packages/core/src/bidding/rule-check.ts`, `packages/core/src/evidence/events.ts`. DB triggers:
`packages/db/drizzle/0001_*`, `0015_*`, `0016_*`.

There is one format of each record, version 1. Migration 0015 refuses a database that already
holds bids, attempts or started auctions, so no record in any other format can exist.

## 1. Conventions

- **Hash:** SHA-256, written as 64 lowercase hex characters.
- **Text:** UTF-8, no byte order mark, no trailing newline.
- **Canonical JSON:** one JSON object. It is exactly the output of Python
  `json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)`:
  - object keys are sorted (all keys are ASCII);
  - there is no whitespace;
  - strings are escaped as by JSON (`"` → `\"`, `\` → `\\`, control characters → `\uXXXX`);
    other characters, such as `ž`, are written as plain UTF-8;
  - the only numbers are small integers (`seq`, `v`, seconds). Money is a **string** of whole
    cents (`"12000000"` = 120.000,00 €), so it never passes through floating point;
  - a missing value is `null`.
- **Times:** ISO 8601 in UTC with milliseconds, e.g. `"2030-01-10T09:04:30.000Z"`. This is the
  server's clock, which is the only clock that counts.
- **IDs:** UUIDs in lowercase with dashes.

## 2. Frozen rules (`auctions.rules_snapshot`, `rules.json`)

When the auction starts (status LIVE), its rules are written once as canonical JSON. The DB
refuses any later change (trigger `auctions_guard_frozen_rules`) and checks that
`rules_hash = sha256(rules_snapshot)`.

```json
{
  "auctionId": "…",
  "bidIncrementCents": "100000",
  "continuationMinSec": 60,
  "depositCents": "1300000",
  "endsAt": "2030-01-10T09:18:00.000Z",
  "extensionSec": 120,
  "extensionWindowSec": 120,
  "floorPriceCents": "9000000",
  "number": 1002,
  "preemptionEnabled": true,
  "preemptionWindowSec": 600,
  "priceDecrementCents": "500000",
  "startingPriceCents": "13000000",
  "startsAt": "2030-01-10T09:00:00.000Z",
  "stepDurationSec": 120,
  "switchToAscendingOnAccept": true,
  "type": "DESCENDING",
  "v": 1
}
```

(Shown on several lines for reading; the stored text is a single line.)

`endsAt` is the scheduled end: for an ascending auction before any anti-sniping extension, for a
descending one the end of the floor level.

**Descending price at server time `t`** (all whole cents):

```
step     = floor(max(0, t − startsAt) / (stepDurationSec × 1000 ms))
lastStep = ceil((startingPrice − floorPrice) / priceDecrement)
price    = max(startingPrice − step × priceDecrement, floorPrice)    if step ≤ lastStep
           no price (the auction has ended without acceptance)       if step > lastStep
```

## 3. Bid chain (`bids`, `bids/bid-NNNN.txt`)

`hash = sha256(text)`, where `text` is the file `bids/bid-NNNN.txt`. Bids are numbered
`seq = 1, 2, …` per auction with no gaps. `prevHash` of bid 1 is `sha256(auctionId)` (the UUID
text); for every later bid it is the hash of the bid before it. The DB enforces seq and
`prevHash` on insert, and blocks UPDATE and DELETE.

`text` is canonical JSON (`hash_version = 1`):

```json
{
  "amountCents": "12000000",
  "auctionId": "…",
  "kind": "ACCEPT",
  "prevHash": "…",
  "pseudonym": "Dražitelj 3",
  "registrationId": "…",
  "rulesHash": "…",
  "seq": 1,
  "serverTime": "2030-01-10T09:04:30.000Z",
  "v": 1
}
```

- `kind` is `BID` (ascending bid), `ACCEPT` (accepted the descending price) or
  `PREEMPTION_MATCH` (a pre-emption holder matched the highest bid).
- `registrationId` is the bidder's registration for this auction. The trustee's records link it
  to the person; other bidders only ever see the pseudonym.
- `rulesHash` is the sha256 of the frozen rules (section 2).

The DB refuses a bid on an auction whose rules are not frozen.

**Time-stamp:** each bid gets an RFC 3161 token over its hash (`bids/bid-NNNN.tst`). The token
proves that the bid existed, unchanged, no later than the TSA's time. Server time may be at most
5 s later than the TSA's time.

## 4. Attempt chain (`bid_attempts`, `attempts/attempt-NNNN.json`)

Every request to bid, accept or match that reaches the bidding engine is recorded, accepted or
refused, with the time it was received and where it came from. Attempts form their own chain per
auction, exactly like bids: `seq` 1, 2, … with no gaps; genesis
`prevHash = sha256("bid_attempts:" + auctionId)`; `hash = sha256(text)`; checked by a DB
trigger on insert; UPDATE and DELETE are blocked.

```json
{
  "amountCents": "1",
  "auctionId": "…",
  "bidId": null,
  "idempotencyKey": "…",
  "ipAddress": "203.0.113.7",
  "kind": "BID",
  "outcome": "REFUSED",
  "prevHash": "…",
  "reason": "Ponudba mora biti vsaj 101.000,00 € …",
  "reasonCode": "VALIDATION",
  "receivedAt": "2030-01-10T09:01:02.123Z",
  "registrationId": "…",
  "seq": 3,
  "userAgent": "Mozilla/5.0 …",
  "userId": "…",
  "v": 1
}
```

- An accepted attempt names its bid (`bidId`).
- `reason` is the exact message the bidder was shown.

**Seals** (`bid_attempt_seals`, `attempts/seal-NNNN.tst`): the worker time-stamps the newest
attempt's hash, the head of the chain, whenever there are new attempts. This happens within
seconds, and also after the last bid. Each attempt contains the hash of the one before it, so one
token over attempt NNNN covers attempts 1…NNNN. The auction report (zapisnik) waits for the seal
of the whole chain.

## 5. Auction events (`evidence_stamps`, `events/event-NNNN.json`)

Some moments get their own time-stamp, recorded in the same transaction as the event (holding
the auction row lock), so the chain heads named in it are exactly those at that moment:

| `kind`            | When                                                                           | Proves                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `AUCTION_STARTED` | the auction goes LIVE and its rules are frozen                                 | when the clock started; the descending price schedule runs from here                                                         |
| `PHASE_CLOSED`    | the main phase or pre-emption closes (pre-emption opened, ENDED, UNSUCCESSFUL) | who won at what price, and every attempt up to then (a refused one included): nobody accepted or bid earlier and was ignored |
| `TRUSTEE_ACTION`  | the trustee stops or cancels a published auction                               | who did it, why, and in which state                                                                                          |
| `REPORT_SEALED`   | the auction report (zapisnik) is stored                                        | the SHA-256 of both report PDFs (full and public)                                                                            |

`subject` (the file `events/event-NNNN.json`) is canonical JSON:

```json
{
  "at": "2030-01-10T10:00:00.000Z",
  "attempts": { "hash": "…", "seq": 7 },
  "auctionId": "…",
  "bids": { "hash": "…", "seq": 5 },
  "details": {
    "priceCents": "12000000",
    "winnerPseudonym": "Dražitelj 3",
    "winnerRegistrationId": "…"
  },
  "kind": "PHASE_CLOSED",
  "rulesHash": "…",
  "status": "ENDED",
  "v": 1
}
```

- `bids` / `attempts`: the newest record of each chain at that moment (`seq` 0 and the genesis
  hash when there is none yet).
- `status`: the auction's state right after the event.
- `details` by kind: `PHASE_CLOSED` → `winnerRegistrationId`, `winnerPseudonym`, `priceCents`
  (ENDED), `leaderRegistrationId`, `priceCents`, `preemptionEndsAt` (PREEMPTION opened) or
  `reason` (UNSUCCESSFUL); `TRUSTEE_ACTION` → `action`, `actorUserId`, `statusBefore`, `reason`;
  `REPORT_SEALED` → `fullReport` and `publicReport`, each `{documentId, sha256}`;
  `AUCTION_STARTED` → `{}`.

`seq` is 1, 2, … per auction. The DB checks `subject_hash = sha256(subject)` on insert, blocks
UPDATE (except attaching the token once) and DELETE. The worker time-stamps `subject_hash`
(`events/event-NNNN.tst`). The report waits for every event token before it is sealed; the
`REPORT_SEALED` event is recorded with the report, so it is stamped right after.

## 6. What the verifier checks

`verifyAuction` (and `pnpm verify-auction`, the auction report, and `preveri.py` for the
hash-based parts):

1. **Bid chain:**
   - seq has no gaps;
   - every `prevHash` matches;
   - every hash recomputes from the stored data;
   - every bid names the rules hash of the frozen rules.
2. **Frozen rules:** `sha256(rules_snapshot) = rules_hash`.
3. **Every bid replayed against the frozen rules** (never against the current auction row):
   - no bid before the start;
   - `BID`:
     - only while ascending bidding is open and before the end, which grows by anti-sniping
       (less than `extensionWindowSec` left → `end = max(end, t + extensionSec)`);
     - at least the starting price for the first bid, after that at least the previous amount +
       `bidIncrement`;
     - not by the current leader;
   - `ACCEPT`:
     - only in a descending auction, only once;
     - the amount must equal the price due at `serverTime` (section 2). With
       `switchToAscendingOnAccept`, ascending bidding continues until
       `t + max(extensionSec, continuationMinSec)`; otherwise the main phase is over;
   - `PREEMPTION_MATCH`: only if pre-emption is enabled, and the amount must equal the highest
     bid.
4. **Final price:** the price stored on the auction equals the last bid.
5. **Time-stamps:** every bid token and every seal token verifies against the TSA roots and
   against its hash.
6. **Attempt chain:** seq has no gaps, `prevHash` matches, and every hash recomputes. The report
   states up to which attempt the chain is sealed.
7. **Events:** each subject hashes to its stored hash and names chain heads that are really in
   the chains; its token verifies, and the event time is not later than the TSA's time (5 s
   leeway). A started auction must have `AUCTION_STARTED`; a closed published auction must have
   a `PHASE_CLOSED` or `TRUSTEE_ACTION` event with its final status.

## 7. Checking by hand

```sh
python3 preveri.py .                       # both chains, events, rules replay; prints OK or PROBLEMS
openssl dgst -sha256 bids/bid-0001.txt     # = hash in bids.tsv
openssl ts -verify -data bids/bid-0001.txt -in bids/bid-0001.tst -token_in -CAfile tsa-roots.pem
openssl ts -verify -data attempts/attempt-0042.json -in attempts/seal-0042.tst -token_in -CAfile tsa-roots.pem
openssl ts -verify -data events/event-0001.json -in events/event-0001.tst -token_in -CAfile tsa-roots.pem
openssl ts -reply -token_in -in bids/bid-0001.tst -text   # the TSA's time ("Time stamp")
```

## 8. Known limits

- **A DB owner can disable triggers.** Production must connect as a role that does not own the
  tables (legal-review item 3). The time-stamps still make later changes detectable: a token
  cannot be produced for a changed text after the fact.
- **Unsealed attempts:** attempts made after the last seal (seconds at most while the worker
  runs) are not yet covered by a time-stamp.
- **Personal data:** the attempt texts contain IP addresses and browser strings (personal data),
  so the evidence package is for the court and the trustee, not for publication.
