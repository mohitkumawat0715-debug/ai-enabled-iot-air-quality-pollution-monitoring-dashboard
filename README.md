# AI Enabled IoT Air Quality & Pollution Monitoring Dashboard

![Dashboard](images/dashboard.png)

Real-time Air Quality Monitoring System — CPCB AQI, PM2.5, PM10, CO2, CO, Temperature & Humidity

**Station:** AQ-001 | **Location:** Jaipur  
**Tech:** Node-RED, ESP32, Demo Simulator Mode, CPCB AQI, Node.js + TypeScript, MQTT (TLS 8883), InfluxDB, ThingSpeak MATLAB

> **Important:** **Docker Optional hai, Required nahi hai.** This project runs completely with **Node.js + NPM + Python** (zero Docker installation needed — ideal for low-disk laptops). Archived Docker templates are kept in `archive/docker-backup/` for reference only.

---

## Key Features
- **CPCB NAQI (India) 6-Band Standard:** Exact sub-index interpolation for `PM2.5`, `PM10`, and `CO` (`Good` $\to$ `Severe`) verified across Firmware, Backend, Node-RED, ThingSpeak MATLAB, and Python/JS.
- **ESP32 Edge Firmware:** Dual-core FreeRTOS (`SensorTask` + `NetworkTask`), `SDS011` + `MQ-135` + `MQ-7` + `DHT22` + `ADS1115`, 5-sample median filter, LittleFS offline ring buffer, `calibration.h` field offsets, and Red LED / Buzzer local alarms.
- **Node-RED Live Dashboard + Demo Simulator Mode:** 3 tabs (`LIVE OVERVIEW`, `CHARTS & HISTORY`, `ALERTS & CONTROL`) plus a toggleable **Demo Mode (5s Simulator)** switch on Tab 1 for instant testing without physical hardware, plus `flows-multi-node.json` with a Jaipur City Worldmap.
- **Multi-Channel Alerting:** 3-sample sustained breach window, hysteresis clearing, 15-min cooldown, immediate critical bypass (`PM2.5 > 250`), Toast, Email, Telegram Bot, Twilio SMS, and ESP32 LED/Buzzer control.
- **Cloud Analytics & Expansion Blueprints:** ThingSpeak MATLAB scripts (`daily_avg.m`, `aqi_category.m`, `high_risk_prediction.m`), IP65 Jaipur outdoor enclosure & placement guides, AWS IoT & TinyML blueprints.

---

## How to Run Without Docker (Recommended for Low Disk)

Full detailed guide: [docs/SETUP-NO-DOCKER.md](./docs/SETUP-NO-DOCKER.md)

### Prerequisites
- **Node.js 18+** & **npm**
- **Python 3.10+** (for CPCB AQI verification scripts)

### 1. Start the Backend (NPM Only)
Mosquitto and InfluxDB are **optional**—if neither is running locally, the backend logs a clean warning and continues serving REST API + WebSockets using its built-in in-memory fallback.

```powershell
cd backend
npm install
npm run build
npm run dev      # Development watch mode (or: npm start)
```
Backend runs at `http://localhost:4000` (`GET /health`, `GET /api/devices`, `GET /api/telemetry/AQ-001?range=1h`, `GET /api/alerts`).

### 2. Start the Node-RED Dashboard (NPM Only)
```powershell
cd nodered
npm install
npm start        # Runs AQ-001 dashboard (flows.json) at http://localhost:1880/ui
# Optional multi-node Jaipur map:
# npm run start:multi
```
Open **`http://localhost:1880/ui`** and flip **`Demo Mode (5s Simulator)`** to **ON** under *Station Status & Metadata* to see live gauges, charts, and backend telemetry immediately.

### 3. Run CPCB AQI Verification Tests (Python + JS Parity)
```powershell
python analytics/aqi/test_aqi.py
```

---

## Project Structure

| Directory | Purpose |
| :--- | :--- |
| `docs/` | Architecture, Wiring, Enclosure (IP65), Placement, Calibration, Maintenance, CPCB AQI, Scaling, [SETUP-NO-DOCKER.md](./docs/SETUP-NO-DOCKER.md) |
| `firmware/` | ESP32 PlatformIO C++ firmware (`SDS011`, `MQ-135`, `MQ-7`, `DHT22`, `ADS1115`, `LittleFS` ring buffer, `calibration.h`, Red LED/Buzzer) |
| `backend/` | Node.js + TypeScript MQTT ingestion, Zod validation, CPCB AQI, Alert Engine, REST API & Socket.IO (NPM-only) |
| `nodered/` | `flows.json` (AQ-001 dashboard + Demo Simulator Mode), `flows-multi-node.json` (Jaipur Worldmap), `package.json` (`npm start`) |
| `analytics/` | ThingSpeak MATLAB scripts (`daily_avg.m`, `aqi_category.m`, `high_risk_prediction.m`) + CPCB `aqi.py` / `aqi.js` / `test_aqi.py` |
| `images/` | Dashboard screenshot (`images/dashboard.png`) |
| `archive/docker-backup/` | Archived `docker-compose.yml` & `Dockerfile` (optional reference only) |
