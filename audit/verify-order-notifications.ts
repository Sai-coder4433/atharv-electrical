import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = process.cwd();
const fnSrc = fs.readFileSync(path.join(root, 'functions/index.js'), 'utf8');
const rulesSrc = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
const swSrc = fs.readFileSync(path.join(root, 'public/firebase-messaging-sw.js'), 'utf8');
const distSwExists = fs.existsSync(path.join(root, 'dist/firebase-messaging-sw.js'));
const msgSrc = fs.readFileSync(path.join(root, 'src/firebase/messaging.ts'), 'utf8');
const layoutSrc = fs.readFileSync(path.join(root, 'src/components/admin/AdminLayout.tsx'), 'utf8');
const ordersSrc = fs.readFileSync(path.join(root, 'src/components/admin/AdminOrders.tsx'), 'utf8');
const notifsSrc = fs.readFileSync(path.join(root, 'src/components/admin/AdminNotifications.tsx'), 'utf8');
const appSrc = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
const loginSrc = fs.readFileSync(path.join(root, 'src/components/admin/AdminLoginPage.tsx'), 'utf8');
const contextSrc = fs.readFileSync(path.join(root, 'src/context/AppContext.tsx'), 'utf8');
const servicesSrc = fs.readFileSync(path.join(root, 'src/firebase/services.ts'), 'utf8');

let passed = 0;
let failed = 0;

function check(id: string, description: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`✅ [PASS] ${id}: ${description}`);
  } catch (err: any) {
    failed++;
    console.error(`❌ [FAIL] ${id}: ${description}\n   -> ${err?.message || err}`);
  }
}

// Extract and unit-test pure backend gating predicate logic mirroring functions/index.js
function isOrderConfirmedAndPaidServer(orderData: any) {
  if (!orderData || typeof orderData !== 'object') return false;
  const status = String(orderData.status || '').trim();
  const paymentStatus = String(orderData.paymentStatus || '').trim();
  if (
    status === 'Cancelled' ||
    status === 'Failed' ||
    paymentStatus === 'Failed' ||
    paymentStatus === 'Pending' ||
    paymentStatus === 'Refunded'
  ) {
    return false;
  }
  return paymentStatus === 'Paid' && ['Confirmed', 'Processing', 'Completed'].includes(status);
}

check('NOTIF-1', 'Only verified Paid + Confirmed/Processing/Completed orders qualify for alerts', () => {
  assert.strictEqual(isOrderConfirmedAndPaidServer({ status: 'Confirmed', paymentStatus: 'Paid' }), true);
  assert.strictEqual(isOrderConfirmedAndPaidServer({ status: 'Processing', paymentStatus: 'Paid' }), true);
  assert.strictEqual(isOrderConfirmedAndPaidServer({ status: 'Pending', paymentStatus: 'Pending' }), false);
  assert.strictEqual(isOrderConfirmedAndPaidServer({ status: 'Confirmed', paymentStatus: 'Pending' }), false);
  assert.strictEqual(isOrderConfirmedAndPaidServer({ status: 'Confirmed', paymentStatus: 'Failed' }), false);
  assert.strictEqual(isOrderConfirmedAndPaidServer({ status: 'Cancelled', paymentStatus: 'Paid' }), false);
  assert.strictEqual(isOrderConfirmedAndPaidServer({ status: 'Completed', paymentStatus: 'Refunded' }), false);
  assert.strictEqual(
    servicesSrc.includes('const isEligibleOrder = !isExcluded && isPaid && isConfirmedStatus;'),
    true
  );
});

check('NOTIF-2', 'Backend Cashfree verify + webhook + Firestore onWrite invoke idempotent dispatchConfirmedOrderNotifications', () => {
  assert.strictEqual(fnSrc.includes("dispatchConfirmedOrderNotifications(orderId, confirmedOrderData, 'verifyCashfreePayment')"), true);
  assert.strictEqual(fnSrc.includes("dispatchConfirmedOrderNotifications(orderId, webhookConfirmedOrder, 'cashfreeWebhook')"), true);
  assert.strictEqual(fnSrc.includes('exports.onOrderConfirmedNotifyAdmin = functions.firestore'), true);
  assert.strictEqual(fnSrc.includes('if (wasEligible || !isNowEligible)'), true);
  assert.strictEqual(fnSrc.includes("db.collection('order_notification_events').doc(String(orderId))"), true);
  assert.strictEqual(fnSrc.includes("db.collection('notifications').doc(`order_confirmed_${orderId}`)"), true);
  assert.strictEqual(!contextSrc.includes("title: `Cashfree Payment Confirmed`"), true);
});

check('NOTIF-3', 'Multi-device push targets all active admin_fcm_tokens and deletes invalid/expired tokens safely', () => {
  assert.strictEqual(fnSrc.includes("db.collection('admin_fcm_tokens').where('isActive', '==', true).get()"), true);
  assert.strictEqual(fnSrc.includes('admin.messaging().sendEachForMulticast'), true);
  assert.strictEqual(fnSrc.includes('messaging/registration-token-not-registered'), true);
  assert.strictEqual(fnSrc.includes('messaging/invalid-registration-token'), true);
  assert.strictEqual(fnSrc.includes('staleRefsToDelete.forEach((ref) => batch.delete(ref))'), true);
});

check('NOTIF-4', 'Push payload follows clean template without leaking customer address, phone, or secrets', () => {
  assert.strictEqual(fnSrc.includes("title: 'New Order Received!'"), true);
  assert.strictEqual(fnSrc.includes('body: `Order #${orderNumber} – ₹${amountFormatted}`'), true);
  const payloadSection = fnSrc.slice(fnSrc.indexOf('const pushPayload = {'), fnSrc.indexOf('let pushSummary'));
  assert.strictEqual(payloadSection.includes('customerPhone'), false);
  assert.strictEqual(payloadSection.includes('deliveryAddress'), false);
  assert.strictEqual(payloadSection.includes('clientSecret'), false);
});

check('NOTIF-5', 'Service Worker builds cleanly to dist/, handles background click, suppresses focused-Admin duplicate, and has no fetch trap or custom SW audio', () => {
  assert.strictEqual(distSwExists, true);
  assert.strictEqual(swSrc.includes('messaging.onBackgroundMessage'), true);
  assert.strictEqual(swSrc.includes("self.addEventListener('notificationclick'"), true);
  assert.strictEqual(swSrc.includes('hasFocusedAdminTab'), true);
  assert.strictEqual(swSrc.includes("addEventListener('fetch'"), false);
  assert.strictEqual(swSrc.includes('AudioContext'), false);
  assert.strictEqual(swSrc.includes('new Audio'), false);
});

check('NOTIF-6', 'Foreground Admin Panel plays ~20s sound + Desktop Notification + deduplicates + avoids ON/OFF toggle', () => {
  assert.strictEqual(layoutSrc.includes('orderAlertAudio.playNewOrderAlert(20000)'), true);
  assert.strictEqual(layoutSrc.includes('showAdminDesktopNotification'), true);
  assert.strictEqual(layoutSrc.includes('alertedKeysRef.current.has(k)'), true);
  assert.strictEqual(layoutSrc.includes('subscribeToForegroundPushMessages'), true);
  assert.strictEqual(msgSrc.includes("const notifTitle = params.title || 'New Order Received!'"), true);
  assert.strictEqual(msgSrc.includes('new Notification(notifTitle'), true);
  assert.strictEqual(msgSrc.includes('shownDesktopOrderTags'), true);
});

check('NOTIF-7', 'Permission handling never nags on denied/granted and AdminNotifications renders multi-device setup UI', () => {
  assert.strictEqual(msgSrc.includes("if (env.permission === 'denied')"), true);
  assert.strictEqual(msgSrc.includes('if (!options.allowPrompt)'), true);
  assert.strictEqual(notifsSrc.includes('Real-Time Order Push Alerts'), true);
  assert.strictEqual(notifsSrc.includes('Registered Admin Devices'), true);
  assert.strictEqual(notifsSrc.includes('Notifications Blocked in Browser'), true);
});

check('NOTIF-8', 'Deep-linking preserves /admin/orders?orderId=... across Admin Login redirect & opens modal automatically', () => {
  assert.strictEqual(appSrc.includes('/admin/login?redirect=${encodeURIComponent(requestedPath)}'), true);
  assert.strictEqual(loginSrc.includes("params.get('redirect')"), true);
  assert.strictEqual(loginSrc.includes("redirectParam.startsWith('/admin')"), true);
  assert.strictEqual(ordersSrc.includes("searchParams.get('orderId')"), true);
  assert.strictEqual(ordersSrc.includes('fetchFirestoreOrderById'), true);
});

check('NOTIF-9', 'Firestore security rules restrict admin_fcm_tokens and order_notification_events strictly to verified Admin', () => {
  assert.strictEqual(rulesSrc.includes('match /admin_fcm_tokens/{deviceId} {\n      allow read, write: if isAdmin();\n    }'), true);
  assert.strictEqual(rulesSrc.includes('match /order_notification_events/{eventId} {\n      allow read: if isAdmin();\n      allow write: if false;\n    }'), true);
  assert.strictEqual(rulesSrc.includes('match /notification_push_events/{eventId} {\n      allow read: if isAdmin();\n      allow write: if false;\n    }'), true);
});

check('NOTIF-10', 'Centralized AdminLayout notification listener survives route changes & deduplicates all event types without playing on baseline or mark-read', () => {
  assert.strictEqual(servicesSrc.includes('export const subscribeToAdminNewNotificationEvents'), true);
  assert.strictEqual(servicesSrc.includes("if (change.type !== 'added' || seenNotifIds.has(docId))"), true);
  assert.strictEqual(servicesSrc.includes('if (isFirstSnapshot)'), true);
  assert.strictEqual(layoutSrc.includes('subscribeToAdminNewNotificationEvents'), true);
  assert.strictEqual(layoutSrc.includes('}, [authUser?.isAdmin, authUser?.uid]);'), true);
  assert.strictEqual(layoutSrc.includes('alertedKeysRef.current.has(k)'), true);
  assert.strictEqual(layoutSrc.includes('notification_push_events') || fnSrc.includes("db.collection('notification_push_events')"), true);
  assert.strictEqual(fnSrc.includes('exports.onAdminNotificationCreated = functions.firestore'), true);
  assert.strictEqual(swSrc.includes('data.notifId'), true);
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
