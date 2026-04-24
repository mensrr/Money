"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { SlidersHorizontal, X } from "lucide-react";

interface FilterBarProps {
  sector: string;
  setSector: (s: string) => void;
  minScore: number;
  setMinScore: (n: number) => void;
  sortBy: "conviction_score" | "risk_reward";
  setSortBy: (s: "conviction_score" | "risk_reward") => void;
  viewFilter: "all" | "portfolio";
  setViewFilter: (v: "all" | "portfolio") => void;
}

const SECTORS = ["All", "Technology", "Financials", "Healthcare", "Energy"];

export default function FilterBar({
  sector,
  setSector,
  minScore,
  setMinScore,
  sortBy,
  setSortBy,
  viewFilter,
  setViewFilter,
}: FilterBarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const filterContent = (
    <div className="flex flex-col md:flex-row md:items-center gap-4 md:gap-6">
      {/* View Filter */}
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium tracking-widest uppercase text-neutral-500">
          View
        </label>
        <div className="flex rounded-xl overflow-hidden border border-white/10">
          <button
            onClick={() => setViewFilter("all")}
            className={`px-3 py-2 text-xs font-medium transition-all duration-200 ${
              viewFilter === "all"
                ? "bg-indigo-500/20 text-indigo-400"
                : "bg-white/5 text-neutral-400 hover:bg-white/10"
            }`}
          >
            All Stocks
          </button>
          <button
            onClick={() => setViewFilter("portfolio")}
            className={`px-3 py-2 text-xs font-medium transition-all duration-200 ${
              viewFilter === "portfolio"
                ? "bg-indigo-500/20 text-indigo-400"
                : "bg-white/5 text-neutral-400 hover:bg-white/10"
            }`}
          >
            My Portfolio
          </button>
        </div>
      </div>

      {/* Sector dropdown */}
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium tracking-widest uppercase text-neutral-500">
          Sector
        </label>
        <select
          value={sector}
          onChange={(e) => setSector(e.target.value)}
          className="bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-indigo-500/50 transition-colors cursor-pointer appearance-none"
          style={{
            backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23737373' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E")`,
            backgroundRepeat: "no-repeat",
            backgroundPosition: "right 10px center",
            paddingRight: "32px",
          }}
        >
          {SECTORS.map((s) => (
            <option key={s} value={s} className="bg-[#0f1117] text-white">
              {s}
            </option>
          ))}
        </select>
      </div>

      {/* Min Score slider */}
      <div className="flex flex-col gap-1.5 flex-1 min-w-[160px]">
        <label className="text-xs font-medium tracking-widest uppercase text-neutral-500">
          Min Score: {minScore}
        </label>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={minScore}
          onChange={(e) => setMinScore(Number(e.target.value))}
          className="w-full h-1 bg-white/10 rounded-full appearance-none cursor-pointer accent-indigo-500
            [&::-webkit-slider-thumb]:appearance-none
            [&::-webkit-slider-thumb]:h-4
            [&::-webkit-slider-thumb]:w-4
            [&::-webkit-slider-thumb]:rounded-full
            [&::-webkit-slider-thumb]:bg-indigo-400
            [&::-webkit-slider-thumb]:border-2
            [&::-webkit-slider-thumb]:border-indigo-300/30
            [&::-webkit-slider-thumb]:shadow-lg
            [&::-webkit-slider-thumb]:shadow-indigo-500/20
          "
        />
      </div>

      {/* Sort toggle */}
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium tracking-widest uppercase text-neutral-500">
          Sort By
        </label>
        <div className="flex rounded-xl overflow-hidden border border-white/10">
          <button
            onClick={() => setSortBy("conviction_score")}
            className={`px-3 py-2 text-xs font-medium transition-all duration-200 ${
              sortBy === "conviction_score"
                ? "bg-indigo-500/20 text-indigo-400"
                : "bg-white/5 text-neutral-400 hover:bg-white/10"
            }`}
          >
            Conviction
          </button>
          <button
            onClick={() => setSortBy("risk_reward")}
            className={`px-3 py-2 text-xs font-medium transition-all duration-200 ${
              sortBy === "risk_reward"
                ? "bg-indigo-500/20 text-indigo-400"
                : "bg-white/5 text-neutral-400 hover:bg-white/10"
            }`}
          >
            Risk-Reward
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop filter bar */}
      <div className="hidden md:block bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-6 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]">
        {filterContent}
      </div>

      {/* Mobile filter toggle */}
      <div className="md:hidden">
        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          className="w-full bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-4 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)] flex items-center justify-between"
        >
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-neutral-400" />
            <span className="text-sm font-medium text-neutral-300">
              Filters
            </span>
          </div>
          {mobileOpen ? (
            <X className="w-4 h-4 text-neutral-400" />
          ) : (
            <span className="text-xs text-neutral-500">
              {sector !== "All" ? sector : ""}{" "}
              {minScore > 0 ? `≥${minScore}` : ""}
            </span>
          )}
        </button>

        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div className="bg-white/5 backdrop-blur-xl border border-white/10 border-t-0 rounded-b-3xl p-6 -mt-3">
                {filterContent}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
