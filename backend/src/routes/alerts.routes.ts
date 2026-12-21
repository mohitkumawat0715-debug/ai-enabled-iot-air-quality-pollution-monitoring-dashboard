import { Router, Request, Response } from 'express';
import { ALERT_RULES, listAlerts } from '../services/alert.service';

const router = Router();

// GET /api/alerts/rules
router.get('/rules', (_req: Request, res: Response) => {
  res.json({ count: ALERT_RULES.length, rules: ALERT_RULES });
});

// GET /api/alerts?limit=50
router.get('/', async (req: Request, res: Response) => {
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const alerts = await listAlerts(undefined, limit);
  res.json({ count: alerts.length, alerts });
});

// GET /api/alerts/:deviceId?limit=50
router.get('/:deviceId', async (req: Request, res: Response) => {
  const deviceId = String(req.params.deviceId);
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const alerts = await listAlerts(deviceId, limit);
  res.json({ device_id: deviceId, count: alerts.length, alerts });
});

export default router;
