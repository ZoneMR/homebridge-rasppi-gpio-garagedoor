/**
 * Created by kraig on 7/2/16.
 */

import {DoorSensorPort} from "./DoorSensorPort";
import {GPIOPort, GPIOState} from "./GPIOPort";
import {asDoorState, asOperationState, getCurrentDoorState} from "./DoorStateExtension";

var Characteristic;

const PULSE_MS = 1000;
const RELEASE_ATTEMPTS = 3;

declare var process;

export class SwitchPort extends GPIOPort {
	private isOperating: boolean;
	private service;
	private log;

	static init(exportTypes) {
		Characteristic = exportTypes.Characteristic;
	}

	constructor(pin, service, log, doorSensor: DoorSensorPort, doorOpensInSeconds, relayActiveLow: boolean, api?) {
		// The sysfs 'high'/'low' directions set the physical level and ignore activeLow,
		// so pick the physical "relay off" level here. activeLow then makes later
		// writes logical: GPIOState.On always means "relay on".
		super(pin, relayActiveLow ? 'high' : 'low', 'none', {activeLow: relayActiveLow});
		this.service = service;
		this.log = log;
		this.isOperating = false;
		var self = this;

		// Never leave the relay held when Homebridge stops, even mid-pulse.
		var releaseOnExit = function () {
			self.release();
		};
		if (api && typeof api.on === 'function') {
			api.on('shutdown', releaseOnExit);
		}
		process.once('exit', releaseOnExit);

		var targetState = service.getCharacteristic(Characteristic.TargetDoorState);
		targetState.on('set', function (state, callback) {
			var curState = getCurrentDoorState(service);

			// isOperating covers the gap before CurrentDoorState shows OPENING/CLOSING.
			if (self.isOperating
				|| curState == Characteristic.CurrentDoorState.OPENING
				|| curState == Characteristic.CurrentDoorState.CLOSING) {
				callback(new Error('Must wait until operation is finished'));
				return;
			}

			// If the target state is equal to current state, do nothing.
			if (asDoorState(state) == curState) {
				callback();
				return;
			}

			self.isOperating = true;
			var pulsed = false;
			self.log.debug("Started operation");
			self.writeAsync(GPIOState.On)
				.then(function () {
					pulsed = true;
					service.setCharacteristic(Characteristic.CurrentDoorState, asOperationState(state));
				})
				.asCallback(callback)
				.delay(PULSE_MS)
				.finally(function () {
					// Release whether or not the pulse succeeded.
					self.release();
				})
				.delay(doorOpensInSeconds * 1000)
				.catch(function (err) {
					self.log.error(err);
				})
				.finally(function () {
					self.isOperating = false;
					self.log.debug("Finished operation");
					if (doorSensor) {
						doorSensor.reset();
					} else if (pulsed) {
						// No sensor: assume the door reached the requested state.
						service.setCharacteristic(Characteristic.CurrentDoorState, asDoorState(state));
					}
					self.refresh();
				});
		});
		this.refresh();
	}

	// Switch the relay off, retrying, and log loudly if it can't be done.
	release(): void {
		for (var attempt = 1; attempt <= RELEASE_ATTEMPTS; attempt++) {
			try {
				this.writeSync(GPIOState.Off);
				return;
			} catch (err) {
				this.log.error("Failed to release relay (attempt " + attempt + " of " + RELEASE_ATTEMPTS + "): " + err);
			}
		}
		this.log.error("RELAY MAY BE STUCK ON: could not release it after " + RELEASE_ATTEMPTS + " attempts");
	};

	refresh(): void {
		if (this.isOperating) return;
		this.service.getCharacteristic(Characteristic.TargetDoorState)
			.setValue(getCurrentDoorState(this.service) == Characteristic.CurrentDoorState.OPEN ?
				Characteristic.TargetDoorState.OPEN :
				Characteristic.TargetDoorState.CLOSED);
	};
}
