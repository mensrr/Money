"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import type { Recommendation } from "@/lib/api";
import { formatCurrency } from "@/lib/api";

interface RecommendationCardProps {
  recommendation: Recommendation;
  rank: number;
  hasOpenTrade: boolean;
  isStale: boolean;
  onAddToPaper: (ticker: string, action: string) => void;
  isAdding: boolean;
}

function getScoreColor(score: number): string {
  if (score >= 70) return "text-emerald-400";
  if (score >= 45) return "text-amber-400";
  return "text-red-400";
}

function getProgressColor(score: number): string {
  if (score >= 70) return "bg-emerald-400";
  if (score >= 45) return "bg-amber-400";
  return "bg-red-400";
}

export default function RecommendationCard({
  recommendation: rec,
  rank,
  hasOpenTrade,
  isStale,
  onAddToPaper,
  isAdding,
}: RecommendationCardProps) {
  const [showPillars, setShowPillars] = useState(false);
  const router = useRouter();

  const pillars = [
    { label: "Valuation", score: rec.valuation_score, weight: "40%" },
    { label: "Macro", score: rec.macro_score, weight: "30%" },
    { label: "Sentiment", score: rec.sentiment_score, weight: "30%" },
  ];

  const thesisPoints = [
    rec.thesis_point_1,
    rec.thesis_point_2,
    rec.thesis_point_3,
  ].filter(Boolean);

  const handleCardClick = () => {
    router.push(`/stock/${rec.ticker}`);
  };

  return (
    <div
      onClick={handleCardClick}
      className="relative bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-6 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)] flex flex-col transition-all duration-300 hover:border-white/15 hover:bg-white/[0.07] cursor-pointer group/card"
    >
      {/* Stale indicator */}
      {isStale && (
        <div className="absolute top-4 right-4 tooltip-container">
          <div className="w-2.5 h-2.5 rounded-full bg-amber-400/80" />
          <span className="tooltip-text">
            Score may be stale — next refresh at market open
          </span>
        </div>
      )}

      {/* Zone 1 — Header */}
      <div className="flex justify-between items-start gap-4">
        <div className="flex-1 min-w-0">
          <p className="text-xs text-neutral-500 mb-1">#{rank}</p>
          <div className="flex items-center gap-2">
             <h3 className="text-2xl font-bold text-white truncate group-hover/card:text-indigo-400 transition-colors">
               {rec.ticker}
             </h3>
             <span className="text-sm font-semibold text-neutral-300">
               {formatCurrency(rec.entry_price)}
             </span>
          </div>
          <p className="text-xs text-neutral-400 truncate mt-0.5">
            {rec.company_name}
          </p>
          <span className="inline-block mt-2 text-[10px] uppercase tracking-widest bg-white/10 rounded-full px-2 py-0.5 text-neutral-400">
            {rec.sector}
          </span>
        </div>

        <div className="flex flex-col items-end gap-2 flex-shrink-0">
          <button
            onClick={(e) => {
              e.stopPropagation();
              setShowPillars(!showPillars);
            }}
            className="flex items-center gap-1 group cursor-pointer"
          >
            <span className={`text-4xl font-bold ${getScoreColor(rec.conviction_score)}`}>
              {rec.conviction_score}
            </span>
            <span className={`text-lg font-medium ${getScoreColor(rec.conviction_score)} opacity-60`}>
              %
            </span>
            <motion.div
              animate={{ rotate: showPillars ? 180 : 0 }}
              transition={{ duration: 0.2 }}
            >
              <ChevronDown className="w-4 h-4 text-neutral-500 group-hover:text-neutral-300 transition-colors" />
            </motion.div>
          </button>

          <span
            className={`text-xs font-bold rounded-full px-3 py-1 ${
              rec.action === "BUY"
                ? "bg-emerald-500/20 text-emerald-400"
                : "bg-red-500/20 text-red-400"
            }`}
          >
            {rec.action}
          </span>
        </div>
      </div>

      {/* Zone 2 — Pillar Breakdown (Collapsible) */}
      <AnimatePresence>
        {showPillars && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
            className="overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mt-4 space-y-3 bg-white/[0.03] rounded-2xl p-4 border border-white/5">
              {pillars.map((p) => (
                <div key={p.label} className="flex items-center gap-3">
                  <span className="text-xs text-neutral-500 w-20 flex-shrink-0">
                    {p.label}
                    <span className="text-neutral-600 ml-1">({p.weight})</span>
                  </span>
                  <div className="flex-1 h-1 rounded-full bg-white/10 overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(p.score, 100)}%` }}
                      transition={{ duration: 0.5, ease: "easeOut" }}
                      className={`h-full rounded-full ${getProgressColor(p.score)}`}
                      style={{ opacity: 0.8 }}
                    />
                  </div>
                  <span className="text-xs text-white font-medium w-8 text-right flex-shrink-0">
                    {p.score}
                  </span>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Zone 3 — Thesis */}
      <div className="mt-4 space-y-2">
        {thesisPoints.map((point, idx) => (
          <div key={idx} className="flex gap-2">
            <span className="text-indigo-400 flex-shrink-0 mt-0.5">•</span>
            <p className="text-sm text-neutral-400 leading-relaxed">{point}</p>
          </div>
        ))}
      </div>

      {/* Zone 4 — Divider */}
      <div className="border-t border-white/5 my-4" />

      {/* Zone 5 — Risk Parameters */}
      <div className="flex justify-between flex-wrap gap-2">
        <div>
          <p className="text-xs text-neutral-500">Entry</p>
          <p className="text-sm font-semibold text-white">
            ${rec.entry_price.toFixed(2)}
          </p>
        </div>
        <div>
          <p className="text-xs text-neutral-500">Target</p>
          <p className="text-sm font-semibold text-emerald-400">
            ${rec.target_price.toFixed(2)}
          </p>
        </div>
        <div>
          <p className="text-xs text-neutral-500">Stop-Loss</p>
          <p className="text-sm font-semibold text-red-400">
            ${rec.stop_loss.toFixed(2)}
          </p>
        </div>
      </div>

      {/* Zone 6 — Action Button */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          onAddToPaper(rec.ticker, rec.action);
        }}
        disabled={hasOpenTrade || isAdding}
        className={`mt-4 w-full flex items-center justify-center gap-2 rounded-2xl py-3 text-sm font-semibold transition-all duration-200 ${
          hasOpenTrade
            ? "bg-white/5 text-neutral-500 opacity-40 cursor-not-allowed"
            : isAdding
            ? "bg-white/10 text-neutral-400 cursor-wait"
            : "bg-white/10 hover:bg-white/15 text-white cursor-pointer"
        }`}
      >
        <Plus className="w-4 h-4" />
        {hasOpenTrade
          ? "Position Open"
          : isAdding
          ? "Adding..."
          : "Add to Paper Portfolio"}
      </button>
    </div>
  );
}
