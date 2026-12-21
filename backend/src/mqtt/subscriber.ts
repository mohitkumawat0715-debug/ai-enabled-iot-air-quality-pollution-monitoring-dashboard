import fs from 'fs';
import mqtt, { IClientOptions, MqttClient } from 'mqtt';
import { env } from '../config/env';
import {
  CommandAckSchema,
  DeviceStatusSchema,
  EnrichedTelemetry,
  TelemetryPayloadSchema,
} from '../types/telemetry';
import { calculateCpcbAqi } from '../services/aqi.service';
import {
  updateDeviceSnapshot,
  updateDeviceStatus,
  writeTelemetryToInflux,
} from '../services/telemetry.service';
import { evaluateOfflineAlert, evaluateTelemetryAlerts } from '../services/alert.service';
import { emitDeviceStatus, emitTelemetryUpdate } from '../ws/socket';
import { setMqttClient } from './publisher';

let client: MqttClient | null = null;

export async function handleMqttMessage(
  topic: string,
  rawPayload: string
): Promise<EnrichedTelemetry | null> {
  let json: unknown;
  try {
    json = JSON.parse(rawPayload);
  } catch {
    console.warn(`[MQTT][WARN] Invalid JSON on ${topic}: ${rawPayload}`);
    return null;
  }

  // 1. Telemetry: aqi/devices/{device_id}/data
  if (/^aqi\/devices\/[^/]+\/data$/.test(topic)) {
    const parsed = TelemetryPayloadSchema.safeParse(json);
    if (!parsed.success) {
      console.warn(
        `[MQTT][WARN] Schema validation failed on ${topic}:`,
        parsed.error.flatten().fieldErrors
      );
      return null;
    }

    const data = parsed.data;
    const aqiCalc = calculateCpcbAqi(data.pm25, data.pm10, data.co, data.co2);

    const enriched: EnrichedTelemetry = {
      ...data,
      aqi: aqiCalc.aqi, // Authoritative backend CPCB AQI
      aqi_category: aqiCalc.category,
      aqi_color: aqiCalc.color,
      co2_advisory: aqiCalc.co2Advisory,
    };

    console.log(
      `[MQTT][RX] ${topic} | PM2.5=${enriched.pm25} PM10=${enriched.pm10} CO2=${enriched.co2} CO=${enriched.co} AQI=${enriched.aqi} (${enriched.aqi_category})`
    );

    // Batched write to InfluxDB 2.x
    writeTelemetryToInflux(enriched);

    // Update Firestore / cache device snapshot
    await updateDeviceSnapshot(enriched);

    // Live WebSocket broadcast to dashboard clients
    emitTelemetryUpdate(enriched);

    // Evaluate Alert Engine (hysteresis + 15 min cooldown)
    await evaluateTelemetryAlerts(enriched);

    return enriched;
  }

  // 2. Device Status / LWT: aqi/devices/{device_id}/status
  if (/^aqi\/devices\/[^/]+\/status$/.test(topic)) {
    const parsed = DeviceStatusSchema.safeParse(json);
    if (!parsed.success) {
      console.warn(`[MQTT][WARN] Invalid status payload on ${topic}`);
      return null;
    }
    const device = await updateDeviceStatus(parsed.data);
    emitDeviceStatus(device);
    await evaluateOfflineAlert(parsed.data, device.location);
    console.log(`[MQTT][STATUS] ${device.device_id} -> ${device.status}`);
    return null;
  }

  // 3. Command ACK: aqi/devices/{device_id}/ack
  if (/^aqi\/devices\/[^/]+\/ack$/.test(topic)) {
    const parsed = CommandAckSchema.safeParse(json);
    if (parsed.success) {
      console.log(
        `[MQTT][ACK] ${parsed.data.device_id} | cmd=${parsed.data.cmd_id} | status=${parsed.data.status}`
      );
    }
    return null;
  }

  return null;
}

export function startMqttSubscriber(): MqttClient | null {
  if (!env.MQTT_ENABLED) {
    console.warn('[MQTT] Disabled (MQTT_ENABLED=false) — backend running in HTTP/WebSocket mode');
    return null;
  }

  let errorWarned = false;
  const options: IClientOptions = {
    clientId: `aq-backend-${process.pid}`,
    username: env.MQTT_USERNAME || undefined,
    password: env.MQTT_PASSWORD || undefined,
    clean: true,
    reconnectPeriod: 15000,
    connectTimeout: 10000,
    rejectUnauthorized: env.MQTT_REJECT_UNAUTHORIZED,
  };

  if (env.MQTT_CA_CERT_PATH && fs.existsSync(env.MQTT_CA_CERT_PATH)) {
    options.ca = fs.readFileSync(env.MQTT_CA_CERT_PATH);
    console.log(`[MQTT] Loaded TLS Root CA from ${env.MQTT_CA_CERT_PATH}`);
  }

  client = mqtt.connect(env.MQTT_BROKER_URL, options);
  setMqttClient(client);

  client.on('connect', () => {
    errorWarned = false;
    console.log(`[MQTT] Connected to broker: ${env.MQTT_BROKER_URL}`);

    const dataTopic = env.MQTT_USE_SHARED_SUB
      ? '$share/ingest-workers/aqi/devices/+/data'
      : 'aqi/devices/+/data';

    const topics = [dataTopic, 'aqi/devices/+/status', 'aqi/devices/+/ack'];
    client?.subscribe(topics, { qos: 1 }, (err, granted) => {
      if (err) {
        console.error('[MQTT] Subscribe error:', err);
        return;
      }
      console.log(
        '[MQTT] Subscribed:',
        granted?.map((g) => `${g.topic} (QoS ${g.qos})`).join(', ')
      );
    });
  });

  client.on('message', (topic, messageBuffer) => {
    void handleMqttMessage(topic, messageBuffer.toString('utf8'));
  });

  client.on('error', (err) => {
    if (!errorWarned) {
      errorWarned = true;
      console.warn(
        `[MQTT][WARN] Broker unavailable (${env.MQTT_BROKER_URL}: ${err.message}) — backend still running; will retry every 15s`
      );
    }
  });

  return client;
}

export async function stopMqttSubscriber(): Promise<void> {
  if (!client) return;
  await new Promise<void>((resolve) => {
    client?.end(false, {}, () => {
      setMqttClient(null);
      resolve();
    });
  });
}
