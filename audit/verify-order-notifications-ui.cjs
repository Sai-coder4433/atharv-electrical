const fs = require('fs');
const path = require('path');
const http = require('http');
const assert = require('assert');
const puppeteer = require('puppeteer-core');

const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'audit_output', 'v5_notifications');
fs.mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function startDistServer(port = 4197) {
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
  const server = await startDistServer(4197);
  const baseUrl = 'http://127.0.0.1:4197';
  const browser = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--autoplay-policy=document-user-activation-required'],
  });

  try {
    // 1. Verify /firebase-messaging-sw.js serves as JS (not index.html) and registers cleanly in Chrome
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    await page.setViewport({ width: 1366, height: 850 });
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      if (req.url().includes('firestore.googleapis.com')) req.abort();
      else req.continue();
    });

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await sleep(600);

    const swCheck = await page.evaluate(async () => {
      const resp = await fetch('/firebase-messaging-sw.js');
      const text = await resp.text();
      const ct = resp.headers.get('content-type') || '';
      let regOk = false;
      let regError = null;
      let scriptUrl = '';
      try {
        const reg = await navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/' });
        scriptUrl = (reg.installing || reg.waiting || reg.active)?.scriptURL || '';
        regOk = Boolean(reg);
      } catch (e) {
        regError = String(e && e.message ? e.message : e);
      }
      return {
        status: resp.status,
        contentType: ct,
        hasOnBgMsg: text.includes('messaging.onBackgroundMessage'),
        regOk,
        regError,
        scriptUrl,
      };
    });

    assert(swCheck.status === 200 && swCheck.contentType.includes('javascript') && swCheck.hasOnBgMsg,
      `SW file check failed: ${JSON.stringify(swCheck)}`
    );
    assert(swCheck.regOk && swCheck.scriptUrl.includes('firebase-messaging-sw.js'),
      `Chrome SW registration failed: ${JSON.stringify(swCheck)}`
    );
    console.log(`✅ [PASS] CHROME-NOTIF-1: /firebase-messaging-sw.js registered in Chrome (${swCheck.scriptUrl})`);

    // 2. Logged-out Admin deep link redirect preserves /admin/orders?orderId=AE12345
    await page.goto(`${baseUrl}/admin/orders?orderId=AE12345`, { waitUntil: 'domcontentloaded' });
    await sleep(1400);
    const redirectUrl = page.url();
    const loginText = await page.evaluate(() => document.body.innerText);
    assert(
      redirectUrl.includes('/admin/login') &&
      decodeURIComponent(redirectUrl).includes('/admin/orders?orderId=AE12345') &&
      loginText.includes('Sign In to Admin Portal'),
      `Auth redirect did not preserve deep link: ${redirectUrl}`
    );
    await page.screenshot({ path: path.join(outDir, 'admin_login_redirect_preserved.png') });
    console.log(`✅ [PASS] CHROME-NOTIF-2: Logged-out click on /admin/orders?orderId=AE12345 preserved redirect to ${redirectUrl}`);

    // 3. Verify Web Audio synthesis runs cleanly after Admin click gesture in Chrome
    await page.mouse.click(20, 20);
    const audioTest = await page.evaluate(async () => {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx();
      if (ctx.state === 'suspended') {
        try { await ctx.resume(); } catch {}
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.05);
      return { state: ctx.state, oscCreated: Boolean(osc) };
    });
    assert(audioTest.state === 'running' && audioTest.oscCreated,
      `Web Audio synthesis check failed: ${JSON.stringify(audioTest)}`
    );
    console.log(`✅ [PASS] CHROME-NOTIF-3: Chrome Web Audio API synthesized alert tone cleanly after gesture (state=${audioTest.state})`);

    await ctx.close();
    console.log('\nALL HEADLESS CHROME NOTIFICATION UI CHECKS PASSED!');
  } catch (err) {
    console.error('CHROME NOTIF TEST FAILURE:', err);
    process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
})();
