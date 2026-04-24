"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Loader2, AlertTriangle, Activity } from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

import {
  fetchStockDetail,
  fetchPriceHistory,
  formatCurrency,
  formatLargeNumber,
  formatVolume,
  type StockDetail,
  type PricePoint,
} from "@/lib/api";
import DisclaimerBanner from "@/components/DisclaimerBanner";

// ---------------------------------------------------------------------------
// Chart Tooltip
// ---------------------------------------------------------------------------
interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ value: number; payload: { date: string } }>;
}

function ChartTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0];
  return (
    <div className="bg-black/80 backdrop-blur-md border border-white/10 rounded-xl px-3 py-2 shadow-xl">
      <p className="text-[10px] text-neutral-500">{point.payload.date}</p>
      <p className="text-sm font-semibold text-white">
        {formatCurrency(point.value)}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page Component
// ---------------------------------------------------------------------------
export default function StockDetailPage() {
  const params = useParams();
  const router = useRouter();
  const ticker = typeof params.ticker === "string" ? params.ticker.toUpperCase() : "";

  const [detail, setDetail] = useState<StockDetail | null>(null);
  const [chartHistory, setChartHistory] = useState<PricePoint[]>([]);
  const [period, setPeriod] = useState<string>("6mo");
  const [loading, setLoading] = useState(true);
  const [loadingChart, setLoadingChart] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ticker) return;

    async function loadData() {
      setLoading(true);
      setError(null);
      const res = await fetchStockDetail(ticker);
      if (res.data) {
        setDetail(res.data);
        setChartHistory(res.data.history);
      } else {
        setError(res.error || "Failed to load stock details.");
      }
      setLoading(false);
    }

    loadData();
  }, [ticker]);

  useEffect(() => {
    if (!ticker || !detail) return;
    async function loadChart() {
      setLoadingChart(true);
      const res = await fetchPriceHistory(ticker, period);
      if (res.data) {
        setChartHistory(res.data);
      }
      setLoadingChart(false);
    }
    // Only load if period is different from the default "6mo" we get with details
    // or if we switch back to 6mo we still fetch it since we overwritten it.
    loadChart();
  }, [period, ticker, detail]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center space-y-4">
        <AlertTriangle className="w-12 h-12 text-amber-400" />
        <h2 className="text-xl font-bold text-white">Error Loading Data</h2>
        <p className="text-neutral-500">{error}</p>
        <button
          onClick={() => router.push("/")}
          className="mt-4 flex items-center gap-2 text-indigo-400 hover:text-indigo-300"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </button>
      </div>
    );
  }

  const { quote, fundamentals, recommendation, trades } = detail;

  // Chart configuration
  const chartData = chartHistory.map((h) => ({
    date: h.date,
    price: h.close,
  }));
  const isPositive = quote.change >= 0;
  const strokeColor = isPositive ? "#34d399" : "#f87171";
  const gradientColorStart = isPositive ? "rgba(52,211,153,0.25)" : "rgba(248,113,113,0.25)";
  const gradientColorEnd = isPositive ? "rgba(52,211,153,0)" : "rgba(248,113,113,0)";
  const firstDate = chartData.length > 0 ? chartData[0].date : "";
  const lastDate = chartData.length > 0 ? chartData[chartData.length - 1].date : "";

  return (
    <main className="min-h-screen pb-14">
      <div className="max-w-4xl mx-auto px-4 py-8 space-y-8">
        {/* Navigation */}
        <button
          onClick={() => router.push("/")}
          className="flex items-center gap-2 text-neutral-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </button>

        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="text-4xl font-bold text-white flex items-center gap-3">
              {ticker}
              <span className="text-lg font-normal text-neutral-400 border border-white/10 bg-white/5 rounded-full px-3 py-1">
                {fundamentals.sector}
              </span>
            </h1>
            <p className="text-neutral-400 mt-1">{fundamentals.company_name}</p>
          </div>

          <div className="text-right">
            <p className="text-4xl font-bold text-white">
              {formatCurrency(quote.price)}
            </p>
            <p
              className={`text-lg font-medium flex items-center justify-end gap-1 ${
                isPositive ? "text-emerald-400" : "text-red-400"
              }`}
            >
              {isPositive ? "+" : ""}
              {formatCurrency(quote.change)} ({isPositive ? "+" : ""}
              {quote.change_percent.toFixed(2)}%)
            </p>
          </div>
        </header>

        {/* Chart */}
        <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-6 shadow-xl h-[450px] flex flex-col">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-sm font-semibold text-neutral-400 uppercase tracking-widest flex items-center gap-2">
              <Activity className="w-4 h-4" /> {period.toUpperCase()} Price History
            </h2>
            <div className="flex rounded-xl overflow-hidden border border-white/10">
              {["1mo", "3mo", "6mo", "1y"].map((p) => (
                <button
                  key={p}
                  onClick={() => setPeriod(p)}
                  className={`px-3 py-1.5 text-xs font-medium transition-all duration-200 ${
                    period === p
                      ? "bg-indigo-500/20 text-indigo-400"
                      : "bg-white/5 text-neutral-400 hover:bg-white/10"
                  }`}
                >
                  {p.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          
          <div className="flex-1 relative">
            {loadingChart && (
              <div className="absolute inset-0 flex items-center justify-center z-10 bg-black/20 backdrop-blur-sm rounded-xl">
                <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
              </div>
            )}
            {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 0, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="priceGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={gradientColorStart} stopOpacity={1} />
                    <stop offset="100%" stopColor={gradientColorEnd} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="date"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 12, fill: "#737373" }}
                  ticks={[firstDate, lastDate]}
                />
                <YAxis
                  domain={[
                    (dataMin: number) => Math.floor(dataMin * 0.95),
                    (dataMax: number) => Math.ceil(dataMax * 1.05),
                  ]}
                  hide
                />
                <Tooltip content={<ChartTooltip />} />
                <Area
                  type="monotone"
                  dataKey="price"
                  stroke={strokeColor}
                  strokeWidth={2}
                  fill="url(#priceGradient)"
                  animationDuration={1000}
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-neutral-500">
               No chart data available
            </div>
          )}
          </div>
        </div>

        {/* Fundamentals Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <StatBox label="Market Cap" value={formatLargeNumber(fundamentals.market_cap)} />
          <StatBox label="P/E (Forward)" value={`${fundamentals.forward_pe.toFixed(2)}x`} />
          <StatBox label="P/B Ratio" value={`${fundamentals.pb_ratio.toFixed(2)}x`} />
          <StatBox label="Dividend Yield" value={`${fundamentals.dividend_yield.toFixed(2)}%`} />
          <StatBox label="FCF Yield" value={`${(fundamentals.fcf_yield * 100).toFixed(2)}%`} />
          <StatBox label="Revenue Growth" value={`${fundamentals.revenue_growth.toFixed(2)}%`} />
          <StatBox label="Profit Margin" value={`${fundamentals.profit_margin.toFixed(2)}%`} />
          <StatBox label="Volume" value={formatVolume(quote.volume)} />
        </div>

        {/* Conviction Analysis */}
        {recommendation && (
          <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-6 shadow-xl">
            <h2 className="text-xl font-bold text-white mb-6">Conviction Analysis</h2>
            <div className="grid md:grid-cols-2 gap-8">
               {/* Pillars */}
              <div className="space-y-6">
                 <PillarBar label="Valuation" score={recommendation.valuation_score} />
                 <PillarBar label="Macro" score={recommendation.macro_score} />
                 <PillarBar label="Sentiment" score={recommendation.sentiment_score} />
                 
                 <div className="pt-4 border-t border-white/10 flex justify-between items-center">
                     <span className="text-neutral-400">Overall Score</span>
                     <span className={`text-3xl font-bold ${recommendation.conviction_score >= 70 ? 'text-emerald-400' : recommendation.conviction_score >= 45 ? 'text-amber-400' : 'text-red-400'}`}>
                         {recommendation.conviction_score}%
                     </span>
                 </div>
              </div>
              
              {/* Thesis */}
              <div>
                  <h3 className="text-sm font-semibold text-neutral-400 uppercase tracking-widest mb-4">Investment Thesis</h3>
                  <ul className="space-y-4">
                      {[recommendation.thesis_point_1, recommendation.thesis_point_2, recommendation.thesis_point_3]
                        .filter(Boolean)
                        .map((point, i) => (
                           <li key={i} className="flex gap-3 text-neutral-300">
                               <span className="text-indigo-400 mt-1">•</span>
                               <span className="leading-relaxed">{point}</span>
                           </li>
                        ))}
                  </ul>
              </div>
            </div>
          </div>
        )}
        
        {/* About */}
        {fundamentals.description && (
            <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-6 shadow-xl">
                <h2 className="text-xl font-bold text-white mb-4">About {fundamentals.company_name}</h2>
                <p className="text-neutral-400 leading-relaxed text-sm md:text-base">
                    {fundamentals.description}...
                </p>
                <div className="mt-4 pt-4 border-t border-white/10 flex gap-6 text-sm text-neutral-500">
                    <p>Industry: <span className="text-neutral-300">{fundamentals.industry}</span></p>
                    <p>Employees: <span className="text-neutral-300">{fundamentals.employees.toLocaleString()}</span></p>
                </div>
            </div>
        )}

      </div>
      <DisclaimerBanner />
    </main>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------
function StatBox({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="bg-white/5 border border-white/10 rounded-2xl p-4 flex flex-col justify-center">
      <p className="text-xs text-neutral-500 uppercase tracking-widest mb-1">{label}</p>
      <p className="text-xl font-bold text-white">{value}</p>
    </div>
  );
}

function PillarBar({ label, score }: { label: string; score: number }) {
    const color = score >= 70 ? "bg-emerald-400" : score >= 45 ? "bg-amber-400" : "bg-red-400";
    return (
        <div>
            <div className="flex justify-between mb-2">
                <span className="text-sm font-medium text-neutral-300">{label}</span>
                <span className="text-sm font-bold text-white">{score}</span>
            </div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(score, 100)}%` }} />
            </div>
        </div>
    )
}
