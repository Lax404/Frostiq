/*
  Frostiq sensor node (ESP32 DevKit)
  Wiring:
    DHT22 data -> GPIO 4 (use a 10k pull-up resistor)
    Reed-switch door sensor -> GPIO 27, other end -> GND
  Install in Arduino IDE:
    - ESP32 board package by Espressif
    - "DHT sensor library" by Adafruit
*/
#include <WiFi.h>
#include <HTTPClient.h>
#include <DHT.h>
#include "device_config.h"

const char* WIFI_SSID = FROSTIQ_WIFI_SSID;
const char* WIFI_PASSWORD = FROSTIQ_WIFI_PASSWORD;
const char* SERVER_URL = FROSTIQ_SERVER_URL;
const char* DEVICE_KEY = FROSTIQ_DEVICE_KEY;
const char* DEVICE_ID = "esp32-fridge-01";

constexpr uint8_t DHT_PIN = 4;
constexpr uint8_t DOOR_PIN = 27;
constexpr uint32_t REPORT_EVERY_MS = 15000;
DHT dht(DHT_PIN, DHT22);
unsigned long lastReport = 0;

void connectWiFi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  while (WiFi.status() != WL_CONNECTED) { delay(400); }
}

void publishTelemetry() {
  if (WiFi.status() != WL_CONNECTED) connectWiFi();
  float temperature = dht.readTemperature();
  float humidity = dht.readHumidity();
  if (isnan(temperature) || isnan(humidity)) return;

  // INPUT_PULLUP: LOW means the magnet is separated, i.e. door is open.
  bool doorOpen = digitalRead(DOOR_PIN) == LOW;
  String json = "{\"deviceId\":\"" + String(DEVICE_ID) + "\",\"temperature\":" +
    String(temperature, 1) + ",\"humidity\":" + String(humidity, 0) +
    ",\"doorOpen\":" + (doorOpen ? "true" : "false") + "}";

  HTTPClient http;
  http.begin(SERVER_URL);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Frostiq-Key", DEVICE_KEY);
  int status = http.POST(json);
  Serial.printf("Telemetry status: %d\n", status);
  http.end();
}

void setup() {
  Serial.begin(115200);
  pinMode(DOOR_PIN, INPUT_PULLUP);
  dht.begin();
  connectWiFi();
  publishTelemetry();
}

void loop() {
  if (millis() - lastReport >= REPORT_EVERY_MS) {
    lastReport = millis();
    publishTelemetry();
  }
}
