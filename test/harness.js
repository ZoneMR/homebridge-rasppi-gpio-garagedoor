// Run with `npm test` (needs `npm install` first). Exercises the compiled plugin against real hap-nodejs with a fake onoff that
// models physical pin levels, sysfs raw 'high'/'low' directions and active_low.
const path = require('path');
const Module = require('module');
const EventEmitter = require('events');

const PLUGIN = path.resolve(__dirname, process.argv[2] || '../index.js');
const pins = {};

class Gpio {
  constructor(gpio, direction, edge, options) {
    if (typeof edge === 'object' && !options) { options = edge; edge = undefined; }
    options = options || {};
    this.gpio = gpio; this.activeLow = !!options.activeLow; this.failWrites = 0;
    const p = pins[gpio] = pins[gpio] || { phys: 0, input: 0, log: [] };
    p.ctor = { direction, edge, options }; p.port = this; p.listeners = [];
    // sysfs 'high'/'low' are raw physical levels; 'out' is raw low.
    if (direction === 'high') this._phys(1);
    else if (direction === 'low' || direction === 'out') this._phys(0);
  }
  _phys(v) { const p = pins[this.gpio]; p.phys = v; p.log.push(v); }
  readSync() { const p = pins[this.gpio]; const v = p.ctor.direction === 'in' ? p.input : p.phys; return this.activeLow ? 1 - v : v; }
  writeSync(v) { if (this.failWrites > 0) { this.failWrites--; throw new Error('EIO'); } this._phys(this.activeLow ? 1 - v : v); }
  read(cb) { setImmediate(() => cb(null, this.readSync())); }
  write(v, cb) { setImmediate(() => { try { this.writeSync(v); cb(null); } catch (e) { cb(e); } }); }
  watch(cb) { pins[this.gpio].listeners.push(cb); }
  unexport() { pins[this.gpio].unexported = true; }
}
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, ...a) { return req === 'onoff' ? 'FAKE_ONOFF' : origResolve.call(this, req, ...a); };
require.cache.FAKE_ONOFF = { id: 'FAKE_ONOFF', filename: 'FAKE_ONOFF', loaded: true, exports: { Gpio } };

const hap = require('hap-nodejs');
const { Characteristic: C, Service } = hap;
const api = new EventEmitter();
api.hap = hap;
let Ctor;
api.registerAccessory = (_p, _n, c) => { Ctor = c; };
require(PLUGIN)(api);

const logs = [];
const mkLog = (tag) => { const f = (m) => logs.push(tag + ' ' + m); f.debug = f; f.error = (m) => logs.push(tag + ' ERROR ' + m); return f; };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let failures = 0;
const check = (name, cond, extra) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + JSON.stringify(extra))); if (!cond) failures++; };
const make = (cfg) => { const a = new Ctor(mkLog(cfg.name), Object.assign({ accessory: 'GPIOGarageDoor', doorOpensInSeconds: '0.3' }, cfg), api); return a.getServices().find(s => s.UUID === Service.GarageDoorOpener.UUID); };
const cur = (s) => s.getCharacteristic(C.CurrentDoorState).value;
const homekitSet = (s, v) => s.getCharacteristic(C.TargetDoorState).handleSetRequest(v).then(() => 'ok', (e) => 'err:' + (e && e.hapStatus));

(async () => {
  const sigintBefore = process.listenerCount('SIGINT');

  // 1. Active-low (default) relay starts physically HIGH (off); sensor closed (NO sensor -> 1).
  pins[17] = { phys: 0, input: 1, log: [] };
  const right = make({ name: 'Right', doorSensorPin: '17', doorSwitchPin: '26' });
  check('active-low relay starts physical HIGH (off)', pins[26].phys === 1 && pins[26].ctor.direction === 'high' && pins[26].ctor.options.activeLow === true, pins[26]);
  check('no LOW glitch at start', !pins[26].log.includes(0), pins[26].log);
  check('door starts CLOSED from sensor', cur(right) === C.CurrentDoorState.CLOSED, cur(right));
  check('sensor gets 50ms debounce', pins[17].ctor.options.debounceTimeout === 50, pins[17].ctor);
  check('no SIGINT unexport handler added', process.listenerCount('SIGINT') === sigintBefore);

  // 2. "relayActiveLow": "false" string -> active-high: starts physical LOW (off).
  const ah = make({ name: 'ActiveHigh', doorSensorPin: '5', doorSwitchPin: '6', relayActiveLow: 'false' });
  check('active-high relay starts physical LOW (off)', pins[6].phys === 0 && pins[6].ctor.direction === 'low' && pins[6].ctor.options.activeLow === false, pins[6]);

  // 3. HomeKit open: one pulse (physical 1 -> 0 -> 1), OPENING, then sensor decides.
  pins[26].log = [];
  const r1 = homekitSet(right, C.TargetDoorState.OPEN);
  // 4. Second command arrives in the async gap before OPENING is set.
  const r2 = homekitSet(right, C.TargetDoorState.CLOSED);
  check('first command accepted', (await r1) === 'ok');
  check('second command during operation rejected', (await r2).startsWith('err'), await r2);
  await sleep(50);
  check('relay on (physical LOW) during pulse', pins[26].phys === 0);
  check('state OPENING during pulse', cur(right) === C.CurrentDoorState.OPENING, cur(right));
  pins[17].input = 0; // door leaves closed position
  pins[17].listeners.forEach(cb => cb(null, 0)); // ignored while OPENING
  await sleep(1100);
  check('relay released after 1s pulse', pins[26].phys === 1);
  check('exactly one pulse', JSON.stringify(pins[26].log) === '[0,1]', pins[26].log);
  await sleep(400);
  check('door OPEN after operation (sensor reset)', cur(right) === C.CurrentDoorState.OPEN, cur(right));
  check('target synced to OPEN', right.getCharacteristic(C.TargetDoorState).value === C.TargetDoorState.OPEN);

  // 5. External (wall button) close via sensor does not pulse the relay.
  pins[26].log = [];
  pins[17].input = 1; pins[17].listeners.forEach(cb => cb(null, 1));
  await sleep(50);
  check('external close updates state', cur(right) === C.CurrentDoorState.CLOSED && right.getCharacteristic(C.TargetDoorState).value === C.TargetDoorState.CLOSED);
  check('external change did not touch relay', pins[26].log.length === 0, pins[26].log);

  // 6. No sensor: completes and assumes requested state (old code threw in finally).
  const nos = make({ name: 'NoSensor', doorSwitchPin: '22' });
  const startState = cur(nos);
  const target = startState === C.CurrentDoorState.OPEN ? C.TargetDoorState.CLOSED : C.TargetDoorState.OPEN;
  check('no-sensor command accepted', (await homekitSet(nos, target)) === 'ok');
  await sleep(1500);
  check('no-sensor door reaches requested state', cur(nos) === (target === C.TargetDoorState.OPEN ? C.CurrentDoorState.OPEN : C.CurrentDoorState.CLOSED), cur(nos));
  check('no-sensor accepts a new command afterwards', (await homekitSet(nos, target === C.TargetDoorState.OPEN ? C.TargetDoorState.CLOSED : C.TargetDoorState.OPEN)) === 'ok');
  await sleep(1500);

  // 7. Release retries when the Off write fails, and logs if it is stuck.
  pins[26].log = []; logs.length = 0;
  homekitSet(right, C.TargetDoorState.OPEN);
  await sleep(50);
  pins[26].port.failWrites = 2;
  await sleep(1100);
  check('release retried and succeeded after 2 failures', pins[26].phys === 1 && logs.filter(l => l.includes('Failed to release')).length === 2, logs);
  await sleep(500);
  pins[17].input = 1;

  // 8. Homebridge shutdown mid-pulse releases the relay immediately.
  check('active-high door starts OPEN (sensor input 0)', cur(ah) === C.CurrentDoorState.OPEN, cur(ah));
  homekitSet(ah, C.TargetDoorState.CLOSED);
  await sleep(50);
  check('active-high relay on (physical HIGH) during pulse', pins[6].phys === 1);
  api.emit('shutdown');
  check('shutdown mid-pulse releases relay', pins[6].phys === 0 && pins[26].phys === 1);
  await sleep(1500);

  // 9. Stuck relay is reported.
  logs.length = 0;
  pins[26].port.failWrites = 3;
  pins[26].port.release();
  check('stuck relay logged', logs.some(l => l.includes('RELAY MAY BE STUCK ON')), logs);
  pins[26].port.failWrites = 0;

  check('no pin was ever unexported', !Object.values(pins).some(p => p.unexported));
  console.log(failures ? failures + ' FAILED' : 'ALL PASSED');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
