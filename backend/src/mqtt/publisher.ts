import type { MqttClient } from 'mqtt';
import { AlertEvent } from '../types/telemetry';

let mqttClientRef: MqttClient | null = null;

export function setMqttClient(client: MqttClient | null): void {
  mqttClientRef = client;
}

export function publishDeviceCommand(
  deviceId: string,
  payload: Record<string, unknown>
): boolean {
  if (!mqttClientRef || !mqttClientRef.connected) {
    console.warn(`[MQTT][PUB] Broker not connected — cannot send command to ${deviceId}`);
    return false;
  }

  const topic = `aqi/devices/${deviceId}/cmd`;
  mqttClientRef.publish(topic, JSON.stringify(payload), { qos: 1, retain: false }, (err) => {
    if (err) {
      console.error(`[MQTT][PUB] Failed publishing command to ${topic}:`, err);
    } else {
      console.log(`[MQTT][PUB] Command sent QoS 1 -> ${topic}`);
    }
  });
  return true;
}

export function publishAlertEvent(alert: AlertEvent): boolean {
  if (!mqttClientRef || !mqttClientRef.connected) {
    return false;
  }

  const topic = `aqi/alerts/${alert.device_id}`;
  mqttClientRef.publish(topic, JSON.stringify(alert), { qos: 1, retain: false }, (err) => {
    if (err) {
      console.error(`[MQTT][PUB] Failed publishing alert to ${topic}:`, err);
    }
  });
  return true;
}
