import asyncio
import logging
import math
from datetime import datetime, timezone
import db
from scoring_engine import DEFAULT_TICKERS
from data_provider import get_price_history, get_live_quote
from simulation_engine import get_signal

logger = logging.getLogger("conviction.live")

async def evaluate_live_strategies():
    """
    Background job to evaluate active live strategies.
    Runs periodically.
    """
    active_strategies = await db.get_active_live_strategies()
    if not active_strategies:
        return

    logger.info(f"Evaluating {len(active_strategies)} live strategies...")

    # Fetch latest history for all default tickers + live quotes
    histories = {}
    for ticker in DEFAULT_TICKERS:
        # Fetch 6mo history for SMA indicators
        history = await get_price_history(ticker, "6mo")
        # Fetch live quote to get the very latest price
        live_quote = await get_live_quote(ticker)
        
        # Append today's "close" if live_quote is available
        if live_quote and history:
            latest_price = live_quote.get("price", history[-1]["close"])
            # Create a mock day bar for today to feed into the signal generator
            today_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
            
            # If the last history bar is already today, just update the close
            if history[-1]["date"] == today_date:
                history[-1]["close"] = latest_price
            else:
                # Add a new bar for the current live price
                history.append({
                    "date": today_date,
                    "close": latest_price
                })
        histories[ticker] = history

    for strategy in active_strategies:
        try:
            await process_strategy(strategy, histories)
        except Exception as e:
            logger.error(f"Error processing live strategy {strategy['id']}: {e}")

async def process_strategy(strategy: dict, histories: dict):
    strategy_id = strategy["id"]
    model_type = strategy["model_type"]
    cash = strategy["cash"]
    
    # Get current positions
    positions = await db.get_live_positions(strategy_id)
    # Convert list of dicts to a map of ticker -> position
    pos_map = {p["ticker"]: p for p in positions}
    
    # Calculate current NAV before trades
    current_nav = cash
    for pos in positions:
        ticker = pos["ticker"]
        latest_price = histories.get(ticker, [{}])[-1].get("close", pos["entry_price"])
        current_nav += pos["shares"] * latest_price
    
    # Target 5% per position like in simulation
    target_position_value = current_nav * 0.05
    
    for ticker in DEFAULT_TICKERS:
        history_window = histories.get(ticker, [])
        if not history_window:
            continue
            
        latest_price = history_window[-1]["close"]
        signal = get_signal(model_type, history_window)
        
        if signal == "BUY" and ticker not in pos_map:
            if cash >= target_position_value:
                shares = math.floor(target_position_value / latest_price)
                if shares > 0:
                    cost = shares * latest_price
                    cash -= cost
                    await db.set_live_position(strategy_id, ticker, shares, latest_price)
                    await db.log_live_trade(strategy_id, ticker, "BUY", latest_price, shares, cost)
                    pos_map[ticker] = {"shares": shares, "entry_price": latest_price}
                    logger.info(f"Live Strategy {strategy_id} BOUGHT {shares} {ticker} at {latest_price}")
                    
        elif signal == "SELL" and ticker in pos_map:
            pos = pos_map[ticker]
            shares = pos["shares"]
            entry_price = pos["entry_price"]
            revenue = shares * latest_price
            pnl = revenue - (shares * entry_price)
            cash += revenue
            
            await db.set_live_position(strategy_id, ticker, 0, 0) # Clear position
            await db.log_live_trade(strategy_id, ticker, "SELL", latest_price, shares, revenue, pnl)
            del pos_map[ticker]
            logger.info(f"Live Strategy {strategy_id} SOLD {shares} {ticker} at {latest_price}. PnL: {pnl}")

    # Update strategy cash
    await db.update_live_strategy(strategy_id, cash)
    
    # Recalculate and append NAV
    final_nav = cash
    for ticker, pos in pos_map.items():
        latest_price = histories.get(ticker, [{}])[-1].get("close", pos["entry_price"])
        final_nav += pos["shares"] * latest_price
        
    await db.append_live_nav(strategy_id, round(final_nav, 2))
