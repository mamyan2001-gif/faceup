"use client";

import { Button } from "@/components/ui/button";
import { useFaceFlow } from "@/lib/store";
import type { Photo } from "@/types";
import { cn } from "@/lib/utils";

export function SplitDialog({ photos }: { photos: Photo[] }) {
  const splitMode = useFaceFlow((state) => state.splitMode);
  const selection = useFaceFlow((state) => state.splitSelection);
  const toggle = useFaceFlow((state) => state.toggleSplit);
  const move = useFaceFlow((state) => state.splitSelected);
  if (!splitMode) return null;
  return (
    <div className="space-y-3">
      <p className="text-sm text-mute">Select photos to move into a new person.</p>
      <div className="grid grid-cols-4 gap-2">
        {photos.map((photo) => (
          <button key={photo.id} onClick={() => toggle(photo.id)} className="text-left">
            <img
              src={photo.src}
              alt={photo.filename}
              className={cn(
                "aspect-square w-full rounded-control object-cover",
                selection.includes(photo.id) && "ring-2 ring-accent",
              )}
            />
          </button>
        ))}
      </div>
      <Button disabled={selection.length === 0} onClick={move}>
        Move to new person
      </Button>
    </div>
  );
}
