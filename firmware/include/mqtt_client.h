#pragma once

#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <MQTT.h>
#include <ArduinoJson.h>
#include <time.h>
#include <functional>
#include "config.h"
#include "buffer.h"

using CommandCallback = std::function<void(const String& cmdId, const String& cmd, JsonDocument& doc)>;

class AirQualityMqttClient {
public:
    AirQualityMqttClient(OfflineRingBuffer& ringBuffer)
        : _buffer(ringBuffer),
          _mqtt(1024),
          _lastWifiAttemptMs(0),
          _lastMqttAttemptMs(0),
          _lastHeartbeatMs(0),
          _ntpInitialized(false),
          _cmdCallback(nullptr) {}

    void onCommand(CommandCallback cb) {
        _cmdCallback = cb;
    }

    void begin() {
        WiFi.mode(WIFI_STA);
        WiFi.setAutoReconnect(true);
        WiFi.persistent(false);

        _net.setCACert(MQTT_ROOT_CA);
        _net.setTimeout(10); // 10s TLS socket timeout

        _mqtt.begin(MQTT_BROKER_HOST, MQTT_BROKER_PORT, _net);
        _mqtt.setOptions(30, true, 5000); // 30s keepalive, cleanSession, 5s timeout

        // Bind incoming MQTT command handler
        _mqtt.onMessage([this](String& topic, String& payload) {
            this->handleIncomingMessage(topic, payload);
        });

        connectWiFi();
    }

    // Call continuously in NetworkTask
    void loop() {
        uint32_t now = millis();

        // 1. Maintain WiFi connection
        if (WiFi.status() != WL_CONNECTED) {
            if (now - _lastWifiAttemptMs >= 5000UL) {
                connectWiFi();
            }
            return;
        }

        // 2. Sync NTP UTC clock once WiFi is connected
        if (!_ntpInitialized) {
            configTime(0, 0, NTP_SERVER_1, NTP_SERVER_2);
            _ntpInitialized = true;
            Serial.println("[NET] NTP UTC sync requested");
        }

        // 3. Maintain TLS MQTT connection
        if (!_mqtt.connected()) {
            if (now - _lastMqttAttemptMs >= 5000UL) {
                connectMqtt();
            }
            return;
        }

        _mqtt.loop();

        // 4. Drain offline LittleFS ring buffer in FIFO chronological order
        drainOfflineBuffer();

        // 5. Periodic online heartbeat
        if (now - _lastHeartbeatMs >= HEARTBEAT_INTERVAL_MS) {
            publishStatusOnline();
            _lastHeartbeatMs = now;
        }
    }

    bool isConnected() {
        return (WiFi.status() == WL_CONNECTED) && _mqtt.connected();
    }

    // Publish telemetry JSON; falls back to LittleFS ring buffer if offline
    bool publishTelemetry(const char* jsonPayload) {
        if (isConnected()) {
            bool ok = _mqtt.publish(MQTT_TOPIC_DATA, jsonPayload, false, MQTT_QOS);
            if (ok) {
                Serial.printf("[MQTT] Published QoS %d -> %s\n", MQTT_QOS, MQTT_TOPIC_DATA);
                return true;
            }
            Serial.println("[MQTT][WARN] Publish failed — buffering to LittleFS");
        } else {
            Serial.println("[MQTT][OFFLINE] Buffering telemetry to LittleFS");
        }

        if (_buffer.push(jsonPayload)) {
            Serial.printf("[BUFFER] Stored offline record (total buffered: %lu)\n",
                          static_cast<unsigned long>(_buffer.size()));
        } else {
            Serial.println("[BUFFER][ERROR] Failed to write offline record!");
        }
        return false;
    }

    bool publishAck(const String& cmdId, const char* status, const char* detail = nullptr) {
        if (!isConnected()) return false;

        JsonDocument doc;
        doc["cmd_id"]     = cmdId;
        doc["device_id"]  = DEVICE_ID;
        doc["status"]     = status;
        doc["fw_version"] = FW_VERSION;
        if (detail) doc["detail"] = detail;
        doc["timestamp"]  = getIsoTimestamp();

        char out[256];
        serializeJson(doc, out, sizeof(out));
        return _mqtt.publish(MQTT_TOPIC_ACK, out, false, MQTT_QOS);
    }

    static String getIsoTimestamp() {
        struct tm timeinfo;
        if (getLocalTime(&timeinfo, 50)) {
            char buf[25];
            strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%SZ", &timeinfo);
            return String(buf);
        }
        // Fallback before NTP locks (indicates unsynced epoch)
        return String("1970-01-01T00:00:00Z");
    }

private:
    OfflineRingBuffer& _buffer;
    WiFiClientSecure _net;
    MQTTClient _mqtt;

    uint32_t _lastWifiAttemptMs;
    uint32_t _lastMqttAttemptMs;
    uint32_t _lastHeartbeatMs;
    bool _ntpInitialized;
    CommandCallback _cmdCallback;

    void connectWiFi() {
        _lastWifiAttemptMs = millis();
        Serial.printf("[WIFI] Connecting to %s ...\n", WIFI_SSID);
        WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
    }

    void connectMqtt() {
        _lastMqttAttemptMs = millis();
        Serial.printf("[MQTT] Connecting TLS %s:%d as %s ...\n",
                      MQTT_BROKER_HOST, MQTT_BROKER_PORT, DEVICE_ID);

        // Configure Last Will & Testament (LWT) -> retained offline status (QoS 1)
        String lwtPayload = String("{\"device_id\":\"") + DEVICE_ID + "\",\"status\":\"offline\"}";
        _mqtt.setWill(MQTT_TOPIC_STATUS, lwtPayload.c_str(), true, MQTT_QOS);

        if (_mqtt.connect(DEVICE_ID, MQTT_USERNAME, MQTT_PASSWORD)) {
            Serial.println("[MQTT] Connected over TLS 8883!");
            _mqtt.subscribe(MQTT_TOPIC_CMD, MQTT_QOS);
            Serial.printf("[MQTT] Subscribed QoS %d -> %s\n", MQTT_QOS, MQTT_TOPIC_CMD);
            publishStatusOnline();
            _lastHeartbeatMs = millis();
        } else {
            Serial.printf("[MQTT][ERROR] Connect failed (lastError=%d)\n", _mqtt.lastError());
        }
    }

    void publishStatusOnline() {
        JsonDocument doc;
        doc["device_id"]  = DEVICE_ID;
        doc["status"]     = "online";
        doc["fw_version"] = FW_VERSION;
        doc["rssi"]       = WiFi.RSSI();
        doc["uptime_sec"] = millis() / 1000UL;
        doc["timestamp"]  = getIsoTimestamp();

        char out[256];
        serializeJson(doc, out, sizeof(out));
        _mqtt.publish(MQTT_TOPIC_STATUS, out, true, MQTT_QOS);
    }

    void drainOfflineBuffer() {
        uint32_t pending = _buffer.size();
        if (pending == 0 || !isConnected()) return;

        char record[RINGBUF_RECORD_SIZE];
        uint8_t sent = 0;
        while (sent < RINGBUF_DRAIN_BATCH && _buffer.peek(record, sizeof(record))) {
            if (_mqtt.publish(MQTT_TOPIC_DATA, record, false, MQTT_QOS)) {
                _buffer.pop();
                sent++;
            } else {
                // Stop draining on publish error; record remains intact
                break;
            }
        }
        if (sent > 0) {
            Serial.printf("[BUFFER] Drained %u offline records (remaining: %lu)\n",
                          sent, static_cast<unsigned long>(_buffer.size()));
        }
    }

    void handleIncomingMessage(String& topic, String& payload) {
        Serial.printf("[MQTT] CMD received on %s: %s\n", topic.c_str(), payload.c_str());
        if (topic != MQTT_TOPIC_CMD) return;

        JsonDocument doc;
        DeserializationError err = deserializeJson(doc, payload);
        if (err) {
            Serial.printf("[MQTT][WARN] Invalid command JSON: %s\n", err.c_str());
            return;
        }

        String cmdId = doc["cmd_id"] | "unknown";
        String cmd   = doc["cmd"] | "";
        if (_cmdCallback) {
            _cmdCallback(cmdId, cmd, doc);
        }
    }
};
