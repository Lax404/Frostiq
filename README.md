# Frostiq — Smart Fridge Assistant

**A local-first fridge dashboard that helps households use food before it expires, with live readings from ESP32 hardware.**

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
![Node.js 18+](https://img.shields.io/badge/Node.js-18%2B-43853d.svg)
![Hardware: ESP32](https://img.shields.io/badge/Hardware-ESP32%20%7C%20ESP32--CAM-orange.svg)
![Status: MVP](https://img.shields.io/badge/Status-MVP-blue.svg)

Frostiq combines a browser-based food inventory with ESP32 sensor and camera nodes. The web app runs locally with Node.js; device readings are sent to the local server over your home network. No cloud account is required.

**Demo:** [View the Frostiq sample-data showcase](https://lax404.github.io/frostiq-smart-fridge-assistant/) — a static walkthrough; it does not display live device readings.

## Screenshots

These captures use the project's sample inventory. The ESP32 monitor shows its real waiting state because no hardware was connected during capture.

![Frostiq dashboard overview](assets/screenshots/dashboard.png)

![Food inventory](assets/screenshots/inventory.png)

![ESP32 monitor waiting for device data](assets/screenshots/esp32-monitor.png)

<details>
<summary>More app views</summary>

![Meal ideas ranked from the sample inventory](assets/screenshots/meal-ideas.png)

![Categorized shopping list](assets/screenshots/shopping-list.png)

![Estimated food, carbon, and value impact](assets/screenshots/impact.png)

</details>

## Features

- Track grocery name, quantity, category, storage location, expiry date, and estimated value.
- Sort food by expiry and mark items as used.
- View recipes ranked against the ingredients in the inventory.
- Maintain a categorized shopping list.
- Track estimated food, CO₂, and value savings when an item is marked used.
- View ESP32 temperature, humidity, door state, connection status, and report time.
- View the latest JPEG uploaded by an ESP32-CAM.
- Keep inventory and device data in a local JSON file.
- Automatically refresh the browser dashboard as devices report new data.

The camera integration displays uploaded shelf photos; it does not currently identify groceries automatically.

## How it works

```mermaid
flowchart LR
  Sensor["ESP32 DevKit<br/>DHT22 + door reed switch"] -->|"HTTP POST every 15 seconds"| Server["Node.js local server"]
  Camera["ESP32-CAM<br/>JPEG shelf photos"] -->|"HTTP POST every 5 minutes"| Server
  Browser["Browser dashboard<br/>polls every 10 seconds"] <-->|"JSON API + latest JPEG"| Server
  Server <-->|"local persistence"| Inventory["data/fridge.json<br/>(ignored runtime data)"]
```

See [docs/architecture.md](docs/architecture.md) for API and data-flow details.

## Requirements

### Software

- Node.js 18 or newer and npm.
- Git, if cloning the repository.
- Arduino IDE 2.x and Espressif's ESP32 board package to flash hardware.
- Adafruit DHT sensor library for the sensor sketch.

### Hardware

- ESP32 DevKit.
- DHT22 temperature/humidity sensor.
- Magnetic reed switch for the fridge door.
- Optional AI Thinker ESP32-CAM for shelf photos.
- Wi-Fi network shared by the boards and the computer running Frostiq.

Wiring and component details are in [hardware/wiring.md](hardware/wiring.md).

## Install and run the web app

From the project directory:

```powershell
npm ci
Copy-Item .env.example .env
```

Generate a device key:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Edit `.env` and set `FROSTIQ_DEVICE_KEY` to the generated value. Keep this value private. Then start the app:

```powershell
npm start
```

Open [http://localhost:4173](http://localhost:4173). For development with automatic server restarts, use `npm run dev`.

The server creates `data/fridge.json` from the tracked example on first run. That runtime file and uploaded camera image are ignored by Git.

The app is intended for a trusted private network. Inventory and camera-reading APIs do not require user login, so do not expose the server directly to the internet or an untrusted network.

## Connect ESP32 hardware

1. Start the server and make sure the computer and ESP32 boards are on the same Wi-Fi network.
2. Find the computer's LAN IPv4 address with `ipconfig`. The boards cannot use `localhost`.
3. Make local config headers from the examples:

   ```powershell
   Copy-Item firmware\esp32_sensor_node\device_config.example.h firmware\esp32_sensor_node\device_config.h
   Copy-Item firmware\esp32_cam_node\device_config.example.h firmware\esp32_cam_node\device_config.h
   ```

4. In both `device_config.h` files, set your Wi-Fi name/password, computer LAN IP in the endpoint URL, and the same device key as `.env`.
5. Flash `firmware/esp32_sensor_node/esp32_sensor_node.ino` to the DevKit. Install the Adafruit DHT library and wire the DHT22 to GPIO 4 and the reed switch to GPIO 27.
6. To send shelf photos, flash `firmware/esp32_cam_node/esp32_cam_node.ino` to an AI Thinker ESP32-CAM.
7. Open **ESP32 Monitor** in Frostiq. Sensor readings refresh automatically; camera photos appear after upload.

If Windows Firewall prompts for Node.js, allow access on your private network. More detail is in [hardware/wiring.md](hardware/wiring.md).

## Configuration

| Variable | Purpose | Example |
| --- | --- | --- |
| `PORT` | Local server port | `4173` |
| `FROSTIQ_DEVICE_KEY` | Shared secret required by ESP32 telemetry endpoints | Generate a private random value |

`.env.example` contains an empty device-key field so the example does not authorize requests with a known key. Generate a private key before connecting devices. Actual Wi-Fi credentials belong in the ignored firmware `device_config.h` files, not in the tracked examples. Energy is shown only if a real, calibrated meter reports a cumulative `energyKwh` value.

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/dashboard` | Dashboard data and device status |
| `GET` | `/api/iot/status` | Sensor and camera status |
| `POST` | `/api/iot/telemetry` | ESP32 sensor readings; requires `X-Frostiq-Key` |
| `POST` | `/api/iot/camera` | ESP32-CAM JPEG upload; requires `X-Frostiq-Key` |
| `GET` | `/api/iot/camera/latest.jpg` | Latest uploaded shelf photo |
| `GET`, `POST` | `/api/items` | List or add inventory items |
| `PATCH`, `DELETE` | `/api/items/:id` | Update or remove an item |
| `POST` | `/api/items/:id/consume` | Mark an item used and update impact |
| `GET` | `/api/recipes` | Recipe ideas |
| `GET`, `POST` | `/api/shopping-list` | List or add shopping items |
| `PATCH`, `DELETE` | `/api/shopping-list/:id` | Check or remove a shopping item |

## Repository structure

```text
.
├── .github/
│   ├── ISSUE_TEMPLATE/
│   │   └── bug_report.yml
│   └── workflows/
│       └── ci.yml
├── assets/
│   └── screenshots/
│       ├── README.md
│       ├── dashboard.png
│       ├── esp32-monitor.png
│       ├── impact.png
│       ├── inventory.png
│       ├── meal-ideas.png
│       └── shopping-list.png
├── data/
│   └── fridge.example.json
├── docs/
│   ├── architecture.md
│   └── index.html
├── firmware/
│   ├── esp32_cam_node/
│   │   ├── device_config.example.h
│   │   └── esp32_cam_node.ino
│   └── esp32_sensor_node/
│       ├── device_config.example.h
│       └── esp32_sensor_node.ino
├── hardware/
│   └── wiring.md
├── tests/
│   └── server.test.js
├── .env.example
├── .gitignore
├── app.js
├── CHANGELOG.md
├── CONTRIBUTING.md
├── index.html
├── LICENSE
├── package-lock.json
├── package.json
├── server.js
└── styles.css
```

## Development

Run the JavaScript syntax check and isolated server/API tests:

```powershell
npm run check
npm test
```

There is no Python component, so a `requirements.txt` is not needed. Dependency versions are recorded in `package-lock.json`.

## Roadmap

- Add optional, explicitly configured energy-meter integration.
- Add opt-in image recognition for shelf photos.
- Add export/import and backups for inventory data.
- Add accessible screenshots and a short demo recording.

## Contributing

Bug reports and small improvements are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening an issue or pull request.

## License

Released under the [MIT License](LICENSE).

## Author and contact

Maintained by [Lax404](https://github.com/Lax404). There is no public contact email; please use GitHub Issues for questions and bug reports.
