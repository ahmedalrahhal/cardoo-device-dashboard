# Notes on the device dashboard

Plain English, for you before you talk about this in an interview.

## What each file does

**`server.js`** is the whole backend, about a hundred lines. It does three things: starts a web server, opens the database file, and answers three URLs. `POST /api/heartbeat` is what a device calls to say "I am alive, my battery is 81, my firmware is 2.4.0". `GET /api/devices` is what the dashboard page calls to get the list. `GET /api/health` is a one-word answer so a hosting service can tell the app is up.

**`public/index.html`** is the dashboard itself. One file, no build step, no React. It asks `/api/devices` every three seconds and redraws the table. That is the entire front end: `fetch`, then set some text.

**`simulate.js`** is the fake device. It posts heartbeats for three devices every five seconds, then stops posting for the watch after 25 seconds. That is how you test the interesting part without owning a watch.

**`devices.db`** is the database. One table, `devices`, one row per device, with `last_seen` as a number. It is created on first run and you can delete it whenever.

**`package.json`** lists one dependency, `express`, and the two commands: `npm start` and `node simulate.js`.

**`README.md`** is for whoever opens the repo. It has the setup steps, the API, the config variables, and the deployment steps.

## The one design decision worth explaining

Offline is not stored in the database. It is calculated from silence, every time the page asks.

A device that loses power cannot send a message saying it went offline. There is no such message. The only thing the server ever observes is the absence of a heartbeat, so "offline" means "we have not heard from it in more than sixty seconds", and that is worked out fresh on each request.

The obvious alternative, and the one most people build first, is a status column that a background timer flips to `offline`. It breaks in a way that is hard to notice. If the server restarts, the timers are gone, and every device still reads "online" even though nobody has heard from it for an hour. There is also a gap between the last heartbeat and the timer firing where the dashboard is simply wrong.

Because this version stores only `last_seen`, it is correct the instant it loads, after any restart, with no scheduler anywhere. The cost is a subtraction per row on each request. At a real fleet size you would put an index on it and cache, not add a status column.

## Three questions an interviewer will ask

**"What happens if the server is down for ten minutes?"**
Nothing is lost. Heartbeats that arrive while it is down are lost, which is the honest weakness of a pull-free design, but the moment it comes back every device's status is correct, because status is derived from `last_seen` and not from a flag someone had to maintain. If the data mattered more than a demo, devices would buffer heartbeats and send the backlog, and the API would accept a device timestamp instead of using server time.

**"How would this work with ten thousand devices?"**
The current design does one row read and one subtraction per device per poll, and every open browser polls every three seconds. Ten thousand devices is fine for SQLite and a few hundred dashboard users is fine too, but the polling does not scale in either direction. I would move the heartbeat writes to Postgres, keep a `last_seen` index, and have the dashboard subscribe to a server-sent event stream instead of polling, so one query serves every viewer. The offline rule itself does not change, which is the point: it is a rule about data, not a job.

**"Why SQLite, and why no framework on the front end?"**
SQLite because the whole point was a working thing in a weekend, and `node:sqlite` is built into Node now, so there is no native module to compile and no database to run. It also makes the deploy trivial: one process, one file. The front end has no framework because the page renders one table. A framework would have added a build step and a hundred lines of setup to save about fifteen lines of `innerHTML`.

## If you get asked to change something

The two things worth doing next, in order: let the API accept a device-side timestamp so a late or buffered heartbeat is handled correctly, and add a firmware rollout view that groups devices by version so you can see how much of the fleet is behind. Both are small and both are things a real device company would ask for first.
