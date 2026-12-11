"use client";

import { Avatar } from "@/components/ui/avatar";
import { displayName } from "@/lib/people";
import { useFaceFlow } from "@/lib/store";
import { useMemo, useState } from "react";

export function DriveLinks() {
  const people = useFaceFlow((state) => state.people);
  const driveLinks = useFaceFlow((state) => state.driveLinks);
  const setDriveLink = useFaceFlow((state) => state.setDriveLink);
  const [query, setQuery] = useState("");

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return [...people]
      .sort((a, b) => displayName(a).localeCompare(displayName(b)))
      .filter((person) => !needle || displayName(person).toLowerCase().includes(needle));
  }, [people, query]);

  return (
    <div className="mt-4">
      <div className="flex justify-end">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search members"
          className="h-10 w-full rounded-control border border-line bg-canvas px-3 text-sm text-ink sm:max-w-xs"
        />
      </div>
      <div className="mt-3 max-h-[60vh] space-y-2 overflow-auto pr-1">
        {visible.length === 0 ? (
          <p className="py-8 text-center text-sm text-mute">No members match.</p>
        ) : (
          visible.map((person) => (
            <div key={person.id} className="flex items-center gap-3 rounded-control border border-line px-3 py-2">
              <Avatar className="h-10 w-10 shrink-0" src={person.thumb} alt={displayName(person)} />
              <p className="w-48 shrink-0 truncate text-sm font-medium">{displayName(person)}</p>
              <input
                key={`${person.id}:${driveLinks[person.id] || ""}`}
                defaultValue={driveLinks[person.id] || ""}
                onBlur={(event) => setDriveLink(person.id, event.target.value)}
                placeholder="https://drive.google.com/drive/folders/..."
                className="h-10 min-w-0 flex-1 rounded-control border border-line bg-canvas px-3 text-sm text-ink"
              />
            </div>
          ))
        )}
      </div>
    </div>
  );
}
