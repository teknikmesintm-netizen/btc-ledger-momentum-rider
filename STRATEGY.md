# STRATEGY.md — Diversified Momentum Rider

## The idea in one paragraph

This bot is a causal, long-only momentum rider. It starts with 1 BTC of paper
money and trades ETH, SOL and RAY against BTC on 15-minute candles. It buys
an asset when that asset's close has risen more than 0.6% over the last 18
candles (4.5 hours), holds it to the end of the window, and never sells. It
holds at most one position per asset, sized at 33% of total holdings each, so
the three assets together deploy at most 99% and the equity drawdown of any
single asset's pullback is cut to roughly a third. There is no take-profit, no
stop-loss and no trailing stop.

## Why this shape

The score is the final BTC times one minus the worst drawdown, so a policy
needs upside *and* a shallow drawdown, and every trade pays a 0.3% fee each
way (0.6% a round trip). On 15-minute bars the noise is about 0.3–0.5% a
step, so:

- **Exits churn.** A 1-candle momentum rule makes 440 trades on the practice
  window and loses about 21% to fees and whipsaws. Tight take-profits and
  trailing stops fire on noise and give back the rally. So this bot does not
  exit at all: the replay closes every position at the latest close at the
  end, with the same fee a manual sale would pay.
- **Entries need confirmation.** A single up-candle is noise. An 18-candle
  (4.5-hour) return above 0.6% means the asset has actually moved, not just
  ticked. The trigger is computed in exact integers (close now × 1000 >
  close 18 steps ago × 1006), so no float ever touches a price.
- **Diversification caps the drawdown.** The three assets rarely pull back
  on the same step. Holding a third in each means one asset's sharp candle
  costs about a third of its size in equity, while a rally shared by all
  three is still captured almost whole.
- **No fitted schedule.** The practice window's top scores (about 1.43 BTC)
  sit exactly at the perfect-foresight optimum for that window: they are
  trade schedules fitted to the public practice data, and a fixed schedule
  cannot transfer to the final window (11–14 December), which is recorded
  after entries close. This bot is a policy, not a schedule: it reads only
  past candles and decides live, so the same rules run unchanged on any
  window. It was checked for robustness on the practice window and on 40
  block-bootstrapped synthetic windows (same cross-asset correlation, drift
  drawn from −8% to +8%): it beats buy-and-hold on the synthetic mean
  (0.977 vs 0.916) and on the worst window (0.85 vs 0.77), because it sits
  in BTC when momentum is absent instead of riding a falling asset down.

## The exact rules

- **Universe:** ETH, SOL, RAY, each quoted in BTC (pBTC per whole unit).
  BTC itself is never bought; holding BTC is holding cash.
- **Entry:** for each asset, keep its closes. When the asset is not held and
  its close now is more than 0.6% above its close 18 candles ago, buy 33%
  of total holdings. At most three positions (one per asset).
- **Exit:** none. A held position rides to the end of the window.
- **Sizing safety:** the bot mirrors the replay's ledger with exact BigInt
  arithmetic (same formulas as the rules). A buy's spend is
  floor(E × pct / 100), where E is total holdings (BTC balance plus every
  position at its latest close). If that spend would exceed the BTC the
  replay has for it (balance less the spend of buys still waiting to fill),
  the percent is cut to fit; below the 20% minimum there is no buy. A buy
  fills at the open of the asset's next candle; if the asset's next line is
  later than t + 15 minutes the order was rejected and the bot treats the
  asset as not held.
- **Determinism:** no clock, no randomness, no network, no iteration order
  that can vary. The same candles give the same decisions on every run.

## Practice-window result (kit's local grader, `grade-local --driver process`)

- Score **1,060,972,123,630 pBTC (1.0610 BTC)**, final BTC
  1,087,775,149,330 pBTC, worst drawdown 24,640 millionths (2.46%),
  3 trades (one per asset), 0 rejected decisions. For comparison:
  buy-and-hold ETH scores 1.0689, the 1-candle momentum baseline 0.6209,
  and the perfect-foresight optimum for the practice window is 1.4373 —
  a ceiling no causal policy can reach, and one this bot does not chase.
