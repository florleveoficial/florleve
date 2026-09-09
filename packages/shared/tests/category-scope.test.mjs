import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { resolve } from 'node:path';

test('category promises are isolated per load and preserve fallback and image overlay', async (t) => {
  const original = globalThis.fetch;
  let fail = false;
  let calls;
  const row = { id: 'category-1', slug: 'beleza', name: 'Beleza', description: '', active: true, image_path: 'categories/current.png' };
  globalThis.fetch = async (input, init) => {
    assert.equal(init?.method ?? 'GET', 'GET');
    const url = new URL(typeof input === 'string' ? input : input.url);
    const worker = !url.pathname.startsWith('/rest/');
    calls[worker ? 'worker' : 'supabase']++;
    return new Response(JSON.stringify(worker ? (fail ? { ok: false } : { ok: true, data: [{ ...row, image: 'https://cdn.invalid/old.png' }] }) : [row]), {
      status: worker && fail ? 503 : 200, headers: { 'Content-Type': 'application/json' },
    });
  };
  const server = await createServer({ configFile: false, envDir: false, appType: 'custom', server: { middlewareMode: true },
    resolve: { alias: { '@florleve/shared': resolve('packages/shared/src') } },
    define: Object.fromEntries(Object.entries({ VITE_SUPABASE_URL: 'https://fake.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'fake', VITE_CLOUDFLARE_API_URL: 'https://worker.test', VITE_USE_CLOUDFLARE_CATEGORIES: 'true', VITE_USE_R2_STORAGE: 'false' }).map(([k,v]) => ['import.meta.env.' + k, JSON.stringify(v)])),
  });
  try {
    const { createCategoryScope, getScopedPublicCategories, getScopedWorkerCategories } = await server.ssrLoadModule('/apps/store/src/lib/category-scope.ts');
    const { getCategories } = await server.ssrLoadModule('/apps/store/src/lib/repositories.ts');
    await t.test('parallel and sequential consumers share each source once', async () => {
      calls = { worker: 0, supabase: 0 };
      const scope = createCategoryScope();
      assert.equal(JSON.stringify(scope), '{"kind":"category-load"}', 'request functions must not enter router hydration data');
      const [a, b] = await Promise.all([getCategories(scope), getCategories(scope)]);
      assert.deepEqual(a, b);
      assert.match(a[0].image, /categories\/current\.png$/);
      await getCategories(scope);
      await getScopedPublicCategories(scope);
      await getScopedWorkerCategories(scope);
      assert.deepEqual(calls, { worker: 1, supabase: 1 });
    });
    await t.test('independent loads do not share results', async () => {
      calls = { worker: 0, supabase: 0 };
      await Promise.all([getCategories(createCategoryScope()), getCategories(createCategoryScope())]);
      assert.deepEqual(calls, { worker: 2, supabase: 2 });
    });
    await t.test('Worker failure preserves Supabase fallback without duplicate retries', async () => {
      calls = { worker: 0, supabase: 0 }; fail = true;
      const scope = createCategoryScope();
      const results = await Promise.all([getCategories(scope), getCategories(scope)]);
      assert.equal(results[0][0].slug, 'beleza');
      assert.deepEqual(results[0], results[1]);
      assert.deepEqual(calls, { worker: 1, supabase: 1 });
    });
    await t.test('next load retries after a failed request', async () => {
      calls = { worker: 0, supabase: 0 }; fail = false;
      assert.equal((await getCategories(createCategoryScope()))[0].slug, 'beleza');
      assert.deepEqual(calls, { worker: 1, supabase: 1 });
    });
  } finally { await server.close(); globalThis.fetch = original; }
});
