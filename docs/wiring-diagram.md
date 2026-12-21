# ESP32 Hardware Wiring & Sensor Profile Guide

> **Scope:** Step 2 (Sensor Working Principles) & Step 3 (ESP32 Circuit & Wiring Connections)  
> **Hardware:** ESP32 DevKit V1, SDS011 (or PMS5003), MQ-135, MQ-7 (optional), DHT22, ADS1115 (optional production ADC)

---

## 1. Sensor Profile & Working Principles Summary

| Sensor | Sensing Physics | Output Interface | Primary Contribution | Calibration / Compensation |
| :--- | :--- | :--- | :--- | :--- |
| **SDS011 / PMS5003** | Mie Laser Scattering (650 nm laser + photodiode) | Digital UART (9600 bps, 3.3V TTL) | `PM2.5` & `PM10` (`µg/m³`) — primary CPCB AQI drivers | Factory calibrated; apply RH correction above 75% RH; duty-cycle fan/laser for longevity |
| **MQ-135** | Heated Tin Dioxide (`SnO2`) Chemiresistor | Analog (`0–5V`) $\to$ Voltage Divider $\to$ `ADC1` / ADS1115 | `CO2`-eq, `NH3`, `NOx`, smoke, VOCs | 24–48h initial burn-in; calibrate `R0` in fresh outdoor air (~400 ppm); Temp/RH compensation via DHT22 |
| **MQ-7** *(Optional)* | Heated `SnO2` (Dual-Voltage Heater Cycle) | Analog (`0–5V`) $\to$ Voltage Divider $\to$ `ADC1` / ADS1115 | Carbon Monoxide (`CO`, `mg/m³`) | 60s @ 5V purge / 90s @ 1.4V sense cycle via MOSFET PWM |
| **DHT22 (AM2302)** | Capacitive RH + NTC Thermistor | Digital 1-Wire GPIO (`3.3V`) | Ambient Temp (`°C`) & Humidity (`%RH`) | Used to compensate MQ-135, MQ-7, and optical PM humidity drift |

---

## 2. Power & Voltage Safety Rules

1. **3.3V Logic Only:** ESP32 GPIOs are **not 5V tolerant**. Step down 5V analog outputs (MQ-135 / MQ-7) to $\le 3.3\text{V}$ with a `10 kΩ / 20 kΩ` resistor voltage divider.
2. **Use `ADC1` Only (Never `ADC2`):** ESP32 `ADC2` pins are unavailable when WiFi is active. Always use **`ADC1` (`GPIO 32–39`)** or an external **ADS1115 (I2C)**.
3. **External Regulated 5V / 2A Power Supply:** Peak draw is ~900 mA – 1.2 A (ESP32 WiFi TX spikes ~450 mA + MQ-135 heater ~150 mA + SDS011 fan/laser ~100 mA + MQ-7 ~150 mA). Do **not** power heaters or fans from the ESP32 `3.3V` pin.
4. **Common Ground & Decoupling:** Connect all `GND` pins to a shared ground rail. Place a **470 µF electrolytic + 100 nF ceramic capacitor** across the 5V rail near ESP32 `VIN` to prevent brownout resets.

---

## 3. Master ESP32 Wiring Table

| Sensor / Module | Module Pin | ESP32 Pin / Rail | Notes / Signal Conditioning |
| :--- | :--- | :--- | :--- |
| **Power Supply** | `+5V` | External `5V` Rail & ESP32 `VIN` (5V) | Regulated `5V / 2A` adapter |
| **Power Supply** | `GND` | Common `GND` Rail & ESP32 `GND` | Shared ground across all modules |
| **SDS011 (PM2.5/PM10)** | `5V` | External `5V` Rail | Stable 5V required for fan & laser diode |
| **SDS011** | `GND` | Common `GND` | — |
| **SDS011** | `TXD` | **`GPIO 16` (`RX2`)** | UART2 RX (`9600 bps`, 3.3V TTL) |
| **SDS011** | `RXD` | **`GPIO 17` (`TX2`)** | UART2 TX (for sleep/wake duty cycling) |
| **DHT22 (Temp/RH)** | `VCC` | ESP32 `3.3V` | Clean 3.3V logic |
| **DHT22** | `GND` | Common `GND` | — |
| **DHT22** | `DATA` | **`GPIO 4`** | Add `10 kΩ` pull-up resistor to `3.3V` if using bare 4-pin sensor |
| **MQ-135 (Gas/CO2-eq)** | `VCC` | External `5V` Rail | Internal heater draws ~150 mA continuously |
| **MQ-135** | `GND` | Common `GND` | — |
| **MQ-135** *(Prototype)* | `AO` | **`GPIO 34` (`ADC1_CH6`)** | Through **`10 kΩ / 20 kΩ` voltage divider** (scales `5V` $\to$ `3.33V`) |
| **MQ-135** *(Production)* | `AO` | **ADS1115 `A0`** | Through `10 kΩ / 20 kΩ` divider; ADS1115 `VDD` $\to$ `3.3V`, `SDA` $\to$ `GPIO 21`, `SCL` $\to$ `GPIO 22`, `ADDR` $\to$ `GND` (`0x48`) |
| **MQ-7** *(Optional CO)* | `AO` | **`GPIO 35` (`ADC1_CH7`)** or **ADS1115 `A1`** | Through `10 kΩ / 20 kΩ` divider; heater PWM on `GPIO 25` via MOSFET |
| **Red Alert LED** *(Step 7)* | `Anode (+)` / `Cathode (-)` | **`GPIO 26`** / Common `GND` | Series `220 Ω` current-limiting resistor; ON for Warning & Critical alerts |
| **Active Buzzer** *(Step 7)* | `VCC (+)` / `GND (-)` | **`GPIO 27`** / Common `GND` | 3.3V active buzzer (or NPN transistor driver if 5V buzzer); ON for Critical alerts |

---

## 4. MQ-135 Analog Voltage Divider

```text
MQ-135 (AO: 0–5V) ────[ R1 = 10 kΩ ]────┬────> ESP32 GPIO 34 (or ADS1115 A0)
                                        │      (Max: 3.33V safe)
                                   [ R2 = 20 kΩ ]
                                        │
                                       GND
```

$$V_{\text{ADC}} = V_{\text{AO}} \times \frac{R_2}{R_1 + R_2} = V_{\text{AO}} \times \frac{20}{30} \approx 0.667 \times V_{\text{AO}}$$

In firmware, multiply the measured ADC voltage by `1.5` to recover the true `0–5V` MQ-135 output.

---

## 5. Wiring Schematic Diagram

```mermaid
flowchart LR
    PSU["5V / 2A Power Supply\n(+470uF & 100nF Caps)"]

    subgraph SENSORS["Sensors"]
        SDS["SDS011\n(PM2.5 / PM10)"]
        DHT["DHT22\n(Temp / RH)"]
        MQ["MQ-135\n(CO2-eq / VOC)"]
        DIV["Voltage Divider\n(R1=10k, R2=20k)"]
        ADS["ADS1115 ADC\n(Optional Production)"]
    end

    ESP["ESP32 DevKit V1\n(3.3V Logic)"]

    PSU -->|"5V Rail"| SDS
    PSU -->|"5V Rail"| MQ
    PSU -->|"5V to VIN"| ESP

    SDS -->|"TXD -> GPIO 16 (RX2)"| ESP
    ESP -->|"GPIO 17 (TX2) -> RXD"| SDS

    ESP -->|"3.3V Power"| DHT
    DHT -->|"DATA (+10k Pull-up) -> GPIO 4"| ESP

    MQ -->|"AO (0-5V)"| DIV
    DIV -->|"0-3.33V (Direct)"| ESP
    DIV -.->|"0-3.33V (I2C Opt)"| ADS
    ADS -.->|"SDA:21 / SCL:22"| ESP
```

---

## 6. Pre-Power-On Bench Checklist

- [ ] **No Shorts:** Multimeter continuity check confirms `5V` and `GND` are not shorted.
- [ ] **Divider Verified:** With MQ-135 powered alone, divider output measures **< 3.3V** before connecting to `GPIO 34` / `ADS1115`.
- [ ] **UART Crossover:** SDS011 `TXD` connects to ESP32 `GPIO 16 (RX2)` and `RXD` to `GPIO 17 (TX2)`.
- [ ] **Common Ground:** Continuity confirmed across PSU, ESP32, SDS011, DHT22, and MQ-135 `GND` pins.
