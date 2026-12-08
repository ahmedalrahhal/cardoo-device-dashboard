// simulate.js
// Pretends to be three cardoO devices posting heartbeats to the server.
// The watch stops posting after 25 seconds, which is how the offline alert
// gets demonstrated without unplugging anything.
//
//   node simulate.js                 -> normal run
//   node simulate.js --seed          -> also creates the devices with history
//   BASE_URL=http://localhost:3000 node simulate.js

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';

const devices = [
  { device_id: 'watch-2-apex', name: 'Watch 2 Apex', battery: 82, firmware: '2.4.0' },
  { device_id: 'buds-pro', name: 'Buds Pro', battery: 64, firmware: '2.3.1' },
  { device_id: 'plug-mini', name: 'Smart Plug Mini', battery: 100, firmware: '2.4.0' },
];

const DROP_AFTER_MS = Number(process.env.DROP_AFTER_MS || 25_000);
const INTERVAL_MS = Number(process.env.INTERVAL_MS || 5_000);
const startedAt = Date.now();

async function post(device) {
  const res = await fetch(`${BASE_URL}/api/heartbeat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(device),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`${device.device_id}: ${res.status} ${text}`);
  }
}

async function tick() {
  const elapsed = Date.now() - startedAt;
  for (const device of devices) {
    // The watch is the one that drops off the network.
    if (device.device_id === 'watch-2-apex' && elapsed > DROP_AFTER_MS) continue;

    // Drain the battery slowly so the numbers move on screen.
    device.battery = Math.max(0, device.battery - Math.random() * 0.4);

    try {
      await post(device);
      console.log(`heartbeat ${device.device_id} battery=${device.battery.toFixed(0)}%`);
    } catch (err) {
      console.error('failed:', err.message);
    }
  }
}

tick();
setInterval(tick, INTERVAL_MS);
