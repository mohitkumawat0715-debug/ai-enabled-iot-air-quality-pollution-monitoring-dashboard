# Complete Setup Guide — Without Docker (NPM + Node.js + Python Only)

> **Disk-Friendly Setup:** Requires **0 MB for Docker / WSL2**. Runs natively using **Node.js + npm + Python**.  
> **Docker Optional hai, Required nahi hai.**

---

## 1. Prerequisites
Verify Node.js and Python are installed:
```powershell
node -v      # Node.js 18+
npm -v
python --version
```

---

## 2. Backend Setup (NPM Only — No Mosquitto/InfluxDB Required)

```powershell
cd backend
copy .env.example .env
npm install
npm run build
npm run dev
```

- **Production start:** `npm start` (runs `node server.js`).
- **Optional External Services:**
  - **MQTT Broker:** If you don't have local Mosquitto, either set `MQTT_ENABLED=false` in `backend/.env` for API-only testing, OR use **HiveMQ Cloud Free Tier** (`mqtts://<your-cluster>.s1.eu.hivemq.cloud:8883`) — zero local disk usage and full TLS 1.2+ support!
  - **InfluxDB:** Set `INFLUX_ENABLED=false` in `backend/.env` (default in `.env.example`) to use the built-in in-memory telemetry ring buffer, OR connect **InfluxDB Cloud Free Tier** by setting `INFLUX_ENABLED=true`, `INFLUX_URL`, `INFLUX_TOKEN`, `INFLUX_ORG`, and `INFLUX_BUCKET`.
  - **Firebase Firestore:** Leave `FIREBASE_*` blank to automatically use the in-memory device & alert store.
- **Verify Backend:**
  ```powershell
  curl http://localhost:4000/health
  curl "http://localhost:4000/api/telemetry/AQ-001?range=1h"
  ```

---

## 3. Node-RED Dashboard Setup (NPM Only)

No global install or Docker container needed—`nodered/package.json` installs Node-RED, `node-red-dashboard`, `node-red-node-email`, and `node-red-contrib-web-worldmap` locally:

```powershell
cd nodered
npm install
```

Set your environment variables (PowerShell) and start Node-RED:
```powershell
$env:MQTT_BROKER_HOST         = "your-cluster.s1.eu.hivemq.cloud"
$env:THINGSPEAK_WRITE_API_KEY = "YOUR_THINGSPEAK_WRITE_API_KEY"
$env:BACKEND_URL              = "http://localhost:4000"

# Start original AQ-001 dashboard (flows.json):
npm start

# Or start multi-node Jaipur Map dashboard (flows-multi-node.json):
# npm run start:multi
```

Open:
- **Node-RED Editor:** `http://localhost:1880`
- **Live Dashboard UI:** `http://localhost:1880/ui`

---

## 4. Python CPCB AQI Analytics Verification

No pip packages needed (uses Python standard library only):
```powershell
python analytics/aqi/test_aqi.py
```

---

## 5. Optional Local Mosquitto (Without Docker)
If you want a local MQTT broker on Windows without Docker, install the lightweight (~5 MB) native **Eclipse Mosquitto Windows installer** from [mosquitto.org/download](https://mosquitto.org/download/) and point it to `infra/mosquitto/mosquitto.conf` and `infra/mosquitto/acl.conf`. Otherwise, **HiveMQ Cloud Free Tier** is recommended for zero local setup.
