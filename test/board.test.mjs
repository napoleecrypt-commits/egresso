import test from 'node:test';
import assert from 'node:assert/strict';
import { Board } from '../lib/board.mjs';
import { memoryStore } from '../lib/store.mjs';
const pool = (id, price) => ({ id: 'p' + id, attributes: { address: id === 'A' ? '3xwCGDWimy9xYBiWBbjwfhsSMsVbVdGMFeapBBbve391' : 'pool' + id, base_token_price_usd: String(price), reserve_in_usd: '90000', price_change_percentage: { h24: '5' }, transactions: { h24: { buyers: 900, sellers: 300 } }, pool_created_at: '2026-11-01T00:00:00Z' }, relationships: { base_token: { data: { id: 't' + id } } } });
test('calls are made once per 6 hours, then graded a day later on the same pool', async () => {
  let t = Date.UTC(2026, 11, 3, 1), price = 1, asked = 0;
  const get = async p => {
    if (p.startsWith('/networks/solana/trending_pools')) return { data: [pool('A', price)], included: [{ id: 'tA', attributes: { address: 'F48FcVZSX7yj17mN8ig4GQKY6gM4QK3gzRgxTrTegam4', symbol: 'AAA', name: 'A coin' } }] };
    if (p.includes('/holders_chart')) return { data: { attributes: { token_holders_list: [['d', 100], ['d', 120]] } } };
    if (p.includes('/pools/multi/')) return { data: [{ attributes: { address: '3xwCGDWimy9xYBiWBbjwfhsSMsVbVdGMFeapBBbve391', base_token_price_usd: String(price) } }] };
    return { data: { attributes: {} } };
  };
  const b = new Board({ store: memoryStore(), get, ai: async () => { asked++; return { F48FcVZSX7yj17mN8ig4GQKY6gM4QK3gzRgxTrTegam4: { outlook: 'Weaker', why: 'x' } }; }, now: () => t });
  await b.tick(); await b.tick(); assert.equal(asked, 1);
  let v = await b.view(); assert.equal(v.open.length, 1); assert.equal(v.open[0].rules.outlook, 'Stronger');
  t += 25 * 36e5; price = 1.2; b.cache = null; await b.tick(); b.cache = null; v = await b.view();
  assert.deepEqual([v.rules.right, v.rules.total, v.ai.right, v.ai.total], [1, 1, 0, 1]);
  assert.equal(v.baseline.outlook, 'Stronger'); assert.equal(v.recent[0].result.real, 'Stronger');
});
test('a call nobody could check in time counts as missed, not right or wrong', async () => {
  let t = Date.UTC(2026, 11, 3, 1);
  const get = async p => p.startsWith('/networks/solana/trending_pools') ? { data: [pool('A', 1)], included: [{ id: 'tA', attributes: { address: 'F48FcVZSX7yj17mN8ig4GQKY6gM4QK3gzRgxTrTegam4', symbol: 'AAA' } }] } : p.includes('/pools/multi/') ? { data: [] } : { data: { attributes: {} } };
  const b = new Board({ store: memoryStore(), get, ai: async () => null, now: () => t });
  await b.tick(); t += 37 * 36e5; await b.tick(); b.cache = null; const v = await b.view(); assert.equal(v.missed, 1); assert.equal(v.rules.total, 0);
});
test('crash warnings: hype spike warns, graded as a crash at -20%, counted only from 12 Dec', async () => {
  const { crashWarn } = await import('../lib/board.mjs');
  assert.equal(crashWarn({ holders: { first: 100, last: 160 }, change: { h24: 10 } }, 0).length, 1);
  assert.equal(crashWarn({ holders: { first: 100, last: 110 }, change: { h24: 150 } }, 30).length, 2);
  assert.equal(crashWarn({ holders: { first: 100, last: 110 }, change: { h24: 10 } }, 5).length, 0);
  let t = Date.UTC(2026, 11, 13, 1), price = 1;
  const get = async p => {
    if (p.startsWith('/networks/solana/trending_pools')) return { data: [pool('A', price)], included: [{ id: 'tA', attributes: { address: 'F48FcVZSX7yj17mN8ig4GQKY6gM4QK3gzRgxTrTegam4', symbol: 'AAA' } }] };
    if (p.includes('/holders_chart')) return { data: { attributes: { token_holders_list: [['d', 100], ['d', 300]] } } };
    if (p.includes('/pools/multi/')) return { data: [{ attributes: { address: '3xwCGDWimy9xYBiWBbjwfhsSMsVbVdGMFeapBBbve391', base_token_price_usd: String(price) } }] };
    return { data: { attributes: {} } };
  };
  const b = new Board({ store: memoryStore(), get, ai: async () => ({ F48FcVZSX7yj17mN8ig4GQKY6gM4QK3gzRgxTrTegam4: { outlook: 'Weaker', crash: false, why: 'x' } }), now: () => t });
  await b.tick(); t += 25 * 36e5; price = 0.7; await b.tick(); b.cache = null; const v = await b.view();
  assert.deepEqual(v.crash.rules, { warned: 1, crashed: 1 }); assert.deepEqual(v.crash.ai, { warned: 0, crashed: 0 }); assert.deepEqual(v.crash.all, { total: 1, crashed: 1 });
});
