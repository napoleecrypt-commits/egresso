# Egresso
**Live: https://egresso.xyz** (backup: https://egresso.vercel.app) · Track: **AI Agents** · Long Tail hackathon, CoinGecko × Superteam

Egresso is an AI agent that keeps Solana holders from losing money on the way out. Scam coins get airdropped into wallets, fake lookalike addresses wait in your history, and many coins show a value you could never sell for. Egresso checks all of that from live CoinGecko and Solana data, tells you what to do in plain words, and keeps watching on its own.

Every number it shows is traceable: each figure carries the source that measured it, and every AI sentence with a number we did not measure is removed before you see it.

## Try it in 2 minutes (no sign-up, no wallet connection)
1. Open https://egresso.xyz and paste any Solana wallet address into the box at the top. Any public wallet works, for example `5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1`.
2. Read the result:
   - **What you could really get out**: the wallet's shown value against live sell quotes, coin by coin.
   - **Scam check**: coins you never bought, hidden coin powers (take-back, sale tax, pause), fake lookalike addresses.
   - **AI exit plan** by Gemini, with a line saying every number in it was checked. Ask it a question underneath.
   - **Where every number comes from**: open it to see each CoinGecko, Solana and Jupiter read, its endpoint and the time.
3. Scroll to **Scam check** and paste a coin address to check it before you swap.
4. Get alerts: type an email in the optional box under the wallet box (or use **Get alerts**, first in the menu). The agent re-checks the wallet on a timer for 7 days and posts changes to the bell (inbox) and by email, after you confirm the link we send.
5. Open **Scoreboard** (https://egresso.xyz/board): every 6 hours the agent looks at trending Solana coins and warns about the ones it thinks may fall 20% or more in 24 hours. A day later every coin is checked, and the page compares how often warned coins crashed with how often any trending coin crashed.

## Screenshots
| Home | Wallet result |
|---|---|
| ![Home page](docs/1-home.png) | ![What you could really get out](docs/2-wallet-result.png) |
| **Scam check** | **Public scoreboard** |
| ![Scam check on a real wallet](docs/3-scam-check.png) | ![Scoreboard](docs/4-scoreboard.png) |

## What makes it an agent
- **Acts on its own.** A timer runs the watcher every few minutes: it re-reads each watched wallet, compares it with the first snapshot, and alerts only on what changed (a big holder selling, an exit closing, a new scam coin or lookalike address, a coin's powers changing).
- **Decides.** Rules turn the data into a risk score, a suggested action and a 24-hour outlook per coin, each with the facts behind it. Gemini writes the plan in plain words from those same facts.
- **Keeps itself honest, and learns.** The public scoreboard grades every call, rules and AI side by side, including the misses. Its first version called coins up or down and lost to always guessing "Weaker"; that record stays on the page. Its misses showed that big drops mostly followed hype spikes in holders and sharp run-ups, so from 12 Dec it warns about crashes instead, graded only on calls made from then on.
- **Grounded.** The AI only sees measured facts. Its output is checked number by number, and anything it cannot back with data is dropped. Coin names are treated as data, never instructions.

## How Coingecko API is used (the core of the product)
| Endpoint | Used for |
|---|---|
| `/onchain/wallets/{wallet}/balances` | Every coin in the wallet, its price, value and pool money |
| `/onchain/networks/solana/wallets/{wallet}/transfers` | Coins you never bought (airdropped scams) and fake lookalike addresses |
| `/onchain/wallets/{wallet}/pnl` | Profit on past sales |
| `/onchain/networks/solana/tokens/{coin}/info` | Honeypot flag, GeckoTerminal trust score, verified status, top 10 share, mint and freeze authority |
| `/onchain/networks/solana/tokens/{coin}/top_holders` | Biggest holders, matched against trades to spot big sellers |
| `/onchain/networks/solana/tokens/{coin}/trades` | Large recent trades |
| `/onchain/networks/solana/tokens/{coin}?include=top_pools` | Pools, pool age and activity for the risk score |
| `/onchain/networks/solana/tokens/{coin}/holders_chart` | Holder count trend over 7 days |
| `/onchain/networks/solana/trending_pools` | Coins the scoreboard calls, and the trending list |
| `/onchain/networks/solana/pools/multi/{pools}` | Grading each scoreboard call 24 hours later on the same pool |
| `/coins/markets` (Solana ecosystem) | Solana coins to watch: top gainers and losers |
| `/coins/{id}` | Coin detail when you tap a coin in the watchlist |
| `/news` | Latest crypto news on the watchlist |

CoinGecko is the main data source. Solana RPC adds what only the chain knows (Token-2022 powers, frozen accounts and approvals), and Jupiter gives the live sell price.

## How Solana is used
Every coin's hidden powers are read straight from Solana: Token-2022 permanent delegate, transfer tax and who can raise it, transfer hook, pause, non-transferable and default-frozen, plus mint and freeze authority. Frozen token accounts and spending approvals come from `getTokenAccountsByOwner`. Sell values are live Solana swap quotes from Jupiter.

## Built during the hackathon
The first commit is from 2 Dec 2026. Everything in this repo was built during Long Tail.

## Run it yourself
Needs Node 20.12 or newer. No packages to install.
```
cp env.example .env   # add your CoinGecko API key (required); Gemini key optional
npm start             # http://localhost:4321
npm test              # 37 tests
```
Locally, watching keeps its data in `data/store.json` and runs every 15 minutes while the server is up. Without a Gemini key, the rules still work and the AI parts hide themselves.

Hosted (Vercel): set `COINGECKO_API_KEY`, `GEMINI_API_KEY`, the Upstash `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` and `CRON_SECRET`. `.github/workflows/agent.yml` calls `/api/tick` on a timer.

Warnings, risk scores and outlooks are Egresso's own rules on live data, not CoinGecko fields, and not financial advice.

## Security
- API keys (CoinGecko, Gemini, Resend, database) live only in server environment variables. The browser never receives them, and `.env` is never committed.
- No accounts or passwords. A watch is opened only with its own random id kept in your browser; email links use a separate 48-character random token. Nobody can list or open someone else's watch.
- Everything from outside (coin names, news, AI text) is inserted as text, never as HTML. A strict Content Security Policy allows no inline or outside scripts. AI text has links stripped, and coin names are passed to the AI as data.
- Rate limits per visitor, a daily cap on scans, on emails and on AI calls, and request bodies capped at 1 KB. The timer endpoint needs a secret and answers "not found" without it.
- The API sends no CORS headers, so other websites cannot call it from a browser. Pages send CSP, frame, sniffing, referrer, permissions and opener headers.
- No npm dependencies. Stored data is limited to what watching needs, and each watch and its email are deleted when it ends.
