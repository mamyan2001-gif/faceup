"use client";

import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { displayName, personStatus, photosFor } from "@/lib/people";
import type { Person, Photo } from "@/types";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

const DOT = {
  uploaded: "bg-ok",
  pending: "bg-warn",
  idle: "bg-mute",
};

export function PersonCard({
  person,
  photos,
  index,
  selected,
  onClick,
}: {
  person: Person;
  photos: Photo[];
  index: number;
  selected?: boolean;
  onClick: () => void;
}) {
  const status = personStatus(photos, person.id);
  const named = Boolean(person.name.trim());
  return (
    <motion.button
      type="button"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: index * 0.05, ease: "easeOut" }}
      onClick={onClick}
      className={cn(
        "rounded-card border border-line bg-surface p-4 text-center shadow-card transition duration-200",
        selected && "border-accent",
      )}
    >
      <Avatar className="mx-auto h-20 w-20" src={person.thumb} alt={displayName(person)} />
      <p className={cn("mt-3 truncate text-sm font-medium", !named && "text-mute")}>{displayName(person)}</p>
      <div className="mt-2 flex items-center justify-center gap-2">
        <Badge>{photosFor(photos, person.id).length} photos</Badge>
        <span className={cn("h-2 w-2 rounded-full", DOT[status])} />
      </div>
    </motion.button>
  );
}
