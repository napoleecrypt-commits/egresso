// The public scoreboard. Every 6 hours the agent makes a 24-hour call on Solana's trending coins, twice:
// once with Egresso's rules, once with the AI. A day later each call is checked against the real price, right or wrong.
// Nothing here is back-filled or edited after the fact.
import { gecko, SOL, USDC, ADDRESS } from './sources.mjs';
import { analyze, grade } from './analyze.mjs';
import { plain } from './rules.mjs';
import { leans } from './brain.mjs';
const H = 36e5, DAY = 24 * H, SLOT = 6 * H, KEEP = 600;
// Crash warnings started on 12 Dec 2026. Calls made before then had no warning, so they are never graded on it.
export const CRASH = -0.2, WARN_SINCE = Date.UTC(2026, 11, 12);
// The crash warning: signs that came before most big drops in the scoreboard's first checked rounds.
// A hype spike in holders, a price that already ran up hard, or a high on-chain risk score.
export function crashWarn(c, score) {
  const why = [], h0 = c.holders?.first, h1 = c.holders?.last, g = h0 > 0 && h1 !== null && h1 !== undefined ? h1 / h0 - 1 : null;
  if (g !== null && g >= 0.5) why.push(`Holders up ${Math.round(g * 100).toLocaleString('en-US')}% in about 7 days, a hype spike.`);
  if (c.change?.h24 >= 100) why.push(`Price already up ${Math.round(c.change.h24).toLocaleString('en-US')}% in 24 hours.`);
  if (score >= 25) why.push(`On-chain risk score ${score}/100.`);
  return why;
}
const n = v => v === null || v === undefined || v === '' ? null : Number(v);
const SKIP = new Set([SOL, USDC, 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB']);

// One coin's facts, the same kind the wallet scan uses.
export function readPool(p, token) {
  const a = p.attributes, t = token?.attributes || {};
  return { id: t.address, symbol: plain(t.symbol).slice(0, 20), name: plain(t.name).slice(0, 40), pool: a.address, price: n(a.base_token_price_usd), liquidity: n(a.reserve_in_usd), fdv: n(a.fdv_usd),
    change: { h1: n(a.price_change_percentage?.h1), h6: n(a.price_change_percentage?.h6), h24: n(a.price_change_percentage?.h24) },
    tx24: a.transactions?.h24 || null, tx6: a.transactions?.h6 || null, created: a.pool_created_at };
}

async function pick(get, k) {
  const t = await get('/networks/solana/trending_pools?include=base_token&duration=24h'), seen = new Set(), out = [];
  for (const p of t.data || []) {
    const tok = t.included?.find(x => x.id === p.relationships?.base_token?.data?.id), c = readPool(p, tok);
    if (!ADDRESS.test(c.id || '') || !ADDRESS.test(c.pool || '') || SKIP.has(c.id) || seen.has(c.id) || !(c.price > 0) || !(c.liquidity >= 20000)) continue;
    seen.add(c.id); out.push(c); if (out.length >= k) break;
  }
  return out;
}

export class Board {
  constructor({ store, get = gecko, ai = leans, now = Date.now }) { Object.assign(this, { store, get, ai, now }); this.cache = null; }
  async read() { return (await this.store.kvGet('board')) || { calls: [], slot: 0 }; }
  // Runs from the agent's timer. Cheap when nothing is due.
  async tick() {
    const b = await this.read(), slot = Math.floor(this.now() / SLOT) * SLOT; let changed = false;
    if (b.slot < slot) {
      let calls = null; try { calls = await this.call(); } catch {} // tried again on the next tick
      const now = await this.read(); // another visit may have finished this round meanwhile
      if (calls && now.slot < slot) { b.calls = [...calls, ...now.calls].slice(0, KEEP); b.slot = slot; changed = true; } else if (now.slot >= slot) Object.assign(b, now);
    }
    if (await this.gradeDue(b)) changed = true;
    if (changed) { await this.store.kvSet('board', b); this.cache = null; }
    return changed;
  }
  async call() {
    const coins = await pick(this.get, 10), at = this.now();
    await Promise.all(coins.map(async c => {
      const p = `/networks/solana/tokens/${c.id}`;
      const [info, hc] = await Promise.all([this.get(p + '/info').catch(() => null), this.get(p + '/holders_chart?days=7').catch(() => null)]);
      const i = info?.data?.attributes || {}, list = hc?.data?.attributes?.token_holders_list || [];
      Object.assign(c, { top10: n(i.holders?.distribution_percentage?.top_10), mintAuth: i.mint_authority ?? null, freeze: i.freeze_authority ?? null, holders: list.length ? { first: n(list[0][1]), last: n(list.at(-1)[1]) } : null });
      c.rules = analyze({ symbol: c.symbol, price: c.price, liquidity: c.liquidity, top10: c.top10, mintAuth: c.mintAuth, freeze: c.freeze, flags: [], sellersChecked: false },
        { pools: [{ created: c.created, tx: c.tx24 }], holdersFirst: c.holders?.first ?? null, holdersLast: c.holders?.last ?? null });
    }));
    const facts = coins.map(c => ({ id: c.id, symbol: c.symbol, priceUsd: c.price, poolLiquidityUsd: c.liquidity, priceChangePct: c.change, trades24h: c.tx24, trades6h: c.tx6, poolCreated: c.created,
      top10HoldPct: c.top10, holders7dAgo: c.holders?.first ?? null, holdersNow: c.holders?.last ?? null, moreCanBeMinted: c.mintAuth ? c.mintAuth !== 'no' : null, canBeFrozen: c.freeze ? c.freeze !== 'no' : null }));
    const ai = await this.ai(facts, { store: this.store }).catch(() => null);
    return coins.map(c => ({ at, id: c.id, symbol: c.symbol, name: c.name, pool: c.pool, price: c.price, liquidity: c.liquidity, change24: c.change.h24,
      rules: { outlook: c.rules.outlook, score: c.rules.score, signs: c.rules.signs.slice(0, 2), warn: crashWarn(c, c.rules.score) }, ai: ai?.[c.id] || null }));
  }
  // Checks calls that are a day old, with one price request for all of them.
  async gradeDue(b) {
    const t = this.now(), due = b.calls.filter(k => !k.result && t - k.at >= DAY);
    if (!due.length) return false;
    for (const k of due) if (t - k.at >= DAY + 12 * H) k.result = { missed: true }; // too late to be a fair 24-hour check
    const open = due.filter(k => !k.result); if (!open.length) return true;
    // Graded on the same pool the call was made on, so the price is like for like.
    const pools = [...new Set(open.map(k => k.pool))].slice(0, 30), prices = {};
    const r = await this.get(`/networks/solana/pools/multi/${pools.join(',')}`).catch(() => null);
    for (const p of r?.data || []) prices[p.attributes.address] = p.attributes.base_token_price_usd;
    for (const k of open) {
      const price = n(prices[k.pool]); if (!(price > 0)) continue;
      const g = grade({ price: k.price, outlook: 'Steady' }, price); // only the real move is needed here
      k.result = { at: t, price, move: g.move, real: g.real, crash: g.move <= CRASH, hours: Math.round((t - k.at) / H) };
      k.rules.right = k.rules.outlook === 'Unclear' ? null : k.rules.outlook === g.real;
      if (k.ai) k.ai.right = k.ai.outlook === g.real;
    }
    return true;
  }
  // What the page shows. Same numbers for everyone.
  async view() {
    if (this.cache && this.cache.until > Date.now()) return this.cache.v;
    const b = await this.read(), done = b.calls.filter(k => k.result && !k.result.missed);
    const tally = side => { const made = done.filter(k => k[side] && k[side].right !== null && k[side].right !== undefined); return { right: made.filter(k => k[side].right).length, total: made.length }; };
    const real = { Stronger: 0, Weaker: 0, Steady: 0 }; for (const k of done) real[k.result.real]++;
    const common = Object.entries(real).sort((a, b) => b[1] - a[1])[0];
    // Crash warnings: of the coins each side warned about, how many really fell 20% or more, against all checked coins.
    const live = done.filter(k => k.at >= WARN_SINCE && k.rules.warn), crashed = list => list.filter(k => k.result.crash).length;
    const side = f => { const w = live.filter(f); return { warned: w.length, crashed: crashed(w) }; };
    const crash = { since: WARN_SINCE, all: { total: live.length, crashed: crashed(live) }, rules: side(k => k.rules.warn.length > 0),
      ai: side(k => k.ai && typeof k.ai.crash === 'boolean' && k.ai.crash), quiet: side(k => k.rules.warn.length === 0) };
    const v = { at: b.calls[0]?.at ?? null, next: b.slot ? b.slot + SLOT : null, rules: tally('rules'), ai: tally('ai'), graded: done.length, missed: b.calls.filter(k => k.result?.missed).length,
      baseline: done.length ? { outlook: common[0], right: common[1], total: done.length } : null, real, crash,
      open: b.calls.filter(k => !k.result).slice(0, 20), recent: done.slice(0, 40) };
    this.cache = { until: Date.now() + 60e3, v }; return v;
  }
}
