"use client";

export default function CardSkeleton() {
  return (
    <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-6 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)] flex flex-col gap-4">
      {/* Header skeleton */}
      <div className="flex justify-between items-start">
        <div className="flex-1 space-y-2">
          <div className="h-3 w-8 bg-white/10 rounded-xl animate-pulse" />
          <div className="h-7 w-20 bg-white/10 rounded-xl animate-pulse" />
          <div className="h-3 w-32 bg-white/10 rounded-xl animate-pulse" />
          <div className="h-4 w-16 bg-white/10 rounded-full animate-pulse mt-1" />
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="h-10 w-16 bg-white/10 rounded-xl animate-pulse" />
          <div className="h-5 w-12 bg-white/10 rounded-full animate-pulse" />
        </div>
      </div>

      {/* Thesis skeleton */}
      <div className="space-y-2 mt-1">
        <div className="h-4 w-full bg-white/10 rounded-xl animate-pulse" />
        <div className="h-4 w-11/12 bg-white/10 rounded-xl animate-pulse" />
        <div className="h-4 w-10/12 bg-white/10 rounded-xl animate-pulse" />
      </div>

      {/* Divider */}
      <div className="border-t border-white/5" />

      {/* Risk params skeleton */}
      <div className="flex justify-between">
        <div className="space-y-1">
          <div className="h-3 w-10 bg-white/10 rounded-xl animate-pulse" />
          <div className="h-4 w-16 bg-white/10 rounded-xl animate-pulse" />
        </div>
        <div className="space-y-1">
          <div className="h-3 w-10 bg-white/10 rounded-xl animate-pulse" />
          <div className="h-4 w-16 bg-white/10 rounded-xl animate-pulse" />
        </div>
        <div className="space-y-1">
          <div className="h-3 w-10 bg-white/10 rounded-xl animate-pulse" />
          <div className="h-4 w-16 bg-white/10 rounded-xl animate-pulse" />
        </div>
      </div>

      {/* Button skeleton */}
      <div className="h-11 w-full bg-white/10 rounded-2xl animate-pulse mt-1" />
    </div>
  );
}
