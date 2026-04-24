"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LineChart, Beaker, Activity } from "lucide-react";

export default function TopNavigation() {
  const pathname = usePathname();

  const navItems = [
    { name: "Dashboard", href: "/", icon: LineChart },
    { name: "Simulations", href: "/simulations", icon: Beaker },
    { name: "Live Trading", href: "/live", icon: Activity },
  ];

  return (
    <nav className="border-b border-white/10 bg-[#080a0f] sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-16">
          <div className="flex items-center gap-8">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-indigo-500/20 flex items-center justify-center">
                <LineChart className="w-5 h-5 text-indigo-400" />
              </div>
              <span className="text-white font-bold tracking-tight">
                CONVICTION
              </span>
            </div>
            
            <div className="flex items-center space-x-1">
              {navItems.map((item) => {
                const isActive = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href));
                const Icon = item.icon;
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-medium transition-all duration-200 ${
                      isActive
                        ? "bg-white/10 text-white"
                        : "text-neutral-400 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.name}
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </nav>
  );
}
