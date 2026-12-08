// server.js
// The whole backend: an Express app, a SQLite database and three endpoints.
// Run with: npm start      (PORT=3000 by default)

const path = require('path');
const express = require('express');
const { DatabaseSync } = require('node:sqlite');

const PORT = Number(process.env.PORT || 3000);
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'devices.db');

// A device counts as offline when we have not heard from it for this long.
// It is an environment variable so the demo can shorten it and you can watch
// the alert fire without waiting a minute.
const OFFLINE_AFTER_MS = Number(process.env.OFFLINE_AFTER_MS || 60_000);

// The firmware version the fleet should be on. Anything lower is flagged.
const LATEST_FIRMWARE = process.env.LATEST_FIRMWARE || '2.4.0';

const db = new DatabaseSync(DB_PATH);

// Two tables. `devices` holds one row per device and is what the dashboard reads.
// `heartbeats` is an append-only log, kept so we can see the history later
// (and so the data is not only a mutable "last seen" timestamp).
db.exec(`
  CREATE TABLE IF NOT EXISTS devices (
    device_id  TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    battery    INTEGER NOT NULL,
    firmware   TEXT NOT NULL,
    last_seen  INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS heartbeats (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id  TEXT NOT NULL,
    battery    INTEGER NOT NULL,
    firmware   TEXT NOT NULL,
    seen_at    INTEGER NOT NULL
  );
`);

const upsertDevice = db.prepare(`
  INSERT INTO devices (device_id, name, battery, firmware, last_seen)
  VALUES (?, ?, ?, ?, ?)
  ON CONFLICT(device_id) DO UPDATE SET
    battery = excluded.battery,
    firmware = excluded.firmware,
    last_seen = excluded.last_seen
`);
const insertHeartbeat = db.prepare(`
  INSERT INTO heartbeats (device_id, battery, firmware, seen_at) VALUES (?, ?, ?, ?)
`);
const listDevices = db.prepare(`SELECT * FROM devices ORDER BY device_id`);

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// A device calls this every few seconds with its current state.
app.post('/api/heartbeat', (req, res) => {
  const { device_id, name, battery, firmware } = req.body || {};

  if (typeof device_id !== 'string' || device_id.length === 0) {
    return res.status(400).json({ error: 'device_id is required' });
  }
  const batteryPct = Number(battery);
  if (!Number.isFinite(batteryPct) || batteryPct < 0 || batteryPct > 100) {
    return res.status(400).json({ error: 'battery must be a number between 0 and 100' });
  }
  if (typeof firmware !== 'string' || firmware.length === 0) {
    return res.status(400).json({ error: 'firmware is required' });
  }

  const now = Date.now();
  upsertDevice.run(device_id, name || device_id, Math.round(batteryPct), firmware, now);
  insertHeartbeat.run(device_id, Math.round(batteryPct), firmware, now);

  res.json({ ok: true, device_id, received_at: now });
});

// The dashboard polls this. Online/offline is computed here rather than stored,
// because "offline" is not an event, it is the absence of one.
app.get('/api/devices', (req, res) => {
  const now = Date.now();
  const rows = listDevices.all().map((row) => {
    const ageMs = now - row.last_seen;
    return {
      device_id: row.device_id,
      name: row.name,
      battery: row.battery,
      firmware: row.firmware,
      last_seen: row.last_seen,
      seconds_since_seen: Math.floor(ageMs / 1000),
      online: ageMs <= OFFLINE_AFTER_MS,
      firmware_current: row.firmware === LATEST_FIRMWARE,
    };
  });

  res.json({
    now,
    offline_after_seconds: Math.round(OFFLINE_AFTER_MS / 1000),
    latest_firmware: LATEST_FIRMWARE,
    devices: rows,
    offline_count: rows.filter((d) => !d.online).length,
  });
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true, uptime_seconds: Math.round(process.uptime()) });
});

app.listen(PORT, () => {
  console.log(`dashboard on http://localhost:${PORT} (offline after ${OFFLINE_AFTER_MS} ms)`);
});
