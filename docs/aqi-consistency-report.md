# Cross-Project CPCB AQI Consistency Audit Report

> **Audit Scope:** Firmware (`C++`), Backend (`TypeScript`), Node-RED (`JS`), ThingSpeak (`MATLAB`), and Analytics Reference (`Python` + `JS`).  
> **Standard:** CPCB NAQI (India) 6-Band Standard — [analytics/aqi/aqi_breakpoints.json](../analytics/aqi/aqi_breakpoints.json)

---

## 1. Layer-by-Layer Comparison Matrix

| Layer | File | Formula Match | Breakpoints Match | Rounding | Dominant Pollutant | CPCB 6-Band Colors | Status |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Firmware (ESP32)** | [filter.h](../firmware/include/filter.h) + [calibration.h](../firmware/include/calibration.h) | Yes | Exact (`PM2.5`, `PM10`, `CO`) | `lroundf` (half-up) | Implicit `max()` | N/A (numeric AQI) | **MATCH** |
| **Backend (Node.js TS)** | [aqi.service.ts](../backend/src/services/aqi.service.ts) | Yes | Exact (`PM2.5`, `PM10`, `CO`) | `Math.round` (half-up) | `dominantPollutant` *(added in Step 9)* | Official CPCB 6-band | **MATCH** |
| **Node-RED Dashboard** | [flows.json](../nodered/flows.json) | Consumes MQTT `aqi` | Maps 0–500 into exact 6 bands | N/A | N/A | Official CPCB 6-band *(preserved)* | **MATCH** |
| **ThingSpeak MATLAB** | [aqi_category.m](../analytics/thingspeak/aqi_category.m) | Yes | Exact (`PM2.5`, `PM10`, `CO`) | `round()` (half-up) | Implicit `max()` | Official CPCB 6-band | **MATCH** |
| **Analytics Python** | [aqi.py](../analytics/aqi/aqi.py) | Yes | Loads `aqi_breakpoints.json` | `floor(x + 0.5)` (half-up) | `dominant_pollutant` | Official CPCB 6-band | **MATCH** |
| **Analytics JS** | [aqi.js](../analytics/aqi/aqi.js) | Yes | Loads `aqi_breakpoints.json` | `Math.round` (half-up) | `dominant_pollutant` | Official CPCB 6-band | **MATCH** |

---

## 2. Findings & Fixes Applied in Step 9

1. **Finding 1 — Python Banker's Rounding Risk (`round(x)`):**
   - Python's built-in `round()` uses round-half-to-even (e.g., `round(24.5) -> 24`), whereas C++ `lroundf()`, JS `Math.round()`, and MATLAB `round()` use round-half-away-from-zero (`25`).
   - **Fix:** `analytics/aqi/aqi.py` uses `int(math.floor(val + 0.5))` so Python, JS, C++, and MATLAB produce **bit-exact identical integers** on every boundary.
2. **Finding 2 — Backend `dominantPollutant` Field Missing:**
   - `backend/src/services/aqi.service.ts` computed `subIndices` (`pm25`, `pm10`, `co`) and `Math.max()`, but did not return `dominantPollutant`.
   - **Fix:** Added non-breaking `dominantPollutant: 'pm25' | 'pm10' | 'co'` to `AqiResult` in `backend/src/services/aqi.service.ts` to match `aqi.py` and `aqi.js`.
3. **Finding 3 — CPCB Color Palette Consistency:**
   - Official CPCB 6-band hex colors (`#00B050`, `#92D050`, `#FFFF00`, `#FF9900`, `#FF0000`, `#C00000`) are consistent across `docs/architecture.md`, `backend/src/services/aqi.service.ts`, `nodered/flows.json`, `analytics/thingspeak/aqi_category.m`, and `analytics/aqi/aqi_breakpoints.json`. Node-RED Dashboard colors were not modified.
4. **No US EPA AQI Anywhere:** Confirmed zero US EPA breakpoints or labels (`Unhealthy for Sensitive Groups`, `Hazardous`) exist in any module.
