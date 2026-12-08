# Device Fleet Dashboard

A small demo of the backend behind a connected-device app: devices post a heartbeat, the service stores it, and a status page shows which devices are online, their battery, and whether their firmware is out of date.

**Live demo: https://ahmedalrahhal.github.io/cardoo-device-dashboard/**

**This is a student project, not production software.** It was built as a portfolio demo, not as something to run a real fleet on. The "What this is not" section at the bottom lists what it deliberately leaves out.

## Two things live in this repo

| | What it is | How to see it |
| --- | --- | --- |
| **The real app** (`server.js`, `simulate.js`, `public/`) | A Node + SQLite service. Devices POST heartbeats, the server stores `last_seen`, and the dashboard polls `GET /api/devices`. This is the actual project. | Run it locally with the steps below. |
| **The static demo** (`docs/`) | A single browser-only page that shows the same dashboard with three devices simulated inside the page. There is no server, no database and no API call: the page fakes the heartbeats and applies the same offline rule in JavaScript. | Live at https://ahmedalrahhal.github.io/cardoo-device-dashboard/ (GitHub Pages, built from `/docs` on `main`). |

The static demo exists so the dashboard can be opened from a link without running anything. It is a copy of `public/index.html` with the `fetch('/api/devices')` call replaced by an in-page simulation. The heartbeats, the battery levels and the firmware versions are the same; the watch stops sending five seconds after the page loads, so it turns Offline about a minute later. Everything else (the offline rule, the firmware check, the table) is the same code.

## Run it

Requires Node 22.5 or newer (it uses the built-in `node:sqlite` module, so there is nothing to compile).

```bash
npm install
npm start                 # http://localhost:3000
```

In a second terminal, feed it some fake devices:

```bash
node simulate.js          # three devices post heartbeats; the watch stops after 25s
```

Open http://localhost:3000 and watch the watch go offline about a minute later.

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port |
| `DB_PATH` | `./devices.db` | SQLite file |
| `OFFLINE_AFTER_MS` | `60000` | Silence before a device is considered offline |
| `LATEST_FIRMWARE` | `2.4.0` | Firmware version the fleet should be on |

## API

**`POST /api/heartbeat`**

```json
{ "device_id": "watch-2-apex", "name": "Watch 2 Apex", "battery": 81, "firmware": "2.4.0" }
```

Upserts the device and records the current time as its last contact.

**`GET /api/devices`** returns every device with `online`, `seconds_since_seen`, `firmware_current`.

**`GET /api/health`** returns `{ "ok": true }` for uptime checks.

## Design decision worth explaining

**Offline is not stored. It is computed from silence at read time.**

A device that loses power or Wi-Fi cannot send a message saying "I am offline." There is no such message. The only thing the server can observe is the *absence* of a heartbeat, so the dashboard treats silence longer than `OFFLINE_AFTER_MS` as offline and recalculates that on every request.

The alternative, and the thing most people build first, is a background job that flips a status column to `offline` when a timer expires. That approach breaks in three ways this one does not:

- **It lies after a restart.** If the process dies for ten minutes, every device's timer is gone. Stored statuses say "online" for devices that have been dark the whole time, until the job catches up.
- **It has an edge to miss.** A timer per device means thousands of timers, and the moment between "last heartbeat" and "timer fires" is a window where the dashboard reports the wrong thing.
- **It is unrecoverable.** If the flag is wrong there is no way to recompute the truth, because the truth was never in the data.

Computing from `last_seen` means the dashboard is correct the instant it loads, after any restart, with no scheduler. The trade-off is that `GET /api/devices` does a little arithmetic per row instead of reading a column. At fleet sizes where that matters, the fix is an index and a cache, not a status column.

## Deploying

The service is a single Node process with a file-backed database, so any host that runs Node works. On Render's free tier:

1. Push this repo to GitHub.
2. New > Web Service > connect the repo.
3. Build command `npm install`, start command `npm start`.
4. Set `DB_PATH=/var/data/devices.db` and attach a free disk at `/var/data`, or accept that the database resets when the service redeploys.

Free instances sleep after inactivity; the first request after a sleep takes a few seconds. For a real fleet you would move the heartbeat store to Postgres and put the writes behind a queue, because SQLite on a single small instance is fine for a demo and wrong for production.

## What this is not

There is no authentication, no rate limiting and no per-customer scoping. Any client can post a heartbeat for any `device_id`. That is deliberate for a demo: the interesting problem here is the offline calculation, not the auth. In production, heartbeats would be authenticated per device with a provisioned key, and the dashboard would be scoped to the signed-in account.
