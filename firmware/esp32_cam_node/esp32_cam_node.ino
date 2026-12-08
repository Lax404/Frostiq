/*
  Frostiq ESP32-CAM node for the AI Thinker ESP32-CAM module.
  It posts a low-resolution shelf photo every five minutes.
  Change the Wi-Fi and SERVER_URL values before flashing.
*/
#include <WiFi.h>
#include <HTTPClient.h>
#include "esp_camera.h"
#include "mbedtls/base64.h"
#include "device_config.h"

const char* WIFI_SSID = FROSTIQ_WIFI_SSID;
const char* WIFI_PASSWORD = FROSTIQ_WIFI_PASSWORD;
const char* SERVER_URL = FROSTIQ_SERVER_URL;
const char* DEVICE_KEY = FROSTIQ_DEVICE_KEY;
constexpr uint32_t PHOTO_EVERY_MS = 300000;
unsigned long lastPhoto = 0;

// AI Thinker ESP32-CAM pin map
#define PWDN_GPIO_NUM 32
#define RESET_GPIO_NUM -1
#define XCLK_GPIO_NUM 0
#define SIOD_GPIO_NUM 26
#define SIOC_GPIO_NUM 27
#define Y9_GPIO_NUM 35
#define Y8_GPIO_NUM 34
#define Y7_GPIO_NUM 39
#define Y6_GPIO_NUM 36
#define Y5_GPIO_NUM 21
#define Y4_GPIO_NUM 19
#define Y3_GPIO_NUM 18
#define Y2_GPIO_NUM 5
#define VSYNC_GPIO_NUM 25
#define HREF_GPIO_NUM 23
#define PCLK_GPIO_NUM 22

void connectWiFi() { WiFi.mode(WIFI_STA); WiFi.begin(WIFI_SSID, WIFI_PASSWORD); while (WiFi.status() != WL_CONNECTED) delay(400); }
bool setupCamera() {
  camera_config_t c; c.ledc_channel=LEDC_CHANNEL_0;c.ledc_timer=LEDC_TIMER_0;c.pin_d0=Y2_GPIO_NUM;c.pin_d1=Y3_GPIO_NUM;c.pin_d2=Y4_GPIO_NUM;c.pin_d3=Y5_GPIO_NUM;c.pin_d4=Y6_GPIO_NUM;c.pin_d5=Y7_GPIO_NUM;c.pin_d6=Y8_GPIO_NUM;c.pin_d7=Y9_GPIO_NUM;c.pin_xclk=XCLK_GPIO_NUM;c.pin_pclk=PCLK_GPIO_NUM;c.pin_vsync=VSYNC_GPIO_NUM;c.pin_href=HREF_GPIO_NUM;c.pin_sccb_sda=SIOD_GPIO_NUM;c.pin_sccb_scl=SIOC_GPIO_NUM;c.pin_pwdn=PWDN_GPIO_NUM;c.pin_reset=RESET_GPIO_NUM;c.xclk_freq_hz=20000000;c.pixel_format=PIXFORMAT_JPEG;c.frame_size=FRAMESIZE_QVGA;c.jpeg_quality=16;c.fb_count=1;
  return esp_camera_init(&c)==ESP_OK;
}
void uploadShelfPhoto() {
  if (WiFi.status()!=WL_CONNECTED) connectWiFi();
  camera_fb_t* frame=esp_camera_fb_get(); if (!frame) return;
  size_t outputLength=0; mbedtls_base64_encode(nullptr,0,&outputLength,frame->buf,frame->len);
  char* encoded=(char*)malloc(outputLength+1); if(!encoded){esp_camera_fb_return(frame);return;}
  if(mbedtls_base64_encode((unsigned char*)encoded,outputLength+1,&outputLength,frame->buf,frame->len)!=0){free(encoded);esp_camera_fb_return(frame);return;}
  String payload="{\"imageBase64\":\""+String(encoded)+"\"}";
  free(encoded); esp_camera_fb_return(frame);
  HTTPClient http; http.begin(SERVER_URL); http.addHeader("Content-Type","application/json");http.addHeader("X-Frostiq-Key",DEVICE_KEY);
  int status=http.POST(payload); Serial.printf("Camera status: %d\n",status); http.end();
}
void setup(){Serial.begin(115200);connectWiFi();if(setupCamera())uploadShelfPhoto();}
void loop(){if(millis()-lastPhoto>=PHOTO_EVERY_MS){lastPhoto=millis();uploadShelfPhoto();}}
