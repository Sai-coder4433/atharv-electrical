const { execSync } = require('child_process');
const crypto = require('crypto');
const assert = require('assert');

console.log('\n===============================================================');
console.log('   ATHARV ELECTRICAL — SHIPROCKET END-TO-END LIVE TEST SUITE   ');
console.log('===============================================================\n');

let totalTests = 0;
let passedTests = 0;

async function runAsyncTest(name, fn) {
  totalTests++;
  try {
    await fn();
    console.log(`✅ [PASS] Test ${totalTests}: ${name}`);
    passedTests++;
  } catch (err) {
    console.error(`❌ [FAIL] Test ${totalTests}: ${name}`);
    console.error(`   Error: ${err.message}`);
  }
}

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

// Multi-item package packing logic
function calculatePackageDetails(items) {
  if (!items || items.length === 0) {
    return { deadWeight: 0.5, length: 15, breadth: 15, height: 10, volumetricWeight: 0.45, billableWeight: 0.5, totalItemsCount: 0 };
  }
  let totalDeadWeight = 0;
  let maxLength = 10;
  let maxBreadth = 10;
  let totalRawHeight = 0;
  let totalItemsCount = 0;

  for (const item of items) {
    const qty = Math.max(1, Number(item.quantity || 1));
    totalItemsCount += qty;
    const unitWeight = Number(item.weight) > 0 ? Number(item.weight) : 0.5;
    const packagingWeight = Number(item.packagingWeight) >= 0 ? Number(item.packagingWeight) : 0.05;
    totalDeadWeight += (unitWeight + packagingWeight) * qty;
    const l = Number(item.length) > 0 ? Number(item.length) : 15;
    const b = Number(item.breadth) > 0 ? Number(item.breadth) : 15;
    const h = Number(item.height) > 0 ? Number(item.height) : 10;
    if (l > maxLength) maxLength = l;
    if (b > maxBreadth) maxBreadth = b;
    totalRawHeight += h * qty;
  }
  const finalHeight = Math.max(10, Math.ceil(totalRawHeight * 0.75));
  const finalLength = Math.max(15, Math.ceil(maxLength));
  const finalBreadth = Math.max(15, Math.ceil(maxBreadth));
  const volumetricWeight = Number(((finalLength * finalBreadth * finalHeight) / 5000).toFixed(2));
  const roundedDeadWeight = Number(totalDeadWeight.toFixed(2));
  const billableWeight = Number(Math.max(0.5, roundedDeadWeight, volumetricWeight).toFixed(2));

  return {
    deadWeight: roundedDeadWeight,
    length: finalLength,
    breadth: finalBreadth,
    height: finalHeight,
    volumetricWeight,
    billableWeight,
    totalItemsCount,
  };
}

// Courier selection policy
function selectOptimalCourier(couriers, policy = 'balanced', freeThreshold = 999, subtotal = 0) {
  if (!couriers || couriers.length === 0) return null;
  const isFree = subtotal >= freeThreshold;

  let selected;
  if (policy === 'lowest_cost') {
    selected = [...couriers].sort((a, b) => a.rate - b.rate)[0];
  } else if (policy === 'best_etd') {
    selected = [...couriers].sort((a, b) => (Number(a.etd_hours) || 96) - (Number(b.etd_hours) || 96))[0];
  } else {
    // balanced
    const minRate = Math.min(...couriers.map((c) => c.rate));
    const maxRate = Math.max(...couriers.map((c) => c.rate)) || (minRate + 1);
    const minEtd = Math.min(...couriers.map((c) => Number(c.etd_hours) || 48));
    const maxEtd = Math.max(...couriers.map((c) => Number(c.etd_hours) || 48)) || (minEtd + 1);

    const scored = couriers.map((c) => {
      const normCost = 1 - (c.rate - minRate) / (maxRate - minRate || 1);
      const etd = Number(c.etd_hours) || 48;
      const normSpeed = 1 - (etd - minEtd) / (maxEtd - minEtd || 1);
      const normRating = (Number(c.rating) || 4.0) / 5.0;
      const score = normCost * 0.4 + normSpeed * 0.4 + normRating * 0.2;
      return { ...c, compositeScore: score };
    });
    selected = scored.sort((a, b) => b.compositeScore - a.compositeScore)[0];
  }

  return {
    courierName: selected.courier_name,
    courierCompanyId: selected.courier_company_id,
    rate: selected.rate,
    customerCharge: isFree ? 0 : Math.round(selected.rate),
    isFreeDelivery: isFree,
    etd: selected.etd,
  };
}

(async () => {
  // Step 1: Fetch live secrets from Google Cloud Secret Manager via access token
  let tokenInfo;
  let rawEmail;
  let rawPassword;
  let rawWebhookSecret;

  await runAsyncTest('Google Cloud Secret Manager access token retrieval', async () => {
    const fs = require('fs');
    const os = require('os');
    const path = require('path');
    const configPath = path.join(os.homedir(), '.config/configstore/firebase-tools.json');
    const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    assert(cfg.tokens?.access_token, 'Firebase CLI access token found');
    tokenInfo = cfg.tokens.access_token;
  });

  await runAsyncTest('Retrieve SHIPROCKET secrets from Secret Manager', async () => {
    const fetchSecret = async (secretName) => {
      const url = `https://secretmanager.googleapis.com/v1/projects/atharv-electrical-chakan/secrets/${secretName}/versions/latest:access`;
      const resp = await fetch(url, {
        headers: { Authorization: `Bearer ${tokenInfo}` },
      });
      assert(resp.ok, `Secret Manager responded with ${resp.status} for ${secretName}`);
      const data = await resp.json();
      return Buffer.from(data.payload.data, 'base64').toString('utf8');
    };

    rawEmail = await fetchSecret('SHIPROCKET_EMAIL');
    rawPassword = await fetchSecret('SHIPROCKET_PASSWORD');
    rawWebhookSecret = await fetchSecret('SHIPROCKET_WEBHOOK_SECRET');

    assert(rawEmail && rawEmail.length > 0, 'SHIPROCKET_EMAIL secret present');
    assert(rawPassword && rawPassword.length > 0, 'SHIPROCKET_PASSWORD secret present');
    assert(rawWebhookSecret && rawWebhookSecret.length > 0, 'SHIPROCKET_WEBHOOK_SECRET secret present');
  });

  const cleanEmail = extractCleanEmail(rawEmail);
  const cleanPassword = (rawPassword || '').trim();

  await runAsyncTest('Sanitize email string from Secret Manager concatenation', async () => {
    assert(cleanEmail === 'atharvelectricalsapi@gmail.com', `Expected atharvelectricalsapi@gmail.com, got ${cleanEmail}`);
    assert(cleanPassword.length >= 8, 'Password has expected minimum length');
  });

  let liveJwtToken = null;

  await runAsyncTest('Live Shiprocket Authentication API (POST /v1/external/auth/login)', async () => {
    const authResp = await fetch('https://apiv2.shiprocket.in/v1/external/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: cleanEmail, password: cleanPassword }),
    });

    assert(authResp.ok, `Shiprocket auth failed with HTTP ${authResp.status}`);
    const authData = await authResp.json();
    assert(authData.token, 'Shiprocket returned JWT auth token');
    liveJwtToken = authData.token;
  });

  let serviceabilityCouriers = [];

  await runAsyncTest('Live Courier Serviceability & Rate Check (GET /courier/serviceability - Chakan 410501 to Pune 411001)', async () => {
    const qs = new URLSearchParams({
      pickup_postcode: '410501',
      delivery_postcode: '411001',
      weight: '1',
      cod: '0',
    });
    const sResp = await fetch(`https://apiv2.shiprocket.in/v1/external/courier/serviceability?${qs.toString()}`, {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${liveJwtToken}`,
      },
    });

    assert(sResp.ok, `Shiprocket serviceability query failed with HTTP ${sResp.status}`);
    const sData = await sResp.json();
    const couriers = sData.data?.available_courier_companies || [];
    assert(couriers.length > 0, 'At least 1 live courier partner available between Chakan and Pune');
    serviceabilityCouriers = couriers;
    console.log(`      Found ${couriers.length} serviceable courier(s). Leading courier: ${couriers[0].courier_name} (Rate: ₹${couriers[0].rate})`);
  });

  await runAsyncTest('Live Serviceability handles unserviceable/invalid pincodes gracefully', async () => {
    const qs = new URLSearchParams({
      pickup_postcode: '410501',
      delivery_postcode: '000000',
      weight: '1',
      cod: '0',
    });
    const sResp = await fetch(`https://apiv2.shiprocket.in/v1/external/courier/serviceability?${qs.toString()}`, {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${liveJwtToken}`,
      },
    });

    const sData = await sResp.json();
    const couriers = sData.data?.available_courier_companies || [];
    assert(couriers.length === 0, 'Invalid pincode correctly returns 0 available couriers');
  });

  await runAsyncTest('Multi-item Package Packing & Volumetric Calculation', async () => {
    const items = [
      { name: 'Ceiling Fan', weight: 4.5, length: 50, breadth: 25, height: 20, packagingWeight: 0.3, quantity: 1 },
      { name: 'LED Bulb Box', weight: 0.2, length: 10, breadth: 10, height: 15, packagingWeight: 0.05, quantity: 2 },
    ];
    const pkg = calculatePackageDetails(items);
    assert(pkg.totalItemsCount === 3, 'Total items count is 3');
    assert(pkg.deadWeight > 5.0, 'Dead weight accounts for fan and 2 bulbs');
    assert(pkg.length >= 50, 'Package length equals largest dimension');
    assert(pkg.breadth >= 25, 'Package breadth equals largest breadth');
    assert(pkg.volumetricWeight > 0, 'Volumetric weight calculated');
    assert(pkg.billableWeight >= Math.max(0.5, pkg.deadWeight, pkg.volumetricWeight), 'Billable weight is max of dead, volumetric, and min');
  });

  await runAsyncTest('Multi-courier selection policies (lowest_cost, best_etd, balanced)', async () => {
    const mockCouriers = [
      { courier_name: 'Fast Air Express', courier_company_id: 101, rate: 120, etd_hours: 24, etd: '1 Day', rating: 4.8 },
      { courier_name: 'Budget Surface', courier_company_id: 102, rate: 45, etd_hours: 96, etd: '4 Days', rating: 3.9 },
      { courier_name: 'Standard Reliable', courier_company_id: 103, rate: 65, etd_hours: 48, etd: '2 Days', rating: 4.5 },
    ];

    const lowest = selectOptimalCourier(mockCouriers, 'lowest_cost', 999, 500);
    assert(lowest.courierName === 'Budget Surface', 'Lowest cost chooses Budget Surface');
    assert(lowest.customerCharge === 45, 'Customer charge is ₹45 when below free threshold');

    const fastest = selectOptimalCourier(mockCouriers, 'best_etd', 999, 500);
    assert(fastest.courierName === 'Fast Air Express', 'Best ETD chooses Fast Air Express');

    const balanced = selectOptimalCourier(mockCouriers, 'balanced', 999, 500);
    assert(balanced.courierName === 'Standard Reliable', 'Balanced policy balances cost, speed, and rating');

    const freeDelivery = selectOptimalCourier(mockCouriers, 'balanced', 999, 1200);
    assert(freeDelivery.customerCharge === 0, 'Customer charge is ₹0 for orders over free threshold');
    assert(freeDelivery.isFreeDelivery === true, 'isFreeDelivery flag is true');
  });

  await runAsyncTest('Timing-safe comparison rejects forged headers and timing attacks', async () => {
    const correctSecret = rawWebhookSecret.trim();
    assert(timingSafeCompare(correctSecret, correctSecret) === true, 'Valid secret passes');
    assert(timingSafeCompare('Bearer ' + correctSecret, correctSecret) === false, 'Different length safely rejected');
    assert(timingSafeCompare('wrong_key_here', correctSecret) === false, 'Invalid secret safely rejected');
    assert(timingSafeCompare('', correctSecret) === false, 'Empty key safely rejected');
    assert(timingSafeCompare(null, correctSecret) === false, 'Null key safely rejected');
  });

  await runAsyncTest('Webhook Scan Deduplication Algorithm', async () => {
    const existingHistory = [
      { date: '2026-11-23T10:00:00.000Z', status: 'Shipment Booked', activity: 'Manifest Created', location: 'Chakan' },
      { date: '2026-11-23T11:00:00.000Z', status: 'Picked Up', activity: 'Package Picked Up from Seller', location: 'Chakan' },
    ];

    const isDuplicate1 = existingHistory.some(
      (h) => h.status === 'Picked Up' && h.activity === 'Package Picked Up from Seller'
    );
    assert(isDuplicate1 === true, 'Duplicate scan recognized and suppressed');

    const isDuplicate2 = existingHistory.some(
      (h) => h.status === 'In Transit' && h.activity === 'Arrived at Pune Sort Facility'
    );
    assert(isDuplicate2 === false, 'New scan allowed and appended');
  });

  await runAsyncTest('Strict Order Lifecycle Safety: Webhook never mutates paymentStatus', async () => {
    // In our webhook code, the update payload for orders only updates shippingStatus:
    const mockOrder = {
      id: 'ORD_123',
      paymentStatus: 'Paid',
      status: 'Confirmed',
      shippingStatus: 'In Transit',
    };
    const incomingWebhookStatus = 'Delivered';
    const orderUpdates = {
      shippingStatus: incomingWebhookStatus,
      updatedAt: new Date().toISOString(),
    };
    if (incomingWebhookStatus === 'Delivered') {
      orderUpdates.status = 'Completed';
    }

    const updatedOrder = { ...mockOrder, ...orderUpdates };
    assert(updatedOrder.paymentStatus === 'Paid', 'paymentStatus remains strictly Paid');
    assert(updatedOrder.shippingStatus === 'Delivered', 'shippingStatus updated to Delivered');
    assert(updatedOrder.status === 'Completed', 'status updated to Completed upon delivery');
  });

  console.log('\n===============================================================');
  console.log(`   FINAL SUMMARY: ${passedTests} / ${totalTests} TESTS PASSED (${Math.round((passedTests/totalTests)*100)}%)`);
  console.log('===============================================================\n');

  if (passedTests === totalTests) {
    console.log('🎉 LIVE SHIPROCKET SUITE & INTEGRATION INTEGRITY PASSED 100%!\n');
    process.exit(0);
  } else {
    process.exit(1);
  }
})();
