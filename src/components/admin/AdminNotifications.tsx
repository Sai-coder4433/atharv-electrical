import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  AlertTriangle,
  ShoppingBag,
  CreditCard,
  UserPlus,
  XCircle,
  RotateCcw,
  Truck,
  Check,
  Trash2,
  Smartphone,
  ShieldCheck,
  Send,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AdminFcmDevice, AdminNotification } from '../../types';
import {
  getNotificationEnvironmentStatus,
  getOrCreateAdminDeviceId,
  NotificationEnvironmentStatus,
  removeAdminFcmDevice,
  setupAdminPushNotifications,
  subscribeToAdminFcmDevices,
  triggerAdminTestPushNotification,
} from '../../firebase/messaging';

export const AdminNotifications: React.FC = () => {
  const navigate = useNavigate();
  const {
    notifications,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    clearAllNotifications,
    setSelectedOrderForTracking,
    setAdminView,
    orders,
    authUser,
    showToast,
  } = useApp();

  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [envStatus, setEnvStatus] = useState<NotificationEnvironmentStatus | null>(null);
  const [devices, setDevices] = useState<AdminFcmDevice[]>([]);
  const [setupMessage, setSetupMessage] = useState<string | null>(null);
  const [isSettingUpPush, setIsSettingUpPush] = useState(false);
  const [isSendingTestPush, setIsSendingTestPush] = useState(false);
  const currentDeviceId = getOrCreateAdminDeviceId();

  const refreshEnvStatus = async () => {
    const status = await getNotificationEnvironmentStatus();
    setEnvStatus(status);
  };

  useEffect(() => {
    void refreshEnvStatus();
    if (!authUser?.isAdmin) return;
    const unsub = subscribeToAdminFcmDevices((list) => setDevices(list));
    return () => unsub();
  }, [authUser?.isAdmin]);

  const handleEnablePush = async () => {
    if (!authUser?.isAdmin) return;
    setIsSettingUpPush(true);
    setSetupMessage(null);
    try {
      const result = await setupAdminPushNotifications(authUser, { allowPrompt: true });
      setSetupMessage(result.message);
      await refreshEnvStatus();
      if (result.status === 'registered') {
        showToast('Push notifications enabled for this Admin device.', 'success');
      } else if (result.status === 'denied' || result.status === 'vapid_missing') {
        showToast(result.message, 'info');
      } else {
        showToast(result.message, 'error');
      }
    } finally {
      setIsSettingUpPush(false);
    }
  };

  const handleSendTestPush = async () => {
    setIsSendingTestPush(true);
    try {
      const res = await triggerAdminTestPushNotification();
      showToast(res.message, res.sentCount > 0 ? 'success' : 'info');
      setSetupMessage(res.message);
    } catch (err: any) {
      const msg = err?.message || 'Could not dispatch test push notification.';
      showToast(msg, 'error');
      setSetupMessage(msg);
    } finally {
      setIsSendingTestPush(false);
    }
  };

  const handleRemoveDevice = async (deviceId: string) => {
    try {
      await removeAdminFcmDevice(deviceId);
      showToast('Device removed from Admin notification targets.', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Failed to remove device.', 'error');
    }
  };

  const filteredNotifs = notifications.filter((n) => {
    if (filter === 'unread') return !n.read;
    return true;
  });

  const unreadCount = notifications.filter((n) => !n.read).length;

  const getIcon = (type: AdminNotification['type']) => {
    switch (type) {
      case 'order_created':
        return <ShoppingBag className="w-4 h-4 text-[#FF6A00]" />;
      case 'payment_success':
        return <CreditCard className="w-4 h-4 text-[#168A45]" />;
      case 'payment_failed':
        return <XCircle className="w-4 h-4 text-red-600" />;
      case 'low_stock':
        return <AlertTriangle className="w-4 h-4 text-amber-500" />;
      case 'out_of_stock':
        return <AlertTriangle className="w-4 h-4 text-red-600" />;
      case 'customer_registered':
        return <UserPlus className="w-4 h-4 text-purple-600" />;
      case 'order_cancelled':
        return <XCircle className="w-4 h-4 text-red-500" />;
      case 'refund_requested':
        return <RotateCcw className="w-4 h-4 text-amber-600" />;
      case 'shipment_delivered':
        return <Truck className="w-4 h-4 text-[#168A45]" />;
      default:
        return <Bell className="w-4 h-4 text-gray-500" />;
    }
  };

  const handleAction = (n: AdminNotification) => {
    markNotificationAsRead(n.id);
    if (n.relatedType === 'order' && n.relatedId) {
      if (n.type === 'order_cancelled' || n.type === 'refund_requested') {
        setAdminView('cancellations');
        navigate('/admin/cancellations');
        return;
      }
      const match = orders.find((o) => o.id === n.relatedId || o.orderNumber === n.relatedId);
      if (match) {
        setSelectedOrderForTracking(match);
      }
      setAdminView('orders');
      navigate(`/admin/orders?orderId=${encodeURIComponent(n.relatedId)}`);
    } else if (n.type === 'low_stock' || n.type === 'out_of_stock') {
      setAdminView('inventory');
      navigate('/admin/inventory');
    } else if (n.relatedType === 'product') {
      setAdminView('products');
      navigate('/admin/products');
    } else if (n.relatedType === 'customer') {
      setAdminView('crm');
      navigate('/admin/crm');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#FF6A00] bg-orange-50 border border-orange-100 px-3 py-1 rounded-full">
              ATHARV ELECTRICAL · System Alerts
            </span>
            {unreadCount > 0 && (
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700">
                {unreadCount} unread
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 mt-2.5">
            Business Notification Centre
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 mt-1">
            Real-time triggers for incoming orders, payments, inventory alerts, and customer activity.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <button
              onClick={markAllNotificationsAsRead}
              className="px-3.5 py-2 rounded-xl text-xs font-bold text-gray-700 bg-gray-100 hover:bg-gray-200 transition-colors flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Mark All Read</span>
            </button>
          )}

          {notifications.length > 0 && (
            <button
              onClick={clearAllNotifications}
              className="px-3.5 py-2 rounded-xl text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 transition-colors flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear All</span>
            </button>
          )}
        </div>
      </div>

      {/* Multi-Device Web Push & Browser Permission Setup */}
      <div className="bg-white rounded-3xl p-6 border border-gray-200 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-orange-50 text-[#FF6A00] flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-gray-900">
                Real-Time Order Push Alerts (Laptop &amp; Mobile Admin)
              </h2>
              <p className="text-[11px] text-gray-500">
                Open Admin Panel plays a ~20s store alert sound + desktop alert. Background Web Push requires notification permission and HTTPS.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {envStatus?.permission === 'default' && (
              <button
                type="button"
                onClick={handleEnablePush}
                disabled={isSettingUpPush}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-atharvay-gradient shadow-xs hover:shadow flex items-center gap-1.5 disabled:opacity-50"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>{isSettingUpPush ? 'Enabling...' : 'Enable Push Notifications'}</span>
              </button>
            )}

            {envStatus?.permission === 'granted' && (
              <>
                <button
                  type="button"
                  onClick={handleEnablePush}
                  disabled={isSettingUpPush}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold text-gray-700 bg-gray-100 hover:bg-gray-200 flex items-center gap-1.5 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSettingUpPush ? 'animate-spin' : ''}`} />
                  <span>Sync This Device</span>
                </button>
                <button
                  type="button"
                  onClick={handleSendTestPush}
                  disabled={isSendingTestPush || devices.length === 0 || !envStatus.hasVapidKey}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-[#171717] hover:bg-black flex items-center gap-1.5 disabled:opacity-40"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isSendingTestPush ? 'Sending...' : 'Send Admin Test Alert'}</span>
                </button>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-2xl bg-gray-50 border border-gray-200">
            <span className="text-[10px] font-bold uppercase text-gray-400 block">Browser Permission</span>
            <span
              className={`mt-1 inline-flex items-center gap-1.5 font-bold ${
                envStatus?.permission === 'granted'
                  ? 'text-[#168A45]'
                  : envStatus?.permission === 'denied'
                  ? 'text-red-600'
                  : 'text-amber-600'
              }`}
            >
              {envStatus?.permission === 'granted' ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5" />
              )}
              <span>
                {envStatus?.permission === 'granted'
                  ? 'Granted'
                  : envStatus?.permission === 'denied'
                  ? 'Blocked / Denied'
                  : envStatus?.permission === 'default'
                  ? 'Not Enabled Yet'
                  : 'Unsupported'}
              </span>
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-gray-50 border border-gray-200">
            <span className="text-[10px] font-bold uppercase text-gray-400 block">Messaging Service Worker</span>
            <span
              className={`mt-1 inline-flex items-center gap-1.5 font-bold ${
                envStatus?.serviceWorkerState === 'registered' ? 'text-[#168A45]' : 'text-gray-700'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>
                {envStatus?.serviceWorkerState === 'registered'
                  ? 'Registered (/firebase-messaging-sw.js)'
                  : envStatus?.serviceWorkerState === 'unsupported'
                  ? 'Unsupported in Browser'
                  : 'Waiting for Activation'}
              </span>
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-gray-50 border border-gray-200">
            <span className="text-[10px] font-bold uppercase text-gray-400 block">FCM Web Push VAPID Key</span>
            <span
              className={`mt-1 inline-flex items-center gap-1.5 font-bold ${
                envStatus?.hasVapidKey ? 'text-[#168A45]' : 'text-amber-700'
              }`}
            >
              {envStatus?.hasVapidKey ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
              <span>
                {envStatus?.hasVapidKey
                  ? 'Configured (VITE_FIREBASE_VAPID_KEY)'
                  : 'Missing VITE_FIREBASE_VAPID_KEY'}
              </span>
            </span>
          </div>
        </div>

        {envStatus?.permission === 'denied' && (
          <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs">
            <strong>Notifications Blocked in Browser:</strong> Open your browser site settings for this domain and set Notifications to <strong>Allow</strong>, then reload. While blocked, background push cannot be delivered, though open-tab in-app alerts and the ~20s order sound remain active.
          </div>
        )}

        {setupMessage && (
          <div className="p-3 rounded-2xl bg-blue-50 border border-blue-200 text-blue-900 text-xs">
            {setupMessage}
          </div>
        )}

        {/* Registered Admin Devices */}
        <div className="pt-2 border-t border-gray-100 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-gray-800">
              Registered Admin Devices ({devices.filter((d) => d.isActive !== false).length})
            </span>
            <span className="text-[11px] text-gray-400">Supports laptop &amp; mobile Chrome browsers</span>
          </div>

          {devices.length === 0 ? (
            <p className="text-[11px] text-gray-500">
              No background push devices registered yet. Grant notification permission on your laptop and mobile Chrome Admin sessions to register them.
            </p>
          ) : (
            <div className="divide-y divide-gray-100 border border-gray-200 rounded-2xl overflow-hidden text-xs">
              {devices.map((dev) => (
                <div key={dev.id} className="px-4 py-2.5 flex items-center justify-between gap-3 bg-white">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-gray-900 truncate">{dev.deviceLabel || 'Admin Browser'}</span>
                      {dev.deviceId === currentDeviceId && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-100 text-[#FF6A00]">
                          This Device
                        </span>
                      )}
                      {dev.isActive !== false && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-green-100 text-[#168A45]">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-gray-500 truncate">
                      {dev.adminEmail} · Updated{' '}
                      {dev.updatedAt ? new Date(dev.updatedAt).toLocaleString('en-IN') : 'Recently'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveDevice(dev.deviceId || dev.id)}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-red-600 hover:bg-red-50 shrink-0"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 border-b border-gray-200 pb-2">
        <button
          onClick={() => setFilter('all')}
          className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all ${
            filter === 'all'
              ? 'bg-[#171717] text-white shadow-xs'
              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          }`}
        >
          All Alerts ({notifications.length})
        </button>
        <button
          onClick={() => setFilter('unread')}
          className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all ${
            filter === 'unread'
              ? 'bg-[#171717] text-white shadow-xs'
              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          }`}
        >
          Unread ({unreadCount})
        </button>
      </div>

      {/* Notifications List */}
      <div className="space-y-3">
        {filteredNotifs.length === 0 ? (
          <div className="bg-white rounded-3xl border border-gray-200 p-12 text-center space-y-2">
            <Bell className="w-10 h-10 text-gray-300 mx-auto" />
            <p className="text-xs font-bold text-gray-700">No notifications to display.</p>
            <p className="text-[11px] text-gray-400">All business alerts and operational updates will appear here.</p>
          </div>
        ) : (
          filteredNotifs.map((n) => (
            <div
              key={n.id}
              onClick={() => handleAction(n)}
              className={`p-4 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-4 ${
                !n.read
                  ? 'bg-white border-[#FFB000] shadow-xs'
                  : 'bg-gray-50/70 border-gray-200 hover:bg-gray-100/70'
              }`}
            >
              <div className="flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-white border border-gray-200 flex items-center justify-center shrink-0 shadow-2xs mt-0.5">
                  {getIcon(n.type)}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="font-bold text-xs text-gray-900">{n.title}</h4>
                    {!n.read && (
                      <span className="w-2 h-2 rounded-full bg-[#FF6A00] animate-pulse" />
                    )}
                  </div>
                  <p className="text-xs text-gray-600 mt-0.5">{n.description}</p>
                  <span className="text-[10px] text-gray-400 mt-1 block">
                    {new Date(n.timestamp).toLocaleString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    markNotificationAsRead(n.id);
                  }}
                  className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-200 text-xs"
                  title="Mark as read"
                >
                  <Check className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
