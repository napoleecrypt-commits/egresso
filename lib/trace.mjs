// Where every number comes from. Each outside request Egresso makes is written down with what it was for,
// so the page can show, next to every figure, which service measured it and when.
export const CATALOG = {
  balances: ['CoinGecko', 'Wallet coins, prices and pool money', 'GET /onchain/wallets/{wallet}/balances?networks=solana'],
  transfers: ['CoinGecko', 'Coins sent and received', 'GET /onchain/networks/solana/wallets/{wallet}/transfers'],
  pnl: ['CoinGecko', 'Profit on past sales', 'GET /onchain/wallets/{wallet}/pnl?networks=solana'],
  info: ['CoinGecko', 'Trust score, honeypot flag, top 10 share, creator powers', 'GET /onchain/networks/solana/tokens/{coin}/info'],
  holders: ['CoinGecko', 'Biggest holders', 'GET /onchain/networks/solana/tokens/{coin}/top_holders'],
  trades: ['CoinGecko', 'Large recent trades', 'GET /onchain/networks/solana/tokens/{coin}/trades'],
  pools: ['CoinGecko', 'Price, pools and pool age', 'GET /onchain/networks/solana/tokens/{coin}?include=top_pools'],
  trend: ['CoinGecko', 'Holder count over 7 days', 'GET /onchain/networks/solana/tokens/{coin}/holders_chart'],
  accounts: ['Solana', 'Frozen coins and spending approvals', 'RPC getTokenAccountsByOwner'],
  powers: ['Solana', 'Hidden coin powers (take-back, sale tax, pause)', 'RPC getMultipleAccounts'],
  quote: ['Jupiter', 'Live price to sell into dollars', 'GET /swap/v1/quote'],
};

// t(key, promise, coin?, good?) passes the promise through and writes down whether it brought data.
export function tracer(now = () => new Date().toISOString()) {
  const log = new Map();
  const mark = (key, ok, coin) => {
    const [from, what, path] = CATALOG[key], x = log.get(key) || { key, from, what, path, ok: 0, failed: 0, at: null };
    if (ok) { x.ok++; x.at = now(); } else x.failed++; log.set(key, x);
    if (ok && coin) { coin.src ||= []; if (!coin.src.includes(key)) coin.src.push(key); }
  };
  const t = (key, p, coin, good = v => v !== null && v !== undefined) => Promise.resolve(p).then(v => { mark(key, good(v), coin); return v; }, e => { mark(key, false, coin); throw e; });
  t.list = () => [...log.values()];
  return t;
}
