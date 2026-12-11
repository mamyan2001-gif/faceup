"use client";

import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";

export const FILTERS = [
  { id: "all", label: "All" },
  { id: "faces", label: "With Faces" },
  { id: "unknown", label: "Unknown" },
  { id: "none", label: "No Faces" },
  { id: "group", label: "Group Photos (≥3)" },
];

export function FilterBar({
  value,
  onChange,
  query,
  onQuery,
  onCheckAll,
  onUncheckAll,
  canCheckAll,
  canUncheckAll,
}: {
  value: string;
  onChange: (value: string) => void;
  query: string;
  onQuery: (value: string) => void;
  onCheckAll: () => void;
  onUncheckAll: () => void;
  canCheckAll: boolean;
  canUncheckAll: boolean;
}) {
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
      <div className="flex shrink-0 items-center gap-2">
        <Tabs className="w-max" value={value} onChange={onChange} tabs={FILTERS} />
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="quiet" disabled={!canCheckAll} onClick={onCheckAll}>
            Check all
          </Button>
          <Button variant="quiet" disabled={!canUncheckAll} onClick={onUncheckAll}>
            Uncheck all
          </Button>
        </div>
      </div>
      <input
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        placeholder="Search by person name or filename"
        className="h-10 w-full rounded-control border border-line bg-surface px-3 text-sm outline-none lg:ml-auto lg:w-72"
      />
    </div>
  );
}
