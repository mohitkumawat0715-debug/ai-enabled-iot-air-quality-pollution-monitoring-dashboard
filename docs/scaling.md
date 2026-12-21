# Multi-Node Scaling Architecture — Jaipur City Air Quality Network

> **Current State:** 1 Live Pilot Node (`AQ-001`, Jaipur) — **DO NOT break or modify.**  
> **Target State:** $N$-Node City/Campus Network (`AQ-001` .. `AQ-005+`) using zero-touch topic isolation and centralized mapping.

---

## 1. Single-Node to Multi-Node Evolution

```mermaid
flowchart LR
    subgraph FLEET["Jaipur Sensor Fleet (N Nodes)"]
        N1["AQ-001 (Live)\nJaipur Pilot"]
        N2["AQ-002 (Planned)\nMNIT Campus"]
        N3["AQ-003 (Planned)\nC-Scheme"]
        N4["AQ-004 (Planned)\nMalviya Nagar"]
        N5["AQ-005 (Planned)\nJhotwara Industrial"]
    end

    BROKER["MQTT Broker (TLS 8883)\nTopic: aqi/devices/+/data\nPer-Device ACL (%u)"]
    BE["Node.js Backend\nShared Sub + Zod + CPCB AQI"]
    NR["Node-RED Multi-Node\n(flows-multi-node.json)"]
    INFLUX["InfluxDB 2.x\n(Tag: device_id)"]
    FS["Firestore Registry\n(Doc ID: device_id)"]
    MAP["Grafana / Worldmap\nJaipur City AQI Map"]

    N1 --> BROKER
    N2 --> BROKER
    N3 --> BROKER
    N4 --> BROKER
    N5 --> BROKER

    BROKER --> BE
    BROKER --> NR
    BE --> INFLUX
    BE --> FS
    INFLUX --> MAP
    NR --> MAP
```

---

## 2. Why Zero Core Rewrites Are Needed

1. **Generic MQTT Topic Design (Already Live):**
   - Telemetry: `aqi/devices/<DEVICE_ID>/data`
   - Status / LWT: `aqi/devices/<DEVICE_ID>/status`
   - Remote Commands: `aqi/devices/<DEVICE_ID>/cmd`
   - Alerts: `aqi/alerts/<DEVICE_ID>`
   - Onboarding `AQ-002` requires **zero firmware code changes**—only setting `DEVICE_ID`, `DEVICE_LOCATION`, and unique `MQTT_USERNAME`/`MQTT_PASSWORD` in `firmware/include/secrets.h`.
2. **Broker ACLs (Already Zero-Trust):**
   - `infra/mosquitto/acl.conf` uses `pattern write aqi/devices/%u/data`, automatically isolating every new device to its own topic subtree.
3. **Backend Primary Key Verification (`device_id`):**
   - **Verified in `backend/src/services/telemetry.service.ts`:**
     - **InfluxDB:** `device_id` is indexed as a **Tag** (`.tag('device_id', reading.device_id)`), enabling fast per-node and fleet-wide Flux queries.
     - **Firestore:** `db.collection('devices').doc(reading.device_id)` uses `device_id` as the **Primary Key (Document ID)**.
     - **Alert Engine:** State & 15-min cooldown keys are scoped by `${deviceId}:${ruleId}` so alerts on `AQ-005` never interfere with `AQ-001`.
     - **MQTT Subscriber:** Already subscribes to wildcard `aqi/devices/+/data` (and supports MQTT v5 `$share/ingest-workers/...` for horizontal scaling).

---

## 3. Jaipur 5-Node Device Registry

Full registry maintained in [device-registry.csv](./device-registry.csv):

| Device ID | Location | Coordinates (Lat, Lon) | Zone Type | Status |
| :---: | :--- | :---: | :--- | :---: |
| **`AQ-001`** | Jaipur (Pilot Station) | `26.9124, 75.7873` | Residential | **Live** |
| **`AQ-002`** | MNIT Campus Jaipur | `26.8640, 75.8108` | Campus | Planned |
| **`AQ-003`** | C-Scheme Jaipur | `26.9068, 75.8065` | Commercial | Planned |
| **`AQ-004`** | Malviya Nagar Jaipur | `26.8549, 75.8243` | Residential | Planned |
| **`AQ-005`** | Jhotwara Industrial Area | `26.9482, 75.7367` | Industrial | Planned |

---

## 4. Onboarding Runbook for Adding a New Node (e.g., `AQ-002`)
1. Add `AQ-002` credentials to Mosquitto (`mosquitto_passwd -b passwd AQ-002 <strong_pass>`).
2. Flash ESP32 with `firmware/include/secrets.h` updated to `DEVICE_ID "AQ-002"` and `DEVICE_LOCATION "MNIT Campus Jaipur"`.
3. Complete 24h burn-in & co-location calibration ([calibration.md](./calibration.md)) and update `docs/device-registry.csv` status to `Live`.
4. Node automatically appears on Backend API (`GET /api/devices`), Node-RED Multi-Node Map (`nodered/flows-multi-node.json`), and Grafana City Map.
