import { InfluxDB, QueryApi, WriteApi } from '@influxdata/influxdb-client';
import { env } from './env';

let writeApi: WriteApi | null = null;
let queryApi: QueryApi | null = null;
let influxWarned = false;

if (env.INFLUX_ENABLED && env.INFLUX_URL) {
  const influxClient = new InfluxDB({
    url: env.INFLUX_URL,
    token: env.INFLUX_TOKEN,
  });

  // Batched write API: flushes every 1000ms or 50 points for high-throughput ingestion
  writeApi = influxClient.getWriteApi(env.INFLUX_ORG, env.INFLUX_BUCKET, 'ms', {
    batchSize: 50,
    flushInterval: 1000,
    maxRetries: 1,
    retryJitter: 100,
    writeFailed: (err) => {
      if (!influxWarned) {
        influxWarned = true;
        console.warn(
          `[INFLUX][WARN] InfluxDB unreachable at ${env.INFLUX_URL} (${err.message}) — continuing with in-memory fallback`
        );
      }
      return Promise.resolve();
    },
  });

  queryApi = influxClient.getQueryApi(env.INFLUX_ORG);
} else {
  console.warn('[INFLUX] Disabled (INFLUX_ENABLED=false) — using in-memory telemetry buffer');
}

export const influxWriteApi: WriteApi | null = writeApi;
export const influxQueryApi: QueryApi | null = queryApi;

export async function flushAndCloseInflux(): Promise<void> {
  if (!writeApi) return;
  try {
    await writeApi.close();
    console.log('[INFLUX] Write buffer flushed and closed cleanly');
  } catch {
    // Ignore close errors when InfluxDB is not running locally
  }
}
