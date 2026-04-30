"use client";

import { useState, useEffect } from "react";
import { Play, Loader2, RefreshCw, AlertTriangle, TrendingUp, DollarSign, Activity, StopCircle } from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

import {
  createLiveStrategy,
  fetchLiveStrategies,
  fetchLiveStrategy,
  stopLiveStrategy,
  formatCurrency,
  type LiveStrategy,
} from "@/lib/api";

import DisclaimerBanner from "@/components/DisclaimerBanner";

export default function LiveTradingPage() {
  const [strategies, setStrategies] = useState<LiveStrategy[]>([]);
  const [selectedStrategy, setSelectedStrategy] = useState<LiveStrategy | null>(null);
  
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [running, setRunning] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form state
  const [name, setName] = useState("");
  const [modelType, setModelType] = useState("momentum");
  const [initialCapital, setInitialCapital] = useState("10000");

  useEffect(() => {
    loadStrategies();
    // Refresh strategy list every 60 seconds
    const interval = setInterval(loadStrategies, 60000);
    return () => clearInterval(interval);
  }, []);

  // Auto-refresh detail view every 30s when the selected strategy is Active
  useEffect(() => {
    if (!selectedStrategy || selectedStrategy.status !== "Active") return;
    const interval = setInterval(() => {
      handleSelectStrategy(selectedStrategy.id);
    }, 30000);
    return () => clearInterval(interval);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedStrategy?.id, selectedStrategy?.status]);

  async function loadStrategies() {
    setLoadingList(true);
    const res = await fetchLiveStrategies();
    if (res.data) {
      setStrategies(res.data);
      if (res.data.length > 0 && !selectedStrategy) {
        handleSelectStrategy(res.data[0].id);
      }
    }
    setLoadingList(false);
  }

  async function handleSelectStrategy(id: number) {
    setLoadingDetail(true);
    setError(null);
    const res = await fetchLiveStrategy(id);
    if (res.data) {
      setSelectedStrategy(res.data);
    } else {
      setError(res.error || "Failed to load strategy detail.");
    }
    setLoadingDetail(false);
  }

  async function handleRefreshDetail() {
    if (selectedStrategy) {
      handleSelectStrategy(selectedStrategy.id);
    }
  }

  async function handleRun(e: React.FormEvent) {
    e.preventDefault();
    setRunning(true);
    setError(null);
    
    const cap = parseFloat(initialCapital);
    if (isNaN(cap) || cap <= 0) {
      setError("Initial capital must be a valid positive number.");
      setRunning(false);
      return;
    }
    
    const stratName = name.trim() || `${modelType.charAt(0).toUpperCase() + modelType.slice(1)} - Live`;
    
    const res = await createLiveStrategy(stratName, modelType, cap);
    if (res.data) {
      setStrategies((prev) => [res.data!, ...prev]);
      setSelectedStrategy(res.data);
      setName("");
    } else {
      setError(res.error || "Failed to start live strategy.");
    }
    setRunning(false);
  }

  async function handleStop() {
    if (!selectedStrategy) return;
    if (!confirm("Are you sure you want to stop this live strategy? Open positions will be simulated as sold.")) return;
    
    setStopping(true);
    const res = await stopLiveStrategy(selectedStrategy.id);
    if (res.data) {
      await handleSelectStrategy(selectedStrategy.id);
      await loadStrategies(); // Update list to reflect stopped status
    } else {
      setError(res.error || "Failed to stop strategy.");
    }
    setStopping(false);
  }

  return (
    <main className="min-h-screen pb-14 bg-[#080a0f] text-neutral-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <header className="mb-8 flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold text-white tracking-tight flex items-center gap-3">
              <Activity className="w-8 h-8 text-indigo-400" /> Live Trading Engine
            </h1>
            <p className="text-neutral-400 mt-2">Execute quantitative models in real-time against live market data.</p>
          </div>
          {selectedStrategy && (
             <button
               onClick={handleRefreshDetail}
               className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-sm font-medium transition-colors"
             >
               <RefreshCw className="w-4 h-4" /> Refresh
             </button>
          )}
        </header>

        <div className="grid lg:grid-cols-3 gap-8">
          {/* Left Column: Form & History */}
          <div className="space-y-6 lg:col-span-1">
            
            {/* Run Form */}
            <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-6 shadow-xl">
              <h2 className="text-xl font-bold text-white mb-6 flex items-center gap-2">
                <Play className="w-5 h-5 text-indigo-400" /> New Live Strategy
              </h2>
              
              <form onSubmit={handleRun} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-400 uppercase tracking-wider mb-1.5">Strategy Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Live Momentum 1"
                    className="w-full bg-black/20 border border-white/10 rounded-xl px-4 py-2 text-sm text-white focus:outline-none focus:border-indigo-500 transition-colors"
                  />
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-neutral-400 uppercase tracking-wider mb-1.5">Strategy Model</label>
                    <select
                      value={modelType}
                      onChange={(e) => setModelType(e.target.value)}
                      className="w-full bg-black/20 border border-white/10 rounded-xl px-4 py-2 text-sm text-white outline-none focus:border-indigo-500 transition-colors cursor-pointer appearance-none"
                      style={{
                        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23737373' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E")`,
                        backgroundRepeat: "no-repeat",
                        backgroundPosition: "right 16px center",
                        paddingRight: "40px",
                      }}
                    >
                      <option value="momentum" className="bg-[#0f1117] text-white">Momentum</option>
                      <option value="mean_reversion" className="bg-[#0f1117] text-white">Mean Reversion</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-400 uppercase tracking-wider mb-1.5">Capital ($)</label>
                    <input
                      type="number"
                      value={initialCapital}
                      onChange={(e) => setInitialCapital(e.target.value)}
                      min="1"
                      className="w-full bg-black/20 border border-white/10 rounded-xl px-4 py-2 text-sm text-white focus:outline-none focus:border-indigo-500 transition-colors"
                    />
                  </div>
                </div>
                
                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={running}
                    className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-medium py-2.5 rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {running ? <Loader2 className="w-5 h-5 animate-spin" /> : <Play className="w-4 h-4" fill="currentColor" />}
                    {running ? "Starting..." : "Start Strategy"}
                  </button>
                </div>
              </form>
              
              {error && (
                <div className="mt-4 bg-red-500/10 border border-red-500/20 text-red-400 text-sm px-4 py-3 rounded-xl flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <p>{error}</p>
                </div>
              )}
            </div>
            
            {/* Strategy List */}
            <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-6 shadow-xl h-[400px] flex flex-col">
              <h2 className="text-lg font-bold text-white mb-4">Active Strategies</h2>
              
              <div className="flex-1 overflow-y-auto pr-2 space-y-2 custom-scrollbar">
                {loadingList ? (
                  <div className="flex justify-center py-8">
                    <Loader2 className="w-6 h-6 animate-spin text-neutral-500" />
                  </div>
                ) : strategies.length === 0 ? (
                  <div className="text-center py-8 text-neutral-500 text-sm">
                    No active strategies.
                  </div>
                ) : (
                  strategies.map((strat) => (
                    <button
                      key={strat.id}
                      onClick={() => handleSelectStrategy(strat.id)}
                      className={`w-full text-left px-4 py-3 rounded-xl border transition-all ${
                        selectedStrategy?.id === strat.id
                          ? "bg-indigo-500/20 border-indigo-500/50"
                          : "bg-white/5 border-transparent hover:bg-white/10 hover:border-white/10"
                      }`}
                    >
                      <div className="flex justify-between items-start mb-1">
                        <span className="font-semibold text-sm text-white truncate pr-2 flex items-center gap-2">
                          {strat.status === "Active" ? (
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                          ) : (
                            <span className="w-2 h-2 rounded-full bg-neutral-500"></span>
                          )}
                          {strat.name}
                        </span>
                        <span className={`text-xs font-medium text-white`}>
                          {formatCurrency(strat.cash)}
                        </span>
                      </div>
                      <div className="flex justify-between text-xs text-neutral-500">
                        <span className="capitalize">{strat.model_type.replace("_", " ")}</span>
                        <span>{new Date(strat.created_at).toLocaleDateString()}</span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
            
          </div>
          
          {/* Right Column: Dashboard */}
          <div className="lg:col-span-2">
            {loadingDetail ? (
              <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl h-[800px] flex items-center justify-center">
                <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
              </div>
            ) : selectedStrategy ? (
              <div className="space-y-6">
                
                {/* Stats Row */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 relative">
                  {selectedStrategy.status === 'Active' && (
                    <div className="absolute -top-12 right-0">
                      <button
                        onClick={handleStop}
                        disabled={stopping}
                        className="flex items-center gap-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 px-4 py-2 rounded-xl text-sm font-medium transition-colors"
                      >
                        {stopping ? <Loader2 className="w-4 h-4 animate-spin" /> : <StopCircle className="w-4 h-4" />}
                        Stop Strategy
                      </button>
                    </div>
                  )}

                  <StatCard
                    icon={DollarSign}
                    label="Initial Capital"
                    value={formatCurrency(selectedStrategy.initial_capital)}
                  />
                  <StatCard
                    icon={DollarSign}
                    label="Current Cash"
                    value={formatCurrency(selectedStrategy.cash)}
                  />
                  <StatCard
                    icon={TrendingUp}
                    label="Current NAV"
                    value={selectedStrategy.nav_series && selectedStrategy.nav_series.length > 0 ? formatCurrency(selectedStrategy.nav_series[selectedStrategy.nav_series.length - 1].total_nav) : formatCurrency(selectedStrategy.initial_capital)}
                    trend={
                      (selectedStrategy.nav_series && selectedStrategy.nav_series.length > 0 ? selectedStrategy.nav_series[selectedStrategy.nav_series.length - 1].total_nav : selectedStrategy.initial_capital) >= selectedStrategy.initial_capital ? "up" : "down"
                    }
                  />
                  <StatCard
                    icon={RefreshCw}
                    label="Return"
                    value={(() => {
                      const nav = selectedStrategy.nav_series && selectedStrategy.nav_series.length > 0
                        ? selectedStrategy.nav_series[selectedStrategy.nav_series.length - 1].total_nav
                        : selectedStrategy.initial_capital;
                      const ret = ((nav - selectedStrategy.initial_capital) / selectedStrategy.initial_capital) * 100;
                      return `${ret >= 0 ? "+" : ""}${ret.toFixed(2)}%`;
                    })()}
                    trend={(() => {
                      const nav = selectedStrategy.nav_series && selectedStrategy.nav_series.length > 0
                        ? selectedStrategy.nav_series[selectedStrategy.nav_series.length - 1].total_nav
                        : selectedStrategy.initial_capital;
                      return nav >= selectedStrategy.initial_capital ? "up" : "down";
                    })()}
                    subtext={`${selectedStrategy.positions?.length || 0} open position${(selectedStrategy.positions?.length || 0) !== 1 ? "s" : ""}`}
                  />
                </div>
                
                {/* Open Positions */}
                <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-6 shadow-xl h-[250px] flex flex-col">
                  <h3 className="text-sm font-semibold text-neutral-400 uppercase tracking-widest mb-4">Open Positions</h3>
                  <div className="flex-1 overflow-auto -mx-2 px-2 custom-scrollbar">
                    {selectedStrategy.positions && selectedStrategy.positions.length > 0 ? (
                      <table className="w-full text-left text-sm">
                        <thead className="text-xs text-neutral-500 uppercase sticky top-0 bg-[#0c0e15] z-10">
                          <tr>
                            <th className="pb-3 pt-2 font-medium">Ticker</th>
                            <th className="pb-3 pt-2 font-medium text-right">Shares</th>
                            <th className="pb-3 pt-2 font-medium text-right">Avg Price</th>
                            <th className="pb-3 pt-2 font-medium text-right">Cost Basis</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                            {selectedStrategy.positions.map((pos, idx) => (
                              <tr key={idx} className="hover:bg-white/5 transition-colors group">
                                <td className="py-3 font-medium text-white">{pos.ticker}</td>
                                <td className="py-3 text-right text-white">{pos.shares}</td>
                                <td className="py-3 text-right text-white">{formatCurrency(pos.entry_price)}</td>
                                <td className="py-3 text-right text-white">
                                  {formatCurrency(pos.shares * pos.entry_price)}
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    ) : (
                      <div className="h-full flex items-center justify-center text-neutral-500 text-sm">
                        No open positions. {selectedStrategy.status === 'Active' ? 'Waiting for signals...' : 'Strategy stopped.'}
                      </div>
                    )}
                  </div>
                </div>

                {/* Trade History */}
                <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-6 shadow-xl overflow-hidden flex flex-col h-[250px]">
                  <h3 className="text-sm font-semibold text-neutral-400 uppercase tracking-widest mb-4">Live Execution Log</h3>
                  <div className="flex-1 overflow-auto -mx-2 px-2 custom-scrollbar">
                    <table className="w-full text-left text-sm">
                      <thead className="text-xs text-neutral-500 uppercase sticky top-0 bg-[#0c0e15] z-10">
                        <tr>
                          <th className="pb-3 pt-2 font-medium">Time</th>
                          <th className="pb-3 pt-2 font-medium">Ticker</th>
                          <th className="pb-3 pt-2 font-medium">Action</th>
                          <th className="pb-3 pt-2 font-medium text-right">Price</th>
                          <th className="pb-3 pt-2 font-medium text-right">Value</th>
                          <th className="pb-3 pt-2 font-medium text-right">P&amp;L</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {selectedStrategy.trades && selectedStrategy.trades.length > 0 ? (
                          selectedStrategy.trades.map((trade, idx) => (
                            <tr key={idx} className="hover:bg-white/5 transition-colors group">
                              <td className="py-3 text-neutral-400 whitespace-nowrap">{new Date(trade.executed_at).toLocaleTimeString()}</td>
                              <td className="py-3 font-medium text-white">{trade.ticker}</td>
                              <td className="py-3">
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                                  trade.action === "BUY" ? "bg-emerald-500/10 text-emerald-400" : "bg-rose-500/10 text-rose-400"
                                }`}>
                                  {trade.action}
                                </span>
                              </td>
                              <td className="py-3 text-right text-white">{formatCurrency(trade.price)}</td>
                              <td className="py-3 text-right text-white">{formatCurrency(trade.value)}</td>
                              <td className="py-3 text-right">
                                {trade.pnl != null ? (
                                  <span className={trade.pnl >= 0 ? "text-emerald-400" : "text-rose-400"}>
                                    {trade.pnl >= 0 ? "+" : ""}{formatCurrency(trade.pnl)}
                                  </span>
                                ) : (
                                  <span className="text-neutral-600">—</span>
                                )}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-neutral-500">No trades executed yet.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
                
                {/* Equity Curve Chart */}
                <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-6 shadow-xl h-[300px]">
                  <h3 className="text-sm font-semibold text-neutral-400 uppercase tracking-widest mb-4">Net Asset Value</h3>
                  {selectedStrategy.nav_series && selectedStrategy.nav_series.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={selectedStrategy.nav_series}>
                        <defs>
                          <linearGradient id="liveGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="rgba(99,102,241,0.3)" />
                            <stop offset="100%" stopColor="rgba(99,102,241,0)" />
                          </linearGradient>
                        </defs>
                        <XAxis dataKey="date" hide />
                        <YAxis domain={['auto', 'auto']} hide />
                        <Tooltip 
                          content={({ active, payload }) => {
                            if (!active || !payload || !payload.length) return null;
                            const data = payload[0].payload;
                            return (
                              <div className="bg-black/80 backdrop-blur-md border border-white/10 rounded-xl px-3 py-2 shadow-xl">
                                <p className="text-[10px] text-neutral-500">{new Date(data.date).toLocaleString()}</p>
                                <p className="text-sm font-semibold text-white">{formatCurrency(data.total_nav)}</p>
                              </div>
                            );
                          }}
                        />
                        <Area 
                          type="stepAfter" 
                          dataKey="total_nav" 
                          stroke="#818cf8" 
                          strokeWidth={2}
                          fill="url(#liveGradient)" 
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-neutral-500 text-sm">Waiting for first NAV update...</div>
                  )}
                </div>

              </div>
            ) : (
              <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl h-[800px] flex flex-col items-center justify-center text-neutral-500">
                <Activity className="w-12 h-12 text-neutral-700 mb-4" />
                <p>Select or start a live strategy to view detailed monitoring.</p>
              </div>
            )}
          </div>
        </div>
      </div>
      <DisclaimerBanner />
    </main>
  );
}

function StatCard({ icon: Icon, label, value, subtext, trend }: any) {
  return (
    <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-4 flex flex-col justify-center">
      <div className="flex items-center gap-2 mb-2">
        <Icon className="w-4 h-4 text-neutral-500" />
        <p className="text-xs font-medium text-neutral-500 uppercase tracking-widest">{label}</p>
      </div>
      <p className={`text-2xl font-bold ${trend === "up" ? "text-emerald-400" : trend === "down" ? "text-red-400" : "text-white"}`}>
        {value}
      </p>
      {subtext && <p className="text-xs text-neutral-500 mt-1">{subtext}</p>}
    </div>
  );
}
