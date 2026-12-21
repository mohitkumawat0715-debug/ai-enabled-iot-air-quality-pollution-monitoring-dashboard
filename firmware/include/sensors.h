#pragma once

#include <Arduino.h>
#include <Wire.h>
#include <Preferences.h>
#include <DHT.h>
#include <Adafruit_ADS1X15.h>
#include <math.h>
#include "config.h"
#include "filter.h"

struct SensorReading {
    float pm25;        // ug/m3
    float pm10;        // ug/m3
    float co2;         // ppm (CO2-eq)
    float co;          // mg/m3 (CPCB unit)
    float temp;        // Celsius
    float humidity;    // %RH
    int aqi;           // CPCB NAQI (0-500)
    bool validPm;
    bool validDht;
    bool validMq135;
    bool validMq7;
    bool mq135Calibrated;
};

class SensorManager {
public:
    SensorManager()
        : _sdsSerial(2),
          _dht(PIN_DHT22_DATA, DHT22),
          _adsReady(false),
          _mq135R0(MQ135_DEFAULT_R0_KOHM),
          _mq7R0(MQ7_DEFAULT_R0_KOHM),
          _burnInSec(0),
          _mq135Calibrated(false),
          _lastBurnInSaveMs(0),
          _lastBurnInTickMs(0),
          _lastPm25(0.0f),
          _lastPm10(0.0f),
          _hasPmFrame(false),
          _lastTemp(25.0f),
          _lastHum(50.0f),
          _hasDht(false),
          _lastCoMgM3(0.0f),
          _hasCo(false),
          _mq7InPurge(true),
          _mq7PhaseStartMs(0) {}

    bool begin() {
        // 1. Load MQ-135 24h burn-in & R0 calibration from NVS
        _prefs.begin("aq_cal", false);
        _mq135R0         = _prefs.getFloat("mq135_r0", MQ135_DEFAULT_R0_KOHM);
        _mq7R0           = _prefs.getFloat("mq7_r0", MQ7_DEFAULT_R0_KOHM);
        _burnInSec       = _prefs.getULong("burnin_sec", 0);
        _mq135Calibrated = _prefs.getBool("mq135_cal", false);
        _lastBurnInTickMs = millis();
        _lastBurnInSaveMs = millis();

        Serial.printf("[SENSORS] NVS Loaded -> MQ135 R0=%.2f kOhm, BurnIn=%lu/%lu h, Calibrated=%s\n",
                      _mq135R0, _burnInSec / 3600UL, MQ135_BURNIN_HOURS,
                      _mq135Calibrated ? "YES" : "NO");

        // 2. SDS011 on UART2 (GPIO 16 RX2, GPIO 17 TX2)
        _sdsSerial.begin(SDS011_BAUD, SERIAL_8N1, PIN_SDS011_RX, PIN_SDS011_TX);
        Serial.println("[SENSORS] SDS011 UART2 initialized (RX=16, TX=17, 9600 bps)");

        // 3. DHT22 on GPIO 4
        _dht.begin();
        Serial.println("[SENSORS] DHT22 initialized (GPIO 4)");

        // 4. ADS1115 16-bit ADC on I2C (SDA=21, SCL=22, addr=0x48)
        Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL);
        _adsReady = _ads.begin(ADS1115_I2C_ADDR, &Wire);
        if (_adsReady) {
            // GAIN_ONE = +/-4.096V (0.125 mV/bit), ideal for 0-3.33V divider output
            _ads.setGain(GAIN_ONE);
            Serial.println("[SENSORS] ADS1115 initialized at 0x48 (GAIN_ONE +/-4.096V)");
        } else {
            Serial.println("[SENSORS][ERROR] ADS1115 not detected at 0x48!");
        }

        // 5. MQ-7 Modular Heater PWM (GPIO 25: 60s @ 5V purge / 90s @ 1.4V sense)
#if ENABLE_MQ7
        ledcSetup(MQ7_PWM_CHANNEL, MQ7_PWM_FREQ_HZ, MQ7_PWM_RES_BITS);
        ledcAttachPin(PIN_MQ7_HEATER_PWM, MQ7_PWM_CHANNEL);
        _mq7InPurge = true;
        _mq7PhaseStartMs = millis();
        ledcWrite(MQ7_PWM_CHANNEL, MQ7_PURGE_DUTY);
        Serial.println("[SENSORS] MQ-7 heater cycle started (GPIO 25: 60s@5V purge / 90s@1.4V sense)");
#else
        Serial.println("[SENSORS] MQ-7 disabled (ENABLE_MQ7=0)");
#endif
        return _adsReady;
    }

    // Call frequently (e.g. every 50-100ms in SensorTask) to keep UART & MQ-7 cycle non-blocking
    void poll() {
        pollSds011();
#if ENABLE_MQ7
        updateMq7HeaterCycle();
#endif
        updateBurnInTimer();
    }

    // Perform full multi-sensor acquisition, filtering, compensation, and CPCB AQI calculation
    SensorReading readAll() {
        SensorReading out{};
        out.mq135Calibrated = _mq135Calibrated;

        // 1. DHT22 (Temp & Humidity)
        float rawTemp = _dht.readTemperature();
        float rawHum  = _dht.readHumidity();
        if (!isnan(rawTemp) && !isnan(rawHum) &&
            rawTemp >= -40.0f && rawTemp <= 80.0f &&
            rawHum >= 0.0f && rawHum <= 100.0f) {
            _lastTemp = _tempFilter.add(rawTemp);
            _lastHum  = _humFilter.add(rawHum);
            _hasDht   = true;
        }
        out.temp     = _lastTemp;
        out.humidity = _lastHum;
        out.validDht = _hasDht;

        // 2. SDS011 (PM2.5 & PM10 with >75% RH optical humidity compensation)
        if (_hasPmFrame) {
            float rhFactor = 1.0f;
            if (_hasDht && _lastHum > 75.0f) {
                rhFactor = 1.0f + 0.0048f * (_lastHum - 75.0f);
            }
            out.pm25    = _pm25Filter.add(_lastPm25 / rhFactor);
            out.pm10    = _pm10Filter.add(_lastPm10 / rhFactor);
            out.validPm = true;
        } else {
            out.pm25    = _pm25Filter.current();
            out.pm10    = _pm10Filter.current();
            out.validPm = false;
        }

        // 3. MQ-135 via ADS1115 A0 (with DHT22 Temp/RH compensation)
        if (_adsReady) {
            float vAo = readAdsVoltage(ADS_CH_MQ135);
            if (vAo > 0.05f && vAo < (SENSOR_SUPPLY_VOLTS - 0.05f)) {
                float rs = MQ135_RL_KOHM * ((SENSOR_SUPPLY_VOLTS / vAo) - 1.0f);
                float corr = mq135CorrectionFactor(out.temp, out.humidity);
                float rsCorrected = rs / corr;

                // Auto-calibrate R0 once 24h burn-in completes (if not yet calibrated)
                if (!_mq135Calibrated && _burnInSec >= (MQ135_BURNIN_HOURS * 3600UL) && millis() > MQ135_WARMUP_MS) {
                    calibrateMq135FromRs(rsCorrected);
                }

                float ratio = rsCorrected / _mq135R0;
                float co2Ppm = MQ135_CURVE_A * powf(ratio, MQ135_CURVE_B);
                co2Ppm = constrain(co2Ppm, 350.0f, 10000.0f);
                out.co2        = _co2Filter.add(co2Ppm);
                out.validMq135 = true;
            }
        }
        if (!out.validMq135) {
            out.co2 = _co2Filter.current();
        }

        // 4. MQ-7 via ADS1115 A1 (sampled at end of 90s 1.4V sense phase)
#if ENABLE_MQ7
        out.co       = _hasCo ? _coFilter.current() : 0.0f;
        out.validMq7 = _hasCo;
#else
        out.co       = 0.0f;
        out.validMq7 = false;
#endif

        // 5. CPCB NAQI Calculation (PM2.5, PM10, CO in mg/m3)
        out.aqi = CpcbAqi::calculate(out.pm25, out.pm10, out.co);
        out.mq135Calibrated = _mq135Calibrated;
        return out;
    }

    // Manual / remote clean-air R0 calibration (invoked via MQTT cmd: {"cmd":"calibrate"})
    bool calibrateMq135CleanAir() {
        if (!_adsReady) return false;
        float vAo = readAdsVoltage(ADS_CH_MQ135);
        if (vAo <= 0.05f || vAo >= (SENSOR_SUPPLY_VOLTS - 0.05f)) return false;

        float rs = MQ135_RL_KOHM * ((SENSOR_SUPPLY_VOLTS / vAo) - 1.0f);
        float corr = mq135CorrectionFactor(_lastTemp, _lastHum);
        calibrateMq135FromRs(rs / corr);
        return true;
    }

private:
    HardwareSerial _sdsSerial;
    DHT _dht;
    Adafruit_ADS1115 _ads;
    Preferences _prefs;

    bool _adsReady;
    float _mq135R0;
    float _mq7R0;
    uint32_t _burnInSec;
    bool _mq135Calibrated;
    uint32_t _lastBurnInSaveMs;
    uint32_t _lastBurnInTickMs;

    // SDS011 frame parser state (10-byte protocol: 0xAA 0xC0 PM2.5L PM2.5H PM10L PM10H ID1 ID2 CS 0xAB)
    uint8_t _sdsBuf[10];
    uint8_t _sdsIdx = 0;
    float _lastPm25;
    float _lastPm10;
    bool _hasPmFrame;

    // DHT22 last valid
    float _lastTemp;
    float _lastHum;
    bool _hasDht;

    // MQ-7 heater state machine
    float _lastCoMgM3;
    bool _hasCo;
    bool _mq7InPurge;
    uint32_t _mq7PhaseStartMs;

    // 5-sample median filters
    MedianFilter<MEDIAN_WINDOW_SIZE> _pm25Filter;
    MedianFilter<MEDIAN_WINDOW_SIZE> _pm10Filter;
    MedianFilter<MEDIAN_WINDOW_SIZE> _co2Filter;
    MedianFilter<MEDIAN_WINDOW_SIZE> _coFilter;
    MedianFilter<MEDIAN_WINDOW_SIZE> _tempFilter;
    MedianFilter<MEDIAN_WINDOW_SIZE> _humFilter;

    void pollSds011() {
        while (_sdsSerial.available() > 0) {
            uint8_t b = static_cast<uint8_t>(_sdsSerial.read());
            if (_sdsIdx == 0 && b != 0xAA) continue;
            if (_sdsIdx == 1 && b != 0xC0) {
                _sdsIdx = (b == 0xAA) ? 1 : 0;
                continue;
            }
            _sdsBuf[_sdsIdx++] = b;
            if (_sdsIdx == 10) {
                _sdsIdx = 0;
                if (_sdsBuf[9] == 0xAB) {
                    uint8_t checksum = static_cast<uint8_t>(
                        (_sdsBuf[2] + _sdsBuf[3] + _sdsBuf[4] +
                         _sdsBuf[5] + _sdsBuf[6] + _sdsBuf[7]) & 0xFF
                    );
                    if (checksum == _sdsBuf[8]) {
                        uint16_t raw25 = (static_cast<uint16_t>(_sdsBuf[3]) << 8) | _sdsBuf[2];
                        uint16_t raw10 = (static_cast<uint16_t>(_sdsBuf[5]) << 8) | _sdsBuf[4];
                        _lastPm25   = raw25 / 10.0f;
                        _lastPm10   = raw10 / 10.0f;
                        _hasPmFrame = true;
                    }
                }
            }
        }
    }

    float readAdsVoltage(uint8_t channel) {
        // Average 5 fast ADC conversions to suppress electrical noise
        int32_t sum = 0;
        constexpr int SAMPLES = 5;
        for (int i = 0; i < SAMPLES; ++i) {
            sum += _ads.readADC_SingleEnded(channel);
        }
        int16_t avgCounts = static_cast<int16_t>(sum / SAMPLES);
        float vAdc = _ads.computeVolts(avgCounts);
        if (vAdc < 0.0f) vAdc = 0.0f;
        return vAdc * VOLTAGE_DIVIDER_RATIO; // Recover 0-5V sensor AO voltage
    }

    // MQ-135 datasheet temperature & humidity correction curve
    static float mq135CorrectionFactor(float tempC, float humPct) {
        float corr = (0.00035f * tempC * tempC) - (0.02718f * tempC) + 1.39538f -
                     ((humPct - 33.0f) * 0.0018f);
        return constrain(corr, 0.5f, 2.0f);
    }

    void calibrateMq135FromRs(float rsCorrected) {
        // R0 = Rs / (ATM_CO2 / a)^(1/b)
        float r0New = rsCorrected / powf(MQ135_ATMOSPHERIC_CO2_PPM / MQ135_CURVE_A, 1.0f / MQ135_CURVE_B);
        if (r0New > 5.0f && r0New < 500.0f) {
            _mq135R0 = r0New;
            _mq135Calibrated = true;
            _prefs.putFloat("mq135_r0", _mq135R0);
            _prefs.putBool("mq135_cal", true);
            Serial.printf("[SENSORS] MQ-135 R0 calibrated & saved to NVS: %.2f kOhm\n", _mq135R0);
        }
    }

    void updateBurnInTimer() {
        uint32_t now = millis();
        if (now - _lastBurnInTickMs >= 1000UL) {
            uint32_t deltaSec = (now - _lastBurnInTickMs) / 1000UL;
            _lastBurnInTickMs += deltaSec * 1000UL;
            if (!_mq135Calibrated) {
                _burnInSec += deltaSec;
                // Persist every 10 minutes to minimize flash wear
                if (now - _lastBurnInSaveMs >= 600000UL) {
                    _prefs.putULong("burnin_sec", _burnInSec);
                    _lastBurnInSaveMs = now;
                }
            }
        }
    }

#if ENABLE_MQ7
    void updateMq7HeaterCycle() {
        uint32_t now = millis();
        uint32_t elapsed = now - _mq7PhaseStartMs;

        if (_mq7InPurge) {
            if (elapsed >= MQ7_PURGE_DURATION_MS) {
                _mq7InPurge = false;
                _mq7PhaseStartMs = now;
                ledcWrite(MQ7_PWM_CHANNEL, MQ7_SENSE_DUTY); // Switch to 1.4V sense
            }
        } else {
            // Sample CO during the final 5 seconds of the 90s 1.4V sense phase
            if (elapsed >= (MQ7_SENSE_DURATION_MS - MQ7_SAMPLE_WINDOW_MS) && _adsReady) {
                static uint32_t lastCoSampleMs = 0;
                if (now - lastCoSampleMs >= 1000UL) {
                    lastCoSampleMs = now;
                    float vAo = readAdsVoltage(ADS_CH_MQ7);
                    if (vAo > 0.05f && vAo < (SENSOR_SUPPLY_VOLTS - 0.05f)) {
                        float rs = MQ7_RL_KOHM * ((SENSOR_SUPPLY_VOLTS / vAo) - 1.0f);
                        float coPpm = MQ7_CURVE_A * powf(rs / _mq7R0, MQ7_CURVE_B);
                        coPpm = constrain(coPpm, 0.0f, 1000.0f);
                        float coMgM3 = coPpm * CO_PPM_TO_MGM3;
                        _lastCoMgM3 = _coFilter.add(coMgM3);
                        _hasCo = true;
                    }
                }
            }
            if (elapsed >= MQ7_SENSE_DURATION_MS) {
                _mq7InPurge = true;
                _mq7PhaseStartMs = now;
                ledcWrite(MQ7_PWM_CHANNEL, MQ7_PURGE_DUTY); // Switch back to 5.0V purge
            }
        }
    }
#endif
};
