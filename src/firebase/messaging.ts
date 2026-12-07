import {
  getMessaging,
  getToken,
  onMessage,
  isSupported as isFcmSupported,
  Messaging,
  MessagePayload,
} from 'firebase/messaging';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { app, auth, db, firebaseVapidKey } from './config';
import { AdminFcmDevice, AuthUser } from '../types';

const ADMIN_DEVICE_ID_STORAGE_KEY = 'ae_admin_fcm_device_id';
const ADMIN_LAST_TOKEN_STORAGE_KEY = 'ae_admin_fcm_last_token';

export interface NotificationEnvironmentStatus {
  supported: boolean;
  isSecureContext: boolean;
  hasNotificationApi: boolean;
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasVapidKey: boolean;
  permission: NotificationPermission | 'unsupported';
  serviceWorkerState: 'registered' | 'unregistered' | 'unsupported' | 'failed';
  reasons: string[];
}

export interface AdminPushSetupResult {
  status:
    | 'registered'
    | 'permission_required'
    | 'denied'
    | 'unsupported'
    | 'vapid_missing'
    | 'unauthorized'
    | 'error';
  permission: NotificationPermission | 'unsupported';
  token?: string;
  deviceId: string;
  message: string;
}

const shownDesktopOrderTags = new Map<string, number>();

export function getOrCreateAdminDeviceId(): string {
  if (typeof window === 'undefined') return 'server_device';
  try {
    const existing = localStorage.getItem(ADMIN_DEVICE_ID_STORAGE_KEY);
    if (existing && existing.trim()) return existing.trim();
    const randomPart =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
        : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    const deviceId = `admin_dev_${randomPart}`;
    localStorage.setItem(ADMIN_DEVICE_ID_STORAGE_KEY, deviceId);
    return deviceId;
  } catch {
    return `admin_dev_${Date.now().toString(36)}`;
  }
}

export function getAdminDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Unknown Device';
  const ua = navigator.userAgent || '';
  let os = 'Desktop';
  if (/Android/i.test(ua)) os = 'Android Mobile';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS Device';
  else if (/Mac OS X/i.test(ua)) os = 'Mac';
  else if (/Windows/i.test(ua)) os = 'Windows PC';
  else if (/Linux/i.test(ua)) os = 'Linux Desktop';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  return `${os} · ${browser}`;
}

export function isVapidKeyConfigured(): boolean {
  return Boolean(
    firebaseVapidKey &&
      firebaseVapidKey.length >= 40 &&
      !firebaseVapidKey.includes('YOUR_') &&
      !firebaseVapidKey.includes('PLACEHOLDER')
  );
}

export async function getNotificationEnvironmentStatus(): Promise<NotificationEnvironmentStatus> {
  if (typeof window === 'undefined') {
    return {
      supported: false,
      isSecureContext: false,
      hasNotificationApi: false,
      hasServiceWorker: false,
      hasPushManager: false,
      hasVapidKey: false,
      permission: 'unsupported',
      serviceWorkerState: 'unsupported',
      reasons: ['Running outside browser environment'],
    };
  }

  const hasNotificationApi = 'Notification' in window;
  const hasServiceWorker = 'serviceWorker' in navigator;
  const hasPushManager = 'PushManager' in window;
  const isSecureContext =
    window.isSecureContext ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';
  const hasVapidKey = isVapidKeyConfigured();
  const permission: NotificationPermission | 'unsupported' = hasNotificationApi
    ? Notification.permission
    : 'unsupported';

  const reasons: string[] = [];
  if (!isSecureContext) reasons.push('HTTPS is required for Web Push notifications.');
  if (!hasNotificationApi) reasons.push('Browser Notification API is unavailable.');
  if (!hasServiceWorker) reasons.push('Service Workers are not supported in this browser.');
  if (!hasPushManager) reasons.push('PushManager is unavailable in this browser.');
  if (!hasVapidKey) reasons.push('Web Push VAPID public key (VITE_FIREBASE_VAPID_KEY) is not configured.');

  let fcmSupported = false;
  try {
    fcmSupported = await isFcmSupported();
  } catch {
    fcmSupported = false;
  }
  if (!fcmSupported) {
    reasons.push('Firebase Cloud Messaging Web Push is unsupported in this browser context.');
  }

  let serviceWorkerState: NotificationEnvironmentStatus['serviceWorkerState'] = hasServiceWorker
    ? 'unregistered'
    : 'unsupported';
  if (hasServiceWorker) {
    try {
      const existingReg = await navigator.serviceWorker.getRegistration('/');
      if (existingReg && existingReg.active?.scriptURL.includes('firebase-messaging-sw.js')) {
        serviceWorkerState = 'registered';
      }
    } catch {
      serviceWorkerState = 'failed';
    }
  }

  return {
    supported: isSecureContext && hasNotificationApi && hasServiceWorker && hasPushManager && fcmSupported,
    isSecureContext,
    hasNotificationApi,
    hasServiceWorker,
    hasPushManager,
    hasVapidKey,
    permission,
    serviceWorkerState,
    reasons,
  };
}

export async function registerFirebaseMessagingServiceWorker(): Promise<{
  registration: ServiceWorkerRegistration | null;
  state: 'registered' | 'unsupported' | 'failed';
  error?: string;
}> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return { registration: null, state: 'unsupported', error: 'Service Workers unavailable' };
  }

  try {
    const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
      scope: '/',
    });
    try {
      await navigator.serviceWorker.ready;
    } catch {
      // Registration still returns even if ready promise settles slowly
    }
    return { registration, state: 'registered' };
  } catch (err: any) {
    return {
      registration: null,
      state: 'failed',
      error: err?.message || 'Could not register Firebase Messaging Service Worker',
    };
  }
}

let cachedMessagingInstance: Messaging | null = null;

async function getMessagingInstance(): Promise<Messaging | null> {
  if (!app) return null;
  const supported = await isFcmSupported().catch(() => false);
  if (!supported) return null;
  if (!cachedMessagingInstance) {
    cachedMessagingInstance = getMessaging(app);
  }
  return cachedMessagingInstance;
}

export async function syncAdminFcmTokenRecord(params: {
  deviceId: string;
  token: string;
  authUser: AuthUser;
  permission: NotificationPermission;
}): Promise<void> {
  if (!db || !params.authUser?.isAdmin || !params.token) return;
  const docRef = doc(db, 'admin_fcm_tokens', params.deviceId);
  const nowIso = new Date().toISOString();
  await setDoc(
    docRef,
    {
      id: params.deviceId,
      deviceId: params.deviceId,
      token: params.token,
      uid: params.authUser.uid,
      adminEmail: (params.authUser.email || '').toLowerCase(),
      deviceLabel: getAdminDeviceLabel(),
      platform: typeof navigator !== 'undefined' ? navigator.platform || '' : '',
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 240) : '',
      origin: typeof window !== 'undefined' ? window.location.origin : '',
      permission: params.permission,
      isActive: true,
      lastVerifiedAt: nowIso,
      updatedAt: nowIso,
      serverUpdatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  try {
    localStorage.setItem(ADMIN_LAST_TOKEN_STORAGE_KEY, params.token);
  } catch {
    // ignore storage errors
  }
}

/**
 * Registers or refreshes the Admin's Web Push FCM token for this device.
 * - Strictly refuses to prompt repeatedly if permission is already 'denied'.
 * - Only prompts Notification.requestPermission() when `allowPrompt === true` and permission === 'default'.
 */
export async function setupAdminPushNotifications(
  authUser: AuthUser | null,
  options: { allowPrompt?: boolean } = {}
): Promise<AdminPushSetupResult> {
  const deviceId = getOrCreateAdminDeviceId();

  if (!authUser || !authUser.isAdmin) {
    return {
      status: 'unauthorized',
      permission: typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
      deviceId,
      message: 'Only authenticated Admin accounts can register push notification devices.',
    };
  }

  const env = await getNotificationEnvironmentStatus();
  if (!env.supported) {
    return {
      status: 'unsupported',
      permission: env.permission,
      deviceId,
      message: env.reasons[0] || 'Push notifications are not supported on this device/browser.',
    };
  }

  if (env.permission === 'denied') {
    if (db) {
      await updateDoc(doc(db, 'admin_fcm_tokens', deviceId), {
        permission: 'denied',
        isActive: false,
        updatedAt: new Date().toISOString(),
      }).catch(() => undefined);
    }
    return {
      status: 'denied',
      permission: 'denied',
      deviceId,
      message:
        'Browser notifications are blocked for this site. Please allow notifications in your browser site settings and try again.',
    };
  }

  let currentPermission: NotificationPermission = env.permission as NotificationPermission;
  if (currentPermission === 'default') {
    if (!options.allowPrompt) {
      return {
        status: 'permission_required',
        permission: 'default',
        deviceId,
        message: 'Click "Enable Push Notifications" to grant permission for this device.',
      };
    }
    currentPermission = await Notification.requestPermission();
    if (currentPermission === 'denied') {
      return {
        status: 'denied',
        permission: 'denied',
        deviceId,
        message:
          'Notification permission was denied. In-app notifications and open-tab sound alerts will still work.',
      };
    }
    if (currentPermission !== 'granted') {
      return {
        status: 'permission_required',
        permission: currentPermission,
        deviceId,
        message: 'Notification permission prompt was dismissed before granting access.',
      };
    }
  }

  const swResult = await registerFirebaseMessagingServiceWorker();
  if (!swResult.registration) {
    return {
      status: 'error',
      permission: currentPermission,
      deviceId,
      message: swResult.error || 'Failed to register Firebase Messaging Service Worker.',
    };
  }

  if (!isVapidKeyConfigured()) {
    return {
      status: 'vapid_missing',
      permission: currentPermission,
      deviceId,
      message:
        'Browser notification permission is granted and Service Worker is active, but VITE_FIREBASE_VAPID_KEY is not configured yet for background FCM Web Push.',
    };
  }

  try {
    const messaging = await getMessagingInstance();
    if (!messaging) {
      return {
        status: 'unsupported',
        permission: currentPermission,
        deviceId,
        message: 'Firebase Messaging SDK could not initialize in this browser.',
      };
    }

    const token = await getToken(messaging, {
      vapidKey: firebaseVapidKey,
      serviceWorkerRegistration: swResult.registration,
    });

    if (!token) {
      return {
        status: 'error',
        permission: currentPermission,
        deviceId,
        message: 'Browser did not return an FCM registration token.',
      };
    }

    await syncAdminFcmTokenRecord({
      deviceId,
      token,
      authUser,
      permission: currentPermission,
    });

    return {
      status: 'registered',
      permission: currentPermission,
      token,
      deviceId,
      message: 'This device is registered to receive background and foreground order push notifications.',
    };
  } catch (err: any) {
    return {
      status: 'error',
      permission: currentPermission,
      deviceId,
      message: err?.message || 'Failed to retrieve or store FCM push token.',
    };
  }
}

export async function subscribeToForegroundPushMessages(
  onPayload: (payload: MessagePayload) => void
): Promise<() => void> {
  try {
    const messaging = await getMessagingInstance();
    if (!messaging) return () => {};
    return onMessage(messaging, onPayload);
  } catch {
    return () => {};
  }
}

export function subscribeToAdminFcmDevices(
  callback: (devices: AdminFcmDevice[]) => void
): () => void {
  if (!db) {
    callback([]);
    return () => {};
  }
  try {
    const q = query(collection(db, 'admin_fcm_tokens'), orderBy('updatedAt', 'desc'));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as AdminFcmDevice));
        callback(list);
      },
      (err) => {
        console.warn('Admin FCM devices listener error:', err);
      }
    );
  } catch {
    return () => {};
  }
}

export async function removeAdminFcmDevice(deviceId: string): Promise<void> {
  if (!db || !deviceId) return;
  await deleteDoc(doc(db, 'admin_fcm_tokens', deviceId));
}

export function showAdminDesktopNotification(params: {
  orderId?: string;
  orderNumber?: string;
  totalAmount?: number;
  notifId?: string;
  title?: string;
  body?: string;
  tag?: string;
  timestamp?: string;
  onClick?: (targetId: string) => void;
}): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const tag =
    params.tag ||
    (params.orderId
      ? `ae-order-${params.orderId}`
      : params.notifId
      ? `ae-notif-${params.notifId}`
      : `ae-alert-${Date.now()}`);
  const now = Date.now();
  shownDesktopOrderTags.forEach((ts, key) => {
    if (now - ts > 120000) shownDesktopOrderTags.delete(key);
  });
  if (shownDesktopOrderTags.has(tag)) {
    return false;
  }
  shownDesktopOrderTags.set(tag, now);

  let timePart = '';
  try {
    const d = params.timestamp ? new Date(params.timestamp) : new Date();
    if (!isNaN(d.getTime())) {
      timePart = d.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
    }
  } catch {
    timePart = '';
  }

  const amountPart =
    typeof params.totalAmount === 'number' && params.totalAmount > 0
      ? ` – ₹${params.totalAmount.toLocaleString('en-IN')}`
      : '';

  const notifTitle = params.title || 'New Order Received!';
  const notifBody = params.body
    ? timePart
      ? `${params.body} · ${timePart}`
      : params.body
    : `Order #${params.orderNumber || params.orderId}${amountPart}${timePart ? ` · ${timePart}` : ''}`;

  try {
    const notif = new Notification(notifTitle, {
      body: notifBody,
      icon: '/assets/images/hero_fan_bldc_1790620359971.webp',
      tag,
      requireInteraction: true,
    });
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore focus error
      }
      notif.close();
      if (params.onClick) {
        params.onClick(params.orderId || params.notifId || '');
      }
    };
    return true;
  } catch (err) {
    console.warn('Desktop Notification display note:', err);
    return false;
  }
}

export async function triggerAdminTestPushNotification(deviceId?: string): Promise<{
  success: boolean;
  sentCount: number;
  failedCount: number;
  cleanedCount: number;
  message: string;
}> {
  const currentUser = auth?.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in as an Admin to test push delivery.');
  }
  const idToken = await currentUser.getIdToken(true);
  const res = await fetch('/api/admin/notifications/test-push', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ deviceId: deviceId || undefined }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to dispatch test push notification.');
  }
  return data;
}
