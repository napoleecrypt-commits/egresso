import { tracer } from './trace.mjs';
import { coins as cg, gecko, buyQuote, sellQuote, ApiError, ADDRESS, USDC } from './sources.mjs';
import { plain } from './rules.mjs';
import { readPowers, geckoFlags, nameFlags, verdict } from './scam.mjs';
const n = v => v === null || v === undefined || v === '' ? null : Number(v);
const cache = new Map();
function cached(key, ms, fn) {
  const hit = cache.get(key); if (hit && hit.until > Date.now()) return hit.value;
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  const value = fn(); cache.set(key, { until: Date.now() + ms, value }); value.catch(() => cache.delete(key)); return value;
}
export const MIN_VOLUME = 100000;
export function rank(list) {
  const ok = list.filter(c => n(c.total_volume) >= MIN_VOLUME && n(c.price_change_percentage_24h) !== null && n(c.current_price) > 0);
  const row = c => ({ id: c.id, symbol: plain(c.symbol).toUpperCase(), name: plain(c.name), image: c.image, price: n(c.current_price), change: n(c.price_change_percentage_24h), volume: n(c.total_volume), cap: n(c.market_cap),
    spark: (c.sparkline_in_7d?.price || []).filter((_, i) => i % 6 === 0) });
  const up = [...ok].sort((a, b) => b.price_change_percentage_24h - a.price_change_percentage_24h);
  return { gainers: up.filter(c => c.price_change_percentage_24h > 0).slice(0, 10).map(row), losers: up.filter(c => c.price_change_percentage_24h < 0).reverse().slice(0, 10).map(row), all: new Map(ok.map(c => [c.id, row(c)])) };
}
const load = () => cached('market', 5 * 60e3, async () => {
  const [m, t, news] = await Promise.all([cg('/coins/markets?vs_currency=usd&category=solana-ecosystem&order=volume_desc&per_page=250&page=1&sparkline=true'),
    gecko('/networks/solana/trending_pools?include=base_token').catch(() => null), cg('/news?per_page=6').catch(() => null)]);
  const r = rank(m), seen = new Set(), trending = [];
  for (const p of t?.data || []) {
    const a = t.included?.find(x => x.id === p.relationships.base_token.data.id)?.attributes, id = a?.coingecko_coin_id;
    if (!id || seen.has(id) || !r.all.has(id)) continue; seen.add(id); trending.push(r.all.get(id));
  }
  return { at: Date.now(), gainers: r.gainers, losers: r.losers, trending: trending.slice(0, 10), ids: new Set(r.all.keys()),
    news: (Array.isArray(news) ? news : news?.data || []).filter(x => /^https:\/\//.test(x.url)).slice(0, 5).map(x => ({ title: plain(x.title), url: x.url, source: plain(x.source_name), at: x.posted_at })) };
});
export const market = async () => { const { ids, ...rest } = await load(); return rest; };
export async function coin(id) {
  if (!/^[a-z0-9][a-z0-9-._]{0,80}$/.test(id || '') || !(await load()).ids.has(id)) throw new ApiError(404, 'That coin is not on this list.');
  return cached('c:' + id, 2 * 60e3, async () => {
    const c = await cg(`/coins/${encodeURIComponent(id)}?localization=false&tickers=false&community_data=false&developer_data=false`), mint = ADDRESS.test(c.platforms?.solana || '') ? c.platforms.solana : null;
    const [info, trip] = await Promise.all([mint ? gecko(`/networks/solana/tokens/${mint}/info`).catch(() => null) : null, mint ? roundTrip(mint) : { state: 'unknown' }]);
    const a = info?.data.attributes || {}, m = c.market_data || {};
    return { id, name: plain(c.name), symbol: plain(c.symbol).toUpperCase(), mint, price: n(m.current_price?.usd), cap: n(m.market_cap?.usd), volume: n(m.total_volume?.usd), change7d: n(m.price_change_percentage_7d), fromHigh: n(m.ath_change_percentage?.usd),
      holders: n(a.holders?.count), top10: n(a.holders?.distribution_percentage?.top_10), mintAuth: a.mint_authority ?? null, freeze: a.freeze_authority ?? null, trip };
  });
}
// What $100 in, then straight back out, would return.
async function roundTrip(mint) {
  const buy = await buyQuote(mint, 100e6);
  if (buy.state !== 'ok') return { state: buy.state };
  const sell = await sellQuote(mint, buy.out);
  return sell.state === 'ok' ? { state: 'ok', usd: sell.usd } : { state: sell.state };
}

// "Check a coin before you swap": everything we can find about one coin, as one verdict. Never a promise that it is safe.
export function checkCoin(mint) {
  if (!ADDRESS.test(mint || '')) throw new ApiError(400, 'That is not a Solana coin address.');
  return cached('k:' + mint, 2 * 60e3, async () => {
    const tr = tracer(), live = q => q?.state && q.state !== 'unknown';
    const info = await tr('info', gecko(`/networks/solana/tokens/${mint}/info`)).catch(() => null), a = info?.data?.attributes || {}, listed = !!a.coingecko_coin_id; // listing first: it changes how powers are read
    const known = listed || !!a.gt_verified || Number(a.gt_score) >= 60; // an established issuer may be required to keep these powers
    const pw = await tr('powers', readPowers([mint], known ? new Set([mint]) : new Set())).catch(() => { throw new ApiError(502, 'Solana did not answer. Try again in a minute.'); });
    const p = pw.get(mint); if (!p) throw new ApiError(404, "That address is not a coin. Paste the coin's address (its mint), not a wallet.");
    const [tok, trip] = await Promise.all([tr('pools', gecko(`/networks/solana/tokens/${mint}?include=top_pools`)).catch(() => null), mint === USDC ? { state: 'self' } : tr('quote', roundTrip(mint), null, live)]);
    const t = tok?.data?.attributes || {};
    const pools = (tok?.included || []).map(x => x.attributes), liq = n(t.total_reserve_in_usd), born = pools.map(x => Date.parse(x.pool_created_at)).filter(Boolean), top10 = n(a.holders?.distribution_percentage?.top_10) || null; // 0 means CoinGecko has no split yet
    const from = (src, list) => list.map(x => ({ ...x, src }));
    const f = [...from('info', nameFlags(a.name ?? t.name, a.symbol ?? t.symbol, listed)), ...from('powers', p.flags), ...from('info', geckoFlags(a))];
    const SRC = { trip: 'quote', mint: 'powers', freeze: 'powers', liq: 'pools', new: 'pools', top: 'info', unlisted: 'info' }, add = (level, key, text) => f.push({ level, key, text, src: SRC[key] });
    if (trip.state === 'none') add('danger', 'trip', 'No way back out: a test of buying $100 found no route to sell it.');
    else if (trip.state === 'ok') { const back = trip.usd; add(back < 50 ? 'danger' : back < 90 ? 'warn' : 'info', 'trip', `A test of buying $100 and selling it straight back returns ${back < 0.01 ? 'under $0.01' : '$' + back.toFixed(2)}.`); }
    else if (trip.state === 'self') f.push({ level: 'info', key: 'trip', text: 'This is the dollar coin the buy-and-sell test uses, so the test does not apply.' });
    else add('info', 'trip', 'The buy-and-sell test could not run right now.');
    if (p.mintAuth === 'yes') add(known ? 'info' : 'warn', 'mint', 'More of it can be created at any time.');
    if (p.freeze === 'yes') add(known ? 'info' : 'warn', 'freeze', 'Its creator can freeze it in your wallet.');
    if (liq !== null && liq < 10000) add('warn', 'liq', `Only $${Math.round(liq).toLocaleString('en-US')} sits in its pools.`);
    if (born.length && Date.now() - Math.min(...born) < 864e5) add('warn', 'new', 'Its oldest pool is under a day old.');
    if (top10 !== null && top10 >= 80) add('warn', 'top', `Its top 10 wallets hold ${top10.toFixed(1)}%.`);
    if (!listed) add('info', 'unlisted', 'CoinGecko has no coin page for it.');
    const order = ['danger', 'warn', 'info'];
    return { mint, name: plain(a.name ?? t.name).slice(0, 60), symbol: plain(a.symbol ?? t.symbol).slice(0, 20), listed, price: n(t.price_usd), liquidity: liq, top10, holders: n(a.holders?.count), trust: n(a.gt_score), program: p.program, trip,
      sources: tr.list(), verdict: verdict(f), flags: f.sort((x, y) => order.indexOf(x.level) - order.indexOf(y.level)) };
  });
}
