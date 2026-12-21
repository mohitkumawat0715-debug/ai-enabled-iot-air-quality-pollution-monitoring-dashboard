# Grafana City Map Dashboard Setup (Document Only)

> **Purpose:** Visualize all Jaipur air quality stations (`AQ-001` .. `AQ-005+`) on an interactive city map powered directly by **InfluxDB 2.x**.

---

## 1. Prerequisites
- Running InfluxDB 2.x (InfluxDB Cloud Free Tier or native local install, `org: airquality`, `bucket: raw_5s`).
- Grafana OSS (Grafana Cloud Free Tier or native local install on port `3001`).

---

## 2. Add InfluxDB 2.x Data Source in Grafana
1. Open Grafana $\to$ **Connections** $\to$ **Data Sources** $\to$ **Add data source** $\to$ **InfluxDB**.
2. Configure:
   - **Query Language:** `Flux`
   - **URL:** `http://influxdb:8086`
   - **Organization:** `airquality`
   - **Token:** `${INFLUX_TOKEN}`
   - **Default Bucket:** `raw_5s`
3. Click **Save & Test**.

---

## 3. Configure Jaipur Geomap / Worldmap Panel
1. Create a new Dashboard $\to$ **Add Visualization** $\to$ select **Geomap** (built-in successor to Worldmap Panel).
2. **Map View Settings:**
   - **View:** Coordinates $\to$ Latitude `26.9124`, Longitude `75.7873`, Zoom `12` (centers on Jaipur).
   - **Basemap:** OpenStreetMap or CartoDB Dark.
3. **Flux Query (Latest AQI & PM2.5 per Station):**
   ```flux
   from(bucket: "raw_5s")
     |> range(start: -15m)
     |> filter(fn: (r) => r._measurement == "air_quality")
     |> filter(fn: (r) => r._field == "aqi" or r._field == "pm25" or r._field == "pm10")
     |> last()
     |> pivot(rowKey: ["device_id", "location"], columnKey: ["_field"], valueColumn: "_value")
   ```
4. **Join Station Coordinates:**
   - Use Grafana **Transformations** $\to$ **Lookup fields from resource** (upload [device-registry.csv](./device-registry.csv) or join on `device_id` to map `latitude` & `longitude`).
5. **Marker Layer & CPCB Color Thresholds:**
   - **Location Mode:** Coords (`latitude`, `longitude`)
   - **Color Field:** `aqi`
   - **Thresholds (CPCB 6-Band):**
     - `0`: `#00B050` (Good)
     - `51`: `#92D050` (Satisfactory)
     - `101`: `#FFFF00` (Moderately Polluted)
     - `201`: `#FF9900` (Poor)
     - `301`: `#FF0000` (Very Poor)
     - `401`: `#C00000` (Severe)
   - **Tooltip:** Show `device_id`, `location`, `aqi`, `pm25`, and `pm10`.

---

## 4. Recommended Multi-Panel Layout
- **Top Full-Width:** Jaipur Geomap Panel (live color-coded pins).
- **Middle Left:** Multi-Station `PM2.5` Comparison Time-Series (`group by device_id`).
- **Middle Right:** Station Leaderboard Table (sorted by highest current AQI).
- **Bottom:** 7-Day Hour-vs-Day Pollution Heatmap (identifies Jaipur morning/evening rush spikes).
