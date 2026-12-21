import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { calculateCpcbAqi } from '../services/aqi.service';
import { evaluateTelemetryAlerts, resetAlertStateForTests } from '../services/alert.service';
import { handleMqttMessage } from '../mqtt/subscriber';
import { createApp } from '../index';
import type { EnrichedTelemetry } from '../types/telemetry';

test('CPCB AQI calculation matches docs/architecture.md breakpoints', () => {
  const good = calculateCpcbAqi(15, 25, 0.5, 500);
  assert.equal(good.category, 'Good');
  assert.ok(good.aqi >= 0 && good.aqi <= 50);

  const poor = calculateCpcbAqi(112.4, 186.2, 2.4, 845);
  assert.equal(poor.category, 'Poor');
  assert.equal(poor.aqi, 275);
  assert.equal(poor.color, '#FF9900');

  const severe = calculateCpcbAqi(310, 450, 5.0, 1200);
  assert.equal(severe.category, 'Severe');
  assert.ok(severe.aqi >= 401 && severe.aqi <= 500);
});

test('MQTT subscriber validates AQ-001 JSON with Zod and rejects invalid payloads', async () => {
  const validJson = JSON.stringify({
    device_id: 'AQ-001',
    location: 'Jaipur',
    pm25: 112.4,
    pm10: 186.2,
    co2: 845,
    co: 2.4,
    temp: 31.6,
    humidity: 44.2,
    aqi: 275,
    timestamp: '2026-12-19T12:45:05Z',
  });

  const enriched = await handleMqttMessage('aqi/devices/AQ-001/data', validJson);
  assert.ok(enriched);
  assert.equal(enriched.device_id, 'AQ-001');
  assert.equal(enriched.aqi, 275);
  assert.equal(enriched.aqi_category, 'Poor');

  const badJson = JSON.stringify({ device_id: 'AQ-001', pm25: -50 });
  const rejected = await handleMqttMessage('aqi/devices/AQ-001/data', badJson);
  assert.equal(rejected, null);
});

test('Alert Engine enforces 3-sample sustained window, 15m cooldown, and critical escalation', async () => {
  resetAlertStateForTests();
  const base: EnrichedTelemetry = {
    device_id: 'AQ-001',
    location: 'Jaipur',
    pm25: 115,
    pm10: 150,
    co2: 700,
    co: 1.5,
    temp: 30,
    humidity: 45,
    aqi: 284,
    aqi_category: 'Poor',
    aqi_color: '#FF9900',
    co2_advisory: 'Satisfactory',
    timestamp: '2026-12-19T12:50:00Z',
  };

  const t0 = 1_700_000_000_000;
  // Samples 1 & 2: below sustained window (3) -> no alert
  assert.equal((await evaluateTelemetryAlerts(base, t0)).length, 0);
  assert.equal((await evaluateTelemetryAlerts(base, t0 + 5_000)).length, 0);

  // Sample 3: triggers R-PM25-WARN
  const fired = await evaluateTelemetryAlerts(base, t0 + 10_000);
  assert.equal(fired.length, 1);
  assert.equal(fired[0].rule_id, 'R-PM25-WARN');
  assert.equal(fired[0].severity, 'warning');

  // Sample 4 (5s later, inside 15-min cooldown): suppressed
  assert.equal((await evaluateTelemetryAlerts(base, t0 + 15_000)).length, 0);

  // Spike to PM2.5 = 280 -> after 3 samples triggers R-PM25-CRIT even during WARN cooldown
  const crit = { ...base, pm25: 280 };
  await evaluateTelemetryAlerts(crit, t0 + 20_000);
  await evaluateTelemetryAlerts(crit, t0 + 25_000);
  const escalated = await evaluateTelemetryAlerts(crit, t0 + 30_000);
  assert.ok(escalated.some((e) => e.rule_id === 'R-PM25-CRIT' && e.severity === 'critical'));
});

test('REST API serves health, devices, latest telemetry, alerts, and validates range', async () => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);

    const latestRes = await fetch(`${baseUrl}/api/telemetry/AQ-001/latest`);
    assert.equal(latestRes.status, 200);
    const latest = (await latestRes.json()) as EnrichedTelemetry;
    assert.equal(latest.device_id, 'AQ-001');
    assert.equal(latest.pm25, 112.4);

    const rulesRes = await fetch(`${baseUrl}/api/alerts/rules`);
    assert.equal(rulesRes.status, 200);
    const rulesBody = (await rulesRes.json()) as { count: number };
    assert.equal(rulesBody.count, 4);

    const badRangeRes = await fetch(`${baseUrl}/api/telemetry/AQ-001?range=99y`);
    assert.equal(badRangeRes.status, 400);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
