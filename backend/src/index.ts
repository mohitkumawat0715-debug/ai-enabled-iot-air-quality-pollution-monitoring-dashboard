import http from 'http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env';
import { initFirebase } from './config/firebase';
import { flushAndCloseInflux } from './config/influx';
import { initSocketGateway } from './ws/socket';
import { startMqttSubscriber, stopMqttSubscriber } from './mqtt/subscriber';
import telemetryRoutes from './routes/telemetry.routes';
import devicesRoutes from './routes/devices.routes';
import alertsRoutes from './routes/alerts.routes';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()),
    })
  );
  app.use(express.json({ limit: '256kb' }));

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'iot-air-quality-backend',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/telemetry', telemetryRoutes);
  app.use('/api/devices', devicesRoutes);
  app.use('/api/alerts', alertsRoutes);

  return app;
}

export async function bootstrap(): Promise<void> {
  initFirebase();

  const app = createApp();
  const httpServer = http.createServer(app);
  initSocketGateway(httpServer);
  startMqttSubscriber();

  httpServer.listen(env.PORT, () => {
    console.log(`[HTTP] IoT Air Quality Backend listening on http://localhost:${env.PORT}`);
  });

  const shutdown = async (signal: string) => {
    console.log(`[SYS] Received ${signal} — shutting down gracefully...`);
    await stopMqttSubscriber();
    await flushAndCloseInflux();
    httpServer.close(() => process.exit(0));
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

if (require.main === module) {
  void bootstrap();
}
