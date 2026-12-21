# Node-RED Air Quality Dashboard Setup Guide

This directory contains the production Node-RED flow ([flows.json](./flows.json)) for **AQ-001 Air Quality & Pollution Monitoring**, aligned with [docs/architecture.md](../docs/architecture.md).

---

## 1. Install & Run Node-RED (NPM Only — No Docker Required)

```powershell
cd nodered
npm install
npm start          # Starts AQ-001 dashboard (flows.json) at http://localhost:1880/ui
# npm run start:multi  # Optional: starts Jaipur Multi-Node Map (flows-multi-node.json)
```

---

## 2. Configure Environment Variables (No Hardcoded Secrets)

Set these environment variables before starting Node-RED (or add them to your `.env` / systemd service):

```powershell
# PowerShell example
$env:MQTT_BROKER_HOST         = "your-cluster.s1.eu.hivemq.cloud"  # or "localhost" for local Mosquitto
$env:SMTP_HOST                = "smtp.gmail.com"
$env:ALERT_EMAIL_TO           = "alerts@example.com"
$env:BACKEND_URL              = "http://localhost:4000"
$env:THINGSPEAK_WRITE_API_KEY = "YOUR_THINGSPEAK_WRITE_API_KEY"

# Step 7 Multi-Channel Alerting (Optional — channels activate automatically when set)
$env:TELEGRAM_BOT_TOKEN       = "123456:ABC-DEF..."
$env:TELEGRAM_CHAT_ID         = "987654321"
$env:TWILIO_ACCOUNT_SID       = "ACxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
$env:TWILIO_AUTH_TOKEN        = "your_twilio_auth_token"
$env:TWILIO_FROM_NUMBER       = "+15005550006"
$env:TWILIO_TO_NUMBER         = "+9198XXXXXXXX"

node-red
```

---

## 3. Import `flows.json`

1. Open the Node-RED Editor at `http://localhost:1880`.
2. Click the top-right **Menu ($\equiv$)** $\to$ **Import**.
3. Select **Select a file to import** $\to$ choose `nodered/flows.json` $\to$ click **Import**.
4. Click **Deploy** (top-right).

---

## 4. Configure MQTT TLS 8883 & Email Credentials

1. Double-click the **`AQ-001 Telemetry`** MQTT IN node $\to$ click the pencil icon next to **`AQ MQTT Broker (TLS 8883)`**:
   - **Server:** Verify `${MQTT_BROKER_HOST}` (or enter your broker hostname), **Port:** `8883`.
   - **Enable TLS:** Checked $\to$ edit **`MQTT TLS 1.2+ Root CA`** and upload your broker Root CA certificate (`ca.crt` or HiveMQ ISRG Root X1 PEM).
   - **Security Tab:** Enter your MQTT service credentials (e.g., `svc-backend` / password).
2. Double-click **`Send Alert Email`** (`node-red-node-email`) and enter your SMTP username & App Password.
3. Click **Deploy**.

---

## 5. Open the Live Dashboard

Navigate to **`http://localhost:1880/ui`**:

- **Tab 1 — `LIVE OVERVIEW`:** Big CPCB AQI Gauge (`0–500`) + 6-band CPCB color badge, 6 sensor gauges (`PM2.5`, `PM10`, `CO2`, `CO`, `Temp`, `Humidity`), LWT `ONLINE`/`OFFLINE` indicator, Location, and Last Updated UTC timestamp. Displays `"Waiting for Data..."` until real MQTT packets arrive.
- **Tab 2 — `CHARTS & HISTORY`:** Rolling live charts for `PM2.5 & PM10`, `Temp & Humidity`, and `CPCB AQI`.
- **Tab 3 — `ALERTS & CONTROL`:** Live Alert Log table, editable thresholds (`PM2.5`, `PM10`, `CO2`, `CO`) + Save button, Alert ON/OFF switch, Test Alert button, and Device Command buttons (`REBOOT`, `CALIBRATE`, `OTA UPDATE` publishing to `aqi/devices/AQ-001/cmd`).

---

## 6. Alert Logic Summary (Inside `Alert Engine` Function Node)

- **PM2.5 > 250 (Critical):** Fires immediately with **no cooldown**.
- **PM2.5 > 100 / PM10 > 250 / CO2 > 1000 / CO > 10.0:** Requires **3 consecutive readings** to trigger, uses **10%–15% hysteresis** to clear, and enforces a **15-minute cooldown** per rule to prevent alert spam.
- **Actions:** Publishes to `aqi/alerts/AQ-001` (`QoS 1`), shows Dashboard popup (`ui_toast`), sends **Email** (`node-red-node-email`), sends **Telegram Bot** alert, sends **Twilio SMS** (Critical alerts only), logs to Debug sidebar, appends to the Alert Log table, and sends `{"cmd":"alarm","state":"on|off","severity":"warning|critical"}` to `aqi/devices/AQ-001/cmd` to control the ESP32 **Red LED (`GPIO 26`) & Active Buzzer (`GPIO 27`)**.
