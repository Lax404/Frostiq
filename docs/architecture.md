# Architecture

Frostiq is a local-first web app. The browser and ESP32 devices communicate with a Node.js HTTP server on the same LAN.

```mermaid
flowchart LR
  Sensor["ESP32 DevKit<br/>DHT22 + reed switch"] -->|"POST /api/iot/telemetry<br/>every 15 seconds"| Server["Node.js HTTP server"]
  Camera["AI Thinker ESP32-CAM"] -->|"POST /api/iot/camera<br/>every 5 minutes"| Server
  Browser["HTML/CSS/JavaScript UI"] -->|"GET /api/dashboard<br/>every 10 seconds"| Server
  Server -->|"GET /api/iot/camera/latest.jpg"| Browser
  Server <-->|"read/write"| Inventory["data/fridge.json"]
  Server -->|"save latest photo"| Photo["data/latest-shelf.jpg"]
```

## Components

- `index.html`, `styles.css`, and `app.js` provide a static browser interface with no frontend build step.
- `server.js` serves the UI and JSON API using Node.js built-ins. `dotenv` loads local configuration.
- `firmware/esp32_sensor_node/` sends temperature, humidity, and door state with the shared `X-Frostiq-Key`.
- `firmware/esp32_cam_node/` uploads base64-encoded JPEG images with the same header.
- `data/fridge.example.json` is the tracked seed. The server copies it to the ignored `data/fridge.json` on first run.
- Camera images and real household inventory are local runtime data and should not be committed.

## Device status

The sensor is considered online for 90 seconds after its most recent telemetry. The camera is considered online for 11 minutes after its latest photo (the camera reports every five minutes). Camera uploads do not refresh the sensor heartbeat.

Device endpoints reject requests unless the matching `FROSTIQ_DEVICE_KEY` is configured in the server `.env` and firmware config headers.
