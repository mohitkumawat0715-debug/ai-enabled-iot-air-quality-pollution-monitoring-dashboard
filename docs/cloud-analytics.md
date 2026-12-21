# Cloud Analytics Architecture — ThingSpeak vs. AWS IoT

> **Scope:** Step 6 — Long-term pollution storage, pattern analysis, and high-risk interval prediction.  
> **Active Prototype Implementation:** ThingSpeak + MATLAB Analysis (forwarded via Node-RED every 20s).  
> **Production Scale Blueprint:** AWS IoT Core + DynamoDB + S3 + AWS QuickSight *(Documented below; not deployed in Step 6).*

---

## 1. Prototype Analytics: ThingSpeak + Node-RED Forwarding

- **Why Node-RED Forwarding (Option B)?** Keeps ESP32 firmware lean and focused solely on MQTT TLS `8883` (`aqi/devices/AQ-001/data`), while Node-RED handles the **20-second rate limiter** (ThingSpeak Free tier enforces max 1 update / 15 seconds) and forwards `field1`–`field8` over HTTPS (`POST https://api.thingspeak.com/update.json`).
- **Automated Analytics:** ThingSpeak **MATLAB Analysis + TimeControl** runs:
  - `daily_avg.m` (24h average & peak PM2.5/PM10 $\to$ Summary Channel)
  - `aqi_category.m` (CPCB NAQI category + hex color)
  - `high_risk_prediction.m` (7-day 2-hour IST window exceedance analysis for `PM2.5 > 100`)

---

## 2. Production Scale Alternative: AWS IoT Architecture (Document Only)

```mermaid
flowchart LR
    ESP["ESP32 Fleet (10–1,000+ Nodes)\nMQTT over mTLS (Port 8883)"]
    IOT["AWS IoT Core\n(Topic: aqi/devices/+/data)"]
    RULE["AWS IoT Rules Engine\n(SQL Filter & Routing)"]
    DDB["Amazon DynamoDB\n(PK: device_id, SK: timestamp\npm25, pm10, co2, co, aqi)"]
    FH["Kinesis Data Firehose -> S3\n(Parquet Partitioned by Date)"]
    ATH["Amazon Athena\n(SQL Aggregation Layer)"]
    QS["Amazon QuickSight\n(Hour vs Day Pollution Heatmaps)"]

    ESP --> IOT --> RULE
    RULE -->|"Real-Time Operational Store"| DDB
    RULE -->|"Long-Term Analytical Lake"| FH --> ATH --> QS
    DDB -.->|"Direct / ETL Export"| QS
```

### DynamoDB Table Schema (Operational Time-Series)
- **Partition Key (`PK`):** `device_id` (`String`, e.g., `AQ-001`)
- **Sort Key (`SK`):** `timestamp` (`String`, ISO-8601 UTC, e.g., `2026-12-19T12:45:05Z`)
- **Attributes:** `location`, `pm25`, `pm10`, `co2`, `co`, `temp`, `humidity`, `aqi`, `ttl` (epoch expiration for automatic lifecycle cleanup)

### AWS QuickSight Hour-vs-Day Heatmap Logic
To visualize recurring pollution spikes (e.g., morning/evening traffic rush or night-time biomass burning) across a city fleet:

1. **Calculated Fields / Athena SQL View:**
   ```sql
   SELECT
     device_id,
     location,
     day_of_week(from_iso8601_timestamp(timestamp) AT TIME ZONE 'Asia/Kolkata') AS day_num,
     format_datetime(from_iso8601_timestamp(timestamp) AT TIME ZONE 'Asia/Kolkata', 'EEE') AS day_name,
     hour(from_iso8601_timestamp(timestamp) AT TIME ZONE 'Asia/Kolkata') AS hour_of_day,
     AVG(pm25) AS avg_pm25,
     AVG(aqi)  AS avg_aqi,
     COUNT(*)  AS sample_count
   FROM air_quality_telemetry
   WHERE from_iso8601_timestamp(timestamp) >= current_timestamp - INTERVAL '30' DAY
   GROUP BY 1, 2, 3, 4, 5;
   ```
2. **QuickSight Visual Configuration:**
   - **Visual Type:** Heat Map
   - **Rows:** `day_name` (`Mon` $\to$ `Sun`, sorted by `day_num`)
   - **Columns:** `hour_of_day` (`00` $\to$ `23`)
   - **Color Value:** `avg_pm25` (or `avg_aqi`) with CPCB conditional gradient (`#00B050` $\to$ `#FFFF00` $\to$ `#FF9900` $\to$ `#FF0000` $\to$ `#C00000`)
   - **Filters:** `location` (e.g., `Jaipur`), `device_id`, date range (`Last 7d / 30d / 90d`)

---

## 3. ThingSpeak vs. AWS IoT Comparison

| Criteria | ThingSpeak (MATLAB) | AWS IoT Core + DynamoDB + QuickSight |
| :--- | :--- | :--- |
| **Best Stage** | **Prototype / Pilot (1–5 devices)** | **Production Scale (10–10,000+ devices)** |
| **Setup Speed** | Minutes (channel + API key + 3 MATLAB scripts) | Hours/Days (IAM, X.509 certs, IoT Rules, Athena/QuickSight) |
| **Ingestion Rate Limit** | **1 update / 15 sec** (Free tier) | Millions of messages/sec (no 15s cap) |
| **Cost** | Free for small non-commercial pilots | Pay-as-you-go (~$10–$50/mo for 100 devices + QuickSight seat) |
| **Security & Auth** | Channel Write/Read API keys | X.509 mutual TLS (mTLS) per device + fine-grained IAM policies |
| **Analytics & BI** | Built-in MATLAB scripts + TimeControl | SQL (Athena), QuickSight Heatmaps, SageMaker ML forecasting |
| **Multi-Device Fleet** | 1 channel per device (manual management) | Single unified pipeline & fleet-wide city aggregation |

**Recommendation:** Use **ThingSpeak** now for rapid prototyping, MATLAB pattern validation, and single-station (`AQ-001`) analytics. Migrate the analytics sink to **AWS IoT Core + DynamoDB/S3 + QuickSight** when scaling beyond 10 stations or requiring city-wide Hour-vs-Day BI heatmaps.
