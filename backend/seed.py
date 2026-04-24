"""
Seed script — populates the database with mock data for immediate frontend rendering.
Run once: python seed.py
"""

import asyncio
import random
from datetime import datetime, timedelta, timezone

from db import init_db, upsert_recommendation, create_trade, close_trade, append_snapshot
from scoring_engine import calculate_conviction, TICKER_META

TICKERS = ["AAPL", "MSFT", "JPM", "GS", "JNJ", "UNH", "XOM", "CVX"]


async def seed_recommendations() -> None:
    """Calculate and store conviction scores for all tickers."""
    print("Seeding recommendations...")
    for ticker in TICKERS:
        result = calculate_conviction(ticker)
        await upsert_recommendation(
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
        print(f"  {ticker}: conviction={result.conviction_score}, action={result.action}")
    print("  Done.\n")


async def seed_trades() -> None:
    """Create 12 closed trades with realistic P&L — aim for ~65% win rate."""
    print("Seeding trades...")

    trade_data = [
        # (ticker, entry_price, exit_price, exit_reason, is_win)
        ("AAPL", 175.20, 192.50, "Target Hit", True),
        ("AAPL", 182.40, 178.10, "Stop Hit", False),
        ("MSFT", 390.00, 425.80, "Target Hit", True),
        ("MSFT", 405.00, 418.30, "Manual Close", True),
        ("JPM", 185.50, 198.70, "Target Hit", True),
        ("JPM", 192.00, 183.20, "Stop Hit", False),
        ("GS", 440.00, 468.50, "Target Hit", True),
        ("JNJ", 150.30, 158.90, "Target Hit", True),
        ("JNJ", 155.00, 148.20, "Stop Hit", False),
        ("XOM", 100.50, 112.30, "Target Hit", True),
        ("XOM", 105.20, 110.80, "Manual Close", True),
        ("CVX", 148.60, 143.50, "Stop Hit", False),
    ]

    base_date = datetime.now(timezone.utc) - timedelta(days=90)

    for i, (ticker, entry, exit_p, reason, _) in enumerate(trade_data):
        entry_date = base_date + timedelta(days=i * 5)
        capital = 100_000 * 0.02  # $2,000 per trade

        from db import get_db
        async with get_db() as db:
            cursor = await db.execute(
                """
                INSERT INTO Trade_Ledger
                    (ticker, entry_date, entry_price, capital_allocated, status,
                     exit_date, exit_price, exit_reason, pnl_dollars, pnl_percent)
                VALUES (?, ?, ?, ?, 'Closed', ?, ?, ?, ?, ?)
                """,
                (
                    ticker,
                    entry_date.isoformat(),
                    entry,
                    capital,
                    (entry_date + timedelta(days=random.randint(3, 15))).isoformat(),
                    exit_p,
                    reason,
                    round((exit_p - entry) * (capital / entry), 2),
                    round(((exit_p - entry) / entry) * 100, 4),
                ),
            )
            await db.commit()
        print(f"  Trade #{i+1}: {ticker} {entry} -> {exit_p} ({reason})")

    print("  Done.\n")


async def seed_snapshots() -> None:
    """Create 60 daily NAV snapshots with realistic equity curve variance."""
    print("Seeding portfolio snapshots (60 days)...")

    nav = 100_000.0
    base_date = datetime.now(timezone.utc) - timedelta(days=85)
    day_count = 0

    for i in range(85):
        current_date = base_date + timedelta(days=i)
        # Skip weekends
        if current_date.weekday() >= 5:
            continue

        day_count += 1
        if day_count > 60:
            break

        # Simulate daily return: slight upward drift with realistic volatility
        # Mean daily return ~0.04%, std dev ~0.8%
        daily_return = random.gauss(0.0004, 0.008)

        # Add occasional larger moves
        if random.random() < 0.05:
            daily_return += random.choice([-0.02, 0.025])

        nav = nav * (1 + daily_return)
        daily_pct = round(daily_return * 100, 4)

        await append_snapshot(
            date_str=current_date.strftime("%Y-%m-%d"),
            total_nav=round(nav, 2),
            daily_return_pct=daily_pct,
        )

    print(f"  Final NAV: ${nav:,.2f} after {day_count} trading days")
    print("  Done.\n")


async def main() -> None:
    print("=" * 60)
    print("CONVICTION Dashboard - Database Seed Script")
    print("=" * 60 + "\n")

    await init_db()
    await seed_recommendations()
    await seed_trades()
    await seed_snapshots()

    print("=" * 60)
    print("Seed complete. Database ready.")
    print("=" * 60)


if __name__ == "__main__":
    asyncio.run(main())
