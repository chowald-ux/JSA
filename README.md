# Vitals

A self-hosted personal health hub. It pulls from the apps that have an API,
imports from the ones that don't, keeps everything in one Postgres database that
you own, and tells you each morning how you're doing.

Built for one person. There are no accounts, no tenancy, no telemetry, and
nothing leaves your machine except the API calls you configure.

---

## What it tracks

| Source | How | What comes in |
|---|---|---|
| **Oura** | OAuth2 sync, hourly | Sleep stages, efficiency, latency, sleep score, readiness, HRV, resting HR, respiratory rate, SpO2, steps, calories, workouts |
| **Withings** | OAuth2 sync, hourly | Weight, body fat %, muscle mass, bone mass, hydration, derived lean mass |
| **Strava** | OAuth2 sync, hourly | Every activity with duration, distance, elevation, HR, calories, relative effort |
| **MacroFactor** | CSV import | Calories, protein, carbs, fat, fiber, sugar, sodium, water, adaptive expenditure, weight |
| **TrainingPeaks** | CSV import | Completed and planned workouts, TSS, intensity factor |
| **Fit Records / FitNotes / Strong / Hevy** | CSV import | Every set, with reps, weight, RPE — rolled up into daily training volume |
| **Bloodwork** | CSV import | Any analyte, with units, reference ranges and out-of-range flags |
| **Meditation, red light, sauna, cold, breathwork** | Manual, in-app | Duration, time, notes |

### Why some of these are imports, not syncs

This was checked rather than assumed, and it shapes the whole design:

- **Oura deprecated Personal Access Tokens in December 2025.** New integrations
  must use OAuth2. Anything built on a PAT is on borrowed time.
- **TrainingPeaks' Partners API is gated** to approved commercial partners and
  is [explicitly not granted for personal use](https://help.trainingpeaks.com/hc/en-us/articles/234441128-TrainingPeaks-API).
  A self-hosted personal app cannot sync it, so it's a manual export.
- **MacroFactor has no public API.** Its own
  [data export](https://help.macrofactorapp.com/en/articles/68-export-your-data)
  emails you a CSV bundle. Third-party clients that hit its Firestore backend
  directly exist, but they're unofficial and break without notice.
- **Fit Records and similar gym loggers** are export-only by design.

Import isn't a downgrade here — it's the only route these vendors actually
support, so it's built to be pleasant: drop the file in, and column names are
matched flexibly so exports from different apps and app versions just work.

---

## Getting started

```bash
git clone <this repo> && cd vitals
cp .env.example .env
```

Fill in the three required values:

```bash
# 32-byte key that encrypts provider tokens at rest
openssl rand -base64 32

# Your password
node -e "console.log(require('crypto').scryptSync(process.argv[1],'vitals-auth',64).toString('hex'))" 'your-password'

# Lets your scheduler call the cron endpoints
openssl rand -hex 32
```

Then:

```bash
docker compose up -d
```

Open <http://localhost:3000>. The worker container runs migrations on boot, so
there's no separate setup step.

Everything else in `.env` is optional. With none of it set the app still runs —
you just get manual logging and CSV import until you connect something.

### Connecting a provider

Register an OAuth app with the provider, put the client ID and secret in `.env`,
restart, and hit **Connect** on the Connections page. The exact redirect URI to
register is shown on that page for each provider, so there's no guessing.

- Oura — <https://cloud.ouraring.com/oauth/applications>
- Withings — <https://developer.withings.com/dashboard/>
- Strava — <https://www.strava.com/settings/api> (set the *Authorization
  Callback Domain* to your host, with no scheme or path)

`APP_URL` must exactly match the address you browse to, because the redirect URI
is built from it.

### Alerts

Set `SMTP_*` for the email digest, and `PUSH_PROVIDER=ntfy` with an unguessable
`NTFY_TOPIC` for phone push ([ntfy](https://ntfy.sh) is free and self-hostable;
Pushover is also supported). The Alerts page has a **Send test digest** button so
you can confirm delivery without waiting for the morning.

---

## How it works

### One table for every number

Every scalar observation — a Withings weigh-in, an Oura sleep stage, a gram of
protein from a CSV, a logged red-light session — lands in `metric_points` with a
shared `metricKey` from the catalog in `src/metrics/catalog.ts`.

That single decision is what makes the rest small: the dashboard, goals and
alert rules all speak one vocabulary, and adding a source means mapping its
fields onto existing keys rather than teaching four subsystems about it.

The catalog also carries each metric's unit, display precision, and **which
direction is good** — which is why a falling resting HR renders green and a
falling HRV renders red without a single special case in the UI.

### Syncs are safe to re-run

The dedupe key is `(metricKey, source, occurredAt)` and every write is an
upsert. Syncs deliberately re-request a few days they've already seen, because
providers revise data — Oura rescores a night, Strava backfills HR after an
upload. Overlap costs nothing and keeps the local copy correct.

The same applies to imports: re-uploading a file updates rows in place instead
of double-counting. A file hash is recorded so a repeat upload is *reported*,
not silently redone.

### Rule evaluation is pure

`src/alerts/rules.ts` has no database import at all. It takes a `SeriesLoader`,
which means the whole rule engine is unit-tested directly on hand-built series —
no fixtures, no test database. `src/alerts/evaluate.ts` is where the loader is
supplied and results are persisted.

Four rule kinds: `threshold`, `trend`, `streak`, and `missing`. Goals become
threshold rules automatically.

A couple of deliberate choices in there:

- **A missing day breaks a streak rather than counting as a miss.** An un-synced
  day is not evidence of a bad day.
- **Trends need half of each window populated** before they'll fire, so two
  stray points can't manufacture a dramatic decline.
- **`missing` rules exist because the most common failure of a setup like this
  is a silently dead integration.** Three of the seven seeded rules watch for
  that rather than for anything about your body.

### Security

- Provider tokens are encrypted at rest with AES-256-GCM, versioned so the key
  can be rotated later without orphaning connections.
- One password, scrypt-hashed, compared in constant time; sessions are opaque
  random tokens in httpOnly cookies with server-side rows, so they can be
  revoked.
- OAuth flows use a state cookie to prevent CSRF.
- Uploaded files are stored under a generated UUID — the original filename is
  untrusted input and never becomes part of a path.
- The cron endpoints fail closed: no `CRON_SECRET` set means 401, not open.

If `AUTH_PASSWORD_HASH` is unset the app runs unlocked and says so in a banner on
every page. That's fine for a first local run and a bad idea on a network.

---

## Development

```bash
npm install
docker compose up -d db
export DATABASE_URL=postgres://vitals:vitals@localhost:5432/vitals
npm run db:migrate
npm run dev          # app on :3000
npm run worker       # scheduler, in a second shell
```

```bash
npm test             # 55 unit tests, no database required
npm run typecheck
npm run db:generate  # after editing src/db/schema.ts
```

### Running the schedule from system cron instead

If you'd rather not run the worker container:

```cron
0 * * * *  curl -sS -X POST -H "Authorization: Bearer $CRON_SECRET" https://your-host/api/cron/sync
0 7 * * *  curl -sS -X POST -H "Authorization: Bearer $CRON_SECRET" https://your-host/api/cron/digest
```

### Adding a metric

1. Add it to `METRICS` in `src/metrics/catalog.ts` with a unit, direction and
   daily aggregate.
2. Write points to it from a provider or importer.

The dashboard, goal picker, alert rule builder and digest all pick it up
automatically.

### Adding a provider

Implement the `Provider` interface in `src/providers/types.ts` — an authorize
URL, a code exchange, a refresh, and a `fetchRange` that returns points and
workouts — then register it in `src/providers/registry.ts`. Token storage,
refresh-on-expiry, watermarking, retry/backoff and error handling are all
handled by `src/providers/sync.ts`.

---

## A note on the health data itself

This is a tracking tool. It shows you your own numbers and tells you when they
move. It does not interpret them, and the reference ranges it stores are copied
from whatever your lab put on the report — nothing here is a clinical judgement.
Bloodwork in particular is worth reviewing with your physician rather than with
a dashboard.
