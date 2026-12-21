#pragma once

#include <Arduino.h>
#include <LittleFS.h>
#include "config.h"

// ============================================================================
// Persistent LittleFS Ring Buffer (Zero Data Loss During WiFi/MQTT Outages)
// Fixed-slot binary storage so flash usage is strictly bounded (128 KB max).
// ============================================================================
class OfflineRingBuffer {
public:
    OfflineRingBuffer() : _ready(false), _mutex(nullptr) {
        _meta = { MAGIC, 0, 0, 0 };
    }

    bool begin() {
        _mutex = xSemaphoreCreateMutex();
        if (!LittleFS.begin(true)) {
            Serial.println("[BUFFER][ERROR] Failed to mount LittleFS!");
            return false;
        }
        _ready = true;
        loadMeta();

        // Ensure data file exists
        if (!LittleFS.exists(RINGBUF_DATA_PATH)) {
            File f = LittleFS.open(RINGBUF_DATA_PATH, FILE_WRITE);
            if (f) f.close();
        }

        Serial.printf("[BUFFER] LittleFS ready -> buffered=%lu / capacity=%d\n",
                      static_cast<unsigned long>(_meta.count), RINGBUF_CAPACITY);
        return true;
    }

    // Append JSON payload; overwrites oldest slot if buffer is full
    bool push(const char* payload) {
        if (!_ready || !payload) return false;
        if (xSemaphoreTake(_mutex, pdMS_TO_TICKS(500)) != pdTRUE) return false;

        char slot[RINGBUF_RECORD_SIZE];
        memset(slot, 0, sizeof(slot));
        strncpy(slot, payload, RINGBUF_RECORD_SIZE - 1);

        File f = LittleFS.open(RINGBUF_DATA_PATH, "r+");
        if (!f) {
            f = LittleFS.open(RINGBUF_DATA_PATH, FILE_WRITE);
        }
        if (!f) {
            xSemaphoreGive(_mutex);
            return false;
        }

        size_t offset = static_cast<size_t>(_meta.head) * RINGBUF_RECORD_SIZE;
        f.seek(offset, SeekSet);
        size_t written = f.write(reinterpret_cast<const uint8_t*>(slot), RINGBUF_RECORD_SIZE);
        f.close();

        if (written != RINGBUF_RECORD_SIZE) {
            xSemaphoreGive(_mutex);
            return false;
        }

        _meta.head = (_meta.head + 1) % RINGBUF_CAPACITY;
        if (_meta.count < RINGBUF_CAPACITY) {
            _meta.count++;
        } else {
            // Ring full: advance tail to discard oldest record
            _meta.tail = (_meta.tail + 1) % RINGBUF_CAPACITY;
        }
        saveMeta();

        xSemaphoreGive(_mutex);
        return true;
    }

    // Read oldest record without removing (safe if MQTT publish fails mid-drain)
    bool peek(char* outBuf, size_t maxLen) {
        if (!_ready || !outBuf || maxLen == 0) return false;
        if (xSemaphoreTake(_mutex, pdMS_TO_TICKS(500)) != pdTRUE) return false;

        if (_meta.count == 0) {
            xSemaphoreGive(_mutex);
            return false;
        }

        File f = LittleFS.open(RINGBUF_DATA_PATH, FILE_READ);
        if (!f) {
            xSemaphoreGive(_mutex);
            return false;
        }

        char slot[RINGBUF_RECORD_SIZE];
        size_t offset = static_cast<size_t>(_meta.tail) * RINGBUF_RECORD_SIZE;
        f.seek(offset, SeekSet);
        size_t bytesRead = f.read(reinterpret_cast<uint8_t*>(slot), RINGBUF_RECORD_SIZE);
        f.close();

        if (bytesRead != RINGBUF_RECORD_SIZE) {
            xSemaphoreGive(_mutex);
            return false;
        }

        slot[RINGBUF_RECORD_SIZE - 1] = '\0';
        strncpy(outBuf, slot, maxLen - 1);
        outBuf[maxLen - 1] = '\0';

        xSemaphoreGive(_mutex);
        return true;
    }

    // Remove oldest record after successful MQTT publish
    bool pop() {
        if (!_ready) return false;
        if (xSemaphoreTake(_mutex, pdMS_TO_TICKS(500)) != pdTRUE) return false;

        if (_meta.count > 0) {
            _meta.tail = (_meta.tail + 1) % RINGBUF_CAPACITY;
            _meta.count--;
            saveMeta();
        }

        xSemaphoreGive(_mutex);
        return true;
    }

    uint32_t size() {
        if (!_ready) return 0;
        if (xSemaphoreTake(_mutex, pdMS_TO_TICKS(200)) != pdTRUE) return 0;
        uint32_t c = _meta.count;
        xSemaphoreGive(_mutex);
        return c;
    }

private:
    static constexpr uint32_t MAGIC = 0xA0B1C2D3;

    struct Meta {
        uint32_t magic;
        uint32_t head;
        uint32_t tail;
        uint32_t count;
    };

    bool _ready;
    SemaphoreHandle_t _mutex;
    Meta _meta;

    void loadMeta() {
        if (!LittleFS.exists(RINGBUF_META_PATH)) {
            saveMeta();
            return;
        }
        File f = LittleFS.open(RINGBUF_META_PATH, FILE_READ);
        if (!f) return;
        Meta loaded{};
        if (f.read(reinterpret_cast<uint8_t*>(&loaded), sizeof(Meta)) == sizeof(Meta) &&
            loaded.magic == MAGIC &&
            loaded.head < RINGBUF_CAPACITY &&
            loaded.tail < RINGBUF_CAPACITY &&
            loaded.count <= RINGBUF_CAPACITY) {
            _meta = loaded;
        } else {
            _meta = { MAGIC, 0, 0, 0 };
            saveMeta();
        }
        f.close();
    }

    void saveMeta() {
        File f = LittleFS.open(RINGBUF_META_PATH, FILE_WRITE);
        if (!f) return;
        f.write(reinterpret_cast<const uint8_t*>(&_meta), sizeof(Meta));
        f.close();
    }
};
