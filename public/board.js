// The scoreboard page. Everything is inserted as text.
const $ = s => document.querySelector(s);
function el(tag, p = {}, ...kids) { const e = Object.assign(document.createElement(tag), p); e.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false)); return e; }
const price = v => v === null || v === undefined ? 'no data' : v >= 1 ? '$' + v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '$' + Number(v.toPrecision(3)).toLocaleString('en-US', { maximumFractionDigits: 12 });
const pct = v => (v > 0 ? '+' : '') + (v * 100).toFixed(1) + '%';
const when = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const rate = s => s.total ? Math.round(s.right / s.total * 100) + '%' : '–';
const tone = o => o === 'Stronger' ? 'OK' : o === 'Weaker' ? 'danger' : o === 'Unclear' ? 'mut' : 'warn';
const mark = r => r === true ? el('b', { className: 'OK' }, 'Right') : r === false ? el('b', { className: 'danger' }, 'Wrong') : el('span', { className: 'mut' }, 'Not scored');
const coin = k => el('div', { className: 'bcoin' }, el('b', {}, k.symbol || 'Unknown'), el('a', { href: 'https://www.geckoterminal.com/solana/pools/' + encodeURIComponent(k.pool), target: '_blank', rel: 'noopener noreferrer', className: 'mut' }, k.name || 'pool'));
const share = (a, b) => b ? Math.round(a / b * 100) + '%' : '–';
function ctile(label, s, note) { return el('div', { className: 'tile' }, el('span', { className: 'mut' }, label), el('b', {}, share(s.crashed, s.warned ?? s.total)), el('p', { className: 'mut' }, (s.warned ?? s.total) ? `${s.crashed} of ${s.warned ?? s.total} fell 20% or more` : 'Nothing checked yet'), note && el('p', { className: 'mut' }, note)); }
const warnTag = (w, label) => w ? el('b', { className: 'danger' }, label) : el('span', { className: 'mut' }, 'No warning');
function tile(label, s, note) { return el('div', { className: 'tile' }, el('span', { className: 'mut' }, label), el('b', {}, rate(s)), el('p', { className: 'mut' }, s.total ? `${s.right} of ${s.total} right` : 'No checked calls yet'), note && el('p', { className: 'mut' }, note)); }
// A warning is right when the coin crashed, and staying quiet is right when it did not.
const wmark = (warned, crashed) => el('b', { className: warned === crashed ? 'OK' : 'danger' }, warned === crashed ? 'Right' : warned ? 'False alarm' : 'Missed crash');
async function load() {
  let v; try { const r = await fetch('/api/board'); v = await r.json(); if (!r.ok) throw new Error(v.error); }
  catch (e) { $('#score').replaceChildren(el('p', { className: 'err' }, e.message || 'No connection.')); return; }
  const base = v.baseline ? { right: v.baseline.right, total: v.baseline.total } : { right: 0, total: 0 };
  const c = v.crash || { all: { total: 0, crashed: 0 }, rules: { warned: 0, crashed: 0 }, ai: { warned: 0, crashed: 0 } };
  $('#score').replaceChildren(el('h2', { className: 'title' }, 'Crash warnings, since ' + new Date(c.since || Date.UTC(2026, 11, 12)).toLocaleDateString([], { month: 'short', day: 'numeric' })),
    el('div', { className: 'tiles' }, ctile('When Egresso rules warned', c.rules), ctile('When the AI (Gemini) warned', c.ai), ctile('All checked coins', c.all, 'How often any trending coin fell 20% or more. A warning is useful when it is well above this.')),
    c.all.total < 30 && el('p', { className: 'mut' }, c.all.total ? `Only ${c.all.total} coin${c.all.total === 1 ? '' : 's'} checked so far, too few to judge. About 40 more are checked each day.` : 'The first warnings are checked 24 hours after they are made. About 40 coins are checked each day.'),
    el('details', { className: 'oldcalls' }, el('summary', {}, 'First version: up or down calls (kept in full)'),
      el('div', { className: 'tiles' }, tile('Egresso rules', v.rules), tile('AI (Gemini)', v.ai), tile('Always guessing one answer', base, v.baseline ? `Saying "${v.baseline.outlook}" every time. The first version did not beat this, which is why the agent now warns about crashes instead.` : 'Shown once calls are checked.'))),
    el('p', { className: 'mut' }, v.at ? `Last round ${when(v.at)}. Next round around ${when(v.next)}. ${v.graded} checked, ${v.missed} missed.` : 'The first round has not run yet.', ' Data by ', el('a', { href: 'https://www.coingecko.com/en/api' }, 'Coingecko API'), '.'));
  $('#open').replaceChildren(v.open.length ? el('div', { className: 'btable' }, v.open.map(k => el('div', { className: 'brow' }, coin(k), el('div', {}, el('span', { className: 'mut' }, 'Called ' + when(k.at)), el('span', {}, 'at ' + price(k.price))),
    el('div', {}, el('span', { className: 'mut' }, 'Rules'), k.rules.warn ? warnTag(k.rules.warn.length, 'Crash warning') : el('b', { className: tone(k.rules.outlook) }, k.rules.outlook)),
    el('div', {}, el('span', { className: 'mut' }, 'AI'), !k.ai ? el('span', { className: 'mut' }, 'no call') : typeof k.ai.crash === 'boolean' ? warnTag(k.ai.crash, 'Crash warning') : el('b', { className: tone(k.ai.outlook) }, k.ai.outlook)),
    el('p', { className: 'mut why' }, k.rules.warn?.length ? k.rules.warn.join(' ') : k.ai?.why || k.rules.signs?.[0] || '')))) : el('p', { className: 'mut' }, 'Nothing waiting right now.'));
  $('#done').replaceChildren(v.recent.length ? el('div', { className: 'btable' }, v.recent.map(k => el('div', { className: 'brow' }, coin(k), el('div', {}, el('span', { className: 'mut' }, 'Real move, ' + k.result.hours + 'h'), el('b', { className: tone(k.result.real) }, pct(k.result.move))),
    ...(k.rules.warn ? [el('div', {}, el('span', { className: 'mut' }, 'Rules: ' + (k.rules.warn.length ? 'crash warning' : 'no warning')), wmark(!!k.rules.warn.length, k.result.crash)),
      el('div', {}, el('span', { className: 'mut' }, 'AI: ' + (typeof k.ai?.crash === 'boolean' ? (k.ai.crash ? 'crash warning' : 'no warning') : 'no call')), typeof k.ai?.crash === 'boolean' ? wmark(k.ai.crash, k.result.crash) : el('span', { className: 'mut' }, '–'))]
    : [el('div', {}, el('span', { className: 'mut' }, 'Rules: ' + k.rules.outlook), mark(k.rules.right)), el('div', {}, el('span', { className: 'mut' }, 'AI: ' + (k.ai?.outlook || 'no call')), k.ai ? mark(k.ai.right) : el('span', { className: 'mut' }, '–'))]),
    el('p', { className: 'mut why' }, `${price(k.price)} on ${when(k.at)}, then ${price(k.result.price)}.`)))) : el('p', { className: 'mut' }, 'The first calls are checked 24 hours after they are made.'));
}
const root = document.documentElement, isDark = () => root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
const label = () => { $('#theme').textContent = isDark() ? 'Light' : 'Dark'; };
$('#theme').onclick = () => { root.dataset.theme = isDark() ? 'light' : 'dark'; try { localStorage.setItem('theme', root.dataset.theme); } catch {} label(); }; label();
load(); setInterval(load, 5 * 60e3);
