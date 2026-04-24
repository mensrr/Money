import type { Metadata } from "next";
import "./globals.css";
import TopNavigation from "@/components/TopNavigation";

export const metadata: Metadata = {
  title: "CONVICTION — Quantitative Equity Research Dashboard",
  description:
    "Real-time stock recommendation and paper-trading dashboard powered by a three-pillar conviction scoring engine. For educational and research purposes only.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#080a0f" />
      </head>
      <body className="antialiased text-neutral-200">
        <TopNavigation />
        {children}
      </body>
    </html>
  );
}
