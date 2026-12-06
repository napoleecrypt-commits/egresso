import { gecko, rpc, sellQuote, ADDRESS, ApiError, SOL, NATIVE, USDC } from './sources.mjs';
import { analyze } from './analyze.mjs';
import { readPnl } from './pnl.mjs';
import { phishing, bigSellers, judge, plain } from './rules.mjs';
import { readPowers, poisoning, unasked, geckoFlags, nameFlags } from './scam.mjs';
import { tracer } from './trace.mjs';
const n = v => v === null || v === undefined || v === '' ? null : Number(v);
const PROGRAMS = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'];
const soft = p => p.catch(() => null);

async function accounts(wallet) {
  const m = new Map();
  for (const programId of PROGRAMS) for (const x of (await rpc('getTokenAccountsByOwner', [wallet, { programId }, { encoding: 'jsonParsed' }])).value) {
    const i = x.account.data.parsed.info, a = m.get(i.mint) || { frozen: false, delegate: null };
    a.frozen ||= i.state === 'frozen'; a.delegate ||= i.delegate || null; m.set(i.mint, a);
  }
  return m;
}

// base: Map of mint -> first snapshot, when the agent is guarding. deep: how many of the biggest coins get the full check.
export async function scan(wallet, { base = null, deep = 10, analysis = deep > 0 } = {}) {
  if (!ADDRESS.test(wallet)) throw new ApiError(400, 'That is not a Solana address.');
  const t = tracer(), live = q => q?.state && q.state !== 'unknown';
  const kind = await soft(rpc('getAccountInfo', [wallet, { encoding: 'jsonParsed' }]));
  const v = kind?.value; if (v?.executable || v?.data?.parsed?.type === 'mint') throw new ApiError(400, v.executable ? 'That is a program address, not a wallet.' : 'That is a coin address, not a wallet. Paste the address of the wallet that holds it.');
  const [b, accts, tr, pl] = await Promise.all([t('balances', gecko(`/wallets/${wallet}/balances?networks=solana`)), soft(t('accounts', accounts(wallet))), soft(t('transfers', gecko(`/networks/solana/wallets/${wallet}/transfers`))), deep ? soft(t('pnl', gecko(`/wallets/${wallet}/pnl?networks=solana`))) : null]);
  const pnl = pl ? readPnl(pl.data.attributes) : null, pnlOf = new Map(pnl?.rows.map(r => [r.mint, r]));
  const a = b.data.attributes;
  const coins = a.balances.filter(x => ADDRESS.test(x.address || '')).map(x => { const acct = accts?.get(x.address); const native = x.address === NATIVE;
    return { src: ['balances'], mint: x.address, native, name: plain(x.name), symbol: plain(x.symbol), coingeckoId: x.coingecko_coin_id, amount: n(x.balance), raw: x.balance_raw,
      pnl: pnlOf.get(x.address) || null, price: n(x.price_usd), value: n(x.value_usd), change24h: n(x.h24_price_change_percentage), liquidity: n(x.total_reserve_in_usd),
      frozen: acct?.frozen || false, delegate: acct?.delegate || null, phishing: native ? [] : phishing({ name: x.name, symbol: x.symbol, coingeckoId: x.coingecko_coin_id, listed: !!x.coingecko_coin_id }) }; });
  let plans = 0;
  await Promise.all(coins.filter(c => c.value >= 1).slice(0, deep).map(async c => {
    c.deep = true;
    const skip = c.native || c.mint === USDC || c.mint === SOL || (!!c.coingeckoId && c.liquidity > 1e8); // only a listed coin may skip the deep checks
    const sell = c.frozen ? { state: 'frozen' } : c.mint === USDC ? { state: 'ok', usd: c.value, self: true } : t('quote', sellQuote(c.native ? SOL : c.mint, c.raw), c, live);
    const p = `/networks/solana/tokens/${c.mint}`;
    const more = analysis && !skip ? Promise.all([soft(t('pools', gecko(p + '?include=top_pools'), c)), soft(t('trend', gecko(p + '/holders_chart?days=7'), c))]) : null;
    const [info, holders, trades, exit] = await Promise.all([skip ? null : soft(t('info', gecko(p + '/info'), c)), skip ? null : soft(t('holders', gecko(p + '/top_holders?holders=40'), c)),
      skip ? null : soft(t('trades', gecko(p + '/trades?trade_volume_in_usd_greater_than=500'), c)), sell]);
    c.exit = exit;
    // Exit plan: would four smaller sells beat one big one? Only for coins where one big sell loses a lot.
    if (analysis && exit.state === 'ok' && !exit.self && c.value >= 20 && exit.usd < c.value * 0.95 && plans < 3 && /^\d+$/.test(c.raw || '')) {
      plans++; const part = await t('quote', sellQuote(c.native ? SOL : c.mint, String(BigInt(c.raw) / 4n)), c, live);
      if (part.state === 'ok' && part.usd * 4 > exit.usd * 1.01) c.plan = { parts: 4, partUsd: part.usd, allUsd: exit.usd, gain: part.usd * 4 - exit.usd };
    } c.mintAuth = info?.data.attributes.mint_authority ?? null;
    c.gecko = info ? geckoFlags(info.data.attributes) : []; c.trust = info?.data.attributes.gt_score ?? null; c.verified = !!info?.data.attributes.gt_verified;
    c.freeze = info?.data.attributes.freeze_authority ?? null; c.top10 = n(info?.data.attributes.holders?.distribution_percentage?.top_10);
    const [tok, hc] = (await more) || [], list = hc?.data?.attributes?.token_holders_list || [];
    c.extra = { major: skip, dev: info?.data.attributes.developer_holding_percentage ?? null, pools: (tok?.included || []).map(p => ({ created: p.attributes.pool_created_at, tx: p.attributes.transactions?.h24 })), holdersFirst: list[0]?.[1] ?? null, holdersLast: list.at(-1)?.[1] ?? null };
    c.sellersChecked = skip || !!(holders && trades);
    c.sellers = holders && trades ? bigSellers(c.mint, holders.data.attributes.holders, trades.data.map(t => t.attributes), wallet) : [];
  }));
  // Scam check: hidden coin powers from Solana, coins nobody bought, and fake lookalike addresses.
  const moves = (tr?.data || []).map(t => t.attributes), gifts = unasked(moves);
  const pw = await soft(t('powers', readPowers([...coins.filter(c => !c.native).map(c => c.mint), ...gifts.keys()].slice(0, 100), new Set(coins.filter(c => c.coingeckoId || c.verified || c.trust >= 60).map(c => c.mint)))));
  for (const c of coins) {
    const p = pw?.get(c.mint); if (p) { (c.src ||= []).push('powers'); c.powers = p.flags; c.mintAuth ??= p.mintAuth; c.freeze ??= p.freeze; }
    c.gift = gifts.has(c.mint) && !c.coingeckoId; if (c.frozen || c.delegate) c.src.push('accounts');
    if (c.gift) c.src.push('transfers'); if (c.pnl) c.src.push('pnl');
  }
  for (const c of coins) { const bs = base?.get?.(c.mint);
    const extra = [...(c.powers || []), ...(c.gecko || []), ...(c.gift ? [{ level: c.phishing.length ? 'danger' : 'warn', key: 'unasked', text: 'You never bought this. It was sent to you. Do not swap it or open any link it points to.' }] : [])];
    Object.assign(c, judge({ ...c, phishing: [...c.phishing, ...extra], mint: c.mintAuth }, bs ? { ...bs, mint: bs.mintAuth } : null)); delete c.phishing; delete c.powers; delete c.gecko;
    if (analysis && c.deep) c.analysis = analyze(c, c.extra); delete c.extra; }
  const held = new Set(coins.map(c => c.mint));
  // Coins sent to you that you no longer hold but that carry a trap, so you know not to go looking for them.
  const bait = [...gifts.values()].filter(g => !held.has(g.mint)).map(g => ({ ...g, flags: nameFlags(g.name, g.symbol) })).filter(g => g.flags.length).slice(0, 10);
  const poison = poisoning(wallet, moves);
  const TRAP = /^(link|bait|lookalike|honeypot|power:|unasked|frozen|delegate)/;
  const isTrap = f => TRAP.test(f.key) && f.level !== 'info';
  const traps = coins.filter(c => c.flags.some(isTrap)).map(c => ({ mint: c.mint, symbol: c.symbol, value: c.value, level: c.flags.some(f => f.level === 'danger' && TRAP.test(f.key)) ? 'danger' : 'warn', flags: c.flags.filter(isTrap) }));
  const checked = coins.filter(c => ['ok', 'none', 'frozen'].includes(c.exit?.state));
  const activity = (tr?.data || []).slice(0, 12).map(t => t.attributes).map(t => ({ dir: t.direction, symbol: plain(t.symbol), amount: n(t.amount), at: t.block_timestamp, other: t.direction === 'in' ? t.from_address : t.to_address,
    flagged: phishing({ name: t.name, symbol: t.symbol }).length > 0 || poison.some(p => p.fake === (t.direction === 'in' ? t.from_address : t.to_address)) }));
  return { wallet, pnl: pnl && { realized: pnl.realized, unknownSales: pnl.unknownSales, tokens: pnl.tokens }, activity, at: new Date().toISOString(), total: n(a.total_value_usd), holdings: a.total_holdings, shownCoins: coins.length,
    exit: { coins: checked.length, shown: checked.reduce((s, c) => s + c.value, 0), sell: checked.reduce((s, c) => s + (c.exit.state === 'ok' ? c.exit.usd : 0), 0), unknown: coins.filter(c => c.exit?.state === 'unknown').length },
    sources: t.list(), approvalsChecked: !!accts, transfersChecked: !!tr, powersChecked: !!pw, coins, bait, poison, traps };
}
