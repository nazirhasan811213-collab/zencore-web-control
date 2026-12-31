# ZenCore MT5 chart feed

The publisher reads current MT5 candles and Bid price for XAUUSD and BTCUSD on an existing Windows terminal. It samples every 250 ms plus MT5 and network time. MT5 supplies the actual candle OHLC, including intrabar extremes. ZenCore displays the current broker candle temporarily and shows the source badge `LIVE · MT5`. Pine history, indicators, SOP and execution continue through the existing channels. A stale broker feed falls back to Pine.

## Configuration

1. Deploy the application code. In the ZenCore service environment, set `ZENCORE_CHART_QUOTE_TOKEN` to a new secret of at least 32 characters. Use the same secret on one publisher. Store the two copies in your existing secret storage.
2. On the existing Windows MT5 VPS, use 64-bit Python with the terminal open and signed in. Install the publisher's dependency with `py -m pip install MetaTrader5`.
3. Set `ZENCORE_CHART_URL` to the ZenCore HTTPS origin. Set `ZENCORE_CHART_QUOTE_TOKEN` in the publisher process environment. For multiple terminals, set `ZENCORE_MT5_TERMINAL` to the chosen terminal64.exe path. If needed, set `ZENCORE_MT5_XAUUSD` and `ZENCORE_MT5_BTCUSD` to the exact broker symbols.
4. Run `py mt5-chart-feed/publisher.py`. Keep the chosen terminal and publisher running. A Windows scheduled task can start it at sign-in.
5. In the ZenCore dashboard, select XAUUSD or BTCUSD and TF1, TF3 or TF5. Compare `LIVE · MT5` and the tick timing against the existing MT5 chart. In System Status, inspect `MT5 chart feed` per symbol.

The POST endpoint uses its dedicated token and accepts fresh snapshots. Its data reaches the chart through a separate authenticated SSE event. The environment variable enables the feed. Keep the existing TradingView alerts for Pine visual layers and SOP.
