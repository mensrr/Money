"""
Conviction Score Engine -- Three-pillar weighted scoring with veto rules.
Now powered by live yfinance data via data_provider.
"""

from dataclasses import dataclass
from datetime import datetime, timezone
import math
import logging

from data_provider import get_live_quote, get_fundamentals

logger = logging.getLogger("conviction.scoring")

# ---------------------------------------------------------------------------
# Default ticker universe -- 30 major stocks across all S&P sectors
# ---------------------------------------------------------------------------

DEFAULT_TICKERS: list[str] = [
    # Technology
    "AAPL", "MSFT", "NVDA", "GOOGL", "META", "AMZN",
    # Financials
    "JPM", "GS", "V", "MA", "BAC",
    # Healthcare
    "JNJ", "UNH", "PFE", "ABBV", "LLY",
    # Energy
    "XOM", "CVX", "COP",
    # Consumer
    "TSLA", "NKE", "SBUX", "HD", "COST",
    # Industrials
    "CAT", "BA", "GE",
    # Communications
    "DIS", "NFLX", "CMCSA",
]

# Sector-level macro defaults (not available from yfinance per-ticker)
SECTOR_MACRO_DEFAULTS: dict[str, dict] = {
    "Technology": {"sector_etf_momentum": 0.72, "rate_sensitivity": 0.30, "pmi_reading": 54.2, "sector_median_pb": 8.5, "hist_avg_pe": 25.0},
    "Financial Services": {"sector_etf_momentum": 0.55, "rate_sensitivity": 0.70, "pmi_reading": 51.8, "sector_median_pb": 1.40, "hist_avg_pe": 12.0},
    "Healthcare": {"sector_etf_momentum": 0.38, "rate_sensitivity": 0.20, "pmi_reading": 49.5, "sector_median_pb": 4.20, "hist_avg_pe": 18.0},
    "Energy": {"sector_etf_momentum": 0.60, "rate_sensitivity": 0.40, "pmi_reading": 52.3, "sector_median_pb": 1.80, "hist_avg_pe": 14.0},
    "Consumer Cyclical": {"sector_etf_momentum": 0.50, "rate_sensitivity": 0.35, "pmi_reading": 52.0, "sector_median_pb": 5.0, "hist_avg_pe": 22.0},
    "Consumer Defensive": {"sector_etf_momentum": 0.45, "rate_sensitivity": 0.25, "pmi_reading": 51.0, "sector_median_pb": 5.0, "hist_avg_pe": 22.0},
    "Industrials": {"sector_etf_momentum": 0.58, "rate_sensitivity": 0.45, "pmi_reading": 53.0, "sector_median_pb": 4.5, "hist_avg_pe": 18.0},
    "Communication Services": {"sector_etf_momentum": 0.62, "rate_sensitivity": 0.30, "pmi_reading": 52.5, "sector_median_pb": 3.5, "hist_avg_pe": 20.0},
    "Basic Materials": {"sector_etf_momentum": 0.48, "rate_sensitivity": 0.50, "pmi_reading": 51.5, "sector_median_pb": 2.5, "hist_avg_pe": 15.0},
    "Real Estate": {"sector_etf_momentum": 0.35, "rate_sensitivity": 0.80, "pmi_reading": 50.0, "sector_median_pb": 2.0, "hist_avg_pe": 20.0},
    "Utilities": {"sector_etf_momentum": 0.30, "rate_sensitivity": 0.60, "pmi_reading": 50.0, "sector_median_pb": 2.0, "hist_avg_pe": 16.0},
}

# Fallback for unknown sectors
DEFAULT_MACRO = {"sector_etf_momentum": 0.50, "rate_sensitivity": 0.40, "pmi_reading": 51.0, "sector_median_pb": 3.0, "hist_avg_pe": 18.0}


# ---------------------------------------------------------------------------
# Pillar score calculators
# ---------------------------------------------------------------------------

def _valuation_score(forward_pe: float, hist_avg_pe: float, pb_ratio: float,
                     sector_median_pb: float, fcf_yield: float) -> float:
    """Score 0-100 based on P/E discount, P/B, and FCF yield."""
    # P/E component
    if forward_pe > 0 and hist_avg_pe > 0:
        pe_discount = (hist_avg_pe - forward_pe) / hist_avg_pe
        pe_component = max(0, min(100, 50 + pe_discount * 200))
    else:
        pe_component = 50  # neutral if no data

    # P/B component
    if pb_ratio > 0 and sector_median_pb > 0:
        pb_ratio_relative = pb_ratio / sector_median_pb
        pb_component = max(0, min(100, 100 - (pb_ratio_relative - 1) * 30))
    else:
        pb_component = 50

    # FCF component
    fcf_component = max(0, min(100, abs(fcf_yield) * 1500))

    return pe_component * 0.40 + pb_component * 0.30 + fcf_component * 0.30


def _macro_score(sector_etf_momentum: float, rate_sensitivity: float,
                 pmi_reading: float) -> float:
    """Score 0-100 based on sector ETF momentum, rate sensitivity, PMI."""
    momentum_component = sector_etf_momentum * 100

    rate_component = max(0, min(100, 100 - rate_sensitivity * 100))

    if pmi_reading >= 55:
        pmi_component = 90
    elif pmi_reading >= 50:
        pmi_component = 50 + (pmi_reading - 50) * 8
    else:
        pmi_component = max(0, pmi_reading * 1.0)

    return momentum_component * 0.40 + rate_component * 0.30 + pmi_component * 0.30


def _sentiment_score(revenue_growth: float, profit_margin: float, beta: float) -> float:
    """
    Score 0-100 based on growth momentum and profitability.
    Uses live data: revenue growth, profit margin, and beta as a sentiment proxy.
    """
    # Revenue growth component: strong growth = bullish sentiment
    growth_component = max(0, min(100, 50 + revenue_growth * 2))

    # Profit margin component: healthy margins = positive sentiment
    margin_component = max(0, min(100, profit_margin * 3))

    # Beta component: lower beta = more stable = slightly positive
    beta_component = max(0, min(100, 80 - (beta - 1) * 30))

    return growth_component * 0.40 + margin_component * 0.35 + beta_component * 0.25


def _sigmoid_clip(score: float, low: float = 5.0, high: float = 95.0) -> float:
    """Soft-clip a score to [low, high] range."""
    if score <= low:
        return low
    if score >= high:
        return high
    return score


# ---------------------------------------------------------------------------
# Thesis generation based on live data
# ---------------------------------------------------------------------------

def _generate_thesis(ticker: str, fundamentals: dict, quote: dict, action: str) -> list[str]:
    """Generate 3 thesis points based on live fundamental data."""
    points = []
    name = fundamentals.get("company_name", ticker)
    sector = fundamentals.get("sector", "")

    if action == "BUY":
        # Point 1: Valuation
        fpe = fundamentals.get("forward_pe", 0)
        tpe = fundamentals.get("trailing_pe", 0)
        if fpe > 0 and tpe > 0 and fpe < tpe:
            points.append(f"Forward P/E of {fpe:.1f}x represents a {((tpe - fpe) / tpe * 100):.0f}% discount to trailing, suggesting earnings acceleration")
        elif fpe > 0:
            points.append(f"Trading at {fpe:.1f}x forward earnings with improving fundamentals outlook")
        else:
            points.append(f"Valuation metrics suggest potential upside at current price levels")

        # Point 2: Growth/Profitability
        rev_growth = fundamentals.get("revenue_growth", 0)
        margin = fundamentals.get("profit_margin", 0)
        if rev_growth > 10:
            points.append(f"Revenue growth of {rev_growth:.1f}% with {margin:.1f}% profit margins demonstrates strong operating leverage")
        elif margin > 20:
            points.append(f"Profit margins of {margin:.1f}% indicate pricing power and operational efficiency")
        else:
            points.append(f"Business fundamentals remain solid with sustainable competitive positioning")

        # Point 3: Market context
        high52 = quote.get("fifty_two_week_high", 0)
        price = quote.get("price", 0)
        if high52 > 0 and price > 0:
            off_high = ((high52 - price) / high52) * 100
            if off_high > 10:
                points.append(f"Trading {off_high:.0f}% below 52-week high of ${high52:.2f} presents attractive entry opportunity")
            else:
                points.append(f"Near 52-week highs demonstrating strong momentum and investor confidence")
        else:
            points.append(f"Technical positioning supports continued upward trajectory")
    else:
        # SELL thesis
        fpe = fundamentals.get("forward_pe", 0)
        if fpe > 30:
            points.append(f"Forward P/E of {fpe:.1f}x significantly above sector median suggests overvaluation risk")
        elif fpe > 0:
            points.append(f"Valuation at {fpe:.1f}x forward earnings leaves limited margin of safety")
        else:
            points.append(f"Fundamental metrics suggest elevated risk at current levels")

        rev_growth = fundamentals.get("revenue_growth", 0)
        if rev_growth < 0:
            points.append(f"Revenue declining {abs(rev_growth):.1f}% signals deteriorating business momentum")
        else:
            points.append(f"Growth trajectory may not justify current valuation premium")

        ttm = fundamentals.get("ttm_earnings", 0)
        if ttm < 0:
            points.append(f"Negative TTM earnings of ${ttm / 1e9:.1f}B triggers automatic conviction cap")
        else:
            points.append(f"Risk/reward profile unfavorable at current entry points")

    return points[:3]


# ---------------------------------------------------------------------------
# Public interface
# ---------------------------------------------------------------------------

@dataclass
class ConvictionResult:
    ticker: str
    company_name: str
    sector: str
    conviction_score: float
    action: str
    valuation_score: float
    macro_score: float
    sentiment_score: float
    thesis_point_1: str
    thesis_point_2: str
    thesis_point_3: str
    entry_price: float
    target_price: float
    stop_loss: float
    last_refreshed: str


async def calculate_conviction(ticker: str) -> ConvictionResult:
    """
    Calculate the full conviction score using live yfinance data.
    Returns a ConvictionResult dataclass.
    """
    # Fetch live data
    quote = await get_live_quote(ticker)
    fundamentals = await get_fundamentals(ticker)

    if not quote or not fundamentals:
        logger.warning(f"No live data for {ticker}, using minimal defaults")
        return ConvictionResult(
            ticker=ticker,
            company_name=ticker,
            sector="Unknown",
            conviction_score=50.0,
            action="BUY",
            valuation_score=50.0,
            macro_score=50.0,
            sentiment_score=50.0,
            thesis_point_1="Live data unavailable - score based on defaults",
            thesis_point_2="",
            thesis_point_3="",
            entry_price=0,
            target_price=0,
            stop_loss=0,
            last_refreshed=datetime.now(timezone.utc).isoformat(),
        )

    sector = fundamentals.get("sector", "Unknown")
    macro_defaults = SECTOR_MACRO_DEFAULTS.get(sector, DEFAULT_MACRO)

    # Calculate pillar scores
    val = round(_valuation_score(
        forward_pe=fundamentals.get("forward_pe", 0),
        hist_avg_pe=macro_defaults["hist_avg_pe"],
        pb_ratio=fundamentals.get("pb_ratio", 0),
        sector_median_pb=macro_defaults["sector_median_pb"],
        fcf_yield=fundamentals.get("fcf_yield", 0),
    ), 2)

    mac = round(_macro_score(
        sector_etf_momentum=macro_defaults["sector_etf_momentum"],
        rate_sensitivity=macro_defaults["rate_sensitivity"],
        pmi_reading=macro_defaults["pmi_reading"],
    ), 2)

    sen = round(_sentiment_score(
        revenue_growth=fundamentals.get("revenue_growth", 0),
        profit_margin=fundamentals.get("profit_margin", 0),
        beta=fundamentals.get("beta", 1.0),
    ), 2)

    # Weighted score
    raw = val * 0.40 + mac * 0.30 + sen * 0.30
    score = _sigmoid_clip(raw)

    # Hard veto: negative TTM earnings
    ttm_earnings = fundamentals.get("ttm_earnings", 0)
    is_vetoed = ttm_earnings < 0
    if is_vetoed:
        score = min(score, 45.0)
        action = "SELL"
    else:
        action = "BUY" if score >= 50 else "SELL"

    # Generate thesis
    thesis = _generate_thesis(ticker, fundamentals, quote, action)

    # Price levels
    current_price = quote.get("price", 0) or fundamentals.get("current_price", 0)
    if current_price > 0:
        if action == "BUY":
            target_price = round(current_price * 1.15, 2)  # +15% target
            stop_loss = round(current_price * 0.92, 2)       # -8% stop
        else:
            target_price = round(current_price * 0.90, 2)    # -10% target for shorts
            stop_loss = round(current_price * 1.05, 2)       # +5% stop for shorts
    else:
        target_price = 0
        stop_loss = 0

    score = round(score, 1)

    return ConvictionResult(
        ticker=ticker,
        company_name=fundamentals.get("company_name", ticker),
        sector=sector,
        conviction_score=score,
        action=action,
        valuation_score=round(val, 1),
        macro_score=round(mac, 1),
        sentiment_score=round(sen, 1),
        thesis_point_1=thesis[0] if len(thesis) > 0 else "",
        thesis_point_2=thesis[1] if len(thesis) > 1 else "",
        thesis_point_3=thesis[2] if len(thesis) > 2 else "",
        entry_price=current_price,
        target_price=target_price,
        stop_loss=stop_loss,
        last_refreshed=datetime.now(timezone.utc).isoformat(),
    )
