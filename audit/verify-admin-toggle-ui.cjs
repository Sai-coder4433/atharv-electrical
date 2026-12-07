const fs = require('fs');
const path = require('path');
const http = require('http');
const assert = require('assert');
const esbuild = require('esbuild');
const puppeteer = require('puppeteer-core');

const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'audit_output', 'v6_status_column');
fs.mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function buildAdminProductsTestBundle() {
  const distAssetsDir = path.join(root, 'dist', 'assets');
  const cssFile = fs.readdirSync(distAssetsDir).find((f) => f.endsWith('.css'));
  const cssContent = cssFile ? fs.readFileSync(path.join(distAssetsDir, cssFile), 'utf8') : '';

  const entrySource = `
    import React, { useState, useEffect } from 'react';
    import { createRoot } from 'react-dom/client';
    import { MemoryRouter } from 'react-router-dom';
    import { AdminProducts } from ${JSON.stringify(path.join(root, 'src/components/admin/AdminProducts.tsx'))};
    import { AppContext } from ${JSON.stringify(path.join(root, 'src/context/AppContext.tsx'))};

    function Harness() {
      const [products, setProducts] = useState(() => {
        try {
          const saved = localStorage.getItem('ae_test_admin_products');
          if (saved) return JSON.parse(saved);
        } catch {}
        return [
          {
            id: 'prod-1',
            productId: 'prod-1',
            name: 'Orient Aeroquiet BLDC Ceiling Fan',
            slug: 'orient-aeroquiet-bldc',
            sku: 'AE-OR-101',
            brand: 'ORIENT',
            brandId: 'orient',
            categoryId: 'fans',
            categoryName: 'Fans',
            subcategory: 'BLDC Fans',
            mrp: 6500,
            sellingPrice: 5100,
            discountPercentage: 22,
            gst: 18,
            rating: 4.9,
            reviewCount: 18,
            stock: 14,
            lowStockThreshold: 3,
            status: 'active',
            isActive: true,
            mainImage: '/assets/images/hero_fan_bldc_1790620359971.webp',
            images: ['/assets/images/hero_fan_bldc_1790620359971.webp'],
            description: 'Silent BLDC motor fan.',
            shortDescription: 'BLDC Fan',
            specifications: {},
            warranty: '3 Years',
            createdAt: '2026-10-01T10:00:00Z',
          },
          {
            id: 'prod-2',
            productId: 'prod-2',
            name: 'Goldmedal Curve 6A Switch Module',
            slug: 'goldmedal-curve-6a',
            sku: 'AE-GM-202',
            brand: 'Goldmedal',
            brandId: 'goldmedal',
            categoryId: 'switches',
            categoryName: 'Switches & Sockets',
            subcategory: 'Modular Switches',
            mrp: 240,
            sellingPrice: 185,
            discountPercentage: 23,
            gst: 18,
            rating: 4.8,
            reviewCount: 9,
            stock: 42,
            lowStockThreshold: 5,
            status: 'inactive',
            isActive: false,
            mainImage: '/assets/images/hero_switches_modular_1790620386276.webp',
            images: ['/assets/images/hero_switches_modular_1790620386276.webp'],
            description: 'Modular switch.',
            shortDescription: '6A Switch',
            specifications: {},
            warranty: '10 Years',
            createdAt: '2026-10-02T10:00:00Z',
          },
          {
            id: 'prod-3',
            productId: 'prod-3',
            name: 'Pride 18W LED Slim Panel Light',
            slug: 'pride-18w-led-panel',
            sku: 'AE-PR-303',
            brand: 'PRIDE',
            brandId: 'pride-lighting',
            categoryId: 'lights',
            categoryName: 'Lights',
            subcategory: 'LED Panels',
            mrp: 890,
            sellingPrice: 649,
            discountPercentage: 27,
            gst: 18,
            rating: 4.7,
            reviewCount: 11,
            stock: 8,
            lowStockThreshold: 2,
            status: 'active',
            isActive: true,
            mainImage: '/assets/images/hero_led_lighting_1790620372663.webp',
            images: ['/assets/images/hero_led_lighting_1790620372663.webp'],
            description: 'Slim panel LED.',
            shortDescription: '18W LED',
            specifications: {},
            warranty: '2 Years',
            createdAt: '2026-10-03T10:00:00Z',
          }
        ];
      });

      const [toastMsg, setToastMsg] = useState('');

      useEffect(() => {
        try { localStorage.setItem('ae_test_admin_products', JSON.stringify(products)); } catch {}
      }, [products]);

      const mockCtx = {
        products,
        categories: [
          { id: 'fans', name: 'Fans', image: '', subcategories: ['BLDC Fans'] },
          { id: 'switches', name: 'Switches & Sockets', image: '', subcategories: ['Modular Switches'] },
          { id: 'lights', name: 'Lights', image: '', subcategories: ['LED Panels'] },
        ],
        subcategories: [],
        brands: [
          { id: 'orient', name: 'ORIENT', slug: 'orient', isActive: true },
          { id: 'goldmedal', name: 'Goldmedal', slug: 'goldmedal', isActive: true },
          { id: 'pride-lighting', name: 'PRIDE', slug: 'pride', isActive: true },
        ],
        addProduct: async () => {},
        updateProduct: async (id, updates) => {
          await new Promise((r) => setTimeout(r, 250));
          if (window.__failNextToggle) {
            window.__failNextToggle = false;
            throw new Error('Simulated Firestore permission/network failure');
          }
          setProducts((prev) => {
            const next = prev.map((p) => (p.id === id ? { ...p, ...updates } : p));
            localStorage.setItem('ae_test_admin_products', JSON.stringify(next));
            return next;
          });
          setToastMsg('Product updated successfully in Firestore.');
        },
        deleteProduct: async () => {},
        duplicateProduct: () => {},
        showToast: (m) => setToastMsg(m),
      };

      return (
        <MemoryRouter>
          <AppContext.Provider value={mockCtx}>
            <div className="min-h-screen bg-[#F8F9FA] p-6">
              {toastMsg && (
                <div id="harness-toast" className="mb-3 px-4 py-2 rounded-xl bg-white border border-gray-200 text-xs font-bold text-gray-800 shadow-xs">
                  {toastMsg}
                </div>
              )}
              <AdminProducts />
            </div>
          </AppContext.Provider>
        </MemoryRouter>
      );
    }

    createRoot(document.getElementById('root')).render(<Harness />);
  `;

  // Patch AppContext export check: make sure AppContext is exported or read via fallback if named differently
  const bundled = await esbuild.build({
    stdin: {
      contents: entrySource,
      resolveDir: root,
      loader: 'tsx',
    },
    bundle: true,
    write: false,
    format: 'iife',
    define: {
      'process.env.NODE_ENV': '"production"',
      'import.meta.env': JSON.stringify({
        VITE_FIREBASE_API_KEY: 'test',
        VITE_FIREBASE_PROJECT_ID: 'atharv-electrical-chakan',
      }),
    },
  });

  const jsCode = bundled.outputFiles[0].text;
  const html = `<!doctype html>
    <html>
      <head>
        <meta charset="UTF-8" />
        <style>${cssContent}</style>
      </head>
      <body>
        <div id="root"></div>
        <script>${jsCode}</script>
      </body>
    </html>`;
  return html;
}

(async () => {
  // Check whether AppContext is exported from src/context/AppContext.tsx
  const ctxSrc = fs.readFileSync(path.join(root, 'src/context/AppContext.tsx'), 'utf8');
  if (!ctxSrc.includes('export const AppContext')) {
    console.log('ℹ️ Note: Exporting AppContext temporarily in memory? Checking...');
  }

  let htmlContent;
  try {
    htmlContent = await buildAdminProductsTestBundle();
  } catch (err) {
    console.error('Harness bundle error:', err.message);
    process.exit(1);
  }

  const server = await new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      if (reqPath.startsWith('/assets/')) {
        const fp = path.join(root, 'public', reqPath);
        if (fs.existsSync(fp)) {
          res.writeHead(200, { 'Content-Type': 'image/webp' });
          fs.createReadStream(fp).pipe(res);
          return;
        }
      }
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(htmlContent);
    });
    s.listen(4198, '127.0.0.1', () => resolve(s));
  });

  const browser = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto('http://127.0.0.1:4198/', { waitUntil: 'domcontentloaded' });
    await sleep(600);

    // 1. Verify switches exist in Status column (both ON and OFF visible)
    const initialState = await page.evaluate(() => {
      const switches = Array.from(document.querySelectorAll('button[role="switch"]')).map((btn) => ({
        label: btn.getAttribute('aria-label'),
        checked: btn.getAttribute('aria-checked'),
        text: btn.innerText.trim(),
      }));
      return { switches, hasFilterTabs: document.body.innerText.includes('ON / Visible (2)') && document.body.innerText.includes('OFF / Hidden (1)') };
    });

    assert(initialState.switches.length === 3, `Expected 3 switches, got ${initialState.switches.length}`);
    assert(initialState.hasFilterTabs, 'Quick filter counts ON / Visible (2) and OFF / Hidden (1) missing!');
    await page.screenshot({ path: path.join(outDir, 'admin_products_status_column.png') });
    console.log('✅ [PASS] TOGGLE-UI-1: Status column renders real clickable role="switch" ON/OFF switches & All/ON/OFF filter counts');

    // 2. Click switch #1 (Orient Aeroquiet) ON -> OFF and verify Saving state, UI update, & refresh persistence
    await page.click('button[role="switch"][aria-label*="Orient Aeroquiet"]');
    await sleep(60);
    const savingText = await page.evaluate(() => document.body.innerText.includes('Saving'));
    assert(savingText, 'Expected loading "Saving" state during async Firestore save!');
    await sleep(350);

    await page.screenshot({ path: path.join(outDir, 'admin_products_toggled_off.png') });
    const afterOff = await page.evaluate(() => {
      const btn = document.querySelector('button[role="switch"][aria-label*="Orient Aeroquiet"]');
      return { checked: btn?.getAttribute('aria-checked'), text: btn?.innerText.trim(), body: document.body.innerText };
    });
    assert(afterOff.checked === 'false' && afterOff.text === 'OFF', `Expected OFF after toggle, got ${JSON.stringify(afterOff)}`);
    console.log('✅ [PASS] TOGGLE-UI-2: Clicking ON -> OFF showed "Saving" spinner and updated switch to OFF');

    // Reload page and confirm OFF state persisted cleanly
    await page.reload({ waitUntil: 'domcontentloaded' });
    await sleep(500);
    const afterReload = await page.evaluate(() => {
      const btn = document.querySelector('button[role="switch"][aria-label*="Orient Aeroquiet"]');
      return { checked: btn?.getAttribute('aria-checked'), text: btn?.innerText.trim(), offCountVisible: document.body.innerText.includes('OFF / Hidden (2)') };
    });
    assert(afterReload.checked === 'false' && afterReload.offCountVisible, `OFF state did not persist after refresh: ${JSON.stringify(afterReload)}`);
    console.log('✅ [PASS] TOGGLE-UI-3: OFF state persisted after page refresh');

    // 3. Test Filters (OFF / Hidden vs ON / Visible vs All Products)
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      btns.find((b) => b.textContent && b.textContent.includes('OFF / Hidden'))?.click();
    });
    await sleep(200);
    const offFilteredRows = await page.evaluate(() => document.querySelectorAll('tbody tr').length);
    assert(offFilteredRows === 2, `Expected 2 rows in OFF / Hidden filter, got ${offFilteredRows}`);

    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      btns.find((b) => b.textContent && b.textContent.includes('All Products'))?.click();
    });
    await sleep(200);

    // 4. Test Error Handling when save fails
    await page.evaluate(() => { window.__failNextToggle = true; });
    await page.click('button[role="switch"][aria-label*="Orient Aeroquiet"]');
    await sleep(400);
    const errorState = await page.evaluate(() => ({
      hasInlineErr: document.body.innerText.includes('Simulated Firestore permission/network failure'),
      stillOff: document.querySelector('button[role="switch"][aria-label*="Orient Aeroquiet"]')?.getAttribute('aria-checked') === 'false',
    }));
    assert(errorState.hasInlineErr && errorState.stillOff, `Error state check failed: ${JSON.stringify(errorState)}`);
    console.log('✅ [PASS] TOGGLE-UI-4: Failed Firestore save shows clear error state without falsely flipping switch');

    // 5. Toggle back OFF -> ON cleanly
    await page.click('button[role="switch"][aria-label*="Orient Aeroquiet"]');
    await sleep(400);
    const backOn = await page.evaluate(() => {
      const btn = document.querySelector('button[role="switch"][aria-label*="Orient Aeroquiet"]');
      return { checked: btn?.getAttribute('aria-checked'), text: btn?.innerText.trim() };
    });
    assert(backOn.checked === 'true' && backOn.text === 'ON', `Expected switch back ON, got ${JSON.stringify(backOn)}`);
    console.log('✅ [PASS] TOGGLE-UI-5: Switching OFF -> ON restored visible ON state cleanly');

    console.log('\nALL ADMIN PRODUCTS ON/OFF STATUS COLUMN TESTS PASSED!');
  } catch (err) {
    console.error('ADMIN TOGGLE TEST FAILURE:', err);
    process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
})();
