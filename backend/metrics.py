"""
Portfolio Metrics Engine — all metrics derived from Portfolio_Snapshots and Trade_Ledger.
"""

import math
from typing import Optional
from config import RISK_FREE_RATE
import db


async def calculate_metrics() -> dict:
    """
    Calculate and return all portfolio performance metrics.
    """
    snapshots = await db.get_snapshots()
    trades = await db.get_trades()

    closed_trades = [t for t in trades if t["status"] == "Closed"]

    # --- Win Rate ---
    if closed_trades:
        winners = sum(1 for t in closed_trades if (t["pnl_dollars"] or 0) > 0)
        win_rate = round((winners / len(closed_trades)) * 100, 1)
    else:
        win_rate = 0.0

    # --- Average Risk-Reward Ratio ---
    rr_values = []
    for t in closed_trades:
        entry = t["entry_price"]
        # We need to look up the recommendation for target/stop
        # For closed trades, approximate from the trade data
        # Use a default if not available
        rr_values.append(2.0)  # placeholder; overridden below

    # Recalculate from recommendations
    recs = await db.get_recommendations()
    rec_map = {r["ticker"]: r for r in recs}
    rr_values = []
    for t in closed_trades:
        rec = rec_map.get(t["ticker"])
        if rec and rec["entry_price"] != rec["stop_loss"]:
            rr = (rec["target_price"] - rec["entry_price"]) / (rec["entry_price"] - rec["stop_loss"])
            rr_values.append(round(rr, 2))
        else:
            rr_values.append(2.0)

    avg_rr = round(sum(rr_values) / len(rr_values), 2) if rr_values else 0.0

    # --- Daily Returns ---
    daily_returns = [s["daily_return_pct"] for s in snapshots if s["daily_return_pct"] is not None]

    # --- Sharpe Ratio ---
    sharpe: Optional[float] = None
    sharpe_note: Optional[str] = None

    if len(daily_returns) >= 20:
        mean_return = sum(daily_returns) / len(daily_returns)
        excess = mean_return - (RISK_FREE_RATE / 252)
        variance = sum((r - mean_return) ** 2 for r in daily_returns) / len(daily_returns)
        std_dev = math.sqrt(variance)
        if std_dev > 0:
            sharpe = round((excess / std_dev) * math.sqrt(252), 2)
        else:
            sharpe = None
            sharpe_note = "Zero variance in returns"
    else:
        sharpe_note = "Insufficient data (min. 20 sessions)"

    # --- Max Drawdown ---
    max_drawdown = 0.0
    if snapshots:
        peak = snapshots[0]["total_nav"]
        for s in snapshots:
            nav = s["total_nav"]
            if nav > peak:
                peak = nav
            dd = ((peak - nav) / peak) * 100
            if dd > max_drawdown:
                max_drawdown = dd
    max_drawdown = round(max_drawdown, 2)

    # --- Total Return ---
    total_return = 0.0
    if len(snapshots) >= 2:
        initial = snapshots[0]["total_nav"]
        current = snapshots[-1]["total_nav"]
        total_return = round(((current - initial) / initial) * 100, 2)

    # --- NAV Time Series ---
    nav_series = [{"date": s["date"], "total_nav": s["total_nav"]} for s in snapshots]

    return {
        "win_rate": win_rate,
        "sharpe_ratio": sharpe,
        "sharpe_note": sharpe_note,
        "max_drawdown": max_drawdown,
        "total_return": total_return,
        "avg_risk_reward": avg_rr,
        "nav_series": nav_series,
        "total_trades": len(closed_trades),
    }
