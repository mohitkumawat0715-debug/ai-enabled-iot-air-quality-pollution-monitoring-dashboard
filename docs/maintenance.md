# Preventive Maintenance Schedule — Outdoor Air Quality Node

> **Target Site:** Jaipur Outdoor (high dust load, `48°C` summer heat, monsoon humidity)  
> Regular maintenance prevents dust clogging in optical PM chambers and compensates for long-term semiconductor (`SnO2`) drift.

---

## 1. Maintenance Matrix

| Interval | Component(s) | Maintenance Action | Warning Signs of Neglect |
| :--- | :--- | :--- | :--- |
| **Monthly** | Intake Filter Mesh + SDS011 Air Inlet | Brush external PTFE/stainless mesh gently with a soft dry paintbrush; use a **low-pressure hand air blower** on the SDS011 inlet/exhaust *(never blow high-pressure compressed air directly into the laser chamber)*. | `PM2.5` readings artificially drop or flatten during dusty days. |
| **Every 3 Months** *(Pre/Post Monsoon)* | PG7 Cable Glands, IP65 Gasket Seal, Rain Hood, DHT22 Cap | Check silicone lid gasket for cracks; verify PG7 glands are tight and drip loop is intact; inspect external DHT22 radiation shield & breathable filter cap for insects/spiderwebs. | Moisture condensation inside box; `DHT22` returning `NaN` or stuck at `99.9% RH`. |
| **Every 6 Months** | MQ-135 & MQ-7 Gas Sensors + SDS011 Offset | Re-run clean-air `R0` calibration (`CALIBRATE` command in Node-RED Tab 3) to correct `SnO2` baseline drift; compare 24h `PM2.5` average against nearest Jaipur CPCB station and update `calibration.h` if error > 10%. | `CO2` baseline drifting upward (>650 ppm outdoors) or downward (<350 ppm). |
| **Every 12 Months** | PTFE/Sintered Filter Mesh, SDS011 Fan/Laser, 5V PSU | Replace intake filter mesh; inspect SDS011 fan noise/RPM (laser lifespan ~8,000–10,000h continuous); verify 5V/2A PSU outputs `4.95–5.15V` under load. | Frequent brownout resets; erratic `PM2.5` spikes; audible fan rattle. |

---

## 2. Field Maintenance Log Template

| Date | Device ID | Interval | Tasks Completed | Mesh / Parts Replaced | Post-Check Status (`ONLINE` / `RSSI`) | Technician |
| :--- | :---: | :---: | :--- | :--- | :---: | :--- |
| `YYYY-MM-DD` | `AQ-001` | Monthly | Cleaned mesh & SDS011 inlet | None | — | — |
| `YYYY-MM-DD` | `AQ-001` | 3-Month | Checked IP65 seal, PG7 glands, DHT22 shield | None | — | — |
| `YYYY-MM-DD` | `AQ-001` | 6-Month | MQ-135 clean-air `R0` recalibration + CPCB check | None | — | — |
| `YYYY-MM-DD` | `AQ-001` | 12-Month | Replaced intake PTFE mesh + PSU load test | PTFE Mesh | — | — |
