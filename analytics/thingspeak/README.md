# ThingSpeak Cloud Analytics Setup Guide

This folder contains the **MATLAB Analysis** scripts for long-term pollution analytics on ThingSpeak. Telemetry is forwarded from **Node-RED** (Option B — Firmware untouched) with a built-in **20-second rate limiter** to respect ThingSpeak's 15-second free-tier update limit.

---

## 1. Create ThingSpeak Channel

1. Sign in to [ThingSpeak](https://thingspeak.com) $\to$ **Channels** $\to$ **My Channels** $\to$ **New Channel**.
2. Name: **`AQ-001 Jaipur Air Quality`**
3. Enable all **8 Fields** with this exact mapping:

| ThingSpeak Field | Parameter | Unit / Values |
| :---: | :--- | :--- |
| **Field 1** | `PM2.5` | `µg/m³` |
| **Field 2** | `PM10` | `µg/m³` |
| **Field 3** | `CO2` | `ppm` |
| **Field 4** | `CO` | `mg/m³` |
| **Field 5** | `Temperature` | `°C` |
| **Field 6** | `Humidity` | `%RH` |
| **Field 7** | `AQI` | `0 – 500` (CPCB NAQI) |
| **Field 8** | `Device Status` | `1` = Online, `0` = Offline |

4. Click **Save Channel** and copy your **Channel ID**, **Write API Key**, and **Read API Key** from the **API Keys** tab.
5. *(Optional for `daily_avg.m`)* Create a second channel named **`AQ-001 Daily Summary`** with 4 fields (`Daily Avg PM2.5`, `Daily Avg PM10`, `Daily Peak PM2.5`, `Daily Peak PM10`).

---

## 2. Configure Node-RED Forwarding (No Hardcoded API Key)

Set `THINGSPEAK_WRITE_API_KEY` as an environment variable before starting Node-RED:

```powershell
$env:THINGSPEAK_WRITE_API_KEY = "YOUR_THINGSPEAK_WRITE_API_KEY"
node-red
```

In [nodered/flows.json](../../nodered/flows.json), `ThingSpeak Forwarder (20s Rate Limit)` automatically:
- Maps live MQTT JSON (`aqi/devices/AQ-001/data`) to `field1`..`field8`.
- Enforces a **20-second minimum interval** (safe margin over ThingSpeak's 15-second limit).
- Sends `POST https://api.thingspeak.com/update.json` using `env.get('THINGSPEAK_WRITE_API_KEY')`.

---

## 3. Deploy MATLAB Analysis Scripts & TimeControl Automation

In ThingSpeak $\to$ **Apps** $\to$ **MATLAB Analysis** $\to$ **New** $\to$ **Custom (no starter code)**:

| Script File | Purpose | Recommended TimeControl Schedule |
| :--- | :--- | :--- |
| [daily_avg.m](./daily_avg.m) | Computes 24h average & peak `PM2.5` / `PM10` and writes to Summary Channel | **Daily at 23:55 IST** |
| [aqi_category.m](./aqi_category.m) | Computes CPCB NAQI sub-indices, Category, and Hex Color from latest reading | **Every 15 Minutes** |
| [high_risk_prediction.m](./high_risk_prediction.m) | Analyzes last 7 days in 2-hour IST bins to predict high-risk `PM2.5 > 100` intervals | **Daily at 06:00 IST** |

For each script:
1. Paste the `.m` file contents into MATLAB Analysis and fill in `readChannelID` / `readAPIKey` (and `summaryChannelID` / `summaryWriteKey` for `daily_avg.m`).
2. Click **Save and Run** to verify output in the MATLAB Output pane.
3. Click **TimeControl** at the bottom of the script page $\to$ set the schedule from the table above $\to$ **Save TimeControl**.
