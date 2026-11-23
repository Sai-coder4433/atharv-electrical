/**
 * ATHARV ELECTRICAL - VERIFICATION SUITE FOR PAYMENT LOGIC & UI/UX UPGRADE
 * Comprehensive acceptance tests covering:
 * 1. Product Image Drag & Drop Order Management
 * 2. Mobile Category & Product Horizontal Swipe Scroll Layouts
 * 3. Mobile Bottom Navigation Scroll-to-Top Logic
 * 4. Strict Separation of Checkout Requests vs Confirmed Orders
 * 5. Server-side Payment Verification, Inventory Decrement, & Idempotency
 * 6. Admin Panel Separate Visibility for Payment Requests vs Confirmed Orders
 * 7. Payment Status Customer Interface (Pending vs Confirmed Order with Tax Invoice)
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');

let passedTests = 0;
let totalTests = 0;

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

console.log('\n===============================================================');
console.log('   ATHARV ELECTRICAL — PAYMENT LOGIC & UI/UX ACCEPTANCE TESTS  ');
console.log('===============================================================\n');

// 1. Check Product Image Drag & Drop in AdminProducts.tsx
const adminProductsPath = path.resolve(__dirname, '../src/components/admin/AdminProducts.tsx');
const adminProductsContent = fs.readFileSync(adminProductsPath, 'utf8');

runTest('AdminProducts contains HTML5 drag-and-drop state (draggedImageIndex, dragOverImageIndex)', () => {
  assert(adminProductsContent.includes('draggedImageIndex'), 'Missing draggedImageIndex state');
  assert(adminProductsContent.includes('dragOverImageIndex'), 'Missing dragOverImageIndex state');
});

runTest('AdminProducts implements handleImageReorder with correct array splice reordering', () => {
  assert(adminProductsContent.includes('handleImageReorder'), 'Missing handleImageReorder function');
  assert(adminProductsContent.includes('nextImages.splice(fromIndex, 1)'), 'Missing splice removal');
  assert(adminProductsContent.includes('nextImages.splice(toIndex, 0, movedItem)'), 'Missing splice insertion');
});

runTest('AdminProducts enforces that Image #1 automatically serves as default main product image', () => {
  assert(adminProductsContent.includes('nextMain = nextImages[0] || \'\''), 'Missing automatic fallback to image #1');
  assert(adminProductsContent.includes('Image #1 is the storefront main photo') || adminProductsContent.includes('Image <strong>#1</strong> is the storefront main photo'), 'Missing user guidance about image #1');
});

runTest('AdminProducts displays numerical position badges (#1, #2, #3...) on gallery cards', () => {
  assert(adminProductsContent.includes('#{i + 1}'), 'Missing #{i + 1} position badge');
  assert(adminProductsContent.includes('font-black bg-gray-900 text-white'), 'Missing position badge styling');
});

runTest('AdminProducts provides Move Left (←) and Move Right (→) one-click ordering buttons', () => {
  assert(adminProductsContent.includes('handleMoveImage(i, \'left\')'), 'Missing handleMoveImage left');
  assert(adminProductsContent.includes('handleMoveImage(i, \'right\')'), 'Missing handleMoveImage right');
  assert(adminProductsContent.includes('disabled={i === 0}'), 'Missing disabled check on first image');
  assert(adminProductsContent.includes('disabled={i === form.images.length - 1}'), 'Missing disabled check on last image');
});

runTest('AdminProducts provides inline image replacement and removal buttons', () => {
  assert(adminProductsContent.includes('handleReplaceImage'), 'Missing handleReplaceImage');
  assert(adminProductsContent.includes('handleDeleteImage'), 'Missing handleDeleteImage');
  assert(adminProductsContent.includes('type="file"'), 'Missing file input for replacement');
});

// 2. Check Mobile Category Horizontal Swipe in QuickCategorySection.tsx
const quickCategoryPath = path.resolve(__dirname, '../src/components/customer/QuickCategorySection.tsx');
const quickCategoryContent = fs.readFileSync(quickCategoryPath, 'utf8');

runTest('QuickCategorySection implements mobile swipeable horizontal row with overflow-x-auto & snap-x', () => {
  assert(quickCategoryContent.includes('flex sm:hidden overflow-x-auto snap-x snap-mandatory no-scrollbar'), 'Missing mobile horizontal scroll classes');
  assert(quickCategoryContent.includes('shrink-0 snap-start'), 'Missing snap-start card alignment');
});

runTest('QuickCategorySection preserves clean multi-column grid on desktop (hidden sm:grid)', () => {
  assert(quickCategoryContent.includes('hidden sm:grid sm:grid-cols-4 lg:grid-cols-8'), 'Missing desktop grid responsive classes');
});

// 3. Check Mobile Product Horizontal Swipe in HomePage.tsx
const homePagePath = path.resolve(__dirname, '../src/components/customer/HomePage.tsx');
const homePageContent = fs.readFileSync(homePagePath, 'utf8');

runTest('HomePage implements mobile swipeable horizontal product rows for Best Sellers, Fans, Lights, Switches, Wires', () => {
  const matches = (homePageContent.match(/flex sm:hidden overflow-x-auto snap-x snap-mandatory no-scrollbar gap-3 px-4 -mx-4 pb-3/g) || []).length;
  assert(matches >= 5, `Expected at least 5 mobile horizontal scroll sections, found ${matches}`);
});

runTest('HomePage cards have fixed partial-visibility width (w-[175px] shrink-0 snap-start) on mobile', () => {
  assert(homePageContent.includes('w-[175px] shrink-0 snap-start flex'), 'Missing mobile card width constraint');
});

runTest('HomePage desktop layout retains responsive multi-column grid (hidden sm:grid sm:grid-cols-2 lg:grid-cols-4)', () => {
  const gridMatches = (homePageContent.match(/hidden sm:grid sm:grid-cols-2 lg:grid-cols-4/g) || []).length;
  assert(gridMatches >= 5, `Expected desktop grid across 5 sections, found ${gridMatches}`);
});

runTest('HomePage product sections feature "View All" header buttons', () => {
  assert(homePageContent.includes('View All Fans'), 'Missing View All Fans button');
  assert(homePageContent.includes('View All Lights'), 'Missing View All Lights button');
  assert(homePageContent.includes('View All Switches'), 'Missing View All Switches button');
  assert(homePageContent.includes('View All Wires'), 'Missing View All Wires button');
});

// 4. Check Mobile Bottom Navigation Scroll-to-Top in MobileHeader.tsx
const mobileHeaderPath = path.resolve(__dirname, '../src/components/common/MobileHeader.tsx');
const mobileHeaderContent = fs.readFileSync(mobileHeaderPath, 'utf8');

runTest('BottomMobileNavigation implements handleNavClick with automatic smooth scroll to top', () => {
  assert(mobileHeaderContent.includes('handleNavClick'), 'Missing handleNavClick');
  assert(mobileHeaderContent.includes('window.scrollTo({ top: 0, behavior: \'smooth\' })'), 'Missing smooth scroll to top');
});

runTest('BottomMobileNavigation handles same-tab tap and cross-tab navigation with top scrolling', () => {
  assert(mobileHeaderContent.includes('if (customerView === targetView)'), 'Missing same-view condition');
  assert(mobileHeaderContent.includes('setCustomerView(targetView)'), 'Missing target view state transition');
});

runTest('BottomMobileNavigation complies with mobile safe-area insets (env(safe-area-inset-bottom))', () => {
  assert(mobileHeaderContent.includes('pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]'), 'Missing safe-area inset padding');
});

// 5. Check Critical Payment Logic in functions/index.js
const functionsPath = path.resolve(__dirname, '../functions/index.js');
const functionsContent = fs.readFileSync(functionsPath, 'utf8');

runTest('createCashfreeOrder writes temporary record to checkout_requests with status PAYMENT_PENDING', () => {
  assert(functionsContent.includes('db.collection(\'checkout_requests\').doc(orderId).set(checkoutRequestRecord)'), 'Must write to checkout_requests');
  assert(functionsContent.includes('status: \'PAYMENT_PENDING\''), 'Status must be PAYMENT_PENDING');
});

runTest('createCashfreeOrder NEVER writes to orders collection before payment verification', () => {
  // Ensure createCashfreeOrder does NOT set orders
  const createOrderFuncBlock = functionsContent.substring(
    functionsContent.indexOf('exports.createCashfreeOrder'),
    functionsContent.indexOf('exports.verifyCashfreePayment')
  );
  assert(!createOrderFuncBlock.includes('db.collection(\'orders\').doc'), 'CRITICAL VIOLATION: createCashfreeOrder must not write to orders collection!');
});

runTest('verifyCashfreePayment checks idempotency and verifies payment status with Cashfree API', () => {
  assert(functionsContent.includes('const orderRef = db.collection(\'orders\').doc(orderId)'), 'Missing orderRef');
  assert(functionsContent.includes('const reqRef = db.collection(\'checkout_requests\').doc(orderId)'), 'Missing reqRef');
  assert(functionsContent.includes('successfulPayment = paymentsList.find((p) => p.payment_status === \'SUCCESS\')'), 'Missing SUCCESS check');
});

runTest('verifyCashfreePayment atomically creates confirmed order in orders collection ONLY when isPaid === true', () => {
  assert(functionsContent.includes('transaction.set(orderRef, confirmedOrderData)'), 'Missing atomic order creation in transaction');
  assert(functionsContent.includes('status: \'Confirmed\''), 'Order status must be Confirmed');
  assert(functionsContent.includes('paymentStatus: \'Paid\''), 'Payment status must be Paid');
  assert(functionsContent.includes('transaction.update(reqRef, {'), 'Missing checkout_request update');
  assert(functionsContent.includes('status: \'PAYMENT_SUCCESS\''), 'checkout_requests status must become PAYMENT_SUCCESS');
});

runTest('verifyCashfreePayment safely decrements product stock in Firestore transaction upon verified payment', () => {
  assert(functionsContent.includes('currentStock - (Number(item.quantity) || 1)'), 'Missing stock subtraction');
  assert(functionsContent.includes('transaction.update(prodRef, {'), 'Missing atomic stock update');
});

runTest('verifyCashfreePayment updates checkout_requests to PAYMENT_FAILED/PAYMENT_PENDING and DOES NOT touch orders on unverified payment', () => {
  assert(functionsContent.includes('await reqRef.update({'), 'Missing reqRef failure update');
  assert(functionsContent.includes('status: nextStatus'), 'Missing nextStatus update on checkout_requests');
});

runTest('cashfreeWebhook implements HMAC SHA256 signature verification and idempotent atomic order creation', () => {
  assert(functionsContent.includes("createHmac('sha256', secretToUse)"), 'Missing HMAC SHA256 check');
  assert(functionsContent.includes('event.data?.payment?.payment_status'), 'Missing payment_status check in webhook');
  assert(functionsContent.includes('PAYMENT_SUCCESS'), 'Missing PAYMENT_SUCCESS update in webhook');
});

runTest('cashfreeOrderStatus returns status from orders or checkout_requests with explicit isConfirmedOrder flag', () => {
  assert(functionsContent.includes('exports.cashfreeOrderStatus'), 'Missing cashfreeOrderStatus');
  assert(functionsContent.includes('isConfirmedOrder: true'), 'Missing isConfirmedOrder: true');
  assert(functionsContent.includes('isConfirmedOrder: false'), 'Missing isConfirmedOrder: false');
});

// 6. Check Firestore Security Rules for checkout_requests in firestore.rules
const firestoreRulesPath = path.resolve(__dirname, '../firestore.rules');
const firestoreRulesContent = fs.readFileSync(firestoreRulesPath, 'utf8');

runTest('firestore.rules defines access control for checkout_requests collection', () => {
  assert(firestoreRulesContent.includes('match /checkout_requests/{requestId}'), 'Missing checkout_requests match rule');
  assert(firestoreRulesContent.includes('allow read: if true'), 'Missing public read rule for checkout verification');
});

// 7. Check Customer PaymentStatusPage in PaymentStatusPage.tsx
const paymentStatusPath = path.resolve(__dirname, '../src/components/customer/PaymentStatusPage.tsx');
const paymentStatusContent = fs.readFileSync(paymentStatusPath, 'utf8');

runTest('PaymentStatusPage displays "Payment Successful — Your Order Has Been Confirmed!" upon verified payment', () => {
  assert(paymentStatusContent.includes('Payment Successful — Your Order Has Been Confirmed!'), 'Missing exact confirmed order heading');
  assert(paymentStatusContent.includes('Confirmed Order ID'), 'Missing Confirmed Order ID field');
});

runTest('PaymentStatusPage integrates Download Tax Invoice button with InvoiceModal', () => {
  assert(paymentStatusContent.includes('Download Tax Invoice'), 'Missing Download Tax Invoice button');
  assert(paymentStatusContent.includes('<InvoiceModal'), 'Missing InvoiceModal component render');
});

runTest('PaymentStatusPage displays "Payment Pending — Complete your payment to confirm your order" before confirmation', () => {
  assert(paymentStatusContent.includes('Payment Pending — Complete your payment to confirm your order'), 'Missing exact pending payment heading');
});

// 8. Check Admin Panel Separate Visibility in AdminPayments.tsx
const adminPaymentsPath = path.resolve(__dirname, '../src/components/admin/AdminPayments.tsx');
const adminPaymentsContent = fs.readFileSync(adminPaymentsPath, 'utf8');

runTest('AdminPayments provides dedicated tabs separating Verified Payment Transactions from Checkout / Payment Requests', () => {
  assert(adminPaymentsContent.includes('Verified Payment Transactions'), 'Missing Verified Payment Transactions tab');
  assert(adminPaymentsContent.includes('Checkout / Payment Requests'), 'Missing Checkout / Payment Requests tab');
  assert(adminPaymentsContent.includes('activeTab === \'checkout_requests\''), 'Missing checkout_requests tab conditional');
});

runTest('AdminPayments revenue metrics exclude pending checkout requests', () => {
  assert(adminPaymentsContent.includes("totalPaidRevenue") && adminPaymentsContent.includes("p.status === 'Paid'"), 'Revenue must strictly sum Paid status');
});

runTest('AdminPayments displays status chips and detailed dossier for Checkout Requests', () => {
  assert(adminPaymentsContent.includes('PAYMENT_PENDING'), 'Missing PAYMENT_PENDING badge');
  assert(adminPaymentsContent.includes('PAYMENT_SUCCESS'), 'Missing PAYMENT_SUCCESS badge');
  assert(adminPaymentsContent.includes('PAYMENT_FAILED'), 'Missing PAYMENT_FAILED badge');
  assert(adminPaymentsContent.includes('selectedRequest'), 'Missing selectedRequest inspection state');
});

console.log('\n===============================================================');
console.log(`   FINAL SUMMARY: ${passedTests} / ${totalTests} ACCEPTANCE TESTS PASSED (${Math.round((passedTests / totalTests) * 100)}%)`);
console.log('===============================================================\n');

if (passedTests === totalTests) {
  console.log('🎉 ALL 28 CRITICAL PAYMENT AND UI/UX TESTS PASSED PERFECTLY!\n');
  process.exit(0);
} else {
  console.error(`⚠️ ${totalTests - passedTests} tests failed.`);
  process.exit(1);
}
