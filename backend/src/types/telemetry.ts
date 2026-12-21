import { z } from 'zod';

// Exact telemetry JSON schema matching docs/architecture.md & ESP32 firmware
export const TelemetryPayloadSchema = z.object({
  device_id: z.string().min(2).max(64),
  location: z.string().min(1).max(128),
  pm25: z.number().min(0).max(2000),
  pm10: z.number().min(0).max(3000),
  co2: z.number().min(0).max(20000),
  co: z.number().min(0).max(500),
  temp: z.number().min(-40).max(85),
  humidity: z.number().min(0).max(100),
  aqi: z.number().int().min(0).max(500),
  timestamp: z.string().datetime({ offset: true }),
});

export type TelemetryPayload = z.infer<typeof TelemetryPayloadSchema>;

export interface EnrichedTelemetry extends TelemetryPayload {
  aqi_category: string;
  aqi_color: string;
  co2_advisory: string;
}

export const DeviceStatusSchema = z.object({
  device_id: z.string().min(2).max(64),
  status: z.enum(['online', 'offline']),
  fw_version: z.string().optional(),
  rssi: z.number().optional(),
  uptime_sec: z.number().optional(),
  timestamp: z.string().optional(),
});

export type DeviceStatusPayload = z.infer<typeof DeviceStatusSchema>;

export const CommandAckSchema = z.object({
  cmd_id: z.string(),
  device_id: z.string(),
  status: z.string(),
  fw_version: z.string().optional(),
  detail: z.string().optional(),
  timestamp: z.string().optional(),
});

export type CommandAckPayload = z.infer<typeof CommandAckSchema>;

export interface DeviceRecord {
  device_id: string;
  location: string;
  status: 'online' | 'offline';
  fw_version?: string;
  rssi?: number;
  uptime_sec?: number;
  last_seen: string;
  latest_reading?: EnrichedTelemetry;
}

export interface AlertEvent {
  alert_id: string;
  device_id: string;
  location: string;
  rule_id: string;
  metric: 'pm25' | 'pm10' | 'co2' | 'co' | 'device_status';
  value: number;
  threshold: number;
  severity: 'info' | 'warning' | 'critical';
  status: 'triggered' | 'resolved';
  channels: string[];
  timestamp: string;
}
