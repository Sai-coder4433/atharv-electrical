const functions = require('firebase-functions');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const Razorpay = require('razorpay');
const crypto = require('crypto');
const cors = require('cors')({ origin: true });

admin.initializeApp();
const db = admin.firestore();

// Firebase Secret Manager Secret Definitions
const shiprocketEmail = defineSecret('SHIPROCKET_EMAIL');
const shiprocketPassword = defineSecret('SHIPROCKET_PASSWORD');
const shiprocketWebhookSecret = defineSecret('SHIPROCKET_WEBHOOK_SECRET');

// Function Builders with Bound Secret Manager Secrets
const shiprocketWithSecrets = functions.runWith({
  secrets: [shiprocketEmail, shiprocketPassword],
  timeoutSeconds: 60,
});

const webhookWithSecret = functions.runWith({
  secrets: [shiprocketWebhookSecret],
  timeoutSeconds: 60,
});

// Fetch Razorpay credentials from Firebase Functions configuration or environment variables
const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || functions.config().razorpay?.key_id;
const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || functions.config().razorpay?.key_secret;

const SHIPROCKET_API_BASE = 'https://apiv2.shiprocket.in/v1/external';
const AUTHORIZED_ADMIN_EMAILS = ['atharvelectricals@gmail.com', 'atharvporade@gmail.com'];
const RETURN_WINDOW_DAYS = 7;

const isHexColorString = (val) => {
  if (!val || typeof val !== 'string') return false;
  const trimmed = val.trim();
  return trimmed.startsWith('#') && /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/.test(trimmed);
};

const isColorVariantServer = (v) =>
  Boolean(
    v &&
      (v.type === 'color' ||
        (v.name && v.name.toLowerCase().includes('color')) ||
        (v.name && v.name.toLowerCase().includes('colour')) ||
        v.colorCode ||
        v.colorName)
  );

const getReadableColorNameServer = (v) => {
  if (!v) return 'Standard Finish';
  const cName = (v.colorName || '').trim();
  const val = (v.value || '').trim();
  if (cName && !isHexColorString(cName)) return cName;
  if (val && !isHexColorString(val)) return val;
  return 'Standard Finish';
};

/**
 * Single Source of Truth Server Variant Pricing Engine
 * Mirrors src/utils/pricing.ts strictly using trusted Firestore product documents.
 */
const calculateServerVariantPricing = (prodData, selectedVariants) => {
  const basePrice = Math.max(0, Number(prodData.sellingPrice) || 0);
  const variants = Array.isArray(prodData.variants) ? prodData.variants : [];
  let selectedColor = null;
  let selectedColorCode = null;
  let variantImage = prodData.mainImage || '';
  let variantSku = prodData.sku || '';
  let variantWeight = Number(prodData.weight) > 0 ? Number(prodData.weight) : 0.5;
  let variantLength = Number(prodData.length) > 0 ? Number(prodData.length) : 15;
  let variantBreadth = Number(prodData.breadth) > 0 ? Number(prodData.breadth) : 15;
  let variantHeight = Number(prodData.height) > 0 ? Number(prodData.height) : 10;

  if (!selectedVariants || typeof selectedVariants !== 'object' || variants.length === 0) {
    return {
      unitPrice: basePrice,
      selectedColor,
      selectedColorCode,
      variantImage,
      variantSku,
      variantWeight,
      variantLength,
      variantBreadth,
      variantHeight,
    };
  }

  const matchedVariants = [];
  for (const [k, v] of Object.entries(selectedVariants)) {
    const kLower = String(k).toLowerCase();
    const vLower = String(v || '').toLowerCase().trim();
    const found = variants.find((vr) => {
      const vrName = String(vr.name || 'Color').toLowerCase();
      const vrColor = getReadableColorNameServer(vr).toLowerCase();
      const vrVal = String(vr.value || '').toLowerCase().trim();
      const keyMatch = vrName === kLower || (kLower === 'color' && isColorVariantServer(vr));
      const valMatch =
        (vr.colorName && vr.colorName.toLowerCase().trim() === vLower) ||
        (vrVal && vrVal === vLower) ||
        (vrColor && vrColor === vLower);
      return keyMatch && valMatch;
    });
    if (found) matchedVariants.push(found);
  }

  let resolvedPrice = basePrice;
  let hasExplicitOverride = false;

  for (const vr of matchedVariants) {
    if (isColorVariantServer(vr)) {
      selectedColor = getReadableColorNameServer(vr);
      selectedColorCode = vr.colorCode || null;
      if (vr.image) variantImage = vr.image;
      if (vr.sku) variantSku = vr.sku;
    }

    if (Number(vr.weight) > 0) variantWeight = Number(vr.weight);
    if (Number(vr.length) > 0) variantLength = Number(vr.length);
    if (Number(vr.breadth) > 0) variantBreadth = Number(vr.breadth);
    if (Number(vr.height) > 0) variantHeight = Number(vr.height);

    const explicitPrice = Number(vr.price);
    if (!isNaN(explicitPrice) && explicitPrice > 0) {
      resolvedPrice = explicitPrice;
      hasExplicitOverride = true;
      continue;
    }

    const delta = Number(vr.priceDelta) || 0;
    if (delta === 0) continue;

    // Safeguard against legacy double-counting where full sellingPrice was stored in priceDelta
    const isLegacyFullPriceInDelta =
      basePrice > 0 && delta === basePrice && (isColorVariantServer(vr) || Boolean(vr.isDefault));

    if (!isLegacyFullPriceInDelta) {
      resolvedPrice += delta;
    }
  }

  return {
    unitPrice: Math.max(0, Math.round(hasExplicitOverride || resolvedPrice !== basePrice ? resolvedPrice : basePrice)),
    selectedColor,
    selectedColorCode,
    variantImage,
    variantSku,
    variantWeight,
    variantLength,
    variantBreadth,
    variantHeight,
  };
};

/**
 * Verifies Firebase Auth Bearer token from Authorization header.
 */
async function verifyFirebaseAuth(req) {
  const authHeader = req.headers.authorization || req.headers.Authorization || '';
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    const err = new Error('Missing or invalid Authorization Bearer token');
    err.status = 401;
    throw err;
  }
  const idToken = authHeader.split('Bearer ')[1].trim();
  const decoded = await admin.auth().verifyIdToken(idToken);
  return decoded;
}

function isAdminDecodedToken(decoded) {
  if (!decoded) return false;
  if (decoded.admin === true || decoded.role === 'admin') return true;
  if (decoded.email && AUTHORIZED_ADMIN_EMAILS.includes(decoded.email.toLowerCase().trim())) {
    return true;
  }
  return false;
}

async function verifyAdminAuth(req) {
  const decoded = await verifyFirebaseAuth(req);
  if (!isAdminDecodedToken(decoded)) {
    const err = new Error('Forbidden: Administrator privileges required');
    err.status = 403;
    throw err;
  }
  return decoded;
}

const INVALID_FCM_ERROR_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

function isOrderConfirmedAndPaidServer(orderData) {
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

async function sendPushToAdminDevices(payloadData, options = {}) {
  const tokensSnap = await db.collection('admin_fcm_tokens').where('isActive', '==', true).get();
  if (tokensSnap.empty) {
    return { sentCount: 0, failedCount: 0, cleanedCount: 0, totalTargets: 0 };
  }

  const tokenToRefs = new Map();
  tokensSnap.docs.forEach((docSnap) => {
    const data = docSnap.data() || {};
    if (options.targetDeviceId && docSnap.id !== options.targetDeviceId && data.deviceId !== options.targetDeviceId) {
      return;
    }
    const token = typeof data.token === 'string' ? data.token.trim() : '';
    const email = String(data.adminEmail || '').toLowerCase().trim();
    if (!token) return;
    if (email && !AUTHORIZED_ADMIN_EMAILS.includes(email)) {
      return;
    }
    if (!tokenToRefs.has(token)) {
      tokenToRefs.set(token, []);
    }
    tokenToRefs.get(token).push(docSnap.ref);
  });

  const uniqueTokens = Array.from(tokenToRefs.keys());
  if (uniqueTokens.length === 0) {
    return { sentCount: 0, failedCount: 0, cleanedCount: 0, totalTargets: 0 };
  }

  let sentCount = 0;
  let failedCount = 0;
  let cleanedCount = 0;
  const staleRefsToDelete = [];

  for (let i = 0; i < uniqueTokens.length; i += 500) {
    const chunk = uniqueTokens.slice(i, i + 500);
    const multicastRes = await admin.messaging().sendEachForMulticast({
      tokens: chunk,
      data: payloadData,
      webpush: {
        headers: {
          Urgency: 'high',
          TTL: '86400',
        },
        fcmOptions: {
          link: payloadData.clickUrl || '/admin/orders',
        },
      },
    });

    sentCount += multicastRes.successCount || 0;
    failedCount += multicastRes.failureCount || 0;

    (multicastRes.responses || []).forEach((resp, idx) => {
      if (!resp.success) {
        const failedToken = chunk[idx];
        const errCode = resp.error?.code || '';
        if (INVALID_FCM_ERROR_CODES.has(errCode)) {
          const refs = tokenToRefs.get(failedToken) || [];
          refs.forEach((ref) => staleRefsToDelete.push(ref));
        }
      }
    });
  }

  if (staleRefsToDelete.length > 0) {
    const batch = db.batch();
    staleRefsToDelete.forEach((ref) => batch.delete(ref));
    await batch.commit();
    cleanedCount = staleRefsToDelete.length;
  }

  return {
    sentCount,
    failedCount,
    cleanedCount,
    totalTargets: uniqueTokens.length,
  };
}

async function dispatchConfirmedOrderNotifications(orderId, orderData, source = 'backend') {
  if (!orderId || !isOrderConfirmedAndPaidServer(orderData)) {
    return { skipped: true, reason: 'not_confirmed_paid' };
  }

  const orderNumber = String(orderData.orderNumber || orderId);
  const amount = Math.max(0, Number(orderData.totalAmount || 0));
  const amountFormatted = amount.toLocaleString('en-IN');
  const orderTimestamp =
    typeof orderData.createdAt === 'string' && orderData.createdAt
      ? orderData.createdAt
      : new Date().toISOString();

  const eventRef = db.collection('order_notification_events').doc(String(orderId));
  const notifRef = db.collection('notifications').doc(`order_confirmed_${orderId}`);

  // Atomic idempotency claim prevents duplicate alerts from webhook+verify races or Cloud Function retries
  const claimed = await db.runTransaction(async (tx) => {
    const evSnap = await tx.get(eventRef);
    if (evSnap.exists) return false;

    tx.set(eventRef, {
      orderId: String(orderId),
      orderNumber,
      amount,
      orderTimestamp,
      source,
      status: 'dispatching',
      claimedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    tx.set(notifRef, {
      id: `order_confirmed_${orderId}`,
      type: 'payment_success',
      title: 'New Order Received!',
      description: `Order #${orderNumber} – ₹${amountFormatted}`,
      timestamp: orderTimestamp,
      relatedId: String(orderId),
      relatedType: 'order',
      orderNumber,
      amount,
      read: false,
      source,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return true;
  });

  if (!claimed) {
    return { skipped: true, reason: 'already_dispatched' };
  }

  const pushPayload = {
    title: 'New Order Received!',
    body: `Order #${orderNumber} – ₹${amountFormatted}`,
    orderId: String(orderId),
    orderNumber,
    amount: String(amount),
    amountFormatted: `₹${amountFormatted}`,
    timestamp: orderTimestamp,
    clickUrl: `/admin/orders?orderId=${encodeURIComponent(String(orderId))}`,
    tag: `ae-order-${orderId}`,
    icon: '/assets/images/hero_fan_bldc_1790620359971.webp',
    badge: '/assets/images/hero_fan_bldc_1790620359971.webp',
  };

  let pushSummary = { sentCount: 0, failedCount: 0, cleanedCount: 0, totalTargets: 0 };
  try {
    pushSummary = await sendPushToAdminDevices(pushPayload);
    await eventRef.update({
      status: 'dispatched',
      ...pushSummary,
      dispatchedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  } catch (pushErr) {
    console.warn(`FCM push delivery note for order ${orderId}:`, pushErr.message);
    await eventRef.update({
      status: 'inapp_only_push_error',
      pushError: pushErr.message || 'FCM dispatch error',
      dispatchedAt: admin.firestore.FieldValue.serverTimestamp(),
    }).catch(() => undefined);
  }

  return { skipped: false, ...pushSummary };
}

/**
 * =========================================================================
 * 1. RAZORPAY PAYMENT ENDPOINTS
 * =========================================================================
 */

exports.createRazorpayOrder = functions.https.onRequest((req, res) => {
  cors(req, res, async () => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method Not Allowed' });
    }

    try {
      const { amount, currency = 'INR', receipt, notes } = req.body;

      if (!amount || amount <= 0) {
        return res.status(400).json({ error: 'Invalid order amount' });
      }

      if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
        return res.status(200).json({
          id: `order_mock_${Date.now()}`,
          amount: Math.round(amount * 100),
          currency,
          receipt: receipt || `ae_rcpt_${Date.now()}`,
          status: 'created',
          notes: notes || {},
          isDemoMode: true,
          message: 'Razorpay keys not configured in functions config yet. Running in secure fallback mode.'
        });
      }

      const instance = new Razorpay({
        key_id: RAZORPAY_KEY_ID,
        key_secret: RAZORPAY_KEY_SECRET,
      });

      const options = {
        amount: Math.round(amount * 100), // Amount in paise
        currency,
        receipt: receipt || `order_rcpt_${Date.now()}`,
        notes: notes || {},
      };

      const razorpayOrder = await instance.orders.create(options);
      return res.status(200).json(razorpayOrder);
    } catch (error) {
      console.error('Error creating Razorpay order:', error);
      return res.status(500).json({ error: error.message || 'Failed to create payment order' });
    }
  });
});

exports.verifyRazorpayPayment = functions.https.onRequest((req, res) => {
  cors(req, res, async () => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method Not Allowed' });
    }

    try {
      const {
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature,
        orderId,
        amount,
        customerEmail,
        customerPhone
      } = req.body;

      if (!razorpay_order_id || !razorpay_payment_id) {
        return res.status(400).json({ error: 'Missing payment parameters' });
      }

      let isSignatureValid = false;

      if (razorpay_order_id.startsWith('order_mock_')) {
        isSignatureValid = true;
      } else if (RAZORPAY_KEY_SECRET) {
        const body = razorpay_order_id + '|' + razorpay_payment_id;
        const expectedSignature = crypto
          .createHmac('sha256', RAZORPAY_KEY_SECRET)
          .update(body.toString())
          .digest('hex');

        isSignatureValid = expectedSignature === razorpay_signature;
      } else {
        isSignatureValid = Boolean(razorpay_signature);
      }

      if (!isSignatureValid) {
        console.warn('Payment verification failed for order:', orderId);
        return res.status(400).json({
          verified: false,
          error: 'Invalid payment signature. Payment not verified.'
        });
      }

      const paymentRef = db.collection('payments').doc(razorpay_payment_id || `pay_${Date.now()}`);
      await paymentRef.set({
        orderId: orderId || null,
        razorpayOrderId: razorpay_order_id,
        razorpayPaymentId: razorpay_payment_id,
        amount: Number(amount) || 0,
        currency: 'INR',
        status: 'Paid',
        method: 'Razorpay',
        customerEmail: customerEmail || null,
        customerPhone: customerPhone || null,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      if (orderId) {
        const orderRef = db.collection('orders').doc(orderId);
        const orderDoc = await orderRef.get();

        if (orderDoc.exists) {
          await orderRef.update({
            paymentStatus: 'Paid',
            status: 'Confirmed',
            razorpayPaymentId: razorpay_payment_id,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });

          const orderData = orderDoc.data();
          if (orderData.items && Array.isArray(orderData.items)) {
            const batch = db.batch();
            for (const item of orderData.items) {
              if (item.product?.id) {
                const prodRef = db.collection('products').doc(item.product.id);
                batch.update(prodRef, {
                  stock: admin.firestore.FieldValue.increment(-Number(item.quantity || 1))
                });
              }
            }
            await batch.commit();
          }

          try {
            await dispatchConfirmedOrderNotifications(
              orderId,
              { ...orderData, id: orderId, paymentStatus: 'Paid', status: 'Confirmed' },
              'verifyRazorpayPayment'
            );
          } catch (notifErr) {
            console.warn(`Order notification note for ${orderId}:`, notifErr.message);
          }
        }
      }

      return res.status(200).json({
        verified: true,
        message: 'Payment verified and order confirmed successfully',
        paymentId: razorpay_payment_id,
      });
    } catch (error) {
      console.error('Error verifying payment:', error);
      return res.status(500).json({ error: error.message || 'Payment verification failed' });
    }
  });
});

/**
 * =========================================================================
 * 1.5 CASHFREE PAYMENTS INTEGRATION
 * =========================================================================
 */

const getCashfreeConfig = async () => {
  let clientId = process.env.CASHFREE_APP_ID || process.env.CASHFREE_CLIENT_ID || functions.config().cashfree?.client_id;
  let clientSecret = process.env.CASHFREE_SECRET_KEY || process.env.CASHFREE_CLIENT_SECRET || functions.config().cashfree?.client_secret;
  let webhookSecret = process.env.CASHFREE_WEBHOOK_SECRET || functions.config().cashfree?.webhook_secret;
  let env = (process.env.CASHFREE_ENV || functions.config().cashfree?.env || 'production').toLowerCase();

  // Also check Firestore system/cashfree_config for runtime admin settings
  if (!clientId || !clientSecret) {
    try {
      const docSnap = await db.collection('system').doc('cashfree_config').get();
      if (docSnap.exists) {
        const data = docSnap.data();
        clientId = clientId || data.clientId || data.appId;
        clientSecret = clientSecret || data.clientSecret || data.secretKey;
        webhookSecret = webhookSecret || data.webhookSecret;
        env = (data.env || env).toLowerCase();
      }
    } catch (e) {
      console.warn('Could not read cashfree_config from Firestore:', e.message);
    }
  }

  const baseUrl = env === 'production'
    ? 'https://api.cashfree.com/pg'
    : 'https://sandbox.cashfree.com/pg';

  return { clientId, clientSecret, webhookSecret, env, baseUrl };
};

exports.createCashfreeOrder = shiprocketWithSecrets.https.onRequest((req, res) => {
  cors(req, res, async () => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method Not Allowed' });
    }

    try {
      const { items, customerDetails, deliveryAddress, couponCode } = req.body;

      if (!items || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'Cart is empty. Products required to initiate payment.' });
      }

      if (!deliveryAddress || !deliveryAddress.fullName || !deliveryAddress.mobile) {
        return res.status(400).json({ error: 'Valid delivery address with name and phone number is required.' });
      }

      // CRITICAL PRICING SECURITY: Fetch actual prices strictly from Firestore products collection!
      let subtotal = 0;
      const verifiedItems = [];

      for (const item of items) {
        const prodId = item.productId || item.id;
        const qty = Number(item.quantity) || 1;

        if (!prodId || qty <= 0) {
          return res.status(400).json({ error: 'Invalid product or quantity specified' });
        }

        const prodDoc = await db.collection('products').doc(prodId).get();
        if (!prodDoc.exists) {
          return res.status(400).json({ error: `Product "${prodId}" does not exist in store database.` });
        }

        const prodData = prodDoc.data();
        const stLower = String(prodData.status || '').toLowerCase();
        if (stLower === 'inactive' || stLower === 'draft' || (prodData.isActive === false && stLower !== 'out_of_stock')) {
          return res.status(400).json({ error: `Product "${prodData.name}" is currently inactive or unavailable.` });
        }

        if (Number(prodData.stock || 0) < qty) {
          return res.status(400).json({
            error: `Insufficient stock for "${prodData.name}". Available: ${prodData.stock}, Requested: ${qty}`
          });
        }

        const {
          unitPrice,
          selectedColor,
          selectedColorCode,
          variantImage,
          variantSku,
          variantWeight,
          variantLength,
          variantBreadth,
          variantHeight,
        } = calculateServerVariantPricing(prodData, item.selectedVariants);

        if (isNaN(unitPrice) || unitPrice < 0) {
          return res.status(400).json({ error: `Invalid pricing recorded for product "${prodData.name}".` });
        }

        subtotal += unitPrice * qty;
        const resolvedPkgWeight =
          prodData.packagingWeight !== undefined && prodData.packagingWeight !== null && Number(prodData.packagingWeight) >= 0
            ? Number(prodData.packagingWeight)
            : 0.05;
        verifiedItems.push({
          id: prodId,
          productId: prodId,
          product: {
            id: prodId,
            name: prodData.name,
            sku: variantSku || prodData.sku || '',
            sellingPrice: unitPrice,
            mrp: Number(prodData.mrp) || unitPrice,
            mainImage: variantImage || prodData.mainImage || '',
            brand: prodData.brand || 'ATHARV',
            categoryId: prodData.categoryId || 'general',
            weight: variantWeight,
            length: variantLength,
            breadth: variantBreadth,
            height: variantHeight,
            packagingWeight: resolvedPkgWeight,
            freeDelivery: Boolean(prodData.freeDelivery || prodData.isFreeDelivery),
            isFreeDelivery: Boolean(prodData.freeDelivery || prodData.isFreeDelivery),
          },
          selectedVariants: item.selectedVariants || {},
          selectedColor,
          selectedColorCode,
          variantImage: variantImage || prodData.mainImage || '',
          variantSku: variantSku || prodData.sku || '',
          variantWeight,
          quantity: qty,
          unitPrice,
        });
      }

      // Validate Coupon if supplied
      let discount = 0;
      if (couponCode && typeof couponCode === 'string') {
        const cleanCode = couponCode.trim().toUpperCase();
        try {
          const couponDoc = await db.collection('coupons').doc(cleanCode).get();
          if (couponDoc.exists) {
            const couponData = couponDoc.data();
            const isActive = couponData.active !== false;
            const notExpired = !couponData.expiryDate || new Date(couponData.expiryDate).getTime() > Date.now();
            const minMet = !couponData.minOrderAmount || subtotal >= Number(couponData.minOrderAmount);

            if (isActive && notExpired && minMet) {
              if (couponData.discountType === 'flat') {
                discount = Number(couponData.discountValue || 0);
              } else {
                const pct = Number(couponData.discountPercentage || 0);
                discount = (subtotal * pct) / 100;
                if (couponData.maxDiscount) {
                  discount = Math.min(discount, Number(couponData.maxDiscount));
                }
              }
            }
          }
        } catch (e) {
          console.warn('Coupon validation note:', e.message);
        }
      }

      // Multi-item packaging dimensions & dead weight calculation
      let totalDeadWeight = 0;
      let maxLength = 15;
      let maxBreadth = 15;
      let totalRawHeight = 0;

      for (const item of verifiedItems) {
        const prod = item.product || {};
        const q = Number(item.quantity || 1);
        const uWeight = Number(prod.weight) > 0 ? Number(prod.weight) : 0.5;
        const uPkgWeight = Number(prod.packagingWeight) >= 0 ? Number(prod.packagingWeight) : 0.05;
        totalDeadWeight += (uWeight + uPkgWeight) * q;
        maxLength = Math.max(maxLength, Number(prod.length) || 15);
        maxBreadth = Math.max(maxBreadth, Number(prod.breadth) || 15);
        totalRawHeight += (Number(prod.height) || 10) * q;
      }

      const finalPackageHeight = Math.max(10, Math.ceil(totalRawHeight * 0.75));
      const volumetricWeight = Number(((maxLength * maxBreadth * finalPackageHeight) / 5000).toFixed(3));
      const exactDeadWeight = Number(totalDeadWeight.toFixed(3));
      const packageWeight = Number(Math.max(0.5, exactDeadWeight, volumetricWeight).toFixed(3));
      const packageDimensions = {
        length: maxLength,
        breadth: maxBreadth,
        height: finalPackageHeight,
      };

      // Store Shipping Settings & Shiprocket Courier Selection
      let freeShippingThreshold = 999;
      let courierSelectionPolicy = 'balanced';
      let pickupPincode = '410501';

      try {
        const storeSettingsDoc = await db.collection('settings').doc('store').get();
        if (storeSettingsDoc.exists) {
          const sData = storeSettingsDoc.data();
          if (typeof sData.freeShippingThreshold === 'number') {
            freeShippingThreshold = sData.freeShippingThreshold;
          }
          if (sData.courierSelectionPolicy) {
            courierSelectionPolicy = sData.courierSelectionPolicy;
          }
          if (sData.shiprocketPickup?.pincode) {
            pickupPincode = sData.shiprocketPickup.pincode;
          }
        }
      } catch (err) {
        console.warn('Could not read store settings for shipping in order init:', err.message);
      }

      const deliveryPincode = (deliveryAddress.pincode || '410501').toString().trim();
      const hasFreeDeliveryItem = verifiedItems.some(
        (it) => it.product?.freeDelivery || it.product?.isFreeDelivery
      );
      const isFreeShipping = subtotal >= freeShippingThreshold || hasFreeDeliveryItem;

      const isMaharashtra = deliveryPincode.startsWith('4');
      const isMetro = ['1100', '4000', '5600', '6000', '7000', '5000'].some((prefix) =>
        deliveryPincode.startsWith(prefix)
      );
      const fallbackRate = isMaharashtra ? 50 : isMetro ? 80 : 110;
      const additionalWeightCharge = Math.max(0, Math.ceil(packageWeight - 1)) * 35;

      let chosenCourier = {
        courier_company_id: 1,
        courier_name: 'Delhivery Surface Express',
        rate: fallbackRate + additionalWeightCharge,
        etd: isMaharashtra ? '1-2 Days' : '3-5 Days',
        rating: 4.8,
      };

      if (!isFreeShipping) {
        try {
          let token;
          try {
            token = await getShiprocketToken();
          } catch (e) {}

          if (token && /^\d{6}$/.test(deliveryPincode)) {
            const params = new URLSearchParams({
              pickup_postcode: pickupPincode,
              delivery_postcode: deliveryPincode,
              weight: packageWeight.toString(),
              cod: '0',
              length: packageDimensions.length.toString(),
              breadth: packageDimensions.breadth.toString(),
              height: packageDimensions.height.toString(),
            });

            const srResp = await fetch(`${SHIPROCKET_API_BASE}/courier/serviceability?${params.toString()}`, {
              method: 'GET',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
            });

            if (srResp.ok) {
              const srData = await srResp.json();
              const couriers = srData.data?.available_courier_companies || [];
              if (couriers.length > 0) {
                if (courierSelectionPolicy === 'lowest_cost') {
                  couriers.sort((a, b) => Number(a.rate) - Number(b.rate));
                } else if (courierSelectionPolicy === 'best_etd') {
                  couriers.sort((a, b) => (Number(a.estimated_delivery_days) || 3) - (Number(b.estimated_delivery_days) || 3));
                }
                const top = couriers[0];
                chosenCourier = {
                  courier_company_id: top.courier_company_id,
                  courier_name: top.courier_name,
                  rate: Number(top.rate) || chosenCourier.rate,
                  etd: top.etd || chosenCourier.etd,
                  rating: Number(top.rating) || 4.5,
                };
              }
            }
          }
        } catch (srErr) {
          console.warn('Live Shiprocket serviceability note in order creation:', srErr.message);
        }
      }

      const deliveryCharge = isFreeShipping ? 0 : Math.round(chosenCourier.rate);
      const totalAmount = Math.max(1, Math.round(subtotal - discount + deliveryCharge));

      const shippingQuote = {
        courierCompanyId: chosenCourier.courier_company_id,
        courierName: chosenCourier.courier_name,
        rate: Math.round(chosenCourier.rate),
        customerCharge: deliveryCharge,
        etd: chosenCourier.etd,
        selectionPolicy: courierSelectionPolicy,
        isFreeShipping,
        packageWeight,
        packageDimensions,
        pickupPincode,
        deliveryPincode,
        quotedAt: new Date().toISOString(),
      };

      // Generate unique Order ID
      const orderId = `AE_${Date.now()}_${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

      const { clientId, clientSecret, env, baseUrl } = await getCashfreeConfig();

      let paymentSessionId = `cf_sess_${orderId}`;
      let cfOrderId = `CF_${orderId}`;

      if (clientId && clientSecret && clientId !== 'YOUR_CASHFREE_CLIENT_ID') {
        const cfResponse = await fetch(`${baseUrl}/orders`, {
          method: 'POST',
          headers: {
            'x-client-id': clientId,
            'x-client-secret': clientSecret,
            'x-api-version': '2023-08-01',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            order_id: orderId,
            order_amount: totalAmount,
            order_currency: 'INR',
            customer_details: {
              customer_id: customerDetails?.customerId || `cust_${Date.now()}`,
              customer_name: deliveryAddress.fullName || customerDetails?.customerName || 'Customer',
              customer_email: customerDetails?.customerEmail || 'customer@atharvelectrical.com',
              customer_phone: String(deliveryAddress.mobile || '9999999999').replace(/[^0-9]/g, '').slice(-10),
            },
            order_meta: {
              return_url: `${(req.headers.origin && req.headers.origin.startsWith('https://')) ? req.headers.origin : 'https://atharvelectrical.com'}/#/payment-status?order_id=${orderId}`,
              notify_url: `https://us-central1-atharv-electrical-chakan.cloudfunctions.net/cashfreeWebhook`,
            },
            order_note: `Atharv Electrical Order ${orderId}`,
          }),
        });

        const cfData = await cfResponse.json();
        if (!cfResponse.ok) {
          console.error('Cashfree API error:', cfData);
          return res.status(cfResponse.statusCode || 500).json({
            error: cfData.message || 'Cashfree API rejected order creation',
            details: cfData,
          });
        }

        paymentSessionId = cfData.payment_session_id;
        cfOrderId = cfData.cf_order_id;
      } else {
        console.warn('Cashfree credentials not configured yet. Operating in test session mode.');
      }

      // Persist temporary Checkout Request record in Firestore
      // CRITICAL ARCHITECTURE: Do NOT write to `orders` collection before verified payment!
      const checkoutRequestRecord = {
        id: orderId,
        orderId: orderId,
        checkoutRequestId: orderId,
        userId: customerDetails?.customerId || null,
        customerName: deliveryAddress.fullName,
        customerPhone: deliveryAddress.mobile,
        customerEmail: customerDetails?.customerEmail || '',
        items: verifiedItems,
        subtotal,
        discount,
        deliveryCharge,
        totalAmount,
        couponCode: couponCode || null,
        deliveryAddress,
        paymentMethod: 'Cashfree',
        paymentStatus: 'Pending',
        status: 'PAYMENT_PENDING',
        shippingStatus: 'SHIPMENT_PENDING',
        shippingQuote,
        cashfreeOrderId: cfOrderId,
        paymentSessionId,
        createdAt: new Date().toISOString(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      };

      await db.collection('checkout_requests').doc(orderId).set(checkoutRequestRecord);

      // Persist Payment initialization document
      await db.collection('payments').doc(orderId).set({
        id: orderId,
        orderId,
        checkoutRequestId: orderId,
        cashfreeOrderId: cfOrderId,
        paymentSessionId,
        amount: totalAmount,
        currency: 'INR',
        status: 'Created',
        method: 'Cashfree',
        customerEmail: customerDetails?.customerEmail || '',
        customerPhone: deliveryAddress.mobile,
        createdAt: new Date().toISOString(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      return res.status(200).json({
        success: true,
        orderId,
        cfOrderId,
        paymentSessionId,
        totalAmount,
        subtotal,
        discount,
        deliveryCharge,
        shippingQuote,
        isSandbox: env === 'sandbox',
        hasLiveCredentials: Boolean(clientId && clientSecret && clientId !== 'YOUR_CASHFREE_CLIENT_ID'),
      });
    } catch (err) {
      console.error('Error creating Cashfree payment order:', err);
      return res.status(500).json({ error: err.message || 'Failed to initialize Cashfree payment order' });
    }
  });
});

exports.verifyCashfreePayment = shiprocketWithSecrets.https.onRequest((req, res) => {
  cors(req, res, async () => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method Not Allowed' });
    }

    try {
      const { orderId } = req.body;
      if (!orderId) {
        return res.status(400).json({ error: 'orderId is required' });
      }

      const orderRef = db.collection('orders').doc(orderId);
      const reqRef = db.collection('checkout_requests').doc(orderId);

      // 1. Idempotency Check: if confirmed order already exists in `orders`, return it immediately
      const existingOrderSnap = await orderRef.get();
      if (existingOrderSnap.exists) {
        const existingData = existingOrderSnap.data();
        if (existingData.paymentStatus === 'Paid') {
          return res.status(200).json({
            success: true,
            paymentStatus: 'Paid',
            status: 'Confirmed',
            order: existingData,
          });
        }
      }

      // 2. Fetch checkout_requests document
      const reqDoc = await reqRef.get();
      if (!reqDoc.exists) {
        return res.status(404).json({ error: `Checkout request "${orderId}" not found` });
      }

      const reqData = reqDoc.data();

      const { clientId, clientSecret, baseUrl } = await getCashfreeConfig();

      let isPaid = false;
      let cfPaymentId = null;
      let paymentMethod = 'Cashfree';
      let failureReason = null;

      if (clientId && clientSecret && clientId !== 'YOUR_CASHFREE_CLIENT_ID') {
        const cfRes = await fetch(`${baseUrl}/orders/${orderId}/payments`, {
          method: 'GET',
          headers: {
            'x-client-id': clientId,
            'x-client-secret': clientSecret,
            'x-api-version': '2023-08-01',
          },
        });

        const paymentsList = await cfRes.json();
        if (Array.isArray(paymentsList)) {
          const successfulPayment = paymentsList.find((p) => p.payment_status === 'SUCCESS');
          if (successfulPayment) {
            isPaid = true;
            cfPaymentId = successfulPayment.cf_payment_id;
            paymentMethod = successfulPayment.payment_group || 'Cashfree';
          } else {
            const failedPayment = paymentsList.find((p) => p.payment_status === 'FAILED' || p.payment_status === 'USER_DROPPED' || p.payment_status === 'CANCELLED');
            if (failedPayment) {
              failureReason = failedPayment.payment_message || `Payment ${failedPayment.payment_status}`;
            }
          }
        }
      } else {
        isPaid = true;
        cfPaymentId = `cf_test_pay_${Date.now()}`;
      }

      if (isPaid) {
        const lowStockAlerts = [];
        let confirmedOrderData = null;
        await db.runTransaction(async (transaction) => {
          const currentOrder = await transaction.get(orderRef);
          if (currentOrder.exists && currentOrder.data()?.paymentStatus === 'Paid') {
            confirmedOrderData = currentOrder.data();
            return;
          }

          // Safely decrement inventory stock for each purchased item
          for (const item of reqData.items || []) {
            const prodRef = db.collection('products').doc(item.productId);
            const prodSnap = await transaction.get(prodRef);
            if (prodSnap.exists) {
              const prodMeta = prodSnap.data();
              const currentStock = Number(prodMeta.stock || 0);
              const newStock = Math.max(0, currentStock - (Number(item.quantity) || 1));
              const lowThreshold = Number(prodMeta.lowStockThreshold || 3);
              transaction.update(prodRef, {
                stock: newStock,
                status: newStock === 0 ? 'out_of_stock' : 'active',
                isActive: newStock > 0,
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
              });
              if (newStock <= lowThreshold) {
                lowStockAlerts.push({
                  productId: item.productId,
                  name: prodMeta.name || item.productId,
                  newStock,
                });
              }
            }
          }

          confirmedOrderData = {
            id: orderId,
            orderNumber: orderId,
            userId: reqData.userId || null,
            customerName: reqData.customerName,
            customerPhone: reqData.customerPhone,
            customerEmail: reqData.customerEmail,
            items: reqData.items,
            subtotal: reqData.subtotal,
            discount: reqData.discount,
            deliveryCharge: reqData.deliveryCharge,
            totalAmount: reqData.totalAmount,
            couponCode: reqData.couponCode || null,
            deliveryAddress: reqData.deliveryAddress,
            paymentMethod,
            paymentStatus: 'Paid',
            status: 'Confirmed',
            shippingStatus: 'SHIPMENT_PENDING',
            shippingQuote: reqData.shippingQuote || null,
            courierPartner: reqData.shippingQuote?.courierName || 'Shiprocket Logistics',
            cashfreeOrderId: reqData.cashfreeOrderId,
            cashfreePaymentId: cfPaymentId,
            createdAt: new Date().toISOString(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          };

          // CREATE CONFIRMED ORDER ONLY HERE AFTER VERIFIED PAYMENT
          transaction.set(orderRef, confirmedOrderData);

          // Update checkout request status to PAYMENT_SUCCESS
          transaction.update(reqRef, {
            status: 'PAYMENT_SUCCESS',
            paymentStatus: 'Paid',
            cashfreePaymentId: cfPaymentId,
            confirmedOrderId: orderId,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });

          // Update payment record to Paid
          const payRef = db.collection('payments').doc(orderId);
          transaction.set(payRef, {
            id: orderId,
            orderId,
            cfPaymentId,
            status: 'Paid',
            method: paymentMethod,
            amount: reqData.totalAmount,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          }, { merge: true });
        });

        // Dispatch idempotent Admin notifications (In-App + FCM Web Push) only after verified payment
        try {
          await dispatchConfirmedOrderNotifications(orderId, confirmedOrderData, 'verifyCashfreePayment');
          for (const stockAlert of lowStockAlerts) {
            const alertId = `stock_alert_${stockAlert.productId}_${stockAlert.newStock}_${orderId}`;
            await db.collection('notifications').doc(alertId).set({
              id: alertId,
              type: stockAlert.newStock === 0 ? 'out_of_stock' : 'low_stock',
              title: stockAlert.newStock === 0 ? `Out of Stock: ${stockAlert.name}` : `Low Stock Alert: ${stockAlert.name}`,
              description: stockAlert.newStock === 0
                ? `${stockAlert.name} reached 0 stock after Order #${orderId}.`
                : `${stockAlert.name} now has ${stockAlert.newStock} unit(s) left after Order #${orderId}.`,
              timestamp: new Date().toISOString(),
              relatedId: stockAlert.productId,
              relatedType: 'product',
              read: false,
            });
          }
        } catch (notifErr) {
          console.warn(`Order notification note for ${orderId}:`, notifErr.message);
        }

        // Trigger automated Shiprocket shipment booking if enabled in settings
        try {
          const settingsSnap = await db.collection('settings').doc('store').get();
          const autoShip = settingsSnap.exists ? settingsSnap.data().autoGenerateShipment !== false : true;
          if (autoShip) {
            await createShiprocketShipmentHelper(orderId, confirmedOrderData);
          }
        } catch (shipErr) {
          console.warn(`Shipment auto-creation deferred for order ${orderId}:`, shipErr.message);
          // Paid order is safely preserved with shippingStatus: 'SHIPMENT_PENDING'
        }

        const updatedSnap = await orderRef.get();
        return res.status(200).json({
          success: true,
          paymentStatus: 'Paid',
          status: 'Confirmed',
          cfPaymentId,
          order: updatedSnap.exists ? updatedSnap.data() : confirmedOrderData,
        });
      } else {
        // Payment NOT verified / failed / cancelled:
        // CRITICAL: DO NOT CREATE ORDER IN `orders` COLLECTION!
        const nextStatus = failureReason ? 'PAYMENT_FAILED' : 'PAYMENT_PENDING';
        await reqRef.update({
          status: nextStatus,
          paymentStatus: failureReason ? 'Failed' : 'Pending',
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        return res.status(200).json({
          success: false,
          paymentStatus: failureReason ? 'Failed' : 'Pending',
          status: nextStatus,
          message: failureReason || 'Payment was not confirmed by Cashfree',
        });
      }
    } catch (err) {
      console.error('Error verifying Cashfree payment:', err);
      return res.status(500).json({ error: err.message || 'Payment verification failed' });
    }
  });
});

exports.cashfreeWebhook = shiprocketWithSecrets.https.onRequest((req, res) => {
  cors(req, res, async () => {
    try {
      const signature = req.headers['x-webhook-signature'];
      const timestamp = req.headers['x-webhook-timestamp'];
      const { webhookSecret, clientSecret } = await getCashfreeConfig();

      const secretToUse = webhookSecret || clientSecret;
      if (secretToUse && signature && timestamp) {
        const rawBody = req.rawBody ? req.rawBody.toString() : JSON.stringify(req.body);
        const expectedSignature = crypto
          .createHmac('sha256', secretToUse)
          .update(timestamp + rawBody)
          .digest('base64');

        if (signature !== expectedSignature) {
          console.warn('Invalid Cashfree webhook signature');
          return res.status(401).json({ error: 'Invalid webhook signature' });
        }
      }

      const event = req.body;
      const orderId = event.data?.order?.order_id;
      const paymentStatus = event.data?.payment?.payment_status;
      const cfPaymentId = event.data?.payment?.cf_payment_id;

      if (orderId && paymentStatus === 'SUCCESS') {
        const orderRef = db.collection('orders').doc(orderId);
        const reqRef = db.collection('checkout_requests').doc(orderId);
        let webhookConfirmedOrder = null;

        await db.runTransaction(async (transaction) => {
          const ord = await transaction.get(orderRef);
          if (ord.exists && ord.data().paymentStatus === 'Paid') {
            webhookConfirmedOrder = ord.data();
            return;
          }

          const reqDoc = await transaction.get(reqRef);
          if (!reqDoc.exists) {
            console.warn(`Webhook: checkout request ${orderId} not found`);
            return;
          }

          const reqData = reqDoc.data();

          for (const item of reqData.items || []) {
            const prodRef = db.collection('products').doc(item.productId);
            const prodSnap = await transaction.get(prodRef);
            if (prodSnap.exists) {
              const currentStock = Number(prodSnap.data().stock || 0);
              const newStock = Math.max(0, currentStock - (Number(item.quantity) || 1));
              transaction.update(prodRef, {
                stock: newStock,
                status: newStock === 0 ? 'out_of_stock' : 'active',
                isActive: newStock > 0,
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
              });
            }
          }

          const confirmedOrder = {
            id: orderId,
            orderNumber: orderId,
            userId: reqData.userId || null,
            customerName: reqData.customerName,
            customerPhone: reqData.customerPhone,
            customerEmail: reqData.customerEmail,
            items: reqData.items,
            subtotal: reqData.subtotal,
            discount: reqData.discount,
            deliveryCharge: reqData.deliveryCharge,
            totalAmount: reqData.totalAmount,
            couponCode: reqData.couponCode || null,
            deliveryAddress: reqData.deliveryAddress,
            paymentMethod: event.data?.payment?.payment_group || 'Cashfree',
            paymentStatus: 'Paid',
            status: 'Confirmed',
            cashfreeOrderId: reqData.cashfreeOrderId,
            cashfreePaymentId: cfPaymentId,
            createdAt: new Date().toISOString(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          };

          webhookConfirmedOrder = confirmedOrder;
          transaction.set(orderRef, confirmedOrder);

          transaction.update(reqRef, {
            status: 'PAYMENT_SUCCESS',
            paymentStatus: 'Paid',
            cashfreePaymentId: cfPaymentId,
            confirmedOrderId: orderId,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });

          const payRef = db.collection('payments').doc(orderId);
          transaction.set(payRef, {
            id: orderId,
            orderId,
            cfPaymentId,
            status: 'Paid',
            method: event.data?.payment?.payment_group || 'Cashfree',
            amount: reqData.totalAmount,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          }, { merge: true });
        });

        // Dispatch idempotent Admin notifications (In-App + FCM Web Push) only after verified payment
        if (webhookConfirmedOrder) {
          try {
            await dispatchConfirmedOrderNotifications(orderId, webhookConfirmedOrder, 'cashfreeWebhook');
          } catch (notifErr) {
            console.warn(`Webhook notification note for ${orderId}:`, notifErr.message);
          }
        }

        // Trigger automated Shiprocket shipment booking if enabled in settings
        try {
          const settingsSnap = await db.collection('settings').doc('store').get();
          const autoShip = settingsSnap.exists ? settingsSnap.data().autoGenerateShipment !== false : true;
          if (autoShip) {
            const orderDoc = await orderRef.get();
            if (orderDoc.exists) {
              await createShiprocketShipmentHelper(orderId, orderDoc.data());
            }
          }
        } catch (shipErr) {
          console.warn(`Shipment auto-creation deferred for webhook order ${orderId}:`, shipErr.message);
        }
      } else if (event.type === 'REFUND_STATUS_WEBHOOK' && event.data?.refund) {
        const refundPayload = event.data.refund;
        const refOrderId = refundPayload.order_id;
        const cfRefundId = refundPayload.cf_refund_id;
        const refundId = refundPayload.refund_id;
        const cfRefundStatus = String(refundPayload.refund_status || '').toUpperCase();

        if (refOrderId) {
          const orderRef = db.collection('orders').doc(refOrderId);
          const orderSnap = await orderRef.get();
          const nowIso = new Date().toISOString();

          let mappedOrderStatus = 'Refund Processing';
          let mappedPaymentStatus = 'Paid';
          let refundDetailsStatus = 'Processing';

          if (cfRefundStatus === 'SUCCESS') {
            mappedOrderStatus = 'Refund Completed';
            mappedPaymentStatus = 'Refunded';
            refundDetailsStatus = 'Completed';
          } else if (cfRefundStatus === 'CANCELLED' || cfRefundStatus === 'FAILED') {
            mappedOrderStatus = 'Refund Failed';
            refundDetailsStatus = 'Failed';
          }

          const orderPatch = {
            refundStatus: mappedOrderStatus,
            'refundDetails.status': refundDetailsStatus,
            'refundDetails.cfRefundId': cfRefundId || null,
            'refundDetails.lastVerifiedAt': nowIso,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          };
          if (cfRefundStatus === 'SUCCESS') {
            orderPatch.paymentStatus = 'Refunded';
            orderPatch['refundDetails.completedAt'] = nowIso;
          }
          if (orderSnap.exists) {
            const ord = orderSnap.data();
            if (ord.cancellationStatus && ord.cancellationStatus !== 'None') {
              orderPatch.cancellationStatus = mappedOrderStatus;
            }
            if (ord.returnStatus && ord.returnStatus !== 'None') {
              orderPatch.returnStatus = mappedOrderStatus;
            }
            await orderRef.update(orderPatch);
          }

          await db.collection('payments').doc(refOrderId).set({
            status: cfRefundStatus === 'SUCCESS' ? 'Refunded' : mappedPaymentStatus,
            refundStatus: cfRefundStatus,
            refundId: refundId || null,
            cfRefundId: cfRefundId || null,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          }, { merge: true });

          if (cfRefundStatus === 'SUCCESS' || cfRefundStatus === 'FAILED' || cfRefundStatus === 'CANCELLED') {
            const refundNotifId = `refund_status_${refOrderId}_${cfRefundStatus}`;
            await db.collection('notifications').doc(refundNotifId).set({
              id: refundNotifId,
              type: cfRefundStatus === 'SUCCESS' ? 'refund_requested' : 'payment_failed',
              title: `${mappedOrderStatus} · #${refOrderId}`,
              description: `Cashfree refund (${refundId || cfRefundId || refOrderId}) updated to ${mappedOrderStatus}.`,
              timestamp: nowIso,
              relatedId: refOrderId,
              relatedType: 'order',
              read: false,
            }, { merge: true });
          }
        }
      } else if (orderId && (paymentStatus === 'FAILED' || paymentStatus === 'USER_DROPPED' || paymentStatus === 'CANCELLED')) {
        const reqRef = db.collection('checkout_requests').doc(orderId);
        await reqRef.set({
          status: paymentStatus === 'CANCELLED' || paymentStatus === 'USER_DROPPED' ? 'PAYMENT_CANCELLED' : 'PAYMENT_FAILED',
          paymentStatus: 'Failed',
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
      }

      return res.status(200).json({ status: 'OK' });
    } catch (err) {
      console.error('Error handling Cashfree webhook:', err);
      return res.status(500).json({ error: err.message });
    }
  });
});

/**
 * GET /api/cashfree/order-status
 * Check live order and payment status from Firestore & Cashfree
 */
exports.cashfreeOrderStatus = functions.https.onRequest((req, res) => {
  cors(req, res, async () => {
    try {
      const orderId = (req.query.order_id || req.body?.orderId || '').toString().trim();
      if (!orderId) {
        return res.status(400).json({ error: 'order_id is required' });
      }

      const orderRef = db.collection('orders').doc(orderId);
      const orderDoc = await orderRef.get();
      if (orderDoc.exists) {
        const orderData = orderDoc.data();
        return res.status(200).json({
          success: true,
          orderId,
          status: orderData.status,
          paymentStatus: orderData.paymentStatus,
          totalAmount: orderData.totalAmount,
          paymentMethod: orderData.paymentMethod,
          cashfreePaymentId: orderData.cashfreePaymentId || null,
          order: orderData,
          isConfirmedOrder: true,
        });
      }

      // Check checkout_requests
      const reqRef = db.collection('checkout_requests').doc(orderId);
      const reqDoc = await reqRef.get();
      if (reqDoc.exists) {
        const reqData = reqDoc.data();
        return res.status(200).json({
          success: true,
          orderId,
          status: reqData.status,
          paymentStatus: reqData.paymentStatus,
          totalAmount: reqData.totalAmount,
          paymentMethod: reqData.paymentMethod,
          checkoutRequest: reqData,
          order: null, // No confirmed order in orders collection!
          isConfirmedOrder: false,
        });
      }

      return res.status(404).json({ error: `Order or checkout request "${orderId}" not found in database.` });
    } catch (err) {
      console.error('Error checking Cashfree order status:', err);
      return res.status(500).json({ error: err.message || 'Failed to retrieve order status' });
    }
  });
});

/**
 * POST /api/cashfree/refund
 * Process payment refund via Cashfree Payment Gateway (Admin-only, Verified & Idempotent)
 */
exports.cashfreeRefund = functions.https.onRequest((req, res) => {
  cors(req, res, async () => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method Not Allowed' });
    }

    try {
      const adminUser = await verifyAdminAuth(req);
      const { orderId, refundAmount, refundNote, dryRun } = req.body;
      if (!orderId) {
        return res.status(400).json({ error: 'orderId is required' });
      }

      const orderRef = db.collection('orders').doc(orderId);
      const orderDoc = await orderRef.get();
      if (!orderDoc.exists) {
        return res.status(404).json({ error: `Order "${orderId}" not found` });
      }

      const orderData = orderDoc.data();

      // Pre-refund validation rules
      if (orderData.paymentStatus === 'Refunded' || orderData.refundDetails?.status === 'Completed') {
        return res.status(409).json({
          error: 'Refund has already been completed for this order. Duplicate refund blocked.',
        });
      }
      if (orderData.refundDetails?.status === 'Initiated' || orderData.refundDetails?.status === 'Processing') {
        return res.status(409).json({
          error: `Refund ${orderData.refundDetails?.refundId || ''} is already ${orderData.refundDetails.status}. Use Verify Refund Status instead of submitting a duplicate refund.`,
        });
      }
      if (orderData.paymentStatus !== 'Paid') {
        return res.status(400).json({
          error: `Cannot initiate Cashfree refund for an order with paymentStatus "${orderData.paymentStatus}". Only Paid orders can be refunded via gateway.`,
        });
      }

      const hasApprovedCancellation = ['Cancellation Approved', 'Cancelled', 'Refund Pending', 'Refund Failed'].includes(orderData.cancellationStatus || '');
      const hasApprovedReturn = ['Return Approved', 'Return Received', 'Inspection Pending', 'Product Received / Inspection Pending', 'Refund Approved', 'Refund Failed'].includes(orderData.returnStatus || '');
      if (!hasApprovedCancellation && !hasApprovedReturn && orderData.status !== 'Cancelled') {
        return res.status(400).json({
          error: 'Refunds can only be initiated after the cancellation or return request is approved.',
        });
      }

      const amount = Number(refundAmount) || Number(orderData.totalAmount);
      if (isNaN(amount) || amount <= 0 || amount > Number(orderData.totalAmount)) {
        return res.status(400).json({
          error: `Invalid refund amount ₹${amount}. Must be > 0 and <= ₹${orderData.totalAmount}.`,
        });
      }

      const refundId = `ref_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
      const nowIso = new Date().toISOString();
      const { clientId, clientSecret, env, baseUrl } = await getCashfreeConfig();

      let gatewayStatus = 'PENDING';
      let cfRefundId = null;
      let gatewayResponse = null;

      if (dryRun || env === 'sandbox' || !clientId || !clientSecret || clientId === 'YOUR_CASHFREE_CLIENT_ID') {
        // Safe Sandbox / Dry-Run Simulation (never touches real funds)
        if (dryRun) {
          gatewayStatus = 'PENDING';
          cfRefundId = `cf_ref_sim_${Date.now()}`;
          gatewayResponse = { simulated: true, mode: 'sandbox', refund_status: 'PENDING' };
        } else if (clientId && clientSecret && env === 'sandbox') {
          const cfRes = await fetch(`${baseUrl}/orders/${orderId}/refunds`, {
            method: 'POST',
            headers: {
              'x-client-id': clientId,
              'x-client-secret': clientSecret,
              'x-api-version': '2023-08-01',
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              refund_id: refundId,
              refund_amount: amount,
              refund_note: refundNote || 'Admin approved refund from Atharv Electrical portal',
              refund_speed: 'STANDARD',
            }),
          });
          gatewayResponse = await cfRes.json();
          if (!cfRes.ok) {
            await orderRef.update({
              'refundDetails.status': 'Failed',
              'refundDetails.errorMessage': gatewayResponse.message || 'Cashfree sandbox refund rejected',
              refundStatus: 'Refund Failed',
              updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
            return res.status(cfRes.status || 400).json({
              success: false,
              error: gatewayResponse.message || 'Cashfree Sandbox Refund API failed',
              details: gatewayResponse,
            });
          }
          gatewayStatus = String(gatewayResponse.refund_status || 'PENDING').toUpperCase();
          cfRefundId = gatewayResponse.cf_refund_id || null;
        } else {
          gatewayStatus = 'PENDING';
          cfRefundId = `cf_ref_local_${Date.now()}`;
          gatewayResponse = { localSandbox: true, refund_status: 'PENDING' };
        }
      } else {
        // Production Cashfree Refund API v2023-08-01
        const cfRes = await fetch(`${baseUrl}/orders/${orderId}/refunds`, {
          method: 'POST',
          headers: {
            'x-client-id': clientId,
            'x-client-secret': clientSecret,
            'x-api-version': '2023-08-01',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            refund_id: refundId,
            refund_amount: amount,
            refund_note: refundNote || 'Admin approved refund from Atharv Electrical portal',
            refund_speed: 'STANDARD',
          }),
        });

        gatewayResponse = await cfRes.json();
        if (!cfRes.ok) {
          console.error('Cashfree refund response error:', gatewayResponse);
          await orderRef.update({
            'refundDetails.status': 'Failed',
            'refundDetails.errorMessage': gatewayResponse.message || 'Cashfree refund API error',
            'refundDetails.lastVerifiedAt': nowIso,
            refundStatus: 'Refund Failed',
            ...(orderData.cancellationStatus && orderData.cancellationStatus !== 'None' ? { cancellationStatus: 'Refund Failed' } : {}),
            ...(orderData.returnStatus && orderData.returnStatus !== 'None' ? { returnStatus: 'Refund Failed' } : {}),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });
          return res.status(cfRes.status || 502).json({
            success: false,
            error: gatewayResponse.message || 'Cashfree Refund API rejected request',
            details: gatewayResponse,
          });
        }
        gatewayStatus = String(gatewayResponse.refund_status || 'PENDING').toUpperCase();
        cfRefundId = gatewayResponse.cf_refund_id || null;
      }

      // IMPORTANT: Never claim Refund Completed merely because submission succeeded if gateway says PENDING/ONHOLD
      const isCompleted = gatewayStatus === 'SUCCESS';
      const mappedStatusLabel = isCompleted ? 'Refund Completed' : 'Refund Processing';
      const refundDetailStatus = isCompleted ? 'Completed' : 'Processing';

      const refundDetails = {
        refundId,
        cfRefundId,
        amount,
        status: refundDetailStatus,
        method: orderData.paymentMethod || 'Cashfree',
        paymentReference: orderData.cashfreePaymentId || orderData.cashfreeOrderId || orderId,
        initiatedAt: nowIso,
        ...(isCompleted ? { completedAt: nowIso } : {}),
        initiatedBy: adminUser.email || adminUser.uid,
        reason: refundNote || 'Admin approved refund',
        lastVerifiedAt: nowIso,
        gatewayResponse,
      };

      const orderUpdate = {
        refundId,
        refundAmount: amount,
        refundStatus: mappedStatusLabel,
        refundReason: refundNote || 'Admin initiated refund',
        refundDetails,
        activities: admin.firestore.FieldValue.arrayUnion({
          id: `act_${Date.now()}`,
          orderId,
          actorId: adminUser.uid,
          actorName: adminUser.name || 'Admin',
          actorEmail: adminUser.email || '',
          actorRole: 'admin',
          action: isCompleted ? 'Refund Completed' : 'Refund Initiated',
          description: `Cashfree refund ₹${amount} (${refundId}) status: ${mappedStatusLabel}. Expected credit within 7 working days.`,
          timestamp: nowIso,
        }),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      };

      if (isCompleted) {
        orderUpdate.paymentStatus = 'Refunded';
      }
      if (orderData.cancellationStatus && orderData.cancellationStatus !== 'None') {
        orderUpdate.cancellationStatus = mappedStatusLabel;
      }
      if (orderData.returnStatus && orderData.returnStatus !== 'None') {
        orderUpdate.returnStatus = mappedStatusLabel;
      }

      await orderRef.update(orderUpdate);

      // Update payment record accurately
      await db.collection('payments').doc(orderId).set({
        status: isCompleted ? 'Refunded' : orderData.paymentStatus,
        refundStatus: gatewayStatus,
        refundId,
        cfRefundId,
        refundAmount: amount,
        refundReason: refundNote || 'Admin initiated refund',
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });

      // Sync cancellation_return_requests collection if present
      const reqSnap = await db.collection('cancellation_return_requests').where('orderId', '==', orderId).get();
      if (!reqSnap.empty) {
        const b = db.batch();
        reqSnap.docs.forEach((d) => {
          b.update(d.ref, {
            refundStatus: mappedStatusLabel,
            refundId,
            cfRefundId,
            refundAmount: amount,
            status: mappedStatusLabel,
            updatedAt: nowIso,
          });
        });
        await b.commit();
      }

      return res.status(200).json({
        success: true,
        orderId,
        refundId,
        cfRefundId,
        refundAmount: amount,
        gatewayStatus,
        refundStatus: mappedStatusLabel,
        message: isCompleted
          ? `Refund ₹${amount} completed via Cashfree.`
          : `Refund ₹${amount} initiated (Status: ${mappedStatusLabel}). Verify status for final bank settlement.`,
      });
    } catch (err) {
      console.error('Error processing refund:', err);
      return res.status(err.status || 500).json({ error: err.message || 'Refund processing failed' });
    }
  });
});

/**
 * POST /api/cashfree/refund-status
 * Verifies actual Cashfree Refund Status from Cashfree PG backend and syncs Firestore
 */
exports.cashfreeRefundStatus = functions.https.onRequest((req, res) => {
  cors(req, res, async () => {
    try {
      const user = await verifyFirebaseAuth(req);
      const orderId = (req.body?.orderId || req.query?.order_id || '').toString().trim();
      const refundId = (req.body?.refundId || req.query?.refund_id || '').toString().trim();

      if (!orderId) {
        return res.status(400).json({ error: 'orderId is required' });
      }

      const orderRef = db.collection('orders').doc(orderId);
      const orderDoc = await orderRef.get();
      if (!orderDoc.exists) {
        return res.status(404).json({ error: `Order "${orderId}" not found` });
      }
      const orderData = orderDoc.data();

      const isOwner =
        orderData.userId === user.uid ||
        (orderData.customerEmail && user.email && orderData.customerEmail.toLowerCase() === user.email.toLowerCase());
      if (!isAdminDecodedToken(user) && !isOwner) {
        return res.status(403).json({ error: 'Forbidden: Not authorized to verify this order refund' });
      }

      const targetRefundId = refundId || orderData.refundId || orderData.refundDetails?.refundId;
      if (!targetRefundId) {
        return res.status(400).json({ error: 'No refund ID recorded for this order yet.' });
      }

      const { clientId, clientSecret, env, baseUrl } = await getCashfreeConfig();
      const nowIso = new Date().toISOString();

      let gatewayStatus = orderData.refundDetails?.status === 'Completed' ? 'SUCCESS' : 'PENDING';
      let gatewayResp = null;

      if (clientId && clientSecret && clientId !== 'YOUR_CASHFREE_CLIENT_ID' && !targetRefundId.startsWith('cf_ref_sim_') && !String(orderData.refundDetails?.cfRefundId || '').startsWith('cf_ref_sim_')) {
        const cfRes = await fetch(`${baseUrl}/orders/${orderId}/refunds/${targetRefundId}`, {
          method: 'GET',
          headers: {
            'x-client-id': clientId,
            'x-client-secret': clientSecret,
            'x-api-version': '2023-08-01',
          },
        });
        gatewayResp = await cfRes.json();
        if (cfRes.ok && gatewayResp.refund_status) {
          gatewayStatus = String(gatewayResp.refund_status).toUpperCase();
        }
      } else {
        // In sandbox simulation, explicit confirmComplete flag can be tested cleanly
        if (req.body?.simulateOutcome === 'SUCCESS') gatewayStatus = 'SUCCESS';
        else if (req.body?.simulateOutcome === 'FAILED') gatewayStatus = 'CANCELLED';
      }

      let mappedStatusLabel = 'Refund Processing';
      let detailStatus = 'Processing';
      const updates = {
        'refundDetails.lastVerifiedAt': nowIso,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      };

      if (gatewayStatus === 'SUCCESS') {
        mappedStatusLabel = 'Refund Completed';
        detailStatus = 'Completed';
        updates.paymentStatus = 'Refunded';
        updates['refundDetails.completedAt'] = nowIso;
      } else if (gatewayStatus === 'CANCELLED' || gatewayStatus === 'FAILED') {
        mappedStatusLabel = 'Refund Failed';
        detailStatus = 'Failed';
        updates['refundDetails.errorMessage'] = gatewayResp?.status_description || 'Refund failed at payment gateway';
      }

      updates.refundStatus = mappedStatusLabel;
      updates['refundDetails.status'] = detailStatus;
      if (orderData.cancellationStatus && orderData.cancellationStatus !== 'None') {
        updates.cancellationStatus = mappedStatusLabel;
      }
      if (orderData.returnStatus && orderData.returnStatus !== 'None') {
        updates.returnStatus = mappedStatusLabel;
      }

      await orderRef.update(updates);

      const reqSnap = await db.collection('cancellation_return_requests').where('orderId', '==', orderId).get();
      if (!reqSnap.empty) {
        const b = db.batch();
        reqSnap.docs.forEach((d) => b.update(d.ref, { refundStatus: mappedStatusLabel, status: mappedStatusLabel, updatedAt: nowIso }));
        await b.commit();
      }

      return res.status(200).json({
        success: true,
        orderId,
        refundId: targetRefundId,
        gatewayStatus,
        refundStatus: mappedStatusLabel,
        environment: env,
      });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message || 'Refund verification failed' });
    }
  });
});

/**
 * POST /api/orders/request-cancellation
 * Authenticated Customer Endpoint for Order Cancellation with Shipment & Payment Validation
 */
exports.requestOrderCancellation = shiprocketWithSecrets.https.onRequest((req, res) => {
  cors(req, res, async () => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method Not Allowed' });
    }

    try {
      const user = await verifyFirebaseAuth(req);
      const { orderId, reason, comments } = req.body;

      if (!orderId || !reason || !String(reason).trim()) {
        return res.status(400).json({ error: 'orderId and cancellation reason are required' });
      }

      const orderRef = db.collection('orders').doc(orderId);
      const orderSnap = await orderRef.get();
      if (!orderSnap.exists) {
        return res.status(404).json({ error: 'Order not found' });
      }
      const orderData = orderSnap.data();

      // Strictly enforce customer ownership (admins may also invoke)
      const isOwner =
        orderData.userId === user.uid ||
        (orderData.customerEmail && user.email && orderData.customerEmail.toLowerCase() === user.email.toLowerCase());
      if (!isOwner && !isAdminDecodedToken(user)) {
        return res.status(403).json({ error: 'Forbidden: You cannot cancel another customer order' });
      }

      // Duplicate cancellation guard
      if (
        orderData.status === 'Cancelled' ||
        ['Cancellation Requested', 'Cancellation Approved', 'Cancelled', 'Refund Pending', 'Refund Processing', 'Refund Completed'].includes(
          orderData.cancellationStatus || ''
        )
      ) {
        return res.status(409).json({
          error: `A cancellation request or cancellation status ("${orderData.cancellationStatus || orderData.status}") already exists for this order.`,
        });
      }

      // Check existing order & shipment status
      const currentOrderStatus = orderData.status || 'Pending';
      let currentShippingStatus = orderData.shippingStatus || '';

      let shipmentDoc = null;
      if (orderData.shipmentId) {
        const sSnap = await db.collection('shipments').doc(orderData.shipmentId).get();
        if (sSnap.exists) shipmentDoc = { id: sSnap.id, ...sSnap.data() };
      } else {
        const sQuery = await db.collection('shipments').where('internalOrderId', '==', orderId).limit(1).get();
        if (!sQuery.empty) shipmentDoc = { id: sQuery.docs[0].id, ...sQuery.docs[0].data() };
      }

      if (shipmentDoc?.shipmentStatus) {
        currentShippingStatus = shipmentDoc.shipmentStatus;
      }

      // If Shiprocket AWB exists, check live Shiprocket status before allowing cancellation
      if (shipmentDoc?.awbCode) {
        try {
          const token = await getShiprocketToken();
          const trackRes = await fetch(`${SHIPROCKET_API_BASE}/courier/track/awb/${shipmentDoc.awbCode}`, {
            method: 'GET',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          });
          if (trackRes.ok) {
            const trackData = await trackRes.json();
            const liveStatus = trackData?.tracking_data?.shipment_track?.[0]?.current_status;
            if (liveStatus) currentShippingStatus = liveStatus;
          }
        } catch (e) {
          // Proceed with Firestore shipment status if live check unavailable
        }
      }

      const shippedStatuses = ['Picked Up', 'In Transit', 'Out for Delivery', 'Delivered', 'Completed', 'Shipped'];
      if (
        shippedStatuses.includes(currentOrderStatus) ||
        shippedStatuses.some((st) => currentShippingStatus.toLowerCase().includes(st.toLowerCase()))
      ) {
        return res.status(400).json({
          error: 'This order has already been shipped or delivered and cannot be cancelled. Please submit a Return Request within 7 days of delivery under our Return Policy.',
          alreadyShipped: true,
        });
      }

      const nowIso = new Date().toISOString();
      const requestId = `canc_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
      const isPaid = orderData.paymentStatus === 'Paid';

      // Unpaid & Unshipped orders can be cancelled safely without initiating a refund
      if (!isPaid) {
        // If unshipped Shiprocket order exists, attempt Shiprocket cancellation FIRST
        if (shipmentDoc?.shiprocketOrderId && shipmentDoc.shipmentStatus !== 'Cancelled') {
          try {
            const token = await getShiprocketToken();
            const cancelResp = await fetch(`${SHIPROCKET_API_BASE}/orders/cancel`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
              body: JSON.stringify({ ids: [shipmentDoc.shiprocketOrderId] }),
            });
            if (!cancelResp.ok) {
              const cErr = await cancelResp.json().catch(() => ({}));
              return res.status(400).json({
                error: cErr.message || 'Could not cancel associated courier booking. Support review requested.',
              });
            }
          } catch (srErr) {
            if (srErr.code !== 'CREDENTIALS_MISSING') {
              return res.status(502).json({ error: `Shipment cancellation check failed: ${srErr.message}` });
            }
          }
          await db.collection('shipments').doc(shipmentDoc.id).update({
            shipmentStatus: 'Cancelled',
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });
        }

        const cancellationRecord = {
          id: requestId,
          orderId,
          orderNumber: orderData.orderNumber || orderId,
          userId: user.uid,
          customerName: orderData.customerName,
          customerPhone: orderData.customerPhone,
          customerEmail: orderData.customerEmail,
          reason: String(reason).trim(),
          customerComments: String(comments || '').trim(),
          requestedAt: nowIso,
          status: 'Cancelled',
          reviewedAt: nowIso,
          reviewedBy: 'system',
          adminNote: 'Auto-cancelled unpaid, unshipped order',
          refundTriggered: false,
        };

        await db.runTransaction(async (transaction) => {
          // Restore stock safely
          for (const item of orderData.items || []) {
            const pid = item.productId || item.product?.id || item.id;
            if (pid) {
              const pRef = db.collection('products').doc(pid);
              const pSnap = await transaction.get(pRef);
              if (pSnap.exists) {
                const nextStock = Number(pSnap.data().stock || 0) + (Number(item.quantity) || 1);
                transaction.update(pRef, {
                  stock: nextStock,
                  status: 'active',
                  isActive: true,
                  updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                });
              }
            }
          }

          transaction.update(orderRef, {
            status: 'Cancelled',
            cancellationStatus: 'Cancelled',
            cancellationRequest: cancellationRecord,
            cancelledAt: nowIso,
            ...(shipmentDoc ? { shippingStatus: 'Cancelled' } : {}),
            activities: admin.firestore.FieldValue.arrayUnion({
              id: `act_${Date.now()}`,
              orderId,
              actorId: user.uid,
              actorName: orderData.customerName || 'Customer',
              actorEmail: user.email || '',
              actorRole: 'customer',
              action: 'Order Cancelled (Unpaid)',
              description: `Customer cancelled unpaid order. Reason: ${reason}${comments ? ` (${comments})` : ''}`,
              timestamp: nowIso,
            }),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });
        });

        await db.collection('cancellation_return_requests').doc(requestId).set({
          ...cancellationRecord,
          requestType: 'cancellation',
          orderAmount: orderData.totalAmount,
          paymentMethod: orderData.paymentMethod,
          paymentStatus: orderData.paymentStatus,
          shippingStatus: currentShippingStatus || 'Not Shipped',
          comments: String(comments || '').trim(),
          updatedAt: nowIso,
        });

        return res.status(200).json({
          success: true,
          status: 'Cancelled',
          cancellationStatus: 'Cancelled',
          request: cancellationRecord,
          message: 'Your unpaid order has been cancelled successfully.',
        });
      }

      // Paid, unshipped order: Create Cancellation Request for Admin approval & refund workflow
      const cancellationRecord = {
        id: requestId,
        orderId,
        orderNumber: orderData.orderNumber || orderId,
        userId: user.uid,
        customerName: orderData.customerName,
        customerPhone: orderData.customerPhone,
        customerEmail: orderData.customerEmail,
        reason: String(reason).trim(),
        customerComments: String(comments || '').trim(),
        requestedAt: nowIso,
        status: 'Cancellation Requested',
        refundTriggered: false,
      };

      await orderRef.update({
        cancellationStatus: 'Cancellation Requested',
        cancellationRequest: cancellationRecord,
        activities: admin.firestore.FieldValue.arrayUnion({
          id: `act_${Date.now()}`,
          orderId,
          actorId: user.uid,
          actorName: orderData.customerName || 'Customer',
          actorEmail: user.email || '',
          actorRole: 'customer',
          action: 'Cancellation Requested',
          description: `Customer requested order cancellation. Reason: ${reason}${comments ? ` (${comments})` : ''}`,
          timestamp: nowIso,
        }),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      await db.collection('cancellation_return_requests').doc(requestId).set({
        ...cancellationRecord,
        requestType: 'cancellation',
        orderAmount: orderData.totalAmount,
        paymentMethod: orderData.paymentMethod,
        paymentStatus: orderData.paymentStatus,
        shippingStatus: currentShippingStatus || 'Not Shipped',
        comments: String(comments || '').trim(),
        updatedAt: nowIso,
      });

      await db.collection('notifications').doc(`notif_${Date.now()}`).set({
        id: `notif_${Date.now()}`,
        type: 'order_cancelled',
        title: `Cancellation Request · #${orderData.orderNumber || orderId}`,
        description: `${orderData.customerName} requested cancellation (₹${orderData.totalAmount}). Reason: ${reason}`,
        timestamp: nowIso,
        relatedId: orderId,
        relatedType: 'order',
        read: false,
      });

      return res.status(200).json({
        success: true,
        status: orderData.status,
        cancellationStatus: 'Cancellation Requested',
        request: cancellationRecord,
        message: 'Cancellation request submitted! Our team will review it shortly before processing your refund.',
      });
    } catch (err) {
      console.error('Error requesting cancellation:', err);
      return res.status(err.status || 500).json({ error: err.message || 'Cancellation request failed' });
    }
  });
});

/**
 * POST /api/orders/request-return
 * Authenticated Customer Endpoint for 7-Day Return Requests
 */
exports.requestOrderReturn = functions.https.onRequest((req, res) => {
  cors(req, res, async () => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method Not Allowed' });
    }

    try {
      const user = await verifyFirebaseAuth(req);
      const { orderId, reason, description, images, returnItems } = req.body;

      if (!orderId || !reason || !String(reason).trim()) {
        return res.status(400).json({ error: 'orderId and return reason are required' });
      }

      const orderRef = db.collection('orders').doc(orderId);
      const orderSnap = await orderRef.get();
      if (!orderSnap.exists) {
        return res.status(404).json({ error: 'Order not found' });
      }
      const orderData = orderSnap.data();

      const isOwner =
        orderData.userId === user.uid ||
        (orderData.customerEmail && user.email && orderData.customerEmail.toLowerCase() === user.email.toLowerCase());
      if (!isOwner && !isAdminDecodedToken(user)) {
        return res.status(403).json({ error: 'Forbidden: You cannot request a return for another customer order' });
      }

      // Only delivered/completed orders can be returned
      const isDelivered =
        ['Delivered', 'Completed'].includes(orderData.status) ||
        orderData.shippingStatus === 'Delivered';
      if (!isDelivered) {
        return res.status(400).json({
          error: 'Returns can only be requested after the order has been delivered.',
        });
      }

      // Duplicate return request guard
      if (
        orderData.returnStatus &&
        !['None', 'Return Rejected'].includes(orderData.returnStatus)
      ) {
        return res.status(409).json({
          error: `A return request ("${orderData.returnStatus}") is already active for this order.`,
        });
      }

      // Load Configurable Store Return Policy from Firestore
      let returnPolicy = {};
      try {
        const settingsSnap = await db.collection('settings').doc('store').get();
        if (settingsSnap.exists && settingsSnap.data()?.returnPolicy) {
          returnPolicy = settingsSnap.data().returnPolicy;
        }
      } catch (pErr) {
        console.warn('Return policy lookup fallback:', pErr.message);
      }

      const policyEnabled = returnPolicy.enabled !== false;
      const windowDays =
        Number(returnPolicy.returnWindowDays) >= 1
          ? Math.round(Number(returnPolicy.returnWindowDays))
          : RETURN_WINDOW_DAYS;

      const STATUTORY_REASONS = [
        'Received damaged product',
        'Defective / Not working',
        'Wrong product received',
        'Wrong colour / Variant received',
        'Missing accessories / Parts',
        'Product different from description',
        'Product damaged',
        'Defective product',
        'Different product/variant received',
        'Missing item or accessory',
      ];
      const trimmedReason = String(reason).trim();
      const isStatutoryFault = STATUTORY_REASONS.includes(trimmedReason);

      if (!policyEnabled && !isStatutoryFault) {
        return res.status(403).json({
          error: 'Standard change-of-mind returns are currently disabled by store policy. Statutory claims for damaged, defective, or incorrect items remain supported.',
        });
      }

      // Enforce configured calendar-day Return Window from actual Delivery Date
      const deliveryIso = orderData.deliveredAt || orderData.updatedAt?.toDate?.()?.toISOString?.() || orderData.createdAt;
      const deliveredMs = new Date(deliveryIso).getTime();
      const nowMs = Date.now();
      const daysSinceDelivery = (nowMs - deliveredMs) / (1000 * 60 * 60 * 24);

      if (!isNaN(daysSinceDelivery) && daysSinceDelivery > windowDays) {
        return res.status(400).json({
          error: `The ${windowDays}-calendar-day return window from delivery (${Math.floor(daysSinceDelivery)} days ago) has expired. For manufacturer defects within warranty, please contact Atharv Electrical support.`,
          windowExpired: true,
        });
      }

      const safeImages = Array.isArray(images) ? images.slice(0, 6) : [];
      const photoRequiredReasons = Array.isArray(returnPolicy.requirePhotoForReasons)
        ? returnPolicy.requirePhotoForReasons
        : ['Received damaged product', 'Defective / Not working', 'Wrong product received', 'Wrong colour / Variant received', 'Missing accessories / Parts'];

      if (photoRequiredReasons.includes(trimmedReason) && safeImages.length === 0) {
        return res.status(400).json({
          error: `Please upload at least 1 supporting photo for "${trimmedReason}".`,
        });
      }

      // Calculate policy-based refund estimate (preserving full refund for statutory fault goods)
      const orderAmt = Math.max(0, Number(orderData.totalAmount) || 0);
      let shippingDeduction = 0;
      let restockingDeduction = 0;
      if (returnPolicy.refundType === 'partial' && !isStatutoryFault) {
        if (returnPolicy.deductReturnShipping) {
          shippingDeduction = Math.max(0, Number(returnPolicy.returnShippingDeductionAmount) || 0);
        }
        if (returnPolicy.restockingFeeType === 'percentage') {
          restockingDeduction = Math.round((orderAmt * Math.min(100, Number(returnPolicy.restockingFeeValue) || 0)) / 100);
        } else if (returnPolicy.restockingFeeType === 'flat') {
          restockingDeduction = Math.max(0, Number(returnPolicy.restockingFeeValue) || 0);
        }
      }
      const totalDeduction = Math.min(orderAmt, shippingDeduction + restockingDeduction);
      const calculatedRefundAmount = Math.max(0, Math.round(orderAmt - totalDeduction));

      const nowIso = new Date().toISOString();
      const requestId = `ret_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
      const safeReturnItems = Array.isArray(returnItems) ? returnItems : [];

      const returnRecord = {
        id: requestId,
        orderId,
        orderNumber: orderData.orderNumber || orderId,
        userId: user.uid,
        customerName: orderData.customerName,
        customerPhone: orderData.customerPhone,
        customerEmail: orderData.customerEmail,
        reason: trimmedReason,
        description: String(description || '').trim(),
        images: safeImages,
        returnItems: safeReturnItems,
        requestedAt: nowIso,
        deliveredAt: deliveryIso,
        status: 'Return Requested',
        refundType: totalDeduction > 0 ? 'partial' : 'full',
        calculatedRefundAmount,
        deductionAmount: totalDeduction,
      };

      await orderRef.update({
        returnStatus: 'Return Requested',
        returnRequest: returnRecord,
        activities: admin.firestore.FieldValue.arrayUnion({
          id: `act_${Date.now()}`,
          orderId,
          actorId: user.uid,
          actorName: orderData.customerName || 'Customer',
          actorEmail: user.email || '',
          actorRole: 'customer',
          action: 'Return Requested',
          description: `Customer submitted ${windowDays}-day return request. Reason: ${trimmedReason}${description ? ` — ${description}` : ''}`,
          timestamp: nowIso,
        }),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      await db.collection('cancellation_return_requests').doc(requestId).set({
        ...returnRecord,
        requestType: 'return',
        orderAmount: orderData.totalAmount,
        paymentMethod: orderData.paymentMethod,
        paymentStatus: orderData.paymentStatus,
        shippingStatus: orderData.shippingStatus || 'Delivered',
        comments: String(description || '').trim(),
        updatedAt: nowIso,
      });

      await db.collection('notifications').doc(`notif_${Date.now()}`).set({
        id: `notif_${Date.now()}`,
        type: 'refund_requested',
        title: `Return Request · #${orderData.orderNumber || orderId}`,
        description: `${orderData.customerName} requested a return (₹${orderData.totalAmount}). Reason: ${trimmedReason}`,
        timestamp: nowIso,
        relatedId: orderId,
        relatedType: 'order',
        read: false,
      });

      return res.status(200).json({
        success: true,
        returnStatus: 'Return Requested',
        request: returnRecord,
        message: 'Return request submitted for inspection and admin review. We will update your status shortly.',
      });
    } catch (err) {
      console.error('Error requesting return:', err);
      return res.status(err.status || 500).json({ error: err.message || 'Return request failed' });
    }
  });
});

/**
 * POST /api/admin/cancellations/review
 * Admin-only endpoint to approve/reject cancellations & returns, record transit/receipt/inspection, or approve refunds
 */
exports.adminReviewCancellationOrReturn = shiprocketWithSecrets.https.onRequest((req, res) => {
  cors(req, res, async () => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method Not Allowed' });
    }

    try {
      const adminUser = await verifyAdminAuth(req);
      const {
        orderId,
        requestId,
        action,
        adminNote,
        rejectionReason,
        refundAmount,
        inspectionNotes,
        inspectionStatus,
        deductionAmount,
        deductionReason,
      } = req.body;

      if (!orderId || !action) {
        return res.status(400).json({ error: 'orderId and action are required' });
      }

      const orderRef = db.collection('orders').doc(orderId);
      const orderSnap = await orderRef.get();
      if (!orderSnap.exists) {
        return res.status(404).json({ error: `Order "${orderId}" not found` });
      }
      const orderData = orderSnap.data();
      const nowIso = new Date().toISOString();

      if (action === 'add_note') {
        if (!adminNote || !String(adminNote).trim()) {
          return res.status(400).json({ error: 'Note text is required' });
        }
        const noteObj = {
          id: `note_${Date.now()}`,
          note: String(adminNote).trim(),
          adminId: adminUser.uid,
          adminEmail: adminUser.email || '',
          createdAt: nowIso,
        };
        await orderRef.update({
          adminNotes: admin.firestore.FieldValue.arrayUnion(noteObj),
          activities: admin.firestore.FieldValue.arrayUnion({
            id: `act_${Date.now()}`,
            orderId,
            actorId: adminUser.uid,
            actorName: adminUser.name || 'Admin',
            actorEmail: adminUser.email || '',
            actorRole: 'admin',
            action: 'Internal Admin Note Added',
            description: String(adminNote).trim(),
            timestamp: nowIso,
          }),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        if (requestId) {
          await db.collection('cancellation_return_requests').doc(requestId).set({
            adminNote: String(adminNote).trim(),
            updatedAt: nowIso,
          }, { merge: true });
        }
        return res.status(200).json({ success: true, message: 'Internal admin note recorded.' });
      }

      if (action === 'approve_cancellation') {
        if (['Cancelled', 'Cancellation Approved', 'Refund Pending', 'Refund Processing', 'Refund Completed'].includes(orderData.cancellationStatus || '')) {
          return res.status(409).json({ error: 'This cancellation has already been approved.' });
        }

        // Check shipment & cancel Shiprocket order if unshipped shipment exists
        let shipmentDoc = null;
        if (orderData.shipmentId) {
          const sSnap = await db.collection('shipments').doc(orderData.shipmentId).get();
          if (sSnap.exists) shipmentDoc = { id: sSnap.id, ...sSnap.data() };
        } else {
          const sQuery = await db.collection('shipments').where('internalOrderId', '==', orderId).limit(1).get();
          if (!sQuery.empty) shipmentDoc = { id: sQuery.docs[0].id, ...sQuery.docs[0].data() };
        }

        if (shipmentDoc?.shiprocketOrderId && shipmentDoc.shipmentStatus !== 'Cancelled') {
          try {
            const token = await getShiprocketToken();
            const cancelRes = await fetch(`${SHIPROCKET_API_BASE}/orders/cancel`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
              body: JSON.stringify({ ids: [shipmentDoc.shiprocketOrderId] }),
            });
            if (!cancelRes.ok) {
              const errBody = await cancelRes.json().catch(() => ({}));
              return res.status(400).json({
                error: errBody.message || 'Shiprocket shipment could not be cancelled. Check courier pickup status before cancelling.',
              });
            }
          } catch (srErr) {
            if (srErr.code !== 'CREDENTIALS_MISSING') {
              return res.status(502).json({ error: `Shiprocket error: ${srErr.message}` });
            }
          }
          await db.collection('shipments').doc(shipmentDoc.id).update({
            shipmentStatus: 'Cancelled',
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });
        }

        const isPaid = orderData.paymentStatus === 'Paid';
        const nextCancellationStatus = isPaid ? 'Refund Pending' : 'Cancelled';

        await db.runTransaction(async (transaction) => {
          for (const item of orderData.items || []) {
            const pid = item.productId || item.product?.id || item.id;
            if (pid) {
              const pRef = db.collection('products').doc(pid);
              const pSnap = await transaction.get(pRef);
              if (pSnap.exists) {
                const nextStock = Number(pSnap.data().stock || 0) + (Number(item.quantity) || 1);
                transaction.update(pRef, {
                  stock: nextStock,
                  status: 'active',
                  isActive: true,
                  updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                });
              }
            }
          }

          transaction.update(orderRef, {
            status: 'Cancelled',
            cancelledAt: nowIso,
            cancellationStatus: nextCancellationStatus,
            ...(shipmentDoc ? { shippingStatus: 'Cancelled' } : {}),
            ...(orderData.cancellationRequest
              ? {
                  'cancellationRequest.status': nextCancellationStatus,
                  'cancellationRequest.reviewedBy': adminUser.uid,
                  'cancellationRequest.reviewedByEmail': adminUser.email || '',
                  'cancellationRequest.reviewedAt': nowIso,
                  'cancellationRequest.adminNote': String(adminNote || '').trim(),
                }
              : {}),
            ...(isPaid
              ? {
                  refundDetails: {
                    amount: Number(orderData.totalAmount) || 0,
                    status: 'Pending',
                    method: orderData.paymentMethod || 'Cashfree',
                    paymentReference: orderData.cashfreePaymentId || orderData.cashfreeOrderId || orderId,
                    reason: orderData.cancellationRequest?.reason || 'Approved Cancellation',
                  },
                }
              : {}),
            activities: admin.firestore.FieldValue.arrayUnion({
              id: `act_${Date.now()}`,
              orderId,
              actorId: adminUser.uid,
              actorName: adminUser.name || 'Admin',
              actorEmail: adminUser.email || '',
              actorRole: 'admin',
              action: 'Cancellation Approved',
              description: `Admin approved cancellation.${isPaid ? ' Status set to Refund Pending.' : ''}${adminNote ? ` Note: ${adminNote}` : ''}`,
              timestamp: nowIso,
            }),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });
        });

        const reqIdToUpdate = requestId || orderData.cancellationRequest?.id;
        if (reqIdToUpdate) {
          await db.collection('cancellation_return_requests').doc(reqIdToUpdate).set({
            status: nextCancellationStatus,
            reviewedBy: adminUser.uid,
            reviewedByEmail: adminUser.email || '',
            reviewedAt: nowIso,
            adminNote: String(adminNote || '').trim(),
            ...(isPaid ? { refundStatus: 'Refund Pending', refundAmount: orderData.totalAmount } : {}),
            updatedAt: nowIso,
          }, { merge: true });
        }

        await db.collection('admin_logs').add({
          actorId: adminUser.uid,
          actorName: adminUser.name || 'Admin',
          actorEmail: adminUser.email || '',
          actorRole: 'admin',
          action: 'Cancellation Approved',
          module: 'Orders',
          recordId: orderId,
          description: `Approved cancellation for Order #${orderData.orderNumber || orderId}. Next status: ${nextCancellationStatus}`,
          timestamp: nowIso,
        });

        return res.status(200).json({
          success: true,
          cancellationStatus: nextCancellationStatus,
          message: `Cancellation approved! ${isPaid ? 'Order moved to Refund Pending.' : 'Order cancelled.'}`,
        });
      }

      if (action === 'reject_cancellation') {
        const reasonText = String(rejectionReason || adminNote || '').trim();
        if (!reasonText) {
          return res.status(400).json({ error: 'Rejection reason is required' });
        }
        await orderRef.update({
          cancellationStatus: 'Cancellation Rejected',
          ...(orderData.cancellationRequest
            ? {
                'cancellationRequest.status': 'Cancellation Rejected',
                'cancellationRequest.rejectionReason': reasonText,
                'cancellationRequest.reviewedBy': adminUser.uid,
                'cancellationRequest.reviewedByEmail': adminUser.email || '',
                'cancellationRequest.reviewedAt': nowIso,
              }
            : {}),
          activities: admin.firestore.FieldValue.arrayUnion({
            id: `act_${Date.now()}`,
            orderId,
            actorId: adminUser.uid,
            actorName: adminUser.name || 'Admin',
            actorEmail: adminUser.email || '',
            actorRole: 'admin',
            action: 'Cancellation Rejected',
            description: `Cancellation rejected. Reason: ${reasonText}`,
            timestamp: nowIso,
          }),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        const reqIdToUpdate = requestId || orderData.cancellationRequest?.id;
        if (reqIdToUpdate) {
          await db.collection('cancellation_return_requests').doc(reqIdToUpdate).set({
            status: 'Cancellation Rejected',
            rejectionReason: reasonText,
            reviewedBy: adminUser.uid,
            reviewedByEmail: adminUser.email || '',
            reviewedAt: nowIso,
            updatedAt: nowIso,
          }, { merge: true });
        }

        await db.collection('admin_logs').add({
          actorId: adminUser.uid,
          actorEmail: adminUser.email || '',
          actorRole: 'admin',
          action: 'Cancellation Rejected',
          module: 'Orders',
          recordId: orderId,
          description: `Rejected cancellation for Order #${orderData.orderNumber || orderId}: ${reasonText}`,
          timestamp: nowIso,
        });

        return res.status(200).json({ success: true, cancellationStatus: 'Cancellation Rejected', message: 'Cancellation request rejected.' });
      }

      if (['approve_return', 'reject_return', 'mark_in_transit', 'mark_received', 'mark_inspection_pending', 'approve_refund'].includes(action)) {
        const statusMap = {
          approve_return: 'Return Approved',
          reject_return: 'Return Rejected',
          mark_in_transit: 'Return In Transit',
          mark_received: 'Return Received',
          mark_inspection_pending: 'Inspection Pending',
          approve_refund: 'Refund Approved',
        };
        const nextReturnStatus = statusMap[action];
        const reasonText = String(rejectionReason || adminNote || '').trim();
        if (action === 'reject_return' && !reasonText) {
          return res.status(400).json({ error: 'Rejection reason is required to reject a return request' });
        }

        const maxOrderAmount = Math.max(0, Number(orderData.totalAmount) || 0);
        const requestedRefundAmt =
          refundAmount !== undefined && refundAmount !== null && !isNaN(Number(refundAmount))
            ? Number(refundAmount)
            : Number(orderData.returnRequest?.calculatedRefundAmount) || maxOrderAmount;
        if (action === 'approve_refund' && (requestedRefundAmt <= 0 || requestedRefundAmt > maxOrderAmount)) {
          return res.status(400).json({
            error: `Approved refund amount (₹${requestedRefundAmt}) must be between ₹1 and ₹${maxOrderAmount}.`,
          });
        }
        const safeDeduction = Math.max(0, Number(deductionAmount) || 0);

        const updatePayload = {
          returnStatus: nextReturnStatus,
          ...(orderData.returnRequest
            ? {
                'returnRequest.status': nextReturnStatus,
                'returnRequest.reviewedBy': adminUser.uid,
                'returnRequest.reviewedByEmail': adminUser.email || '',
                'returnRequest.reviewedAt': nowIso,
                ...(adminNote ? { 'returnRequest.adminNote': String(adminNote).trim() } : {}),
                ...(inspectionNotes ? { 'returnRequest.inspectionNotes': String(inspectionNotes).trim() } : {}),
                ...(inspectionStatus ? { 'returnRequest.inspectionStatus': inspectionStatus } : {}),
                ...(action === 'mark_received' ? { 'returnRequest.receivedAt': nowIso } : {}),
                ...(action === 'approve_refund'
                  ? {
                      'returnRequest.calculatedRefundAmount': requestedRefundAmt,
                      'returnRequest.deductionAmount': safeDeduction,
                      'returnRequest.refundType': requestedRefundAmt < maxOrderAmount ? 'partial' : 'full',
                      ...(deductionReason ? { 'returnRequest.deductionReason': String(deductionReason).trim() } : {}),
                    }
                  : {}),
                ...(action === 'reject_return' ? { 'returnRequest.rejectionReason': reasonText } : {}),
              }
            : {}),
          ...(action === 'approve_refund'
            ? {
                refundStatus: 'Refund Pending',
                refundAmount: requestedRefundAmt,
                refundDetails: {
                  amount: requestedRefundAmt,
                  status: 'Pending',
                  method: orderData.paymentMethod || 'Cashfree',
                  paymentReference: orderData.cashfreePaymentId || orderData.cashfreeOrderId || orderId,
                  reason: deductionReason || orderData.returnRequest?.reason || 'Approved Return Refund',
                },
              }
            : {}),
          activities: admin.firestore.FieldValue.arrayUnion({
            id: `act_${Date.now()}`,
            orderId,
            actorId: adminUser.uid,
            actorName: adminUser.name || 'Admin',
            actorEmail: adminUser.email || '',
            actorRole: 'admin',
            action: nextReturnStatus,
            description: `Return updated to ${nextReturnStatus}.${action === 'approve_refund' ? ` Approved refund: ₹${requestedRefundAmt}${safeDeduction > 0 ? ` (Deduction ₹${safeDeduction})` : ''}.` : ''}${inspectionNotes ? ` Inspection: ${inspectionNotes}` : ''}${reasonText ? ` Note: ${reasonText}` : ''}`,
            timestamp: nowIso,
          }),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        };

        await orderRef.update(updatePayload);

        const reqIdToUpdate = requestId || orderData.returnRequest?.id;
        if (reqIdToUpdate) {
          await db.collection('cancellation_return_requests').doc(reqIdToUpdate).set({
            status: nextReturnStatus,
            ...(action === 'reject_return' ? { rejectionReason: reasonText } : {}),
            ...(adminNote ? { adminNote: String(adminNote).trim() } : {}),
            ...(inspectionNotes ? { inspectionNotes: String(inspectionNotes).trim() } : {}),
            ...(inspectionStatus ? { inspectionStatus } : {}),
            ...(action === 'mark_received' ? { receivedAt: nowIso } : {}),
            ...(action === 'approve_refund'
              ? {
                  refundStatus: 'Refund Pending',
                  refundAmount: requestedRefundAmt,
                  calculatedRefundAmount: requestedRefundAmt,
                  deductionAmount: safeDeduction,
                  refundType: requestedRefundAmt < maxOrderAmount ? 'partial' : 'full',
                  ...(deductionReason ? { deductionReason: String(deductionReason).trim() } : {}),
                }
              : {}),
            reviewedBy: adminUser.uid,
            reviewedByEmail: adminUser.email || '',
            reviewedAt: nowIso,
            updatedAt: nowIso,
          }, { merge: true });
        }

        await db.collection('admin_logs').add({
          actorId: adminUser.uid,
          actorEmail: adminUser.email || '',
          actorRole: 'admin',
          action: nextReturnStatus,
          module: 'Orders',
          recordId: orderId,
          description: `Return workflow updated to ${nextReturnStatus} for Order #${orderData.orderNumber || orderId}`,
          timestamp: nowIso,
        });

        return res.status(200).json({
          success: true,
          returnStatus: nextReturnStatus,
          message: `Return status updated to "${nextReturnStatus}".`,
        });
      }

      return res.status(400).json({ error: `Unsupported action: ${action}` });
    } catch (err) {
      console.error('Error in adminReviewCancellationOrReturn:', err);
      return res.status(err.status || 500).json({ error: err.message || 'Admin review operation failed' });
    }
  });
});

exports.setAdminRole = functions.https.onCall(async (data, context) => {
  if (!context.auth || !context.auth.token.admin) {
    throw new functions.https.HttpsError(
      'permission-denied',
      'Only existing administrators can assign roles.'
    );
  }

  const { email } = data;
  if (!email) {
    throw new functions.https.HttpsError('invalid-argument', 'Email is required');
  }

  const user = await admin.auth().getUserByEmail(email);
  await admin.auth().setCustomUserClaims(user.uid, { admin: true, role: 'admin' });

  await db.collection('users').doc(user.uid).set({
    role: 'admin',
    isAdmin: true,
    email: user.email,
    updatedAt: admin.firestore.FieldValue.serverTimestamp()
  }, { merge: true });

  return { message: `Success! ${email} has been granted administrator role.` };
});

/**
 * =========================================================================
 * 2. SHIPROCKET SECURE TOKEN SERVICE & AUTHENTICATION
 * =========================================================================
 */

function extractCleanEmail(rawEmail) {
  if (!rawEmail) return null;
  const parts = rawEmail.split(/(?<=\.com|\.org|\.net|\.in|\.co\b)/i);
  return (parts[0] || rawEmail).trim();
}

function timingSafeCompare(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const strA = a.trim();
  const strB = b.trim();
  const hashA = crypto.createHash('sha256').update(strA).digest();
  const hashB = crypto.createHash('sha256').update(strB).digest();
  return crypto.timingSafeEqual(hashA, hashB) && strA.length === strB.length;
}

async function getShiprocketCredentials() {
  // 1. Read from Firebase Secret Manager bound secrets
  let email = null;
  let password = null;

  try {
    if (shiprocketEmail && typeof shiprocketEmail.value === 'function') {
      email = shiprocketEmail.value();
    }
  } catch (e) {}

  try {
    if (shiprocketPassword && typeof shiprocketPassword.value === 'function') {
      password = shiprocketPassword.value();
    }
  } catch (e) {}

  // 2. Read from runtime environment variables injected by Secret Manager
  if (!email && process.env.SHIPROCKET_EMAIL) {
    email = process.env.SHIPROCKET_EMAIL;
  }
  if (!password && process.env.SHIPROCKET_PASSWORD) {
    password = process.env.SHIPROCKET_PASSWORD;
  }

  if (email && password) {
    return {
      email: extractCleanEmail(email),
      password: password.trim(),
      source: 'secret_manager',
    };
  }

  // 3. Fallback to Firestore configuration for custom admin override
  try {
    const configDoc = await db.collection('system').doc('shiprocket_config').get();
    if (configDoc.exists) {
      const data = configDoc.data();
      if (data.email && data.password) {
        return {
          email: extractCleanEmail(data.email),
          password: data.password.trim(),
          source: 'firestore',
        };
      }
    }
  } catch (err) {
    console.warn('Error reading shiprocket_config from Firestore:', err.message);
  }

  try {
    const storeSettingsDoc = await db.collection('settings').doc('store').get();
    if (storeSettingsDoc.exists) {
      const data = storeSettingsDoc.data();
      if (data.shiprocketConfig?.email && data.shiprocketConfig?.password) {
        return {
          email: extractCleanEmail(data.shiprocketConfig.email),
          password: data.shiprocketConfig.password.trim(),
          source: 'store_settings',
        };
      }
    }
  } catch (err) {
    console.warn('Error reading store settings for shiprocket:', err.message);
  }

  return null;
}

async function getShiprocketWebhookSecret() {
  try {
    if (shiprocketWebhookSecret && typeof shiprocketWebhookSecret.value === 'function') {
      const val = shiprocketWebhookSecret.value();
      if (val) return val.trim();
    }
  } catch (e) {}

  if (process.env.SHIPROCKET_WEBHOOK_SECRET) {
    return process.env.SHIPROCKET_WEBHOOK_SECRET.trim();
  }

  try {
    const configDoc = await db.collection('system').doc('shiprocket_config').get();
    if (configDoc.exists && configDoc.data().webhookSecret) {
      return configDoc.data().webhookSecret.trim();
    }
  } catch (e) {}

  return null;
}

async function getShiprocketToken(forceRefresh = false) {
  if (!forceRefresh) {
    try {
      const authDoc = await db.collection('system').doc('shiprocket_auth').get();
      if (authDoc.exists) {
        const data = authDoc.data();
        // Shiprocket tokens last 10 days (240 hrs). Refresh with 4 hour buffer.
        if (data.token && data.expiresAt && Date.now() < data.expiresAt - 4 * 3600 * 1000) {
          return data.token;
        }
      }
    } catch (e) {
      console.warn('Error reading cached Shiprocket token:', e.message);
    }
  }

  const credentials = await getShiprocketCredentials();
  if (!credentials) {
    const error = new Error('Shiprocket API credentials are not configured in Secret Manager or settings.');
    error.code = 'CREDENTIALS_MISSING';
    throw error;
  }

  let resData;
  let lastErr;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(`${SHIPROCKET_API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: credentials.email,
          password: credentials.password,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      resData = await res.json();
      if (res.ok && resData.token) {
        const token = resData.token;
        const expiresAt = Date.now() + 9 * 24 * 3600 * 1000; // 9 days

        await db.collection('system').doc('shiprocket_auth').set({
          token,
          expiresAt,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });

        return token;
      } else {
        lastErr = new Error(resData.message || 'Shiprocket authentication failed with provided credentials');
        lastErr.code = 'AUTH_FAILED';
        break; // Do not retry invalid credentials
      }
    } catch (err) {
      clearTimeout(timeout);
      lastErr = err;
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
  }

  console.error('Shiprocket authentication attempt failed safely.');
  throw lastErr || new Error('Authentication failed');
}

/**
 * Robust HTTP client for Shiprocket external REST API:
 * Handles automatic token injection, timeout (15s), controlled retry, and 401 re-authentication.
 */
async function callShiprocketApi(endpoint, options = {}, retryCount = 1) {
  let token = await getShiprocketToken();
  const url = endpoint.startsWith('http') ? endpoint : `${SHIPROCKET_API_BASE}${endpoint}`;

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
    ...(options.headers || {}),
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(url, {
      ...options,
      headers,
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (response.status === 401 && retryCount > 0) {
      console.warn('Shiprocket API returned 401. Re-authenticating and retrying...');
      token = await getShiprocketToken(true);
      headers.Authorization = `Bearer ${token}`;
      return await callShiprocketApi(endpoint, { ...options, headers }, retryCount - 1);
    }

    return response;
  } catch (err) {
    clearTimeout(timeoutId);
    if (retryCount > 0 && (err.name === 'AbortError' || err.code === 'ECONNRESET')) {
      console.warn('Shiprocket API network timeout, retrying once...');
      await new Promise((r) => setTimeout(r, 1000));
      return await callShiprocketApi(endpoint, options, retryCount - 1);
    }
    throw err;
  }
}

/**
 * =========================================================================
 * 3. SHIPROCKET PINCODE SERVICEABILITY & RATE CALCULATION
 * =========================================================================
 */
exports.shiprocketCheckServiceability = shiprocketWithSecrets.https.onRequest((req, res) => {
  cors(req, res, async () => {
    try {
      const pickupPincode = (req.body.pickup_postcode || req.query.pickup_postcode || '410501').toString().trim();
      const deliveryPincode = (req.body.delivery_postcode || req.query.delivery_postcode || '').toString().trim();
      const weight = Number(req.body.weight || req.query.weight || 1);
      const cod = req.body.cod === 1 || req.query.cod === '1' ? 1 : 0;
      const length = Number(req.body.length || req.query.length || 20);
      const breadth = Number(req.body.breadth || req.query.breadth || 20);
      const height = Number(req.body.height || req.query.height || 10);

      if (!/^\d{6}$/.test(deliveryPincode)) {
        return res.status(400).json({
          success: false,
          error: 'Please provide a valid 6-digit Indian delivery pincode'
        });
      }

      // Calculate Volumetric Weight: (L * B * H) / 5000 (standard courier divisor)
      const volumetricWeight = (length * breadth * height) / 5000;
      const chargeableWeight = Math.max(weight, volumetricWeight);

      let token;
      try {
        token = await getShiprocketToken();
      } catch (authErr) {
        if (authErr.code === 'CREDENTIALS_MISSING') {
          // Fallback estimated rate computation for Chakan Showroom fulfillment
          const isMaharashtra = deliveryPincode.startsWith('4');
          const isMetro = ['1100', '4000', '5600', '6000', '7000', '5000'].some((prefix) =>
            deliveryPincode.startsWith(prefix)
          );

          const baseRate = isMaharashtra ? 50 : isMetro ? 80 : 110;
          const additionalWeightCharge = Math.max(0, Math.ceil(chargeableWeight - 1)) * 35;
          const codFee = cod ? 40 : 0;
          const estimatedRate = Math.round(baseRate + additionalWeightCharge + codFee);

          return res.status(200).json({
            success: true,
            isSandboxMode: true,
            message: 'Shiprocket live credentials not yet entered. Displaying calculated regional rates.',
            chargeableWeight,
            availableCouriers: [
              {
                courier_company_id: 1,
                courier_name: 'Delhivery Surface Express',
                rate: estimatedRate,
                etd: isMaharashtra ? '1-2 Days' : '3-5 Days',
                rating: 4.8,
                cod,
              },
              {
                courier_company_id: 2,
                courier_name: 'Blue Dart Air Express',
                rate: Math.round(estimatedRate * 1.35),
                etd: isMaharashtra ? '1 Day (Next Day Delivery)' : '2-3 Days',
                rating: 4.9,
                cod,
              },
              {
                courier_company_id: 3,
                courier_name: 'DTDC Standard Cargo',
                rate: Math.max(40, estimatedRate - 15),
                etd: isMaharashtra ? '2-3 Days' : '4-6 Days',
                rating: 4.5,
                cod,
              },
            ],
          });
        }
        throw authErr;
      }

      // Live Shiprocket API Call
      const params = new URLSearchParams({
        pickup_postcode: pickupPincode,
        delivery_postcode: deliveryPincode,
        weight: chargeableWeight.toString(),
        cod: cod.toString(),
        length: length.toString(),
        breadth: breadth.toString(),
        height: height.toString(),
      });

      const response = await fetch(`${SHIPROCKET_API_BASE}/courier/serviceability?${params.toString()}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });

      const data = await response.json();
      if (!response.ok) {
        return res.status(response.status).json({
          success: false,
          error: data.message || 'Error checking Shiprocket serviceability',
          details: data,
        });
      }

      const availableCouriers = (data.data?.available_courier_companies || []).map((c) => ({
        courier_company_id: c.courier_company_id,
        courier_name: c.courier_name,
        rate: Number(c.rate) || 0,
        etd: c.etd || '2-4 Days',
        rating: Number(c.rating) || 4.5,
        cod: c.cod,
      }));

      return res.status(200).json({
        success: true,
        chargeableWeight,
        availableCouriers,
      });
    } catch (error) {
      console.error('Serviceability check error:', error);
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to check serviceability',
      });
    }
  });
});

/**
 * Shared helper to create Shiprocket adhoc order and record in Firestore shipments collection.
 * Used by automated payment confirmation as well as manual Admin dispatch.
 */
async function createShiprocketShipmentHelper(orderId, order, options = {}) {
  // Idempotency Check: Prevent duplicate non-cancelled bookings
  const existingShipmentsSnap = await db
    .collection('shipments')
    .where('internalOrderId', '==', orderId)
    .where('shipmentStatus', '!=', 'Cancelled')
    .limit(1)
    .get();

  if (!existingShipmentsSnap.empty) {
    const existing = existingShipmentsSnap.docs[0];
    return { id: existing.id, ...existing.data(), isDuplicate: true };
  }

  const pkgWeight = Number(options.packageWeight || order.shippingQuote?.packageWeight || 1);
  const pkgDimensions = options.packageDimensions || order.shippingQuote?.packageDimensions || { length: 20, breadth: 20, height: 10 };
  const courierId = options.courierId || order.shippingQuote?.courierCompanyId || '';
  const shippingCharge = Number(options.shippingCharge ?? order.shippingQuote?.customerCharge ?? order.deliveryCharge ?? 0);

  // Resolve Verified Pickup Address
  let pickupLocationName = 'Atharv Electrical Depot';
  let pickupPincode = '410501';

  try {
    const settingsSnap = await db.collection('settings').doc('store').get();
    if (settingsSnap.exists) {
      const s = settingsSnap.data();
      if (s.shiprocketPickup?.nickname) pickupLocationName = s.shiprocketPickup.nickname;
      if (s.shiprocketPickup?.pincode) pickupPincode = s.shiprocketPickup.pincode;
    }
  } catch (err) {
    console.warn('Could not read pickup settings, using default Chakan depot:', err.message);
  }

  // Prepare Order Items
  const orderItems = (order.items || []).map((it) => ({
    name: it.product?.name || 'Electrical Item',
    sku: it.product?.sku || `SKU-${Date.now()}`,
    units: Number(it.quantity || 1),
    selling_price: Number(it.unitPrice || 1),
    discount: 0,
    tax: Number(it.product?.gst || 18),
    hsn: 8536,
  }));

  const isCod = order.paymentMethod === 'Cash on Delivery';
  const orderDate = new Date(order.createdAt || Date.now())
    .toISOString()
    .replace('T', ' ')
    .substring(0, 16);

  const customerNames = (order.deliveryAddress?.fullName || order.customerName || 'Customer').trim().split(' ');
  const firstName = customerNames[0] || 'Customer';
  const lastName = customerNames.slice(1).join(' ') || '.';

  const fullStreet = [
    order.deliveryAddress?.houseBuilding,
    order.deliveryAddress?.street,
    order.deliveryAddress?.area
  ].filter(Boolean).join(', ') || 'Manik Chowk';

  let token;
  let isSandbox = false;
  try {
    token = await getShiprocketToken();
  } catch (authErr) {
    if (authErr.code === 'CREDENTIALS_MISSING') {
      isSandbox = true;
    } else {
      throw authErr;
    }
  }

  let shiprocketOrderId = `SR_ORD_${Date.now()}`;
  let shiprocketShipmentId = `SR_SHP_${Date.now()}`;

  if (!isSandbox) {
    const payload = {
      order_id: order.orderNumber || orderId,
      order_date: orderDate,
      pickup_location: pickupLocationName,
      channel_id: '',
      comment: 'Atharv Electrical Order Fulfillment',
      billing_customer_name: firstName,
      billing_last_name: lastName,
      billing_address: fullStreet,
      billing_address_2: '',
      billing_city: order.deliveryAddress?.city || 'Chakan',
      billing_pincode: order.deliveryAddress?.pincode || '410501',
      billing_state: order.deliveryAddress?.state || 'Maharashtra',
      billing_country: 'India',
      billing_email: order.customerEmail || 'contact@atharvelectrical.com',
      billing_phone: order.customerPhone || '7720036820',
      shipping_is_billing: true,
      order_items: orderItems,
      payment_method: isCod ? 'COD' : 'Prepaid',
      shipping_charges: Number(shippingCharge) || Number(order.deliveryCharge) || 0,
      giftwrap_charges: 0,
      transaction_charges: 0,
      total_discount: Number(order.discount || 0),
      sub_total: Number(order.subtotal || order.totalAmount),
      length: Number(pkgDimensions.length || 20),
      breadth: Number(pkgDimensions.breadth || 20),
      height: Number(pkgDimensions.height || 10),
      weight: Number(pkgWeight || 1),
    };

    const srResp = await fetch(`${SHIPROCKET_API_BASE}/orders/create/adhoc`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const srData = await srResp.json();
    if (!srResp.ok) {
      const err = new Error(srData.message || 'Shiprocket order creation failed');
      err.details = srData;
      throw err;
    }

    shiprocketOrderId = srData.order_id;
    shiprocketShipmentId = srData.shipment_id;
  }

  const shipmentDocRef = db.collection('shipments').doc();
  const shipmentData = {
    id: shipmentDocRef.id,
    internalOrderId: orderId,
    orderNumber: order.orderNumber || orderId,
    shiprocketOrderId,
    shiprocketShipmentId,
    awbCode: '',
    courierName: order.shippingQuote?.courierName || '',
    courierId: courierId || '',
    pickupLocation: pickupLocationName,
    deliveryPincode: order.deliveryAddress?.pincode || '',
    pickupPincode,
    packageWeight: Number(pkgWeight),
    packageDimensions: pkgDimensions,
    shippingCharge: Number(shippingCharge),
    labelUrl: '',
    manifestUrl: '',
    shipmentStatus: 'Shipment Booked',
    pickupStatus: 'Pending',
    trackingUrl: '',
    history: [
      {
        date: new Date().toISOString(),
        status: 'Shipment Booked',
        activity: 'Shipment created and registered in system',
        location: 'Atharv Electrical Depot, Chakan',
      },
    ],
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };

  await shipmentDocRef.set(shipmentData);

  await db.collection('orders').doc(orderId).update({
    shipmentId: shipmentDocRef.id,
    shippingStatus: 'Shipment Booked',
    status: 'Processing',
    courierPartner: order.shippingQuote?.courierName || 'Shiprocket Logistics',
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  return { id: shipmentDocRef.id, ...shipmentData };
}

/**
 * =========================================================================
 * 4. SHIPROCKET CREATE SHIPMENT ORDER
 * =========================================================================
 */
exports.shiprocketCreateShipment = shiprocketWithSecrets.https.onRequest((req, res) => {
  cors(req, res, async () => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method Not Allowed' });
    }

    try {
      const {
        orderId,
        packageWeight = 1,
        packageDimensions = { length: 20, breadth: 20, height: 10 },
        courierId,
        shippingCharge = 0,
      } = req.body;

      if (!orderId) {
        return res.status(400).json({ success: false, error: 'orderId is required' });
      }

      // 1. Validate Order in Firestore
      const orderRef = db.collection('orders').doc(orderId);
      const orderSnap = await orderRef.get();
      if (!orderSnap.exists) {
        return res.status(404).json({ success: false, error: 'Order not found in database' });
      }
      const order = orderSnap.data();

      const shipment = await createShiprocketShipmentHelper(orderId, order, {
        packageWeight,
        packageDimensions,
        courierId,
        shippingCharge,
      });

      return res.status(200).json({
        success: true,
        message: 'Shipment created successfully',
        shipment,
        isDuplicate: Boolean(shipment.isDuplicate),
      });
    } catch (error) {
      console.error('Shipment creation error:', error);
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to create shipment',
      });
    }
  });
});

/**
 * =========================================================================
 * 5. SHIPROCKET AWB GENERATION
 * =========================================================================
 */
exports.shiprocketGenerateAwb = shiprocketWithSecrets.https.onRequest((req, res) => {
  cors(req, res, async () => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method Not Allowed' });
    }

    try {
      const { shipmentDocId, courierId } = req.body;
      if (!shipmentDocId) {
        return res.status(400).json({ success: false, error: 'shipmentDocId is required' });
      }

      const shipmentRef = db.collection('shipments').doc(shipmentDocId);
      const snap = await shipmentRef.get();
      if (!snap.exists) {
        return res.status(404).json({ success: false, error: 'Shipment document not found' });
      }
      const shipment = snap.data();

      let token;
      let isSandbox = false;
      try {
        token = await getShiprocketToken();
      } catch (authErr) {
        if (authErr.code === 'CREDENTIALS_MISSING') {
          isSandbox = true;
        } else {
          throw authErr;
        }
      }

      let awbCode = `AWB${Date.now().toString().slice(-10)}`;
      let courierName = 'Delhivery Surface';
      let courierCompanyId = courierId || 1;

      if (!isSandbox) {
        const payload = {
          shipment_id: shipment.shiprocketShipmentId,
        };
        if (courierId) {
          payload.courier_id = courierId;
        }

        const srResp = await fetch(`${SHIPROCKET_API_BASE}/courier/assign/awb`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        });

        const srData = await srResp.json();
        if (!srResp.ok) {
          return res.status(srResp.status).json({
            success: false,
            error: srData.message || 'Failed to assign AWB from Shiprocket',
            details: srData,
          });
        }

        const responseData = srData.response?.data;
        if (!responseData || !responseData.awb_code) {
          return res.status(400).json({
            success: false,
            error: 'No AWB returned from courier',
            details: srData,
          });
        }

        awbCode = responseData.awb_code;
        courierName = responseData.courier_name || 'Assigned Courier';
        courierCompanyId = responseData.courier_company_id || courierId;
      }

      const trackingUrl = `https://shiprocket.co/tracking/${awbCode}`;

      await shipmentRef.update({
        awbCode,
        courierName,
        courierId: courierCompanyId,
        trackingUrl,
        shipmentStatus: 'Shipment Booked',
        history: admin.firestore.FieldValue.arrayUnion({
          date: new Date().toISOString(),
          status: 'AWB Generated',
          activity: `AWB ${awbCode} assigned via ${courierName}`,
          location: 'Atharv Electrical Depot, Chakan',
        }),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      if (shipment.internalOrderId) {
        await db.collection('orders').doc(shipment.internalOrderId).update({
          awbCode,
          courierPartner: courierName,
          trackingNumber: awbCode,
          trackingUrl,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }

      return res.status(200).json({
        success: true,
        message: 'AWB generated successfully',
        awbCode,
        courierName,
        trackingUrl,
      });
    } catch (error) {
      console.error('AWB generation error:', error);
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to generate AWB',
      });
    }
  });
});

/**
 * =========================================================================
 * 6. SHIPROCKET PICKUP SCHEDULING
 * =========================================================================
 */
exports.shiprocketSchedulePickup = shiprocketWithSecrets.https.onRequest((req, res) => {
  cors(req, res, async () => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method Not Allowed' });
    }

    try {
      const { shipmentDocId, pickupDate } = req.body;
      if (!shipmentDocId) {
        return res.status(400).json({ success: false, error: 'shipmentDocId is required' });
      }

      const shipmentRef = db.collection('shipments').doc(shipmentDocId);
      const snap = await shipmentRef.get();
      if (!snap.exists) {
        return res.status(404).json({ success: false, error: 'Shipment not found' });
      }
      const shipment = snap.data();

      if (!shipment.awbCode) {
        return res.status(400).json({
          success: false,
          error: 'AWB must be generated before scheduling courier pickup',
        });
      }

      const formattedPickupDate = pickupDate || new Date().toISOString().split('T')[0];

      let token;
      let isSandbox = false;
      try {
        token = await getShiprocketToken();
      } catch (authErr) {
        if (authErr.code === 'CREDENTIALS_MISSING') {
          isSandbox = true;
        } else {
          throw authErr;
        }
      }

      let pickupToken = `PKP-${Date.now().toString().slice(-6)}`;

      if (!isSandbox) {
        const payload = {
          shipment_id: [shipment.shiprocketShipmentId],
          pickup_date: [formattedPickupDate],
        };

        const srResp = await fetch(`${SHIPROCKET_API_BASE}/courier/generate/pickup`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        });

        const srData = await srResp.json();
        if (!srResp.ok) {
          return res.status(srResp.status).json({
            success: false,
            error: srData.message || 'Shiprocket pickup request failed',
            details: srData,
          });
        }

        pickupToken = srData.response?.pickup_token_number || pickupToken;
      }

      await shipmentRef.update({
        pickupStatus: 'Scheduled',
        shipmentStatus: 'Pickup Scheduled',
        pickupScheduledDate: formattedPickupDate,
        pickupToken,
        history: admin.firestore.FieldValue.arrayUnion({
          date: new Date().toISOString(),
          status: 'Pickup Scheduled',
          activity: `Pickup scheduled for ${formattedPickupDate} (Token: ${pickupToken})`,
          location: shipment.pickupLocation || 'Chakan Depot',
        }),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      if (shipment.internalOrderId) {
        await db.collection('orders').doc(shipment.internalOrderId).update({
          shippingStatus: 'Pickup Scheduled',
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }

      return res.status(200).json({
        success: true,
        message: 'Pickup scheduled successfully',
        pickupScheduledDate: formattedPickupDate,
        pickupToken,
      });
    } catch (error) {
      console.error('Pickup schedule error:', error);
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to schedule pickup',
      });
    }
  });
});

/**
 * =========================================================================
 * 7. SHIPROCKET LABEL & MANIFEST GENERATION
 * =========================================================================
 */
exports.shiprocketGenerateLabel = shiprocketWithSecrets.https.onRequest((req, res) => {
  cors(req, res, async () => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method Not Allowed' });
    }

    try {
      const { shipmentDocId } = req.body;
      if (!shipmentDocId) {
        return res.status(400).json({ success: false, error: 'shipmentDocId is required' });
      }

      const shipmentRef = db.collection('shipments').doc(shipmentDocId);
      const snap = await shipmentRef.get();
      if (!snap.exists) {
        return res.status(404).json({ success: false, error: 'Shipment not found' });
      }
      const shipment = snap.data();

      let token;
      let isSandbox = false;
      try {
        token = await getShiprocketToken();
      } catch (authErr) {
        if (authErr.code === 'CREDENTIALS_MISSING') {
          isSandbox = true;
        } else {
          throw authErr;
        }
      }

      let labelUrl = `https://shiprocket.co/print-label-demo/${shipment.awbCode || shipmentDocId}`;
      let manifestUrl = '';

      if (!isSandbox) {
        const labelResp = await fetch(`${SHIPROCKET_API_BASE}/courier/generate/label`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            shipment_id: [shipment.shiprocketShipmentId],
          }),
        });

        const labelData = await labelResp.json();
        if (labelResp.ok && labelData.label_url) {
          labelUrl = labelData.label_url;
        }

        // Try manifest if eligible
        try {
          const manResp = await fetch(`${SHIPROCKET_API_BASE}/manifests/generate`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              shipment_id: [shipment.shiprocketShipmentId],
            }),
          });
          const manData = await manResp.json();
          if (manResp.ok && manData.manifest_url) {
            manifestUrl = manData.manifest_url;
          }
        } catch (manErr) {
          console.warn('Manifest generation note:', manErr.message);
        }
      }

      await shipmentRef.update({
        labelUrl,
        manifestUrl: manifestUrl || shipment.manifestUrl || '',
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      return res.status(200).json({
        success: true,
        labelUrl,
        manifestUrl,
      });
    } catch (error) {
      console.error('Label generation error:', error);
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to generate label',
      });
    }
  });
});

/**
 * =========================================================================
 * 8. SHIPROCKET SHIPMENT CANCELLATION
 * =========================================================================
 */
exports.shiprocketCancelShipment = shiprocketWithSecrets.https.onRequest((req, res) => {
  cors(req, res, async () => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method Not Allowed' });
    }

    try {
      const { shipmentDocId } = req.body;
      if (!shipmentDocId) {
        return res.status(400).json({ success: false, error: 'shipmentDocId is required' });
      }

      const shipmentRef = db.collection('shipments').doc(shipmentDocId);
      const snap = await shipmentRef.get();
      if (!snap.exists) {
        return res.status(404).json({ success: false, error: 'Shipment not found' });
      }
      const shipment = snap.data();

      let token;
      let isSandbox = false;
      try {
        token = await getShiprocketToken();
      } catch (authErr) {
        if (authErr.code === 'CREDENTIALS_MISSING') {
          isSandbox = true;
        } else {
          throw authErr;
        }
      }

      if (!isSandbox && shipment.shiprocketOrderId) {
        await fetch(`${SHIPROCKET_API_BASE}/orders/cancel`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            ids: [shipment.shiprocketOrderId],
          }),
        });
      }

      await shipmentRef.update({
        shipmentStatus: 'Cancelled',
        history: admin.firestore.FieldValue.arrayUnion({
          date: new Date().toISOString(),
          status: 'Cancelled',
          activity: 'Shipment cancelled by administrator',
          location: 'Atharv Electrical Central Admin',
        }),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      if (shipment.internalOrderId) {
        await db.collection('orders').doc(shipment.internalOrderId).update({
          shippingStatus: 'Cancelled',
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }

      return res.status(200).json({
        success: true,
        message: 'Shipment cancelled successfully',
      });
    } catch (error) {
      console.error('Shipment cancel error:', error);
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to cancel shipment',
      });
    }
  });
});

/**
 * =========================================================================
 * 9. SHIPROCKET TRACKING & STATUS REFRESH
 * =========================================================================
 */
exports.shiprocketTrackShipment = shiprocketWithSecrets.https.onRequest((req, res) => {
  cors(req, res, async () => {
    try {
      const awb = req.body.awb || req.query.awb;
      const shipmentDocId = req.body.shipmentDocId || req.query.shipmentDocId;

      if (!awb && !shipmentDocId) {
        return res.status(400).json({ success: false, error: 'AWB code or shipmentDocId is required' });
      }

      let shipmentDoc = null;
      if (shipmentDocId) {
        const snap = await db.collection('shipments').doc(shipmentDocId).get();
        if (snap.exists) shipmentDoc = { id: snap.id, ...snap.data() };
      } else if (awb) {
        const snap = await db.collection('shipments').where('awbCode', '==', awb).limit(1).get();
        if (!snap.empty) shipmentDoc = { id: snap.docs[0].id, ...snap.docs[0].data() };
      }

      const activeAwb = awb || shipmentDoc?.awbCode;
      if (!activeAwb) {
        return res.status(400).json({ success: false, error: 'AWB not found for shipment' });
      }

      let token;
      let isSandbox = false;
      try {
        token = await getShiprocketToken();
      } catch (authErr) {
        if (authErr.code === 'CREDENTIALS_MISSING') {
          isSandbox = true;
        } else {
          throw authErr;
        }
      }

      if (isSandbox) {
        return res.status(200).json({
          success: true,
          awb: activeAwb,
          status: shipmentDoc?.shipmentStatus || 'Shipment Booked',
          trackingUrl: `https://shiprocket.co/tracking/${activeAwb}`,
          scans: shipmentDoc?.history || [],
        });
      }

      const trackResp = await fetch(`${SHIPROCKET_API_BASE}/courier/track/awb/${activeAwb}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });

      const trackData = await trackResp.json();
      if (!trackResp.ok) {
        return res.status(trackResp.status).json({
          success: false,
          error: trackData.message || 'Tracking lookup failed',
          details: trackData,
        });
      }

      const trackingPayload = trackData.tracking_data;
      const trackTrack = trackingPayload?.shipment_track?.[0];
      const currentStatus = trackTrack?.current_status || shipmentDoc?.shipmentStatus || 'In Transit';

      if (shipmentDoc) {
        await db.collection('shipments').doc(shipmentDoc.id).update({
          shipmentStatus: currentStatus,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        if (shipmentDoc.internalOrderId) {
          await db.collection('orders').doc(shipmentDoc.internalOrderId).update({
            shippingStatus: currentStatus,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });
        }
      }

      return res.status(200).json({
        success: true,
        awb: activeAwb,
        status: currentStatus,
        trackingData: trackData,
      });
    } catch (error) {
      console.error('Shipment track error:', error);
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to track shipment',
      });
    }
  });
});

/**
 * =========================================================================
 * 10. SHIPROCKET INCOMING WEBHOOK LISTENER (logisticsEvents)
 * =========================================================================
 */
exports.logisticsEvents = webhookWithSecret.https.onRequest((req, res) => {
  cors(req, res, async () => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method Not Allowed' });
    }

    try {
      // Validate x-api-key header using constant-time comparison against Secret Manager
      const configuredSecret = await getShiprocketWebhookSecret();
      if (configuredSecret) {
        const incomingKey = req.headers['x-api-key'] || req.headers['authorization'];
        const isValid = 
          timingSafeCompare(incomingKey, configuredSecret) ||
          timingSafeCompare(incomingKey, `Bearer ${configuredSecret}`);

        if (!isValid) {
          console.warn('logisticsEvents rejected: Invalid or missing x-api-key header');
          return res.status(401).json({ error: 'Unauthorized: Invalid x-api-key header' });
        }
      }

      const payload = req.body;
      if (!payload || typeof payload !== 'object') {
        return res.status(400).json({ error: 'Invalid JSON payload' });
      }

      const awb = payload.awb || payload.awb_code;
      const shipmentId = payload.shipment_id;
      const currentStatusRaw = payload.current_status || payload.status;

      if (!awb && !shipmentId) {
        return res.status(400).json({ error: 'Missing AWB or shipment_id in webhook' });
      }

      // Map Shiprocket raw status to approved customer-facing status
      let mappedStatus = 'In Transit';
      const rawLower = (currentStatusRaw || '').toLowerCase();

      if (rawLower.includes('booked') || rawLower.includes('new') || rawLower.includes('manifest')) {
        mappedStatus = 'Shipment Booked';
      } else if (rawLower.includes('pickup scheduled') || rawLower.includes('pickup queued')) {
        mappedStatus = 'Pickup Scheduled';
      } else if (rawLower.includes('picked up') || rawLower.includes('pickup done')) {
        mappedStatus = 'Picked Up';
      } else if (rawLower.includes('out for delivery')) {
        mappedStatus = 'Out for Delivery';
      } else if (rawLower.includes('delivered')) {
        mappedStatus = 'Delivered';
      } else if (rawLower.includes('undelivered')) {
        mappedStatus = 'Undelivered';
      } else if (rawLower.includes('rto')) {
        mappedStatus = 'RTO';
      } else if (rawLower.includes('cancel')) {
        mappedStatus = 'Cancelled';
      }

      let q = db.collection('shipments').limit(1);
      if (awb) {
        q = q.where('awbCode', '==', String(awb).trim());
      } else if (shipmentId) {
        q = q.where('shiprocketShipmentId', '==', shipmentId);
      }

      const snap = await q.get();
      if (!snap.empty) {
        const shipDoc = snap.docs[0];
        const shipData = shipDoc.data();

        const scanActivity = payload.scans?.[0]?.activity || payload.activity || `Status update: ${mappedStatus}`;
        const scanLocation = payload.scans?.[0]?.location || payload.location || 'In Transit Hub';
        const scanDate = payload.scans?.[0]?.date || payload.current_timestamp || new Date().toISOString();

        // Deduplication: Avoid recording redundant identical status & activity scans
        const isDuplicateScan = (shipData.history || []).some(
          (h) => h.status === mappedStatus && h.activity === scanActivity
        );

        const updateData = {
          shipmentStatus: mappedStatus,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        };

        if (payload.etd || payload.expected_date) {
          updateData.estimatedDeliveryDate = payload.etd || payload.expected_date;
        }

        if (!isDuplicateScan) {
          updateData.history = admin.firestore.FieldValue.arrayUnion({
            date: scanDate,
            status: mappedStatus,
            activity: scanActivity,
            location: scanLocation,
          });
        }

        await shipDoc.ref.update(updateData);

        // Update order shipping status ONLY (Strict Rule: NEVER touch paymentStatus)
        if (shipData.internalOrderId) {
          const orderUpdates = {
            shippingStatus: mappedStatus,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          };
          if (payload.etd || payload.expected_date) {
            orderUpdates.estimatedDeliveryDate = payload.etd || payload.expected_date;
          }
          if (mappedStatus === 'Delivered') {
            orderUpdates.status = 'Completed';
            orderUpdates.deliveredAt = new Date().toISOString();
          }
          await db.collection('orders').doc(shipData.internalOrderId).update(orderUpdates);
        }
      }

      return res.status(200).json({ status: 'success', processed: true });
    } catch (error) {
      console.error('Webhook error in logisticsEvents:', error);
      return res.status(500).json({ error: error.message || 'Webhook processing failed' });
    }
  });
});

// Backward-compatible alias for existing configurations
exports.shiprocketWebhook = exports.logisticsEvents;

/**
 * =========================================================================
 * 9. PRODUCT META TAGS & OPEN GRAPH SSR FOR META ADS & SOCIAL CRAWLERS
 * =========================================================================
 * Serves optimized Open Graph, Twitter Cards, and JSON-LD structured data
 * to Meta Ads crawlers (Facebook, Instagram, WhatsApp, Twitter, Googlebot).
 * For regular human visitors, smoothly lands them on the dedicated product route.
 */
exports.productMetaServer = functions.https.onRequest((req, res) => {
  cors(req, res, async () => {
    try {
      // Extract slug from URL path (e.g. /product/goldmedal-3-x-1-spike-guard or /p/abc)
      const pathParts = req.path.split('/').filter(Boolean);
      const slugOrId = pathParts.length > 1 ? pathParts[1] : (req.query.slug || req.query.id);

      if (!slugOrId) {
        return res.redirect(301, '/shop');
      }

      const cleanSlug = String(slugOrId).trim().toLowerCase();

      // Query Firestore for product by slug or id
      let product = null;
      const snap = await db.collection('products').where('slug', '==', cleanSlug).limit(1).get();
      if (!snap.empty) {
        product = { id: snap.docs[0].id, ...snap.docs[0].data() };
      } else {
        // Fallback by ID
        const directDoc = await db.collection('products').doc(cleanSlug).get();
        if (directDoc.exists) {
          product = { id: directDoc.id, ...directDoc.data() };
        }
      }

      const userAgent = (req.get('user-agent') || '').toLowerCase();
      const isCrawler =
        userAgent.includes('facebookexternalhit') ||
        userAgent.includes('facebot') ||
        userAgent.includes('whatsapp') ||
        userAgent.includes('twitterbot') ||
        userAgent.includes('instagram') ||
        userAgent.includes('linkedinbot') ||
        userAgent.includes('telegrambot') ||
        userAgent.includes('pinterest') ||
        userAgent.includes('googlebot') ||
        userAgent.includes('bingbot');

      // If product not found OR hidden/OFF from customer website
      const prodStatusLower = product ? String(product.status || '').trim().toLowerCase() : '';
      const isHiddenFromStore =
        !product ||
        prodStatusLower === 'inactive' ||
        prodStatusLower === 'draft' ||
        (product.isActive === false && prodStatusLower !== 'out_of_stock');

      if (isHiddenFromStore) {
        if (isCrawler || product) {
          return res.status(404).send(`
            <!DOCTYPE html>
            <html>
            <head>
              <meta name="robots" content="noindex, nofollow">
              <title>${product ? 'Product Unavailable' : 'Product Not Found'} | Atharv Electrical</title>
            </head>
            <body style="font-family: system-ui, sans-serif; padding: 32px; text-align: center;">
              <h1>${product ? 'This product is currently unavailable.' : 'Product Not Found'}</h1>
              <p>Visit <a href="https://atharvelectrical.com/shop">Atharv Electrical</a></p>
            </body>
            </html>
          `);
        }
        return res.redirect(302, '/shop');
      }

      const title = `${product.name} | Atharv Electrical Chakan`;
      const description = (product.shortDescription || product.description || `Buy genuine ${product.name} at Atharv Electrical Chakan. Best price and manufacturer warranty.`).replace(/"/g, '&quot;');
      const image = product.mainImage || (product.images && product.images[0]) || 'https://atharvelectrical.com/assets/images/hero_fan_bldc_1790620359971.webp';
      const canonicalUrl = `https://atharvelectrical.com/product/${product.slug || product.id}`;
      const price = Number(product.sellingPrice || product.price || product.mrp || 0);
      const inStock = (product.stock || 0) > 0;

      const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${title}</title>
  <meta name="description" content="${description}">
  <link rel="canonical" href="${canonicalUrl}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">

  <!-- Open Graph / Meta Ads / WhatsApp / Facebook -->
  <meta property="og:type" content="product">
  <meta property="og:site_name" content="Atharv Electrical">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:image" content="${image}">
  <meta property="og:image:alt" content="${product.name}">
  <meta property="og:url" content="${canonicalUrl}">
  <meta property="product:price:amount" content="${price}">
  <meta property="product:price:currency" content="INR">
  <meta property="product:availability" content="${inStock ? 'in stock' : 'out of stock'}">
  <meta property="product:condition" content="new">
  <meta property="product:retailer_item_id" content="${product.sku || product.id}">

  <!-- Twitter Card -->
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${title}">
  <meta name="twitter:description" content="${description}">
  <meta name="twitter:image" content="${image}">

  <!-- JSON-LD Product Schema for Google Search & Meta -->
  <script type="application/ld+json">
  {
    "@context": "https://schema.org/",
    "@type": "Product",
    "name": "${product.name.replace(/"/g, '\\"')}",
    "image": ["${image}"],
    "description": "${description.replace(/"/g, '\\"')}",
    "sku": "${product.sku || product.id}",
    "brand": {
      "@type": "Brand",
      "name": "${product.brand || 'Atharv Electrical'}"
    },
    "offers": {
      "@type": "Offer",
      "url": "${canonicalUrl}",
      "priceCurrency": "INR",
      "price": "${price}",
      "availability": "${inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock'}",
      "itemCondition": "https://schema.org/NewCondition",
      "seller": {
        "@type": "Organization",
        "name": "Atharv Electrical"
      }
    }
  }
  </script>

  <!-- Instant Browser Redirect to Client SPA Route for Humans -->
  <script>
    if (!window.navigator.userAgent.match(/facebookexternalhit|whatsapp|facebot|twitterbot|pinterest|googlebot|bingbot/i)) {
      window.location.replace("${canonicalUrl}");
    }
  </script>
</head>
<body style="font-family: system-ui, -apple-system, sans-serif; padding: 20px; text-align: center; color: #171717;">
  <h1>${product.name}</h1>
  <p>${description}</p>
  <img src="${image}" alt="${product.name}" style="max-width: 320px; height: auto; border-radius: 12px; margin: 16px 0;" />
  <p style="font-size: 20px; font-weight: bold; color: #FF6A00;">₹${price.toLocaleString('en-IN')}</p>
  <p><a href="${canonicalUrl}" style="display: inline-block; padding: 10px 20px; background: #FF6A00; color: #fff; text-decoration: none; border-radius: 8px; font-weight: bold;">View Product on Atharv Electrical</a></p>
</body>
</html>`;

      res.set('Cache-Control', 'public, max-age=1800, s-maxage=3600');
      return res.status(200).send(html);
    } catch (err) {
      console.error('Error in productMetaServer:', err);
      return res.redirect(302, '/shop');
    }
  });
});

/**
 * =========================================================================
 * 7. ADMIN ORDER NOTIFICATION TRIGGERS & AUTHORIZED TEST PUSH
 * =========================================================================
 */

exports.onOrderConfirmedNotifyAdmin = functions.firestore
  .document('orders/{orderId}')
  .onWrite(async (change, context) => {
    const orderId = context.params.orderId;
    if (!change.after.exists) return null;

    const beforeData = change.before.exists ? change.before.data() : null;
    const afterData = change.after.data();

    const wasEligible = beforeData ? isOrderConfirmedAndPaidServer(beforeData) : false;
    const isNowEligible = isOrderConfirmedAndPaidServer(afterData);

    // Trigger ONLY on fresh transition to confirmed/paid state; ignore updates to already-confirmed orders or failed/pending states
    if (wasEligible || !isNowEligible) {
      return null;
    }

    // Prevent historical/backfill notifications if an old order (>24h) is newly inserted
    if (!beforeData && afterData.createdAt) {
      const createdMs = new Date(afterData.createdAt).getTime();
      if (!isNaN(createdMs) && Date.now() - createdMs > 24 * 60 * 60 * 1000) {
        return null;
      }
    }

    try {
      await dispatchConfirmedOrderNotifications(orderId, afterData, 'firestoreOrderTrigger');
    } catch (err) {
      console.error(`onOrderConfirmedNotifyAdmin error for ${orderId}:`, err);
    }
    return null;
  });

exports.onAdminNotificationCreated = functions.firestore
  .document('notifications/{notifId}')
  .onCreate(async (snap, context) => {
    const notifId = context.params.notifId;
    const notifData = snap.data() || {};

    // Confirmed order pushes are dispatched atomically by dispatchConfirmedOrderNotifications
    if (String(notifId).startsWith('order_confirmed_')) {
      return null;
    }

    // Ignore historical notifications (>24h old)
    if (notifData.timestamp) {
      const tsMs = new Date(notifData.timestamp).getTime();
      if (!isNaN(tsMs) && Date.now() - tsMs > 24 * 60 * 60 * 1000) {
        return null;
      }
    }

    const lockRef = db.collection('notification_push_events').doc(String(notifId));
    const claimed = await db.runTransaction(async (tx) => {
      const existing = await tx.get(lockRef);
      if (existing.exists) return false;
      tx.set(lockRef, {
        notifId: String(notifId),
        type: String(notifData.type || 'alert'),
        claimedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      return true;
    });

    if (!claimed) return null;

    let clickUrl = '/admin/notifications';
    if (notifData.relatedType === 'order' && notifData.relatedId) {
      if (notifData.type === 'order_cancelled' || notifData.type === 'refund_requested') {
        clickUrl = '/admin/cancellations';
      } else {
        clickUrl = `/admin/orders?orderId=${encodeURIComponent(String(notifData.relatedId))}`;
      }
    } else if (notifData.relatedType === 'product' || notifData.type === 'low_stock' || notifData.type === 'out_of_stock') {
      clickUrl = '/admin/inventory';
    } else if (notifData.relatedType === 'customer') {
      clickUrl = '/admin/crm';
    }

    try {
      const pushSummary = await sendPushToAdminDevices({
        title: String(notifData.title || 'New Business Alert'),
        body: String(notifData.description || 'Check Business Notification Centre for details.'),
        notifId: String(notifId),
        orderId: notifData.relatedType === 'order' ? String(notifData.relatedId || '') : '',
        orderNumber: String(notifData.orderNumber || ''),
        amount: notifData.amount ? String(notifData.amount) : '',
        timestamp: String(notifData.timestamp || new Date().toISOString()),
        clickUrl,
        tag: `ae-notif-${notifId}`,
        icon: '/assets/images/hero_fan_bldc_1790620359971.webp',
        badge: '/assets/images/hero_fan_bldc_1790620359971.webp',
      });
      await lockRef.update({ ...pushSummary, completedAt: admin.firestore.FieldValue.serverTimestamp() });
    } catch (err) {
      console.warn(`onAdminNotificationCreated push note for ${notifId}:`, err.message);
    }

    return null;
  });

exports.sendAdminTestPushNotification = functions.https.onRequest((req, res) => {
  cors(req, res, async () => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method Not Allowed' });
    }

    try {
      await verifyAdminAuth(req);
      const { deviceId } = req.body || {};
      const nowIso = new Date().toISOString();
      const testOrderNumber = 'TEST-ALERT';

      const result = await sendPushToAdminDevices(
        {
          title: 'New Order Received! (Admin Test)',
          body: `Order #${testOrderNumber} – ₹5,200`,
          orderId: '',
          orderNumber: testOrderNumber,
          amount: '5200',
          amountFormatted: '₹5,200',
          timestamp: nowIso,
          clickUrl: '/admin/orders',
          tag: `ae-admin-test-${Date.now()}`,
          icon: '/assets/images/hero_fan_bldc_1790620359971.webp',
          badge: '/assets/images/hero_fan_bldc_1790620359971.webp',
          isTest: 'true',
        },
        { targetDeviceId: deviceId }
      );

      return res.status(200).json({
        success: true,
        ...result,
        message:
          result.totalTargets === 0
            ? 'No active Admin device tokens registered yet.'
            : `Test notification sent to ${result.sentCount}/${result.totalTargets} registered Admin device(s).`,
      });
    } catch (err) {
      const status = err.status || (String(err.message || '').includes('Unauthorized') ? 401 : 500);
      return res.status(status).json({ error: err.message || 'Failed to send test push notification' });
    }
  });
});
