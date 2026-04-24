"use client";

import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import type { PortfolioPerformance } from "@/lib/api";

interface PortfolioPerformanceBarProps {
  performance: PortfolioPerformance | null;
  isLoading: boolean;
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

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

export default function PortfolioPerformanceBar({
  performance,
  isLoading,
}: PortfolioPerformanceBarProps) {
  if (isLoading || !performance) {
    return (
      <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-6 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-6">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <div className="h-3 w-20 bg-white/10 rounded-xl animate-pulse" />
              <div className="h-7 w-16 bg-white/10 rounded-xl animate-pulse" />
            </div>
          ))}
        </div>
        <div className="mt-6 h-48 bg-white/5 rounded-2xl animate-pulse" />
      </div>
    );
  }

  const metrics = [
    {
      label: "Total Return",
      value: `${performance.total_return >= 0 ? "+" : ""}${performance.total_return}%`,
      color:
        performance.total_return >= 0 ? "text-emerald-400" : "text-red-400",
    },
    {
      label: "Sharpe Ratio",
      value: performance.sharpe_ratio !== null ? performance.sharpe_ratio.toFixed(2) : "--",
      color: "text-white",
      tooltip:
        performance.sharpe_ratio === null
          ? performance.sharpe_note || "Insufficient data (min. 20 sessions)"
          : null,
    },
    {
      label: "Win Rate",
      value: `${performance.win_rate}%`,
      color: performance.win_rate >= 50 ? "text-emerald-400" : "text-amber-400",
    },
    {
      label: "Max Drawdown",
      value: `-${performance.max_drawdown}%`,
      color: "text-red-400",
    },
    {
      label: "Avg Risk-Reward",
      value: `${performance.avg_risk_reward}x`,
      color: "text-indigo-400",
    },
  ];

  const navData = performance.nav_series;
  const firstDate = navData.length > 0 ? navData[0].date : "";
  const lastDate = navData.length > 0 ? navData[navData.length - 1].date : "";

  // Dynamic color: green for appreciation, red for depreciation
  const isPositive = performance.total_return >= 0;
  const strokeColor = isPositive ? "#34d399" : "#f87171";
  const gradientColorStart = isPositive ? "rgba(52,211,153,0.25)" : "rgba(248,113,113,0.25)";
  const gradientColorEnd = isPositive ? "rgba(52,211,153,0)" : "rgba(248,113,113,0)";

  return (
    <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-6 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]">
      {/* Metrics row */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-6">
        {metrics.map((m) => (
          <div key={m.label} className={m.tooltip ? "tooltip-container" : ""}>
            <p className="text-xs font-medium tracking-widest uppercase text-neutral-500 mb-1">
              {m.label}
            </p>
            <p className={`text-2xl font-bold ${m.color}`}>{m.value}</p>
            {m.tooltip && <span className="tooltip-text">{m.tooltip}</span>}
          </div>
        ))}
      </div>

      {/* NAV Chart */}
      {navData.length > 1 && (
        <div className="mt-6 h-48">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={navData}
              margin={{ top: 5, right: 5, bottom: 5, left: 5 }}
            >
              <defs>
                <linearGradient id="navGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={gradientColorStart}
                    stopOpacity={1}
                  />
                  <stop
                    offset="100%"
                    stopColor={gradientColorEnd}
                    stopOpacity={0}
                  />
                </linearGradient>
              </defs>
              <XAxis
                dataKey="date"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 10, fill: "#525252" }}
                ticks={[firstDate, lastDate]}
              />
              <YAxis
                hide
                domain={[
                  (dataMin: number) => Math.floor(dataMin - 500),
                  (dataMax: number) => Math.ceil(dataMax + 500),
                ]}
              />
              <Tooltip content={<ChartTooltip />} />
              <Area
                type="monotone"
                dataKey="total_nav"
                stroke={strokeColor}
                strokeWidth={2}
                fill="url(#navGradient)"
                animationDuration={1200}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
