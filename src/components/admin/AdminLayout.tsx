import React, { useState, useEffect, useRef } from 'react';
import {
  LayoutDashboard,
  Package,
  Layers,
  FolderTree,
  Award,
  Warehouse,
  ShoppingBag,
  Users,
  Tag,
  Sliders,
  Star,
  CreditCard,
  Store,
  Settings,
  ArrowLeft,
  ExternalLink,
  LogOut,
  Truck,
  BarChart3,
  ShieldCheck,
  TrendingUp,
  Bell,
  Menu,
  X,
  RotateCcw,
  Volume2,
} from 'lucide-react';
import {
  subscribeToAdminNewConfirmedOrders,
  subscribeToAdminNewNotificationEvents,
} from '../../firebase/services';
import {
  setupAdminPushNotifications,
  showAdminDesktopNotification,
  subscribeToForegroundPushMessages,
} from '../../firebase/messaging';
import { orderAlertAudio } from '../../utils/orderAlertAudio';
import { Logo } from '../common/Logo';
import { useApp } from '../../context/AppContext';
import { AdminDashboard } from './AdminDashboard';
import { AdminProducts } from './AdminProducts';
import { AdminCategories } from './AdminCategories';
import { AdminSubcategories } from './AdminSubcategories';
import { AdminBrands } from './AdminBrands';
import { AdminInventory } from './AdminInventory';
import { AdminOrders } from './AdminOrders';
import { AdminCoupons } from './AdminCoupons';
import { AdminBanners } from './AdminBanners';
import { AdminReviews } from './AdminReviews';
import { AdminPayments } from './AdminPayments';
import { AdminStoreSettings } from './AdminStoreSettings';
import { AdminSettings } from './AdminSettings';
import { AdminShipping } from './AdminShipping';
import { AdminReports } from './AdminReports';
import { AdminActivityLogs } from './AdminActivityLogs';
import { AdminCRM } from './AdminCRM';
import { AdminSalesAnalytics } from './AdminSalesAnalytics';
import { AdminProductAnalytics } from './AdminProductAnalytics';
import { AdminFinancials } from './AdminFinancials';
import { AdminNotifications } from './AdminNotifications';
import { AdminProductOrdering } from './AdminProductOrdering';
import { AdminNewArrivals } from './AdminNewArrivals';
import { AdminCancellations } from './AdminCancellations';
import { useNavigate, useLocation } from 'react-router-dom';

interface NavItem {
  id: string;
  label: string;
  icon: any;
  badge?: number | string;
  badgeColor?: string;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

export const AdminLayout: React.FC = () => {
  const {
    adminView,
    setAdminView,
    orders,
    products,
    shipments,
    notifications,
    authUser,
    logout,
  } = useApp();

  const navigate = useNavigate();
  const location = useLocation();
  const navigateRef = useRef(navigate);
  const setAdminViewRef = useRef(setAdminView);
  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);
  useEffect(() => {
    setAdminViewRef.current = setAdminView;
  }, [setAdminView]);

  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [activeAlert, setActiveAlert] = useState<{
    key: string;
    title: string;
    subtitle: string;
    timestamp?: string;
    targetPath: string;
    targetAdminView: string;
    ctaLabel: string;
  } | null>(null);
  const [autoplayBlockedNotice, setAutoplayBlockedNotice] = useState(false);
  const pendingAlertQueueRef = useRef<typeof activeAlert>(null);
  const alertedKeysRef = useRef<Set<string>>(new Set());
  const alertClearTimerRef = useRef<number | null>(null);

  // Unlock browser WebAudio on first legitimate Admin interaction (mouse, touch, keyboard)
  useEffect(() => {
    if (!authUser?.isAdmin) return;

    const handleFirstInteraction = async () => {
      const unlocked = await orderAlertAudio.unlockAudio();
      if (unlocked) {
        setAutoplayBlockedNotice(false);
        if (pendingAlertQueueRef.current) {
          const queuedAlert = pendingAlertQueueRef.current;
          pendingAlertQueueRef.current = null;
          const res = await orderAlertAudio.playNewOrderAlert(20000);
          if (res.played) {
            setActiveAlert(queuedAlert);
            if (alertClearTimerRef.current) window.clearTimeout(alertClearTimerRef.current);
            alertClearTimerRef.current = window.setTimeout(() => setActiveAlert(null), 20000);
          }
        }
      }
    };

    window.addEventListener('pointerdown', handleFirstInteraction, { passive: true });
    window.addEventListener('keydown', handleFirstInteraction, { passive: true });
    window.addEventListener('touchstart', handleFirstInteraction, { passive: true });
    window.addEventListener('click', handleFirstInteraction, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
      window.removeEventListener('touchstart', handleFirstInteraction);
      window.removeEventListener('click', handleFirstInteraction);
    };
  }, [authUser?.isAdmin]);

  // Centralized Admin Alert Listener (stays mounted across ALL /admin/* pages; tears down ONLY on logout/unmount)
  useEffect(() => {
    if (!authUser?.isAdmin) return;

    let isDisposed = false;

    const triggerUnifiedAlert = async (params: {
      dedupeKeys: string[];
      title: string;
      subtitle: string;
      timestamp?: string;
      desktopOrderId?: string;
      desktopOrderNumber?: string;
      desktopAmount?: number;
      desktopNotifId?: string;
      desktopTag: string;
      targetPath: string;
      targetAdminView: string;
      ctaLabel: string;
    }) => {
      const validKeys = params.dedupeKeys.filter(Boolean);
      if (validKeys.length === 0) return;
      if (validKeys.some((k) => alertedKeysRef.current.has(k))) {
        return;
      }
      validKeys.forEach((k) => alertedKeysRef.current.add(k));

      const bannerData = {
        key: validKeys[0],
        title: params.title,
        subtitle: params.subtitle,
        timestamp: params.timestamp,
        targetPath: params.targetPath,
        targetAdminView: params.targetAdminView,
        ctaLabel: params.ctaLabel,
      };

      setActiveAlert(bannerData);
      if (alertClearTimerRef.current) window.clearTimeout(alertClearTimerRef.current);
      alertClearTimerRef.current = window.setTimeout(() => {
        setActiveAlert(null);
      }, 20000);

      showAdminDesktopNotification({
        orderId: params.desktopOrderId,
        orderNumber: params.desktopOrderNumber,
        totalAmount: params.desktopAmount,
        notifId: params.desktopNotifId,
        title: params.title,
        body: params.subtitle,
        tag: params.desktopTag,
        timestamp: params.timestamp,
        onClick: () => {
          setAdminViewRef.current(params.targetAdminView);
          navigateRef.current(params.targetPath);
        },
      });

      const res = await orderAlertAudio.playNewOrderAlert(20000);
      if (!isDisposed && res.played) {
        setAutoplayBlockedNotice(false);
      } else if (!isDisposed && res.reason === 'autoplay_blocked') {
        pendingAlertQueueRef.current = bannerData;
        setAutoplayBlockedNotice(true);
      }
    };

    // 1. Primary Business Notification Centre real-time listener (all Admin event types)
    const unsubscribeNotifications = subscribeToAdminNewNotificationEvents((notif) => {
      const isOrderLink = notif.relatedType === 'order' && Boolean(notif.relatedId);
      const isConfirmedOrderNotif =
        notif.id.startsWith('order_confirmed_') ||
        (notif.type === 'payment_success' && isOrderLink);

      const dedupeKeys = [`notif:${notif.id}`];
      if (isConfirmedOrderNotif && notif.relatedId) {
        dedupeKeys.push(`order:${notif.relatedId}`);
      }

      let targetPath = '/admin/notifications';
      let targetAdminView = 'notifications';
      let ctaLabel = 'View Notification';

      if (isOrderLink && notif.relatedId) {
        if (notif.type === 'order_cancelled' || notif.type === 'refund_requested') {
          targetPath = '/admin/cancellations';
          targetAdminView = 'cancellations';
          ctaLabel = 'Review Request';
        } else {
          targetPath = `/admin/orders?orderId=${encodeURIComponent(notif.relatedId)}`;
          targetAdminView = 'orders';
          ctaLabel = 'Open Order Details';
        }
      } else if (notif.relatedType === 'product' || notif.type === 'low_stock' || notif.type === 'out_of_stock') {
        targetPath = '/admin/inventory';
        targetAdminView = 'inventory';
        ctaLabel = 'View Inventory';
      } else if (notif.relatedType === 'customer') {
        targetPath = '/admin/crm';
        targetAdminView = 'crm';
        ctaLabel = 'View Customer';
      }

      void triggerUnifiedAlert({
        dedupeKeys,
        title: notif.title || 'New Business Alert',
        subtitle: notif.description || '',
        timestamp: notif.timestamp,
        desktopOrderId: isOrderLink ? notif.relatedId : undefined,
        desktopOrderNumber: notif.orderNumber,
        desktopAmount: notif.amount,
        desktopNotifId: notif.id,
        desktopTag:
          isConfirmedOrderNotif && notif.relatedId
            ? `ae-order-${notif.relatedId}`
            : `ae-notif-${notif.id}`,
        targetPath,
        targetAdminView,
        ctaLabel,
      });
    });

    // 2. Real-time Paid/Confirmed Orders safety listener (deduplicated with notifications collection)
    const unsubscribeOrders = subscribeToAdminNewConfirmedOrders((newOrder) => {
      const amountSuffix =
        typeof newOrder.totalAmount === 'number' && newOrder.totalAmount > 0
          ? ` – ₹${newOrder.totalAmount.toLocaleString('en-IN')}`
          : '';
      void triggerUnifiedAlert({
        dedupeKeys: [`order:${newOrder.id}`, `notif:order_confirmed_${newOrder.id}`],
        title: 'New Order Received!',
        subtitle: `Order #${newOrder.orderNumber}${amountSuffix}`,
        timestamp: newOrder.createdAt,
        desktopOrderId: newOrder.id,
        desktopOrderNumber: newOrder.orderNumber,
        desktopAmount: newOrder.totalAmount,
        desktopTag: `ae-order-${newOrder.id}`,
        targetPath: `/admin/orders?orderId=${encodeURIComponent(newOrder.id)}`,
        targetAdminView: 'orders',
        ctaLabel: 'Open Order Details',
      });
    });

    // 3. Foreground FCM Web Push listener (deduplicated via shared dedupeKeys + browser notification tag)
    let unsubFcmForeground = () => {};
    void subscribeToForegroundPushMessages((payload) => {
      const data = payload?.data || {};
      if (data.isTest === 'true') {
        showAdminDesktopNotification({
          orderId: data.orderId || undefined,
          orderNumber: data.orderNumber || 'TEST-ALERT',
          totalAmount: data.amount ? Number(data.amount) : 5200,
          notifId: `test_${Date.now()}`,
          title: data.title || 'New Order Received! (Admin Test)',
          body: data.body || 'Order #TEST-ALERT – ₹5,200',
          tag: data.tag || `ae-admin-test-${Date.now()}`,
          timestamp: data.timestamp,
          onClick: () => {
            setAdminViewRef.current('orders');
            navigateRef.current('/admin/orders');
          },
        });
        return;
      }

      if (data.notifId) {
        const targetPath = data.clickUrl || '/admin/notifications';
        const targetAdminView = targetPath.includes('/cancellations')
          ? 'cancellations'
          : targetPath.includes('/inventory')
          ? 'inventory'
          : targetPath.includes('/orders')
          ? 'orders'
          : 'notifications';
        void triggerUnifiedAlert({
          dedupeKeys: [`notif:${data.notifId}`, data.orderId ? `order:${data.orderId}` : ''],
          title: data.title || 'New Business Alert',
          subtitle: data.body || '',
          timestamp: data.timestamp,
          desktopOrderId: data.orderId || undefined,
          desktopOrderNumber: data.orderNumber || undefined,
          desktopAmount: data.amount ? Number(data.amount) : undefined,
          desktopNotifId: data.notifId,
          desktopTag: data.tag || `ae-notif-${data.notifId}`,
          targetPath,
          targetAdminView,
          ctaLabel: targetAdminView === 'orders' ? 'Open Order Details' : 'View Alert',
        });
        return;
      }

      if (!data.orderId) return;
      const amountVal = data.amount ? Number(data.amount) : undefined;
      const amountSuffix =
        typeof amountVal === 'number' && amountVal > 0 ? ` – ₹${amountVal.toLocaleString('en-IN')}` : '';
      void triggerUnifiedAlert({
        dedupeKeys: [`order:${data.orderId}`, `notif:order_confirmed_${data.orderId}`],
        title: data.title || 'New Order Received!',
        subtitle: data.body || `Order #${data.orderNumber || data.orderId}${amountSuffix}`,
        timestamp: data.timestamp,
        desktopOrderId: data.orderId,
        desktopOrderNumber: data.orderNumber || data.orderId,
        desktopAmount: amountVal,
        desktopTag: data.tag || `ae-order-${data.orderId}`,
        targetPath: `/admin/orders?orderId=${encodeURIComponent(data.orderId)}`,
        targetAdminView: 'orders',
        ctaLabel: 'Open Order Details',
      });
    }).then((unsub) => {
      if (isDisposed) {
        unsub();
      } else {
        unsubFcmForeground = unsub;
      }
    });

    // Silently register/refresh FCM device token ONLY if permission was already granted
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      void setupAdminPushNotifications(authUser, { allowPrompt: false });
    }

    const handleVisibilityRefresh = () => {
      if (
        document.visibilityState === 'visible' &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        void setupAdminPushNotifications(authUser, { allowPrompt: false });
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityRefresh);

    // Handle click events forwarded from Service Worker to already-open Admin tab
    const handleSwMessage = (event: MessageEvent) => {
      if (event?.data?.type === 'AE_OPEN_ADMIN_ORDER') {
        const targetUrl = event.data.url || (event.data.orderId ? `/admin/orders?orderId=${encodeURIComponent(event.data.orderId)}` : '/admin/orders');
        const nextView = targetUrl.includes('/cancellations')
          ? 'cancellations'
          : targetUrl.includes('/inventory')
          ? 'inventory'
          : targetUrl.includes('/notifications')
          ? 'notifications'
          : 'orders';
        setAdminViewRef.current(nextView);
        navigateRef.current(targetUrl);
      }
    };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }

    return () => {
      isDisposed = true;
      if (alertClearTimerRef.current) window.clearTimeout(alertClearTimerRef.current);
      orderAlertAudio.stop();
      unsubscribeNotifications();
      unsubscribeOrders();
      unsubFcmForeground();
      document.removeEventListener('visibilitychange', handleVisibilityRefresh);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, [authUser?.isAdmin, authUser?.uid]);

  // Extract current subroute from router path (e.g., "/admin/products" -> "products")
  const pathParts = location.pathname.split('/').filter(Boolean);
  const currentSubroute = pathParts[1] || adminView || 'dashboard';

  const pendingOrdersCount = orders.filter(
    (o) => o.status === 'Pending' || o.status === 'Confirmed'
  ).length;
  const lowStockCount = products.filter(
    (p) => p.stock <= p.lowStockThreshold
  ).length;
  const unreadNotificationsCount = notifications.filter((n) => !n.read).length;

  // Enterprise Grouped Navigation Domains
  const navSections: NavSection[] = [
    {
      title: 'MAIN DASHBOARD',
      items: [
        { id: 'dashboard', label: 'Business Overview', icon: LayoutDashboard },
      ],
    },
    {
      title: 'CRM & CUSTOMERS',
      items: [
        { id: 'crm', label: 'CRM & 360° Intelligence', icon: Users },
      ],
    },
    {
      title: 'BUSINESS ANALYTICS',
      items: [
        { id: 'sales-analytics', label: 'Sales & Revenue Analytics', icon: TrendingUp },
        { id: 'product-analytics', label: 'Product & Brand Analytics', icon: BarChart3 },
        { id: 'financials', label: 'Profit & Financials', icon: CreditCard },
      ],
    },
    {
      title: 'CATALOG & INVENTORY',
      items: [
        { id: 'products', label: 'All Products', icon: Package },
        { id: 'product-ordering', label: 'Sort & Display Order', icon: TrendingUp },
        { id: 'new-arrivals', label: 'New Arrivals Manager', icon: Award },
        { id: 'categories', label: 'Categories', icon: Layers },
        { id: 'subcategories', label: 'Subcategories', icon: FolderTree },
        { id: 'brands', label: 'Brands', icon: Award },
        {
          id: 'inventory',
          label: 'Inventory Control',
          icon: Warehouse,
          badge: lowStockCount > 0 ? lowStockCount : undefined,
          badgeColor: 'bg-amber-100 text-amber-900',
        },
      ],
    },
    {
      title: 'ORDERS & LOGISTICS',
      items: [
        {
          id: 'orders',
          label: 'All Orders',
          icon: ShoppingBag,
          badge: pendingOrdersCount > 0 ? pendingOrdersCount : undefined,
          badgeColor: 'bg-orange-500 text-white',
        },
        {
          id: 'cancellations',
          label: 'Cancellations & Returns',
          icon: RotateCcw,
          badge:
            orders.filter((o) =>
              ['Cancellation Requested', 'Refund Pending'].includes(o.cancellationStatus || '') ||
              [
                'Return Requested',
                'Return In Transit',
                'Return Received',
                'Inspection Pending',
                'Product Received / Inspection Pending',
                'Refund Approved',
              ].includes(o.returnStatus || '')
            ).length || undefined,
          badgeColor: 'bg-purple-600 text-white',
        },
        {
          id: 'shipping',
          label: 'Shiprocket Shipping',
          icon: Truck,
          badge: shipments.filter((s) => s.pickupStatus === 'Pending' && s.shipmentStatus !== 'Cancelled').length || undefined,
          badgeColor: 'bg-blue-600 text-white',
        },
      ],
    },
    {
      title: 'MARKETING',
      items: [
        { id: 'banners', label: 'Homepage Banners', icon: Sliders },
        { id: 'coupons', label: 'Coupons & Discounts', icon: Tag },
        { id: 'reviews', label: 'Product Reviews', icon: Star },
      ],
    },
    {
      title: 'REPORTS & AUDIT',
      items: [
        { id: 'reports', label: 'Certified Reports', icon: BarChart3 },
        {
          id: 'notifications',
          label: 'Notification Centre',
          icon: Bell,
          badge: unreadNotificationsCount > 0 ? unreadNotificationsCount : undefined,
          badgeColor: 'bg-red-500 text-white',
        },
        { id: 'activity-logs', label: 'Admin Activity Logs', icon: ShieldCheck },
      ],
    },
    {
      title: 'SETTINGS',
      items: [
        { id: 'settings', label: 'Store Settings', icon: Store },
        { id: 'admin-settings', label: 'Admin Profile & Auth', icon: Settings },
      ],
    },
  ];

  const allNavItems = navSections.flatMap((s) => s.items);

  const handleNavClick = (id: string) => {
    setAdminView(id);
    navigate(`/admin/${id}`);
  };

  const handleSignOut = async () => {
    await logout();
    navigate('/admin/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex">
      {/* 1. Left SaaS Admin Sidebar */}
      <aside className="w-64 bg-[#171717] text-white flex flex-col justify-between shrink-0 hidden md:flex border-r border-neutral-800">
        <div className="flex-1 flex flex-col overflow-y-auto">
          {/* Logo & Subtitle */}
          <div className="p-5 border-b border-neutral-800 shrink-0">
            <Logo variant="dark" size="sm" />
            <span className="text-[10px] font-mono text-gray-400 mt-2 block tracking-wider uppercase">
              Operations Control Panel
            </span>
          </div>

          {/* Grouped Navigation Links */}
          <nav className="p-3 space-y-4 flex-1">
            {navSections.map((section) => (
              <div key={section.title} className="space-y-1">
                <div className="px-3 text-[10px] font-bold uppercase tracking-wider text-neutral-400 mb-1">
                  {section.title}
                </div>
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    currentSubroute === item.id ||
                    (item.id === 'crm' && currentSubroute === 'customers') ||
                    (item.id === 'financials' && currentSubroute === 'payments') ||
                    (item.id === 'settings' && currentSubroute === 'store-settings');
                  return (
                    <button
                      key={item.id}
                      onClick={() => handleNavClick(item.id)}
                      className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                        isActive
                          ? 'bg-atharvay-gradient text-white shadow-xs'
                          : 'text-gray-300 hover:text-white hover:bg-neutral-800/80'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                      </div>
                      {item.badge !== undefined && (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full ${
                            item.badgeColor || 'bg-white/20 text-white'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>

        {/* Bottom Actions: Switch to Store & Logout */}
        <div className="p-4 border-t border-neutral-800 bg-neutral-900/60 shrink-0 space-y-2">
          <button
            onClick={() => navigate('/')}
            className="w-full py-2 px-3 rounded-xl text-xs font-bold text-white bg-neutral-800 hover:bg-neutral-700 transition-colors flex items-center justify-center gap-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Go to Customer Store</span>
          </button>

          {authUser && (
            <button
              onClick={handleSignOut}
              className="w-full py-1.5 px-3 rounded-xl text-[11px] font-semibold text-gray-400 hover:text-red-400 transition-colors flex items-center justify-center gap-1.5"
            >
              <LogOut className="w-3 h-3" />
              <span>Sign Out Admin</span>
            </button>
          )}
        </div>
      </aside>

      {/* 2. Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navbar */}
        <header className="bg-white border-b border-gray-200 sticky top-0 z-30 px-4 sm:px-8 py-3.5 flex items-center justify-between shadow-xs">
          {/* Mobile view switcher */}
          <div className="flex items-center gap-2 md:hidden">
            <button
              onClick={() => setIsMobileDrawerOpen(true)}
              className="p-1.5 text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg"
              aria-label="Open Admin Menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <button
              onClick={() => navigate('/')}
              className="p-1.5 text-gray-700 bg-gray-100 rounded-lg text-xs font-semibold flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Store</span>
            </button>
            <span className="font-bold text-xs text-gray-900 capitalize truncate max-w-[130px]">{currentSubroute}</span>
          </div>

          <div className="hidden md:flex items-center text-xs text-gray-500 font-medium">
            <span>ATHARV ELECTRICAL Central Admin</span>
            <span className="mx-2">/</span>
            <span className="text-gray-900 font-bold capitalize">
              {allNavItems.find((n) => n.id === currentSubroute)?.label || currentSubroute}
            </span>
          </div>

          {/* Right Topbar Actions */}
          <div className="flex items-center gap-3">
            {/* Quick Mobile nav dropdown if on small screen */}
            <div className="md:hidden">
              <select
                value={currentSubroute}
                onChange={(e) => handleNavClick(e.target.value)}
                className="text-xs font-bold py-1.5 px-2 bg-gray-100 rounded-lg border border-gray-300"
              >
                {navSections.map((sec) => (
                  <optgroup key={sec.title} label={sec.title}>
                    {sec.items.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            <div className="hidden sm:flex items-center gap-2 bg-[#FFF3E6] text-[#FF6A00] font-bold text-xs px-3 py-1.5 rounded-lg border border-[#FFE0B2]">
              <span className="w-2 h-2 rounded-full bg-[#168A45] animate-pulse" />
              <span>Showroom Online · Manik Chowk, Chakan</span>
            </div>

            {/* Notification Bell with unread counter */}
            <button
              onClick={() => handleNavClick('notifications')}
              className="relative p-2 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-xl transition-colors"
              title="Notification Centre"
            >
              <Bell className="w-4 h-4" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-red-500 ring-2 ring-white animate-pulse" />
              )}
            </button>

            <button
              onClick={() => navigate('/')}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-atharvay-gradient shadow-xs hover:shadow"
            >
              <span>Preview Customer Store</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>

            {/* Profile Avatar */}
            <div
              className="w-8 h-8 rounded-full bg-gray-900 text-white font-bold text-xs flex items-center justify-center cursor-pointer"
              title={authUser?.email || 'Admin'}
              onClick={handleSignOut}
            >
              AP
            </div>
          </div>
        </header>

        {/* View Component Body */}
        <main className="p-4 sm:p-8 flex-1 overflow-y-auto">
          {activeAlert && (
            <div className="mb-4 px-4 py-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex flex-wrap items-center justify-between gap-3 animate-in fade-in">
              <div className="flex items-center gap-2 font-bold min-w-0">
                <Volume2 className="w-4 h-4 text-[#168A45] animate-pulse shrink-0" />
                <span className="truncate">
                  {activeAlert.title}
                  {activeAlert.subtitle ? ` · ${activeAlert.subtitle}` : ''}
                  {activeAlert.timestamp
                    ? ` · ${new Date(activeAlert.timestamp).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: true,
                      })}`
                    : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAdminView(activeAlert.targetAdminView);
                  navigate(activeAlert.targetPath);
                }}
                className="px-3 py-1 rounded-lg bg-[#168A45] text-white font-bold text-[11px] hover:bg-green-700 shrink-0"
              >
                {activeAlert.ctaLabel}
              </button>
            </div>
          )}
          {autoplayBlockedNotice && !activeAlert && (
            <div className="mb-4 px-4 py-2.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center justify-between gap-3">
              <span>A new business alert arrived while browser audio permission was waiting for page interaction. Click anywhere on the Admin Panel to unlock &amp; play sound.</span>
            </div>
          )}
          {currentSubroute === 'dashboard' && <AdminDashboard onNavigate={handleNavClick} />}
          {(currentSubroute === 'crm' || currentSubroute === 'customers') && <AdminCRM />}
          {currentSubroute === 'sales-analytics' && <AdminSalesAnalytics />}
          {currentSubroute === 'product-analytics' && <AdminProductAnalytics />}
          {(currentSubroute === 'financials' || currentSubroute === 'payments') && <AdminFinancials />}
          {currentSubroute === 'notifications' && <AdminNotifications />}
          {currentSubroute === 'products' && <AdminProducts />}
          {(currentSubroute === 'product-ordering' || currentSubroute === 'ordering') && <AdminProductOrdering />}
          {(currentSubroute === 'new-arrivals' || currentSubroute === 'arrivals') && <AdminNewArrivals />}
          {currentSubroute === 'categories' && <AdminCategories />}
          {currentSubroute === 'subcategories' && <AdminSubcategories />}
          {currentSubroute === 'brands' && <AdminBrands />}
          {currentSubroute === 'inventory' && <AdminInventory />}
          {currentSubroute === 'orders' && <AdminOrders />}
          {(currentSubroute === 'cancellations' || currentSubroute === 'returns') && <AdminCancellations />}
          {currentSubroute === 'shipping' && <AdminShipping />}
          {currentSubroute === 'coupons' && <AdminCoupons />}
          {currentSubroute === 'offers' && <AdminCoupons />}
          {currentSubroute === 'banners' && <AdminBanners />}
          {currentSubroute === 'reviews' && <AdminReviews />}
          {currentSubroute === 'reports' && <AdminReports />}
          {currentSubroute === 'activity-logs' && <AdminActivityLogs />}
          {(currentSubroute === 'settings' || currentSubroute === 'store-settings') && <AdminStoreSettings />}
          {currentSubroute === 'admin-settings' && <AdminSettings />}
        </main>
      </div>

      {/* 3. Mobile Slide-out Drawer */}
      {isMobileDrawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setIsMobileDrawerOpen(false)}
          />
          <aside className="relative w-72 max-w-[80vw] bg-[#171717] text-white flex flex-col justify-between shrink-0 shadow-2xl z-10 border-r border-neutral-800">
            <div className="flex-1 flex flex-col overflow-y-auto">
              <div className="p-4 border-b border-neutral-800 flex items-center justify-between">
                <div>
                  <Logo variant="dark" size="sm" />
                  <span className="text-[10px] font-mono text-gray-400 mt-1 block tracking-wider uppercase">
                    Operations Panel
                  </span>
                </div>
                <button
                  onClick={() => setIsMobileDrawerOpen(false)}
                  className="p-1.5 text-gray-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="p-3 space-y-4 flex-1">
                {navSections.map((section) => (
                  <div key={section.title} className="space-y-1">
                    <div className="px-3 text-[10px] font-bold uppercase tracking-wider text-neutral-400 mb-1">
                      {section.title}
                    </div>
                    {section.items.map((item) => {
                      const Icon = item.icon;
                      const isActive =
                        currentSubroute === item.id ||
                        (item.id === 'crm' && currentSubroute === 'customers') ||
                        (item.id === 'financials' && currentSubroute === 'payments') ||
                        (item.id === 'settings' && currentSubroute === 'store-settings');
                      return (
                        <button
                          key={item.id}
                          onClick={() => {
                            handleNavClick(item.id);
                            setIsMobileDrawerOpen(false);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                            isActive
                              ? 'bg-atharvay-gradient text-white shadow-xs'
                              : 'text-gray-300 hover:bg-neutral-800 hover:text-white'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <Icon className="w-4 h-4 shrink-0" />
                            <span>{item.label}</span>
                          </div>
                          {item.badge !== undefined && (
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full ${
                                item.badgeColor || 'bg-white/20 text-white'
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </nav>
            </div>

            <div className="p-4 border-t border-neutral-800 bg-neutral-900/60 shrink-0 space-y-2">
              <button
                onClick={() => {
                  setIsMobileDrawerOpen(false);
                  navigate('/');
                }}
                className="w-full py-2 px-3 rounded-xl text-xs font-bold text-white bg-neutral-800 hover:bg-neutral-700 transition-colors flex items-center justify-center gap-2"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Go to Customer Store</span>
              </button>
              {authUser && (
                <button
                  onClick={handleSignOut}
                  className="w-full py-1.5 px-3 rounded-xl text-[11px] font-semibold text-gray-400 hover:text-red-400 transition-colors flex items-center justify-center gap-1.5"
                >
                  <LogOut className="w-3 h-3" />
                  <span>Sign Out Admin</span>
                </button>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
