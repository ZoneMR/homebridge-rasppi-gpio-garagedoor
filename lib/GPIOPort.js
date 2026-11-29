/**
 * Created by kraig on 7/2/16.
 */
"use strict";
const Promise = require("bluebird");
const onoff = require("onoff");
var Gpio = onoff.Gpio;
var gpioReadAsync = Promise.promisify(Gpio.prototype.read);
var gpioWriteAsync = Promise.promisify(Gpio.prototype.write);
// Logical relay states. The physical level is set by the port's activeLow option.
(function (GPIOState) {
    GPIOState[GPIOState["Off"] = 0] = "Off";
    GPIOState[GPIOState["On"] = 1] = "On";
})(exports.GPIOState || (exports.GPIOState = {}));
var GPIOState = exports.GPIOState;
class GPIOPort extends Gpio {
    // Pins are deliberately never unexported. On the Pi, releasing a pin turns it
    // back into an input, which lets a relay board float or switch on.
    constructor(gpio, direction, edge, options) {
        super(gpio, direction, edge, options);
    }
    ;
    // Majority vote over several reads, to ride out a noisy line.
    getState(samples) {
        samples = samples || 5;
        var highCount = 0;
        for (var i = 0; i < samples; i++) {
            highCount += this.readSync();
        }
        return highCount * 2 > samples ? 1 : 0;
    }
    ;
    readAsync() {
        return gpioReadAsync.call(this);
    }
    writeAsync(state) {
        return gpioWriteAsync.call(this, state);
    }
}
exports.GPIOPort = GPIOPort;
