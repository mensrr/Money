/**
 * API client -- typed fetch functions with automatic Bearer token injection.
 * All functions return { data: T } | { error: string }.
 */

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const API_TOKEN = process.env.NEXT_PUBLIC_API_TOKEN || "conviction-dashboard-secret-2024";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface Recommendation {
  id: number | null;
  ticker: string;
  company_name: string;
  sector: string;
  conviction_score: number;
  action: "BUY" | "SELL";
  valuation_score: number;
  macro_score: number;
  sentiment_score: number;
  thesis_point_1: string;
  thesis_point_2: string;
  thesis_point_3: string;
  entry_price: number;
  target_price: number;
  stop_loss: number;
  last_refreshed: string;
}

export interface Trade {
  trade_id: number;
  ticker: string;
  entry_date: string;
  entry_price: number;
  capital_allocated: number;
  status: "Open" | "Closed";
  exit_date: string | null;
  exit_price: number | null;
  exit_reason: string | null;
  pnl_dollars: number | null;
  pnl_percent: number | null;
}

export interface NavPoint {
  date: string;
  total_nav: number;
}

export interface PortfolioPerformance {
  win_rate: number;
  sharpe_ratio: number | null;
  sharpe_note: string | null;
  max_drawdown: number;
  total_return: number;
  avg_risk_reward: number;
  nav_series: NavPoint[];
  total_trades: number;
}

export interface PricePoint {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface Quote {
  price: number;
  change: number;
  change_percent: number;
  volume: number;
  market_cap: number;
  day_high: number;
  day_low: number;
  fifty_two_week_high: number;
  fifty_two_week_low: number;
  prev_close: number;
}

export interface Fundamentals {
  company_name: string;
  sector: string;
  industry: string;
  forward_pe: number;
  trailing_pe: number;
  pb_ratio: number;
  fcf_yield: number;
  ttm_earnings: number;
  dividend_yield: number;
  revenue_growth: number;
  profit_margin: number;
  operating_margin: number;
  return_on_equity: number;
  debt_to_equity: number;
  market_cap: number;
  enterprise_value: number;
  beta: number;
  avg_volume: number;
  description: string;
  website: string;
  employees: number;
  current_price: number;
}

export interface StockDetail {
  ticker: string;
  quote: Quote;
  fundamentals: Fundamentals;
  history: PricePoint[];
  recommendation: Recommendation | null;
  trades: Trade[];
}

export interface SimTrade {
  date: string;
  ticker: string;
  action: string;
  price: number;
  shares: number;
  value: number;
  pnl?: number;
}

export interface Simulation {
  sim_id: number;
  name: string;
  model_type: string;
  period: string;
  initial_capital: number;
  final_capital: number;
  win_rate: number;
  total_return: number;
  created_at: string;
  nav_series?: NavPoint[];
  trades?: SimTrade[];
}

export interface LivePosition {
  id: number;
  strategy_id: number;
  ticker: string;
  shares: number;
  entry_price: number;
}

export interface LiveTrade {
  id: number;
  strategy_id: number;
  ticker: string;
  action: string;
  price: number;
  shares: number;
  value: number;
  pnl?: number;
  executed_at: string;
}

export interface LiveStrategy {
  id: number;
  name: string;
  model_type: string;
  initial_capital: number;
  cash: number;
  created_at: string;
  status: "Active" | "Stopped";
  positions?: LivePosition[];
  trades?: LiveTrade[];
  nav_series?: NavPoint[];
}

export interface HealthStatus {
  status: string;
  timestamp: string;
}

type ApiResult<T> = { data: T; error?: never } | { error: string; data?: never };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function apiFetch<T>(path: string, options?: RequestInit): Promise<ApiResult<T>> {
  try {
    const url = `${API_URL}${path}`;
    const res = await fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${API_TOKEN}`,
        ...options?.headers,
      },
    });

    if (!res.ok) {
      const body = await res.text();
      return { error: `HTTP ${res.status}: ${body}` };
    }

    const data = (await res.json()) as T;
    return { data };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Network error";
    return { error: message };
  }
}

// ---------------------------------------------------------------------------
// Exported functions
// ---------------------------------------------------------------------------

export async function checkHealth(): Promise<ApiResult<HealthStatus>> {
  try {
    const res = await fetch(`${API_URL}/health`);
    if (!res.ok) return { error: `HTTP ${res.status}` };
    const data = (await res.json()) as HealthStatus;
    return { data };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Network error" };
  }
}

export async function fetchRecommendations(): Promise<ApiResult<Recommendation[]>> {
  return apiFetch<Recommendation[]>("/api/recommendations");
}

export async function fetchPortfolioPerformance(): Promise<ApiResult<PortfolioPerformance>> {
  return apiFetch<PortfolioPerformance>("/api/portfolio-performance");
}

export async function fetchTrades(): Promise<ApiResult<Trade[]>> {
  return apiFetch<Trade[]>("/api/trades");
}

export async function fetchSectors(): Promise<ApiResult<string[]>> {
  return apiFetch<string[]>("/api/sectors");
}

export async function createTrade(
  ticker: string,
  action: string
): Promise<ApiResult<Trade>> {
  return apiFetch<Trade>("/api/trades", {
    method: "POST",
    body: JSON.stringify({ ticker, action }),
  });
}

export async function closeTrade(
  tradeId: number,
  exitPrice: number,
  exitReason: string
): Promise<ApiResult<Trade>> {
  return apiFetch<Trade>(`/api/trades/${tradeId}/close`, {
    method: "PATCH",
    body: JSON.stringify({ exit_price: exitPrice, exit_reason: exitReason }),
  });
}

export async function fetchStockDetail(ticker: string): Promise<ApiResult<StockDetail>> {
  return apiFetch<StockDetail>(`/api/stocks/${ticker.toUpperCase()}`);
}

export async function fetchPriceHistory(
  ticker: string,
  period: string = "6mo"
): Promise<ApiResult<PricePoint[]>> {
  return apiFetch<PricePoint[]>(`/api/stocks/${ticker.toUpperCase()}/history?period=${period}`);
}

export async function manualRefresh(): Promise<ApiResult<{ status: string; timestamp: string }>> {
  return apiFetch(`/api/refresh`, {
    method: "POST",
  });
}

export async function addTicker(
  ticker: string
): Promise<ApiResult<{ status: string; ticker: string; recommendation?: Recommendation }>> {
  return apiFetch(`/api/watchlist`, {
    method: "POST",
    body: JSON.stringify({ ticker: ticker.toUpperCase() }),
  });
}

export async function removeTicker(ticker: string): Promise<ApiResult<{ status: string }>> {
  return apiFetch(`/api/watchlist/${ticker.toUpperCase()}`, {
    method: "DELETE",
  });
}

export async function runSimulation(
  name: string,
  modelType: string,
  period: string,
  initialCapital: number
): Promise<ApiResult<Simulation>> {
  return apiFetch<Simulation>(`/api/simulations`, {
    method: "POST",
    body: JSON.stringify({
      name,
      model_type: modelType,
      period,
      initial_capital: initialCapital,
    }),
  });
}

export async function fetchSimulations(): Promise<ApiResult<Simulation[]>> {
  return apiFetch<Simulation[]>("/api/simulations");
}

export async function fetchSimulation(simId: number): Promise<ApiResult<Simulation>> {
  return apiFetch<Simulation>(`/api/simulations/${simId}`);
}

// ---------------------------------------------------------------------------
// Live Strategies
// ---------------------------------------------------------------------------

export async function createLiveStrategy(
  name: string,
  modelType: string,
  initialCapital: number
): Promise<ApiResult<LiveStrategy>> {
  return apiFetch<LiveStrategy>(`/api/live-strategies`, {
    method: "POST",
    body: JSON.stringify({
      name,
      model_type: modelType,
      initial_capital: initialCapital,
    }),
  });
}

export async function fetchLiveStrategies(): Promise<ApiResult<LiveStrategy[]>> {
  return apiFetch<LiveStrategy[]>("/api/live-strategies");
}

export async function fetchLiveStrategy(strategyId: number): Promise<ApiResult<LiveStrategy>> {
  return apiFetch<LiveStrategy>(`/api/live-strategies/${strategyId}`);
}

export async function stopLiveStrategy(strategyId: number): Promise<ApiResult<{ status: string; strategy_id: number }>> {
  return apiFetch<{ status: string; strategy_id: number }>(`/api/live-strategies/${strategyId}/stop`, {
    method: "POST",
  });
}

// ---------------------------------------------------------------------------
// Utility
// ---------------------------------------------------------------------------

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatLargeNumber(value: number): string {
  if (value >= 1_000_000_000_000) return `$${(value / 1_000_000_000_000).toFixed(2)}T`;
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  return `$${value.toLocaleString()}`;
}

export function formatVolume(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return value.toString();
}
