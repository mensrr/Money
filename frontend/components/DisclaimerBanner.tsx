"use client";

export default function DisclaimerBanner() {
  return (
    <div className="fixed bottom-0 left-0 right-0 z-50 bg-black/60 backdrop-blur-md border-t border-white/5 py-2 px-6 flex justify-center">
      <p className="text-xs text-neutral-600 text-center">
        For educational and research purposes only. This is not financial advice.
        All trades are simulated paper trades.
      </p>
    </div>
  );
}
