"use client";

import React from "react";
import { Compass, Home, Library, Radio, Search } from "lucide-react";
import type { NavTab } from "@/types/music";

interface MobileTabBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

const ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "home", label: "Home", icon: Home },
  { id: "new", label: "Explore", icon: Compass },
  { id: "radio", label: "Radio", icon: Radio },
  { id: "search", label: "Search", icon: Search },
  { id: "library", label: "Library", icon: Library },
];

export function MobileTabBar({ activeTab, onSelectTab }: MobileTabBarProps) {
  return (
    <nav
      aria-label="Mobile Navigation"
      className="md:hidden fixed bottom-3 inset-x-3 z-40"
    >
      <div className="liquid-glass-elevated specular-shine rounded-full px-2 py-1.5 flex items-center justify-around">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              type="button"
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              className={`relative flex flex-col items-center justify-center px-2.5 sm:px-3.5 py-1.5 rounded-full text-[10px] font-medium active:scale-90 transition-[transform,colors] duration-150 cursor-pointer ${
                active ? "text-white" : "text-white/55"
              }`}
            >
              {active && (
                <span className="absolute inset-0 rounded-full bg-white/[0.16] border border-white/25" />
              )}
              <Icon className="relative z-10 w-4 h-4 mb-0.5" />
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
