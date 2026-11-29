/**
 * Created by kraig on 7/2/16.
 */

import util = require("util");
import Promise = require("bluebird");
import onoff = require("onoff");
import Gpio = onoff.Gpio;

var gpioReadAsync = Promise.promisify(Gpio.prototype.read);
var gpioWriteAsync = Promise.promisify(Gpio.prototype.write);

// Logical relay states. The physical level is set by the port's activeLow option.
export enum GPIOState {
	Off = 0,
	On = 1,
}

export type GPIODirection =
	'in' |
	'out' |
	'high' |
	'low';

export type GPIOEdge =
	'none' |
	'rising' |
	'falling' |
	'both';

export interface GPIOOptions {
	activeLow?: boolean;
	debounceTimeout?: number;
}

export class GPIOPort extends Gpio {

	// Pins are deliberately never unexported. On the Pi, releasing a pin turns it
	// back into an input, which lets a relay board float or switch on.
	constructor(gpio: number, direction: GPIODirection, edge?: GPIOEdge, options?: GPIOOptions) {
		super(gpio, direction, edge, options);
	};

	// Majority vote over several reads, to ride out a noisy line.
	getState(samples?: number): number {
		samples = samples || 5;
		var highCount = 0;
		for (var i = 0; i < samples; i++) {
			highCount += this.readSync();
		}
		return highCount * 2 > samples ? 1 : 0;
	};

	readAsync(): Promise<number> {
		return gpioReadAsync.call(this);
	}

	writeAsync(state: GPIOState): Promise<any> {
		return gpioWriteAsync.call(this, state);
	}
}
