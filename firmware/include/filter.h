#pragma once

#include <Arduino.h>
#include <math.h>
#include "config.h"

// ============================================================================
// 5-Sample Median Filter (Spike Rejection, Zero Heap Allocation)
// ============================================================================
template <size_t N = MEDIAN_WINDOW_SIZE>
class MedianFilter {
public:
    MedianFilter() : _idx(0), _count(0) {
        for (size_t i = 0; i < N; ++i) {
            _buf[i] = 0.0f;
        }
    }

    float add(float value) {
        if (isnan(value) || isinf(value)) {
            return current();
        }
        _buf[_idx] = value;
        _idx = (_idx + 1) % N;
        if (_count < N) {
            _count++;
        }
        return current();
    }

    float current() const {
        if (_count == 0) {
            return 0.0f;
        }
        float sorted[N];
        for (size_t i = 0; i < _count; ++i) {
            sorted[i] = _buf[i];
        }
        // Insertion sort (optimal for small N like 5)
        for (size_t i = 1; i < _count; ++i) {
            float key = sorted[i];
            int j = static_cast<int>(i) - 1;
            while (j >= 0 && sorted[j] > key) {
                sorted[j + 1] = sorted[j];
                j--;
            }
            sorted[j + 1] = key;
        }
        if (_count % 2 == 1) {
            return sorted[_count / 2];
        }
        return 0.5f * (sorted[_count / 2 - 1] + sorted[_count / 2]);
    }

    void reset() {
        _idx = 0;
        _count = 0;
    }

    bool ready() const { return _count > 0; }

private:
    float _buf[N];
    size_t _idx;
    size_t _count;
};

// ============================================================================
// CPCB / NCAP National Air Quality Index (NAQI) Calculator
// Breakpoints strictly match docs/architecture.md
// ============================================================================
class CpcbAqi {
public:
    struct Breakpoint {
        float bpLo;
        float bpHi;
        int iLo;
        int iHi;
    };

    static int subIndex(float conc, const Breakpoint* table, size_t len) {
        if (isnan(conc) || conc < 0.0f) {
            return 0;
        }
        for (size_t i = 0; i < len; ++i) {
            if (conc <= table[i].bpHi) {
                float spanBp = table[i].bpHi - table[i].bpLo;
                if (spanBp <= 0.0f) return table[i].iHi;
                float val = ((table[i].iHi - table[i].iLo) / spanBp) * (conc - table[i].bpLo) + table[i].iLo;
                return constrain(static_cast<int>(lroundf(val)), 0, 500);
            }
        }
        return 500;
    }

    // Overall AQI = max(I_PM2.5, I_PM10, I_CO)
    // Units: pm25 (ug/m3), pm10 (ug/m3), co (mg/m3)
    static int calculate(float pm25, float pm10, float coMgM3) {
        static constexpr Breakpoint PM25_BP[] = {
            {  0.0f,  30.0f,   0,  50 },
            { 30.0f,  60.0f,  51, 100 },
            { 60.0f,  90.0f, 101, 200 },
            { 90.0f, 120.0f, 201, 300 },
            {120.0f, 250.0f, 301, 400 },
            {250.0f, 500.0f, 401, 500 }
        };

        static constexpr Breakpoint PM10_BP[] = {
            {  0.0f,  50.0f,   0,  50 },
            { 50.0f, 100.0f,  51, 100 },
            {100.0f, 250.0f, 101, 200 },
            {250.0f, 350.0f, 201, 300 },
            {350.0f, 430.0f, 301, 400 },
            {430.0f, 600.0f, 401, 500 }
        };

        static constexpr Breakpoint CO_BP[] = {
            {  0.0f,  1.0f,   0,  50 },
            {  1.0f,  2.0f,  51, 100 },
            {  2.0f, 10.0f, 101, 200 },
            { 10.0f, 17.0f, 201, 300 },
            { 17.0f, 34.0f, 301, 400 },
            { 34.0f, 50.0f, 401, 500 }
        };

        int iPm25 = subIndex(pm25, PM25_BP, sizeof(PM25_BP) / sizeof(PM25_BP[0]));
        int iPm10 = subIndex(pm10, PM10_BP, sizeof(PM10_BP) / sizeof(PM10_BP[0]));
        int iCo   = subIndex(coMgM3, CO_BP, sizeof(CO_BP) / sizeof(CO_BP[0]));

        int aqi = iPm25;
        if (iPm10 > aqi) aqi = iPm10;
        if (iCo > aqi)   aqi = iCo;
        return aqi;
    }
};
