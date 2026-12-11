# Staging (client test environment) on the VPS

Runs on the Hetzner VPS behind the existing Traefik. The stack includes its own Postgres 16.

| URL                                   | What                                          |
| ------------------------------------- | --------------------------------------------- |
| https://drazbe.49.12.206.130.sslip.io | the app                                       |
| https://mail.49.12.206.130.sslip.io   | test inbox: every email the app sends (OTP!)  |
| https://s3.49.12.206.130.sslip.io     | file storage (used by the app, not by people) |

`sslip.io` maps `<name>.49.12.206.130.sslip.io` to the IP, so no DNS is needed and Traefik can
still get Let's Encrypt certificates. For a real domain later, point A records at the VPS and
change `APP_HOST` / `S3_HOST` / `MAIL_HOST` in `.env.staging`.

Stack (`docker-compose.staging.yml`): `postgres` (data in volume `postgres-data`, not exposed to
the internet), `migrate` (one-shot) → `web` + `worker`, `rustfs` + `s3-init`
(S3), `mailpit` (catches all mail; nothing is sent to real addresses), optional `dss`.

Images are built by GitHub Actions (`.github/workflows/docker.yml`) on every push to `main` and
pushed to the private registry `ghcr.io/mato28/drazbe-web` / `drazbe-worker`. The VPS needs no
source code, only two files: `docker-compose.staging.yml` and `.env.staging`.

## 1. One-time setup

Create a GitHub token for pulling: GitHub → Settings → Developer settings → Personal access
tokens → **Tokens (classic)** → scope `read:packages` only.

```sh
# On the VPS
mkdir -p ~/drazbe && cd ~/drazbe
echo '<token>' | docker login ghcr.io -u mato28 --password-stdin
# Copy the two files from the repo (scp from your laptop, or paste them):
#   scp docker-compose.staging.yml .env.staging.example root@49.12.206.130:~/drazbe/
cp .env.staging.example .env.staging
```

Look up the values for `.env.staging`:

```sh
docker network ls                                     # TRAEFIK_NETWORK
docker inspect <traefik-container> | grep -iE 'entrypoints|certresolver|certificatesresolvers'
#   -> TRAEFIK_ENTRYPOINT (often websecure / https), TRAEFIK_CERTRESOLVER (often letsencrypt / le)
```

Fill in the secrets: `POSTGRES_PASSWORD` (`openssl rand -hex 24`, hex only), `BETTER_AUTH_SECRET`
(`openssl rand -base64 32`), the S3 keys (`openssl rand -hex 16` / `-hex 32`),
`MAILPIT_UI_AUTH=user:password` and `SEED_PASSWORD`.

**Real email (optional).** By default every email lands in the test inbox. To send through
[Resend](https://resend.com) instead, add to `.env.staging`: `EMAIL_PROVIDER=resend`,
`RESEND_API_KEY=re_…` and `MAIL_FROM=Slobid (test) <no-reply@…>` on a domain verified in Resend
(an sslip.io host cannot be verified). Then emails reach the real addresses people sign up with.
The worker logs `email via Resend API` on start; failed sends show in
`notifications_outbox.last_error` (e.g. `Resend 403 validation_error: … domain is not verified`).

The database is created on the first `up`. Its password is fixed at that moment: changing
`POSTGRES_PASSWORD` later does not change it (reset the DB, see below, or `ALTER ROLE`).

## 2. Deploy / update

Push to `main` → wait for the **docker** workflow (GitHub → Actions) to go green, then:

```sh
cd ~/drazbe
docker compose --env-file .env.staging -f docker-compose.staging.yml pull
docker compose --env-file .env.staging -f docker-compose.staging.yml up -d
docker compose --env-file .env.staging -f docker-compose.staging.yml logs -f web worker
```

Migrations run automatically (`migrate` service) before web and worker start.

Roll back / pin a version: set `IMAGE_TAG=sha-<short commit>` in `.env.staging`, then `pull` +
`up -d`. Images are `linux/amd64`. On an ARM (CAX) server, change `platforms` in the workflow.

Alias it:

```sh
alias dstg='docker compose --env-file .env.staging -f docker-compose.staging.yml'
```

## 3. Test accounts

Once, after the first deploy:

```sh
dstg run --rm migrate node dist/cli/seed.js
```

| Role        | Email                  | Notes                                   |
| ----------- | ---------------------- | --------------------------------------- |
| Admin       | admin@domik.local      | admin area is still empty               |
| Trustee     | upravitelj@domik.local | case, 35 published auctions with photos |
| Bidder (FO) | drazitelj1@domik.local | identity verified                       |
| Bidder (PO) | drazitelj2@domik.local | company, identity verified              |

Password for all: `SEED_PASSWORD`. The client can also **register new bidder accounts** with any
email. The OTP code appears in the test inbox (mail.…). The trustee then reviews the identity
and the application under _Upravitelj → Prijave_.

A live auction that starts in ~1 minute with both seeded bidders approved:

```sh
dstg run --rm migrate node dist/cli/demo-auction.js asc 600   # or: desc | desc-switch | preemption
```

Open it in two browsers (bidder 1 and bidder 2) to see live bidding.

Descending demo with a scripted competitor: the bot plays Dražitelj 1 through the normal bidding
engine and accepts as soon as price level `--step` starts (0 = starting price). If the person
playing Dražitelj 2 accepts earlier, they win: the bot never reorders or back-dates bids.

```sh
dstg run --rm migrate node dist/cli/demo-auction.js desc            # prints the auction id
dstg run --rm migrate node dist/cli/demo-bot.js <auctionId> --step 2
# desc-switch: after accepting, the bot also outbids in the ascending continuation
dstg run --rm migrate node dist/cli/demo-bot.js <auctionId> --step 1 --max 120000
```

## 4. Reset / other

```sh
# Wipe ALL staging data (DB, files, mails) and start over
dstg down -v && dstg up -d && dstg run --rm migrate node dist/cli/seed.js

# Backup / restore the database
dstg exec -T postgres pg_dump -U domik -Fc domik > domik-$(date +%F).dump
dstg exec -T postgres pg_restore -U domik -d domik --clean < domik-2026-11-25.dump

# psql shell
dstg exec postgres psql -U domik

# Verify an auction's bid hash chain
dstg exec worker node dist/cli/verify-auction.js <auctionId>

# Optional signature validation (EU DSS, ~1.5 GB RAM)
dstg --profile dss up -d --build dss
```

Staging is marked `X-Robots-Tag: noindex`, uses test-certificate signatures
(`SIGNATURE_REQUIRE_QUALIFIED=false`) and allows demo data (`ALLOW_DEMO_DATA=true`). Never copy
these settings to production.
