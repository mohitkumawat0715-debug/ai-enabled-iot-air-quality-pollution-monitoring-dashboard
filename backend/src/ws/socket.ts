import { Server as HttpServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { env } from '../config/env';
import { AlertEvent, DeviceRecord, EnrichedTelemetry } from '../types/telemetry';

let io: SocketIOServer | null = null;

export function initSocketGateway(httpServer: HttpServer): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      methods: ['GET', 'POST'],
    },
  });

  io.on('connection', (socket) => {
    console.log(`[WS] Client connected: ${socket.id}`);
    socket.join('all');

    socket.on('subscribe:device', (deviceId: string) => {
      if (typeof deviceId === 'string' && deviceId.length > 0) {
        socket.join(`device:${deviceId}`);
      }
    });

    socket.on('unsubscribe:device', (deviceId: string) => {
      if (typeof deviceId === 'string' && deviceId.length > 0) {
        socket.leave(`device:${deviceId}`);
      }
    });

    socket.on('disconnect', () => {
      console.log(`[WS] Client disconnected: ${socket.id}`);
    });
  });

  return io;
}

export function emitTelemetryUpdate(reading: EnrichedTelemetry): void {
  if (!io) return;
  io.to('all').to(`device:${reading.device_id}`).emit('telemetry:update', reading);
}

export function emitDeviceStatus(device: DeviceRecord): void {
  if (!io) return;
  io.to('all').to(`device:${device.device_id}`).emit('device:status', device);
}

export function emitAlertEvent(alert: AlertEvent): void {
  if (!io) return;
  io.to('all').to(`device:${alert.device_id}`).emit('alert:event', alert);
}
