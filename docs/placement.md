# Field Placement Guide — Jaipur Outdoor Deployment

> **Objective:** Capture representative ambient community air quality while protecting sensors from Jaipur's `48°C` summer sun, dust storms, and monsoon rain.

---

## 1. Mandatory Site Selection Rules

| Parameter | Requirement | Why (Engineering Rationale) |
| :--- | :--- | :--- |
| **Installation Height** | **`1.5 m – 2.0 m`** above ground | Human breathing zone. Below 1 m picks up local ground dust; above 4 m misses street-level pollution. |
| **Sunlight & Orientation** | **North-facing wall** or permanent shade | Direct Jaipur West/South sunlight heats enclosures past `55°C`, degrading the SDS011 laser diode and skewing DHT22 readings. |
| **Local Pollution Clearances** | **Min `3 m` away** from localized sources | Keep clear of kitchen exhausts/chimneys, AC outdoor condensers, diesel generators, garbage bins, and idling vehicle tailpipes. |
| **Ventilation / Airflow** | **Open ambient air** (min `1 m` clearance in front) | Never mount inside closed glass balconies, recessed wall corners, or behind dense foliage where air stagnates. |
| **Rain & Wind Protection** | Sheltered overhang / eaves preferred | Protects intake mesh from driving monsoon rain while keeping full ambient airflow. |
| **Power & Drip Loop** | Nearby sheltered `230V AC` socket for `5V/2A` PSU | Form a **U-shaped drip loop** on the 5V cable before entering the bottom PG7 gland so rainwater drips off instead of wicking into the box. |
| **WiFi Signal Strength** | **`RSSI >= -75 dBm`** at mounting point | Verify via smartphone or ESP32 Serial/Dashboard `status` heartbeat before permanent drilling. |

---

## 2. Pre-Installation & Commissioning Checklist

Complete and archive these items for every deployed station (`AQ-001`, `AQ-002`, ...):

- [ ] **Pre-Install Site Photo:** Wide-angle photo showing wall/pole orientation, shade cover, and `>= 3 m` clearance from exhausts/AC units.
- [ ] **GPS Coordinates Logged:** Record exact `Latitude, Longitude` (6 decimal places) and neighborhood name (e.g., `Mansarovar, Jaipur`) in the Device Registry.
- [ ] **Height Verification Photo:** Photo with measuring tape confirming enclosure center is `1.5 m – 2.0 m` above ground.
- [ ] **Orientation Check:** Verified North-facing or shaded all day (checked at 12:00 PM & 3:30 PM local sun angle).
- [ ] **Waterproofing Check:** All PG7 glands tightened on bottom face; 5V power cable has a downward drip loop; SDS011 inlet points downward.
- [ ] **Signal & Telemetry Check:** Device publishes `online` on `aqi/devices/AQ-001/status` with `RSSI >= -75 dBm` and valid readings on `aqi/devices/AQ-001/data`.
