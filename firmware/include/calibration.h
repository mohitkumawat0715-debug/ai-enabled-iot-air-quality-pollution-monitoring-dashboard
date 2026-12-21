#pragma once

#include <Arduino.h>
#include "sensors.h"
#include "filter.h"

// ============================================================================
// Field Calibration Offsets (Step 8 — See docs/calibration.md)
// Formula: Offset = Reference_Mean - Sensor_Mean
//
// IMPORTANT: All defaults are 0.0f (no dummy offsets).
// Replace with your measured 24-hour co-location offsets before field deploy.
// ============================================================================
#define PM25_OFFSET     0.0f   // ug/m3  (e.g. -15.0f if SDS011 reads 15 high)
#define PM10_OFFSET     0.0f   // ug/m3
#define CO2_OFFSET      0.0f   // ppm
#define CO_OFFSET       0.0f   // mg/m3
#define TEMP_OFFSET     0.0f   // Celsius
#define HUM_OFFSET      0.0f   // %RH

// Apply linear field calibration offsets, clamp physical bounds, and recompute CPCB AQI
static inline void applyCalibrationOffsets(SensorReading& r) {
    if (r.validPm) {
        r.pm25 = max(0.0f, r.pm25 + PM25_OFFSET);
        r.pm10 = max(0.0f, r.pm10 + PM10_OFFSET);
    }
    if (r.validMq135) {
        r.co2 = constrain(r.co2 + CO2_OFFSET, 350.0f, 10000.0f);
    }
    if (r.validMq7) {
        r.co = max(0.0f, r.co + CO_OFFSET);
    }
    if (r.validDht) {
        r.temp     = constrain(r.temp + TEMP_OFFSET, -40.0f, 80.0f);
        r.humidity = constrain(r.humidity + HUM_OFFSET, 0.0f, 100.0f);
    }

    // Recompute authoritative CPCB NAQI using calibrated values
    r.aqi = CpcbAqi::calculate(r.pm25, r.pm10, r.co);
}
