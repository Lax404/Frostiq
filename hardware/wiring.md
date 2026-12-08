# Hardware and wiring

## Bill of materials

| Part | Required for | Notes |
| --- | --- | --- |
| ESP32 DevKit | Sensor reporting | Connects to the local Wi-Fi network |
| DHT22 | Temperature and humidity | Sensor data pin uses GPIO 4 |
| 10 kΩ resistor | DHT22 data line | Pull-up between data and 3.3 V |
| Magnetic reed switch | Door state | Switch between GPIO 27 and GND |
| AI Thinker ESP32-CAM | Optional shelf photos | Runs as a separate Wi-Fi node |
| USB power supply/cable | Each board | Use a supply suitable for the board |

No energy meter is included in the current sensor sketch. Energy remains unavailable unless a real, calibrated meter is integrated and its cumulative kWh value is sent to the API.

## ESP32 DevKit sensor wiring

| Sensor | ESP32 pin |
| --- | --- |
| DHT22 VCC | 3.3 V |
| DHT22 GND | GND |
| DHT22 DATA | GPIO 4 |
| 10 kΩ pull-up | Between DHT22 DATA and 3.3 V |
| Reed switch contact 1 | GPIO 27 |
| Reed switch contact 2 | GND |

The firmware uses `INPUT_PULLUP` and treats a LOW reading as an open fridge door. Mount and choose the reed contact so the GPIO is HIGH when the door is shut and LOW when it opens. If your switch behaves oppositely, invert the `doorOpen` expression in the sketch.

## ESP32-CAM

The camera sketch uses the AI Thinker ESP32-CAM pin map. Select the matching board in Arduino IDE, connect the programmer/USB-serial adapter according to the board manufacturer's instructions, and provide stable power during camera operation. The camera reports a low-resolution JPEG every five minutes.

## Network and credentials

Both boards and the server computer must be on the same reachable LAN. In each ignored `device_config.h` file:

- Set `FROSTIQ_WIFI_SSID` and `FROSTIQ_WIFI_PASSWORD`.
- Set the server URL to the computer's LAN IPv4 address, not `localhost`.
- Set `FROSTIQ_DEVICE_KEY` to the same random key configured in the server's `.env`.

Keep `device_config.h` and `.env` private. The tracked `*.example.h` files contain placeholders only.

Windows Firewall may ask to allow Node.js network access. Allow it only on a trusted private network.
