import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'vite';

test('product image writes upload binary first and never persist data URLs', async () => {
  const nativeFetch = globalThis.fetch;
  const requests = [];
  let uploadFails = false;
  let databaseFails = false;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const method = init.method ?? 'GET';
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
    requests.push({ url, method, body });
    const json = (data, status = 200) => new Response(JSON.stringify(data), {
      status, headers: { 'Content-Type': 'application/json' },
    });
    if (url.pathname.startsWith('/storage/v1/object/')) {
      if (method === 'DELETE') return json([]);
      if (uploadFails) return json({ message: 'Upload denied', error: 'Unauthorized', statusCode: '403' }, 403);
      assert.ok(body instanceof Blob || body instanceof FormData);
      return json({ Key: url.pathname });
    }
    if (url.pathname === '/rest/v1/product_images') {
      if (method === 'GET') return json({ product_id: 'test-product' });
      if (databaseFails) return json({ message: 'Write denied', code: '42501' }, 403);
      assert.ok(!/^data:/i.test(body.storage_path));
      assert.ok(body.storage_path.length < 2048);
      return json({ id: 'test-image', ...body });
    }
    throw new Error(`Unexpected request: ${url.pathname}`);
  };
  const server = await createServer({
    configFile: false, envDir: false,
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('https://image-test.supabase.co'),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify('test-public-key'),
    },
    server: { middlewareMode: true }, appType: 'custom',
  });
  try {
    const catalog = await server.ssrLoadModule('/packages/shared/src/lib/catalog-db.ts');
    const dataUrl = 'data:image/png;base64,iVBORw0KGgo=';
    const added = await catalog.addProductImage('test-product', dataUrl, false, 3);
    assert.match(added.storage_path, /^products\/test-product\/[\w-]+\.png$/);
    assert.equal(added.is_primary, false);
    assert.equal(added.sort_order, 3);
    assert.equal(requests[0].method, 'POST');
    assert.match(requests[0].url.pathname, /\/storage\/v1\/object\/product-images\//);
    assert.equal(requests[1].url.pathname, '/rest/v1/product_images');
    const updated = await catalog.updateProductImage('test-image', dataUrl);
    assert.match(updated.storage_path, /^products\/test-product\//);
    const blobImage = await catalog.addProductImage('test-product', new Blob(['image'], {type:'image/webp'}));
    assert.match(blobImage.storage_path, /\.webp$/);
    await catalog.addProductImage('test-product', new File(['image'], 'test.png', {type:'image/png'}));
    const beforeReference = requests.length;
    await catalog.addProductImage('test-product', 'products/test-product/existing.png');
    assert.equal(requests.length, beforeReference + 1);
    uploadFails = true;
    const beforeFailure = requests.length;
    await assert.rejects(catalog.addProductImage('test-product', dataUrl), /Storage/);
    assert.equal(requests.length, beforeFailure + 1, 'failed upload must not insert a row');
    const beforeUpdateFailure = requests.length;
    await assert.rejects(catalog.updateProductImage('test-image', dataUrl), /Storage/);
    assert.ok(requests.slice(beforeUpdateFailure).every((r) => r.method !== 'PATCH'));
    uploadFails = false;
    const beforeInvalid = requests.length;
    await assert.rejects(catalog.addProductImage('test-product', 'data:text/plain;base64,YQ=='));
    await assert.rejects(catalog.addProductImage('test-product', 'BLOB:local-preview'));
    await assert.rejects(catalog.addProductImage('test-product', new Blob(['x'], {type:'image/svg+xml'})));
    await assert.rejects(catalog.addProductImage('test-product', new Blob([new Uint8Array(5242881)], {type:'image/png'})));
    assert.equal(requests.length, beforeInvalid);
    databaseFails = true;
    await assert.rejects(catalog.addProductImage('test-product', dataUrl));
    assert.equal(requests.at(-1).method, 'DELETE', 'failed DB write cleans up new upload');
    assert.equal(catalog.resolveProductImageUrl(dataUrl), dataUrl, 'legacy reads remain supported');
  } finally {
    await server.close();
    globalThis.fetch = nativeFetch;
  }
});
