"use client";

import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { cn } from "@/lib/utils";

export const DropdownMenu = Dropdown.Root;
export const DropdownMenuTrigger = Dropdown.Trigger;

export function DropdownMenuContent({ children }: { children: React.ReactNode }) {
  return (
    <Dropdown.Portal>
      <Dropdown.Content
        sideOffset={8}
        className="z-50 min-w-44 rounded-card border border-line bg-surface p-1 text-sm text-ink shadow-card"
      >
        {children}
      </Dropdown.Content>
    </Dropdown.Portal>
  );
}

export function DropdownMenuItem({
  children,
  onSelect,
}: {
  children: React.ReactNode;
  onSelect?: () => void;
}) {
  return (
    <Dropdown.Item
      onSelect={onSelect}
      className={cn("cursor-pointer rounded-control px-3 py-2 outline-none hover:bg-white/5")}
    >
      {children}
    </Dropdown.Item>
  );
}
