# IP65 Outdoor Enclosure Design — Jaipur Field Ready

> **Target Environment:** Jaipur Outdoor (`48°C` summer heat, dust storms / *loo*, monsoon rain, `10–95% RH`)  
> **Enclosure Rating:** IP65 UV-Stabilized White/Light-Grey ABS or Polycarbonate (`200 × 150 × 80 mm`)

---

## 1. Internal Component Layout & Thermal Zoning

MQ-135 and MQ-7 heaters generate continuous waste heat (~1.5 W combined). To prevent a **+3°C to +4°C false temperature bias** and protect the ESP32/SDS011 in 48°C Jaipur summers, the box is split into **3 thermal zones** with the DHT22 mounted **externally under a radiation shield**:

```text
                  ┌───[ Rain-Hooded Top Exhaust Vent ]───┐
                  │         (Sintered Mesh Screen)       │
    ┌─────────────┴──────────────────────────────────────┴─────────────┐
    │  TOP ZONE (Logic — Isolated by ABS Thermal Baffle)               │
    │   [ ESP32 DevKit V1 ]     [ ADS1115 (0x48) ]   [ Red LED/Buzzer ]│
    │                                                                  │
    │  ═══════════════════ Thermal Baffle (3mm ABS) ═════════════════  │
    │  MIDDLE ZONE (Gas Sensing Chamber — Natural Convection)          │
    │       [ MQ-135 (CO2/VOC) ]         [ MQ-7 (CO, Optional) ]       │
    │                                                                  │
    │  BOTTOM ZONE (Particulate Intake — Direct Ambient Air)           │
    │       [ SDS011 / PMS5003 ]  (Air Inlet Facing DOWN)              │
    │              │                                                   │
    └────┬─────────┴───────────┬──────────────────────────┬────────────┘
         │                     │                          │
    [PG7 Gland]     [Bottom Intake Vent]        [External Shaded Probe]
    5V Power In     (PTFE Hydrophobic Mesh)      DHT22 in Mini Radiation
    (+ Drip Loop)   (Water OUT, Air IN)          Shield (Away from Heat)
```

```mermaid
flowchart TB
    EXH["Top Exhaust Vent\n(Downward Rain Hood + Mesh)"]
    TOP["Top Zone: ESP32 + ADS1115\n+ Red LED (GPIO 26) & Buzzer (GPIO 27)"]
    MID["Middle Zone: MQ-135 & MQ-7\n(Heated Gas Chamber)"]
    BOT["Bottom Zone: SDS011 / PMS5003\n(Inlet Facing Downward)"]
    INT["Bottom Intake Vent\n(Hydrophobic PTFE / 316L Mesh)"]
    EXT["External Shaded Radiation Shield\n(DHT22 Temp/RH — Isolated from Heat)"]
    GLD["PG7 Waterproof Cable Gland\n(5V/2A Power + Drip Loop)"]

    INT -->|"Ambient Air In (No Water)"| BOT
    BOT -->|"Convection + Fan Exhaust"| MID
    MID -->|"Warm Gas Exhaust"| EXH
    TOP -.->|"Thermal Baffle Separation"| MID
    GLD -->|"Regulated 5V Rail"| TOP
    EXT -.->|"GPIO 4 Cable via PG7"| TOP
```

---

## 2. Airflow, Weatherproofing & Heat Management

- **Airflow Path (Water Out, Air In):**
  - **Bottom Intake:** `25 mm` cutout covered with **hydrophobic PTFE membrane or 316L fine stainless-steel sintered mesh** (blocks rain splash and coarse insects while passing `PM2.5`/`PM10`). Connect SDS011 air inlet directly to a short downward-facing silicone tube (`6 mm ID`) behind the mesh.
  - **Top Exhaust:** `20 mm` outlet fitted with a **45° downward-angled rain hood** + insect mesh so heated air from MQ-135/MQ-7 escapes naturally via chimney effect without letting monsoon rain enter.
- **Cable Glands:** Use **PG7 IP68 waterproof nylon cable glands** (`3–6.5 mm` cable range) mounted strictly on the **bottom face** of the box (never top or sides) for 5V power entry, external DHT22 probe, and optional external WiFi antenna pigtail.
- **Jaipur 48°C Heat Management:**
  - Use a **light-grey or white UV-stabilized** enclosure (dark boxes absorb +12–15°C extra solar heat).
  - Separate the ESP32 from MQ heaters with a **3 mm ABS baffle**.
  - Keep **DHT22 outside** the main box inside a white ventilated radiation shield (stacked white PVC plates or Stevenson screen) so internal heater heat never skews temperature or humidity.
- **Mounting:**
  - **Wall Mount:** 4× stainless-steel external mounting lugs + M5 wall anchors.
  - **Pole Mount:** 2× stainless-steel worm-gear hose clamps (`50–100 mm`) through rear mounting slots for streetlight/terrace poles.

---

## 3. Enclosure & Hardware BOM (Approximate Price in INR)

| Item | Specification | Qty | Approx. Price (INR) |
| :--- | :--- | :---: | :---: |
| **IP65 Enclosure Box** | `200 × 150 × 80 mm` UV-stabilized ABS (Light Grey, silicone gasket) | 1 | ₹450 – ₹650 |
| **Intake Filter Mesh** | Hydrophobic PTFE vent patch / 316L stainless mesh (`100 mesh`) | 1 set | ₹150 – ₹250 |
| **PG7 Waterproof Glands** | IP68 Nylon cable glands with locknuts & rubber seals | 3 | ₹90 – ₹120 |
| **Mini Radiation Shield** | White ventilated sensor hood for external DHT22 | 1 | ₹200 – ₹350 |
| **Mounting Hardware** | SS wall brackets + pole-mount U-clamp / hose clamps + M3/M4 SS screws | 1 set | ₹180 – ₹250 |
| **Red Alert LED + Resistor** | 5 mm High-Brightness Red LED + `220 Ω` (1/4 W) resistor + panel holder | 1 | ₹25 – ₹40 |
| **Active Buzzer** | 3.3V–5V Active Piezo Buzzer (water-resistant face mount) | 1 | ₹40 – ₹70 |
| **5V / 2A Regulated PSU** | Surge-protected 5V/2A adapter + 2-core outdoor UV cable | 1 | ₹250 – ₹350 |
| **Silicone Sealant & Standoffs** | Neutral-cure RTV silicone + M3 brass standoffs + thermal baffle sheet | 1 set | ₹150 – ₹220 |
| **Estimated Total (Enclosure + Hardware)** | — | — | **₹1,535 – ₹2,300** |
