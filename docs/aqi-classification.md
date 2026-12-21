# CPCB NAQI Classification & Formula Reference (India)

> **Standard Used:** India **CPCB National Air Quality Index (NAQI)** — 6-Band Classification.  
> **US EPA AQI is NOT used** in this project (deployment target: Jaipur, India).  
> **Single Source of Truth:** [analytics/aqi/aqi_breakpoints.json](../analytics/aqi/aqi_breakpoints.json)

---

## 1. CPCB Sub-Index Linear Interpolation Formula

For each CPCB pollutant $p \in \{\text{PM}_{2.5},\, \text{PM}_{10},\, \text{CO}\}$:

$$I_p = \frac{I_{\text{Hi}} - I_{\text{Lo}}}{C_{\text{Hi}} - C_{\text{Lo}}} \times (C - C_{\text{Lo}}) + I_{\text{Lo}}$$

- $C$ = measured concentration
- $C_{\text{Lo}}, C_{\text{Hi}}$ = concentration breakpoints bracketing $C$
- $I_{\text{Lo}}, I_{\text{Hi}}$ = corresponding AQI index breakpoints

**Overall AQI & Dominant Pollutant:**

$$\text{AQI} = \max\left(I_{\text{PM2.5}},\; I_{\text{PM10}},\; I_{\text{CO}}\right)$$

The **Dominant Pollutant** is whichever pollutant produces the maximum sub-index.

---

## 2. CPCB 6-Band Classification & Breakpoint Table

| AQI Range | CPCB Category | Hex Color | PM2.5 (`µg/m³`, 24h) | PM10 (`µg/m³`, 24h) | CO (`mg/m³`, 8h) | Health Impact |
| :---: | :--- | :---: | :---: | :---: | :---: | :--- |
| `0 – 50` | **Good** | `#00B050` | `0 – 30` | `0 – 50` | `0.0 – 1.0` | Minimal impact — air quality is satisfactory. |
| `51 – 100` | **Satisfactory** | `#92D050` | `31 – 60` | `51 – 100` | `1.1 – 2.0` | Minor breathing discomfort to sensitive people. |
| `101 – 200` | **Moderately Polluted** | `#FFFF00` | `61 – 90` | `101 – 250` | `2.1 – 10.0` | Breathing discomfort to people with lungs, asthma, and heart diseases. |
| `201 – 300` | **Poor** | `#FF9900` | `91 – 120` | `251 – 350` | `10.1 – 17.0` | Breathing discomfort to most people on prolonged exposure. |
| `301 – 400` | **Very Poor** | `#FF0000` | `121 – 250` | `351 – 430` | `17.1 – 34.0` | Respiratory illness on prolonged exposure. |
| `401 – 500` | **Severe** | `#C00000` | `> 250` | `> 430` | `> 34.0` | Affects healthy people and seriously impacts those with existing diseases. |

*(Note: Continuous breakpoint boundaries—e.g. `30.0`, `60.0`, `90.0`—are used in code so fractional values like `30.5` never fall into a gap.)*

---

## 3. Worked Calculation Examples

1. **Jaipur Evening Reading (`PM2.5 = 112.4`, `PM10 = 186.2`, `CO = 2.4`):**
   - $I_{\text{PM2.5}} = \frac{300 - 201}{120 - 90} \times (112.4 - 90) + 201 = 3.3 \times 22.4 + 201 = 274.92 \approx \mathbf{275}$
   - $I_{\text{PM10}} = \frac{200 - 101}{250 - 100} \times (186.2 - 100) + 101 = 157.89 \approx \mathbf{158}$
   - $I_{\text{CO}} = \frac{200 - 101}{10.0 - 2.0} \times (2.4 - 2.0) + 101 = 105.95 \approx \mathbf{106}$
   - **Overall AQI:** $\max(275, 158, 106) = \mathbf{275}$ (**Poor**, `#FF9900`, Dominant: `pm25`)

2. **Severe Episode (`PM2.5 = 270.0`):**
   - $I_{\text{PM2.5}} = \frac{500 - 401}{500 - 250} \times (270 - 250) + 401 = 408.92 \approx \mathbf{409}$ (**Severe**, `#C00000`)

3. **Clean Morning (`PM2.5 = 45.0`):**
   - $I_{\text{PM2.5}} = \frac{100 - 51}{60 - 30} \times (45 - 30) + 51 = 75.5 \approx \mathbf{76}$ (**Satisfactory**, `#92D050`)
