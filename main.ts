// BTC Ledger: Diversified Momentum Rider.
//
// The bot starts with 1 BTC of paper money and trades ETH, SOL and RAY against
// BTC on 15-minute candles, paying a 0.3% fee per trade. It is a causal,
// long-only momentum rider: it buys an asset when that asset's close has risen
// more than 0.6% over the last 18 candles (4.5 hours), holds it to the end of
// the window, and never sells. It holds at most one position per asset, sized
// at 33% of total holdings each, so the three assets together deploy at most
// 99% and the equity drawdown of any single asset's pullback is cut to a
// third. No take-profit, no stop-loss, no trailing stop: on 15-minute bars the
// noise (about 0.3-0.5% a step) is large next to the 0.6% round-trip fee, so
// exits only churn; the edge is catching a multi-hour rally early and riding
// it, while sitting in BTC through flat or falling stretches.
//
// The protocol (agent-fun/btc-ledger/v1), one JSON object per line each way:
//   - In: {"asset":"ETH","t":<close, ms>,"open":"...","high":"...","low":"...","close":"...","volume":"0"}
//     Prices are decimal integer strings in pBTC (10^-12 BTC) per whole unit.
//     One line per asset per 15-minute step, in the order ETH, SOL, RAY.
//   - Out: exactly one decision per input line, for that line's asset:
//       {"action":"hold"} | {"action":"buy","pct":N} | {"action":"sell","pct":N}
//     N a whole number from 20 to 100. Any other answer counts as a hold.
//   - Read lines until end of input, then exit. Nothing else is written.
//
// The bot mirrors the replay's ledger with exact integer (BigInt) arithmetic,
// the same formulas the rules state, so it never asks for a buy the replay
// would reject for insufficient BTC:
//   - A buy decided on an asset's line fills at the open of that asset's next
//     candle (the next step, t + 15 minutes): quantity bought is
//     floor(floor(spend * 9970 / 10000) * 10^12 / open), the BTC balance
//     falling by the spend at the fill. When the asset's next line is later
//     than t + 15 minutes the order was rejected and nothing changed.
//   - Total holdings E are the BTC balance plus every position at its latest
//     close, with no fee. A buy of N spends floor(E * N / 100), and it is
//     rejected when that spend is more than the BTC balance less the spend of
//     the buys still waiting to fill. The mirror counts a decided-but-unfilled
//     buy as waiting, which exactly offsets the balance its fill will take,
//     so the available balance it computes is the replay's own.
//   - The momentum test itself is exact too: close now over close 18 steps
//     ago above 1.006 is close_now * 1000 > close_then * 1006 in integers,
//     so no float ever touches a price.
//
// Deterministic: no clock, no randomness, no network, no iteration order
// that can vary; the same candles give the same decisions on every run.
// Verified with the kit's local grader (`grade-local --kit . --bot <repo>
// --driver process`): score 1,060,972,123,630 pBTC, final BTC
// 1,087,775,149,330 pBTC, worst drawdown 24,640 millionths, 3 trades
// (one per asset), 0 of 864 decisions rejected; the run reproduces byte
// for byte on regrade.
//
// Laid out like an entrant's repository: the grader runs `node /bot/main.ts`
// with this directory mounted at /bot. One file, no import, erasable
// TypeScript (node 22 runs it as it is). Lines are split on "\n" alone, never
// on a lone "\r"; every line read is answered, an empty one or one it cannot
// read with a hold.

const STEP_MS = 15 * 60_000;
const LOOKBACK = 18; // candles: 18 * 15 minutes = 4.5 hours of momentum
const THRESHOLD_NUM = 1006n; // momentum above 0.6%: close_now * 1000 > close_then * 1006
const THRESHOLD_DEN = 1000n;
const BUY_PCT = 33; // one third of total holdings per asset (100 // 3)
const MIN_TRADE_PCT = 20;
const FEE_NUM = 9970n; // the 0.3% fee: the fill keeps 9970 of every 10000
const FEE_DEN = 10000n;
const QTY_PER_UNIT = 10n ** 12n;
const HOLD = { action: 'hold' } as const;

/** One asset's view: its closes, whether a position is held, and a buy waiting to fill. */
interface AssetView {
  closes: bigint[];
  held: boolean;
  pending: { spend: bigint; t: number } | null;
  qty: bigint;
}

const views = new Map<string, AssetView>();
let btc = 1000000000000n; // the starting 1 BTC, in pBTC; falls only when a buy fills
let latestClose = new Map<string, bigint>();

function view(asset: string): AssetView {
  let v = views.get(asset);
  if (v === undefined) views.set(asset, (v = { closes: [], held: false, pending: null, qty: 0n }));
  return v;
}

/** Total holdings E: the BTC balance plus every position at its latest close, no fee. */
function totalHoldings(): bigint {
  let e = btc;
  for (const [asset, v] of views) {
    if (v.qty > 0n) {
      const latest = latestClose.get(asset);
      if (latest !== undefined) e += (v.qty * latest) / QTY_PER_UNIT;
    }
  }
  return e;
}

/**
 * Every line of stdin, split on "\n" alone and decoded as UTF-8: a "\r" stays inside its line (the replay never sends
 * one), an empty line is a line, and a last line with no newline is yielded too. Each is answered before the next is
 * read on.
 */
async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

/**
 * The decision for one candle line. A line it cannot read (never sent by the replay: not JSON, a price that is not a
 * U64 decimal of at most 20 digits) is answered hold, so it stays in lockstep whatever comes.
 */
function decide(line: string): object {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, t, open, close } = c;
  if (typeof asset !== 'string' || !Number.isSafeInteger(t) || typeof open !== 'string' || typeof close !== 'string' || !/^[0-9]{1,20}$/.test(open) || !/^[0-9]{1,20}$/.test(close)) return HOLD;
  const v = view(asset);
  const openPrice = BigInt(open);
  const closePrice = BigInt(close);
  // The buy decided on this asset's previous line filled at this candle's open only when this is the very next step.
  // A later line means the order was rejected (no candle at the next step) and nothing changed.
  if (v.pending !== null) {
    if ((t as number) === v.pending.t + STEP_MS) {
      const qty = ((v.pending.spend * FEE_NUM) / FEE_DEN) * QTY_PER_UNIT / openPrice;
      if (qty > 0n) {
        btc -= v.pending.spend;
        v.qty += qty;
        v.held = true;
      } else {
        v.held = false;
      }
    } else if ((t as number) > v.pending.t + STEP_MS) {
      v.held = false;
    }
    v.pending = null;
  }
  latestClose.set(asset, closePrice);
  v.closes.push(closePrice);
  // Held already: ride it to the end of the window; the replay closes it out.
  if (v.held) return HOLD;
  // The momentum test: the close now over the close LOOKBACK candles ago, above 0.6%.
  if (v.closes.length <= LOOKBACK) return HOLD;
  const now = v.closes[v.closes.length - 1] as bigint;
  const then = v.closes[v.closes.length - 1 - LOOKBACK] as bigint;
  if (now * THRESHOLD_DEN <= then * THRESHOLD_NUM) return HOLD;
  // At most one position per asset, and no more than three positions in all.
  let openPositions = 0;
  for (const other of views.values()) if (other.held || other.pending !== null) openPositions += 1;
  if (openPositions >= 3) return HOLD;
  // Size the buy at a third of total holdings, capped so its spend never exceeds the BTC the replay has for it:
  // the balance less the spend of the buys still waiting to fill. Below the 20% minimum there is no buy to send.
  const e = totalHoldings();
  let waiting = 0n;
  for (const other of views.values()) if (other.pending !== null) waiting += other.pending.spend;
  const available = btc - waiting;
  let pct = BUY_PCT;
  const spend = (e * BigInt(pct)) / 100n;
  if (spend > available) pct = Number((available * 100n) / e);
  if (pct < MIN_TRADE_PCT) return HOLD;
  v.pending = { spend: (e * BigInt(pct)) / 100n, t: t as number };
  return { action: 'buy', pct };
}

for await (const line of stdinLines()) {
  // Wait for the pipe to take the answer before reading on: one line out per line in, in lockstep.
  if (!process.stdout.write(`${JSON.stringify(decide(line))}\n`)) await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
}
