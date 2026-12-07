/* eslint-disable no-undef */
/**
 * ATHARV ELECTRICAL — Firebase Cloud Messaging (FCM) Web Push Service Worker
 * Strictly scoped to background Web Push notifications for authorized Admin devices.
 * Does NOT register any `fetch` handler so normal site traffic, Firebase Hosting rewrites,
 * product images, and API calls remain completely unaffected.
 */

try {
  importScripts('https://www.gstatic.com/firebasejs/13.0.0/firebase-app-compat.js');
  importScripts('https://www.gstatic.com/firebasejs/13.0.0/firebase-messaging-compat.js');
} catch (err) {
  console.warn('[FCM SW] Failed to load Firebase compat scripts:', err);
}

// Public Firebase client configuration for atharv-electrical-chakan (no private secrets)
var SW_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCBpC_pJ-c63n6pJUTL9my4fjr1DE1-9i8',
  authDomain: 'atharv-electrical-chakan.firebaseapp.com',
  projectId: 'atharv-electrical-chakan',
  storageBucket: 'atharv-electrical-chakan.firebasestorage.app',
  messagingSenderId: '550988445146',
  appId: '1:550988445146:web:d904b34a3a2f9f0c90fce3',
};

// Track recently displayed order notification tags in SW memory to avoid duplicate renders
var recentDispatchedOrderTags = new Map();

function markAndShouldDisplayOrderTag(tag) {
  var now = Date.now();
  recentDispatchedOrderTags.forEach(function (ts, key) {
    if (now - ts > 120000) {
      recentDispatchedOrderTags.delete(key);
    }
  });
  if (recentDispatchedOrderTags.has(tag)) {
    return false;
  }
  recentDispatchedOrderTags.set(tag, now);
  return true;
}

function formatShortTime(isoStr) {
  try {
    var d = isoStr ? new Date(isoStr) : new Date();
    if (isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch (e) {
    return '';
  }
}

if (typeof firebase !== 'undefined') {
  try {
    if (!firebase.apps || firebase.apps.length === 0) {
      firebase.initializeApp(SW_FIREBASE_CONFIG);
    }
    var messaging = firebase.messaging();

    messaging.onBackgroundMessage(function (payload) {
      var data = (payload && payload.data) || {};
      var orderId = data.orderId || '';
      var notifId = data.notifId || '';
      var orderNumber = data.orderNumber || orderId || '';
      var amountText = data.amountFormatted || (data.amount ? '₹' + Number(data.amount).toLocaleString('en-IN') : '');
      var timeText = formatShortTime(data.timestamp);
      var tag = data.tag || (orderId ? 'ae-order-' + orderId : notifId ? 'ae-notif-' + notifId : 'ae-alert-' + Date.now());

      if (!markAndShouldDisplayOrderTag(tag)) {
        return Promise.resolve();
      }

      // Prevent duplicate OS notification if an Admin Panel tab is currently open & actively visible
      return self.clients
        .matchAll({ type: 'window', includeUncontrolled: true })
        .then(function (windowClients) {
          var hasFocusedAdminTab = windowClients.some(function (client) {
            return (
              client &&
              client.url &&
              client.url.indexOf('/admin') !== -1 &&
              client.url.indexOf('/admin/login') === -1 &&
              client.visibilityState === 'visible' &&
              client.focused === true
            );
          });

          if (hasFocusedAdminTab) {
            return Promise.resolve();
          }

          var title = data.title || 'New Order Received!';
          var primaryLine = data.body
            ? data.body
            : orderNumber
            ? 'Order #' + orderNumber + (amountText ? ' – ' + amountText : '')
            : 'New business notification in Admin Centre';
          var body = timeText ? primaryLine + ' · ' + timeText : primaryLine;
          var clickUrl = data.clickUrl || (orderId ? '/admin/orders?orderId=' + encodeURIComponent(orderId) : '/admin/notifications');

          // Uses standard OS/browser notification sound (no custom audio attempted in background SW)
          return self.registration.showNotification(title, {
            body: body,
            icon: data.icon || '/assets/images/hero_fan_bldc_1790620359971.webp',
            badge: data.badge || '/assets/images/hero_fan_bldc_1790620359971.webp',
            tag: tag,
            renotify: false,
            requireInteraction: true,
            data: {
              orderId: orderId,
              notifId: notifId,
              orderNumber: orderNumber,
              url: clickUrl,
              isTest: data.isTest === 'true',
            },
          });
        });
    });
  } catch (initErr) {
    console.warn('[FCM SW] Initialization note:', initErr);
  }
}

self.addEventListener('notificationclick', function (event) {
  event.notification.close();

  var notifData = (event.notification && event.notification.data) || {};
  var targetPath = notifData.url || (notifData.orderId ? '/admin/orders?orderId=' + encodeURIComponent(notifData.orderId) : '/admin/orders');
  var targetFullUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(function (clientList) {
        // Prefer an existing authenticated admin window tab
        for (var i = 0; i < clientList.length; i++) {
          var client = clientList[i];
          if (client.url && client.url.indexOf(self.location.origin) === 0 && 'focus' in client) {
            return client.focus().then(function (focusedClient) {
              if (focusedClient && typeof focusedClient.postMessage === 'function') {
                focusedClient.postMessage({
                  type: 'AE_OPEN_ADMIN_ORDER',
                  orderId: notifData.orderId || '',
                  orderNumber: notifData.orderNumber || '',
                  url: targetPath,
                });
              }
              if (focusedClient && 'navigate' in focusedClient && focusedClient.url.indexOf('/admin/orders') === -1) {
                return focusedClient.navigate(targetFullUrl);
              }
              return focusedClient;
            });
          }
        }

        if (self.clients.openWindow) {
          return self.clients.openWindow(targetFullUrl);
        }
        return null;
      })
  );
});

self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(self.clients.claim());
});
