"""
FastAPI application -- main entry point.
Includes: CORS, auth, all API routes, APScheduler background job.
Now with live yfinance data, stock detail endpoint, and add-ticker feature.
"""

import asyncio
import asyncio
import logging
from collections import deque
from datetime import datetime, timezone
from typing import Optional

from fastapi import FastAPI, Depends, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger

from config import API_SECRET_TOKEN, RISK_PER_TRADE
import db
import metrics
from scoring_engine import calculate_conviction, DEFAULT_TICKERS
from data_provider import get_live_quote, get_fundamentals, get_price_history, validate_ticker
from simulation_engine import run_simulation
from live_engine import evaluate_live_strategies

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("conviction")

# ---------------------------------------------------------------------------
# App & Middleware
# ---------------------------------------------------------------------------
app = FastAPI(title="CONVICTION API", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------
security = HTTPBearer()


async def verify_token(credentials: HTTPAuthorizationCredentials = Depends(security)) -> str:
    if credentials.credentials != API_SECRET_TOKEN:
        raise HTTPException(status_code=401, detail="Invalid authentication token")
    return credentials.credentials


# ---------------------------------------------------------------------------
# Pydantic models
# ---------------------------------------------------------------------------
class TradeCreate(BaseModel):
    ticker: str
    action: str


class TradeClose(BaseModel):
    exit_price: float
    exit_reason: str


class AddTicker(BaseModel):
    ticker: str

class SimulationRequest(BaseModel):
    name: str
    model_type: str
    period: str
    initial_capital: float

class LiveStrategyRequest(BaseModel):
    name: str
    model_type: str
    initial_capital: float

# ---------------------------------------------------------------------------
# Startup / Shutdown
# ---------------------------------------------------------------------------
scheduler = AsyncIOScheduler()


@app.on_event("startup")
async def startup():
    logger.info("Initializing database...")
    await db.init_db()

    # Seed the watchlist with default tickers
    existing_watchlist = await db.get_watchlist_tickers()
    if not existing_watchlist:
        logger.info(f"Seeding watchlist with {len(DEFAULT_TICKERS)} default tickers...")
        for ticker in DEFAULT_TICKERS:
            await db.add_to_watchlist(ticker, is_default=True)
        logger.info("Watchlist seeded.")

    # Check if we have recommendations -- if not, build initial scores
    existing_recs = await db.get_recommendations()
    if not existing_recs:
        logger.info("No recommendations found -- running initial scoring (this may take a minute)...")
        await refresh_all_scores()
        logger.info("Initial scoring complete.")

    # Check snapshots -- seed minimal if empty
    snapshots = await db.get_snapshots()
    if not snapshots:
        logger.info("No snapshots found -- creating initial snapshot.")
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        await db.append_snapshot(today, 100_000.0, None)

    # Start scheduler -- refresh every hour during market hours
    scheduler.add_job(
        refresh_all_scores,
        CronTrigger(
            hour="9-16",
            minute=30,
            day_of_week="mon-fri",
            timezone="America/New_York",
        ),
        id="refresh_scores",
        replace_existing=True,
    )
    from apscheduler.triggers.interval import IntervalTrigger
    scheduler.add_job(
        evaluate_live_strategies,
        IntervalTrigger(minutes=5),
        id="live_strategies",
        replace_existing=True,
    )
    scheduler.start()
    logger.info("Scheduler started -- refresh job registered and live strategies running every 5 mins.")


@app.on_event("shutdown")
async def shutdown():
    scheduler.shutdown(wait=False)
    logger.info("Scheduler shut down.")


# ---------------------------------------------------------------------------
# Background Job
# ---------------------------------------------------------------------------
async def refresh_all_scores():
    """Refresh conviction scores for all watchlist tickers."""
    logger.info("=== Score refresh job started ===")
    tickers = await db.get_watchlist_tickers()
    if not tickers:
        tickers = DEFAULT_TICKERS

    success_count = 0
    error_count = 0

    for ticker in tickers:
        try:
            result = await calculate_conviction(ticker)
            await db.upsert_recommendation(
                {
                    "ticker": result.ticker,
                    "company_name": result.company_name,
                    "sector": result.sector,
                    "conviction_score": result.conviction_score,
                    "action": result.action,
                    "valuation_score": result.valuation_score,
                    "macro_score": result.macro_score,
                    "sentiment_score": result.sentiment_score,
                    "thesis_point_1": result.thesis_point_1,
                    "thesis_point_2": result.thesis_point_2,
                    "thesis_point_3": result.thesis_point_3,
                    "entry_price": result.entry_price,
                    "target_price": result.target_price,
                    "stop_loss": result.stop_loss,
                    "last_refreshed": result.last_refreshed,
                }
            )
            success_count += 1
            logger.info(f"  Refreshed {ticker}: score={result.conviction_score}")
        except Exception as e:
            error_count += 1
            logger.error(f"  Error refreshing {ticker}: {e}")

    # Append daily snapshot
    nav = await db.get_latest_nav()
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    snapshots = await db.get_snapshots()
    if len(snapshots) >= 2:
        prev_nav = snapshots[-1]["total_nav"]
        daily_ret = ((nav - prev_nav) / prev_nav) * 100 if prev_nav else 0
    else:
        daily_ret = 0.0
    await db.append_snapshot(today, nav, round(daily_ret, 4))

    logger.info(f"=== Score refresh complete: {success_count} ok, {error_count} errors ===")


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------
@app.get("/health")
async def health():
    return {
        "status": "ok",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "version": "2.0.0",
    }


# ---------------------------------------------------------------------------
# Recommendations
# ---------------------------------------------------------------------------
@app.get("/api/recommendations")
async def get_recommendations(
    sector: Optional[str] = Query(None),
    min_score: float = Query(0),
    sort_by: str = Query("conviction_score"),
    _token: str = Depends(verify_token),
):
    recs = await db.get_recommendations(sector=sector, min_score=min_score, sort_by=sort_by)
    return recs


@app.get("/api/sectors")
async def get_sectors(_token: str = Depends(verify_token)):
    return await db.get_all_sectors()


# ---------------------------------------------------------------------------
# Stock Detail (NEW)
# ---------------------------------------------------------------------------
@app.get("/api/stocks/{ticker}")
async def get_stock_detail(ticker: str, _token: str = Depends(verify_token)):
    """Full stock detail: quote, fundamentals, history, recommendation, trades."""
    ticker = ticker.upper()

    # Fetch all data in parallel-ish (they have their own caching)
    quote = await get_live_quote(ticker)
    fundamentals = await get_fundamentals(ticker)
    history = await get_price_history(ticker, period="6mo")
    recommendation = await db.get_recommendation_by_ticker(ticker)
    trades = await db.get_trades_for_ticker(ticker)

    if not quote and not fundamentals:
        raise HTTPException(status_code=404, detail=f"No data found for ticker: {ticker}")

    return {
        "ticker": ticker,
        "quote": quote,
        "fundamentals": fundamentals,
        "history": history,
        "recommendation": recommendation,
        "trades": trades,
    }


@app.get("/api/stocks/{ticker}/history")
async def get_stock_history(
    ticker: str,
    period: str = Query("6mo"),
    _token: str = Depends(verify_token),
):
    """Returns price history only."""
    ticker = ticker.upper()
    history = await get_price_history(ticker, period=period)
    if not history:
        raise HTTPException(status_code=404, detail=f"No history found for {ticker}")
    return history


# ---------------------------------------------------------------------------
# Watchlist / Add Ticker (NEW)
# ---------------------------------------------------------------------------
@app.get("/api/watchlist")
async def get_watchlist(_token: str = Depends(verify_token)):
    return await db.get_watchlist()


@app.post("/api/watchlist")
async def add_ticker(body: AddTicker, _token: str = Depends(verify_token)):
    """Add a new ticker to the watchlist and immediately score it."""
    ticker = body.ticker.upper().strip()

    # Check if already in watchlist
    existing = await db.get_watchlist_tickers()
    if ticker in existing:
        rec = await db.get_recommendation_by_ticker(ticker)
        return {"status": "already_exists", "ticker": ticker, "recommendation": rec}

    # Validate the ticker
    is_valid = await validate_ticker(ticker)
    if not is_valid:
        raise HTTPException(status_code=400, detail=f"Invalid ticker symbol: {ticker}")

    # Add to watchlist
    await db.add_to_watchlist(ticker, is_default=False)

    # Score it immediately
    try:
        result = await calculate_conviction(ticker)
        await db.upsert_recommendation(
            {
                "ticker": result.ticker,
                "company_name": result.company_name,
                "sector": result.sector,
                "conviction_score": result.conviction_score,
                "action": result.action,
                "valuation_score": result.valuation_score,
                "macro_score": result.macro_score,
                "sentiment_score": result.sentiment_score,
                "thesis_point_1": result.thesis_point_1,
                "thesis_point_2": result.thesis_point_2,
                "thesis_point_3": result.thesis_point_3,
                "entry_price": result.entry_price,
                "target_price": result.target_price,
                "stop_loss": result.stop_loss,
                "last_refreshed": result.last_refreshed,
            }
        )
        rec = await db.get_recommendation_by_ticker(ticker)
        return {"status": "added", "ticker": ticker, "recommendation": rec}
    except Exception as e:
        logger.error(f"Error scoring new ticker {ticker}: {e}")
        return {"status": "added_no_score", "ticker": ticker, "error": str(e)}


@app.delete("/api/watchlist/{ticker}")
async def remove_ticker(ticker: str, _token: str = Depends(verify_token)):
    ticker = ticker.upper()
    removed = await db.remove_from_watchlist(ticker)
    if not removed:
        raise HTTPException(status_code=400, detail="Cannot remove default ticker or ticker not found")
    return {"status": "removed", "ticker": ticker}


# ---------------------------------------------------------------------------
# Portfolio Performance
# ---------------------------------------------------------------------------
@app.get("/api/portfolio-performance")
async def portfolio_performance(_token: str = Depends(verify_token)):
    return await metrics.calculate_metrics()


# ---------------------------------------------------------------------------
# Trades
# ---------------------------------------------------------------------------
@app.post("/api/trades")
async def create_trade(body: TradeCreate, _token: str = Depends(verify_token)):
    # Check if position already open
    existing = await db.get_open_trade_for_ticker(body.ticker)
    if existing:
        raise HTTPException(status_code=409, detail=f"Open position already exists for {body.ticker}")

    # Get entry price from recommendations
    recs = await db.get_recommendations()
    rec = next((r for r in recs if r["ticker"] == body.ticker), None)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"No recommendation found for {body.ticker}")

    entry_price = rec["entry_price"]

    # Fixed fractional position sizing
    nav = await db.get_latest_nav()
    capital = nav * RISK_PER_TRADE

    trade = await db.create_trade(body.ticker, entry_price, round(capital, 2))
    return trade


@app.patch("/api/trades/{trade_id}/close")
async def close_trade_endpoint(trade_id: int, body: TradeClose, _token: str = Depends(verify_token)):
    trade = await db.close_trade(trade_id, body.exit_price, body.exit_reason)
    if trade is None:
        raise HTTPException(status_code=404, detail="Trade not found or already closed")
    return trade


@app.get("/api/trades")
async def get_trades(_token: str = Depends(verify_token)):
    return await db.get_trades()

# ---------------------------------------------------------------------------
# Simulations (NEW)
# ---------------------------------------------------------------------------
@app.post("/api/simulations")
async def create_simulation(body: SimulationRequest, _token: str = Depends(verify_token)):
    try:
        result = await run_simulation(body.name, body.model_type, body.initial_capital, body.period)
        saved = await db.save_simulation(result)
        return saved
    except Exception as e:
        logger.error(f"Error running simulation: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/simulations")
async def list_simulations(_token: str = Depends(verify_token)):
    return await db.get_simulations()

@app.get("/api/simulations/{sim_id}")
async def get_simulation(sim_id: int, _token: str = Depends(verify_token)):
    sim = await db.get_simulation_by_id(sim_id)
    if not sim:
        raise HTTPException(status_code=404, detail="Simulation not found")
    return sim

# ---------------------------------------------------------------------------
# Live Trading (NEW)
# ---------------------------------------------------------------------------
@app.post("/api/live-strategies")
async def create_live_strategy(body: LiveStrategyRequest, _token: str = Depends(verify_token)):
    try:
        saved = await db.create_live_strategy(body.name, body.model_type, body.initial_capital)
        # Note: first evaluation is handled by the scheduler (within 5 minutes).
        # We intentionally do NOT trigger evaluate_live_strategies() here to avoid
        # a race condition with the scheduler running concurrently.
        return saved
    except Exception as e:
        logger.error(f"Error creating live strategy: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/live-strategies")
async def list_live_strategies(_token: str = Depends(verify_token)):
    return await db.get_live_strategies()

@app.get("/api/live-strategies/{strategy_id}")
async def get_live_strategy(strategy_id: int, _token: str = Depends(verify_token)):
    strategy = await db.get_live_strategy_by_id(strategy_id)
    if not strategy:
        raise HTTPException(status_code=404, detail="Strategy not found")
    return strategy

@app.post("/api/live-strategies/{strategy_id}/stop")
async def stop_live_strategy(strategy_id: int, _token: str = Depends(verify_token)):
    strategy = await db.get_live_strategy_by_id(strategy_id)
    if not strategy:
        raise HTTPException(status_code=404, detail="Strategy not found")
        
    # Liquidating live positions
    positions = await db.get_live_positions(strategy_id)
    cash = strategy["cash"]
    for pos in positions:
        quote = await get_live_quote(pos["ticker"])
        price = quote.get("price", pos["entry_price"]) if quote else pos["entry_price"]
        revenue = pos["shares"] * price
        cash += revenue
        pnl = revenue - (pos["shares"] * pos["entry_price"])
        await db.set_live_position(strategy_id, pos["ticker"], 0, 0)
        await db.log_live_trade(strategy_id, pos["ticker"], "SELL", price, pos["shares"], revenue, pnl)
        
    await db.update_live_strategy(strategy_id, cash, "Stopped")
    await db.append_live_nav(strategy_id, cash)
    
    return {"status": "stopped", "strategy_id": strategy_id}

# ---------------------------------------------------------------------------
# Manual Refresh
# ---------------------------------------------------------------------------
recent_refreshes = deque()
MAX_REFRESHES_PER_HOUR = 3

@app.post("/api/refresh")
async def manual_refresh(_token: str = Depends(verify_token)):
    """Trigger a manual score refresh for all tickers. Rate limited to 3 per hour."""
    now = datetime.now(timezone.utc)
    
    # Remove timestamps older than 1 hour (3600 seconds)
    while recent_refreshes and (now - recent_refreshes[0]).total_seconds() > 3600:
        recent_refreshes.popleft()
        
    if len(recent_refreshes) >= MAX_REFRESHES_PER_HOUR:
        raise HTTPException(status_code=429, detail="Rate limit exceeded. Maximum 3 manual refreshes per hour.")
        
    recent_refreshes.append(now)
    # Run the refresh in the background so we can return immediately
    asyncio.create_task(refresh_all_scores())
    
    return {"status": "refresh_started", "timestamp": now.isoformat()}


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
