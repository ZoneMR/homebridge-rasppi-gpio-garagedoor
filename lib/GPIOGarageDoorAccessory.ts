/**
 * Created by kraig on 7/2/16.
 */

import util = require("util");
import Promise = require("bluebird");
import GPIO = require("onoff");
import {getCurrentDoorStateDescription} from "./DoorStateExtension";
import {changeBase} from "./Runtime";
import {DoorSensorPort} from "./DoorSensorPort";
import {SwitchPort} from "./SwitchPort";

var Accessory, Service, Characteristic, uuid;

export class GPIOGarageDoorAccessory {
	private log;
	private name: string;
	private doorSensor: DoorSensorPort;
	private doorSwitch: SwitchPort;

	// Base class methods
	private addService: (any) => any;
	private getService: (any) => any;
	private services: any[];
	private uuid_base: string;

	static init(exportTypes) {
		Accessory = exportTypes.Accessory;
		Service = exportTypes.Service;
		Characteristic = exportTypes.Characteristic;
		uuid = exportTypes.uuid;

		changeBase(GPIOGarageDoorAccessory, Accessory);
	}

	constructor(log, config, api?) {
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
			this.doorSensor = new DoorSensorPort(doorSensorPin, garageDoorOpener, log, isNCSensor);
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
			this.doorSwitch = new SwitchPort(doorSwitchPin, garageDoorOpener, log, this.doorSensor, doorOpensInSeconds, relayActiveLow, api);
		}

		garageDoorOpener.getCharacteristic(Characteristic.CurrentDoorState)
			.on('change', function (change) {
				log("Garage Door state changed to " + getCurrentDoorStateDescription(change.newValue));
			});

		this.getService(Service.AccessoryInformation)
			.setCharacteristic(Characteristic.Model, "GPIO Garage Door");
	}

	getServices(): any {
		return this.services;
	};
}
