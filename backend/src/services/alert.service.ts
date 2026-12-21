import crypto from 'crypto';
import { getFirestore, getMessaging } from '../config/firebase';
import { AlertEvent, DeviceStatusPayload, EnrichedTelemetry } from '../types/telemetry';
import { publishAlertEvent } from '../mqtt/publisher';
import { emitAlertEvent } from '../ws/socket';

export interface AlertRuleConfig {
  rule_id: string;
  metric: 'pm25' | 'co2' | 'co';
  threshold: number;
  clearThreshold: number;
  sustainedSamples: number;
  clearSamples: number;
  cooldownMs: number;
  severity: 'warning' | 'critical';
  channels: string[];
  bypassesRuleId?: string;
}

export const ALERT_RULES: AlertRuleConfig[] = [
  {
    rule_id: 'R-PM25-WARN',
    metric: 'pm25',
    threshold: 100,
    clearThreshold: 90,
    sustainedSamples: 3, // 3 consecutive readings (15s at 5s interval)
    clearSamples: 12, // 60s below 90 ug/m3
    cooldownMs: 15 * 60 * 1000, // 15 min
    severity: 'warning',
    channels: ['in_app', 'fcm_push', 'email'],
  },
  {
    rule_id: 'R-PM25-CRIT',
    metric: 'pm25',
    threshold: 250,
    clearThreshold: 225,
    sustainedSamples: 3,
    clearSamples: 12,
    cooldownMs: 15 * 60 * 1000,
    severity: 'critical',
    channels: ['in_app', 'fcm_push', 'email', 'sms'],
    bypassesRuleId: 'R-PM25-WARN', // Escalation bypasses warning cooldown
  },
  {
    rule_id: 'R-CO2-HIGH',
    metric: 'co2',
    threshold: 1000,
    clearThreshold: 900,
    sustainedSamples: 3,
    clearSamples: 12,
    cooldownMs: 15 * 60 * 1000,
    severity: 'warning',
    channels: ['in_app', 'fcm_push', 'email'],
  },
  {
    rule_id: 'R-CO-DANGER',
    metric: 'co',
    threshold: 10.0,
    clearThreshold: 8.5,
    sustainedSamples: 3,
    clearSamples: 12,
    cooldownMs: 15 * 60 * 1000,
    severity: 'critical',
    channels: ['in_app', 'fcm_push', 'email', 'sms'],
  },
];

interface RuleState {
  breachStreak: number;
  clearStreak: number;
  active: boolean;
  lastTriggeredMs: number;
}

const ruleStates = new Map<string, RuleState>();
const alertHistory: AlertEvent[] = [];
const MAX_MEMORY_ALERTS = 500;

function stateKey(deviceId: string, ruleId: string): string {
  return `${deviceId}:${ruleId}`;
}

function getState(deviceId: string, ruleId: string): RuleState {
  const key = stateKey(deviceId, ruleId);
  let state = ruleStates.get(key);
  if (!state) {
    state = { breachStreak: 0, clearStreak: 0, active: false, lastTriggeredMs: 0 };
    ruleStates.set(key, state);
  }
  return state;
}

async function persistAndDispatchAlert(event: AlertEvent): Promise<void> {
  alertHistory.unshift(event);
  if (alertHistory.length > MAX_MEMORY_ALERTS) {
    alertHistory.pop();
  }

  // 1. Persist to Firestore (when configured)
  const db = getFirestore();
  if (db) {
    try {
      await db.collection('alerts').doc(event.alert_id).set(event);
    } catch (err) {
      console.error('[ALERT][FIRESTORE] Failed to persist alert:', err);
    }
  }

  // 2. Publish to MQTT topic aqi/alerts/{device_id}
  publishAlertEvent(event);

  // 3. Broadcast live to WebSocket dashboard clients
  emitAlertEvent(event);

  // 4. Dispatch FCM push if configured
  const messaging = getMessaging();
  if (messaging && event.channels.includes('fcm_push')) {
    try {
      await messaging.send({
        topic: `alerts_${event.device_id}`,
        notification: {
          title: `[${event.severity.toUpperCase()}] ${event.device_id} (${event.location})`,
          body: `${event.metric.toUpperCase()} ${event.status}: ${event.value} (threshold ${event.threshold})`,
        },
        data: {
          alert_id: event.alert_id,
          device_id: event.device_id,
          rule_id: event.rule_id,
          severity: event.severity,
        },
      });
    } catch (err) {
      console.error('[ALERT][FCM] Push dispatch error:', err);
    }
  }

  console.log(
    `[ALERT] ${event.status.toUpperCase()} | ${event.rule_id} | ${event.device_id} | ${event.metric}=${event.value} (thr=${event.threshold}) | severity=${event.severity}`
  );
}

export async function evaluateTelemetryAlerts(
  reading: EnrichedTelemetry,
  nowMs = Date.now()
): Promise<AlertEvent[]> {
  const emitted: AlertEvent[] = [];

  for (const rule of ALERT_RULES) {
    const value = reading[rule.metric];
    const state = getState(reading.device_id, rule.rule_id);

    if (value > rule.threshold) {
      state.breachStreak++;
      state.clearStreak = 0;

      if (state.breachStreak >= rule.sustainedSamples) {
        const cooldownElapsed = nowMs - state.lastTriggeredMs >= rule.cooldownMs;
        const canEscalate =
          Boolean(rule.bypassesRuleId) && !state.active; // First critical escalation bypasses warning cooldown

        if (cooldownElapsed || canEscalate) {
          state.active = true;
          state.lastTriggeredMs = nowMs;

          const event: AlertEvent = {
            alert_id: `ALT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            device_id: reading.device_id,
            location: reading.location,
            rule_id: rule.rule_id,
            metric: rule.metric,
            value,
            threshold: rule.threshold,
            severity: rule.severity,
            status: 'triggered',
            channels: rule.channels,
            timestamp: reading.timestamp,
          };

          await persistAndDispatchAlert(event);
          emitted.push(event);
        }
      }
    } else if (state.active && value < rule.clearThreshold) {
      state.breachStreak = 0;
      state.clearStreak++;

      if (state.clearStreak >= rule.clearSamples) {
        state.active = false;
        state.clearStreak = 0;

        const resolvedEvent: AlertEvent = {
          alert_id: `ALT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
          device_id: reading.device_id,
          location: reading.location,
          rule_id: rule.rule_id,
          metric: rule.metric,
          value,
          threshold: rule.clearThreshold,
          severity: 'info',
          status: 'resolved',
          channels: ['in_app', 'fcm_push'],
          timestamp: reading.timestamp,
        };

        await persistAndDispatchAlert(resolvedEvent);
        emitted.push(resolvedEvent);
      }
    } else {
      // Value is in hysteresis deadband [clearThreshold, threshold]
      state.breachStreak = 0;
      state.clearStreak = 0;
    }
  }

  return emitted;
}

export async function evaluateOfflineAlert(
  statusPayload: DeviceStatusPayload,
  location = 'Unknown',
  nowMs = Date.now()
): Promise<AlertEvent | null> {
  const state = getState(statusPayload.device_id, 'R-DEV-OFFLINE');
  const cooldownMs = 30 * 60 * 1000;

  if (statusPayload.status === 'offline') {
    if (!state.active && nowMs - state.lastTriggeredMs >= cooldownMs) {
      state.active = true;
      state.lastTriggeredMs = nowMs;
      const event: AlertEvent = {
        alert_id: `ALT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        device_id: statusPayload.device_id,
        location,
        rule_id: 'R-DEV-OFFLINE',
        metric: 'device_status',
        value: 0,
        threshold: 1,
        severity: 'info',
        status: 'triggered',
        channels: ['in_app', 'email'],
        timestamp: statusPayload.timestamp ?? new Date(nowMs).toISOString(),
      };
      await persistAndDispatchAlert(event);
      return event;
    }
  } else if (statusPayload.status === 'online' && state.active) {
    state.active = false;
    const resolved: AlertEvent = {
      alert_id: `ALT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      device_id: statusPayload.device_id,
      location,
      rule_id: 'R-DEV-OFFLINE',
      metric: 'device_status',
      value: 1,
      threshold: 1,
      severity: 'info',
      status: 'resolved',
      channels: ['in_app'],
      timestamp: statusPayload.timestamp ?? new Date(nowMs).toISOString(),
    };
    await persistAndDispatchAlert(resolved);
    return resolved;
  }

  return null;
}

export async function listAlerts(deviceId?: string, limit = 50): Promise<AlertEvent[]> {
  const db = getFirestore();
  if (db) {
    try {
      let query: FirebaseFirestore.Query = db
        .collection('alerts')
        .orderBy('timestamp', 'desc')
        .limit(limit);
      if (deviceId) {
        query = db
          .collection('alerts')
          .where('device_id', '==', deviceId)
          .orderBy('timestamp', 'desc')
          .limit(limit);
      }
      const snap = await query.get();
      return snap.docs.map((d) => d.data() as AlertEvent);
    } catch (err) {
      console.error('[ALERT][FIRESTORE] Query error, falling back to memory:', err);
    }
  }

  const filtered = deviceId ? alertHistory.filter((a) => a.device_id === deviceId) : alertHistory;
  return filtered.slice(0, limit);
}

// Helper for unit/integration tests
export function resetAlertStateForTests(): void {
  ruleStates.clear();
  alertHistory.length = 0;
}
