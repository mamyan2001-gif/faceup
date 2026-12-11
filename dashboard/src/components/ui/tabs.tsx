"use client";

import { cn } from "@/lib/utils";

export function Tabs({
  value,
  onChange,
  tabs,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  tabs: { id: string; label: string }[];
  className?: string;
}) {
  return (
    <div role="tablist" className={cn("flex gap-1 rounded-card border border-line bg-canvas p-1", className)}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          role="tab"
          aria-selected={value === tab.id}
          onClick={() => onChange(tab.id)}
          className={cn(
            "whitespace-nowrap rounded-control px-3 py-1.5 text-sm transition duration-200 ease-out",
            value === tab.id ? "bg-surface text-ink shadow-card" : "text-mute hover:text-ink",
          )}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
