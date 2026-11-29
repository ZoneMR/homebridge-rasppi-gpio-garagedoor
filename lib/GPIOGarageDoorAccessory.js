/**
 * Created by kraig on 7/2/16.
 */
"use strict";
const DoorStateExtension_1 = require("./DoorStateExtension");
const Runtime_1 = require("./Runtime");
const DoorSensorPort_1 = require("./DoorSensorPort");
const SwitchPort_1 = require("./SwitchPort");
var Accessory, Service, Characteristic, uuid;
class GPIOGarageDoorAccessory {
    constructor(log, config, api) {
        var name = config["name"];
        var id = uuid.generate('gpio-garagedoor.' + (config['id'] || name));
        Accessory.call(this, name, id);
        this.uuid_base = id;
        this.name = name;
        this.log = log;
        var garageDoorOpener = this.addService(Service.GarageDoorOpener);
        var doorSensorPin = config["doorSensorPin"];
        log("Door Sensor Pin: " + doorSensorPin);
        if (doorSensorPin) {
            var isNCSensor = config['isNCSensor'] == true;
            log("Is NC Sensor: " + isNCSensor);
            this.doorSensor = new DoorSensorPort_1.DoorSensorPort(doorSensorPin, garageDoorOpener, log, isNCSensor);
        }
        var doorSwitchPin = config["doorSwitchPin"];
        log("Door Switch Pin: " + doorSwitchPin);
        var doorOpensInSeconds = config["doorOpensInSeconds"];
        log("Door Opens (in seconds): " + doorOpensInSeconds);
        // Most relay boards switch on when the input is LOW, so that is the default.
        // Accept "false" as well as false, as other options in config.json are often strings.
        var relayActiveLow = !(config["relayActiveLow"] === false || config["relayActiveLow"] === "false");
        log("Relay Active Low: " + relayActiveLow);
        if (doorSwitchPin) {
            this.doorSwitch = new SwitchPort_1.SwitchPort(doorSwitchPin, garageDoorOpener, log, this.doorSensor, doorOpensInSeconds, relayActiveLow, api);
        }
        garageDoorOpener.getCharacteristic(Characteristic.CurrentDoorState)
            .on('change', function (change) {
            log("Garage Door state changed to " + DoorStateExtension_1.getCurrentDoorStateDescription(change.newValue));
        });
        this.getService(Service.AccessoryInformation)
            .setCharacteristic(Characteristic.Model, "GPIO Garage Door");
    }
    static init(exportTypes) {
        Accessory = exportTypes.Accessory;
        Service = exportTypes.Service;
        Characteristic = exportTypes.Characteristic;
        uuid = exportTypes.uuid;
        Runtime_1.changeBase(GPIOGarageDoorAccessory, Accessory);
    }
    getServices() {
        return this.services;
    }
    ;
}
exports.GPIOGarageDoorAccessory = GPIOGarageDoorAccessory;
