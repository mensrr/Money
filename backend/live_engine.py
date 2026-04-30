"""
Live Trading Engine -- evaluates active strategies against real-time market data.

Fixes applied:
  - Concurrent history + price fetching (semaphore=3) to avoid rate limiting
  - Uses fast_info for prices (lightweight) instead of full .info scrape
  - Daily NAV upsert (one row/day) instead of per-cycle inserts
  - Per-strategy asyncio locks prevent concurrent double-execution
"""

import asyncio
import logging
import math
from datetime import datetime, timezone
from typing import Optional

import db
from scoring_engine import DEFAULT_TICKERS
from data_provider import get_price_history, get_live_price_fast
from simulation_engine import get_signal

logger = logging.getLogger("conviction.live")

# ---------------------------------------------------------------------------
# Per-strategy locks — only one evaluation per strategy at a time
# ---------------------------------------------------------------------------
_strategy_locks: dict[int, asyncio.Lock] = {}


def _get_strategy_lock(strategy_id: int) -> asyncio.Lock:
    if strategy_id not in _strategy_locks:
        _strategy_locks[strategy_id] = asyncio.Lock()
    return _strategy_locks[strategy_id]


# ---------------------------------------------------------------------------
# Main evaluation loop (called by APScheduler every 5 minutes)
# ---------------------------------------------------------------------------

async def evaluate_live_strategies():
    """
    Background job: evaluate every active live strategy.

    Rate-limit strategy:
      - Price history is cached for 1 hour  → at most 30 yfinance history calls/hour
      - Live prices use fast_info, cached 2 min → at most 30 lightweight calls/cycle
      - Semaphore(3) caps concurrent in-flight requests to yfinance
    """
    active_strategies = await db.get_active_live_strategies()
    if not active_strategies:
        return

    logger.info(f"Evaluating {len(active_strategies)} live strategies...")

    # Semaphore: max 3 concurrent yfinance requests at a time
    sem = asyncio.Semaphore(3)

    async def fetch_history_safe(ticker: str):
        async with sem:
            return ticker, await get_price_history(ticker, "6mo")

    async def fetch_price_safe(ticker: str):
        async with sem:
            return ticker, await get_live_price_fast(ticker)

    # -----------------------------------------------------------------------
    # 1. Fetch 6-month histories concurrently (cached 1hr — minimal API hits)
    # -----------------------------------------------------------------------
    history_results = await asyncio.gather(
        *[fetch_history_safe(t) for t in DEFAULT_TICKERS],
        return_exceptions=True,
    )
    histories: dict[str, list] = {}
    for result in history_results:
        if isinstance(result, Exception):
            logger.error(f"History fetch error: {result}")
            continue
        ticker, history = result
        histories[ticker] = history or []

    # -----------------------------------------------------------------------
    # 2. Fetch live prices concurrently (fast_info, cached 2min, lightweight)
    # -----------------------------------------------------------------------
    price_results = await asyncio.gather(
        *[fetch_price_safe(t) for t in DEFAULT_TICKERS],
        return_exceptions=True,
    )
    live_prices: dict[str, Optional[float]] = {}
    for result in price_results:
        if isinstance(result, Exception):
            logger.error(f"Price fetch error: {result}")
            continue
        ticker, price = result
        if price:
            live_prices[ticker] = price

    # -----------------------------------------------------------------------
    # 3. Merge today's live price into history as the latest bar
    # -----------------------------------------------------------------------
    today_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    for ticker in DEFAULT_TICKERS:
        history = histories.get(ticker, [])
        live_price = live_prices.get(ticker)
        if live_price and history:
            if history[-1]["date"] == today_date:
                history[-1]["close"] = live_price
            else:
                history.append({
                    "date": today_date,
                    "open": live_price,
                    "high": live_price,
                    "low": live_price,
                    "close": live_price,
                    "volume": 0,
                })
        histories[ticker] = history

    # -----------------------------------------------------------------------
    # 4. Evaluate each strategy — skip if already being evaluated this cycle
    # -----------------------------------------------------------------------
    for strategy in active_strategies:
        lock = _get_strategy_lock(strategy["id"])
        if lock.locked():
            logger.warning(
                f"Strategy {strategy['id']} already evaluating — skipping cycle."
            )
            continue
        async with lock:
            try:
                await process_strategy(strategy, histories)
            except Exception as e:
                logger.error(
                    f"Error processing live strategy {strategy['id']}: {e}"
                )


# ---------------------------------------------------------------------------
# Per-strategy trade evaluation
# ---------------------------------------------------------------------------

async def process_strategy(strategy: dict, histories: dict):
    strategy_id = strategy["id"]
    model_type = strategy["model_type"]
    cash = strategy["cash"]

    # Load open positions from DB
    positions = await db.get_live_positions(strategy_id)
    pos_map = {p["ticker"]: p for p in positions}

    # Compute NAV once BEFORE any trades (prevents position-sizing drift)
    current_nav = cash
    for pos in positions:
        hist = histories.get(pos["ticker"], [])
        price = hist[-1]["close"] if hist else pos["entry_price"]
        current_nav += pos["shares"] * price

    # 5% of NAV per position
    target_position_value = current_nav * 0.05

    for ticker in DEFAULT_TICKERS:
        history_window = histories.get(ticker, [])
        if not history_window:
            continue

        latest_price = history_window[-1].get("close", 0)
        if not latest_price:
            continue

        signal = get_signal(model_type, history_window)

        if signal == "BUY" and ticker not in pos_map:
            if cash >= target_position_value > 0:
                shares = math.floor(target_position_value / latest_price)
                if shares > 0:
                    cost = shares * latest_price
                    cash -= cost
                    await db.set_live_position(strategy_id, ticker, shares, latest_price)
                    await db.log_live_trade(
                        strategy_id, ticker, "BUY", latest_price, shares, cost
                    )
                    pos_map[ticker] = {"shares": shares, "entry_price": latest_price}
                    logger.info(
                        f"Strategy {strategy_id} BUY {shares}x {ticker} @ ${latest_price:.2f}"
                    )

        elif signal == "SELL" and ticker in pos_map:
            pos = pos_map[ticker]
            shares = pos["shares"]
            revenue = shares * latest_price
            pnl = revenue - (shares * pos["entry_price"])
            cash += revenue

            await db.set_live_position(strategy_id, ticker, 0, 0)
            await db.log_live_trade(
                strategy_id, ticker, "SELL", latest_price, shares, revenue, pnl
            )
            del pos_map[ticker]
            logger.info(
                f"Strategy {strategy_id} SELL {shares}x {ticker} @ ${latest_price:.2f} "
                f"| PnL: ${pnl:+.2f}"
            )

    # Persist updated cash
    await db.update_live_strategy(strategy_id, cash)

    # Upsert today's NAV (one row per day — no unbounded growth)
    final_nav = cash
    for ticker, pos in pos_map.items():
        hist = histories.get(ticker, [])
        price = hist[-1]["close"] if hist else pos["entry_price"]
        final_nav += pos["shares"] * price

    await db.upsert_live_nav(strategy_id, round(final_nav, 2))
