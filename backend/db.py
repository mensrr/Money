"""
Database engine -- async SQLite with WAL mode.
Exports: init_db(), get_db(), and all CRUD helpers.
"""

import aiosqlite
import json
from datetime import datetime, timezone
from contextlib import asynccontextmanager
from typing import Optional, AsyncIterator

from config import DATABASE_PATH


async def _enable_wal(db: aiosqlite.Connection) -> None:
    """Enable Write-Ahead Logging on every connection."""
    await db.execute("PRAGMA journal_mode=WAL")


@asynccontextmanager
async def get_db() -> AsyncIterator[aiosqlite.Connection]:
    """Async context manager that yields a WAL-enabled connection."""
    db = await aiosqlite.connect(DATABASE_PATH)
    db.row_factory = aiosqlite.Row
    await _enable_wal(db)
    try:
        yield db
    finally:
        await db.close()


async def init_db() -> None:
    """Create all tables if they do not exist."""
    async with get_db() as db:
        await db.executescript(
            """
            CREATE TABLE IF NOT EXISTS Recommendations (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                ticker      TEXT NOT NULL UNIQUE,
                company_name TEXT NOT NULL,
                sector      TEXT NOT NULL,
                conviction_score REAL NOT NULL,
                action      TEXT NOT NULL CHECK(action IN ('BUY','SELL')),
                valuation_score  REAL NOT NULL,
                macro_score      REAL NOT NULL,
                sentiment_score  REAL NOT NULL,
                thesis_point_1   TEXT,
                thesis_point_2   TEXT,
                thesis_point_3   TEXT,
                entry_price      REAL NOT NULL,
                target_price     REAL NOT NULL,
                stop_loss        REAL NOT NULL,
                last_refreshed   TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS Trade_Ledger (
                trade_id    INTEGER PRIMARY KEY AUTOINCREMENT,
                ticker      TEXT NOT NULL,
                entry_date  TEXT NOT NULL,
                entry_price REAL NOT NULL,
                capital_allocated REAL NOT NULL,
                status      TEXT NOT NULL DEFAULT 'Open' CHECK(status IN ('Open','Closed')),
                exit_date   TEXT,
                exit_price  REAL,
                exit_reason TEXT CHECK(exit_reason IN ('Target Hit','Stop Hit','Manual Close', NULL)),
                pnl_dollars REAL,
                pnl_percent REAL
            );

            CREATE TABLE IF NOT EXISTS Portfolio_Snapshots (
                snapshot_id INTEGER PRIMARY KEY AUTOINCREMENT,
                date        TEXT NOT NULL UNIQUE,
                total_nav   REAL NOT NULL,
                daily_return_pct REAL
            );

            CREATE TABLE IF NOT EXISTS Data_Cache (
                cache_key   TEXT PRIMARY KEY,
                payload     TEXT NOT NULL,
                fetched_at  TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS Watchlist (
                ticker      TEXT PRIMARY KEY,
                added_at    TEXT NOT NULL,
                is_default  INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS Simulations (
                sim_id          INTEGER PRIMARY KEY AUTOINCREMENT,
                name            TEXT NOT NULL,
                model_type      TEXT NOT NULL,
                period          TEXT NOT NULL,
                initial_capital REAL NOT NULL,
                final_capital   REAL NOT NULL,
                win_rate        REAL NOT NULL,
                total_return    REAL NOT NULL,
                nav_series_json TEXT NOT NULL,
                trades_json     TEXT NOT NULL,
                created_at      TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS Live_Strategies (
                id              INTEGER PRIMARY KEY AUTOINCREMENT,
                name            TEXT NOT NULL,
                model_type      TEXT NOT NULL,
                initial_capital REAL NOT NULL,
                cash            REAL NOT NULL,
                created_at      TEXT NOT NULL,
                status          TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active','Stopped'))
            );

            CREATE TABLE IF NOT EXISTS Live_Positions (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                strategy_id INTEGER NOT NULL,
                ticker      TEXT NOT NULL,
                shares      INTEGER NOT NULL,
                entry_price REAL NOT NULL,
                FOREIGN KEY(strategy_id) REFERENCES Live_Strategies(id)
            );

            CREATE TABLE IF NOT EXISTS Live_Trades (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                strategy_id INTEGER NOT NULL,
                ticker      TEXT NOT NULL,
                action      TEXT NOT NULL CHECK(action IN ('BUY','SELL')),
                price       REAL NOT NULL,
                shares      INTEGER NOT NULL,
                value       REAL NOT NULL,
                pnl         REAL,
                executed_at TEXT NOT NULL,
                FOREIGN KEY(strategy_id) REFERENCES Live_Strategies(id)
            );

            CREATE TABLE IF NOT EXISTS Live_Nav (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                strategy_id INTEGER NOT NULL,
                date        TEXT NOT NULL,
                total_nav   REAL NOT NULL,
                FOREIGN KEY(strategy_id) REFERENCES Live_Strategies(id)
            );
            """
        )
        await db.commit()


# ---------------------------------------------------------------------------
# Recommendations CRUD
# ---------------------------------------------------------------------------

async def upsert_recommendation(data: dict) -> None:
    async with get_db() as db:
        await db.execute(
            """
            INSERT INTO Recommendations
                (ticker, company_name, sector, conviction_score, action,
                 valuation_score, macro_score, sentiment_score,
                 thesis_point_1, thesis_point_2, thesis_point_3,
                 entry_price, target_price, stop_loss, last_refreshed)
            VALUES
                (:ticker, :company_name, :sector, :conviction_score, :action,
                 :valuation_score, :macro_score, :sentiment_score,
                 :thesis_point_1, :thesis_point_2, :thesis_point_3,
                 :entry_price, :target_price, :stop_loss, :last_refreshed)
            ON CONFLICT(ticker) DO UPDATE SET
                company_name     = excluded.company_name,
                sector           = excluded.sector,
                conviction_score = excluded.conviction_score,
                action           = excluded.action,
                valuation_score  = excluded.valuation_score,
                macro_score      = excluded.macro_score,
                sentiment_score  = excluded.sentiment_score,
                thesis_point_1   = excluded.thesis_point_1,
                thesis_point_2   = excluded.thesis_point_2,
                thesis_point_3   = excluded.thesis_point_3,
                entry_price      = excluded.entry_price,
                target_price     = excluded.target_price,
                stop_loss        = excluded.stop_loss,
                last_refreshed   = excluded.last_refreshed
            """,
            data,
        )
        await db.commit()


async def get_recommendations(
    sector: Optional[str] = None,
    min_score: float = 0,
    sort_by: str = "conviction_score",
) -> list[dict]:
    query = "SELECT * FROM Recommendations WHERE conviction_score >= ?"
    params: list = [min_score]

    if sector:
        query += " AND sector = ?"
        params.append(sector)

    if sort_by == "risk_reward":
        query += " ORDER BY (target_price - entry_price) / NULLIF(entry_price - stop_loss, 0) DESC"
    else:
        query += " ORDER BY conviction_score DESC"

    async with get_db() as db:
        cursor = await db.execute(query, params)
        rows = await cursor.fetchall()
        return [dict(r) for r in rows]


async def get_recommendation_by_ticker(ticker: str) -> Optional[dict]:
    async with get_db() as db:
        cursor = await db.execute(
            "SELECT * FROM Recommendations WHERE ticker = ?", (ticker,)
        )
        row = await cursor.fetchone()
        return dict(row) if row else None


async def get_all_tickers() -> list[str]:
    async with get_db() as db:
        cursor = await db.execute("SELECT ticker FROM Recommendations")
        rows = await cursor.fetchall()
        return [r["ticker"] for r in rows]


async def get_all_sectors() -> list[str]:
    async with get_db() as db:
        cursor = await db.execute(
            "SELECT DISTINCT sector FROM Recommendations ORDER BY sector"
        )
        rows = await cursor.fetchall()
        return [r["sector"] for r in rows]


# ---------------------------------------------------------------------------
# Watchlist CRUD
# ---------------------------------------------------------------------------

async def add_to_watchlist(ticker: str, is_default: bool = False) -> None:
    now = datetime.now(timezone.utc).isoformat()
    async with get_db() as db:
        await db.execute(
            """
            INSERT INTO Watchlist (ticker, added_at, is_default)
            VALUES (?, ?, ?)
            ON CONFLICT(ticker) DO NOTHING
            """,
            (ticker, now, 1 if is_default else 0),
        )
        await db.commit()


async def remove_from_watchlist(ticker: str) -> bool:
    async with get_db() as db:
        cursor = await db.execute(
            "DELETE FROM Watchlist WHERE ticker = ? AND is_default = 0",
            (ticker,),
        )
        await db.commit()
        return cursor.rowcount > 0


async def get_watchlist() -> list[dict]:
    async with get_db() as db:
        cursor = await db.execute(
            "SELECT * FROM Watchlist ORDER BY is_default DESC, added_at DESC"
        )
        rows = await cursor.fetchall()
        return [dict(r) for r in rows]


async def get_watchlist_tickers() -> list[str]:
    async with get_db() as db:
        cursor = await db.execute("SELECT ticker FROM Watchlist")
        rows = await cursor.fetchall()
        return [r["ticker"] for r in rows]


# ---------------------------------------------------------------------------
# Trade Ledger CRUD
# ---------------------------------------------------------------------------

async def create_trade(ticker: str, entry_price: float, capital_allocated: float) -> dict:
    now = datetime.now(timezone.utc).isoformat()
    async with get_db() as db:
        cursor = await db.execute(
            """
            INSERT INTO Trade_Ledger (ticker, entry_date, entry_price, capital_allocated, status)
            VALUES (?, ?, ?, ?, 'Open')
            """,
            (ticker, now, entry_price, capital_allocated),
        )
        await db.commit()
        trade_id = cursor.lastrowid

        cur = await db.execute("SELECT * FROM Trade_Ledger WHERE trade_id = ?", (trade_id,))
        row = await cur.fetchone()
        return dict(row)


async def close_trade(trade_id: int, exit_price: float, exit_reason: str) -> Optional[dict]:
    now = datetime.now(timezone.utc).isoformat()
    async with get_db() as db:
        cur = await db.execute("SELECT * FROM Trade_Ledger WHERE trade_id = ? AND status = 'Open'", (trade_id,))
        row = await cur.fetchone()
        if row is None:
            return None

        entry_price = row["entry_price"]
        capital = row["capital_allocated"]
        pnl_dollars = (exit_price - entry_price) * (capital / entry_price)
        pnl_percent = ((exit_price - entry_price) / entry_price) * 100

        await db.execute(
            """
            UPDATE Trade_Ledger
            SET status = 'Closed', exit_date = ?, exit_price = ?,
                exit_reason = ?, pnl_dollars = ?, pnl_percent = ?
            WHERE trade_id = ?
            """,
            (now, exit_price, exit_reason, round(pnl_dollars, 2), round(pnl_percent, 4), trade_id),
        )
        await db.commit()

        cur = await db.execute("SELECT * FROM Trade_Ledger WHERE trade_id = ?", (trade_id,))
        return dict(await cur.fetchone())


async def get_trades() -> list[dict]:
    async with get_db() as db:
        cursor = await db.execute("SELECT * FROM Trade_Ledger ORDER BY entry_date DESC")
        rows = await cursor.fetchall()
        return [dict(r) for r in rows]


async def get_trades_for_ticker(ticker: str) -> list[dict]:
    async with get_db() as db:
        cursor = await db.execute(
            "SELECT * FROM Trade_Ledger WHERE ticker = ? ORDER BY entry_date DESC",
            (ticker,),
        )
        rows = await cursor.fetchall()
        return [dict(r) for r in rows]


async def get_open_trade_for_ticker(ticker: str) -> Optional[dict]:
    async with get_db() as db:
        cur = await db.execute(
            "SELECT * FROM Trade_Ledger WHERE ticker = ? AND status = 'Open' LIMIT 1",
            (ticker,),
        )
        row = await cur.fetchone()
        return dict(row) if row else None


# ---------------------------------------------------------------------------
# Portfolio Snapshots CRUD
# ---------------------------------------------------------------------------

async def append_snapshot(date_str: str, total_nav: float, daily_return_pct: Optional[float]) -> None:
    async with get_db() as db:
        await db.execute(
            """
            INSERT INTO Portfolio_Snapshots (date, total_nav, daily_return_pct)
            VALUES (?, ?, ?)
            ON CONFLICT(date) DO UPDATE SET total_nav = excluded.total_nav,
                                            daily_return_pct = excluded.daily_return_pct
            """,
            (date_str, total_nav, daily_return_pct),
        )
        await db.commit()


async def get_snapshots() -> list[dict]:
    async with get_db() as db:
        cursor = await db.execute("SELECT * FROM Portfolio_Snapshots ORDER BY date ASC")
        rows = await cursor.fetchall()
        return [dict(r) for r in rows]


async def get_latest_nav() -> float:
    async with get_db() as db:
        cur = await db.execute("SELECT total_nav FROM Portfolio_Snapshots ORDER BY date DESC LIMIT 1")
        row = await cur.fetchone()
        return row["total_nav"] if row else 100_000.0


# ---------------------------------------------------------------------------
# Data Cache CRUD
# ---------------------------------------------------------------------------

async def get_cache(key: str, ttl_seconds: int = 900) -> Optional[dict | list]:
    async with get_db() as db:
        cur = await db.execute("SELECT * FROM Data_Cache WHERE cache_key = ?", (key,))
        row = await cur.fetchone()
        if row is None:
            return None
        fetched = datetime.fromisoformat(row["fetched_at"])
        age = (datetime.now(timezone.utc) - fetched).total_seconds()
        if age > ttl_seconds:
            return None
        return json.loads(row["payload"])


async def set_cache(key: str, payload) -> None:
    now = datetime.now(timezone.utc).isoformat()
    async with get_db() as db:
        await db.execute(
            """
            INSERT INTO Data_Cache (cache_key, payload, fetched_at)
            VALUES (?, ?, ?)
            ON CONFLICT(cache_key) DO UPDATE SET payload = excluded.payload,
                                                  fetched_at = excluded.fetched_at
            """,
            (key, json.dumps(payload), now),
        )
        await db.commit()

# ---------------------------------------------------------------------------
# Simulations CRUD
# ---------------------------------------------------------------------------

async def save_simulation(data: dict) -> dict:
    async with get_db() as db:
        cursor = await db.execute(
            """
            INSERT INTO Simulations
                (name, model_type, period, initial_capital, final_capital,
                 win_rate, total_return, nav_series_json, trades_json, created_at)
            VALUES
                (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                data["name"], data["model_type"], data["period"],
                data["initial_capital"], data["final_capital"],
                data["win_rate"], data["total_return"],
                json.dumps(data["nav_series"]), json.dumps(data["trades"]),
                data["created_at"]
            ),
        )
        await db.commit()
        sim_id = cursor.lastrowid

        cur = await db.execute("SELECT * FROM Simulations WHERE sim_id = ?", (sim_id,))
        row = await cur.fetchone()
        row_dict = dict(row)
        # Decode JSON
        row_dict["nav_series"] = json.loads(row_dict.pop("nav_series_json"))
        row_dict["trades"] = json.loads(row_dict.pop("trades_json"))
        return row_dict

async def get_simulations() -> list[dict]:
    async with get_db() as db:
        cursor = await db.execute("SELECT sim_id, name, model_type, period, initial_capital, final_capital, win_rate, total_return, created_at FROM Simulations ORDER BY created_at DESC")
        rows = await cursor.fetchall()
        return [dict(r) for r in rows]

async def get_simulation_by_id(sim_id: int) -> Optional[dict]:
    async with get_db() as db:
        cursor = await db.execute("SELECT * FROM Simulations WHERE sim_id = ?", (sim_id,))
        row = await cursor.fetchone()
        if not row:
            return None
        row_dict = dict(row)
        row_dict["nav_series"] = json.loads(row_dict.pop("nav_series_json"))
        row_dict["trades"] = json.loads(row_dict.pop("trades_json"))
        return row_dict

# ---------------------------------------------------------------------------
# Live Trading CRUD
# ---------------------------------------------------------------------------

async def create_live_strategy(name: str, model_type: str, initial_capital: float) -> dict:
    now = datetime.now(timezone.utc).isoformat()
    async with get_db() as db:
        cursor = await db.execute(
            """
            INSERT INTO Live_Strategies (name, model_type, initial_capital, cash, created_at, status)
            VALUES (?, ?, ?, ?, ?, 'Active')
            """,
            (name, model_type, initial_capital, initial_capital, now),
        )
        await db.commit()
        strategy_id = cursor.lastrowid
        
        # Initial NAV
        await db.execute(
            "INSERT INTO Live_Nav (strategy_id, date, total_nav) VALUES (?, ?, ?)",
            (strategy_id, now, initial_capital)
        )
        await db.commit()

        cur = await db.execute("SELECT * FROM Live_Strategies WHERE id = ?", (strategy_id,))
        return dict(await cur.fetchone())

async def get_live_strategies() -> list[dict]:
    async with get_db() as db:
        cursor = await db.execute("SELECT * FROM Live_Strategies ORDER BY created_at DESC")
        rows = await cursor.fetchall()
        return [dict(r) for r in rows]

async def get_live_strategy_by_id(strategy_id: int) -> Optional[dict]:
    async with get_db() as db:
        cur = await db.execute("SELECT * FROM Live_Strategies WHERE id = ?", (strategy_id,))
        row = await cur.fetchone()
        if not row:
            return None
        strategy = dict(row)
        
        # Get positions
        pos_cur = await db.execute("SELECT * FROM Live_Positions WHERE strategy_id = ?", (strategy_id,))
        strategy["positions"] = [dict(p) for p in await pos_cur.fetchall()]
        
        # Get trades
        trades_cur = await db.execute("SELECT * FROM Live_Trades WHERE strategy_id = ? ORDER BY executed_at DESC", (strategy_id,))
        strategy["trades"] = [dict(t) for t in await trades_cur.fetchall()]
        
        # Get NAV series
        nav_cur = await db.execute("SELECT * FROM Live_Nav WHERE strategy_id = ? ORDER BY date ASC", (strategy_id,))
        strategy["nav_series"] = [dict(n) for n in await nav_cur.fetchall()]
        
        return strategy

async def update_live_strategy(strategy_id: int, cash: float, status: Optional[str] = None) -> None:
    async with get_db() as db:
        if status:
            await db.execute("UPDATE Live_Strategies SET cash = ?, status = ? WHERE id = ?", (cash, status, strategy_id))
        else:
            await db.execute("UPDATE Live_Strategies SET cash = ? WHERE id = ?", (cash, strategy_id))
        await db.commit()

async def get_active_live_strategies() -> list[dict]:
    async with get_db() as db:
        cursor = await db.execute("SELECT * FROM Live_Strategies WHERE status = 'Active'")
        rows = await cursor.fetchall()
        return [dict(r) for r in rows]


async def get_live_positions(strategy_id: int) -> list[dict]:
    """Return all open positions for a strategy."""
    async with get_db() as db:
        cursor = await db.execute(
            "SELECT * FROM Live_Positions WHERE strategy_id = ? AND shares > 0",
            (strategy_id,),
        )
        rows = await cursor.fetchall()
        return [dict(r) for r in rows]

async def set_live_position(strategy_id: int, ticker: str, shares: int, entry_price: float) -> None:
    async with get_db() as db:
        if shares == 0:
            await db.execute("DELETE FROM Live_Positions WHERE strategy_id = ? AND ticker = ?", (strategy_id, ticker))
        else:
            cur = await db.execute("SELECT * FROM Live_Positions WHERE strategy_id = ? AND ticker = ?", (strategy_id, ticker))
            row = await cur.fetchone()
            if row:
                await db.execute(
                    "UPDATE Live_Positions SET shares = ?, entry_price = ? WHERE strategy_id = ? AND ticker = ?",
                    (shares, entry_price, strategy_id, ticker)
                )
            else:
                await db.execute(
                    "INSERT INTO Live_Positions (strategy_id, ticker, shares, entry_price) VALUES (?, ?, ?, ?)",
                    (strategy_id, ticker, shares, entry_price)
                )
        await db.commit()

async def log_live_trade(strategy_id: int, ticker: str, action: str, price: float, shares: int, value: float, pnl: Optional[float] = None) -> None:
    now = datetime.now(timezone.utc).isoformat()
    async with get_db() as db:
        await db.execute(
            """
            INSERT INTO Live_Trades (strategy_id, ticker, action, price, shares, value, pnl, executed_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (strategy_id, ticker, action, price, shares, value, pnl, now)
        )
        await db.commit()

async def append_live_nav(strategy_id: int, total_nav: float) -> None:
    """Insert a timestamped NAV entry (used when stopping a strategy)."""
    now = datetime.now(timezone.utc).isoformat()
    async with get_db() as db:
        await db.execute(
            "INSERT INTO Live_Nav (strategy_id, date, total_nav) VALUES (?, ?, ?)",
            (strategy_id, now, total_nav)
        )
        await db.commit()


async def upsert_live_nav(strategy_id: int, total_nav: float) -> None:
    """
    Upsert today's NAV — one row per strategy per calendar day.
    Prevents the Live_Nav table growing by one row every 5 minutes.
    """
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    async with get_db() as db:
        existing = await db.execute(
            "SELECT id FROM Live_Nav WHERE strategy_id = ? AND date = ?",
            (strategy_id, today),
        )
        row = await existing.fetchone()
        if row:
            await db.execute(
                "UPDATE Live_Nav SET total_nav = ? WHERE strategy_id = ? AND date = ?",
                (total_nav, strategy_id, today),
            )
        else:
            await db.execute(
                "INSERT INTO Live_Nav (strategy_id, date, total_nav) VALUES (?, ?, ?)",
                (strategy_id, today, total_nav),
            )
        await db.commit()

