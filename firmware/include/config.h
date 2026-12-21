#pragma once

#include <Arduino.h>

// Include local credentials (copy secrets.h.example -> secrets.h)
#if __has_include("secrets.h")
  #include "secrets.h"
#else
  #warning "secrets.h not found — using placeholder definitions from secrets.h.example"
  #include "secrets.h.example"
#endif

// ============================================================================
// Firmware Metadata
// ============================================================================
#define FW_VERSION                  "1.0.0"

// ============================================================================
// Hardware Pinout (STRICTLY matches docs/wiring-diagram.md)
// ============================================================================
// SDS011 Particulate Matter Sensor (UART2, 9600 bps, 3.3V TTL)
#define PIN_SDS011_RX               16   // ESP32 RX2 <- SDS011 TXD
#define PIN_SDS011_TX               17   // ESP32 TX2 -> SDS011 RXD
#define SDS011_BAUD                 9600

// DHT22 Temperature & Humidity Sensor (Digital 1-Wire, 10k pull-up to 3.3V)
#define PIN_DHT22_DATA              4

// ADS1115 16-bit I2C ADC (0x48, ADDR -> GND)
#define PIN_I2C_SDA                 21
#define PIN_I2C_SCL                 22
#define ADS1115_I2C_ADDR            0x48
#define ADS_CH_MQ135                0    // ADS1115 A0 <- MQ-135 AO via 10k/20k divider
#define ADS_CH_MQ7                  1    // ADS1115 A1 <- MQ-7 AO via 10k/20k divider

// MQ-7 Optional Carbon Monoxide Sensor (Modular toggle: 1 = enabled, 0 = disabled)
#define ENABLE_MQ7                  1
#define PIN_MQ7_HEATER_PWM          25   // MOSFET gate for 5V / 1.4V heater cycle
#define MQ7_PWM_CHANNEL             0
#define MQ7_PWM_FREQ_HZ             5000
#define MQ7_PWM_RES_BITS            8
#define MQ7_PURGE_DUTY              255  // 100% duty -> 5.0V purge (60s)
#define MQ7_SENSE_DUTY              71   // ~28% duty -> 1.4V sense (90s)
#define MQ7_PURGE_DURATION_MS       60000UL
#define MQ7_SENSE_DURATION_MS       90000UL
#define MQ7_SAMPLE_WINDOW_MS        5000UL  // Sample during final 5s of 1.4V sense phase

// Local Alert Actuators (Step 7: Red LED + Active Buzzer)
#define PIN_ALERT_LED               26   // Red LED via 220 Ohm resistor -> GND
#define PIN_ALERT_BUZZER            27   // Active 3.3V Buzzer (or NPN driver)
#define LOCAL_CRITICAL_PM25         250.0f // Offline fail-safe LED trigger threshold

// ============================================================================
// Analog Signal Conditioning & Sensor Calibration Constants
// ============================================================================
// Voltage Divider: R1 = 10 kOhm, R2 = 20 kOhm -> V_ao = V_adc * (R1 + R2) / R2 = 1.5
#define VOLTAGE_DIVIDER_RATIO       1.5f
#define SENSOR_SUPPLY_VOLTS         5.0f

// MQ-135 Parameters (datasheet power-law curve for CO2-eq)
#define MQ135_RL_KOHM               10.0f
#define MQ135_DEFAULT_R0_KOHM       76.63f   // Baseline clean-air R0 (~400 ppm CO2)
#define MQ135_CURVE_A               116.6020682f
#define MQ135_CURVE_B               -2.769034857f
#define MQ135_ATMOSPHERIC_CO2_PPM   420.0f   // Outdoor fresh-air reference for R0 calibration
#define MQ135_BURNIN_HOURS          24UL     // 24h burn-in before auto-calibrating R0
#define MQ135_WARMUP_MS             180000UL // 3-min heater warm-up on cold boot

// MQ-7 Parameters (datasheet curve for CO ppm -> converted to mg/m3 for CPCB)
#define MQ7_RL_KOHM                 10.0f
#define MQ7_DEFAULT_R0_KOHM         10.0f
#define MQ7_CURVE_A                 99.042f
#define MQ7_CURVE_B                 -1.518f
#define CO_PPM_TO_MGM3              1.145f   // 1 ppm CO = 1.145 mg/m3 at 25 C, 1 atm

// ============================================================================
// Timing, Filtering & Offline Buffering
// ============================================================================
#define SAMPLE_INTERVAL_MS          5000UL   // Publish telemetry every 5 seconds
#define HEARTBEAT_INTERVAL_MS       60000UL  // Publish status heartbeat every 60s
#define MEDIAN_WINDOW_SIZE          5        // 5-sample median filter

// LittleFS Persistent Ring Buffer
#define RINGBUF_DATA_PATH           "/telemetry_ring.dat"
#define RINGBUF_META_PATH           "/telemetry_ring.meta"
#define RINGBUF_RECORD_SIZE         256      // Max bytes per JSON telemetry record
#define RINGBUF_CAPACITY            512      // 512 * 256B = 128 KB (~42 min at 5s interval)
#define RINGBUF_DRAIN_BATCH         5        // Buffered records flushed per loop tick

// NTP Time Sync (UTC)
#define NTP_SERVER_1                "pool.ntp.org"
#define NTP_SERVER_2                "time.nist.gov"

// ============================================================================
// MQTT Topics (Matches docs/architecture.md)
// ============================================================================
#define MQTT_TOPIC_DATA             "aqi/devices/" DEVICE_ID "/data"
#define MQTT_TOPIC_STATUS           "aqi/devices/" DEVICE_ID "/status"
#define MQTT_TOPIC_CMD              "aqi/devices/" DEVICE_ID "/cmd"
#define MQTT_TOPIC_ACK              "aqi/devices/" DEVICE_ID "/ack"
#define MQTT_QOS                    1
