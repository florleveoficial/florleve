import test from 'node:test';
import assert from 'node:assert/strict';

const verifiedRedirectMap = new Map([
  ['kit-pinceis-para-maquiagem-profissional-com-necessaire---12-pecas---macrilan', 'brushpro-12-kit-de-pinceis-com-necessaire'],
  ['massageador-facial-e-de-pescoco-multifuncional-com-fototerapia-led-e-tecnologia-ems-glowrenew', 'sculptface-ems-massageador-facial-pescoco'],
]);

function resolveLegacySlugRedirect(slug, redirects) {
  if (!slug || typeof slug !== 'string') return null;
  const normalized = slug.trim().toLowerCase();
  if (!normalized) return null;
  const target = redirects.get(normalized);
  if (!target || target === normalized) return null;
  return target;
}

test('verified legacy slugs resolve to the current product slugs exactly once', () => {
  assert.equal(
    resolveLegacySlugRedirect('kit-pinceis-para-maquiagem-profissional-com-necessaire---12-pecas---macrilan', verifiedRedirectMap),
    'brushpro-12-kit-de-pinceis-com-necessaire',
  );
  assert.equal(
    resolveLegacySlugRedirect('massageador-facial-e-de-pescoco-multifuncional-com-fototerapia-led-e-tecnologia-ems-glowrenew', verifiedRedirectMap),
    'sculptface-ems-massageador-facial-pescoco',
  );
});

test('unknown slugs do not redirect', () => {
  assert.equal(resolveLegacySlugRedirect('produto-que-nao-existe', verifiedRedirectMap), null);
});

test('redirects do not create a redirect chain', () => {
  const next = resolveLegacySlugRedirect('massageador-facial-e-de-pescoco-multifuncional-com-fototerapia-led-e-tecnologia-ems-glowrenew', verifiedRedirectMap);
  assert.ok(next);
  assert.notEqual(next, 'massageador-facial-e-de-pescoco-multifuncional-com-fototerapia-led-e-tecnologia-ems-glowrenew');
  assert.equal(resolveLegacySlugRedirect(next, verifiedRedirectMap), null);
});
