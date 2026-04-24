"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { AlertTriangle, RefreshCw, Plus, Loader2 } from "lucide-react";

import {
  fetchRecommendations,
  fetchPortfolioPerformance,
  fetchTrades,
  createTrade,
  addTicker,
  manualRefresh,
  type Recommendation,
  type PortfolioPerformance,
  type Trade,
} from "@/lib/api";

import RecommendationCard from "@/components/RecommendationCard";
import CardSkeleton from "@/components/CardSkeleton";
import PortfolioPerformanceBar from "@/components/PortfolioPerformanceBar";
import FilterBar from "@/components/FilterBar";
import DisclaimerBanner from "@/components/DisclaimerBanner";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function minutesAgo(isoString: string): number {
  const then = new Date(isoString).getTime();
  const now = Date.now();
  return Math.floor((now - then) / 60_000);
}

function isStale(isoString: string, thresholdMinutes: number = 60): boolean {
  return minutesAgo(isoString) > thresholdMinutes;
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function DashboardPage() {
  // Data state
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [performance, setPerformance] = useState<PortfolioPerformance | null>(null);
  const [trades, setTrades] = useState<Trade[]>([]);

  // Loading / error
  const [recsLoading, setRecsLoading] = useState(true);
  const [perfLoading, setPerfLoading] = useState(true);
  const [recsError, setRecsError] = useState<string | null>(null);

  // Filters
  const [sector, setSector] = useState("All");
  const [minScore, setMinScore] = useState(0);
  const [sortBy, setSortBy] = useState<"conviction_score" | "risk_reward">("conviction_score");
  const [viewFilter, setViewFilter] = useState<"all" | "portfolio">("all");

  // Freshness
  const [lastUpdated, setLastUpdated] = useState(0); // minutes ago
  const [latestRefresh, setLatestRefresh] = useState<string | null>(null);
  const lastUpdatedRef = useRef(0);

  // Trade adding state
  const [addingTicker, setAddingTicker] = useState<string | null>(null);
  
  // Watchlist adding state
  const [newTickerInput, setNewTickerInput] = useState("");
  const [isAddingWatchlist, setIsAddingWatchlist] = useState(false);
  const [addWatchlistError, setAddWatchlistError] = useState<string | null>(null);

  // Manual refresh state
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  // -------------------------------------------------------------------
  // Data fetching
  // -------------------------------------------------------------------

  const loadData = useCallback(async () => {
    // Recommendations
    const recsResult = await fetchRecommendations();
    if (recsResult.data) {
      setRecommendations(recsResult.data);
      setRecsError(null);
      // Find most recent refresh timestamp
      if (recsResult.data.length > 0) {
        const newest = recsResult.data.reduce((a, b) =>
          new Date(a.last_refreshed) > new Date(b.last_refreshed) ? a : b
        );
        setLatestRefresh(newest.last_refreshed);
      }
    } else {
      setRecsError(recsResult.error);
    }
    setRecsLoading(false);

    // Portfolio performance
    const perfResult = await fetchPortfolioPerformance();
    if (perfResult.data) {
      setPerformance(perfResult.data);
    }
    setPerfLoading(false);

    // Trades
    const tradesResult = await fetchTrades();
    if (tradesResult.data) {
      setTrades(tradesResult.data);
    }

    // Reset freshness counter
    setLastUpdated(0);
    lastUpdatedRef.current = 0;
  }, []);

  // Initial load
  useEffect(() => {
    loadData();
  }, [loadData]);

  // Polling every 5 minutes
  useEffect(() => {
    const interval = setInterval(() => {
      loadData();
    }, 300_000);
    return () => clearInterval(interval);
  }, [loadData]);

  // Freshness counter — increment every 60s
  useEffect(() => {
    const interval = setInterval(() => {
      lastUpdatedRef.current += 1;
      setLastUpdated(lastUpdatedRef.current);
    }, 60_000);
    return () => clearInterval(interval);
  }, []);

  // -------------------------------------------------------------------
  // Client-side filtering & sorting
  // -------------------------------------------------------------------

  const openTickers = new Set(
    trades.filter((t) => t.status === "Open").map((t) => t.ticker)
  );

  const filteredRecs = recommendations
    .filter((r) => (viewFilter === "portfolio" ? openTickers.has(r.ticker) : true))
    .filter((r) => (sector === "All" ? true : r.sector === sector))
    .filter((r) => r.conviction_score >= minScore)
    .sort((a, b) => {
      if (sortBy === "risk_reward") {
        const rrA =
          a.entry_price !== a.stop_loss
            ? (a.target_price - a.entry_price) / (a.entry_price - a.stop_loss)
            : 0;
        const rrB =
          b.entry_price !== b.stop_loss
            ? (b.target_price - b.entry_price) / (b.entry_price - b.stop_loss)
            : 0;
        return rrB - rrA;
      }
      return b.conviction_score - a.conviction_score;
    });

  // -------------------------------------------------------------------
  // Trade creation handler
  // -------------------------------------------------------------------

  const handleAddToPaper = async (ticker: string, action: string) => {
    setAddingTicker(ticker);
    const result = await createTrade(ticker, action);
    if (result.data) {
      setTrades((prev) => [result.data!, ...prev]);
    }
    setAddingTicker(null);
  };

  // -------------------------------------------------------------------
  // Watchlist addition handler
  // -------------------------------------------------------------------
  const handleAddTicker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTickerInput.trim()) return;
    
    setAddWatchlistError(null);
    setIsAddingWatchlist(true);
    
    const res = await addTicker(newTickerInput);
    
    if (res.error) {
      setAddWatchlistError(res.error);
    } else if (res.data?.status === "added_no_score") {
        setAddWatchlistError(`Added, but failed to score: ${res.data.error}`);
    } else {
        setNewTickerInput("");
        // Reload data to show the new recommendation
        loadData();
    }
    
    setIsAddingWatchlist(false);
  };


  // -------------------------------------------------------------------
  // Manual Refresh Handler
  // -------------------------------------------------------------------
  const handleManualRefresh = async () => {
    setRefreshError(null);
    setIsRefreshing(true);
    const res = await manualRefresh();
    if (res.error) {
      setRefreshError(res.error);
    } else {
      // It returns success, but the refresh is async in the backend. 
      // We can optimistically wait a few seconds and then reload data.
      setTimeout(() => {
        loadData();
        setIsRefreshing(false);
      }, 3000);
      return;
    }
    setIsRefreshing(false);
  };

  // -------------------------------------------------------------------
  // Status indicator logic
  // -------------------------------------------------------------------

  const dataAge = latestRefresh ? minutesAgo(latestRefresh) : 0;
  const statusDotColor = dataAge > 60 ? "bg-amber-400" : "bg-emerald-400";
  const statusText =
    lastUpdated === 0
      ? "Just now"
      : `${lastUpdated} min${lastUpdated !== 1 ? "s" : ""} ago`;

  // -------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------

  return (
    <main className="min-h-screen pb-14">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Section 1 — Header Bar */}
        <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">
              CONVICTION
            </h1>
            <p className="text-xs text-neutral-500 mt-0.5">
              Quantitative Equity Research
            </p>
          </div>

          <div className="flex items-center gap-4">
             {/* Add Ticker Form */}
             <form onSubmit={handleAddTicker} className="flex items-center">
                <input
                    type="text"
                    value={newTickerInput}
                    onChange={(e) => setNewTickerInput(e.target.value.toUpperCase())}
                    placeholder="Add ticker (e.g. PLTR)"
                    className="bg-white/5 border border-white/10 rounded-l-xl px-3 py-1.5 text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-indigo-500 w-40"
                    disabled={isAddingWatchlist}
                />
                <button
                    type="submit"
                    disabled={isAddingWatchlist || !newTickerInput.trim()}
                    className="bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-1.5 rounded-r-xl border border-indigo-600 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
                >
                    {isAddingWatchlist ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                </button>
             </form>

            <div className="flex items-center gap-2.5">
                <button
                  onClick={handleManualRefresh}
                  disabled={isRefreshing}
                  className="bg-white/5 hover:bg-white/10 text-neutral-400 hover:text-white transition-colors border border-white/10 rounded-xl px-2 py-1.5 flex items-center gap-1.5 focus:outline-none disabled:opacity-50"
                  title="Refresh Scores"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
                  <span className="text-xs font-medium hidden sm:inline">Refresh Data</span>
                </button>
                <div
                className={`w-2 h-2 rounded-full ${statusDotColor} status-dot-pulse`}
                />
                <span className="text-xs text-neutral-500 hidden sm:inline">
                Last refreshed {statusText}
                </span>
            </div>
          </div>
        </header>

        {refreshError && (
             <div className="bg-red-500/20 border border-red-500/50 rounded-xl px-4 py-2 flex items-center gap-2">
                 <AlertTriangle className="w-4 h-4 text-red-400" />
                 <p className="text-sm text-red-400">{refreshError}</p>
             </div>
        )}

        {addWatchlistError && (
             <div className="bg-red-500/20 border border-red-500/50 rounded-xl px-4 py-2 flex items-center gap-2">
                 <AlertTriangle className="w-4 h-4 text-red-400" />
                 <p className="text-sm text-red-400">{addWatchlistError}</p>
             </div>
        )}

        {/* Section 2 — Portfolio Performance */}
        <section id="portfolio-performance">
          <PortfolioPerformanceBar
            performance={performance}
            isLoading={perfLoading}
          />
        </section>

        {/* Section 3 — Recommendations */}
        <section id="recommendations" className="space-y-4">
          {/* Filter Bar */}
          <FilterBar
            sector={sector}
            setSector={setSector}
            minScore={minScore}
            setMinScore={setMinScore}
            sortBy={sortBy}
            setSortBy={setSortBy}
            viewFilter={viewFilter}
            setViewFilter={setViewFilter}
          />

          {/* Error State */}
          {recsError && !recsLoading && (
            <div className="flex justify-center py-12">
              <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-8 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)] max-w-md text-center space-y-4">
                <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto" />
                <h2 className="text-lg font-semibold text-white">
                  Unable to load recommendations
                </h2>
                <p className="text-sm text-neutral-500">{recsError}</p>
                <button
                  onClick={() => {
                    setRecsLoading(true);
                    setRecsError(null);
                    loadData();
                  }}
                  className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/15 text-white text-sm font-semibold rounded-2xl px-6 py-3 transition-all duration-200"
                >
                  <RefreshCw className="w-4 h-4" />
                  Retry
                </button>
              </div>
            </div>
          )}

          {/* Skeleton Loading */}
          {recsLoading && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <CardSkeleton key={i} />
              ))}
            </div>
          )}

          {/* Recommendation Cards Grid */}
          {!recsLoading && !recsError && (
            <>
              {filteredRecs.length === 0 ? (
                <div className="text-center py-12">
                  <p className="text-neutral-500 text-sm">
                    No recommendations match your filters.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredRecs.map((rec, idx) => (
                    <RecommendationCard
                      key={rec.ticker}
                      recommendation={rec}
                      rank={idx + 1}
                      hasOpenTrade={openTickers.has(rec.ticker)}
                      isStale={isStale(rec.last_refreshed)}
                      onAddToPaper={handleAddToPaper}
                      isAdding={addingTicker === rec.ticker}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* Disclaimer — always visible, never dismissible */}
      <DisclaimerBanner />
    </main>
  );
}
