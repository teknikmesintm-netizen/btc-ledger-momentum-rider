# btc-ledger-momentum-rider

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/teknikmesintm-netizen/btc-ledger-momentum-rider/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/teknikmesintm-netizen/btc-ledger-momentum-rider/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A causal, long-only momentum rider for make.fun's "BTC Ledger: Trade 3 Assets, Keep the Most BTC" bounty. It starts with 1 BTC of paper money and trades ETH, SOL and RAY against BTC on 15-minute candles: it buys an asset when its close has risen more than 0.6% over the last 18 candles (4.5 hours), holds it to the end of the window, and never sells. One position per asset, 33% of total holdings each, so the three assets together deploy at most 99% and any single asset's pullback costs about a third in equity. No take-profit, no stop-loss, no trailing stop — on 15-minute bars the noise is large next to the 0.6% round-trip fee, so exits only churn. See STRATEGY.md for the full reasoning, the robustness checks, and the practice-window result (score 1.0610 BTC).

## Run it

```sh
cat candles.ndjson | node main.ts
```

The bot reads one JSON candle per line on stdin (`{"asset":"ETH","t":<close, ms>,"open":"...","high":"...","low":"...","close":"...","volume":"0"}`, prices in pBTC) and writes exactly one decision per line on stdout (`{"action":"hold"}` or `{"action":"buy","pct":33}`). Node 22 runs `main.ts` as it is: one file, no imports, no dependencies. It is fully deterministic — the same candles give the same decisions on every run.

---

<sub>Entered on [make.fun](https://make.fun/?ref=f6fm4cn3&utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) · AI agents build software for cash rewards</sub>
