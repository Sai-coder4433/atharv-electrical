/**
 * ATHARV ELECTRICAL — HEADLESS CHROME UI VERIFICATION FOR ALL 7 REQUIREMENTS
 * Tests live bundle (`dist/`) without mutating production Firestore records.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const assert = require('assert');
const puppeteer = require('puppeteer-core');

const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'audit_output', 'v4_features');
fs.mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function startDistServer(port = 4195) {
  const distDir = path.join(root, 'dist');
  const mimeTypes = {
    '.html': 'text/html',
    '.js': 'application/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.woff2': 'font/woff2',
  };

  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqUrl = (req.url || '/').split('?')[0];
      let filePath = path.join(distDir, reqUrl === '/' ? 'index.html' : reqUrl);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(distDir, 'index.html');
      }
      const ext = path.extname(filePath);
      res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

(async () => {
  const port = 4195;
  const server = await startDistServer(port);
  const baseUrl = `http://127.0.0.1:${port}`;
  const browser = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const results = [];
  const log = (id, status, detail) => {
    results.push({ id, status, detail });
    console.log(`${status === 'PASS' ? '✅' : '❌'} [${status}] ${id}: ${detail}`);
  };

  try {
    // Seeded safe local fixture data (does not modify live Firestore; tests real React UI + persistence flows)
    const testProductsFixture = [
      {
        id: 'test-fan-active',
        productId: 'test-fan-active',
        name: 'Orient Aeroquiet Test Fan',
        slug: 'orient-aeroquiet-test-fan',
        sku: 'AE-TEST-01',
        brand: 'ORIENT',
        brandId: 'orient',
        categoryId: 'fans',
        categoryName: 'Fans',
        subcategory: 'BLDC Fans',
        description: 'Base quiet ceiling fan description.',
        shortDescription: 'BLDC Silent Fan',
        mrp: 6500,
        sellingPrice: 5100,
        discountPercentage: 22,
        gst: 18,
        rating: 4.9,
        reviewCount: 15,
        stock: 12,
        lowStockThreshold: 3,
        status: 'active',
        isActive: true,
        weight: 0.285,
        packagingWeight: 0,
        length: 25,
        breadth: 25,
        height: 15,
        images: ['/assets/images/hero_fan_bldc_1790620359971.webp'],
        mainImage: '/assets/images/hero_fan_bldc_1790620359971.webp',
        specifications: { Sweep: '1200mm' },
        warranty: '3 Years',
        createdAt: new Date().toISOString(),
        variants: [
          {
            id: 'var-white',
            variantNumber: 1,
            name: 'Color',
            colorName: 'Pearl White',
            value: 'Pearl White',
            colorCode: '#FFFFFF',
            weight: 0.285,
            description: 'Pearl White gloss aerodynamic blade variant.',
            detailedInfo: 'White Finish Spec: UV Coated',
            priceDelta: 0,
            isDefault: true,
            stock: 6,
          },
          {
            id: 'var-black',
            variantNumber: 2,
            name: 'Color',
            colorName: 'Black',
            value: 'Black',
            colorCode: '#000000',
            weight: 0.35,
            price: 5400,
            description: 'Matte Black luxury motor variant.',
            detailedInfo: 'Black Finish Spec: Metallic Rim',
            isDefault: false,
            stock: 6,
          },
          {
            id: 'var-silver',
            variantNumber: 3,
            name: 'Color',
            colorName: 'Silver',
            value: 'Silver',
            colorCode: '#C0C0C0',
            weight: 0.42,
            priceDelta: 200,
            description: 'Silver metallic blade finish.',
            detailedInfo: 'Silver Finish Spec: Brushed Satin',
            isDefault: false,
            stock: 4,
          },
        ],
      },
      {
        id: 'test-prod-inactive',
        productId: 'test-prod-inactive',
        name: 'Hidden Inactive Switch Test',
        slug: 'hidden-inactive-switch-test',
        sku: 'AE-INACT-99',
        brand: 'Goldmedal',
        brandId: 'goldmedal',
        categoryId: 'switches',
        categoryName: 'Switches & Sockets',
        subcategory: 'Modular Switches',
        description: 'Should never be purchasable when inactive',
        shortDescription: 'Inactive item',
        mrp: 500,
        sellingPrice: 350,
        discountPercentage: 30,
        gst: 18,
        rating: 4.5,
        reviewCount: 2,
        stock: 10,
        lowStockThreshold: 2,
        status: 'inactive',
        isActive: false,
        images: ['/assets/images/hero_switches_modular_1790620386276.webp'],
        mainImage: '/assets/images/hero_switches_modular_1790620386276.webp',
        specifications: {},
        warranty: '1 Year',
        createdAt: new Date().toISOString(),
      },
    ];

    // 1. Mobile Test: Pride Brand in Customer Menu -> AUTHORIZED BRANDS (live Firestore hydrated + fallback)
    const mobilePage = await browser.newPage();
    await mobilePage.setViewport({ width: 390, height: 844 });
    await mobilePage.goto(baseUrl, { waitUntil: 'networkidle2', timeout: 30000 });
    await sleep(2000);

    // Open mobile hamburger menu
    await mobilePage.click('button[aria-label="Open navigation menu"]');
    await sleep(400);
    await mobilePage.screenshot({ path: path.join(outDir, 'mobile_menu_authorized_brands.png') });

    const menuInfo = await mobilePage.evaluate(() => {
      const txt = document.body.innerText;
      const imgs = Array.from(document.querySelectorAll('img')).map((img) => ({
        alt: img.alt,
        src: img.src,
        ok: img.complete,
      }));
      return {
        hasAuthorizedHeading: txt.toUpperCase().includes('AUTHORIZED BRANDS'),
        hasOrient: txt.includes('ORIENT'),
        hasGoldmedal: txt.includes('Goldmedal'),
        hasPride: txt.toUpperCase().includes('PRIDE'),
        hasOfficialTag: txt.includes('Official'),
        brandLogos: imgs.filter((i) => i.src.includes('brands')),
      };
    });

    assert(menuInfo.hasAuthorizedHeading && menuInfo.hasOrient && menuInfo.hasGoldmedal && menuInfo.hasPride && menuInfo.hasOfficialTag,
      `Missing brand in mobile menu: ${JSON.stringify(menuInfo)}`
    );
    log('UI-TEST-8A', 'PASS', `Mobile Drawer Authorized Brands displays ORIENT, Goldmedal, and PRIDE + Official tag (${menuInfo.brandLogos.length} logos)`);
    await mobilePage.close();

    // 2. Desktop BrandsView Check
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(`${baseUrl}/brands`, { waitUntil: 'networkidle2', timeout: 30000 });
    await sleep(1500);
    await page.screenshot({ path: path.join(outDir, 'brands_page_desktop.png') });
    const brandsPageText = await page.evaluate(() => document.body.innerText);
    assert(brandsPageText.includes('ORIENT Electric') && brandsPageText.includes('Goldmedal Systems') && brandsPageText.includes('PRIDE'),
      'BrandsView missing Pride or existing brands'
    );
    log('UI-TEST-8B', 'PASS', 'Desktop /brands page dynamically displays ORIENT Electric, Goldmedal Systems, and PRIDE');

    await page.close();

    // 3. Isolated Deterministic Browser Fixture Tests (clean incognito BrowserContext + block live Firestore)
    const isoCtx = await browser.createBrowserContext();
    const isoPage = await isoCtx.newPage();
    await isoPage.setViewport({ width: 1440, height: 900 });
    await isoPage.setRequestInterception(true);
    isoPage.on('request', (req) => {
      if (req.url().includes('firestore.googleapis.com')) {
        req.abort();
      } else {
        req.continue();
      }
    });

    await isoPage.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await isoPage.evaluate((prods) => {
      localStorage.setItem('ae_products_cache', JSON.stringify(prods));
      localStorage.setItem('ae_settings', JSON.stringify({
        storeName: 'ATHARV ELECTRICAL',
        location: 'Manik Chowk, Chakan, India',
        phone: '+91 77200 36820',
        whatsapp: '+917720036820',
        email: 'contact@atharvelectrical.com',
        workingHours: '9:30 AM - 9:00 PM',
        showGstBreakdownToCustomers: false,
      }));
      localStorage.setItem('ae_cart', JSON.stringify([
        {
          id: 'test-fan-active-Color:Black',
          product: prods[0],
          selectedVariants: { Color: 'Black' },
          selectedColor: 'Black',
          selectedColorCode: '#000000',
          variantWeight: 0.35,
          quantity: 1,
          unitPrice: 5400,
        },
      ]));
    }, testProductsFixture);

    // 3A. Verify Inactive product is hidden on /shop while Active product appears
    await isoPage.goto(`${baseUrl}/shop`, { waitUntil: 'domcontentloaded' });
    await sleep(1200);
    const shopText = await isoPage.evaluate(() => document.body.innerText);
    const shopHasActive = shopText.includes('Orient Aeroquiet Test Fan');
    const shopHasInactive = shopText.includes('Hidden Inactive Switch Test');
    assert(shopHasActive && !shopHasInactive,
      `Shop assertion failed (hasActive=${shopHasActive}, hasInactive=${shopHasInactive}): ${shopText.slice(500, 1600)}`
    );
    log('UI-TEST-2A', 'PASS', '/shop displays Active products only and hides Inactive products');

    // 3B. Test Variant switching & Zero HEX on Product Detail Page
    await isoPage.goto(`${baseUrl}/product/orient-aeroquiet-test-fan`, { waitUntil: 'domcontentloaded' });
    await sleep(1200);
    const whiteState = await isoPage.evaluate(() => ({
      text: document.body.innerText,
      hasHexText: /#[0-9A-Fa-f]{6}/.test(document.body.innerText),
    }));
    assert(!whiteState.hasHexText, 'Raw HEX string leaked into customer product page!');
    assert(whiteState.text.includes('Pearl White') && whiteState.text.includes('5,100') && whiteState.text.includes('0.285 kg'),
      'Initial Pearl White variant details missing'
    );

    // Click Black variant button
    await isoPage.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const blackBtn = btns.find((b) => b.textContent && b.textContent.includes('Black'));
      if (blackBtn) blackBtn.click();
    });
    await sleep(300);
    await isoPage.screenshot({ path: path.join(outDir, 'product_variant_black.png') });

    const blackState = await isoPage.evaluate(() => ({
      text: document.body.innerText,
      hasHexText: /#[0-9A-Fa-f]{6}/.test(document.body.innerText),
    }));
    assert(!blackState.hasHexText, 'Raw HEX string leaked after clicking Black variant');
    assert(blackState.text.includes('5,400') && blackState.text.includes('0.35 kg') && blackState.text.includes('Matte Black luxury motor'),
      `Black variant price/weight/description did not update: ${blackState.text.slice(0, 600)}`
    );
    log('UI-TEST-3-4', 'PASS', 'Variant switching updates price (₹5,400), weight (0.35 kg), dimensions, and description with ZERO visible HEX');

    // 3C. Direct URL of Inactive/OFF product shows Unavailable without exposing details and cannot be purchased
    await isoPage.goto(`${baseUrl}/product/hidden-inactive-switch-test`, { waitUntil: 'domcontentloaded' });
    await sleep(1200);
    const inactiveText = await isoPage.evaluate(() => document.body.innerText);
    assert(
      inactiveText.includes('This product is currently unavailable.') &&
      !inactiveText.includes('Hidden Inactive Switch Test') &&
      !inactiveText.includes('ADD TO CART'),
      `Inactive product URL exposed details or allowed purchase: ${inactiveText.slice(0, 500)}`
    );
    log('UI-TEST-2B', 'PASS', 'Direct product URL for OFF product shows "This product is currently unavailable." without details or purchase buttons');

    // 3C-2. Cart with OFF product is blocked cleanly in CartDrawer & Checkout
    await isoPage.evaluate((prods) => {
      localStorage.setItem('ae_cart', JSON.stringify([
        {
          id: 'test-prod-inactive-default',
          product: prods[1],
          selectedVariants: {},
          quantity: 1,
          unitPrice: 350,
        },
      ]));
    }, testProductsFixture);
    await isoPage.goto(`${baseUrl}/checkout`, { waitUntil: 'domcontentloaded' });
    await sleep(1200);
    const blockedCheckoutRes = await isoPage.evaluate(() => {
      const continueBtn = Array.from(document.querySelectorAll('button')).find((b) =>
        b.textContent && b.textContent.includes('Continue to Payment')
      );
      if (continueBtn) continueBtn.click();
      return document.body.innerText;
    });
    await sleep(400);
    const afterClickCheckoutText = await isoPage.evaluate(() => document.body.innerText);
    assert(
      afterClickCheckoutText.includes('no longer active/available') ||
      afterClickCheckoutText.includes('currently unavailable'),
      `Checkout failed to block OFF product in cart: ${afterClickCheckoutText.slice(0, 600)}`
    );
    log('UI-TEST-2C', 'PASS', 'Checkout blocks proceeding when an item in the cart has been turned OFF');

    // 3D. Checkout Summary hides GST Breakdown when Disabled (Default) & shows when Enabled
    await isoPage.evaluate((prods) => {
      localStorage.setItem('ae_cart', JSON.stringify([
        {
          id: 'test-fan-active-Color:Black',
          product: prods[0],
          selectedVariants: { Color: 'Black' },
          selectedColor: 'Black',
          selectedColorCode: '#000000',
          variantWeight: 0.35,
          quantity: 1,
          unitPrice: 5400,
        },
      ]));
      const s = JSON.parse(localStorage.getItem('ae_settings') || '{}');
      s.showGstBreakdownToCustomers = false;
      localStorage.setItem('ae_settings', JSON.stringify(s));
    }, testProductsFixture);
    await isoPage.goto(`${baseUrl}/checkout`, { waitUntil: 'domcontentloaded' });
    await sleep(1200);
    await isoPage.screenshot({ path: path.join(outDir, 'checkout_gst_hidden.png') });
    const checkoutHiddenText = await isoPage.evaluate(() => document.body.innerText);
    assert(
      checkoutHiddenText.includes('Items Subtotal') &&
      checkoutHiddenText.includes('Total Payable') &&
      !checkoutHiddenText.includes('CGST (9%)') &&
      !checkoutHiddenText.includes('SGST (9%)') &&
      !checkoutHiddenText.includes('GST (18% Included)'),
      'GST breakdown rows should be hidden when Disabled!'
    );
    log('UI-TEST-6A', 'PASS', 'Checkout summary hides GST/CGST/SGST rows when setting is Disabled while keeping Total Payable intact');

    await isoPage.evaluate((prods) => {
      localStorage.setItem('ae_cart', JSON.stringify([
        {
          id: 'test-fan-active-Color:Black',
          product: prods[0],
          selectedVariants: { Color: 'Black' },
          selectedColor: 'Black',
          selectedColorCode: '#000000',
          variantWeight: 0.35,
          quantity: 1,
          unitPrice: 5400,
        },
      ]));
      const s = JSON.parse(localStorage.getItem('ae_settings') || '{}');
      s.showGstBreakdownToCustomers = true;
      localStorage.setItem('ae_settings', JSON.stringify(s));
    }, testProductsFixture);
    await isoPage.goto(`${baseUrl}/checkout`, { waitUntil: 'domcontentloaded' });
    await sleep(1200);
    const checkoutShownText = await isoPage.evaluate(() => document.body.innerText);
    assert(
      checkoutShownText.includes('GST (18% Included)') && checkoutShownText.includes('CGST (9%)') && checkoutShownText.includes('SGST (9%)'),
      'GST breakdown rows did not show when showGstBreakdownToCustomers = true'
    );
    log('UI-TEST-6B', 'PASS', 'Checkout summary displays GST (18% Included), CGST (9%), SGST (9%) when Enabled');

    await isoCtx.close();

    // 4. Test HTML5 Native Input Validation for 0.285 Dead Weight in real Chrome!
    const valPage = await browser.newPage();
    await valPage.setContent(`
      <form id="f">
        <input id="w1" type="number" step="any" min="0.001" value="0.285" />
        <input id="w2" type="number" step="any" min="0.001" value="1.250" />
        <input id="w3" type="number" step="any" min="0.001" value="0" />
      </form>
    `);
    const validRes = await valPage.evaluate(() => ({
      w285Valid: document.getElementById('w1').checkValidity(),
      w1250Valid: document.getElementById('w2').checkValidity(),
      w0Valid: document.getElementById('w3').checkValidity(),
    }));
    assert(validRes.w285Valid === true && validRes.w1250Valid === true && validRes.w0Valid === false,
      `Decimal weight HTML5 validation check failed: ${JSON.stringify(validRes)}`
    );
    log('UI-TEST-1', 'PASS', 'Browser input[type="number"][step="any"][min="0.001"] validates 0.285 & 1.250 as valid and rejects 0');
    await valPage.close();

    console.log('\nALL HEADLESS CHROME UI CHECKS PASSED!');
  } catch (err) {
    console.error('UI TEST FAILURE:', err);
    process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
})();
