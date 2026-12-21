# Predictive Analytics & TinyML Blueprint (Future Forecasting)

> **Status:** Architecture & Training Blueprint ONLY.  
> **CRITICAL:** **DO NOT** train or flash a TinyML model onto `AQ-001` yet—at least **30 continuous days** of calibrated field data are required to avoid overfitting and false forecasts.

---

## 1. Problem Statement
In Step 6 ([analytics/thingspeak/high_risk_prediction.m](../analytics/thingspeak/high_risk_prediction.m)), we analyze **historical** 7-day data to find recurring high-risk windows. The next step is **short-horizon forecasting**—predicting whether `PM2.5` will cross `100` or `250 µg/m³` in the next **1–2 hours** so citizens and schools receive proactive advisories before air quality deteriorates.

---

## 2. Approach 1 (Immediate — Cloud): Linear Regression / ARIMA (Next 2-Hour Forecast)
- **Where it runs:** ThingSpeak MATLAB Analysis (TimeControl every 30 min) or a scheduled Python script reading InfluxDB/ThingSpeak.
- **Input:** Last 24 hours of hourly-averaged `PM2.5`, `Temp`, `Humidity`, and `Hour of Day`.
- **Method:** Fit a rolling ridge/linear regression (or seasonal AR model) over recent trend slope + diurnal Jaipur curve to project `PM2.5(t + 1h)` and `PM2.5(t + 2h)`.
- **Output:** Forecasted `PM2.5` + Risk Level (`Low` `< 60`, `Medium` `60–120`, `High` `> 120 µg/m³`), written to a ThingSpeak forecast field or published to `aqi/alerts/broadcast`.
- **Advantage:** Zero ESP32 RAM/flash impact; easy to retrain weekly as Jaipur seasons shift (winter inversion vs. summer dust).

---

## 3. Approach 2 (Future — Edge): TinyML (TensorFlow Lite Micro on ESP32)
Once **30+ days** of real calibrated telemetry are logged, deploy a lightweight quantized neural network directly on the ESP32 so on-device trend prediction works **even without internet**.

### Model Specification
- **Inputs (10 Features, Normalized `[0, 1]`):**
  - `PM2.5` rolling hourly averages for the last 6 hours (`t-6h` .. `t-1h`) — 6 features
  - Current `Temperature` (°C) & `Humidity` (%RH) — 2 features
  - Cyclical `Hour of Day` (`sin`, `cos`) & `Day of Week` (`0–6`)
- **Architecture:** Compact 2-layer MLP (`10 -> 16 (ReLU) -> 8 (ReLU) -> 2 outputs`) or 1D-CNN, quantized to **INT8** (`< 25 KB` Flash, `< 8 KB` Tensor Arena RAM — fits easily on ESP32 alongside WiFi/TLS).
- **Outputs:**
  1. `next_1h_pm25` (predicted concentration in `µg/m³`)
  2. `risk_level` (`0 = Low`, `1 = Medium`, `2 = High`)

### End-to-End Training & Deployment Pipeline (Document Only)

```mermaid
flowchart LR
    EXP["1. Export 30+ Days CSV\n(ThingSpeak / InfluxDB)"]
    PREP["2. Python Preprocessing\n(Clean NaNs, Hourly Windows,\nTrain/Val/Test Split 70/15/15)"]
    TRAIN["3. TensorFlow / Keras\n(Train MLP, Target MAE < 12 ug/m3)"]
    QUANT["4. TFLite Converter\n(Post-Training INT8 Quantization)"]
    HEX["5. Convert to C Header\n(xxd -i model.tflite > model_data.h)"]
    FLASH["6. ESP32 OTA Flash\n(TFLite Micro Inference Task)"]

    EXP --> PREP --> TRAIN --> QUANT --> HEX --> FLASH
```

### Readiness Gate Before Flashing to `AQ-001`
- [ ] Minimum **30 days** (`>= 720` hourly samples) of calibrated Jaipur data collected.
- [ ] Offline validation **MAE < 12 µg/m³** and High-Risk classification **F1-score >= 0.85** on held-out test week.
- [ ] Tested on a bench dev ESP32 first via canary OTA before rolling out to field nodes.
