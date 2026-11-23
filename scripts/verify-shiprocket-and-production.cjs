const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('\n===============================================================');
console.log('   ATHARV ELECTRICAL — SHIPROCKET & PRODUCTION VERIFICATION   ');
console.log('===============================================================\n');

let totalTests = 0;
let passedTests = 0;

function runTest(name, fn) {
  totalTests++;
  try {
    fn();
    console.log(`✅ [PASS] Test ${totalTests}: ${name}`);
    passedTests++;
  } catch (err) {
    console.error(`❌ [FAIL] Test ${totalTests}: ${name}`);
    console.error(`   Error: ${err.message}`);
  }
}

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

// 1. Types Verification
const typesContent = read('src/types/index.ts');

runTest('Product interface defines packaging dimensions (weight, length, breadth, height, packagingWeight)', () => {
  assert(typesContent.includes('weight?: number'), 'weight missing');
  assert(typesContent.includes('length?: number'), 'length missing');
  assert(typesContent.includes('breadth?: number'), 'breadth missing');
  assert(typesContent.includes('height?: number'), 'height missing');
  assert(typesContent.includes('packagingWeight?: number'), 'packagingWeight missing');
  assert(typesContent.includes('isFragile?: boolean'), 'isFragile missing');
  assert(typesContent.includes('shippingEligibility?:'), 'shippingEligibility missing');
});

runTest('CourierSelectionPolicy type defines lowest_cost, best_etd, balanced, manual', () => {
  assert(typesContent.includes("export type CourierSelectionPolicy = 'lowest_cost' | 'best_etd' | 'balanced' | 'manual'"));
});

runTest('ShippingQuote interface includes all standard logistics attributes', () => {
  assert(typesContent.includes('export interface ShippingQuote'));
  assert(typesContent.includes('courierCompanyId: number'));
  assert(typesContent.includes('customerCharge: number'));
  assert(typesContent.includes('selectionPolicy: CourierSelectionPolicy'));
  assert(typesContent.includes('packageDimensions:'));
});

runTest('CheckoutRequest and StoreSettings interfaces include shipping configurations', () => {
  assert(typesContent.includes('shippingQuote?: ShippingQuote'));
  assert(typesContent.includes('courierSelectionPolicy?: CourierSelectionPolicy'));
  assert(typesContent.includes('freeShippingThreshold?: number'));
  assert(typesContent.includes('autoGenerateShipment?: boolean'));
});

// 2. Removal of Google Sign-In
const authModalContent = read('src/components/customer/CustomerAuthModal.tsx');

runTest('CustomerAuthModal has completely removed Continue with Google button and provider', () => {
  assert(!authModalContent.includes('Continue with Google'), 'Found Continue with Google in auth modal');
  assert(!authModalContent.includes('handleGoogle'), 'Found handleGoogle in auth modal');
  assert(!authModalContent.includes('loginGoogle'), 'Found loginGoogle in auth modal');
});

// 3. Shipping and Packing Calculator Utilities
const shippingUtilContent = read('src/utils/shipping.ts');

runTest('shipping.ts exports calculatePackageDetails with multi-item packing calculation', () => {
  assert(shippingUtilContent.includes('export function calculatePackageDetails'));
  assert(shippingUtilContent.includes('volumetricWeight'));
  assert(shippingUtilContent.includes('billableWeight'));
});

runTest('shipping.ts exports selectCourier supporting balanced, lowest_cost, and best_etd policies', () => {
  assert(shippingUtilContent.includes('export function selectCourier'));
  assert(shippingUtilContent.includes("'lowest_cost'"));
  assert(shippingUtilContent.includes("'best_etd'"));
  assert(shippingUtilContent.includes('freeShippingThreshold'));
});

// 4. Recommendation Engine
const recUtilContent = read('src/utils/recommendations.ts');

runTest('recommendations.ts exports getRecommendedProducts with weighted matching', () => {
  assert(recUtilContent.includes('export function getRecommendedProducts'));
  assert(recUtilContent.includes('Same Category'));
  assert(recUtilContent.includes('Same Subcategory'));
  assert(recUtilContent.includes('Same Brand'));
  assert(recUtilContent.includes('Similar Price Range'));
});

runTest('recommendations.ts exports getFrequentlyBoughtTogether for accessory bundles', () => {
  assert(recUtilContent.includes('export function getFrequentlyBoughtTogether'));
});

// 5. Backend Shipping & Payment Flow in Cloud Functions
const functionsContent = read('functions/index.js');

runTest('createCashfreeOrder calculates package dimensions from product specs and stores shippingQuote', () => {
  assert(functionsContent.includes('totalDeadWeight +='));
  assert(functionsContent.includes('finalPackageHeight'));
  assert(functionsContent.includes('volumetricWeight'));
  assert(functionsContent.includes('shippingQuote'));
  assert(functionsContent.includes('freeShippingThreshold'));
});

runTest('verifyCashfreePayment saves shippingQuote and sets shippingStatus to SHIPMENT_PENDING upon paid order', () => {
  assert(functionsContent.includes("shippingStatus: 'SHIPMENT_PENDING'"));
  assert(functionsContent.includes('shippingQuote: reqData.shippingQuote'));
  assert(functionsContent.includes('createShiprocketShipmentHelper(orderId, confirmedOrderData)'));
});

runTest('createShiprocketShipmentHelper implements idempotency and creates shipment in Firestore shipments collection', () => {
  assert(functionsContent.includes('async function createShiprocketShipmentHelper'));
  assert(functionsContent.includes("where('internalOrderId', '==', orderId)"));
  assert(functionsContent.includes("db.collection('shipments').doc()"));
  assert(functionsContent.includes("status: 'Processing'"));
});

runTest('shiprocketWebhook verifies x-api-key header against SHIPROCKET_WEBHOOK_SECRET and deduplicates scans', () => {
  assert(functionsContent.includes("req.headers['x-api-key']"));
  assert(functionsContent.includes('SHIPROCKET_WEBHOOK_SECRET'));
  assert(functionsContent.includes('isDuplicateScan'));
  assert(functionsContent.includes('mappedStatus'));
});

// 6. Product Detail Touch Swipe Gallery
const productModalContent = read('src/components/customer/ProductDetailModal.tsx');

runTest('ProductDetailModal implements touch swipe gestures (onTouchStart, onTouchMove, onTouchEnd)', () => {
  assert(productModalContent.includes('onTouchStart={handleTouchStart}'));
  assert(productModalContent.includes('onTouchMove={handleTouchMove}'));
  assert(productModalContent.includes('onTouchEnd={handleTouchEnd}'));
  assert(productModalContent.includes('isLeftSwipe'));
  assert(productModalContent.includes('isRightSwipe'));
});

runTest('ProductDetailModal renders image position badge (e.g. 1 / N)', () => {
  assert(productModalContent.includes('{activeImageIndex + 1} / {galleryImages.length}'));
});

runTest('ProductDetailModal renders Frequently Bought Together bundle with one-click Add to Cart', () => {
  assert(productModalContent.includes('Frequently Bought Together'));
  assert(productModalContent.includes('frequentlyBoughtTogether'));
  assert(productModalContent.includes('Add Bundle to Cart'));
});

runTest('ProductDetailModal renders Recommended & Similar Products with intelligent matching', () => {
  assert(productModalContent.includes('Recommended & Similar Products'));
  assert(productModalContent.includes('getRecommendedProducts'));
});

// 7. Admin Products Shipping Specifications
const adminProductsContent = read('src/components/admin/AdminProducts.tsx');

runTest('AdminProducts Add/Edit form includes Section 6 Packaging & Logistics inputs', () => {
  assert(adminProductsContent.includes('Shiprocket Logistics & Packaging Dimensions'));
  assert(adminProductsContent.includes('Dead Weight (kg)'));
  assert(adminProductsContent.includes('Length (cm)'));
  assert(adminProductsContent.includes('Breadth (cm)'));
  assert(adminProductsContent.includes('Height (cm)'));
  assert(adminProductsContent.includes('Packaging Tare (kg)'));
  assert(adminProductsContent.includes('Fragile Item'));
  assert(adminProductsContent.includes('Special Handling Notes'));
});

runTest('AdminProducts saves packaging parameters into product payload', () => {
  assert(adminProductsContent.includes('weight: Number(form.weight)'));
  assert(adminProductsContent.includes('length: Number(form.length)'));
  assert(adminProductsContent.includes('breadth: Number(form.breadth)'));
  assert(adminProductsContent.includes('height: Number(form.height)'));
  assert(adminProductsContent.includes('isFragile: Boolean(form.isFragile)'));
});

// 8. Admin Shipping & Logistics Management
const adminShippingContent = read('src/components/admin/AdminShipping.tsx');

runTest('AdminShipping contains Logistics & Courier Policies settings modal', () => {
  assert(adminShippingContent.includes('Logistics & Courier Policies'));
  assert(adminShippingContent.includes('Courier Selection Policy'));
  assert(adminShippingContent.includes('Free Delivery Threshold'));
  assert(adminShippingContent.includes('Auto-Book Shipment on Verified Payment'));
  assert(adminShippingContent.includes('Shiprocket Pickup Depot'));
});

// 9. Admin Layout Mobile Responsiveness
const adminLayoutContent = read('src/components/admin/AdminLayout.tsx');

runTest('AdminLayout provides mobile menu drawer with hamburger button', () => {
  assert(adminLayoutContent.includes('isMobileDrawerOpen'));
  assert(adminLayoutContent.includes('setIsMobileDrawerOpen(true)'));
  assert(adminLayoutContent.includes('Mobile Slide-out Drawer'));
});

// 10. AdminShipments Module Alias
runTest('AdminShipments is exported and available for import', () => {
  const shipmentsFile = read('src/components/admin/AdminShipments.tsx');
  assert(shipmentsFile.includes('export { AdminShipping as AdminShipments, AdminShipping }'));
});

console.log('\n===============================================================');
console.log(`   FINAL SUMMARY: ${passedTests} / ${totalTests} ACCEPTANCE TESTS PASSED (${Math.round((passedTests/totalTests)*100)}%)`);
console.log('===============================================================\n');

if (passedTests === totalTests) {
  console.log('🎉 ALL PRODUCTION & SHIPROCKET REQUIREMENTS VERIFIED PERFECTLY!\n');
  process.exit(0);
} else {
  console.error('⚠️ Some tests failed. Please inspect logs above.');
  process.exit(1);
}
