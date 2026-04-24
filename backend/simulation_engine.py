"""
Simulation Engine -- Backtesting technical models against historical price data.
"""

import asyncio
import logging
from datetime import datetime, timezone
import math

from scoring_engine import DEFAULT_TICKERS
from data_provider import get_price_history

logger = logging.getLogger("conviction.simulation")

# ---------------------------------------------------------------------------
# Simple Technical Models
# ---------------------------------------------------------------------------

def calculate_sma(prices: list[float], period: int) -> float:
    if len(prices) < period:
        return sum(prices) / len(prices) if prices else 0
    return sum(prices[-period:]) / period


def momentum_signal(history_window: list[dict]) -> str:
    """Buy when SMA20 > SMA50, Sell when SMA20 < SMA50"""
    closes = [day["close"] for day in history_window]
    if len(closes) < 50:
        return "HOLD"
    
    sma20 = calculate_sma(closes, 20)
    sma50 = calculate_sma(closes, 50)
    
    # Needs a small threshold to prevent excessive whipsaw
    if sma20 > sma50 * 1.01:
        return "BUY"
    elif sma20 < sma50 * 0.99:
        return "SELL"
    return "HOLD"


def mean_reversion_signal(history_window: list[dict]) -> str:
    """Buy after 3 consecutive down days, Sell after 2 consecutive up days"""
    if len(history_window) < 4:
        return "HOLD"
    
    closes = [day["close"] for day in history_window[-4:]]
    
    # 3 consecutive down days
    if closes[0] > closes[1] > closes[2] > closes[3]:
        return "BUY"
    
    # 2 consecutive up days
    if closes[-3] < closes[-2] < closes[-1]:
        return "SELL"
        
    return "HOLD"


def get_signal(model_type: str, history_window: list[dict]) -> str:
    if model_type == "momentum":
        return momentum_signal(history_window)
    elif model_type == "mean_reversion":
        return mean_reversion_signal(history_window)
    return "HOLD"

# ---------------------------------------------------------------------------
# Simulation Runner
# ---------------------------------------------------------------------------

async def run_simulation(name: str, model_type: str, initial_capital: float, period: str) -> dict:
    """
    Run a historical backtest.
    """
    logger.info(f"Starting simulation '{name}': {model_type} for {period} with ${initial_capital}")
    
    # 1. Fetch history for all default tickers with concurrency limit
    sem = asyncio.Semaphore(5)  # Limit to 5 concurrent requests to avoid rate limits
    
    async def fetch_with_sem(ticker):
        async with sem:
            return await get_price_history(ticker, period=period)
            
    fetch_tasks = [fetch_with_sem(ticker) for ticker in DEFAULT_TICKERS]
    histories = await asyncio.gather(*fetch_tasks)
    
    # Group by date to step through time
    # date -> { ticker: {open, high, low, close, volume} }
    date_map = {}
    for i, ticker in enumerate(DEFAULT_TICKERS):
        for day in histories[i]:
            date = day["date"]
            if date not in date_map:
                date_map[date] = {}
            date_map[date][ticker] = day
            
    sorted_dates = sorted(list(date_map.keys()))
    if not sorted_dates:
        raise ValueError("No historical data available for the given period.")
        
    # 2. Initialize Portfolio State
    cash = initial_capital
    positions = {} # ticker -> {shares, entry_price}
    nav_series = []
    trade_log = []
    
    # We need a rolling window of history for the technical indicators
    # We will simulate this by keeping track of the history seen so far
    seen_history = {ticker: [] for ticker in DEFAULT_TICKERS}
    
    # 3. Run Simulation loop
    for current_date in sorted_dates:
        daily_data = date_map[current_date]
        
        # Update seen history
        for ticker, data in daily_data.items():
            seen_history[ticker].append(data)
            
        current_nav = cash
        
        # Process each ticker
        for ticker, data in daily_data.items():
            current_price = data["close"]
            
            # Value of current positions
            if ticker in positions:
                current_nav += positions[ticker]["shares"] * current_price
                
            # Get trading signal
            signal = get_signal(model_type, seen_history[ticker])
            
            # Execute logic (Simplified: target 5% position size on BUY)
            target_position_value = current_nav * 0.05
            
            if signal == "BUY" and ticker not in positions:
                if cash >= target_position_value:
                    shares = math.floor(target_position_value / current_price)
                    if shares > 0:
                        cost = shares * current_price
                        cash -= cost
                        positions[ticker] = {"shares": shares, "entry_price": current_price}
                        trade_log.append({
                            "date": current_date,
                            "ticker": ticker,
                            "action": "BUY",
                            "price": current_price,
                            "shares": shares,
                            "value": cost
                        })
                        # Update current NAV since we just spent cash but gained equity
                        current_nav = cash + sum(pos["shares"] * daily_data.get(t, {"close": pos["entry_price"]})["close"] for t, pos in positions.items())

            elif signal == "SELL" and ticker in positions:
                shares = positions[ticker]["shares"]
                entry = positions[ticker]["entry_price"]
                revenue = shares * current_price
                cash += revenue
                pnl = revenue - (shares * entry)
                
                trade_log.append({
                    "date": current_date,
                    "ticker": ticker,
                    "action": "SELL",
                    "price": current_price,
                    "shares": shares,
                    "value": revenue,
                    "pnl": pnl
                })
                del positions[ticker]
                # Update current NAV
                current_nav = cash + sum(pos["shares"] * daily_data.get(t, {"close": pos["entry_price"]})["close"] for t, pos in positions.items())

        nav_series.append({
            "date": current_date,
            "total_nav": round(current_nav, 2)
        })

    # 4. Finalizing
    final_capital = nav_series[-1]["total_nav"] if nav_series else initial_capital
    total_return = ((final_capital - initial_capital) / initial_capital) * 100
    
    # Calculate win rate from sell trades
    sell_trades = [t for t in trade_log if t["action"] == "SELL"]
    win_rate = 0.0
    if sell_trades:
        winners = sum(1 for t in sell_trades if t.get("pnl", 0) > 0)
        win_rate = (winners / len(sell_trades)) * 100

    logger.info(f"Simulation completed. Final Capital: ${final_capital:.2f}, Return: {total_return:.2f}%")

    return {
        "name": name,
        "model_type": model_type,
        "period": period,
        "initial_capital": initial_capital,
        "final_capital": round(final_capital, 2),
        "win_rate": round(win_rate, 2),
        "total_return": round(total_return, 2),
        "nav_series": nav_series,
        "trades": trade_log,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
