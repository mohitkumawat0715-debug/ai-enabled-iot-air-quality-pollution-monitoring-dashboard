# IoT-Based Air Quality & Pollution Monitoring Dashboard — System Architecture

> **Status:** Step 1 — System Design & Architecture Specification  
> **Scope:** Distributed IoT Air Quality Monitoring (`Sensors -> ESP32 -> MQTT -> Backend -> Dashboard + Alerts`)

---

## 1. System Architecture Diagram

```mermaid
flowchart TD
    subgraph L1["Layer 1: Perception Layer (Sensors)"]
        S1["PMS5003 / SDS011\n(PM2.5, PM10 - UART)"]
        S2["MQ-135\n(CO2 eq, NH3, VOC - Analog)"]
        S3["MQ-7\n(CO - Analog + Heater Cycle)"]
        S4["DHT22\n(Temp, Humidity - Digital)"]
        ADC["ADS1115 16-bit ADC\n(I2C + 5V to 3.3V Level Shift)"]
        S2 --> ADC
        S3 --> ADC
    end

    subgraph L2["Layer 2: Edge / MCU Layer (ESP32)"]
        MCU["ESP32-WROOM-32 / ESP32-S3\n(FreeRTOS Dual-Core)"]
        FILT["Calibration & Filtering\n(Median + Moving Avg + RH Comp)"]
        BUF["Offline Ring Buffer\n(LittleFS Flash Storage)"]
        OTA["OTA Agent\n(Dual Partition + Rollback)"]
        S1 --> MCU
        S4 --> MCU
        ADC --> MCU
        MCU --> FILT
        FILT --> BUF
        MCU --- OTA
    end

    subgraph L3["Layer 3: Cloud & Transport Layer"]
        MQTT["MQTT Broker (HiveMQ Cloud / Mosquitto)\nTLS 1.2+ (Port 8883) | QoS 1 | Per-Device ACL"]
        INGEST["Node.js Ingestion Service\n(MQTT Consumer + Validator + AQI Engine)"]
        ALERT["Alert Engine\n(Hysteresis + 15m Cooldown)"]
        TSDB["InfluxDB 2.x\n(Time-Series Telemetry)"]
        DOCDB["Firebase Firestore\n(Devices, Rules, Alert Logs, Users)"]
        WS["WebSocket Gateway\n(Socket.IO)"]

        BUF -->|"MQTT Publish / TLS 8883"| MQTT
        MQTT -->|"Shared Subscription"| INGEST
        INGEST -->|"Batched Writes"| TSDB
        INGEST -->|"Latest Snapshot & Logs"| DOCDB
        INGEST -->|"Live Stream"| WS
        INGEST --> ALERT
        ALERT -->|"Audit & Cooldown"| DOCDB
        ALERT -->|"Publish Alert Topic"| MQTT
    end

    subgraph L4["Layer 4: Application Layer"]
        WEB["Next.js Web Dashboard\n(Chart.js Real-Time + History + Map)"]
        ADMIN["Admin Panel\n(Provisioning, Calibration, OTA)"]
        NOTIFY["Notification Channels\n(FCM Push, Email, Twilio SMS)"]

        WS -->|"Live Telemetry & Alerts"| WEB
        TSDB -->|"Historical Range Queries"| WEB
        DOCDB --> ADMIN
        ADMIN -->|"MQTT Command / OTA"| MQTT
        ALERT --> NOTIFY
    end
```

---

## 2. Exact MQTT JSON Payload Examples

### 2.1 Telemetry Payload (`aqi/devices/AQ-001/data`)
Published every **5 seconds** over TLS (port `8883`) with `QoS 1` and `Retain: false`.

```json
{
  "device_id": "AQ-001",
  "location": "Jaipur",
  "pm25": 112.4,
  "pm10": 186.2,
  "co2": 845,
  "co": 2.4,
  "temp": 31.6,
  "humidity": 44.2,
  "aqi": 275,
  "timestamp": "2026-12-19T12:45:05Z"
}
```

**Field Units & Constraints:**
- `device_id`: Unique fleet identifier (`AQ-001` .. `AQ-999`)
- `location`: City or station name
- `pm25`, `pm10`: Particulate matter in `µg/m³`
- `co2`: Carbon dioxide (equivalent / NDIR) in `ppm`
- `co`: Carbon monoxide in `mg/m³`
- `temp`: Ambient temperature in `°C`
- `humidity`: Relative humidity in `%RH`
- `aqi`: Computed CPCB AQI (`0` – `500`)
- `timestamp`: ISO-8601 UTC timestamp synced via NTP

### 2.2 Device Status & Last Will (`aqi/devices/AQ-001/status`)
Published with `QoS 1` and `Retain: true`. If the device disconnects ungracefully, the broker publishes the Last Will & Testament (LWT).

**Online Heartbeat:**
```json
{
  "device_id": "AQ-001",
  "status": "online",
  "fw_version": "1.2.0",
  "rssi": -62,
  "uptime_sec": 86420,
  "timestamp": "2026-12-19T12:45:05Z"
}
```

**LWT (Offline):**
```json
{
  "device_id": "AQ-001",
  "status": "offline",
  "timestamp": "2026-12-19T12:48:10Z"
}
```

### 2.3 Alert Event (`aqi/alerts/AQ-001`)
Published by the Cloud Alert Engine when a rule breaches its sustained window.

```json
{
  "alert_id": "ALT-20261219-0014",
  "device_id": "AQ-001",
  "location": "Jaipur",
  "rule_id": "R-PM25-WARN",
  "metric": "pm25",
  "value": 112.4,
  "threshold": 100.0,
  "severity": "warning",
  "status": "triggered",
  "timestamp": "2026-12-19T12:45:05Z"
}
```

### 2.4 Remote Command (`aqi/devices/AQ-001/cmd`) & Ack (`aqi/devices/AQ-001/ack`)

**Command (OTA Update):**
```json
{
  "cmd_id": "CMD-9041",
  "cmd": "ota_update",
  "version": "1.3.0",
  "url": "https://storage.example.com/firmware/esp32-aq-1.3.0.bin",
  "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
}
```

**Acknowledgement:**
```json
{
  "cmd_id": "CMD-9041",
  "device_id": "AQ-001",
  "status": "ok",
  "fw_version": "1.3.0",
  "timestamp": "2026-12-19T12:47:12Z"
}
```

---

## 3. CPCB / NCAP AQI Calculation & Threshold Table

### 3.1 Sub-Index Linear Interpolation Formula
Per India's **CPCB National Air Quality Index (NAQI)** standard, each pollutant sub-index is calculated by:

$$I_p = \frac{I_{\text{Hi}} - I_{\text{Lo}}}{BP_{\text{Hi}} - BP_{\text{Lo}}} \times (C_p - BP_{\text{Lo}}) + I_{\text{Lo}}$$

Overall AQI is the maximum sub-index across CPCB pollutants:

$$\text{AQI} = \max(I_{\text{PM2.5}},\; I_{\text{PM10}},\; I_{\text{CO}})$$

> **Compliance & Engineering Notes:**
> - **Averaging Windows:** Official CPCB NAQI uses 24-hour averages for `PM2.5` and `PM10`, and 8-hour averages for `CO`. The dashboard displays a **Real-Time NowCast / 1-hr rolling AQI** alongside the **24-hr official CPCB AQI**.
> - **CO2 Handling:** `CO2` is **not** part of the official CPCB outdoor NAQI calculation. It is tracked as an **Indoor Air Quality (IAQ) / Ventilation Advisory** using ASHRAE/WHO thresholds and evaluated independently by the Alert Engine (`CO2 > 1000 ppm`).

### 3.2 CPCB AQI & Pollutant Threshold Table

| CPCB Category | Simplified Tier | AQI Range | Hex Color | PM2.5 (`µg/m³`, 24h) | PM10 (`µg/m³`, 24h) | CO (`mg/m³`, 8h) | CO2 Advisory (`ppm`, IAQ) |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Good** | Good | `0 – 50` | `#00B050` | `0 – 30` | `0 – 50` | `0.0 – 1.0` | `< 600` |
| **Satisfactory** | Good / Fair | `51 – 100` | `#92D050` | `31 – 60` | `51 – 100` | `1.1 – 2.0` | `600 – 800` |
| **Moderately Polluted** | Moderate | `101 – 200` | `#FFFF00` | `61 – 90` | `101 – 250` | `2.1 – 10.0` | `801 – 1000` |
| **Poor** | Poor | `201 – 300` | `#FF9900` | `91 – 120` | `251 – 350` | `10.1 – 17.0` | `1001 – 1500` |
| **Very Poor** | Poor / High | `301 – 400` | `#FF0000` | `121 – 250` | `351 – 430` | `17.1 – 34.0` | `1501 – 2000` |
| **Severe** | Severe | `401 – 500` | `#C00000` | `> 250` | `> 430` | `> 34.0` | `> 2000` |

---

## 4. Full MQTT Topic List, QoS & Broker ACLs

### 4.1 Topic Registry

| Topic Pattern | Publisher | Subscriber(s) | QoS | Retain | Description |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `aqi/devices/{device_id}/data` | ESP32 Device | Backend Ingestion Workers (`$share/ingest-workers/...`) | `1` | `false` | 5-second sensor telemetry JSON |
| `aqi/devices/{device_id}/status` | ESP32 Device / Broker LWT | Backend Ingestion Workers | `1` | `true` | Online heartbeat & offline LWT state |
| `aqi/devices/{device_id}/cmd` | Backend / Admin Service | ESP32 Device | `1` | `false` | Remote commands (`reboot`, `calibrate`, `set_interval`, `ota_update`) |
| `aqi/devices/{device_id}/ack` | ESP32 Device | Backend / Admin Service | `1` | `false` | Command execution acknowledgement |
| `aqi/alerts/{device_id}` | Cloud Alert Engine | Dashboard / External Integrators | `1` | `false` | Threshold breach and resolution events |
| `aqi/alerts/broadcast` | Cloud Alert Engine | Community / City Subscribers | `1` | `false` | City-wide severe pollution advisories |

### 4.2 Broker ACL Policy (Zero-Trust per Identity)

Each ESP32 authenticates over **TLS 1.2+ (Port 8883)** with a unique `username` matching its `device_id` (or X.509 CN). Mosquitto / HiveMQ enforces strict topic isolation:

```text
# ------------------------------------------------------------------
# Mosquitto ACL Pattern Rules (infra/mosquitto/acl.conf)
# %u = authenticated MQTT username (matches device_id, e.g. AQ-001)
# ------------------------------------------------------------------

# 1. Edge Devices: strictly isolated to their own device_id subtree
pattern write aqi/devices/%u/data
pattern write aqi/devices/%u/status
pattern write aqi/devices/%u/ack
pattern read  aqi/devices/%u/cmd

# 2. Backend Ingestion Service (service account: svc-backend)
user svc-backend
topic read  $share/ingest-workers/aqi/devices/+/data
topic read  aqi/devices/+/data
topic read  aqi/devices/+/status
topic read  aqi/devices/+/ack
topic write aqi/devices/+/cmd
topic write aqi/alerts/+
topic write aqi/alerts/broadcast

# 3. Alert Subscribers / Monitoring Clients (service account: svc-alerts-ro)
user svc-alerts-ro
topic read  aqi/alerts/+
topic read  aqi/alerts/broadcast
```

---

## 5. Alert Engine & Operational Guardrails

| Rule ID | Trigger Condition | Sustained Window | Clear (Hysteresis) | Cooldown | Channels |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `R-PM25-WARN` | `pm25 > 100 µg/m³` | 3 consecutive readings (15s) | `pm25 < 90` for 60s | 15 min | In-App, FCM Push, Email |
| `R-PM25-CRIT` | `pm25 > 250 µg/m³` | 3 consecutive readings (15s) | `pm25 < 225` for 60s | 15 min (bypasses Warn) | Push, Email, Twilio SMS |
| `R-CO2-HIGH` | `co2 > 1000 ppm` | 1-min rolling avg > 1000 | `co2 < 900` for 2 min | 15 min | In-App, FCM Push, Email |
| `R-CO-DANGER` | `co > 10.0 mg/m³` | 3 consecutive readings (15s) | `co < 8.5` for 60s | 15 min | Push, Email, Twilio SMS |
| `R-DEV-OFFLINE` | LWT `offline` or silent > 180s | Immediate on LWT | Next `online` heartbeat | 30 min | Admin Email, Dashboard Badge |

---

## 6. Finalized Tech Stack Summary

- **Edge:** ESP32 (PlatformIO / C++), PMS5003 / SDS011, MQ-135, MQ-7, DHT22, ADS1115 16-bit ADC, LittleFS offline ring buffer, Dual-Partition OTA
- **Broker:** HiveMQ Cloud or Eclipse Mosquitto (TLS 1.2+ on Port 8883, QoS 1, Per-Device ACL)
- **Backend:** Node.js (TypeScript), Express, `mqtt.js`, `Socket.IO`, Zod
- **Storage:** InfluxDB 2.x (Time-series telemetry + downsampling) & Firebase Firestore (Device registry, alert rules, audit logs)
- **Frontend:** Next.js (App Router), React, Tailwind CSS, Chart.js (`react-chartjs-2`), Leaflet

---

## 7. Hardware Sensors & ESP32 Wiring Reference

> Full schematic, voltage divider math, and bench checklist are documented in [wiring-diagram.md](./wiring-diagram.md).

### 7.1 Sensor Profile

| Sensor | Sensing Physics | Interface | Primary Contribution | Calibration / Compensation |
| :--- | :--- | :--- | :--- | :--- |
| **SDS011 / PMS5003** | Mie Laser Scattering | UART (`9600 bps`, 3.3V TTL) | `PM2.5` & `PM10` (`µg/m³`) | Factory calibrated; RH correction >75%; duty-cycle fan/laser |
| **MQ-135** | Heated `SnO2` Chemiresistor | Analog (`0–5V` $\to$ `10k/20k` divider) | `CO2`-eq, `NH3`, smoke, VOCs | 24–48h burn-in; outdoor `R0`; Temp/RH compensation |
| **MQ-7** *(Optional)* | Heated `SnO2` (5V / 1.4V cycle) | Analog (`0–5V` $\to$ `10k/20k` divider) | Carbon Monoxide (`CO`, `mg/m³`) | 60s @ 5V purge / 90s @ 1.4V sense cycle |
| **DHT22 (AM2302)** | Capacitive RH + NTC Thermistor | Digital 1-Wire (`3.3V`) | Temp (`°C`) & Humidity (`%RH`) | Drift compensation for MQ & optical PM sensors |

### 7.2 ESP32 Pinout Summary

| Sensor / Module | Module Pin | ESP32 Pin / Rail | Notes |
| :--- | :--- | :--- | :--- |
| **Power Supply** | `+5V` / `GND` | `5V` Rail (`VIN`) / Common `GND` | External `5V / 2A` + `470 µF` & `100 nF` decoupling caps |
| **SDS011** | `5V` / `GND` | External `5V` Rail / Common `GND` | Dedicated 5V for fan & laser |
| **SDS011** | `TXD` / `RXD` | `GPIO 16 (RX2)` / `GPIO 17 (TX2)` | Crossed UART2 |
| **DHT22** | `VCC` / `GND` / `DATA` | `3.3V` / Common `GND` / `GPIO 4` | `10 kΩ` pull-up to `3.3V` |
| **MQ-135** | `VCC` / `GND` / `AO` | `5V` / Common `GND` / `GPIO 34 (ADC1_CH6)` or `ADS1115 A0` | **Mandatory `10 kΩ / 20 kΩ` divider**; never use `ADC2` with WiFi |
| **ADS1115** *(Opt)* | `VDD` / `SDA` / `SCL` | `3.3V` / `GPIO 21` / `GPIO 22` | I2C address `0x48` (`ADDR -> GND`) |
| **MQ-7** *(Opt)* | `AO` / Heater PWM | `GPIO 35 (ADC1_CH7)` or `ADS1115 A1` / `GPIO 25` | `10 kΩ / 20 kΩ` divider + MOSFET heater control |
