# Production

Production runs on its own Hetzner VPS, not on the staging server, so a staging reset or
experiment can never touch real auctions. Same images as staging, different settings:

|                  | Staging                    | Production                                     |
| ---------------- | -------------------------- | ---------------------------------------------- |
| Files            | RustFS container           | Hetzner Object Storage (bucket, versioning on) |
| Email            | Mailpit catches everything | Resend, real delivery                          |
| Bid time-stamps  | DigiCert public TSA        | qualified TSA (`TSA_URL` + `tsa-ca.pem`)       |
| Signatures       | test certificates accepted | qualified only, checked by DSS                 |
| Demo data / seed | allowed                    | refused (`ALLOW_DEMO_DATA=false`)              |
| Search engines   | `noindex`                  | indexable                                      |
| DB backups       | manual                     | daily to a second bucket in another location   |

Stack (`docker-compose.production.yml`): `postgres`, `migrate` (one-shot) → `web` + `worker`,
`dss`, `backup`, and `s3-init` (bucket settings, run once). There is no proxy in the stack: it
uses the Traefik already running on the server (`TRAEFIK_*` in the env file). A new server needs
a Traefik with a Let's Encrypt resolver first.

## Before the first deploy

These are not code tasks, and production must not open without them:

- **Legal:** every item in `docs/legal-review.md` answered. In particular the terms of use and
  privacy policy (the pages are placeholders) and the company details in the footer.
- **Qualified TSA contract** (e.g. SI-TSA): its URL and root certificate. If the TSA requires a
  login or client certificate, the worker needs a small addition first: tell the developer.
- **Resend:** the sending domain verified (SPF, DKIM, and a DMARC record).
- **Data protection:** data processing agreements with Hetzner and Resend.
  Hetzner Object Storage does **not encrypt files at rest** by default (only with client-held
  keys, which would break download links). ID copies are among the files: decide with the
  lawyer whether that is acceptable or whether ID copies need app-side encryption.

## 0. Pilot: on the staging server

For the start, production may run on the staging VPS (`49.12.206.130`) next to staging. They stay
separate: own folder, own compose project (`slobid-production` vs `domik-staging`), own database
and volumes, own buckets, own Traefik router names. `dstg down -v` cannot touch production.

Differences from the steps below:

- **Step 1:** skip the server order and Docker install. Do run the clock check and add swap if
  `free -h` shows none. Point the production domain's A record at `49.12.206.130`.
- **Before step 3**, check that there is room. `available` in `free -h` must be 3 GB or more
  (production needs ~2.5 GB), and the disk needs 20 GB free:

  ```sh
  free -h; df -h /; docker stats --no-stream --format '{{.Name}}\t{{.MemUsage}}'
  ```

  Staging does not need its own DSS (it accepts test signatures): if `domik-staging-dss-1` is
  running, `dstg stop dss` frees ~1.3 GB.

- **Step 3:** use the folder `~/slobid-prod`, not the staging folder. `docker login` is already done.
- **`.env.production`:** use the existing Traefik, as staging does:

  ```sh
  TRAEFIK_NETWORK=traefik_webgateway
  TRAEFIK_ENTRYPOINT=web-secure
  TRAEFIK_CERTRESOLVER=le
  ```

Rules while both run on one server:

- Never run staging demos, seeds, resets or `dstg build` while a production auction is live.
- Check which alias you type: `dstg` is staging, `dprod` is production.
- Turn on Hetzner server backups (Console → server → Backups).

To move production to its own server later: follow steps 1–4 there with the same
`.env.production` and `tsa-ca.pem`, restore the latest dump (section 6), then switch the
domain's A record. Files stay in Object Storage and do not move.

## 1. Server

1. Hetzner Cloud → new server, Ubuntu 24.04, location Falkenstein or Nuremberg (same as the
   buckets), Regular Performance **CPX22** (2 vCPU, 4 GB RAM: DSS alone needs ~1.3 GB; resize
   later if needed). Keep IPv4, add your SSH key, enable backups.
2. DNS: A record `slobid.si` (and `www` if wanted) → the server's IP.
3. On the server:

```sh
apt update && apt -y upgrade
curl -fsSL https://get.docker.com | sh
timedatectl                       # must show: System clock synchronized: yes, NTP service: active
timedatectl set-ntp true          # only if it does not
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable
# 2 GB swap: a safety buffer, the first DSS build needs extra memory
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

Server time is the official time of every bid, so the clock check is not optional.

## 2. Object Storage

Hetzner Console → Object Storage:

1. **Create bucket** for files: location `fsn1`, visibility **private**, e.g. `slobid-files`.
2. **Create bucket** for backups in a **different** location: `nbg1`, private, e.g.
   `slobid-backups`.
3. Security → **S3 credentials** → generate. The secret is shown only once.

The bucket settings (versioning, how long old versions are kept, CORS) are applied by `s3-init`
in step 4.

## 3. Files on the server

```sh
mkdir -p ~/slobid && cd ~/slobid
echo '<github token with read:packages>' | docker login ghcr.io -u mato28 --password-stdin
# From your laptop:
#   scp docker-compose.production.yml .env.production.example root@<ip>:~/slobid/
#   scp <tsa root certificate>.pem root@<ip>:~/slobid/tsa-ca.pem
cp .env.production.example .env.production
chmod 600 .env.production
nano .env.production                  # replace every CHANGE_ME
```

`IMAGE_TAG` is the commit on `main` to run: `sha-` + the first 7 characters, from GitHub →
Actions → docker (the run must be green).

## 4. First start

```sh
alias dprod='docker compose --env-file .env.production -f docker-compose.production.yml'

docker volume create slobid-prod-postgres-data   # once: the database volume, outside compose
dprod run --rm s3-init                # bucket settings; prints "buckets ready"
dprod pull
dprod --profile dss build dss         # optional: several minutes, once (see DSS below)
dprod up -d
dprod logs -f web worker
```

Check:

- `https://slobid.si` opens, with a valid certificate.
- `https://slobid.si/api/health` returns `{"status":"ok",…}`.
- The worker log shows `email via Resend API` and regular `heartbeat` lines.
- `dprod exec backup backup` prints `backup ok`, and the file is in the backup bucket.

There is no seed in production. Trustee accounts are created by the operator:

```sh
dprod exec worker node dist/cli/create-trustee.js --email ana@primer.si --name "Ana Novak" \
  --license SU-0123/2019 [--license-date 2019-04-01] [--firm "Novak d.o.o."] \
  [--firm-reg 1234567000] [--tax-id SI12345679] [--address "Dunajska 1, 1000 Ljubljana"]
```

Trustees ask for an account with the form at `/dostop-za-upravitelje` (linked from the home
page and from the login page of the trustee area). Each request is emailed to `OPERATOR_EMAIL`
(default `info@slobid.si`, which must be a real inbox); if delivery fails it stays in
`notifications_outbox`. Check the licence on the Ministry of Justice list, then run the command
above. It emails the trustee a link to set a password.

The name must match the licence (it is also the name checked on signed contracts). A new account
has no password: the trustee gets an email with a link to `https://<APP_HOST>/pozabljeno-geslo`,
enters the email and sets a password with the emailed code. If the trustee already registered as a bidder with that
email, the account is promoted instead and keeps its password.

**DSS** (automatic signature checks on uploaded signed sale contracts, ~1.3 GB RAM) is in the
`dss` profile and off by default: `SIGNATURE_VALIDATION=manual`, so contracts are accepted,
marked "not checked automatically", and the trustee checks the signatures by hand. To switch to
automatic checks: `dprod --profile dss up -d`, then `SIGNATURE_VALIDATION=dss` in the env file
and `dprod up -d`.

## 5. Updates

Merge to `main` → wait for the docker workflow → in `.env.production` set
`IMAGE_TAG=sha-<new>` → then:

```sh
dprod exec backup backup              # backup before every update
dprod pull && dprod up -d
```

Migrations run on their own before web and worker start. **Don't update while an auction is
live:** check the trustee portal first. To roll back, set the previous `IMAGE_TAG` and
`up -d`. This only works if the update added no migration; otherwise restore the backup too.

## 6. Backups and restore

- Daily at `BACKUP_HOUR_UTC` (default 02:00 UTC) to `s3://BACKUP_BUCKET/postgres/`, kept 35
  days. Nothing is kept on the server: each dump is deleted as soon as it is uploaded.
- Files: versioning is on, so a deleted or overwritten file can be recovered for 90 days.
- Restore (test it once before going live, and then every few months):

```sh
dprod exec backup list                       # dumps in the bucket
dprod stop web worker
dprod exec backup restore slobid-<date>.dump # downloads it and loads it into the database
dprod start web worker
```

## 7. Monitoring

Set up at least an uptime check on `https://slobid.si/api/health` (e.g. UptimeRobot, Better
Stack) that emails or texts you. If the `worker` stops, auctions stop: their clocks, price
drops and closing all run there. Check it with `dprod ps` and `dprod logs --tail 20 worker`.
A failed backup logs `BACKUP FAILED` in `dprod logs backup`.

## Other

```sh
dprod exec postgres psql -U slobid                               # SQL shell
dprod exec worker node dist/cli/verify-auction.js <auctionId>   # verify an auction's bid chain
```

The database volume `slobid-prod-postgres-data` is external: compose never deletes it, not even
with `dprod down -v`. Deleting it takes `docker volume rm slobid-prod-postgres-data`. Never run
that on this server.
