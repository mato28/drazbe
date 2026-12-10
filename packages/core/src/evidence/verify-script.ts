/**
 * Stand-alone checker shipped in every evidence package (preveri.py). Python 3.9+, standard
 * library only, so an expert can recompute the chains without this platform's code.
 * Time-stamp tokens are checked separately with OpenSSL (see README.txt).
 * Keep in sync with docs/evidence-format.md.
 */
export const VERIFY_SCRIPT = String.raw`#!/usr/bin/env python3
"""Recomputes the bid and attempt hash chains of a Slobid evidence package, checks that every
time-stamped event names real chain heads, and replays every bid against the frozen rules. Usage: python3 preveri.py <folder>"""
import glob, hashlib, json, os, sys
from datetime import datetime

d = sys.argv[1] if len(sys.argv) > 1 else "."
problems = []
sha = lambda b: hashlib.sha256(b).hexdigest()
read = lambda p: open(p, "rb").read()
canon = lambda v: json.dumps(v, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()
ms = lambda iso: int(datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp() * 1000)
auction = read(os.path.join(d, "auction-id.txt")).decode().strip()

rules, rules_hash = None, None
if os.path.exists(os.path.join(d, "rules.json")):
    raw = read(os.path.join(d, "rules.json"))
    rules, rules_hash = json.loads(raw), sha(raw)
    if canon(rules) != raw: problems.append("rules.json is not canonical JSON")
    print("rules.json sha256", rules_hash)

def chain(pattern, genesis, label):
    prev, out = genesis, []
    heads[label] = {0: genesis}
    for i, p in enumerate(sorted(glob.glob(os.path.join(d, pattern))), 1):
        raw = read(p); h = sha(raw); name = os.path.basename(p)
        j = json.loads(raw)
        if canon(j) != raw: problems.append(f"{name}: not canonical JSON")
        if j["v"] != 1: problems.append(f"{name}: unknown format v{j['v']}")
        if j["seq"] != i: problems.append(f"{name}: seq {j['seq']}, expected {i}")
        if j["prevHash"] != prev: problems.append(f"{name}: prevHash does not match")
        if j["auctionId"] != auction: problems.append(f"{name}: other auction")
        if label == "bid" and j["rulesHash"] != rules_hash: problems.append(f"{name}: rulesHash differs from rules.json")
        out.append((name, h, j)); prev = h; heads[label][i] = h
    print(f"{label}s: {len(out)}, head {prev}")
    return out

heads = {}
bids = chain("bids/bid-*.txt", sha(auction.encode()), "bid")
chain("attempts/attempt-*.json", sha(("bid_attempts:" + auction).encode()), "attempt")

events = sorted(glob.glob(os.path.join(d, "events/event-*.json")))
for i, p in enumerate(events, 1):
    raw = read(p); name = os.path.basename(p); e = json.loads(raw)
    if canon(e) != raw: problems.append(f"{name}: not canonical JSON")
    if e["auctionId"] != auction: problems.append(f"{name}: other auction")
    if e["rulesHash"] != rules_hash: problems.append(f"{name}: rulesHash differs from rules.json")
    for label, key in (("bid", "bids"), ("attempt", "attempts")):
        if heads[label].get(e[key]["seq"]) != e[key]["hash"]:
            problems.append(f"{name}: {key} head {e[key]['seq']} is not in the chain")
    print(f"{name}: {e['kind']} at {e['at']}, bids up to {e['bids']['seq']}, attempts up to {e['attempts']['seq']}")
if rules and not any(json.loads(read(p))["kind"] == "AUCTION_STARTED" for p in events):
    problems.append("no AUCTION_STARTED event")

def price_at(t):
    r = rules; start, dec, floor = int(r["startingPriceCents"]), int(r["priceDecrementCents"]), int(r["floorPriceCents"])
    last = -(-(start - floor) // dec); step = max(0, t - ms(r["startsAt"])) // (r["stepDurationSec"] * 1000)
    return None if step > last else max(start - step * dec, floor)

if rules:
    r = rules; price = leader = None; asc = r["type"] == "ASCENDING"; over = accepted = False
    end = ms(r["endsAt"]) if r["endsAt"] else None
    for name, _, b in bids:
        t, amount, kind, reg = ms(b["serverTime"]), int(b["amountCents"]), b["kind"], b["registrationId"]
        if t < ms(r["startsAt"]): problems.append(f"{name}: before the start")
        if kind == "BID":
            if over or not asc: problems.append(f"{name}: bid while ascending bidding was not open")
            else:
                if end is None or t >= end: problems.append(f"{name}: after the end")
                need = int(r["startingPriceCents"]) if price is None else price + int(r["bidIncrementCents"])
                if amount < need: problems.append(f"{name}: below minimum {need}")
                if leader == reg: problems.append(f"{name}: outbid own bid")
                if end is not None and end - t < r["extensionWindowSec"] * 1000: end = max(end, t + r["extensionSec"] * 1000)
            price, leader = amount, reg
        elif kind == "ACCEPT":
            due = price_at(t) if r["type"] == "DESCENDING" else None
            if accepted or over or due != amount: problems.append(f"{name}: accepted {amount}, price due {due}")
            accepted, price, leader = True, amount, reg
            if r["switchToAscendingOnAccept"]: asc, end = True, t + max(r["extensionSec"], r["continuationMinSec"]) * 1000
            else: over = True
        else:
            if not r["preemptionEnabled"] or amount != price: problems.append(f"{name}: pre-emption match is not the highest bid")
            over, leader = True, reg

print("OK" if not problems else "PROBLEMS:\n  " + "\n  ".join(problems))
sys.exit(1 if problems else 0)
`;
