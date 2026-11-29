# homebridge-gpio-garagedoor
[RPi](https://www.raspberrypi.org) GPIO based Garage Door plugin for [Homebridge](https://github.com/nfarina/homebridge)

# Installation

1. Install homebridge using: npm install -g homebridge
2. Install this plugin from GitHub: `sudo npm install -g https://github.com/ZoneMR/homebridge-rasppi-gpio-garagedoor/archive/refs/heads/master.tar.gz`
   (use the tarball URL rather than `github:` – npm's global git installs can leave a link to a temporary folder)
3. Update your configuration file. See sample config.json snippet below. 

# Configuration

Configuration sample:

 ```
	"accessories": [
		{
			"accessory": "GPIOGarageDoor",
			"name": "Garage Door",
			"doorSwitchPin": 23,
			"doorSensorPin": 24,
			"isNCSensor": false,
			"relayActiveLow": true,
			"doorOpensInSeconds": 14
		}
	]
```

Fields: 

* "accessory": Must always be "GPIOGarageDoor" (required)
* "name": Can be anything (required)
* "doorSwitchPin": GPIO pin that is used to trigger the garage door switch (required)
* "doorSensorPin": GPIO pin that is used to detect the state of the garage door (optional; without it the door is assumed to reach the requested state after "doorOpensInSeconds")
* "isNCSensor": Specifies whether the door sensor is a Normally Closed (NC) type or Normally Open (NO) type (optional, default false NO). Sensor changes are debounced by 50 ms.
* "relayActiveLow": Whether the relay switches on when the GPIO pin is LOW, as most relay boards do (optional, default true). Set to false for a board that switches on when the pin is HIGH.
* "doorOpensInSeconds": Number of seconds for the garage door to open completely (required)

# Relay safety

* The relay pin starts at its "off" level as soon as the plugin loads, and is switched off again when Homebridge shuts down, even mid-pulse.
* Pins are never released (unexported): on a Raspberry Pi a released pin becomes an input with a weak pull-down, which can switch on a relay board that is active LOW.
* Before Homebridge starts, the pin is in its boot default state. To hold an active-low relay off from early boot, add a line like this to `/boot/config.txt` (replace 20,26 with your switch pins):

  ```
  gpio=20,26=op,dh
  ```

  For a board that switches on when HIGH, GPIO 9–27 already default to a pull-down, so they are off during boot.

# Development

The compiled `.js` files are committed so the plugin installs without a build. After editing the `.ts` sources, rebuild with TypeScript 1.8 (`npm run build`; it reports missing-typings errors but still emits), then run `npm test`. The test drives the compiled plugin with the real hap-nodejs and a fake GPIO layer that models physical pin levels.
