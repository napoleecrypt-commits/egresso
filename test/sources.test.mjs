import test from 'node:test';
import assert from 'node:assert/strict';
import { tracer } from '../lib/trace.mjs';
import { grounded } from '../lib/brain.mjs';

test('every request is written down with its source, and a coin lists the ones that fed it', async () => {
  const t = tracer(() => 'T'), coin = {};
  await t('info', Promise.resolve({ ok: 1 }), coin);
  await t('quote', Promise.resolve({ state: 'unknown' }), coin, q => q.state !== 'unknown');
  await assert.rejects(t('holders', Promise.reject(new Error('down')), coin));
  assert.deepEqual(coin.src, ['info']);
  const list = Object.fromEntries(t.list().map(x => [x.key, x]));
  assert.equal(list.info.from, 'CoinGecko'); assert.equal(list.info.ok, 1); assert.equal(list.info.at, 'T');
  assert.equal(list.quote.from, 'Jupiter'); assert.equal(list.quote.failed, 1); assert.equal(list.holders.failed, 1);
});

test('AI sentences with a number we never measured are removed', () => {
  const f = { coins: [{ valueUsd: 1234.56, sellAllLosesPct: 50.4, poolLiquidityUsd: 45200 }] };
  const r = grounded('Selling all loses about 50%. The pool holds $45.2K, worth $1,235 to you. It could fall 37% tomorrow. Wait 24 hours.', f);
  assert.equal(r.text, 'Selling all loses about 50%. The pool holds $45.2K, worth $1,235 to you. Wait 24 hours.');
  assert.equal(r.removed, 1);
  assert.equal(grounded('Nothing to report.', f).numbers, 0);
});
