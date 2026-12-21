import { Router, Request, Response } from 'express';
import {
  getDevice,
  isValidRange,
  queryTelemetryFromInflux,
} from '../services/telemetry.service';
import { handleMqttMessage } from '../mqtt/subscriber';

const router = Router();

// POST /api/telemetry/ingest (HTTP bridge for Demo Simulator / offline testing without Mosquitto)
router.post('/ingest', async (req: Request, res: Response) => {
  const deviceId = typeof req.body?.device_id === 'string' ? req.body.device_id : 'AQ-001';
  const topic = `aqi/devices/${deviceId}/data`;
  const enriched = await handleMqttMessage(topic, JSON.stringify(req.body));
  if (!enriched) {
    res.status(400).json({ error: 'Invalid telemetry payload' });
    return;
  }
  res.status(202).json({ status: 'ingested', topic, data: enriched });
});

// GET /api/telemetry/:deviceId?range=1h
router.get('/:deviceId', async (req: Request, res: Response) => {
  const deviceId = String(req.params.deviceId);
  const range = typeof req.query.range === 'string' ? req.query.range : '1h';

  if (!isValidRange(range)) {
    res.status(400).json({
      error: 'Invalid range parameter. Allowed: 15m, 1h, 6h, 24h, 7d, 30d',
    });
    return;
  }

  try {
    const points = await queryTelemetryFromInflux(deviceId, range);
    res.json({
      device_id: deviceId,
      range,
      count: points.length,
      data: points,
    });
  } catch (err) {
    console.error(`[API] Telemetry query failed for ${deviceId}:`, err);
    res.status(502).json({
      error: 'Failed to query InfluxDB telemetry',
      details: err instanceof Error ? err.message : 'Unknown error',
    });
  }
});

// GET /api/telemetry/:deviceId/latest
router.get('/:deviceId/latest', async (req: Request, res: Response) => {
  const deviceId = String(req.params.deviceId);
  const device = await getDevice(deviceId);
  if (!device || !device.latest_reading) {
    res.status(404).json({ error: `No telemetry found for device ${deviceId}` });
    return;
  }
  res.json(device.latest_reading);
});

export default router;
