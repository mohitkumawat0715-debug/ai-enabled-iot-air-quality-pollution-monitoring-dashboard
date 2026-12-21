import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { getDevice, listDevices } from '../services/telemetry.service';
import { publishDeviceCommand } from '../mqtt/publisher';

const router = Router();

const CommandBodySchema = z.object({
  cmd: z.enum(['reboot', 'calibrate', 'set_interval', 'ota_update']),
  interval_sec: z.number().int().min(2).max(60).optional(),
  version: z.string().optional(),
  url: z.string().url().optional(),
  sha256: z.string().length(64).optional(),
});

// GET /api/devices
router.get('/', async (_req: Request, res: Response) => {
  const devices = await listDevices();
  res.json({ count: devices.length, devices });
});

// GET /api/devices/:deviceId
router.get('/:deviceId', async (req: Request, res: Response) => {
  const deviceId = String(req.params.deviceId);
  const device = await getDevice(deviceId);
  if (!device) {
    res.status(404).json({ error: `Device ${deviceId} not found` });
    return;
  }
  res.json(device);
});

// POST /api/devices/:deviceId/cmd
router.post('/:deviceId/cmd', (req: Request, res: Response) => {
  const deviceId = String(req.params.deviceId);
  const parsed = CommandBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid command payload', details: parsed.error.flatten() });
    return;
  }

  const cmdId = `CMD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const payload = { cmd_id: cmdId, ...parsed.data };
  const sent = publishDeviceCommand(deviceId, payload);

  if (!sent) {
    res.status(503).json({ error: 'MQTT broker disconnected — command not dispatched' });
    return;
  }

  res.status(202).json({
    status: 'dispatched',
    topic: `aqi/devices/${deviceId}/cmd`,
    payload,
  });
});

export default router;
