"""
Live data provider -- wraps yfinance for real market data.
All calls run in threads to avoid blocking the async event loop.
Uses Data_Cache table for TTL-based caching.
"""

import asyncio
import json
import logging
from datetime import datetime, timezone
from typing import Optional

import yfinance as yf
import db

logger = logging.getLogger("conviction.data")

# Cache TTLs in seconds
QUOTE_TTL = 180          # 3 minutes for live quotes (refreshes within 5-min scheduler cycle)
LIVE_PRICE_TTL = 120     # 2 minutes for lightweight fast-price checks used by live engine
FUNDAMENTALS_TTL = 3600  # 1 hour for fundamentals
HISTORY_TTL = 3600       # 1 hour for price history (daily bars don't change frequently)
INFO_TTL = 86400         # 24 hours for company info


def _fetch_fast_price(ticker: str) -> Optional[float]:
    """
    Lightweight price fetch using a 5-day daily history call.
    Avoids fast_info which has a '_dividends' AttributeError in yfinance 1.3.0.
    Returns the most recent closing price, or None on failure.
    """
    try:
        t = yf.Ticker(ticker)
        hist = t.history(period="5d", interval="1d")
        if hist.empty:
            return None
        return float(hist["Close"].iloc[-1])
    except Exception as e:
        logger.error(f"yfinance price fetch error for {ticker}: {e}")
        return None


def _fetch_ticker_info(ticker: str) -> dict:
    """Synchronous yfinance call -- runs in thread."""
    try:
        t = yf.Ticker(ticker)
        info = t.info or {}
        return info
    except Exception as e:
        logger.error(f"yfinance info error for {ticker}: {e}")
        return {}


def _fetch_history(ticker: str, period: str = "6mo", interval: str = "1d") -> list[dict]:
    """Synchronous yfinance call -- runs in thread."""
    try:
        t = yf.Ticker(ticker)
        df = t.history(period=period, interval=interval)
        if df.empty:
            return []
        df = df.reset_index()
        result = []
        for _, row in df.iterrows():
            date_val = row.get("Date", row.get("Datetime", ""))
            if hasattr(date_val, "strftime"):
                date_str = date_val.strftime("%Y-%m-%d")
            else:
                date_str = str(date_val)[:10]
            result.append({
                "date": date_str,
                "open": round(float(row.get("Open", 0)), 2),
                "high": round(float(row.get("High", 0)), 2),
                "low": round(float(row.get("Low", 0)), 2),
                "close": round(float(row.get("Close", 0)), 2),
                "volume": int(row.get("Volume", 0)),
            })
        return result
    except Exception as e:
        logger.error(f"yfinance history error for {ticker}: {e}")
        return []


async def get_live_quote(ticker: str) -> dict:
    """
    Returns current quote data:
    price, change, change_percent, volume, market_cap, day_high, day_low,
    fifty_two_week_high, fifty_two_week_low, prev_close
    """
    cache_key = f"quote:{ticker}"
    cached = await db.get_cache(cache_key, QUOTE_TTL)
    if cached:
        return cached

    info = await asyncio.to_thread(_fetch_ticker_info, ticker)
    if not info:
        return {}

    price = info.get("currentPrice") or info.get("regularMarketPrice") or info.get("previousClose", 0)
    prev_close = info.get("regularMarketPreviousClose") or info.get("previousClose", 0)
    change = round(price - prev_close, 2) if price and prev_close else 0
    change_pct = round((change / prev_close) * 100, 2) if prev_close else 0

    quote = {
        "price": round(float(price), 2) if price else 0,
        "change": change,
        "change_percent": change_pct,
        "volume": info.get("regularMarketVolume") or info.get("volume", 0),
        "market_cap": info.get("marketCap", 0),
        "day_high": info.get("dayHigh") or info.get("regularMarketDayHigh", 0),
        "day_low": info.get("dayLow") or info.get("regularMarketDayLow", 0),
        "fifty_two_week_high": info.get("fiftyTwoWeekHigh", 0),
        "fifty_two_week_low": info.get("fiftyTwoWeekLow", 0),
        "prev_close": prev_close,
    }

    await db.set_cache(cache_key, quote)
    return quote


async def get_fundamentals(ticker: str) -> dict:
    """
    Returns fundamental data for scoring:
    forward_pe, trailing_pe, pb_ratio, fcf_yield, ttm_earnings,
    dividend_yield, revenue_growth, profit_margin, sector, industry, etc.
    """
    cache_key = f"fundamentals:{ticker}"
    cached = await db.get_cache(cache_key, FUNDAMENTALS_TTL)
    if cached:
        return cached

    info = await asyncio.to_thread(_fetch_ticker_info, ticker)
    if not info:
        return {}

    # Extract fundamentals
    market_cap = info.get("marketCap", 0)
    fcf = info.get("freeCashflow", 0)
    fcf_yield = (fcf / market_cap) if (market_cap and fcf) else 0

    fundamentals = {
        "company_name": info.get("longName") or info.get("shortName", ticker),
        "sector": info.get("sector", "Unknown"),
        "industry": info.get("industry", "Unknown"),
        "forward_pe": info.get("forwardPE", 0) or 0,
        "trailing_pe": info.get("trailingPE", 0) or 0,
        "pb_ratio": info.get("priceToBook", 0) or 0,
        "fcf_yield": round(fcf_yield, 4),
        "ttm_earnings": info.get("netIncomeToCommon", 0) or 0,
        "dividend_yield": round((info.get("dividendYield", 0) or 0) * 100, 2),
        "revenue_growth": round((info.get("revenueGrowth", 0) or 0) * 100, 2),
        "profit_margin": round((info.get("profitMargins", 0) or 0) * 100, 2),
        "operating_margin": round((info.get("operatingMargins", 0) or 0) * 100, 2),
        "return_on_equity": round((info.get("returnOnEquity", 0) or 0) * 100, 2),
        "debt_to_equity": info.get("debtToEquity", 0) or 0,
        "market_cap": market_cap,
        "enterprise_value": info.get("enterpriseValue", 0) or 0,
        "beta": info.get("beta", 1.0) or 1.0,
        "avg_volume": info.get("averageVolume", 0) or 0,
        "description": (info.get("longBusinessSummary", "") or "")[:500],
        "website": info.get("website", ""),
        "employees": info.get("fullTimeEmployees", 0) or 0,
        "current_price": info.get("currentPrice") or info.get("regularMarketPrice") or 0,
    }

    await db.set_cache(cache_key, fundamentals)
    return fundamentals


async def get_live_price_fast(ticker: str) -> Optional[float]:
    """
    Returns just the current price using yfinance fast_info.
    Cached for 2 minutes. Use this in the live engine instead of get_live_quote()
    to avoid heavy .info scrapes on every 5-minute evaluation cycle.
    """
    cache_key = f"fast_price:{ticker}"
    cached = await db.get_cache(cache_key, LIVE_PRICE_TTL)
    if cached is not None:
        return cached.get("price")

    price = await asyncio.to_thread(_fetch_fast_price, ticker)
    if price is not None:
        await db.set_cache(cache_key, {"price": price})
    return price


async def get_price_history(ticker: str, period: str = "6mo") -> list[dict]:
    """Returns OHLCV price history."""
    cache_key = f"history:{ticker}:{period}"
    cached = await db.get_cache(cache_key, HISTORY_TTL)
    if cached:
        return cached

    history = await asyncio.to_thread(_fetch_history, ticker, period)

    if history:
        await db.set_cache(cache_key, history)
    return history


async def get_company_info(ticker: str) -> dict:
    """Returns company metadata."""
    cache_key = f"info:{ticker}"
    cached = await db.get_cache(cache_key, INFO_TTL)
    if cached:
        return cached

    info = await asyncio.to_thread(_fetch_ticker_info, ticker)
    if not info:
        return {}

    company = {
        "name": info.get("longName") or info.get("shortName", ticker),
        "sector": info.get("sector", "Unknown"),
        "industry": info.get("industry", "Unknown"),
        "description": (info.get("longBusinessSummary", "") or "")[:800],
        "website": info.get("website", ""),
        "employees": info.get("fullTimeEmployees", 0) or 0,
        "country": info.get("country", ""),
        "exchange": info.get("exchange", ""),
    }

    await db.set_cache(cache_key, company)
    return company


async def validate_ticker(ticker: str) -> bool:
    """Check if a ticker is valid on Yahoo Finance."""
    try:
        info = await asyncio.to_thread(_fetch_ticker_info, ticker)
        return bool(info and info.get("regularMarketPrice") or info.get("currentPrice"))
    except Exception:
        return False
