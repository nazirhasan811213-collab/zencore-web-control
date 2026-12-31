"""Publish chart-only quotes from an existing logged-in MT5 terminal."""
import json
import logging
import math
import os
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

PERIODS = (1, 3, 5)
FIELDS = ("open", "high", "low", "close")
LOG = logging.getLogger("ZenCore chart feed")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


HTTP = build_opener(NoRedirect())


def snapshot(mt5, symbol, broker_symbol, timeframes, now_ms):
    tick = mt5.symbol_info_tick(broker_symbol)
    if not tick or not math.isfinite(tick.bid) or tick.bid <= 0:
        return None
    age = now_ms - tick.time_msc
    if age < -3000 or age > 10000:
        return None
    bars = []
    for minutes, timeframe in zip(PERIODS, timeframes):
        rates = mt5.copy_rates_from_pos(broker_symbol, timeframe, 0, 1)
        if rates is None or len(rates) != 1:
            continue
        bar = rates[0]
        bar_time = int(bar["time"]) * 1000
        span = minutes * 60000
        prices = {field: float(bar[field]) for field in FIELDS}
        if bar_time == tick.time_msc // span * span and all(price > 0 and math.isfinite(price) for price in prices.values()):
            bars.append({"timeframe": minutes, "time": bar_time, **prices})
    if not bars:
        return None
    return {"symbol": symbol, "at": tick.time_msc, "price": tick.bid, "bars": bars}


def publish(endpoint, token, frame):
    request = Request(
        endpoint,
        data=json.dumps(frame, allow_nan=False).encode(),
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {token}"},
        method="POST",
    )
    with HTTP.open(request, timeout=3) as response:
        response.read()


def main():
    import MetaTrader5 as mt5

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    site = os.environ.get("ZENCORE_CHART_URL", "").rstrip("/")
    token = os.environ.get("ZENCORE_CHART_QUOTE_TOKEN", "")
    target = urlsplit(site)
    if target.scheme != "https" or not target.hostname or target.username or target.query or target.fragment or target.path or len(token) < 32:
        raise SystemExit("Set ZENCORE_CHART_URL to the ZenCore HTTPS origin and set ZENCORE_CHART_QUOTE_TOKEN.")
    endpoint = f"{site}/api/analysis/chart-quotes"
    path = os.environ.get("ZENCORE_MT5_TERMINAL", "")
    stop = os.environ.get("ZENCORE_CHART_STOP_FILE")
    if stop and Path(stop).exists():
        return
    connected = mt5.initialize(path=path, timeout=5000) if path else mt5.initialize(timeout=5000)
    if not connected:
        raise SystemExit("MT5 connection unavailable. Check that the chosen terminal is open and signed in.")
    symbols = {name: os.environ.get(f"ZENCORE_MT5_{name}", name) for name in ("XAUUSD", "BTCUSD")}
    timeframes = (mt5.TIMEFRAME_M1, mt5.TIMEFRAME_M3, mt5.TIMEFRAME_M5)
    sent = {}
    last_error = {}
    unavailable = set()
    try:
        for symbol, broker_symbol in list(symbols.items()):
            if not mt5.symbol_select(broker_symbol, True):
                LOG.warning("%s: symbol unavailable; check broker symbol mapping.", symbol)
                del symbols[symbol]
        if not symbols:
            raise SystemExit("No broker symbols available.")
        LOG.info("Publishing chart data for %s.", ", ".join(symbols))
        while not stop or not Path(stop).exists():
            for symbol, broker_symbol in symbols.items():
                frame = snapshot(mt5, symbol, broker_symbol, timeframes, int(time.time() * 1000))
                if frame is None:
                    if symbol not in unavailable:
                        LOG.info("%s: waiting for a fresh broker tick and candle.", symbol)
                        unavailable.add(symbol)
                    continue
                if frame["at"] <= sent.get(symbol, 0):
                    continue
                try:
                    publish(endpoint, token, frame)
                except HTTPError as error:
                    if error.code in (401, 403, 404):
                        raise SystemExit(f"ZenCore publisher refused access ({error.code}). Check the configured endpoint and token.") from None
                    if time.monotonic() - last_error.get(symbol, -float("inf")) >= 15:
                        LOG.warning("%s: server returned HTTP %s.", symbol, error.code)
                        last_error[symbol] = time.monotonic()
                except OSError:
                    if time.monotonic() - last_error.get(symbol, -float("inf")) >= 15:
                        LOG.warning("%s: unable to reach ZenCore.", symbol)
                        last_error[symbol] = time.monotonic()
                else:
                    sent[symbol] = frame["at"]
                    if symbol in unavailable:
                        LOG.info("%s: quote updates resumed.", symbol)
                        unavailable.remove(symbol)
            time.sleep(0.25)
    except KeyboardInterrupt:
        pass
    finally:
        mt5.shutdown()


if __name__ == "__main__":
    main()
