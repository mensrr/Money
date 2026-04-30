# CONVICTION — Quantitative Equity Research Dashboard

A full-stack quantitative trading research platform that scores equities using a three-pillar conviction model, executes paper trades, runs historical backtests, and evaluates live algorithmic strategies against real-time market data.

**Authors:** Jacob Mensah Opoku · David Asamoa Berko

---

## Overview

CONVICTION is a self-hosted investment research tool built for systematic, data-driven equity analysis. It pulls live market data from Yahoo Finance, scores a universe of 30+ S&P 500 stocks across valuation, macro, and sentiment pillars, and provides a clean dashboard for monitoring recommendations, tracking a paper portfolio, running backtests, and observing live algorithmic strategies.

The system is designed to run locally — the Python backend serves a REST API that the Next.js frontend consumes. The backend can also be deployed standalone (headless) for server-side use.

---

## Architecture

```
conviction/
├── backend/              # Python FastAPI application
│   ├── main.py           # App entry point, all API routes, APScheduler jobs
│   ├── config.py         # Environment variable loading
│   ├── db.py             # Async SQLite CRUD layer (aiosqlite + WAL mode)
│   ├── data_provider.py  # yfinance wrapper with TTL-based DB caching
│   ├── scoring_engine.py # Three-pillar conviction score calculator
│   ├── simulation_engine.py # Historical backtesting engine
│   ├── live_engine.py    # Real-time strategy evaluation loop
│   ├── metrics.py        # Portfolio performance metrics (Sharpe, drawdown, etc.)
│   ├── seed.py           # Database seed utilities
│   ├── conviction.db     # SQLite database (auto-created on first run)
│   ├── requirements.txt  # Pinned Python dependencies
│   └── .env              # Environment variables (not committed)
│
├── frontend/             # Next.js 14 dashboard
│   ├── app/
│   │   ├── page.tsx              # Main recommendations dashboard
│   │   ├── simulations/page.tsx  # Backtesting engine UI
│   │   └── live/page.tsx         # Live strategy monitoring UI
│   ├── components/       # Shared UI components
│   ├── lib/api.ts        # Typed API client with Bearer token injection
│   └── .env.local        # Frontend environment variables (not committed)
│
├── start.bat             # One-click launcher for both servers (Windows)
└── README.md
```

---

## Features

### Conviction Scoring Engine
Scores each ticker on three weighted pillars:
- **Valuation (40%)** — Forward P/E vs historical average, P/B vs sector median, FCF yield
- **Macro (30%)** — Sector ETF momentum, rate sensitivity, PMI reading
- **Sentiment (30%)** — Revenue growth, profit margin, beta-adjusted stability

Scores are clipped to [5, 95] with a hard veto (cap to 45 + force SELL) if TTM earnings are negative. Each recommendation includes auto-generated thesis points, entry price, target (+15%), and stop loss (-8%).

### Dashboard
- Filterable/sortable recommendation cards (by sector, min score, conviction, risk/reward)
- Portfolio performance bar (win rate, Sharpe ratio, max drawdown, total return)
- NAV equity curve
- Add custom tickers to the watchlist
- Manual score refresh (rate-limited to 3/hour)
- Auto-poll every 5 minutes

### Backtesting Engine
Runs historical simulations against the full ticker universe using daily OHLCV data:
- **Momentum** — SMA20 vs SMA50 crossover
- **Mean Reversion** — Consecutive up/down day signals
- Configurable period (1mo / 3mo / 6mo / 1y) and initial capital
- Results: equity curve, trade log with P&L, win rate, total return

### Live Trading Engine
Evaluates active strategies against real-time prices every 5 minutes via APScheduler:
- Same signal models as backtesting (momentum / mean reversion)
- 5% NAV position sizing per trade
- Per-strategy asyncio locks prevent concurrent double-execution
- Daily NAV upsert (one row/day per strategy — no unbounded growth)
- Frontend auto-refreshes detail view every 30 seconds when a strategy is Active

### Data Caching
All yfinance calls are cached in the `Data_Cache` SQLite table with TTL-based expiry:
| Data type | TTL |
|---|---|
| Live price (fast fetch) | 2 minutes |
| Live quote (full) | 3 minutes |
| Fundamentals | 1 hour |
| Price history | 1 hour |
| Company info | 24 hours |

Concurrent yfinance requests are capped at **3 simultaneous** via an asyncio Semaphore to avoid rate limiting.

---

## Getting Started

### Prerequisites
- Python 3.10+
- Node.js 18+

### 1. Clone & Configure

```bash
git clone <repo-url>
cd conviction
```

**Backend** — create `backend/.env`:
```env
API_SECRET_TOKEN=conviction-dashboard-secret-2024
RISK_FREE_RATE=0.053
HOST=0.0.0.0
PORT=8000
```

**Frontend** — create `frontend/.env.local`:
```env
NEXT_PUBLIC_API_URL=http://localhost:8000
NEXT_PUBLIC_API_TOKEN=conviction-dashboard-secret-2024
```

### 2. Backend Setup

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate        # Windows
# source .venv/bin/activate   # macOS/Linux
pip install -r requirements.txt
```

### 3. Frontend Setup

```bash
cd frontend
npm install
```

### 4. Run

**Windows — double-click `start.bat`**, or manually:

```bash
# Terminal 1 — Backend
cd backend && .venv\Scripts\activate && python main.py

# Terminal 2 — Frontend
cd frontend && npm run dev
```

| Service | URL |
|---|---|
| Dashboard | http://localhost:3000 |
| API | http://localhost:8000 |
| API Docs | http://localhost:8000/docs |

---

## API Reference

All endpoints (except `GET /health`) require a Bearer token:
```
Authorization: Bearer <API_SECRET_TOKEN>
```

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Server health check |
| GET | `/api/recommendations` | All conviction scores (filterable) |
| GET | `/api/sectors` | Distinct sectors in watchlist |
| GET | `/api/watchlist` | Full watchlist |
| POST | `/api/watchlist` | Add ticker + immediate score |
| DELETE | `/api/watchlist/{ticker}` | Remove non-default ticker |
| GET | `/api/stocks/{ticker}` | Full stock detail (quote, fundamentals, history) |
| GET | `/api/stocks/{ticker}/history` | Price history only |
| GET | `/api/portfolio-performance` | Sharpe, drawdown, win rate, NAV series |
| GET | `/api/trades` | Full trade ledger |
| POST | `/api/trades` | Open a paper trade |
| PATCH | `/api/trades/{id}/close` | Close a trade |
| POST | `/api/refresh` | Trigger manual score refresh (3/hour limit) |
| POST | `/api/simulations` | Run a new backtest |
| GET | `/api/simulations` | List all simulations |
| GET | `/api/simulations/{id}` | Simulation detail with NAV + trades |
| POST | `/api/live-strategies` | Start a live strategy |
| GET | `/api/live-strategies` | List all strategies |
| GET | `/api/live-strategies/{id}` | Strategy detail with positions, trades, NAV |
| POST | `/api/live-strategies/{id}/stop` | Stop strategy and liquidate positions |

---

## Default Ticker Universe

30 large-cap US equities across all S&P 500 sectors:

| Sector | Tickers |
|---|---|
| Technology | AAPL, MSFT, NVDA, GOOGL, META, AMZN |
| Financials | JPM, GS, V, MA, BAC |
| Healthcare | JNJ, UNH, PFE, ABBV, LLY |
| Energy | XOM, CVX, COP |
| Consumer | TSLA, NKE, SBUX, HD, COST |
| Industrials | CAT, BA, GE |
| Communications | DIS, NFLX, CMCSA |

Custom tickers can be added at any time via the dashboard or the `POST /api/watchlist` endpoint.

---

## Scheduled Jobs

| Job | Schedule | Action |
|---|---|---|
| Score refresh | 9:30 AM–4:30 PM ET, Mon–Fri | Re-scores all watchlist tickers |
| Live strategies | Every 5 minutes | Evaluates all active strategies against live prices |

---

## Tech Stack

**Backend**
- [FastAPI](https://fastapi.tiangolo.com/) — async REST API
- [aiosqlite](https://github.com/omnilib/aiosqlite) — async SQLite (WAL mode)
- [APScheduler](https://apscheduler.readthedocs.io/) — background job scheduler
- [yfinance](https://github.com/ranaroussi/yfinance) — Yahoo Finance market data
- [httpx](https://www.python-httpx.org/) — async HTTP client
- [pydantic](https://docs.pydantic.dev/) — data validation
- [uvicorn](https://www.uvicorn.org/) — ASGI server

**Frontend**
- [Next.js 14](https://nextjs.org/) — React framework
- [Tailwind CSS](https://tailwindcss.com/) — utility-first styling
- [Recharts](https://recharts.org/) — equity curve charts
- [Framer Motion](https://www.framer.com/motion/) — animations
- [Lucide React](https://lucide.dev/) — icons

---

## Notes & Limitations

- **Paper trading only** — no real brokerage integration. All trades are simulated.
- **Yahoo Finance** — uses the unofficial yfinance API. Data may be delayed or unavailable during market holidays and occasional outages. DNS failures are transient and self-resolve.
- **Market hours** — score refreshes only run during US market hours (9:30 AM–4:30 PM ET, weekdays). The live engine runs 24/7 but will use cached/stale prices outside market hours.
- **SQLite concurrency** — WAL mode is enabled for safe concurrent reads. Not intended for multi-user production deployment without a migration to Postgres.

---

## License

Private project. All rights reserved.

© 2026 Jacob Mensah Opoku · David Asamoa Berko
