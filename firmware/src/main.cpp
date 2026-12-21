#include <Arduino.h>
#include <ArduinoJson.h>
#include <math.h>
#include "config.h"
#include "sensors.h"
#include "calibration.h"
#include "buffer.h"
#include "mqtt_client.h"

// ============================================================================
// Global Subsystems & Inter-Task Communication
// ============================================================================
static SensorManager      gSensors;
static OfflineRingBuffer  gOfflineBuffer;
static AirQualityMqttClient gMqtt(gOfflineBuffer);

static QueueHandle_t      gTelemetryQueue = nullptr;
static volatile uint32_t  gSampleIntervalMs = SAMPLE_INTERVAL_MS;
static volatile bool      gCalibrateRequested = false;
static volatile bool      gCalAckPending = false;
static volatile bool      gCalAckOk = false;
static volatile bool      gRemoteAlarmActive = false;
static String             gPendingCalCmdId;

static void setLocalAlarm(bool ledOn, bool buzzerOn) {
    digitalWrite(PIN_ALERT_LED, ledOn ? HIGH : LOW);
    digitalWrite(PIN_ALERT_BUZZER, buzzerOn ? HIGH : LOW);
}

static float round1(float v) {
    return roundf(v * 10.0f) / 10.0f;
}

// ============================================================================
// FreeRTOS Task 1 (Core 0): Sensor Polling, Filtering & Acquisition
// ============================================================================
static void SensorTask(void* pvParameters) {
    (void)pvParameters;
    uint32_t lastSampleMs = 0;

    Serial.println("[TASK] SensorTask started on Core 0");

    for (;;) {
        // Non-blocking poll for SDS011 UART frames, MQ-7 heater cycle, and 24h burn-in timer
        gSensors.poll();

        // Execute deferred clean-air R0 calibration safely on Core 0 (owns I2C bus)
        if (gCalibrateRequested) {
            gCalibrateRequested = false;
            gCalAckOk = gSensors.calibrateMq135CleanAir();
            gCalAckPending = true;
        }

        uint32_t now = millis();
        if (now - lastSampleMs >= gSampleIntervalMs) {
            lastSampleMs = now;

            SensorReading reading = gSensors.readAll();
            applyCalibrationOffsets(reading);

            Serial.printf(
                "[SENSOR] PM2.5=%.1f ug/m3 | PM10=%.1f ug/m3 | CO2=%.0f ppm | CO=%.2f mg/m3 | "
                "Temp=%.1f C | RH=%.1f%% | AQI=%d | Valid(PM=%d DHT=%d MQ135=%d MQ7=%d)\n",
                reading.pm25, reading.pm10, reading.co2, reading.co,
                reading.temp, reading.humidity, reading.aqi,
                reading.validPm, reading.validDht, reading.validMq135, reading.validMq7
            );

            // Push reading to NetworkTask (overwrite oldest if queue full)
            if (xQueueSend(gTelemetryQueue, &reading, 0) != pdTRUE) {
                SensorReading dropped{};
                xQueueReceive(gTelemetryQueue, &dropped, 0);
                xQueueSend(gTelemetryQueue, &reading, 0);
            }

            // Local offline fail-safe: activate Red LED if PM2.5 > 250 while remote alarm isn't set
            if (!gRemoteAlarmActive) {
                setLocalAlarm(reading.pm25 > LOCAL_CRITICAL_PM25, false);
            }
        }

        vTaskDelay(pdMS_TO_TICKS(50));
    }
}

// ============================================================================
// FreeRTOS Task 2 (Core 1): WiFi, TLS MQTT, JSON Serialization & Offline Buffer
// ============================================================================
static void NetworkTask(void* pvParameters) {
    (void)pvParameters;
    Serial.println("[TASK] NetworkTask started on Core 1");

    SensorReading reading{};
    char jsonPayload[RINGBUF_RECORD_SIZE];

    for (;;) {
        // Maintain WiFi, NTP, TLS MQTT, heartbeat, and LittleFS offline buffer drain
        gMqtt.loop();

        // Send deferred calibration ACK safely from Core 1 (owns MQTT client)
        if (gCalAckPending) {
            gCalAckPending = false;
            bool ok = gCalAckOk;
            gMqtt.publishAck(gPendingCalCmdId, ok ? "ok" : "error",
                             ok ? "mq135_r0_calibrated" : "ads1115_read_failed");
        }

        // Drain any newly captured sensor reading from SensorTask
        if (xQueueReceive(gTelemetryQueue, &reading, pdMS_TO_TICKS(50)) == pdTRUE) {
            JsonDocument doc;
            doc["device_id"] = DEVICE_ID;
            doc["location"]  = DEVICE_LOCATION;
            doc["pm25"]      = round1(reading.pm25);
            doc["pm10"]      = round1(reading.pm10);
            doc["co2"]       = static_cast<int>(lroundf(reading.co2));
            doc["co"]        = round1(reading.co);
            doc["temp"]      = round1(reading.temp);
            doc["humidity"]  = round1(reading.humidity);
            doc["aqi"]       = reading.aqi;
            doc["timestamp"] = AirQualityMqttClient::getIsoTimestamp();

            size_t len = serializeJson(doc, jsonPayload, sizeof(jsonPayload));
            if (len > 0 && len < sizeof(jsonPayload)) {
                Serial.printf("[PAYLOAD] %s\n", jsonPayload);
                gMqtt.publishTelemetry(jsonPayload);
            } else {
                Serial.println("[PAYLOAD][ERROR] JSON serialization overflow");
            }
        }

        vTaskDelay(pdMS_TO_TICKS(20));
    }
}

// ============================================================================
// Remote MQTT Command Dispatcher (aqi/devices/AQ-001/cmd)
// ============================================================================
static void handleRemoteCommand(const String& cmdId, const String& cmd, JsonDocument& doc) {
    if (cmd == "reboot") {
        gMqtt.publishAck(cmdId, "ok", "rebooting");
        delay(500);
        ESP.restart();
    } else if (cmd == "calibrate") {
        gPendingCalCmdId = cmdId;
        gCalibrateRequested = true;
    } else if (cmd == "set_interval") {
        uint32_t intervalSec = doc["interval_sec"] | 5;
        intervalSec = constrain(intervalSec, 2UL, 60UL);
        gSampleIntervalMs = intervalSec * 1000UL;
        gMqtt.publishAck(cmdId, "ok", "interval_updated");
        Serial.printf("[CMD] Sample interval updated to %lu s\n", static_cast<unsigned long>(intervalSec));
    } else if (cmd == "ota_update") {
        gMqtt.publishAck(cmdId, "accepted", "ota_hook_ready");
    } else if (cmd == "alarm") {
        String state = doc["state"] | "off";
        String severity = doc["severity"] | "warning";
        if (state == "on") {
            gRemoteAlarmActive = true;
            setLocalAlarm(true, severity == "critical");
            gMqtt.publishAck(cmdId, "ok", severity == "critical" ? "alarm_led_buzzer_on" : "alarm_led_on");
        } else {
            gRemoteAlarmActive = false;
            setLocalAlarm(false, false);
            gMqtt.publishAck(cmdId, "ok", "alarm_off");
        }
    } else {
        gMqtt.publishAck(cmdId, "error", "unknown_command");
    }
}

// ============================================================================
// Arduino Entry Points
// ============================================================================
void setup() {
    Serial.begin(115200);
    delay(500);
    Serial.println("\n========================================================");
    Serial.printf("  IoT Air Quality Node | Device=%s | FW=%s\n", DEVICE_ID, FW_VERSION);
    Serial.println("========================================================");

    gOfflineBuffer.begin();
    pinMode(PIN_ALERT_LED, OUTPUT);
    pinMode(PIN_ALERT_BUZZER, OUTPUT);
    setLocalAlarm(false, false);
    gSensors.begin();
    gMqtt.onCommand(handleRemoteCommand);
    gMqtt.begin();

    gTelemetryQueue = xQueueCreate(8, sizeof(SensorReading));
    if (!gTelemetryQueue) {
        Serial.println("[FATAL] Failed to create FreeRTOS telemetry queue");
        ESP.restart();
    }

    // Core 0: Deterministic sensor acquisition & filtering
    xTaskCreatePinnedToCore(
        SensorTask,
        "SensorTask",
        4096,
        nullptr,
        2,
        nullptr,
        0
    );

    // Core 1: WiFi + TLS MQTT + LittleFS buffer drain (needs larger stack for TLS)
    xTaskCreatePinnedToCore(
        NetworkTask,
        "NetworkTask",
        8192,
        nullptr,
        1,
        nullptr,
        1
    );
}

void loop() {
    // All work is handled by FreeRTOS SensorTask (Core 0) and NetworkTask (Core 1)
    vTaskDelay(pdMS_TO_TICKS(1000));
}
