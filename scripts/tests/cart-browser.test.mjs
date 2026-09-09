import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Opt-in integration test: local Store must already be running. No network writes.
test('cart SSR, hydration, navigation and local quantity changes', { skip: process.env.CART_BROWSER_TEST !== '1', timeout: 180000 }, async (t) => {
  const origin = 'http://localhost:8080';
  const kit = 'kit-pinceis-para-maquiagem-profissional-com-necessaire---12-pecas---macrilan';
  const massageador = 'massageador-facial-e-de-pescoco-multifuncional-com-fototerapia-led-e-tecnologia-ems-glowrenew';
  const profile = mkdtempSync(join(tmpdir(), 'florleve-cart-test-'));
  const chrome = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
    '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--disable-background-networking', '--user-data-dir=' + profile, 'about:blank',
  ], { windowsHide: true });
  let socket;
  try {
    const endpoint = await new Promise((resolve, reject) => {
      chrome.on('error', reject);
      chrome.stderr.on('data', (b) => { const m = b.toString().match(/DevTools listening on (ws:\/\/\S+)/); if (m) resolve(m[1]); });
      setTimeout(() => reject(Error('Chrome startup timeout')), 15000).unref();
    });
    socket = new WebSocket(endpoint);
    await new Promise((resolve) => { socket.onopen = resolve; });
    let id = 0, blocked = 0;
    const pending = new Map(), errors = [], productRequests = [];
    const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
      pending.set(++id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
    socket.onmessage = async (event) => {
      const m = JSON.parse(event.data);
      if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(Error(m.error.message)) : p.resolve(m.result); }
      if (m.method === 'Fetch.requestPaused') {
        const x = m.params;
        if (!['GET', 'HEAD', 'OPTIONS'].includes(x.request.method.toUpperCase())) {
          blocked++;
          await send('Fetch.failRequest', { requestId: x.requestId, errorReason: 'BlockedByClient' }, m.sessionId);
        } else {
          const url = new URL(x.request.url);
          if (url.pathname === '/rest/v1/products') productRequests.push(url.searchParams.get('slug'));
          await send('Fetch.continueRequest', { requestId: x.requestId }, m.sessionId);
        }
      }
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]);
    };
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const call = (method, params) => send(method, params, sessionId);
    await call('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    await call('Runtime.enable'); await call('Page.enable');
    await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    const evaluate = async (expression) => {
      const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw Error(result.exceptionDetails.text);
      return result.result?.value;
    };
    const wait = async (expression) => {
      for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await new Promise((r) => setTimeout(r, 200)); }
      throw Error('Timed out: ' + expression);
    };
    const kitVisible = `!!document.querySelector('a[href="/produto/${kit}"]')`;
    const settled = `document.querySelector('h1')?.innerText === 'Sua sacola' && !document.body.innerText.includes('Carregando sua sacola')`;
    let seedId;
    async function open(lines) {
      if (seedId) await call('Page.removeScriptToEvaluateOnNewDocument', { identifier: seedId });
      ({ identifier: seedId } = await call('Page.addScriptToEvaluateOnNewDocument', {
        source: `if(location.origin===${JSON.stringify(origin)})localStorage.setItem('florleve.cart',${JSON.stringify(JSON.stringify(lines))});`,
      }));
      await call('Page.navigate', { url: 'about:blank' });
      await wait(`location.href === 'about:blank'`);
      await call('Page.navigate', { url: origin + '/carrinho' });
      await wait(settled);
    }
    await t.test('SSR has neutral loading state without localStorage', async () => {
      const response = await fetch(origin + '/carrinho'); const html = await response.text();
      assert.equal(response.status, 200); assert.ok(html.includes('Carregando sua sacola')); assert.ok(!html.includes('Sua sacola está vazia'));
    });
    await t.test('direct empty cart', async () => { await open([]); assert.ok(await evaluate(`document.body.innerText.includes('Sua sacola está vazia')`)); });
    await t.test('direct one product qty=1', async () => { await open([{ slug: kit, qty: 1 }]); assert.ok(await evaluate(kitVisible)); });
    await t.test('direct qty=2 and badge', async () => {
      await open([{ slug: kit, qty: 2 }]); assert.ok(await evaluate(kitVisible));
      assert.equal(await evaluate(`document.querySelector('a[aria-label="Sacola de compras"]').innerText.trim()`), '2');
      assert.ok(!await evaluate(`document.body.innerText.includes('Sua sacola está vazia')`));
    });
    await t.test('refresh preserves product', async () => { await call('Page.reload'); await wait(settled + ' && ' + kitVisible); });
    await t.test('client navigation preserves product', async () => {
      await evaluate(`window.__cartMarker=1;document.querySelector('a[href*="/categoria/beleza"]').click()`);
      await wait(`location.pathname === '/categoria/beleza' && document.querySelector('h1')?.innerText === 'Beleza'`);
      await evaluate(`document.querySelector('a[aria-label="Sacola de compras"]').click()`);
      await wait(settled + ' && ' + kitVisible); assert.equal(await evaluate('window.__cartMarker'), 1);
    });
    await t.test('quantity increases and decreases without refetching products', async () => {
      const before = productRequests.length;
      await evaluate(`document.querySelector('button[aria-label="Aumentar quantidade"]').click()`);
      await wait(`document.querySelector('a[aria-label="Sacola de compras"]').innerText.trim()==='3'`);
      await evaluate(`document.querySelector('button[aria-label="Diminuir quantidade"]').click()`);
      await wait(`document.querySelector('a[aria-label="Sacola de compras"]').innerText.trim()==='2'`);
      assert.equal(productRequests.length, before);
    });
    await t.test('remove updates the empty state', async () => {
      await evaluate(`[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Remover').click()`);
      await wait(`document.body.innerText.includes('Sua sacola está vazia')`);
    });
    await t.test('unknown product follows existing provider cleanup without looping', async () => {
      await open([{ slug: 'phase6-nonexistent-product', qty: 1 }]);
      assert.ok(await evaluate(`document.body.innerText.includes('Sua sacola está vazia')`));
      const n = productRequests.length; await new Promise(r => setTimeout(r, 1000)); assert.equal(productRequests.length, n);
    });
    await t.test('multiple products use batch queries', async () => {
      const start = productRequests.length;
      await open([{ slug: kit, qty: 2 }, { slug: massageador, qty: 1 }]);
      assert.ok(await evaluate(kitVisible)); assert.ok(await evaluate(`!!document.querySelector('a[href="/produto/${massageador}"]')`));
      const requests = productRequests.slice(start);
      assert.ok(requests.length > 0); assert.ok(requests.every(filter => filter?.includes(kit) && filter.includes(massageador)));
      // Page resolves once; provider hydration may run twice in development
      // StrictMode. Every request must contain the entire set, never one per item.
      assert.ok(requests.length <= 3);
      console.log(JSON.stringify({ batchProductRequests: requests.length, slugsPerRequest: 2 }));
    });
    const broken = await evaluate(`[...document.images].filter(i=>i.complete&&!i.naturalWidth&&i.currentSrc).length`);
    assert.equal(broken, 0); assert.deepEqual(errors, []);
    console.log(JSON.stringify({ runtimeErrors: errors.length, brokenImages: broken, blockedNetworkWrites: blocked, remoteWrites: 0 }));
    await send('Browser.close');
  } finally { socket?.close(); chrome.kill(); }
});
