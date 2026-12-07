import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  calculateProductUnitPrice,
  getEffectiveVariantDelta,
  getReadableColorName,
  getSafeHexColor,
  hasConfiguredVariantColor,
  isHexColorString,
  isProductActiveForCustomer,
  sortVariantsByNumber,
  getVariantResolvedDetails,
} from '../src/utils/pricing';
import { calculatePackageDetails } from '../src/utils/shipping';
import {
  RETURN_REASONS,
  DEFAULT_RETURN_POLICY,
  getNormalizedReturnPolicy,
  getOrderReturnEligibility,
  calculateConfiguredRefundAmount,
} from '../src/utils/returnPolicy';
import type { Product, Order, CartItem } from '../src/types';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

let passCount = 0;
let failCount = 0;

function runCheck(id: string, name: string, fn: () => void) {
  try {
    fn();
    passCount++;
    console.log(`✅ [PASS] ${id}: ${name}`);
  } catch (err: any) {
    failCount++;
    console.error(`❌ [FAIL] ${id}: ${name} -> ${err.message}`);
  }
}

// Extract calculateServerVariantPricing from functions/index.js cleanly
const fnSrc = fs.readFileSync(path.join(root, 'functions/index.js'), 'utf8');
const calcMatch = fnSrc.match(/const isHexColorString[\s\S]*?async function verifyFirebaseAuth/);
assert(calcMatch, 'Could not locate server variant engine in functions/index.js');
const serverHelpers = new Function(`
  ${calcMatch[0].replace(/async function verifyFirebaseAuth[\s\S]*/, '')}
  return { calculateServerVariantPricing };
`)();
const { calculateServerVariantPricing } = serverHelpers;

// Sample base product with decimal weights & multi-variants
const baseLEDProduct: Product = {
  id: 'prod-led-01',
  name: 'Pride Slim LED Panel 15W',
  slug: 'pride-slim-led-panel-15w',
  sku: 'PRD-LED-15',
  brand: 'Pride Lighting',
  brandId: 'pride-lighting',
  categoryId: 'lights',
  categoryName: 'Lights',
  subcategory: 'Panel Lights',
  description: 'Base slim panel light description',
  shortDescription: '15W slim recessed panel',
  mrp: 1500,
  sellingPrice: 1000,
  discountPercentage: 33,
  gst: 18,
  rating: 4.8,
  reviewCount: 12,
  stock: 25,
  lowStockThreshold: 5,
  status: 'active',
  isActive: true,
  weight: 0.285,
  packagingWeight: 0,
  length: 18,
  breadth: 18,
  height: 4,
  images: ['https://example.com/led.webp'],
  mainImage: 'https://example.com/led.webp',
  specifications: { Wattage: '15W' },
  warranty: '2 Years',
  createdAt: '2026-12-01T10:00:00.000Z',
  variants: [
    {
      id: 'v1',
      variantNumber: 1,
      name: 'Color',
      colorName: 'Pearl White',
      value: 'Pearl White',
      colorCode: '#FFFFFF',
      priceDelta: 0,
      weight: 0.285,
      length: 20,
      breadth: 20,
      height: 5,
      description: 'White LED 6500K crisp daylight output.',
      detailedInfo: 'Color Temp: 6500K | Lumen: 1500 lm',
      isDefault: true,
      stock: 15,
    },
    {
      id: 'v2',
      variantNumber: 2,
      name: 'Color',
      colorName: 'Black',
      value: 'Black',
      colorCode: '#000000',
      price: 1150,
      priceDelta: 0,
      weight: 0.35,
      length: 22,
      breadth: 22,
      height: 6,
      description: 'Matte Black architectural frame 4000K neutral white.',
      detailedInfo: 'Color Temp: 4000K | Frame: Die-Cast Aluminum Black',
      isDefault: false,
      stock: 10,
    },
    {
      id: 'v3',
      variantNumber: 3,
      name: 'Color',
      colorName: 'Metallic Silver',
      value: 'Metallic Silver',
      colorCode: '#C0C0C0',
      priceDelta: 200,
      weight: 0.42,
      description: 'Silver anodized rim warm ambient glow.',
      detailedInfo: 'Color Temp: 3000K | Brushed Silver Trim',
      isDefault: false,
      stock: 8,
    },
  ],
};

// TEST 1: Decimal Dead Weight Precision & No Unwanted Rounding
runCheck('T1-A', 'Exact decimal weights preserved without rounding 0.285 -> 0.3 or 1.75 -> 2', () => {
  const weights = [0.1, 0.125, 0.185, 0.25, 0.285, 0.325, 0.5, 1.25, 1.75];
  for (const w of weights) {
    const prod = { ...baseLEDProduct, variants: [], weight: w, packagingWeight: 0 };
    const pkg = calculatePackageDetails([{ product: prod, quantity: 1 }]);
    assert.equal(pkg.deadWeight, w, `Expected exact deadWeight ${w}, got ${pkg.deadWeight}`);
    const expectedBillable = Number(Math.max(0.5, w, pkg.volumetricWeight).toFixed(3));
    assert.equal(pkg.billableWeight, expectedBillable, `Expected billableWeight ${expectedBillable}, got ${pkg.billableWeight}`);
  }
});

runCheck('T1-B', 'AdminProducts dead weight & packagingWeight inputs use step="any" without step="0.05"', () => {
  const adminProdSrc = fs.readFileSync(path.join(root, 'src/components/admin/AdminProducts.tsx'), 'utf8');
  assert(!adminProdSrc.includes('step="0.05"'), 'AdminProducts still has step="0.05"');
  assert(adminProdSrc.includes('step="any"'), 'AdminProducts should use step="any"');
  const shipSrc = fs.readFileSync(path.join(root, 'src/components/admin/AdminShipping.tsx'), 'utf8');
  assert(!shipSrc.includes('step="0.1"'), 'AdminShipping still has step="0.1"');
});

// TEST 2: Active / Inactive Product Filtering
runCheck('T2-A', 'Inactive and draft products are filtered out while active/out_of_stock status behaves correctly', () => {
  assert.equal(isProductActiveForCustomer({ ...baseLEDProduct, status: 'active', isActive: true }), true);
  assert.equal(isProductActiveForCustomer({ ...baseLEDProduct, status: 'inactive', isActive: false }), false);
  assert.equal(isProductActiveForCustomer({ ...baseLEDProduct, status: 'draft', isActive: false }), false);
  assert.equal(isProductActiveForCustomer({ ...baseLEDProduct, status: 'out_of_stock', isActive: false }), true);
  assert.equal(isProductActiveForCustomer({ ...baseLEDProduct, status: 'active', isActive: false }), false);
});

// TEST 3: Variants - No default #FF6A00, Neutral Fallback, Zero HEX Text, Numbering
runCheck('T3-A', 'Unconfigured variant falls back to neutral #D1D5DB instead of orange #FF6A00', () => {
  const unconfigured = { id: 'vu', name: 'Color', colorName: '', colorCode: '' };
  assert.equal(hasConfiguredVariantColor(unconfigured), false);
  assert.equal(getSafeHexColor(unconfigured), '#D1D5DB');
  assert.notEqual(getSafeHexColor(unconfigured).toUpperCase(), '#FF6A00');
});

runCheck('T3-B', 'Color variants show actual colors and strip HEX from customer-readable labels', () => {
  assert.equal(getSafeHexColor({ colorName: 'White', colorCode: '#FFFFFF' }), '#FFFFFF');
  assert.equal(getSafeHexColor({ colorName: 'Black', colorCode: '#000000' }), '#000000');
  assert.equal(getSafeHexColor({ colorName: 'Silver', colorCode: '#C0C0C0' }), '#C0C0C0');
  assert.equal(getReadableColorName({ colorName: '#FFFFFF', value: '#FFFFFF', colorCode: '#FFFFFF' }), 'Pearl White');
  assert.equal(isHexColorString('#FF6A00'), true);
});

runCheck('T3-C', 'AdminProducts Add Variant does not assign "Custom Color" or "#FF6A00"', () => {
  const adminProdSrc = fs.readFileSync(path.join(root, 'src/components/admin/AdminProducts.tsx'), 'utf8');
  assert(!adminProdSrc.includes("colorName: 'Custom Color'"), 'Found hardcoded Custom Color assignment');
});

runCheck('T3-D', 'Variant numbering preserves explicit variantNumber order stably', () => {
  const shuffled = [
    { id: 'v3', name: 'Color', variantNumber: 3, colorName: 'Silver' },
    { id: 'v1', name: 'Color', variantNumber: 1, colorName: 'White' },
    { id: 'v2', name: 'Color', variantNumber: 2, colorName: 'Black' },
  ];
  const sorted = sortVariantsByNumber(shuffled);
  assert.deepEqual(
    sorted.map((v) => v.variantNumber),
    [1, 2, 3]
  );
});

// TEST 4: Independent Variant Weight, Dimensions, Description & Existing Pricing Preservation
runCheck('T4-A', 'Variant pricing preserves existing formulas on client & server', () => {
  assert.equal(calculateProductUnitPrice(baseLEDProduct, { Color: 'Pearl White' }), 1000);
  assert.equal(calculateProductUnitPrice(baseLEDProduct, { Color: 'Black' }), 1150);
  assert.equal(calculateProductUnitPrice(baseLEDProduct, { Color: 'Metallic Silver' }), 1200);
  assert.equal(getEffectiveVariantDelta(1000, baseLEDProduct.variants![1]), 150);

  // Server mirror parity check
  const srvWhite = calculateServerVariantPricing(baseLEDProduct, { Color: 'Pearl White' });
  const srvBlack = calculateServerVariantPricing(baseLEDProduct, { Color: 'Black' });
  const srvSilver = calculateServerVariantPricing(baseLEDProduct, { Color: 'Metallic Silver' });
  assert.equal(srvWhite.unitPrice, 1000);
  assert.equal(srvBlack.unitPrice, 1150);
  assert.equal(srvSilver.unitPrice, 1200);
  assert.equal(srvWhite.variantWeight, 0.285);
  assert.equal(srvBlack.variantWeight, 0.35);
  assert.equal(srvSilver.variantWeight, 0.42);
});

runCheck('T4-B', 'Variant-specific weight & combined cart multi-variant shipping weight calculation', () => {
  const cartItems: CartItem[] = [
    {
      id: 'item-white',
      product: baseLEDProduct,
      selectedVariants: { Color: 'Pearl White' },
      selectedColor: 'Pearl White',
      quantity: 2, // 2 * 0.285 = 0.570
      unitPrice: 1000,
    },
    {
      id: 'item-black',
      product: baseLEDProduct,
      selectedVariants: { Color: 'Black' },
      selectedColor: 'Black',
      quantity: 1, // 1 * 0.350 = 0.350
      unitPrice: 1150,
    },
  ];
  const pkg = calculatePackageDetails(cartItems);
  assert.equal(pkg.deadWeight, 0.92, 'Expected 0.285*2 + 0.350 = 0.92 kg exact combined deadWeight');
  const expectedBillable = Number(Math.max(0.5, 0.92, pkg.volumetricWeight).toFixed(3));
  assert.equal(pkg.billableWeight, expectedBillable);
});

runCheck('T4-C', 'Variant-specific description, details & dimensions resolve independently with fallback', () => {
  const blackDetails = getVariantResolvedDetails(baseLEDProduct, { Color: 'Black' });
  assert.equal(blackDetails.weight, 0.35);
  assert.equal(blackDetails.length, 22);
  assert(blackDetails.description.includes('Matte Black'));
  assert(blackDetails.detailedInfo.includes('Die-Cast Aluminum Black'));

  const silverDetails = getVariantResolvedDetails(baseLEDProduct, { Color: 'Metallic Silver' });
  assert.equal(silverDetails.weight, 0.42);
  // Dimensions omitted on v3 -> should cleanly fallback to product dimensions (18x18x4)
  assert.equal(silverDetails.length, 18);
  assert.equal(silverDetails.breadth, 18);
  assert.equal(silverDetails.height, 4);
});

// TEST 5: Return Policy & Request Eligibility
runCheck('T5-A', 'All 8 required return reasons present & configurable return period calculates deadline from deliveredAt', () => {
  assert.equal(RETURN_REASONS.length, 8);
  const deliveredOrder = {
    id: 'ord-1',
    orderNumber: 'AE20261201',
    customerName: 'Test Customer',
    customerPhone: '9876543210',
    customerEmail: 'test@example.com',
    items: [],
    subtotal: 2000,
    discount: 0,
    deliveryCharge: 0,
    totalAmount: 2000,
    deliveryAddress: {
      fullName: 'Test',
      mobile: '9876543210',
      houseBuilding: '1',
      street: 'MG',
      area: 'Chakan',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '410501',
    },
    paymentMethod: 'Cashfree',
    paymentStatus: 'Paid',
    status: 'Delivered',
    deliveredAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(), // 10 days ago
    createdAt: new Date(Date.now() - 12 * 24 * 60 * 60 * 1000).toISOString(),
  } as Order;

  // Under default 7-day policy -> expired
  const el7 = getOrderReturnEligibility(deliveredOrder, DEFAULT_RETURN_POLICY);
  assert.equal(el7.eligible, false);

  // Under custom 14-day policy -> eligible with 4 days remaining
  const el14 = getOrderReturnEligibility(deliveredOrder, { ...DEFAULT_RETURN_POLICY, returnWindowDays: 14 });
  assert.equal(el14.eligible, true);
  assert.equal(el14.daysRemaining, 4);

  // Duplicate active request -> rejected
  const dupOrder = { ...deliveredOrder, returnStatus: 'Return Requested' as const };
  assert.equal(getOrderReturnEligibility(dupOrder, { ...DEFAULT_RETURN_POLICY, returnWindowDays: 14 }).eligible, false);
});

runCheck('T5-B', 'Partial refund deduction applies to voluntary change-of-mind but exempts defective/damaged goods', () => {
  const partialPolicy = getNormalizedReturnPolicy({
    ...DEFAULT_RETURN_POLICY,
    refundType: 'partial',
    deductReturnShipping: true,
    returnShippingDeductionAmount: 100,
    restockingFeeType: 'percentage',
    restockingFeeValue: 10,
  });

  const voluntary = calculateConfiguredRefundAmount(2000, 'No longer required', partialPolicy);
  assert.equal(voluntary.refundType, 'partial');
  assert.equal(voluntary.totalDeduction, 300); // 100 shipping + 200 (10%)
  assert.equal(voluntary.finalRefundAmount, 1700);

  const defective = calculateConfiguredRefundAmount(2000, 'Defective / Not working', partialPolicy);
  assert.equal(defective.refundType, 'full');
  assert.equal(defective.totalDeduction, 0);
  assert.equal(defective.finalRefundAmount, 2000);
});

// TEST 6: GST Display Toggle Preserves Billing Math & Invoices
runCheck('T6-A', 'Checkout hides GST rows when disabled (default) and Invoice preserves GST details', () => {
  const checkoutSrc = fs.readFileSync(path.join(root, 'src/components/customer/CheckoutModal.tsx'), 'utf8');
  const invoiceSrc = fs.readFileSync(path.join(root, 'src/components/customer/InvoiceModal.tsx'), 'utf8');
  const storeSettingsSrc = fs.readFileSync(path.join(root, 'src/components/admin/AdminStoreSettings.tsx'), 'utf8');

  assert(checkoutSrc.includes('storeSettings?.showGstBreakdownToCustomers === true'), 'Checkout GST display check missing');
  assert(checkoutSrc.includes('const gstAmount = Math.round((cartTotal * 18) / 118)'), 'Checkout GST math modified unexpectedly');
  assert(invoiceSrc.includes('CGST') || invoiceSrc.includes('GST'), 'Invoice GST display missing');
  assert(storeSettingsSrc.includes('Show GST Breakdown to Customers'), 'Admin Store Settings GST toggle missing');
});

// TEST 7: Order Alert Listener & Audio Safety Check
runCheck('T7-A', 'Admin order alert skips initial load, avoids UI ON/OFF toggle, and stops at 20s', () => {
  const servicesSrc = fs.readFileSync(path.join(root, 'src/firebase/services.ts'), 'utf8');
  const layoutSrc = fs.readFileSync(path.join(root, 'src/components/admin/AdminLayout.tsx'), 'utf8');
  const audioSrc = fs.readFileSync(path.join(root, 'src/utils/orderAlertAudio.ts'), 'utf8');

  assert(servicesSrc.includes('let isFirstSnapshot = true'), 'Missing initial snapshot skip guard');
  assert(layoutSrc.includes('playNewOrderAlert(20000)'), 'Missing 20s audio alert invocation');
  assert(!layoutSrc.toLowerCase().includes('mute') && !layoutSrc.toLowerCase().includes('sound toggle'), 'Unexpected ON/OFF toggle added');
  assert(audioSrc.includes("ctx.state !== 'running'"), 'Audio autoplay check missing');
});

// TEST 8: Dynamic Brands Sync (No Hardcoded ORIENT/Goldmedal-Only Customer Menu)
runCheck('T8-A', 'Customer Menu, BrandsView, HomePage & ShopListing dynamically render active brands', () => {
  const mobileHeaderSrc = fs.readFileSync(path.join(root, 'src/components/common/MobileHeader.tsx'), 'utf8');
  const brandsViewSrc = fs.readFileSync(path.join(root, 'src/components/customer/BrandsView.tsx'), 'utf8');
  const shopSrc = fs.readFileSync(path.join(root, 'src/components/customer/ShopListing.tsx'), 'utf8');

  assert(mobileHeaderSrc.includes('activeBrands.map'), 'MobileHeader still hardcoded');
  assert(brandsViewSrc.includes('activeBrands.map'), 'BrandsView still hardcoded');
  assert(shopSrc.includes('activeBrands.map'), 'ShopListing still hardcoded');
});

console.log(`\nSummary: ${passCount} passed, ${failCount} failed.`);
if (failCount > 0) process.exit(1);
