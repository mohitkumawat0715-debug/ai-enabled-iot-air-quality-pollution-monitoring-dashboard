import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),

  MQTT_ENABLED: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v !== 'false'),
  MQTT_BROKER_URL: z.string().default('mqtts://localhost:8883'),
  MQTT_USERNAME: z.string().default('svc-backend'),
  MQTT_PASSWORD: z.string().default(''),
  MQTT_CA_CERT_PATH: z.string().optional().default(''),
  MQTT_REJECT_UNAUTHORIZED: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v !== 'false'),
  MQTT_USE_SHARED_SUB: z
    .string()
    .optional()
    .default('false')
    .transform((v) => v === 'true'),

  INFLUX_ENABLED: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v !== 'false'),
  INFLUX_URL: z.string().default('http://localhost:8086'),
  INFLUX_TOKEN: z.string().default('aq-dev-super-secret-token'),
  INFLUX_ORG: z.string().default('airquality'),
  INFLUX_BUCKET: z.string().default('raw_5s'),

  FIREBASE_PROJECT_ID: z.string().optional().default(''),
  FIREBASE_CLIENT_EMAIL: z.string().optional().default(''),
  FIREBASE_PRIVATE_KEY: z.string().optional().default(''),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('[CONFIG] Invalid environment variables:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
