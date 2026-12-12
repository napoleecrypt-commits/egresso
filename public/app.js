import { gauge, curve } from '/gauge.js';
import { startMarket } from '/market.js';
import { coin } from '/coin.js';
const $ = s => document.querySelector(s);
// Coin names are written by strangers, so everything goes in as text, never as HTML.
function el(tag, p = {}, ...kids) { const e = Object.assign(document.createElement(tag), p); e.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false)); return e; }
const usd = v => v === null || v === undefined ? 'no price' : v > 0 && v < 0.01 ? 'under $0.01' : '$' + v.toLocaleString('en-US', { minimumFractionDigits: v < 1000 && v % 1 ? 2 : 0, maximumFractionDigits: v < 1000 ? 2 : 0 });
const signed = v => v === null ? 'unknown' : Math.abs(v) < 0.01 ? '$0' : (v < 0 ? '-' : '+') + usd(Math.abs(v));
const SOL = 'So11111111111111111111111111111111111111112', USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const short = a => a ? a.slice(0, 4) + '…' + a.slice(-4) : 'unknown';
const stat = (k, v, c = '') => el('div', {}, el('span', { className: 'mut' }, k), el('b', { className: c }, v));
async function call(path, opt) { let r; try { r = await fetch(path, opt); } catch { throw new Error('No connection. Try again.'); } const j = await r.json(); if (!r.ok) throw Object.assign(new Error(j.error), { status: r.status }); return j; }
const ids = () => { try { return JSON.parse(localStorage.getItem('bg') || '[]'); } catch { return []; } };
const keep = v => { try { localStorage.setItem('bg', JSON.stringify(v)); } catch {} };

const shareOf = c => c.exit?.state === 'none' || c.flags.some(f => f.key === 'frozen') ? 0 : c.exit?.state === 'ok' && c.value > 0 ? c.exit.usd / c.value : null;
function risk(c) {
  const a = c.analysis; if (!a) return null;
  const tone = a.level === 'Low' ? 'OK' : a.level === 'Medium' ? 'WATCH' : 'DANGER', bar = el('div', { className: 'rbar ' + tone }); bar.append(el('i')); bar.firstChild.style.width = Math.max(3, a.score) + '%';
  return el('div', { className: 'risk' }, el('p', { className: 'rtop' }, el('span', {}, 'Risk ', el('b', { className: tone }, `${a.score}/100 ${a.level}`)), el('span', { className: 'mut' }, `${a.confidence} confidence`)), bar,
    el('p', { className: 'call' }, el('b', {}, a.action), el('span', {}, a.reason)), el('p', {}, '24h outlook: ', el('b', {}, a.outlook)),
    el('details', {}, el('summary', {}, 'Why, from on-chain data'), el('ul', {}, a.why.map(w => el('li', {}, el('b', {}, w.points ? '+' + w.points : '0'), el('span', {}, w.text, ' ', el('em', {}, w.source)))), a.signs.map(t => el('li', {}, el('b', {}, '~'), el('span', {}, t, ' ', el('em', {}, 'CoinGecko'))))), a.missing.length > 0 && el('p', { className: 'mut' }, 'No data on: ' + a.missing.join(', ') + '.')));
}
// One verdict per coin, used by both the card and the counts above it.
const stateOf = c => c.flags.some(f => f.level === 'danger') ? 'DANGER' : c.analysis ? { Low: 'OK', Medium: 'WATCH' }[c.analysis.level] || 'DANGER' : c.deep || c.flags.length ? c.status : 'UNCHECKED';
let plans = {};
// Where every number came from. sources: the list the server returns; keys: which of them fed this figure.
const when = iso => iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
function srcLine(keys, sources) {
  const by = {}; for (const k of keys || []) { const x = sources.find(y => y.key === k); if (x) (by[x.from] ||= []).push(x.what.toLowerCase()); }
  const parts = Object.entries(by); if (!parts.length) return null;
  return el('p', { className: 'src', title: parts.map(([from, what]) => from + ': ' + what.join(', ')).join('\n') }, el('span', {}, 'Data'), ...parts.flatMap(([from, what], i) => [i ? ' · ' : '', el('b', {}, from), what.length > 1 ? ` ${what.length} feeds` : '']));
}
function sourcesCard(list, title = 'Where every number comes from') {
  if (!list?.length) return null;
  return el('details', { className: 'card sources' }, el('summary', {}, el('b', {}, title), el('span', { className: 'mut' }, ` ${list.filter(x => x.from === 'CoinGecko' && x.ok).length} CoinGecko feeds, ${list.filter(x => x.from !== 'CoinGecko' && x.ok).length} others`)),
    el('p', { className: 'mut' }, 'Every figure on this page comes from one of these live reads. Risk scores are Egresso\'s own rules applied to them. The AI never adds a number: any AI sentence with a number that is not in this data is removed before you see it.'),
    el('div', { className: 'srcs' }, list.map(x => el('div', { className: 'srow2' }, el('span', { className: 'who ' + x.from.toLowerCase() }, x.from), el('div', {}, el('b', {}, x.what), el('code', {}, x.path)),
      el('span', { className: x.ok ? 'ok' : 'warn' }, x.ok ? `✓ ${x.ok > 1 ? x.ok + ' reads' : 'read'} ${when(x.at)}` : 'no answer')))));
}
function coinCard(c) {
  const share = shareOf(c), state = stateOf(c), ai = plans[c.mint];
  const says = c.exit?.self ? 'Already dollars' : share === null ? 'Exit not checked' : share === 0 ? (c.exit?.state === 'frozen' ? 'Frozen, cannot sell' : 'No way out right now') : `You could get ${usd(c.exit.usd)} out`;
  return el('div', { className: 'coin' }, gauge(share, says), el('div', {}, el('div', { className: 'head' }, el('b', {}, c.symbol || 'Unknown'), el('span', {}, usd(c.value))),
    el('p', { className: 'tag ' + state }, says), ai && el('p', { className: 'aiplan' }, el('b', {}, 'AI plan '), ai),
    c.plan && el('p', { className: 'plan' }, `Selling a quarter now gets about ${usd(c.plan.partUsd)}. Four quarters could bring about ${usd(c.plan.partUsd * 4)}, ${usd(c.plan.gain)} more than selling all at once, but only if the pool refills between sells. It may not.`),
    risk(c) || c.flags.map(f => el('p', { className: f.level }, f.text)),
    c.pnl && c.mint !== USDC && el('p', { className: 'mut' }, c.pnl.known ? `Sales so far: ${signed(c.pnl.realized)}.${c.pnl.unrealized === null ? '' : ` Still held: ${signed(c.pnl.unrealized)}.`}` : 'Profit unknown: not every coin has a recorded buy.'),
    c.deep && !c.sellersChecked && el('p', { className: 'mut' }, 'Big sellers could not be checked.'), srcLine(c.src, lastSources),
    (c.analysis ? c.analysis.score >= 25 : c.status !== 'OK') && c.deep && c.exit?.state === 'ok' && el('p', {}, el('a', { href: 'https://jup.ag/swap?' + new URLSearchParams({ sell: c.native ? SOL : c.mint, buy: USDC }), target: '_blank', rel: 'noopener noreferrer' }, 'Open on Jupiter to sell'))));
}
// Saved wallets stay in this browser only.
const saved = () => { try { return JSON.parse(localStorage.getItem('wallets') || '[]'); } catch { return []; } };
const save = v => { try { localStorage.setItem('wallets', JSON.stringify(v)); } catch {} };
function wallets() {
  const list = saved(); if (!list.length) return $('#wallets').replaceChildren();
  $('#wallets').replaceChildren(el('div', { className: 'card' }, el('h2', {}, `My wallets: ${usd(list.reduce((s, w) => s + w.total, 0))}`), el('p', { className: 'mut' }, 'Added up from each wallet\'s last scan on this browser.'),
    el('div', { className: 'chips' }, list.map(w => { const open = el('button', { className: 'ghost' }, `${short(w.wallet)} ${usd(w.total)}`); open.onclick = () => { $('#w').value = w.wallet; scan(w.wallet); };
      const rm = el('button', { className: 'ghost', ariaLabel: 'Remove ' + short(w.wallet) }, '×'); rm.onclick = () => { save(saved().filter(x => x.wallet !== w.wallet)); wallets(); }; return el('span', {}, open, rm); }))));
}
function line(points) {
  if (points.length < 2) return null;
  const v = points.map(p => p[1]), lo = Math.min(...v), hi = Math.max(...v), ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'polyline');
  svg.setAttribute('viewBox', '0 0 600 70'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('role', 'img'); svg.setAttribute('class', 'line'); svg.setAttribute('aria-label', 'Wallet value while watching');
  p.setAttribute('points', v.map((y, i) => `${i / (v.length - 1) * 600},${hi === lo ? 35 : 66 - (y - lo) / (hi - lo) * 62}`).join(' ')); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '2'); svg.append(p); return svg;
}
// The inbox: everything that happened to your wallets, kept in this browser only.
const notes = () => { try { return JSON.parse(localStorage.getItem('notes') || '[]'); } catch { return []; } };
const keepNotes = v => { try { localStorage.setItem('notes', JSON.stringify(v.slice(0, 150))); } catch {} };
let filter = 'all';
function notify(list) {
  const fresh = new Set(list.filter(n => n.replace).map(n => n.id)), have = notes().filter(n => !fresh.has(n.id)), known = new Set(have.map(n => n.id)), add = []; // a newer summary replaces the older one
  for (const n of list) if (!known.has(n.id)) { known.add(n.id); add.push({ ...n, read: false }); }
  if (add.length) { keepNotes([...add, ...have].sort((a, b) => b.at - a.at)); drawInbox(); }
}
const ago = t => { const m = Math.round((Date.now() - t) / 60e3); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : new Date(t).toLocaleDateString(); };
const KIND = { scan: 'Scan', watch: 'Watching', call: 'Prediction', ai: 'AI plan' };
function drawInbox() {
  const all = notes(), unread = all.filter(n => !n.read).length, b = $('#unread');
  b.hidden = !unread; b.textContent = unread > 99 ? '99+' : unread; $('#bell').setAttribute('aria-label', unread ? `Notifications, ${unread} unread` : 'Notifications');
  const shown = all.filter(n => filter === 'all' || (filter === 'alert' ? n.level === 'danger' || n.level === 'warn' : n.kind === filter));
  $('#ilist').replaceChildren(...(shown.length ? shown.map(n => el('div', { className: 'inote ' + n.level + (n.read ? '' : ' new') },
    el('p', { className: 'nmeta' }, el('span', {}, KIND[n.kind] || 'Note'), n.wallet && el('span', { className: 'addr' }, short(n.wallet)), el('time', {}, ago(n.at))), el('p', {}, n.text))) :
    [el('p', { className: 'mut empty' }, all.length ? 'Nothing here for this filter.' : 'Nothing yet. Check a wallet or start watching one, and what happens shows up here.')]));
}
function openInbox(on) {
  const box = $('#inbox'); box.hidden = !on; $('#bell').setAttribute('aria-expanded', on); document.body.classList.toggle('inboxopen', on);
  if (on) { drawInbox(); $('#iclose').focus(); } else { keepNotes(notes().map(n => ({ ...n, read: true }))); drawInbox(); $('#bell').focus(); } // seen once the panel is closed
}
$('#bell').onclick = () => openInbox($('#inbox').hidden);
$('#iclose').onclick = () => openInbox(false);
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#inbox').hidden) openInbox(false); });
addEventListener('click', e => { if (!$('#inbox').hidden && !$('#inbox').contains(e.target) && !$('#bell').contains(e.target)) openInbox(false); });
$('#readall').onclick = () => { keepNotes(notes().map(n => ({ ...n, read: true }))); drawInbox(); };
$('#iclear').onclick = () => { keepNotes([]); drawInbox(); };
document.querySelectorAll('.ifilter button').forEach(b => b.onclick = () => { filter = b.dataset.f; document.querySelectorAll('.ifilter button').forEach(x => x.classList.toggle('on', x === b)); drawInbox(); });
// What a scan found, as inbox lines. The same warning on the same wallet shows once a day.
function scanNotes(s) {
  const at = Date.now(), day = new Date().toISOString().slice(0, 10), id = t => ['scan', s.wallet, day, t].join('|'), out = [];
  const danger = s.coins.filter(c => stateOf(c) === 'DANGER').length, watch = s.coins.filter(c => stateOf(c) === 'WATCH').length;
  out.push({ id: id('sum'), replace: true, at, kind: 'scan', wallet: s.wallet, level: danger ? 'danger' : watch ? 'warn' : 'info', text: `Checked: wallet shows ${usd(s.total)}. The ${s.exit.coins} checked coins would sell for ${usd(s.exit.sell)} of ${usd(s.exit.shown)}. ${danger} in danger, ${watch} to watch.` });
  if (s.brief?.first) out.push({ id: id('ai:' + s.brief.first), at, kind: 'ai', wallet: s.wallet, level: 'info', text: s.brief.first });
  for (const c of s.coins) {
    for (const f of c.flags) if (f.level !== 'info') out.push({ id: id(c.mint + f.key), at, kind: 'scan', wallet: s.wallet, level: f.level, text: `${c.symbol || 'Unknown coin'}: ${f.text}` });
    const a = c.analysis; if (a && /exiting|trimming/.test(a.action)) out.push({ id: id(c.mint + a.action), at, kind: 'scan', wallet: s.wallet, level: a.score >= 70 ? 'danger' : 'warn', text: `${c.symbol}: ${a.action}. ${a.reason} Risk ${a.score}/100.` });
    if (c.plan) out.push({ id: id(c.mint + 'plan'), at, kind: 'scan', wallet: s.wallet, level: 'info', text: `${c.symbol}: four smaller sells could bring about ${usd(c.plan.gain)} more than one, if the pool refills between sells.` });
  }
  for (const p of s.poison || []) out.push({ id: id('poison' + p.fake), at, kind: 'scan', wallet: s.wallet, level: 'danger', text: p.text });
  for (const b of s.bait) out.push({ id: id('bait' + b.mint), at, kind: 'scan', wallet: s.wallet, level: 'danger', text: `${b.symbol || 'A coin'} was sent to you and looks like bait. Do not open links in its name.` });
  notify(out);
}

// The scam check for one wallet: traps it holds, coins sent to it, and fake lookalike addresses.
const DO = ['Do not swap these coins or open any link in their name.', 'Do not sign anything a coin\'s website asks you to sign.', 'Copy addresses from the person you are paying, never from your history.', 'You can hide or burn them in your wallet app.'];
function scamCard(s) {
  const poison = s.poison || [], traps = s.traps || [], n = poison.length + traps.length + s.bait.length, bad = poison.some(p => p.level === 'danger') || traps.some(t => t.level === 'danger') || s.bait.length > 0;
  const row = (tag, title, sub, lines) => el('div', { className: 'srow' }, el('span', { className: 'tag ' + tag }, tag === 'DANGER' ? 'Trap' : 'Careful'), el('div', {}, el('b', {}, title), sub && el('p', { className: 'addr' }, sub), lines.map(t => el('p', {}, t))));
  return el('div', { className: 'card scam ' + (n ? (bad ? 'hot' : 'warm') : 'calm') },
    el('p', { className: 'mono' }, 'Scam check'), el('h2', {}, n ? `${n} ${n === 1 ? 'thing looks' : 'things look'} like ${bad ? 'a trap' : 'a risk'}` : 'No scam coins or fake addresses found'),
    el('p', { className: 'mut' }, 'Checked: hidden coin powers on Solana, coins sent to you that you never bought, fake lookalike addresses, bait names, fake symbols and CoinGecko\'s honeypot flag.'),
    !s.powersChecked && el('p', { className: 'warn' }, 'Hidden coin powers could not be read from Solana this time.'), !s.transfersChecked && el('p', { className: 'warn' }, 'Your recent transfers could not be read this time, so fake addresses and unasked-for coins were not checked.'),
    poison.map(p => row('DANGER', p.paid ? 'You may have paid a fake address' : 'Fake lookalike address', p.fake, [p.text])),
    traps.map(t => row(t.level === 'danger' ? 'DANGER' : 'WATCH', `${t.symbol || 'Unknown coin'}, shown at ${usd(t.value)}`, t.mint, t.flags.map(f => f.text))),
    s.bait.map(b => row('DANGER', `${b.symbol || 'Unknown coin'}, sent to you`, b.mint, b.flags.map(f => f.text))),
    n > 0 && el('div', { className: 'todo' }, el('b', {}, 'What to do'), el('ul', {}, DO.map(t => el('li', {}, t)))));
}
// "Check a coin before you swap".
function checkView(r) {
  const tag = { danger: 'DANGER', warn: 'WATCH', ok: 'OK' }[r.verdict.level];
  return el('div', { className: 'card scam ' + { danger: 'hot', warn: 'warm', ok: 'calm' }[r.verdict.level] },
    el('div', { className: 'chead' }, el('span', { className: 'tag ' + tag }, r.verdict.label), el('div', {}, el('b', {}, `${r.symbol || 'Unknown'} `, el('span', { className: 'mut' }, r.name || '')), el('p', { className: 'addr' }, r.mint))),
    el('div', { className: 'stats' }, stat('Price', r.price === null ? 'no data' : r.price < 0.01 ? '$' + Number(r.price.toPrecision(3)) : usd(r.price)), stat('In its pools', r.liquidity === null ? 'no data' : usd(r.liquidity)), stat('Top 10 hold', r.top10 === null ? 'no data' : r.top10.toFixed(1) + '%'), stat('Trust score', r.trust === null ? 'no data' : Math.round(r.trust) + '/100')),
    el('ul', { className: 'cflags' }, r.flags.map(f => el('li', { className: f.level }, f.text, f.src && el('em', { className: 'from' }, ' ' + (r.sources?.find(x => x.key === f.src)?.from || ''))))),
    sourcesCard(r.sources, 'Where this check\'s data comes from'),
    el('p', { className: 'mut' }, r.verdict.level === 'ok' ? 'No trap found is not a promise that it is safe. New tricks appear all the time. ' : '', 'Data by ', el('a', { href: 'https://www.coingecko.com/en/api' }, 'Coingecko API'), ', Solana and Jupiter. The verdict is Egresso\'s own.'));
}
$('#cf').onsubmit = async e => {
  e.preventDefault(); const m = $('#cm').value.trim(); if (!m) return; $('#cgo').disabled = true; $('#cout').replaceChildren(el('p', { className: 'mut' }, 'Checking its powers, its data and a live buy-and-sell test. About 10 seconds.'));
  try { const r = await call('/api/check?' + new URLSearchParams({ mint: m })); $('#cout').replaceChildren(checkView(r)); notify([{ id: ['check', m, new Date().toISOString().slice(0, 10)].join('|'), replace: true, at: Date.now(), kind: 'scan', level: r.verdict.level === 'ok' ? 'info' : r.verdict.level, text: `Coin check, ${r.symbol || short(m)}: ${r.verdict.label}. ${r.flags[0]?.text || ''}` }]); }
  catch (x) { $('#cout').replaceChildren(el('p', { className: 'err' }, x.message)); }
  $('#cgo').disabled = false;
};
let heldIds = new Set(), lastSources = [];
function show(s) {
  heldIds = new Set(s.coins.map(c => c.coingeckoId).filter(Boolean)); dispatchEvent(new Event('held')); lastSources = s.sources || [];
  save([{ wallet: s.wallet, total: s.total }, ...saved().filter(w => w.wallet !== s.wallet)].slice(0, 10)); wallets();
  plans = s.brief?.coins || {}; setTimeout(() => scanNotes(s));
  const count = k => s.coins.filter(c => stateOf(c) === k).length, biggest = s.coins[0] && s.total > 0 ? Math.round(s.coins[0].value / s.total * 100) : 0;
  const gap = s.exit.shown - s.exit.sell, coins = s.coins.filter(c => c.deep || c.flags.length), guard = el('div', { className: 'watchcta' }, el('b', {}, 'Get told when this wallet changes'), el('p', { className: 'mut' }, 'Egresso re-checks it for 7 days and alerts you in the bell, and by email if you add one.'), watchForm(() => s.wallet, { label: 'Watch my exits' }));
  $('#out').replaceChildren(
    el('div', { className: 'card' }, el('p', { className: 'addr' }, s.wallet), el('div', { className: 'sum' }, gauge(s.exit.shown ? s.exit.sell / s.exit.shown : null, 'How much of these coins you could get out'),
      el('div', {}, el('span', { className: 'mut' }, `Your wallet shows, for ${s.exit.coins} checked coins`), el('div', { className: 'big' }, usd(s.exit.shown))),
      el('div', {}, el('span', { className: 'mut' }, 'You could get out now'), el('div', { className: 'big ' + (s.exit.shown && gap / s.exit.shown > 0.2 ? 'danger' : 'info') }, usd(s.exit.sell)))),
      el('p', { className: 'mut' }, `The whole wallet shows ${usd(s.total)} across ${s.holdings} holdings. We read the top ${s.shownCoins} and check the 10 biggest worth $1 or more, each as if sold alone.`),
      s.exit.unknown > 0 && el('p', { className: 'warn' }, `${s.exit.unknown} coins had no sell price this time and are not counted.`),
      !s.approvalsChecked && el('p', { className: 'warn' }, 'Frozen coins and approvals could not be checked this time.'),
      !s.transfersChecked && el('p', { className: 'warn' }, 'Incoming coins could not be checked this time.'), s.watchReady === false ? el('p', { className: 'mut' }, '7-day watching is not switched on yet.') : guard),
    scamCard(s),
    el('div', { className: 'card' }, el('div', { className: 'stats' }, stat('In danger', count('DANGER'), count('DANGER') ? 'danger' : ''), stat('To watch', count('WATCH'), count('WATCH') ? 'warn' : ''), stat('Biggest coin', `${biggest}% ${s.coins[0]?.symbol || ''}`),
      stat('Profit on sales', s.pnl ? signed(s.pnl.realized) : 'no data')), s.pnl?.unknownSales > 0 && el('p', { className: 'mut' }, `Not counted: ${usd(s.pnl.unknownSales)} of sales where not every coin has a recorded buy.`)),
    s.brief && el('div', { className: 'card brief' }, el('p', { className: 'mono' }, 'AI exit plan'), el('h2', {}, s.brief.first), el('p', {}, s.brief.summary),
      s.brief.check && el('p', { className: 'checked' }, s.brief.check.removed ? `✓ Every number above matches measured data. ${s.brief.check.removed} sentence${s.brief.check.removed > 1 ? 's' : ''} with a number we could not trace ${s.brief.check.removed > 1 ? 'were' : 'was'} removed.` : `✓ All ${s.brief.check.numbers} numbers above were checked against the measured data.`),
      el('p', { className: 'mut' }, `Written by Gemini (${s.brief.model}) from the measured facts below only. It can be wrong. Not financial advice.`), askBox(s.wallet)),
    el('p', { className: 'mut' }, 'Risk scores, outlooks and suggested actions are Egresso\'s own rules on live on-chain data. They are not financial advice, and an outlook is a guess about direction, not a price target.'),
    el('p', { className: 'mut' }, 'Powered by ', el('a', { href: 'https://www.coingecko.com/en/api/' }, 'Coingecko API')),
    sourcesCard(s.sources),
    el('div', { className: 'block' }, el('h2', { className: 'title' }, 'Your exits'), coins.length ? el('div', { className: 'coins' }, coins.sort((a, b) => ['DANGER', 'WATCH', 'OK', 'UNCHECKED'].indexOf(stateOf(a)) - ['DANGER', 'WATCH', 'OK', 'UNCHECKED'].indexOf(stateOf(b))).map(coinCard)) : el('p', {}, 'No coins worth $1 or more.')),
    s.activity.length > 0 && el('div', { className: 'card' }, el('h2', {}, 'Latest moves'), s.activity.map(a => el('div', { className: 'log' }, el('time', {}, new Date(a.at).toLocaleDateString()), el('span', { className: a.flagged ? 'danger' : '' }, `${a.dir === 'in' ? 'Received' : 'Sent'} ${a.amount === null ? '' : a.amount.toLocaleString('en-US', { maximumFractionDigits: 4 })} ${a.symbol || 'unknown coin'} ${a.dir === 'in' ? 'from' : 'to'} ${short(a.other)}${a.flagged ? ' (suspicious name)' : ''}`)))) || '');
}
// Ask the AI about the wallet just scanned. Answers come back as plain text.
function askBox(wallet) {
  const input = el('input', { maxLength: 300, placeholder: 'Ask about this wallet, like "which coin is hardest to sell?"', ariaLabel: 'Question for the AI' }), out = el('div', { className: 'answers', ariaLive: 'polite' }), f = el('form', { className: 'ask' }, input, el('button', {}, 'Ask'));
  f.onsubmit = async e => { e.preventDefault(); const q = input.value.trim(); if (q.length < 3) return; f.lastChild.disabled = true; const row = el('div', { className: 'qa' }, el('b', {}, q), el('p', { className: 'mut' }, 'Thinking…')); out.prepend(row);
    try { const r = await post('/api/ask', { wallet, question: q }); row.lastChild.replaceWith(el('p', {}, r.answer)); input.value = ''; } catch (x) { row.lastChild.replaceWith(el('p', { className: 'err' }, x.message)); } f.lastChild.disabled = false; };
  return el('div', {}, f, out);
}
// While a scan runs: the button spins and a card walks through what is being checked.
const STEPS = ['Reading every coin in the wallet from CoinGecko', 'Checking hidden coin powers on Solana', 'Looking for scam coins and fake addresses', 'Asking Jupiter what each coin would really sell for', 'Writing your exit plan'];
function scanning(wallet) {
  const items = STEPS.map(t => el('li', {}, t)), secs = el('span', { className: 'mut' }, '0s'), bar = el('i');
  const card = el('div', { className: 'card loading', role: 'status' }, el('div', { className: 'lhead' }, el('span', { className: 'spin', ariaHidden: 'true' }), el('b', {}, 'Scanning your wallet'), secs),
    el('p', { className: 'mut addr' }, wallet), el('div', { className: 'lbar' }, bar), el('ol', { className: 'lsteps' }, items), el('p', { className: 'mut' }, 'This usually takes about 20 seconds. Keep this page open.'));
  const t0 = Date.now(), tick = () => { const s = Math.floor((Date.now() - t0) / 1000), n = Math.min(STEPS.length - 1, Math.floor(s / 4));
    secs.textContent = s + 's'; items.forEach((li, i) => { li.className = i < n ? 'done' : i === n ? 'now' : ''; }); bar.style.width = Math.min(95, s / 25 * 100) + '%'; };
  tick(); const timer = setInterval(tick, 500); return { card, stop: () => clearInterval(timer) };
}
async function scan(wallet) {
  const go = $('#go'), label = go.textContent; go.disabled = true; go.classList.add('busy'); go.replaceChildren(el('span', { className: 'spin', ariaHidden: 'true' }), 'Scanning…');
  const l = scanning(wallet); $('#msg').replaceChildren(l.card); $('#msg').scrollIntoView({ block: 'center', behavior: 'smooth' });
  try { show(await call('/api/scan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wallet }) })); $('#msg').replaceChildren(); $('#out').scrollIntoView({ behavior: 'smooth' }); } catch (e) { $('#msg').replaceChildren(el('p', { className: 'err' }, e.message)); }
  l.stop(); go.disabled = false; go.classList.remove('busy'); go.textContent = label;
}
$('#f').onsubmit = e => { e.preventDefault(); const w = $('#w').value.trim(), em = $('#mailopt').hidden ? '' : $('#em').value.trim(); scan(w);
  // An email in the top box also starts a 7-day watch with email alerts.
  if (w && em) { const msg = $('#mailmsg'), say = (t, c) => { msg.textContent = t; msg.className = c; }; startWatch(w, em, say).then(() => { $('#em').value = ''; }, x => say(x.message, 'err')); } };
$('#connect').onclick = async () => {
  const p = window.phantom?.solana || window.solana;
  if (!p) {
    const phone = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent), open = phone && location.protocol === 'https:' && el('a', { className: 'btn', href: `https://phantom.app/ul/browse/${encodeURIComponent(location.origin)}?ref=${encodeURIComponent(location.origin)}` }, 'Open in Phantom');
    $('#msg').replaceChildren(el('p', { className: 'err' }, phone ? 'Phone browsers cannot reach your wallet. Open Egresso inside your wallet app, or paste your address above.' : 'No Solana wallet found in this browser. Paste your address above.'), open || '');
    return $('#msg').scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  try { const r = await p.connect(); $('#w').value = (r?.publicKey || p.publicKey).toString(); scan($('#w').value); } catch { $('#msg').replaceChildren(el('p', { className: 'err' }, 'Wallet connection was cancelled.')); }
};
// Browser alerts work while this page is open.
let seen = null;
function alertNew(list) {
  const last = Math.max(0, ...list.flatMap(g => g.log.map(l => l.at)));
  if (seen !== null && 'Notification' in window && Notification.permission === 'granted')
    for (const g of list) for (const l of g.log.filter(l => l.at > seen && l.level !== 'info').slice(0, 3)) new Notification('Egresso: ' + short(g.wallet), { body: l.text });
  seen = Math.max(seen ?? 0, last);
}
const post = (path, b) => call(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
let mailOn = null; // set from /api/status
// Start watching a wallet, and ask for email alerts too when an address is given. Email needs a click on the confirm link.
async function startWatch(wallet, email, say) {
  say('Starting the watch. This takes about 20 seconds.', 'mut');
  const g = await post('/api/guard', { wallet }); keep([g.id, ...ids().filter(x => x !== g.id)].slice(0, 10));
  if (email) { try { await post('/api/mail/ask', { id: g.id, email }); say(`Watching. We sent a link to ${email}: open it and press Confirm to get alerts. Check Spam if it is not there.`, 'info'); }
    catch (x) { say(`Watching, but the email could not be set: ${x.message}`, 'warn'); } }
  else say('Watching for 7 days. Alerts show in the bell at the top.', 'info');
  await guards(true);
}
// A small form: an email box (optional) and a button. wallet() gives the address to watch.
function watchForm(wallet, { label = 'Watch for 7 days', askWallet = false } = {}) {
  const w = askWallet && el('input', { required: true, placeholder: 'Solana wallet address', ariaLabel: 'Wallet to watch', autocomplete: 'off', spellcheck: false });
  const email = el('input', { type: 'email', autocomplete: 'email', placeholder: 'Your email (optional)', ariaLabel: 'Email for alerts' });
  const go = el('button', {}, label), out = el('p', { className: 'mut', ariaLive: 'polite' });
  const say = (t, c) => { out.textContent = t; out.className = c; };
  const f = el('form', { className: 'watchform' + (askWallet ? ' three' : '') }, w, mailOn === false ? null : email, go);
  f.onsubmit = async e => { e.preventDefault(); const addr = askWallet ? w.value.trim() : wallet(); if (!addr) return; go.disabled = true;
    try { await startWatch(addr, mailOn === false ? '' : email.value.trim(), say); if (askWallet) w.value = ''; email.value = ''; } catch (x) { say(x.message, 'err'); } go.disabled = false; };
  return el('div', { className: 'watchbox' }, f, out);
}
function mailBox(g) {
  const out = el('p', { className: 'mut' }), box = el('div', { className: 'mailbox' }, el('h3', {}, 'Email alerts'));
  if (g.mail) {
    const off = el('button', { className: 'ghost', type: 'button' }, 'Stop emails'); off.onclick = async () => { try { await post('/api/mail/stop', { id: g.id }); guards(); } catch (e) { out.textContent = e.message; } };
    out.textContent = g.mail.state === 'on' ? `On for ${g.mail.to}. At most 3 emails a day.${g.mail.error ? ' The last email failed and will be tried again.' : ''}` : `Check ${g.mail.to} and press Confirm. Nothing else is sent until you do.`;
    box.append(out, off); return box;
  }
  if (!g.mailReady) { box.append(el('p', { className: 'mut' }, 'Email alerts are not switched on yet.')); return box; }
  const input = el('input', { type: 'email', required: true, autocomplete: 'email', placeholder: 'you@example.com', ariaLabel: 'Email for alerts' }), f = el('form', { className: 'mailform' }, input, el('button', {}, 'Email me'));
  f.onsubmit = async e => { e.preventDefault(); f.lastChild.disabled = true; try { await post('/api/mail/ask', { id: g.id, email: input.value.trim() }); input.blur(); await guards(true); } catch (x) { out.textContent = x.message; out.className = 'err'; } f.lastChild.disabled = false; };
  box.append(el('p', { className: 'mut' }, 'We email you only if something looks wrong: no way to sell, a big drop, a big holder selling, a frozen coin, a new approval or a scam coin.'), f, out); return box;
}
// Links in emails land here. A button is needed, so a mail scanner opening the link changes nothing.
function mailLink() {
  const m = location.hash.match(/^#mail=(confirm|stop)\.([0-9a-f]{48})$/); if (!m) return;
  const on = m[1] === 'confirm', b = el('button', {}, on ? 'Confirm email alerts' : 'Stop email alerts'), box = el('div', { className: 'card' }, el('p', {}, on ? 'Turn on email alerts for this wallet?' : 'Stop email alerts for this wallet?'), b);
  b.onclick = async () => { b.disabled = true; try { await post('/api/mail/' + m[1], { token: m[2] }); box.replaceChildren(el('p', {}, on ? 'Email alerts are on.' : 'Email alerts are off and your address is deleted.')); } catch (e) { box.replaceChildren(el('p', { className: 'err' }, e.message)); } history.replaceState(null, '', location.pathname); guards(true); };
  $('#msg').replaceChildren(box); box.scrollIntoView({ block: 'center' });
}
async function guards(force) {
  if (!force && $('#guards').contains(document.activeElement) && document.activeElement.type === 'email') return; // do not wipe an address being typed
  const live = [];
  const cards = await Promise.all(ids().map(async id => {
    let g; try { g = await call('/api/guard?id=' + id); } catch (e) { if (e.status === 404) { keep(ids().filter(x => x !== id)); return null; } return el('div', { className: 'card' }, el('h2', {}, 'Watch log'), el('p', { className: 'warn' }, `This watch could not be loaded right now (${e.message}). It is still running. The page tries again every minute.`)); }
    live.push(g);
    const r = g.recap, more = el('button', { className: 'ghost' }, 'Watch 7 more days from now'); more.onclick = async () => { await call('/api/guard?id=' + id, { method: 'PUT' }).catch(() => {}); guards(); };
    const bell = 'Notification' in window && Notification.permission === 'default' && el('button', { className: 'ghost' }, 'Turn on browser alerts'); if (bell) bell.onclick = async () => { await Notification.requestPermission(); guards(); };
    const stop = el('button', { className: 'ghost' }, 'Stop watching'); stop.onclick = async () => { await call('/api/guard?id=' + id, { method: 'DELETE' }).catch(() => {}); keep(ids().filter(x => x !== id)); guards(); };
    return el('div', { className: 'card' }, el('h2', {}, 'Watch log'), el('p', { className: 'addr' }, g.wallet),
      el('p', { className: 'mut' }, `${g.checks} checks so far, last at ${new Date(g.checkedAt).toLocaleTimeString()}${g.nextAt ? `, next around ${new Date(g.nextAt).toLocaleTimeString()}` : ''}. Ends ${new Date(g.until).toLocaleString()}.`),
      r.start !== null && el('div', { className: 'stats' }, stat('Last 24 hours', signed(r.now - r.start)), stat('Low / high', `${usd(r.low)} / ${usd(r.high)}`), stat('Dangers, 24h', r.danger, r.danger ? 'danger' : ''), stat('Warnings, 24h', r.warn, r.warn ? 'warn' : '')), line(r.points),
      g.calls.length > 0 && (() => { const done = g.calls.filter(k => k.result && !k.result.missed), right = done.filter(k => k.result.right).length; return el('div', { className: 'calls' }, el('h3', {}, done.length ? `Predictions: ${right} of ${done.length} right` : `Predictions: ${g.calls.length} made, none old enough to check`),
        g.calls.slice(0, 8).map(k => el('div', { className: 'log' }, el('time', {}, new Date(k.at).toLocaleString()), el('span', {}, `${k.symbol}: ${k.outlook}, risk ${k.score}. `, k.result ? k.result.missed ? 'Could not be checked.' : el('b', { className: k.result.right ? 'OK' : 'danger' }, `${k.result.right ? 'Right' : 'Wrong'}: ${(k.result.move * 100).toFixed(1)}% after a day`) : el('span', { className: 'mut' }, 'Checked after 24 hours'))))); })(),
      g.error && el('p', { className: 'warn' }, `Last check failed: ${g.error} Showing the last good result.`),
      g.log.slice(0, 30).map(l => el('div', { className: 'log' }, el('time', {}, new Date(l.at).toLocaleString()), el('span', { className: l.level }, l.text))), mailBox(g), el('div', { className: 'act' }, more, bell, stop));
  }));
  $('#guards').replaceChildren(...cards.filter(Boolean)); $('#none').hidden = live.length > 0; alertNew(live);
  notify(live.flatMap(g => [...g.log.slice(0, 40).map(l => ({ id: ['w', g.id, l.at, l.text].join('|'), at: l.at, kind: 'watch', wallet: g.wallet, level: l.level, text: l.text })),
    ...g.calls.filter(k => k.result && !k.result.missed).map(k => ({ id: ['c', g.id, k.at, k.mint].join('|'), at: k.result.at, kind: 'call', wallet: g.wallet, level: k.result.right ? 'info' : 'warn', text: `${k.symbol}: called ${k.outlook} a day earlier. ${k.result.right ? 'Right' : 'Wrong'}, it moved ${(k.result.move * 100).toFixed(1)}%.` }))]));
}
$('#try').onclick = () => { $('#w').value = 'AgmLJBMDCqWynYnQiPCuj9ewsNNsBJXyzoUhD9LJzN51'; scan($('#w').value); };
curve($('#demo'), usd);
startMarket({ el, usd, call, gauge, stat, held: () => heldIds });
const root = document.documentElement, isDark = () => root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
const redraw = coin($('#coin'), () => isDark() ? ['#b2eb76', '#121d0b'] : ['#18280e', '#f4faed']);
const label = () => { $('#theme').textContent = isDark() ? 'Light' : 'Dark'; redraw?.(); };
$('#theme').onclick = () => { root.dataset.theme = isDark() ? 'light' : 'dark'; try { localStorage.setItem('theme', root.dataset.theme); } catch {} label(); }; label();
$('#forget').onclick = async () => { await Promise.all(ids().map(id => call('/api/guard?id=' + id, { method: 'DELETE' }).catch(() => {}))); try { localStorage.removeItem('bg'); localStorage.removeItem('wallets'); localStorage.removeItem('notes'); } catch {} drawInbox(); $('#out').replaceChildren(); $('#w').value = ''; wallets(); guards(); $('#msg').replaceChildren(el('p', {}, 'Cleared. Your saved wallets and watches are gone.')); };
// Where watching is off, the page must not promise it.
call('/api/status').then(st => {
  if (st.brain) document.body.classList.add('brain');
  mailOn = !!st.mail; $('#watchnew').append(watchForm(null, { label: st.mail ? 'Get alerts' : 'Watch for 7 days', askWallet: true }));
  if (!st.mail) $('#watchnew p').textContent = 'Paste a wallet and Egresso re-checks it for 7 days. Alerts show in the bell at the top.';
  if (st.watch) { $('#mailopt').hidden = !st.mail; return; } $('#watchnew').hidden = true; document.body.classList.add('nowatch'); $('.lead').textContent = 'Egresso reads your Solana wallet and asks what each coin would really sell for.';
  $('#watching h2').textContent = '7-day watching is coming'; $('#watching p:not(.mono)').textContent = 'It is not switched on yet. Scans, risk scores and the market work now.'; $('#none').hidden = true; }).catch(() => {});
wallets(); guards(); drawInbox(); setInterval(() => { guards(); drawInbox(); }, 60000); mailLink(); addEventListener('hashchange', mailLink);
