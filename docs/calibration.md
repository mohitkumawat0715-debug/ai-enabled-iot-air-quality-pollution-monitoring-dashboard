# Sensor Calibration Procedure & Field Validation

> **Target Accuracy:** Post-calibration relative error **`< 10%`** against reference instrument.  
> **Firmware File:** [firmware/include/calibration.h](../firmware/include/calibration.h) (all default offsets = `0.0f` until field-calibrated).

---

## 1. Step-by-Step Field Calibration Procedure

### Step 1 — Select a Reference Monitor (Jaipur)
Choose one of the following references:
- **Nearest CPCB CAAQMS Station (Jaipur):** Police Commissionerate, Adarsh Nagar, Shastri Nagar, or Mansarovar (hourly data via CPCB CCR / Sameer App).
- **Calibrated Portable Reference Monitor:** e.g., TSI DustTrak, AirVisual Pro, or Kaiterra Laser Egg (for side-by-side co-location).

### Step 2 — Run a 24-Hour Side-by-Side Co-Location Test
1. Ensure all offsets in `firmware/include/calibration.h` are set to `0.0f`.
2. Place `AQ-001` next to the reference monitor (or within 1 km of the CPCB station under similar outdoor exposure) for **24 continuous hours**.
3. Export hourly averages from InfluxDB/ThingSpeak and record alongside the reference readings in CSV format.

### Step 3 — Sample Co-Location CSV & Offset Calculation Example

**Sample 6-Hour Co-Location CSV (`calibration_sample.csv`):**
```csv
timestamp_ist,sds011_pm25,ref_pm25,sds011_pm10,ref_pm10,dht_temp,ref_temp,dht_hum,ref_hum
2026-12-19 08:00,134.0,118.0,210.0,198.0,21.5,20.0,56.0,58.0
2026-12-19 10:00,126.0,112.0,196.0,186.0,25.5,24.0,46.0,48.0
2026-12-19 12:00,118.0,104.0,182.0,174.0,29.5,28.0,38.0,40.0
2026-12-19 14:00,114.0,100.0,176.0,166.0,31.5,30.0,34.0,36.0
2026-12-19 18:00,142.0,126.0,224.0,214.0,26.5,25.0,44.0,46.0
2026-12-19 20:00,146.0,130.0,232.0,222.0,23.5,22.0,50.0,52.0
```

**Offset Formula:**
$$\text{Offset} = \overline{\text{Reference}} - \overline{\text{Sensor}}$$

**Worked Example (from CSV above):**
- `SDS011 PM2.5` Mean = `130.0 µg/m³`, `Reference PM2.5` Mean = `115.0 µg/m³` $\implies$ **`PM25_OFFSET = 115.0 - 130.0 = -15.0f`**
- `SDS011 PM10` Mean = `203.3 µg/m³`, `Reference PM10` Mean = `193.3 µg/m³` $\implies$ **`PM10_OFFSET = -10.0f`**
- `DHT22 Temp` Mean = `26.3°C`, `Reference Temp` Mean = `24.8°C` $\implies$ **`TEMP_OFFSET = -1.5f`**
- `DHT22 Humidity` Mean = `44.7%`, `Reference Humidity` Mean = `46.7%` $\implies$ **`HUM_OFFSET = +2.0f`**

### Step 4 — Apply Offsets in `firmware/include/calibration.h`
Update only the `#define` values in `firmware/include/calibration.h` (defaults remain `0.0f` in Git):

```cpp
// Example ONLY — replace 0.0f with your measured field offsets
#define PM25_OFFSET   -15.0f
#define PM10_OFFSET   -10.0f
#define CO2_OFFSET      0.0f
#define CO_OFFSET       0.0f
#define TEMP_OFFSET    -1.5f
#define HUM_OFFSET      2.0f
```

Re-flash the ESP32 (`pio run -t upload`). `applyCalibrationOffsets(reading)` in `main.cpp` applies the offsets, clamps physical bounds, and recalculates CPCB AQI automatically.

### Step 5 — MQ-135 & MQ-7 24-Hour Burn-In & Clean-Air `R0` Calibration
1. **24-Hour Burn-In:** Power the ESP32 + MQ-135/MQ-7 continuously for **24 hours** in clean, well-ventilated outdoor air (`~420 ppm CO2`). The firmware tracks burn-in time automatically in NVS (`aq_cal`).
2. **Trigger Clean-Air `R0` Calibration:**
   - **Automatic:** Once `burnin_sec >= 24h`, `sensors.h` automatically computes `R0` from Temp/RH-compensated `Rs` and persists it to NVS.
   - **Manual Remote Trigger:** Take the node to fresh outdoor air (early morning / open park) and click **CALIBRATE** in Node-RED Tab 3 (publishes `{"cmd":"calibrate"}` to `aqi/devices/AQ-001/cmd`). Confirm `{"status":"ok","detail":"mq135_r0_calibrated"}` on `aqi/devices/AQ-001/ack`.

### Step 6 — Post-Calibration Verification (`Error < 10%`)
Run a 2–4 hour verification check and compute Mean Absolute Percentage Error (MAPE):

$$\text{Error (\%)} = \frac{|\text{Calibrated} - \text{Reference}|}{\text{Reference}} \times 100$$

Accept calibration only when **Error < 10%** across all measured parameters.

---

## 2. Calibration Log Template

| Date | Device ID | Reference Device / Station | Parameter | Before Value | Reference Value | Offset Applied | After Value | Error (%) | Verified By |
| :--- | :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `YYYY-MM-DD` | `AQ-001` | CPCB Mansarovar / Ref | `PM2.5` | — | — | `0.0` | — | — | — |
| `YYYY-MM-DD` | `AQ-001` | CPCB Mansarovar / Ref | `PM10` | — | — | `0.0` | — | — | — |
| `YYYY-MM-DD` | `AQ-001` | Fresh Outdoor Air (~420 ppm) | `MQ-135 R0` | — | `420 ppm` | NVS `R0` | — | — | — |
| `YYYY-MM-DD` | `AQ-001` | Calibrated Hygrometer | `Temp / RH` | — | — | `0.0 / 0.0` | — | — | — |
