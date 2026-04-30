"use client";

import { useState, useEffect } from "react";
import { Play, Loader2, RefreshCw, AlertTriangle, TrendingUp, DollarSign, Percent } from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

import {
  runSimulation,
  fetchSimulations,
  fetchSimulation,
  formatCurrency,
  type Simulation,
  type SimTrade,
} from "@/lib/api";

import DisclaimerBanner from "@/components/DisclaimerBanner";

export default function SimulationsPage() {
  const [simulations, setSimulations] = useState<Simulation[]>([]);
  const [selectedSim, setSelectedSim] = useState<Simulation | null>(null);
  
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form state
  const [name, setName] = useState("");
  const [modelType, setModelType] = useState("momentum");
  const [period, setPeriod] = useState("6mo");
  const [initialCapital, setInitialCapital] = useState("10000");

  useEffect(() => {
    loadSimulations();
  }, []);

  async function loadSimulations() {
    setLoadingList(true);
    const res = await fetchSimulations();
    if (res.data) {
      setSimulations(res.data);
      if (res.data.length > 0 && !selectedSim) {
        handleSelectSim(res.data[0].sim_id);
      }
    }
    setLoadingList(false);
  }

  async function handleSelectSim(id: number) {
    setLoadingDetail(true);
    setError(null);
    const res = await fetchSimulation(id);
    if (res.data) {
      setSelectedSim(res.data);
    } else {
      setError(res.error || "Failed to load simulation detail.");
    }
    setLoadingDetail(false);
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
    
    const simName = name.trim() || `${modelType.charAt(0).toUpperCase() + modelType.slice(1)} - ${period}`;
    
    const res = await runSimulation(simName, modelType, period, cap);
    if (res.data) {
      setSimulations((prev) => [res.data!, ...prev]);
      setSelectedSim(res.data);
      setName("");
    } else {
      setError(res.error || "Failed to run simulation.");
    }
    setRunning(false);
  }

  return (
    <main className="min-h-screen pb-14 bg-[#080a0f] text-neutral-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <header className="mb-8">
          <h1 className="text-3xl font-bold text-white tracking-tight">Backtesting Engine</h1>
          <p className="text-neutral-400 mt-2">Evaluate quantitative trading models against historical market data.</p>
        </header>

        <div className="grid lg:grid-cols-3 gap-8">
          {/* Left Column: Form & History */}
          <div className="space-y-6 lg:col-span-1">
            
            {/* Run Form */}
            <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-6 shadow-xl">
              <h2 className="text-xl font-bold text-white mb-6 flex items-center gap-2">
                <Play className="w-5 h-5 text-indigo-400" /> New Simulation
              </h2>
              
              <form onSubmit={handleRun} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-400 uppercase tracking-wider mb-1.5">Simulation Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Momentum Test 1"
                    className="w-full bg-black/20 border border-white/10 rounded-xl px-4 py-2 text-sm text-white focus:outline-none focus:border-indigo-500 transition-colors"
                  />
                </div>
                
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
                
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-neutral-400 uppercase tracking-wider mb-1.5">Time Period</label>
                    <select
                      value={period}
                      onChange={(e) => setPeriod(e.target.value)}
                      className="w-full bg-black/20 border border-white/10 rounded-xl px-4 py-2 text-sm text-white outline-none focus:border-indigo-500 transition-colors cursor-pointer appearance-none"
                      style={{
                        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23737373' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E")`,
                        backgroundRepeat: "no-repeat",
                        backgroundPosition: "right 16px center",
                      }}
                    >
                      <option value="1mo" className="bg-[#0f1117] text-white">1 Month</option>
                      <option value="3mo" className="bg-[#0f1117] text-white">3 Months</option>
                      <option value="6mo" className="bg-[#0f1117] text-white">6 Months</option>
                      <option value="1y" className="bg-[#0f1117] text-white">1 Year</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-400 uppercase tracking-wider mb-1.5">Initial Capital ($)</label>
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
                    {running ? "Running Simulation..." : "Run Simulation"}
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
            
            {/* History List */}
            <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-6 shadow-xl h-[400px] flex flex-col">
              <h2 className="text-lg font-bold text-white mb-4">Past Simulations</h2>
              
              <div className="flex-1 overflow-y-auto pr-2 space-y-2 custom-scrollbar">
                {loadingList ? (
                  <div className="flex justify-center py-8">
                    <Loader2 className="w-6 h-6 animate-spin text-neutral-500" />
                  </div>
                ) : simulations.length === 0 ? (
                  <div className="text-center py-8 text-neutral-500 text-sm">
                    No simulations run yet.
                  </div>
                ) : (
                  simulations.map((sim) => (
                    <button
                      key={sim.sim_id}
                      onClick={() => handleSelectSim(sim.sim_id)}
                      className={`w-full text-left px-4 py-3 rounded-xl border transition-all ${
                        selectedSim?.sim_id === sim.sim_id
                          ? "bg-indigo-500/20 border-indigo-500/50"
                          : "bg-white/5 border-transparent hover:bg-white/10 hover:border-white/10"
                      }`}
                    >
                      <div className="flex justify-between items-start mb-1">
                        <span className="font-semibold text-sm text-white truncate pr-2">{sim.name}</span>
                        <span className={`text-xs font-medium ${sim.total_return >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                          {sim.total_return >= 0 ? "+" : ""}{(sim.total_return).toFixed(2)}%
                        </span>
                      </div>
                      <div className="flex justify-between text-xs text-neutral-500">
                        <span className="capitalize">{sim.model_type.replace("_", " ")} &middot; {sim.period}</span>
                        <span>{new Date(sim.created_at).toLocaleDateString()}</span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
            
          </div>
          
          {/* Right Column: Results Dashboard */}
          <div className="lg:col-span-2">
            {loadingDetail ? (
              <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl h-[800px] flex items-center justify-center">
                <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
              </div>
            ) : selectedSim ? (
              <div className="space-y-6">
                
                {/* Stats Row */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <StatCard
                    icon={DollarSign}
                    label="Final Capital"
                    value={formatCurrency(selectedSim.final_capital)}
                    subtext={`from ${formatCurrency(selectedSim.initial_capital)}`}
                  />
                  <StatCard
                    icon={TrendingUp}
                    label="Total Return"
                    value={`${(selectedSim.total_return).toFixed(2)}%`}
                    trend={selectedSim.total_return >= 0 ? "up" : "down"}
                  />
                  <StatCard
                    icon={Percent}
                    label="Win Rate"
                    value={`${(selectedSim.win_rate).toFixed(1)}%`}
                  />
                  <StatCard
                    icon={RefreshCw}
                    label="Closed Trades"
                    value={selectedSim.trades?.filter((t) => t.action === "SELL").length || 0}
                    subtext="sell executions"
                  />
                </div>
                
                {/* Equity Curve Chart */}
                <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-6 shadow-xl h-[400px]">
                  <h3 className="text-sm font-semibold text-neutral-400 uppercase tracking-widest mb-4">Equity Curve</h3>
                  {selectedSim.nav_series && selectedSim.nav_series.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={selectedSim.nav_series}>
                        <defs>
                          <linearGradient id="simGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={selectedSim.total_return >= 0 ? "rgba(52,211,153,0.3)" : "rgba(248,113,113,0.3)"} />
                            <stop offset="100%" stopColor={selectedSim.total_return >= 0 ? "rgba(52,211,153,0)" : "rgba(248,113,113,0)"} />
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
                                <p className="text-[10px] text-neutral-500">{data.date}</p>
                                <p className="text-sm font-semibold text-white">{formatCurrency(data.total_nav)}</p>
                              </div>
                            );
                          }}
                        />
                        <Area 
                          type="monotone" 
                          dataKey="total_nav" 
                          stroke={selectedSim.total_return >= 0 ? "#34d399" : "#f87171"} 
                          strokeWidth={2}
                          fill="url(#simGradient)" 
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-neutral-500 text-sm">No equity data available</div>
                  )}
                </div>
                
                {/* Trade History */}
                <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-6 shadow-xl overflow-hidden flex flex-col h-[350px]">
                  <h3 className="text-sm font-semibold text-neutral-400 uppercase tracking-widest mb-4">Trade Execution Log</h3>
                  <div className="flex-1 overflow-auto -mx-2 px-2 custom-scrollbar">
                    <table className="w-full text-left text-sm">
                      <thead className="text-xs text-neutral-500 uppercase sticky top-0 bg-[#0c0e15] z-10">
                        <tr>
                          <th className="pb-3 pt-2 font-medium">Date</th>
                          <th className="pb-3 pt-2 font-medium">Ticker</th>
                          <th className="pb-3 pt-2 font-medium">Action</th>
                          <th className="pb-3 pt-2 font-medium text-right">Price</th>
                          <th className="pb-3 pt-2 font-medium text-right">Value</th>
                          <th className="pb-3 pt-2 font-medium text-right">P&amp;L</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {selectedSim.trades && selectedSim.trades.length > 0 ? (
                          selectedSim.trades.map((trade, idx) => (
                            <tr key={idx} className="hover:bg-white/5 transition-colors group">
                              <td className="py-3 text-neutral-400 whitespace-nowrap">{trade.date}</td>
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
                            <td colSpan={6} className="py-8 text-center text-neutral-500">No trades executed during this simulation.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

              </div>
            ) : (
              <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl h-[800px] flex flex-col items-center justify-center text-neutral-500">
                <Beaker className="w-12 h-12 text-neutral-700 mb-4" />
                <p>Select or run a simulation to view detailed results.</p>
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

function Beaker(props: any) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4.5 3h15" />
      <path d="M6 3v16a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V3" />
      <path d="M6 14h12" />
    </svg>
  );
}
