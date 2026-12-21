import { Point } from '@influxdata/influxdb-client';
import { influxQueryApi, influxWriteApi } from '../config/influx';
import { getFirestore } from '../config/firebase';
import { env } from '../config/env';
import { DeviceRecord, DeviceStatusPayload, EnrichedTelemetry } from '../types/telemetry';

export interface TelemetryHistoryPoint {
  timestamp: string;
  pm25?: number;
  pm10?: number;
  co2?: number;
  co?: number;
  temp?: number;
  humidity?: number;
  aqi?: number;
}

const VALID_RANGES: Record<string, { start: string; window: string | null; ms: number }> = {
  '15m': { start: '-15m', window: null, ms: 15 * 60 * 1000 },
  '1h': { start: '-1h', window: null, ms: 60 * 60 * 1000 },
  '6h': { start: '-6h', window: '1m', ms: 6 * 60 * 60 * 1000 },
  '24h': { start: '-24h', window: '5m', ms: 24 * 60 * 60 * 1000 },
  '7d': { start: '-7d', window: '30m', ms: 7 * 24 * 60 * 60 * 1000 },
  '30d': { start: '-30d', window: '1h', ms: 30 * 24 * 60 * 60 * 1000 },
};

// In-memory device cache & fallback telemetry ring buffer (used when InfluxDB is optional/offline)
const deviceRegistry = new Map<string, DeviceRecord>();
const memoryTelemetry = new Map<string, TelemetryHistoryPoint[]>();
const MAX_MEM_POINTS_PER_DEVICE = 1000;

export function writeTelemetryToInflux(reading: EnrichedTelemetry): void {
  // Always keep recent points in memory so API works even without InfluxDB running
  let list = memoryTelemetry.get(reading.device_id);
  if (!list) {
    list = [];
    memoryTelemetry.set(reading.device_id, list);
  }
  list.push({
    timestamp: reading.timestamp,
    pm25: reading.pm25,
    pm10: reading.pm10,
    co2: reading.co2,
    co: reading.co,
    temp: reading.temp,
    humidity: reading.humidity,
    aqi: reading.aqi,
  });
  if (list.length > MAX_MEM_POINTS_PER_DEVICE) {
    list.shift();
  }

  if (!influxWriteApi) return;

  const tsMs = Date.parse(reading.timestamp);
  const point = new Point('air_quality')
    .tag('device_id', reading.device_id)
    .tag('location', reading.location)
    .floatField('pm25', reading.pm25)
    .floatField('pm10', reading.pm10)
    .floatField('co2', reading.co2)
    .floatField('co', reading.co)
    .floatField('temp', reading.temp)
    .floatField('humidity', reading.humidity)
    .intField('aqi', reading.aqi)
    .timestamp(Number.isFinite(tsMs) && tsMs > 946684800000 ? tsMs : Date.now());

  // Batched write (auto-flushed every 1000ms or 50 points by WriteApi)
  influxWriteApi.writePoint(point);
}

export async function updateDeviceSnapshot(reading: EnrichedTelemetry): Promise<DeviceRecord> {
  const existing = deviceRegistry.get(reading.device_id);
  const updated: DeviceRecord = {
    device_id: reading.device_id,
    location: reading.location,
    status: 'online',
    fw_version: existing?.fw_version,
    rssi: existing?.rssi,
    uptime_sec: existing?.uptime_sec,
    last_seen: reading.timestamp,
    latest_reading: reading,
  };
  deviceRegistry.set(reading.device_id, updated);

  const db = getFirestore();
  if (db) {
    try {
      await db.collection('devices').doc(reading.device_id).set(updated, { merge: true });
    } catch (err) {
      console.error(`[FIRESTORE] Failed updating device ${reading.device_id}:`, err);
    }
  }

  return updated;
}

export async function updateDeviceStatus(statusPayload: DeviceStatusPayload): Promise<DeviceRecord> {
  const existing = deviceRegistry.get(statusPayload.device_id);
  const updated: DeviceRecord = {
    device_id: statusPayload.device_id,
    location: existing?.location ?? 'Unknown',
    status: statusPayload.status,
    fw_version: statusPayload.fw_version ?? existing?.fw_version,
    rssi: statusPayload.rssi ?? existing?.rssi,
    uptime_sec: statusPayload.uptime_sec ?? existing?.uptime_sec,
    last_seen: statusPayload.timestamp ?? new Date().toISOString(),
    latest_reading: existing?.latest_reading,
  };
  deviceRegistry.set(statusPayload.device_id, updated);

  const db = getFirestore();
  if (db) {
    try {
      await db.collection('devices').doc(statusPayload.device_id).set(updated, { merge: true });
    } catch (err) {
      console.error(`[FIRESTORE] Failed updating status for ${statusPayload.device_id}:`, err);
    }
  }

  return updated;
}

export async function listDevices(): Promise<DeviceRecord[]> {
  const db = getFirestore();
  if (db && deviceRegistry.size === 0) {
    try {
      const snap = await db.collection('devices').get();
      snap.forEach((doc) => {
        const data = doc.data() as DeviceRecord;
        deviceRegistry.set(doc.id, data);
      });
    } catch (err) {
      console.error('[FIRESTORE] Failed listing devices:', err);
    }
  }
  return Array.from(deviceRegistry.values());
}

export async function getDevice(deviceId: string): Promise<DeviceRecord | null> {
  const cached = deviceRegistry.get(deviceId);
  if (cached) return cached;

  const db = getFirestore();
  if (db) {
    try {
      const doc = await db.collection('devices').doc(deviceId).get();
      if (doc.exists) {
        const data = doc.data() as DeviceRecord;
        deviceRegistry.set(deviceId, data);
        return data;
      }
    } catch (err) {
      console.error(`[FIRESTORE] Failed fetching device ${deviceId}:`, err);
    }
  }
  return null;
}

export async function queryTelemetryFromInflux(
  deviceId: string,
  rangeKey = '1h'
): Promise<TelemetryHistoryPoint[]> {
  const safeDeviceId = deviceId.replace(/[^a-zA-Z0-9_-]/g, '');
  const rangeCfg = VALID_RANGES[rangeKey] ?? VALID_RANGES['1h'];

  const fallbackFromMemory = (): TelemetryHistoryPoint[] => {
    const list = memoryTelemetry.get(safeDeviceId) ?? [];
    const cutoff = Date.now() - rangeCfg.ms;
    return list.filter((p) => {
      const t = Date.parse(p.timestamp);
      return Number.isNaN(t) || t >= cutoff;
    });
  };

  const queryApi = influxQueryApi;
  if (!queryApi) {
    return fallbackFromMemory();
  }

  const aggregateClause = rangeCfg.window
    ? `|> aggregateWindow(every: ${rangeCfg.window}, fn: mean, createEmpty: false)`
    : '';

  const flux = `
    from(bucket: "${env.INFLUX_BUCKET}")
      |> range(start: ${rangeCfg.start})
      |> filter(fn: (r) => r._measurement == "air_quality")
      |> filter(fn: (r) => r.device_id == "${safeDeviceId}")
      ${aggregateClause}
      |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
      |> sort(columns: ["_time"], desc: false)
  `;

  const rows: TelemetryHistoryPoint[] = [];

  try {
    return await new Promise<TelemetryHistoryPoint[]>((resolve, reject) => {
      queryApi.queryRows(flux, {
        next(row, tableMeta) {
          const o = tableMeta.toObject(row) as Record<string, unknown>;
          rows.push({
            timestamp: String(o._time),
            pm25: o.pm25 !== undefined ? Number(o.pm25) : undefined,
            pm10: o.pm10 !== undefined ? Number(o.pm10) : undefined,
            co2: o.co2 !== undefined ? Number(o.co2) : undefined,
            co: o.co !== undefined ? Number(o.co) : undefined,
            temp: o.temp !== undefined ? Number(o.temp) : undefined,
            humidity: o.humidity !== undefined ? Number(o.humidity) : undefined,
            aqi: o.aqi !== undefined ? Math.round(Number(o.aqi)) : undefined,
          });
        },
        error(err) {
          reject(err);
        },
        complete() {
          resolve(rows);
        },
      });
    });
  } catch (err) {
    console.warn(
      `[INFLUX][WARN] Query failed (${err instanceof Error ? err.message : 'unreachable'}) — serving in-memory telemetry for ${safeDeviceId}`
    );
    return fallbackFromMemory();
  }
}

export function isValidRange(range: string): boolean {
  return Object.prototype.hasOwnProperty.call(VALID_RANGES, range);
}
