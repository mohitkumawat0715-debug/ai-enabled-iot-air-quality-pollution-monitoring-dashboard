import admin from 'firebase-admin';
import { env } from './env';

let firestoreDb: admin.firestore.Firestore | null = null;
let fcmMessaging: admin.messaging.Messaging | null = null;

export function initFirebase(): void {
  if (firestoreDb) return;

  const hasCredentials =
    Boolean(env.FIREBASE_PROJECT_ID) &&
    Boolean(env.FIREBASE_CLIENT_EMAIL) &&
    Boolean(env.FIREBASE_PRIVATE_KEY);

  if (!hasCredentials) {
    console.warn(
      '[FIREBASE] Credentials not configured — running with in-memory metadata & alert store (dev fallback)'
    );
    return;
  }

  try {
    if (!admin.apps.length) {
      admin.initializeApp({
        credential: admin.credential.cert({
          projectId: env.FIREBASE_PROJECT_ID,
          clientEmail: env.FIREBASE_CLIENT_EMAIL,
          privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
        }),
      });
    }
    firestoreDb = admin.firestore();
    fcmMessaging = admin.messaging();
    console.log(`[FIREBASE] Connected to Firestore project: ${env.FIREBASE_PROJECT_ID}`);
  } catch (err) {
    console.error('[FIREBASE] Initialization failed — falling back to in-memory store:', err);
  }
}

export function getFirestore(): admin.firestore.Firestore | null {
  return firestoreDb;
}

export function getMessaging(): admin.messaging.Messaging | null {
  return fcmMessaging;
}
